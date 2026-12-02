const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const statement = JSON.parse(fs.readFileSync(path.join(root, "docs/examples/statement-import.example.json"), "utf8"));

function harness() {
  const nodes = new Map(), groups = new Map(), readers = [];
  const element = (selector, properties = {}) => {
    const node = {
      value: "", innerHTML: "", textContent: "", hidden: false,
      dataset: {}, attributes: {}, handlers: {},
      classList: { toggle() {} },
      addEventListener(event, handler) { this.handlers[event] = handler; },
      setAttribute(name, value) { this.attributes[name] = value; },
      removeAttribute(name) { delete this.attributes[name]; },
      querySelectorAll() { return []; }, scrollIntoView() {},
      ...properties
    };
    nodes.set(selector, node);
    return node;
  };
  const context = vm.createContext({
    console, document: { addEventListener() {}, querySelector: (selector) => nodes.get(selector) || null, querySelectorAll: (selector) => groups.get(selector) || [] },
    setTimeout() {}, clearTimeout() {},
    FileReader: class FileReader { constructor() { readers.push(this); } readAsText(file) { this.result = file.contents; } }
  });
  context.window = context;
  context.addEventListener = () => {};
  context.ManimanSecureStorage = { isUnlocked: () => true, namespace: () => "local" };
  vm.runInContext(fs.readFileSync(path.join(root, "lib/statement-contract.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(root, "app.js"), "utf8"), context);
  vm.runInContext("showToast = () => {}; saveState = () => Promise.resolve(true);", context);
  const call = (name, ...args) => {
    context.__args = JSON.stringify(args);
    return vm.runInContext(`${name}(...JSON.parse(__args))`, context);
  };
  const setState = (value) => {
    context.__state = JSON.stringify(value);
    vm.runInContext("state = normalizeState(JSON.parse(__state))", context);
  };
  setState({
    version: 4, settings: { currency: "INR", selectedMonth: "2026-10", lastView: "dashboard" },
    accounts: [{ id: "main", name: "Main account", currency: "INR", openingBalance: 0, balanceCheckpoints: [] }, { id: "other", name: "Other account", currency: "INR", openingBalance: 0, balanceCheckpoints: [] }],
    transactions: [], budgets: [], bills: [], goals: [], importBatches: [], statementObservations: [], statementMappings: []
  });
  return { context, nodes, groups, readers, element, call, setState, evaluate: (source) => vm.runInContext(source, context), getState: () => vm.runInContext("state", context) };
}

function prepareImportsDOM(app) {
  for (const selector of ["#bulkText", "#bulkTextBtn", "#bulkFile"]) app.element(selector);
  app.element("#bulkAccount", { value: "main" });
  app.element("#bulkBalanceMode", { value: "checkpoint" });
}

function transaction(id, overrides = {}) {
  return { id, accountId: "main", toAccountId: "", date: "2026-10-05", type: "expense", amount: 800, description: "Groceries", category: "Groceries", note: "", tags: [], ...overrides };
}

test("statement JSON stages in the dedicated Imports route without saving or altering the ledger", () => {
  const app = harness();
  app.evaluate("render = () => {};");
  app.call("stageStatementImport", statement, { createCheckpoint: false });
  assert.equal(app.evaluate("activeView"), "imports");
  assert.equal(app.evaluate("pendingStatementImport.document.format"), "maniman.statement");
  assert.equal(app.getState().transactions.length, 0);
  assert.equal(app.getState().importBatches.length, 0);
});

test("the Imports route renders and binds upload controls independently of transaction entry controls", () => {
  const app = harness();
  prepareImportsDOM(app);
  const view = app.element("#viewRoot");
  for (const selector of ["#monthPicker", "#currencySelect", "#mobileCurrencySelect", "#screenTitle"]) app.element(selector);
  app.evaluate("dom.viewRoot = document.querySelector('#viewRoot'); dom.monthPicker = document.querySelector('#monthPicker'); dom.currencySelect = document.querySelector('#currencySelect'); dom.mobileCurrencySelect = document.querySelector('#mobileCurrencySelect'); dom.navItems = []; activeView = 'imports';");
  assert.doesNotThrow(() => app.call("render"));
  assert.match(view.innerHTML, /Upload statement JSON/);
  assert.doesNotMatch(view.innerHTML, /id="transactionForm"/);
  assert.equal(typeof app.nodes.get("#bulkFile").handlers.change, "function");
  assert.equal(app.nodes.get("#screenTitle").textContent, "Imports & review");
});

test("Imports is a valid persisted route and survives backup normalization", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.settings.lastView = "imports";
  const restored = app.call("prepareBackupState", value);
  assert.equal(restored.settings.lastView, "imports");
});

test("statement review renders only the editable description and keeps original narration in evidence", () => {
  const app = harness();
  const input = JSON.parse(JSON.stringify(statement));
  input.source.profile = "hdfc-bank-columns-v1";
  input.statements[0].transactions[0].description = "IMPS-000123456789-PRIVATE SYNTHETIC ORIGINAL";
  app.evaluate("render = () => {}");
  app.call("stageStatementImport", input, {});
  app.evaluate(`pendingStatementImport.sections[0].accountId = "main";
    pendingStatementImport.sections[0].rows[0].description = "My transaction description";`);
  const html = app.call("renderStatementImportPreview");
  assert.match(html, /data-statement-description="0:0">My transaction description<\/textarea>/);
  assert.doesNotMatch(html, /PRIVATE SYNTHETIC ORIGINAL/);
  const ledger = app.getState();
  const source = input.statements[0].transactions[0];
  ledger.statementObservations = [{ transactionId: "tx", data: source,
    narrationDetails: app.context.ManimanStatement.extractNarrationDetails(input.source.profile, source.description) }];
  assert.doesNotMatch(app.call("renderSavedNarrationDetails", "tx"), /PRIVATE SYNTHETIC ORIGINAL/);
  assert.equal(ledger.statementObservations[0].data.description, source.description);
});

test("statement deletion is available only in Settings and older batches are reachable", () => {
  const app = harness();
  const ledger = app.getState();
  ledger.importBatches = Array.from({ length: 6 }, (_, i) => ({
    id: `import-${i}`, kind: "statement", institution: "Sample <Bank>", createdAt: "2026-10-06T12:00:00Z",
    observationIds: [], statements: [{ accountId: "main", period: { start: "2026-10-01", end: "2026-10-31" } }]
  }));
  const history = app.call("renderStatementImportHistory");
  assert.doesNotMatch(history, /Delete import|data-delete-statement|data-undo-statement/);
  const settings = app.call("renderSettings");
  assert.match(settings, /id="manageImportedStatements"/);
  assert.match(settings, /data-delete-statement="import-0"/);
  assert.match(settings, /Sample &lt;Bank&gt;/);
  assert.match(settings, /id="statementRemovalDialog"/);
});

test("deleting a ledger transaction requires warning confirmation before mutation", () => {
  const app = harness();
  app.getState().transactions = [transaction("example")];
  app.evaluate("render = () => {}");
  let warning;
  app.context.confirm = text => { warning = text; return false; };
  app.call("deleteTransaction", "example");
  assert.match(warning, /Warning.*Delete transaction/);
  assert.equal(app.getState().transactions.length, 1);
  app.context.confirm = () => true;
  app.call("deleteTransaction", "example");
  assert.equal(app.getState().transactions.length, 0);
});

test("a pending upload keeps its selected account and checkpoint settings when the user navigates away", () => {
  const app = harness(); prepareImportsDOM(app);
  let uploaded;
  app.context.captureUpload = (...args) => { uploaded = args; };
  app.evaluate("importTransactionText = captureUpload");
  app.call("bindImportEvents");
  const input = app.nodes.get("#bulkFile");
  input.handlers.change({ target: { files: [{ size: 20, name: "statement.json", contents: "{}" }], value: "selected" } });
  app.nodes.delete("#bulkAccount"); app.nodes.delete("#bulkBalanceMode");
  assert.doesNotThrow(() => app.readers[0].onload());
  assert.equal(uploaded[2].defaultAccountId, "main");
  assert.equal(uploaded[2].createCheckpoint, true);
});

test("a pending file read is discarded when the vault owner changes before it completes", () => {
  const app = harness(); prepareImportsDOM(app);
  let uploads = 0;
  app.context.captureUpload = () => { uploads += 1; };
  app.evaluate("importTransactionText = captureUpload");
  app.call("bindImportEvents");
  app.nodes.get("#bulkFile").handlers.change({ target: { files: [{ size: 20, name: "statement.json", contents: "{}" }], value: "selected" } });
  app.evaluate("secureAuthEpoch += 1");
  app.readers[0].onload();
  assert.equal(uploads, 0);
  assert.equal(app.getState().transactions.length, 0);
});

test("coverage uses the confirmed statement period rather than observed transaction bounds", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.importBatches = [{ kind: "statement", statements: [{ accountId: "main", period: { start: "2026-09-20", end: "2026-10-19", status: "user_confirmed" }, observedTransactionRange: { start: "2026-10-05", end: "2026-10-05" } }] }];
  app.setState(value);
  const html = app.call("renderStatementCoverage", "2026-10");
  assert.match(html, /2026-09-20 – 2026-10-19/);
  assert.doesNotMatch(html, /2026-10-05/);
  assert.match(html, /Recorded activity alone does not prove complete coverage/);
});

test("recorded activity and unconfirmed date metadata never count as confirmed coverage", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = [transaction("activity")];
  value.importBatches = [{ kind: "statement", statements: [{ accountId: "main", period: { start: "2026-10-01", end: "2026-10-31", status: "unknown" }, observedTransactionRange: { start: "2026-10-05", end: "2026-10-05" } }] }];
  app.setState(value);
  const html = app.call("renderStatementCoverage", "2026-10");
  assert.match(html, /No confirmed statement coverage/);
  assert.doesNotMatch(html, /2026-10-01 – 2026-10-31/);
});

