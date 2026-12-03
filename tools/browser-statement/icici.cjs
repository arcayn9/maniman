"use strict";

const { LayoutError, requireLayout, namedDate, numericDate, minor, safeAmount, lines, cells, normalized,
  pageText, rowRules, verticalRules, ruledTables, sameNumbers, movement } = require("./layouts.cjs");

const headings = { date: "date", mode: "mode", particulars: "description", deposits: "credit", withdrawals: "debit", balance: "balance" };
const savedHeading = "\\bStatement\\s+of\\s+Transactions\\s+in\\s+Savings?\\s+Account\\s+(?:(?:no\\.?|number)\\s*[:.]?\\s*)?"
  + "([X*\\d]+)\\s+in\\s+INR\\s+for\\s+the\\s+period\\s+([A-Za-z]+\\s+\\d{1,2},?\\s+\\d{4})\\s*(?:-|–|to)\\s*"
  + "([A-Za-z]+\\s+\\d{1,2},?\\s+\\d{4})";
const printedPage = /\bPage\s+(\d+)\s+of\s+(\d+)\b/i;
const bank = /\bICICI\s+Bank\b|\b(?:icicibank\.com|icici\.bank\.in)\b/i;
const contact = /^(?:www\.)?(?:icicibank\.com|icici\.bank\.in)\s+Dial\s+your\s+Bank\b/i;
const legend = /^Legends?\s+for\s+transactions\s+in\s+your\s+Account\s+Statement$/i;
const dateLabel = /^(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{4})$/;

function rowY(item) {
  return ((item.top ?? item.y) + (item.bottom ?? item.y)) / 2;
}

function fitsRow(item, top, bottom) {
  if (item.top === undefined || item.bottom === undefined) return true;
  const overlap = Math.min(item.bottom, bottom) - Math.max(item.top, top);
  // Allow for small font descenders and rule thickness. Do not guess when a
  // substantial part of a text run could belong to the adjacent row.
  return overlap >= (item.bottom - item.top) * 0.75;
}

function fieldsFor(values) {
  const fields = values.map(label => headings[normalized(label)]);
  return fields.length === 6 && fields.every(Boolean) && new Set(fields).size === 6 ? fields : null;
}

function findHeader(page) {
  const ruled = ruledTables(page, 6).flatMap(table => {
    const { top, columns, rules } = table;
    const fields = fieldsFor(cells(page.items.filter(item => top < item.y && item.y < rules[1]), columns));
    return fields ? [{ top, bottom: rules[1], columns, fields }] : [];
  });
  requireLayout(ruled.length <= 1, "Multiple ICICI transaction headers need review.");
  if (ruled.length) return ruled[0];
  const painted = page.paths.filter(box => box.fill && box.right - box.left >= 18 &&
    box.bottom - box.top >= 5 && box.bottom - box.top <= 36);
  const byHeight = new Map();
  for (const box of painted) {
    const key = [Math.round(box.top), Math.round(box.bottom)].join(":");
    if (!byHeight.has(key)) byHeight.set(key, []);
    byHeight.get(key).push(box);
  }
  const matches = [];
  function add(top, bottom, columns) {
    const inHeader = page.items.filter(item => item.y > top && item.y <= bottom + 1 && item.x >= columns[0] && item.x < columns.at(-1));
    if (inHeader.some(item => {
      const i = columns.findIndex((left, index) => left <= item.x && item.x < columns[index + 1]);
      return item.x + item.width > columns[i + 1] + 2;
    })) return;
    const fields = fieldsFor(cells(inHeader, columns));
    if (fields && !matches.some(match => Math.abs(match.top - top) <= 1 && sameNumbers(match.columns, columns))) {
      matches.push({ top, bottom, columns, fields });
    }
  }
  for (const boxes of byHeight.values()) {
    if (boxes.length !== 6) continue;
    boxes.sort((a, b) => a.left - b.left);
    if (boxes.slice(1).some((box, i) => box.left - boxes[i].right < -0.5 || box.left - boxes[i].right > 6)) continue;
    const { top, bottom } = boxes[0];
    const columns = [boxes[0].left, ...boxes.slice(1).map((box, i) => (box.left + boxes[i].right) / 2), boxes.at(-1).right];
    add(top, bottom, columns);
  }
  // Some statements paint one header band and draw the narrow dividers over it.
  // Accept that band only if the divider geometry and all six labels agree.
  const dividers = verticalRules(page.paths, 3);
  for (const { top, bottom, left, right } of painted) {
    const separators = [...new Set(dividers.filter(rule => rule.top <= top + 2 && rule.bottom >= bottom - 2
      && left + 3 < rule.x && rule.x < right - 3).map(rule => rule.x))].sort((a, b) => a - b);
    const columns = [left, ...separators, right];
    if (separators.length === 5 && columns.slice(1).every((edge, i) => edge - columns[i] >= 18)) add(top, bottom, columns);
  }
  requireLayout(matches.length <= 1, "Multiple ICICI transaction headers need review.");
  return matches[0];
}

