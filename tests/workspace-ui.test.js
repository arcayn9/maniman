const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { webcrypto } = require("node:crypto");
const vault = require("../lib/secure-storage.js");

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
    console, crypto: webcrypto, TextEncoder,
    document: {
      addEventListener() {}, querySelector: (selector) => nodes.get(selector) || null,
      querySelectorAll: (selector) => groups.get(selector) || [],
      createElement: (tagName) => ({ tagName, textContent: "" })
    },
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
  for (const selector of ["#bulkText", "#bulkTextBtn", "#bulkFile", "#statementJsonFile"]) app.element(selector);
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
  assert.match(view.innerHTML, /Import statement JSON/);
  assert.match(view.innerHTML, /Import CSV, text or transaction JSON/);
  assert.doesNotMatch(view.innerHTML, /id="transactionForm"/);
  assert.equal(typeof app.nodes.get("#bulkFile").handlers.change, "function");
  assert.equal(typeof app.nodes.get("#statementJsonFile").handlers.change, "function");
  assert.equal(app.nodes.get("#screenTitle").textContent, "Statements");
});

test("Imports is a valid persisted route and survives backup normalization", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.settings.lastView = "imports";
  const restored = app.call("prepareBackupState", value);
  assert.equal(restored.settings.lastView, "imports");
});

function originalDescriptionDisclosure(app, rowKey = "") {
  const body = {
    children: [],
    append(child) { this.children.push(child); },
    replaceChildren() { this.children = []; }
  };
  const disclosure = app.element(`original-description-${rowKey}`, {
    open: false, dataset: { originalStatementDescription: rowKey },
    querySelector: (selector) => selector === ".original-statement-description-body" ? body : null
  });
  return { body, disclosure };
}

test("statement review reveals exact source text on demand without editing its draft", () => {
  const app = harness();
  const input = JSON.parse(JSON.stringify(statement));
  input.source.profile = "hdfc-bank-columns-v1";
  const source = input.statements[0].transactions[0];
  source.description = "IMPS-000123456789-PRIVATE SYNTHETIC ORIGINAL\n<b>Statement text</b>";
  app.evaluate("render = () => {}");
  app.call("stageStatementImport", input, {});
  app.evaluate(`pendingStatementImport.sections[0].accountId = "main";
    pendingStatementImport.sections[0].rows[0].description = "My transaction description";`);
  const html = app.call("renderStatementImportPreview");
  assert.match(html, /data-statement-description="0:0">My transaction description<\/textarea>/);
  assert.match(html, /data-original-statement-description="0:0"/);
  assert.doesNotMatch(html, /PRIVATE SYNTHETIC ORIGINAL/);
  const { body, disclosure } = originalDescriptionDisclosure(app, "0:0");
  app.groups.set("#statementImportPreview [data-original-statement-description]", [disclosure]);
  app.call("bindStatementImportEvents");
  assert.deepEqual(body.children, []);
  disclosure.open = true;
  disclosure.handlers.toggle();
  assert.deepEqual(body.children.map(child => [child.tagName, child.textContent]), [["p", source.description]]);
  assert.equal(app.evaluate("pendingStatementImport.sections[0].rows[0].description"), "My transaction description");
  disclosure.open = false;
  disclosure.handlers.toggle();
  assert.deepEqual(body.children, []);
  assert.equal(app.evaluate("pendingStatementImport.document.statements[0].transactions[0].description"), source.description);
});

test("saved transfers can reveal both linked originals without requiring extracted narration details", () => {
  const app = harness();
  const entry = transaction("tx", { type: "transfer", toAccountId: "other", description: "My transfer description" });
  const sources = [
    { accountId: "main", data: { description: "SYNTHETIC ORIGINAL DEBIT", direction: "debit", sourceLocation: { page: 1, row: 2 } } },
    { accountId: "other", data: { description: "SYNTHETIC ORIGINAL CREDIT", direction: "credit", sourceLocation: { page: 2, row: 4 } } }
  ];
  const editor = app.call("renderTransactionForm", entry, sources);
  assert.match(editor, /Original statement description/);
  assert.match(editor, /value="My transfer description"/);
  assert.doesNotMatch(editor, /SYNTHETIC ORIGINAL/);
  assert.doesNotMatch(app.call("renderTransactionForm", transaction("manual")), /Original statement description/);
  const { body, disclosure } = originalDescriptionDisclosure(app);
  app.context.bindOriginalStatementDescription(disclosure, sources);
  disclosure.open = true;
  disclosure.handlers.toggle();
  assert.deepEqual(body.children.map(child => child.textContent), [
    "Main account · Debit · Page 1, row 2", sources[0].data.description,
    "Other account · Credit · Page 2, row 4", sources[1].data.description
  ]);
});