test("coverage filters by declared period, includes leap-month boundaries and escapes account labels", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.accounts[0].name = '<img src=x onerror="bad()">';
  value.importBatches = [{ kind: "statement", statements: [
    { accountId: "main", period: { start: "2024-02-29", end: "2024-03-15", status: "user_confirmed" } },
    { accountId: "other", period: { start: "2024-03-01", end: "2024-03-31", status: "user_confirmed" }, observedTransactionRange: { start: "2024-02-03", end: "2024-02-03" } }
  ] }];
  app.setState(value);
  const html = app.call("renderStatementCoverage", "2024-02");
  assert.match(html, /2024-02-29 – 2024-03-15/);
  assert.doesNotMatch(html, /2024-03-01 – 2024-03-31/);
  assert.match(html, /&lt;img src=x onerror=&quot;bad\(\)&quot;&gt;/);
  assert.doesNotMatch(html, /<img/);
});

test("ledger rendering escapes financial text and IDs while keeping contextual transfer direction", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.accounts[0].name = "Main <script>bad()</script>";
  app.setState(value);
  const row = transaction('tx" autofocus="bad', { type: "transfer", toAccountId: "other", description: "Dinner <img src=x>", note: '<svg onload="bad()">', tags: ["<unsafe>"] });
  const html = app.call("renderLedgerTable", [row], "other");
  assert.doesNotMatch(html, /<img|<script|<svg(?! class="ui-icon")/);
  assert.equal((html.match(/<svg class="ui-icon"[^>]+aria-hidden="true">/g) || []).length, 2);
  assert.match(html, /Dinner &lt;img src=x&gt;/);
  assert.match(html, /data-edit-transaction="tx&quot; autofocus=&quot;bad"/);
  assert.match(html, /class="amount income">\+/);
  assert.match(html, /Main &lt;script&gt;bad\(\)&lt;\/script&gt; → Other account/);
});

