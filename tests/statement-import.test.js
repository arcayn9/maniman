const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.resolve(__dirname, "..");
const example = JSON.parse(fs.readFileSync(path.join(root, "docs/examples/statement-import.example.json"), "utf8"));

function harness() {
  const events = {};
  const context = vm.createContext({
    console,
    document: { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } },
    setTimeout() {},
    clearTimeout() {}
  });
  context.window = context;
  context.addEventListener = (event, handler) => {
    const previous = events[event];
    events[event] = () => { previous?.(); handler(); };
  };
  vm.runInContext(fs.readFileSync(path.join(root, "lib/statement-contract.js"), "utf8"), context);
  vm.runInContext(fs.readFileSync(path.join(root, "app.js"), "utf8"), context);
  return {
    context,
    events,
    call(name, ...args) {
      context.__args = JSON.stringify(args);
      return JSON.parse(vm.runInContext(`JSON.stringify((${name})(...JSON.parse(__args)))`, context));
    }
  };
}

function state() {
  return {
    version: 4,
    settings: { currency: "INR", selectedMonth: "2026-10" },
    accounts: [
      { id: "icici", name: "Main account", currency: "INR", categoryId: "acctcat_savings", openingBalance: 0, balanceCheckpoints: [] },
      { id: "hdfc", name: "Other account", currency: "INR", categoryId: "acctcat_savings", openingBalance: 0, balanceCheckpoints: [] }
    ],
    accountCategories: [{ id: "acctcat_savings", name: "Savings Account", kind: "payment" }],
    transactions: [], transactionCategories: [], tags: [], budgets: [], bills: [], goals: [],
    statementObservations: [], importBatches: [], statementMappings: []
  };
}

function config(document = example) {
  return {
    institutionName: document.institution.name,
    reviewed: true,
    options: { createCheckpoint: true },
    sections: document.statements.map((section) => ({
      accountId: "icici",
      periodStart: section.period.start,
      periodEnd: section.period.end,
      rows: section.transactions.map(() => ({ type: "expense", toAccountId: "", linkTransactionId: "" }))
    }))
  };
}

function clone(value) { return JSON.parse(JSON.stringify(value)); }

function assignmentRule(query, overrides = {}) {
  return {
    id: "sample-rule", name: "Sample rule", enabled: true,
    match: { query, type: "expense", accountId: "icici", tagMode: "all", tagId: "" },
    categoryIds: { expense: "cat_food", income: "" }, tagIds: ["tag_food"], ...overrides
  };
}

function assignments(app, transaction, ledger) {
  return app.call("(tx, ledger) => transactionAssignments(tx, activeAssignmentRules(ledger))", transaction, ledger);
}

test("saved rules use ledger search conditions, merge tags and withhold conflicting categories", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  const primary = assignmentRule("sample cafe", {
    match: { query: "sample cafe", type: "expense", accountId: "icici", tagMode: "tag", tagId: "tag_travel" }
  });
  const competing = assignmentRule("sample cafe", {
    id: "other-rule", categoryIds: { expense: "cat_home", income: "" }, tagIds: ["tag_travel"]
  });
  const tx = { id: "sample-tx", description: "Sample Cafe", type: "expense", accountId: "icici", category: "Other Expense", note: "", tags: ["travel"] };
  ledger.assignmentRules = [primary, competing, { ...primary, id: "paused", enabled: false }];
  assert.equal(app.call("activeAssignmentRules", ledger).length, 2);
  const result = assignments(app, tx, ledger);
  assert.equal(result.conflict, true);
  assert.equal(result.category, null);
  assert.deepEqual(result.tags.map(tag => tag.id), ["tag_food", "tag_travel"]);
  const withoutTag = assignments(app, { ...tx, tags: [] }, ledger);
  assert.equal(withoutTag.category.id, "cat_home");
  assert.equal(assignments(app, { ...tx, accountId: "hdfc" }, ledger).names.length, 0);
});

test("multi-phrase rules match either literal phrase in preview and import", () => {
  const app = harness();
  const rule = assignmentRule("");
  Object.assign(rule.match, { mode: "phrases", conditions: ["Sample Cafe", "Cafe Partners"].map(text => ({ operator: "contains", text })) });
  const ledger = app.call("normalizeState", { ...state(), assignmentRules: [rule] });
  assert.equal(app.call("validateBackupState", ledger).valid, true);
  const rows = [
    { id: "a", description: "SAMPLE CAFE lunch" },
    { id: "b", description: "Different entry", note: "Cafe Partners" },
    { id: "c", description: "Sample merchant" },
    { id: "d", description: "Cafe Partners", accountId: "hdfc" }
  ].map(tx => ({ note: "", tags: [], category: "Other", type: "expense", accountId: "icici", ...tx }));
  const preview = app.call("filterLedgerTransactions", rows, "", {
    scope: "all", query: "", type: "expense", account: "icici", tag: "all", ruleMatch: rule.match
  });
  assert.deepEqual(preview.map(tx => tx.id), ["a", "b"]);
  assert.deepEqual(rows.filter(tx => assignments(app, tx, ledger).names.length).map(tx => tx.id), ["a", "b"]);
});

test("advanced rules group literal description conditions and reject invalid operators", () => {
  const app = harness();
  const rule = assignmentRule("");
  Object.assign(rule.match, { mode: "all", conditions: [
    { operator: "starts", text: "UPI/" }, { operator: "word", text: "Cafe (A+B)" }, { operator: "ends", text: "/IN" }
  ] });
  const ledger = app.call("normalizeState", { ...state(), assignmentRules: [rule] });
  const matches = (description, category = "Other") => assignments(app,
    { description, category, type: "expense", accountId: "icici", tags: [] }, ledger).names.length;
  assert.equal(app.call("validateBackupState", ledger).valid, true);
  assert.equal(matches("upi/Cafe (A+B)/IN"), 1);
  assert.equal(matches("UPI/Cafe (A+B)2/IN"), 0);
  assert.equal(matches("UPI/XCafe (A+B)/IN"), 0);
  assert.equal(matches("UPI/merchant/IN", "Cafe (A+B)"), 0);
  assert.equal(matches("ACH/Cafe (A+B)/IN"), 0);
  ledger.assignmentRules[0].match.mode = "any";
  assert.equal(matches("ACH/Cafe (A+B)/OUT"), 1);
  assert.equal(matches("ACH/Cafe AAAB/OUT"), 0);
  ledger.assignmentRules[0].match.conditions[0].operator = "regex";
  assert.equal(app.call("validateBackupState", ledger).valid, false);
  assert.equal(matches("ACH/Cafe (A+B)/IN"), 0);
});

test("reviewed statement rules assign new rows and respect category and tag overrides on import and reimport", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  const description = example.statements[0].transactions[0].description;
  const rule = assignmentRule("", { tagIds: ["tag_food", "tag_travel"] });
  Object.assign(rule.match, { mode: "all", conditions: [{ operator: "starts", text: description }] });
  ledger.assignmentRules = [rule];
  assert.equal(app.call("validateBackupState", ledger).valid, true);
  const defaults = app.call("buildStatementImportPlan", example, ledger, config());
  assert.equal(defaults.valid, true, JSON.stringify(defaults.errors));
  const first = defaults.nextState.transactions[0];
  assert.equal(first.category, ledger.transactionCategories.find(item => item.id === "cat_food").name);
  assert.deepEqual(first.tags, ["food", "travel"]);

  const reviewed = config();
  Object.assign(reviewed.sections[0].rows[0], { categoryId: "cat_home", dismissedRuleTagIds: ["tag_food"] });
  const edited = app.call("buildStatementImportPlan", example, ledger, reviewed);
  assert.equal(edited.valid, true, JSON.stringify(edited.errors));
  const overridden = edited.nextState.transactions[0];
  assert.equal(overridden.category, ledger.transactionCategories.find(item => item.id === "cat_home").name);
  assert.deepEqual(overridden.tags, ["travel"]);
  const repeat = app.call("buildStatementImportPlan", example, edited.nextState, config());
  assert.equal(repeat.valid, true);
  assert.equal(repeat.noChanges, true);
  assert.deepEqual(repeat.nextState.transactions[0], overridden);
});

test("direct upload assignments preserve a category provided in the file and add distinct tags", () => {
  const app = harness();
  const rule = assignmentRule("");
  Object.assign(rule.match, { mode: "phrases", conditions: ["sample cafe", "cafe partners"].map(text => ({ operator: "contains", text })) });
  const ledger = app.call("normalizeState", { ...state(), assignmentRules: [rule] });
  app.context.savedRuleLedger = JSON.stringify(ledger);
  vm.runInContext("state = JSON.parse(savedRuleLedger)", app.context);
  const rows = [
    { description: "Sample Cafe", type: "expense", accountId: "icici", amount: 70 },
    { description: "Cafe Partners", type: "expense", accountId: "icici", amount: 80, category: "Other", tags: "food,travel" }
  ];
  const uploaded = app.call("parseTransactionUpload", JSON.stringify(rows), "synthetic.json");
  assert.equal(uploaded.transactions[0].category, ledger.transactionCategories.find(item => item.id === "cat_food").name);
  assert.deepEqual(uploaded.transactions[0].tags, ["food"]);
  assert.equal(uploaded.transactions[1].category, "Other");
  assert.deepEqual(uploaded.transactions[1].tags, ["food", "travel"]);
});

function statementGroupingReview() {
  const input = clone(example);
  const section = input.statements[0];
  input.source.profile = "hdfc-bank-columns-v1";
  input.source.pageCount = 2;
  section.balances = null;
  const base = section.transactions[0];
  const descriptions = [
    ["UPI-Sample Cafe-cafe@okbank-SYNT0000123-000123456781-coffee", "debit"],
    ["UPI-Sample Cafe-cafe@okbank-SYNT0000123-000123456782-lunch", "debit"],
    ["UPI-Sample Cafeteria-cafeteria@okbank-SYNT0000123-000123456783-drinks", "debit"],
    ["UPI-Sample Cafe-cafe@okbank-SYNT0000123-000123456784-refund", "credit"],
    ["UPI-Sample Cafe-cafe@okbank-SYNT0000123-000123456785-refund", "credit"],
    ["Sample Corner | UTR: 000123456786 | 03/10/2026 | Account XXXX1111", "debit"],
    ["Sample Corner | UTR: 000123456787 | 04/10/2026 | Account XXXX2222", "debit"],
    ["Bank payment 000123456788", "debit"],
    ["Bank payment 000123456789", "debit"]
  ];
  section.transactions = descriptions.map(([description, direction], index) => ({
    ...base, description, direction, observationId: `smart-${index}`, runningBalanceMinor: null,
    references: [], sourceLocation: { page: index === 1 ? 2 : 1, row: index + 1 }
  }));
  section.extraction.transactionRowCount = section.transactions.length;
  return { document: input, ...config(input), smartGrouping: true };
}

test("smart grouping separates direction, account, and near-lookalike merchants", () => {
  const app = harness();
  const pending = statementGroupingReview();
  const ledger = app.call("normalizeState", state());
  pending.sections[0].rows.forEach(choice => { choice.description = "Same visible title"; });
  const original = pending.document.statements[0];
  const another = { ...clone(original), statementId: "another-section", transactions: clone(original.transactions.slice(0, 2)) };
  another.extraction.transactionRowCount = 2;
  pending.document.statements.push(another);
  pending.sections.push({ ...clone(pending.sections[0]), accountId: "hdfc" });
  const results = app.call("statementSmartGroups", pending, ledger);
  assert.deepEqual(results.map(group => group.rows.map(item => item.key)), [
    ["0:0", "0:1"], ["0:3", "0:4"], ["0:5", "0:6"], ["1:0", "1:1"]
  ]);
  assert.equal(results[0].signature.label, "Sample Cafe");
  assert.equal(results[2].signature.kind, "wording");
  assert.equal(results[0].rows[1].row.sourceLocation.page, 2);
});

test("smart grouping uses the transaction currency when the statement account currency is unknown", () => {
  const app = harness();
  const pending = statementGroupingReview();
  const ledger = app.call("normalizeState", state());
  pending.document.statements[0].account.currency = null;
  assert.equal(app.call("statementSmartGroups", pending, ledger).length, 3);
  ledger.accounts[0].currency = "USD";
  assert.deepEqual(app.call("statementSmartGroups", pending, ledger), []);
});

test("smart grouping excludes transfers, owned-account matches, links, and already imported rows", () => {
  const app = harness();
  const pending = statementGroupingReview();
  const ledger = app.call("normalizeState", state());
  const section = pending.document.statements[0];
  const extra = index => ({ ...section.transactions[0], observationId: `extra-${index}` });
  for (let index = 0; index < 4; index += 1) {
    section.transactions.push(extra(index));
    pending.sections[0].rows.push({ type: "expense" });
  }
  pending.sections[0].rows[9].type = "transfer";
  pending.sections[0].rows[10].linkTransactionId = "existing";
  ledger.accounts[1].bankAccountNumber = "000001111";
  section.transactions[11].description += " FROM A/C XXXX1111";
  const identity = app.call("statementObservationIdentity", pending.document, section, section.transactions[12]);
  ledger.statementObservations.push({ id: identity, transactionId: "existing", data: section.transactions[12] });
  assert.deepEqual(app.call("statementSmartGroups", pending, ledger)[0].rows.map(item => item.key), ["0:0", "0:1"]);

  const debit = narratedTransfer("debit");
  const credit = narratedTransfer("credit");
  const imported = app.call("buildStatementImportPlan", debit.input, ledger, debit.options);
  const creditSection = credit.input.statements[0];
  const first = creditSection.transactions[0];
  first.description += " Merchant Branch";
  creditSection.transactions.push({ ...first, observationId: "other-credit",
    description: first.description.replace("000123456789", "000123456788") });
  credit.options.sections[0].rows[0].type = "income";
  credit.options.sections[0].rows.push({ type: "income" });
  assert.equal(app.call("statementSmartGroups", { document: credit.input, ...credit.options }, ledger)[0].rows.length, 2);
  assert.deepEqual(app.call("statementSmartGroups", { document: credit.input, ...credit.options }, imported.nextState), []);
});

test("staged grouping applies selected choices and undo leaves later individual choices intact", () => {
  const app = harness();
  const pending = statementGroupingReview();
  const ledger = app.call("normalizeState", state());
  const staged = (keys, category, tag) => {
    app.context.groupData = JSON.stringify({ pending, ledger, keys, category, tag });
    return JSON.parse(vm.runInContext(`(() => {
      const {pending, ledger, keys, category, tag} = JSON.parse(groupData);
      const error = stageStatementSmartGroup(pending, ledger, "0:0", new Set(keys), { categoryId: category, tagId: tag });
      return JSON.stringify({ error, pending });
    })()`, app.context));
  };
  assert.match(staged(["0:0", "0:2"], "cat_food", "tag_food").error, /selected rows changed/);
  assert.match(staged(["0:0"], "cat_salary", "tag_food").error, /category changed/);
  const applied = staged(["0:0"], "cat_food", "tag_food").pending;
  assert.equal(applied.reviewed, false);
  assert.equal(applied.sections[0].rows[0].categoryId, "cat_food");
  assert.deepEqual(applied.sections[0].rows[0].explicitTagIds, ["tag_food"]);
  assert.equal(applied.sections[0].rows[1].categoryId, undefined);
  applied.smartGrouping = false;
  Object.assign(applied.sections[0].rows[0], { categoryId: "cat_home", description: "Edited description", explicitTagIds: ["tag_food", "tag_travel"] });
  app.context.undoGroupData = JSON.stringify(applied);
  const undone = JSON.parse(vm.runInContext(`(() => {
    const pending = JSON.parse(undoGroupData);
    undoStatementSmartGroup(pending);
    return JSON.stringify(pending.sections[0].rows[0]);
  })()`, app.context));
  assert.equal(undone.categoryId, "cat_home");
  assert.equal(undone.description, "Edited description");
  assert.deepEqual(undone.explicitTagIds, ["tag_travel"]);
});