test("Statements History exposes older batches and retains the deletion dialog", () => {
  const app = harness();
  const ledger = app.getState();
  ledger.importBatches = Array.from({ length: 6 }, (_, i) => ({
    id: `import-${i}`, kind: "statement", institution: "Sample <Bank>", createdAt: "2026-10-06T12:00:00Z",
    observationIds: [], statements: [{ accountId: "main", period: { start: "2026-10-01", end: "2026-10-31" } }]
  }));
  const intake = app.call("renderImports");
  assert.doesNotMatch(intake, /data-delete-statement=/);
  app.evaluate("statementTab = 'history'");
  const history = app.call("renderImports");
  assert.match(history, /data-delete-statement="import-0"/);
  assert.match(history, /Sample &lt;Bank&gt;/);
  assert.match(history, /id="statementRemovalDialog"/);
  const settings = app.call("renderSettings");
  assert.doesNotMatch(settings, /data-delete-statement=|id="statementRemovalDialog"/);
});

test("Accounts opens activity and checkpoints in the chosen balance row", () => {
  const app = harness();
  const initial = app.call("renderAccounts");
  assert.match(initial, /id="account-add"[^>]*hidden/);
  assert.match(initial, /data-expand-account="main" aria-expanded="false"/);
  assert.doesNotMatch(initial, /id="checkpointForm"/);
  app.evaluate("selectedActivityAccountId = 'other'; accountDetail = 'checkpoints'");
  const opened = app.call("renderAccounts");
  assert.match(opened, /data-expand-account="other" aria-expanded="true"/);
  assert.match(opened, /id="checkpointForm"[^>]*data-account-id="other"/);
  assert.match(opened, />Save checkpoint<\/button>/);
  assert.doesNotMatch(opened, /id="checkpointAccount"/);
});

test("Settings keeps backup actions and classification tools in their own sections", () => {
  const app = harness();
  const initial = app.call("renderSettings");
  assert.match(initial, /data-settings-pane="preferences"[^>]*aria-pressed="true"/);
  assert.match(initial, /data-settings-area="vault" hidden/);
  assert.match(initial, /data-settings-area="categories" hidden/);
  app.evaluate("settingsPane = 'categories'; activeTransactionTool = 'tags'");
  const categories = app.call("renderSettings");
  assert.match(categories, /data-settings-pane="categories"[^>]*aria-pressed="true"/);
  assert.match(categories, /id="settings-vault"[\s\S]*>Restore backup<\/label>/);
  const tagTools = app.call("renderLabelManager");
  assert.match(tagTools, /Choose or create a tag[\s\S]*data-create-tag/);
  assert.match(tagTools, /data-settings-destination="categories"/);
  assert.doesNotMatch(tagTools, /id="labelNameForm"/);
});