function findFooter(items, start, height) {
  const rows = lines(items);
  for (let index = 0; index < rows.length; index++) {
    const { y, text } = rows[index];
    if (y > start && (contact.test(text) || (/^Sincer(?:e)?ly,?$/i.test(text) && /^Team ICICI Bank$/i.test(rows[index + 1]?.text)))) return y;
  }
  return height;
}

class IciciReader {
  constructor() {
    this.period = null;
    this.account = null;
    this.rows = [];
    this.opening = null;
    this.closing = null;
    this.previous = null;
    this.previousDate = null;
    this.lastBalance = null;
    this.debits = this.credits = 0;
    this.pageTotals = new Set();
    this.ended = this.bankSeen = this.legendSeen = false;
  }

  furniture(text, number) {
    this.bankSeen ||= bank.test(text);
    for (const match of text.matchAll(new RegExp(printedPage, "gi"))) {
      requireLayout(Number(match[1]) === number, "ICICI printed page order does not match the PDF.");
      this.pageTotals.add(Number(match[2]));
    }
    for (const match of text.matchAll(new RegExp(savedHeading, "gi"))) {
      const start = namedDate(match[2]), end = namedDate(match[3]);
      const account = match[1].toUpperCase();
      requireLayout(start <= end && (!this.period || (this.period.start === start && this.period.end === end && this.account === account)),
        "ICICI account or statement period changed between pages.");
      this.period = { start, end };
      this.account = account;
    }
  }

  field(item) {
    const { columns, fields } = this.header;
    return fields[columns.findIndex((left, index) => left <= item.x && item.x < columns[index + 1])];
  }

  continuationRules(items, rules) {
    const anchors = items.filter(item => (this.field(item) === "date" && dateLabel.test(item.text)) ||
      (this.field(item) === "description" && /^total$/i.test(item.text)));
    requireLayout(anchors.length, "A headerless ICICI page has no verified dates or totals.");
    const anchor = Math.min(...anchors.map(rowY));
    const index = rules.findLastIndex(rule => rule <= anchor);
    requireLayout(index >= 0, "The first ICICI continuation row lacks a separator.");
    if (index > 0) {
      const prior = lines(items.filter(item => this.field(item) && rowY(item) >= rules[0] && rowY(item) < rules[index]));
      requireLayout(prior.every(({ text }) => printedPage.test(text) || /^(?:ICICI\s+Bank|(?:www\.)?(?:icicibank\.com|icici\.bank\.in))$/i.test(text)),
        "Unverified content precedes the first ICICI continuation row.");
    }
    return rules.slice(index);
  }

  totalCutoff(items, rules, end) {
    const words = items.filter(item => rowY(item) >= rules[0] && rowY(item) < end && this.field(item));
    for (const item of words) {
      if (this.field(item) !== "description" || !/^total$/i.test(item.text)) continue;
      const row = words.filter(other => Math.abs(other.y - item.y) <= 3);
      const columns = row.map(other => this.field(other));
      if (columns.includes("date") || row.some(other => other !== item && this.field(other) === "description")) continue;
      const line = Math.min(...row.map(rowY));
      const prior = rules[rules.findLastIndex(rule => rule <= rowY(item))];
      if (!words.some(other => prior <= rowY(other) && rowY(other) < line)) return prior;
      if (columns.includes("debit") && columns.includes("credit")) return line;
    }
    return null;
  }

