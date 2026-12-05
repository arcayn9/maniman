"use strict";

const { currencyExponent } = require("../../lib/statement-contract.js");

const profiles = Object.freeze({
  hdfc: "hdfc-bank-columns-v1",
  icici: "icici-savings-mode-columns-v1",
  sbi: "sbi-savings-columns-v1",
  hdfcCard: "hdfc-credit-card-billing-v1"
});
const limits = Object.freeze({ bytes: 25 * 1024 * 1024, pages: 200, characters: 2_000_000, paths: 5_000 });
const months = "january february march april may june july august september october november december".split(" ");

class LayoutError extends Error {}

function requireLayout(ok, message) {
  if (!ok) throw new LayoutError(message);
}

function dateValue(year, month, day) {
  const iso = [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
  const date = new Date(iso + "T00:00:00Z");
  return Number.isFinite(+date) && year > 0 && date.toISOString().slice(0, 10) === iso ? iso : null;
}

function numericDate(value, period, booking = false) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const local = /^(\d{1,2})([./-])(\d{1,2})\2(\d{2}|\d{4})$/.exec(value);
  let candidates = [];
  if (iso) candidates = [dateValue(+iso[1], +iso[2], +iso[3])];
  else if (local) {
    const year = Number(local[4]);
    if (local[4].length === 4) candidates = [dateValue(year, +local[3], +local[1])];
    else if (period) {
      const first = Number(period.start.slice(0, 4)) - 1;
      const last = Number(period.end.slice(0, 4)) + 1;
      for (let possible = Math.ceil((first - year) / 100) * 100 + year; possible <= last; possible += 100) {
        candidates.push(dateValue(possible, +local[3], +local[1]));
      }
    }
  }
  candidates = candidates.filter(date => date && (!booking || (date >= period.start && date <= period.end)));
  requireLayout(candidates.length === 1, "A date is invalid, ambiguous or outside the statement period.");
  return candidates[0];
}

function namedDate(value) {
  const [name, day, year] = value.replace(",", "").toLowerCase().split(/\s+/);
  const month = months.findIndex(candidate => name === candidate || name === candidate.slice(0, 3)) + 1;
  const date = dateValue(+year, month, +day);
  requireLayout(date, "The statement period is invalid.");
  return date;
}

function minor(value, currency, optional = false) {
  let text = value.trim();
  if (optional && ["", "-", "—"].includes(text)) return 0;
  let exponent;
  try { exponent = currencyExponent(currency); }
  catch (_) { throw new LayoutError("The statement currency is unsupported."); }
  text = text.replace(/^(?:INR|USD|EUR|GBP|AUD|CAD|SGD|JPY|KWD|BHD|Rs\.?|₹)\s*/i, "");
  let negative = text.startsWith("(") && text.endsWith(")");
  if (negative) text = text.slice(1, -1).trim();
  const suffix = /\s*(DR|CR)$/i.exec(text);
  if (suffix) {
    negative ||= suffix[1].toUpperCase() === "DR";
    text = text.slice(0, suffix.index).trim();
  }
  const match = /^([+-]?)(\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.(\d+))?$/.exec(text);
  const fractional = (match?.[3] || "").replace(/0+$/, "");
  requireLayout(match && fractional.length <= exponent && text.length <= 48, "A monetary cell is invalid.");
  const magnitude = BigInt(match[2].replaceAll(",", "") + fractional.padEnd(exponent, "0"));
  const amount = Number(match[1] === "-" || negative ? -magnitude : magnitude);
  requireLayout(Number.isSafeInteger(amount), "A monetary cell exceeds the supported range.");
  return amount;
}

function safeAmount(amount) {
  requireLayout(Number.isSafeInteger(amount), "Statement totals exceed the supported amount range.");
  return amount;
}

function lines(items) {
  const grouped = [];
  for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
    if (!grouped.length || item.y - grouped.at(-1)[0].y > 2) grouped.push([]);
    grouped.at(-1).push(item);
  }
  return grouped.map(group => ({
    y: group[0].y,
    text: group.sort((a, b) => a.x - b.x).map(item => item.text).join(" ")
  }));
}

const cellText = items => lines(items).map(line => line.text).join(" ");
const normalized = text => text.toLowerCase().replace(/[^a-z]/g, "");
const sameNumbers = (a, b, tolerance = 1) => a.length === b.length && a.every((value, i) => Math.abs(value - b[i]) <= tolerance);
const pageText = items => lines(items).map(line => line.text).join("\n");

function rowY(item) {
  return ((item.top ?? item.y) + (item.bottom ?? item.y)) / 2;
}

