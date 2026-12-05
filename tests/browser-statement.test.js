const test = require("node:test");
const assert = require("node:assert/strict");
const { profiles, minor, readStatement } = require("../tools/browser-statement/layouts.cjs");
const { pagePaths } = require("../tools/browser-statement/geometry.cjs");
const { readPage } = require("../tools/browser-statement/frame.cjs");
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

test("ICICI keeps a wrapped narration with its movement when the baseline touches the next row", async () => {
  async function loadPage(number, baseline) {
    const page = positioned(icici.pages[number - 1], icici, number);
    const items = page.items.map(({ text, x, y, width }) => ({
      str: text,
      transform: [8, 0, 0, 8, x, page.height - (text === "January order 2" ? baseline : y)],
      width,
      fontName: "synthetic"
    }));
    const positionedPage = await readPage({ getPage: async () => ({
      view: [0, 0, page.width, page.height], rotate: 0, userUnit: 1,
      getTextContent: async () => ({ items, styles: { synthetic: { ascent: 0.8, descent: -0.2 } } }),
      getOperatorList: async () => ({ fnArray: [], argsArray: [] }), cleanup() {}
    }) }, {}, number);
    return { ...positionedPage, paths: page.paths };
  }
  const result = await convert(icici, profiles.icici, number => loadPage(number, 316));
  const [debit, credit] = result.statements[0].transactions;
  assert.deepEqual([debit, credit].map(({ description, amountMinor, runningBalanceMinor }) =>
    [description, amountMinor, runningBalanceMinor]), [
    ["SYNTHETIC SHOP / ACCOUNT 000012341234 order 44 | sample January order 2", 15975, 84025],
    ["MMT/IMPS/000123456789/Invented refund", 6000, 90025]
  ]);
  await assert.rejects(convert(icici, profiles.icici, number => loadPage(number, 318)),
    /Page 1 · Row 2 · ICICI text crosses a transaction row separator/);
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

test("HDFC accepts joined thin filled rules and stops at the end of the complete seven-column grid", async () => {
  const result = await convert(hdfc, profiles.hdfc, number => {
    const page = positioned(hdfc.pages[number - 1], hdfc, number);
    const columns = hdfc.boundaries;
    page.paths = page.paths.flatMap(path => {
      if (path.left === path.right) {
        const parts = [];
        const bottom = number === 3 && [columns[0], columns.at(-1)].includes(path.left) ? path.bottom + 110 : path.bottom;
        for (let y = path.top; y < bottom; y += 13) {
          parts.push({ left: path.left - 0.28, right: path.right + 0.28, top: y, bottom: Math.min(y + 13, bottom), fill: true });
        }
        return parts;
      }
      return columns.slice(0, -1).map((left, index) => ({
        left, right: columns[index + 1] - 0.56, top: path.top - 0.28, bottom: path.bottom + 0.28, fill: true
      }));
    });
    return page;
  });
  assert.equal(result.statements[0].transactions.length, 6);
  assert.equal(result.statements[0].balances.closing.amountMinor, expectedHdfc.summary.closingMinor);
});

test("PDF.js compound fill paths preserve each ICICI header cell", async () => {
  const ops = { constructPath: 91, fill: 22, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75 };
  const result = await convert(icici, profiles.icici, number => {
    const page = positioned(icici.pages[number - 1], icici, number);
    const headerBoxes = page.paths.filter(path => path.fill);
    if (!headerBoxes.length) return page;
    const coordinates = headerBoxes.flatMap(({ left, right, top, bottom }) => [
      0, left - 10, page.height - top, 1, right - 10, page.height - top,
      1, right - 10, page.height - bottom, 1, left - 10, page.height - bottom, 4
    ]);
    const reconstructed = pagePaths({
      fnArray: [ops.paintFormXObjectBegin, ops.constructPath, ops.paintFormXObjectEnd],
      argsArray: [[[1, 0, 0, 1, 10, 0], null], [ops.fill, [new Float32Array(coordinates)], [0, 0, 600, 800]], null]
    }, ops, page.height);
    assert.deepEqual(reconstructed, headerBoxes);
    return { ...page, paths: [...page.paths.filter(path => !path.fill), ...reconstructed] };
  });
  assert.equal(result.statements[0].transactions.length, 4);
  assert.equal(result.statements[0].balances.closing.amountMinor, 89225);
});

test("ICICI verifies a single painted header band against all five dividers and six labels", async () => {
  function loadPage(number, withDividers) {
    const page = positioned(icici.pages[number - 1], icici, number);
    const header = page.paths.filter(path => path.fill);
    if (!header.length) return page;
    const { top, bottom } = header[0];
    const strip = { left: header[0].left, right: header.at(-1).right, top, bottom, fill: true };
    const dividers = icici.boundaries.slice(1, -1).map(x => ({ left: x - 1, right: x + 1, top, bottom, fill: true }));
    const thinRules = page.paths.filter(path => !path.fill).map(path => path.left !== path.right
      ? { ...path, top: path.top - 0.32, bottom: path.bottom + 0.32, fill: true } : path);
    return { ...page, paths: [...thinRules, strip, ...(withDividers ? dividers : [])] };
  }
  const result = await convert(icici, profiles.icici, number => loadPage(number, true));
  assert.equal(result.statements[0].transactions.length, 4);
  await assert.rejects(convert(icici, profiles.icici, number => loadPage(number, false)), /ICICI Savings header is missing/);
});

test("ICICI reads italic lines and accepts rotated decoration only outside the transaction table", async () => {
  function loadPage(number, overlapping = false) {
    const layout = positioned(icici.pages[number - 1], icici, number);
    const text = layout.items.map(({ text, x, y, width }) => ({
      str: text, transform: [8, 0, 2, 8, x, layout.height - y], width
    }));
    if (number === 1) {
      text.push({ str: "Brand", transform: [0, 8, -8, 0, 14, 750], width: 24 });
      if (overlapping) {
        text.push({ str: "Synthetic text", transform: [0, 8, -8, 0, 180, layout.height - 270], width: 20 });
      }
    }
    return readPage({ getPage: async () => ({
      view: [0, 0, layout.width, layout.height], rotate: 0, userUnit: 1,
      getTextContent: async () => ({ items: text }),
      getOperatorList: async () => ({ fnArray: [], argsArray: [] }), cleanup() {}
    }) }, {}, number).then(page => ({ ...page, paths: layout.paths }));
  }
  const first = await loadPage(1);
  assert.equal(first.characters, first.items.reduce((count, item) => count + item.text.length, 0) + "Brand".length);
  assert.equal(first.unplacedText.length, 1);
  const baseline = await convert(icici, profiles.icici);
  assert.deepEqual(await convert(icici, profiles.icici, loadPage), baseline);
  await assert.rejects(convert(icici, profiles.icici, number => loadPage(number, true)),
    /Page 1 · The ICICI table contains unsupported positioned text/);
});

const sbi = {
  boundaries: [20, 75, 130, 280, 330, 410, 490, 575],
  metadata: ["State Bank of India", "Account Number : 000000128741", "Currency : INR", "Statement From : 01-01-2026 to 31-01-2026"],
  columns: ["Txn Date", "Value Date", "Description", "Ref No.", "Debit", "Credit", "Balance"],
  footer: "Synthetic statement",
  pages: [{
    headers: true, tableTop: 235, tableBottom: 336, bodyRules: [282, 310],
    segments: [
      { top: 268, cells: ["", "", "Opening Balance", "-", "-", "-", "1,000.00"] },
      { top: 292, cells: ["01/01/2026", "02/01/2026", "UPI ORDER 0123456789\nITEM 29.99", "000001", "51.50", "-", "948.50"] },
      { top: 321, cells: ["03/01/2026", "02/01/2026", "TRANSFER FROM SYNTHETIC", "-", "-", "200.00", "1,148.50"] }
    ]
  }, {
    headers: true, metadata: [], tableTop: 60, tableBottom: 108,
    segments: [{ top: 92, cells: ["04/01/2026", "", "UPI STORE 2026", "-", "48.50", "-", "1,100.00"] }]
  }]
};

test("one SBI profile accepts transaction tables with and without a first-page account summary", async () => {
  const expected = [["debit", 5150, 94850, "2026-01-02"], ["credit", 20000, 114850, "2026-01-02"], ["debit", 4850, 110000, null]];
  for (const style of ["no summary", "inline summary", "summary page"]) {
    const fixture = structuredClone(sbi);
    if (style === "inline summary") fixture.metadata.push("Account Summary", "Balance 999,999.99");
    if (style === "summary page") {
      fixture.pages[0].metadata = [];
      fixture.pages.unshift({ metadata: [...sbi.metadata, "Account Summary"], segments: [] });
    }
    const result = await convert(fixture, profiles.sbi, number => {
      const page = positioned(fixture.pages[number - 1], fixture, number);
      if (style === "summary page" && number === 1) page.paths = [];
      return page;
    });
    const [section] = result.statements;
    assert.equal(validateStatementDocument(result).valid, true);
    assert.equal(section.account.maskedIdentifier, "XXXX8741");
    assert.equal(section.balances.opening.amountMinor, 100000);
    assert.equal(section.balances.closing.amountMinor, 110000);
    assert.deepEqual(section.transactions.map(row => [row.direction, row.amountMinor, row.runningBalanceMinor, row.valueDate]), expected);
    assert.equal(section.transactions[0].description, "UPI ORDER 0123456789 ITEM 29.99");
    assert.equal(section.transactions[0].references[0].value, "000001");
  }
});

function sbiClosingSummary() {
  return {
    width: 638, height: 842, paths: [],
    items: [
      { x: 170, y: 42, text: "Statement Summary : 01-01-2026 To 31-01-2026" },
      ...["Brought Forward (₹)", "Dr Count", "Cr Count", "Total Debits (₹)", "Total Credits (₹)", "Closing Balance (₹)"]
        .map((text, index) => ({ x: 30 + index * 92, y: 85, text })),
      ...["1,000.00CR", "2", "1", "100.00", "200.00", "1,100.00CR"]
        .map((text, index) => ({ x: 35 + index * 92, y: 116, text }))
    ].map(item => ({ ...item, width: 0 }))
  };
}

function convertSbiWithClosingSummary(summary, extraPages = []) {
  const pages = sbi.pages.map((page, index) => positioned(page, sbi, index + 1));
  pages.push(summary, ...extraPages);
  return readStatement({ profile: profiles.sbi, fingerprint: hash, pageCount: pages.length, getPage: number => pages[number - 1] });
}

test("SBI accepts a closing Statement Summary page without reading its totals as transactions", async () => {
  const original = await convert(sbi, profiles.sbi);
  const result = await convertSbiWithClosingSummary(sbiClosingSummary());
  assert.equal(result.source.pageCount, 3);
  assert.equal(validateStatementDocument(result).valid, true);
  assert.deepEqual(result.statements, original.statements);
});

test("SBI requires a matching period and complete headings and rejects pages after the closing summary", async () => {
  const summary = sbiClosingSummary();
  summary.items[0].text = "Statement Summary : 01-01-2026 To 30-01-2026";
  await assert.rejects(convertSbiWithClosingSummary(summary), /Page 3 · The SBI Statement Summary period does not match/);
  const ambiguous = sbiClosingSummary();
  ambiguous.items.splice(3, 1);
  await assert.rejects(convertSbiWithClosingSummary(ambiguous), /Page 3 · The seven-column SBI Savings table could not be verified/);
  const withDate = sbiClosingSummary();
  withDate.items.push({ x: 28, y: 790, text: "31/01/2026", width: 38 });
  await assert.rejects(convertSbiWithClosingSummary(withDate), /Page 3 · The seven-column SBI Savings table could not be verified/);
  await assert.rejects(convertSbiWithClosingSummary(sbiClosingSummary(), [sbiClosingSummary()]),
    /Page 4 · Unexpected content follows the SBI Statement Summary/);
});

test("SBI surfaces balance discrepancies without using them as checkpoints or daily balance evidence", async () => {
  const fixture = structuredClone(sbi);
  fixture.pages[0].segments[1].cells[6] = "948.51";
  const result = await convert(fixture, profiles.sbi);
  const [section] = result.statements;
  const validation = validateStatementDocument(result);
  assert.equal(validation.valid, true);
  assert.equal(section.balances, null);
  assert.ok(section.transactions.every(row => row.runningBalanceMinor === null));
  assert.equal(section.transactions[0].issues[0].code, "sbi_running_balance_mismatch");
  assert.equal(section.transactions[1].issues[0].code, "sbi_running_balance_mismatch");
  assert.equal(section.transactions[2].issues.length, 0);
  assert.equal(section.extraction.issues[0].code, "sbi_unverified_balances");
  assert.equal(validation.warnings.length, 3);

  fixture.pages[0].segments[1].cells[5] = "1.00";
  await assert.rejects(convert(fixture, profiles.sbi), /Page 1 · Row 2 · A movement has ambiguous/);
  await assert.rejects(convert(sbi, profiles.sbi, number => ({ ...positioned(sbi.pages[number - 1], sbi, number), items: [] })),
    /Page 1 · This SBI page has no selectable text/);
});

function hdfcCardPage({ rewards = false, number = 1, cardName = "Synthetic Starter Card", firstDate = "05/01/2026" } = {}) {
  const width = 595, height = 842, items = [], paths = [];
  const add = (x, y, text, width = 10) => items.push({ x, y, text, width });
  const label = (x, y, text, width) => add(x, y, text, width);
  const rule = y => paths.push({ left: 162, right: 580, top: y, bottom: y, fill: false });
  add(35, 808, `Page ${number} of 2`);
  add(35, 30, "HDFC Bank");
  if (number === 2) {
    add(40, 400, "Credit Card Terms and Conditions");
    return { width, height, items, paths };
  }
  add(35, 60, cardName);
  add(35, 105, "Card No. 000000XXXXXX8642");
  add(35, 130, "Billing Period 01 Jan, 2026 - 31 Jan, 2026");
  ["PREVIOUS STATEMENT DUES", "PAYMENTS/CREDITS RECEIVED", "PURCHASES/DEBIT", "FINANCE CHARGES", "TOTAL AMOUNT DUE"]
    .forEach((text, index) => add(65 + index * 100, 220, text));
  [[65, "C 1,000.00"], [165, "C 200.00"], [230, "+"], [265, "C 551.50"], [330, "+"], [365, "C 0.00"], [423, "="], [450, "C 1,351.50"]]
    .forEach(([x, text]) => add(x, 250, text));
  add(446, 277, "MINIMUM DUE", 45);
  add(512, 277, "DUE DATE", 30);
  add(446, 295, "C", 4);
  add(451, 295, "125.00", 30);
  add(512, 295, "20 Feb, 2026", 50);
  label(170, 580, "Domestic Transactions", 80);
  label(170, 598, "DATE & TIME", 40);
  label(250, 598, "TRANSACTION DESCRIPTION", 85);
  if (rewards) label(463, 598, "REWARDS", 30);
  label(530, 598, "AMOUNT", 28);
  label(568, 598, "PI", 6);
  for (const y of [604, 639, 657, 680, 698]) rule(y);
  add(250, 614, "SYNTHETIC CARDHOLDER", 101);
  add(170, 631, firstDate + "| 09:41", 55);
  add(250, 627, "SHOP 000012341234 ORDER 20.15", 185);
  add(250, 635, "WRAPPED DESCRIPTION", 90);
  if (rewards) add(465, 631, "+ 900", 30);
  add(530, 631, "C 550.00", 28);
  add(170, 648, "07/01/2026| 09:41", 55);
  add(250, 648, "PAYMENT REF 12345678", 120);
  if (rewards) add(465, 648, "- 99", 25);
  add(518, 648, "+ C 200.00", 40);
  add(170, 670, "31/01/2026| 10:10", 55);
  add(250, 670, "SYNTHETIC TAX", 80);
  add(532, 670, "C 1.50", 26);
  return { items, paths, width, height };
}

function convertCard(options, update = () => {}) {
  return readStatement({ profile: profiles.hdfcCard, pageCount: 2, fingerprint: hash, getPage: number => {
    const page = hdfcCardPage({ ...options, number });
    update(page, number);
    return page;
  } });
}

test("one HDFC credit card profile reads card products with and without rewards columns", async () => {
  for (const [rewards, cardName] of [[false, "Synthetic Cashback Card"], [true, "Synthetic Travel Card"]]) {
    const result = await convertCard({ rewards, cardName });
    const [section] = result.statements;
    assert.equal(validateStatementDocument(result).valid, true);
    assert.equal(section.sourceKind, "card_statement");
    assert.equal(section.account.kind, "credit_card");
    assert.equal(section.account.maskedIdentifier, "XXXX8642");
    assert.equal(section.balances.signConvention, "positive_liability_balance");
    assert.equal(section.balances.opening.amountMinor, 100000);
    assert.equal(section.balances.closing.amountMinor, 135150);
    assert.deepEqual(section.cardBill, { totalDueMinor: 135150, minimumDueMinor: 12500, dueDate: "2026-02-20" });
    assert.deepEqual(section.transactions.map(row => [row.direction, row.amountMinor, row.runningBalanceMinor]),
      [["debit", 55000, null], ["credit", 20000, null], ["debit", 150, null]]);
    assert.equal(section.transactions[0].description, "SHOP 000012341234 ORDER 20.15 WRAPPED DESCRIPTION");
  }
});

test("HDFC credit card preserves an earlier purchase date without changing the billing period or inventing a posting date", async () => {
  const result = await convertCard({ firstDate: "31/12/2025" });
  const [section] = result.statements;
  assert.equal(section.period.start, "2026-01-01");
  assert.equal(section.observedTransactionRange.start, "2025-12-31");
  assert.equal(section.transactions[0].postingDate, null);
  assert.ok(validateStatementDocument(result).warnings.some(warning => warning.code === "outside_statement_period"));
  await assert.rejects(convertCard({ firstDate: "01/02/2026" }), /after the billing period/);
});

test("HDFC credit card flags matching failure in printed totals and rejects an unsigned detached amount", async () => {
  const result = await convertCard({ rewards: true }, page => {
    const total = page.items.find(item => item.text === "C 1,351.50");
    if (total) total.text = "C 1,351.51";
  });
  const [section] = result.statements;
  assert.equal(section.transactions.length, 3);
  assert.equal(section.balances, null);
  assert.deepEqual(section.cardBill, { totalDueMinor: 135151, minimumDueMinor: 12500, dueDate: "2026-02-20" });
  assert.equal(section.extraction.issues[0].code, "hdfc_card_unverified_balances");
  await assert.rejects(convertCard({}, page => {
    const date = page.items.find(item => item.text === "31/01/2026| 10:10");
    if (date) date.text = "broken booking date";
  }), /amount lies outside a verified transaction row/);
  await assert.rejects(convert(hdfc, profiles.hdfcCard), /credit card identity, billing period or table is missing/);
});

function roundedCardPage({ purchases = "551.24", credit = "200.00", lastDebit = "1.24",
  summaryDue = "1,351.00", printedDue = summaryDue } = {}) {
  return (page, number) => {
    if (number !== 1) return;
    page.items.find(item => item.text === "C 551.50").text = "C " + purchases;
    page.items.find(item => item.text === "C 200.00").text = "C " + credit;
    page.items.find(item => item.text === "C 1.50").text = "C " + lastDebit;
    page.items.find(item => item.text === "C 1,351.50").text = "C " + summaryDue;
    if (printedDue) page.items.push(
      { x: 446, y: 192, text: "TOTAL AMOUNT DUE", width: 82 },
      { x: 446, y: 210, text: "C " + printedDue, width: 50 }
    );
  };
}

test("HDFC preserves the printed amount due and reconciles supported rounding to the exact closing", async () => {
  for (const [fields, exact, printed] of [
    [{}, 135124, 135100],
    [{ purchases: "551.76", lastDebit: "1.76", summaryDue: "1,352.00" }, 135176, 135200]
  ]) {
    const result = await convertCard({}, roundedCardPage(fields));
    const [section] = result.statements;
    assert.equal(validateStatementDocument(result).valid, true);
    assert.equal(section.cardBill.totalDueMinor, printed);
    assert.equal(section.balances.closing.amountMinor, exact);
    assert.equal(section.balances.rounding, "nearest_rupee");
    assert.equal(section.extraction.issues.length, 0);
  }
});

test("HDFC withholds a checkpoint when the printed bill does not support rounding", async () => {
  for (const [fields, reason] of [
    [{ purchases: "551.25" }, /debits do not match/],
    [{ credit: "200.01" }, /credits do not match/],
    [{ printedDue: "1,350.00" }, /amount due differs/],
    [{ printedDue: null }, /verified separately/],
    [{ summaryDue: "1,352.00" }, /does not match the printed amount due/],
    [{ purchases: "551.50", lastDebit: "1.50" }, /supported whole-rupee rounding rule/]
  ]) {
    const result = await convertCard({}, roundedCardPage(fields));
    const [section] = result.statements;
    assert.equal(validateStatementDocument(result).valid, true);
    assert.equal(section.balances, null);
    assert.match(section.extraction.issues[0].message, reason);
  }
});

test("the contract permits rounding only with a reconciled HDFC INR PDF and explicit evidence", async () => {
  const result = await convertCard({}, roundedCardPage());
  for (const [alter, code] of [
    [(document, section) => delete section.balances.rounding, "card_bill_mismatch"],
    [(document, section) => { section.balances.opening.amountMinor += 1; }, "balance_mismatch"],
    [document => { document.source.profile = "other-card-profile"; }, "invalid_card_rounding"],
    [document => { document.source.extractionMethod = "manual"; }, "invalid_card_rounding"],
    [(document, section) => { section.extraction.status = "partial"; }, "invalid_card_rounding"],
    [(document, section) => { section.account.currency = "USD"; }, "invalid_card_rounding"]
  ]) {
    const updated = structuredClone(result);
    alter(updated, updated.statements[0]);
    assert.ok(validateStatementDocument(updated).errors.some(error => error.code === code), code);
  }
});

test("HDFC credit card leaves ambiguous or invalid optional bill details unavailable", async () => {
  const result = await convertCard({}, page => {
    const due = page.items.find(item => item.text === "20 Feb, 2026");
    if (due) {
      due.text = "29 Feb, 2026";
      page.items.push({ text: "9.00", x: 485, y: due.y, width: 15 });
    }
    return page;
  });
  assert.deepEqual(result.statements[0].cardBill, { totalDueMinor: 135150, minimumDueMinor: null, dueDate: null });
});

function creditLimitPage(page, number) {
  if (number !== 1) return;
  page.items.push(
    { x: 65, y: 274, text: "TOTAL CREDIT LIMIT", width: 60 },
    { x: 71, y: 282, text: "(INCLUDING CASH)", width: 48 },
    { x: 77, y: 302, text: "C", width: 4 },
    { x: 81, y: 302, text: "1,50,000", width: 28 },
    { x: 183, y: 279, text: "AVAILABLE CREDIT LIMIT", width: 73 },
    { x: 203, y: 302, text: "C", width: 4 },
    { x: 207, y: 302, text: "1,45,201.75", width: 40 }
  );
}

test("HDFC reads each labelled credit limit in the bill header independently of transaction amounts", async () => {
  const extracted = await convertCard({}, creditLimitPage);
  assert.equal(validateStatementDocument(extracted).valid, true);
  assert.equal(extracted.statements[0].cardBill.creditLimitMinor, 15000000);
  assert.equal(extracted.statements[0].cardBill.availableCreditMinor, 14520175);

  const partial = await convertCard({}, (page, number) => {
    creditLimitPage(page, number);
    if (number !== 1) return;
    page.items.push({ x: 87, y: 305, text: "C 999", width: 21 });
    page.items.find(item => item.text === "1,45,201.75").text = "-25.00";
  });
  assert.equal(validateStatementDocument(partial).valid, true);
  assert.equal(partial.statements[0].cardBill.creditLimitMinor, undefined);
  assert.equal(partial.statements[0].cardBill.availableCreditMinor, -2500);
});

test("card limit fields require safe minor units, a currency and a statement closing date", async () => {
  const extracted = await convertCard({}, creditLimitPage);
  for (const alter of [
    section => { section.cardBill.creditLimitMinor = -1; },
    section => { section.cardBill.availableCreditMinor = 9007199254740992; },
    section => { section.account.currency = null; },
    section => { section.period.end = null; }
  ]) {
    const changed = structuredClone(extracted);
    alter(changed.statements[0]);
    assert.equal(validateStatementDocument(changed).valid, false);
  }
});