test("a phone review uses the active row and resumes the same draft after History", () => {
  const app = harness();
  const input = JSON.parse(JSON.stringify(statement));
  const section = input.statements[0];
  const first = section.transactions[0];
  section.balances = null;
  section.transactions.push({ ...first, description: "Second source row", observationId: "test-second", sourceLocation: { page: 1, row: 2 } });
  section.extraction.transactionRowCount = 2;
  app.evaluate("render = () => {}");
  app.call("stageStatementImport", input, {});
  assert.equal(app.evaluate("pendingStatementImport.validation.valid"), true);
  app.evaluate(`pendingStatementImport.reviewIndex = 1;
    pendingStatementImport.sections[0].rows[1].description = 'Second row draft';
    statementTab = 'history';`);
  assert.match(app.call("renderImports"), /Continue review/);
  app.element("[data-continue-statement]");
  app.call("bindImportEvents");
  app.nodes.get("[data-continue-statement]").handlers.click();
  assert.equal(app.evaluate("statementTab"), "import");
  const desktop = app.call("renderImports");
  assert.match(desktop, /Rows 1–2 of 2/);
  assert.match(desktop, /data-statement-index="0"/);
  app.context.matchMedia = () => ({ matches: true });
  const phone = app.call("renderImports");
  assert.match(phone, /Row 2 of 2/);
  assert.match(phone, /data-statement-index="1"/);
  assert.match(phone, /Second row draft/);
  assert.doesNotMatch(phone, /data-statement-index="0"/);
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
    "#txLedgerPeriod", "#txLedgerSort", "#transactionList", "#ledgerResultCount", "#ledgerActiveFilters", "#clearLedgerSearch"]) app.element(selector, { focus() {} });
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
  assert.match(list.innerHTML, /No transactions match your filters/);
  app.nodes.get("#txFilterType").value = "income";
  app.nodes.get("#txFilterAccount").value = "all";
  app.nodes.get("#txSearch").value = "payroll";
  tagFilter.value = "none";
  tagFilter.handlers.change();
  assert.match(list.innerHTML, /Salary/);
  assert.doesNotMatch(list.innerHTML, /Internal movement/);
  const active = app.nodes.get("#ledgerActiveFilters");
  assert.match(active.innerHTML, /No tags/);
  active.handlers.click({ target: { closest: selector => selector === "[data-reset-ledger-filters]" } });
  assert.equal(app.evaluate("ledgerView.query"), "payroll");
  assert.equal(app.evaluate("ledgerView.tag"), "all");
  assert.equal(app.evaluate("ledgerView.type"), "all");
  assert.match(list.innerHTML, /Salary/);
  tagFilter.value = "tag:banking";
  tagFilter.handlers.change();
  app.nodes.get("#clearLedgerSearch").handlers.click();
  assert.equal(app.evaluate("ledgerView.query"), "");
  assert.equal(app.evaluate("ledgerView.tag"), "tag:banking");
  assert.match(list.innerHTML, /Internal movement/);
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

test("the Transactions toolbar opens only the chosen panel and clearing tag search hides previous matches", () => {
  const app = harness();
  app.getState().tags = [{ id: "coffee", name: "coffee", keywords: [] }];
  app.getState().transactions = [transaction("cafe", { description: "Cafe", tags: ["coffee"] })];
  app.evaluate('labelReview = { labelId: "coffee", field: "description", phrase: "Cafe", page: 0, selected: new Set(["cafe"]) }');
  const closed = app.call("renderLabelManager");
  assert.match(closed, /id="manageTags"[^>]*\bhidden\b/);
  assert.match(closed, /1 matching transactions/);
  app.evaluate('activeTransactionTool = "tags"; labelReview = { ...labelReview, phrase: "", page: 0, previewed: false, selected: new Set() };');
  const cleared = app.call("renderLabelManager");
  assert.doesNotMatch(cleared, /id="manageTags"[^>]*\bhidden\b/);
  assert.match(cleared, /value="coffee" selected/);
  assert.match(cleared, /id="clearLabelSearch"/);
  assert.doesNotMatch(cleared, /matching transactions|data-label-transaction/);
  const page = app.call("renderTransactions");
  assert.match(page, /data-transaction-tool="tags" aria-controls="manageTags" aria-expanded="true"/);
  assert.equal((page.match(/aria-expanded="true"/g) || []).length, 1);
  assert.match(page, /id="addTransactionTool"[^>]*\bhidden\b/);
  assert.match(page, /id="transferCleanup"[^>]*\bhidden\b/);
});