function fitsRow(item, top, bottom) {
  if (item.top === undefined || item.bottom === undefined) return true;
  const overlap = Math.min(item.bottom, bottom) - Math.max(item.top, top);
  // Small descenders can touch a rule. A substantial overlap is ambiguous.
  return overlap >= (item.bottom - item.top) * 0.75;
}

function cells(items, columns, tight = []) {
  const bands = columns.slice(0, -1).map(() => []);
  for (const item of items) {
    const index = columns.findIndex((left, i) => left <= item.x && item.x < columns[i + 1]);
    if (index < 0) continue;
    if (tight.includes(index)) requireLayout(item.x + item.width <= columns[index + 1] + 2,
      "A date, reference or amount crosses its labelled column.");
    bands[index].push(item);
  }
  return bands.map(cellText);
}

function rowRules(paths, left, right, from = 0, to = Infinity) {
  const spans = new Map();
  for (const path of paths) {
    const top = Math.round((path.top + path.bottom) * 5) / 10;
    if (path.bottom - path.top > 1.25 || path.right - path.left < 3 || top < from - 1.5 || top >= to) continue;
    if (!spans.has(top)) spans.set(top, []);
    spans.get(top).push([path.left, path.right]);
  }
  const rules = [];
  for (const [top, segments] of [...spans].sort((a, b) => a[0] - b[0])) {
    let end = left, cover = 0;
    for (const [lo, hi] of segments.sort((a, b) => a[0] - b[0])) {
      const start = Math.max(lo, end);
      const stop = Math.min(hi, right);
      if (stop > start) {
        cover += stop - start;
        end = stop;
      }
    }
    if (cover >= (right - left) * 0.94 && (!rules.length || top - rules.at(-1) > 1)) rules.push(top);
  }
  return rules;
}

function verticalRules(paths, maxWidth = 1.25) {
  const segments = paths.filter(path => path.right - path.left <= maxWidth && path.bottom - path.top >= 3)
    .map(({ left, right, top, bottom }) => ({ x: (left + right) / 2, top, bottom }))
    .sort((a, b) => a.x - b.x || a.top - b.top);
  const columns = [];
  for (const segment of segments) {
    if (!columns.length || segment.x - columns.at(-1)[0].x > 1) columns.push([]);
    columns.at(-1).push(segment);
  }
  return columns.flatMap(column => {
    const merged = [];
    const x = Math.round(column.reduce((sum, part) => sum + part.x, 0) / column.length * 10) / 10;
    for (const { top, bottom } of column.sort((a, b) => a.top - b.top)) {
      if (!merged.length || top - merged.at(-1).bottom > 2) merged.push({ x, top, bottom });
      else merged.at(-1).bottom = Math.max(bottom, merged.at(-1).bottom);
    }
    return merged;
  });
}

function ruledTables(page, columnCount, minVerticalHeight = 0) {
  const groups = [];
  const vertical = verticalRules(page.paths).filter(rule => rule.bottom - rule.top >= minVerticalHeight);
  for (const rule of vertical.sort((a, b) => a.top - b.top)) {
    if (!groups.length || rule.top - groups.at(-1)[0].top > 2) groups.push([]);
    groups.at(-1).push(rule);
  }
  const candidates = [];
  for (const group of groups) {
    const columns = [...new Set(group.map(rule => rule.x))].sort((a, b) => a - b);
    if (columns.length !== columnCount + 1) continue;
    const top = group[0].top;
    // The outside border may continue into the footer; the inner dividers
    // establish the end of the complete set of columns.
    const bottom = Math.min(...group.map(rule => rule.bottom));
    const rules = rowRules(page.paths, columns[0], columns.at(-1), top, bottom + 2);
    if (rules.length >= 2 && Math.abs(rules[0] - top) <= 2 && Math.abs(rules.at(-1) - bottom) <= 2) {
      candidates.push({ top: rules[0], bottom: rules.at(-1), columns, rules });
    }
  }
  return candidates;
}

function movement({ date, description, debit, credit, balance, valueDate = null, reference = "", sourceMode = "" }, page) {
  requireLayout(description && description.length <= 16000 && reference.length <= 512 && sourceMode.length <= 512,
    "A movement has a missing or overlong cell.");
  requireLayout(debit >= 0 && credit >= 0 && (debit > 0) !== (credit > 0), "A movement has ambiguous debit and credit cells.");
  return { date, description, debit, credit, balance, valueDate, reference, sourceMode, page };
}

function maskAccount(value) {
  const digits = (value || "").replace(/\D/g, "");
  return digits.length >= 4 ? "XXXX" + digits.slice(-4) : null;
}

