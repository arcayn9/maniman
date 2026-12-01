const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");
const vault = require("../lib/secure-storage.js");

for (const scenario of [
  { fixture: "synthetic-bank.txt", amounts: [80000, 2000000] },
  { fixture: "synthetic-value-post.txt", amounts: [12345, 50000] },
  { fixture: "hdfc-savings", pdf: true, profile: "hdfc-bank-columns-v1", layout: "layout.json", amounts: [50000, 20000, 12000, 12000, 100000, 4999] },
  { fixture: "icici-savings", pdf: true, profile: "icici-savings-columns-v1", layout: "legacy.json", amounts: [12525, 3525, 1000, 1000] },
  { fixture: "icici-savings", pdf: true, profile: "icici-savings-mode-columns-v1",
    selection: "icici-savings-columns-v1", layout: "mode-columns.json", amounts: [15975, 6000, 1000, 200] }
]) test(`local converter ${scenario.profile || scenario.fixture} flows through reviewed import, encrypted persistence, reload and undo`, async (t) => {
  const root = path.resolve(__dirname, "..");
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "maniman-pipeline-"));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const output = path.join(temp, "statement.json");
  let python = "python3";
  let input = `tests/fixtures/converter/${scenario.fixture}`;
  if (scenario.pdf) {
    const localPython = path.join(root, ".venv-converter/bin/python");
    if (fs.existsSync(localPython)) python = localPython;
    const available = spawnSync(python, ["-c", "import pdfplumber"], { cwd: root, encoding: "utf8" });
    if (available.status !== 0) return t.skip("optional pdfplumber dependency not installed");
    input = path.join(temp, "synthetic-statement.pdf");
    const generated = spawnSync(python, ["-c", [
      "import json, sys",
      "from pathlib import Path",
      "sys.path.insert(0, 'tests')",
      "from helpers.hdfc_savings_pdf import render_pdf",
      "layout = json.loads(Path(sys.argv[2]).read_text())",
      "Path(sys.argv[1]).write_bytes(render_pdf(layout))"
    ].join("\n"), input, `tests/fixtures/converter/${scenario.fixture}/${scenario.layout}`], { cwd: root, encoding: "utf8" });
    assert.equal(generated.status, 0, generated.stderr);
  }
  const process = spawnSync(python, ["-m", "tools.statement_converter", input, ...(scenario.pdf ? [] : ["--text-input"]), "-o", output], { cwd: root, encoding: "utf8" });
  assert.equal(process.status, 0, process.stderr);
  const cliSource = JSON.parse(fs.readFileSync(output, "utf8"));
  let source = cliSource;
  if (scenario.pdf) {
    const desktopOutput = path.join(temp, "desktop-statement.json");
    const desktop = spawnSync(python, ["-c", [
      "import sys",
      "from pathlib import Path",
      "from tools.statement_converter.desktop import convert_for_review, save_reviewed_json",
      "save_reviewed_json(Path(sys.argv[2]), convert_for_review(Path(sys.argv[1]), sys.argv[3]))"
    ].join("\n"), input, desktopOutput, scenario.selection || scenario.profile], { cwd: root, encoding: "utf8" });
    assert.equal(desktop.status, 0, desktop.stderr);
    source = JSON.parse(fs.readFileSync(desktopOutput, "utf8"));
    assert.deepEqual(source, cliSource);
  }
  const context = vm.createContext({ console, document: { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } }, setTimeout() {}, clearTimeout() {} });
  context.window = context;
  vm.runInContext(fs.readFileSync(path.join(root, "lib/statement-contract.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(root, "app.js"), "utf8"), context);
  context.input = JSON.stringify(source);
  const initial = JSON.parse(vm.runInContext('JSON.stringify(emptyVaultState())', context));
  context.initial = JSON.stringify(initial);
  const plan = JSON.parse(vm.runInContext(`(() => {
    const document = JSON.parse(input), before = JSON.parse(initial);
    const configuration = { reviewed: true, institutionName: document.institution.name, options: { createCheckpoint: false }, sections: document.statements.map(section => ({ accountId: before.accounts[0].id, periodStart: section.period.start, periodEnd: section.period.end, rows: section.transactions.map(row => ({ type: row.direction === "debit" ? "expense" : "income", toAccountId: "", linkTransactionId: "" })) })) };
    return JSON.stringify(buildStatementImportPlan(document, before, configuration));
  })()`, context));
  assert.equal(plan.valid, true, JSON.stringify(plan.errors));
  assert.equal(plan.nextState.transactions.length, scenario.amounts.length);
  assert.deepEqual(plan.nextState.transactions.map((tx) => tx.amountMinor), scenario.amounts);
  if (scenario.fixture === "synthetic-value-post.txt") {
    assert.equal(plan.nextState.transactions[0].date, "2026-02-03");
    assert.equal(source.statements[0].transactions[0].valueDate, "2026-02-02");
  }
  if (scenario.pdf) assert.equal(source.source.profile, scenario.profile);
  if (scenario.fixture === "hdfc-savings") {
    assert.equal(source.statements[0].transactions[1].description, "SYNTHETIC REFUND RETURN REFERENCE 009988776655");
    assert.equal(source.statements[0].transactions[4].description, "SYNTHETIC OWN ACCOUNT TRANSFER DESCRIPTION 1234567890");
    assert.equal(plan.nextState.transactions[2].description, plan.nextState.transactions[3].description);
    assert.notEqual(plan.nextState.transactions[2].id, plan.nextState.transactions[3].id);
  }
  const values = new Map();
  const manager = vault.createManager({ async get(key) { return values.get(key); }, async set(key, value) { values.set(key, structuredClone(value)); } });
  await manager.begin();
  await manager.create("synthetic pipeline passphrase", initial);
  await manager.save(plan.nextState);
  assert.equal(JSON.stringify([...values.values()]).includes("EXAMPLE GROCER"), false);
  manager.lock();
  const restored = await manager.unlock("synthetic pipeline passphrase");
  assert.equal(restored.statementObservations.length, scenario.amounts.length);
  if (scenario.fixture === "hdfc-savings") {
    const first = restored.statementObservations[0];
    assert.equal(first.data.description, source.statements[0].transactions[0].description);
    assert.deepEqual(Object.fromEntries(first.narrationDetails.map(detail => [detail.field, detail.value])), {
      paymentRail: "NEFT",
      reference: "987654321000",
      accountEnding: "••••4455"
    });
    assert.equal(restored.statementObservations[4].narrationDetails, undefined);
    assert.equal(JSON.stringify([...values.values()]).includes("001122334455"), false);
  }
  context.restored = JSON.stringify(restored);
  if (scenario.fixture === "icici-savings") {
    const repeated = JSON.parse(vm.runInContext(`(() => {
      const document = JSON.parse(input), ledger = JSON.parse(restored);
      const section = document.statements[0];
      const options = { reviewed: true, institutionName: document.institution.name,
        sections: [{ accountId: ledger.accounts[0].id, periodStart: section.period.start, periodEnd: section.period.end, rows: [] }] };
      return JSON.stringify(buildStatementImportPlan(document, ledger, options));
    })()`, context));
    assert.equal(repeated.valid, true, JSON.stringify(repeated.errors));
    assert.equal(repeated.noChanges, true);
    assert.deepEqual(repeated.nextState.transactions.map(tx => tx.amountMinor), scenario.amounts);
    assert.equal(restored.statementObservations[0].data.description, source.statements[0].transactions[0].description);
  }
  if (scenario.layout === "mode-columns.json") {
    assert.equal(restored.statementObservations[1].data.hints.sourceMode, "MOBILE BANKING");
    assert.equal(plan.nextState.transactions[1].paymentRail, "IMPS");
    assert.equal(source.statements[0].balances.opening.amountMinor, 100000);
    assert.equal(source.statements[0].balances.closing.amountMinor, 89225);
    const observation = restored.statementObservations[1];
    assert.deepEqual(Object.fromEntries(observation.narrationDetails.map(detail => [detail.field, detail.value])), {
      paymentRail: "IMPS", reference: "000123456789"
    });
  }
  context.batchId = plan.batch.id;
  const undone = JSON.parse(vm.runInContext('JSON.stringify(undoStatementImportBatch(JSON.parse(restored), batchId))', context));
  assert.equal(undone.transactions.length, 0);
  assert.equal(undone.statementObservations.length, 0);
});

test("ordinary app saves have no localStorage/plaintext fallback after statement import", async () => {
  const context = vm.createContext({ console, document: { addEventListener() {}, querySelector() { return null; } }, setTimeout() {}, clearTimeout() {} });
  context.window = context;
  context.localStorage = { setItem() { throw new Error("plaintext persistence invoked"); } };
  let snapshot;
  context.ManimanSecureStorage = { isUnlocked: () => true, save: async (value) => { snapshot = value; }, flush: async () => {} };
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../app.js"), "utf8"), context);
  assert.equal(await vm.runInContext('state = { transactions: [{ description: "private merchant" }] }; saveState()', context), true);
  assert.equal(snapshot.transactions[0].description, "private merchant");
});
