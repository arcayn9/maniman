"use strict";

const { LayoutError, requireLayout, namedDate, numericDate, minor, safeAmount, lines, cellText, pageText,
  rowY, fitsRow, rowRules, movement } = require("./layouts.cjs");
const { matchesWholeRupeeDue } = require("../../lib/statement-contract.js");

const bank = /\bHDFC\s*Bank\b/i;
const sectionLabel = /^(?:Domestic|International) Transactions$/i;
const timestamp = /^(\d{1,2}\/\d{1,2}\/\d{4})\s*\|\s*(?:[01]\d|2[0-3]):[0-5]\d$/;
const datePrefix = /^\d{1,2}\/\d{1,2}\/\d{4}\s*\|/;
const datePart = "(\\d{1,2})\\s+([A-Za-z]+),?\\s+(\\d{4})";
const billingPeriod = new RegExp("\\bBilling\\s*Period\\s*:?\\s*" + datePart + "\\s*(?:-|–|to)\\s*" + datePart, "i");
const pageLabel = /\bPage\s+(\d+)\s+of\s+(\d+)\b/i;
const summarySection = /^(?:Rewards?\b|Loan\b|(?:Cashback|EMI)\b).*Summary$/i;
const referenceTail = /^\d{16,32}\)$/;
// Some HDFC bill fonts map the rupee glyph to C in the selectable text.
const amountPattern = "\\d[\\d,]*\\.\\d{2}";
const amount = new RegExp("^(\\+)?\\s*(?:C|₹|INR|Rs\\.?)\\s*(" + amountPattern + ")(?:\\s*(CR|DR))?$", "i");
const summaryAmount = new RegExp("^(?:C|₹|INR|Rs\\.?)\\s*([+-]?" + amountPattern + ")$", "i");
const panelLabels = [/\bSTATEMENT\s+DUES\b/i, /\bPAYMENTS\s*\/\s*CREDITS\b/i, /\bPURCHASES\s*\/\s*DEBIT\b/i,
  /\bFINANCE\s+CHARGES\b/i, /\bTOTAL\s+AMOUNT\s+DUE\b/i];

function identifySummary(items, text) {
  if (!panelLabels.every(label => label.test(text))) return null;
  const candidates = [];
  for (const equals of items.filter(item => item.text === "=")) {
    const tokens = items.filter(item => Math.abs(item.y - equals.y) <= 1).sort((a, b) => a.x - b.x);
    const line = tokens.map(item => item.text).join(" ").split(/\s+(?:\+|=)\s+/);
    if (line.length !== 4) continue;
    const two = /^(.*?)(?:\s+[-_])?\s+((?:C|₹|INR|Rs\.?)\s*[+-]?\d[\d,]*\.\d{2})$/i.exec(line[0]);
    if (!two) continue;
    const fields = [two[1], two[2], ...line.slice(1)].map(value => summaryAmount.exec(value.trim()));
    if (fields.every(Boolean)) candidates.push(fields.map(match => minor(match[1], "INR")));
  }
  requireLayout(candidates.length <= 1, "Multiple HDFC credit card billing summaries need review.");
  return candidates[0] || null;
}

function readBillFields(items, periodEnd) {
  const panels = items.filter(item => /^minimum (?:amount )?due$/i.test(item.text)).flatMap(minimum =>
    items.filter(item => /^(?:payment )?due date$/i.test(item.text) && Math.abs(item.y - minimum.y) <= 2 &&
      item.x > minimum.x && item.x - minimum.x <= 100).map(date => ({ minimum, date })));
  if (panels.length !== 1) return {};
  const { minimum, date } = panels[0];
  const fieldBelow = (label, right) => {
    const field = lines(items.filter(item => item.y - label.y >= 8 && item.y - label.y <= 27 &&
      item.x >= label.x - 2 && item.x < right));
    return field.length === 1 ? field[0].text : "";
  };
  const parsed = summaryAmount.exec(fieldBelow(minimum, date.x - 2));
  const printedDate = new RegExp("^" + datePart + "$", "i").exec(fieldBelow(date, date.x + 90));
  const totalLabel = items.filter(item => /^total amount due$/i.test(item.text) &&
    Math.abs(item.x - minimum.x) <= 4 && minimum.y - item.y >= 30 && minimum.y - item.y <= 100);
  const printedTotal = totalLabel.length === 1 ? summaryAmount.exec(fieldBelow(totalLabel[0], totalLabel[0].x + 90)) : null;
  let totalDueMinor = null, minimumDueMinor = null, dueDate = null;
  try {
    if (printedTotal) totalDueMinor = minor(printedTotal[1], "INR");
    if (parsed) {
      const value = minor(parsed[1], "INR");
      if (value >= 0) minimumDueMinor = value;
    }
    if (printedDate) {
      const value = namedDate([printedDate[2], printedDate[1], printedDate[3]].join(" "));
      if (value >= periodEnd) dueDate = value;
    }
  } catch (error) {
    if (!(error instanceof LayoutError)) throw error;
  }
  return { totalDueMinor, minimumDueMinor, dueDate };
}