test("smart groups stage both transfer directions with an owned account and preserve row edits on undo", () => {
  const app = harness();
  const pending = statementGroupingReview();
  pending.sections[0].rows.forEach((choice, index) => {
    choice.type = pending.document.statements[0].transactions[index].direction === "debit" ? "expense" : "income";
  });
  pending.sections[0].rows[0].categoryId = "cat_food";
  const ledger = app.call("normalizeState", state());
  ledger.accounts.push({ ...ledger.accounts[1], id: "other-inr" }, { ...ledger.accounts[1], id: "other-usd", currency: "USD" });
  app.context.transferGroupData = JSON.stringify({ pending, ledger });
  const result = JSON.parse(vm.runInContext(`(() => {
    const { pending, ledger } = JSON.parse(transferGroupData);
    const { rows } = pending.sections[0];
    const stage = (id, keys, toAccountId) => stageStatementSmartGroup(pending, ledger, id, new Set(keys),
      { treatment: "transfer", toAccountId });
    const rejected = ["", "icici", "other-usd"].map(id => stage("0:0", ["0:0"], id));
    const afterRejection = { ...rows[0] };
    const debitError = stage("0:0", ["0:0"], "hdfc");
    undoStatementSmartGroup(pending);
    const afterUndo = { ...rows[0] };
    const secondDebitError = stage("0:0", ["0:0"], "hdfc");
    const creditError = stage("0:3", ["0:3", "0:4"], "hdfc");
    const stagedRows = rows.slice(0, 5).map(choice => ({ ...choice }));
    const reviewed = pending.reviewed;
    const plan = buildStatementImportPlan(pending.document, ledger, { ...pending, reviewed: true });
    rows[3].toAccountId = "other-inr";
    undoStatementSmartGroup(pending);
    return JSON.stringify({ rejected, afterRejection, debitError, afterUndo, secondDebitError, creditError,
      stagedRows, reviewed, plan, editedCredit: rows[3], undoneCredit: rows[4] });
  })()`, app.context));
  assert.ok(result.rejected.every(error => /different owned sender or receiver account/.test(error)));
  assert.deepEqual(result.afterRejection, pending.sections[0].rows[0]);
  assert.deepEqual(result.afterUndo, pending.sections[0].rows[0]);
  assert.deepEqual([result.debitError, result.secondDebitError, result.creditError], ["", "", ""]);
  assert.equal(result.reviewed, false);
  assert.equal(result.stagedRows[0].categoryId, undefined);
  assert.equal(result.stagedRows[1].type, "expense");
  assert.equal(result.plan.valid, true, JSON.stringify(result.plan.errors));
  assert.deepEqual(result.plan.nextState.transactions.filter(tx => tx.type === "transfer").map(tx => [tx.accountId, tx.toAccountId]),
    [["icici", "hdfc"], ["hdfc", "icici"], ["hdfc", "icici"]]);
  assert.equal(result.editedCredit.type, "transfer");
  assert.equal(result.editedCredit.toAccountId, "other-inr");
  assert.equal(result.undoneCredit.type, "income");
  assert.equal(result.undoneCredit.toAccountId, "");
});

test("statement commit resolves category and staged tags by current ID and protects existing links", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  ledger.transactionCategories.find(item => item.id === "cat_food").name = "Meals";
  ledger.tags.find(item => item.id === "tag_food").name = "meals";
  ledger.labelRules = [{ labelId: "tag_food", field: "description", phrase: "example grocer" }];
  const review = config();
  review.sections[0].rows[0] = { type: "expense", categoryId: "cat_food", labelIds: ["tag_food"], explicitTagIds: ["tag_food"] };
  const result = app.call("buildStatementImportPlan", example, ledger, review);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.nextState.transactions[0].category, "Meals");
  assert.deepEqual(result.nextState.transactions[0].tags, ["meals"]);
  assert.deepEqual(result.nextState.statementObservations[0].data, example.statements[0].transactions[0]);
  assert.equal(app.call("buildStatementImportPlan", example, result.nextState, review).noChanges, true);
  ledger.transactionCategories.find(item => item.id === "cat_other_expense").name = "Unsorted";
  assert.equal(app.call("buildStatementImportPlan", example, ledger, config()).nextState.transactions[0].category, "Unsorted");
  review.sections[0].rows[0].categoryId = "cat_salary";
  assert.match(app.call("buildStatementImportPlan", example, ledger, review).errors.join(" "), /available category/);
  review.sections[0].rows[0].categoryId = "cat_deleted";
  assert.match(app.call("buildStatementImportPlan", example, ledger, review).errors.join(" "), /available category/);
  review.sections[0].rows[0].categoryId = "cat_food";
  review.sections[0].rows[0].explicitTagIds = ["tag_deleted"];
  assert.match(app.call("buildStatementImportPlan", example, ledger, review).errors.join(" "), /unavailable staged tag/);
  ledger.transactions = [{ id: "manual", type: "expense", date: "2026-10-05", amount: 800, accountId: "icici",
    category: "Home", description: "Manual expense", tags: ["travel"] }];
  review.sections[0].rows[0].linkTransactionId = "manual";
  const linked = app.call("buildStatementImportPlan", example, ledger, review);
  assert.equal(linked.valid, true);
  assert.equal(linked.nextState.transactions[0].category, "Home");
  assert.deepEqual(linked.nextState.transactions[0].tags, ["travel"]);
});

test("metadata renames preserve seeded IDs, references, and unchanged import ownership after reload", () => {
  const app = harness();
  const ledger = app.call("normalizeState", {
    ...state(),
    budgets: [{ id: "budget", category: "Other", limit: 100 }],
    bills: [{ id: "bill", category: "Other", accountId: "icici", amount: 15 }],
    labelRules: [{ labelId: "tag_food", field: "description", phrase: "example grocer" }],
    transactions: [{ id: "income", type: "income", accountId: "icici", date: "2026-10-05", amount: 10, category: "Other" }]
  });
  const review = config();
  review.sections[0].rows[0].labelIds = ["tag_food"];
  const imported = app.call("buildStatementImportPlan", example, ledger, review);
  assert.equal(imported.valid, true);
  const renamed = app.call("buildMetadataEdit", imported.nextState, "transactionCategories", "cat_other_expense",
    { name: "Unsorted expenses", type: "expense", color: "#445566", keywords: "uncategorized" }).next;
  const retagged = app.call("buildMetadataEdit", renamed, "tags", "tag_food",
    { name: "meals", color: "#345678", keywords: "coffee, lunch", autoTag: true }).next;
  const restored = app.call("prepareBackupState", retagged);
  assert.equal(restored.transactionCategories.find(item => item.id === "cat_other_expense").name, "Unsorted expenses");
  assert.equal(restored.transactionCategories.some(item => item.type === "expense" && item.name === "Other"), false);
  assert.equal(restored.transactions[0].category, "Other");
  assert.equal(restored.transactions[1].category, "Unsorted expenses");
  assert.equal(restored.budgets[0].category, "Unsorted expenses");
  assert.equal(restored.bills[0].category, "Unsorted expenses");
  assert.deepEqual(restored.transactions[1].tags, ["meals"]);
  assert.equal(restored.labelRules[0].labelId, "tag_food");
  assert.equal(restored.tags.some(item => item.name === "food"), false);
  assert.deepEqual(restored.statementObservations, imported.nextState.statementObservations);
  assert.equal(app.call("undoStatementImportBatch", restored, imported.batch.id).transactions.length, 1);

  const another = clone(example);
  another.source.documentId = "synthetic-new-import";
  assert.equal(app.call("buildStatementImportPlan", another, restored, config(another)).nextState.transactions.at(-1).category,
    "Unsorted expenses");
  assert.match(app.call("buildMetadataEdit", restored, "transactionCategories", "cat_other_expense",
    { name: "Unsorted expenses", type: "income", color: "#445566" }).error, /current type/);
  assert.match(app.call("buildMetadataEdit", restored, "tags", "tag_food",
    { name: "COMMUTE", color: "#445566" }).error, /already in use/);
  restored.transactionCategories.push({ id: "custom", type: "expense", name: "Custom spending", color: "#445566", keywords: [] });
  assert.equal(app.call("buildMetadataEdit", restored, "transactionCategories", "custom",
    { name: "Custom income", type: "income", color: "#445566" }).next.transactionCategories.find(item => item.id === "custom").type, "income");
  restored.bills[0].category = "Custom spending";
  assert.match(app.call("buildMetadataEdit", restored, "transactionCategories", "custom",
    { name: "Custom income", type: "income", color: "#445566" }).error, /current type/);
});

test("editing account metadata retains bank numbers and checkpoints and blocks incompatible reclassification", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  Object.assign(ledger.accounts[0], { bankAccountNumber: "0001234567", balanceCheckpoints: [
    { id: "checkpoint", date: "2026-10-01", position: "end", balance: 35 }
  ] });
  const changes = { name: "Main renamed", color: "#112233", categoryId: "acctcat_savings" };
  const edited = app.call("buildMetadataEdit", ledger, "accounts", "icici", changes).next;
  assert.equal(edited.accounts[0].id, "icici");
  assert.equal(edited.accounts[0].name, "Main renamed");
  assert.equal(edited.accounts[0].bankAccountNumber, "0001234567");
  assert.deepEqual(edited.accounts[0].balanceCheckpoints, ledger.accounts[0].balanceCheckpoints);
  assert.match(app.call("buildMetadataEdit", ledger, "accounts", "icici",
    { ...changes, categoryId: "acctcat_cash" }).error, /retain the saved account number/);
  const category = app.call("buildMetadataEdit", edited, "accountCategories", "acctcat_savings",
    { name: "Bank accounts", color: "#334455", kind: "payment" }).next;
  const restored = app.call("normalizeState", category);
  assert.equal(restored.accountCategories.find(item => item.id === "acctcat_savings").name, "Bank accounts");
  assert.equal(restored.accountCategories.some(item => item.name === "Savings Account"), false);
});

test("bulk category and tag edits guard filtered entries and undo only memberships and values that still match", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  ledger.transactions = [
    { id: "expense", type: "expense", accountId: "icici", date: "2026-10-05", amount: 5, note: "original",
      description: "Coffee shop", category: "Food", tags: ["travel"], statementEvidence: ["source"] },
    { id: "transfer", type: "transfer", accountId: "hdfc", toAccountId: "icici", date: "2026-10-05", amount: 7,
      description: "Coffee reimbursement", category: "Transfer", tags: [] },
    { id: "not-matching", type: "income", accountId: "icici", date: "2026-09-02", amount: 15, description: "Coffee" }
  ];
  const view = { scope: "month", account: "icici", query: "coffee", type: "all", tag: "all" };
  const options = { expense: "cat_groceries", addTag: "tag_food", removeTag: "tag_travel" };
  assert.match(app.call("buildLedgerBulkPlan", ledger, view, ["expense", "not-matching"], options).error, /selected entries changed/);
  const plan = app.call("buildLedgerBulkPlan", ledger, view, ["expense", "transfer"], options);
  assert.equal(plan.changes.length, 2);
  const staged = app.call("applyLedgerBulkChanges", ledger, plan.changes);
  assert.equal(staged.next.transactions[0].category, "Groceries");
  assert.deepEqual(staged.next.transactions[0].tags, ["food"]);
  assert.deepEqual(staged.next.transactions[0].statementEvidence, ["source"]);
  assert.equal(staged.next.transactions[1].category, "Transfer");
  assert.deepEqual(staged.next.transactions[1].tags, ["food"]);
  Object.assign(staged.next.transactions[0], { category: "Health", note: "later edit", tags: ["food", "commute"] });
  staged.next.transactions[1].tags = ["travel"];
  const undone = app.call("applyLedgerBulkChanges", staged.next, plan.changes, true);
  assert.equal(undone.next.transactions[0].category, "Health");
  assert.equal(undone.next.transactions[0].note, "later edit");
  assert.deepEqual(undone.next.transactions[0].tags, ["commute", "travel"]);
  assert.deepEqual(undone.next.transactions[1].tags, ["travel"]);
  assert.deepEqual(ledger.transactions[0].tags, ["travel"]);
});

function narratedTransfer(direction, { date = direction === "debit" ? "2026-10-05" : "2026-10-08",
  id = "000123456789", treatment = "transfer", description } = {}) {
  const input = clone(example);
  const debit = direction === "debit";
  const section = input.statements[0];
  Object.assign(input.source, { documentId: `narrated-${direction}`, profile: debit ? "hdfc-bank-columns-v1" : "icici-savings-mode-columns-v1" });
  Object.assign(section, { balances: null, observedTransactionRange: { start: date, end: date } });
  Object.assign(section.transactions[0], { transactionDate: date, postingDate: date, direction,
    description: debit ? `IMPS-${id}-Synthetic debit` : `MMT/IMPS/${id}/Synthetic credit`,
    runningBalanceMinor: null, references: [{ type: "bank_reference", value: debit ? "L1234567" : "R9876543" }] });
  const options = config(input);
  options.options.createCheckpoint = false;
  options.sections[0].accountId = debit ? "hdfc" : "icici";
  options.sections[0].rows[0] = { type: treatment, toAccountId: debit ? "icici" : "hdfc", description };
  return { input, options };
}

test("narration IDs link both import orders across three days and preserve edited descriptions", () => {
  const app = harness();
  for (const direction of ["debit", "credit"]) {
    const first = narratedTransfer(direction, { description: "My edited transfer" });
    const other = narratedTransfer(direction === "debit" ? "credit" : "debit");
    const initial = app.call("buildStatementImportPlan", first.input, state(), first.options);
    assert.equal(initial.valid, true);
    const groups = app.call("statementBulkTransferGroups", other.input, other.options.sections, initial.nextState, { includeReviewed: true });
    assert.equal(groups[0][0].tx.id, initial.nextState.transactions[0].id);
    const duplicate = app.call("buildStatementImportPlan", other.input, initial.nextState, other.options);
    assert.equal(duplicate.valid, false);
    assert.match(duplicate.errors.join(" "), /link the matching transfer/);
    Object.assign(other.options.sections[0].rows[0], { linkTransactionId: groups[0][0].tx.id, bankTransferLink: groups[0][0].tx.id });
    const linked = app.call("buildStatementImportPlan", other.input, initial.nextState, other.options);
    assert.equal(linked.valid, true, JSON.stringify(linked.errors));
    assert.equal(linked.nextState.transactions.length, 1);
    assert.equal(linked.nextState.transactions[0].description, "My edited transfer");
    const evidence = linked.nextState.statementObservations.map(item => item.data);
    assert.deepEqual(evidence.map(item => item.description), [first, other].map(item => item.input.statements[0].transactions[0].description));
    assert.equal(new Set(evidence.map(row => row.postingDate)).size, 2);
    assert.equal(app.call("buildStatementImportPlan", other.input, linked.nextState, other.options).noChanges, true);
  }
});

test("narration transfer suggestions reject wider dates, distinct IDs, repeated IDs and edited amounts", () => {
  const app = harness();
  const first = narratedTransfer("debit");
  const initial = app.call("buildStatementImportPlan", first.input, state(), first.options);
  const options = { includeReviewed: true };
  for (const change of [{ date: "2026-10-09" }, { id: "000123456780" }, { id: "000000000000" }]) {
    const other = narratedTransfer("credit", change);
    assert.deepEqual(app.call("statementBulkTransferGroups", other.input, other.options.sections, initial.nextState, options), []);
  }
  const other = narratedTransfer("credit");
  const oldAmount = clone(initial.nextState);
  oldAmount.transactions[0].amount += 1;
  assert.deepEqual(app.call("statementBulkTransferGroups", other.input, other.options.sections, oldAmount, options), []);

  const section = other.input.statements[0];
  const row = section.transactions[0];
  section.transactions.push({ ...row, observationId: "repeat-id", amountMinor: row.amountMinor + 1 });
  section.extraction.transactionRowCount = 2;
  other.options.sections[0].rows.push({});
  assert.deepEqual(app.call("statementBulkTransferGroups", other.input, other.options.sections, initial.nextState, options), []);
  other.options.sections[0].rows[0].linkTransactionId = initial.nextState.transactions[0].id;
  other.options.sections[0].rows[0].bankTransferLink = initial.nextState.transactions[0].id;
  const stale = app.call("buildStatementImportPlan", other.input, initial.nextState, other.options);
  assert.equal(stale.valid, false);
  assert.match(stale.errors.join(" "), /transfer match changed/);
});