test("ledger search, type, account and tag filters compose and keep transfer direction", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = [transaction("food"), transaction("transfer", { type: "transfer", description: "Internal movement", toAccountId: "other", tags: ["banking"] }), transaction("salary", { type: "income", description: "Salary", note: "PAYROLL", amount: 5000 })];
  app.setState(value);
  for (const selector of ["#transactionForm", "#txType", "#txCategory", "#txSearch", "#txFilterType", "#txFilterAccount", "#txFilterTag",
    "#txLedgerPeriod", "#txLedgerSort", "#transactionList", "#ledgerResultCount"]) app.element(selector);
  app.nodes.get("#transactionForm").elements = { txType: app.nodes.get("#txType"), txCategory: app.nodes.get("#txCategory") };
  app.nodes.get("#txLedgerPeriod").value = "month";
  app.nodes.get("#txFilterType").value = "all";
  app.nodes.get("#txFilterAccount").value = "other";
  app.nodes.get("#txSearch").value = "BANKING";
  app.call("bindTransactionEvents");
  const tagFilter = app.nodes.get("#txFilterTag");
  tagFilter.value = "tag:banking";
  tagFilter.handlers.change();
  const list = app.nodes.get("#transactionList");
  assert.match(list.innerHTML, /Internal movement/);
  assert.doesNotMatch(list.innerHTML, /Groceries|Salary/);
  assert.match(list.innerHTML, /class="amount income">\+/);
  assert.match(app.call("renderTransactions"), /value="tag:banking" selected/);
  app.nodes.get("#txFilterType").value = "expense";
  app.nodes.get("#txFilterType").handlers.change();
  assert.match(list.innerHTML, /No matching transactions/);
  app.nodes.get("#txFilterType").value = "income";
  app.nodes.get("#txFilterAccount").value = "all";
  app.nodes.get("#txSearch").value = "payroll";
  tagFilter.value = "none";
  tagFilter.handlers.change();
  assert.match(list.innerHTML, /Salary/);
  assert.doesNotMatch(list.innerHTML, /Internal movement/);
});

