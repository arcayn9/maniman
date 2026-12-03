"use strict";

const { requireLayout, numericDate, minor, safeAmount, lines, cells, normalized, sameNumbers,
  pageText, ruledTables, movement } = require("./layouts.cjs");
const header = ["date", "narration", "chqrefno", "valuedt", "withdrawalamt", "depositamt", "closingbalance"];
const hdfcDate = /^\d{2}\/\d{2}\/(?:\d{2}|\d{4})$/;
const bank = /\bHDFC\s*BANK\s*LIMITED\b/i;

class HdfcReader {
  constructor() {
    this.metadata = {};
    this.rows = [];
    this.summary = null;
    this.columns = null;
  }

  readMetadata(items) {
    const text = pageText(items);
    for (const [key, expression] of [
      ["currency", /\bCurrency\s*:\s*([A-Z]{3})\b/gi],
      ["account", /\bAccount\s*(?:No\.?|Number)\s*:\s*([X*\d]+)\b/gi],
      ["kind", /\bAccount\s*Type\s*:\s*(savings|current|checking|credit\s*card)\b/gi]
    ]) {
      for (const match of text.matchAll(expression)) {
        const value = key === "kind" ? match[1].toLowerCase() : match[1].toUpperCase();
        requireLayout(!this.metadata[key] || this.metadata[key] === value, "HDFC account or currency changed between pages.");
        this.metadata[key] = value;
      }
    }
    for (const match of text.matchAll(/\b(?:Statement\s*)?From\s*:\s*(\d{2}\/\d{2}\/\d{4})\s+To\s*:\s*(\d{2}\/\d{2}\/\d{4})/gi)) {
      const start = numericDate(match[1]), end = numericDate(match[2]);
      requireLayout(start <= end && (!this.metadata.start || (start === this.metadata.start && end === this.metadata.end)),
        "The HDFC statement period is invalid or changed between pages.");
      this.metadata.start = start;
      this.metadata.end = end;
    }
    requireLayout(this.metadata.start && this.metadata.currency, "HDFC needs a declared statement period and currency.");
    requireLayout(!/^credit\s*card$/.test(this.metadata.kind || ""), "Choose an HDFC Savings statement.");
  }

  readSummary(items) {
    const footer = lines(items);
    const markers = footer.map((line, index) => normalized(line.text) === "statementsummary" ? index : -1).filter(index => index !== -1);
    if (!markers.length) return;
    requireLayout(markers.length === 1, "Multiple HDFC summaries need review.");
    const summary = footer.slice(markers[0] + 1, markers[0] + 3).map(line => line.text);
    requireLayout(summary.length === 2, "The HDFC summary is incomplete.");
    const values = normalized(summary[0]) === "openingbalancedrcountcrcountdebitscreditsclosingbal"
      ? summary[1].split(/\s+/)
      : /^Opening Balance ([\d,.]+)\s+Dr Count (\d+)\s+Cr Count (\d+)\s+Debits ([\d,.]+)\s+Credits ([\d,.]+)\s+Closing Balance ([\d,.]+)$/i
        .exec(summary.join(" "))?.slice(1);
    requireLayout(values?.length === 6 && /^\d+$/.test(values[1]) && /^\d+$/.test(values[2]),
      "The HDFC summary format needs review.");
    const money = amount => minor(amount, this.metadata.currency);
    this.summary = { opening: money(values[0]), debitCount: Number(values[1]), creditCount: Number(values[2]),
      debits: money(values[3]), credits: money(values[4]), closing: money(values[5]) };
  }