test("a confirmed narration match can convert one ordinary entry, while manual entries use explicit linking", () => {
  const app = harness();
  const first = narratedTransfer("debit", { treatment: "expense", description: "My outgoing transfer" });
  const other = narratedTransfer("credit");
  const initial = app.call("buildStatementImportPlan", first.input, state(), first.options);
  const [entry] = initial.nextState.transactions;
  assert.deepEqual(app.call("statementBulkTransferGroups", other.input, other.options.sections, initial.nextState), []);
  assert.equal(app.call("statementBulkTransferGroups", other.input, other.options.sections, initial.nextState,
    { includeReviewed: true })[0][0].tx.id, entry.id);
  other.options.sections[0].rows[0].linkTransactionId = entry.id;
  other.options.sections[0].rows[0].bankTransferLink = entry.id;
  const linked = app.call("buildStatementImportPlan", other.input, initial.nextState, other.options);
  assert.equal(linked.valid, true, JSON.stringify(linked.errors));
  assert.equal(linked.nextState.transactions.length, 1);
  const [transfer] = linked.nextState.transactions;
  assert.equal(transfer.id, entry.id);
  assert.equal(transfer.type, "transfer");
  assert.equal(transfer.description, entry.description);
  assert.equal(transfer.statementOrigin, null);

  const manual = state();
  manual.transactions.push({ id: "manual", type: "transfer", date: "2026-10-08", currency: "INR", amount: 800,
    accountId: "hdfc", toAccountId: "icici", description: "Manual transfer" });
  other.options.sections[0].rows[0] = { linkTransactionId: "manual" };
  assert.deepEqual(app.call("statementBulkTransferGroups", other.input, other.options.sections, manual,
    { includeReviewed: true }), []);
  const attached = app.call("buildStatementImportPlan", other.input, manual, other.options);
  assert.equal(attached.valid, true, JSON.stringify(attached.errors));
  assert.equal(attached.nextState.transactions[0].description, "Manual transfer");
});

test("guided duplicate cleanup merges separate entries, retains source dates and survives either import deletion", () => {
  for (const pair of [["expense", "income"], ["transfer", "transfer"]]) {
    const app = harness();
    const first = narratedTransfer("debit", { treatment: pair[0] });
    const other = narratedTransfer("credit", { treatment: pair[1] });
    other.options.sections[0].rows[0].keepSeparate = true;
    const a = app.call("buildStatementImportPlan", first.input, state(), first.options);
    const b = app.call("buildStatementImportPlan", other.input, a.nextState, other.options);
    assert.equal(b.valid, true);
    const [debit, credit] = b.nextState.transactions;
    const after = app.call("buildTransferCleanupPlan", b.nextState, debit.id, credit.id);
    assert.equal(after.transactions.length, 1);
    assert.equal(after.transactions[0].type, "transfer");
    assert.equal(after.transactions[0].accountId, "hdfc");
    assert.equal(after.transactions[0].toAccountId, "icici");
    assert.deepEqual(after.statementObservations.map(item => item.data), b.nextState.statementObservations.map(item => item.data));
    assert.equal(after.statementObservations.every(item => item.transactionId === after.transactions[0].id), true);
    assert.equal(app.call("buildStatementImportPlan", other.input, after, other.options).noChanges, true);
    for (const [firstId, nextId] of [[a.batch.id, b.batch.id], [b.batch.id, a.batch.id]]) {
      const partial = app.call("undoStatementImportBatch", after, firstId);
      assert.equal(partial.transactions.length, 1);
      assert.equal(partial.statementObservations.length, 1);
      const removed = app.call("undoStatementImportBatch", partial, nextId);
      assert.equal(removed.transactions.length, 0);
    }
    const edited = clone(b.nextState);
    Object.assign(edited.transactions[0], { note: "Debit note", tags: ["transfer"] });
    Object.assign(edited.transactions[1], { description: "My description", note: "Credit note", tags: ["rent-split"] });
    const retained = app.call("buildTransferCleanupPlan", edited, debit.id, credit.id);
    assert.equal(retained.transactions[0].description, "My description");
    assert.equal(retained.transactions[0].note, "Debit note\nCredit note");
    assert.deepEqual(retained.transactions[0].tags, ["transfer", "rent-split"]);
    const partial = app.call("undoStatementImportBatch", retained, a.batch.id);
    assert.equal(app.call("undoStatementImportBatch", partial, b.batch.id).transactions.length, 1);
    edited.transactions[0].description = "Competing edited description";
    assert.equal(app.call("buildTransferCleanupPlan", edited, debit.id, credit.id), null);
    edited.transactions[0].description = debit.description;
    edited.transactions[1].billId = "existing-bill";
    assert.equal(app.call("buildTransferCleanupPlan", edited, debit.id, credit.id), null);
  }
});

function importedCleanupPair(app, debitProfile, debitDescription, creditProfile, creditDescription, options = {}) {
  const ledger = options.ledger || state();
  const accounts = options.accounts || ["sbi-one", "another-owned-account"];
  for (const id of accounts) {
    if (!ledger.accounts.some(account => account.id === id)) ledger.accounts.push({ ...ledger.accounts[0], id, name: id });
  }
  const sides = [
    ["debit", debitProfile, debitDescription, "expense", options.debitReferences || []],
    ["credit", creditProfile, creditDescription, "income", options.creditReferences || []]
  ];
  let current = ledger;
  for (const [index, [direction, profile, description, treatment, references]] of sides.entries()) {
    const { input, options: review } = narratedTransfer(direction, { treatment });
    Object.assign(input.source, { profile, documentId: `cleanup-${direction}-${options.label || "pair"}` });
    Object.assign(input.statements[0].transactions[0], { description, references });
    Object.assign(review.sections[0], { accountId: accounts[index] });
    Object.assign(review.sections[0].rows[0], options.asTransfers
      ? { type: "transfer", toAccountId: accounts[1 - index], keepSeparate: true }
      : { keepSeparate: true });
    const result = app.call("buildStatementImportPlan", input, current, review);
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    current = result.nextState;
  }
  return current;
}

test("duplicate transfer review accepts SBI, generic and card evidence across owned account pairs", () => {
  const app = harness();
  const ledger = importedCleanupPair(app, "sbi-savings-columns-v1", "TRANSFER TO UPI/DR/000123456789/Synthetic",
    "sbi-savings-columns-v1", "UPI/CR/000123456789/Synthetic", { label: "same-profile", accounts: ["sbi-first", "sbi-second"] });
  const mixed = importedCleanupPair(app, "sbi-savings-columns-v1", "UPI/DR/000123456780/Synthetic",
    "hdfc-bank-columns-v1", "UPI-Invented-store.example@okbank-SYNT0000123-000123456780-synthetic",
    { ledger, label: "mixed-profile", accounts: ["sbi-first", "personal-savings"] });
  const combined = importedCleanupPair(app, "generic-explicit-columns-v1", "NEFT to owned card",
    "hdfc-credit-card-billing-v1", "NEFT payment | UTR: SYNTH0001000",
    { ledger: mixed, label: "card", accounts: ["generic-savings", "owned-card"], debitReferences: [{ type: "utr", value: "SYNTH0001000" }] });

  const candidates = app.call("transferCleanupCandidates", combined);
  assert.deepEqual(candidates.map(({ from, to }) => [from.id, to.id]),
    [["sbi-first", "sbi-second"], ["sbi-first", "personal-savings"], ["generic-savings", "owned-card"]]);
  const { debit, credit } = candidates[2];
  const merged = app.call("buildTransferCleanupPlan", combined, debit.tx.id, credit.tx.id);
  assert.equal(merged.transactions.length, 5);
  assert.equal(merged.statementObservations.length, 6);
  assert.equal(merged.transactions.find(tx => tx.id === debit.tx.id).toAccountId, "owned-card");
});

test("duplicate transfer review matches saved HDFC and SBI NEFT legs with a wrapped reference", () => {
  const app = harness();
  const debit = "NEFTDR-SBIN0000456-Synthetic payee-HDFCH00000001234-NETBANKING";
  const credit = "DEP TFR NEFT*HDFC0000123*HDFCH0000 0001234*Synthetic sender 00000000001234";
  const ledger = importedCleanupPair(app, "hdfc-bank-columns-v1", debit, "sbi-savings-columns-v1", credit,
    { asTransfers: true, accounts: ["owned-hdfc", "owned-sbi"] });
  const [out, incoming] = ledger.transactions;
  assert.equal(out.type, "transfer");
  assert.equal(incoming.type, "transfer");
  const candidates = app.call("transferCleanupCandidates", ledger);
  assert.deepEqual(candidates.map(({ from, to }) => [from.id, to.id]), [["owned-hdfc", "owned-sbi"]]);
  const merged = app.call("buildTransferCleanupPlan", ledger, out.id, incoming.id);
  assert.equal(merged.transactions.length, 1);
  assert.deepEqual(merged.statementObservations.map(item => item.data.description), [debit, credit]);

  for (const description of [
    credit.replace("0001234*", "0001235*"),
    credit.replace("HDFC0000123", "SBIN0000123"),
    credit.replace("HDFCH0000 0001234*", "00000000001234*")
  ]) {
    const changed = clone(ledger);
    changed.statementObservations[1].data.description = description;
    assert.deepEqual(app.call("transferCleanupCandidates", changed), []);
  }
  const ambiguous = clone(ledger);
  ambiguous.statementObservations[0].data.description += "-HDFCH00000001235";
  assert.deepEqual(app.call("transferCleanupCandidates", ambiguous), []);
});

test("duplicate transfer review keeps amount-only, local or conflicting references and repeated IDs out of merge suggestions", () => {
  const app = harness();
  const ledger = importedCleanupPair(app, "generic-explicit-columns-v1", "UPI/RRN: 000123456789/Synthetic",
    "sbi-savings-columns-v1", "UPI/CR/000123456789/Synthetic");
  assert.equal(app.call("transferCleanupCandidates", ledger).length, 1);
  for (const change of [
    { description: "UPI payment account number 000123456789" },
    { description: "UPI account XXXX6789", references: [{ type: "bank_reference", value: "000123456789" }] },
    { description: "UPI/DR/000123456789/Synthetic" },
    { description: "UPI/CR/000123456789/Synthetic | RRN: 000123456780" },
    { description: "UPI/CR/000123456789/Synthetic", references: [{ type: "rrn", value: "000123456780" }] },
    { amountMinor: 80001 },
    { postingDate: "2026-10-09" }
  ]) {
    const changed = clone(ledger);
    Object.assign(changed.statementObservations[1].data, change);
    assert.deepEqual(app.call("transferCleanupCandidates", changed), [], JSON.stringify(change));
  }
  const reused = clone(ledger);
  const [source] = reused.statementObservations;
  reused.transactions.push({ ...reused.transactions[0], id: "another-debit" });
  reused.statementObservations.push({ ...source, id: "other-observation", transactionId: "another-debit" });
  assert.deepEqual(app.call("transferCleanupCandidates", reused), []);
});

test("duplicate transfer review can reach account pairs beyond its first 20 matches", () => {
  const app = harness();
  const ledger = importedCleanupPair(app, "sbi-savings-columns-v1", "UPI/DR/000123456789/Synthetic",
    "generic-explicit-columns-v1", "UPI RRN: 000123456789");
  const [debit, credit] = ledger.transactions;
  const [source, destination] = ledger.statementObservations;
  for (let i = 1; i <= 20; i++) {
    const id = String(200000 + i).padStart(12, "0");
    const debitDescription = `UPI/DR/${id}/Source`, creditDescription = `UPI RRN: ${id}`;
    ledger.transactions.push({ ...debit, id: `db-${i}`, description: debitDescription },
      { ...credit, id: `cr-${i}`, description: creditDescription });
    ledger.statementObservations.push(
      { ...source, id: `source-${i}`, transactionId: `db-${i}`, data: { ...source.data, description: debitDescription } },
      { ...destination, id: `dest-${i}`, transactionId: `cr-${i}`, data: { ...destination.data, description: creditDescription } }
    );
  }
  const lastAccount = { ...ledger.accounts.at(-1), id: "late-account", name: "Later pair account" };
  ledger.accounts.push(lastAccount);
  ledger.transactions.at(-1).accountId = lastAccount.id;
  ledger.statementObservations.at(-1).accountId = lastAccount.id;
  app.context.cleanupLedger = JSON.stringify(ledger);
  vm.runInContext("state = JSON.parse(cleanupLedger)", app.context);
  const first = app.call("renderTransferCleanup");
  assert.match(first, /Page 1 of 2/);
  assert.doesNotMatch(first, /Later pair account/);
  vm.runInContext("transferCleanupPage = 1", app.context);
  const later = app.call("renderTransferCleanup");
  assert.match(later, /Page 2 of 2/);
  assert.match(later, /Later pair account/);
  vm.runInContext("state.statementObservations.pop(); state.transactions.pop()", app.context);
  assert.doesNotMatch(app.call("renderTransferCleanup"), /Page 2 of 2/);
});

function manualTransferTestLedger() {
  const ledger = state();
  ledger.transactions = [
    { id: "manual-out", type: "expense", accountId: "hdfc", date: "2026-10-05", amount: 800,
      category: "Other", description: "Outgoing savings", note: "Sender note", tags: ["savings"] },
    { id: "manual-in", type: "income", accountId: "icici", date: "2026-10-08", amount: 800,
      category: "Other", description: "Incoming savings", note: "Receiver note", tags: ["reconcile"] }
  ];
  return ledger;
}

test("reference-free review suggests unique opposite entries and leaves equal competitors to manual review", () => {
  const app = harness();
  const ledger = manualTransferTestLedger();
  const candidates = app.call("possibleTransferCleanupCandidates", ledger);
  assert.deepEqual(candidates.map(({ from, to }) => [from.id, to.id]), [["hdfc", "icici"]]);
  const [expense, income] = ledger.transactions;
  const recorded = clone(ledger);
  recorded.transactions = recorded.transactions.map(tx => ({ ...tx, type: "transfer", accountId: "hdfc", toAccountId: "icici" }));
  assert.equal(app.call("possibleTransferCleanupCandidates", recorded).length, 1);
  ledger.transactions.push({ ...income, id: "other-credit" });
  assert.deepEqual(app.call("possibleTransferCleanupCandidates", ledger), []);
  ledger.transactions.pop();
  income.date = "2026-10-09";
  assert.deepEqual(app.call("possibleTransferCleanupCandidates", ledger), []);
  const next = app.call("buildTransferCleanupPlan", ledger, expense.id, income.id, income.id);
  assert.equal(next.transactions.length, 1);
  assert.deepEqual(next.transactions[0], { ...income, type: "transfer", accountId: "hdfc", toAccountId: "icici",
    currency: "INR", amountMinor: 80000, category: "Transfer", note: "Sender note\nReceiver note",
    tags: ["savings", "reconcile"], statementEvidence: [], importBatchId: "", statementOrigin: null });
  assert.equal(ledger.transactions.length, 2);
});

test("rejected transfer suggestions stay dismissed after vault restore and can still be merged manually", () => {
  const app = harness();
  const ledger = manualTransferTestLedger();
  const ids = ledger.transactions.map(tx => tx.id).reverse();
  assert.equal(app.call("transferReviewSuggestions", ledger).length, 1);
  const rejected = app.call("buildTransferRejection", ledger, ids);
  assert.deepEqual(rejected.transactions, ledger.transactions);
  assert.deepEqual(rejected.rejectedTransferPairs, [["manual-in", "manual-out"]]);
  assert.equal(app.call("validateBackupState", rejected).valid, true);
  assert.equal(app.call("validateBackupState", { ...rejected, rejectedTransferPairs: [["manual-in", "manual-in"]] }).valid, false);
  const restored = app.call("prepareBackupState", rejected);
  assert.deepEqual(app.call("transferReviewSuggestions", restored), []);
  assert.equal(app.call("buildTransferRejection", restored, [...ids].reverse()), null);
  const merged = app.call("buildTransferCleanupPlan", restored, "manual-out", "manual-in", "manual-out");
  assert.equal(merged.transactions.length, 1);
  assert.deepEqual(merged.rejectedTransferPairs, []);
});

test("rejecting an exact suggestion does not recast it as a possible match", () => {
  const app = harness();
  const ledger = importedCleanupPair(app, "sbi-savings-columns-v1", "UPI/DR/000123456789/Synthetic",
    "sbi-savings-columns-v1", "UPI/CR/000123456789/Synthetic");
  const [first, second] = ledger.transactions;
  const rejected = app.call("buildTransferRejection", ledger, [first.id, second.id]);
  assert.deepEqual(app.call("transferReviewSuggestions", rejected), []);
  assert.equal(app.call("buildTransferCleanupPlan", rejected, first.id, second.id), null);
  assert.deepEqual(rejected.statementObservations, ledger.statementObservations);
});

