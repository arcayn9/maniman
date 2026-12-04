"use strict";

const { LayoutError, requireLayout, numericDate, minor, safeAmount, cells, lines, normalized, rowY, fitsRow,
  ruledTables, sameNumbers, movement } = require("./layouts.cjs");

const bank = /\bState\s+Bank\s+of\s+India\b/i;
const dateLabel = /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/;
const periodLabel = /\bStatement\s*From\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})\s*(?:to|–)\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})/i;
const columnWidths = [55, 55, 150, 50, 80, 80, 85];
const summaryLabel = /\b(?:Account Summary|Statement of Account)\b/i;
const closingPeriod = /^Statement\s*Summary\s*:?\s*(\d{1,2}[/-]\d{1,2}[/-]\d{4})\s+to\s+(\d{1,2}[/-]\d{1,2}[/-]\d{4})$/i;
const closingHeadings = /^broughtforward(?:inr|rs)?drcountcrcounttotaldebits(?:inr|rs)?totalcredits(?:inr|rs)?closingbalance(?:inr|rs)?$/;
const printedPage = /\bPage\s+(?:no\.?\s*)?(\d+)(?:\s+of\s+(\d+))?\b/i;

function isLedger({ columns }) {
  const scale = (columns.at(-1) - columns[0]) / 555;
  return sameNumbers(columns.slice(1).map((edge, i) => (edge - columns[i]) / scale), columnWidths, 3);
}

class SbiReader {
  constructor() {
    this.period = null;
    this.account = null;
    this.rows = [];
    this.opening = null;
    this.previous = null;
    this.previousDate = null;
    this.printedTotal = null;
    this.balancesMatch = true;
    this.closingSummarySeen = false;
  }

  readMetadata(text) {
    const period = periodLabel.exec(text);
    const account = /\bAccount\s*Number\s*:?\s*([X*\d]{4,22})(?![X*\d])/i.exec(text);
    requireLayout(bank.test(text) && period && account && /\bCurrency\s*:?\s*INR\b/i.test(text)
      && !/^\s*(?:Product|Account Type)\s*:?\s*(?:Current|Credit Card|Loan)\b/im.test(text),
    "The SBI savings account, INR currency or statement period could not be verified.");
    const start = numericDate(period[1]), end = numericDate(period[2]);
    requireLayout(start <= end, "The SBI statement period is invalid.");
    this.period = { start, end };
    this.account = account[1];
  }

  consume(page, number) {
    requireLayout(!this.closingSummarySeen, "Unexpected content follows the SBI Statement Summary.");
    requireLayout(page.items.length, "This SBI page has no selectable text. Use a text-based SBI PDF.");
    const tables = ruledTables(page, 7, 25).filter(isLedger);
    requireLayout(tables.length <= 1, "Multiple SBI transaction tables need review.");
    const table = tables[0];
    const outside = page.items.filter(item => !table || rowY(item) < table.top || rowY(item) >= table.bottom);
    const textLines = lines(outside);
    const furniture = textLines.map(line => line.text).join("\n");
    const pageLabel = printedPage.exec(furniture);
    if (pageLabel) {
      requireLayout(Number(pageLabel[1]) === number, "SBI printed page order does not match the PDF.");
      if (pageLabel[2]) {
        const total = Number(pageLabel[2]);
        requireLayout(this.printedTotal === null || total === this.printedTotal, "SBI printed page counts disagree.");
        this.printedTotal = total;
      }
    }
    if (number === 1) this.readMetadata(furniture);
    if (!table) {
      const hasLedgerDate = page.items.some(item => item.x < page.width * 0.15 && dateLabel.test(item.text));
      if (!hasLedgerDate) {
        if (number === 1 && summaryLabel.test(furniture)) return;
        if (this.rows.length && this.isClosingSummary(textLines)) {
          this.closingSummarySeen = true;
          return;
        }
      }
      throw new LayoutError("The seven-column SBI Savings table could not be verified.");
    }
    const { columns, rules } = table;
    const header = cells(page.items.filter(item => rowY(item) >= rules[0] && rowY(item) < rules[1]), columns);
    requireLayout(/^Balance(?:\s*\(INR\))?$/i.test(header.at(-1)) && !header.some(value => dateLabel.test(value)),
      "The SBI Balance column could not be verified.");
    requireLayout(!outside.some(item => columns[0] <= item.x && item.x < columns[1] && dateLabel.test(item.text)),
      "An SBI transaction date lies outside the table.");
    requireLayout(!page.unplacedText?.some(box => box.right >= columns[0] && box.left <= columns.at(-1)
      && box.bottom >= rules[1] && box.top < table.bottom), "The SBI table contains unsupported positioned text.");

    const before = this.rows.length;
    const groups = rules.slice(2).map(() => []);
    let band = 0;
    for (const item of [...page.items].sort((a, b) => rowY(a) - rowY(b))) {
      const y = rowY(item);
      if (item.x < columns[0] || item.x >= columns.at(-1) || y < rules[1]) continue;
      while (band < groups.length && y >= rules[band + 2]) band++;
      if (band === groups.length) break;
      groups[band].push(item);
    }
    for (const [index, group] of groups.entries()) {
      if (!group.length) continue;
      try {
        requireLayout(group.every(item => fitsRow(item, rules[index + 1], rules[index + 2])),
          "SBI text crosses a transaction row separator.");
        this.readRow(cells(group, columns, [0, 1, 2, 3, 4, 5, 6]), number, index + 1);
      } catch (error) {
        if (!(error instanceof LayoutError)) throw error;
        throw new LayoutError("Row " + (index + 1) + " · " + error.message);
      }
    }
    requireLayout(this.rows.length > before, "No movements were verified on this SBI page.");
  }