function readCreditLimit(items, labelText) {
  const labels = items.filter(item => item.text.toUpperCase() === labelText);
  if (labels.length !== 1) return null;
  const [label] = labels;
  const values = lines(items.filter(item => item.y - label.y >= 16 && item.y - label.y <= 32
    && item.x >= label.x - 2 && item.x + item.width <= label.x + label.width + 12));
  const parsed = values.length === 1 && /^(?:C|₹|INR|Rs\.?)\s*([+-]?\d[\d,]*(?:\.\d{2})?)$/i.exec(values[0].text);
  if (!parsed) return null;
  try {
    return minor(parsed[1], "INR");
  } catch (error) {
    if (!(error instanceof LayoutError)) throw error;
    return null;
  }
}

function tableHeaders(page) {
  const headers = [];
  for (const section of page.items.filter(item => sectionLabel.test(item.text))) {
    const dates = page.items.filter(item => /^DATE\s*&\s*TIME$/i.test(item.text)
      && Math.abs(item.x - section.x) <= 2 && item.y > section.y && item.y - section.y <= 30);
    requireLayout(dates.length === 1, "The HDFC credit card date header could not be verified.");
    const date = dates[0];
    const peers = page.items.filter(item => Math.abs(item.y - date.y) <= 2 && item.x >= date.x - 1);
    const title = name => peers.find(item => item.text.toUpperCase() === name);
    const description = title("TRANSACTION DESCRIPTION"), money = title("AMOUNT"), rewards = title("REWARDS"), pi = title("PI");
    requireLayout(description && money && pi && date.x < description.x && description.x < money.x && money.x < pi.x
      && (!rewards || (description.x < rewards.x && rewards.x < money.x)), "The HDFC credit card columns could not be verified.");
    headers.push({ date, description, money, rewards, pi });
  }
  return headers.sort((a, b) => a.date.y - b.date.y);
}

class HdfcCardReader {
  constructor() {
    this.rows = [];
    this.summary = null;
    this.debits = this.credits = 0;
    this.pageTotals = new Set();
  }

  consume(page, number) {
    requireLayout(page.items.length, "This HDFC credit card page has no selectable text.");
    const headers = tableHeaders(page);
    const top = headers[0]?.date.y ?? page.height;
    const metadata = page.items.filter(item => item.y < top);
    const text = pageText(metadata);
    const printed = pageLabel.exec(pageText(page.items));
    if (printed) {
      requireLayout(Number(printed[1]) === number, "HDFC credit card printed page order does not match the PDF.");
      this.pageTotals.add(Number(printed[2]));
    }
    if (number === 1) {
      const card = /\bCard\s+No\.?\s*:?\s*([\dX*]{12,19})\b/i.exec(text);
      const period = billingPeriod.exec(text);
      requireLayout(bank.test(text) && card && period && headers.length,
        "The HDFC credit card identity, billing period or table is missing.");
      const start = namedDate([period[2], period[1], period[3]].join(" "));
      const end = namedDate([period[5], period[4], period[6]].join(" "));
      requireLayout(start <= end, "The HDFC credit card billing period is invalid.");
      this.period = { start, end };
      this.account = card[1];
      this.summary = identifySummary(metadata, text);
      this.billFields = readBillFields(metadata, end);
      this.creditLimitMinor = readCreditLimit(metadata, "TOTAL CREDIT LIMIT");
      this.availableCreditMinor = readCreditLimit(metadata, "AVAILABLE CREDIT LIMIT");
    }
    const anchors = page.items.filter(item => datePrefix.test(item.text));
    const parsed = new Set();
    for (const [index, header] of headers.entries()) {
      const nextTable = headers[index + 1]?.date.y ?? page.height;
      const sectionEnd = Math.min(nextTable, ...page.items.filter(item => item.y > header.date.y
        && item.y < nextTable && Math.abs(item.x - header.date.x) <= 2 && summarySection.test(item.text)).map(item => item.y));
      this.readTable(page, header, sectionEnd, number, anchors, parsed);
    }
    requireLayout(anchors.every(item => parsed.has(item)), "An HDFC credit card transaction date lies outside the verified table.");
  }