test("manual transfer merge preserves source observations and rejects incompatible accounts, amounts and bill links", () => {
  const app = harness();
  const ledger = manualTransferTestLedger();
  const incoming = narratedTransfer("credit", { treatment: "income" });
  const result = app.call("buildStatementImportPlan", incoming.input, { ...ledger, transactions: [ledger.transactions[0]] }, incoming.options);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  const [manual, imported] = result.nextState.transactions;
  assert.equal(app.call("possibleTransferCleanupCandidates", result.nextState).length, 1);

  const merged = app.call("buildTransferCleanupPlan", result.nextState, manual.id, imported.id, manual.id);
  assert.equal(merged.transactions.length, 1);
  assert.equal(merged.transactions[0].description, manual.description);
  assert.equal(merged.statementObservations[0].transactionId, manual.id);
  assert.deepEqual(merged.statementObservations[0].data, result.nextState.statementObservations[0].data);
  assert.equal(app.call("undoStatementImportBatch", merged, result.batch.id).transactions.length, 1);
  assert.equal(app.call("buildStatementImportPlan", incoming.input, merged, incoming.options).noChanges, true);

  for (const change of [{ accountId: "hdfc" }, { amount: 801 }, { billId: "bill" },
    { currency: "USD" }, { type: "transfer", accountId: "icici", toAccountId: "hdfc" }]) {
    const changed = clone(ledger);
    Object.assign(changed.transactions[1], change);
    assert.equal(app.call("buildTransferCleanupPlan", changed, "manual-out", "manual-in", "manual-out"), null);
  }
  assert.equal(app.call("buildTransferCleanupPlan", ledger, "manual-out", "manual-in", "unknown"), null);
});

test("manual transfer selections survive ledger filter changes while ordinary bulk selections reset", () => {
  const app = harness();
  app.context.testLedger = JSON.stringify(manualTransferTestLedger());
  vm.runInContext(`state = JSON.parse(testLedger);
    ledgerBulk = { key: ledgerBulkKey(), selected: new Set(["manual-out"]), transferMerge: true };
    ledgerView.query = "Incoming"; currentLedgerResult();`, app.context);
  assert.equal(vm.runInContext('ledgerBulk.selected.has("manual-out")', app.context), true);
  vm.runInContext(`ledgerBulk.transferMerge = false; ledgerView.query = "Savings"; currentLedgerResult();`, app.context);
  assert.equal(vm.runInContext("ledgerBulk.selected.size", app.context), 0);
});

function dailyBalanceStatement(id, postings, { start = "2026-10-01", end = "2026-10-31", profile = "icici-savings-mode-columns-v1" } = {}) {
  const input = clone(example);
  Object.assign(input.source, { documentId: id, profile, pageCount: 2 });
  const section = input.statements[0];
  Object.assign(section.period, { start, end });
  section.balances = null;
  section.transactions = postings.map(({ date, postingDate, balance, page = 1, row }, index) => ({
    ...clone(example.statements[0].transactions[0]),
    observationId: `${id}-${index}`, transactionDate: date, postingDate: postingDate ?? null,
    description: `Synthetic ${id} movement ${index}`, sourceLocation: { page, row: row ?? index + 1 },
    runningBalanceMinor: balance
  }));
  const dates = postings.map(posting => posting.date).sort();
  section.observedTransactionRange = { start: dates[0], end: dates.at(-1) };
  section.extraction.transactionRowCount = postings.length;
  return input;
}

function importDailyBalanceStatement(app, input, ledger = state(), confirmed = {}) {
  const options = config(input);
  options.options.createCheckpoint = false;
  Object.assign(options.sections[0], confirmed);
  const result = app.call("buildStatementImportPlan", input, ledger, options);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  return result;
}

function dailyBalances(app, ledger, month = "2026-10", accountIndex = 0) {
  return Object.fromEntries(app.call("buildDailyBalanceHistory", ledger, ledger.accounts[accountIndex], month)
    .map(day => [day.date, day]));
}

test("daily balances use the posting day and last PDF position, including signed and zero balances", () => {
  const app = harness();
  const input = dailyBalanceStatement("posting-order", [
    { date: "2026-10-01", postingDate: "2026-10-05", balance: 0, page: 2, row: 1 },
    { date: "2026-10-02", postingDate: "2026-10-05", balance: 80000, page: 1, row: 8 },
    { date: "2026-10-08", balance: -80000, page: 2, row: 2 }
  ]);
  const { nextState } = importDailyBalanceStatement(app, input);
  const days = dailyBalances(app, nextState);
  assert.equal(days["2026-10-01"].status, "unknown");
  assert.equal(days["2026-10-05"].status, "observed");
  assert.equal(days["2026-10-05"].amountMinor, 0);
  assert.deepEqual(days["2026-10-05"].evidence[0].location, { page: 2, row: 1 });
  assert.equal(days["2026-10-06"].status, "carried");
  assert.equal(days["2026-10-06"].evidence[0].date, "2026-10-05");
  assert.equal(days["2026-10-08"].amountMinor, -80000);
  assert.equal(dailyBalances(app, nextState, "2026-10", 1)["2026-10-08"].status, "unknown");
});

test("a carried balance crosses the month boundary only within verified statement coverage", () => {
  const app = harness();
  const input = dailyBalanceStatement("month-boundary", [
    { date: "2028-02-28", balance: 500000 }
  ], { start: "2028-02-27", end: "2028-03-02", profile: "hdfc-bank-columns-v1" });
  input.statements[0].account.kind = "unknown";
  const { nextState } = importDailyBalanceStatement(app, input, state(), { periodEnd: "2028-03-04" });
  assert.equal(dailyBalances(app, nextState, "2028-02")["2028-02-29"].status, "carried");
  const march = dailyBalances(app, nextState, "2028-03");
  assert.equal(march["2028-03-01"].amountMinor, 500000);
  assert.equal(march["2028-03-02"].status, "carried");
  assert.equal(march["2028-03-03"].status, "unknown");
  assert.equal(march["2028-03-03"].amountMinor, null);

  const clipped = importDailyBalanceStatement(app, input, state(), { periodStart: "2028-03-01" }).nextState;
  assert.equal(dailyBalances(app, clipped, "2028-02")["2028-02-28"].status, "observed");
  assert.equal(dailyBalances(app, clipped, "2028-03")["2028-03-01"].status, "unknown");
  input.statements[0].period.evidence = null;
  const unverified = importDailyBalanceStatement(app, input).nextState;
  assert.equal(dailyBalances(app, unverified, "2028-03")["2028-03-01"].status, "unknown");
  nextState.importBatches[0].statements[0].period.status = "extracted";
  assert.equal(dailyBalances(app, nextState, "2028-03")["2028-03-01"].status, "unknown");
});

test("a movement with a missing last balance creates a gap until a new observed close", () => {
  const app = harness();
  const input = dailyBalanceStatement("missing-close", [
    { date: "2026-10-04", balance: 400000 },
    { date: "2026-10-06", balance: 320000 },
    { date: "2026-10-06", balance: null },
    { date: "2026-10-08", balance: 160000 }
  ]);
  const { nextState } = importDailyBalanceStatement(app, input);
  const days = dailyBalances(app, nextState);
  assert.equal(days["2026-10-05"].status, "carried");
  assert.equal(days["2026-10-06"].hasMovement, true);
  assert.equal(days["2026-10-06"].status, "unknown");
  assert.equal(days["2026-10-07"].status, "unknown");
  assert.equal(days["2026-10-09"].amountMinor, 160000);

  for (const variant of ["duplicate location", "backward dates", "missing observation"]) {
    const ledger = clone(nextState);
    const [first, second] = ledger.statementObservations;
    if (variant === "duplicate location") second.data.sourceLocation = first.data.sourceLocation;
    if (variant === "backward dates") second.data.postingDate = "2026-10-03";
    if (variant === "missing observation") ledger.statementObservations.pop();
    assert.equal(dailyBalances(app, ledger)["2026-10-04"].status, "unknown", variant);
  }
});

test("agreeing overlap retains both sources and conflicting closes stop carry until a new observed balance", () => {
  const app = harness();
  const first = dailyBalanceStatement("overlap-a", [
    { date: "2026-10-03", balance: 400000 }, { date: "2026-10-06", balance: 320000 },
    { date: "2026-10-09", balance: 240000 }
  ]);
  const second = dailyBalanceStatement("overlap-b", [
    { date: "2026-10-03", balance: 400000 }, { date: "2026-10-06", balance: 280000 }
  ]);
  const a = importDailyBalanceStatement(app, first);
  const b = importDailyBalanceStatement(app, second, a.nextState);
  const days = dailyBalances(app, b.nextState);
  assert.equal(days["2026-10-03"].evidence.length, 2);
  assert.equal(days["2026-10-04"].status, "carried");
  assert.equal(days["2026-10-06"].status, "conflict");
  assert.equal(days["2026-10-06"].amountMinor, null);
  assert.deepEqual(days["2026-10-06"].evidence.map(item => item.amountMinor), [320000, 280000]);
  assert.equal(days["2026-10-07"].status, "unknown");
  assert.equal(days["2026-10-09"].amountMinor, 240000);
  const undone = app.call("undoStatementImportBatch", b.nextState, b.batch.id);
  assert.equal(dailyBalances(app, undone)["2026-10-06"].amountMinor, 320000);
  assert.equal(dailyBalances(app, undone)["2026-10-07"].status, "carried");
});

test("known movements in other statements interrupt carry and direct disagreements remain visible", () => {
  const app = harness();
  const first = dailyBalanceStatement("first-in-overlap", [{ date: "2026-10-04", balance: 400000 }]);
  const { nextState } = importDailyBalanceStatement(app, first);
  const second = dailyBalanceStatement("different-close", [{ date: "2026-10-06", balance: 320000 }]);
  const overlap = importDailyBalanceStatement(app, second, nextState).nextState;
  const conflict = dailyBalances(app, overlap)["2026-10-06"];
  assert.equal(conflict.status, "conflict");
  assert.deepEqual(conflict.evidence.map(item => item.status), ["observed", "carried"]);
  second.source.profile = "generic-example";
  const unsupported = importDailyBalanceStatement(app, second, nextState).nextState;
  const days = dailyBalances(app, unsupported);
  assert.equal(days["2026-10-06"].status, "unknown");
  assert.equal(days["2026-10-07"].status, "unknown");
});

test("daily balance history survives ledger edits and reimport, and undo leaves the current checkpoint intact", () => {
  const app = harness();
  const input = dailyBalanceStatement("independent-checkpoint", [{ date: "2026-10-05", balance: 400000 }]);
  const ledger = state();
  ledger.accounts[0].balanceCheckpoints = [{ id: "manual-balance", date: "2026-11-01", position: "end", balance: 18000 }];
  const imported = importDailyBalanceStatement(app, input, ledger);
  const replay = importDailyBalanceStatement(app, input, imported.nextState);
  assert.equal(replay.noChanges, true);
  assert.deepEqual(dailyBalances(app, replay.nextState), dailyBalances(app, imported.nextState));
  imported.nextState.transactions[0].description = "Edited ledger description";
  assert.equal(dailyBalances(app, imported.nextState)["2026-10-05"].amountMinor, 400000);
  assert.equal(app.call("accountBalance", "icici", imported.nextState), 18000);
  const undone = app.call("undoStatementImportBatch", imported.nextState, imported.batch.id);
  assert.equal(undone.transactions.length, 1);
  assert.equal(dailyBalances(app, undone)["2026-10-05"].status, "unknown");
  assert.equal(app.call("accountBalance", "icici", undone), 18000);
});

test("statement deletion retains accounts and confirmed mappings with either retention choice", () => {
  const app = harness();
  const imported = app.call("buildStatementImportPlan", example, state(), config());
  assert.equal(imported.valid, true);
  const { nextState, batch } = imported;
  const account = nextState.accounts[0];
  const checkpoint = account.balanceCheckpoints[0];
  account.bankAccountNumber = "000123456";
  account.balanceCheckpoints.push({ id: "manual", date: "2026-09-01", balance: 13000, position: "end", source: "manual" });

  const retained = app.call("undoStatementImportBatch", nextState, batch.id, { keepTransactions: true, keepCheckpoints: [checkpoint.id] });
  assert.equal(retained.transactions.length, 1);
  assert.deepEqual(retained.transactions[0].statementEvidence, []);
  assert.equal(retained.transactions[0].statementOrigin, null);
  assert.equal(retained.transactions[0].importBatchId, "");
  assert.equal(retained.importBatches.length, 0);
  assert.equal(retained.statementObservations.length, 0);
  assert.equal(retained.statementMappings[0].accountId, account.id);
  assert.equal(retained.statementMappings[0].importBatchId, undefined);
  assert.equal(retained.accounts[0].bankAccountNumber, "000123456");
  assert.deepEqual(retained.accounts[0].balanceCheckpoints.map(item => item.id), [checkpoint.id, "manual"]);
  assert.equal(retained.accounts[0].balanceCheckpoints[0].source, "manual");
  assert.equal(retained.accounts[0].balanceCheckpoints[0].statementOwned, false);
  assert.deepEqual(retained.accounts[0].balanceCheckpoints[0].statementBatchIds, []);

  const removed = app.call("undoStatementImportBatch", nextState, batch.id);
  assert.equal(removed.transactions.length, 0);
  assert.deepEqual(removed.accounts[0].balanceCheckpoints.map(item => item.id), ["manual"]);
  assert.equal(removed.accounts[0].bankAccountNumber, "000123456");
  assert.equal(removed.statementMappings.length, 1);
  assert.equal(app.call("accountBalance", account.id, retained), 9200);
  assert.equal(app.call("accountBalance", account.id, removed), 13000);
  assert.equal(nextState.importBatches.length, 1);
});

test("statement import preserves source evidence, coverage and exact minor units without mutating input", () => {
  const app = harness();
  const before = state();
  const result = app.call("buildStatementImportPlan", example, before, config());
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.nextState.transactions[0].amount, 800);
  assert.equal(result.nextState.transactions[0].amountMinor, 80000);
  assert.equal(result.nextState.statementObservations[0].data.references[0].value, "SYNTHETIC-REF-001");
  assert.equal(result.batch.statements[0].period.start, "2026-10-01");
  assert.equal(result.nextState.accounts[0].balanceCheckpoints[0].balance, 9200);
  assert.equal(before.transactions.length, 0);
});

test("bulk conversion orients expenses and income as transfers and preserves later account edits on undo", () => {
  const app = harness();
  const ledger = app.call("normalizeState", state());
  ledger.accounts.push({ id: "usd", name: "Dollar account", currency: "USD" });
  ledger.transactions = [
    { id: "expense", type: "expense", accountId: "icici", category: "Food", date: "2026-10-05", amount: 20,
      description: "Synthetic expense", statementEvidence: ["expense-evidence"] },
    { id: "income", type: "income", accountId: "icici", category: "Salary", date: "2026-10-05", amount: 40,
      description: "Synthetic income", statementEvidence: ["income-evidence"] }
  ];
  const view = { scope: "all", query: "", type: "all", account: "all", tag: "all" };
  const selected = ["expense", "income"];
  for (const id of ["icici", "usd", "missing"]) {
    assert.match(app.call("buildLedgerBulkPlan", ledger, view, selected, { transferAccountId: id }).error, /choose (a different|an available)/i);
  }
  const plan = app.call("buildLedgerBulkPlan", ledger, view, selected, { transferAccountId: "hdfc", addTag: "tag_food" });
  const applied = app.call("applyLedgerBulkChanges", ledger, plan.changes);
  assert.equal(applied.count, 2);
  const [expense, income] = applied.next.transactions;
  assert.deepEqual([expense, income].map(tx => [tx.type, tx.accountId, tx.toAccountId, tx.amount, tx.category]),
    [["transfer", "icici", "hdfc", 20, "Transfer"], ["transfer", "hdfc", "icici", 40, "Transfer"]]);
  assert.deepEqual(income.statementEvidence, ["income-evidence"]);
  expense.toAccountId = "new-choice";
  const undone = app.call("applyLedgerBulkChanges", applied.next, plan.changes, true).next;
  assert.equal(undone.transactions[0].toAccountId, "new-choice");
  assert.equal(undone.transactions[1].type, "income");
  assert.equal(undone.transactions[1].category, "Salary");
  assert.deepEqual(undone.transactions[1].tags, []);
});

test("repeat import is idempotent even when source JSON object key order changes", () => {
  const app = harness();
  const first = app.call("buildStatementImportPlan", example, state(), config());
  const reordered = clone(example);
  reordered.statements[0].transactions[0] = Object.fromEntries(Object.entries(reordered.statements[0].transactions[0]).reverse());
  const second = app.call("buildStatementImportPlan", reordered, first.nextState, config(reordered));
  assert.equal(second.valid, true);
  assert.equal(second.noChanges, true);
  assert.equal(second.nextState.transactions.length, 1);
  assert.equal(second.nextState.importBatches.length, 1);
});