  consume(page, number) {
    const candidate = findHeader(page);
    if (!candidate) {
      requireLayout(!ruledTables(page, 7).some(table => cells(page.items.filter(item => table.top < item.y && item.y < table.rules[1]), table.columns)
        .map(normalized).includes("transactionremarks")), "This ICICI statement changed to an unsupported header.");
      if (lines(page.items).some(({ text }) => legend.test(text))) {
        requireLayout(!page.items.some(item => dateLabel.test(item.text)), "A legend page also contains possible ICICI transaction dates.");
        this.furniture(pageText(page.items), number);
        this.legendSeen = true;
        return;
      }
    }
    requireLayout(!this.legendSeen, "Unexpected ICICI content follows the transaction legend.");
    requireLayout(number > 1 || candidate, "The six-column ICICI Savings header is missing.");
    if (candidate) this.header = candidate;
    else requireLayout(this.size[0] === page.width && this.size[1] === page.height,
      "ICICI continuation dimensions changed.");
    this.size = [page.width, page.height];
    const start = candidate ? candidate.bottom : 0;
    const end = findFooter(page.items, start, page.height);
    const { columns, fields } = this.header;
    let rules = rowRules(page.paths, columns[0], columns.at(-1), start, end);
    if (candidate && !rules.some(rule => Math.abs(rule - start) <= 2)) rules.unshift(start);
    if (!candidate) rules = this.continuationRules(page.items, rules);
    const cutoff = this.totalCutoff(page.items, rules, end);
    if (cutoff !== null) {
      this.ended = true;
      rules = [...rules.filter(rule => rule < cutoff), cutoff];
    }
    requireLayout(rules.length >= (this.ended ? 1 : 2), "ICICI row separators could not be verified.");
    const tableTop = candidate?.top ?? rules[0];
    const tableBottom = rules.at(-1);
    requireLayout(!page.unplacedText?.some(box => box.right >= columns[0] && box.left <= columns.at(-1)
      && box.bottom >= tableTop && box.top < tableBottom), "The ICICI table contains unsupported positioned text.");
    const headerText = pageText(page.items.filter(item => item.y < tableTop));
    this.furniture(headerText, number);
    requireLayout(this.period, "The ICICI Savings statement heading and declared period are missing.");
    if (!this.ended) {
      const remainder = page.items.filter(item => rowY(item) >= rules.at(-1));
      requireLayout(!remainder.some(item => this.field(item) === "date" && dateLabel.test(item.text)),
        "An ICICI transaction date lies outside the table.");
      this.furniture(pageText(remainder), number);
    }
    const groups = rules.slice(1).map(() => []);
    let index = 0;
    for (const item of [...page.items].sort((a, b) => rowY(a) - rowY(b))) {
      const y = rowY(item);
      if (!this.field(item) || y < rules[0]) continue;
      while (index < groups.length && y >= rules[index + 1]) index++;
      if (index === groups.length) break;
      groups[index].push(item);
    }
    const count = this.rows.length;
    let balanceOnly = false;
    const tight = fields.map((field, i) => ["date", "debit", "credit", "balance"].includes(field) ? i : -1);
    let row = 0;
    for (const [band, group] of groups.entries()) {
      if (!group.length) continue;
      row++;
      try {
        requireLayout(group.every(item => fitsRow(item, rules[band], rules[band + 1])),
          "ICICI text crosses a transaction row separator.");
        const values = Object.fromEntries(cells(group, columns, tight).map((cell, i) => [fields[i], cell]));
        requireLayout(Object.entries(values).every(([field, value]) => value.length <= (field === "description" ? 16000 : 512)),
          "An ICICI cell is too long.");
        if (this.unlabelledTotal(values)) {
          this.ended = true;
          break;
        }
        if (/^[BC]\s*\/\s*F$|^Closing Balance$/i.test(values.description)) {
          this.readBalance(values, number);
          balanceOnly = true;
        } else this.readMovement(values, number);
      } catch (error) {
        if (!(error instanceof LayoutError)) throw error;
        throw new LayoutError("Row " + row + " · " + error.message);
      }
    }
    requireLayout(this.rows.length > count || (count && (balanceOnly || this.ended)), "No movements were verified on this ICICI page.");
  }

  unlabelledTotal(values) {
    if (values.date || !/^(?:TOTAL)?$/i.test(values.mode.replace(/\s/g, "")) || !this.debits || !this.credits) return false;
    try {
      return minor(values.debit, "INR") === this.debits && minor(values.credit, "INR") === this.credits
        && minor(values.balance, "INR") === this.previous;
    } catch (error) {
      if (!(error instanceof LayoutError)) throw error;
      return false;
    }
  }

  readBalance(values, page) {
    requireLayout(this.closing === null, "Balance evidence follows the ICICI closing balance.");
    const date = values.date ? numericDate(values.date, this.period, true) : null;
    const balance = minor(values.balance, "INR");
    requireLayout(!minor(values.debit, "INR", true) && !minor(values.credit, "INR", true) && !values.mode,
      "An ICICI carried balance conflicts with its transaction cells.");
    if (/^Closing Balance$/i.test(values.description)) {
      requireLayout(date === this.period.end && balance === this.previous, "The ICICI closing balance does not reconcile.");
      this.closing = balance;
    } else if (this.previous === null && /^B/i.test(values.description)) {
      if (page === 1 || date === this.period.start) this.opening = balance;
      this.previousDate = date;
      this.previous = balance;
    } else requireLayout(balance === this.previous, "ICICI carried balances do not reconcile.");
  }

  readMovement(values, page) {
    requireLayout(this.closing === null, "A movement follows the ICICI closing balance.");
    requireLayout(dateLabel.test(values.date), "An ICICI movement has a missing or invalid date.");
    const date = numericDate(values.date, this.period, true);
    const debit = minor(values.debit, "INR", true), credit = minor(values.credit, "INR", true), balance = minor(values.balance, "INR");
    requireLayout(!this.previousDate || date >= this.previousDate, "ICICI transaction dates go backward.");
    requireLayout(this.previous === null || safeAmount(this.previous - debit + credit) === balance, "ICICI running balances do not reconcile.");
    this.rows.push(movement({ date, description: values.description, sourceMode: values.mode, debit, credit, balance }, page));
    this.debits = safeAmount(this.debits + debit);
    this.credits = safeAmount(this.credits + credit);
    this.previous = this.lastBalance = balance;
    this.previousDate = date;
  }

  finish(pageCount) {
    requireLayout(this.bankSeen && this.rows.length, "ICICI bank identification or movements could not be verified.");
    requireLayout(this.pageTotals.size === 1 && this.pageTotals.has(pageCount), "ICICI printed page count does not match the PDF.");
    return { ...this.period, account: this.account, institution: "ICICI Bank", accountKind: "savings", currency: "INR",
      opening: this.opening, closing: this.ended ? this.lastBalance : this.closing, rows: this.rows };
  }
}

module.exports = { IciciReader };