  consume(page, number) {
    requireLayout(!this.summary, "The HDFC summary appeared before the final page.");
    requireLayout(!page.unplacedText?.length, "The PDF contains unsupported positioned text.");
    const tables = ruledTables(page, 7);
    requireLayout(tables.length === 1, "The seven-column HDFC table is missing or ambiguous.");
    const { columns, top, bottom, rules } = tables[0];
    const headerCells = cells(page.items.filter(item => item.y > top && item.y < rules[1]), columns).map(normalized);
    const hasHeader = header.every((label, index) => headerCells[index] === label);
    requireLayout(number !== 1 || (hasHeader && rules.length >= 3), "The first HDFC page needs a recognized table header.");
    if (this.columns) {
      requireLayout(sameNumbers(this.columns, columns) && sameNumbers(this.size, [page.width, page.height]),
        "The HDFC continuation columns changed.");
    }
    this.columns = columns;
    this.size = [page.width, page.height];
    requireLayout(bank.test(pageText(page.items.filter(item => item.y < top || item.y > bottom))), "HDFC bank identity is missing on this page.");
    this.readMetadata(page.items.filter(item => item.y < top));
    const start = hasHeader ? rules[1] : top;
    const body = page.items.filter(item => start < item.y && item.y < bottom);
    const column = item => columns.findIndex((left, i) => left <= item.x && item.x < columns[i + 1]);
    const bodyColumns = body.map(column);
    for (let index = 0; index < body.length; index++) {
      const item = body[index], band = bodyColumns[index];
      requireLayout(band >= 0, "Unexpected HDFC content beside the transaction table.");
      if (item.x + item.width <= columns[band + 1] + 1) continue;
      const separatedReference = band === 1 && body.some((other, i) =>
        bodyColumns[i] === 2 && Math.abs(other.y - item.y) <= 2 && other.x > item.x + item.width);
      requireLayout(separatedReference, "HDFC text crosses a transaction column.");
    }
    requireLayout(!page.items.some(item => item.y > bottom && column(item) === 0 && hdfcDate.test(item.text)),
      "An HDFC transaction date lies outside the table.");
    const anchors = body.filter((item, i) => bodyColumns[i] === 0 && hdfcDate.test(item.text)).sort((a, b) => a.y - b.y);
    requireLayout(anchors.length && anchors.every((anchor, i) => !i || anchor.y - anchors[i - 1].y > 2),
      "HDFC transaction boundaries are incomplete or ambiguous.");
    const groups = anchors.map(() => []);
    const leading = [];
    let anchorIndex = -1;
    for (const item of [...body].sort((a, b) => a.y - b.y)) {
      while (anchors[anchorIndex + 1]?.y <= item.y + 1) anchorIndex++;
      (groups[anchorIndex] || leading).push(item);
    }
    if (leading.length) {
      requireLayout(this.rows.length && leading.every(item => [1, 2].includes(column(item))),
        "An HDFC continuation is missing its preceding movement.");
      const continued = cells(leading, columns);
      for (const index of [1, 2]) if (continued[index]) this.rows.at(-1).cells[index] += " " + continued[index];
    }
    for (const group of groups) this.rows.push({ page: number, cells: cells(group, columns) });
    this.readSummary(page.items.filter(item => item.y > bottom));
  }

  finish() {
    const { summary, metadata } = this;
    requireLayout(summary && this.rows.length, "The HDFC final summary or transactions are missing.");
    let current = summary.opening, debits = 0, credits = 0, debitCount = 0, creditCount = 0;
    const money = (value, optional) => minor(value, metadata.currency, optional);
    const rows = this.rows.map(({ page, cells: values }) => {
      requireLayout(values.every((value, index) => !value.includes("|") && value.length <= (index === 1 ? 16000 : 512)),
        "An HDFC cell contains unsupported or overlong content.");
      const [date, description, reference, valueDate, d, c, running] = values;
      const debit = money(d, true), credit = money(c, true), balance = money(running);
      const row = movement({ date: numericDate(date, metadata, true), description, reference,
        valueDate: numericDate(valueDate, metadata), debit, credit, balance }, page);
      requireLayout(safeAmount(current - debit + credit) === balance, "HDFC running balances do not reconcile.");
      current = balance;
      debits = safeAmount(debits + debit);
      credits = safeAmount(credits + credit);
      debitCount += Number(debit > 0);
      creditCount += Number(credit > 0);
      return row;
    });
    requireLayout(debits === summary.debits && credits === summary.credits && current === summary.closing
      && debitCount === summary.debitCount && creditCount === summary.creditCount,
    "HDFC transactions do not match the printed summary.");
    return { ...metadata, institution: "HDFC BANK LIMITED", accountKind: metadata.kind || "unknown",
      opening: summary.opening, closing: summary.closing, rows };
  }
}

module.exports = { HdfcReader };