test("reopening the same PDF in either converter skips all verified rows before transaction matching", () => {
  const app = harness();
  const python = clone(example);
  const fingerprint = "sha256:" + "0123456789abcdef".repeat(4);
  Object.assign(python.source, { documentId: fingerprint, documentFingerprint: fingerprint, profile: "icici-savings-mode-columns-v1" });
  const section = python.statements[0];
  section.statementId = `${fingerprint}:s1`;
  const original = section.transactions[0];
  Object.assign(original, { observationId: `${fingerprint}:p1:r8`, sourceLocation: { page: 1, row: 8 } });
  section.transactions.push({ ...clone(original), description: "Second purchase", runningBalanceMinor: 840000,
    observationId: `${fingerprint}:p1:r9`, sourceLocation: { page: 1, row: 9 } });
  section.extraction.transactionRowCount = 2;
  section.balances.closing.amountMinor = 840000;
  const browser = clone(python);
  browser.source.converter = "maniman-browser-pdf";
  browser.statements[0].transactions.forEach((row, index) => {
    row.observationId = `${fingerprint}:p1:r${index + 10}`;
    row.sourceLocation.row = index + 10;
    row.description = row.description.replaceAll(" ", "");
    row.hints.paymentRail = "UPI";
  });
  for (const [first, second] of [[python, browser], [browser, python]]) {
    const imported = app.call("buildStatementImportPlan", first, state(), config(first));
    assert.equal(imported.valid, true, JSON.stringify(imported.errors));
    imported.nextState.transactions[0].description = "Edited in the ledger";
    const replay = app.call("buildStatementImportPlan", second, imported.nextState, config(second));
    assert.equal(replay.valid, true, JSON.stringify(replay.errors));
    assert.equal(replay.noChanges, true);
    assert.equal(replay.batch.skippedCount, 2);
    assert.deepEqual(replay.nextState, imported.nextState);

    const changed = clone(second);
    const rows = changed.statements[0].transactions;
    [rows[0].description, rows[1].description] = [rows[1].description, rows[0].description];
    const review = app.call("buildStatementImportPlan", changed, imported.nextState, config(changed));
    assert.equal(review.valid, false);
    assert.match(review.errors[0], /page 1, transaction 1/);

    const different = clone(second);
    different.source.documentFingerprint = "sha256:" + "1".repeat(64);
    const separate = app.call("buildStatementImportPlan", different, imported.nextState, config(different));
    assert.equal(separate.nextState.transactions.length, 4);
  }
});

test("same-day equal-amount genuine purchases remain separate observations and transactions", () => {
  const app = harness();
  const input = clone(example);
  const section = input.statements[0];
  section.transactions.push({ ...clone(section.transactions[0]), observationId: "second-purchase", sourceLocation: { page: 1, row: 2 }, runningBalanceMinor: 840000 });
  section.extraction.transactionRowCount = 2;
  section.balances.closing.amountMinor = 840000;
  const result = app.call("buildStatementImportPlan", input, state(), config(input));
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.nextState.transactions.length, 2);
});

test("account selection and all row treatments require explicit confirmation", () => {
  const app = harness();
  const choice = config();
  choice.sections[0].accountId = "";
  assert.equal(app.call("buildStatementImportPlan", example, state(), choice).valid, false);
  choice.sections[0].accountId = "icici";
  choice.sections[0].rows[0].type = "";
  assert.equal(app.call("buildStatementImportPlan", example, state(), choice).valid, false);
  choice.sections[0].rows[0].type = "expense";
  choice.reviewed = false;
  assert.equal(app.call("buildStatementImportPlan", example, state(), choice).valid, false);
});

test("unknown period and institution can be corrected by user, but invalid calendar dates cannot", () => {
  const app = harness();
  const input = clone(example);
  input.institution = { name: null, code: null, country: "IN", status: "unknown", evidence: null };
  input.statements[0].period = { start: null, end: null, status: "unknown", evidence: null };
  const choice = config(example);
  assert.equal(app.call("buildStatementImportPlan", input, state(), choice).valid, true);
  choice.sections[0].periodStart = "2026-02-30";
  assert.equal(app.call("buildStatementImportPlan", input, state(), choice).valid, false);
});

test("incomplete extraction, source errors, identity conflicts and mixed currencies block commit", () => {
  const app = harness();
  const failed = clone(example);
  failed.issues = [{ code: "unparsed_row", message: "A row was not parsed.", severity: "error" }];
  assert.equal(app.call("buildStatementImportPlan", failed, state(), config()).valid, false);
  const partial = clone(example);
  partial.statements[0].extraction.status = "partial";
  assert.equal(app.call("buildStatementImportPlan", partial, state(), config()).valid, false);
  const usdState = state();
  usdState.settings.currency = "USD";
  assert.equal(app.call("buildStatementImportPlan", example, usdState, config()).valid, false);
  const first = app.call("buildStatementImportPlan", example, state(), config());
  const wrongAccount = config();
  wrongAccount.sections[0].accountId = "hdfc";
  assert.equal(app.call("buildStatementImportPlan", example, first.nextState, wrongAccount).valid, false);
});

test("own-account transfers preserve debit/credit direction and stay neutral to income/expense", () => {
  const app = harness();
  const choice = config();
  choice.sections[0].rows[0] = { type: "transfer", toAccountId: "hdfc" };
  const result = app.call("buildStatementImportPlan", example, state(), choice);
  assert.equal(result.valid, true);
  assert.equal(result.nextState.transactions[0].type, "transfer");
  assert.equal(result.nextState.transactions[0].accountId, "icici");
  assert.equal(result.nextState.transactions[0].toAccountId, "hdfc");
  choice.sections[0].rows[0].toAccountId = "icici";
  assert.equal(app.call("buildStatementImportPlan", example, state(), choice).valid, false);
});

test("explicit linking preserves existing manual transaction labels and undo never deletes that transaction", () => {
  const app = harness();
  const before = state();
  before.transactions.push({ id: "manual", accountId: "icici", date: "2026-10-05", amount: 800, currency: "INR", type: "expense", category: "Groceries", description: "My groceries", note: "Keep this note", tags: ["household"] });
  const choice = config();
  choice.sections[0].rows[0].linkTransactionId = "manual";
  const result = app.call("buildStatementImportPlan", example, before, choice);
  assert.equal(result.valid, true);
  assert.equal(result.nextState.transactions.length, 1);
  assert.equal(result.nextState.transactions[0].note, "Keep this note");
  const undone = app.call("undoStatementImportBatch", result.nextState, result.batch.id);
  assert.equal(undone.transactions.length, 1);
  assert.equal(undone.transactions[0].statementEvidence.length, 0);
});

test("undo preserves cross-document evidence and removes untouched import transaction only after last support is undone", () => {
  const app = harness();
  const first = app.call("buildStatementImportPlan", example, state(), config());
  const other = clone(example);
  other.source.documentId = "second-document";
  const choice = config(other);
  choice.sections[0].rows[0].linkTransactionId = first.nextState.transactions[0].id;
  const second = app.call("buildStatementImportPlan", other, first.nextState, choice);
  assert.equal(second.valid, true, JSON.stringify(second.errors));
  const afterFirstUndo = app.call("undoStatementImportBatch", second.nextState, first.batch.id);
  assert.equal(afterFirstUndo.transactions.length, 1);
  assert.equal(afterFirstUndo.transactions[0].statementEvidence.length, 1);
  assert.equal(afterFirstUndo.accounts[0].balanceCheckpoints.length, 1);
  const afterSecondUndo = app.call("undoStatementImportBatch", afterFirstUndo, second.batch.id);
  assert.equal(afterSecondUndo.transactions.length, 0);
  assert.equal(afterSecondUndo.accounts[0].balanceCheckpoints.length, 0);
});

test("undo after save/reload preserves user edits but removes untouched imported rows", () => {
  const app = harness();
  const first = app.call("buildStatementImportPlan", example, state(), config());
  const normalized = app.call("normalizeState", first.nextState);
  assert.equal(app.call("undoStatementImportBatch", normalized, first.batch.id).transactions.length, 0);
  normalized.transactions[0].note = "User correction";
  const kept = app.call("undoStatementImportBatch", normalized, first.batch.id);
  assert.equal(kept.transactions.length, 1);
  assert.equal(kept.transactions[0].note, "User correction");
  assert.equal(kept.transactions[0].importBatchId, "");
});

test("closed empty statement retains explicit period coverage and repeat import remains stable", () => {
  const app = harness();
  const input = clone(example);
  const section = input.statements[0];
  section.transactions = [];
  section.observedTransactionRange = { start: null, end: null };
  section.extraction.transactionRowCount = 0;
  section.balances.closing.amountMinor = section.balances.opening.amountMinor;
  const first = app.call("buildStatementImportPlan", input, state(), config(input));
  assert.equal(first.valid, true, JSON.stringify(first.errors));
  assert.equal(first.noChanges, false);
  assert.equal(first.nextState.transactions.length, 0);
  assert.equal(first.nextState.importBatches[0].statements[0].period.end, "2026-10-31");
  assert.equal(app.call("buildStatementImportPlan", input, first.nextState, config(input)).noChanges, true);
});

test("account metadata and evidence survive normalization, unknown state field is not used as ownership", () => {
  const app = harness();
  const choice = config();
  choice.sections[0].accountId = "__new__";
  choice.sections[0].newAccountName = "Example savings";
  choice.sections[0].newAccountKind = "savings";
  const first = app.call("buildStatementImportPlan", example, state(), choice);
  assert.equal(first.valid, true);
  const normalized = app.call("normalizeState", first.nextState);
  const account = normalized.accounts.find((item) => item.name === "Example savings");
  assert.equal(account.institution, "Example Bank");
  assert.equal(account.maskedIdentifier, "XXXX1234");
  assert.equal(normalized.transactions[0].statementEvidence.length, 1);
  assert.equal(normalized.statementObservations.length, 1);
  assert.equal(normalized.importBatches.length, 1);
});

test("statement envelope routing never treats a statement as a whole-state backup", () => {
  const app = harness();
  assert.equal(app.call("isStatementEnvelope", example), true);
  assert.equal(app.call("isStatementEnvelope", { accounts: [], transactions: [] }), false);
});

test("commit refuses plaintext fallback while the vault is locked", async () => {
  const app = harness();
  let saves = 0;
  app.context.ManimanSecureStorage = { isUnlocked: () => false, save: async () => { saves += 1; } };
  vm.runInContext("showToast = () => {}; pendingStatementImport = {};", app.context);
  await vm.runInContext("commitPendingStatementImport()", app.context);
  assert.equal(saves, 0);
});

test("colliding masked source identifiers can map to multiple explicitly confirmed accounts", () => {
  const app = harness();
  const first = app.call("buildStatementImportPlan", example, state(), config());
  const secondDocument = clone(example);
  secondDocument.source.documentId = "second-owned-account-document";
  const secondChoice = config(secondDocument);
  secondChoice.sections[0].accountId = "hdfc";
  const second = app.call("buildStatementImportPlan", secondDocument, first.nextState, secondChoice);
  assert.equal(second.valid, true, JSON.stringify(second.errors));
  assert.equal(second.nextState.statementMappings.length, 2);
  assert.equal(app.call("statementPlacement", first.nextState, example, example.statements[0]).accountId, "icici");
  assert.equal(app.call("statementPlacement", second.nextState, example, example.statements[0]).accountId, "");
});

test("new statement credits have unassigned purpose rather than an invented Salary classification", () => {
  const app = harness();
  const input = clone(example);
  input.statements[0].transactions[0].direction = "credit";
  input.statements[0].transactions[0].runningBalanceMinor = 1080000;
  input.statements[0].balances.closing.amountMinor = 1080000;
  const choice = config(input);
  choice.sections[0].rows[0].type = "income";
  const result = app.call("buildStatementImportPlan", input, state(), choice);
  assert.equal(result.valid, true);
  assert.equal(result.nextState.transactions[0].category, "Other");
  assert.equal(result.nextState.transactions[0].classificationStatus, "purpose_unassigned");
});

test("optional bank numbers preserve leading zeros through account normalization and encrypted backup", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage");
  const app = harness();
  const before = state();
  const number = "00000000145672";
  before.accounts[0].bankAccountNumber = number;
  const accounts = app.call("normalizeAccounts", before.accounts, before.accountCategories);
  assert.equal(accounts[0].bankAccountNumber, number);
  assert.equal(Object.hasOwn(accounts[1], "bankAccountNumber"), false);
  before.accounts = accounts;
  const backup = await createEnvelope("synthetic backup passphrase", before);
  assert.equal(JSON.stringify(backup.envelope).includes(number), false);
  const restored = await unlockEnvelope(backup.envelope, "synthetic backup passphrase");
  assert.equal(app.call("validateBackupState", restored.state).valid, true);
  const normalized = app.call("normalizeState", restored.state);
  assert.equal(normalized.accounts[0].bankAccountNumber, number);
  const invalid = clone(before);
  invalid.accounts[0].bankAccountNumber = Number(number);
  assert.equal(app.call("validateBackupState", invalid).valid, false);
  invalid.accounts[0].bankAccountNumber = number;
  invalid.accounts[0].kind = "credit_card";
  assert.equal(app.call("validateBackupState", invalid).valid, false);
  assert.equal(Object.hasOwn(app.call("normalizeAccounts", invalid.accounts, invalid.accountCategories)[0], "bankAccountNumber"), false);
});

test("transfer suggestions require labelled bank evidence and avoid suffix or account-number collisions", () => {
  const app = harness();
  const before = state();
  before.accounts[1].bankAccountNumber = "00000000145672";
  const row = { direction: "debit", currency: "INR", description: "IMPS transfer to A/C 00000000145672" };
  assert.deepEqual(app.call("statementOwnAccountHint", row, "icici", before), { kind: "exact", accountId: "hdfc" });
  assert.equal(app.call("statementOwnAccountHint", row, "hdfc", before), null);
  assert.equal(app.call("statementOwnAccountHint", { ...row, currency: "USD" }, "icici", before), null);
  assert.deepEqual(app.call("statementOwnAccountHint", { ...row, description: "IMPS A/C XXXX XXXX5672" }, "icici", before), { kind: "masked", accountId: "hdfc" });
  assert.deepEqual(app.call("statementOwnAccountHint", { ...row, description: "IMPS-TEST BANK-XXXX XXXX5672" }, "icici", before), { kind: "masked", accountId: "hdfc" });
  for (const description of ["IMPS ref 00000000145672", "POS ACCOUNT 00000000145672", "OTHER BANK",
    "NEFT to ACCOUNT 99999999999999", "IMPS A/C 00000000145672999999999999999999999"]) {
    assert.equal(app.call("statementOwnAccountHint", { ...row, description }, "icici", before), null, description);
  }
  before.accounts[0].bankAccountNumber = "00000000235672";
  assert.deepEqual(app.call("statementOwnAccountHint", { ...row, description: "IMPS A/C XXXX5672" }, "icici", before), { kind: "ambiguous" });
  before.accounts[0].bankAccountNumber = before.accounts[1].bankAccountNumber;
  assert.deepEqual(app.call("statementOwnAccountHint", row, "icici", before), { kind: "ambiguous" });
  assert.equal(app.call("maskNarratedAccountNumbers", row.description), "IMPS transfer to A/C ••••5672");
});