test("a 10,000-entry ledger filters old periods before sorting and paginating", () => {
  const app = harness();
  const rows = Array.from({ length: 10000 }, (_, index) => transaction(`tx-${String(index).padStart(5, "0")}`, {
    date: index < 6000 ? "2026-10-05" : "2024-02-29", amount: 99,
    ...(index % 2 ? { type: "transfer", toAccountId: "other", description: "Reserve movement", tags: ["banking"] } :
      { type: "income", accountId: "other", description: "Other movement" })
  }));
  const normal = { scope: "month", query: "", type: "all", account: "all", tag: "all", sort: "date", direction: "desc", page: 0 };
  const February = app.call("buildLedgerResult", rows, "2024-02", { ...normal, page: 79 });
  assert.equal(February.count, 4000);
  assert.equal(February.start, 3950);
  assert.equal(February.rows.length, 50);
  assert.ok(February.rows.every(tx => tx.date === "2024-02-29"));
  assert.equal(February.rows.at(-1).id, "tx-06000");
  const October = app.call("buildLedgerResult", rows, "2026-10", normal);
  assert.equal(October.count, 6000);
  assert.equal(October.rows[0].id, "tx-05999");
  const all = app.call("buildLedgerResult", rows, "2026-10", { ...normal, scope: "all", sort: "date", direction: "asc" });
  assert.equal(all.count, 10000);
  assert.equal(all.rows[0].date, "2024-02-29");
  const matching = app.call("buildLedgerResult", rows, "2024-02", { ...normal, query: "reserve", account: "other",
    type: "transfer", tag: "tag:banking", sort: "amount", direction: "asc", page: 100 });
  assert.equal(matching.count, 2000);
  assert.equal(matching.page, 39);
  assert.ok(matching.rows.every(tx => tx.toAccountId === "other"));
  assert.equal(rows[0].id, "tx-00000");
});

test("ledger amount sort follows signs in the selected account and has stable ties", () => {
  const app = harness();
  const view = { scope: "all", query: "", type: "all", account: "other", tag: "all", sort: "amount", direction: "asc", page: 0 };
  const rows = [
    transaction("expense", { amount: 15, accountId: "other" }),
    transaction("outgoing", { type: "transfer", amount: 20, accountId: "other", toAccountId: "main" }),
    transaction("incoming", { type: "transfer", amount: 20, toAccountId: "other" }),
    transaction("payout", { type: "income", amount: 20, accountId: "other" })
  ];
  const result = app.call("buildLedgerResult", rows, "2026-10", view);
  assert.deepEqual(Array.from(result.rows, tx => tx.id), ["outgoing", "expense", "payout", "incoming"]);
  const global = app.call("buildLedgerResult", rows, "2026-10", { ...view, account: "all" });
  assert.equal(global.rows[0].id, "expense");
  const html = app.call("renderLedgerTable", result.rows, "other", view);
  assert.match(html, /aria-sort="ascending">.*<button[^>]+data-ledger-sort="amount"/);
  assert.match(html, /aria-label="Sort by amount descending"/);
});