  readTable(page, header, end, number, anchors, parsed) {
    const { date, description, money, rewards, pi } = header;
    const left = date.x - 8;
    const right = pi.x + pi.width + 6;
    const rules = rowRules(page.paths, left, right, date.y, end);
    requireLayout(rules.length >= 2 && rules[0] - date.y < 12,
      "HDFC credit card row separators could not be verified.");
    const amountLeft = money.x - 33;
    const amountRight = pi.x - 2;
    const descriptionRight = rewards ? rewards.x - 20 : amountLeft;
    const tableAnchors = anchors.filter(item => rules[0] <= rowY(item) && rowY(item) < rules.at(-1) && Math.abs(item.x - date.x) <= 2);
    const last = tableAnchors.length ? Math.max(...tableAnchors.map(rowY)) : rules[0];
    const lastBand = rules.findIndex(rule => rule > last);
    const trailingMoney = page.items.filter(item => item.x >= amountLeft && item.x < amountRight
      && rowY(item) >= rules[lastBand] && rowY(item) < end);
    requireLayout(!lines(trailingMoney).some(line => amount.test(line.text)),
      "An HDFC credit card amount lies outside a verified transaction row.");
    if (tableAnchors.length === 0 && number > 1) {
      const carry = page.items.filter(item => left <= item.x && item.x < right && rules[0] <= rowY(item) && rowY(item) < rules[1]);
      requireLayout(this.attachReference(carry, description.x, descriptionRight), "No transactions were verified in an HDFC credit card table.");
      return;
    }
    requireLayout(tableAnchors.length, "No transactions were verified in an HDFC credit card table.");
    requireLayout(!page.unplacedText?.some(box => box.right >= left && box.left <= right
      && box.bottom >= rules[0] && box.top < rules[lastBand]), "The HDFC credit card table contains unsupported positioned text.");
    for (let band = 0; band < lastBand; band++) {
      try {
        const group = page.items.filter(item => left <= item.x && item.x < right && rules[band] <= rowY(item) && rowY(item) < rules[band + 1]);
        const dated = tableAnchors.filter(item => group.includes(item));
        if (!dated.length && band === 0 && number > 1 && this.attachReference(group, description.x, descriptionRight)) continue;
        requireLayout(dated.length === 1, "An HDFC credit card row has a missing or ambiguous date.");
        requireLayout(group.every(item => fitsRow(item, rules[band], rules[band + 1])),
          "HDFC credit card text crosses a transaction row separator.");
        const booking = dated[0];
        const parts = timestamp.exec(booking.text);
        requireLayout(parts, "An HDFC credit card transaction date or time is invalid.");
        // The card prints purchase dates, which can precede the billing period.
        const when = numericDate(parts[1]);
        requireLayout(when <= this.period.end, "An HDFC credit card transaction date is after the billing period.");
        const narrationItems = group.filter(item => description.x - 2 <= item.x && item.x < descriptionRight);
        requireLayout(narrationItems.every(item => item.x + item.width <= descriptionRight + 2),
          "An HDFC credit card description crosses its labelled column.");
        const narration = lines(narrationItems
          .map(item => ({ ...item, text: item.text.replace(/[\u0000-\u001f\u007f]/g, " ") })));
        // The first tall band can include the standalone cardholder name above the first movement.
        if (band === 0 && narration.length > 1 && narration[0].y - rules[band] <= 12 && booking.y - narration[0].y >= 11) narration.shift();
        const moneyItems = group.filter(item => item.x >= amountLeft && item.x < amountRight);
        const rightEdge = money.x + money.width;
        requireLayout(moneyItems.length && moneyItems.every(item => item.x + item.width <= amountRight + 1 && Math.abs(item.y - booking.y) <= 3)
          && Math.abs(Math.max(...moneyItems.map(item => item.x + item.width)) - rightEdge) <= 4,
        "The HDFC credit card amount is outside its row or column.");
        const found = amount.exec(cellText(moneyItems));
        requireLayout(found && (!found[1] || found[3]?.toUpperCase() !== "DR"), "An HDFC credit card amount or sign is invalid.");
        const value = minor(found[2], "INR");
        const credit = found[1] || found[3]?.toUpperCase() === "CR" ? value : 0;
        const debit = credit ? 0 : value;
        const label = narration.map(line => line.text).join(" ").replace(/\s+/g, " ").trim();
        this.rows.push(movement({ date: when, description: label, debit, credit, balance: null }, number));
        this.debits = safeAmount(this.debits + debit);
        this.credits = safeAmount(this.credits + credit);
        parsed.add(booking);
      } catch (error) {
        if (!(error instanceof LayoutError)) throw error;
        throw new LayoutError("Row " + (band + 1) + " · " + error.message);
      }
    }
  }