test("the confirmed opposite transfer leg links to one entry, and undo preserves the other leg", () => {
  const app = harness();
  const before = state();
  before.accounts[1].bankAccountNumber = "00000000145672";
  before.accounts[0].bankAccountNumber = "00000000222145";
  const debit = clone(example);
  const outgoing = debit.statements[0].transactions[0];
  Object.assign(outgoing, { description: "IMPS TO A/C 00000000145672", references: [{ type: "bank_reference", value: "000123456789" }] });
  const debitConfig = config(debit);
  debitConfig.sections[0].rows[0] = { type: "transfer", toAccountId: "hdfc" };
  const first = app.call("buildStatementImportPlan", debit, before, debitConfig);
  assert.equal(first.valid, true, JSON.stringify(first.errors));
  assert.match(first.nextState.transactions[0].description, /••••5672/);
  assert.equal(first.nextState.statementObservations[0].data.description, outgoing.description);

  const credit = clone(debit);
  credit.source.documentId = "synthetic-other-document";
  credit.source.documentFingerprint = null;
  const incomingSection = credit.statements[0];
  incomingSection.balances = null;
  const incoming = incomingSection.transactions[0];
  Object.assign(incoming, { description: "IMPS FROM ACCOUNT 00000000222145", direction: "credit", runningBalanceMinor: null });
  const creditConfig = config(credit);
  creditConfig.sections[0].accountId = "hdfc";
  creditConfig.sections[0].rows[0] = { type: "transfer", toAccountId: "icici" };
  const opposite = app.call("statementOppositeTransferMatches", incoming, "hdfc", first.nextState);
  assert.equal(opposite.length, 1);
  assert.equal(app.call("statementOppositeTransferMatches", { ...incoming, references: [] }, "hdfc", first.nextState).length, 0);
  const duplicate = app.call("buildStatementImportPlan", credit, first.nextState, creditConfig);
  assert.equal(duplicate.valid, false);
  assert.match(duplicate.errors.join(" "), /Link existing transaction/);
  const separateConfig = clone(creditConfig);
  separateConfig.sections[0].rows[0].keepSeparate = true;
  const separate = app.call("buildStatementImportPlan", credit, first.nextState, separateConfig);
  assert.equal(separate.valid, true);
  assert.equal(separate.nextState.transactions.length, 2);
  creditConfig.sections[0].rows[0].linkTransactionId = opposite[0].id;
  const linked = app.call("buildStatementImportPlan", credit, first.nextState, creditConfig);
  assert.equal(linked.valid, true, JSON.stringify(linked.errors));
  assert.equal(linked.nextState.transactions.length, 1);
  assert.equal(linked.nextState.statementObservations.length, 2);
  const undone = app.call("undoStatementImportBatch", linked.nextState, linked.batch.id);
  assert.equal(undone.transactions.length, 1);
  assert.equal(undone.statementObservations.length, 1);
});

test("blank opening balances stay unknown while explicit zero and legacy anchors survive normalization", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage");
  const app = harness();
  const before = state();
  const blank = app.call("accountOpeningFields", "", "", "");
  assert.deepEqual(blank, { openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [] });
  assert.equal(app.call("accountOpeningFields", "0", "2026-10-05", ""), null);
  assert.equal(app.call("accountOpeningFields", "0", "2026-02-30", "start"), null);
  const zero = app.call("accountOpeningFields", "0", "2026-10-05", "end");
  assert.equal(zero.balanceCheckpoints[0].balance, 0);
  Object.assign(before.accounts[0], blank);
  Object.assign(before.accounts[1], zero);
  const envelope = await createEnvelope("synthetic passphrase", before);
  const restored = await unlockEnvelope(envelope.envelope, "synthetic passphrase");
  assert.equal(app.call("validateBackupState", restored.state).valid, true);
  const ledger = app.call("normalizeState", restored.state);
  assert.equal(app.call("accountBalance", "icici", ledger), null);
  assert.equal(app.call("accountBalance", "hdfc", ledger), 0);
  assert.equal(ledger.accounts[1].balanceCheckpoints[0].position, "end");
  assert.equal(app.call("accountBalance", "icici", app.call("normalizeState", state())), 0);
});

test("start and end checkpoints apply the intended same-day boundary to both legs of a transfer", () => {
  const app = harness();
  const ledger = state();
  Object.assign(ledger.accounts[0], app.call("accountOpeningFields", "100", "2026-10-05", "start"));
  Object.assign(ledger.accounts[1], app.call("accountOpeningFields", "200", "2026-10-05", "end"));
  ledger.transactions = [
    { type: "expense", accountId: "icici", date: "2026-10-04", amount: 90 },
    { type: "transfer", accountId: "icici", toAccountId: "hdfc", date: "2026-10-05", amount: 20 },
    { type: "transfer", accountId: "hdfc", toAccountId: "icici", date: "2026-10-06", amount: 30 }
  ];
  assert.equal(app.call("accountBalance", "icici", ledger), 110);
  assert.equal(app.call("accountBalance", "hdfc", ledger), 170);
  assert.equal(ledger.transactions.length, 3);
});

test("older or conflicting same-cutoff statements cannot displace an existing checkpoint", () => {
  const app = harness();
  for (const date of ["2026-11-01", "2026-10-31"]) {
    const before = state();
    Object.assign(before.accounts[0], app.call("accountOpeningFields", "100", date, "end"));
    const result = app.call("buildStatementImportPlan", example, before, config());
    assert.equal(result.valid, true, JSON.stringify(result.errors));
    assert.equal(app.call("accountBalance", "icici", result.nextState), 100);
    assert.deepEqual(result.nextState.accounts[0].balanceCheckpoints, before.accounts[0].balanceCheckpoints);
    assert.equal(result.nextState.transactions.length, 1);
    assert.deepEqual(result.batch.checkpointIds, []);
  }
});

test("a statement closing balance is optional, can be adopted later, and undo restores unknown balance", () => {
  const app = harness();
  const before = state();
  Object.assign(before.accounts[0], app.call("accountOpeningFields", "", "", ""));
  const choice = config();
  choice.sections[0].useClosingBalance = false;
  const history = app.call("buildStatementImportPlan", example, before, choice);
  assert.equal(history.valid, true);
  assert.equal(app.call("accountBalance", "icici", history.nextState), null);
  choice.sections[0].useClosingBalance = true;
  const adoption = app.call("buildStatementImportPlan", example, history.nextState, choice);
  assert.equal(adoption.valid, true, JSON.stringify(adoption.errors));
  assert.equal(adoption.noChanges, false);
  assert.equal(adoption.nextState.transactions.length, 1);
  assert.equal(app.call("accountBalance", "icici", adoption.nextState), 9200);
  assert.equal(adoption.nextState.accounts[0].balanceCheckpoints[0].source, "bank_statement");
  assert.equal(app.call("buildStatementImportPlan", example, adoption.nextState, choice).noChanges, true);
  const undone = app.call("undoStatementImportBatch", adoption.nextState, adoption.batch.id);
  assert.equal(app.call("accountBalance", "icici", undone), null);
  assert.equal(undone.transactions.length, 1);
});

test("statement closing proposal applies liability sign and preserves the cutoff", () => {
  const app = harness();
  const section = clone(example.statements[0]);
  section.balances.signConvention = "positive_liability_balance";
  const proposal = app.call("statementClosingCheckpoint", section, "INR");
  assert.equal(proposal.balance, -9200);
  assert.equal(proposal.position, section.balances.closing.position);
  section.balances.signConvention = "unknown";
  assert.equal(app.call("statementClosingCheckpoint", section, "INR"), null);
});

function syntheticCreditBill(id, start, end, opening, closing, rows) {
  const document = clone(example);
  Object.assign(document.source, { documentId: id, documentFingerprint: null, profile: "hdfc-credit-card-billing-v1" });
  const section = document.statements[0];
  section.statementId = id + "-section";
  section.sourceKind = "card_statement";
  section.account.kind = "credit_card";
  Object.assign(section.period, { start, end });
  section.cardBill = { totalDueMinor: closing, minimumDueMinor: 60000, dueDate: "2026-12-20" };
  section.balances = {
    signConvention: "positive_liability_balance",
    opening: { date: start, amountMinor: opening, position: "start" },
    closing: { date: end, amountMinor: closing, position: "end" }
  };
  const template = section.transactions[0];
  section.transactions = rows.map(([transactionDate, direction, amountMinor, description], index) => ({
    ...template, observationId: `${id}-row-${index}`, transactionDate, direction, amountMinor, description,
    postingDate: null, runningBalanceMinor: null, references: [], sourceLocation: { page: 1, row: index + 1 }
  }));
  const dates = rows.map(row => row[0]).sort();
  section.observedTransactionRange = { start: dates[0], end: dates.at(-1) };
  section.extraction.transactionRowCount = rows.length;
  const review = config(document);
  Object.assign(review.sections[0], {
    accountId: "hdfc", useClosingBalance: true,
    rows: section.transactions.map(row => ({ type: row.direction === "debit" ? "expense" : "income" }))
  });
  return { document, review };
}

test("a later-billed card purchase and both reviewed repayment legs affect outstanding exactly once", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage.js");
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", categoryId: "acctcat_credit", openingBalance: null });
  const october = syntheticCreditBill("synthetic-card-oct", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "October purchase"]]);
  const november = syntheticCreditBill("synthetic-card-nov", "2026-11-01", "2026-11-30", 1200000, 650000, [
    ["2026-10-30", "debit", 300000, "Purchase first billed in November"],
    ["2026-11-10", "credit", 800000, "NEFT payment received"],
    ["2026-11-15", "credit", 50000, "Refund"]
  ]);
  const first = app.call("buildStatementImportPlan", october.document, initial, october.review);
  assert.equal(first.valid, true, first.errors.join(" "));
  assert.equal(app.call("accountBalance", "hdfc", first.nextState), -12000);

  const bankStatement = clone(example);
  const bankSection = bankStatement.statements[0];
  bankSection.balances = null;
  Object.assign(bankSection.period, { start: "2026-11-01", end: "2026-11-30" });
  bankSection.observedTransactionRange = { start: "2026-11-08", end: "2026-11-08" };
  Object.assign(bankSection.transactions[0], {
    transactionDate: "2026-11-08", postingDate: "2026-11-08", amountMinor: 800000, description: "Bank payment to card"
  });
  const bankReview = config(bankStatement);
  bankReview.sections[0].rows[0] = { type: "transfer", toAccountId: "hdfc" };
  const bank = app.call("buildStatementImportPlan", bankStatement, first.nextState, bankReview);
  assert.equal(bank.valid, true, bank.errors.join(" "));
  const transferId = bank.batch.createdTransactionIds[0];
  november.review.sections[0].rows[1].linkTransactionId = transferId;
  november.review.sections[0].useClosingBalance = false;
  const next = app.call("buildStatementImportPlan", november.document, bank.nextState, november.review);
  assert.equal(next.valid, true, next.errors.join(" "));
  assert.equal(app.call("accountBalance", "hdfc", next.nextState), -6500);
  assert.equal(app.call("accountBalance", "icici", next.nextState), -8000);
  assert.equal(next.nextState.transactions.filter(tx => tx.type === "transfer").length, 1);
  assert.equal(next.nextState.statementObservations.filter(item => item.transactionId === transferId).length, 2);
  assert.equal(next.nextState.transactions.find(tx => tx.description === "Purchase first billed in November").date, "2026-10-30");

  const duplicate = app.call("buildStatementImportPlan", november.document, next.nextState, november.review);
  assert.equal(duplicate.noChanges, true);
  const encrypted = await createEnvelope("synthetic card balance verification", next.nextState);
  const restored = await unlockEnvelope(encrypted.envelope, "synthetic card balance verification");
  const prepared = app.call("prepareBackupState", restored.state);
  assert.equal(app.call("accountBalance", "hdfc", prepared), -6500);
  assert.equal(app.call("latestCreditBill", prepared.accounts[1], prepared).totalDueMinor, 650000);

  november.review.sections[0].useClosingBalance = true;
  const confirmed = app.call("buildStatementImportPlan", november.document, prepared, november.review);
  assert.equal(confirmed.valid, true, confirmed.errors.join(" "));
  assert.equal(app.call("accountBalance", "hdfc", confirmed.nextState), -6500);
  const old = app.call("buildStatementImportPlan", october.document, confirmed.nextState, october.review);
  assert.equal(old.noChanges, true);
  const withoutAnchor = app.call("undoStatementImportBatch", confirmed.nextState, confirmed.batch.id);
  assert.equal(app.call("accountBalance", "hdfc", withoutAnchor), -6500);
  const undone = app.call("undoStatementImportBatch", withoutAnchor, next.batch.id);
  assert.equal(app.call("accountBalance", "hdfc", undone), -4000);
  assert.equal(undone.transactions.filter(tx => tx.type === "transfer").length, 1);
});

test("an existing credit bill can acquire its printed due details without adding transactions or batches", () => {
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", categoryId: "acctcat_credit", openingBalance: null });
  const { document, review } = syntheticCreditBill("synthetic-card-legacy", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "October purchase"]]);
  const legacy = clone(document);
  delete legacy.statements[0].cardBill;
  const first = app.call("buildStatementImportPlan", legacy, initial, review);
  assert.equal(first.valid, true, first.errors.join(" "));
  assert.equal(first.batch.statements[0].cardBill.dueDate, null);
  const refreshed = app.call("buildStatementImportPlan", document, first.nextState, review);
  assert.equal(refreshed.valid, true, refreshed.errors.join(" "));
  assert.equal(refreshed.noChanges, false);
  assert.equal(refreshed.nextState.importBatches.length, 1);
  assert.equal(refreshed.nextState.transactions.length, 1);
  assert.equal(refreshed.nextState.importBatches[0].statements[0].cardBill.dueDate, "2026-12-20");
  assert.equal(app.call("accountBalance", "hdfc", refreshed.nextState), -12000);
});

test("manual card amounts retain their sign and an overpayment becomes a credit balance", () => {
  const app = harness();
  const value = state();
  const opening = app.call("accountOpeningFields", "1200", "2026-10-31", "end", "owed");
  Object.assign(value.accounts[1], opening, { kind: "credit_card" });
  value.transactions.push({ id: "synthetic-overpayment", type: "transfer", amount: 1500,
    accountId: "icici", toAccountId: "hdfc", date: "2026-11-02" });
  assert.equal(opening.openingBalance, -1200);
  assert.equal(app.call("accountOpeningFields", "250", "2026-10-31", "start", "credit").openingBalance, 250);
  assert.equal(app.call("accountOpeningFields", "-250", "2026-10-31", "start", "credit"), null);
  const balance = app.call("accountBalance", "hdfc", value);
  assert.equal(balance, 300);
  app.context.__ledger = value;
  vm.runInContext("state = normalizeState(__ledger);", app.context);
  assert.match(app.call("formatCreditBalance", balance), /300\.00 in credit/);
  assert.equal(app.call("statementCheckpointFromRows", [{ date: "2026-11-30", balance: "900.00" }],
    { defaultAccountId: "hdfc" }), null);
});

test("the exact HDFC card PDF is recognised when a reader version changes the row identifiers", () => {
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", institution: "HDFC Bank", openingBalance: null });
  const { document, review } = syntheticCreditBill("synthetic-card-repeat", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "October purchase"]]);
  Object.assign(document.source, { documentFingerprint: "sha256:" + "a".repeat(64), converter: "maniman-browser-pdf", extractionMethod: "pdf_text" });
  document.institution.name = review.institutionName = "HDFC Bank";
  const first = app.call("buildStatementImportPlan", document, initial, review);
  assert.equal(first.valid, true, first.errors.join(" "));
  const updated = clone(document);
  updated.source.converterVersion = "0.2.0";
  updated.statements[0].transactions[0].observationId += "-new-reader";
  updated.statements[0].transactions[0].sourceLocation.row += 2;

  const duplicate = app.call("buildStatementImportPlan", updated, first.nextState, review);
  assert.equal(duplicate.valid, true, duplicate.errors.join(" "));
  assert.equal(duplicate.noChanges, true);
  assert.equal(duplicate.batch.skippedCount, 1);
  assert.deepEqual(duplicate.nextState, first.nextState);

  review.sections[0].cardId = "__new__";
  review.sections[0].cardNickname = "Synthetic card";
  const assigned = app.call("buildStatementImportPlan", updated, first.nextState, review);
  assert.equal(assigned.valid, true, assigned.errors.join(" "));
  assert.equal(assigned.statementDetailsOnly, true);
  assert.equal(assigned.nextState.importBatches.length, 1);
  assert.deepEqual(assigned.nextState.transactions, first.nextState.transactions);
  assert.deepEqual(assigned.nextState.statementObservations, first.nextState.statementObservations);
  const card = assigned.nextState.accounts[1].cards[0];
  assert.equal(assigned.nextState.importBatches[0].statements[0].cardId, card.id);
  assert.equal(app.call("accountBalance", "hdfc", assigned.nextState), -12000);

  const mismatched = clone(updated);
  mismatched.statements[0].balances = null;
  mismatched.statements[0].transactions[0].amountMinor += 100;
  const blocked = app.call("buildStatementImportPlan", mismatched, first.nextState, review);
  assert.equal(blocked.valid, false);
  assert.match(blocked.errors[0], /saved source differs/);
});