test("Manage tags uses its disclosure choice and clearing search hides previous matches", () => {
  const app = harness();
  app.getState().tags = [{ id: "coffee", name: "coffee", keywords: [] }];
  app.getState().transactions = [transaction("cafe", { description: "Cafe", tags: ["coffee"] })];
  app.evaluate('labelReview = { labelId: "coffee", field: "description", phrase: "Cafe", page: 0, selected: new Set(["cafe"]) }');
  const closed = app.call("renderLabelManager");
  assert.doesNotMatch(closed, /id="manageTags"[^>]*\bopen\b/);
  assert.match(closed, /1 matching transactions/);
  app.evaluate('manageTagsOpen = true; labelReview = { ...labelReview, phrase: "", page: 0, previewed: false, selected: new Set() };');
  const cleared = app.call("renderLabelManager");
  assert.match(cleared, /id="manageTags"[^>]*\bopen\b/);
  assert.match(cleared, /value="coffee" selected/);
  assert.match(cleared, /id="clearLabelSearch"/);
  assert.doesNotMatch(cleared, /matching transactions|data-label-transaction/);
});

test("spending by tag shows amounts, counts and untagged expenses for the selected month", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = [
    transaction("multi", { amount: 60, tags: ["food", "food", "travel"] }),
    transaction("food", { amount: 40, tags: ["food"] }),
    transaction("untagged", { amount: 200 }),
    transaction("literal", { amount: 25, tags: ["none"] }),
    transaction("incoming", { type: "income", tags: ["food"] }),
    transaction("transfer", { type: "transfer", toAccountId: "other", tags: ["food"] }),
    transaction("earlier", { date: "2026-09-30", tags: ["food"] })
  ];
  app.setState(value);
  const report = app.call("buildExpenseReport", value.transactions, "2026-10", { mode: "month" });
  const groups = report.sections.find(section => section.kind === "tag").groups;
  assert.deepEqual(JSON.parse(JSON.stringify(groups.map(({ id, amount, rows }) => [JSON.parse(id)[1], amount, rows.length]))), [
    [null, 200, 1], ["food", 100, 2], ["travel", 60, 1], ["none", 25, 1]
  ]);
  const stats = app.call("renderStats");
  assert.match(stats, /Spending by tag/);
  assert.match(stats, /Untagged/);
  assert.match(stats, /100[^<]* · 2 expenses/);
  assert.match(stats, /appears in each matching group/);
  const ledger = app.call("renderTransactions");
  assert.match(ledger, /Manage tags/);
  assert.match(ledger, /value="none"[^>]*>No tags/);
  assert.match(ledger, /value="tag:none"[^>]*>none/);
  assert.equal(app.call("matchesLedgerTag", transaction("named", { tags: ["none"] }), "none"), false);
});

test("new vaults default to INR while saved and legacy USD records retain their currency", () => {
  const app = harness();
  assert.equal(app.call("emptyVaultState").settings.currency, "INR");
  assert.equal(app.call("createStarterState").settings.currency, "INR");
  assert.equal(app.call("createBlankState").settings.currency, "INR");
  assert.match(app.call("formatMoney", 123456.78), /₹1,23,456\.78/);
  const saved = JSON.parse(JSON.stringify(app.getState()));
  saved.settings.currency = "USD";
  saved.accounts.forEach((account) => { account.currency = "USD"; });
  saved.transactions = [transaction("usd-record", { amount: 120, currency: "USD" })];
  assert.equal(app.call("normalizeState", saved).settings.currency, "USD");
  assert.equal(app.call("normalizeState", saved).transactions[0].amount, 120);
  const legacy = JSON.parse(JSON.stringify(saved));
  delete legacy.settings.currency;
  assert.equal(app.call("prepareBackupState", legacy).settings.currency, "USD");
});

