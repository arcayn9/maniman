const test = require("node:test");
const assert = require("node:assert/strict");
const { profiles, minor, readStatement } = require("../tools/browser-statement/layouts.cjs");
const { validateStatementDocument } = require("../lib/statement-contract.js");

const hdfc = require("./fixtures/converter/hdfc-savings/layout.json");
const expectedHdfc = require("./fixtures/converter/hdfc-savings/expected.json");
const icici = require("./fixtures/converter/icici-savings/mode-columns.json");
const hash = "0123456789abcdef".repeat(4);

function positioned(page, layout, pageNumber) {
  if (!page) throw Error("A supplementary page should not be parsed");
  const items = [], paths = [];
  const add = (x, y, text) => items.push({ text, x, y, width: 0 });
  const rule = (left, right, top, bottom, fill = false) => paths.push({ left, right, top, bottom, fill });
  const columns = layout.boundaries.map(x => x + (page.columnOffset || 0));
  const left = columns[0], right = columns.at(-1);
  const top = page.tableTop ?? 235, bottom = page.tableBottom ?? 620, headerBottom = page.headerBottom ?? top + 20;
  (page.metadata || layout.metadata).forEach((text, i) => add(30, 42 + i * 16, text));
  if (page.pageStamp !== false) add(550, 42, "Page No : " + pageNumber);
  if (page.headerFills) columns.slice(0, -1).forEach((x, i) => rule(x + 1, columns[i + 1] - 1, top, headerBottom, true));
  else columns.forEach(x => rule(x, x, top, page.bodyVertical === false ? headerBottom : bottom));
  if (!page.legendOnly) [top, bottom].forEach(y => rule(left, right, y, y));
  if (page.headers) {
    if (!page.headerFills) rule(left, right, headerBottom, headerBottom);
    layout.columns.forEach((label, i) => label.split("\n").forEach((text, n) => add(columns[i] + 2, top + 13 + 8 * n, text)));
  }
  (page.bodyRules || []).forEach(y => rule(left, right, y, y));
  for (const segment of page.segments) {
    segment.cells.forEach((cell, i) => cell.split("\n").forEach((text, line) => {
      if (text) add(columns[i] + (page.columnPadding?.[i] ?? 3),
        segment.top + (segment.columnOffsets?.[i] || 0) + 12 * line, text);
    }));
  }
  (page.summary || []).forEach((text, i) => add(30, 660 + i * 14, text));
  add(30, 804, layout.footer);
  return { items, paths, width: 638, height: 842 };
}

function convert(layout, profile, getPage = number => positioned(layout.pages[number - 1], layout, number)) {
  return readStatement({ profile, pageCount: layout.pages.length, fingerprint: hash, getPage });
}

test("browser HDFC geometry preserves wrapped narration, amounts, exact reference IDs and balances", async () => {
  const result = await convert(hdfc, profiles.hdfc);
  assert.equal(validateStatementDocument(result).valid, true);
  const section = result.statements[0];
  assert.equal(section.account.maskedIdentifier, expectedHdfc.maskedIdentifier);
  assert.equal(section.balances.opening.amountMinor, expectedHdfc.summary.openingMinor);
  assert.equal(section.balances.closing.amountMinor, expectedHdfc.summary.closingMinor);
  assert.deepEqual(section.transactions.map(tx => ({
    transactionDate: tx.transactionDate, valueDate: tx.valueDate, direction: tx.direction, amountMinor: tx.amountMinor,
    runningBalanceMinor: tx.runningBalanceMinor, description: tx.description, reference: tx.references[0].value,
    anchorPage: tx.sourceLocation.page
  })), expectedHdfc.transactions.map(({ narrationPages, ...row }) => row));
  assert.equal(section.transactions[0].observationId, "sha256:" + hash + ":p1:r9");
  await assert.rejects(convert(hdfc, profiles.icici), /ICICI Savings header is missing/);
});

test("browser ICICI detects the carried balance and a whitespace-separated total without reading supplementary pages", async () => {
  const baseline = await convert(icici, profiles.icici);
  assert.equal(validateStatementDocument(baseline).valid, true);
  assert.deepEqual(baseline.statements[0].transactions.map(row => [row.direction, row.amountMinor, row.runningBalanceMinor]), [
    ["debit", 15975, 84025], ["credit", 6000, 90025], ["debit", 1000, 89025], ["credit", 200, 89225]
  ]);
  assert.equal(baseline.statements[0].balances.opening.amountMinor, 100000);
  assert.equal(baseline.statements[0].balances.closing.amountMinor, 89225);
  assert.equal(baseline.statements[0].transactions[1].hints.sourceMode, "MOBILE BANKING");
  const layout = structuredClone(icici);
  layout.pages = [layout.pages[0], null, null];
  layout.pages[0].tableBottom = 402;
  layout.pages[0].segments.push({ top: 368, cells: ["", "", "TOTAL", "unreadable", "159.75", ""] });
  layout.pages[0].segments.push({ top: 387, cells: ["31-01-2026", "", "SYNTHETIC SUPPLEMENT", "99.99", "", "999.00"] });
  const result = await convert(layout, profiles.icici);
  assert.equal(result.source.pageCount, 3);
  assert.equal(result.statements[0].transactions.length, 2);
  assert.equal(result.statements[0].balances.closing.amountMinor, 90025);
});

test("invalid money and mismatched statement balances fail without exposing cell contents", async () => {
  assert.equal(minor("₹1,15,889.100", "INR"), 11588910);
  assert.equal(minor("50.00 DR", "INR"), -5000);
  assert.throws(() => minor("27.005", "INR"), /monetary cell/);
  await assert.rejects(convert(icici, profiles.icici, number => {
    const page = positioned(icici.pages[number - 1], icici, number);
    if (number === 1) page.items.find(item => item.text === "159.75").text = "159.76";
    return page;
  }), /Page 1 · Row 2 · ICICI running balances do not reconcile/);
});