test("re-reviewing a saved HDFC PDF adds the exact checkpoint to its original import after confirmation", () => {
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", institution: "HDFC Bank", openingBalance: null });
  const { document, review } = syntheticCreditBill("synthetic-rounded-bill", "2026-10-01", "2026-10-31", 1100000, 1200024,
    [["2026-10-14", "debit", 100024, "October purchase"]]);
  Object.assign(document.source, { documentFingerprint: "sha256:" + "b".repeat(64), converter: "maniman-browser-pdf" });
  document.institution.name = review.institutionName = "HDFC Bank";
  const [section] = document.statements;
  section.cardBill.totalDueMinor = 1200000;
  section.balances.rounding = "nearest_rupee";
  const legacy = clone(document);
  legacy.statements[0].balances = null;
  legacy.statements[0].transactions[0].observationId += "-older-reader";
  legacy.statements[0].transactions[0].sourceLocation.row = 1;
  section.transactions[0].sourceLocation.row = 3;
  const [choice] = review.sections;
  choice.useClosingBalance = false;
  const first = app.call("buildStatementImportPlan", legacy, initial, review);
  assert.equal(first.valid, true, first.errors.join(" "));
  first.nextState.transactions[0].description = "Edited purchase description";
  assert.equal(app.call("accountBalance", "hdfc", first.nextState), null);

  app.context.__ledger = first.nextState;
  vm.runInContext("state = normalizeState(__ledger);", app.context);
  const html = app.call("renderStatementBalanceChoice", section, choice, 0);
  assert.match(html, /Amount due ₹12,000\.00/);
  assert.match(html, /Reconciled closing balance.*₹12,000\.24 owed/);
  assert.match(html, /rounded to the nearest rupee/);
  assert.equal(app.call("buildStatementImportPlan", document, first.nextState, review).noChanges, true);

  choice.useClosingBalance = true;
  const refreshed = app.call("buildStatementImportPlan", document, first.nextState, review);
  assert.equal(refreshed.valid, true, refreshed.errors.join(" "));
  assert.equal(refreshed.statementDetailsOnly, true);
  assert.equal(refreshed.batch.skippedCount, 1);
  assert.deepEqual(refreshed.nextState.transactions, first.nextState.transactions);
  assert.deepEqual(refreshed.nextState.statementObservations, first.nextState.statementObservations);
  assert.equal(refreshed.nextState.importBatches.length, 1);
  const [batch] = refreshed.nextState.importBatches;
  const [checkpoint] = refreshed.nextState.accounts[1].balanceCheckpoints;
  assert.equal(batch.id, first.batch.id);
  assert.deepEqual(batch.checkpointIds, [checkpoint.id]);
  assert.deepEqual(checkpoint.statementBatchIds, [batch.id]);
  assert.equal(batch.statements[0].cardBalanceScope, "account");
  assert.equal(batch.statements[0].cardBill.totalDueMinor, 1200000);
  assert.equal(app.call("accountBalance", "hdfc", refreshed.nextState), -12000.24);
  assert.equal(app.call("buildStatementImportPlan", document, refreshed.nextState, review).noChanges, true);

  const undone = app.call("undoStatementImportBatch", refreshed.nextState, batch.id);
  assert.equal(undone.accounts[1].balanceCheckpoints.length, 0);
  assert.equal(undone.transactions[0].description, "Edited purchase description");
  assert.equal(app.call("accountBalance", "hdfc", undone), null);
});

test("repeat HDFC review adds confirmed limit fields to the original import and restores them from an encrypted backup", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage.js");
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", institution: "HDFC Bank", openingBalance: null,
    cards: [{ id: "synthetic-card-one", nickname: "Travel card", lastFour: "1234", retired: false },
      { id: "synthetic-card-two", nickname: "Everyday card", lastFour: "5678", retired: false }] });
  const { document, review } = syntheticCreditBill("synthetic-credit-limits", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "October purchase"]]);
  Object.assign(document.source, { documentFingerprint: "sha256:" + "c".repeat(64), converter: "maniman-browser-pdf" });
  document.institution.name = review.institutionName = "HDFC Bank";
  const [choice] = review.sections;
  choice.useClosingBalance = false;
  const first = app.call("buildStatementImportPlan", document, initial, review);
  assert.equal(first.valid, true, first.errors.join(" "));
  const [section] = document.statements;
  section.cardBill.availableCreditMinor = 13800000;
  const unconfirmed = app.call("buildStatementImportPlan", document, first.nextState, review);
  assert.equal(unconfirmed.statementDetailsOnly, true);
  assert.equal(app.call("latestConfirmedCreditField", unconfirmed.nextState.accounts[1], unconfirmed.nextState, "availableCreditMinor"), null);

  choice.useCardLimits = true;
  const partial = app.call("buildStatementImportPlan", document, unconfirmed.nextState, review);
  assert.deepEqual(partial.nextState.importBatches[0].statements[0].confirmedCardLimits, ["availableCreditMinor"]);
  assert.equal(partial.nextState.accounts[1].creditLimit, undefined);
  section.cardBill.creditLimitMinor = 15000000;
  const completed = app.call("buildStatementImportPlan", document, partial.nextState, review);
  assert.equal(completed.valid, true, completed.errors.join(" "));
  assert.equal(completed.statementDetailsOnly, true);
  assert.equal(completed.nextState.importBatches.length, 1);
  assert.equal(completed.nextState.importBatches[0].id, first.batch.id);
  assert.deepEqual(completed.nextState.transactions, first.nextState.transactions);
  assert.deepEqual(completed.nextState.statementObservations, first.nextState.statementObservations);
  assert.deepEqual(completed.nextState.accounts[1].creditLimit, { amountMinor: 15000000, statementDate: "2026-10-31" });
  assert.equal(completed.nextState.accounts[1].cards.length, 2);
  assert.equal(app.call("accountBalance", "hdfc", completed.nextState), null);
  assert.equal(app.call("buildStatementImportPlan", document, completed.nextState, review).noChanges, true);

  const passphrase = "synthetic credit limit verification";
  const encrypted = await createEnvelope(passphrase, completed.nextState);
  const restored = await unlockEnvelope(encrypted.envelope, passphrase);
  const prepared = app.call("prepareBackupState", restored.state);
  assert.deepEqual(prepared.accounts[1].creditLimit, completed.nextState.accounts[1].creditLimit);
  assert.deepEqual(app.call("latestConfirmedCreditField", prepared.accounts[1], prepared, "availableCreditMinor"),
    { amountMinor: 13800000, date: "2026-10-31", conflict: false });
  const undone = app.call("undoStatementImportBatch", prepared, first.batch.id);
  assert.equal(undone.accounts[1].creditLimit.amountMinor, 15000000);
  assert.equal(app.call("latestConfirmedCreditField", undone.accounts[1], undone, "availableCreditMinor"), null);
});

test("manual credit limits survive older and partial bills while issuer figures remain account-specific", () => {
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[0], { kind: "credit_card", creditLimit: { amountMinor: 2500000 } });
  Object.assign(initial.accounts[1], { kind: "credit_card", institution: "HDFC Bank" });
  const manual = app.call("buildCreditLimitEdit", initial.accounts[1], "150000.25", "INR");
  assert.deepEqual(manual.account.creditLimit, { amountMinor: 15000025 });
  assert.ok(app.call("buildCreditLimitEdit", manual.account, "1.234", "INR").error);
  assert.ok(app.call("buildCreditLimitEdit", manual.account, "-1", "INR").error);
  assert.equal(app.call("buildCreditLimitEdit", manual.account, "", "INR").account.creditLimit, undefined);
  const fils = app.call("buildCreditLimitEdit", manual.account, "123.456", "KWD");
  assert.equal(fils.account.creditLimit.amountMinor, 123456);
  assert.match(app.call("formatCardMinor", 123456, "KWD"), /123\.456/);
  initial.accounts[1] = manual.account;
  const november = syntheticCreditBill("synthetic-november-limit", "2026-11-01", "2026-11-30", 1100000, 1200000,
    [["2026-11-14", "debit", 100000, "November purchase"]]);
  november.document.statements[0].cardBill.availableCreditMinor = 0;
  Object.assign(november.review.sections[0], { useCardLimits: true, useClosingBalance: false });
  const first = app.call("buildStatementImportPlan", november.document, initial, november.review);
  assert.equal(first.valid, true, first.errors.join(" "));

  const october = syntheticCreditBill("synthetic-october-limit", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "October purchase"]]);
  Object.assign(october.document.statements[0].cardBill, { creditLimitMinor: 12000000, availableCreditMinor: 10800000 });
  Object.assign(october.review.sections[0], { useCardLimits: true, useClosingBalance: false });
  const earlier = app.call("buildStatementImportPlan", october.document, first.nextState, october.review);
  assert.equal(earlier.valid, true, earlier.errors.join(" "));
  assert.deepEqual(earlier.nextState.accounts[1].creditLimit, manual.account.creditLimit);
  assert.equal(earlier.nextState.accounts[0].creditLimit.amountMinor, 2500000);
  assert.equal(app.call("latestConfirmedCreditField", earlier.nextState.accounts[0], earlier.nextState, "availableCreditMinor"), null);
  assert.deepEqual(app.call("latestConfirmedCreditField", earlier.nextState.accounts[1], earlier.nextState, "availableCreditMinor"),
    { amountMinor: 0, date: "2026-11-30", conflict: false });
});

test("same-ending cards on different credit accounts require selection and retired cards still match", () => {
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind: "credit_card", institution: "HDFC Bank",
    cards: [{ id:"retired-card", nickname:"Previous card", lastFour:"1234", retired:true }] });
  const { document } = syntheticCreditBill("synthetic-old-card", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "Synthetic purchase"]]);
  document.institution.name = "HDFC Bank";
  const placement = () => app.call("statementPlacement", initial, document, document.statements[0]);
  assert.equal(placement().cardId, "retired-card");
  initial.accounts.push({ ...clone(initial.accounts[1]), id:"separate-card-account",
    cards:[{ id:"other-card", nickname:"Another card", lastFour:"1234", retired:false }] });
  assert.equal(placement().cardAmbiguous, true);
  assert.equal(placement().accountId, "");
  assert.equal(placement().cardId, "");
});

test("replacement and editing keep one balance, card links, and encrypted restore", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage.js");
  const app = harness();
  const initial = state();
  Object.assign(initial.accounts[1], { kind:"credit_card", institution:"HDFC Bank",
    openingBalance:-11000, cards:[{ id:"first-card", nickname:"Previous card", lastFour:"0011", retired:false }] });
  const { document, review } = syntheticCreditBill("synthetic-replacement", "2026-10-01", "2026-10-31", 1100000, 1200000,
    [["2026-10-14", "debit", 100000, "Synthetic purchase"]]);
  document.institution.name = review.institutionName = "HDFC Bank";
  document.statements[0].account.maskedIdentifier = "XXXX0042";
  Object.assign(review.sections[0], { cardId:"__new__", cardNickname:"Replacement", replaceCardId:"first-card" });
  const result = app.call("buildStatementImportPlan", document, initial, review);
  assert.equal(result.valid, true, result.errors.join(" "));
  assert.equal(result.nextState.accounts.length, 2);
  const independent = clone(document);
  independent.source.documentId = "synthetic-independent-card";
  independent.statements[0].statementId = "synthetic-independent-section";
  independent.statements[0].account.maskedIdentifier = "XXXX0066";
  const independentReview = config(independent);
  Object.assign(independentReview.sections[0], { accountId:"__new__", newAccountName:"Independent credit",
    newAccountKind:"credit_card", cardId:"__new__" });
  const separate = app.call("buildStatementImportPlan", independent, result.nextState, independentReview);
  assert.equal(separate.valid, true, separate.errors.join(" "));
  assert.equal(separate.nextState.accounts.length, 3);
  assert.equal(separate.nextState.accounts[2].cards[0].lastFour, "0066");
  assert.equal(app.call("accountBalance", "hdfc", separate.nextState), -12000);
  const account = result.nextState.accounts[1];
  assert.equal(account.cards[0].retired, true);
  assert.equal(account.cards[1].lastFour, "0042");
  assert.equal(initial.accounts[1].cards[0].retired, false);
  const edited = app.call("buildCreditCardEdit", account, account.cards[1].id, {
    nickname:"Travel card", lastFour:"0042", retired:false
  });
  assert.equal(edited.account.cards[1].id, account.cards[1].id);
  assert.ok(app.call("buildCreditCardEdit", account, "", { nickname:"Rejected", lastFour:"123456" }).error);
  result.nextState.accounts[1] = edited.account;
  const encrypted = await createEnvelope("synthetic card registry verification", result.nextState);
  const restored = await unlockEnvelope(encrypted.envelope, "synthetic card registry verification");
  const prepared = app.call("prepareBackupState", restored.state);
  assert.equal(prepared.accounts[1].cards[1].nickname, "Travel card");
  assert.equal(prepared.importBatches[0].statements[0].cardId, prepared.accounts[1].cards[1].id);
  assert.equal(app.call("accountBalance", "hdfc", prepared), -12000);
  const undone = app.call("undoStatementImportBatch", prepared, result.batch.id);
  assert.deepEqual(undone.accounts[1].cards, prepared.accounts[1].cards);
});

test("confirming another statement with the same closing balance preserves shared checkpoint evidence on undo", () => {
  const app = harness();
  const first = app.call("buildStatementImportPlan", example, state(), config());
  assert.equal(first.valid, true);
  const second = clone(example);
  second.source.documentId = "synthetic-second-checkpoint-source";
  second.source.documentFingerprint = null;
  const choice = config(second);
  choice.sections[0].rows[0].linkTransactionId = first.nextState.transactions[0].id;
  choice.sections[0].useClosingBalance = true;
  const linked = app.call("buildStatementImportPlan", second, first.nextState, choice);
  assert.equal(linked.valid, true, JSON.stringify(linked.errors));
  assert.equal(linked.nextState.accounts[0].balanceCheckpoints.length, 1);
  const undoFirst = app.call("undoStatementImportBatch", linked.nextState, first.batch.id);
  assert.equal(app.call("accountBalance", "icici", undoFirst), 9200);
  assert.deepEqual(undoFirst.accounts[0].balanceCheckpoints[0].statementBatchIds, [linked.batch.id]);
});

function draftTransferReview() {
  const input = clone(example);
  const section = input.statements[0];
  section.transactions.push({
    ...section.transactions[0], observationId: "synthetic-credit", direction: "credit",
    runningBalanceMinor: 1000000, sourceLocation: { page: 1, row: 2 }
  });
  section.balances.closing.amountMinor = 1000000;
  section.extraction.transactionRowCount = 2;
  const review = config(input);
  review.transferAccountDrafts = [{
    account: { id: "draft-other", name: "Synthetic other", categoryId: "acctcat_savings", currency: "INR",
      bankAccountNumber: "00012345", openingBalance: null, balanceCheckpoints: [] },
    owned: true
  }];
  for (const row of review.sections[0].rows) Object.assign(row, { type: "transfer", toAccountId: "draft-other" });
  return { input, review };
}

test("one owned-account draft serves both directions and survives encrypted restore and undo", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage");
  const app = harness();
  const { input, review } = draftTransferReview();
  const before = state();
  before.accounts[1].bankAccountNumber = "123412345";
  const plan = app.call("buildStatementImportPlan", input, before, review);
  assert.equal(plan.valid, true, JSON.stringify(plan.errors));
  assert.deepEqual(plan.batch.createdAccountIds, ["draft-other"]);
  assert.deepEqual(plan.nextState.transactions.map(tx => [tx.accountId, tx.toAccountId]), [
    ["icici", "draft-other"], ["draft-other", "icici"]
  ]);
  assert.equal(before.accounts.length, 2);
  const encrypted = await createEnvelope("synthetic passphrase", plan.nextState);
  const restored = await unlockEnvelope(encrypted.envelope, "synthetic passphrase");
  const ledger = app.call("prepareBackupState", restored.state);
  assert.equal(ledger.accounts.at(-1).bankAccountNumber, "00012345");
  assert.equal(ledger.accounts.at(-1).openingBalance, null);
  const undo = existing => app.call("undoStatementImportBatch", existing, plan.batch.id);
  assert.equal(undo(ledger).accounts.length, 3);
  assert.equal(undo(ledger).accounts.at(-1).bankAccountNumber, "00012345");
  const edited = clone(ledger);
  edited.accounts.at(-1).name = "Edited";
  assert.equal(undo(edited).accounts.at(-1).name, "Edited");
  const reused = clone(ledger);
  reused.transactions.push({ ...ledger.transactions[0], id: "manual", importBatchId: "", statementOrigin: null, statementEvidence: [] });
  assert.equal(undo(reused).accounts.at(-1).id, "draft-other");
  assert.equal(undo(reused).transactions.length, 1);
  const supported = clone(ledger);
  const surviving = { ...supported.statementObservations[0], id: "later-credit", accountId: "draft-other", importBatchId: "later-import" };
  supported.statementObservations.push(surviving);
  supported.transactions[0].statementEvidence.push(surviving.id);
  assert.equal(undo(supported).accounts.at(-1).id, "draft-other");
  assert.equal(undo(supported).transactions.length, 1);
  const checkpoint = clone(ledger);
  checkpoint.accounts.at(-1).balanceCheckpoints.push({ id: "later-anchor", date: "2026-11-01", balance: 0, source: "manual" });
  assert.equal(undo(checkpoint).accounts.at(-1).id, "draft-other");
  const legacy = clone(ledger);
  delete legacy.importBatches[0].transferAccountSnapshots;
  assert.equal(undo(legacy).accounts.length, 3);
});