test("row actions expose contextual accessible names and titles while retaining their action bindings", () => {
  const app = harness();
  const tx = transaction("safe-id", { description: 'Coffee "break" <script>' });
  const row = app.call("renderTransactionRow", tx);
  assert.match(row, /data-edit-transaction="safe-id"/);
  assert.match(row, /data-delete-transaction="safe-id"/);
  assert.match(row, /aria-label="Edit transaction: Coffee &quot;break&quot; &lt;script&gt;"/);
  assert.match(row, /title="Delete transaction: Coffee &quot;break&quot; &lt;script&gt;"/);
  assert.match(row, /<svg[^>]+aria-hidden="true"/);
  assert.doesNotMatch(row, />Edit<|>Delete<|<script>/);
  const goal = app.call("renderGoalRow", { id: "goal-test", name: "Emergency fund", target: 1000, saved: 100, color: "#244fb4", dueDate: "" });
  assert.match(goal, /data-save-goal="goal-test"/);
  assert.match(goal, /aria-label="Save goal progress: Emergency fund"/);
  assert.match(goal, /aria-label="Delete goal: Emergency fund"/);
  assert.doesNotMatch(goal, />Save<|>Delete</);
});

test("statement balance review is opt-in and previews the selected import with checkpoint provenance", () => {
  const app = harness();
  app.getState().accounts[0].openingBalance = null;
  app.evaluate("render = () => {}");
  app.call("stageStatementImport", statement, { createCheckpoint: true });
  app.evaluate(`Object.assign(pendingStatementImport.sections[0], { accountId: "main" });
    pendingStatementImport.sections[0].rows[0].type = "expense";`);
  const before = app.call("renderStatementImportPreview");
  assert.match(before, /Current balance anchor.*None/);
  assert.match(before, /Use this closing balance as a checkpoint/);
  assert.doesNotMatch(before, /data-statement-checkpoint="0" checked/);
  assert.match(before, /Projected balances after import[\s\S]*Main account.*Balance unknown/);
  app.evaluate("pendingStatementImport.sections[0].useClosingBalance = true");
  const after = app.call("renderStatementImportPreview");
  assert.match(after, /data-statement-checkpoint="0" checked/);
  assert.match(after, /Projected balances after import[\s\S]*Main account.*9,200/);

  app.getState().accounts[0].balanceCheckpoints = [{
    id: "manual-newer", date: "2026-11-01", position: "end", balance: 321, source: "manual"
  }];
  const protectedView = app.call("renderStatementImportPreview");
  assert.match(protectedView, /Manual checkpoint/);
  assert.match(protectedView, /current checkpoint takes precedence/);
  assert.doesNotMatch(protectedView, /data-statement-checkpoint="0"/);
  assert.match(protectedView, /Projected balances after import[\s\S]*Main account.*321/);
});

