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