test("draft restrictions are checked while unused drafts never enter the ledger", () => {
  const app = harness();
  const { input, review } = draftTransferReview();
  const before = state();
  const plan = () => app.call("buildStatementImportPlan", input, before, review);
  const draft = review.transferAccountDrafts[0];
  draft.owned = false;
  assert.match(plan().errors.join(" "), /confirm you own/);
  draft.owned = true;
  draft.account.currency = "USD";
  assert.match(plan().errors.join(" "), /currency/);
  draft.account.currency = "INR";
  before.accounts[1].bankAccountNumber = draft.account.bankAccountNumber;
  assert.match(plan().errors.join(" "), /choose the existing account/);
  review.sections[0].rows[0].toAccountId = "icici";
  assert.match(plan().errors.join(" "), /different owned account/);
  review.sections[0].rows[0].toAccountId = "hdfc";
  review.sections[0].rows[1].toAccountId = "hdfc";
  const result = plan();
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.deepEqual(result.batch.createdAccountIds, []);
  assert.equal(result.nextState.accounts.length, 2);
  const repeated = app.call("buildStatementImportPlan", input, result.nextState, config(input));
  assert.equal(repeated.noChanges, true);
});

test("failed encrypted save keeps the review and retry commits the draft once", async () => {
  const app = harness();
  const { input, review } = draftTransferReview();
  app.context.fixture = JSON.stringify({ seed: state(), review: { ...review, document: input } });
  let saves = 0;
  app.context.ManimanSecureStorage = {
    isUnlocked: () => true, save: async () => {
      if (++saves === 1) throw Error("Synthetic storage failure");
    }
  };
  vm.runInContext("const prepared = JSON.parse(fixture); state = prepared.seed; pendingStatementImport = prepared.review; render = showToast = syncEncryptedState = () => {};", app.context);
  await vm.runInContext("commitPendingStatementImport()", app.context);
  assert.equal(vm.runInContext("state.accounts.length", app.context), 2);
  assert.match(vm.runInContext("pendingStatementImport.error", app.context), /Encrypted save failed/);
  await vm.runInContext("commitPendingStatementImport()", app.context);
  assert.equal(vm.runInContext("state.accounts.length", app.context), 3);
  assert.equal(vm.runInContext("state.transactions.length", app.context), 2);
  assert.equal(vm.runInContext("pendingStatementImport", app.context), null);
  vm.runInContext("pendingStatementImport = prepared.review;", app.context);
  app.events["maniman-vault-locked"]();
  assert.equal(vm.runInContext("pendingStatementImport", app.context), null);
  assert.equal(saves, 2);
});

test("confirming narration evidence preserves the source and financial fields on save and repeat review", async () => {
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage");
  const app = harness();
  const input = clone(example);
  input.source.profile = "hdfc-bank-columns-v1";
  input.statements[0].transactions[0].description =
    "UPI-Synthetic Store-invented@bank-SYNT0001234-123456789012-note | ACCOUNT: 000123456789";
  const review = config(input);
  review.sections[0].rows[0].confirmedNarrationFields = ["counterparty", "not_a_field"];
  const before = state();
  const result = app.call("buildStatementImportPlan", input, before, review);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  const original = input.statements[0].transactions[0];
  const observation = result.nextState.statementObservations[0];
  assert.deepEqual(observation.data, original);
  assert.equal(observation.id, app.call("statementObservationIdentity", input, input.statements[0], original));
  assert.equal(observation.narrationDetails.find(item => item.field === "counterparty").status, "user_confirmed");
  assert.equal(observation.narrationDetails.find(item => item.field === "vpa").status, "suggested");
  assert.equal(observation.narrationDetails.some(item => item.field === "not_a_field"), false);
  assert.equal(result.nextState.transactions.length, 1);
  const transaction = result.nextState.transactions[0];
  assert.equal(transaction.amountMinor, original.amountMinor);
  assert.equal(transaction.date, original.transactionDate);
  assert.equal(transaction.type, "expense");
  assert.equal(transaction.category, "Other");
  assert.equal(transaction.classificationStatus, "purpose_unassigned");
  assert.equal(result.batch.institution, input.institution.name);
  assert.equal(transaction.description.includes("000123456789"), false);
  const encrypted = await createEnvelope("synthetic evidence passphrase", result.nextState);
  assert.equal(JSON.stringify(encrypted.envelope).includes("invented@bank"), false);
  const restored = await unlockEnvelope(encrypted.envelope, "synthetic evidence passphrase");
  const ledger = app.call("prepareBackupState", restored.state);
  assert.deepEqual(ledger.statementObservations[0].narrationDetails, observation.narrationDetails);
  const duplicate = app.call("buildStatementImportPlan", input, ledger, config(input));
  assert.equal(duplicate.noChanges, true);
  assert.deepEqual(duplicate.nextState.statementObservations[0].narrationDetails, observation.narrationDetails);
  const corrupted = clone(ledger);
  corrupted.statementObservations[0].narrationDetails[0].start++;
  assert.equal(app.call("validateBackupState", corrupted).valid, false);
});

test("narration on a linked observation leaves a user's transaction description and treatment intact", () => {
  const app = harness();
  const input = clone(example);
  input.source.profile = "hdfc-bank-columns-v1";
  input.statements[0].transactions[0].description = "NEFT | BENEFICIARY: Synthetic Co | UTR: EXAMPLE123456";
  const row = input.statements[0].transactions[0];
  const review = config(input);
  review.sections[0].rows[0].linkTransactionId = "user-entry";
  const before = state();
  before.transactions.push({ id: "user-entry", date: row.transactionDate, amount: row.amountMinor / 100, currency: row.currency,
    accountId: "icici", type: "expense", description: "My confirmed description", category: "My category", paymentRail: "IMPS" });
  const result = app.call("buildStatementImportPlan", input, before, review);
  assert.equal(result.valid, true, JSON.stringify(result.errors));
  assert.equal(result.nextState.transactions.length, 1);
  const { statementEvidence, ...unchanged } = result.nextState.transactions[0];
  assert.deepEqual(unchanged, before.transactions[0]);
  assert.equal(statementEvidence.length, 1);
  assert.equal(result.nextState.statementObservations[0].narrationDetails.find(item => item.field === "paymentRail").value, "NEFT");
});

test("bulk review stages only selected, independently corroborated transfer legs in either import direction", () => {
  for (const firstDirection of ["debit", "credit"]) {
    const app = harness();
    const before = state();
    before.accounts[0].bankAccountNumber = "00000000222145";
    before.accounts[1].bankAccountNumber = "00000000145672";
    const first = clone(example);
    const section = first.statements[0];
    section.balances = null;
    section.extraction.transactionRowCount = 2;
    const original = section.transactions[0];
    section.transactions = [0, 1].map(index => ({ ...original, observationId: `first-${index}`,
      description: "IMPS / BankAccountXXXX5672", direction: firstDirection, runningBalanceMinor: null,
      references: [{ type: "utr", value: `12345678901${index}` }]
    }));
    const firstConfig = config(first);
    firstConfig.sections[0].rows = section.transactions.map(() => ({ type: "transfer", toAccountId: "hdfc" }));
    const initial = app.call("buildStatementImportPlan", first, before, firstConfig);
    assert.equal(initial.valid, true, JSON.stringify(initial.errors));

    const second = clone(first);
    second.source.documentId = "synthetic-other-bulk-statement";
    second.source.documentFingerprint = null;
    second.statements[0].transactions.forEach(row => {
      row.description = "IMPS / BankAccountXXXX2145";
      row.direction = firstDirection === "debit" ? "credit" : "debit";
    });
    const review = config(second);
    review.sections[0].accountId = "hdfc";
    review.sections[0].rows = [{}, {}];
    const groups = app.call("statementBulkTransferGroups", second, review.sections, initial.nextState);
    assert.equal(groups.length, 1);
    assert.equal(groups[0].length, 2);

    const conflicting = clone(second);
    conflicting.statements[0].transactions[1].references.push({ type: "rrn", value: "123456783333" });
    assert.equal(app.call("statementBulkTransferGroups", conflicting, review.sections, initial.nextState)[0].length, 1);
    const competing = clone(second);
    competing.statements[0].transactions[1].references = competing.statements[0].transactions[0].references;
    assert.deepEqual(app.call("statementBulkTransferGroups", competing, review.sections, initial.nextState), []);
    const maskedOnly = clone(second);
    maskedOnly.statements[0].transactions.forEach(row => { row.references = []; });
    assert.deepEqual(app.call("statementBulkTransferGroups", maskedOnly, review.sections, initial.nextState), []);

    app.context.__batch = JSON.stringify({ second, review, ledger: initial.nextState });
    const staged = JSON.parse(vm.runInContext(`
      (() => {
        const { second, review, ledger } = JSON.parse(__batch);
        const [group] = statementBulkTransferGroups(second, review.sections, ledger);
        applyStatementTransferGroup(group, new Set(["0:1"]));
        const prepared = JSON.parse(JSON.stringify(review));
        clearStatementTransferGroup(review.sections);
        return JSON.stringify({ prepared, cleared: review.sections[0].rows });
      })()
    `, app.context));
    assert.deepEqual(staged.prepared.sections[0].rows[0], {});
    assert.equal(staged.cleared[1].linkTransactionId, "");
    staged.prepared.sections[0].rows[0] = { linkTransactionId: initial.nextState.transactions[0].id };
    const imported = app.call("buildStatementImportPlan", second, initial.nextState, staged.prepared);
    assert.equal(imported.valid, true, JSON.stringify(imported.errors));
    assert.equal(imported.nextState.transactions.length, 2);
    const transfer = imported.nextState.transactions[0];
    assert.equal(app.call("transactionAmountDisplay", transfer, transfer.accountId).label, "Transfer Debit");
    assert.equal(app.call("transactionAmountDisplay", transfer, transfer.toAccountId).label, "Transfer Credit");
    assert.equal(app.call("buildStatementImportPlan", second, imported.nextState, staged.prepared).noChanges, true);
    const undone = app.call("undoStatementImportBatch", imported.nextState, imported.batch.id);
    assert.equal(undone.transactions.length, 2);
    assert.equal(undone.statementObservations.length, 2);
  }
});

test("label changes preserve categories and unrelated labels, and a seeded rename survives reload", async () => {
  const app = harness();
  const { createEnvelope, unlockEnvelope } = require("../lib/secure-storage");
  const ledger = app.call("normalizeState", state());
  ledger.transactions = [
    { id: "one", tags: ["food", "party"], category: "Dining", description: "Lunch", amount: 50, accountId: "icici" },
    { id: "two", tags: ["food"], category: "Other", description: "Lunch", amount: 30, accountId: "icici" }
  ];
  app.context.labelTest = JSON.stringify(ledger);
  const result = JSON.parse(vm.runInContext(`(() => {
    const ledger = JSON.parse(labelTest);
    const food = ledger.tags.find(label => label.name === "food");
    const conflict = renameOrCreateLabel(ledger, food.id, "health");
    const renamed = renameOrCreateLabel(ledger, food.id, "Meals");
    const changed = changeTransactionLabels(ledger, food.id, new Set(["one"]), false);
    const afterRemoval = [...ledger.transactions[0].tags];
    ledger.transactions[0].tags.push("work");
    changeTransactionLabels(ledger, food.id, new Set(changed), true);
    const newLabelId = renameOrCreateLabel(ledger, "", "Special trip");
    ledger.labelRules = [{ labelId: newLabelId, field: "description", phrase: "train ticket" }];
    return JSON.stringify({ ledger, conflict, renamed, afterRemoval });
  })()`, app.context));
  assert.equal(result.conflict, null);
  assert.equal(result.renamed, "tag_food");
  assert.deepEqual(result.afterRemoval, ["party"]);
  const backup = await createEnvelope("synthetic label backup passphrase", result.ledger);
  const restored = (await unlockEnvelope(backup.envelope, "synthetic label backup passphrase")).state;
  assert.equal(app.call("validateBackupState", restored).valid, true);
  const reloaded = app.call("normalizeState", restored);
  assert.equal(reloaded.tags.some(tag => tag.name === "food"), false);
  assert.deepEqual(reloaded.transactions[0].tags, ["party", "work", "meals"]);
  assert.deepEqual(reloaded.transactions[1].tags, ["meals"]);
  assert.equal(reloaded.transactions[0].category, "Dining");
  assert.equal(reloaded.labelRules[0].phrase, "train ticket");
  assert.deepEqual(app.call("normalizeState", state()).labelRules, []);
});

test("phrase matching has word boundaries, ignores generic phrases, and import suggestions require confirmation", () => {
  const app = harness();
  assert.equal(app.call("labelRuleMatches", { field: "description", phrase: "Cafe North" }, "Cafe Northbound"), false);
  assert.equal(app.call("labelRuleMatches", { field: "description", phrase: "Cafe North" }, "UPI / CAFE-NORTH / Lunch"), true);
  assert.equal(app.call("labelRuleMatches", { field: "description", phrase: "UPI payment 12345" }, "UPI payment 12345"), false);
  assert.equal(app.call("labelRuleMatches", { field: "counterparty", phrase: "Cafe North" }, "Cafe North"), false);
  assert.equal(app.call("labelRuleMatches", { field: "counterparty", phrase: "Cafe North" }, "other", ["CAFE North"]), true);
  const before = state();
  before.tags = [{ id: "tag_cafe", name: "coffee" }];
  before.labelRules = [{ labelId: "tag_cafe", field: "description", phrase: "Cafe North" }];
  const input = clone(example);
  input.statements[0].transactions[0].description = "Cafe North";
  const review = config(input);
  const unreviewed = app.call("buildStatementImportPlan", input, before, review);
  assert.deepEqual(unreviewed.nextState.transactions[0].tags, []);
  review.sections[0].rows[0].labelIds = ["tag_cafe", "invented_nonmatching"];
  const reviewed = app.call("buildStatementImportPlan", input, before, review);
  assert.deepEqual(reviewed.nextState.transactions[0].tags, ["coffee"]);
  reviewed.nextState.transactions[0].tags = [];
  const repeated = app.call("buildStatementImportPlan", input, reviewed.nextState, review);
  assert.equal(repeated.noChanges, true);
  assert.deepEqual(repeated.nextState.transactions[0].tags, []);
  const linkedInput = clone(input);
  linkedInput.source.documentId = "synthetic-label-other-document";
  linkedInput.source.documentFingerprint = null;
  review.sections[0].rows[0].linkTransactionId = reviewed.nextState.transactions[0].id;
  const linked = app.call("buildStatementImportPlan", linkedInput, reviewed.nextState, review);
  assert.deepEqual(linked.nextState.transactions[0].tags, []);
});

test("clearing the last label in the transaction form does not restore keyword tags", () => {
  const app = harness();
  const inputs = { txType: "expense", txAmount: "80", txDescription: "Lunch", txAccount: "icici",
    txCategory: "Food", txDate: "2026-10-05", txNote: "", txTags: "" };
  app.context.transactionFields = Object.fromEntries(Object.entries(inputs).map(([name, value]) => [name, { value }]));
  app.context.labelState = JSON.stringify(state());
  const result = JSON.parse(vm.runInContext(`(() => {
    state = normalizeState(JSON.parse(labelState));
    const edited = transactionFromForm({ elements: transactionFields }, "saved");
    const created = transactionFromForm({ elements: transactionFields });
    return JSON.stringify({ edited, created });
  })()`, app.context));
  assert.deepEqual(result.edited.tags, []);
  assert.ok(result.created.tags.includes("food"));
});