async function readStatement({ getPage, pageCount, profile, fingerprint }) {
  requireLayout(Number.isSafeInteger(pageCount) && pageCount > 0 && pageCount <= limits.pages,
    "The PDF exceeds the 200-page conversion limit.");
  requireLayout(/^[a-f0-9]{64}$/.test(fingerprint), "The document fingerprint could not be calculated.");
  const parse = { [profiles.hdfc]: () => new (require("./hdfc.cjs").HdfcReader)(),
    [profiles.icici]: () => new (require("./icici.cjs").IciciReader)(),
    [profiles.sbi]: () => new (require("./sbi.cjs").SbiReader)(),
    [profiles.hdfcCard]: () => new (require("./hdfc-card.cjs").HdfcCardReader)() }[profile];
  requireLayout(typeof parse === "function" && Object.values(profiles).includes(profile), "Choose a supported bank statement layout.");
  const reader = parse();
  let characters = 0;
  for (let number = 1; number <= pageCount && !reader.ended; number++) {
    const page = await getPage(number);
    characters += page.characters ?? page.items.reduce((sum, item) => sum + item.text.length, 0);
    requireLayout(characters <= limits.characters && page.paths.length <= limits.paths, "The PDF exceeds the local text or geometry limit.");
    try { reader.consume(page, number); }
    catch (error) {
      if (!(error instanceof LayoutError)) throw error;
      throw new LayoutError("Page " + number + " · " + error.message);
    }
  }
  return statementDocument(reader.finish(pageCount), profile, fingerprint, pageCount);
}

function statementDocument(result, profile, fingerprint, pageCount) {
  const { institution, currency, accountKind, start, end, opening, closing, rows } = result;
  const maskedIdentifier = maskAccount(result.account);
  const documentId = "sha256:" + fingerprint;
  // Match Python's canonical coordinates for cross-converter reimports.
  const metadataLines = 3 + Number(Boolean(maskedIdentifier)) + Number(accountKind !== "unknown") +
    Number(opening !== null) + Number(closing !== null);
  const counted = new Map();
  const transactions = rows.map(tx => {
    const count = (counted.get(tx.page) || 0) + 1;
    counted.set(tx.page, count);
    const row = metadataLines + 1 + count;
    const paymentRail = ["UPI", "IMPS", "NEFT", "RTGS"].find(rail => new RegExp("\\b" + rail + "\\b", "i").test(tx.description)) || null;
    return {
      observationId: documentId + ":p" + tx.page + ":r" + row, sourceTransactionId: null, transactionDate: tx.date,
      postingDate: null, valueDate: tx.valueDate, description: tx.description, direction: tx.debit ? "debit" : "credit",
      amountMinor: tx.debit || tx.credit, currency, runningBalanceMinor: tx.balance,
      references: tx.reference ? [{ type: "bank_reference", value: tx.reference }] : [],
      hints: { paymentRail, transactionApp: null, counterparty: null, ...(tx.sourceMode ? { sourceMode: tx.sourceMode } : {}) },
      sourceLocation: { page: tx.page, row }, issues: tx.issues || []
    };
  });
  const dates = transactions.map(tx => tx.transactionDate).sort();
  return {
    format: "maniman.statement", schemaVersion: "1.0",
    source: { documentId, documentFingerprint: documentId, converter: "maniman-browser-pdf", converterVersion: "0.1.0",
      profile, extractionMethod: "pdf_text", pageCount, synthetic: false },
    institution: { name: institution, code: null, country: null, status: "extracted", evidence: { page: 1, text: "Bank: " + institution } },
    statements: [{ statementId: documentId + ":s1", sourceKind: accountKind === "credit_card" ? "card_statement" : "bank_statement",
      account: { kind: accountKind, maskedIdentifier, currency },
      period: { start, end, status: "extracted", evidence: { page: 1, text: "Statement Period: " + start + " to " + end } },
      ...(result.cardBill && Object.values(result.cardBill).some(value => value !== null) ? { cardBill: result.cardBill } : {}),
      balances: opening === null && closing === null ? null : {
        signConvention: accountKind === "credit_card" ? "positive_liability_balance" : "positive_asset_balance",
        ...(result.rounding ? { rounding: result.rounding } : {}),
        opening: opening === null ? null : { date: start, amountMinor: opening, position: "start" },
        closing: closing === null ? null : { date: end, amountMinor: closing, position: "end" }
      },
      observedTransactionRange: { start: dates[0], end: dates.at(-1) },
      extraction: { status: "complete", transactionRowCount: transactions.length, excludedRows: [], issues: result.issues || [] },
      transactions
    }],
    issues: maskedIdentifier ? [] : [{ code: "account_unknown", message: "Choose the account in Maniman; no account identifier was extracted.", severity: "warning" }]
  };
}

module.exports = { profiles, limits, LayoutError, requireLayout, numericDate, namedDate, minor, safeAmount,
  lines, cellText, cells, normalized, sameNumbers, pageText, rowY, fitsRow, rowRules, verticalRules, ruledTables, movement, readStatement };