  isClosingSummary(textLines) {
    const titleIndex = textLines.findIndex(line => closingPeriod.test(line.text));
    if (titleIndex < 0 || !textLines.slice(titleIndex + 1).some(line => closingHeadings.test(normalized(line.text)))) return false;
    const [, from, to] = closingPeriod.exec(textLines[titleIndex].text);
    requireLayout(numericDate(from) === this.period.start && numericDate(to) === this.period.end,
      "The SBI Statement Summary period does not match the ledger.");
    return true;
  }

  readRow([booking, value, description, reference, withdrawal, deposit, running], page, rowNumber) {
    const debit = minor(withdrawal, "INR", true), credit = minor(deposit, "INR", true);
    const balance = minor(running, "INR");
    const date = booking ? numericDate(booking, this.period, true) : null;
    if (!this.rows.length && this.previous === null && !value && !debit && !credit
      && (!reference || reference === "-") && /^(?:Opening Balance|Balance Brought Forward|B\s*\/\s*F)$/i.test(description)) {
      requireLayout(!date || date === this.period.start, "The SBI opening balance has an unexpected date.");
      this.opening = this.previous = balance;
      return;
    }
    requireLayout(date && (!this.previousDate || date >= this.previousDate), "SBI transaction dates are missing or go backward.");
    const valueDate = value && value !== "-" ? numericDate(value, this.period) : null;
    const row = movement({ date, valueDate, description, debit, credit, balance, reference: reference === "-" ? "" : reference }, page);
    if (this.previous !== null && safeAmount(this.previous - debit + credit) !== balance) {
      this.balancesMatch = false;
      row.issues = [{ code: "sbi_running_balance_mismatch", severity: "warning",
        message: "Page " + page + ", table row " + rowNumber + " does not reconcile with the preceding running balance. Compare it with the PDF." }];
    }
    this.rows.push(row);
    this.previous = balance;
    this.previousDate = date;
  }

  finish(pageCount) {
    requireLayout(this.period && this.rows.length, "No SBI Savings transactions could be verified.");
    requireLayout(this.printedTotal === null || this.printedTotal === pageCount, "SBI printed page count does not match the PDF.");
    const issues = [];
    if (!this.balancesMatch) {
      issues.push({ code: "sbi_unverified_balances", severity: "warning",
        message: "SBI running balances did not reconcile. Balance checkpoints and daily balance evidence are unavailable for this import." });
      for (const row of this.rows) row.balance = null;
    }
    return { ...this.period, account: this.account, institution: "State Bank of India", accountKind: "savings", currency: "INR",
      opening: this.balancesMatch ? this.opening : null, closing: this.balancesMatch ? this.previous : null, rows: this.rows, issues };
  }
}

module.exports = { SbiReader };