test("outgoing report groups tagged and untagged expenses for the selected month", () => {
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
  app.evaluate("reportFilters.income = false");
  const report = app.call("currentTransactionReport", "2026-10");
  const groups = report.sections.find(section => section.kind === "tag").groups;
  assert.deepEqual(JSON.parse(JSON.stringify(groups.map(({ id, amount, rows }) => [JSON.parse(id)[1], amount, rows.length]))), [
    [null, 200, 1], ["food", 100, 2], ["travel", 60, 1], ["none", 25, 1]
  ]);
  const stats = app.call("renderStats");
  assert.match(stats, /By tag/);
  assert.match(stats, /Untagged/);
  assert.match(stats, /−₹100\.00<\/span>\s*<span class="muted">2 entries/);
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

test("transaction reporting uses inclusive calendar ranges and reconciles every drill-down group", () => {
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
  const report = app.call("buildTransactionReport", txs, "2024-02", range);
  assert.equal(report.items.get("expense").amount, 180);
  assert.equal(report.items.get("expense").rows.length, 3);
  assert.equal(report.items.get("income").amount, 800);
  assert.equal(report.count, 4);
  const ids = rows => Array.from(rows, row => row.id);
  const group = key => report.items.get(JSON.stringify(key));
  assert.deepEqual(ids(group(["date", "2024-02-29"]).rows), ["leap", "income"]);
  assert.deepEqual(ids(report.sections[1].groups.find(item => item.label === "Food").rows), ["start", "leap"]);
  assert.deepEqual(ids(group(["tag", "travel"]).rows), ["leap", "end"]);
  assert.deepEqual(ids(group(["tag", null]).rows), ["start", "income"]);
  for (const item of report.items.values()) {
    for (const direction of ["income", "expense"]) {
      assert.equal(item.amounts[direction], item.rows.filter(tx => tx.type === direction).reduce((sum, tx) => sum + tx.amount, 0));
    }
  }
  const invalid = bounds => app.call("buildTransactionReport", txs, "2024-02", { mode: "custom", ...bounds });
  assert.match(invalid({ start: "", end: range.end }).error, /valid/);
  assert.match(invalid({ start: "2025-02-29", end: "2025-03-01" }).error, /valid/);
  assert.match(invalid({ start: range.end, end: range.start }).error, /before/);
  assert.equal(app.call("buildTransactionReport", txs, "2024-02", { mode: "month" }).end, "2024-02-29");
  const long = app.call("buildTransactionReport", txs, "2024-02", { mode: "custom", start: "2024-01-30", end: "2024-03-01" });
  assert.equal(long.sections[0].title, "Monthly timeline");
  assert.deepEqual(ids(long.items.get(JSON.stringify(["date", "2024-03"])).rows), ["end"]);
  const history = app.call("buildTransactionReport", txs, "2024-02", { mode: "history" });
  assert.equal(history.count, 6);
  assert.equal(app.call("buildTransactionReport", [], "2024-02", { mode: "history" }).count, 0);

  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = txs;
  app.setState(value);
  app.evaluate('reportRange = { mode: "custom", start: "2024-02-28", end: "2024-03-01" }; reportDetail = { id: JSON.stringify(["tag", "travel"]), start: reportRange.start, end: reportRange.end, accountId: "" };');
  const html = app.call("renderStats");
  assert.match(html, /travel transactions/);
  assert.match(html, /data-edit-transaction="leap"/);
  assert.match(html, /data-edit-transaction="end"/);
  assert.doesNotMatch(html, /data-edit-transaction="start"/);
  assert.equal(app.getState().settings.selectedMonth, "2026-10");
  app.evaluate('state.transactions.push({ id: "late", date: "2024-02-29", amount: 50, type: "expense", tags: ["travel"], accountId: "main", description: "Late transaction" });');
  assert.match(app.call("renderStats"), /data-edit-transaction="late"/);
  app.evaluate('reportRange.start = "2024-03-01";');
  assert.doesNotMatch(app.call("renderStats"), /travel transactions/);
});

test("report presets apply immediately and invalid custom dates keep the applied report", () => {
  const app = harness();
  const ledger = JSON.parse(JSON.stringify(app.getState()));
  ledger.transactions = [transaction("prior", { date: "2026-09-29" }), transaction("current")];
  app.setState(ledger);
  const mode = app.element("mode", { value: "month" });
  const start = app.element("start", { value: "2026-10-01", focus() { this.focused = true; } });
  const end = app.element("end", { value: "2026-10-31" });
  const apply = app.element("apply");
  const form = app.element("#reportRangeForm", {
    elements: { mode, start, end },
    querySelectorAll: () => [apply],
    querySelector: () => apply
  });
  const dates = app.element("#reportEffectiveDates");
  const error = app.element("#reportDateError", { hidden: true });
  const results = app.element("#reportResults", { querySelector: () => null });
  for (const selector of ["#reportAccount", "#saveReportForm"]) app.element(selector);
  app.call("bindTransactionReport");

  mode.value = "history";
  mode.handlers.change();
  assert.equal(app.evaluate("reportRange.mode"), "history");
  assert.match(dates.innerHTML, /datetime="2026-09-29".*datetime="2026-10-05"/);
  assert.equal(apply.hidden, true);
  const history = results.innerHTML;

  mode.value = "custom";
  mode.handlers.change();
  assert.equal(apply.hidden, false);
  assert.equal(results.innerHTML, history);
  end.value = "2026-09-30";
  form.handlers.submit({ preventDefault() {} });
  assert.equal(error.hidden, false);
  assert.equal(start.attributes["aria-invalid"], "true");
  assert.equal(start.focused, true);
  assert.equal(results.innerHTML, history);
  assert.equal(app.evaluate("reportRange.mode"), "history");

  start.value = "2026-09-29";
  start.handlers.input();
  form.handlers.submit({ preventDefault() {} });
  assert.equal(error.hidden, true);
  assert.match(dates.innerHTML, /datetime="2026-09-29".*datetime="2026-09-30"/);
  assert.equal(app.evaluate("currentTransactionReport(state.settings.selectedMonth).count"), 1);
  assert.equal(app.getState().settings.selectedMonth, "2026-10");

  mode.value = "month";
  mode.handlers.change();
  assert.match(dates.innerHTML, /datetime="2026-10-01".*datetime="2026-10-31"/);
  assert.equal(apply.disabled, true);
  app.evaluate("state.transactions = [];");
  mode.value = "history";
  mode.handlers.change();
  assert.match(dates.innerHTML, /No recorded dates/);
});

test("transaction charts keep transactions behind a selection and paginate drill-down", () => {
  const app = harness();
  const value = JSON.parse(JSON.stringify(app.getState()));
  value.transactions = Array.from({ length: 11 }, (_, index) => transaction(`chart-${index}`, {
    date: `2026-10-${String(index + 1).padStart(2, "0")}`,
    description: `Synthetic ride ${index}`, category: "Transport", tags: ["travel"], amount: 100
  }));
  app.setState(value);
  const initial = app.call("renderStats");
  assert.match(initial, /role="region" aria-label="Daily timeline chart"/);
  assert.match(initial, /aria-label="Oct 1, 2026 · Incoming [^"]+1 entry"/);
  assert.equal((initial.match(/class="report-chart-point"/g) || []).length, 31);
  assert.doesNotMatch(initial, /id="reportDetail"|data-edit-transaction=/);
  assert.match(initial, /Daily closing balance[\s\S]*id="balanceHistoryAccount"/);
  app.evaluate("selectedActivityAccountId = state.accounts[0].id; accountDetail = 'activity'");
  assert.match(app.call("renderAccounts"), /data-account-detail="activity" aria-pressed="true"/);
  assert.doesNotMatch(app.call("renderAccounts"), /id="dailyBalanceHistory"/);

  app.evaluate('reportDetail = { id: JSON.stringify(["tag", "travel"]), start: "2026-10-01", end: "2026-10-31", accountId: "", page: 0 };');
  const first = app.call("renderStats");
  assert.match(first, /travel transactions/);
  assert.match(first, /1–8 of 11/);
  assert.equal((first.match(/data-edit-transaction=/g) || []).length, 8);
  app.evaluate("reportDetail.page = 1;");
  const second = app.call("renderStats");
  assert.match(second, /9–11 of 11/);
  assert.equal((second.match(/data-edit-transaction=/g) || []).length, 3);
  assert.match(second, /Outgoing ₹1,100[^<]* · 11 entries/);
});

test("transaction report applies the scoped transfer side and direction to every breakdown and ledger row", () => {
  const app = harness();
  const txs = [
    transaction("salary", { amount: 1500, type: "income", category: "Salary", tags: ["monthly"] }),
    transaction("buy", { amount: 250, tags: ["monthly", "food", "monthly"] }),
    transaction("send", { amount: 500, type: "transfer", toAccountId: "other", tags: ["monthly"] }),
    transaction("receive", { amount: 90, type: "transfer", accountId: "other", toAccountId: "main", tags: ["monthly"] }),
    transaction("elsewhere", { amount: 20, accountId: "other" })
  ];
  const build = (accountId, income = true, expense = true) => app.call("buildTransactionReport", txs, "2026-10",
    { mode: "month" }, { accountId, income, expense });
  const all = build("");
  assert.equal(all.items.get("income").amount, 1500);
  assert.equal(all.items.get("expense").amount, 270);
  assert.equal(all.count, 3);
  const main = build("main");
  assert.equal(main.items.get("income").amount, 1590);
  assert.equal(main.items.get("expense").amount, 750);
  assert.equal(main.count, 4);
  assert.equal(build("other").items.get("income").amount, 500);
  assert.equal(build("other").items.get("expense").amount, 110);
  const monthly = main.items.get(JSON.stringify(["tag", "monthly"]));
  assert.equal(monthly.rows.length, 4);
  assert.deepEqual({ ...monthly.amounts }, { income: 1590, expense: 750 });
  assert.deepEqual({ ...main.items.get(JSON.stringify(["date", "2026-10-05"])).amounts }, { income: 1590, expense: 750 });
  assert.deepEqual(main.sections[1].groups.filter(group => group.label.startsWith("Transfer")).map(group => group.label).join(", "),
    "Transfer Debit, Transfer Credit");
  const incoming = build("main", true, false);
  assert.equal(incoming.items.has("expense"), false);
  assert.equal(incoming.count, 2);
  assert.equal(incoming.items.get(JSON.stringify(["tag", "monthly"])).amount, 1590);
  assert.equal(build("main", false, true).count, 2);
  assert.equal(build("main", false, false).count, 0);

  app.getState().transactions.push(...txs);
  app.evaluate('reportFilters.accountId = "main"; reportDetail = { id: JSON.stringify(["tag", "monthly"]), start: "2026-10-01", end: "2026-10-31", accountId: "main" };');
  const html = app.call("renderStats");
  assert.match(html, /Transfer Debit<\/span>.*class="amount expense">-₹500\.00/);
  assert.match(html, /Transfer Credit<\/span>.*class="amount income">\+₹90\.00/);
  assert.doesNotMatch(html, /data-edit-transaction="elsewhere"/);
  app.evaluate("reportFilters.income = false; reportFilters.expense = false;");
  assert.match(app.call("renderStats"), /Turn on Incoming or Outgoing to show transactions/);
  assert.doesNotMatch(app.call("renderStats"), /id="reportDetail"/);
});

test("saved reports retain structured evidence and prior figures through encrypted reloads and late ledger changes", async () => {
  const app = harness();
  const draft = app.getState();
  const { valid, nextState: ledger } = app.call("buildStatementImportPlan", statement, draft, {
    institutionName: statement.institution.name, reviewed: true, options: { createCheckpoint: false },
    sections: [{ accountId: "main", periodStart: "2026-10-01", periodEnd: "2026-10-31", rows: [{ type: "expense" }] }]
  });
  assert.equal(valid, true);
  ledger.transactions.push(transaction("extra", { amount: 125, category: "Food", tags: ["repeat", "food", "food"] }));
  const range = { mode: "month", month: "2026-10" };
  const filters = { accountId: "main", income: false, expense: true };
  const capture = () => app.call("captureReportVersion", ledger, range, filters);
  const first = await capture();
  assert.equal(first.headlines[0].amount, 925);
  assert.equal(first.start, "2026-10-01");
  assert.equal(first.end, "2026-10-31");
  assert.equal(first.coverage[0].batchId, ledger.importBatches[0].id);
  assert.equal(first.rows[0].sourceIds[0], ledger.statementObservations[0].id);
  assert.doesNotMatch(JSON.stringify(first), /EXAMPLE GROCER/);
  const report = { id: "october", name: "Synthetic October report", range, filters, versions: [first] };
  assert.equal(app.call("savedReportVersionChanged", first, await capture()), false);
  ledger.settings.selectedMonth = "2026-11";
  ledger.transactions.reverse();
  ledger.transactions.push(transaction("next-month", { date: "2026-11-01", amount: 100 }));
  assert.equal(app.call("savedReportVersionChanged", first, await capture()), false);
  ledger.transactions.push(transaction("late", { date: "2026-10-31", amount: 200, tags: ["repeat"] }));
  const second = await capture();
  assert.equal(app.call("savedReportVersionChanged", first, second), true);
  assert.equal(second.headlines[0].amount, 1125);
  ledger.labelRules.push({ labelId: "tag_food", field: "description", phrase: "Synthetic merchant" });
  assert.equal(app.call("savedReportVersionChanged", second, await capture()), true);
  ledger.labelRules.pop();
  assert.equal(app.call("savedReportVersionChanged", second, { ...second, metricVersion: 2 }), true);
  const removed = app.call("undoStatementImportBatch", ledger, ledger.importBatches[0].id);
  const afterRemoval = await app.call("captureReportVersion", removed, range, filters);
  assert.equal(app.call("savedReportVersionChanged", second, afterRemoval), true);
  assert.equal(afterRemoval.coverage.length, 0);
  assert.equal(first.headlines[0].amount, 925);
  assert.equal(first.coverage.length, 1);
  report.versions.push(second);
  ledger.savedReports = [report];
  const storage = new Map();
  const manager = vault.createManager({ async get(key) { return storage.get(key); }, async set(key, value) { storage.set(key, structuredClone(value)); } });
  await manager.begin();
  await manager.create("synthetic report passphrase", ledger);
  assert.doesNotMatch(JSON.stringify([...storage.values()]), /Synthetic October report|EXAMPLE GROCER/);
  manager.lock();
  const decrypted = await manager.unlock("synthetic report passphrase");
  const restored = app.call("prepareBackupState", decrypted).savedReports[0];
  assert.equal(restored.versions.length, 2);
  const historical = app.call("restoreSavedReport", restored, restored.versions[0]);
  assert.equal(historical.items.get("expense").amount, 925);
  assert.equal(historical.items.get('["tag","food"]').rows[0].id, "extra");
  assert.equal(historical.items.get('["tag","food"]').rows.length, 1);
  app.setState(decrypted);
  app.evaluate('savedReportView = { id: "october", version: 0, detail: { id: "expense", accountId: "main", start: "2026-10-01", end: "2026-10-31" } };');
  const html = app.call("renderSavedReports");
  assert.match(html, /Earlier version[\s\S]*₹925\.00[\s\S]*statement row/);
  assert.doesNotMatch(html, /data-edit-transaction|EXAMPLE GROCER/);
  decrypted.savedReports[0].versions[0].headlines[0].transactionIds.push("missing");
  assert.equal(app.call("validateBackupState", decrypted).valid, false);
});

test("saved history derives new bounds while custom snapshots keep their inclusive dates", async () => {
  const app = harness();
  const ledger = app.getState();
  const filters = { accountId: "", income: true, expense: true };
  const capture = range => app.call("captureReportVersion", ledger, range, filters);
  const empty = await capture({ mode: "history" });
  assert.equal(empty.start, "");
  assert.equal(empty.rows.length, 0);
  ledger.transactions.push(transaction("old", { date: "2024-02-29", amount: 80 }));
  ledger.transactions.push(transaction("new", { date: "2026-10-02", amount: 40 }));
  const history = await capture({ mode: "history" });
  assert.equal(history.start, "2024-02-29");
  assert.equal(history.end, "2026-10-02");
  assert.equal(history.headlines[1].amount, 120);
  const custom = await capture({ mode: "custom", start: "2024-02-28", end: "2024-02-29" });
  assert.equal(custom.end, "2024-02-29");
  assert.equal(custom.headlines[1].amount, 80);
  assert.equal(app.call("savedReportVersionChanged", empty, history), true);
  assert.equal(app.call("prepareBackupState", ledger).savedReports.length, 0);
});