  attachReference(group, left, right) {
    const row = this.rows.at(-1);
    if (!row || !/\(Ref[^)]*$/i.test(row.description) || group.length !== 1 || group[0].x < left - 2
      || group[0].x + group[0].width > right || !referenceTail.test(group[0].text)) return false;
    row.description += " " + group[0].text;
    requireLayout(row.description.length <= 16000, "An HDFC credit card description is too long.");
    return true;
  }

  finish(pageCount) {
    requireLayout(this.period && this.rows.length, "No HDFC credit card transactions could be verified.");
    requireLayout(this.pageTotals.size === 1 && this.pageTotals.has(pageCount), "HDFC credit card printed page count does not match the PDF.");
    let opening = null, closing = null;
    let rounding;
    let balanceIssue = "The printed HDFC billing summary could not be verified.";
    const issues = [];
    const { totalDueMinor: printedTotal = null, minimumDueMinor = null, dueDate = null } = this.billFields || {};
    const summaryTotal = this.summary?.[4] ?? null;
    const conflictingTotal = printedTotal !== null && summaryTotal !== null && printedTotal !== summaryTotal;
    const totalDueMinor = conflictingTotal ? null : printedTotal ?? summaryTotal;
    if (this.summary) {
      const [prior, payments, purchases, finance, total] = this.summary;
      if (conflictingTotal) balanceIssue = "The printed amount due differs between the HDFC bill and its billing summary.";
      else if (payments !== this.credits) balanceIssue = "Extracted credits do not match the printed HDFC payments and credits total.";
      else if (BigInt(purchases) + BigInt(finance) !== BigInt(this.debits)) {
        balanceIssue = "Extracted debits do not match the printed HDFC purchases and finance charges.";
      } else {
        const exact = safeAmount(Number(BigInt(prior) - BigInt(this.credits) + BigInt(this.debits)));
        const rounded = matchesWholeRupeeDue(exact, total);
        if (exact === total || (printedTotal !== null && rounded)) {
          opening = prior;
          closing = exact;
          if (rounded) rounding = "nearest_rupee";
        } else if (rounded) {
          balanceIssue = "The rounded amount due could not be verified separately from the HDFC billing summary.";
        } else {
          balanceIssue = "The calculated HDFC closing balance does not match the printed amount due or the supported whole-rupee rounding rule.";
        }
      }
    }
    if (opening === null) issues.push({ code: "hdfc_card_unverified_balances", severity: "warning",
      message: balanceIssue });
    const cardBill = {
      totalDueMinor, dueDate,
      minimumDueMinor: totalDueMinor !== null && minimumDueMinor > Math.max(0, totalDueMinor) ? null : minimumDueMinor,
      ...(this.creditLimitMinor != null && this.creditLimitMinor >= 0 ? { creditLimitMinor: this.creditLimitMinor } : {}),
      ...(this.availableCreditMinor != null ? { availableCreditMinor: this.availableCreditMinor } : {})
    };
    return { ...this.period, account: this.account, institution: "HDFC Bank", accountKind: "credit_card", currency: "INR",
      opening, closing, rounding, rows: this.rows, issues, cardBill };
  }
}

module.exports = { HdfcCardReader };