test("expense reporting uses inclusive calendar ranges and reconciles every drill-down group", () => {
  const app = harness();
  const txs = [
    transaction("before", { date: "2024-02-27", amount: 900, tags: ["food"] }),
    transaction("start", { date: "2024-02-28", amount: 80, category: "Food" }),
    transaction("leap", { date: "2024-02-29", amount: 40, tags: ["food", "travel", "food"], category: "Food" }),
    transaction("end", { date: "2024-03-01", amount: 60, tags: ["travel"], category: "Transport" }),
    transaction("after", { date: "2024-03-02", amount: 900 }),
    transaction("income", { date: "2024-02-29", type: "income" }),
    transaction("transfer", { date: "2024-02-29", type: "transfer", toAccountId: "other" })
  ];
  const range = { mode: "custom", start: "2024-02-28", end: "2024-03-01" };
  const report = app.call("buildExpenseReport", txs, "2024-02", range);
  assert.equal(report.headline.amount, 180);
  assert.equal(report.headline.rows.length, 3);
  const ids = rows => Array.from(rows, row => row.id);
  const group = key => report.items.get(JSON.stringify(key));
  assert.deepEqual(ids(group(["date", "2024-02-29"]).rows), ["leap"]);
  assert.deepEqual(ids(group(["category", "Food"]).rows), ["start", "leap"]);
  assert.deepEqual(ids(group(["tag", "travel"]).rows), ["leap", "end"]);
  assert.deepEqual(ids(group(["tag", null]).rows), ["start"]);
  for (const item of report.items.values()) assert.equal(item.amount, item.rows.reduce((sum, tx) => sum + tx.amount, 0));
  const invalid = bounds => app.call("buildExpenseReport", txs, "2024-02", { mode: "custom", ...bounds });
  assert.match(invalid({ start: "", end: range.end }).error, /valid/);
  assert.match(invalid({ start: "2025-02-29", end: "2025-03-01" }).error, /valid/);
  assert.match(invalid({ start: range.end, end: range.start }).error, /before/);
  assert.equal(app.call("buildExpenseReport", txs, "2024-02", { mode: "month" }).end, "2024-02-29");
  const long = app.call("buildExpenseReport", txs, "2024-02", { mode: "custom", start: "2024-01-30", end: "2024-03-01" });
  assert.equal(long.sections[0].title, "Monthly timeline");
  assert.deepEqual(ids(long.items.get(JSON.stringify(["date", "2024-03"])).rows), ["end"]);
  const history = app.call("buildExpenseReport", txs, "2024-02", { mode: "history" });
  assert.equal(history.headline.rows.length, 5);
  assert.equal(app.call("buildExpenseReport", [], "2024-02", { mode: "history" }).headline.rows.length, 0);

  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = txs;
  app.setState(value);
  app.evaluate('expenseRange = { mode: "custom", start: "2024-02-28", end: "2024-03-01" }; expenseDetail = { id: JSON.stringify(["tag", "travel"]), start: expenseRange.start, end: expenseRange.end };');
  const html = app.call("renderStats");
  assert.match(html, /travel transactions/);
  assert.match(html, /data-edit-transaction="leap"/);
  assert.match(html, /data-edit-transaction="end"/);
  assert.doesNotMatch(html, /data-edit-transaction="start"/);
  assert.equal(app.getState().settings.selectedMonth, "2026-10");
  app.evaluate('state.transactions.push({ id: "late", date: "2024-02-29", amount: 50, type: "expense", tags: ["travel"], accountId: "main", description: "Late transaction" });');
  assert.match(app.call("renderStats"), /data-edit-transaction="late"/);
  app.evaluate('expenseRange.start = "2024-03-01";');
  assert.doesNotMatch(app.call("renderStats"), /travel transactions/);
});

test("expense charts keep transactions behind a selection and paginate drill-down", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = Array.from({ length: 11 }, (_, index) => transaction(`chart-${index}`, {
    date: `2026-10-${String(index + 1).padStart(2, "0")}`,
    description: `Synthetic ride ${index}`, category: "Transport", tags: ["travel"], amount: 100
  }));
  app.setState(value);
  const initial = app.call("renderStats");
  assert.match(initial, /role="region" aria-label="Daily spending chart"/);
  assert.match(initial, /aria-label="Oct 1, 2026 · [^"]+1 expense"/);
  assert.equal((initial.match(/class="expense-chart-point"/g) || []).length, 31);
  assert.doesNotMatch(initial, /id="expenseDetail"|data-edit-transaction=/);

  app.evaluate('expenseDetail = { id: JSON.stringify(["tag", "travel"]), start: "2026-10-01", end: "2026-10-31", page: 0 };');
  const first = app.call("renderStats");
  assert.match(first, /travel transactions/);
  assert.match(first, /1–8 of 11/);
  assert.equal((first.match(/data-edit-transaction=/g) || []).length, 8);
  app.evaluate("expenseDetail.page = 1;");
  const second = app.call("renderStats");
  assert.match(second, /9–11 of 11/);
  assert.equal((second.match(/data-edit-transaction=/g) || []).length, 3);
  assert.match(second, /1,100[^<]* · 11 expenses/);
});
