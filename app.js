const APP_NAME = "Maniman";
const STORAGE_KEY = "maniman-local-v2";
const LEGACY_STORAGE_KEYS = ["pocket-pilot-local-v2", "pocket-pilot-local-v1"];
const API_STATE_URL = "/api/state";
const SUPABASE_TABLE = "app_states";

const DEFAULT_ACCOUNT_CATEGORIES = [
  { id: "acctcat_savings", name: "Savings Account", kind: "payment", color: "#0f766e" },
  { id: "acctcat_credit", name: "Credit Card", kind: "payment", color: "#b63a2d" },
  { id: "acctcat_wallet", name: "Wallet/Top Up", kind: "payment", color: "#cc8b13" },
  { id: "acctcat_cash", name: "Cash", kind: "payment", color: "#5c7d2b" },
  { id: "acctcat_fd", name: "FD", kind: "asset", color: "#4d69c8" },
  { id: "acctcat_rd", name: "RD", kind: "asset", color: "#7a5ab7" },
  { id: "acctcat_stocks", name: "Stocks", kind: "asset", color: "#c05c91" },
  { id: "acctcat_mutual_funds", name: "Mutual Funds", kind: "asset", color: "#0e8a9a" }
];

const DEFAULT_TRANSACTION_CATEGORIES = [
  { id: "cat_food", type: "expense", name: "Food", color: "#d45f4c", keywords: ["coffee", "lunch", "dinner", "food", "restaurant", "snack", "cafe"] },
  { id: "cat_groceries", type: "expense", name: "Groceries", color: "#239a6b", keywords: ["grocery", "groceries", "market", "milk", "vegetables", "fruit"] },
  { id: "cat_transport", type: "expense", name: "Transport", color: "#4d69c8", keywords: ["uber", "taxi", "fuel", "gas", "metro", "bus", "train", "parking"] },
  { id: "cat_home", type: "expense", name: "Home", color: "#7a5ab7", keywords: ["rent", "repair", "home", "furniture", "cleaning"] },
  { id: "cat_bills", type: "expense", name: "Bills", color: "#cc8b13", keywords: ["bill", "electric", "water", "internet", "phone", "subscription", "netflix"] },
  { id: "cat_shopping", type: "expense", name: "Shopping", color: "#c05c91", keywords: ["shopping", "clothes", "amazon", "store", "shoes"] },
  { id: "cat_health", type: "expense", name: "Health", color: "#0e8a9a", keywords: ["doctor", "medicine", "pharmacy", "health", "gym"] },
  { id: "cat_travel", type: "expense", name: "Travel", color: "#d17431", keywords: ["flight", "hotel", "trip", "travel"] },
  { id: "cat_entertainment", type: "expense", name: "Entertainment", color: "#5c7d2b", keywords: ["movie", "game", "concert", "music", "book"] },
  { id: "cat_other_expense", type: "expense", name: "Other", color: "#6b7280", keywords: [] },
  { id: "cat_salary", type: "income", name: "Salary", color: "#239a6b", keywords: ["salary", "paycheck", "payroll", "wage"] },
  { id: "cat_freelance", type: "income", name: "Freelance", color: "#0f766e", keywords: ["client", "freelance", "invoice", "project"] },
  { id: "cat_gift", type: "income", name: "Gift", color: "#7a5ab7", keywords: ["gift", "bonus"] },
  { id: "cat_refund", type: "income", name: "Refund", color: "#4d69c8", keywords: ["refund", "reimburse", "cashback"] },
  { id: "cat_interest", type: "income", name: "Interest", color: "#cc8b13", keywords: ["interest", "dividend"] },
  { id: "cat_other_income", type: "income", name: "Other", color: "#6b7280", keywords: [] }
];

const DEFAULT_TAGS = [
  { id: "tag_food", name: "food", color: "#d45f4c", keywords: ["coffee", "lunch", "dinner", "restaurant", "cafe", "snack"] },
  { id: "tag_commute", name: "commute", color: "#4d69c8", keywords: ["uber", "taxi", "metro", "bus", "train", "fuel", "parking"] },
  { id: "tag_household", name: "household", color: "#7a5ab7", keywords: ["rent", "grocery", "home", "cleaning", "electric", "water"] },
  { id: "tag_subscription", name: "subscription", color: "#cc8b13", keywords: ["subscription", "netflix", "spotify", "prime", "internet", "phone"] },
  { id: "tag_health", name: "health", color: "#0e8a9a", keywords: ["doctor", "medicine", "pharmacy", "gym", "health"] },
  { id: "tag_investment", name: "investment", color: "#239a6b", keywords: ["fd", "rd", "stocks", "mutual", "sip", "fund", "investment"] },
  { id: "tag_travel", name: "travel", color: "#d17431", keywords: ["flight", "hotel", "trip", "travel"] }
];

const STATEMENT_FIELD_ALIASES = {
  date: ["date", "transactionDate", "txnDate", "valueDate", "posted", "postingDate", "transaction date", "txn date"],
  description: ["description", "name", "memo", "narration", "remarks", "particulars", "details", "transaction details"],
  amount: ["amount", "value", "transactionAmount", "transaction amount"],
  debit: ["debit", "withdrawal", "withdrawals", "debitAmount", "withdrawalAmount", "dr", "paidOut", "debit amt"],
  credit: ["credit", "deposit", "deposits", "creditAmount", "depositAmount", "cr", "paidIn", "credit amt"],
  balance: ["balance", "closingBalance", "runningBalance", "availableBalance", "ledgerBalance", "closing balance"],
  type: ["type", "transactionType", "drCr", "debitCredit", "crdr", "transaction type"],
  account: ["account", "accountId", "walletId", "fromAccount", "from_account", "from"],
  toAccount: ["toAccount", "toAccountId", "to_account", "to"],
  category: ["category"],
  tags: ["tags", "tag"],
  note: ["note", "notes"]
};

let state;
let activeView = "dashboard";
let gamePanel = "earned";
let mobileEntryAccountId = "";
let gameRewardNotice = "";
let gameEngine = null;
let gameLoading = null;
const defaultLedgerView = Object.freeze({ scope: "month", month: "", query: "", type: "all", account: "all",
  tag: "all", ruleMatch: null, ruleName: "", sort: "date", direction: "desc", page: 0 });
const ASSIGNMENT_MAX_CONDITIONS = 12;
const ASSIGNMENT_MAX_TEXT = 240;
const assignmentOperators = Object.freeze({
  contains: "Contains", starts: "Starts with", ends: "Ends with", word: "Contains as a whole word"
});
let ledgerView = { ...defaultLedgerView };
let transferCleanupPage = 0;
let activeTransactionTool = "";
let ledgerBulk = null;
let lastLedgerBulk = null;
let assignmentRuleDraft = null;
const defaultReportFilters = Object.freeze({ accountId: "", income: true, expense: true });
const reportDirections = Object.freeze({ income: "Incoming", expense: "Outgoing" });
let reportRange = { mode: "month" };
let reportFilters = { ...defaultReportFilters };
let reportDetail = null;
const savedReportMetricVersion = 1;
let savedReportView = { id: "", version: null, detail: null };
let selectedActivityAccountId = "";
let accountDetail = "";
let accountTool = "";
let settingsPane = "preferences";
let selectedBalanceAccountId = "";
let storageMode = "local";
let syncStatus = "browser-only";
let secureServerRevision = 0;
let secureRemoteConflict = false;
let secureInactivityTimer = null;
let pendingStatementImport = null;
let statementTab = "import";
const statementPhoneQuery = "(max-width: 720px)";
let pendingPdfConversion = null;
let secureAuthEpoch = 0;
let secureServerSyncQueue = Promise.resolve();
let vaultOperationDepth = 0;
let accountGateActive = false;

const cloud = {
  configured: false,
  client: null,
  user: null,
  revision: null,
  saving: false,
  writeComplete: null,
  pendingSave: false,
  lastError: "",
  readFailed: false,
  authNotice: "",
  passkeys: null,
  google: false,
  googleNotice: ""
};

const dom = {};

document.addEventListener("DOMContentLoaded", () => init().catch(showStartupError));

function showStartupError(error) {
  window.ManimanVaultSession?.forget();
  window.ManimanSecureStorage?.lock();
  state = null;
  const root = document.querySelector("#viewRoot");
  if (!root) return;
  const message = document.createElement("p"); message.setAttribute("role", "alert");
  message.textContent = `${error?.message || "Maniman could not open encrypted storage. Use HTTPS or localhost with Web Crypto and IndexedDB support."} Existing data has not been replaced.`;
  const retry = document.createElement("button"); retry.type = "button"; retry.className = "button"; retry.textContent = "Retry opening workspace";
  retry.addEventListener("click", () => location.reload());
  root.replaceChildren(message, retry);
  if (cloud.configured) {
    const change = document.createElement("button"); change.type = "button"; change.className = "button ghost"; change.textContent = "Change account";
    change.addEventListener("click", async () => {
      try { await changeAccountBeforeUnlock(); } catch (issue) { message.textContent = issue.message; }
    }); root.append(change);
  }
  const shell = document.querySelector(".shell"); if (shell) { shell.inert = false; shell.hidden = false; }
}

async function init() {
  dom.viewRoot = document.querySelector("#viewRoot");
  dom.monthPicker = document.querySelector("#monthPicker");
  dom.currencySelect = document.querySelector("#currencySelect");
  dom.mobileCurrencySelect = document.querySelector("#mobileCurrencySelect");
  dom.exportBtn = document.querySelector("#exportBtn");
  dom.mobileExportBtn = document.querySelector("#mobileExportBtn");
  dom.importFile = document.querySelector("#importFile");
  dom.mobileImportFile = document.querySelector("#mobileImportFile");
  dom.toast = document.querySelector("#toast");
  dom.navItems = Array.from(document.querySelectorAll(".nav-item"));
  dom.localBadge = document.querySelector(".local-badge");

  registerServiceWorker();
  await initCloudClient();
  const passkey = await chooseAccountBeforeVault();
  try { state = await loadState(passkey); }
  finally { passkey?.binding?.prf.fill(0); }
  restoreWorkspaceView();
  bindVaultControls();

  dom.navItems.forEach((button) => {
    button.addEventListener("click", () => {
      activeView = button.dataset.view;
      state.settings.lastView = activeView;
      rememberDeviceView();
      render();
    });
  });

  document.querySelectorAll(".topbar [data-jump-view]").forEach((button) => {
    button.addEventListener("click", () => {
      activeView = button.dataset.jumpView;
      if (activeView === "imports") statementTab = "import";
      state.settings.lastView = activeView;
      rememberDeviceView();
      render();
    });
  });

  window.matchMedia?.(statementPhoneQuery)?.addEventListener("change", () => {
    if (activeView === "imports" && statementTab === "import" && pendingStatementImport) {
      renderStatementReviewKeepingFocus(document.activeElement);
    }
  });

  dom.monthPicker.addEventListener("change", (event) => {
    state.settings.selectedMonth = event.target.value || getCurrentMonth();
    rememberDeviceView();
    render();
  });

  dom.currencySelect.addEventListener("change", (event) => {
    setDisplayCurrency(event.target.value);
  });
  dom.mobileCurrencySelect.addEventListener("change", (event) => {
    setDisplayCurrency(event.target.value);
  });

  dom.exportBtn.addEventListener("click", exportData);
  document.querySelector("[data-mobile-add]")?.addEventListener("click", openMobileEntry);
  window.addEventListener("maniman-vault-locked", closeMobileEntry);
  dom.mobileExportBtn.addEventListener("click", exportData);
  dom.importFile.addEventListener("change", importData);
  dom.mobileImportFile.addEventListener("change", importData);

  render();
  window.ManimanVaultSession?.remember(window.ManimanSecureStorage, state.settings.vaultAutoLockMinutes || 15);
  if (cloud.user && !secureRemoteConflict) await syncEncryptedState();
}

function restoreWorkspaceView() {
  restoreDeviceView();
  activeView = state.settings.lastView === "wallets" ? "accounts" : state.settings.lastView || "dashboard";
  selectedActivityAccountId = state.accounts[0]?.id || "";
}

function emptyVaultState() {
  const blank = createStarterState();
  blank.settings.currency = "INR";
  blank.accounts = [{ id: uid("account"), name: "Main account", categoryId: "acctcat_savings", openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [], color: "#0f766e", currency: "INR" }];
  for (const collection of ["transactions", "budgets", "goals", "bills"]) blank[collection] = [];
  return normalizeState(blank);
}

function currencyPolicyErrors(value) {
  const currency = value.settings?.currency || "USD";
  const errors = [];
  try { window.ManimanStatement.currencyExponent(currency); }
  catch (_) { return ["The vault currency is unsupported."]; }
  if ((value.transactions || []).some((tx) => tx.currency && tx.currency !== currency)) errors.push("Transaction currencies must match the vault currency. This release does not convert or aggregate multiple currencies.");
  if ((value.accounts || value.wallets || []).some((account) => account.currency && account.currency !== currency)) errors.push("Account currencies must match the vault currency. Use a separate vault for another currency in this release.");
  if ((value.statementObservations || []).some((observation) => observation.data?.currency && observation.data.currency !== currency)) errors.push("Statement evidence contains a different currency from this vault.");
  return errors;
}

function setDisplayCurrency(currency) {
  if (!state || !window.ManimanSecureStorage?.isUnlocked()) return false;
  try { window.ManimanStatement.currencyExponent(currency); }
  catch (_) { showToast("Choose a supported vault currency."); return false; }
  const previous = state.settings.currency;
  const hasMoney = state.transactions.length || state.accounts.some((account) => Number(account.openingBalance || 0) !== 0 || (account.balanceCheckpoints || []).length || account.creditLimit)
    || state.budgets.length || state.goals.length || state.bills.length || (state.statementObservations || []).length || (state.importBatches || []).length
    || (state.savedReports || []).length;
  if (currency !== previous && hasMoney) {
    showToast("Vault currency is fixed once financial data exists. Currency conversion is not available; use a separate vault for another currency.");
    if (dom.currencySelect) dom.currencySelect.value = previous;
    if (dom.mobileCurrencySelect) dom.mobileCurrencySelect.value = previous;
    const settings = document.querySelector("#settingsCurrency");
    if (settings) settings.value = previous;
    return false;
  }
  state.settings.currency = currency;
  state.accounts.forEach((account) => { account.currency = currency; });
  saveState();
  render();
  return true;
}

function captureVaultContext() {
  return { ownerId: cloud.user?.id || null, namespace: window.ManimanSecureStorage.namespace(), epoch: secureAuthEpoch };
}

function vaultContextMatches(context, unlocked = true) {
  return context.epoch === secureAuthEpoch && context.ownerId === (cloud.user?.id || null)
    && context.namespace === window.ManimanSecureStorage.namespace()
    && (!unlocked || window.ManimanSecureStorage.isUnlocked());
}

function validateBackupState(value) {
  const errors = [];
  const record = (item) => item !== null && typeof item === "object" && !Array.isArray(item);
  const string = (item) => typeof item === "string" && item.length <= 16000;
  const id = (item) => typeof item === "string" && item.length > 0 && item.length <= 4096 && !["__proto__", "prototype", "constructor"].includes(item);
  const token = (item) => typeof item === "string" && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,159}$/.test(item) && !["__proto__", "prototype", "constructor"].includes(item);
  const date = (item) => typeof item === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item) && !item.startsWith("0000") && Number.isFinite(Date.parse(`${item}T00:00:00Z`)) && new Date(`${item}T00:00:00Z`).toISOString().slice(0, 10) === item;
  const month = (item) => typeof item === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(item);
  const numeric = (item) => (typeof item === "number" || typeof item === "string" && item.trim() !== "") && Number.isFinite(Number(item));
  const fail = (path) => errors.push(`${path}: unsupported backup value`);
  const list = (item, path, visit, optional = true) => {
    if (item === undefined && optional) return;
    if (!Array.isArray(item) || item.length > 100000) { fail(path); return; }
    item.forEach((entry, index) => visit(entry, `${path}[${index}]`));
  };
  const ids = (item, path, check = id) => list(item, path, (entry, at) => { if (!check(entry)) fail(at); }, false);
  const optionalFields = (item, path, fields, check) => fields.forEach((field) => { if (item[field] !== undefined && item[field] !== null && !check(item[field])) fail(`${path}.${field}`); });
  const colors = (item, path) => optionalFields(item, path, ["color"], (color) => typeof color === "string" && /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/.test(color));
  const issue = (item, path) => {
    if (!record(item) || !id(item.code) || !string(item.message)) return fail(path);
    if (item.severity !== undefined && !["info", "warning", "error"].includes(item.severity)) fail(`${path}.severity`);
  };
  const checkpoint = (item, path) => {
    if (!record(item) || !date(item.date) || !numeric(item.balance)) return fail(path);
    optionalFields(item, path, ["id", "importBatchId"], (entry) => entry === "" || token(entry));
    optionalFields(item, path, ["note", "source"], string);
    if (item.position !== undefined && !["start", "end"].includes(item.position)) fail(`${path}.position`);
    if (item.statementOwned !== undefined && typeof item.statementOwned !== "boolean") fail(`${path}.statementOwned`);
    if (item.statementBatchIds !== undefined) ids(item.statementBatchIds, `${path}.statementBatchIds`, token);
  };
  const period = (item, path) => {
    if (!record(item) || !date(item.start) || !date(item.end) || item.start > item.end) fail(path);
  };
  if (!record(value) || value.format !== undefined || !Array.isArray(value.transactions) || !Array.isArray(value.accounts || value.wallets)) {
    return { valid: false, errors: ["Choose a supported Maniman application backup."] };
  }
  if (value.version !== undefined && ![1, 2, 3, 4].includes(value.version)) fail("version");
  if (value.game !== undefined) {
    const game = value.game;
    if (!record(game) || game.version !== 1 || typeof game.enabled !== "boolean" || typeof game.zone !== "string" ||
        !["xp", "highWater", "shields", "expirations", "completedWeeks"].every(field => Number.isSafeInteger(game[field]) && game[field] >= 0) ||
        !["counts", "spans", "awards", "rewards", "outcomes", "targets", "goalTargets", "tombstones"].every(field => record(game[field]))) {
      fail("game");
    } else {
      try { new Intl.DateTimeFormat("en", { timeZone: game.zone }); }
      catch (_) { fail("game.zone"); }
      if (game.weekly != null && (!record(game.weekly) || !date(game.weekly.week) ||
          !["active", "complete"].includes(game.weekly.status) || !Array.isArray(game.weekly.objectives))) fail("game.weekly");
      if (game.pending !== undefined && (!Array.isArray(game.pending) || game.pending.some(item =>
        !record(item) || !Number.isFinite(item.at) || !Array.isArray(item.events) || item.events.some(event => !record(event))))) fail("game.pending");
    }
  }
  if (value.settings !== undefined && !record(value.settings)) fail("settings");
  if (record(value.settings)) {
    optionalFields(value.settings, "settings", ["currency", "lastView"], string);
    if (value.settings.lastView !== undefined && !["dashboard", "transactions", "imports", "budgets", "accounts", "stats", "goals", "bills", "settings", "guide", "wallets"].includes(value.settings.lastView)) fail("settings.lastView");
    if (value.settings.selectedMonth !== undefined && !month(value.settings.selectedMonth)) fail("settings.selectedMonth");
    optionalFields(value.settings, "settings", ["vaultAutoLockMinutes"], numeric);
  }
  const accountIds = new Set();
  const cardIds = new Set();
  list(value.accounts || value.wallets, "accounts", (account, path) => {
    if (!record(account)) return fail(path);
    optionalFields(account, path, ["id"], token);
    if (account.id && accountIds.has(account.id)) fail(`${path}.id`);
    if (account.id) accountIds.add(account.id);
    optionalFields(account, path, ["name", "categoryId", "institution", "kind", "maskedIdentifier", "currency", "type"], string);
    optionalFields(account, path, ["categoryId"], token);
    optionalFields(account, path, ["openingBalance"], numeric);
    if (account.bankAccountNumber !== undefined &&
        (!isBankAccount(account) || !isBankAccountNumber(account.bankAccountNumber))) fail(`${path}.bankAccountNumber`);
    if (account.openingBalanceDate && !date(account.openingBalanceDate)) fail(`${path}.openingBalanceDate`);
    colors(account, path);
    list(account.balanceCheckpoints, `${path}.balanceCheckpoints`, checkpoint);
    if (account.cards !== undefined && !isCreditAccount(account)) fail(`${path}.cards`);
    if (account.creditLimit !== undefined && (!isCreditAccount(account) || !validSavedCreditLimit(account.creditLimit))) fail(`${path}.creditLimit`);
    list(account.cards, `${path}.cards`, (card, at) => {
      if (!record(card) || !token(card.id) || cardIds.has(card.id) || !validCreditCardDetails(card) ||
          typeof card.retired !== "boolean") return fail(at);
      cardIds.add(card.id);
    });
  }, false);
  const transactionIds = new Set();
  list(value.transactions, "transactions", (tx, path) => {
    if (!record(tx) || !numeric(tx.amount) || Math.abs(Number(tx.amount)) <= 0) return fail(path);
    optionalFields(tx, path, ["id"], token);
    if (tx.id && transactionIds.has(tx.id)) fail(`${path}.id`);
    if (tx.id) transactionIds.add(tx.id);
    optionalFields(tx, path, ["description", "category", "accountId", "walletId", "toAccountId", "note", "currency", "classificationStatus", "paymentRail", "importBatchId"], string);
    optionalFields(tx, path, ["accountId", "walletId", "toAccountId", "billId", "importBatchId"], (entry) => entry === "" || token(entry));
    if (tx.date !== undefined && !date(tx.date)) fail(`${path}.date`);
    if (tx.type !== undefined && !["income", "expense", "transfer"].includes(tx.type)) fail(`${path}.type`);
    if (tx.amountMinor !== undefined && tx.amountMinor !== null && !Number.isSafeInteger(tx.amountMinor)) fail(`${path}.amountMinor`);
    if (tx.tags !== undefined && !(typeof tx.tags === "string" || Array.isArray(tx.tags) && tx.tags.every(string))) fail(`${path}.tags`);
    if (tx.statementEvidence !== undefined) ids(tx.statementEvidence, `${path}.statementEvidence`);
    if (tx.statementOrigin !== undefined && tx.statementOrigin !== null && (!record(tx.statementOrigin) || !token(tx.statementOrigin.importBatchId) || typeof tx.statementOrigin.snapshot !== "string" || tx.statementOrigin.snapshot.length > 128000)) fail(`${path}.statementOrigin`);
  }, false);
  list(value.rejectedTransferPairs, "rejectedTransferPairs", (pair, path) => {
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(token) || pair[0] === pair[1]) fail(path);
  });
  for (const collection of ["accountCategories", "transactionCategories", "budgets", "goals", "bills"]) {
    list(value[collection], collection, (item, path) => {
      if (!record(item)) return fail(path);
      optionalFields(item, path, ["id", "name", "category", "categoryId", "accountId", "walletId", "type", "kind"], string);
      optionalFields(item, path, ["id", "categoryId", "accountId", "walletId"], token);
      optionalFields(item, path, ["limit", "target", "saved", "amount", "dueDay"], numeric);
      colors(item, path);
      if (item.dueDate && !date(item.dueDate)) fail(`${path}.dueDate`);
      if (item.keywords !== undefined && !(typeof item.keywords === "string" || Array.isArray(item.keywords) && item.keywords.every(string))) fail(`${path}.keywords`);
      if (item.paidMonths !== undefined) list(item.paidMonths, `${path}.paidMonths`, (entry, at) => { if (!month(entry)) fail(at); }, false);
    });
  }
  list(value.tags, "tags", (tag, path) => {
    if (typeof tag === "string") return;
    if (!record(tag)) return fail(path);
    optionalFields(tag, path, ["id", "name"], string); optionalFields(tag, path, ["id"], token); colors(tag, path);
    if (tag.manualOnly !== undefined && typeof tag.manualOnly !== "boolean") fail(`${path}.manualOnly`);
    if (tag.keywords !== undefined && !(typeof tag.keywords === "string" || Array.isArray(tag.keywords) && tag.keywords.every(string))) fail(`${path}.keywords`);
  });
  list(value.labelRules, "labelRules", (rule, path) => {
    if (!record(rule) || !token(rule.labelId) || !["description", "counterparty"].includes(rule.field) ||
        typeof rule.phrase !== "string" || rule.phrase.length > 120 || !labelMatchPhrase(rule.phrase)) fail(path);
  });
  const assignmentRuleIds = new Set();
  list(value.assignmentRules, "assignmentRules", (rule, path) => {
    if (!record(rule) || !token(rule.id) || assignmentRuleIds.has(rule.id) || typeof rule.enabled !== "boolean" ||
        typeof rule.name !== "string" || !rule.name.trim() || rule.name.length > 80 ||
        !record(rule.match) || !record(rule.categoryIds)) return fail(path);
    assignmentRuleIds.add(rule.id);
    const match = rule.match;
    if (typeof match.query !== "string" || match.query.length > ASSIGNMENT_MAX_TEXT || !validAssignmentConditions(match) ||
        !["all", "expense", "income", "transfer"].includes(match.type) ||
        !(match.accountId === "" || token(match.accountId)) || !["all", "none", "tag"].includes(match.tagMode) ||
        (match.tagMode === "tag" ? !token(match.tagId) : match.tagId !== "") ||
        !["expense", "income"].every(type => rule.categoryIds[type] === "" || token(rule.categoryIds[type]))) return fail(path);
    ids(rule.tagIds, path + ".tagIds", token);
    if (!hasAssignmentCriteria(match) || !(rule.categoryIds.expense || rule.categoryIds.income || rule.tagIds?.length)) fail(path);
  });
  const reportIds = new Set();
  list(value.savedReports, "savedReports", (report, path) => {
    if (!record(report) || !token(report.id) || reportIds.has(report.id) || typeof report.name !== "string"
      || !report.name.trim() || report.name.length > 120 || !record(report.range) || !record(report.filters)) return fail(path);
    reportIds.add(report.id);
    const { range, filters } = report;
    if (!["month", "custom", "history"].includes(range.mode)
      || (range.mode === "month" && !month(range.month))
      || (range.mode === "custom" && (!date(range.start) || !date(range.end) || range.start > range.end))) fail(`${path}.range`);
    if (!(filters.accountId === "" || token(filters.accountId)) || typeof filters.income !== "boolean"
      || typeof filters.expense !== "boolean" || (!filters.income && !filters.expense)) fail(`${path}.filters`);
    const directions = ["income", "expense"].filter(direction => filters[direction] === true);
    if (!report.versions?.length) return fail(`${path}.versions`);
    list(report.versions, `${path}.versions`, (version, at) => {
      const revision = item => typeof item === "string" && /^[0-9a-f]{64}$/.test(item);
      if (!record(version) || !string(version.createdAt) || !Number.isFinite(Date.parse(version.createdAt))
        || !date(version.createdAt.slice(0, 10)) || !string(version.account) || !Number.isSafeInteger(version.metricVersion)
        || version.metricVersion < 1 || !revision(version.ledgerRevision) || !revision(version.ruleRevision)) return fail(at);
      if (version.currency !== (value.settings?.currency || "USD")) fail(`${at}.currency`);
      if (!(version.start === "" && version.end === "" && range.mode === "history")) period(version, `${at}.range`);
      list(version.coverage, `${at}.coverage`, (entry, entryPath) => {
        if (!record(entry) || !token(entry.accountId) || !token(entry.batchId) || !id(entry.statementId)
          || !string(entry.account)) return fail(entryPath);
        period(entry, entryPath);
      }, false);
      const rows = new Map();
      list(version.rows, `${at}.rows`, (row, rowPath) => {
        if (!record(row) || !token(row.id) || rows.has(row.id) || !date(row.date)
          || row.date < version.start || row.date > version.end || !directions.includes(row.direction)
          || !Number.isFinite(row.amount) || row.amount <= 0 || !string(row.label) || !string(row.account)) return fail(rowPath);
        rows.set(row.id, row);
        list(row.tags, `${rowPath}.tags`, (tag, tagPath) => { if (!string(tag)) fail(tagPath); }, false);
        ids(row.sourceIds, `${rowPath}.sourceIds`);
      }, false);
      const groupIds = new Set();
      const validateGroup = (group, groupPath, direction) => {
        if (!record(group) || !string(group.id) || groupIds.has(group.id) || !string(group.label)
          || !record(group.amounts) || (direction && group.id !== direction)) return fail(groupPath);
        groupIds.add(group.id);
        const amounts = { income: 0, expense: 0 };
        const seen = new Set();
        list(group.transactionIds, `${groupPath}.transactionIds`, (txId, txPath) => {
          const row = rows.get(txId);
          if (!row || seen.has(txId) || (direction && row.direction !== direction)) return fail(txPath);
          seen.add(txId);
          amounts[row.direction] += row.amount;
        }, false);
        if (group.amounts.income !== amounts.income || group.amounts.expense !== amounts.expense
          || group.amount !== amounts.income + amounts.expense) fail(groupPath);
      };
      if (!Array.isArray(version.headlines) || version.headlines.length !== directions.length
        || !Array.isArray(version.sections) || version.sections.length !== 3) return fail(at);
      version.headlines.forEach((group, i) => validateGroup(group, `${at}.headlines[${i}]`, directions[i]));
      version.sections.forEach((section, i) => {
        const sectionPath = `${at}.sections[${i}]`;
        if (!record(section) || section.kind !== ["date", "category", "tag"][i] || !string(section.title)
          || (i === 0 && typeof section.daily !== "boolean")) return fail(sectionPath);
        list(section.groups, `${sectionPath}.groups`, (group, groupPath) => {
          validateGroup(group, groupPath);
          if (i === 0 && (section.daily ? !date(group?.key) : !month(group?.key))) fail(groupPath);
        }, false);
      });
    }, false);
  });
  list(value.statementMappings, "statementMappings", (mapping, path) => {
    if (!record(mapping) || !id(mapping.key) || !token(mapping.accountId)) return fail(path);
    optionalFields(mapping, path, ["confirmedAt"], string);
    optionalFields(mapping, path, ["importBatchId"], token);
  });
  list(value.statementObservations, "statementObservations", (observation, path) => {
    if (!record(observation)) return fail(path);
    for (const field of ["id", "documentId", "statementId", "accountId", "transactionId", "importBatchId"]) if (!id(observation[field])) fail(`${path}.${field}`);
    for (const field of ["accountId", "transactionId", "importBatchId"]) if (!token(observation[field])) fail(`${path}.${field}`);
    const row = observation.data;
    if (!record(row) || !id(row.observationId) || !date(row.transactionDate) || !string(row.description) || !Number.isSafeInteger(row.amountMinor) || row.amountMinor <= 0 || !["credit", "debit"].includes(row.direction)) return fail(`${path}.data`);
    if (observation.narrationDetails !== undefined &&
        !window.ManimanStatement?.validNarrationDetails?.(observation.narrationDetails, row.description)) {
      fail(`${path}.narrationDetails`);
    }
    optionalFields(row, `${path}.data`, ["postingDate", "valueDate"], date);
    try { window.ManimanStatement.currencyExponent(row.currency); } catch (_) { fail(`${path}.data.currency`); }
    if (!record(row.sourceLocation) || !Number.isInteger(row.sourceLocation.page) || row.sourceLocation.page < 1) fail(`${path}.data.sourceLocation`);
    list(row.references, `${path}.data.references`, (reference, at) => { if (!record(reference) || !id(reference.type) || !id(reference.value)) fail(at); }, false);
    list(row.issues, `${path}.data.issues`, issue, false);
  });
  list(value.importBatches, "importBatches", (batch, path) => {
    if (!record(batch) || !token(batch.id) || batch.kind !== "statement" || !string(batch.institution) || !string(batch.createdAt) || !Number.isFinite(Date.parse(batch.createdAt))) return fail(path);
    optionalFields(batch, path, ["documentId"], id);
    ids(batch.observationIds, `${path}.observationIds`);
    for (const field of ["createdTransactionIds", "createdAccountIds", "checkpointIds"]) ids(batch[field], `${path}.${field}`, token);
    if (batch.transferAccountSnapshots !== undefined && (!record(batch.transferAccountSnapshots) ||
      !Object.entries(batch.transferAccountSnapshots).every(([accountId, snapshot]) =>
        Array.isArray(batch.createdAccountIds) && batch.createdAccountIds.includes(accountId) && typeof snapshot === "string" && snapshot.length <= 128000))) {
      fail(`${path}.transferAccountSnapshots`);
    }
    if (!record(batch.transactionSnapshots) || !Object.values(batch.transactionSnapshots).every((snapshot) => typeof snapshot === "string" && snapshot.length <= 128000)) fail(`${path}.transactionSnapshots`);
    list(batch.statements, `${path}.statements`, (section, at) => {
      if (!record(section) || !id(section.statementId) || !token(section.accountId)) return fail(at);
      period(section.period, `${at}.period`);
      if (!record(section.account) || !record(section.extraction)) fail(at);
      if (section.cardId !== undefined && (!token(section.cardId) || section.account?.kind !== "credit_card")) fail(`${at}.cardId`);
      if (section.cardBill !== undefined && (section.account?.kind !== "credit_card" ||
          !window.ManimanStatement.validCardBill(section.cardBill, section.originalPeriod?.end || section.period?.end))) fail(`${at}.cardBill`);
      if (section.cardBalanceScope !== undefined && !["statement", "account"].includes(section.cardBalanceScope)) fail(`${at}.cardBalanceScope`);
      const confirmedLimits = section.confirmedCardLimits;
      if (confirmedLimits !== undefined && (!Array.isArray(confirmedLimits) || !confirmedLimits.length ||
          new Set(confirmedLimits).size !== confirmedLimits.length ||
          !confirmedLimits.every(field => ["creditLimitMinor", "availableCreditMinor"].includes(field) && section.cardBill?.[field] != null) ||
          section.account?.kind !== "credit_card" || !date(section.originalPeriod?.end) ||
          section.account.currency !== (value.settings?.currency || "USD"))) fail(`${at}.confirmedCardLimits`);
    }, false);
  });
  if (!errors.length) errors.push(...currencyPolicyErrors(value));
  return { valid: errors.length === 0, errors };
}

function prepareBackupState(value) {
  const validation = validateBackupState(value);
  if (!validation.valid) throw new Error(`Backup rejected before saving. ${validation.errors.slice(0, 3).join(" ")}`);
  return normalizeState(value);
}

async function loadState(passkey = null) {
  const secure = window.ManimanSecureStorage;
  if (!secure || !window.ManimanVaultAccess) throw new Error("Encrypted storage is unavailable.");
  const ownerId = cloud.user?.id || null;
  const epoch = secureAuthEpoch;
  const namespace = ownerId ? `user:${ownerId}` : "local";
  await secure.begin(namespace);
  const owner = { ownerId, epoch, namespace };
  if (!vaultContextMatches(owner, false)) throw new Error("Vault owner changed while opening storage. Reload to unlock the active account.");
  secureRemoteConflict = false;
  const localEnvelope = secure.getEnvelope();
  const access = {
    accountLabel: ownerId ? `Cloud account: ${cloud.user.email || "signed in"}. This vault uses the same passphrase on all your devices.` : "Local-only vault on this browser. Account sign-in and vault unlock are separate.",
    onChangeAccount: cloud.configured ? changeAccountBeforeUnlock : null,
    passkeys: ownerId ? cloud.passkeys : null
  };
  // Keep the existing cloud reconciliation, but let a saved local vault
  // present the unlock prompt without waiting for a network round trip.
  const remoteRead = (async () => {
    await (ownerId ? cloud.writeComplete : secureServerSyncQueue);
    if (!vaultContextMatches(owner, false)) throw new Error("Vault owner changed while opening storage.");
    return ownerId ? loadStateFromCloud() : loadStateFromApi();
  })().then(remote => ({ remote }), error => ({ error }));
  let opened = localEnvelope ? await window.ManimanVaultSession?.resume(secure) : null;
  if (passkey?.binding) {
    try {
      if (!opened && localEnvelope && passkey.ownerId === ownerId && vaultContextMatches(owner, false)) {
        opened = await secure.unlockDevicePasskey(passkey.binding);
      }
    } catch (_) { /* Account sign-in can succeed without a device enrollment. */ }
    finally { passkey.binding.prf.fill(0); }
  }
  if (localEnvelope && !opened && vaultContextMatches(owner, false)) {
    opened = await window.ManimanVaultAccess.requestAccess({ ...access, initialState: emptyVaultState() });
  }
  const { remote, error } = await remoteRead;
  if (error) throw error;
  if (!vaultContextMatches(owner, false)) throw new Error("Vault owner changed while reading storage. Reload to unlock the active account.");
  const encryptedRemote = window.ManimanVault.isEnvelope(remote) ? remote : null;
  const recognizedLegacy = remote !== null && remote !== undefined && !remote.format && Array.isArray(remote.accounts || remote.wallets) && Array.isArray(remote.transactions);
  if (remote !== null && remote !== undefined && !encryptedRemote && !recognizedLegacy) {
    throw new Error("The existing remote vault is unreadable or uses an unsupported format. Preserve that copy and recover it before creating or syncing another vault.");
  }
  if (ownerId && cloud.readFailed && !localEnvelope) throw new Error("The cloud vault could not be checked. Reconnect and retry; no separate empty vault was created on this device.");
  let refreshEnvelope = null;
  if (localEnvelope && encryptedRemote && stableStatementStringify(localEnvelope) !== stableStatementStringify(encryptedRemote)) {
    const clean = typeof secure.isAcknowledged === "function" && await secure.isAcknowledged();
    const pendingOnly = ownerId && localEnvelope.vaultId === encryptedRemote.vaultId && localEnvelope.revision > encryptedRemote.revision && typeof secure.isAcknowledged === "function" && await secure.isAcknowledged(encryptedRemote);
    if (pendingOnly) { /* Only this device changed since its acknowledged cloud copy. */ }
    else if (ownerId && clean && localEnvelope.vaultId === encryptedRemote.vaultId && encryptedRemote.revision > localEnvelope.revision) refreshEnvelope = encryptedRemote;
    else {
      await secure.preserveConflict(encryptedRemote);
      secureRemoteConflict = true;
      syncStatus = "cloud-conflict";
      cloud.lastError = "Another encrypted snapshot exists. Your local vault is preserved. Export both copies before resolving this conflict.";
      cloud.conflictEnvelope = encryptedRemote;
    }
  }
  const legacy = !localEnvelope && !encryptedRemote
    ? (recognizedLegacy ? remote : (!ownerId ? loadCachedState() : null))
    : null;
  if (!opened) {
    const initialState = legacy ? prepareBackupState(legacy) : emptyVaultState();
    const localCandidate = ownerId && !encryptedRemote && !cloud.readFailed && typeof secure.localCandidate === "function" ? await secure.localCandidate() : null;
    opened = await window.ManimanVaultAccess.requestAccess({ ...access, initialState, remoteEnvelope: encryptedRemote, migration: !!legacy, localCandidate });
  }
  if (refreshEnvelope) opened = await secure.adoptRemote(refreshEnvelope);
  if (ownerId && recognizedLegacy && localEnvelope) {
    const oldCloud = prepareBackupState(remote);
    if (stableStatementStringify(oldCloud) !== stableStatementStringify(prepareBackupState(opened))) {
      cloud.conflictEnvelope = await secure.preserveStateConflict(oldCloud);
      secureRemoteConflict = true; syncStatus = "cloud-conflict";
      cloud.lastError = "Your device vault and older cloud records differ. Both copies are preserved; export both before choosing which to keep.";
    }
  }
  if (ownerId && encryptedRemote && !secureRemoteConflict && typeof secure.acknowledge === "function" && stableStatementStringify(secure.getEnvelope()) === stableStatementStringify(encryptedRemote)) await secure.acknowledge(encryptedRemote);
  if (!vaultContextMatches(owner)) throw new Error("Vault owner changed while unlocking. Reload to open the active account.");
  // Only remove browser plaintext once the verified encrypted copy is saved.
  if (legacy && !ownerId) {
    for (const key of [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]) localStorage.removeItem(key);
  }
  return prepareBackupState(opened);
}

async function loadStateFromApi() {
  if (location.protocol === "file:") return null;
  let response;
  try {
    response = await fetch(`${API_STATE_URL}?ts=${Date.now()}`, { cache: "no-store" });
  } catch (_) { return null; }
  if (response.status === 422) throw new Error("The encrypted local-server file is unreadable or unsupported. Preserve it and recover it before creating another vault.");
  if (response.status >= 500) throw new Error("The local server could not read its storage. Do not assume the vault is empty; recover or reconnect before creating another copy.");
  if (!response.ok) return null;
  let payload;
  try { payload = await response.json(); }
  catch (_) { throw new Error("The local server returned unreadable storage data. No empty vault will replace it."); }
  if (!payload || typeof payload !== "object" || !Object.prototype.hasOwnProperty.call(payload, "state")) throw new Error("The local server returned an unsupported storage response.");
  storageMode = "server";
  syncStatus = "encrypted-local";
  secureServerRevision = window.ManimanVault.isEnvelope(payload.state) ? payload.state.revision : 0;
  return payload.state;
}

async function syncEncryptedState() {
  if (!window.ManimanSecureStorage?.isUnlocked() || secureRemoteConflict) return;
  if (storageMode === "cloud" && cloud.user) return saveStateToCloud();
  if (storageMode !== "server") return;
  const owner = captureVaultContext();
  const operation = secureServerSyncQueue.catch(() => {}).then(async () => {
    if (!vaultContextMatches(owner) || secureRemoteConflict || storageMode !== "server") return;
    try {
      await window.ManimanSecureStorage.flush();
      if (!vaultContextMatches(owner) || secureRemoteConflict || storageMode !== "server") return;
      const envelope = window.ManimanSecureStorage.getEnvelope();
      const response = await fetch(API_STATE_URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state: envelope, expectedRevision: secureServerRevision }) });
      if (!vaultContextMatches(owner)) return;
      if (!response.ok) {
        if (response.status === 409) { secureRemoteConflict = true; syncStatus = "cloud-conflict"; }
        else syncStatus = "unsynced";
        throw new Error("Encrypted server save failed. The browser vault remains available.");
      }
      secureServerRevision = envelope.revision;
      syncStatus = "encrypted-local";
    } catch (_) {
      if (vaultContextMatches(owner)) showToast("Encrypted server copy was not saved. Your encrypted browser vault is preserved; retry after reconnecting.");
    }
    if (vaultContextMatches(owner)) updateStorageBadge();
  });
  secureServerSyncQueue = operation;
  return operation;
}

function saveState() {
  if (!state || !window.ManimanSecureStorage?.isUnlocked()) {
    showToast("Unlock your vault before saving changes.");
    return Promise.resolve(false);
  }
  return window.ManimanSecureStorage.save(state).then(async () => {
    await syncEncryptedState();
    return true;
  }).catch(() => {
    syncStatus = "unsynced";
    showToast("Encrypted save failed. Keep this tab open and retry; no plaintext fallback was written.");
    updateStorageBadge();
    return false;
  });
}

function bindVaultControls() {
  const shell = document.querySelector(".shell");
  const secure = window.ManimanSecureStorage;
  let deadline = 0;
  let reopening = false;
  const shield = () => { if (shell) shell.hidden = true; };
  const showWorkspace = () => { if (shell && !document.hidden) shell.hidden = false; };
  const armTimer = () => {
    clearTimeout(secureInactivityTimer);
    const minutes = Number(state?.settings?.vaultAutoLockMinutes || 15);
    const delay = Math.max(1, Math.min(120, minutes)) * 60000;
    deadline = Date.now() + delay;
    secureInactivityTimer = setTimeout(lock, delay);
  };
  const lock = async () => {
    if (reopening || !secure?.isUnlocked()) return;
    reopening = true;
    shield();
    clearTimeout(secureInactivityTimer);
    cloud.passkeys?.abort();
    window.ManimanVaultSession?.forget();
    const owner = captureVaultContext();
    try { await secure.flush(); }
    catch (_) {
      reopening = false;
      if (!vaultContextMatches(owner)) return;
      armTimer();
      showWorkspace();
      showToast("Save failed. Keep this tab open and retry before locking.");
      return;
    }
    if (!vaultContextMatches(owner)) {
      reopening = false;
      return;
    }
    secureAuthEpoch += 1;
    secure.lock();
    window.dispatchEvent(new Event("maniman-vault-locked"));
    state = null;
    document.querySelector("#viewRoot")?.replaceChildren();
    const toast = document.querySelector("#toast");
    if (toast) { toast.hidden = true; toast.textContent = ""; }
    try {
      state = await loadState();
      restoreWorkspaceView();
      render();
      if (shell) shell.inert = vaultOperationDepth > 0;
      armTimer();
      showWorkspace();
      window.ManimanVaultSession?.remember(secure, state.settings.vaultAutoLockMinutes || 15);
      if (cloud.user && !secureRemoteConflict) void syncEncryptedState();
    } catch (issue) { showStartupError(issue); }
    finally { reopening = false; }
  };
  document.querySelector("#vaultLockBtn")?.addEventListener("click", lock);
  document.querySelector("#mobileVaultLockBtn")?.addEventListener("click", lock);
  const resume = () => {
    if (document.hidden) { shield(); return; }
    if (reopening || !state) return;
    if (Date.now() >= deadline) return lock();
    showWorkspace();
  };
  const activity = () => {
    if (reopening || document.hidden || !state) return;
    if (Date.now() >= deadline) return lock();
    armTimer();
    window.ManimanVaultSession?.touch();
  };
  for (const event of ["pointerdown", "keydown"]) document.addEventListener(event, activity, { passive: true });
  document.addEventListener("visibilitychange", resume);
  window.addEventListener("pagehide", shield);
  window.addEventListener("pageshow", resume);
  armTimer();
  resume();
}

async function initCloudClient() {
  const config = window.MANIMAN_CONFIG || {};
  const supabaseUrl = String(config.supabaseUrl || "").trim();
  const supabaseAnonKey = String(config.supabaseAnonKey || "").trim();
  if (!supabaseUrl && !supabaseAnonKey) return;
  if (!supabaseUrl || !supabaseAnonKey) throw new Error("Cloud account configuration is incomplete. Ask the host to configure both public connection values, then retry.");
  if (!window.supabase?.createClient) throw new Error("The account sign-in component could not load. Reconnect and retry opening the workspace.");

  cloud.configured = true;
  cloud.passkeys = config.passkeys === true ? window.ManimanPasskeys : null;
  cloud.google = config.googleSignIn === true;
  cloud.client = window.supabase.createClient(supabaseUrl, supabaseAnonKey, { auth: {
    persistSession: true, autoRefreshToken: true, detectSessionInUrl: true,
    ...(cloud.passkeys ? { experimental: { passkey: true } } : {}),
    ...(cloud.google ? { flowType: "pkce" } : {})
  } });

  const { data, error } = await cloud.client.auth.getSession();
  if (error && (/refresh_token|session_not_found/.test(error.code || "") || /refresh token/i.test(error.message || ""))) {
    await cloud.client.auth.signOut({ scope: "local" });
    cloud.authNotice = "Your previous account session expired. Sign in again; your encrypted vault has been preserved.";
  }
  cloud.user = error ? null : data?.session?.user || null;
  if (cloud.google) {
    const link = await window.ManimanAccountAccess.finishGoogleLink(cloud.client, error ? null : data?.session);
    if (link?.rejectSession) {
      cloud.user = null;
      const result = await cloud.client.auth.signOut({ scope: "local" });
      if (result.error) throw new Error("Google returned a different account and the session could not be cleared. Reopen Maniman and sign in to your original account.");
      cloud.authNotice = link.notice;
    } else if (link) {
      cloud.user = link.user || cloud.user;
      cloud.googleNotice = link.notice;
    }
  }

  cloud.client.auth.onAuthStateChange((_event, session) => {
    const previousUser = cloud.user?.id || null;
    if (_event === "INITIAL_SESSION" && previousUser === session?.user?.id) return;
    cloud.user = session?.user || null;
    if (previousUser === (cloud.user?.id || null)) return;
    if (!accountGateActive || previousUser) cloud.passkeys?.abort();
    // Invalidate decrypted state immediately; queued work must never cross owners.
    secureAuthEpoch += 1;
    clearTimeout(secureInactivityTimer);
    window.ManimanVaultSession?.forget();
    window.ManimanSecureStorage?.lock();
    window.dispatchEvent(new Event("maniman-vault-locked"));
    clearStatementImport();
    state = null;
    cloud.pendingSave = false;
    document.querySelector("#viewRoot")?.replaceChildren();
    const shell = document.querySelector(".shell");
    if (shell) shell.inert = true;
    // Auth callbacks must not await calls back into the auth client.
    if (cloud.user) { try { localStorage.setItem("maniman-access-mode", "cloud"); } catch (_) {} }
    if (!accountGateActive) setTimeout(() => location.reload(), 0);
  });
}

async function loadStateFromCloud() {
  if (!cloud.client || !cloud.user) return null;
  cloud.readFailed = false;
  const ownerId = cloud.user.id;
  const epoch = secureAuthEpoch;
  storageMode = "cloud";
  try {
    const { data, error } = await cloud.client.from(SUPABASE_TABLE).select("state, revision").eq("user_id", ownerId).maybeSingle();
    if (epoch !== secureAuthEpoch || ownerId !== cloud.user?.id) throw new Error("Vault owner changed.");
    if (error) throw error;
    if (data && (data.state === null || data.state === undefined)) {
      throw Object.assign(new Error("The existing cloud row has no readable vault. Preserve that row and recover it before creating another copy."), { preserveVault: true });
    }
    syncStatus = "synced";
    cloud.revision = Number(data?.revision || 0);
    return data?.state ?? null;
  } catch (error) {
    if (epoch !== secureAuthEpoch || ownerId !== cloud.user?.id) throw new Error("Vault owner changed while reading cloud storage.");
    if (error.preserveVault) throw error;
    cloud.readFailed = true;
    cloud.lastError = "Cloud is unavailable. The encrypted browser vault remains available; reconnect before syncing.";
    syncStatus = "cloud-unavailable";
    return null;
  }
}

function loadCachedState() {
  const raw = localStorage.getItem(STORAGE_KEY) || LEGACY_STORAGE_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
  if (!raw) return null;
  try { return JSON.parse(raw); }
  catch (_) { throw new Error("Existing browser data is unreadable. Preserve that copy before creating a new vault."); }
}

function deviceViewKey() {
  return "maniman-device-view:" + window.ManimanSecureStorage.namespace();
}

function rememberDeviceView() {
  const { lastView, selectedMonth } = state.settings;
  try { localStorage.setItem(deviceViewKey(), JSON.stringify({ lastView, selectedMonth })); } catch (_) { /* Optional view preferences. */ }
}

function restoreDeviceView() {
  try {
    const view = JSON.parse(localStorage.getItem(deviceViewKey()));
    if (dom.navItems?.some(item => item.dataset.view === view?.lastView)) state.settings.lastView = view.lastView;
    if (/^\d{4}-(?:0[1-9]|1[0-2])$/.test(view?.selectedMonth || "")) state.settings.selectedMonth = view.selectedMonth;
  } catch (_) { /* The vault's saved display preferences remain available. */ }
}

async function saveStateToCloud() {
  if (!cloud.client || !cloud.user || cloud.readFailed || secureRemoteConflict || !window.ManimanSecureStorage?.isUnlocked()) return;
  const owner = captureVaultContext();
  const client = cloud.client;
  if (owner.namespace !== `user:${owner.ownerId}`) return;
  if (cloud.saving) { cloud.pendingSave = true; return; }
  let finishWrite;
  cloud.writeComplete = new Promise(resolve => { finishWrite = resolve; });
  cloud.saving = true;
  cloud.pendingSave = false;
  syncStatus = "syncing";
  updateStorageBadge();
  try {
    await window.ManimanSecureStorage.flush();
    if (!vaultContextMatches(owner)) return;
    if (typeof window.ManimanSecureStorage.isAcknowledged === "function" && await window.ManimanSecureStorage.isAcknowledged()) { syncStatus = "synced"; return; }
    const currentRevision = Number(cloud.revision || 0);
    const payload = { user_id: owner.ownerId, state: window.ManimanSecureStorage.getEnvelope(), revision: currentRevision + 1, updated_at: new Date().toISOString() };
    const query = currentRevision === 0
      ? client.from(SUPABASE_TABLE).insert(payload)
      : client.from(SUPABASE_TABLE).update(payload).eq("user_id", owner.ownerId).eq("revision", currentRevision);
    const { data, error } = await query.select("revision").maybeSingle();
    if (!vaultContextMatches(owner)) return;
    if (error && error.code !== "23505") throw new Error("Encrypted cloud save failed.");
    if (error?.code === "23505" || !data) {
      secureRemoteConflict = true;
      syncStatus = "cloud-conflict";
      cloud.lastError = "Cloud save was rejected or another device changed the vault. Local work is preserved; export it before resolving.";
      showToast(cloud.lastError);
      return;
    }
    cloud.revision = Number(data.revision);
    if (typeof window.ManimanSecureStorage.acknowledge === "function") await window.ManimanSecureStorage.acknowledge(payload.state);
    syncStatus = "synced";
    cloud.lastError = "";
  } catch (_) {
    if (!vaultContextMatches(owner)) return;
    cloud.lastError = "Encrypted cloud save failed. Local encrypted changes are preserved.";
    syncStatus = "unsynced";
    showToast(cloud.lastError);
  } finally {
    cloud.writeComplete = null;
    finishWrite();
    cloud.saving = false;
    if (vaultContextMatches(owner)) {
      updateStorageBadge();
      if (cloud.pendingSave && !secureRemoteConflict && syncStatus === "synced") { cloud.pendingSave = false; saveStateToCloud(); }
    }
  }
}

async function chooseAccountBeforeVault() {
  if (!cloud.configured || cloud.user) return;
  let localOnly = false;
  try { localOnly = localStorage.getItem("maniman-access-mode") === "local"; } catch (_) {}
  if (localOnly) return;
  accountGateActive = true;
  try {
    const choice = await window.ManimanAccountAccess.requestSession({ client: cloud.client, notice: cloud.authNotice,
      passkeys: cloud.passkeys, google: cloud.google });
    if (choice.session && cloud.user && cloud.user.id !== choice.session.user.id) {
      choice.binding?.prf.fill(0);
      throw new Error("The active account changed during sign-in. Reopen Maniman and choose the correct account.");
    }
    cloud.user = choice.session?.user || null;
    try { localStorage.setItem("maniman-access-mode", choice.mode); } catch (_) {}
    return choice.binding ? { ownerId: cloud.user.id, binding: choice.binding } : null;
  } finally { accountGateActive = false; }
}

async function syncCloudNow() {
  if (vaultOperationDepth || cloud.saving) return;
  try { return await reconcileCloudNow(); }
  catch (_) { showToast("Cloud sync could not complete. Your encrypted copies are preserved; reconnect and retry."); }
}

async function reconcileCloudNow() {
  if (!cloud.user || !window.ManimanSecureStorage?.isUnlocked()) return;
  const owner = captureVaultContext();
  await window.ManimanSecureStorage.flush();
  if (!vaultContextMatches(owner)) return;
  const remote = await loadStateFromCloud();
  if (!vaultContextMatches(owner) || cloud.readFailed) return showToast(cloud.lastError);
  const local = window.ManimanSecureStorage.getEnvelope();
  if (remote && stableStatementStringify(remote) !== stableStatementStringify(local)) {
    if (window.ManimanVault.isEnvelope(remote) && remote.vaultId === local.vaultId && local.revision > remote.revision && await window.ManimanSecureStorage.isAcknowledged?.(remote)) {
      secureRemoteConflict = false; return saveStateToCloud();
    }
    if (window.ManimanVault.isEnvelope(remote) && remote.vaultId === local.vaultId && remote.revision > local.revision && await window.ManimanSecureStorage.isAcknowledged?.()) {
      state = prepareBackupState(await window.ManimanSecureStorage.adoptRemote(remote));
      restoreDeviceView();
      secureRemoteConflict = false; cloud.conflictEnvelope = null; render();
      return showToast("Latest encrypted cloud vault opened on this device.");
    }
    if (!window.ManimanVault.isEnvelope(remote)) return showToast("The cloud copy needs migration or recovery. Keep your encrypted backup before proceeding.");
    await window.ManimanSecureStorage.preserveConflict(remote);
    secureRemoteConflict = true; cloud.conflictEnvelope = remote; syncStatus = "cloud-conflict";
    render(); return showToast("Both copies were preserved. Export them before resolving conflicting changes.");
  }
  secureRemoteConflict = false;
  if (window.ManimanVault.isEnvelope(remote)) {
    await window.ManimanSecureStorage.acknowledge?.(remote);
    if (!vaultContextMatches(owner)) return;
    cloud.conflictEnvelope = null;
    cloud.lastError = "";
    syncStatus = "synced";
    render();
    return;
  }
  return saveStateToCloud();
}

async function useCloudVaultCopy(secret, recovery) {
  if (vaultOperationDepth || cloud.saving || !secureRemoteConflict || !cloud.conflictEnvelope) return;
  const manager = window.ManimanSecureStorage;
  const owner = captureVaultContext();
  const reviewed = cloud.conflictEnvelope;
  if (!owner.ownerId || !vaultContextMatches(owner)) return;
  setVaultOperationBusy(true);
  try {
    await manager.flush();
    const remote = await loadStateFromCloud();
    if (!vaultContextMatches(owner)) return;
    if (cloud.readFailed || !window.ManimanVault.isEnvelope(remote)) throw new Error("Reconnect to verify the encrypted cloud copy.");
    if (stableStatementStringify(remote) !== stableStatementStringify(reviewed)) {
      await manager.preserveConflict(remote);
      if (!vaultContextMatches(owner)) return;
      cloud.conflictEnvelope = remote;
      throw new Error("The cloud copy changed. Check its revision and try again.");
    }
    if (!confirmDestructiveAction("Use the cloud vault on this device?", "This replaces the active copy on this device. Maniman keeps an encrypted backup of your previous device copy.")) {
      syncStatus = "cloud-conflict";
      updateStorageBadge();
      return;
    }
    const opened = await manager.resolveToCloud(remote, secret, { recovery, validate: prepareBackupState });
    if (!vaultContextMatches(owner)) return;
    window.ManimanVaultSession?.forget();
    state = opened;
    restoreDeviceView();
    secureRemoteConflict = false;
    cloud.conflictEnvelope = null;
    cloud.lastError = "";
    syncStatus = "synced";
    clearVaultReviewState();
    render();
    showToast("Cloud vault opened. Your previous device copy is saved as an encrypted backup.");
  } catch (error) {
    if (!vaultContextMatches(owner)) return;
    syncStatus = "cloud-conflict";
    cloud.lastError = error.message;
    render();
  } finally { setVaultOperationBusy(false); }
}

async function signInToCloud(email, password) {
  if (!cloud.client) return showToast("Cloud sign-in is unavailable until the host configures it.");
  try {
    if (window.ManimanSecureStorage?.isUnlocked()) await window.ManimanSecureStorage.flush();
    await window.ManimanAccountAccess.perform(cloud.client, "signin", email, password);
    showToast("Signed in. Opening your account's vault.");
  } catch (error) { showToast(window.ManimanAccountAccess.errorMessage(error)); }
}

async function signUpForCloud(email, password) {
  if (!cloud.client) return showToast("Cloud registration is unavailable until the host configures it.");
  try {
    if (window.ManimanSecureStorage?.isUnlocked()) await window.ManimanSecureStorage.flush();
    const data = await window.ManimanAccountAccess.perform(cloud.client, "signup", email, password);
    showToast(data.session ? "Account ready. Opening your vault." : "Registration accepted. If confirmation is required, check your inbox and spam folder before signing in.");
  } catch (error) { showToast(window.ManimanAccountAccess.errorMessage(error)); }
}

async function resendCloudConfirmation(email) {
  if (!email?.trim()) return showToast("Enter your account email first.");
  try {
    await window.ManimanAccountAccess.perform(cloud.client, "resend", email, "");
    showToast("Confirmation requested. If needed, check your inbox and spam folder.");
  } catch (error) { showToast(window.ManimanAccountAccess.errorMessage(error)); }
}

async function changeAccountBeforeUnlock() {
  cloud.passkeys?.abort();
  try { localStorage.setItem("maniman-access-mode", "cloud"); } catch (_) {}
  window.ManimanVaultSession?.forget();
  if (cloud.user) return signOutOfCloud();
  window.ManimanSecureStorage?.lock(); location.reload();
}

async function signOutOfCloud() {
  if (!cloud.client) return;
  await window.ManimanSecureStorage.flush();
  const { error } = await cloud.client.auth.signOut();
  if (error) throw new Error("Could not sign out. Your encrypted local vault is preserved; reconnect and retry.");
}

function normalizeState(value = {}) {
  const starter = createStarterState();
  const accountCategories = normalizeAccountCategories(value.accountCategories || starter.accountCategories);
  const legacyWallets = Array.isArray(value.wallets) ? value.wallets : null;
  const accounts = normalizeAccounts(value.accounts || legacyWallets || starter.accounts, accountCategories);
  const transactionCategories = normalizeTransactionCategories(value.transactionCategories || starter.transactionCategories);
  const transactions = normalizeTransactions(value.transactions || starter.transactions, accounts, transactionCategories);

  const next = {
    version: 4,
    settings: { ...starter.settings, ...(value.settings || {}) },
    accountCategories,
    accounts,
    transactions,
    transactionCategories,
    tags: normalizeTags(value.tags || starter.tags),
    labelRules: Array.isArray(value.labelRules) ? value.labelRules : [],
    assignmentRules: Array.isArray(value.assignmentRules) ? value.assignmentRules : [],
    savedReports: Array.isArray(value.savedReports) ? value.savedReports : [],
    budgets: Array.isArray(value.budgets) ? value.budgets : starter.budgets,
    goals: Array.isArray(value.goals) ? value.goals : starter.goals,
    bills: Array.isArray(value.bills) ? value.bills : starter.bills,
    statementObservations: Array.isArray(value.statementObservations) ? value.statementObservations : [],
    importBatches: Array.isArray(value.importBatches) ? value.importBatches : [],
    statementMappings: Array.isArray(value.statementMappings) ? value.statementMappings : [],
    rejectedTransferPairs: normalizeRejectedTransferPairs(value.rejectedTransferPairs, transactions)
  };
  if (value.game?.version === 1) next.game = value.game;

  // Older saved records without currency used USD. New-state defaults must not
  // silently relabel those amounts when the starter currency changes.
  if (!value.settings?.currency && Object.keys(value).length) next.settings.currency = "USD";
  if (!next.settings.selectedMonth) next.settings.selectedMonth = getCurrentMonth();
  if (!next.settings.currency) next.settings.currency = "USD";
  if (next.settings.lastView === "wallets") next.settings.lastView = "accounts";

  next.budgets = next.budgets.map((budget) => ({
    id: budget.id || uid("budget"),
    category: budget.category || unassignedCategory("expense", transactionCategories),
    limit: Number(budget.limit || 0)
  }));

  next.goals = next.goals.map((goal) => ({
    id: goal.id || uid("goal"),
    name: goal.name || "Goal",
    target: Number(goal.target || 0),
    saved: Number(goal.saved || 0),
    dueDate: goal.dueDate || "",
    color: goal.color || "#4d69c8"
  })).filter((goal) => goal.target > 0);

  next.bills = next.bills.map((bill) => ({
    id: bill.id || uid("bill"),
    name: bill.name || "Bill",
    amount: Number(bill.amount || 0),
    dueDay: clamp(Number(bill.dueDay || 1), 1, 31),
    category: bill.category || transactionCategoryName("cat_bills", transactionCategories),
    accountId: bill.accountId || bill.walletId || next.accounts[0]?.id || "",
    paidMonths: Array.isArray(bill.paidMonths) ? bill.paidMonths : []
  })).filter((bill) => bill.amount > 0);

  return next;
}

function normalizeAccountCategories(categories) {
  const byName = new Map();
  const savedIds = new Set(categories.map(category => category.id));
  [...DEFAULT_ACCOUNT_CATEGORIES.filter(category => !savedIds.has(category.id)), ...categories].forEach((category) => {
    const name = category.name || "Account Category";
    byName.set(name.toLowerCase(), {
      id: category.id || uid("acctcat"),
      name,
      kind: category.kind === "asset" ? "asset" : "payment",
      color: category.color || "#0f766e"
    });
  });
  return Array.from(byName.values());
}

function isBankAccount(account) {
  return account.kind ? ["savings", "current", "checking"].includes(account.kind) : account.categoryId === "acctcat_savings";
}

function isCreditAccount(account) {
  return account?.kind === "credit_card" || (!account?.kind && account?.categoryId === "acctcat_credit");
}

function creditCardEnding(mask) {
  return /^(?:[x*•][\s-]*)*(\d{4})$/i.exec(String(mask || "").trim())?.[1] || "";
}

function validCreditCardDetails({ nickname, lastFour }) {
  return typeof nickname === "string" && Boolean(nickname.trim()) && nickname.length <= 60 &&
    typeof lastFour === "string" && /^[0-9]{4}$/.test(lastFour);
}

function validSavedCreditLimit(limit) {
  return limit && Number.isSafeInteger(limit.amountMinor) && limit.amountMinor >= 0
    && (limit.statementDate === undefined || isCalendarDate(limit.statementDate));
}

function creditCardLabel(card) {
  return `${card.nickname} · Ending in ${card.lastFour}${card.retired ? " · Retired" : ""}`;
}

function isBankAccountNumber(value) {
  return typeof value === "string" && /^[0-9]{5,34}$/.test(value);
}

function maskNarratedAccountNumbers(description) {
  return description.replace(/(\b(?:a\/c|acct|account)\s*(?:no\.?|number|#)?\s*[:#=-]?\s*)([0-9]{5,34})(?![\w])/gi,
    (_, label, number) => label + "••••" + number.slice(-4))
    .replace(/(\b(?:card\s*(?:no\.?|number)?\s*[:=#]\s*|POS\s+))(\d{13,19}|(?:\d{4,8})?[X*]{2,12}\d{4})(?![\w])/gi,
      (_, label, number) => label + "••••" + number.slice(-4));
}

function normalizeAccounts(accounts, accountCategories) {
  const defaultCategoryId = accountCategories[0]?.id || "acctcat_savings";
  const normalized = (Array.isArray(accounts) ? accounts : []).map((account) => {
    const openingBalance = account.openingBalance === null ? null : Number(account.openingBalance || 0);
    const openingBalanceDate = normalizeOptionalDate(account.openingBalanceDate || "");
    const normalizedAccount = {
      id: account.id || uid("account"),
      name: account.name || "Account",
      institution: typeof account.institution === "string" ? account.institution : "",
      kind: typeof account.kind === "string" ? account.kind : "",
      maskedIdentifier: typeof account.maskedIdentifier === "string" ? account.maskedIdentifier : "",
      currency: typeof account.currency === "string" ? account.currency : "",
      categoryId: account.categoryId || inferAccountCategoryId(account.type || account.name, accountCategories) || defaultCategoryId,
      openingBalance,
      openingBalanceDate,
      balanceCheckpoints: normalizeBalanceCheckpoints(account.balanceCheckpoints || []),
      color: account.color || findAccountCategory(account.categoryId, accountCategories)?.color || "#0f766e"
    };
    if (isBankAccount(normalizedAccount) && isBankAccountNumber(account.bankAccountNumber)) {
      normalizedAccount.bankAccountNumber = account.bankAccountNumber;
    }
    if (isCreditAccount(normalizedAccount) && Array.isArray(account.cards)) {
      normalizedAccount.cards = account.cards.filter(card => card && validCreditCardDetails(card))
        .map(({ id, nickname, lastFour, retired }) => ({ id: id || uid("card"), nickname: nickname.trim(), lastFour, retired: retired === true }));
    }
    if (isCreditAccount(normalizedAccount) && validSavedCreditLimit(account.creditLimit)) {
      normalizedAccount.creditLimit = { amountMinor: account.creditLimit.amountMinor };
      if (account.creditLimit.statementDate) normalizedAccount.creditLimit.statementDate = account.creditLimit.statementDate;
    }
    return normalizedAccount;
  });

  if (normalized.length) return normalized;

  return [
    { id: uid("account"), name: "Savings", categoryId: defaultCategoryId, openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [], color: "#0f766e" }
  ];
}

function normalizeBalanceCheckpoints(checkpoints) {
  const byKey = new Map();
  (Array.isArray(checkpoints) ? checkpoints : []).forEach((checkpoint) => {
    const date = normalizeOptionalDate(checkpoint.date);
    const balance = Number(checkpoint.balance);
    if (!date || !Number.isFinite(balance)) return;
    const position = checkpoint.position === "start" ? "start" : "end";
    const source = checkpoint.source === "bank_statement" || checkpoint.source === "account_created" ? checkpoint.source : "manual";
    const key = `${date}|${position}|${source}|${balance}`;
    byKey.set(key, {
      id: checkpoint.id || uid("checkpoint"),
      date,
      balance,
      position,
      source,
      note: checkpoint.note || "",
      importBatchId: checkpoint.importBatchId || "",
      statementOwned: Boolean(checkpoint.statementOwned),
      statementBatchIds: Array.isArray(checkpoint.statementBatchIds) ? checkpoint.statementBatchIds : []
    });
  });
  return Array.from(byKey.values()).sort(compareCheckpointsAsc);
}

function normalizeTransactions(transactions, accounts, categories) {
  const defaultAccountId = accounts[0]?.id || "";
  return (Array.isArray(transactions) ? transactions : []).map((tx) => {
    const type = tx.type === "income" || tx.type === "transfer" ? tx.type : "expense";
    return {
      id: tx.id || uid("tx"),
      type,
      amount: Math.abs(Number(tx.amount || 0)),
      description: tx.description || (type === "transfer" ? "Transfer" : "Transaction"),
      category: type === "transfer" ? "Transfer" : tx.category || defaultCategory(type, categories),
      accountId: tx.accountId || tx.walletId || defaultAccountId,
      toAccountId: type === "transfer" ? tx.toAccountId || "" : "",
      date: tx.date || todayIso(),
      note: tx.note || "",
      tags: Array.isArray(tx.tags) ? tx.tags : normalizeTagInput(tx.tags || ""),
      billId: tx.billId || null,
      importBatchId: tx.importBatchId || "",
      currency: typeof tx.currency === "string" ? tx.currency : "",
      amountMinor: Number.isSafeInteger(tx.amountMinor) ? tx.amountMinor : null,
      statementEvidence: Array.isArray(tx.statementEvidence) ? tx.statementEvidence : [],
      statementOrigin: tx.statementOrigin && typeof tx.statementOrigin === "object" ? tx.statementOrigin : null,
      classificationStatus: tx.classificationStatus || "",
      paymentRail: typeof tx.paymentRail === "string" ? tx.paymentRail : "",
      ...(Number.isInteger(tx.gameCredit) && tx.gameCredit > 0 && tx.gameCredit <= 7 ? { gameCredit: tx.gameCredit } : {})
    };
  }).filter((tx) => tx.amount > 0 && tx.accountId);
}

function normalizeTransactionCategories(categories) {
  const byKey = new Map();
  const savedIds = new Set(categories.map(category => category.id));
  [...DEFAULT_TRANSACTION_CATEGORIES.filter(category => !savedIds.has(category.id)), ...categories].forEach((category) => {
    const type = category.type === "income" ? "income" : "expense";
    const name = category.name || "Other";
    byKey.set(`${type}:${name.toLowerCase()}`, {
      id: category.id || uid("cat"),
      type,
      name,
      color: category.color || "#6b7280",
      keywords: Array.isArray(category.keywords) ? category.keywords : normalizeKeywordInput(category.keywords || "")
    });
  });
  return Array.from(byKey.values());
}

function normalizeTags(tags) {
  const byName = new Map();
  const savedIds = new Set(tags.map(tag => tag.id).filter(Boolean));
  [...DEFAULT_TAGS.filter(tag => !savedIds.has(tag.id)), ...tags].forEach((tag) => {
    const name = cleanTagName(tag.name || tag);
    if (!name) return;
    byName.set(name, {
      id: tag.id || uid("tag"),
      name,
      color: tag.color || "#6b7280",
      ...(tag.manualOnly ? { manualOnly: true } : {}),
      keywords: Array.isArray(tag.keywords) ? tag.keywords : normalizeKeywordInput(tag.keywords || "")
    });
  });
  return Array.from(byName.values());
}

function createStarterState() {
  const month = getCurrentMonth();
  const firstDay = `${month}-01`;
  const day10 = `${month}-10`;
  const day13 = `${month}-13`;
  const day16 = `${month}-16`;
  const day20 = `${month}-20`;
  const day22 = `${month}-22`;

  const savingsId = "acct_savings_main";
  const creditId = "acct_credit_visa";
  const cashId = "acct_cash";
  const mfId = "acct_mf_portfolio";

  return {
    version: 3,
    settings: {
      currency: "INR",
      selectedMonth: month,
      lastView: "dashboard"
    },
    accountCategories: DEFAULT_ACCOUNT_CATEGORIES.map((category) => ({ ...category })),
    accounts: [
      { id: savingsId, name: "Main Savings", categoryId: "acctcat_savings", openingBalance: 2400, openingBalanceDate: "", balanceCheckpoints: [], color: "#0f766e" },
      { id: creditId, name: "Visa Card", categoryId: "acctcat_credit", openingBalance: 0, openingBalanceDate: "", balanceCheckpoints: [], color: "#b63a2d" },
      { id: cashId, name: "Cash", categoryId: "acctcat_cash", openingBalance: 120, openingBalanceDate: "", balanceCheckpoints: [], color: "#5c7d2b" },
      { id: mfId, name: "Index Fund", categoryId: "acctcat_mutual_funds", openingBalance: 1650, openingBalanceDate: "", balanceCheckpoints: [], color: "#0e8a9a" }
    ],
    transactions: [
      { id: uid("tx"), type: "income", amount: 4200, description: "Salary", category: "Salary", accountId: savingsId, toAccountId: "", date: firstDay, note: "", tags: [], billId: null },
      { id: uid("tx"), type: "expense", amount: 72.4, description: "Groceries", category: "Groceries", accountId: savingsId, toAccountId: "", date: day10, note: "", tags: ["household"], billId: null },
      { id: uid("tx"), type: "expense", amount: 18.75, description: "Lunch", category: "Food", accountId: cashId, toAccountId: "", date: day13, note: "", tags: ["food"], billId: null },
      { id: uid("tx"), type: "expense", amount: 34.2, description: "Taxi", category: "Transport", accountId: creditId, toAccountId: "", date: day16, note: "", tags: ["commute"], billId: null },
      { id: uid("tx"), type: "expense", amount: 14.99, description: "Streaming", category: "Bills", accountId: creditId, toAccountId: "", date: day20, note: "", tags: ["subscription"], billId: null },
      { id: uid("tx"), type: "transfer", amount: 250, description: "Monthly SIP", category: "Transfer", accountId: savingsId, toAccountId: mfId, date: day22, note: "Investment transfer", tags: ["investment"], billId: null }
    ],
    transactionCategories: DEFAULT_TRANSACTION_CATEGORIES.map((category) => ({ ...category })),
    tags: DEFAULT_TAGS.map((tag) => ({ ...tag })),
    budgets: [
      { id: uid("budget"), category: "Food", limit: 320 },
      { id: uid("budget"), category: "Groceries", limit: 450 },
      { id: uid("budget"), category: "Transport", limit: 180 },
      { id: uid("budget"), category: "Bills", limit: 260 }
    ],
    goals: [
      { id: uid("goal"), name: "Emergency fund", target: 5000, saved: 1650, dueDate: "", color: "#4d69c8" }
    ],
    bills: [
      { id: uid("bill"), name: "Internet", amount: 55, dueDay: 7, category: "Bills", accountId: savingsId, paidMonths: [] },
      { id: uid("bill"), name: "Rent", amount: 1450, dueDay: 1, category: "Home", accountId: savingsId, paidMonths: [] }
    ]
  };
}

function createBlankState() {
  const starter = createStarterState();
  return {
    ...starter,
    settings: {
      currency: state?.settings?.currency || "INR",
      selectedMonth: getCurrentMonth(),
      lastView: "dashboard"
    },
    accounts: starter.accounts.map((account) => ({ ...account, openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [] })),
    transactions: [],
    budgets: [],
    goals: [],
    bills: []
  };
}

function render() {
  if (!state) return;
  if (activeView === "game" && !state.game?.enabled) activeView = "dashboard";
  if (dom.viewRoot.dataset) dom.viewRoot.dataset.currentView = activeView;
  const shell = document.querySelector(".shell");
  if (shell?.dataset) shell.dataset.currentView = activeView;
  dom.monthPicker.value = state.settings.selectedMonth;
  dom.currencySelect.value = state.settings.currency;
  dom.mobileCurrencySelect.value = state.settings.currency;
  dom.navItems.forEach((item) => {
    item.classList.toggle("is-active", item.dataset.view === activeView);
    if (item.dataset.view === activeView) item.setAttribute("aria-current", "page");
    else item.removeAttribute("aria-current");
  });
  const screenTitle = document.querySelector("#screenTitle");
  if (screenTitle) screenTitle.textContent = ({ dashboard: "Overview", transactions: "Transactions", imports: "Statements", accounts: "Accounts", budgets: "Budgets", stats: "Insights", goals: "Goals", bills: "Bills", settings: "Settings", guide: "User’s Guide", game: "Game Mode" })[activeView] || "Overview";
  document.querySelectorAll(".mobile-more-nav[open], .topbar-menu[open]").forEach((menu) => menu.removeAttribute("open"));
  updateStorageBadge();

  const renderer = {
    dashboard: renderDashboard,
    transactions: renderTransactions,
    imports: renderImports,
    budgets: renderBudgets,
    accounts: renderAccounts,
    stats: renderStats,
    goals: renderGoals,
    bills: renderBills,
    guide: renderGuide,
    game: () => `${pageHeader("Quests & rewards", "", "")}<div data-game-slot></div>`,
    settings: renderSettings
  }[activeView] || renderDashboard;

  dom.viewRoot.innerHTML = renderer();
  if (state.game?.enabled && ["dashboard", "transactions", "imports", "budgets", "accounts", "goals", "bills"].includes(activeView)) {
    dom.viewRoot.querySelector(".view-header")?.insertAdjacentHTML("afterend", '<div data-game-slot></div>');
  }
  bindViewEvents();
  mountGameMode();
}

function updateStorageBadge() {
  if (!dom.localBadge) return;
  const labels = {
    synced: "Synced to cloud",
    syncing: "Syncing",
    unsynced: "Unsynced local cache",
    "cloud-unavailable": "Cloud unavailable",
    "cloud-conflict": "Cloud refresh needed",
    "local-server": "Saved to local server",
    "browser-only": "Saved in this browser"
  };
  const label = labels[syncStatus] || (storageMode === "server" ? "Saved to local server" : "Saved in this browser");
  dom.localBadge.dataset.status = syncStatus;
  dom.localBadge.innerHTML = `<span class="status-dot" aria-hidden="true"></span>${label}`;
}

function renderDashboard() {
  const month = state.settings.selectedMonth;
  const txs = cashflowTransactions(monthlyTransactions(month));
  const income = total(txs.filter((tx) => tx.type === "income"));
  const expense = total(txs.filter((tx) => tx.type === "expense"));
  const transfers = monthlyTransactions(month).filter((tx) => tx.type === "transfer");
  const net = income - expense;
  const categoryRows = categoryTotals(month);
  const recent = sortedTransactions(state.transactions).slice(0, 6);
  const billsDue = upcomingBills(month).slice(0, 4);
  const insights = getInsights(month);

  return `
    ${pageHeader("Your money, at a glance", `Recorded activity · ${monthLabel(month)}`, "")}
    <section class="workspace-summary" aria-label="Monthly summary">
      ${metricCard("Recorded spending", formatMoney(expense), "Transfers excluded")}
      ${metricCard("Recorded income", formatMoney(income), "Transfers excluded")}
      ${metricCard("Net cash flow", formatMoney(net), "Income minus spending")}
    </section>
    <div class="workspace-review-banner${pendingStatementImport ? " has-pending" : ""}">
      <strong>${pendingStatementImport ? "Statement ready for review" : "Statement imports"}</strong>
      <button class="button ghost" type="button" data-jump-view="imports" data-statement-destination="import">${pendingStatementImport ? "Continue review" : "Open Statements"}</button>
    </div>
    <details class="workspace-quick-entry card">
      <summary>Quick entry</summary>
      <div>
        <form id="quickAddForm" class="quick-entry">
          <textarea id="quickText" class="control" aria-label="Quick transaction entries" placeholder="coffee 4.50 cash yesterday&#10;salary 3000 main savings&#10;transfer 250 main savings to index fund"></textarea>
          <div id="quickPreview" class="preview-list"></div>
          <div class="quick-actions">
            <button class="button" type="submit">Log entries</button>
            <button id="quickClearBtn" class="button ghost icon" type="button" aria-label="Clear quick entries" title="Clear quick entries">${actionIcon("eraser")}</button>
          </div>
        </form>
      </div>
    </details>

    <section class="workspace-grid">
      <div class="stack">
        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Spending by category</h2>
            <span class="chip">${txs.filter((tx) => tx.type === "expense").length} expenses</span>
          </div>
          ${renderCategoryChart(categoryRows)}
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Trend</h2>
            <button class="button ghost small" type="button" data-jump-view="stats">Open insights</button>
          </div>
          ${renderTrendChart(monthlyTrend())}
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Recent activity</h2>
            <button class="button ghost small" type="button" data-jump-view="transactions">View all</button>
          </div>
          ${recent.length ? `<div class="transaction-list" data-transaction-context="recent">${recent.map((tx) => renderTransactionRow(tx)).join("")}</div>` : emptyState("No transactions yet.")}
        </article>
      </div>

      <div class="stack">
        ${renderStatementCoverage(month)}
        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Accounts</h2>
            <button class="button ghost small" type="button" data-jump-view="accounts">Manage</button>
          </div>
          <div class="wallet-list">
            ${state.accounts.slice(0, 6).map(renderAccountMini).join("")}
          </div>
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Transfers</h2>
            <span class="chip">${transfers.length} this month</span>
          </div>
          ${transfers.length ? `<div class="transaction-list" data-transaction-context="overview-transfers">${transfers.slice(0, 4).map((tx) => renderTransactionRow(tx)).join("")}</div>` : emptyState("No transfers this month.")}
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Upcoming bills</h2>
            <button class="button ghost small" type="button" data-jump-view="bills">Bills</button>
          </div>
          ${billsDue.length ? `<div class="bill-list">${billsDue.map(renderBillMini).join("")}</div>` : emptyState("No bills for this month.")}
        </article>

        <article class="card">
          <div class="card-header">
            <h2 class="card-title">Insights</h2>
          </div>
          <div class="stack compact-stack">
            ${insights.map((insight) => `<div class="insight"><strong>${escapeHtml(insight.title)}</strong><span>${escapeHtml(insight.body)}</span></div>`).join("")}
          </div>
        </article>
      </div>
    </section>
  `;
}

function renderTransactionForm(editing = null, observations = []) {
  const selectedType = editing?.type || "expense";
  const category = editing?.category || defaultCategory(selectedType);
  const existingCategory = selectedType !== "transfer" && editing && !transactionCategories(selectedType).some(item => item.name === category) ?
    `<option value="${escapeHtml(category)}" selected>${escapeHtml(category)}</option>` : "";
  return `
    <form ${editing ? "" : 'id="transactionForm"'} class="form-grid">
      <label class="field span-2">
        <span class="field-label">Type</span>
        <select name="txType" class="control" required>
          <option value="expense" ${selectedType === "expense" ? "selected" : ""}>Expense</option>
          <option value="income" ${selectedType === "income" ? "selected" : ""}>Income</option>
          <option value="transfer" ${selectedType === "transfer" ? "selected" : ""}>Transfer</option>
        </select>
      </label>
      <label class="field span-3">
        <span class="field-label">Amount</span>
        <input name="txAmount" class="control" type="number" min="0.01" step="0.01" value="${editing ? escapeHtml(editing.amount) : ""}" required>
      </label>
      <label class="field span-3">
        <span class="field-label">Date</span>
        <input name="txDate" class="control" type="date" value="${editing ? escapeHtml(editing.date) : todayIso()}" required>
      </label>
      <label class="field span-4">
        <span data-tx-account-label class="field-label">${selectedType === "transfer" ? "From account" : "Account"}</span>
        <select data-picker="Search accounts" name="txAccount" class="control" required>
          ${accountOptions(editing?.accountId)}
        </select>
      </label>
      <div data-tx-transfer-field class="span-4 transfer-only" ${selectedType === "transfer" ? "" : "hidden"}>
        <label class="field"><span class="field-label">To account</span>
          <select data-picker="Search accounts" name="txToAccount" class="control">${accountOptions(editing?.toAccountId)}</select>
        </label>
        ${editing ? '<button class="button ghost small" type="button" data-create-inline-account>Create account</button>' : ""}
      </div>
      <label data-tx-category-field class="field span-4" ${selectedType === "transfer" ? "hidden" : ""}>
        <span class="field-label">Category</span>
        <select data-picker="Search categories" name="txCategory" class="control">
          ${existingCategory}${categoryOptions(selectedType, category)}
        </select>
      </label>
      <div class="span-8">
        <label class="field">
          <span class="field-label">Description</span>
          <input name="txDescription" class="control" type="text" value="${editing ? escapeHtml(editing.description) : ""}" placeholder="Coffee, rent, salary, SIP" required>
        </label>
        ${observations.length ? renderOriginalStatementDescription() : ""}
      </div>
      <label class="field span-4">
        <span class="field-label">Tags</span>
        <input name="txTags" class="control" type="text" value="${editing ? escapeHtml((editing.tags || []).join(", ")) : ""}" placeholder="${editing ? "Leave empty to remove all tags" : "Auto if empty"}">
      </label>
      <label class="field span-12">
        <span class="field-label">Note</span>
        ${editing ? `<textarea name="txNote" class="control transaction-note" rows="2" placeholder="Optional">${escapeHtml(editing.note)}</textarea>` :
          '<input name="txNote" class="control" type="text" placeholder="Optional">'}
      </label>
      ${editing ? '<p class="span-12 statement-error" role="alert" hidden></p>' : ""}
      <div class="span-12 row-actions">
        ${editing ? '<button class="button ghost" type="button" data-cancel-inline-edit>Cancel</button>' : ""}
        ${editing ? "" : '<button class="button ghost" type="button" data-jump-view="settings" data-settings-destination="categories">Categories &amp; tags</button>'}
        <button class="button" type="submit" aria-label="${editing ? "Save changes" : "Add transaction"}">${editing ? "Save changes" : "Add transaction"}</button>
      </div>
    </form>
    ${observations.map(observation => renderNarrationDetails(observation.narrationDetails,
      { location: observation.data.sourceLocation })).join("")}`;
}

function renderTransactions() {
  const tags = [...new Set([...state.tags.map(tag => tag.name), ...state.transactions.flatMap(tx => tx.tags || [])])]
    .filter(Boolean).sort((left, right) => left.localeCompare(right));
  if (ledgerView.tag.startsWith("tag:") && !tags.includes(ledgerView.tag.slice(4))) ledgerView.tag = "all";
  if (ledgerView.account !== "all" && !findAccount(ledgerView.account)) ledgerView.account = "all";
  const result = currentLedgerResult();
  const suggestions = transferReviewSuggestions(state);

  return `
    ${pageHeader("Transactions", `${state.transactions.length} total entries`, "")}
    <div class="stack">
      ${renderTransactionTools(suggestions.length)}
      <section id="addTransactionTool" class="card" aria-labelledby="transaction-tool-add" ${activeTransactionTool === "add" ? "" : "hidden"}>
        ${renderTransactionForm()}
      </section>
      ${renderLabelManager()}
      ${renderAssignmentRules()}
      ${renderTransferCleanup(suggestions)}
      <article class="card ledger-card">
        <div class="stack compact-stack">
          <h2 id="ledgerHeading" class="card-title" tabindex="-1">Ledger</h2>
          <div class="ledger-search-row">
            <input id="txSearch" class="control" type="search" placeholder="Search transactions" aria-label="Search transactions"
              value="${escapeHtml(ledgerView.query)}">
            <button id="clearLedgerSearch" class="button ghost" type="button" ${ledgerView.query ? "" : "hidden"}>Clear search</button>
          </div>
          <div class="filter-row">
            <select id="txLedgerPeriod" class="control" aria-label="Ledger period">
              <option value="month" ${ledgerView.scope === "month" ? "selected" : ""}>${escapeHtml(monthLabel(state.settings.selectedMonth))}</option>
              <option value="all" ${ledgerView.scope === "all" ? "selected" : ""}>All history</option>
            </select>
            <select id="txFilterType" class="control" aria-label="Filter type">
              ${[["all", "All types"], ["expense", "Expenses"], ["income", "Income"], ["transfer", "Transfers"]].map(([value, label]) =>
                `<option value="${value}" ${ledgerView.type === value ? "selected" : ""}>${label}</option>`).join("")}
            </select>
            <select data-picker="Search accounts" id="txFilterAccount" class="control" aria-label="Filter account">
              <option value="all">All accounts</option>
              ${accountOptions(ledgerView.account)}
            </select>
            <select data-picker="Search tags" id="txFilterTag" class="control" aria-label="Filter by tag">
              <option value="all">All tags</option>
              <option value="none" ${ledgerView.tag === "none" ? "selected" : ""}>No tags</option>
              ${tags.map(tag => `<option value="tag:${escapeHtml(tag)}" ${ledgerView.tag === `tag:${tag}` ? "selected" : ""}>${escapeHtml(tag)}</option>`).join("")}
            </select>
            <select id="txLedgerSort" class="control ledger-mobile-sort" aria-label="Sort transactions">
              ${[["date-desc", "Date · newest first"], ["date-asc", "Date · oldest first"],
                ["amount-desc", "Amount · high to low"], ["amount-asc", "Amount · low to high"]].map(([value, label]) =>
                `<option value="${value}" ${value === `${ledgerView.sort}-${ledgerView.direction}` ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </div>
          <div id="ledgerActiveFilters">${renderLedgerFilterSummary()}</div>
          <p class="muted ledger-count" id="ledgerResultCount" role="status">${ledgerResultCount(result)}</p>
          <div id="ledgerBulkPanel">${renderLedgerBulkPanel(result)}</div>
          <div id="transactionList" data-transaction-context="ledger">${renderLedgerResults(result)}</div>
        </div>
      </article>
    </div>
  `;
}

function renderTransactionTools(suggestionCount) {
  const tools = [
    ["add", "Add transaction", "addTransactionTool", "Add"],
    ["tags", "Manage tags", "manageTags", "Tags"],
    ["rules", "Rules", "assignmentRules", "Rules"],
    ["transfers", "Review duplicate transfers", "transferCleanup", "Duplicates"]
  ];
  return `<div class="transaction-tools" role="group" aria-label="Transaction tools">
    ${tools.map(([id, label, panel, compact]) => `<button id="transaction-tool-${id}" class="transaction-tool" type="button" aria-label="${label}"
      data-transaction-tool="${id}" aria-controls="${panel}" aria-expanded="${activeTransactionTool === id}">
      <span class="transaction-tool-full">${label}${id === "transfers" && suggestionCount ? ` <span class="muted">· ${suggestionCount}</span>` : ""}</span>
      <span class="transaction-tool-compact">${compact}</span>
      ${actionIcon("chevron-down")}</button>`).join("")}
    <button id="selectManualTransferEntries" class="transaction-tool-link" type="button" data-select-transfer-merge="[]"
      ${activeTransactionTool === "transfers" ? "" : "hidden"}>Select entries to merge</button>
  </div>`;
}

function showTransactionTool(tool) {
  activeTransactionTool = tool;
  document.querySelectorAll("[data-transaction-tool]").forEach(button => {
    const open = button.dataset.transactionTool === tool;
    button.setAttribute("aria-expanded", open);
    document.getElementById(button.getAttribute("aria-controls")).hidden = !open;
  });
  document.querySelector("#selectManualTransferEntries").hidden = tool !== "transfers";
}

const LEDGER_PAGE_SIZE = 50;

function buildLedgerResult(transactions, month, view) {
  const rows = filterLedgerTransactions(transactions, month, view);
  const accountId = view.account === "all" ? "" : view.account;
  const direction = view.direction === "asc" ? 1 : -1;
  const signedAmount = tx => transactionAmountDisplay(tx, accountId).sign === "-" ? -tx.amount : tx.amount;
  rows.sort((a, b) => {
    const byDate = a.date.localeCompare(b.date);
    const comparison = view.sort === "amount" ? signedAmount(a) - signedAmount(b) : byDate;
    return direction * comparison || -byDate || b.id.localeCompare(a.id);
  });
  const count = rows.length;
  const page = Math.max(0, Math.min(view.page, Math.ceil(count / LEDGER_PAGE_SIZE) - 1));
  const start = page * LEDGER_PAGE_SIZE;
  return { rows: rows.slice(start, start + LEDGER_PAGE_SIZE), count, start, page, accountId };
}

function filterLedgerTransactions(transactions, month, view) {
  const bounds = view.scope === "all" ? null : calendarMonthBounds(month);
  const accountId = view.account === "all" ? "" : view.account;
  const query = view.query.trim().toLowerCase();
  const matchesRuleText = assignmentTextMatcher(view.ruleMatch);
  return transactions.filter(tx => (!bounds || tx.date >= bounds.start && tx.date <= bounds.end) &&
    matchesTransactionSearch(tx, query, view.type, accountId, view.tag) && matchesRuleText(tx));
}

function searchableTransactionText(tx) {
  return `${tx.description} ${tx.category} ${tx.note} ${(tx.tags || []).join(" ")}`.toLowerCase();
}

function matchesTransactionSearch(tx, query, type, accountId, tag) {
  return (type === "all" || tx.type === type) &&
    (!accountId || tx.accountId === accountId || tx.toAccountId === accountId) &&
    matchesLedgerTag(tx, tag) &&
    (!query || searchableTransactionText(tx).includes(query));
}

function currentLedgerResult() {
  const month = state.settings.selectedMonth;
  if (ledgerView.scope === "month" && ledgerView.month !== month) ledgerView.page = 0;
  ledgerView.month = month;
  const key = ledgerBulkKey();
  if (ledgerBulk && ledgerBulk.key !== key) {
    ledgerBulk.key = key;
    if (!ledgerBulk.transferMerge) ledgerBulk.selected.clear();
    ledgerBulk.preview = null;
    ledgerBulk.error = "";
  }
  const result = buildLedgerResult(state.transactions, month, ledgerView);
  ledgerView.page = result.page;
  return result;
}

function ledgerResultCount(result) {
  const period = ledgerView.scope === "all" ? "All history" : monthLabel(state.settings.selectedMonth);
  const range = result.count > 1 ? `${result.start + 1}–${result.start + result.rows.length} of ${result.count}` : result.count;
  return `${escapeHtml(period)} · ${range} ${result.count === 1 ? "entry" : "entries"}`;
}

function renderLedgerResults(result) {
  if (!result.rows.length) {
    if (!state.transactions.length) return emptyState("No transactions yet. Add one or import a statement to begin.");
    if (ledgerView.query || activeLedgerFilters().length) return emptyState("No transactions match your filters.");
    return emptyState("No transactions in this period.");
  }
  return `<div class="ledger-table-wrap">${renderLedgerTable(result.rows, result.accountId, ledgerView, ledgerBulk?.selected)}</div>
    ${result.count > LEDGER_PAGE_SIZE ? `<nav class="row-actions ledger-pagination" aria-label="Ledger pages">
      <button class="button ghost small" type="button" data-ledger-page="-1" ${result.page === 0 ? "disabled" : ""}>Previous</button>
      <span>Page ${result.page + 1} of ${Math.ceil(result.count / LEDGER_PAGE_SIZE)}</span>
      <button class="button ghost small" type="button" data-ledger-page="1" ${result.start + result.rows.length >= result.count ? "disabled" : ""}>Next</button>
    </nav>` : ""}`;
}

function activeLedgerFilters() {
  return [
    ["scope", ledgerView.scope === "all" ? "All history" : ""],
    ["type", ledgerView.type !== "all" ? titleCase(ledgerView.type) : ""],
    ["account", findAccount(ledgerView.account)?.name],
    ["tag", ledgerView.tag === "none" ? "No tags" : ledgerView.tag.startsWith("tag:") ? ledgerView.tag.slice(4) : ""],
    ["ruleMatch", ledgerView.ruleMatch ? `Rule · ${ledgerView.ruleName}` : ""]
  ].filter(([, label]) => label);
}

function renderLedgerFilterSummary() {
  const filters = activeLedgerFilters();
  if (!filters.length) return "";
  return `<div class="row-actions ledger-active-filters" role="group" aria-label="Active transaction filters">
    ${filters.map(([field, label]) => `<button type="button" class="button ghost small" data-clear-ledger-filter="${field}" aria-label="Clear filter: ${escapeHtml(label)}">${escapeHtml(label)} ${actionIcon("x")}</button>`).join("")}
    <button type="button" class="button ghost small" data-reset-ledger-filters>Reset filters</button>
  </div>`;
}

function matchesLedgerTag(tx, filter) {
  if (filter === "all") return true;
  const tags = tx.tags || [];
  return filter === "none" ? !tags.some(Boolean) : tags.includes(filter.slice(4));
}

function hasAssignmentCriteria(match) {
  return Boolean(match.query.trim() || match.conditions?.length || match.type !== "all" || match.accountId || match.tagMode !== "all");
}

function validAssignmentConditions(match) {
  if (match.conditions === undefined) return match.mode === undefined;
  return ["phrases", "any", "all"].includes(match.mode) &&
    Array.isArray(match.conditions) && match.conditions.length > 0 && match.conditions.length <= ASSIGNMENT_MAX_CONDITIONS &&
    match.conditions.every(item => item && typeof item.operator === "string" && Object.hasOwn(assignmentOperators, item.operator) &&
      (match.mode !== "phrases" || item.operator === "contains") &&
      typeof item.text === "string" && item.text.length <= ASSIGNMENT_MAX_TEXT && item.text.trim());
}

function assignmentTextMatcher(match) {
  if (!match || match.conditions === undefined) return () => true;
  if (!validAssignmentConditions(match)) return () => false;
  const checks = match.conditions.map(({ operator, text }) => {
    const phrase = text.trim().toLowerCase();
    if (operator === "starts") return value => value.startsWith(phrase);
    if (operator === "ends") return value => value.endsWith(phrase);
    if (operator === "word") {
      const literal = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const boundary = "[^\\p{L}\\p{M}\\p{N}_]";
      const word = new RegExp(`(?:^|${boundary})${literal}(?:$|${boundary})`, "u");
      return value => word.test(value);
    }
    return value => value.includes(phrase);
  });
  return tx => {
    const value = match.mode === "phrases" ? searchableTransactionText(tx) : String(tx.description || "").toLowerCase();
    return match.mode === "all" ? checks.every(check => check(value)) : checks.some(check => check(value));
  };
}

function resolveAssignmentRule(rule, ledger) {
  const { match, categoryIds } = rule;
  if (!validAssignmentConditions(match)) return null;
  if (match.accountId && !ledger.accounts.some(account => account.id === match.accountId)) return null;
  const matchTag = match.tagMode === "tag" && ledger.tags.find(tag => tag.id === match.tagId);
  if (match.tagMode === "tag" && !matchTag) return null;
  const categories = {};
  for (const type of ["expense", "income"]) {
    if (!categoryIds[type]) continue;
    const category = ledger.transactionCategories.find(item => item.id === categoryIds[type] && item.type === type);
    if (!category) return null;
    categories[type] = category;
  }
  const tags = rule.tagIds.map(id => ledger.tags.find(tag => tag.id === id));
  if (tags.some(tag => !tag)) return null;
  return { rule, categories, tags, query: match.query.trim().toLowerCase(), matchesText: assignmentTextMatcher(match),
    tagFilter: matchTag ? "tag:" + matchTag.name : match.tagMode };
}

function activeAssignmentRules(ledger) {
  return (ledger.assignmentRules || []).filter(rule => rule.enabled)
    .map(rule => resolveAssignmentRule(rule, ledger)).filter(Boolean);
}

function transactionAssignments(tx, rules) {
  const categories = new Map();
  const tags = new Map();
  const names = [];
  for (const { rule, categories: assigned, tags: added, query, matchesText, tagFilter } of rules) {
    const { match } = rule;
    const category = assigned[tx.type];
    if ((!category && !added.length) || !matchesTransactionSearch(tx, query, match.type, match.accountId, tagFilter) || !matchesText(tx)) continue;
    if (category) categories.set(category.id, category);
    for (const tag of added) tags.set(tag.id, tag);
    names.push(rule.name);
  }
  return { category: categories.size === 1 ? categories.values().next().value : null, conflict: categories.size > 1, tags: [...tags.values()], names };
}

function newAssignmentRule(options = {}) {
  const tagName = ledgerView.tag.startsWith("tag:") ? ledgerView.tag.slice(4) : "";
  const tag = tagName && state.tags.find(item => item.name === tagName);
  return {
    id: "", name: "", enabled: true,
    match: { ...(ledgerView.ruleMatch || {}), query: ledgerView.query.trim(), type: ledgerView.type, accountId: ledgerView.account === "all" ? "" : ledgerView.account,
      tagMode: tagName ? "tag" : ledgerView.tag === "none" ? "none" : "all", tagId: tag?.id || "" },
    categoryIds: { expense: options.expense || "", income: options.income || "" },
    tagIds: [...new Set([...(options.addTagIds || []), ...(options.addTag ? [options.addTag] : [])])]
  };
}

function renderAssignmentCondition({ operator = "contains", text = "" } = {}) {
  return `<div class="assignment-condition" data-assignment-condition>
    <label class="field assignment-operator"><span class="field-label">Description</span>
      <select class="control" name="operator">${Object.entries(assignmentOperators).map(([value, label]) =>
        `<option value="${value}" ${value === operator ? "selected" : ""}>${label}</option>`).join("")}</select></label>
    <label class="field"><span class="sr-only">Phrase or condition text</span>
      <input class="control" name="phrase" maxlength="${ASSIGNMENT_MAX_TEXT}" placeholder="Merchant or description" value="${escapeHtml(text)}"></label>
    <button class="button ghost icon" type="button" data-assignment-action="remove-condition" aria-label="Remove phrase or condition">${actionIcon("x")}</button>
  </div>`;
}

function renderAssignmentRules() {
  const rules = state.assignmentRules || [];
  const draft = assignmentRuleDraft;
  const option = (value, label, selected) => `<option value="${escapeHtml(value)}" ${value === selected ? "selected" : ""}>${escapeHtml(label)}</option>`;
  const pick = (items, selected) => (selected && !items.some(item => item.id === selected) ? option(selected, "Unavailable · choose again", selected) : "") +
    items.map(item => option(item.id, item.name, selected)).join("");
  const draftTags = draft ? [...state.tags, ...draft.tagIds.filter(id => !state.tags.some(tag => tag.id === id))
    .map(id => ({ id, name: "Unavailable tag · remove to save" }))] : [];
  const advanced = draft?.match.mode === "all" || draft?.match.mode === "any";
  const conditions = draft?.match.conditions || [{ operator: "contains", text: draft?.match.query || "" }];
  return `<section id="assignmentRules" class="card stack compact-stack" aria-label="Transaction assignment rules" ${activeTransactionTool === "rules" ? "" : "hidden"}>
    ${draft ? `<form id="assignmentRuleForm" class="stack compact-stack">
      <label class="field"><span class="field-label">Rule name</span><input class="control" name="name" maxlength="80" required value="${escapeHtml(draft.name)}"></label>
      <div class="stack compact-stack assignment-text" data-assignment-text ${advanced ? 'data-advanced="true"' : ""}>
        <label class="statement-review-check"><input type="checkbox" name="advanced" ${advanced ? "checked" : ""}> Advanced matching</label>
        <label class="field" data-assignment-mode ${advanced ? "" : "hidden"}><span class="field-label">Match conditions</span>
          <select class="control" name="mode">${option("all", "All conditions", draft.match.mode || "all")}${option("any", "Any condition", draft.match.mode)}</select></label>
        <strong data-assignment-phrases-label ${advanced ? "hidden" : ""}>Match any of these phrases</strong>
        <div class="stack compact-stack" data-assignment-conditions>${conditions.map(renderAssignmentCondition).join("")}</div>
        <button class="button ghost small assignment-add" type="button" data-assignment-action="add-condition">${advanced ? "Add condition" : "Add phrase"}</button>
        ${draft.match.conditions && draft.match.query ? `<label class="field"><span class="field-label">Also match search text</span>
          <input class="control" name="query" maxlength="${ASSIGNMENT_MAX_TEXT}" value="${escapeHtml(draft.match.query)}"></label>` : ""}
      </div>
      <details class="format-help" ${draft.match.type !== "all" || draft.match.accountId || draft.match.tagMode !== "all" ? "open" : ""}>
        <summary>Match filters</summary><div class="workspace-filter-form">
        <label class="field"><span class="field-label">Type</span><select class="control" name="type">${[["all", "All types"], ["expense", "Expense"], ["income", "Income"], ["transfer", "Transfer"]].map(([value, label]) => option(value, label, draft.match.type)).join("")}</select></label>
        <label class="field"><span class="field-label">Account</span><select class="control" name="accountId">${option("", "All accounts", draft.match.accountId)}${pick(state.accounts, draft.match.accountId)}</select></label>
        <label class="field"><span class="field-label">Existing tag</span><select class="control" name="tagFilter">
          ${option("all", "Any tags", draft.match.tagMode)}${option("none", "No tags", draft.match.tagMode)}
          ${draft.match.tagMode === "tag" && !state.tags.some(tag => tag.id === draft.match.tagId)
            ? option("tag:" + draft.match.tagId, "Unavailable · choose again", "tag:" + draft.match.tagId) : ""}
          ${state.tags.map(tag => option("tag:" + tag.id, tag.name, "tag:" + draft.match.tagId)).join("")}</select></label>
      </div></details>
      <div class="workspace-filter-form assignment-categories">
        ${["expense", "income"].map(type => `<label class="field" data-assignment-category="${type}"><span class="field-label">${titleCase(type)} category</span>
          <select class="control" name="${type}">${option("", "Keep category", draft.categoryIds[type])}${pick(transactionCategories(type), draft.categoryIds[type])}</select></label>`).join("")}
      </div>
      ${draftTags.length ? `<details class="format-help"><summary data-assignment-tag-summary>Tags to add${draft.tagIds.length ? ` · ${draft.tagIds.length} selected` : ""}</summary>
        <div class="assignment-rule-tags">${draftTags.map(tag => `<label class="statement-review-check"><input type="checkbox" name="addTag" value="${escapeHtml(tag.id)}"
          ${draft.tagIds.includes(tag.id) ? "checked" : ""}> ${escapeHtml(tag.name)}</label>`).join("")}</div>
      </details>` : ""}
      <p id="assignmentRulePreview" class="muted" role="status"></p>
      <details class="format-help" data-assignment-preview><summary>Preview matches</summary><div data-assignment-samples></div></details>
      <p class="statement-error" role="alert" hidden></p>
      <div class="row-actions"><button class="button" type="submit">Save rule</button><button class="button ghost" type="button" data-assignment-action="cancel">Cancel</button></div>
    </form>` : `<div class="row-actions"><button class="button ghost" type="button" data-assignment-action="new">New rule from filters</button></div>
      ${rules.length ? `<ul class="assignment-rule-list">${rules.map(rule => {
        const resolved = resolveAssignmentRule(rule, state);
        const phrases = rule.match.conditions?.map(({ operator, text }) =>
          rule.match.mode === "phrases" ? `“${text}”` : `${assignmentOperators[operator]} “${text}”`);
        const conditions = [phrases?.join(rule.match.mode === "all" ? " and " : " or "), rule.match.query && `“${rule.match.query}”`, rule.match.type !== "all" && titleCase(rule.match.type),
          findAccount(rule.match.accountId)?.name, rule.match.tagMode === "none" ? "No tags" : state.tags.find(tag => tag.id === rule.match.tagId)?.name].filter(Boolean);
        const assignments = resolved ? [...Object.values(resolved.categories).map(category => category.name), ...resolved.tags.map(tag => tag.name)] : [];
        return `<li><div><strong>${escapeHtml(rule.name)}</strong> ${!rule.enabled ? '<small class="muted">Paused</small>' : ""}
          <p class="muted">${resolved ? escapeHtml(conditions.join(" · ") + " → " + assignments.join(", ")) : "Update a missing account, category or tag."}</p></div>
          <div class="row-actions"><button class="button ghost small" type="button" data-assignment-action="matches" value="${escapeHtml(rule.id)}" ${resolved ? "" : "disabled"}>Review matches</button>
            <button class="button ghost small" type="button" data-assignment-action="edit" value="${escapeHtml(rule.id)}">Edit</button>
            <button class="button ghost small" type="button" data-assignment-action="toggle" value="${escapeHtml(rule.id)}">${rule.enabled ? "Pause" : "Resume"}</button>
            <button class="button ghost small icon" type="button" data-assignment-action="delete" value="${escapeHtml(rule.id)}" aria-label="Delete ${escapeHtml(rule.name)}">${actionIcon("trash")}</button></div>
        </li>`;
      }).join("")}</ul>` : '<p class="muted">Save a transaction search and its category or tags for future imports.</p>'}`}
  </section>`;
}

function bindAssignmentRules() {
  const panel = document.querySelector("#assignmentRules");
  if (!panel) return;
  const form = panel.querySelector("#assignmentRuleForm");
  const conditionRows = () => Array.from(form.querySelectorAll("[data-assignment-condition]"));
  const read = () => {
    const values = new FormData(form);
    const tag = values.get("tagFilter");
    const advanced = values.has("advanced");
    const conditions = conditionRows().map(row => ({
      operator: advanced ? row.querySelector('[name="operator"]').value : "contains",
      text: row.querySelector('[name="phrase"]').value.trim()
    }));
    const extraQuery = String(values.get("query") || "").trim();
    const useConditions = advanced || conditions.length > 1 || Boolean(extraQuery && conditions[0].text);
    return {
      id: assignmentRuleDraft.id, name: String(values.get("name")).trim(), enabled: assignmentRuleDraft.enabled,
      match: { query: useConditions ? extraQuery : extraQuery || conditions[0].text, type: values.get("type"), accountId: values.get("accountId"),
        tagMode: tag.startsWith("tag:") ? "tag" : tag, tagId: tag.startsWith("tag:") ? tag.slice(4) : "",
        ...(useConditions ? { mode: advanced ? values.get("mode") : "phrases", conditions } : {}) },
      categoryIds: { expense: values.get("expense") || "", income: values.get("income") || "" }, tagIds: values.getAll("addTag")
    };
  };
  const refreshPreview = () => {
    const advanced = form.elements.advanced.checked;
    form.querySelector("[data-assignment-text]").dataset.advanced = String(advanced);
    form.querySelector("[data-assignment-mode]").hidden = !advanced;
    form.querySelector("[data-assignment-phrases-label]").hidden = advanced;
    const rowCount = conditionRows().length;
    const add = form.querySelector('[data-assignment-action="add-condition"]');
    add.textContent = advanced ? "Add condition" : "Add phrase";
    add.disabled = rowCount === ASSIGNMENT_MAX_CONDITIONS;
    for (const button of form.querySelectorAll('[data-assignment-action="remove-condition"]')) button.hidden = rowCount === 1;

    for (const label of form.querySelectorAll("[data-assignment-category]")) {
      label.hidden = form.elements.type.value !== "all" && form.elements.type.value !== label.dataset.assignmentCategory;
      label.querySelector("select").disabled = label.hidden;
    }
    const { match, tagIds } = read();
    const summary = form.querySelector("[data-assignment-tag-summary]");
    if (summary) summary.textContent = tagIds.length ? `Tags to add · ${tagIds.length} selected` : "Tags to add";
    const tag = match.tagMode === "tag" ? "tag:" + state.tags.find(item => item.id === match.tagId)?.name : match.tagMode;
    const preview = form.querySelector("#assignmentRulePreview");
    const samples = form.querySelector("[data-assignment-samples]");
    if (!validAssignmentConditions(match) || !hasAssignmentCriteria(match)) {
      preview.textContent = !validAssignmentConditions(match) ? "Enter text in each phrase or condition." :
        "Add a phrase or choose a type, account, or existing tag.";
      samples.replaceChildren();
      return;
    }
    const matches = filterLedgerTransactions(state.transactions, "", { scope: "all", query: match.query, type: match.type,
      account: match.accountId || "all", tag, ruleMatch: match });
    preview.textContent = `${matches.length} existing ${matches.length === 1 ? "match" : "matches"} in all history. Saved rules apply to future imports.`;
    if (!form.querySelector("[data-assignment-preview]").open) return;
    samples.innerHTML = matches.length ? `<ul>${matches.slice(0, 5).map(tx =>
      `<li>${escapeHtml(tx.description || tx.category)} <span class="muted">· ${escapeHtml(tx.date)}</span></li>`).join("")}</ul>` :
      '<p class="muted">No existing transactions match.</p>';
  };
  const save = (rules, message) => saveLedgerUpdate({ ...state, assignmentRules: rules }, () => {
    if (pendingStatementImport) pendingStatementImport.reviewed = false;
    assignmentRuleDraft = null;
    render();
    document.querySelector('[data-assignment-action="new"]')?.focus();
    showToast(message);
  }, () => showToast("The rule could not be saved. Try again."));
  if (form) {
    refreshPreview();
    form.addEventListener("input", refreshPreview);
    form.querySelector("[data-assignment-preview]").addEventListener("toggle", refreshPreview);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const rule = read();
      const alert = form.querySelector("[role=alert]");
      const error = !rule.name ? "Enter a rule name." :
        rule.match.query.length > ASSIGNMENT_MAX_TEXT || !validAssignmentConditions(rule.match) ?
          "Enter text in every phrase or condition, up to 240 characters each." :
        !hasAssignmentCriteria(rule.match) ? "Set at least one match condition." :
        !(rule.categoryIds.expense || rule.categoryIds.income || rule.tagIds.length) ? "Choose a category or at least one tag to add." :
        !resolveAssignmentRule(rule, state) ? "Choose an available account, category and tags." : "";
      if (error) { alert.textContent = error; alert.hidden = false; return; }
      const rules = state.assignmentRules || [];
      rule.id ||= uid("rule");
      const next = assignmentRuleDraft.id ? rules.map(item => item.id === rule.id ? rule : item) : [...rules, rule];
      void save(next, "Rule saved.");
    });
  }
  panel.addEventListener("click", event => {
    const button = event.target.closest("[data-assignment-action]");
    if (!button || vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
    const { assignmentAction: action } = button.dataset;
    if (action === "add-condition" && conditionRows().length < ASSIGNMENT_MAX_CONDITIONS) {
      form.querySelector("[data-assignment-conditions]").insertAdjacentHTML("beforeend", renderAssignmentCondition());
      refreshPreview();
      conditionRows().at(-1).querySelector('[name="phrase"]').focus();
    }
    if (action === "remove-condition" && conditionRows().length > 1) {
      const row = button.closest("[data-assignment-condition]");
      const next = row.nextElementSibling || row.previousElementSibling;
      row.remove();
      refreshPreview();
      next.querySelector('[name="phrase"]').focus();
    }
    if (action === "add-condition" || action === "remove-condition") return;
    const rules = state.assignmentRules || [];
    const rule = rules.find(item => item.id === button.value);
    if (action === "new" || action === "edit" && rule) return editAssignmentRule(rule || newAssignmentRule());
    if (action === "cancel") {
      assignmentRuleDraft = null;
      render();
      document.querySelector('[data-assignment-action="new"]')?.focus();
    }
    if (!rule) return;
    if (action === "toggle") void save(rules.map(item => item.id === rule.id ? { ...rule, enabled: !rule.enabled } : item), rule.enabled ? "Rule paused." : "Rule enabled.");
    if (action === "delete" && confirmDestructiveAction("Delete rule?", "Future imports will stop using this rule.")) {
      void save(rules.filter(item => item.id !== rule.id), "Rule deleted.");
    }
    if (action === "matches") {
      const resolved = resolveAssignmentRule(rule, state);
      if (!resolved) return;
      ledgerView = { ...defaultLedgerView, scope: "all", query: rule.match.query, type: rule.match.type,
        ruleMatch: rule.match.conditions ? rule.match : null, ruleName: rule.name,
        account: rule.match.accountId || "all", tag: resolved.tagFilter };
      ledgerBulk = { key: ledgerBulkKey(), selected: new Set(), options: { ...rule.categoryIds, addTagIds: rule.tagIds }, preview: null, error: "" };
      activeTransactionTool = "";
      render();
      const heading = document.querySelector("#ledgerHeading");
      heading.focus();
      heading.scrollIntoView({ block: "start" });
    }
  });
}

function editAssignmentRule(rule) {
  assignmentRuleDraft = rule;
  activeTransactionTool = "rules";
  render();
  const name = document.querySelector("#assignmentRuleForm input[name=name]");
  name?.focus();
}

function ledgerBulkKey() {
  return JSON.stringify([ledgerView.scope, ledgerView.scope === "month" ? state.settings.selectedMonth : "",
    ledgerView.query.trim().toLowerCase(), ledgerView.type, ledgerView.account, ledgerView.tag, ledgerView.ruleMatch]);
}

function ledgerTransferFields(tx) {
  return { type: tx.type, accountId: tx.accountId, toAccountId: tx.toAccountId || "", category: tx.category };
}

function buildLedgerBulkPlan(ledger, view, selected, options) {
  const categoryByType = new Map();
  for (const type of ["income", "expense"]) {
    if (options.transferAccountId || !options[type]) continue;
    const category = ledger.transactionCategories.find(item => item.id === options[type] && item.type === type);
    if (!category) return { error: "A category changed. Choose it again." };
    categoryByType.set(type, category);
  }
  const addedIds = new Set([...(options.addTagIds || []), ...(options.addTag ? [options.addTag] : [])]);
  const added = ledger.tags.filter(tag => addedIds.has(tag.id));
  const removed = ledger.tags.find(tag => tag.id === options.removeTag);
  if (added.length !== addedIds.size || options.removeTag && !removed) return { error: "A tag changed. Choose it again." };
  if (removed && addedIds.has(removed.id)) return { error: "Choose different tags to add and remove." };
  const rows = filterLedgerTransactions(ledger.transactions, ledger.settings.selectedMonth, view);
  const ids = new Set(selected);
  const matched = rows.filter(tx => ids.has(tx.id));
  if (!matched.length || matched.length !== ids.size) return { error: "The selected entries changed. Select matching entries again." };
  const accounts = new Map(ledger.accounts.map(account => [account.id, account]));
  const other = accounts.get(options.transferAccountId);
  if (options.transferAccountId && !other) return { error: "Choose an available account for the transfers." };
  const changes = [];
  for (const tx of matched) {
    let transfer = null;
    if (other && ["expense", "income"].includes(tx.type)) {
      const source = accounts.get(tx.accountId);
      const currency = tx.currency || ledger.settings.currency;
      if (!source || source.id === other.id || (source.currency || ledger.settings.currency) !== currency ||
          (other.currency || ledger.settings.currency) !== currency) {
        return { error: "Choose a different account in the same currency for every selected expense or income." };
      }
      transfer = { before: ledgerTransferFields(tx), after: { type: "transfer", category: "Transfer",
        accountId: tx.type === "expense" ? source.id : other.id,
        toAccountId: tx.type === "expense" ? other.id : source.id } };
    }
    const category = categoryByType.get(tx.type);
    const previous = category && category.name !== tx.category ?
      ledger.transactionCategories.find(item => item.type === tx.type && sameMetadataName(item.name, tx.category)) : null;
    const categoryEdit = category && category.name !== tx.category ? {
      before: { id: previous?.id || "", name: tx.category }, after: { id: category.id, name: category.name }
    } : null;
    const tags = [];
    for (const tag of added) if (!(tx.tags || []).includes(tag.name)) tags.push({ id: tag.id, name: tag.name, after: true });
    if (removed && (tx.tags || []).includes(removed.name)) tags.push({ id: removed.id, name: removed.name, after: false });
    if (transfer || categoryEdit || tags.length) changes.push({ id: tx.id, type: tx.type, category: categoryEdit, tags,
      ...(transfer ? { transfer } : {}) });
  }
  return changes.length ? { changes } : { error: "No selected entries need these changes." };
}

function applyLedgerBulkChanges(ledger, changes, undo = false) {
  const byId = new Map(changes.map(change => [change.id, change]));
  const categoryNames = new Map(ledger.transactionCategories.map(item => [item.id, item.name]));
  const tagNames = new Map(ledger.tags.map(item => [item.id, item.name]));
  const accountIds = new Set(ledger.accounts.map(account => account.id));
  let count = 0;
  const transactions = ledger.transactions.map(tx => {
    const change = byId.get(tx.id);
    if (!change) return tx;
    const updated = { ...tx };
    const transfer = change.transfer;
    if (transfer) {
      const expected = undo ? transfer.after : transfer.before;
      const replacement = undo ? transfer.before : transfer.after;
      if (stableStatementStringify(ledgerTransferFields(tx)) === stableStatementStringify(expected) &&
          accountIds.has(replacement.accountId) && (!replacement.toAccountId || accountIds.has(replacement.toAccountId))) {
        Object.assign(updated, replacement);
      }
    }
    const edit = change.category;
    if (edit && tx.type === change.type) {
      const after = categoryNames.get(edit.after.id);
      const before = categoryNames.get(edit.before.id) || edit.before.name;
      if (after && (!undo || tx.category === after)) updated.category = undo ? before : after;
    }
    const tags = new Set(tx.tags || []);
    let tagsChanged = false;
    for (const edit of change.tags) {
      const tag = tagNames.get(edit.id);
      if (!tag || undo && tags.has(tag) !== edit.after) continue;
      const add = undo ? !edit.after : edit.after;
      if (tags.has(tag) === add) continue;
      if (add) tags.add(tag);
      else tags.delete(tag);
      tagsChanged = true;
    }
    if (tagsChanged) updated.tags = [...tags];
    if (tagsChanged || updated.category !== tx.category || updated.type !== tx.type) {
      count += 1;
      return updated;
    }
    return tx;
  });
  return { next: { ...ledger, transactions }, count };
}

function tagPickerOptions(selected, placeholder = "None") {
  return `<option value="">${placeholder}</option>${state.tags.map(tag =>
    `<option value="${escapeHtml(tag.id)}" ${tag.id === selected ? "selected" : ""}>${escapeHtml(tag.name)}</option>`).join("")}`;
}

function renderLedgerBulkPanel(result) {
  const undo = lastLedgerBulk ? '<button class="button ghost small" type="button" id="undoLedgerBulk">Undo last bulk edit</button>' : "";
  if (!ledgerBulk) return result.count || undo ? `<div class="row-actions ledger-bulk-actions">
    ${result.count ? '<button class="button ghost small" type="button" id="startLedgerBulk">Bulk edit</button>' : ""}${undo}</div>` : "";
  if (ledgerBulk.transferMerge) return renderManualTransferMerge();
  const { selected, options, preview, error } = ledgerBulk;
  const option = (item, current) => `<option value="${escapeHtml(item.id)}" ${current === item.id ? "selected" : ""}>${escapeHtml(item.name)}</option>`;
  const previewRows = preview && new Map(state.transactions.map(tx => [tx.id, tx]));
  return `<section class="ledger-bulk-editor stack compact-stack" aria-label="Bulk edit transactions">
    <div class="row-actions ledger-bulk-actions">
      <strong id="ledgerBulkCount" role="status">${selected.size} selected</strong>
      <button class="button ghost small" type="button" id="selectShownBulk" ${result.rows.length ? "" : "disabled"}>Select shown</button>
      <button class="button ghost small" type="button" id="clearLedgerBulk" ${selected.size ? "" : "disabled"}>Clear selection</button>
      <button class="button ghost small" type="button" id="cancelLedgerBulk">Close bulk edit</button>${undo}
    </div>
    <form id="ledgerBulkForm" class="workspace-filter-form">
      <label class="field"><span class="field-label">Convert to transfer</span><select data-picker="Search accounts" class="control" name="transferAccountId">
        <option value="">Keep transaction types</option>${state.accounts.map(account => option(account, options.transferAccountId)).join("")}</select></label>
      ${options.transferAccountId ? '<p class="muted">This account receives expenses and sends income.</p>' : ["expense", "income"].map(type => `<label class="field"><span class="field-label">${titleCase(type)} category</span>
        <select data-picker="Search categories" class="control" name="${type}"><option value="">Keep category</option>${transactionCategories(type).map(item => option(item, options[type])).join("")}</select></label>`).join("")}
      ${[["addTag", "Add tag"], ["removeTag", "Remove tag"]].map(([name, label]) => `<label class="field"><span class="field-label">${label}</span>
        <select data-picker="Search tags" ${name === "addTag" ? "data-create-tag" : ""} class="control" name="${name}">${tagPickerOptions(options[name])}</select></label>`).join("")}
      <button class="button ghost" type="submit" ${selected.size ? "" : "disabled"}>Preview changes</button>
      ${!options.transferAccountId && !options.removeTag && (options.expense || options.income || options.addTag || options.addTagIds?.length)
        ? '<button class="button ghost" id="saveAssignmentFromBulk" type="button">Save as rule</button>' : ""}
    </form>
    ${options.addTagIds?.length ? `<p class="muted">Rule tags · ${escapeHtml(state.tags.filter(tag => options.addTagIds.includes(tag.id)).map(tag => tag.name).join(", "))}</p>` : ""}
    ${error ? `<p class="statement-error" role="alert">${escapeHtml(error)}</p>` : ""}
    ${preview ? `<div class="stack compact-stack">
      <details class="format-help ledger-bulk-preview" open><summary>${preview.length} ${preview.length === 1 ? "entry" : "entries"} will change</summary>
        <ul>${preview.map(change => `<li><strong>${escapeHtml(previewRows.get(change.id)?.description || "Transaction")}</strong>
          ${change.transfer ? `<span>Transfer · ${escapeHtml(findAccount(change.transfer.after.accountId)?.name)} → ${escapeHtml(findAccount(change.transfer.after.toAccountId)?.name)}</span>` : ""}
          ${change.category ? `<span>${escapeHtml(change.category.before.name)} → ${escapeHtml(change.category.after.name)}</span>` : ""}
          ${change.tags.map(tag => `<span>${tag.after ? "Add" : "Remove"} ${escapeHtml(tag.name)}</span>`).join("")}</li>`).join("")}</ul>
      </details>
      <div class="row-actions ledger-bulk-actions"><button class="button" id="applyLedgerBulk" type="button">Apply changes</button></div>
    </div>` : ""}
  </section>`;
}

function renderManualTransferMerge() {
  const ids = [...ledgerBulk.selected];
  const selected = ids.map(id => state.transactions.find(tx => tx.id === id)).filter(Boolean);
  const match = manualTransferCleanupMatch(state, ids, ledgerBulk.keepId);
  const reviewingSuggestion = ledgerBulk.suggestionKey && ledgerBulk.suggestionKey === transferPairKey(ids);
  return `<section class="ledger-bulk-editor ledger-transfer-merge stack compact-stack" aria-label="Merge ledger entries as a transfer">
    <div class="row-actions ledger-bulk-actions">
      <strong role="status">${ids.length} of 2 selected</strong>
      <button class="button ghost small" type="button" id="clearLedgerBulk" ${ids.length ? "" : "disabled"}>Clear selection</button>
      <button class="button ghost small" type="button" id="cancelLedgerBulk">Cancel merge</button>
    </div>
    ${ids.length < 2 ? '<p class="muted">Select two entries for the same transfer. You can change filters between selections.</p>' : ""}
    ${match ? `<p><strong>${escapeHtml(match.from.name)} → ${escapeHtml(match.to.name)} · ${formatMoney(match.merged.amount)}</strong></p>` : ""}
    ${selected.length ? `<div class="stack compact-stack">
      ${match ? '<p id="transferKeepLabel">Keep the date and description from</p>' : ""}
      <div role="${match ? "radiogroup" : "group"}" ${match ? 'aria-labelledby="transferKeepLabel"' : 'aria-label="Selected entries"'}>
        ${selected.map(tx => {
          const account = escapeHtml(findAccount(tx.accountId)?.name || "Account");
          const to = tx.type === "transfer" ? ` → ${escapeHtml(findAccount(tx.toAccountId)?.name || "Account")}` : "";
          const details = `${formatDate(tx.date)} · ${account}${to} · ${formatMoney(tx.amount)}`;
          const label = `<span class="transfer-merge-entry"><strong>${escapeHtml(tx.description)}</strong><br><small class="muted">${details}</small></span>`;
          return match ? `<label class="statement-review-check"><input type="radio" name="transferKeep" value="${escapeHtml(tx.id)}" ${match.merged.id === tx.id ? "checked" : ""}>${label}</label>` :
            `<p>${label}</p>`;
        }).join("")}
      </div>
    </div>` : ""}
    ${ids.length === 2 && !match ? '<p class="statement-error" role="alert">Choose entries with the same amount and currency that identify one sending account and one receiving account.</p>' : ""}
    ${match?.conflictingReferences ? '<p class="statement-warning">The statement references differ. Confirm that both entries describe the same transfer.</p>' : ""}
    ${ledgerBulk.error ? `<p class="statement-error" role="alert">${escapeHtml(ledgerBulk.error)}</p>` : ""}
    ${match || reviewingSuggestion ? `<div class="row-actions ledger-bulk-actions">
      ${reviewingSuggestion ? '<button class="button ghost" id="rejectReviewedTransfer" type="button">Reject suggestion</button>' : ""}
      ${match ? `<button class="button" id="applyManualTransferMerge" type="button" value="${escapeHtml(match.merged.id)}">Merge as one transfer</button>` : ""}
    </div>` : ""}
  </section>`;
}

function renderImports() {
  const browser = Boolean(window.ManimanBrowserPdf);
  const tabs = `<div class="transaction-tools statement-tabs" role="group" aria-label="Statements">
    ${[["import", "Import"], ["history", "History"]].map(([key, label]) =>
      `<button class="transaction-tool" type="button" data-statement-tab="${key}" aria-controls="statementPanel" aria-pressed="${statementTab === key}">${label}</button>`).join("")}
  </div>`;
  const heading = `${pageHeader("Statements", "Import, review and manage bank statements.", "")}${tabs}`;
  if (statementTab === "history") return `${heading}
    <section id="statementPanel" class="stack section-gap-small" aria-label="Statement history">
      ${pendingStatementImport ? `<div class="workspace-review-banner"><strong>Statement ready for review</strong>
        <button class="button" type="button" data-continue-statement>Continue review</button></div>` : ""}
      ${renderStatementImportHistory()}
      <dialog id="statementRemovalDialog" class="statement-removal-dialog" aria-labelledby="statementRemovalTitle"></dialog>
    </section>`;
  if (pendingStatementImport) return `${heading}<section id="statementPanel" class="section-gap-small" aria-label="Statement review">${renderStatementImportPreview()}</section>`;
  return `${heading}
    <section id="statementPanel" class="stack section-gap-small" aria-label="Import statements">
      ${renderPdfConversion()}
      <article class="card">
        <div class="card-header"><h2 class="card-title">Import statement JSON</h2></div>
        <p class="muted">${browser ? "Review the transactions and account mappings before saving." : "Convert a PDF with the local converter and choose its statement JSON to review before saving."}</p>
        <label class="button ghost file-button" for="statementJsonFile">Choose statement JSON</label>
        <input id="statementJsonFile" class="sr-only" type="file" accept=".json,application/json">
      </article>
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Import CSV, text or transaction JSON</h2>
          <span class="chip">Local processing</span>
        </div>
        <div class="form-grid">
          <label class="field span-4">
            <span class="field-label">Default account</span>
            <select id="bulkAccount" class="control">
              ${accountOptions()}
            </select>
          </label>
          <label class="field span-4">
            <span class="field-label">Statement balance</span>
            <select id="bulkBalanceMode" class="control">
              <option value="checkpoint">Use latest balance as checkpoint</option>
              <option value="transactions">Only import transactions</option>
            </select>
          </label>
          <div class="import-dropzone span-12">
            <strong>Choose a transaction file</strong>
            <p class="muted">These entries import directly using the default account.</p>
            <label class="button file-button" for="bulkFile">Choose JSON, CSV or text file</label>
            <input id="bulkFile" class="sr-only" type="file" accept=".txt,.csv,.json,text/plain,text/csv,application/json">
          </div>
          <details class="span-12 format-help"><summary>Paste entries or see supported formats</summary>
            <label class="field"><span class="field-label">Paste entries</span><textarea id="bulkText" class="control" placeholder="Quick text, CSV, bank CSV or JSON"></textarea></label>
            <button id="bulkTextBtn" class="button" type="button">Import pasted entries</button>
            ${renderBulkImportExamples()}
          </details>
        </div>
      </article>

    </section>`;
}

function renderPdfConversion() {
  const browser = window.ManimanBrowserPdf;
  if (!browser && (window.MANIMAN_CONFIG?.statementConversion !== true || !cloud.user)) return "";
  return `<article class="card">
    <h2 class="card-title">${browser ? "Import a bank statement PDF" : "Convert a bank statement PDF"}</h2>
    <p class="muted">${browser ? "Maniman reads your selectable-text PDF on this device." : "Maniman temporarily reads the PDF on its server."} Review the extracted transactions before saving them to your encrypted vault.</p>
    <form id="pdfConversionForm" class="form-grid">
      <label class="field span-4"><span class="field-label">Bank and statement type</span>
        <select id="pdfConversionProfile" class="control" required ${browser ? "" : "disabled"}>
          <option value="">${browser ? "Choose a bank and statement type" : "Loading supported statements…"}</option>
          ${browser ? browser.profiles.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join("") : ""}
        </select>
      </label>
      <label class="field span-4"><span class="field-label">Statement PDF</span>
        <input id="pdfConversionFile" class="control" type="file" accept=".pdf,application/pdf" required>
      </label>
      <label class="field span-4"><span class="field-label">PDF password (optional)</span>
        <input id="pdfConversionPassword" class="control" type="password" autocomplete="off" maxlength="256">
      </label>
      <div class="span-12 row-actions">
        <button id="pdfConversionSubmit" class="button" type="submit" ${browser && !pendingPdfConversion ? "" : "disabled"}>${browser ? "Review PDF" : "Convert PDF"}</button>
        <button id="pdfConversionCancel" class="button ghost" type="button" ${pendingPdfConversion ? "" : "hidden"}>Cancel conversion</button>
      </div>
      <p id="pdfConversionStatus" class="muted span-12" role="status">${pendingPdfConversion ? "Converting statement…" : ""}</p>
    </form>
  </article>`;
}

function renderStatementCoverage(month) {
  const sections = confirmedReportCoverage(state, calendarMonthBounds(month));
  const byAccount = new Map();
  sections.forEach((section) => {
    if (!byAccount.has(section.accountId)) byAccount.set(section.accountId, []);
    byAccount.get(section.accountId).push(section);
  });
  const rows = [...byAccount].map(([id, periods]) => `<div class="statement-batch"><div><strong>${escapeHtml(findAccount(id)?.name || "Account")}</strong><p class="muted">${periods.map((period) => `${escapeHtml(period.start)} – ${escapeHtml(period.end)}`).join("<br>")}</p></div></div>`).join("");
  return `<article class="card workspace-coverage"><div class="card-header"><h2 class="card-title">Statement coverage</h2><button class="button ghost small" data-jump-view="imports" data-statement-destination="history" type="button">Manage</button></div>${rows || emptyState("No confirmed statement coverage for this month.")}<p class="muted">Confirmed statement periods only. Recorded activity alone does not prove complete coverage.</p></article>`;
}

function confirmedReportCoverage(ledger, { start, end, accountId }) {
  if (!start || !end) return [];
  return (ledger.importBatches || []).filter(batch => batch.kind === "statement").flatMap(batch =>
    (batch.statements || []).filter(section => (!accountId || section.accountId === accountId)
      && section.period?.status === "user_confirmed" && section.period.start <= end && section.period.end >= start)
      .map(section => ({ accountId: section.accountId, batchId: batch.id, statementId: section.statementId,
        start: section.period.start, end: section.period.end })));
}

function ledgerSortHeader(field, title, view) {
  const active = view?.sort === field;
  const ascending = view?.direction === "asc";
  const sortState = active ? ` aria-sort="${ascending ? "ascending" : "descending"}"` : "";
  return `<th scope="col" role="columnheader"${sortState}>${view ? `<span class="ledger-sort-label">${title}</span><button class="ledger-sort-button" type="button" data-ledger-sort="${field}"
    aria-label="Sort by ${title.toLowerCase()} ${active && !ascending ? "ascending" : "descending"}">${title}
    ${active ? actionIcon(ascending ? "chevron-up" : "chevron-down") : ""}</button>` : title}</th>`;
}

function renderLedgerTable(txs, accountContextId = "", ledgerSort = null, selection = null) {
  if (!txs.length) return emptyState("No matching transactions. Add one or import a statement to begin.");
  return `<table class="ledger-table" role="table"><caption class="sr-only">Recorded transactions</caption><thead role="rowgroup"><tr role="row">${selection ? '<th scope="col" role="columnheader">Select</th>' : ""}${ledgerSortHeader("date", "Date", ledgerSort)}<th scope="col" role="columnheader">Transaction</th><th scope="col" role="columnheader">Account</th>${ledgerSortHeader("amount", "Amount", ledgerSort)}<th scope="col" role="columnheader">Actions</th></tr></thead><tbody role="rowgroup">${txs.map((tx) => {
    const from = findAccount(tx.accountId);
    const to = findAccount(tx.toAccountId);
    const display = transactionAmountDisplay(tx, accountContextId);
    const checkbox = selection ? `<td role="cell" data-label="Select"><label class="ledger-select-row">
      <input type="checkbox" data-bulk-row="${escapeHtml(tx.id)}" ${selection.has(tx.id) ? "checked" : ""} aria-label="Select ${escapeHtml(tx.description)}">
      <span aria-hidden="true">Select entry</span></label></td>` : "";
    return `<tr role="row">${checkbox}<td role="cell" data-label="Date">${formatDate(tx.date)}</td><td role="cell" data-label="Transaction"><p class="transaction-title">${escapeHtml(tx.description)}</p><div class="transaction-meta"><span>${escapeHtml(tx.type === "transfer" ? display.label || "Transfer" : tx.category)}</span>${(tx.tags || []).map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}${tx.note ? `<span>${escapeHtml(tx.note)}</span>` : ""}</div></td><td role="cell" data-label="Account">${escapeHtml(from?.name || "Account")}${tx.type === "transfer" ? ` → ${escapeHtml(to?.name || "Account")}` : ""}</td><td role="cell" data-label="Amount"><span class="amount ${display.amountClass}">${display.sign}${formatMoney(tx.amount)}</span></td><td role="cell" data-label="Actions"><div class="row-actions"><button class="button ghost small icon" type="button" data-edit-transaction="${escapeHtml(tx.id)}" aria-label="Edit ${escapeHtml(tx.description)}" title="Edit ${escapeHtml(tx.description)}">${actionIcon("pencil")}</button><button class="button ghost small icon is-danger" type="button" data-delete-transaction="${escapeHtml(tx.id)}" aria-label="Delete ${escapeHtml(tx.description)}" title="Delete ${escapeHtml(tx.description)}">${actionIcon("trash")}</button></div></td></tr>`;
  }).join("")}</tbody></table>`;
}

function renderBulkImportExamples() {
  return `
    <details class="format-help span-12">
      <summary>
        <span>Supported formats</span>
        <span class="format-pills">
          <span class="chip">Text</span>
          <span class="chip">CSV</span>
          <span class="chip">Bank CSV</span>
          <span class="chip">JSON</span>
        </span>
      </summary>
      <div class="format-grid">
        <section class="format-example">
          <h3>Quick text</h3>
          <pre><code>coffee 120 cash yesterday
salary 85000 HDFC Savings 2026-06-01
transfer 5000 HDFC Savings to Cash 2026-06-03</code></pre>
        </section>
        <section class="format-example">
          <h3>Standard CSV</h3>
          <pre><code>date,description,amount,type,account,category,tags
2026-06-01,Salary,85000,income,HDFC Savings,Salary,
2026-06-02,Coffee,-120,expense,HDFC Savings,Food,food</code></pre>
        </section>
        <section class="format-example">
          <h3>Bank CSV</h3>
          <pre><code>Txn Date,Narration,Debit,Credit,Balance
09/06/2026,UPI COFFEE SHOP,120,,49880
10/06/2026,SALARY CREDIT,,85000,134880</code></pre>
        </section>
        <section class="format-example">
          <h3>JSON</h3>
          <pre><code>{
  "transactions": [
    {
      "date": "2026-06-01",
      "description": "Salary",
      "amount": 85000,
      "type": "income",
      "account": "HDFC Savings"
    }
  ]
}</code></pre>
        </section>
      </div>
    </details>
  `;
}

function renderBudgets() {
  const month = state.settings.selectedMonth;
  const rows = transactionCategories("expense").map((category) => {
    const existing = state.budgets.find((budget) => budget.category === category.name);
    const spent = monthlyCategorySpend(month, category.name);
    const limit = existing?.limit || 0;
    const progress = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
    const statusClass = limit > 0 && spent > limit ? "red" : progress > 75 ? "amber" : "green";

    return `
      <div class="budget-row">
        <div>
          <p class="row-title">
            <span class="wallet-swatch" style="--swatch:${category.color}"></span>
            ${escapeHtml(category.name)}
          </p>
          <div class="row-meta"><span>${formatMoney(spent)} spent</span></div>
        </div>
        <div class="progress">
          <div class="progress-track">
            <div class="progress-fill" style="--progress:${progress}%; --progress-color:${category.color}"></div>
          </div>
          <div class="progress-label">
            <span>${progress}% used</span>
            <span>${limit ? formatMoney(limit) : "No limit"}</span>
          </div>
        </div>
        <label class="field">
          <span class="field-label">Monthly limit</span>
          <input class="control budget-limit" data-category="${escapeHtml(category.name)}" type="number" min="0" step="0.01" value="${limit || ""}">
        </label>
        <span class="chip ${statusClass}">${budgetStatus(spent, limit)}</span>
      </div>
    `;
  }).join("");

  return `
    ${pageHeader("Budgets", monthLabel(month), "")}
    <article class="card">
      <div class="card-header">
        <h2 class="card-title">Monthly category limits</h2>
        <button id="saveBudgetsBtn" class="button icon" type="button" aria-label="Save budget limits" title="Save budget limits">${actionIcon("save")}</button>
      </div>
      <div class="budget-list">${rows}</div>
    </article>
  `;
}

function renderAccountFields() {
  return `<label class="field span-6">
      <span class="field-label">Name</span>
      <input id="accountName" class="control" type="text" placeholder="HDFC Savings" required>
    </label>
    <label class="field span-6">
      <span class="field-label">Account type</span>
      <select data-picker="Search account types" id="accountCategory" class="control" required>
        ${accountCategoryOptions()}
      </select>
    </label>
    <label id="accountNumberField" class="field span-6" hidden>
      <span class="field-label">Bank account number (optional)</span>
      <input id="accountNumber" class="control" type="password" inputmode="numeric" autocomplete="off" maxlength="34">
    </label>
    <label class="field span-6">
      <span class="field-label" id="accountOpeningLabel">Opening balance (optional)</span>
      <input id="accountOpening" class="control" type="number" step="0.01" aria-describedby="openingBalanceHelp">
      <small id="openingBalanceHelp" class="muted">Leave blank if you don’t know the balance.</small>
    </label>
    ${renderCreditBalanceDirection("accountOpeningDirection", true)}
    <label class="field span-6" data-opening-cutoff hidden>
      <span class="field-label">Balance date</span>
      <input id="accountOpeningDate" class="control" type="date" value="${todayIso()}" disabled>
    </label>
    <label class="field span-6" data-opening-cutoff hidden>
      <span class="field-label">Balance on that date</span>
      <select id="accountOpeningPosition" class="control" disabled>
        <option value="">Choose before or after</option>
        <option value="start">Before that day’s transactions</option>
        <option value="end">After that day’s transactions</option>
      </select>
    </label>
    <label class="field span-6">
      <span class="field-label">Color</span>
      <input id="accountColor" class="control" type="color" value="#0f766e">
    </label>`;
}

function renderAccounts() {
  const netWorth = totalBalance();
  return `
    ${pageHeader("Accounts", netWorth === null ? "Net worth unavailable until all account balances are known" : formatMoney(netWorth) + " net worth", "")}
    <div class="stack">
      <div class="row-actions account-tools" role="group" aria-label="Account actions">
        ${[["add", "Add account"], ["types", "Account types"], ["transfer", "Transfer funds"]].map(([key, label]) =>
          `<button class="button ${key === "add" ? "" : "ghost"}" type="button" data-account-tool="${key}" aria-controls="account-${key}" aria-expanded="${accountTool === key}">${label}</button>`).join("")}
      </div>
      <article class="card" id="account-add" data-account-tool-panel="add" ${accountTool === "add" ? "" : "hidden"}>
        <div class="card-header">
          <h2 class="card-title">Add account</h2>
        </div>
        <form id="accountForm" class="form-grid">
          ${renderAccountFields()}
          <div class="span-12 row-actions">
            <button class="button" type="submit">Add account</button>
          </div>
        </form>
      </article>

      <article class="card" id="account-types" data-account-tool-panel="types" ${accountTool === "types" ? "" : "hidden"}>
        <div class="card-header">
          <h2 class="card-title">Account types</h2>
        </div>
        <form id="accountCategoryForm" class="form-grid">
          <label class="field span-5">
            <span class="field-label">Name</span>
            <input id="newAccountCategoryName" class="control" type="text" placeholder="PPF, NPS, Crypto" required>
          </label>
          <label class="field span-4">
            <span class="field-label">Kind</span>
            <select id="newAccountCategoryKind" class="control">
              <option value="payment">Payment</option>
              <option value="asset">Asset</option>
            </select>
          </label>
          <label class="field span-3">
            <span class="field-label">Color</span>
            <input id="newAccountCategoryColor" class="control" type="color" value="#4d69c8">
          </label>
          <div class="span-12 row-actions">
            <button class="button" type="submit">Add account type</button>
          </div>
        </form>
        ${renderMetadataList("accountCategories", "Edit account types")}
      </article>
      <article class="card" id="account-transfer" data-account-tool-panel="transfer" ${accountTool === "transfer" ? "" : "hidden"}>
        <div class="card-header">
          <h2 class="card-title">Transfer funds</h2>
          <span class="chip">Neutral cashflow</span>
        </div>
        <form id="transferForm" class="form-grid">
          <label class="field span-6">
            <span class="field-label">From</span>
            <select data-picker="Search accounts" id="transferFrom" class="control">${accountOptions()}</select>
          </label>
          <label class="field span-6">
            <span class="field-label">To</span>
            <select data-picker="Search accounts" id="transferTo" class="control">${accountOptions(state.accounts[1]?.id)}</select>
          </label>
          <label class="field span-4">
            <span class="field-label">Amount</span>
            <input id="transferAmount" class="control" type="number" min="0.01" step="0.01" required>
          </label>
          <label class="field span-4">
            <span class="field-label">Date</span>
            <input id="transferDate" class="control" type="date" value="${todayIso()}" required>
          </label>
          <label class="field span-4">
            <span class="field-label">Description</span>
            <input id="transferDescription" class="control" type="text" value="Transfer">
          </label>
          <div class="span-12 row-actions">
            <button class="button" type="submit">Record transfer</button>
          </div>
        </form>
      </article>
      <article class="card">
        <div class="card-header"><h2 class="card-title">Balances</h2></div>
        <div class="account-groups">${state.accountCategories.map(renderAccountGroup).join("")}</div>
      </article>
    </div>`;
}

function renderContextualCheckpointForm(accountId) {
  const credit = isCreditAccount(findAccount(accountId));
  return `
      <form id="checkpointForm" class="form-grid" data-account-id="${escapeHtml(accountId)}">
        ${credit ? renderCreditBalanceDirection("checkpointDirection") : ""}
        <label class="field span-3">
          <span class="field-label">${credit ? "Amount" : "Balance"}</span>
          <input id="checkpointBalance" class="control" type="number" step="0.01" ${credit ? 'min="0"' : ""} required>
        </label>
        <label class="field span-3">
          <span class="field-label">Date</span>
          <input id="checkpointDate" class="control" type="date" value="${todayIso()}" required>
        </label>
        <label class="field span-3">
          <span class="field-label">Applies</span>
          <select id="checkpointPosition" class="control">
            <option value="end">After this date</option>
            <option value="start">From start of this date</option>
          </select>
        </label>
        <label class="field span-12">
          <span class="field-label">Note</span>
          <input id="checkpointNote" class="control" type="text" placeholder="Statement closing balance, manual reconciliation">
        </label>
        <div class="span-12 row-actions">
          <button class="button" type="submit">Save checkpoint</button>
        </div>
      </form>`;
}

function renderCreditBalanceDirection(id, hidden = false) {
  return `<label class="field span-3" ${hidden ? "hidden" : ""}>
    <span class="field-label">Balance type</span>
    <select id="${id}" class="control" ${hidden ? "disabled" : ""}>
      <option value="owed">Amount owed</option>
      <option value="credit">Credit balance</option>
    </select>
  </label>`;
}

function calendarMonthBounds(month) {
  const start = `${month}-01`;
  const [year, number] = month.split("-").map(Number);
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(year, number, 0);
  const end = `${month}-${lastDay.getUTCDate()}`;
  return { start, end };
}

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function buildTransactionReport(transactions, month, range, filters = defaultReportFilters) {
  const { accountId } = filters;
  const dated = transactions.filter(tx => isCalendarDate(tx.date)
    && (!accountId || tx.accountId === accountId || (tx.type === "transfer" && tx.toAccountId === accountId)));
  let bounds = calendarMonthBounds(month);
  if (range.mode === "custom") {
    if (!isCalendarDate(range.start) || !isCalendarDate(range.end)) return { error: "Enter a valid start and end date." };
    if (range.start > range.end) return { error: "Start date must be on or before the end date." };
    bounds = { start: range.start, end: range.end };
  } else if (range.mode === "history") {
    bounds = { start: "", end: "" };
    for (const { date } of dated) {
      if (!bounds.start || date < bounds.start) bounds.start = date;
      if (date > bounds.end) bounds.end = date;
    }
  }

  const directions = Object.keys(reportDirections).filter(direction => filters[direction]);
  const entries = [];
  for (const tx of dated) {
    if (tx.date < bounds.start || tx.date > bounds.end) continue;
    const display = transactionAmountDisplay(tx, accountId);
    if (directions.includes(display.amountClass)) {
      entries.push({ tx, direction: display.amountClass, category: display.label || tx.category || unassignedCategory(tx.type) });
    }
  }
  const days = (Date.parse(bounds.end) - Date.parse(bounds.start)) / 86400000 + 1;
  const daily = days <= 31;
  const timeline = groupReportEntries(entries, ({ tx }) => [daily ? tx.date : tx.date.slice(0, 7)]);
  if (daily) {
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date(Date.parse(bounds.start) + offset * 86400000).toISOString().slice(0, 10);
      if (!timeline.has(date)) timeline.set(date, []);
    }
  }
  const sections = [
    { kind: "date", daily, title: daily ? "Daily timeline" : "Monthly timeline",
      buckets: [...timeline].sort(([a], [b]) => a.localeCompare(b)), label: daily ? formatDate : monthLabel },
    { kind: "category", title: "By category", buckets: groupReportEntries(entries, ({ tx, category }) => [
      JSON.stringify([tx.type === "transfer", category])
    ]), label: key => JSON.parse(key)[1] },
    { kind: "tag", title: "By tag", buckets: groupReportEntries(entries, ({ tx }) => {
      const tags = [...new Set((tx.tags || []).filter(Boolean))];
      return tags.length ? tags : [null];
    }), label: key => key ?? "Untagged" }
  ];
  const headlines = directions.map(direction => makeReportItem(direction, reportDirections[direction],
    entries.filter(entry => entry.direction === direction)));
  const groups = sections.map(({ buckets, label, ...section }) => {
    const groups = Array.from(buckets, ([key, records]) => ({
      ...makeReportItem(JSON.stringify([section.kind, key]), label(key), records), key
    }));
    if (section.kind !== "date") groups.sort((a, b) => b.amount - a.amount || a.label.localeCompare(b.label));
    return { ...section, groups };
  });
  const items = new Map([...headlines, ...groups.flatMap(section => section.groups)]
    .map(item => [item.id, item]));
  return { ...bounds, accountId, directions, headlines, sections: groups, items, count: entries.length };
}

function makeReportItem(id, label, entries) {
  const amounts = { income: 0, expense: 0 };
  for (const { tx, direction } of entries) amounts[direction] += Number(tx.amount || 0);
  return { id, label, rows: entries.map(({ tx }) => tx), amounts, amount: amounts.income + amounts.expense };
}

function groupReportEntries(entries, keysFor) {
  const groups = new Map();
  for (const entry of entries) {
    for (const key of keysFor(entry)) {
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
  }
  return groups;
}

function transactionReportSelection(report, selection) {
  if (!selection || report.error || selection.accountId !== report.accountId
    || selection.start !== report.start || selection.end !== report.end) return null;
  const item = report.items.get(selection.id);
  return item?.rows.length ? item : null;
}

function reportEntryCount(group) {
  const count = group.rows.length;
  return `${count} ${count === 1 ? "entry" : "entries"}`;
}

function reportGroupSummary(group, directions) {
  return [...directions.map(direction => `${reportDirections[direction]} ${formatMoney(group.amounts[direction])}`),
    reportEntryCount(group)].join(" · ");
}

function renderReportTimeline(section, directions, selection) {
  const max = section.groups.reduce((highest, { amounts }) => Math.max(highest, amounts.income, amounts.expense), 0);
  const { daily } = section;
  const tickStep = daily && section.groups.length > 14 ? 5 : 1;
  return `<section class="report-chart-section">
    <div class="toolbar"><h3 class="card-title">${escapeHtml(section.title)}</h3>
      <div class="report-chart-legend">${directions.map(direction => `<span><i class="report-series ${direction}" aria-hidden="true"></i>${reportDirections[direction]}</span>`).join("")}</div>
    </div>
    <div class="report-chart">
      <div class="report-chart-axis" aria-hidden="true"><span>${formatMoney(max)}</span><span>${formatMoney(0)}</span></div>
      <div class="report-chart-scroll" role="region" aria-label="${escapeHtml(section.title)} chart" tabindex="0">
        <div class="report-chart-bars" style="--chart-points:${section.groups.length}">
          ${section.groups.map((group, index) => {
            const label = `${group.label} · ${reportGroupSummary(group, directions)}`;
            const showTick = index % tickStep === 0 || index === section.groups.length - 1;
            const tick = daily ? Number(group.key.slice(-2)) : `${shortMonthLabel(group.key)} ${group.key.slice(2, 4)}`;
            return `<button class="report-chart-point" type="button" data-report-group="${escapeHtml(group.id)}"
              aria-pressed="${selection?.id === group.id}" aria-label="${escapeHtml(label)}"
              title="${escapeHtml(label)}" ${group.rows.length ? "" : "disabled"}>
              <span class="report-chart-column" aria-hidden="true">${directions.map(direction =>
                `<span class="report-series ${direction}" style="height:${max ? group.amounts[direction] / max * 100 : 0}%"></span>`).join("")}</span>
              <span class="report-chart-tick" aria-hidden="true">${showTick ? escapeHtml(tick) : ""}</span>
            </button>`;
          }).join("")}
        </div>
      </div>
    </div>
  </section>`;
}

function renderReportBreakdown(section, directions, selection) {
  const max = section.groups[0]?.amount || 0;
  return `<section class="report-chart-section">
    <h3 class="card-title">${escapeHtml(section.title)}</h3>
    <div class="report-breakdown">
      ${section.groups.map(group => `<button class="report-breakdown-bar" type="button"
        data-report-group="${escapeHtml(group.id)}" aria-pressed="${selection?.id === group.id}">
        <span class="bar-top"><strong>${escapeHtml(group.label)}</strong><span class="report-breakdown-values">${directions.map(direction =>
          group.amounts[direction] ? `<span class="amount ${direction}"><span class="sr-only">${reportDirections[direction]} </span>${direction === "income" ? "+" : "−"}${formatMoney(group.amounts[direction])}</span>` : "").join("")}
          <span class="muted">${reportEntryCount(group)}</span></span></span>
        <span class="bar-track" aria-hidden="true">${directions.map(direction =>
          `<span class="report-series ${direction}" style="width:${max ? group.amounts[direction] / max * 100 : 0}%"></span>`).join("")}</span>
      </button>`).join("")}
    </div>
    ${section.kind === "tag" ? '<p class="muted">An entry with several tags appears in each matching group.</p>' : ""}
  </section>`;
}

function renderReportDetails(selection, report, requestedPage = 0) {
  const pageSize = 8;
  const count = selection.rows.length;
  const page = Math.min(requestedPage, Math.max(0, Math.ceil(count / pageSize) - 1));
  const start = page * pageSize;
  const rows = sortedTransactions(selection.rows).slice(start, start + pageSize);
  const directions = report.directions.includes(selection.id) ? [selection.id] : report.directions;
  return `<section id="reportDetail" class="report-chart-section" data-transaction-context="insights">
    <div class="toolbar"><h3 id="reportDetailHeading" tabindex="-1" class="card-title">${escapeHtml(selection.label)} transactions</h3>
    <button class="button ghost small" id="closeReportDetail" type="button">Close details</button></div>
    <p class="muted">${reportGroupSummary(selection, directions)}</p>
    <div class="ledger-table-wrap">${renderLedgerTable(rows, report.accountId)}</div>
    ${renderReportPages(page, pageSize, count)}
  </section>`;
}

function renderReportPages(page, pageSize, count) {
  if (count <= pageSize) return "";
  const start = page * pageSize;
  const end = Math.min(start + pageSize, count);
  return `<div class="row-actions" aria-label="Transaction pages">
      <button class="button ghost small" type="button" data-report-page="${page - 1}" ${page === 0 ? "disabled" : ""}>Previous</button>
      <span>${start + 1}–${end} of ${count}</span>
      <button class="button ghost small" type="button" data-report-page="${page + 1}" ${end >= count ? "disabled" : ""}>Next</button>
    </div>`;
}

function currentTransactionReport(month, range = reportRange) {
  return buildTransactionReport(state.transactions, month, range, {
    ...reportFilters, accountId: findAccount(reportFilters.accountId)?.id || ""
  });
}

async function savedReportRevision(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

async function captureReportVersion(ledger, range, filters) {
  const accounts = new Map(ledger.accounts.map(account => [account.id, account.name]));
  if (filters.accountId && !accounts.has(filters.accountId)) return { error: "The selected account was removed." };
  const report = buildTransactionReport(ledger.transactions, range.month || ledger.settings.selectedMonth, range, filters);
  if (report.error) return { error: report.error };
  if (!report.directions.length) return { error: "Turn on Incoming or Outgoing before saving." };
  const entries = new Map(report.headlines.flatMap(group => group.rows.map(tx => [tx.id, {
    id: tx.id, date: tx.date, amount: tx.amount, direction: group.id,
    label: transactionAmountDisplay(tx, filters.accountId).label || tx.category || unassignedCategory(tx.type, ledger.transactionCategories),
    account: tx.type === "transfer" ? `${accounts.get(tx.accountId) || "Account"} → ${accounts.get(tx.toAccountId) || "Account"}`
      : accounts.get(tx.accountId) || "Account",
    tags: [...new Set((tx.tags || []).filter(Boolean))].sort(),
    sourceIds: []
  }])));
  for (const { id, transactionId } of ledger.statementObservations || []) {
    entries.get(transactionId)?.sourceIds.push(id);
  }
  const rows = [...entries.values()];
  for (const row of rows) row.sourceIds = [...new Set(row.sourceIds)].sort();
  const coverage = confirmedReportCoverage(ledger, report).map(period => ({
    ...period, account: accounts.get(period.accountId) || "Account"
  }));
  const account = accounts.get(filters.accountId) || "All accounts";
  const { start, end } = report;
  const currency = ledger.settings.currency;
  const [ledgerRevision, ruleRevision] = await Promise.all([
    savedReportRevision([start, end, currency, account, rows.map(row => JSON.stringify(row)).sort(),
      coverage.map(period => JSON.stringify(period)).sort()]),
    savedReportRevision([
      (ledger.labelRules || []).map(({ labelId, field, phrase }) => [labelId, field, phrase]),
      (ledger.tags || []).map(({ id, name, keywords, manualOnly }) => JSON.stringify([id, name, keywords, manualOnly])).sort()
    ])
  ]);
  const saveGroup = ({ rows, ...group }) => ({ ...group, transactionIds: rows.map(tx => tx.id) });
  return {
    createdAt: new Date().toISOString(), currency, start, end, account, coverage, rows,
    metricVersion: savedReportMetricVersion, ledgerRevision, ruleRevision,
    headlines: report.headlines.map(saveGroup),
    sections: report.sections.map(({ groups, ...section }) => ({ ...section, groups: groups.map(saveGroup) }))
  };
}

function savedReportVersionChanged(previous, current) {
  return previous.metricVersion !== current.metricVersion || previous.ledgerRevision !== current.ledgerRevision
    || previous.ruleRevision !== current.ruleRevision;
}

function restoreSavedReport(report, version) {
  const rows = new Map(version.rows.map(row => [row.id, row]));
  const restoreGroup = ({ transactionIds, ...group }) => ({ ...group, rows: transactionIds.map(id => rows.get(id)) });
  const headlines = version.headlines.map(restoreGroup);
  const sections = version.sections.map(({ groups, ...section }) => ({ ...section, groups: groups.map(restoreGroup) }));
  return {
    ...version, headlines, sections, count: rows.size, accountId: report.filters.accountId,
    directions: headlines.map(group => group.id),
    items: new Map([...headlines, ...sections.flatMap(section => section.groups)].map(item => [item.id, item]))
  };
}

function renderTransactionReport(month) {
  const defaults = calendarMonthBounds(month);
  const report = currentTransactionReport(month);
  const customDates = reportRange.mode === "custom";
  return `<article class="card stack" aria-labelledby="transactionReportTitle">
    <header class="report-header">
      <h2 class="card-title" id="transactionReportTitle">Transaction report</h2>
      <p id="reportEffectiveDates" class="muted report-dates report-range-caption">${renderReportDates(report)}</p>
    </header>
    <form id="reportRangeForm" class="workspace-filter-form" novalidate>
      <label class="field"><span class="field-label">Date range</span><select class="control" name="mode">
        <option value="month">Selected month</option>
        <option value="history" ${reportRange.mode === "history" ? "selected" : ""}>All recorded history</option>
        <option value="custom" ${customDates ? "selected" : ""}>Custom dates</option>
      </select></label>
      <label class="field" data-report-custom ${customDates ? "" : "hidden"}><span class="field-label">Start date</span>
        <input class="control" type="date" name="start" value="${escapeHtml(reportRange.start ?? defaults.start)}" aria-describedby="reportDateError" ${customDates ? "" : "disabled"}></label>
      <label class="field" data-report-custom ${customDates ? "" : "hidden"}><span class="field-label">End date</span>
        <input class="control" type="date" name="end" value="${escapeHtml(reportRange.end ?? defaults.end)}" aria-describedby="reportDateError" ${customDates ? "" : "disabled"}></label>
      <button class="button" type="submit" data-report-custom ${customDates ? "" : "hidden disabled"}>Apply dates</button>
      <p id="reportDateError" class="statement-error report-date-error" role="alert" hidden></p>
    </form>
    <div class="workspace-filter-form">
      <label class="field"><span class="field-label">Account</span><select class="control" id="reportAccount">
        <option value="">All accounts</option>
        ${accountOptions(reportFilters.accountId)}
      </select></label>
      <fieldset class="report-directions"><legend class="field-label">Direction</legend><div>
        ${Object.entries(reportDirections).map(([direction, label]) => `<label>
          <input type="checkbox" data-report-direction="${direction}" ${reportFilters[direction] ? "checked" : ""}> ${label}
        </label>`).join("")}
      </div></fieldset>
    </div>
    <details class="saved-report-create">
      <summary>Save report</summary>
      <form id="saveReportForm" class="workspace-filter-form">
        <label class="field"><span class="field-label">Report name</span>
          <input class="control" name="reportName" type="text" maxlength="120" required></label>
        <button class="button" type="submit">Save version 1</button>
      </form>
      <p class="muted">Saves the applied date range, account and directions.</p>
    </details>
    <div id="reportResults" class="stack">${renderReportResults(report)}</div>
  </article>`;
}

function renderReportDates({ start, end }) {
  return `<strong>Report dates</strong> <span>${start && end
    ? `<time datetime="${escapeHtml(start)}">${formatDate(start)}</time>${start === end
      ? "" : ` – <time datetime="${escapeHtml(end)}">${formatDate(end)}</time>`}`
    : "No recorded dates"}</span>`;
}

function renderReportResults(report, detail = reportDetail, renderDetails = renderReportDetails) {
  if (report.error) return `<p class="statement-error" role="alert">${escapeHtml(report.error)}</p>`;
  if (!report.directions.length) return emptyState("Turn on Incoming or Outgoing to show transactions.");
  const selection = transactionReportSelection(report, detail);
  return `
    <div class="report-summary">${report.headlines.map(item => `<div>
      <h3 class="card-title">${escapeHtml(item.label)}</h3>
      <strong class="amount ${item.id}">${formatMoney(item.amount)}</strong>
      ${item.rows.length ? `<button class="button ghost small" type="button" data-report-group="${item.id}"
        aria-pressed="${selection?.id === item.id}" aria-label="View ${reportEntryCount(item)} · ${escapeHtml(item.label)}">View ${reportEntryCount(item)}</button>` : ""}
    </div>`).join("")}</div>
    ${report.count ? `${renderReportTimeline(report.sections[0], report.directions, selection)}
      <div class="split">${report.sections.slice(1).map(section => renderReportBreakdown(section, report.directions, selection)).join("")}</div>` :
      emptyState("No transactions match this range and these filters.")}
    ${selection ? renderDetails(selection, report, detail.page) : ""}
  `;
}

function bindTransactionReport() {
  const form = document.querySelector("#reportRangeForm");
  const dates = document.querySelector("#reportEffectiveDates");
  const dateError = document.querySelector("#reportDateError");
  const results = document.querySelector("#reportResults");
  const { mode, start, end } = form.elements;
  const customControls = form.querySelectorAll("[data-report-custom]");
  const applyDates = form.querySelector("button[type=submit]");
  const refresh = (report = currentTransactionReport(state.settings.selectedMonth)) => {
    results.innerHTML = renderReportResults(report);
    bindResults();
    bindTransactionRowActions(results);
  };
  const reset = (report = currentTransactionReport(state.settings.selectedMonth)) => {
    reportDetail = null;
    dates.innerHTML = renderReportDates(report);
    refresh(report);
  };
  const bindResults = () => {
    results.querySelectorAll("[data-report-group]").forEach(button => button.addEventListener("click", () => {
      const report = currentTransactionReport(state.settings.selectedMonth);
      const id = button.dataset.reportGroup;
      if (!report.items?.get(id)?.rows.length) return;
      reportDetail = { id, start: report.start, end: report.end, accountId: report.accountId, page: 0 };
      refresh(report);
      results.querySelector("#reportDetailHeading")?.focus();
    }));
    results.querySelectorAll("[data-report-page]").forEach(button => button.addEventListener("click", () => {
      reportDetail.page = Number(button.dataset.reportPage);
      refresh();
      results.querySelector("#reportDetailHeading")?.focus();
    }));
    results.querySelector("#closeReportDetail")?.addEventListener("click", () => {
      const id = reportDetail.id;
      reset();
      [...results.querySelectorAll("[data-report-group]")].find(button => button.dataset.reportGroup === id)?.focus();
    });
  };
  const clearDateError = () => {
    dateError.hidden = true;
    dateError.textContent = "";
    start.removeAttribute("aria-invalid");
    end.removeAttribute("aria-invalid");
  };
  mode.addEventListener("change", () => {
    clearDateError();
    const custom = mode.value === "custom";
    customControls.forEach(control => { control.hidden = !custom; });
    start.disabled = end.disabled = applyDates.disabled = !custom;
    if (custom) return;
    reportRange = { mode: mode.value };
    reset();
  });
  start.addEventListener("input", clearDateError);
  end.addEventListener("input", clearDateError);
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (mode.value !== "custom") return;
    clearDateError();
    const range = { mode: "custom", start: start.value, end: end.value };
    const report = currentTransactionReport(state.settings.selectedMonth, range);
    if (report.error) {
      const invalid = isCalendarDate(range.start) && !isCalendarDate(range.end) ? end : start;
      invalid.setAttribute("aria-invalid", "true");
      dateError.hidden = false;
      dateError.textContent = report.error;
      invalid.focus();
      return;
    }
    reportRange = range;
    reset(report);
  });
  document.querySelector("#reportAccount").addEventListener("change", event => {
    reportFilters.accountId = event.target.value;
    reset();
  });
  document.querySelectorAll("[data-report-direction]").forEach(input => input.addEventListener("change", () => {
    reportFilters[input.dataset.reportDirection] = input.checked;
    reset();
  }));
  bindResults();
  const saveForm = document.querySelector("#saveReportForm");
  saveForm.addEventListener("submit", event => {
    event.preventDefault();
    const name = saveForm.elements.reportName.value.trim();
    if (!name) return showToast("Enter a name for the report.");
    const range = reportRange.mode === "month" ? { mode: "month", month: state.settings.selectedMonth } : { ...reportRange };
    const filters = { ...reportFilters, accountId: findAccount(reportFilters.accountId)?.id || "" };
    void commitSavedReports(async ledger => {
      const version = await captureReportVersion(ledger, range, filters);
      if (version.error) return version;
      const id = uid("report");
      return { reports: [...(ledger.savedReports || []), { id, name, range, filters, versions: [version] }],
        selectedId: id, message: "Report version 1 saved." };
    });
  });
}

function renderSavedReportDetails(selection, report, requestedPage = 0) {
  const pageSize = 8;
  const count = selection.rows.length;
  const page = Math.min(requestedPage, Math.ceil(count / pageSize) - 1);
  const start = page * pageSize;
  const rows = sortedTransactions(selection.rows).slice(start, start + pageSize);
  return `<section class="report-chart-section">
    <div class="toolbar"><h3 id="savedReportDetailHeading" tabindex="-1" class="card-title">${escapeHtml(selection.label)} transactions</h3>
      <button class="button ghost small" id="closeSavedReportDetail" type="button">Close details</button></div>
    <div class="ledger-table-wrap"><table class="ledger-table" role="table">
      <caption class="sr-only">Transactions captured in this report version</caption>
      <thead role="rowgroup"><tr role="row">${["Date", "Category and tags", "Account", "Amount", "Sources"].map(title =>
        `<th scope="col" role="columnheader">${title}</th>`).join("")}</tr></thead>
      <tbody role="rowgroup">${rows.map(row => `<tr role="row"><td role="cell" data-label="Date">${formatDate(row.date)}</td>
        <td role="cell" data-label="Category and tags">${escapeHtml(row.label)}
          <div class="transaction-meta">${row.tags.map(tag => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}</div></td>
        <td role="cell" data-label="Account">${escapeHtml(row.account)}</td>
        <td role="cell" data-label="Amount"><span class="amount ${row.direction}">${row.direction === "income" ? "+" : "−"}${formatMoney(row.amount)}</span></td>
        <td role="cell" data-label="Sources">${row.sourceIds.length ? `${row.sourceIds.length} statement ${row.sourceIds.length === 1 ? "row" : "rows"}` : "—"}</td></tr>`).join("")}</tbody>
    </table></div>
    ${renderReportPages(page, pageSize, count)}
  </section>`;
}

function renderSavedReports() {
  const reports = state.savedReports || [];
  const selected = reports.find(report => report.id === savedReportView.id);
  const index = savedReportView.version ?? (selected?.versions.length - 1);
  const version = selected?.versions[index];
  return `<article id="savedReports" class="card stack section-gap" aria-labelledby="savedReportsHeading">
    <h2 class="card-title" id="savedReportsHeading" tabindex="-1">Saved reports</h2>
    ${reports.length ? `<div class="workspace-filter-form">
      <label class="field"><span class="field-label">Report</span><select class="control" id="savedReportSelect">
        <option value="">Choose a saved report</option>
        ${reports.map(report => `<option value="${escapeHtml(report.id)}" ${report === selected ? "selected" : ""}>${escapeHtml(report.name)}</option>`).join("")}
      </select></label>
      ${version ? `<label class="field"><span class="field-label">Version</span><select class="control" id="savedReportVersion">
        ${selected.versions.map((item, i) => `<option value="${i}" ${i === index ? "selected" : ""}>Version ${i + 1} · ${formatDate(item.createdAt.slice(0, 10))}</option>`).reverse().join("")}
      </select></label>
      ${index === selected.versions.length - 1 ? '<button id="refreshSavedReport" class="button ghost" type="button" disabled>Save new version</button>' : ""}
      <button id="deleteSavedReport" class="button ghost" type="button">Delete report</button>` : ""}
    </div>` : emptyState("Use Save report in the Transaction report to keep a version.")}
    ${version ? `
      <p id="savedReportStatus" class="muted report-dates" role="status">${index === selected.versions.length - 1
        ? "Checking for changes…" : "Earlier version. Figures reflect the ledger at the time of saving."}</p>
      <p class="muted report-dates">${escapeHtml(version.account)}</p>
      <p class="muted report-dates report-range-caption">${renderReportDates(version)}</p>
      <details>
        <summary>Statement coverage at time of save</summary>
        ${version.coverage.length ? `<ul class="saved-report-coverage">${version.coverage.map(period =>
          `<li>${escapeHtml(period.account)} · ${formatDate(period.start)} – ${formatDate(period.end)}</li>`).join("")}</ul>`
          : '<p class="muted">No confirmed statement coverage in this version.</p>'}
      </details>
      <div id="savedReportResults" class="stack">${renderReportResults(restoreSavedReport(selected, version), savedReportView.detail, renderSavedReportDetails)}</div>` : ""}
  </article>`;
}

async function commitSavedReports(change) {
  if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
  const before = state;
  const owner = captureVaultContext();
  let update;
  setVaultOperationBusy(true);
  try {
    update = await change(before);
    if (!vaultContextMatches(owner) || state !== before) return;
    if (update.error) return showToast(update.error);
    const next = { ...before, savedReports: update.reports };
    await window.ManimanSecureStorage.save(next);
    if (!vaultContextMatches(owner) || state !== before) return;
    state = next;
  } catch (_) {
    if (vaultContextMatches(owner)) showToast("Could not save the report change. Try again.");
    return;
  } finally {
    setVaultOperationBusy(false);
  }
  savedReportView = { id: update.selectedId, version: null, detail: null };
  render();
  (document.querySelector("#savedReportVersion") || document.querySelector("#savedReportsHeading"))?.focus();
  showToast(update.message);
  void syncEncryptedState();
}

function bindSavedReports() {
  const panel = document.querySelector("#savedReports");
  const redraw = selector => {
    panel.outerHTML = renderSavedReports();
    bindSavedReports();
    document.querySelector(selector)?.focus();
  };
  panel.querySelector("#savedReportSelect")?.addEventListener("change", event => {
    savedReportView = { id: event.target.value, version: null, detail: null };
    redraw("#savedReportSelect");
  });
  panel.querySelector("#savedReportVersion")?.addEventListener("change", event => {
    savedReportView.version = Number(event.target.value);
    savedReportView.detail = null;
    redraw("#savedReportVersion");
  });
  const selected = (state.savedReports || []).find(report => report.id === savedReportView.id);
  const version = selected?.versions[savedReportView.version ?? selected.versions.length - 1];
  if (!version) return;
  const results = panel.querySelector("#savedReportResults");
  const report = restoreSavedReport(selected, version);
  const drawDetails = focus => {
    results.innerHTML = renderReportResults(report, savedReportView.detail, renderSavedReportDetails);
    results.querySelector(focus)?.focus();
  };
  results.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button?.dataset.reportGroup) {
      const { start, end, accountId } = report;
      savedReportView.detail = { id: button.dataset.reportGroup, start, end, accountId, page: 0 };
      drawDetails("#savedReportDetailHeading");
    } else if (button?.dataset.reportPage && savedReportView.detail) {
      savedReportView.detail.page = Number(button.dataset.reportPage);
      drawDetails("#savedReportDetailHeading");
    } else if (button?.id === "closeSavedReportDetail") {
      const id = savedReportView.detail.id;
      savedReportView.detail = null;
      drawDetails("[data-report-group=" + CSS.escape(id) + "]");
    }
  });
  panel.querySelector("#deleteSavedReport").addEventListener("click", () => {
    if (!confirmDestructiveAction("Delete saved report?", "This removes every saved version of this report from the vault.")) return;
    void commitSavedReports(ledger => ({
      reports: ledger.savedReports.filter(report => report.id !== selected.id), selectedId: "", message: "Saved report deleted."
    }));
  });
  const refresh = panel.querySelector("#refreshSavedReport");
  if (!refresh) return;
  const status = panel.querySelector("#savedReportStatus");
  const check = captureReportVersion(state, selected.range, selected.filters);
  void check.then(current => {
    if (!panel.isConnected) return;
    if (current.error) { status.textContent = current.error; return; }
    const changed = savedReportVersionChanged(version, current);
    refresh.disabled = !changed;
    status.textContent = changed ? "Out of date. Save a new version to include changes." : "Up to date with the ledger.";
  }).catch(() => { if (panel.isConnected) status.textContent = "Could not check for changes."; });
  refresh.addEventListener("click", () => {
    void commitSavedReports(async ledger => {
      const current = await captureReportVersion(ledger, selected.range, selected.filters);
      if (current.error) return current;
      if (!savedReportVersionChanged(version, current)) return { error: "The saved report is already up to date." };
      const versions = [...selected.versions, current];
      return { reports: ledger.savedReports.map(report => report.id === selected.id ? { ...report, versions } : report),
        selectedId: selected.id, message: `Report version ${versions.length} saved.` };
    });
  });
}

function renderStats() {
  const month = state.settings.selectedMonth;
  const trend = monthlyTrend();
  const accountRows = accountCategoryTotals();

  return `
    ${pageHeader("Insights", monthLabel(month), "")}
    ${renderTransactionReport(month)}
    <article class="card section-gap" aria-labelledby="dailyBalanceTitle">
      <div class="card-header">
        <h2 class="card-title" id="dailyBalanceTitle">Daily closing balance</h2>
        <select id="balanceHistoryAccount" class="control compact" aria-label="Account for daily closing balance" ${state.accounts.length ? "" : "disabled"}>
          ${accountOptions(selectedBalanceAccountId)}
        </select>
      </div>
      <div id="dailyBalanceHistory"></div>
    </article>
    ${renderSavedReports()}
    <section class="metric-grid section-gap">
      ${metricCard("Avg Monthly Spend", formatMoney(averageTrendValue(trend, "expense")), "Last 6 months")}
      ${metricCard("Avg Monthly Income", formatMoney(averageTrendValue(trend, "income")), "Last 6 months")}
      ${metricCard("Transfer Volume", formatMoney(total(monthlyTransactions(month).filter((tx) => tx.type === "transfer"))), `${monthLabel(month)} · excluded from cashflow`)}
    </section>

    <article class="card">
      <div class="card-header"><h2 class="card-title">Income vs spending · last 6 months</h2></div>
      ${renderTrendChart(trend)}
    </article>

    <div class="split section-gap">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Current account mix</h2>
        </div>
        <div class="bar-list">
          ${state.accounts.some(account => accountBalance(account.id) === null)
            ? '<p class="muted">Accounts with unknown balances are excluded.</p>' : ""}
          ${accountRows.assets.length ? `<div class="bar-list"><h3 class="card-title">Assets</h3>${accountRows.assets.map(renderAccountMixRow).join("")}</div>` : ""}
          ${accountRows.liabilities.length ? `<div class="bar-list"><h3 class="card-title">Liabilities</h3>${accountRows.liabilities.map(renderAccountMixRow).join("")}</div>` : ""}
          ${!accountRows.assets.length && !accountRows.liabilities.length ? emptyState("No recorded balances.") : ""}
        </div>
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Trend notes · ${escapeHtml(monthLabel(month))}</h2>
        </div>
        <div class="stack compact-stack">
          ${getInsights(month).map((insight) => `<div class="insight"><strong>${escapeHtml(insight.title)}</strong><span>${escapeHtml(insight.body)}</span></div>`).join("")}
        </div>
      </article>
    </div>
  `;
}

function renderGoals() {
  return `
    ${pageHeader("Goals", `${state.goals.length} active goals`, "")}
    <div class="split">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Add goal</h2>
        </div>
        <form id="goalForm" class="form-grid">
          <label class="field span-6">
            <span class="field-label">Name</span>
            <input id="goalName" class="control" type="text" placeholder="Trip, emergency fund" required>
          </label>
          <label class="field span-6">
            <span class="field-label">Target</span>
            <input id="goalTarget" class="control" type="number" min="0.01" step="0.01" required>
          </label>
          <label class="field span-6">
            <span class="field-label">Saved</span>
            <input id="goalSaved" class="control" type="number" min="0" step="0.01" value="0">
          </label>
          <label class="field span-6">
            <span class="field-label">Due date</span>
            <input id="goalDue" class="control" type="date">
          </label>
          <div class="span-12 row-actions">
            <button class="button icon" type="submit" aria-label="Add goal" title="Add goal">${actionIcon("plus")}</button>
          </div>
        </form>
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Progress</h2>
        </div>
        ${state.goals.length ? `<div class="goal-list">${state.goals.map(renderGoalRow).join("")}</div>` : emptyState("No goals yet.")}
      </article>
    </div>
  `;
}

function renderBills() {
  return `
    ${pageHeader("Bills", monthLabel(state.settings.selectedMonth), "")}
    <div class="split">
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Add bill</h2>
        </div>
        <form id="billForm" class="form-grid">
          <label class="field span-6">
            <span class="field-label">Name</span>
            <input id="billName" class="control" type="text" placeholder="Internet" required>
          </label>
          <label class="field span-6">
            <span class="field-label">Amount</span>
            <input id="billAmount" class="control" type="number" min="0.01" step="0.01" required>
          </label>
          <label class="field span-4">
            <span class="field-label">Due day</span>
            <input id="billDueDay" class="control" type="number" min="1" max="31" value="1" required>
          </label>
          <label class="field span-4">
            <span class="field-label">Category</span>
            <select id="billCategory" class="control">
              ${transactionCategories("expense").map((category) => `<option value="${escapeHtml(category.name)}">${escapeHtml(category.name)}</option>`).join("")}
            </select>
          </label>
          <label class="field span-4">
            <span class="field-label">Account</span>
            <select id="billAccount" class="control">
              ${accountOptions()}
            </select>
          </label>
          <div class="span-12 row-actions">
            <button class="button icon" type="submit" aria-label="Add bill" title="Add bill">${actionIcon("plus")}</button>
          </div>
        </form>
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">This month</h2>
          <span class="chip">${formatMoney(total(state.bills))}</span>
        </div>
        ${state.bills.length ? `<div class="bill-list">${state.bills.map(renderBillRow).join("")}</div>` : emptyState("No bills yet.")}
      </article>
    </div>
  `;
}

function renderGuide() {
  return `${pageHeader("User’s Guide", "Step-by-step help for every available feature.", "")}${window.ManimanGuide.render()}`;
}

function renderSettings() {
  const dataCount = state.transactions.length + state.accounts.length + state.budgets.length + state.goals.length + state.bills.length;
  const serverLabel = storageModeLabel();
  return `
    ${pageHeader("Settings", "Local data controls", "")}
    <div class="transaction-tools settings-tabs" role="group" aria-label="Settings sections">
      ${[["preferences", "Preferences"], ["categories", "Categories & tags"], ["vault", "Vault & sync"]].map(([key, label]) =>
        `<button class="transaction-tool" type="button" data-settings-pane="${key}" aria-controls="settings-${key}" aria-pressed="${settingsPane === key}">${label}</button>`).join("")}
    </div>
    <section id="settings-preferences" class="section-gap-small" data-settings-area="preferences" ${settingsPane === "preferences" ? "" : "hidden"}>
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Preferences</h2>
        </div>
        <div class="form-grid">
          <label class="field span-6">
            <span class="field-label">Currency</span>
            <select id="settingsCurrency" class="control">
              ${["INR", "USD", "EUR", "GBP", "AUD", "CAD", "SGD"].map((code) => `<option value="${code}" ${state.settings.currency === code ? "selected" : ""}>${code}</option>`).join("")}
            </select>
          </label>
          <label class="field span-6">
            <span class="field-label">Default month</span>
            <input id="settingsMonth" class="control" type="month" value="${state.settings.selectedMonth}">
          </label>
          <label class="field span-6">
            <span class="field-label">Auto-lock after inactivity (minutes)</span>
            <input id="settingsAutoLock" class="control" type="number" min="1" max="120" value="${Math.max(1, Math.min(120, Number(state.settings.vaultAutoLockMinutes || 15)))}">
          </label>
        </div>
      </article>
      <article class="card section-gap-small">
        <div class="card-header"><h2 class="card-title">Game Mode</h2></div>
        <p class="muted">Earn badges for recording and reviewing your finances. Take on optional daily and weekly quests.</p>
        <form data-game-settings class="stack">
          ${state.game?.enabled ? `<p class="muted">Quest time zone · ${escapeHtml(state.game.zone)}</p>` : state.game ? "" : `
            <label class="field"><span class="field-label">Quest time zone</span>
              <input class="control" name="zone" value="${escapeHtml(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC")}" required>
            </label>`}
          <div class="row-actions"><button type="submit" class="button ghost">${state.game?.enabled ? "Turn off Game Mode" : "Turn on Game Mode"}</button>
            ${state.game?.enabled ? '<button type="button" class="button" data-open-game>Quests &amp; rewards</button>' : ""}</div>
          <p role="status" data-game-settings-status hidden></p>
        </form>
      </article>
    </section>
    <section id="settings-vault" class="settings-grid section-gap-small" data-settings-area="vault" ${settingsPane === "vault" ? "" : "hidden"}>
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Vault backups and data</h2>
          <span class="chip">${dataCount} records</span>
        </div>
        <div class="stack">
          <span class="chip">${serverLabel}</span>
          <button id="settingsExportBtn" class="button" type="button">Export encrypted backup</button>
          <label class="button ghost file-button" for="settingsImportFile">Restore backup</label>
          <input id="settingsImportFile" class="sr-only" type="file" accept="application/json,.json">
          <button id="freshStartBtn" class="button ghost" type="button">Start fresh</button>
          <button id="demoResetBtn" class="button ghost" type="button">Restore starter data</button>
        </div>
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Cloud sync</h2>
          <span class="chip ${syncStatus === "synced" ? "green" : syncStatus === "unsynced" || syncStatus === "cloud-unavailable" ? "amber" : ""}">${escapeHtml(serverLabel)}</span>
        </div>
        ${renderCloudSyncSettings()}
      </article>

    </section>
    <section id="settings-categories" class="settings-grid section-gap-small" data-settings-area="categories" ${settingsPane === "categories" ? "" : "hidden"}>
      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Transaction categories</h2>
        </div>
        <details class="format-help"><summary>Add category</summary>
        <form id="transactionCategoryForm" class="form-grid">
          <label class="field span-3">
            <span class="field-label">Type</span>
            <select id="newTxCategoryType" class="control">
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </label>
          <label class="field span-4">
            <span class="field-label">Name</span>
            <input id="newTxCategoryName" class="control" type="text" required>
          </label>
          <label class="field span-3">
            <span class="field-label">Keywords</span>
            <input id="newTxCategoryKeywords" class="control" type="text" placeholder="comma list">
          </label>
          <label class="field span-2">
            <span class="field-label">Color</span>
            <input id="newTxCategoryColor" class="control" type="color" value="#6b7280">
          </label>
          <div class="span-12 row-actions">
            <button class="button" type="submit">Add category</button>
          </div>
        </form>
        </details>
        ${renderMetadataList("transactionCategories", "Edit transaction categories", true)}
      </article>

      <article class="card">
        <div class="card-header">
          <h2 class="card-title">Tags</h2>
        </div>
        <details class="format-help"><summary>Add tag</summary>
        <form id="tagForm" class="form-grid">
          <label class="field span-4">
            <span class="field-label">Tag</span>
            <input id="newTagName" class="control" type="text" placeholder="kids, tax, business" required>
          </label>
          <label class="field span-5">
            <span class="field-label">Auto keywords</span>
            <input id="newTagKeywords" class="control" type="text" placeholder="comma list">
          </label>
          <label class="field span-3">
            <span class="field-label">Color</span>
            <input id="newTagColor" class="control" type="color" value="#0f766e">
          </label>
          <div class="span-12 row-actions">
            <button class="button" type="submit">Add tag</button>
          </div>
        </form>
        </details>
        ${renderMetadataList("tags", "Edit tags", true)}
      </article>
    </section>
  `;
}

function renderCloudSyncSettings() {
  if (!cloud.configured) {
    return `
      <div class="stack compact-stack">
        <p class="muted-text">Cloud sync is disabled until Supabase URL and anon key are added to <code>config.js</code>.</p>
        <span class="chip">Browser/local modes remain active</span>
      </div>
    `;
  }

  if (cloud.user) {
    return `
      <div class="stack compact-stack">
        <p class="muted-text">Signed in as ${escapeHtml(cloud.user.email || "Supabase user")}.</p>
        ${cloud.googleNotice ? `<p role="status">${escapeHtml(cloud.googleNotice)}</p>` : ""}
        ${cloud.google && window.ManimanAccountAccess.googleConnected(cloud.user) ? '<p class="muted-text">Google connected</p>' : ""}
        <span class="chip">Revision ${Number(cloud.revision || 0)}</span>
        ${cloud.lastError ? `<p class="muted-text">${escapeHtml(cloud.lastError)}</p>` : ""}
        <div class="row-actions">
          <button id="cloudSaveNowBtn" class="button" type="button">Sync now</button>
          <button id="cloudSignOutBtn" class="button ghost" type="button">Sign out</button>
          ${cloud.google && !window.ManimanAccountAccess.googleConnected(cloud.user) ? '<button id="connectGoogleBtn" class="button ghost" type="button">Connect Google</button>' : ""}
          ${cloud.conflictEnvelope ? `<button id="cloudConflictExportBtn" class="button ghost" type="button">Export remote encrypted copy</button>` : ""}
          <button id="previousDeviceCopyBtn" class="button ghost" type="button" hidden>Export previous device copy</button>
        </div>
        ${cloud.passkeys?.supported() ? `<details class="format-help" id="devicePasskeySettings">
          <summary>Enable passkey on this device</summary>
          <form class="form-grid device-passkey-form" id="devicePasskeyForm">
            <p class="muted span-12" data-passkey-enroll>Confirm your vault passphrase or recovery key to enable passkey unlock on this install.</p>
            <label class="field span-12" data-passkey-enroll><span class="field-label" id="devicePasskeySecretLabel">Vault passphrase</span>
              <input class="control" name="secret" type="password" autocomplete="current-password" maxlength="4096" required>
            </label>
            <label class="statement-review-check span-12" data-passkey-enroll><input type="checkbox" name="recovery"> Use recovery key</label>
            <div class="row-actions span-12">
              <button class="button" type="submit" value="register" data-passkey-enroll>Create passkey</button>
              <button class="button ghost" type="submit" value="reuse" data-passkey-enroll>Use existing passkey</button>
              <button class="button ghost" type="button" id="forgetDevicePasskeyBtn" hidden>Remove vault unlock on this device</button>
            </div>
            <p class="muted span-12" id="devicePasskeyStatus" role="status"></p>
          </form>
        </details>` : ""}
        ${secureRemoteConflict && cloud.conflictEnvelope ? `<details class="format-help" open><summary>Resolve cloud conflict</summary>
          <div class="cloud-conflict-content stack compact-stack">
          <p>Device vault revision ${window.ManimanSecureStorage.getEnvelope()?.revision || 0} · Cloud vault revision ${cloud.conflictEnvelope.revision}</p>
          <p>Use the cloud copy if it has the changes you want on this device. Maniman keeps an encrypted backup of this device’s copy.</p>
          <form id="useCloudVaultForm" class="workspace-filter-form">
            <label class="field"><span class="field-label">Cloud vault passphrase or recovery key</span><input class="control" name="secret" type="password" maxlength="4096" autocomplete="off" required></label>
            <label class="statement-review-check"><input type="checkbox" name="recovery"> Use recovery key</label>
            <button class="button ghost" type="submit">Use cloud copy on this device</button>
          </form></div></details>` : ""}
      </div>
    `;
  }

  return `
    <form id="cloudAuthForm" class="form-grid">
      <label class="field span-6">
        <span class="field-label">Email</span>
        <input id="cloudEmail" class="control" type="email" autocomplete="email" required>
      </label>
      <label class="field span-6">
        <span class="field-label">Account password</span>
        <input id="cloudPassword" class="control" type="password" autocomplete="current-password" minlength="6" required>
      </label>
      <div class="span-12 row-actions">
        <button class="button" type="submit">Sign in</button>
        ${cloud.google ? '<button id="localGoogleSignInBtn" class="button ghost" type="button">Continue with Google</button>' : ""}
        <button id="cloudSignUpBtn" class="button ghost" type="button">Create account</button>
        <button id="cloudResendBtn" class="button ghost" type="button">Resend confirmation email</button>
      </div>
    </form>
  `;
}

function bindViewEvents() {
  dom.viewRoot.querySelectorAll("[data-jump-view]").forEach((button) => {
    button.addEventListener("click", () => {
      activeView = button.dataset.jumpView;
      if (button.dataset.statementDestination) statementTab = button.dataset.statementDestination;
      if (button.dataset.settingsDestination) settingsPane = button.dataset.settingsDestination;
      state.settings.lastView = activeView;
      rememberDeviceView();
      render();
    });
  });

  if (activeView === "dashboard") bindDashboardEvents();
  if (activeView === "transactions") bindTransactionEvents();
  if (activeView === "stats") {
    bindTransactionReport();
    bindDailyBalanceHistory();
    bindSavedReports();
  }
  if (activeView === "imports") bindImportEvents();
  if (activeView === "budgets") bindBudgetEvents();
  if (activeView === "accounts") bindAccountEvents();
  if (activeView === "goals") bindGoalEvents();
  if (activeView === "bills") bindBillEvents();
  if (activeView === "settings") bindSettingsEvents();
  document.querySelector("[data-game-settings]")?.addEventListener("submit", saveGamePreference);
  document.querySelector("[data-open-game]")?.addEventListener("click", openGameMode);
  if (activeView === "guide") window.ManimanGuide.bind(dom.viewRoot);

  bindTransactionRowActions();
  dom.viewRoot.querySelectorAll("[data-edit-metadata]").forEach(button => button.addEventListener("click", () => {
    openMetadataEditor(button.dataset.editMetadata, button.dataset.metadataId);
  }));
  bindSearchablePickers(dom.viewRoot);
}

const searchablePickers = new WeakMap();
let pickerSequence = 0;

function loadGameMode() {
  if (gameEngine) return Promise.resolve(gameEngine);
  if (gameLoading) return gameLoading;
  const load = (element, url) => new Promise((resolve, reject) => {
    const tag = document.createElement(element);
    if (element === "link") { tag.rel = "stylesheet"; tag.href = url; }
    else tag.src = url;
    tag.onload = resolve;
    tag.onerror = () => { tag.remove(); reject(new Error("Game Mode assets are unavailable.")); };
    document.head.append(tag);
  });
  // A tab can receive updated app code before the next worker takes control.
  // Version the optional files so that worker cannot serve an incompatible view.
  const asset = filename => "game-mode/" + filename + "?v=2";
  gameLoading = Promise.all([
    window.ManimanGameProgress ? null : load("script", asset("progress.js")),
    window.ManimanGameView ? null : load("script", asset("view.js")),
    window.ManimanGameWorkspace ? null : load("script", asset("workspace.js")),
    document.querySelector('link[href="game-mode/view.css?v=2"]') ? null : load("link", asset("view.css")),
    fetch(asset("catalogue-v1.json"), { credentials: "same-origin" }).then(response => {
      if (!response.ok) throw new Error("The badge catalogue is unavailable.");
      return response.json();
    })
  ]).then(([, , , , catalogue]) => {
    gameEngine = window.ManimanGameProgress.createEngine(catalogue);
    return gameEngine;
  }).finally(() => { gameLoading = null; });
  return gameLoading;
}

function gameSourceKeys(transaction) {
  if (transaction.billId) return ["bill:" + transaction.billId + ":" + transaction.date.slice(0, 7)];
  if (transaction.statementEvidence?.length) return transaction.statementEvidence.map(id => "row:" + id);
  return ["entry:" + transaction.id];
}

function gameActivity(next, { recorded = [], reviewed = [], tagged = [], events = [], removed = [] } = {}) {
  if (!next.game || (!next.game.enabled && !removed.length)) return;
  let game = next.game;
  const actions = [...events];
  if (removed.length) {
    const tombstones = { ...game.tombstones };
    for (const transaction of removed) {
      if (!transaction.gameCredit) continue;
      for (const id of gameSourceKeys(transaction)) tombstones[id] = (tombstones[id] || 0) | transaction.gameCredit;
    }
    game = { ...game, tombstones };
  }
  if (!game.enabled) { next.game = game; return; }
  if (recorded.length || reviewed.length || tagged.length) {
    const requests = new Map();
    for (const [ids, bit] of [[recorded, 1], [reviewed, 2], [tagged, 4]]) {
      for (const id of ids) requests.set(id, (requests.get(id) || 0) | bit);
    }
    next.transactions = next.transactions.map(transaction => {
      const proposed = requests.get(transaction.id);
      if (!proposed) return transaction;
      const previous = gameSourceKeys(transaction).reduce((flags, id) => flags | (game.tombstones[id] || 0), transaction.gameCredit || 0);
      const added = proposed & ~previous;
      if (added & 1) actions.push({ kind: "record", date: transaction.date });
      if (added & 2) actions.push({ kind: "review" });
      if (added & 4) actions.push({ kind: "tag" });
      return { ...transaction, gameCredit: previous | proposed };
    });
  }
  const pending = game.pending || [];
  if (!actions.length && !pending.length) { next.game = game; return; }
  if (!gameEngine) {
    next.game = { ...game, pending: [...pending, { at: Date.now(), events: actions }] };
    return;
  }
  for (const item of pending) game = gameEngine.update(game, { events: item.events, now: item.at });
  next.game = gameEngine.update(game, { events: actions });
  delete next.game.pending;
}

async function saveGamePreference(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
  const owner = captureVaultContext();
  const status = form.querySelector("[data-game-settings-status]");
  const submit = form.querySelector("button");
  submit.disabled = true;
  status.hidden = false;
  status.textContent = "Preparing Game Mode…";
  try {
    const enabled = !state.game?.enabled;
    if (enabled) await loadGameMode();
    if (!vaultContextMatches(owner)) return;
    const previous = state.game;
    const zone = String(new FormData(form).get("zone") || "UTC").trim();
    const game = previous ? { ...previous, enabled } : window.ManimanGameProgress.createProgress(zone);
    const next = { ...state, game };
    if (enabled) {
      if (game.pending?.length) gameActivity(next);
      else next.game = gameEngine.update(game);
    }
    await saveLedgerUpdate(next, () => {
      render();
      document.querySelector("[data-game-settings] button")?.focus({ preventScroll: true });
      showToast(enabled ? "Game Mode enabled. Quests and badges are on Overview." : "Game Mode is off.");
    }, () => { status.textContent = "Game Mode could not be saved. Try again."; });
  } catch (error) {
    if (vaultContextMatches(owner)) status.textContent = error instanceof RangeError
      ? "Enter an IANA time zone such as Asia/Kolkata."
      : "Game Mode needs its first catalogue download. Connect and try again.";
  } finally { submit.disabled = false; }
}

function openGameMode(panel = "earned") {
  gamePanel = ["earned", "quests", "catalogue"].includes(panel) ? panel : "earned";
  activeView = "game";
  render();
  const heading = dom.viewRoot.querySelector("h1");
  if (heading) { heading.tabIndex = -1; heading.focus(); }
}

function closeMobileEntry() {
  const dialog = document.querySelector("#mobileEntryDialog");
  if (!dialog) return;
  if (dialog.open) dialog.close();
  dialog.replaceChildren();
}

function openMobileEntry() {
  if (!state || vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
  if (!state.accounts.length) {
    activeView = "accounts";
    render();
    return showToast("Add an account to record a transaction.");
  }
  const dialog = document.querySelector("#mobileEntryDialog");
  if (!dialog || dialog.open) return;
  const owner = captureVaultContext();
  const fromAccount = state.accounts.find(account => account.id === mobileEntryAccountId) || state.accounts[0];
  const accounts = state.accounts.map(account =>
    `<option value="${escapeHtml(account.id)}" ${account.id === fromAccount.id ? "selected" : ""}>${escapeHtml(account.name)}</option>`).join("");
  const currency = escapeHtml(state.settings.currency);
  dialog.innerHTML = `<form class="mobile-entry-form">
    <header class="card-header"><h2 id="mobileEntryTitle" class="card-title">Add transaction</h2>
      <button type="button" class="button ghost icon" data-close-mobile-entry aria-label="Close add transaction"><svg class="ui-icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
    </header>
    <label class="field"><span class="field-label">Amount · ${currency}</span><input name="amount" class="control" type="number" inputmode="decimal" min="0.001" step="any" required></label>
    <label class="field"><span class="field-label">Description</span><input name="description" class="control" type="text" enterkeyhint="done" required></label>
    <div class="mobile-entry-pair">
      <label class="field"><span class="field-label">Type</span><select name="type" class="control"><option value="expense">Expense</option><option value="income">Income</option><option value="transfer">Transfer</option></select></label>
      <label class="field"><span class="field-label">Account</span><select name="account" class="control">${accounts}</select></label>
    </div>
    <label class="field" data-mobile-to hidden><span class="field-label">To account</span><select name="destination" class="control"><option value="">Choose account</option>${accounts}</select></label>
    <details class="mobile-entry-details"><summary>Date &amp; category</summary>
      <div class="mobile-entry-pair">
        <label class="field"><span class="field-label">Date</span><input name="date" class="control" type="date" value="${todayIso()}" required></label>
        <label class="field" data-mobile-category><span class="field-label">Category</span><select name="category" class="control"></select></label>
      </div>
    </details>
    <p role="alert" class="statement-error" hidden></p>
    <button class="button mobile-entry-save" type="submit">Save transaction</button>
  </form>`;
  const form = dialog.querySelector("form");
  const alert = form.querySelector("[role=alert]");
  const to = form.querySelector("[data-mobile-to]");
  const category = form.querySelector("[data-mobile-category]");
  const sync = () => {
    const transfer = form.elements.type.value === "transfer";
    to.hidden = !transfer;
    form.elements.destination.disabled = !transfer;
    form.elements.destination.required = transfer;
    category.hidden = transfer;
    form.elements.category.disabled = transfer;
    form.elements.category.innerHTML = '<option value="">Suggest category</option>' + transactionCategories(form.elements.type.value).map(item =>
      `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join("");
  };
  form.elements.type.addEventListener("change", sync);
  sync();
  let saving = false;
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onclose = () => { if (!dialog.open) dialog.replaceChildren(); };
  form.querySelector("[data-close-mobile-entry]").addEventListener("click", () => { if (!saving) closeMobileEntry(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || !vaultContextMatches(owner)) return;
    const values = new FormData(form);
    const type = values.get("type");
    const description = String(values.get("description")).trim();
    const accountId = values.get("account");
    const date = values.get("date");
    const amount = Number(values.get("amount"));
    const toAccountId = type === "transfer" ? values.get("destination") : "";
    const factor = 10 ** window.ManimanStatement.currencyExponent(state.settings.currency);
    const amountMinor = Math.round(amount * factor);
    const error = !description ? "Enter a description." :
      !Number.isSafeInteger(amountMinor) || amountMinor <= 0 || Math.abs(amount * factor - amountMinor) > 0.000001 ? "Enter a positive amount in the vault currency." :
      !findAccount(accountId) ? "Choose an account." :
      type === "transfer" && (!findAccount(toAccountId) || toAccountId === accountId) ? "Choose two different accounts." :
      !isCalendarDate(date) ? "Choose a valid date." : "";
    if (error) { alert.textContent = error; alert.hidden = false; return; }
    const entry = {
      id: uid("tx"), type, description, accountId, toAccountId, date, amount: amountMinor / factor,
      category: type === "transfer" ? "Transfer" : transactionCategoryName(values.get("category"), state.transactionCategories) || detectCategory(description, type),
      note: "", tags: detectTags(description), billId: null, importBatchId: ""
    };
    saving = true;
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    try {
      if (!await addTransactions([entry], { reviewed: values.get("category") ? [entry.id] : [] })) {
        if (vaultContextMatches(owner)) { alert.textContent = "Save failed. Try again."; alert.hidden = false; }
        return;
      }
      if (!vaultContextMatches(owner)) return;
      mobileEntryAccountId = accountId;
      closeMobileEntry();
      render();
      showToast("Transaction saved.");
    } finally {
      saving = false;
      submit.disabled = false;
    }
  });
  dialog.showModal();
  form.elements.amount.focus();
}

function mountGameMode() {
  const slot = document.querySelector("[data-game-slot]");
  if (!slot || !state.game?.enabled || !window.ManimanSecureStorage?.isUnlocked()) return;
  if (!gameEngine) {
    if (activeView === "game") slot.innerHTML = '<p class="muted section-gap-small" role="status">Loading Game Mode…</p>';
    loadGameMode().then(() => { if (slot.isConnected) mountGameMode(); }).catch(() => {
      if (!slot.isConnected) return;
      if (activeView === "game") {
        slot.innerHTML = '<p class="muted" role="status">Game Mode catalogue is unavailable.</p><button class="button ghost" type="button">Retry</button>';
        slot.querySelector("button").addEventListener("click", mountGameMode);
      }
    });
    return;
  }
  window.ManimanGameWorkspace.mount(slot);
}

function focusPicker(control, options) {
  if (!control) return;
  const picker = searchablePickers.get(control);
  picker?.sync();
  (picker?.input || control).focus(options);
}

function bindSearchablePickers(root) {
  root.querySelectorAll("select[data-picker]").forEach(select => {
    if (searchablePickers.has(select)) return;
    const fieldLabel = select.closest(".field")?.querySelector(".field-label");
    const explicitLabel = select.getAttribute("aria-label");
    const label = explicitLabel || fieldLabel?.textContent.trim() || select.dataset.picker;
    const id = `picker-options-${++pickerSequence}`;
    const wrapper = document.createElement("span");
    wrapper.className = "search-picker";
    wrapper.innerHTML = `<input class="control search-picker-input" type="text" role="combobox" autocomplete="off"
      aria-autocomplete="list" aria-expanded="false" aria-controls="${id}">
      <span class="search-picker-chevron" aria-hidden="true">${actionIcon("chevron-down")}</span>
      <span class="search-picker-menu" hidden><span id="${id}" role="listbox"></span>
        <span class="search-picker-empty muted" role="status" hidden>No matching options</span></span>`;
    select.before(wrapper);
    wrapper.append(select);
    select.hidden = true;
    const input = wrapper.querySelector("input");
    const menu = wrapper.querySelector(".search-picker-menu");
    const listbox = wrapper.querySelector("[role=listbox]");
    const empty = wrapper.querySelector(".search-picker-empty");
    if (fieldLabel && !explicitLabel) {
      fieldLabel.id ||= `${id}-label`;
      input.setAttribute("aria-labelledby", fieldLabel.id);
      listbox.setAttribute("aria-labelledby", fieldLabel.id);
    } else {
      input.setAttribute("aria-label", label);
      listbox.setAttribute("aria-label", label);
    }
    if (select.required) input.setAttribute("aria-required", "true");
    let choices = [];
    let active = -1;

    function sync() {
      input.disabled = select.disabled;
      if (menu.hidden) input.value = select.selectedOptions[0]?.textContent.trim() || "";
    }

    function highlight(index) {
      active = index;
      for (const [i, option] of Array.from(listbox.children).entries()) {
        option.setAttribute("aria-selected", String(i === index));
      }
      const option = listbox.children[index];
      if (option) {
        input.setAttribute("aria-activedescendant", option.id);
        option.scrollIntoView({ block: "nearest", inline: "nearest" });
      } else input.removeAttribute("aria-activedescendant");
    }

    function showOptions() {
      const search = text => text.toLowerCase().replace(/[-\s]+/g, " ");
      const query = search(input.value.trim());
      const options = Array.from(select.options).filter(option => !option.disabled && !option.hidden);
      choices = options.map(option => ({ value: option.value, label: option.textContent.trim() }))
        .filter(option => search(option.label).includes(query));
      const name = select.hasAttribute("data-create-tag") ? cleanTagName(input.value) : "";
      if (name && name.length <= 60 && !state.tags.some(tag => tag.name === name)) choices.push({ name, label: `Create “${name}”` });
      listbox.replaceChildren(...choices.map((choice, index) => {
        const element = document.createElement("span");
        element.id = `${id}-${index}`;
        element.dataset.pickerIndex = String(index);
        element.setAttribute("role", "option");
        if (choice.name) element.className = "search-picker-create";
        element.textContent = choice.label;
        return element;
      }));
      empty.hidden = choices.length > 0;
      highlight(-1);
    }

    function open(keepQuery = false) {
      if (input.disabled || !menu.hidden) return;
      if (!keepQuery) input.value = "";
      input.placeholder = select.dataset.picker;
      menu.hidden = false;
      input.setAttribute("aria-expanded", "true");
      showOptions();
    }

    function close() {
      if (menu.hidden) return;
      menu.hidden = true;
      input.placeholder = "";
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
      sync();
    }

    function choose(index) {
      const choice = choices[index];
      if (!choice) return;
      close();
      if (choice.name) { void createPickerTag(select, choice.name); return; }
      if (select.value === choice.value) return;
      select.value = choice.value;
      input.removeAttribute("aria-invalid");
      sync();
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }

    input.addEventListener("focus", () => { if (menu.hidden) input.select(); });
    input.addEventListener("click", () => open());
    input.addEventListener("input", () => { if (menu.hidden) open(true); else showOptions(); });
    input.addEventListener("blur", close);
    input.addEventListener("keydown", event => {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        open();
        if (choices.length) highlight(active === -1 && event.key === "ArrowUp" ? choices.length - 1 :
          Math.max(0, Math.min(choices.length - 1, active + (event.key === "ArrowDown" ? 1 : -1))));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (menu.hidden) { open(); return; }
        choose(active < 0 && choices.length === 1 ? 0 : active);
      } else if (event.key === "Escape" && !menu.hidden) {
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    });
    menu.addEventListener("mousedown", event => { if (event.target.closest("[data-picker-index]")) event.preventDefault(); });
    menu.addEventListener("click", event => {
      const option = event.target.closest("[data-picker-index]");
      if (!option) return;
      event.preventDefault();
      choose(Number(option.dataset.pickerIndex));
    });
    select.addEventListener("invalid", event => {
      event.preventDefault();
      input.setAttribute("aria-invalid", "true");
      input.focus();
      open();
      showToast(`Choose an option for ${label}.`);
    });
    new MutationObserver(() => { if (menu.hidden) sync(); else showOptions(); })
      .observe(select, { childList: true, subtree: true, attributes: true, attributeFilter: ["disabled", "hidden"] });
    searchablePickers.set(select, { input, sync });
    sync();
  });
}

function bindTransactionRowActions(root = document) {
  root.querySelectorAll("[data-edit-transaction]").forEach((button) => {
    button.addEventListener("click", () => openInlineTransactionEditor(button));
  });

  root.querySelectorAll("[data-delete-transaction]").forEach((button) => {
    button.addEventListener("click", () => deleteTransaction(button.dataset.deleteTransaction));
  });
}

function openInlineTransactionEditor(button) {
  const id = button.dataset.editTransaction;
  const transaction = state.transactions.find(item => item.id === id);
  const row = button.closest("tr, .transaction-row");
  if (!transaction || !row || vaultOperationDepth) return;
  const previous = document.querySelector("[data-inline-transaction-editor]");
  if (previous?.nextElementSibling === row) {
    previous.querySelector('[name="txDescription"]').focus();
    return;
  }
  if (previous) {
    previous.nextElementSibling?.querySelector("[data-edit-transaction]")?.setAttribute("aria-expanded", "false");
    previous.remove();
  }
  const list = row.closest("[data-transaction-context]");
  const context = list?.dataset.transactionContext;
  const scroll = { left: window.scrollX, top: window.scrollY };
  const previousTop = button.getBoundingClientRect().top;
  const table = row.tagName === "TR";
  const editor = document.createElement(table ? "tr" : "div");
  editor.dataset.inlineTransactionEditor = "";
  const observations = (state.statementObservations || []).filter(observation => observation.transactionId === id);
  const panel = `<section class="inline-transaction-editor" aria-label="Edit transaction">
    <h3 class="card-title">Edit transaction</h3>${renderTransactionForm(transaction, observations)}</section>`;
  editor.innerHTML = table ? `<td colspan="${row.cells.length}">${panel}</td>` : panel;
  row.before(editor);
  button.setAttribute("aria-expanded", "true");
  const form = editor.querySelector("form");
  bindTransactionFormFields(form);
  bindSearchablePickers(form);
  const original = form.querySelector("[data-original-statement-description]");
  if (original) bindOriginalStatementDescription(original, observations);
  const accounts = new Map();
  const create = form.querySelector("[data-create-inline-account]");
  let accountForm = null;
  const closeAccountForm = () => { accountForm?.remove(); accountForm = null; };
  form.elements.txType.addEventListener("change", () => {
    if (form.elements.txType.value !== "transfer") closeAccountForm();
  });
  create.addEventListener("click", () => {
    if (accountForm) return accountForm.querySelector("#accountName").focus();
    accountForm = document.createElement("form");
    accountForm.className = "form-grid";
    accountForm.setAttribute("aria-label", "Create receiver account");
    accountForm.innerHTML = `<h4 class="span-12">Create receiver account</h4>${renderAccountFields()}
      <p class="span-12 statement-error" role="alert" hidden></p>
      <div class="span-12 row-actions"><button class="button ghost" type="button" data-dismiss-account>Cancel</button>
        <button class="button" type="submit">Use account</button></div>`;
    form.after(accountForm);
    const read = bindAccountFields(accountForm);
    accountForm.querySelector("[data-dismiss-account]").addEventListener("click", () => { closeAccountForm(); create.focus(); });
    accountForm.addEventListener("submit", event => {
      event.preventDefault();
      const { account, error } = read();
      const existing = [...state.accounts, ...accounts.values()];
      const feedback = accountForm.querySelector("[role=alert]");
      const duplicate = account && existing.some(item => sameMetadataName(item.name, account.name) ||
        account.bankAccountNumber && item.bankAccountNumber === account.bankAccountNumber);
      if (error || duplicate) {
        feedback.textContent = error || "Choose the existing account or enter a unique name and account number.";
        feedback.hidden = false;
        return;
      }
      account.currency = transaction.currency || state.settings.currency;
      accounts.set(account.id, account);
      const picker = form.elements.txToAccount;
      picker.add(new Option(account.name + " (new)", account.id));
      picker.value = account.id;
      closeAccountForm();
      focusPicker(picker);
    });
    accountForm.querySelector("#accountName").focus();
  });
  form.elements.txDescription.focus();
  editor.querySelector("[data-cancel-inline-edit]").addEventListener("click", () => {
    editor.remove();
    button.setAttribute("aria-expanded", "false");
    window.scrollTo({ ...scroll, behavior: "instant" });
    button.focus({ preventScroll: true });
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
    if (accountForm) return accountForm.querySelector("#accountName").focus();
    const selectedAccount = accounts.get(form.elements.txToAccount.value);
    const fields = transactionFromForm(form, id, selectedAccount);
    if (!fields) return;
    const feedback = form.querySelector("[role=alert]");
    const current = state.transactions.find(item => item.id === id);
    if (current !== transaction) {
      feedback.textContent = "This entry changed. Reopen the editor to use its current values.";
      feedback.hidden = false;
      return;
    }
    const nextTransaction = { ...current, ...fields };
    if (Number.isSafeInteger(current.amountMinor) && nextTransaction.amount !== current.amount) {
      const factor = 10 ** window.ManimanStatement.currencyExponent(current.currency || state.settings.currency);
      const minor = Math.round(nextTransaction.amount * factor);
      if (!Number.isSafeInteger(minor) || minor <= 0) return showToast("Enter an amount within the supported range.");
      nextTransaction.amountMinor = minor;
    }
    const next = { ...state, transactions: state.transactions.map(item => item.id === id ? nextTransaction : item), tags: [...state.tags] };
    if (fields.type === "transfer" && selectedAccount) {
      if (!state.accountCategories.some(category => category.id === selectedAccount.categoryId) || state.accounts.some(account =>
        sameMetadataName(account.name, selectedAccount.name) || selectedAccount.bankAccountNumber && account.bankAccountNumber === selectedAccount.bankAccountNumber)) {
        return showToast("Account details changed. Reopen the editor to choose an account.");
      }
      next.accounts = [...state.accounts, selectedAccount];
    }
    ensureTags(nextTransaction.tags, next);
    gameActivity(next, { reviewed: [id], tagged: nextTransaction.tags.length ? [id] : [] });
    const owner = captureVaultContext();
    feedback.hidden = true;
    setVaultOperationBusy(true);
    try {
      await window.ManimanSecureStorage.save(next);
    } catch (_) {
      if (vaultContextMatches(owner)) {
        feedback.textContent = "The changes could not be saved. Your entry is unchanged. Try again.";
        feedback.hidden = false;
      }
      return;
    } finally {
      setVaultOperationBusy(false);
    }
    if (!vaultContextMatches(owner)) return;
    const label = state.tags.find(item => item.id === lastLabelEdit?.labelId);
    if (label && Boolean(current.tags?.includes(label.name)) !== nextTransaction.tags.includes(label.name)) {
      lastLabelEdit.changed = lastLabelEdit.changed.filter(item => item !== id);
      if (!lastLabelEdit.changed.length) lastLabelEdit = null;
    }
    summarizeGameAwards(state, next);
    state = next;
    render();
    window.scrollTo({ ...scroll, behavior: "instant" });
    const restoredList = [...document.querySelectorAll("[data-transaction-context]")].find(item => item.dataset.transactionContext === context);
    const pencils = [...(restoredList?.querySelectorAll("[data-edit-transaction]") || [])];
    const target = pencils.find(item => item.dataset.editTransaction === id) ||
      pencils.reduce((nearest, item) => !nearest ||
        Math.abs(item.getBoundingClientRect().top - previousTop) < Math.abs(nearest.getBoundingClientRect().top - previousTop) ? item : nearest, null) ||
      document.querySelector("#ledgerHeading, #reportDetailHeading") ||
      document.querySelector("#reportRangeForm select") || document.querySelector("#viewRoot h1");
    if (target?.matches("h1")) target.tabIndex = -1;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest" });
    void syncEncryptedState();
    showToast("Entry updated.");
  });
}

function bindDashboardEvents() {
  const form = document.querySelector("#quickAddForm");
  const text = document.querySelector("#quickText");
  const preview = document.querySelector("#quickPreview");
  const clear = document.querySelector("#quickClearBtn");

  const updatePreview = () => {
    const parsed = parseQuickEntries(text.value);
    preview.innerHTML = parsed.length ? parsed.map(renderPreviewItem).join("") : "";
  };

  text.addEventListener("input", updatePreview);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const parsed = parseQuickEntries(text.value);
    if (!parsed.length) {
      showToast("Add an amount to log an entry.");
      return;
    }
    if (!await addTransactions(parsed)) return;
    showToast(`${parsed.length} entr${parsed.length === 1 ? "y" : "ies"} logged.`);
    render();
  });

  clear.addEventListener("click", () => {
    text.value = "";
    updatePreview();
  });
}

let labelReview = null;
let lastLabelEdit = null;

function labelMatchPhrase(value) {
  const phrase = String(value || "").normalize("NFKC").toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(" ") || "";
  const generic = /^(payment|transfer|upi|imps|neft|rtgs|debit|credit|purchase|transaction|online|bank|to|from|ref|reference|[0-9]+)$/;
  return phrase.split(" ").some(word => word && !generic.test(word)) ? phrase : "";
}

function labelRuleMatches(rule, description, counterparties = []) {
  const phrase = labelMatchPhrase(rule.phrase);
  if (!phrase) return false;
  if (rule.field === "counterparty") return counterparties.some(value => labelMatchPhrase(value) === phrase);
  return ` ${labelMatchPhrase(description)} `.includes(` ${phrase} `);
}

function statementLabelSuggestions(ledger, profile, row) {
  if (!ledger.labelRules?.length) return [];
  const counterparties = window.ManimanStatement.extractNarrationDetails(profile, row.description)
    .filter(detail => detail.field === "counterparty").map(detail => detail.value);
  const suggestions = new Map();
  for (const rule of ledger.labelRules) {
    const label = ledger.tags.find(item => item.id === rule.labelId);
    if (label && !suggestions.has(label.id) && labelRuleMatches(rule, row.description, counterparties)) {
      suggestions.set(label.id, { ...rule, label });
    }
  }
  return [...suggestions.values()];
}

function renameOrCreateLabel(ledger, id, rawName) {
  const name = cleanTagName(rawName);
  const label = ledger.tags.find(tag => tag.id === id);
  if (!name || name.length > 60 || ledger.tags.some(tag => tag.name === name && tag.id !== id) || id && !label) return null;
  if (!label) {
    const created = { id: uid("tag"), name, color: "#6b7280", keywords: [], manualOnly: true };
    ledger.tags.push(created);
    return created.id;
  }
  if (label.name !== name) rewriteTransactionMetadata(ledger, tx => {
    if (!tx.tags?.includes(label.name)) return false;
    tx.tags = [...new Set(tx.tags.map(tag => tag === label.name ? name : tag))];
    return true;
  });
  label.name = name;
  return id;
}

function rewriteTransactionMetadata(ledger, rewrite) {
  const updateSnapshot = snapshot => {
    let original;
    try { original = JSON.parse(snapshot); } catch (_) { return snapshot; }
    return original && rewrite(original) ? stableStatementStringify(original) : snapshot;
  };
  for (const tx of ledger.transactions) {
    rewrite(tx);
    if (tx.statementOrigin?.snapshot) tx.statementOrigin.snapshot = updateSnapshot(tx.statementOrigin.snapshot);
  }
  for (const batch of ledger.importBatches || []) {
    if (batch.kind !== "statement") continue;
    for (const [id, snapshot] of Object.entries(batch.transactionSnapshots || {})) {
      batch.transactionSnapshots[id] = updateSnapshot(snapshot);
    }
  }
}

const metadataLabels = { accounts: "account", accountCategories: "account category", transactionCategories: "transaction category", tags: "tag" };

function sameMetadataName(first, second) {
  return typeof first === "string" && typeof second === "string" && first.toLowerCase() === second.toLowerCase();
}

function categoryTypeEditable(ledger, category) {
  if (DEFAULT_TRANSACTION_CATEGORIES.some(item => item.id === category.id)) return false;
  const referenced = item => sameMetadataName(item.category, category.name);
  return !ledger.transactions.some(tx => tx.type === category.type && referenced(tx)) &&
    (category.type !== "expense" || !ledger.budgets.some(referenced) && !ledger.bills.some(referenced));
}

function buildMetadataEdit(ledger, collection, id, values) {
  const existing = Object.hasOwn(metadataLabels, collection) && ledger[collection].find(item => item.id === id);
  if (!existing) return { error: "This item is no longer available." };
  const name = collection === "tags" ? cleanTagName(values.name) : String(values.name || "").trim();
  const color = values.color;
  const type = collection === "transactionCategories" ? values.type || existing.type : null;
  if (!name || name.length > (collection === "tags" ? 60 : 16000) || !/^#[\da-f]{6}$/i.test(color || "")) {
    return { error: "Enter a valid name and color." };
  }
  if (ledger[collection].some(item => item.id !== id && sameMetadataName(item.name, name) &&
      (!type || item.type === type))) return { error: "That name is already in use." };
  if (type && (!["expense", "income"].includes(type) || type !== existing.type && !categoryTypeEditable(ledger, existing))) {
    return { error: "Keep the current type for a default category or one that is in use." };
  }
  if (collection === "accounts") {
    const account = { ...existing, name, color, categoryId: values.categoryId };
    if (!ledger.accountCategories.some(item => item.id === account.categoryId)) return { error: "Choose an account category." };
    if (account.bankAccountNumber && !isBankAccount(account)) return { error: "Choose a bank category to retain the saved account number." };
    if (account.creditLimit && !isCreditAccount(account)) return { error: "Choose a credit account category to retain the saved limit." };
    return { next: { ...ledger, accounts: ledger.accounts.map(item => item.id === id ? account : item) } };
  }
  if (collection === "accountCategories") {
    if (!["payment", "asset"].includes(values.kind)) return { error: "Choose Payment or Asset." };
    const item = { ...existing, name, color, kind: values.kind };
    return { next: { ...ledger, accountCategories: ledger.accountCategories.map(category => category.id === id ? item : category) } };
  }
  const next = JSON.parse(JSON.stringify(ledger));
  const edited = next[collection].find(item => item.id === id);
  const keywords = normalizeKeywordInput(values.keywords);
  if (collection === "tags") {
    if (!renameOrCreateLabel(next, id, name)) return { error: "Choose a valid tag name that is not in use." };
    Object.assign(edited, { color, keywords });
    if (values.autoTag) delete edited.manualOnly;
    else edited.manualOnly = true;
    return { next };
  }
  if (existing.name !== name) {
    rewriteTransactionMetadata(next, tx => {
      if (tx.type !== existing.type || !sameMetadataName(tx.category, existing.name)) return false;
      tx.category = name;
      return true;
    });
    if (existing.type === "expense") {
      for (const item of [...next.budgets, ...next.bills]) {
        if (sameMetadataName(item.category, existing.name)) item.category = name;
      }
    }
  }
  Object.assign(edited, { name, type, color, keywords });
  return { next };
}

function metadataEditButton(collection, item, text = "") {
  const label = `Edit ${metadataLabels[collection]} ${item.name}`;
  return `<button class="button ghost ${text ? "" : "small icon"}" type="button" data-edit-metadata="${collection}" data-metadata-id="${escapeHtml(item.id)}"
    aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${text || actionIcon("pencil")}</button>`;
}

function renderMetadataList(collection, title, open = false) {
  return `<details class="format-help metadata-list section-gap-small" data-metadata-list="${collection}" ${open ? "open" : ""}>
    <summary>${title}</summary><ul>${state[collection].map(item => `<li><span>${escapeHtml(item.name)}
      ${item.type || item.kind ? `<small class="muted"> · ${escapeHtml(titleCase(item.type || item.kind))}</small>` : ""}</span>
      ${metadataEditButton(collection, item)}</li>`).join("")}</ul></details>`;
}

async function saveLedgerUpdate(next, onSaved, onFailure) {
  if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return false;
  const owner = captureVaultContext();
  setVaultOperationBusy(true);
  try {
    await window.ManimanSecureStorage.save(next);
  } catch (_) {
    if (vaultContextMatches(owner)) onFailure();
    return false;
  } finally {
    setVaultOperationBusy(false);
  }
  if (!vaultContextMatches(owner)) return false;
  summarizeGameAwards(state, next);
  state = next;
  onSaved();
  void syncEncryptedState();
  return true;
}

function openMetadataEditor(collection, id) {
  const item = Object.hasOwn(metadataLabels, collection) && state[collection].find(entry => entry.id === id);
  if (!item || vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
  const account = collection === "accounts";
  const accountCategory = collection === "accountCategories";
  const transactionCategory = collection === "transactionCategories";
  const tag = collection === "tags";
  const fields = account ? `<label class="field"><span class="field-label">Category</span><select class="control" name="categoryId">
    ${accountCategoryOptions(item.categoryId)}</select></label>` :
    accountCategory ? `<label class="field"><span class="field-label">Kind</span><select class="control" name="kind">
      <option value="payment">Payment</option><option value="asset" ${item.kind === "asset" ? "selected" : ""}>Asset</option></select></label>` :
    transactionCategory ? `<label class="field"><span class="field-label">Type</span><select class="control" name="type" ${categoryTypeEditable(state, item) ? "" : "disabled"}>
      <option value="expense">Expense</option><option value="income" ${item.type === "income" ? "selected" : ""}>Income</option></select></label>` : "";
  const color = /^#[\da-f]{3}$/i.test(item.color || "") ? "#" + [...item.color.slice(1)].map(char => char.repeat(2)).join("") : item.color;
  const dialog = document.createElement("dialog");
  dialog.className = "metadata-editor-dialog";
  dialog.setAttribute("aria-labelledby", "metadataEditorTitle");
  dialog.innerHTML = `<form class="stack compact-stack">
    <h2 id="metadataEditorTitle" class="card-title">Edit ${metadataLabels[collection]}</h2>
    <label class="field"><span class="field-label">Name</span><input name="name" class="control" value="${escapeHtml(item.name)}" ${tag ? 'maxlength="60"' : ""} required autofocus></label>
    ${fields}
    <label class="field"><span class="field-label">Color</span><input name="color" class="control" type="color" value="${escapeHtml(color)}"></label>
    ${tag || transactionCategory ? `<label class="field"><span class="field-label">Keywords</span>
      <input class="control" name="keywords" value="${escapeHtml((item.keywords || []).join(", "))}" placeholder="Separate with commas"></label>` : ""}
    ${tag ? `<label class="statement-review-check"><input type="checkbox" name="autoTag" ${item.manualOnly ? "" : "checked"}> Suggest automatically in new entries</label>` : ""}
    <p class="statement-error" role="alert" hidden></p>
    <div class="row-actions"><button class="button ghost" type="button" data-cancel-metadata>Cancel</button><button class="button" type="submit">Save changes</button></div>
  </form>`;
  const form = dialog.querySelector("form");
  const error = message => {
    const feedback = form.querySelector("[role=alert]");
    feedback.textContent = message;
    feedback.hidden = false;
  };
  form.querySelector("[data-cancel-metadata]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", event => { if (vaultOperationDepth) event.preventDefault(); });
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
    if (state[collection].find(entry => entry.id === id) !== item) return error("This item changed. Reopen the editor to review its current values.");
    const change = buildMetadataEdit(state, collection, id, Object.fromEntries(new FormData(form)));
    if (change.error) return error(change.error);
    const submit = form.querySelector("[type=submit]");
    submit.disabled = true;
    form.querySelector("[data-cancel-metadata]").disabled = true;
    await saveLedgerUpdate(change.next, () => {
      if (tag && ledgerView.tag === `tag:${item.name}`) {
        ledgerView.tag = `tag:${state.tags.find(entry => entry.id === id).name}`;
      }
      dialog.close();
      render();
      const list = [...document.querySelectorAll("[data-metadata-list]")].find(entry => entry.dataset.metadataList === collection);
      if (list) list.open = true;
      [...document.querySelectorAll("[data-edit-metadata]")].find(button => button.dataset.editMetadata === collection &&
        button.dataset.metadataId === id)?.focus({ preventScroll: true });
      showToast(`${titleCase(metadataLabels[collection])} saved.`);
    }, () => error("The changes could not be saved. Try again."));
    submit.disabled = false;
    form.querySelector("[data-cancel-metadata]").disabled = false;
  });
  dom.viewRoot.append(dialog);
  dialog.showModal();
}

function changeTransactionLabels(ledger, labelId, ids, add) {
  const label = ledger.tags.find(tag => tag.id === labelId);
  if (!label) return [];
  const changed = [];
  for (const tx of ledger.transactions) {
    const tags = tx.tags || [];
    if (!ids.has(tx.id) || tags.includes(label.name) === add) continue;
    tx.tags = add ? [...tags, label.name] : tags.filter(tag => tag !== label.name);
    changed.push(tx.id);
  }
  return changed;
}

function labelReviewMatches(ledger, review) {
  if (!review.phrase) return sortedTransactions(ledger.transactions);
  const counterparties = new Map();
  if (review.field === "counterparty") {
    for (const observation of ledger.statementObservations || []) {
      const entries = counterparties.get(observation.transactionId) || [];
      for (const detail of observation.narrationDetails || []) {
        if (detail.field === "counterparty") entries.push(detail.value);
      }
      counterparties.set(observation.transactionId, entries);
    }
  }
  return sortedTransactions(ledger.transactions).filter(tx => labelRuleMatches(review, tx.description, counterparties.get(tx.id)));
}

function renderLabelManager() {
  const review = labelReview;
  const label = state.tags.find(item => item.id === review?.labelId);
  const showingMatches = review && label && review.previewed !== false;
  const matches = showingMatches ? labelReviewMatches(state, review) : [];
  const start = (review?.page || 0) * 30;
  const displayed = matches.slice(start, start + 30);
  return `<section id="manageTags" class="card stack" aria-labelledby="transaction-tool-tags" ${activeTransactionTool === "tags" ? "" : "hidden"}>
    <form id="labelPreviewForm" class="workspace-filter-form">
      <label class="field"><span class="field-label">Choose or create a tag</span><select name="label" data-picker="Search or name a tag" data-create-tag class="control" required>
        ${tagPickerOptions(label?.id, "Choose a tag")}</select></label>
      <label class="field"><span class="field-label">Match field</span><select name="field" class="control">
        <option value="description">Description phrase</option><option value="counterparty" ${review?.field === "counterparty" ? "selected" : ""}>Counterparty</option>
      </select></label>
      <label class="field"><span class="field-label">Find similar transactions</span>
        <input name="phrase" class="control" maxlength="120" value="${escapeHtml(review?.phrase || "")}" placeholder="All transactions if blank"></label>
      <button class="button" type="submit">Preview matches</button>
      <button class="button ghost" type="button" id="clearLabelSearch">Clear search</button>
    </form>
    <div class="row-actions">
      ${label ? metadataEditButton("tags", label, "Edit selected tag") : ""}
      <button class="button ghost small" type="button" data-jump-view="settings" data-settings-destination="categories">Categories &amp; tags</button>
    </div>
    ${showingMatches ? `<div>
      <p class="muted">${matches.length} matching transactions${review.phrase ? ` · ${review.field === "counterparty" ? "Counterparty" : "Description"} · ${escapeHtml(maskNarratedAccountNumbers(review.phrase))}` : ""}</p>
      <div class="row-actions"><button class="button ghost small" id="selectLabelRows" type="button" ${displayed.length ? "" : "disabled"}>Select shown</button>
      <span id="selectedLabelCount" aria-live="polite">${review.selected.size} selected</span></div>
      <ul>${displayed.map(tx => `<li><label class="statement-review-check"><input type="checkbox" data-label-transaction="${escapeHtml(tx.id)}" ${review.selected.has(tx.id) ? "checked" : ""}>
        ${formatDate(tx.date)} · ${formatMoney(tx.amount)} · ${escapeHtml(maskNarratedAccountNumbers(tx.description))}${tx.tags?.includes(label.name) ? " · tagged" : ""}</label></li>`).join("")}</ul>
      <div class="row-actions">
        <button class="button ghost small" data-label-page="-1" type="button" ${start ? "" : "disabled"}>Previous</button>
        <button class="button ghost small" data-label-page="1" type="button" ${start + 30 < matches.length ? "" : "disabled"}>Next</button>
        <button class="button small" type="button" data-change-label="add">Add tag to selected</button>
        <button class="button ghost small" type="button" data-change-label="remove">Remove tag from selected</button>
        ${review.phrase ? '<button class="button ghost small" type="button" id="saveLabelRule">Save for future suggestions</button>' : ""}
      </div>
    </div>` : ""}
    ${lastLabelEdit ? '<button class="button ghost small" type="button" id="undoLabelEdit">Undo last bulk tag edit</button>' : ""}
    </section>`;
}

function saveLabelChange(next, onSaved, message) {
  return saveLedgerUpdate(next, () => {
    onSaved();
    render();
    showToast(message);
  }, () => showToast("Could not save tag changes. The ledger is unchanged."));
}

async function createPickerTag(select, name) {
  const next = { ...state, tags: [...state.tags] };
  const id = renameOrCreateLabel(next, "", name);
  if (!id) return showToast("Use a unique tag name of up to 60 characters.");
  await saveLedgerUpdate(next, () => {
    if (select.isConnected) {
      select.add(new Option(name, id));
      const filter = document.querySelector("#txFilterTag");
      if (filter && !Array.from(filter.options).some(option => option.value === `tag:${name}`)) {
        filter.add(new Option(name, `tag:${name}`));
      }
      select.value = id;
      focusPicker(select, { preventScroll: true });
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    showToast("Tag created.");
  }, () => showToast("The tag could not be saved. Try again."));
}

function bindLabelManager() {
  const preview = document.querySelector("#labelPreviewForm");
  preview?.elements.label.addEventListener("change", event => {
    labelReview = { labelId: event.target.value, field: preview.elements.field.value,
      phrase: preview.elements.phrase.value, page: 0, selected: new Set(), previewed: false };
    render();
    focusPicker(document.querySelector("#labelPreviewForm").elements.label, { preventScroll: true });
  });
  document.querySelector("#labelPreviewForm")?.addEventListener("submit", event => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const phrase = String(form.get("phrase")).trim();
    if (phrase && !labelMatchPhrase(phrase)) return showToast("Use a specific description phrase or counterparty.");
    labelReview = { labelId: form.get("label"), field: form.get("field"), phrase, page: 0, selected: new Set() };
    render();
  });
  document.querySelector("#clearLabelSearch")?.addEventListener("click", () => {
    const { label, field } = document.querySelector("#labelPreviewForm").elements;
    labelReview = { labelId: label.value, field: field.value, phrase: "", page: 0, selected: new Set(), previewed: false };
    render();
    document.querySelector("#labelPreviewForm").elements.phrase.focus({ preventScroll: true });
  });
  const toggle = input => {
    if (input.checked) labelReview.selected.add(input.dataset.labelTransaction);
    else labelReview.selected.delete(input.dataset.labelTransaction);
    document.querySelector("#selectedLabelCount").textContent = `${labelReview.selected.size} selected`;
  };
  document.querySelectorAll("[data-label-transaction]").forEach(input => input.addEventListener("change", () => toggle(input)));
  document.querySelector("#selectLabelRows")?.addEventListener("click", () => {
    document.querySelectorAll("[data-label-transaction]").forEach(input => { input.checked = true; toggle(input); });
  });
  document.querySelectorAll("[data-label-page]").forEach(button => button.addEventListener("click", () => {
    labelReview.page += Number(button.dataset.labelPage);
    render();
  }));
  document.querySelectorAll("[data-change-label]").forEach(button => button.addEventListener("click", () => {
    const { labelId, selected } = labelReview;
    const matching = new Set(labelReviewMatches(state, labelReview).map(tx => tx.id));
    const eligible = new Set([...selected].filter(id => matching.has(id)));
    const next = JSON.parse(JSON.stringify(state));
    const add = button.dataset.changeLabel === "add";
    const changed = changeTransactionLabels(next, labelId, eligible, add);
    if (!changed.length) return showToast("No selected transactions need that tag change.");
    if (!add && !confirmDestructiveAction("Remove tag from transactions?", `The tag will be removed from ${changed.length} selected entries.`)) return;
    if (add) gameActivity(next, { tagged: changed });
    saveLabelChange(next, () => { lastLabelEdit = { labelId, changed, add }; },
      `Updated tags on ${changed.length} transactions.`);
  }));
  document.querySelector("#undoLabelEdit")?.addEventListener("click", () => {
    const { labelId, changed, add } = lastLabelEdit;
    const next = JSON.parse(JSON.stringify(state));
    const affected = changeTransactionLabels(next, labelId, new Set(changed), !add);
    if (add && affected.length && !confirmDestructiveAction("Undo tag changes?", `This removes the tag from ${affected.length} entries.`)) return;
    saveLabelChange(next, () => { lastLabelEdit = null; }, "Bulk tag change undone.");
  });
  document.querySelector("#saveLabelRule")?.addEventListener("click", () => {
    const { labelId, field, phrase } = labelReview;
    const next = JSON.parse(JSON.stringify(state));
    next.labelRules ||= [];
    if (next.labelRules.some(rule => rule.labelId === labelId && rule.field === field &&
        labelMatchPhrase(rule.phrase) === labelMatchPhrase(phrase))) return showToast("This suggestion rule is already saved.");
    next.labelRules.push({ labelId, field, phrase });
    saveLabelChange(next, () => {}, "Rule saved for future statement review.");
  });
}

function bindTransactionFormFields(form) {
  const { txType, txCategory } = form.elements;
  txType.addEventListener("change", () => {
    const transfer = txType.value === "transfer";
    form.querySelector("[data-tx-transfer-field]").hidden = !transfer;
    form.querySelector("[data-tx-category-field]").hidden = transfer;
    form.querySelector("[data-tx-account-label]").textContent = transfer ? "From account" : "Account";
    if (!transfer) txCategory.innerHTML = categoryOptions(txType.value, defaultCategory(txType.value));
  });
}

function bindTransactionEvents() {
  bindLabelManager();
  bindAssignmentRules();
  document.querySelectorAll("[data-transaction-tool]").forEach(button => button.addEventListener("click", () => {
    const tool = button.dataset.transactionTool;
    showTransactionTool(activeTransactionTool === tool ? "" : tool);
  }));
  document.querySelectorAll("[data-select-transfer-merge]").forEach(button => button.addEventListener("click", () => {
    const ids = JSON.parse(button.dataset.selectTransferMerge);
    ledgerBulk = { key: ledgerBulkKey(), selected: new Set(ids), transferMerge: true, keepId: "", error: "",
      suggestionKey: ids.length === 2 ? transferPairKey(ids) : "" };
    activeTransactionTool = "";
    render();
    const heading = document.querySelector("#ledgerHeading");
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: "start" });
  }));
  document.querySelectorAll("[data-transfer-cleanup-page]").forEach(button => button.addEventListener("click", () => {
    transferCleanupPage = Number(button.dataset.transferCleanupPage);
    render();
    focusTransferCleanup();
  }));
  document.querySelectorAll("[data-reconcile-transfer]").forEach(button => button.addEventListener("click", () => {
    const [debitId, creditId] = JSON.parse(button.dataset.reconcileTransfer);
    void commitTransferCleanup(debitId, creditId);
  }));
  document.querySelectorAll("[data-reject-transfer]").forEach(button => button.addEventListener("click", () => {
    void rejectTransferSuggestion(JSON.parse(button.dataset.rejectTransfer));
  }));
  const form = document.querySelector("#transactionForm");
  bindTransactionFormFields(form);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const tx = transactionFromForm(form);
    if (!tx) return;
    if (!await addTransactions([{ ...tx, billId: null, importBatchId: "" }], { tagged: tx.tags.length ? [tx.id] : [] })) return;
    showToast("Entry added.");
    render();
  });

  const search = document.querySelector("#txSearch");
  const period = document.querySelector("#txLedgerPeriod");
  const type = document.querySelector("#txFilterType");
  const account = document.querySelector("#txFilterAccount");
  const tag = document.querySelector("#txFilterTag");
  const sort = document.querySelector("#txLedgerSort");
  const list = document.querySelector("#transactionList");
  const count = document.querySelector("#ledgerResultCount");
  const bulk = document.querySelector("#ledgerBulkPanel");
  const activeFilters = document.querySelector("#ledgerActiveFilters");
  const clearSearch = document.querySelector("#clearLedgerSearch");
  let result = currentLedgerResult();
  const refreshBulk = focus => {
    if (!bulk) return;
    bulk.innerHTML = renderLedgerBulkPanel(result);
    bindSearchablePickers(bulk);
    if (focus) focusPicker(bulk.querySelector(focus), { preventScroll: true });
  };
  const refresh = () => {
    result = currentLedgerResult();
    list.innerHTML = renderLedgerResults(result);
    count.innerHTML = ledgerResultCount(result);
    if (activeFilters) activeFilters.innerHTML = renderLedgerFilterSummary();
    if (clearSearch) clearSearch.hidden = !ledgerView.query;
    sort.value = `${ledgerView.sort}-${ledgerView.direction}`;
    bindTransactionRowActions(list);
    refreshBulk();
  };
  const filter = () => {
    Object.assign(ledgerView, { query: search.value, scope: period.value, type: type.value, account: account.value,
      tag: tag.value, page: 0 });
    refresh();
  };
  search.addEventListener("input", filter);
  clearSearch?.addEventListener("click", () => {
    search.value = "";
    filter();
    search.focus();
  });
  activeFilters?.addEventListener("click", event => {
    const clear = event.target.closest("[data-clear-ledger-filter]");
    const reset = event.target.closest("[data-reset-ledger-filters]");
    if (!clear && !reset) return;
    const controls = { scope: period, type, account, tag };
    const fieldToClear = reset ? null : clear.dataset.clearLedgerFilter;
    if (reset || fieldToClear === "ruleMatch") {
      ledgerView.ruleMatch = null;
      ledgerView.ruleName = "";
    }
    const fields = reset ? Object.keys(controls) : fieldToClear === "ruleMatch" ? [] : [fieldToClear];
    for (const field of fields) {
      controls[field].value = defaultLedgerView[field];
      searchablePickers.get(controls[field])?.sync();
    }
    filter();
    search.focus();
  });
  for (const select of [period, type, account, tag]) select.addEventListener("change", filter);
  sort.addEventListener("change", () => {
    const [field, direction] = sort.value.split("-");
    Object.assign(ledgerView, { sort: field, direction, page: 0 });
    refresh();
  });
  list.addEventListener("click", event => {
    const order = event.target.closest("[data-ledger-sort]");
    if (order) {
      const field = order.dataset.ledgerSort;
      const direction = ledgerView.sort === field && ledgerView.direction === "desc" ? "asc" : "desc";
      Object.assign(ledgerView, { sort: field, direction, page: 0 });
      refresh();
      list.querySelector(`[data-ledger-sort="${field}"]`)?.focus({ preventScroll: true });
    }
    const page = event.target.closest("[data-ledger-page]");
    if (page) {
      ledgerView.page += Number(page.dataset.ledgerPage);
      refresh();
      const heading = document.querySelector("#ledgerHeading");
      heading.focus({ preventScroll: true });
      heading.scrollIntoView({ block: "start" });
    }
  });
  if (bulk) bindLedgerBulk(bulk, list, refresh, refreshBulk);
}

function bindLedgerBulk(panel, list, refresh, refreshBulk) {
  const updateSelection = () => {
    ledgerBulk.preview = null;
    ledgerBulk.error = "";
    if (ledgerBulk.transferMerge && !ledgerBulk.selected.has(ledgerBulk.keepId)) ledgerBulk.keepId = "";
    list.querySelectorAll("[data-bulk-row]").forEach(input => { input.checked = ledgerBulk.selected.has(input.dataset.bulkRow); });
  };
  list.addEventListener("change", event => {
    const id = event.target.dataset.bulkRow;
    if (!ledgerBulk || !id) return;
    if (ledgerBulk.transferMerge && event.target.checked && ledgerBulk.selected.size === 2) {
      event.target.checked = false;
      ledgerBulk.error = "Clear or unselect an entry before selecting another.";
      return refreshBulk();
    }
    if (event.target.checked) ledgerBulk.selected.add(id);
    else ledgerBulk.selected.delete(id);
    updateSelection();
    refreshBulk();
  });
  panel.addEventListener("change", event => {
    if (ledgerBulk?.transferMerge && event.target.name === "transferKeep") {
      ledgerBulk.keepId = event.target.value;
      panel.querySelector("#applyManualTransferMerge").value = ledgerBulk.keepId;
      return;
    }
    if (!ledgerBulk || !event.target.name || !event.target.closest("#ledgerBulkForm")) return;
    const { name, value } = event.target;
    ledgerBulk.options[name] = value;
    ledgerBulk.preview = null;
    ledgerBulk.error = "";
    refreshBulk(`[name="${name}"]`);
  });
  panel.addEventListener("submit", event => {
    event.preventDefault();
    if (!ledgerBulk) return;
    const plan = buildLedgerBulkPlan(state, ledgerView, ledgerBulk.selected, ledgerBulk.options);
    ledgerBulk.preview = plan.changes || null;
    ledgerBulk.error = plan.error || "";
    refreshBulk(plan.changes ? "#applyLedgerBulk" : "#ledgerBulkForm button");
  });
  panel.addEventListener("click", async event => {
    if (vaultOperationDepth || !window.ManimanSecureStorage?.isUnlocked()) return;
    const id = event.target.closest("button")?.id;
    switch (id) {
      case "saveAssignmentFromBulk":
        if (ledgerBulk && !ledgerBulk.options.transferAccountId && !ledgerBulk.options.removeTag) editAssignmentRule(newAssignmentRule(ledgerBulk.options));
        break;
      case "startLedgerBulk":
        ledgerBulk = { key: ledgerBulkKey(), selected: new Set(), options: {}, preview: null, error: "" };
        refresh();
        panel.querySelector("#selectShownBulk")?.focus({ preventScroll: true });
        break;
      case "cancelLedgerBulk":
        ledgerBulk = null;
        refresh();
        panel.querySelector("#startLedgerBulk")?.focus({ preventScroll: true });
        break;
      case "selectShownBulk":
        list.querySelectorAll("[data-bulk-row]").forEach(input => ledgerBulk.selected.add(input.dataset.bulkRow));
        updateSelection();
        refreshBulk("#selectShownBulk");
        break;
      case "clearLedgerBulk":
        ledgerBulk.selected.clear();
        if (ledgerBulk.transferMerge) ledgerBulk.keepId = "";
        updateSelection();
        refreshBulk(ledgerBulk.transferMerge ? "#cancelLedgerBulk" : "#selectShownBulk");
        break;
      case "applyManualTransferMerge": {
        if (!ledgerBulk?.transferMerge || ledgerBulk.selected.size !== 2) return;
        const [first, second] = ledgerBulk.selected;
        await commitTransferCleanup(first, second, event.target.closest("button").value);
        break;
      }
      case "rejectReviewedTransfer": {
        if (!ledgerBulk?.transferMerge) return;
        const ids = [...ledgerBulk.selected];
        if (ledgerBulk.suggestionKey === transferPairKey(ids)) await rejectTransferSuggestion(ids);
        break;
      }
      case "applyLedgerBulk": {
        const plan = buildLedgerBulkPlan(state, ledgerView, ledgerBulk.selected, ledgerBulk.options);
        if (!plan.changes || ledgerBulk.key !== ledgerBulkKey() ||
            stableStatementStringify(plan.changes) !== stableStatementStringify(ledgerBulk.preview)) {
          ledgerBulk.preview = null;
          ledgerBulk.error = "The entries or choices changed. Preview the changes again.";
          return refreshBulk("#ledgerBulkForm button");
        }
        if (plan.changes.some(change => change.tags.some(tag => !tag.after)) &&
            !confirmDestructiveAction("Remove tags from selected entries?", "This applies the tag removals shown in the preview.")) return;
        const { next, count } = applyLedgerBulkChanges(state, plan.changes);
        gameActivity(next, {
          reviewed: plan.changes.filter(change => change.category || change.transfer).map(change => change.id),
          tagged: plan.changes.filter(change => change.tags.some(tag => tag.after)).map(change => change.id)
        });
        await saveLedgerUpdate(next, () => {
          lastLedgerBulk = plan.changes;
          ledgerBulk = null;
          refresh();
          panel.querySelector("#undoLedgerBulk")?.focus({ preventScroll: true });
          showToast(`Updated ${count} ${count === 1 ? "entry" : "entries"}.`);
        }, () => {
          ledgerBulk.error = "The changes could not be saved. Try again.";
          refreshBulk("#applyLedgerBulk");
        });
        break;
      }
      case "undoLedgerBulk": {
        if (!lastLedgerBulk) return;
        const { next, count } = applyLedgerBulkChanges(state, lastLedgerBulk, true);
        if (!count) {
          lastLedgerBulk = null;
          refreshBulk(ledgerBulk ? "#selectShownBulk" : "#startLedgerBulk");
          return showToast("The affected values changed after the bulk edit.");
        }
        if (lastLedgerBulk.some(change => change.tags.some(tag => tag.after)) &&
            !confirmDestructiveAction("Undo the last bulk edit?", "This removes tags added by the bulk edit where they still apply.")) return;
        await saveLedgerUpdate(next, () => {
          lastLedgerBulk = null;
          refresh();
          panel.querySelector(ledgerBulk ? "#selectShownBulk" : "#startLedgerBulk")?.focus({ preventScroll: true });
          showToast(`Undid changes on ${count} ${count === 1 ? "entry" : "entries"}.`);
        }, () => showToast("Undo could not be saved. Try again."));
        break;
      }
    }
  });
}

function cancelPdfConversion() {
  pendingPdfConversion?.abort();
  pendingPdfConversion = null;
  for (const selector of ["#pdfConversionFile", "#pdfConversionPassword"]) {
    const input = document.querySelector(selector);
    if (input) input.value = "";
  }
}

async function readConversionJson(response, limit) {
  if (!response.body || !response.headers.get("Content-Type")?.startsWith("application/json")) {
    throw new Error("Invalid conversion response.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0;
  let text = "";
  let complete = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error("Conversion response exceeds the size limit.");
      text += decoder.decode(value, { stream: true });
    }
    complete = true;
    return JSON.parse(text + decoder.decode());
  } finally {
    if (!complete) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

async function statementConversionToken(owner) {
  const { data, error } = await cloud.client.auth.getSession();
  if (error || !vaultContextMatches(owner) || data?.session?.user?.id !== owner.ownerId || !data.session.access_token) {
    throw new Error("Sign in again to convert a PDF.");
  }
  return data.session.access_token;
}

function bindPdfConversion() {
  const form = document.querySelector("#pdfConversionForm");
  if (!form) return;
  const profile = form.querySelector("#pdfConversionProfile");
  const fileInput = form.querySelector("#pdfConversionFile");
  const passwordInput = form.querySelector("#pdfConversionPassword");
  const submit = form.querySelector("#pdfConversionSubmit");
  const cancel = form.querySelector("#pdfConversionCancel");
  const status = form.querySelector("#pdfConversionStatus");
  const owner = captureVaultContext();
  const browser = window.ManimanBrowserPdf;
  let limits = browser;

  async function loadProfiles() {
    try {
      const token = await statementConversionToken(owner);
      const response = await fetch("/api/statements/profiles", {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error",
        signal: AbortSignal.timeout(10_000)
      });
      if (!response.ok) throw new Error();
      const value = await readConversionJson(response, 16 * 1024);
      const supported = Array.isArray(value.profiles) && value.profiles.length === 1 && value.profiles[0];
      if (!supported || supported.id !== "hdfc-bank-columns-v1" ||
          !Number.isSafeInteger(supported.maxPdfBytes) || supported.maxPdfBytes < 1 ||
          supported.maxPdfBytes > 25 * 1024 * 1024) throw new Error();
      if (!form.isConnected || !vaultContextMatches(owner)) return;
      limits = supported;
      profile.options[0].value = supported.id;
      profile.options[0].textContent = "HDFC Bank · Savings (tested layout)";
      profile.disabled = false;
      submit.disabled = Boolean(pendingPdfConversion);
    } catch {
      if (!form.isConnected || !vaultContextMatches(owner)) return;
      profile.options[0].textContent = "Conversion unavailable";
      status.textContent = "PDF conversion is unavailable. You can still import statement JSON below.";
    }
  }

  cancel.addEventListener("click", () => {
    cancelPdfConversion();
    render();
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    const file = fileInput.files[0];
    if (!file || !limits || pendingPdfConversion || !vaultContextMatches(owner)) return;
    if (file.size > limits.maxPdfBytes) {
      status.textContent = `Choose a PDF no larger than ${limits.maxPdfBytes / 1048576} MiB.`;
      fileInput.value = "";
      passwordInput.value = "";
      return;
    }
    const previewAtSubmit = pendingStatementImport;
    const operation = new AbortController();
    pendingPdfConversion = operation;
    submit.disabled = true;
    cancel.hidden = false;
    status.textContent = "Converting statement…";
    const password = passwordInput.value;
    let body;
    fileInput.value = "";
    passwordInput.value = "";
    const current = () => pendingPdfConversion === operation && vaultContextMatches(owner);
    try {
      let value;
      if (browser) {
        value = await browser.start(file, profile.value, password, operation.signal);
      } else {
        const token = await statementConversionToken(owner);
        if (!current()) return;
        body = new FormData();
        body.append("statement", file, "statement.pdf");
        if (password) body.append("pdfPassword", password);
        const response = await fetch("/api/statements/convert", {
          method: "POST", body, cache: "no-store", redirect: "error",
          headers: { Authorization: `Bearer ${token}`, "X-Maniman-Profile": limits.id },
          signal: AbortSignal.any([operation.signal, AbortSignal.timeout(95_000)])
        });
        value = await readConversionJson(response, 8 * 1024 * 1024);
        if (!current()) return;
        if (!response.ok) {
          status.textContent = typeof value.error?.message === "string" && value.error.message.length <= 200
            ? value.error.message : "Conversion failed. Choose the PDF again to retry.";
          return;
        }
      }
      if (!current()) return;
      if (previewAtSubmit !== pendingStatementImport) {
        showToast("Another statement is open for review. Choose the PDF again when ready.");
        return;
      }
      if (!window.ManimanStatement?.validateStatementDocument(value).valid || statementIssueErrors(value).length) {
        status.textContent = "The conversion result could not be verified.";
        return;
      }
      pendingPdfConversion = null;
      stageStatementImport(value, { createCheckpoint: false, ...(browser ? { fromPdf: true } : {}) });
    } catch (error) {
      if (current()) status.textContent = browser && typeof error?.message === "string" && error.message.length <= 200
        ? error.message : "Conversion could not finish. Choose the PDF again to retry.";
    } finally {
      body?.delete("statement");
      body?.delete("pdfPassword");
      if (current()) {
        pendingPdfConversion = null;
        submit.disabled = false;
        cancel.hidden = true;
        if (!form.isConnected && activeView === "imports") render();
      }
    }
  });
  if (!browser) void loadProfiles();
}

function bindImportEvents() {
  bindPdfConversion();
  document.querySelectorAll("[data-statement-tab]").forEach(button => button.addEventListener("click", () => {
    statementTab = button.dataset.statementTab;
    render();
    document.querySelector(`[data-statement-tab="${statementTab}"]`)?.focus({ preventScroll: true });
  }));
  document.querySelector("[data-continue-statement]")?.addEventListener("click", () => {
    statementTab = "import";
    render();
    document.querySelector("#statementReviewTitle")?.focus();
  });
  document.querySelectorAll("[data-delete-statement]").forEach(button => button.addEventListener("click", () => {
    openStatementRemoval(button.dataset.deleteStatement);
  }));
  const bulkText = document.querySelector("#bulkText");
  const bulkTextBtn = document.querySelector("#bulkTextBtn");
  const bulkFile = document.querySelector("#bulkFile");
  const statementJsonFile = document.querySelector("#statementJsonFile");
  const bulkImportOptions = () => ({
    defaultAccountId: document.querySelector("#bulkAccount").value,
    createCheckpoint: document.querySelector("#bulkBalanceMode").value === "checkpoint"
  });

  bulkTextBtn?.addEventListener("click", () => {
    importTransactionText(bulkText.value, "", bulkImportOptions());
  });

  const readImport = (input, statementOnly) => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 20 * 1024 * 1024) {
      showToast("Import files must be 20 MB or smaller.");
      input.value = "";
      return;
    }
    const options = statementOnly ? { createCheckpoint: false } : bulkImportOptions();
    const owner = captureVaultContext();
    const reader = new FileReader();
    reader.onload = () => {
      input.value = "";
      if (!vaultContextMatches(owner)) return;
      const content = String(reader.result || "");
      if (!statementOnly) return importTransactionText(content, file.name, options);
      let statement;
      try { statement = JSON.parse(content); } catch (_) { /* The same message covers unreadable and unsupported files. */ }
      if (!isStatementEnvelope(statement)) return showToast("Choose a statement JSON file from the converter.");
      stageStatementImport(statement, options);
    };
    reader.readAsText(file);
  };
  bulkFile?.addEventListener("change", event => readImport(event.target, false));
  statementJsonFile?.addEventListener("change", event => readImport(event.target, true));

  bindStatementImportEvents();
}

function transactionFromForm(form, editingId = null, receiverDraft = null) {
  const { txType, txAmount, txDescription, txAccount, txToAccount, txCategory, txDate, txNote, txTags } = form.elements;
  const type = txType.value;
  const amount = Number(txAmount.value);
  const description = txDescription.value.trim();
  const accountId = txAccount.value;
  const toAccountId = type === "transfer" ? txToAccount.value : "";
  const category = type === "transfer" ? "Transfer" : txCategory.value;
  const date = txDate.value;
  const note = txNote.value.trim();
  const explicitTags = normalizeTagInput(txTags.value);
  const tags = editingId || explicitTags.length ? explicitTags : detectTags(`${description} ${category}`);

  if (!Number.isFinite(amount) || amount <= 0 || !description || !isCalendarDate(date) || !findAccount(accountId)) {
    showToast("Fill the required entry fields.");
    return null;
  }
  if (type === "transfer" && (!(findAccount(toAccountId) || receiverDraft?.id === toAccountId) || toAccountId === accountId)) {
    showToast("Choose two different accounts for a transfer.");
    return null;
  }

  return { id: editingId || uid("tx"), type, amount, description, category, accountId, toAccountId, date, note, tags };
}

function bindBudgetEvents() {
  document.querySelector("#saveBudgetsBtn").addEventListener("click", async () => {
    const nextBudgets = [];
    document.querySelectorAll(".budget-limit").forEach((input) => {
      const amount = Number(input.value);
      if (amount > 0) {
        const existing = state.budgets.find((budget) => budget.category === input.dataset.category);
        nextBudgets.push({
          id: existing?.id || uid("budget"),
          category: input.dataset.category,
          limit: amount
        });
      }
    });
    const next = { ...state, budgets: nextBudgets };
    if (state.game?.enabled) {
      const categories = new Map(transactionCategories("expense").map(category => [category.name, category.id]));
      gameActivity(next, { events: nextBudgets.filter(budget => categories.has(budget.category)).map(budget => ({
        kind: "budget", scope: categories.get(budget.category), period: state.settings.selectedMonth,
        created: !state.budgets.some(existing => existing.category === budget.category && existing.limit > 0)
      })) });
    }
    await saveLedgerUpdate(next, () => { showToast("Budgets saved."); render(); }, () => showToast("Budgets could not be saved."));
  });
}

function readBalanceAmount(rawBalance, direction) {
  if (rawBalance.trim() === "") return null;
  const amount = Number(rawBalance);
  if (!Number.isFinite(amount) || (direction && amount < 0)) return null;
  return direction === "owed" && amount !== 0 ? -amount : amount;
}

function accountOpeningFields(rawBalance, date, position, direction) {
  if (rawBalance.trim() === "") return { openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [] };
  const balance = readBalanceAmount(rawBalance, direction);
  if (balance === null || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !isValidDateParts(...date.split("-").map(Number)) || !["start", "end"].includes(position)) return null;
  return {
    openingBalance: balance, openingBalanceDate: date,
    balanceCheckpoints: [{ id: uid("checkpoint"), date, balance, position,
      source: "account_created", note: "Account starting balance" }]
  };
}

function bindAccountFields(form) {
  const categoryInput = form.querySelector("#accountCategory");
  const numberInput = form.querySelector("#accountNumber");
  const updateNumberField = () => {
    const eligible = isBankAccount({ categoryId: categoryInput.value });
    form.querySelector("#accountNumberField").hidden = !eligible;
    numberInput.disabled = !eligible;
    if (!eligible) numberInput.value = "";
  };
  categoryInput.addEventListener("change", updateNumberField);
  updateNumberField();
  const openingInput = form.querySelector("#accountOpening");
  const openingDirection = form.querySelector("#accountOpeningDirection");
  const openingLabel = form.querySelector("#accountOpeningLabel");
  const dateInput = form.querySelector("#accountOpeningDate");
  const positionInput = form.querySelector("#accountOpeningPosition");
  const updateOpeningFields = () => {
    const known = openingInput.value.trim() !== "";
    const credit = isCreditAccount({ categoryId: categoryInput.value });
    openingLabel.textContent = credit ? "Amount (optional)" : "Opening balance (optional)";
    openingInput.min = credit ? "0" : "";
    openingDirection.disabled = !credit || !known;
    openingDirection.closest("label").hidden = openingDirection.disabled;
    for (const field of [dateInput, positionInput]) {
      field.disabled = !known;
      field.required = known;
      field.closest("[data-opening-cutoff]").hidden = !known;
    }
  };
  openingInput.addEventListener("input", updateOpeningFields);
  categoryInput.addEventListener("change", updateOpeningFields);
  updateOpeningFields();
  bindSearchablePickers(form);
  return () => {
    const name = form.querySelector("#accountName").value.trim();
    if (!name) return { error: "Enter an account name." };
    const category = findAccountCategory(categoryInput.value);
    const credit = isCreditAccount({ categoryId: category?.id });
    const opening = accountOpeningFields(openingInput.value, dateInput.value, positionInput.value, credit ? openingDirection.value : "");
    if (!opening) return { error: "Enter a valid balance, date and cutoff." };
    const bankAccountNumber = isBankAccount({ categoryId: category?.id }) ? numberInput.value.trim() : "";
    if (bankAccountNumber && !isBankAccountNumber(bankAccountNumber)) {
      return { error: "Enter 5 to 34 digits for the bank account number." };
    }
    return { account: {
      id: uid("account"), name,
      ...(bankAccountNumber ? { bankAccountNumber } : {}),
      ...(credit ? { kind: "credit_card" } : {}),
      categoryId: category?.id || state.accountCategories[0]?.id || "",
      ...opening,
      color: form.querySelector("#accountColor").value || category?.color || "#0f766e"
    } };
  };
}

function bindAccountEvents() {
  const form = document.querySelector("#accountForm");
  const readAccount = bindAccountFields(form);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const { account, error } = readAccount();
    if (error) return showToast(error);
    const next = { ...state, accounts: [...state.accounts, account] };
    form.querySelector("#accountNumber").value = "";
    await saveAccountChange(next, "Account added.");
  });

  document.querySelector("#checkpointForm")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const accountId = event.currentTarget.dataset.accountId;
    const balance = readBalanceAmount(document.querySelector("#checkpointBalance").value,
      document.querySelector("#checkpointDirection")?.value);
    const date = document.querySelector("#checkpointDate").value || todayIso();
    if (!accountId || balance === null) {
      showToast("Choose an account and balance.");
      return;
    }
    const added = addBalanceCheckpoint(accountId, {
      id: uid("checkpoint"),
      date,
      balance,
      position: document.querySelector("#checkpointPosition").value === "start" ? "start" : "end",
      source: "manual",
      note: document.querySelector("#checkpointNote").value.trim()
    });
    showToast(added ? "Balance checkpoint saved." : "That checkpoint already exists.");
    saveState();
    render();
    document.querySelector('#checkpointForm button[type="submit"]')?.focus({ preventScroll: true });
  });

  document.querySelector("#accountCategoryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = document.querySelector("#newAccountCategoryName").value.trim();
    if (!name) return;
    if (state.accountCategories.some((category) => category.name.toLowerCase() === name.toLowerCase())) {
      showToast("That account category already exists.");
      return;
    }
    state.accountCategories.push({
      id: uid("acctcat"),
      name,
      kind: document.querySelector("#newAccountCategoryKind").value,
      color: document.querySelector("#newAccountCategoryColor").value || "#4d69c8"
    });
    saveState();
    showToast("Account category added.");
    render();
  });

  document.querySelector("#transferForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const from = document.querySelector("#transferFrom").value;
    const to = document.querySelector("#transferTo").value;
    const amount = Number(document.querySelector("#transferAmount").value || 0);
    if (!amount || amount <= 0 || from === to) {
      showToast("Choose two accounts and a positive transfer amount.");
      return;
    }
    if (!await addTransactions([{
      id: uid("tx"),
      type: "transfer",
      amount,
      description: document.querySelector("#transferDescription").value.trim() || "Transfer",
      category: "Transfer",
      accountId: from,
      toAccountId: to,
      date: document.querySelector("#transferDate").value || todayIso(),
      note: "",
      tags: detectTags(document.querySelector("#transferDescription").value),
      billId: null
    }])) return;
    showToast("Transfer recorded.");
    render();
  });

  document.querySelectorAll("[data-account-tool]").forEach(button => button.addEventListener("click", () => {
    const key = button.dataset.accountTool;
    accountTool = accountTool === key ? "" : key;
    document.querySelectorAll("[data-account-tool-panel]").forEach(panel => {
      panel.hidden = panel.dataset.accountToolPanel !== accountTool;
    });
    document.querySelectorAll("[data-account-tool]").forEach(control => {
      control.setAttribute("aria-expanded", String(control.dataset.accountTool === accountTool));
    });
  }));
  document.querySelectorAll("[data-expand-account]").forEach(button => button.addEventListener("click", () => {
    const id = button.dataset.expandAccount;
    accountDetail = selectedActivityAccountId === id && accountDetail ? "" : isCreditAccount(findAccount(id)) ? "billing" : "activity";
    selectedActivityAccountId = id;
    render();
    [...document.querySelectorAll("[data-expand-account]")].find(control => control.dataset.expandAccount === id)?.focus({ preventScroll: true });
  }));
  document.querySelectorAll("[data-account-detail]").forEach(button => button.addEventListener("click", () => {
    accountDetail = button.dataset.accountDetail;
    render();
    document.querySelector(`[data-account-detail="${accountDetail}"]`)?.focus({ preventScroll: true });
  }));

  bindCreditCardEditors();
  document.querySelectorAll("[data-bank-account-number]").forEach((form) => {
    const input = form.querySelector("input");
    const saveNumber = async (number) => {
      const account = findAccount(form.dataset.bankAccountNumber);
      if (!account || !isBankAccount(account)) return;
      if (number && !isBankAccountNumber(number)) return showToast("Enter 5 to 34 digits for the bank account number.");
      const updated = { ...account };
      if (number) updated.bankAccountNumber = number;
      else delete updated.bankAccountNumber;
      input.value = "";
      await saveAccountChange({ ...state, accounts: state.accounts.map(item => item.id === account.id ? updated : item) },
        number ? "Bank account number saved." : "Bank account number removed.");
    };
    form.addEventListener("submit", event => {
      event.preventDefault();
      const number = input.value.trim();
      if (number) return saveNumber(number);
      showToast("Enter the new bank account number.");
    });
    form.querySelector("[data-remove-bank-number]")?.addEventListener("click", () => {
      if (confirmDestructiveAction("Remove bank account number?", "Transfer suggestions may no longer recognize this account.")) saveNumber("");
    });
    form.closest("details").addEventListener("toggle", event => {
      if (!event.currentTarget.open) input.value = "";
    });
  });

  document.querySelectorAll("[data-delete-account]").forEach((button) => {
    button.addEventListener("click", () => {
      const accountId = button.dataset.deleteAccount;
      if (state.transactions.some((tx) => tx.accountId === accountId || tx.toAccountId === accountId) ||
          state.bills.some((bill) => bill.accountId === accountId) ||
          state.statementObservations.some(item => item.accountId === accountId) ||
          state.importBatches.some(batch => batch.kind === "statement" && batch.statements.some(section => section.accountId === accountId))) {
        showToast("Clear linked entries, bills or statement imports before deleting this account.");
        return;
      }
      if (state.accounts.length <= 1) {
        showToast("Keep at least one account.");
        return;
      }
    if (!confirmDestructiveAction("Delete account?", "Its saved balances, account number, cards and account mappings will also be removed.")) return;
      state.accounts = state.accounts.filter((account) => account.id !== accountId);
      state.statementMappings = state.statementMappings.filter(item => item.accountId !== accountId);
      selectedActivityAccountId = state.accounts[0]?.id || "";
      saveState();
      render();
    });
  });

  document.querySelectorAll("[data-delete-checkpoint]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!confirmDestructiveAction("Remove balance checkpoint?", "This can change the current balance for this account.")) return;
      const removed = removeBalanceCheckpoint(button.dataset.checkpointAccount, button.dataset.deleteCheckpoint);
      if (!removed) {
        showToast("Checkpoint was not found.");
        return;
      }
      saveState();
      showToast("Balance checkpoint removed.");
      render();
    });
  });
}

function buildCreditCardEdit(account, cardId, values) {
  if (!isCreditAccount(account)) return { error: "Select a credit account." };
  const cards = account.cards || [];
  if (cardId && !cards.some(card => card.id === cardId)) return { error: "This card is no longer available." };
  const card = { id: cardId || uid("card"), nickname: String(values.nickname || "").trim(),
    lastFour: String(values.lastFour || "").trim(), retired: values.retired === true };
  if (!validCreditCardDetails(card)) return { error: "Enter a card nickname and exactly four ending digits." };
  const edited = cardId ? cards.map(existing => existing.id === cardId ? card : existing) : [...cards, card];
  return { account: { ...account, kind: "credit_card", cards: edited } };
}

function bindCreditCardEditors() {
  document.querySelectorAll("[data-credit-card-form], [data-credit-issuer]").forEach(form => {
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const account = findAccount(form.dataset.creditAccount);
      if (!isCreditAccount(account)) return showToast("Select a credit account.");
      const data = new FormData(form);
      const issuerEdit = Object.hasOwn(form.dataset, "creditIssuer");
      const institution = String(data.get("issuer") || "").trim();
      const result = issuerEdit ? institution && institution.length <= 80 ? { account: { ...account, institution } }
        : { error: "Enter the card issuer’s name." }
        : buildCreditCardEdit(account, form.dataset.creditCardForm, {
          nickname: data.get("nickname"), lastFour: data.get("lastFour"), retired: data.get("status") === "retired"
        });
      if (result.error) return showToast(result.error);
      const next = { ...state, accounts: state.accounts.map(item => item.id === account.id ? result.account : item) };
      await saveAccountChange(next, issuerEdit ? "Card issuer saved." : "Card details saved.");
      if (state === next) document.querySelector("[data-credit-cards-heading]")?.focus({ preventScroll: true });
    });
  });
  document.querySelector("[data-credit-limit-form]")?.addEventListener("submit", async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const account = findAccount(form.dataset.creditAccount);
    if (!isCreditAccount(account)) return showToast("Select a credit account.");
    const result = buildCreditLimitEdit(account, form.elements.creditLimit.value, account.currency || state.settings.currency);
    if (result.error) return showToast(result.error);
    if (!result.account.creditLimit && account.creditLimit &&
        !confirmDestructiveAction("Clear credit limit?", "This removes the saved limit for this credit account.")) return;
    const next = { ...state, accounts: state.accounts.map(item => item.id === account.id ? result.account : item) };
    await saveAccountChange(next, result.account.creditLimit ? "Credit limit saved." : "Credit limit cleared.");
    if (state === next) document.querySelector("[data-credit-limit-editor] summary")?.focus({ preventScroll: true });
  });
}

function buildCreditLimitEdit(account, raw, currency) {
  const updated = { ...account };
  const input = raw.trim();
  if (!input) {
    delete updated.creditLimit;
    return { account: updated };
  }
  const digits = window.ManimanStatement.currencyExponent(currency);
  const amount = /^(\d+)(?:\.(\d+))?$/.exec(input);
  if (!amount || (amount[2]?.length || 0) > digits) return { error: "Enter a nonnegative amount in " + currency + " with valid decimal places." };
  const amountMinor = Number(amount[1] + (amount[2] || "").padEnd(digits, "0"));
  if (!Number.isSafeInteger(amountMinor)) return { error: "The credit limit exceeds the supported range." };
  if (account.creditLimit?.amountMinor !== amountMinor) updated.creditLimit = { amountMinor };
  return { account: updated };
}

function saveAccountChange(next, message) {
  return saveLedgerUpdate(next, () => {
    render();
    showToast(message);
  }, () => showToast("The account change could not be saved. Try again."));
}

function bindGoalEvents() {
  document.querySelector("#goalForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const goal = {
      id: uid("goal"),
      name: document.querySelector("#goalName").value.trim(),
      target: Number(document.querySelector("#goalTarget").value || 0),
      saved: Number(document.querySelector("#goalSaved").value || 0),
      dueDate: document.querySelector("#goalDue").value,
      color: "#4d69c8"
    };
    const next = { ...state, goals: [...state.goals, goal] };
    gameActivity(next, { events: [{ kind: "goal", ...goal, created: true }] });
    await saveLedgerUpdate(next, () => { showToast("Goal added."); render(); }, () => showToast("Goal could not be saved."));
  });

  document.querySelectorAll("[data-save-goal]").forEach((button) => {
    button.addEventListener("click", async () => {
      const goal = state.goals.find((item) => item.id === button.dataset.saveGoal);
      const input = document.querySelector(`[data-goal-saved="${button.dataset.saveGoal}"]`);
      if (!goal || !input) return;
      const updated = { ...goal, saved: Math.max(0, Number(input.value || 0)) };
      const next = { ...state, goals: state.goals.map(item => item.id === goal.id ? updated : item) };
      gameActivity(next, { events: [{ kind: "goal", ...updated }] });
      await saveLedgerUpdate(next, () => { showToast("Goal updated."); render(); }, () => showToast("Goal could not be saved."));
    });
  });

  document.querySelectorAll("[data-delete-goal]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!confirmDestructiveAction("Delete goal?", "The goal and its recorded progress will be removed.")) return;
      state.goals = state.goals.filter((goal) => goal.id !== button.dataset.deleteGoal);
      saveState();
      render();
    });
  });
}

function bindBillEvents() {
  document.querySelector("#billForm").addEventListener("submit", (event) => {
    event.preventDefault();
    state.bills.push({
      id: uid("bill"),
      name: document.querySelector("#billName").value.trim(),
      amount: Number(document.querySelector("#billAmount").value || 0),
      dueDay: clamp(Number(document.querySelector("#billDueDay").value || 1), 1, 31),
      category: document.querySelector("#billCategory").value,
      accountId: document.querySelector("#billAccount").value,
      paidMonths: []
    });
    saveState();
    showToast("Bill added.");
    render();
  });

  document.querySelectorAll("[data-toggle-bill]").forEach((button) => {
    button.addEventListener("click", () => toggleBillPaid(button.dataset.toggleBill));
  });

  document.querySelectorAll("[data-delete-bill]").forEach((button) => {
    button.addEventListener("click", () => {
      const billId = button.dataset.deleteBill;
      if (!confirmDestructiveAction("Delete bill?", "The bill and all its linked payment entries will be removed.")) return;
      state.bills = state.bills.filter((bill) => bill.id !== billId);
      state.transactions = state.transactions.filter((tx) => tx.billId !== billId);
      saveState();
      render();
    });
  });
}

function bindSettingsEvents() {
  const tabs = document.querySelectorAll("[data-settings-pane]");
  tabs.forEach(button => button.addEventListener("click", () => {
    settingsPane = button.dataset.settingsPane;
    tabs.forEach(tab => tab.setAttribute("aria-pressed", String(tab.dataset.settingsPane === settingsPane)));
    document.querySelectorAll("[data-settings-area]").forEach(section => {
      section.hidden = section.dataset.settingsArea !== settingsPane;
    });
  }));
  document.querySelector("#settingsAutoLock")?.addEventListener("change", (event) => {
    state.settings.vaultAutoLockMinutes = Math.max(1, Math.min(120, Number(event.target.value) || 15));
    saveState();
    document.dispatchEvent(new Event("pointerdown"));
  });
  document.querySelector("#settingsCurrency").addEventListener("change", (event) => {
    setDisplayCurrency(event.target.value);
  });

  document.querySelector("#settingsMonth").addEventListener("change", (event) => {
    state.settings.selectedMonth = event.target.value || getCurrentMonth();
    rememberDeviceView();
    render();
  });

  document.querySelector("#settingsExportBtn").addEventListener("click", exportData);
  document.querySelector("#settingsImportFile").addEventListener("change", importData);
  bindCloudSettingsEvents();

  document.querySelector("#freshStartBtn").addEventListener("click", () => {
    if (!confirmDestructiveAction("Start fresh?", "This replaces the current vault data with an empty ledger. Export an encrypted backup first if you want to keep it.")) return;
    state = createBlankState();
    activeView = "dashboard";
    selectedActivityAccountId = state.accounts[0]?.id || "";
    saveState();
    render();
  });

  document.querySelector("#demoResetBtn").addEventListener("click", () => {
    if (!confirmDestructiveAction("Restore starter data?", "This replaces the current vault data with sample entries. Export an encrypted backup first if you want to keep it.")) return;
    state = createStarterState();
    activeView = "dashboard";
    selectedActivityAccountId = state.accounts[0]?.id || "";
    saveState();
    render();
  });

  document.querySelector("#transactionCategoryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const type = document.querySelector("#newTxCategoryType").value;
    const name = document.querySelector("#newTxCategoryName").value.trim();
    if (!name) return;
    if (state.transactionCategories.some((category) => category.type === type && category.name.toLowerCase() === name.toLowerCase())) {
      showToast("That transaction category already exists.");
      return;
    }
    state.transactionCategories.push({
      id: uid("cat"),
      type,
      name,
      color: document.querySelector("#newTxCategoryColor").value || "#6b7280",
      keywords: normalizeKeywordInput(document.querySelector("#newTxCategoryKeywords").value)
    });
    saveState();
    showToast("Transaction category added.");
    render();
  });

  document.querySelector("#tagForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const name = cleanTagName(document.querySelector("#newTagName").value);
    if (!name) return;
    const existing = state.tags.find((tag) => tag.name === name);
    if (existing) {
      existing.keywords = normalizeKeywordInput(document.querySelector("#newTagKeywords").value);
      existing.color = document.querySelector("#newTagColor").value || existing.color;
    } else {
      state.tags.push({
        id: uid("tag"),
        name,
        color: document.querySelector("#newTagColor").value || "#0f766e",
        keywords: normalizeKeywordInput(document.querySelector("#newTagKeywords").value)
      });
    }
    saveState();
    showToast("Tag saved.");
    render();
  });
}

function bindCloudSettingsEvents() {
  bindDevicePasskeySettings();
  const bindGoogle = (selector, connect) => document.querySelector(selector)?.addEventListener("click", async event => {
    const button = event.currentTarget;
    const owner = captureVaultContext();
    button.disabled = true;
    try {
      await window.ManimanSecureStorage.flush();
      if (!vaultContextMatches(owner)) return;
      await window.ManimanAccountAccess.startGoogle(cloud.client, connect ? owner.ownerId : null);
    } catch (_) { showToast("Google sign-in could not start. Check your connection and try again."); }
    finally { button.disabled = false; }
  });
  if (cloud.google) {
    bindGoogle("#connectGoogleBtn", true);
    bindGoogle("#localGoogleSignInBtn", false);
  }
  const authForm = document.querySelector("#cloudAuthForm");
  document.querySelector("#cloudResendBtn")?.addEventListener("click", () => resendCloudConfirmation(document.querySelector("#cloudEmail").value));
  const signUpButton = document.querySelector("#cloudSignUpBtn");
  const signOutButton = document.querySelector("#cloudSignOutBtn");
  const saveNowButton = document.querySelector("#cloudSaveNowBtn");
  document.querySelector("#cloudConflictExportBtn")?.addEventListener("click", () => window.ManimanVaultAccess.downloadEnvelope(cloud.conflictEnvelope));
  const previousDeviceCopy = document.querySelector("#previousDeviceCopyBtn");
  if (previousDeviceCopy && cloud.user && window.ManimanSecureStorage.previousDeviceCopy) {
    const owner = captureVaultContext();
    window.ManimanSecureStorage.previousDeviceCopy().then(backup => {
      if (previousDeviceCopy.isConnected && vaultContextMatches(owner)) previousDeviceCopy.hidden = !backup;
    }).catch(() => {});
  }
  previousDeviceCopy?.addEventListener("click", async () => {
    const owner = captureVaultContext();
    try {
      const backup = await window.ManimanSecureStorage.previousDeviceCopy();
      if (!vaultContextMatches(owner)) return;
      if (backup) window.ManimanVaultAccess.downloadEnvelope(backup);
      else showToast("No previous device copy is available.");
    } catch (_) { showToast("The previous device copy could not be opened."); }
  });
  document.querySelector("#useCloudVaultForm")?.addEventListener("submit", event => {
    event.preventDefault();
    const { secret, recovery } = event.currentTarget.elements;
    const value = secret.value;
    secret.value = "";
    void useCloudVaultCopy(value, recovery.checked);
  });

  let authenticating = false;
  const runAccountAction = async (action) => {
    if (authenticating) return;
    authenticating = true;
    const email = document.querySelector("#cloudEmail"), password = document.querySelector("#cloudPassword");
    const controls = Array.from(authForm.querySelectorAll("input,button"));
    controls.forEach((control) => { control.disabled = true; });
    try { await action(email.value.trim(), password.value); }
    finally {
      authenticating = false; password.value = "";
      controls.forEach((control) => { control.disabled = false; });
    }
  };
  if (authForm) authForm.addEventListener("submit", (event) => { event.preventDefault(); return runAccountAction(signInToCloud); });
  if (signUpButton) signUpButton.addEventListener("click", () => runAccountAction(signUpForCloud));

  if (signOutButton) {
    signOutButton.addEventListener("click", () => signOutOfCloud().catch((error) => showToast(error.message)));
  }

  if (saveNowButton) {
    saveNowButton.addEventListener("click", () => {
      syncCloudNow();
    });
  }
}

function bindDevicePasskeySettings() {
  if (!cloud.passkeys || !cloud.user) return;
  const form = document.querySelector("#devicePasskeyForm");
  if (!form) return;
  const manager = window.ManimanSecureStorage, passkeys = cloud.passkeys;
  const owner = captureVaultContext();
  const current = () => form.isConnected && vaultContextMatches(owner);
  const status = document.querySelector("#devicePasskeyStatus");
  const remove = document.querySelector("#forgetDevicePasskeyBtn");
  const summary = document.querySelector("#devicePasskeySettings summary");
  const { secret, recovery } = form.elements;
  let busy = false;
  async function refresh(message) {
    const slot = await manager.devicePasskey();
    if (!current()) return;
    remove.hidden = !slot;
    summary.textContent = slot ? "Manage vault passkey" : "Enable passkey on this device";
    form.querySelectorAll("[data-passkey-enroll]").forEach(element => { element.hidden = Boolean(slot); });
    status.textContent = message || (slot ? "Vault passkey enabled on this device." : "");
  }
  async function run(operation) {
    if (busy || !current()) return;
    busy = true;
    const controls = [...form.elements];
    controls.forEach(control => { control.disabled = true; });
    form.setAttribute("aria-busy", "true");
    try { await operation(); }
    catch (issue) { if (current()) status.textContent = passkeys.errorMessage(issue, "Use your vault passphrase or recovery key."); }
    finally {
      busy = false; form.setAttribute("aria-busy", "false");
      controls.forEach(control => { control.disabled = false; });
    }
  }
  recovery.addEventListener("change", () => {
    secret.value = ""; secret.autocomplete = recovery.checked ? "off" : "current-password";
    document.querySelector("#devicePasskeySecretLabel").textContent = recovery.checked ? "Recovery key" : "Vault passphrase";
    secret.focus();
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    const reuse = event.submitter?.value === "reuse";
    void run(async () => {
      let confirmation = secret.value;
      secret.value = "";
      try {
        await manager.flush();
        await window.ManimanVault.unlockEnvelope(manager.getEnvelope(), confirmation, { recovery: recovery.checked });
        if (!current()) return;
        status.textContent = "Waiting for passkey…";
        const binding = await passkeys.enroll(cloud.client, { ownerId: owner.ownerId, reuse, stillCurrent: current });
        if (!binding) {
          await refresh("Passkey available for account sign-in. Use your passphrase or recovery key to unlock this vault.");
          return;
        }
        try {
          await manager.rememberDevicePasskey(confirmation, binding, { recovery: recovery.checked, stillCurrent: current });
        } finally { binding.prf.fill(0); }
        await refresh();
        if (current()) summary.focus();
      } finally { confirmation = ""; }
    });
  });
  remove.addEventListener("click", () => {
    if (busy || !current() || !confirmDestructiveAction("Remove passkey vault unlock?", "This device will ask for a vault passphrase or recovery key.")) return;
    void run(async () => {
      await manager.forgetDevicePasskey();
      await refresh("Vault passkey removed from this device.");
      if (current()) summary.focus();
    });
  });
  void refresh().catch(() => {});
}

const ACTION_ICON_SHAPES = {
    "pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\" /><path d=\"m15 5 4 4\" />",
    "trash": "<path d=\"M10 11v6\" /><path d=\"M14 11v6\" /><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\" /><path d=\"M3 6h18\" /><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\" />",
    "save": "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\" /><path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\" /><path d=\"M7 3v4a1 1 0 0 0 1 1h7\" />",
    "x": "<path d=\"M18 6 6 18\" /><path d=\"m6 6 12 12\" />",
    "rotate-ccw": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\" /><path d=\"M3 3v5h5\" />",
    "chevron-left": "<path d=\"m15 18-6-6 6-6\" />",
    "chevron-right": "<path d=\"m9 18 6-6-6-6\" />",
    "chevron-up": "<path d=\"m18 15-6-6-6 6\" />",
    "chevron-down": "<path d=\"m6 9 6 6 6-6\" />",
    "check": "<path d=\"M20 6 9 17l-5-5\" />",
    "eraser": "<path d=\"M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21\" /><path d=\"m5.082 11.09 8.828 8.828\" />",
    "plus": "<path d=\"M5 12h14\" /><path d=\"M12 5v14\" />",
    "circle-minus": "<circle cx=\"12\" cy=\"12\" r=\"10\" /><path d=\"M8 12h8\" />"
};
function actionIcon(name) {
  return `<svg class="ui-icon" xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ACTION_ICON_SHAPES[name] || ACTION_ICON_SHAPES.plus}</svg>`;
}

function pageHeader(title, subtitle, action) {
  return `
    <div class="view-header">
      <div>
        <h1 class="view-title">${escapeHtml(title)}</h1>
        ${subtitle ? `<p class="view-subtitle">${escapeHtml(subtitle)}</p>` : ""}
      </div>
      ${action || ""}
    </div>
  `;
}

function storageModeLabel() {
  if (storageMode === "cloud") {
    if (syncStatus === "synced") return "Cloud synced";
    if (syncStatus === "syncing") return "Cloud syncing";
    if (syncStatus === "unsynced") return "Unsynced";
    if (syncStatus === "cloud-unavailable") return "Cloud unavailable";
    if (syncStatus === "cloud-conflict") return "Cloud conflict";
    return "Cloud";
  }
  if (syncStatus === "cloud-conflict") return "Encrypted copy conflict";
  if (storageMode === "server") return "Encrypted browser + local server";
  return "Encrypted browser vault";
}

function metricCard(label, value, note) {
  return `
    <article class="metric-card">
      <p class="metric-label">${escapeHtml(label)}</p>
      <p class="metric-value">${escapeHtml(value)}</p>
      <p class="metric-note">${escapeHtml(note)}</p>
    </article>
  `;
}

function renderCategoryChart(rows) {
  if (!rows.length) return emptyState("No spending this month.");

  const sum = total(rows);
  let cursor = 0;
  const segments = rows.map((row) => {
    const size = sum > 0 ? (row.amount / sum) * 100 : 0;
    const start = cursor;
    cursor += size;
    return `${row.color} ${start}% ${cursor}%`;
  });

  return `
    <div class="chart-wrap">
      <div class="donut" style="background: conic-gradient(${segments.join(", ")})" aria-hidden="true"></div>
      <div class="bar-list">
        ${rows.map((row) => {
          const percent = sum > 0 ? Math.round((row.amount / sum) * 100) : 0;
          return `
            <div class="bar-row">
              <div class="bar-top">
                <strong>${escapeHtml(row.category)}</strong>
                <span>${formatMoney(row.amount)} (${percent}%)</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill" style="width:${percent}%; background:${row.color}"></div>
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

function renderTrendChart(rows) {
  const max = Math.max(1, ...rows.map((row) => Math.max(row.income, row.expense)));
  return `
    <div class="trend-list">
      ${rows.map((row) => `
        <div class="trend-row">
          <div class="trend-label">${escapeHtml(row.label)}</div>
          <div class="trend-bars">
            <div class="trend-track"><div class="trend-fill income" style="width:${Math.round((row.income / max) * 100)}%"></div></div>
            <div class="trend-track"><div class="trend-fill expense" style="width:${Math.round((row.expense / max) * 100)}%"></div></div>
          </div>
          <div class="trend-values">
            <span class="amount income">${formatMoney(row.income)}</span>
            <span class="amount expense">${formatMoney(row.expense)}</span>
          </div>
        </div>
      `).join("")}
    </div>
  `;
}

function renderTransactionRow(tx, accountContextId = "") {
  const from = findAccount(tx.accountId);
  const to = findAccount(tx.toAccountId);
  const display = transactionAmountDisplay(tx, accountContextId);
  const accountText = tx.type === "transfer" ? `${from?.name || "Account"} -> ${to?.name || "Account"}` : from?.name || "Account";

  return `
    <div class="transaction-row">
      <div class="transaction-main">
        <p class="transaction-title">
          ${escapeHtml(tx.description)}
          ${tx.type === "transfer" ? `<span class="chip">${display.label || "Transfer"}</span>` : ""}
        </p>
        <div class="transaction-meta">
          <span>${formatDate(tx.date)}</span>
          <span>${escapeHtml(tx.category)}</span>
          <span>${escapeHtml(accountText)}</span>
          ${(tx.tags || []).map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}
          ${tx.note ? `<span>${escapeHtml(tx.note)}</span>` : ""}
        </div>
      </div>
      <div class="row-actions">
        <span class="amount ${display.amountClass}">${display.sign}${formatMoney(tx.amount)}</span>
        <button class="button ghost small icon" type="button" data-edit-transaction="${escapeHtml(tx.id)}" aria-label="Edit transaction: ${escapeHtml(tx.description)}" title="Edit transaction: ${escapeHtml(tx.description)}">${actionIcon("pencil")}</button>
        <button class="button ghost small icon is-danger" type="button" data-delete-transaction="${escapeHtml(tx.id)}" aria-label="Delete transaction: ${escapeHtml(tx.description)}" title="Delete transaction: ${escapeHtml(tx.description)}">${actionIcon("trash")}</button>
      </div>
    </div>
  `;
}

function transactionAmountDisplay(tx, accountContextId = "") {
  if (tx.type === "transfer") {
    if (accountContextId && tx.toAccountId === accountContextId) return { sign: "+", amountClass: "income", label: transferDirectionLabel("credit") };
    if (accountContextId && tx.accountId === accountContextId) return { sign: "-", amountClass: "expense", label: transferDirectionLabel("debit") };
    return { sign: "", amountClass: "" };
  }
  return {
    sign: tx.type === "income" ? "+" : "-",
    amountClass: tx.type === "income" ? "income" : "expense"
  };
}

function transferDirectionLabel(direction) {
  return direction === "credit" ? "Transfer Credit" : "Transfer Debit";
}

function renderPreviewItem(tx) {
  const from = findAccount(tx.accountId);
  const to = findAccount(tx.toAccountId);
  const sign = tx.type === "income" ? "+" : tx.type === "expense" ? "-" : "";
  const accountText = tx.type === "transfer" ? `${from?.name || "Account"} -> ${to?.name || "Account"}` : from?.name || "Account";
  return `
    <div class="preview-item">
      <p class="transaction-title">${escapeHtml(tx.description)} <span class="amount ${tx.type === "transfer" ? "" : tx.type}">${sign}${formatMoney(tx.amount)}</span></p>
      <div class="transaction-meta">
        <span>${escapeHtml(tx.category)}</span>
        <span>${escapeHtml(accountText)}</span>
        <span>${formatDate(tx.date)}</span>
        ${(tx.tags || []).map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}
      </div>
    </div>
  `;
}

function renderAccountMini(account) {
  const category = findAccountCategory(account.categoryId);
  return `
    <div class="wallet-row">
      <div>
        <p class="row-title">
          <span class="wallet-swatch" style="--swatch:${account.color || category?.color}"></span>
          ${escapeHtml(account.name)}
        </p>
        <div class="row-meta"><span>${escapeHtml(category?.name || "Account")}</span></div>
      </div>
      <span class="amount">${formatAccountBalance(accountBalance(account.id))}</span>
    </div>
  `;
}

function renderAccountGroup(category) {
  const accounts = state.accounts.filter((account) => account.categoryId === category.id);
  if (!accounts.length) return "";
  return `
    <section class="category-group">
      <div class="category-group-header">
        <h3 class="card-title">
          <span class="wallet-swatch" style="--swatch:${category.color}"></span>
          ${escapeHtml(category.name)}
        </h3>
        <span class="chip">${escapeHtml(category.kind)}</span>
      </div>
      <div class="wallet-list">
        ${accounts.map(renderAccountRow).join("")}
      </div>
    </section>
  `;
}

function renderAccountRow(account) {
  const category = findAccountCategory(account.categoryId);
  const checkpoint = latestBalanceCheckpoint(account.id);
  const credit = isCreditAccount(account);
  const summary = credit ? creditBalanceDetails(account, state, checkpoint) : null;
  const activeCards = credit && account.cards?.filter(card => !card.retired).length;
  const balance = credit ? summary.balance : accountBalance(account.id);
  const canDeleteCheckpoint = checkpoint && checkpoint.source !== "account_created";
  const expanded = Boolean(accountDetail && selectedActivityAccountId === account.id);
  return `
    <div class="account-entry">
    <div class="account-row">
      <div>
        <button class="account-row-name" type="button" data-expand-account="${escapeHtml(account.id)}" aria-expanded="${expanded}">
          <span class="wallet-swatch" style="--swatch:${account.color || category?.color}"></span>
          ${escapeHtml(account.name)} ${actionIcon("chevron-down")}
        </button>
        <div class="row-meta">
          <span>${escapeHtml(category?.name || "Account")}</span>
          ${credit && account.cards?.length ? `<span>${activeCards} active ${activeCards === 1 ? "card" : "cards"}</span>` : ""}
          ${checkpoint ? `<span>${credit ? "Balance anchor " + formatDate(checkpoint.date) : checkpointLabel(checkpoint)}</span>`
            : `<span>${account.openingBalance === null ? "No balance checkpoint" : "Opening " + (credit ? formatCreditBalance(account.openingBalance) : formatMoney(account.openingBalance))}</span>`}
          ${isBankAccount(account) && account.bankAccountNumber && !expanded ? `<span>Account ending in ${escapeHtml(account.bankAccountNumber.slice(-4))}</span>` : ""}
        </div>

      </div>
      <div class="row-actions">
        <span class="amount ${credit && balance < 0 ? "expense" : ""}">${credit ? formatCreditBalance(balance) : formatAccountBalance(balance)}</span>
        ${metadataEditButton("accounts", account)}
        ${canDeleteCheckpoint ? `<button class="button ghost small icon" type="button" data-delete-checkpoint="${checkpoint.id}" data-checkpoint-account="${account.id}" aria-label="Remove balance checkpoint: ${escapeHtml(account.name)}" title="Remove balance checkpoint: ${escapeHtml(account.name)}">${actionIcon("circle-minus")}</button>` : ""}
        <button class="button ghost small icon is-danger" type="button" data-delete-account="${account.id}" aria-label="Delete account: ${escapeHtml(account.name)}" title="Delete account: ${escapeHtml(account.name)}">${actionIcon("trash")}</button>
      </div>
    </div>
    ${expanded ? `<section class="account-detail" aria-label="${escapeHtml(account.name)} details">
      <div class="transaction-tools" role="group" aria-label="Account details">
        ${[["activity", "Activity"], ["checkpoints", "Balance checkpoints"], ...(credit ? [["billing", "Cards & billing"]] : [])].map(([key, label]) =>
          `<button class="transaction-tool" type="button" data-account-detail="${key}" aria-pressed="${accountDetail === key}">${label}</button>`).join("")}
      </div>
      ${accountDetail === "billing" && credit ? renderCreditBilling(account, checkpoint, summary) + renderCreditCardRegistry(account)
        : accountDetail === "checkpoints" ? renderContextualCheckpointForm(account.id)
        : `<div class="transaction-list">${renderAccountActivity(account.id)}</div>`}
        ${isBankAccount(account) ? `<details class="format-help">
          <summary>${account.bankAccountNumber ? `Bank account ending in ${escapeHtml(account.bankAccountNumber.slice(-4))}` : "Add bank account number"}</summary>
          <form class="form-grid" data-bank-account-number="${escapeHtml(account.id)}">
            <label class="field span-12"><span class="field-label">Bank account number</span>
              <input class="control" type="password" inputmode="numeric" autocomplete="off" maxlength="34">
            </label>
            <div class="row-actions span-12">
              <button class="button ghost" type="submit">Save number</button>
              ${account.bankAccountNumber ? '<button class="button ghost" type="button" data-remove-bank-number>Remove number</button>' : ""}
            </div>
          </form>
        </details>` : ""}
    </section>` : ""}
    </div>
  `;
}

function renderCreditCardRegistry(account) {
  const accountId = escapeHtml(account.id);
  const cards = account.cards || [];
  const renderEditor = (card, ending = "") => `<form class="form-grid credit-card-editor" data-credit-account="${accountId}"
      data-credit-card-form="${escapeHtml(card?.id || "")}">
    <label class="field span-5"><span class="field-label">Card nickname</span><input class="control" name="nickname" required maxlength="60" value="${escapeHtml(card?.nickname || "")}"></label>
    <label class="field span-4"><span class="field-label">Last four digits</span><input class="control" name="lastFour" required pattern="[0-9]{4}" maxlength="4" inputmode="numeric" value="${escapeHtml(card?.lastFour || ending)}"></label>
    ${card ? `<label class="field span-3"><span class="field-label">Status</span><select name="status" class="control">
      <option value="active">Active</option><option value="retired" ${card.retired ? "selected" : ""}>Retired</option></select></label>` : ""}
    <div class="span-12 row-actions"><button type="submit" class="button">${card ? "Save card details" : "Add card"}</button></div>
  </form>`;
  return `<section class="credit-card-registry">
    <h3 class="card-title" tabindex="-1" data-credit-cards-heading>Cards on this account</h3>
    <details class="format-help"><summary>${account.institution ? "Edit issuer · " + escapeHtml(account.institution) : "Set card issuer"}</summary>
      <form class="form-grid credit-card-editor" data-credit-account="${accountId}" data-credit-issuer>
        <label class="field span-8"><span class="field-label">Issuer name on statement</span><input class="control" name="issuer" required maxlength="80" value="${escapeHtml(account.institution || "")}"></label>
        <div class="span-12 row-actions"><button type="submit" class="button">Save issuer</button></div>
      </form>
    </details>
    ${cards.map(card => `<details class="format-help"><summary>Edit ${escapeHtml(creditCardLabel(card))}</summary>${renderEditor(card)}</details>`).join("")}
    <details class="format-help"><summary>Add card</summary>${renderEditor(null, cards.length ? "" : creditCardEnding(account.maskedIdentifier))}</details>
  </section>`;
}

function latestCreditBill(account, ledger) {
  const drafts = [];
  for (const batch of ledger.importBatches || []) {
    for (const section of batch.statements || []) {
      if (section.accountId !== account.id || section.account?.kind !== "credit_card") continue;
      const end = section.originalPeriod?.end || section.period?.end;
      if (!isCalendarDate(end)) continue;
      // Older imports recorded the reconciled bill only as a signed checkpoint.
      const legacy = batch.source?.profile === "hdfc-credit-card-billing-v1" && account.balanceCheckpoints?.find(checkpoint =>
        checkpoint.date === end && checkpoint.statementOwned &&
        (checkpoint.importBatchId === batch.id || checkpoint.statementBatchIds?.includes(batch.id)));
      const bill = section.cardBill || (legacy ? {
        totalDueMinor: Math.round(-legacy.balance * 10 ** window.ManimanStatement.currencyExponent(section.account.currency || account.currency || ledger.settings.currency))
      } : null);
      if (bill) drafts.push({ ...bill, end, batchId: batch.id, mask: section.account.maskedIdentifier,
        accountScope: section.cardBalanceScope === "account" || Boolean(legacy) });
    }
  }
  const latest = drafts.sort((left, right) => right.end.localeCompare(left.end) ||
    Number(right.accountScope) - Number(left.accountScope))[0];
  if (!latest) return null;
  const peers = drafts.filter(bill => bill !== latest && bill.end === latest.end && bill.accountScope === latest.accountScope);
  const conflict = peers.some(bill => ["totalDueMinor", "minimumDueMinor", "dueDate"].some(key =>
    bill[key] != null && latest[key] != null && bill[key] !== latest[key]));
  return { ...latest, conflict };
}

function hasCardLimits(bill) {
  return bill?.creditLimitMinor != null || bill?.availableCreditMinor != null;
}

function latestConfirmedCreditField(account, ledger, field) {
  if (!account) return null;
  const currency = account.currency || ledger.settings.currency;
  let latest = null;
  for (const batch of ledger.importBatches || []) {
    for (const section of batch.statements || []) {
      const date = section.originalPeriod?.end;
      const amountMinor = section.cardBill?.[field];
      if (section.accountId !== account.id || !section.confirmedCardLimits?.includes(field) || section.account.currency !== currency
          || !isCalendarDate(date) || amountMinor == null) continue;
      if (!latest || date > latest.date) latest = { date, amountMinor, conflict: false };
      else if (date === latest.date && amountMinor !== latest.amountMinor) latest.conflict = true;
    }
  }
  return latest;
}

function canAdoptStatementCreditLimit(account, ledger, bill, date) {
  return bill.creditLimitMinor != null && isCalendarDate(date)
    && date > (account?.creditLimit?.statementDate || "")
    && date > (latestConfirmedCreditField(account, ledger, "creditLimitMinor")?.date || "")
    && (!account?.creditLimit || date >= (latestCreditBill(account, ledger)?.end || ""));
}

function formatCardMinor(amountMinor, currency) {
  const factor = 10 ** window.ManimanStatement.currencyExponent(currency);
  return new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, { style: "currency", currency })
    .format(amountMinor / factor);
}

function renderCreditLimitEditor(account, currency) {
  const savedMinor = account.creditLimit?.amountMinor;
  const digits = window.ManimanStatement.currencyExponent(currency);
  const amount = savedMinor == null ? "" : String(savedMinor).padStart(digits + 1, "0");
  const input = amount && digits ? amount.slice(0, -digits) + "." + amount.slice(-digits) : amount;
  return `<details class="format-help" data-credit-limit-editor>
    <summary>${savedMinor == null ? "Set credit limit" : "Edit credit limit"}</summary>
    <form class="form-grid credit-card-editor" data-credit-limit-form data-credit-account="${escapeHtml(account.id)}">
      <label class="field span-12"><span class="field-label">Credit limit (${escapeHtml(currency)})</span>
        <input class="control" name="creditLimit" inputmode="decimal" maxlength="24" aria-describedby="credit-limit-help" value="${input}">
      </label>
      <p class="muted span-12" id="credit-limit-help">Shared by cards on this account. Leave blank to clear.</p>
      <div class="row-actions span-12"><button class="button" type="submit">Save credit limit</button></div>
    </form>
  </details>`;
}

function renderCreditBilling(account, checkpoint, summary) {
  const bill = latestCreditBill(account, state);
  const currency = account.currency || state.settings.currency;
  const available = latestConfirmedCreditField(account, state, "availableCreditMinor");
  const formatMinor = value => value == null ? "Unavailable" : formatCardMinor(value, currency);
  const payments = bill && !bill.conflict ? creditActivityAfterCheckpoint(account, state, {
    date: bill.end, position: "end", importBatchId: bill.batchId
  }, summary.evidence).movements.filter(({ tx, amount }) => tx.type === "transfer" && amount > 0)
    .reduce((sum, item) => sum + item.amount, 0) : null;
  const charges = summary.movements.filter(item => item.amount < 0).reduce((sum, item) => sum - item.amount, 0);
  const credits = summary.movements.filter(item => item.amount > 0).reduce((sum, item) => sum + item.amount, 0);
  return `<div class="credit-billing">
    <section aria-label="Recorded outstanding">
      <h3 class="card-title">Recorded outstanding</h3>
      <p class="credit-billing-current"><strong>${formatCreditBalance(summary.balance)}</strong></p>
      <p class="muted">${checkpoint ? escapeHtml(balanceSourceLabel(checkpoint) + " · " + formatDate(checkpoint.date))
        : summary.balance === null ? "Add a balance checkpoint or review a card bill." : "Opening balance and recorded activity."}</p>
      ${summary.unverified ? '<p class="muted">Some movements use ledger dates while their billing dates are unverified.</p>' : ""}
      ${summary.conflicts ? '<p class="statement-warning">Some movements have conflicting dates. Review their statement evidence before including them.</p>' : ""}
      ${summary.balance === null ? "" : `<details class="credit-billing-details">
        <summary>How outstanding was calculated</summary>
        <dl>
          <div><dt>Balance at anchor</dt><dd>${formatCreditBalance(checkpoint?.balance ?? account.openingBalance ?? 0)}</dd></div>
          <div><dt>Charges since anchor</dt><dd>${formatMoney(charges)}</dd></div>
          <div><dt>Payments and other credits</dt><dd>${formatMoney(credits)}</dd></div>
        </dl>
      </details>`}
      <dl>
        <div><dt>Credit limit</dt><dd>${account.creditLimit ? formatMinor(account.creditLimit.amountMinor) : "Unset"}</dd></div>
        <div><dt>Available credit</dt><dd>${available && !available.conflict ? formatMinor(available.amountMinor) : "Unavailable"}
          ${available ? `<br><small class="muted">${available.conflict ? "Statements disagree for" : "Issuer reported ·"} ${formatDate(available.date)}</small>` : ""}</dd></div>
      </dl>
      ${renderCreditLimitEditor(account, currency)}
    </section>
    <section aria-label="Last confirmed bill">
      <h3 class="card-title">Last confirmed bill</h3>
      ${!bill ? '<p class="muted">Import a card statement to see its bill details.</p>' :
        bill.conflict ? `<p class="statement-warning">Bills for ${formatDate(bill.end)} disagree. Review the statements for this account.</p>` : `
        <p class="muted">${formatDate(bill.end)}${bill.mask ? " · " + escapeHtml(bill.mask) : ""}</p>
        <dl>
          <div><dt>Statement total</dt><dd>${formatMinor(bill.totalDueMinor)}</dd></div>
          <div><dt>Minimum due on bill</dt><dd>${formatMinor(bill.minimumDueMinor)}</dd></div>
          <div><dt>Payment due date</dt><dd>${bill.dueDate ? formatDate(bill.dueDate) : "Unavailable"}</dd></div>
          <div><dt>Payments recorded since bill</dt><dd>${formatMoney(payments)}</dd></div>
        </dl>`}
    </section>
  </div>`;
}

function buildDailyBalanceHistory(ledger, account, month) {
  const { start, end } = calendarMonthBounds(month);
  const currency = account.currency || ledger.settings.currency;
  const groups = new Map();
  const groupKey = (documentId, statementId) => JSON.stringify([documentId, statementId]);
  for (const batch of ledger.importBatches || []) {
    const profile = batch.source?.profile;
    if (batch.kind !== "statement" || batch.source?.extractionMethod !== "pdf_text" ||
        !["hdfc-bank-columns-v1", "icici-savings-columns-v1", "icici-savings-mode-columns-v1"].includes(profile)) continue;
    for (const section of batch.statements) {
      if (section.accountId !== account.id || section.account.currency !== currency) continue;
      // Older HDFC statements can omit an explicit account type.
      if (section.account.kind !== "savings" &&
          !(profile === "hdfc-bank-columns-v1" && section.account.kind === "unknown" && account.categoryId === "acctcat_savings")) continue;
      const key = groupKey(batch.documentId, section.statementId);
      if (!groups.has(key)) groups.set(key, { sections: [], rows: new Map() });
      groups.get(key).sections.push({ batch, section });
    }
  }

  // Any retained bank movement can interrupt a carry, even if its profile cannot establish a closing balance.
  const movements = new Map();
  for (const observation of ledger.statementObservations || []) {
    const row = observation.data;
    if (observation.accountId !== account.id || row.currency !== currency) continue;
    const date = row.postingDate || row.transactionDate;
    if (!isCalendarDate(date)) continue;
    if (date <= end && !movements.has(date)) movements.set(date, []);
    groups.get(groupKey(observation.documentId, observation.statementId))?.rows.set(observation.id, { row, date });
  }

  const compareLocation = (a, b) => a.row.sourceLocation.page - b.row.sourceLocation.page ||
    a.row.sourceLocation.row - b.row.sourceLocation.row;
  for (const [key, group] of groups) {
    const rows = [...group.rows.values()];
    const complete = group.sections.filter(({ section }) => section.extraction.status === "complete" &&
      section.extraction.excludedRows?.length === 0 && section.extraction.transactionRowCount === rows.length);
    if (!complete.length || !rows.every(({ row }) => Number.isSafeInteger(row.sourceLocation?.page) &&
        row.sourceLocation.page > 0 && Number.isSafeInteger(row.sourceLocation.row) && row.sourceLocation.row > 0)) continue;
    rows.sort(compareLocation);
    if (rows.some((item, index) => index && (rows[index - 1].date > item.date || compareLocation(rows[index - 1], item) === 0))) continue;

    const windows = complete.filter(({ section }) => {
      const { period, originalPeriod: original } = section;
      return period.status === "user_confirmed" && original?.status === "extracted" &&
        Number.isSafeInteger(original.evidence?.page) && original.evidence.page > 0 &&
        [period.start, period.end, original.start, original.end].every(isCalendarDate) &&
        rows.every(({ date }) => date >= original.start && date <= original.end);
    }).map(entry => {
      const { period, originalPeriod } = entry.section;
      return { ...entry, start: period.start > originalPeriod.start ? period.start : originalPeriod.start,
        end: period.end < originalPeriod.end ? period.end : originalPeriod.end };
    });
    for (const [index, { row, date }] of rows.entries()) {
      if (date > end || rows[index + 1]?.date === date || !Number.isSafeInteger(row.runningBalanceMinor)) continue;
      const window = windows.reduce((best, entry) => entry.start <= date && date <= entry.end &&
        (!best || entry.end > best.end) ? entry : best, null);
      const { batch, section } = window || complete[0];
      movements.get(date).push({ key, date, amountMinor: row.runningBalanceMinor, status: "observed",
        coverageEnd: window?.end, batchId: batch.id, institution: batch.institution, period: section.originalPeriod,
        location: row.sourceLocation });
    }
  }

  const monthDays = Array.from({ length: Number(end.slice(-2)) }, (_, index) => `${month}-${pad(index + 1)}`);
  const daily = [];
  let anchors = [];
  for (const date of [...new Set([...movements.keys(), ...monthDays])].sort()) {
    const observed = movements.get(date);
    const observedKeys = new Set(observed?.map(item => item.key));
    anchors = anchors.filter(item => item.coverageEnd >= date && !observedKeys.has(item.key));
    const carried = anchors.map(item => ({ ...item, status: "carried" }));
    // An overlapping statement's implied close can disagree with a direct reading.
    // A known movement always ends the previous carry, including an unresolvable movement.
    const candidates = observed ? (observed.length ? [...observed, ...carried] : []) : carried;
    const conflict = new Set(candidates.map(item => item.amountMinor)).size > 1;
    const evidence = conflict || !observed ? candidates : observed;
    if (conflict || observed) anchors = conflict ? [] : observed.filter(item => item.coverageEnd);
    if (date >= start) daily.push({ date, evidence, hasMovement: !!observed,
      status: conflict ? "conflict" : (evidence[0]?.status || "unknown"),
      amountMinor: conflict ? null : (evidence[0]?.amountMinor ?? null) });
  }
  return daily;
}

const balanceDayLabels = {
  observed: "Observed",
  carried: "Carried forward",
  unknown: "Unknown",
  conflict: "Conflicting evidence"
};

function bindDailyBalanceHistory() {
  const selector = document.querySelector("#balanceHistoryAccount");
  selector.addEventListener("change", () => {
    selectedBalanceAccountId = selector.value;
    renderDailyBalanceHistory(selectedBalanceAccountId);
  });
  renderDailyBalanceHistory(selector.value);
}

function renderDailyBalanceHistory(accountId) {
  const panel = document.querySelector("#dailyBalanceHistory");
  const account = findAccount(accountId) || state.accounts[0];
  if (!account) {
    panel.innerHTML = emptyState("Add an account to see its daily closing balances.");
    return;
  }
  const month = state.settings.selectedMonth;
  const days = buildDailyBalanceHistory(state, account, month);
  const firstEvidence = days.findIndex(day => day.status !== "unknown");
  if (firstEvidence < 0) {
    panel.innerHTML = emptyState(`No verified daily balances for ${monthLabel(month)}. Select another month or import a supported savings statement.`);
    return;
  }

  const currency = account.currency || state.settings.currency;
  const exponent = window.ManimanStatement.currencyExponent(currency);
  const money = new Intl.NumberFormat(currency === "INR" ? "en-IN" : undefined, { style: "currency", currency,
    minimumFractionDigits: exponent, maximumFractionDigits: exponent });
  const formatBalance = amount => {
    if (!exponent) return money.format(amount);
    const digits = String(Math.abs(amount)).padStart(exponent + 1, "0");
    return money.format(`${amount < 0 ? "-" : ""}${digits.slice(0, -exponent)}.${digits.slice(-exponent)}`);
  };
  const balances = days.filter(day => day.amountMinor !== null).map(day => day.amountMinor);
  const min = Math.min(...balances);
  const max = Math.max(...balances);
  const height = amount => max === min ? 0.5 : (max - amount) / (max - min);
  const hasValue = day => day?.amountMinor != null;
  const marker = status => `<span class="balance-marker" data-status="${status}" aria-hidden="true"></span>`;
  const lines = { observed: "", carried: "" };
  days.forEach((day, index) => {
    const previous = days[index - 1];
    if (!hasValue(day) || !hasValue(previous)) return;
    const status = day.status === "carried" ? "carried" : "observed";
    lines[status] += `M${index - 0.5},${height(previous.amountMinor) * 100}H${index + 0.5}V${height(day.amountMinor) * 100} `;
  });
  panel.innerHTML = `
    <div class="balance-chart-header">
      <p class="muted" id="balanceChartMonth">${monthLabel(month)}</p>
      <div class="balance-chart-legend">${Object.entries(balanceDayLabels).map(([status, label]) =>
        `<span>${marker(status)}${label}</span>`).join("")}</div>
    </div>
    <div class="balance-chart">
      <div class="balance-chart-axis" aria-hidden="true">
        ${balances.length ? max === min ? `<span class="balance-axis-flat">${formatBalance(max)}</span>`
          : `<span>${formatBalance(max)}</span><span>${formatBalance(min)}</span>` : ""}
      </div>
      <div class="balance-chart-scroll" role="group" aria-labelledby="dailyBalanceTitle balanceChartMonth" aria-describedby="balanceChartKeys">
        <div class="balance-chart-track" style="--chart-points:${days.length}">
          <svg class="balance-chart-line" viewBox="0 0 ${days.length} 100" preserveAspectRatio="none" aria-hidden="true">
            ${balances.length ? `<path class="balance-chart-grid" vector-effect="non-scaling-stroke"
              d="${(min === max ? [50] : min < 0 && max > 0 ? [0, height(0) * 100, 100] : [0, 100])
                .map(y => `M0,${y}H${days.length}`).join(" ")}"></path>` : ""}
            ${Object.entries(lines).map(([status, path]) => `<path data-status="${status}" vector-effect="non-scaling-stroke" d="${path}"></path>`).join("")}
          </svg>
          ${days.map((day, index) => {
            const label = [formatDate(day.date), balanceDayLabels[day.status], hasValue(day) ? formatBalance(day.amountMinor) : ""].filter(Boolean).join(" · ");
            return `<button class="balance-chart-day" type="button" aria-pressed="false" tabindex="-1"
                aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">
              <span class="balance-chart-slot" aria-hidden="true">
                ${hasValue(day) ? `<span class="balance-chart-value" style="--point-y:${height(day.amountMinor)}">${marker(day.status)}</span>` : ""}
              </span>
              <span class="balance-chart-tick" aria-hidden="true">
                ${!hasValue(day) ? marker(day.status) : ""}
                <span>${index % 5 === 0 || index === days.length - 1 ? index + 1 : ""}</span>
              </span>
            </button>`;
          }).join("")}
        </div>
      </div>
    </div>
    <p class="muted balance-chart-help" id="balanceChartKeys">Select a day for evidence. Use the arrow keys to move between days.<span class="balance-chart-swipe"> Swipe the chart for more dates.</span></p>
    <div class="balance-chart-detail" aria-live="polite"></div>`;

  const scroll = panel.querySelector(".balance-chart-scroll");
  const buttons = [...panel.querySelectorAll(".balance-chart-day")];
  const detail = panel.querySelector(".balance-chart-detail");
  let selected = firstEvidence;
  const selectDay = (index, focus = false) => {
    const previous = buttons[selected];
    previous.tabIndex = -1;
    previous.setAttribute("aria-pressed", "false");
    const button = buttons[index];
    button.tabIndex = 0;
    button.setAttribute("aria-pressed", "true");
    selected = index;
    detail.innerHTML = renderDailyBalanceEvidence(days[index], formatBalance);
    if (focus) button.focus({ preventScroll: true });
    if (button.offsetLeft < scroll.scrollLeft) scroll.scrollLeft = button.offsetLeft;
    else if (button.offsetLeft + button.offsetWidth > scroll.scrollLeft + scroll.clientWidth) {
      scroll.scrollLeft = button.offsetLeft + button.offsetWidth - scroll.clientWidth;
    }
  };
  buttons.forEach((button, index) => {
    button.addEventListener("click", () => selectDay(index, true));
    button.addEventListener("keydown", event => {
      const target = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: days.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      selectDay(Math.max(0, Math.min(days.length - 1, target)), true);
    });
  });
  selectDay(selected);
}

function renderDailyBalanceEvidence(day, formatBalance) {
  const note = {
    observed: "",
    carried: "No transactions on this date within the verified statement period.",
    unknown: day.hasMovement ? "A posted movement has no reliable closing balance." : "No verified closing balance is available for this date.",
    conflict: "The statements imply different closing balances for this date."
  }[day.status];
  return `<p class="row-title">${formatDate(day.date)} · ${balanceDayLabels[day.status]}
    ${day.amountMinor === null ? "" : `<span class="amount">${formatBalance(day.amountMinor)}</span>`}</p>
    ${note ? `<p class="muted">${note}</p>` : ""}
    ${day.evidence.length ? `<ul class="balance-source-list">${day.evidence.map(item => {
      const period = item.period;
      const range = isCalendarDate(period?.start) && isCalendarDate(period?.end) ?
        ` · ${formatDate(period.start)} – ${formatDate(period.end)}` : "";
      const carried = item.status === "carried" ? ` · From ${formatDate(item.date)}` : "";
      return `<li>${day.status === "conflict" ? `<strong>${formatBalance(item.amountMinor)}</strong> · ` : ""}
        ${escapeHtml(item.institution || "Statement")}${range} · Ref ${escapeHtml(item.batchId.slice(-8))} · PDF page ${item.location.page},
        extracted row ${item.location.row}${carried}</li>`;
    }).join("")}</ul>` : ""}`;
}

function renderAccountActivity(accountId) {
  const account = findAccount(accountId) || state.accounts[0];
  if (!account) return emptyState("No account selected.");
  const credit = isCreditAccount(account);
  const refundCategory = state.transactionCategories.find(category => category.id === "cat_refund")?.name || "Refund";
  const movements = sortedTransactions(state.transactions)
    .map((tx) => movementForAccount(tx, account.id))
    .filter(Boolean)
    .slice(0, 12);

  if (!movements.length) return emptyState("No activity for this account.");
  return movements.map((movement) => `
    <div class="transaction-row">
      <div>
        <p class="transaction-title">${escapeHtml(movement.description)}</p>
        <div class="transaction-meta">
          <span>${formatDate(movement.date)}</span>
          <span>${escapeHtml(credit && movement.type === "income" && movement.category === refundCategory ? "Refund" : movement.kind)}</span>
          ${(movement.tags || []).map((tag) => `<span class="tag-chip">${escapeHtml(tag)}</span>`).join("")}
        </div>
      </div>
      <span class="amount ${movement.amount >= 0 ? "income" : "expense"}">${movement.amount >= 0 ? "+" : "-"}${formatMoney(Math.abs(movement.amount))}</span>
    </div>
  `).join("");
}

function movementForAccount(tx, accountId) {
  if (tx.type === "transfer") {
    if (tx.accountId === accountId) return { ...tx, amount: -tx.amount, kind: "Transfer debit" };
    if (tx.toAccountId === accountId) return { ...tx, amount: tx.amount, kind: "Transfer credit" };
    return null;
  }
  if (tx.accountId !== accountId) return null;
  return { ...tx, amount: tx.type === "income" ? tx.amount : -tx.amount, kind: tx.type === "income" ? "Credit" : "Debit" };
}

function renderGoalRow(goal) {
  const progress = goal.target > 0 ? Math.min(100, Math.round((goal.saved / goal.target) * 100)) : 0;
  return `
    <div class="goal-row">
      <div>
        <p class="row-title">${escapeHtml(goal.name)}</p>
        <div class="progress">
          <div class="progress-track">
            <div class="progress-fill" style="--progress:${progress}%; --progress-color:${goal.color}"></div>
          </div>
          <div class="progress-label">
            <span>${formatMoney(goal.saved)} saved</span>
            <span>${formatMoney(goal.target)} target</span>
          </div>
        </div>
        <div class="row-meta">
          <span>${progress}% funded</span>
          ${goal.dueDate ? `<span>Due ${formatDate(goal.dueDate)}</span>` : ""}
        </div>
      </div>
      <div class="row-actions">
        <input class="control compact" data-goal-saved="${goal.id}" type="number" min="0" step="0.01" value="${goal.saved}">
        <button class="button small icon" type="button" data-save-goal="${goal.id}" aria-label="Save goal progress: ${escapeHtml(goal.name)}" title="Save goal progress: ${escapeHtml(goal.name)}">${actionIcon("save")}</button>
        <button class="button ghost small icon is-danger" type="button" data-delete-goal="${goal.id}" aria-label="Delete goal: ${escapeHtml(goal.name)}" title="Delete goal: ${escapeHtml(goal.name)}">${actionIcon("trash")}</button>
      </div>
    </div>
  `;
}

function renderBillMini(bill) {
  const month = state.settings.selectedMonth;
  const paid = isBillPaid(bill, month);
  return `
    <div class="bill-row">
      <div>
        <p class="row-title">${escapeHtml(bill.name)}</p>
        <div class="row-meta">
          <span>Due ${formatDate(billDateForMonth(bill, month))}</span>
          <span>${escapeHtml(bill.category)}</span>
        </div>
      </div>
      <span class="chip ${paid ? "green" : "amber"}">${paid ? "Paid" : formatMoney(bill.amount)}</span>
    </div>
  `;
}

function renderBillRow(bill) {
  const month = state.settings.selectedMonth;
  const paid = isBillPaid(bill, month);
  const dueDate = billDateForMonth(bill, month);
  const account = findAccount(bill.accountId);
  return `
    <div class="bill-row">
      <div>
        <p class="row-title">${escapeHtml(bill.name)}</p>
        <div class="row-meta">
          <span>${formatMoney(bill.amount)}</span>
          <span>Due ${formatDate(dueDate)}</span>
          <span>${escapeHtml(account?.name || "Account")}</span>
          <span>${escapeHtml(bill.category)}</span>
        </div>
      </div>
      <div class="row-actions">
        <span class="chip ${paid ? "green" : "amber"}">${paid ? "Paid" : "Due"}</span>
        <button class="button small icon" type="button" data-toggle-bill="${escapeHtml(bill.id)}" aria-label="${paid ? "Mark unpaid" : "Mark paid"}: ${escapeHtml(bill.name)}" title="${paid ? "Mark unpaid" : "Mark paid"}: ${escapeHtml(bill.name)}">${actionIcon(paid ? "rotate-ccw" : "check")}</button>
        <button class="button ghost small icon is-danger" type="button" data-delete-bill="${bill.id}" aria-label="Delete bill: ${escapeHtml(bill.name)}" title="Delete bill: ${escapeHtml(bill.name)}">${actionIcon("trash")}</button>
      </div>
    </div>
  `;
}

function renderAccountMixRow(row) {
  const percent = Math.max(2, Math.round(row.percent));
  return `
    <div class="bar-row">
      <div class="bar-top">
        <strong>${escapeHtml(row.name)}</strong>
        <span>${formatMoney(row.amount)}</span>
      </div>
      <div class="bar-track"><div class="bar-fill" style="width:${percent}%; background:${row.color}"></div></div>
    </div>
  `;
}

function renderTagChip(tag) {
  const value = typeof tag === "string" ? { name: tag, color: "#6b7280" } : tag;
  return `<span class="tag-chip" style="--tag-color:${value.color || "#6b7280"}">${escapeHtml(value.name)}</span>`;
}

function accountOptions(selectedId) {
  return state.accounts.map((account) => {
    const category = findAccountCategory(account.categoryId);
    return `<option value="${escapeHtml(account.id)}" ${account.id === selectedId ? "selected" : ""}>${escapeHtml(account.name)} - ${escapeHtml(category?.name || "Account")}</option>`;
  }).join("");
}

function accountCategoryOptions(selectedId) {
  return state.accountCategories.map((category) => `
    <option value="${category.id}" ${category.id === selectedId ? "selected" : ""}>${escapeHtml(category.name)} (${escapeHtml(category.kind)})</option>
  `).join("");
}

function categoryOptions(type, selected) {
  if (type === "transfer") return "";
  return transactionCategories(type).map((category) => `
    <option value="${escapeHtml(category.name)}" ${category.name === selected ? "selected" : ""}>${escapeHtml(category.name)}</option>
  `).join("");
}

function parseQuickEntries(input, options = {}) {
  return splitQuickText(input).map((part) => parseQuickEntry(part, options)).filter(Boolean);
}

function splitQuickText(input) {
  return input
    .split(/\n|;/)
    .flatMap((part) => {
      const pieces = part.split(/,(?!\d{3}\b)/).map((piece) => piece.trim()).filter(Boolean);
      if (pieces.length > 1 && pieces.every(hasNumber)) return pieces;
      return [part.trim()];
    })
    .filter(Boolean);
}

function parseQuickEntry(part, options = {}) {
  const amount = extractAmount(part);
  if (!amount || amount <= 0) return null;

  const type = detectType(part);
  const transferAccounts = type === "transfer" ? detectTransferAccounts(part) : null;
  const category = type === "transfer" ? "Transfer" : detectCategory(part, type);
  const account = transferAccounts?.from || detectAccount(part) || findAccount(options.defaultAccountId) || state.accounts[0];
  const toAccount = transferAccounts?.to || null;
  const date = detectDate(part);
  const description = cleanDescription(part, amount, account, category) || category;
  const tags = detectTags(`${description} ${category} ${part}`);
  ensureTags(tags);

  if (type === "transfer" && (!account || !toAccount || account.id === toAccount.id)) return null;

  return {
    id: uid("tx"),
    type,
    amount,
    description,
    category,
    accountId: account?.id || state.accounts[0]?.id || "",
    toAccountId: type === "transfer" ? toAccount?.id || "" : "",
    date,
    note: "",
    tags,
    billId: null,
    importBatchId: ""
  };
}

function isStatementEnvelope(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value) && value.format === "maniman.statement");
}

function statementDocumentIdentity(value) {
  return value.source.documentFingerprint || value.source.documentId;
}

function statementObservationIdentity(documentValue, section, row) {
  return JSON.stringify([statementDocumentIdentity(documentValue), section.statementId, row.observationId]);
}

function matchingReimportRow(incoming, saved) {
  const fields = ["transactionDate", "postingDate", "valueDate", "direction", "amountMinor", "currency",
    "runningBalanceMinor", "sourceTransactionId"];
  const text = value => value.normalize("NFKC").replace(/\s+/g, "");
  return saved?.sourceLocation?.page === incoming.sourceLocation.page && typeof saved.description === "string" &&
    fields.every(field => (incoming[field] ?? null) === (saved[field] ?? null)) &&
    text(incoming.description) === text(saved.description) &&
    stableStatementStringify(incoming.references) === stableStatementStringify(saved.references);
}

function crossConverterReimport(input, ledger) {
  const { converter, documentFingerprint, extractionMethod } = input.source;
  const python = "maniman-statement-converter";
  const browser = "maniman-browser-pdf";
  if (extractionMethod !== "pdf_text" || ![python, browser].includes(converter) ||
      !/^sha256:[a-f0-9]{64}$/.test(documentFingerprint || "")) return null;
  const other = converter === python ? browser : python;
  const prior = (ledger.importBatches || []).some(batch => batch.kind === "statement" &&
    batch.documentId === documentFingerprint && batch.source?.converter === other && batch.source.extractionMethod === "pdf_text");
  if (!prior) return null;
  return matchSavedPdfRows(input, ledger, documentFingerprint);
}

function creditCardPdfReimport(input, ledger) {
  const { documentFingerprint, extractionMethod } = input.source;
  if (extractionMethod !== "pdf_text" || !/^sha256:[a-f0-9]{64}$/.test(documentFingerprint || "") ||
      !input.statements.every(isCreditStatement)) return null;
  const prior = (ledger.importBatches || []).some(batch => batch.kind === "statement" &&
    batch.documentId === documentFingerprint && batch.statements.some(section => section.account?.kind === "credit_card"));
  return prior ? matchSavedPdfRows(input, ledger, documentFingerprint) : null;
}

function matchSavedPdfRows(input, ledger, documentFingerprint) {
  const savedBySection = new Map();
  const observations = new Map();
  const accountBySection = new Map();
  const transactionIds = new Set(ledger.transactions.map(transaction => transaction.id));
  const accountIds = new Set(ledger.accounts.map(account => account.id));
  const incomingIds = new Set(input.statements.map(section => section.statementId));
  for (const observation of ledger.statementObservations || []) {
    if (observation.documentId !== documentFingerprint) continue;
    if (!incomingIds.has(observation.statementId)) return { error: "This PDF was imported before, but the statement sections differ." };
    if (!savedBySection.has(observation.statementId)) savedBySection.set(observation.statementId, []);
    savedBySection.get(observation.statementId).push(observation);
  }
  let count = 0;
  for (const section of input.statements) {
    const saved = savedBySection.get(section.statementId) || [];
    if (saved.length !== section.transactions.length) {
      return { error: "This PDF was imported before, but the number of transactions differs." };
    }
    saved.sort((left, right) => (left.data?.sourceLocation?.page ?? 0) - (right.data?.sourceLocation?.page ?? 0) ||
      (left.data?.sourceLocation?.row ?? 0) - (right.data?.sourceLocation?.row ?? 0));
    // Row numbers can differ across converters. Compare the ordered evidence
    // within the same PDF and section, independently of any ledger edits.
    const accountId = saved[0]?.accountId;
    if (accountId) accountBySection.set(section.statementId, accountId);
    for (const [index, row] of section.transactions.entries()) {
      const original = saved[index];
      if (original.accountId !== accountId || !accountIds.has(accountId) || !transactionIds.has(original.transactionId) ||
          !matchingReimportRow(row, original.data)) {
        return { error: `This PDF was imported before, but its saved source differs at page ${row.sourceLocation.page}, transaction ${index + 1}.` };
      }
      observations.set(statementObservationIdentity(input, section, row), original);
    }
    count += saved.length;
  }
  return { count, observations, accountBySection };
}

function statementSourceMappingKey(institution, account) {
  if (!institution || !account.maskedIdentifier) return "";
  return JSON.stringify([institution.trim().toLowerCase(), account.kind || "unknown", account.maskedIdentifier.trim().toUpperCase(), account.currency || ""]);
}

function sameCardIssuer(left, right) {
  const key = value => String(value || "").normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  return Boolean(key(left)) && key(left) === key(right);
}

function registeredCardMatches(ledger, institution, section) {
  const ending = creditCardEnding(section.account?.maskedIdentifier);
  const currency = section.account?.currency;
  if (!isCreditStatement(section) || !ending || !currency) return [];
  return ledger.accounts.filter(account => isCreditAccount(account) &&
      sameCardIssuer(institution, account.institution) && currency === (account.currency || ledger.settings.currency))
    .flatMap(account => (account.cards || []).filter(card => card.lastFour === ending).map(card => ({ account, card })));
}

function existingStatementSections(ledger, documentId, sectionId, accountId) {
  return (ledger.importBatches || []).filter(batch => batch.kind === "statement" && batch.documentId === documentId)
    .flatMap(batch => batch.statements).filter(section => section.statementId === sectionId && section.accountId === accountId);
}

function statementPlacement(ledger, input, section, repeat) {
  const institution = input.institution?.name;
  const mappingKey = statementSourceMappingKey(institution, section.account);
  const mapped = statementMappingAccounts(ledger, mappingKey);
  const priorAccountId = repeat?.accountBySection?.get(section.statementId);
  if (priorAccountId) {
    const previous = existingStatementSections(ledger, statementDocumentIdentity(input), section.statementId, priorAccountId);
    const cardIds = new Set(previous.map(item => item.cardId).filter(Boolean));
    const candidates = registeredCardMatches(ledger, institution, section).filter(item => item.account.id === priorAccountId);
    return { accountId: priorAccountId, prior: previous[0], cardId: cardIds.size === 1 ? [...cardIds][0] :
      cardIds.size === 0 && candidates.length === 1 ? candidates[0].card.id : "",
      cardAmbiguous: cardIds.size > 1 || (cardIds.size === 0 && candidates.length > 1) };
  }
  const matches = registeredCardMatches(ledger, institution, section);
  const accounts = new Set([...mapped, ...matches.map(item => item.account.id)]);
  return {
    accountId: accounts.size === 1 ? [...accounts][0] : "",
    cardId: accounts.size === 1 && matches.length === 1 ? matches[0].card.id : "",
    cardAmbiguous: isCreditStatement(section) && (accounts.size > 1 || matches.length > 1)
  };
}

function statementIssueErrors(value) {
  const issues = [...(value.issues || [])];
  (value.statements || []).forEach((section) => {
    issues.push(...(section.extraction?.issues || []));
    (section.transactions || []).forEach((row) => issues.push(...(row.issues || [])));
  });
  const errors = issues.filter((issue) => issue.severity === "error").map(() => "Resolve converter errors before importing this statement.");
  (value.statements || []).forEach((section) => {
    if (section.extraction?.status !== "complete" || section.extraction?.excludedRows?.length) {
      errors.push("This extraction is incomplete. Resolve excluded or missing rows in the local converter first.");
    }
  });
  return [...new Set(errors)];
}

function stageStatementImport(value, options = {}) {
  if (!state || !window.ManimanSecureStorage?.isUnlocked()) return showToast("Unlock the vault before reviewing statement files.");
  if (!window.ManimanStatement) {
    showToast("The statement validator is unavailable. Reload the app before importing.");
    return;
  }
  const validation = window.ManimanStatement.validateStatementDocument(value);
  const creditRepeat = validation.valid ? creditCardPdfReimport(value, state) : null;
  const priorIssuer = creditRepeat?.count ? state.importBatches.find(batch => batch.documentId === statementDocumentIdentity(value))?.institution : "";
  pendingStatementImport = {
    document: value,
    validation,
    options,
    institutionName: priorIssuer || value.institution?.name || "",
    sections: validation.valid ? value.statements.map((section) => {
      const placement = statementPlacement(state, value, section, creditRepeat);
      return {
        accountId: placement.accountId,
        cardId: placement.cardId,
        cardAmbiguous: placement.cardAmbiguous,
        newAccountName: "",
        useClosingBalance: false,
        useCardLimits: false,
        newAccountKind: section.account.kind || "savings",
        periodStart: placement.prior?.period.start || section.period?.start || "",
        periodEnd: placement.prior?.period.end || section.period?.end || "",
        rows: section.transactions.map(() => ({ type: "", toAccountId: "", linkTransactionId: "" }))
      };
    }) : [],
    reviewIndex: 0,
    transferAccountDrafts: [],
    transferAccountEditor: null,
    smartGrouping: false,
    reviewed: false,
    error: ""
  };
  activeView = "imports";
  statementTab = "import";
  render();
  document.querySelector("#statementImportPreview")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function clearStatementImport() {
  pendingStatementImport = null;
}

function statementMappingAccounts(currentState, key) {
  if (!key) return new Set();
  const ids = new Set(currentState.accounts.map(account => account.id));
  return new Set((currentState.statementMappings || []).filter(mapping => mapping.key === key && ids.has(mapping.accountId)).map(mapping => mapping.accountId));
}

function clearVaultReviewState() {
  closeMobileEntry();
  mobileEntryAccountId = "";
  gameRewardNotice = "";
  gamePanel = "earned";
  clearStatementImport();
  statementTab = "import";
  accountTool = "";
  accountDetail = "";
  settingsPane = "preferences";
  labelReview = null;
  lastLabelEdit = null;
  activeTransactionTool = "";
  assignmentRuleDraft = null;
  ledgerView = { ...defaultLedgerView };
  transferCleanupPage = 0;
  ledgerBulk = null;
  lastLedgerBulk = null;
  reportRange = { mode: "month" };
  reportFilters = { ...defaultReportFilters };
  reportDetail = null;
  savedReportView = { id: "", version: null, detail: null };
  selectedBalanceAccountId = "";
  cancelPdfConversion();
}

if (typeof window.addEventListener === "function") window.addEventListener("maniman-vault-locked", clearVaultReviewState);

function statementMatchCandidates(row, accountId, currentState) {
  const exponent = window.ManimanStatement.currencyExponent(row.currency);
  const amounts = currentState.transactions.filter(tx => (tx.accountId === accountId || tx.toAccountId === accountId)
    && Math.round(tx.amount * (10 ** exponent)) === row.amountMinor && (!tx.currency || tx.currency === row.currency));
  const cardIds = new Set(currentState.accounts.filter(isCreditAccount).map(account => account.id));
  if (!cardIds.size) return amounts.filter(tx => tx.date === row.transactionDate);
  const observed = new Set((currentState.statementObservations || []).filter(item => item.accountId === accountId)
    .map(item => item.transactionId));
  return amounts.filter(tx => tx.date === row.transactionDate || (
    tx.type === "transfer" && cardIds.has(tx.toAccountId) && !cardIds.has(tx.accountId) && !observed.has(tx.id)
    && (row.direction === "credit"
      ? tx.toAccountId === accountId && /\b(?:payment(?: received| ref)?|autopay|auto debit)\b/i.test(row.description)
      : tx.accountId === accountId)
    && nearbyTransferDates(statementTransferDate(row), tx.date)
  ));
}

function statementTransferRail(row) {
  const prefix = /^\s*(?:(?:DEP\s+TFR\s+)?(NEFT)(?=DR\s*-|\b)|(IMPS|RTGS|UPI)\b)/i.exec(row.description || "");
  const rail = prefix?.[1] || prefix?.[2] || row.hints?.paymentRail;
  return /^(NEFT|IMPS|RTGS|UPI)$/i.test(rail || "") ? rail.toUpperCase() : "";
}

function statementOwnAccountHint(row, accountId, currentState) {
  if (!statementTransferRail(row) || !currentState.accounts.some(account => account.id === accountId)) return null;
  const description = row.description || "";
  const labelled = [...description.matchAll(/\b(?:bank\s*account|a\/c|acct|account)\s*(?:no\.?|number|#)?\s*[:#=-]?\s*([0-9]{5,34}|[x*]{2,}(?:[ \t]+[x*]+)*[ \t]*[0-9]{4})(?![\w])/gi)];
  const possible = currentState.accounts.filter(account => isBankAccount(account) &&
    isBankAccountNumber(account.bankAccountNumber));
  const distinct = new Set(labelled.map(match => match[1].toLowerCase().replace(/\s/g, "")));
  // Some bank transfers show only a masked fragment in narration.
  if (!distinct.size) {
    for (const match of description.matchAll(/(?:^|[ -])([x*]{2,}(?:[ \t]+[x*]+)*[ \t]*[0-9]{4})(?![\w])/gi)) {
      distinct.add(match[1].toLowerCase().replace(/\s/g, ""));
    }
  }
  if (!distinct.size) return null;
  if (distinct.size > 1) return { kind: "ambiguous" };
  const [identifier] = distinct;
  const masked = /^[x*]/.test(identifier);
  const matches = possible.filter(account => masked
    ? account.bankAccountNumber.endsWith(identifier.slice(-4))
    : account.bankAccountNumber === identifier);
  if (matches.length > 1) return { kind: "ambiguous" };
  if (matches.length !== 1 || matches[0].id === accountId ||
      matches[0].currency && matches[0].currency !== row.currency) return null;
  return { kind: masked ? "masked" : "exact", accountId: matches[0].id };
}

const narrationTransferProfiles = new Set(["hdfc-bank-columns-v1", "icici-savings-columns-v1", "icici-savings-mode-columns-v1"]);

function statementTransferToken(profile, row) {
  const id = window.ManimanStatement.narrationTransferId(profile, row.description);
  return id && `${id.rail}:${id.value}`;
}

function hdfcNeftReference(value) {
  const reference = value.replace(/\s+/g, "").toUpperCase();
  return /^HDFC[A-Z]\d{11}$/.test(reference) && /[1-9]/.test(reference) ? reference : null;
}

function hdfcNeftNarration(description) {
  const deposit = /^\s*DEP\s+TFR\s+NEFT\s*\*\s*HDFC0[A-Z0-9]{6}\s*\*([^*]+)\*/i.exec(description);
  if (deposit) return { direction: "credit", reference: hdfcNeftReference(deposit[1]) };

  const withdrawal = /^\s*NEFTDR\s*-\s*[A-Z]{4}0[A-Z0-9]{6}\s*-([\s\S]+)$/i.exec(description);
  if (!withdrawal) return null;
  const references = withdrawal[1].split("-").map(hdfcNeftReference).filter(Boolean);
  return { direction: "debit", reference: references.length === 1 ? references[0] : null };
}

function cleanupTransferToken(profile, row) {
  const description = row.description || "";
  const nativeId = window.ManimanStatement.narrationTransferId(profile, description);
  const neft = hdfcNeftNarration(description);
  if (neft && (!neft.reference || neft.direction !== row.direction || nativeId && nativeId.rail !== "NEFT")) return null;
  const slot = /^\s*(?:TRANSFER\s+(?:TO|FROM)\s+)?(UPI|IMPS)\s*\/\s*(DR|CR)\s*\/\s*(\d{12})(?=\s*(?:\/|$))/i.exec(description);
  // An empty result from a dedicated narration parser can indicate competing fields.
  if (narrationTransferProfiles.has(profile) && !nativeId && !slot && !neft) return null;
  const rail = nativeId?.rail || slot?.[1].toUpperCase() || statementTransferRail(row);
  if (!rail) return null;
  const ids = new Set(nativeId ? [nativeId.value] : []);
  if (neft) ids.add(neft.reference);
  if (slot) {
    if (slot[1].toUpperCase() !== rail || (slot[2].toUpperCase() === "DR" ? "debit" : "credit") !== row.direction) return null;
    ids.add(slot[3]);
  }
  const labelled = /(?:^|[\s/|;])(?:UTR|RRN)(?:\s*[:=#]\s*|\s+)([A-Z0-9][A-Z0-9-]{5,39})(?=$|[\s/|;,])/gi;
  for (const match of description.matchAll(labelled)) ids.add(match[1].toUpperCase());
  for (const ref of row.references || []) {
    if (/^(utr|rrn)$/i.test(ref.type)) {
      const value = ref.value.trim().toUpperCase();
      ids.add(neft && hdfcNeftReference(value) || value);
    }
  }
  // A bank-local reference field, masked number or free-standing numeric text is not a shared transfer ID.
  if (ids.size !== 1) return null;
  const [value] = ids;
  if (!/^[A-Z0-9][A-Z0-9-]{5,39}$/.test(value) || !/[0-9]/.test(value) || /^[0-]+$/.test(value)) return null;
  if (/^(UPI|IMPS)$/.test(rail) && !/^\d{12}$/.test(value) && value !== nativeId?.value) return null;
  return `${rail}:${value}`;
}

function statementTransferDate(row) {
  return row.postingDate || row.transactionDate;
}

function nearbyTransferDates(first, second) {
  const days = Math.abs(Date.parse(first) - Date.parse(second)) / 86400000;
  return days <= 3;
}

function statementAmountMatches(tx, row) {
  const factor = 10 ** window.ManimanStatement.currencyExponent(row.currency);
  return (!tx.currency || tx.currency === row.currency) &&
    (tx.amountMinor == null ? Math.round(tx.amount * factor) === row.amountMinor :
      tx.amountMinor === row.amountMinor && tx.amount === row.amountMinor / factor);
}

function statementTransferEvidence(ledger, tokenFor = statementTransferToken) {
  const profiles = new Map((ledger.importBatches || []).map(batch => [batch.id, batch.source?.profile]));
  const transactions = new Map(ledger.transactions.map(tx => [tx.id, tx]));
  const tokens = new Map();
  const byTransaction = new Map();
  for (const observation of ledger.statementObservations || []) {
    const tx = transactions.get(observation.transactionId);
    if (!tx) continue;
    const token = tokenFor(profiles.get(observation.importBatchId), observation.data);
    const item = { ...observation, tx, token };
    if (!byTransaction.has(tx.id)) byTransaction.set(tx.id, []);
    byTransaction.get(tx.id).push(item);
    if (!token) continue;
    if (!tokens.has(token)) tokens.set(token, []);
    tokens.get(token).push(item);
  }
  return { tokens, byTransaction };
}

function transferCleanupCandidates(ledger, evidence = statementTransferEvidence(ledger, cleanupTransferToken)) {
  const candidates = [];
  for (const [token, rows] of evidence.tokens) {
    if (new Set(rows.map(item => item.tx.id)).size !== 2) continue;
    const debit = rows.find(item => item.data.direction === "debit");
    const credit = rows.find(item => item.data.direction === "credit");
    if (!debit || !credit || debit.tx.id === credit.tx.id || debit.accountId === credit.accountId) continue;
    const [from, to] = [debit, credit].map(item => ledger.accounts.find(account => account.id === item.accountId));
    const { amountMinor, currency } = debit.data;
    if (!from || !to || [from, to].some(account => account.currency && account.currency !== currency)) continue;
    const legs = [debit, credit];
    if (!legs.every((item, index) => {
      const tx = item.tx;
      const other = legs[1 - index];
      const direction = item.data.direction;
      const endpointsMatch = tx.type === "transfer" ? tx.accountId === from.id && tx.toAccountId === to.id :
        tx.type === (direction === "debit" ? "expense" : "income") && tx.accountId === item.accountId && !tx.toAccountId;
      const sources = evidence.byTransaction.get(tx.id);
      return !tx.billId && endpointsMatch && statementAmountMatches(tx, debit.data) &&
        sources.every(source => source.token === token && source.accountId === item.accountId &&
          source.data.direction === direction && source.data.amountMinor === amountMinor && source.data.currency === currency &&
          nearbyTransferDates(statementTransferDate(source.data), statementTransferDate(other.data)) &&
          transferAccountConsistent(source.data, item.accountId, other.accountId, ledger));
    })) continue;
    const originals = legs.map(({ tx }) => {
      try { return JSON.parse(tx.statementOrigin?.snapshot || "null"); }
      catch (_) { return null; }
    });
    // Category edits on income or expenses cannot be represented as a transfer category.
    if (legs.some(({ tx }, index) => tx.type !== "transfer" &&
        tx.category !== (originals[index]?.category || unassignedCategory(tx.type, ledger.transactionCategories)))) continue;
    const descriptions = new Set(legs.filter(({ tx, data }) => tx.description !== maskNarratedAccountNumbers(data.description))
      .map(({ tx }) => tx.description));
    const dates = new Set(legs.flatMap(({ tx, data }, index) =>
      tx.date !== (originals[index]?.date ?? data.transactionDate) ? [tx.date] : []));
    if (descriptions.size > 1 || dates.size > 1) continue;
    const note = [...new Set(legs.map(({ tx }) => tx.note).filter(Boolean))].join("\n");
    if (note.length > 16000) continue;
    const survivor = debit.tx.type === "transfer" ? debit.tx : credit.tx.type === "transfer" ? credit.tx : debit.tx;
    const merged = { ...survivor, accountId: from.id, toAccountId: to.id, type: "transfer", category: "Transfer",
      date: [...dates][0] || debit.tx.date, description: [...descriptions][0] ?? survivor.description, note,
      tags: [...new Set(legs.flatMap(({ tx }) => tx.tags || []))] };
    const canRemoveWithLastImport = !descriptions.size &&
      legs.every(({ tx }) => tx.statementOrigin?.snapshot === statementTransactionSnapshot(tx));
    candidates.push({ debit, credit, merged, from, to, canRemoveWithLastImport });
  }
  return candidates;
}

function transferReviewEntry(tx, ledger, accounts, evidence) {
  if (!tx || tx.billId || !["expense", "income", "transfer"].includes(tx.type)) return null;
  const from = tx.type !== "income" ? accounts.get(tx.accountId) : null;
  const to = tx.type === "expense" ? null : accounts.get(tx.type === "income" ? tx.accountId : tx.toAccountId);
  if ((tx.type !== "income" && !from) || (tx.type !== "expense" && !to) || (from && from.id === to?.id)) return null;
  const currency = tx.currency || from?.currency || to?.currency || ledger.settings.currency;
  if ([from, to].some(account => account?.currency && account.currency !== currency)) return null;
  let factor;
  try { factor = 10 ** window.ManimanStatement.currencyExponent(currency); }
  catch (_) { return null; }
  const amountMinor = Math.round(tx.amount * factor);
  const amount = amountMinor / factor;
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || tx.amount !== amount ||
    (tx.amountMinor != null && tx.amountMinor !== amountMinor)) return null;
  const sources = evidence.byTransaction.get(tx.id) || [];
  if (sources.some(({ accountId, data }) => data.amountMinor !== amountMinor || data.currency !== currency ||
    accountId !== (data.direction === "debit" ? from?.id : to?.id))) return null;
  return { tx, from, to, currency, amountMinor, amount, sources };
}

function transferMergeEndpoints(left, right) {
  const from = left.from || right.from, to = left.to || right.to;
  if (left.tx.id === right.tx.id || !from || !to || from.id === to.id ||
    (left.from && right.from && left.from.id !== right.from.id) ||
    (left.to && right.to && left.to.id !== right.to.id)) return null;
  return { from, to };
}

function manualTransferCleanupMatch(ledger, ids, keepId) {
  if (ids.length !== 2) return null;
  const accounts = new Map(ledger.accounts.map(account => [account.id, account]));
  const evidence = statementTransferEvidence(ledger, cleanupTransferToken);
  const entries = ids.map(id => transferReviewEntry(ledger.transactions.find(tx => tx.id === id), ledger, accounts, evidence));
  const [left, right] = entries;
  if (!left || !right || left.currency !== right.currency || left.amountMinor !== right.amountMinor) return null;
  const endpoints = transferMergeEndpoints(left, right);
  if (!endpoints) return null;
  const survivor = keepId ? entries.find(entry => entry.tx.id === keepId) :
    entries.find(entry => entry.tx.type === "transfer") || left;
  if (!survivor) return null;
  const note = [...new Set(entries.map(({ tx }) => tx.note).filter(Boolean))].join("\n");
  if (note.length > 16000) return null;
  const { from, to } = endpoints;
  const tokens = new Set(entries.flatMap(({ sources }) => sources.map(source => source.token).filter(Boolean)));
  return { from, to, entries, conflictingReferences: tokens.size > 1,
    merged: { ...survivor.tx, type: "transfer", accountId: from.id, toAccountId: to.id, category: "Transfer",
      currency: left.currency, amount: left.amount, amountMinor: left.amountMinor, note,
      tags: [...new Set(entries.flatMap(({ tx }) => tx.tags || []))] },
    canRemoveWithLastImport: entries.every(({ tx }) => tx.statementOrigin?.snapshot === statementTransactionSnapshot(tx)) };
}

function transferReviewScopes({ from, to }) {
  const outgoing = from && JSON.stringify(["outgoing", from.id]);
  const incoming = to && JSON.stringify(["incoming", to.id]);
  const expense = from && JSON.stringify(["expense", from.id]);
  const income = to && JSON.stringify(["income", to.id]);
  if (!to) return { index: ["expenses", expense], search: ["incomes", outgoing] };
  if (!from) return { index: ["incomes", income], search: ["expenses", incoming] };
  const pair = JSON.stringify(["transfer", from.id, to.id]);
  return { index: [pair, outgoing, incoming], search: [pair, expense, income] };
}

function possibleTransferCleanupCandidates(ledger, evidence = statementTransferEvidence(ledger, cleanupTransferToken),
  exact = transferCleanupCandidates(ledger, evidence)) {
  const matched = new Set(exact.flatMap(({ debit, credit }) => [debit.tx.id, credit.tx.id]));
  const accounts = new Map(ledger.accounts.map(account => [account.id, account]));
  const byAmountAndDay = new Map();
  const entries = [];
  for (const tx of ledger.transactions) {
    if (matched.has(tx.id)) continue;
    const day = Date.parse(tx.date) / 86400000;
    if (!Number.isInteger(day)) continue;
    const entry = transferReviewEntry(tx, ledger, accounts, evidence);
    if (!entry) continue;
    entry.day = day;
    entry.key = entry.currency + ":" + entry.amountMinor + ":";
    entry.hasReference = entry.sources.some(source => source.token);
    const { index, search } = transferReviewScopes(entry);
    entry.search = search;
    for (const scope of index) {
      const bucket = entry.key + day + ":" + scope;
      if (!byAmountAndDay.has(bucket)) byAmountAndDay.set(bucket, []);
      byAmountAndDay.get(bucket).push(entry);
    }
    entries.push(entry);
  }
  const unique = new Map();
  for (const entry of entries) {
    let candidate;
    dates: for (let day = entry.day - 3; day <= entry.day + 3; day++) {
      for (const scope of entry.search) {
        for (const other of byAmountAndDay.get(entry.key + day + ":" + scope) || []) {
          if (entry.hasReference && other.hasReference) continue;
          const endpoints = transferMergeEndpoints(entry, other);
          if (!endpoints || ![entry, other].every(item => item.sources.every(({ accountId, data }) =>
            transferAccountConsistent(data, accountId, data.direction === "debit" ? endpoints.to.id : endpoints.from.id, ledger)))) continue;
          if (candidate) {
            candidate = null;
            break dates;
          }
          candidate = { ...endpoints, other };
        }
      }
    }
    if (candidate) unique.set(entry.tx.id, candidate);
  }
  return entries.flatMap(entry => {
    const match = unique.get(entry.tx.id);
    if (!match || unique.get(match.other.tx.id)?.other !== entry || entry.tx.id >= match.other.tx.id) return [];
    return [{ from: match.from, to: match.to, entries: [entry, match.other] }];
  });
}

function transferPairKey(ids) {
  return JSON.stringify([...ids].sort());
}

function normalizeRejectedTransferPairs(pairs, transactions) {
  if (!Array.isArray(pairs) || !pairs.length) return [];
  const ids = new Set(transactions.map(tx => tx.id));
  const unique = new Map();
  for (const pair of pairs) {
    if (!Array.isArray(pair) || pair.length !== 2 || pair[0] === pair[1] || !pair.every(id => ids.has(id))) continue;
    unique.set(transferPairKey(pair), [...pair].sort());
  }
  return [...unique.values()];
}

function transferSuggestionIds(match) {
  return match.entries ? match.entries.map(({ tx }) => tx.id) : [match.debit.tx.id, match.credit.tx.id];
}

function transferReviewSuggestions(ledger) {
  const evidence = statementTransferEvidence(ledger, cleanupTransferToken);
  const exact = transferCleanupCandidates(ledger, evidence);
  const possible = possibleTransferCleanupCandidates(ledger, evidence, exact);
  const rejected = new Set((ledger.rejectedTransferPairs || []).map(transferPairKey));
  return [...exact, ...possible].filter(match => !rejected.has(transferPairKey(transferSuggestionIds(match))));
}

function buildTransferRejection(ledger, ids) {
  const key = transferPairKey(ids);
  if (!transferReviewSuggestions(ledger).some(match => transferPairKey(transferSuggestionIds(match)) === key)) return null;
  return { ...ledger, rejectedTransferPairs: normalizeRejectedTransferPairs([...(ledger.rejectedTransferPairs || []), ids], ledger.transactions) };
}

function buildTransferCleanupPlan(ledger, debitId, creditId, keepId = "") {
  const ids = new Set([debitId, creditId]);
  const key = transferPairKey(ids);
  if (!keepId && (ledger.rejectedTransferPairs || []).some(pair => transferPairKey(pair) === key)) return null;
  const match = keepId ? manualTransferCleanupMatch(ledger, [...ids], keepId) :
    transferCleanupCandidates(ledger).find(item => item.debit.tx.id === debitId && item.credit.tx.id === creditId);
  if (!match) return null;
  const next = JSON.parse(JSON.stringify(ledger));
  next.statementObservations ||= [];
  next.importBatches ||= [];
  const merged = { ...match.merged, statementEvidence: [], importBatchId: "", statementOrigin: null };
  const credited = ledger.transactions.reduce((flags, tx) => ids.has(tx.id) ? flags | (tx.gameCredit || 0) : flags, 0);
  if (credited) merged.gameCredit = credited;
  for (const observation of next.statementObservations) {
    if (!ids.has(observation.transactionId)) continue;
    observation.transactionId = merged.id;
    merged.statementEvidence.push(observation.id);
  }
  const sourceIds = new Set(next.statementObservations.filter(item => item.transactionId === merged.id).map(item => item.importBatchId));
  const ownerBatch = match.canRemoveWithLastImport ? next.importBatches.find(batch => batch.kind === "statement" && sourceIds.has(batch.id)) : null;
  setReconciledTransferOrigin(merged, next.importBatches, ids, ownerBatch);
  next.transactions = next.transactions.filter(tx => !ids.has(tx.id) || tx.id === merged.id)
    .map(tx => tx.id === merged.id ? merged : tx);
  next.rejectedTransferPairs = normalizeRejectedTransferPairs(next.rejectedTransferPairs, next.transactions);
  return next;
}

function setReconciledTransferOrigin(transfer, batches, replacedIds, ownerBatch) {
  transfer.importBatchId = ownerBatch?.id || "";
  transfer.statementOrigin = null;
  for (const batch of batches) {
    if (batch.kind !== "statement") continue;
    batch.createdTransactionIds = batch.createdTransactionIds.filter(id => !replacedIds.has(id));
    for (const id of replacedIds) delete batch.transactionSnapshots[id];
  }
  if (ownerBatch) {
    const snapshot = statementTransactionSnapshot(transfer);
    transfer.statementOrigin = { importBatchId: ownerBatch.id, snapshot };
    ownerBatch.createdTransactionIds.push(transfer.id);
    ownerBatch.transactionSnapshots[transfer.id] = snapshot;
  }
}

function renderTransferCleanup(candidates = transferReviewSuggestions(state)) {
  const pageSize = 20;
  const pageCount = Math.max(1, Math.ceil(candidates.length / pageSize));
  transferCleanupPage = Math.min(transferCleanupPage, pageCount - 1);
  const start = transferCleanupPage * pageSize;
  const visible = candidates.slice(start, start + pageSize);
  return `<section id="transferCleanup" class="transfer-review-panel" aria-labelledby="transaction-tool-transfers" ${activeTransactionTool === "transfers" ? "" : "hidden"}>
    <div class="transfer-review-list">${visible.length ? visible.map(renderTransferSuggestion).join("") : '<p class="muted">No transfer matches found.</p>'}</div>
    ${pageCount > 1 ? `<nav class="row-actions transfer-review-pages" aria-label="Duplicate transfer pages">
      <button class="button ghost small" type="button" data-transfer-cleanup-page="${transferCleanupPage - 1}" ${transferCleanupPage === 0 ? "disabled" : ""}>Previous</button>
      <span>Page ${transferCleanupPage + 1} of ${pageCount}</span>
      <button class="button ghost small" type="button" data-transfer-cleanup-page="${transferCleanupPage + 1}" ${transferCleanupPage + 1 === pageCount ? "disabled" : ""}>Next</button>
    </nav>` : ""}
  </section>`;
}

function renderTransferSuggestion(match) {
  const { debit, credit, from, to, merged, entries } = match;
  const ids = escapeHtml(JSON.stringify(transferSuggestionIds(match)));
  const route = `${escapeHtml(from.name)} → ${escapeHtml(to.name)} · ${formatMoney(entries ? entries[0].tx.amount : merged.amount)}`;
  return `<div class="transfer-review-pair">
    <div class="transfer-review-evidence">${entries ? `<strong>Possible match</strong><br><span>${route}</span><br>
      <span class="muted">${entries.map(({ tx }) => tx.date).sort().map(formatDate).join(" · ")}</span>` : `<strong>${route}</strong><br>
      <span class="muted">Debit · ${formatDate(statementTransferDate(debit.data))} · ${escapeHtml(debit.tx.description)}</span><br>
      <span class="muted">Credit · ${formatDate(statementTransferDate(credit.data))} · ${escapeHtml(credit.tx.description)}</span><br>
      <span class="muted">Keep one transfer on ${formatDate(merged.date)} · ${escapeHtml(merged.description)}</span>`}</div>
    <div class="row-actions transfer-review-actions">
      <button class="button ghost" type="button" data-reject-transfer="${ids}">Reject suggestion</button>
      ${entries ? `<button class="button" type="button" data-select-transfer-merge="${ids}">Review pair</button>` :
        `<button class="button" type="button" data-reconcile-transfer="${ids}">Merge pair</button>`}
    </div>
  </div>`;
}

function focusTransferCleanup() {
  const button = document.querySelector("#transaction-tool-transfers");
  if (!button) return;
  showTransactionTool("transfers");
  button.focus();
}

async function rejectTransferSuggestion(ids) {
  const next = buildTransferRejection(state, ids);
  if (!next) return showToast("This suggestion is no longer available.");
  await saveLedgerUpdate(next, () => {
    const key = transferPairKey(ids);
    if (ledgerBulk?.suggestionKey === key && transferPairKey(ledgerBulk.selected) === key) ledgerBulk = null;
    render();
    focusTransferCleanup();
    showToast("Suggestion rejected.");
  }, () => showToast("The rejection could not be saved. Try again."));
}

async function commitTransferCleanup(debitId, creditId, keepId = "") {
  if (!window.ManimanSecureStorage?.isUnlocked() || vaultOperationDepth) return;
  const owner = captureVaultContext();
  const next = buildTransferCleanupPlan(state, debitId, creditId, keepId);
  if (!next) return showToast("This transfer match changed. Review the entries again.");
  if (!confirmDestructiveAction("Merge these transfer entries?", "One ledger entry will be removed. Linked statement records will stay with the surviving transfer.")) return;
  if (state.game?.enabled) {
    const legs = state.transactions.filter(tx => tx.id === debitId || tx.id === creditId);
    const survivor = next.transactions.find(tx => tx.id === debitId || tx.id === creditId);
    const identity = transferPairKey(legs.map(tx => tx.statementEvidence?.[0] || tx.id));
    const evidence = new Set(legs.flatMap(tx => tx.statementEvidence || []));
    const hasReference = state.statementObservations.some(observation => evidence.has(observation.id) && transferReferences(observation.data).size);
    const events = [{ kind: "reconcile", type: "transfer", id: identity, manual: !hasReference }];
    if (survivor && isCreditAccount(findAccount(survivor.toAccountId)) && !isCreditAccount(findAccount(survivor.accountId))) {
      events.push({ kind: "reconcile", type: "repayment", id: identity });
    }
    gameActivity(next, { events, removed: legs.filter(tx => tx.id !== survivor?.id) });
  }
  setVaultOperationBusy(true);
  try {
    await window.ManimanSecureStorage.save(next);
  } catch (_) {
    if (vaultContextMatches(owner)) showToast("The transfer could not be saved. Try again.");
    return;
  } finally {
    setVaultOperationBusy(false);
  }
  if (!vaultContextMatches(owner)) return;
  summarizeGameAwards(state, next);
  state = next;
  if (keepId) ledgerBulk = null;
  render();
  if (keepId) document.querySelector("#ledgerHeading")?.focus();
  else focusTransferCleanup();
  void syncEncryptedState();
  showToast("Transfer merged.");
}

function transferAccountConsistent(row, sourceId, otherId, ledger) {
  const hint = statementOwnAccountHint(row, sourceId, ledger);
  return !hint || hint.accountId === otherId;
}

function oppositeNarrationTransferMatches(row, accountId, ledger, profile, evidence) {
  const token = statementTransferToken(profile, row);
  const nearby = token ? (evidence.tokens.get(token) || []).filter(item =>
    nearbyTransferDates(statementTransferDate(row), statementTransferDate(item.data))) : [];
  const byId = new Set(nearby.map(item => item.tx.id));
  if (byId.size !== 1) return [];
  const tx = nearby[0].tx;
  if (tx.billId || !statementAmountMatches(tx, row)) return [];
  const transfer = tx.type === "transfer";
  const oppositeType = row.direction === "debit" ? "income" : "expense";
  if (!transfer && (tx.type !== oppositeType || tx.category !== unassignedCategory(oppositeType, ledger.transactionCategories) || tx.toAccountId)) return [];
  const [sourceId, otherId] = !transfer ? [accountId, tx.accountId] :
    row.direction === "debit" ? [tx.accountId, tx.toAccountId] : [tx.toAccountId, tx.accountId];
  if (sourceId !== accountId || sourceId === otherId ||
      !ledger.accounts.some(account => account.id === otherId && (!account.currency || account.currency === row.currency)) ||
      !transferAccountConsistent(row, sourceId, otherId, ledger)) return [];
  const sources = evidence.byTransaction.get(tx.id);
  if (sources.some(item => item.accountId !== otherId || item.token && item.token !== token) || !nearby.every(item => item.accountId === otherId &&
    item.data.direction !== row.direction && item.data.amountMinor === row.amountMinor && item.data.currency === row.currency &&
    transferAccountConsistent(item.data, otherId, sourceId, ledger))) return [];
  return [tx];
}

function statementOppositeTransferMatches(row, accountId, currentState, { requireUniqueReference = false, profile, evidence } = {}) {
  if (narrationTransferProfiles.has(profile)) {
    return oppositeNarrationTransferMatches(row, accountId, currentState, profile, evidence || statementTransferEvidence(currentState));
  }
  const rail = statementTransferRail(row);
  if (!rail) return [];
  const references = transferReferences(row);
  if (!references.size || requireUniqueReference && references.size !== 1) return [];
  return statementMatchCandidates(row, accountId, currentState).filter(tx => {
    if (tx.type !== "transfer") return false;
    const sourceMatches = row.direction === "debit" ? tx.accountId === accountId : tx.toAccountId === accountId;
    const otherId = row.direction === "debit" ? tx.toAccountId : tx.accountId;
    if (!sourceMatches || accountId === otherId || !currentState.accounts.some(account => account.id === otherId)) return false;
    const evidence = (currentState.statementObservations || []).filter(item => item.transactionId === tx.id);
    if (evidence.some(item => item.accountId === accountId)) return false;
    const opposite = evidence.filter(item => item.accountId === otherId &&
      item.data.currency === row.currency && item.data.amountMinor === row.amountMinor &&
      item.data.transactionDate === row.transactionDate && item.data.direction === (row.direction === "debit" ? "credit" : "debit") &&
      statementTransferRail(item.data) === rail);
    const otherReferences = new Set(opposite.flatMap(item => [...transferReferences(item.data)]));
    return (!requireUniqueReference || otherReferences.size === 1) && [...otherReferences].some(ref => references.has(ref));
  });
}

function transferReferences(row) {
  const references = (row.references || []).filter(ref => /^(bank_reference|utr|rrn)$/i.test(ref.type))
    .map(ref => ref.value.trim().toUpperCase());
  const imps = /^\s*(?:MMT\s*\/\s*IMPS\s*\/\s*(\d{12})(?=\s*(?:\/|$))|IMPS-(\d{12})(?=-|$))/i.exec(row.description || "");
  if (imps) references.push(imps[1] || imps[2]);
  return new Set(references.filter(value => /^[A-Z0-9-]{6,80}$/.test(value) &&
      /[0-9]/.test(value) && !/^0+$/.test(value)));
}

function statementBulkTransferGroups(input, sections, ledger, { includeStaged = false, includeReviewed = false } = {}) {
  const observed = new Set((ledger.statementObservations || []).map(item => item.id));
  const claimed = new Map();
  const candidates = [];
  const profile = input.source.profile;
  const usesNarrationId = narrationTransferProfiles.has(profile);
  const evidence = usesNarrationId ? statementTransferEvidence(ledger) : null;
  const seenTokens = new Map();
  if (usesNarrationId) for (const section of input.statements) for (const row of section.transactions) {
    if (observed.has(statementObservationIdentity(input, section, row))) continue;
    const token = statementTransferToken(profile, row);
    if (token) seenTokens.set(token, (seenTokens.get(token) || 0) + 1);
  }
  const transfersByDate = new Map();
  for (const tx of ledger.transactions) {
    if (tx.type !== "transfer") continue;
    if (!transfersByDate.has(tx.date)) transfersByDate.set(tx.date, []);
    transfersByDate.get(tx.date).push(tx);
  }
  input.statements.forEach((section, sectionIndex) => {
    const config = sections?.[sectionIndex];
    if (!config?.accountId || config.accountId === "__new__") return;
    section.transactions.forEach((row, rowIndex) => {
      const choice = config.rows?.[rowIndex];
      if (observed.has(statementObservationIdentity(input, section, row))) return;
      const key = `${sectionIndex}:${rowIndex}`;
      const transfers = transfersByDate.get(row.transactionDate) || [];
      const dateLedger = { ...ledger, transactions: transfers };
      const matches = statementOppositeTransferMatches(row, config.accountId, dateLedger, { profile, evidence });
      for (const id of new Set([...matches.map(tx => tx.id), choice?.linkTransactionId].filter(Boolean))) {
        if (!claimed.has(id)) claimed.set(id, new Set());
        claimed.get(id).add(key);
      }
      if (!choice || matches.length !== 1 || !includeReviewed &&
        (choice.type || choice.linkTransactionId) && !(includeStaged && choice.bulkTransferLink)) return;
      const tx = matches[0];
      if (!includeReviewed && tx.type !== "transfer") return;
      if (usesNarrationId && seenTokens.get(statementTransferToken(profile, row)) !== 1) return;
      if (!usesNarrationId && !statementOppositeTransferMatches(row, config.accountId, { ...dateLedger, transactions: [tx] }, { requireUniqueReference: true }).length) return;
      const otherId = tx.type !== "transfer" ? tx.accountId : row.direction === "debit" ? tx.toAccountId : tx.accountId;
      const hint = statementOwnAccountHint(row, config.accountId, ledger);
      if (!usesNarrationId && hint?.accountId !== otherId) return;
      candidates.push({ key, row, choice, tx, otherId });
    });
  });
  const groups = new Map();
  for (const item of candidates) {
    if (claimed.get(item.tx.id).size !== 1) continue;
    const key = JSON.stringify([item.tx.accountId, item.tx.toAccountId, item.row.direction]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return [...groups.values()];
}

function applyStatementTransferGroup(group, selected, batchId = uid("transfer-review")) {
  for (const item of group) {
    if (!selected.has(item.key)) continue;
    classifyStatementRow(item.choice, "transfer");
    Object.assign(item.choice, { toAccountId: item.otherId, linkTransactionId: item.tx.id, keepSeparate: false,
      bulkTransferLink: item.tx.id, bulkTransferBatch: batchId });
  }
  return batchId;
}

function clearStatementTransferGroup(sections, batchId = "") {
  sections.forEach(section => section.rows.forEach(choice => {
    if (choice.bulkTransferLink && (!batchId || choice.bulkTransferBatch === batchId)) {
      classifyStatementRow(choice, "");
      Object.assign(choice, { toAccountId: "", linkTransactionId: "", bankTransferLink: "", bulkTransferLink: "", bulkTransferBatch: "" });
    }
  }));
}

function renderStatementTransferGroups(pending) {
  if (pending.creditRepeat) return "";
  const groups = statementBulkTransferGroups(pending.document, pending.sections, state);
  const applied = pending.sections.flatMap(section => section.rows).filter(row => row.bulkTransferLink).length;
  if (!groups.length && !applied) return "";
  return `<section aria-label="Transfer confirmation">
    ${groups.map((group, index) => {
      const { tx, row } = group[0];
      const pair = `${findAccount(tx.accountId)?.name || "Account"} → ${findAccount(tx.toAccountId)?.name || "Account"}`;
      return `<details class="statement-section" data-transfer-group="${index}">
        <summary>${escapeHtml(pair)} · ${transferDirectionLabel(row.direction)} · ${group.length} ${group.length === 1 ? "match" : "matches"}</summary>
        <p class="muted">${narrationTransferProfiles.has(pending.document.source.profile) ?
          "These opposite movements share a statement transaction ID, amount and currency. Their bank dates are within three days." :
          "These opposite movements share an account identifier, reference, date, amount and currency."}</p>
        ${group.map(item => `<label class="statement-review-check"><input type="checkbox" value="${item.key}" data-bulk-selection="${escapeHtml(JSON.stringify([item.key, item.tx.id]))}" ${pending.excludedTransferMatches?.has(JSON.stringify([item.key, item.tx.id])) ? "" : "checked"}>
          ${formatDate(statementTransferDate(item.row))} · ${formatMoney(item.tx.amount)} · PDF page ${item.row.sourceLocation?.page || "?"}, row ${item.row.sourceLocation?.row || "?"}</label>`).join("")}
        <button class="button ghost small" type="button" data-confirm-transfer-group>Confirm selected transfers</button></details>`;
    }).join("")}
    ${applied ? `<div class="row-actions"><span>${applied} transfer ${applied === 1 ? "link" : "links"} staged for import.</span><button id="undoBulkTransferLinks" class="button ghost small" type="button">Undo last bulk confirmation</button></div>` : ""}
  </section>`;
}

function isCreditStatement(section) {
  return section.sourceKind === "card_statement" && section.account?.kind === "credit_card";
}

function creditBillFromStatement(section) {
  if (!isCreditStatement(section)) return null;
  const { totalDueMinor, minimumDueMinor, dueDate, creditLimitMinor, availableCreditMinor } = section.cardBill || {};
  const verifiedTotal = section.balances?.signConvention === "positive_liability_balance"
    && window.ManimanStatement.verifiedCardClosing(section) ? section.balances.closing.amountMinor : null;
  const bill = { totalDueMinor: totalDueMinor ?? verifiedTotal, minimumDueMinor: minimumDueMinor ?? null, dueDate: dueDate ?? null };
  if (creditLimitMinor != null) bill.creditLimitMinor = creditLimitMinor;
  if (availableCreditMinor != null) bill.availableCreditMinor = availableCreditMinor;
  return Object.values(bill).some(value => value !== null) ? bill : null;
}

function statementClosingCheckpoint(section, currency) {
  const closing = section.balances?.closing;
  if (!closing || !["positive_asset_balance", "positive_liability_balance", "signed_balance"].includes(section.balances.signConvention)) return null;
  if (isCreditStatement(section) && !window.ManimanStatement.verifiedCardClosing(section)) return null;
  const factor = 10 ** window.ManimanStatement.currencyExponent(currency);
  return {
    date: closing.date, position: closing.position,
    balance: (section.balances.signConvention === "positive_liability_balance" ? -1 : 1) * closing.amountMinor / factor,
    source: "bank_statement"
  };
}

function statementCheckpointDecision(account, proposal) {
  const active = activeBalanceCheckpoint(account);
  if (!active || compareCheckpointsAsc(proposal, active) > 0) return "available";
  if (compareCheckpointsAsc(proposal, active) === 0 && proposal.balance === active.balance) return "matching";
  return "protected";
}

function balanceSourceLabel(checkpoint) {
  if (!checkpoint) return "Opening balance";
  return checkpoint.source === "bank_statement" ? "Reviewed statement" :
    checkpoint.source === "account_created" ? "Account opening" : "Manual checkpoint";
}

function renderStatementCreditLimits(section, config, account, index, bill) {
  if (!hasCardLimits(bill)) return "";
  const currency = section.account.currency;
  const date = section.period.end;
  const fields = [
    bill.creditLimitMinor == null ? "" : "Credit limit " + formatCardMinor(bill.creditLimitMinor, currency),
    bill.availableCreditMinor == null ? "" : "Available credit " + formatCardMinor(bill.availableCreditMinor, currency)
  ].filter(Boolean);
  const canAdopt = canAdoptStatementCreditLimit(account, state, bill, date);
  return `<p><strong>Issuer credit figures</strong> · ${escapeHtml(formatDate(date) + " · " + fields.join(" · "))}</p>
    ${!canAdopt && bill.creditLimitMinor != null && bill.creditLimitMinor !== account?.creditLimit?.amountMinor ?
      '<p class="muted">Credit limit updates require newer statement evidence.</p>' : ""}
    <label class="statement-review-check"><input type="checkbox" data-statement-card-limits="${index}" ${config.useCardLimits ? "checked" : ""}>
      These credit figures cover the full credit account.${canAdopt ? " Save the reported credit limit." : ""}</label>`;
}

function renderStatementBalanceChoice(section, config, index) {
  const account = findAccount(config.accountId);
  const selected = account || config.accountId === "__new__";
  if (!selected) return '<p class="muted">Choose an account to review its balance checkpoint.</p>';
  const current = activeBalanceCheckpoint(account);
  const currency = section.account.currency || section.transactions[0]?.currency;
  const compatible = currency === state.settings.currency && (!account?.currency || account.currency === currency);
  const card = isCreditStatement(section);
  const sameKind = card === isCreditAccount(account || { kind: config.newAccountKind });
  const proposal = compatible && sameKind ? statementClosingCheckpoint(section, currency) : null;
  const decision = proposal && statementCheckpointDecision(account, proposal);
  const canUse = decision === "available" || (decision === "matching" && current.statementOwned);
  const bill = card && compatible ? creditBillFromStatement(section) : null;
  const billFields = bill ? [
    bill.totalDueMinor == null ? "" : "Amount due " + formatMoney(bill.totalDueMinor / 10 ** window.ManimanStatement.currencyExponent(currency)),
    bill.dueDate ? "Due " + formatDate(bill.dueDate) : ""
  ].filter(Boolean) : [];
  const unavailableReason = !compatible ? "The statement currency must match the account and vault currency."
    : !sameKind ? "Choose an account that matches the statement type."
    : !card ? "No closing balance with a verified currency and sign is available."
    : section.extraction.issues?.find(issue => issue.code === "hdfc_card_unverified_balances")?.message
      || "No reconciled closing balance is available for this bill.";
  return `<div class="balance-review">
    <p><strong>Current balance anchor</strong> · ${current ? escapeHtml(balanceSourceLabel(current) + " · " + checkpointLabel(current))
      : account && account.openingBalance !== null ? "Opening balance · " + formatMoney(account.openingBalance) : "None"}</p>
    ${billFields.length ? `<p><strong>Printed bill</strong> · ${escapeHtml(billFields.join(" · "))}</p>` : ""}
    ${proposal ? `<p><strong>${card ? "Reconciled closing balance" : "Statement closing balance"}</strong> · ${card ? escapeHtml(formatDate(proposal.date) + " · " + formatCreditBalance(proposal.balance)) : escapeHtml(checkpointLabel(proposal))}</p>
      ${section.balances.rounding === "nearest_rupee" ? '<p class="muted">The printed amount due is rounded to the nearest rupee. The checkpoint uses the balance calculated to the paise.</p>' : ""}
      ${canUse ? `<label class="statement-review-check"><input type="checkbox" data-statement-checkpoint="${index}" ${config.useClosingBalance ? "checked" : ""}> ${card
        ? "This bill covers the full credit account balance. Use it as a checkpoint."
        : decision === "matching" ? "Confirm this statement supports the current checkpoint" : "Use this closing balance as a checkpoint"}</label>`
        : `<p class="muted">${decision === "matching" ? "Matches the current checkpoint." : "The current checkpoint takes precedence over this closing balance."}</p>`}`
      : `<p class="muted">${escapeHtml(unavailableReason)}</p>`}
    ${card && compatible && sameKind ? renderStatementCreditLimits(section, config, account, index, bill) : ""}
  </div>`;
}

function renderStatementBalanceProjection(pending) {
  if (!pending?.validation.valid) return "";
  const imported = new Set((state.statementObservations || []).map(item => item.id));
  const hasChoices = pending.document.statements.every((section, index) => {
    const config = pending.sections[index];
    return config.accountId && section.transactions.every((row, rowIndex) => {
      const identity = statementObservationIdentity(pending.document, section, row);
      return config.rows[rowIndex]?.type || config.rows[rowIndex]?.linkTransactionId ||
        imported.has(identity) || pending.creditRepeat?.observations?.has(identity);
    });
  });
  const projection = hasChoices ? buildStatementImportPlan(pending.document, state, { ...pending, reviewed: true }, { balancesOnly: true }) : null;
  if (!projection?.valid) return '<p class="muted">Confirm accounts, dates and transaction treatments to preview balances.</p>';
  if (!projection.batch.statements) return '<p class="muted">This statement is already in the ledger.</p>';
  const ids = new Set(projection.batch.statements.map(section => section.accountId));
  for (const account of projection.nextState.accounts) {
    if (accountBalance(account.id, state) !== accountBalance(account.id, projection.nextState)) ids.add(account.id);
  }
  return `<ul>${Array.from(ids, id => {
    const account = projection.nextState.accounts.find(item => item.id === id);
    const balance = accountBalance(id, projection.nextState);
    return `<li><strong>${escapeHtml(account.name)}</strong> · ${isCreditAccount(account) ? formatCreditBalance(balance) : formatAccountBalance(balance)}</li>`;
  }).join("")}</ul>`;
}

function renderStatementTransferAccountEditor(editor, pending) {
  if (!editor) return "";
  const row = pending.document.statements[editor.sectionIndex].transactions[editor.rowIndex];
  const direction = row.direction === "debit" ? "receiver" : "sender";
  return `<fieldset class="statement-section"><legend>Create owned ${direction} account</legend>
    <form id="statementTransferAccountForm" class="form-grid">
      ${renderAccountFields()}
      <label class="statement-review-check span-12"><input type="checkbox" name="confirmOwnership" required> I own this account</label>
      <p class="statement-error span-12" role="alert" hidden></p>
      <div class="row-actions span-12">
        <button class="button" type="submit">Use account draft</button>
        <button class="button ghost" type="button" id="cancelStatementTransferAccount">Cancel</button>
      </div>
    </form>
  </fieldset>`;
}

function statementOtherOwnedAccounts(pending, ledger, accountId, currency) {
  const drafts = (pending.transferAccountDrafts || []).filter(draft => draft.owned === true).map(draft => draft.account);
  return [...ledger.accounts, ...drafts].filter(account => account.id !== accountId &&
    (!account.currency || account.currency === currency));
}

function statementTransferAccountOptions(pending, row, selectedId, accountId) {
  const draftIds = new Set((pending.transferAccountDrafts || []).map(draft => draft.account.id));
  return statementOtherOwnedAccounts(pending, state, accountId, row.currency).map(account => {
    const ending = account.bankAccountNumber ? ` · ••••${account.bankAccountNumber.slice(-4)}` : "";
    const draft = draftIds.has(account.id) ? " (draft)" : "";
    return `<option value="${escapeHtml(account.id)}" ${selectedId === account.id ? "selected" : ""}>${escapeHtml(account.name + ending + draft)}</option>`;
  }).join("");
}

function renderStatementTransferAccountPicker(pending, row, choice, accountId, rowKey) {
  const label = row.direction === "debit" ? "Receiver account" : "Sender account";
  return `<select data-picker="Search accounts" class="control" aria-label="${label}" data-statement-row="${rowKey}" data-statement-field="toAccountId">
    <option value="">${label}</option>${statementTransferAccountOptions(pending, row, choice.toAccountId, accountId)}</select>
    <button class="button ghost small" type="button" data-create-transfer-account="${rowKey}" aria-label="Create owned ${label.toLowerCase()}">Create owned account</button>`;
}

const narrationStatusLabels = { observed: "Observed", suggested: "Suggested", user_confirmed: "Confirmed" };

function reviewedNarrationDetails(profile, row, choice) {
  return window.ManimanStatement.extractNarrationDetails(profile, row.description).map(detail =>
    choice.confirmedNarrationFields?.includes(detail.field) ? { ...detail, status: "user_confirmed" } : detail);
}

function renderNarrationDetails(details, { rowKey = "", location = null } = {}) {
  if (!details?.length) return "";
  const labels = window.ManimanStatement.narrationFieldLabels;
  const label = location ? `Narration details · page ${location.page}, row ${location.row || "?"}` : "Narration details";
  return `<details class="narration-details"><summary>${escapeHtml(label)}</summary>
    <dl>${details.map(detail => {
      const label = escapeHtml(labels[detail.field]);
      return `<div><dt>${label}</dt><dd>${escapeHtml(detail.value)}
        <small class="muted" data-narration-status>${narrationStatusLabels[detail.status]}</small>
        ${rowKey ? `<label class="narration-confirm"><input type="checkbox"
          aria-label="Confirm ${label.toLowerCase()}" data-narration-row="${rowKey}" data-narration-field="${detail.field}"
          ${detail.status === "user_confirmed" ? "checked" : ""}> Confirm</label>` : ""}
      </dd></div>`;
    }).join("")}</dl>
  </details>`;
}

function renderOriginalStatementDescription(rowKey = "") {
  return `<details class="narration-details original-statement-description" data-original-statement-description="${rowKey}">
    <summary>Original statement description</summary>
    <div class="original-statement-description-body"></div>
  </details>`;
}

function bindOriginalStatementDescription(disclosure, observations) {
  const body = disclosure.querySelector(".original-statement-description-body");
  disclosure.addEventListener("toggle", () => {
    body.replaceChildren();
    if (!disclosure.open) return;
    for (const { data, accountId } of observations) {
      if (observations.length > 1) {
        const { page, row } = data.sourceLocation || {};
        const location = row ? `Page ${page}, row ${row}` : `Page ${page}`;
        const label = document.createElement("p");
        label.className = "muted";
        label.textContent = [findAccount(accountId)?.name, titleCase(data.direction), page && location].filter(Boolean).join(" · ");
        body.append(label);
      }
      const text = document.createElement("p");
      text.className = "original-statement-description-text";
      text.textContent = data.description;
      body.append(text);
    }
  });
}

function reviewedStatementDescription(row, choice) {
  return typeof choice.description === "string" && choice.description.trim() ?
    choice.description.trim() : maskNarratedAccountNumbers(row.description);
}

function statementCategoryChoices(type, selectedId = "", { group = false } = {}) {
  const categories = transactionCategories(type);
  const defaultName = unassignedCategory(type);
  const current = categories.find(category => category.id === selectedId);
  const empty = group ? "Keep each row’s category" : `Default · ${defaultName}`;
  return `<option value="">${escapeHtml(empty)}</option>
    ${selectedId && !current ? `<option value="${escapeHtml(selectedId)}" selected>Choose another category</option>` : ""}
    ${categories.map(category => `<option value="${escapeHtml(category.id)}" ${category.id === selectedId ? "selected" : ""}>${escapeHtml(category.name)}</option>`).join("")}`;
}

function statementRuleAssignments(ledger, row, choice, accountId, rules) {
  if (!rules.length) return { tags: [], names: [] };
  const type = choice.type || (row.direction === "credit" ? "income" : "expense");
  const tagIds = new Set([...(choice.labelIds || []), ...(choice.explicitTagIds || [])]);
  const assignments = transactionAssignments({
    type, accountId, toAccountId: choice.toAccountId,
    description: maskNarratedAccountNumbers(row.description), note: "",
    category: type === "transfer" ? "Transfer" : transactionCategoryName(choice.categoryId, ledger.transactionCategories) || unassignedCategory(type, ledger.transactionCategories),
    tags: tagIds.size ? ledger.tags.filter(tag => tagIds.has(tag.id)).map(tag => tag.name) : []
  }, rules);
  return { ...assignments, tags: assignments.tags.filter(tag => !tagIds.has(tag.id)) };
}

function classifyStatementRow(choice, type) {
  if (choice.type !== type) {
    choice.type = type;
    delete choice.categoryId;
  }
}

function statementGroupingSignature(profile, row) {
  const details = window.ManimanStatement.extractNarrationDetails(profile, row.description);
  const counterparty = details.find(detail => detail.field === "counterparty")?.value;
  const name = labelMatchPhrase(counterparty);
  if (name) return { kind: "counterparty", value: name, label: counterparty };

  let text = maskNarratedAccountNumbers(row.description).normalize("NFKC")
    .replace(/(?:[x*]{2,}(?:[ \t]+[x*]{2,})*[ \t]*|•{2,})\d{4}(?!\w)/gi, " ")
    .replace(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})\b/g, match => {
      if (/^\d{4}-/.test(match)) return isCalendarDate(match) ? " " : match;
      const [day, month, year] = match.split(/[./-]/).map(Number);
      return isValidDateParts(normalizeYear(year), month, day) ? " " : match;
    });
  const references = transferReferences(row);
  details.filter(detail => detail.field === "reference").forEach(detail => references.add(detail.value));
  const token = window.ManimanStatement.narrationTransferId(profile, row.description);
  if (token) references.add(token.value);
  for (const reference of references) {
    text = text.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(reference)}(?![\\p{L}\\p{N}])`, "giu"), " ");
  }
  const words = labelMatchPhrase(text).split(" ");
  const generic = /^(?:payment|transfer|upi|imps|neft|rtgs|ach|nach|debit|credit|purchase|transaction|online|bank|account|acct|from|to|a|c|for|via|with|ref|reference|utr|rrn|id|mmt|inft|bill|pos)$/;
  const specific = words.filter(word => /^\p{L}{3,}$/u.test(word) && !generic.test(word));
  return new Set(specific).size >= 2 ? { kind: "wording", value: words.join(" ") } : null;
}

function statementGroupingAccount(section, config, accounts) {
  const account = accounts.get(config?.accountId);
  const currency = section.account.currency || section.transactions[0]?.currency;
  if (account && (!account.currency || account.currency === currency)) return account;
  if (config?.accountId === "__new__" && config.newAccountName?.trim()) {
    return { id: config.accountId, name: config.newAccountName.trim() };
  }
  return null;
}

function statementSmartGroups(pending, ledger) {
  const { document: input, sections } = pending;
  const profile = input.source.profile;
  const observed = new Set((ledger.statementObservations || []).map(item => item.id));
  const native = narrationTransferProfiles.has(profile);
  const evidence = native ? statementTransferEvidence(ledger) : null;
  const accounts = new Map(ledger.accounts.map(account => [account.id, account]));
  const legacyTransfers = new Map();
  if (!native) for (const tx of ledger.transactions) {
    if (tx.type !== "transfer") continue;
    if (!legacyTransfers.has(tx.date)) legacyTransfers.set(tx.date, []);
    legacyTransfers.get(tx.date).push(tx);
  }
  const groups = new Map();
  input.statements.forEach((section, sectionIndex) => {
    const config = sections[sectionIndex];
    const account = statementGroupingAccount(section, config, accounts);
    if (!account) return;
    const accountId = account.id;
    const savedAccount = accounts.has(accountId);
    section.transactions.forEach((row, rowIndex) => {
      const choice = config.rows[rowIndex];
      if (!choice || choice.type === "transfer" || choice.linkTransactionId ||
          observed.has(statementObservationIdentity(input, section, row)) ||
          (savedAccount && statementOwnAccountHint(row, accountId, ledger))) return;
      const token = native ? statementTransferToken(profile, row) : null;
      const sameSource = item => item.accountId !== accountId && item.data.direction !== row.direction &&
        item.data.amountMinor === row.amountMinor && item.data.currency === row.currency &&
        nearbyTransferDates(statementTransferDate(item.data), statementTransferDate(row));
      if (token && evidence.tokens.get(token)?.some(sameSource)) return;
      const transfers = legacyTransfers.get(row.transactionDate);
      if (savedAccount && transfers?.length && statementOppositeTransferMatches(row, accountId, { ...ledger, transactions: transfers }).length) return;
      const signature = statementGroupingSignature(profile, row);
      if (!signature) return;
      const groupKey = JSON.stringify([sectionIndex, row.direction, signature.kind, signature.value]);
      if (!groups.has(groupKey)) groups.set(groupKey, { id: `${sectionIndex}:${rowIndex}`, direction: row.direction,
        accountId, accountName: account.name, signature, rows: [] });
      groups.get(groupKey).rows.push({ key: `${sectionIndex}:${rowIndex}`, row, choice });
    });
  });
  return [...groups.values()].filter(group => group.rows.length > 1);
}

function stageStatementSmartGroup(pending, ledger, groupId, selectedKeys, { treatment, categoryId, tagId, toAccountId } = {}) {
  const group = statementSmartGroups(pending, ledger).find(item => item.id === groupId);
  const selected = group?.rows.filter(item => selectedKeys.has(item.key));
  if (!selected?.length || selected.length !== selectedKeys.size) return "The selected rows changed. Review the group again.";
  const ordinary = group.direction === "debit" ? "expense" : "income";
  const type = treatment || ordinary;
  if (type !== ordinary && type !== "transfer") return "Choose a treatment that matches the statement direction.";
  if (type === "transfer") {
    const other = statementOtherOwnedAccounts(pending, ledger, group.accountId, selected[0].row.currency)
      .find(account => account.id === toAccountId);
    if (!other || other.currency && selected.some(({ row }) => row.currency !== other.currency)) {
      return "Choose a different owned sender or receiver account with the same currency.";
    }
  }
  if (type !== "transfer" && categoryId && !ledger.transactionCategories.some(item => item.id === categoryId && item.type === type)) {
    return "The category changed. Choose it again.";
  }
  if (tagId && !ledger.tags.some(item => item.id === tagId)) return "The tag changed. Choose it again.";
  const changes = [];
  for (const { key, choice } of selected) {
    const before = { type: choice.type, categoryId: choice.categoryId, toAccountId: choice.toAccountId };
    classifyStatementRow(choice, type);
    if (type === "transfer") choice.toAccountId = toAccountId;
    else if (categoryId) choice.categoryId = categoryId;
    const tagAdded = tagId && !choice.explicitTagIds?.includes(tagId) ? tagId : "";
    if (tagAdded) choice.explicitTagIds = [...(choice.explicitTagIds || []), tagAdded];
    const after = { type: choice.type, categoryId: choice.categoryId, toAccountId: choice.toAccountId };
    if (tagAdded || before.type !== after.type || before.categoryId !== after.categoryId || before.toAccountId !== after.toAccountId) {
      changes.push({ key, before, after, tagAdded });
    }
  }
  if (!changes.length) return "The selected rows already have those choices.";
  pending.smartGroupUndo = changes;
  pending.reviewed = false;
  pending.error = "";
  return "";
}

function undoStatementSmartGroup(pending) {
  for (const { key, before, after, tagAdded, preserveClassification } of pending.smartGroupUndo || []) {
    const [section, row] = key.split(":").map(Number);
    const choice = pending.sections[section]?.rows[row];
    if (!choice) continue;
    if (!preserveClassification && !choice.linkTransactionId && choice.type === after.type
      && choice.categoryId === after.categoryId && choice.toAccountId === after.toAccountId) {
      choice.type = before.type;
      if (before.categoryId) choice.categoryId = before.categoryId;
      else delete choice.categoryId;
      if (before.toAccountId !== undefined) choice.toAccountId = before.toAccountId;
      else delete choice.toAccountId;
    }
    if (tagAdded) choice.explicitTagIds = (choice.explicitTagIds || []).filter(id => id !== tagAdded);
  }
  pending.smartGroupUndo = null;
  pending.reviewed = false;
  pending.error = "";
}

function formatStatementMovement(row) {
  const exponent = window.ManimanStatement.currencyExponent(row.currency);
  return `${row.currency} ${(row.amountMinor / (10 ** exponent)).toLocaleString(undefined, { minimumFractionDigits: exponent })}`;
}

function renderStatementSmartGroups(pending) {
  if (pending.creditRepeat) return "";
  const groups = pending.smartGrouping ? statementSmartGroups(pending, state) : [];
  const groupPageSize = 8;
  const rowPageSize = 30;
  const groupPage = Math.min(pending.smartGroupPage || 0, Math.max(0, Math.ceil(groups.length / groupPageSize) - 1));
  const groupStart = groupPage * groupPageSize;
  const visible = groups.slice(groupStart, groupStart + groupPageSize);
  const accounts = new Map(state.accounts.map(account => [account.id, account]));
  const needsAccount = pending.document.statements.some((section, index) =>
    section.transactions.length && !statementGroupingAccount(section, pending.sections[index], accounts));
  pending.smartGroupPage = groupPage;
  pending.smartRenderedGroups = new Map(visible.map(group => [group.id, group.rows.map(item => item.key)]));
  return `<section id="statementSmartReview" class="statement-smart-review stack compact-stack" aria-label="Smart grouping">
    <div class="row-actions statement-smart-toolbar">
      <label class="statement-review-check"><input type="checkbox" id="statementSmartGrouping" ${needsAccount ? 'aria-describedby="statementSmartAccountHint"' : ""} ${pending.smartGrouping ? "checked" : ""}> Smart grouping</label>
      ${pending.smartGroupUndo ? '<button class="button ghost small" type="button" id="undoStatementSmartGroup">Undo last group change</button>' : ""}
    </div>
    ${needsAccount ? '<p id="statementSmartAccountHint" class="muted">Choose an account in the statement currency or enter a new account alias to see suggested groups.</p>' : ""}
    ${pending.smartGrouping ? `${groups.length ? '<p class="muted">Review suggested groups before staging changes. Each row stays in the statement and can be edited individually.</p>' : ""}
      ${visible.map(group => {
        const type = group.direction === "debit" ? "expense" : "income";
        const title = group.signature.kind === "counterparty" ? group.signature.label : "Similar wording";
        const rowPage = Math.min(pending.smartRowPages?.get(group.id) || 0, Math.ceil(group.rows.length / rowPageSize) - 1);
        const rowStart = rowPage * rowPageSize;
        const rows = group.rows.slice(rowStart, rowStart + rowPageSize);
        const options = pending.smartGroupOptions?.get(group.id) || {};
        const transfer = options.treatment === "transfer";
        const otherAccount = group.direction === "debit" ? "Receiver account" : "Sender account";
        const selectedCount = group.rows.filter(item => !pending.smartExcluded?.has(item.key)).length;
        return `<details class="statement-section" data-smart-group-id="${group.id}" ${pending.smartOpenGroup === group.id ? "open" : ""}>
          <summary>${escapeHtml(title)} · ${escapeHtml(group.accountName)} · ${group.rows.length} ${group.direction} rows</summary>
          <p class="muted">${group.signature.kind === "counterparty" ?
            "Matched the same counterparty in the statement." : "Matched wording after removing recognized references, dates and masked account fragments."}</p>
          <form class="stack compact-stack" data-smart-group-form="${group.id}">
            <div class="statement-smart-rows">${rows.map(({ key, row, choice }) => `<label class="statement-smart-row">
              <input type="checkbox" name="row" value="${key}" data-smart-selection ${pending.smartExcluded?.has(key) ? "" : "checked"}>
              <span><strong>${escapeHtml(reviewedStatementDescription(row, choice))}</strong>
                <small class="muted">${formatDate(row.transactionDate)} · ${escapeHtml(formatStatementMovement(row))}
                  · Page ${row.sourceLocation?.page || "?"}, row ${row.sourceLocation?.row || "?"}</small></span>
            </label>`).join("")}</div>
            ${group.rows.length > rowPageSize ? `<div class="row-actions" aria-label="Group row pages">
              <button class="button ghost small" type="button" data-smart-row-page="${rowPage - 1}" ${rowPage === 0 ? "disabled" : ""}>Previous rows</button>
              <span>${rowStart + 1}–${rowStart + rows.length} of ${group.rows.length}</span>
              <button class="button ghost small" type="button" data-smart-row-page="${rowPage + 1}" ${rowStart + rows.length >= group.rows.length ? "disabled" : ""}>Next rows</button>
            </div>` : ""}
            <p class="muted" data-smart-selected-count role="status">${selectedCount} of ${group.rows.length} rows selected</p>
            <div class="workspace-filter-form">
              <label class="field"><span class="field-label">Treatment</span><select class="control" name="treatment">
                <option value="${type}">${titleCase(type)}</option>
                <option value="transfer" ${transfer ? "selected" : ""}>${transferDirectionLabel(group.direction)}</option>
              </select></label>
              ${transfer ? `<label class="field"><span class="field-label">${otherAccount}</span>
                <select class="control" name="toAccountId" required><option value="">Choose an owned account</option>
                  ${statementTransferAccountOptions(pending, group.rows[0].row, options.toAccountId, group.accountId)}</select></label>`
                : `<label class="field"><span class="field-label">${titleCase(type)} category</span>
                  <select class="control" name="categoryId">${statementCategoryChoices(type, options.categoryId, { group: true })}</select></label>`}
              <label class="field"><span class="field-label">Add tag</span><select class="control" name="tagId">
                <option value="">No tag</option>${state.tags.map(tag => `<option value="${escapeHtml(tag.id)}" ${options.tagId === tag.id ? "selected" : ""}>${escapeHtml(tag.name)}</option>`).join("")}</select></label>
              <button class="button ghost" type="submit">Stage selected as ${transfer ? "transfers" : type === "expense" ? "expenses" : "income"}</button>
            </div>
          </form></details>`;
      }).join("") || (needsAccount ? "" : '<p class="muted">No similar unreviewed rows are eligible for grouping.</p>')}
      ${groups.length > groupPageSize ? `<div class="row-actions" aria-label="Suggested group pages">
        <button class="button ghost small" type="button" data-smart-group-page="${groupPage - 1}" ${groupPage === 0 ? "disabled" : ""}>Previous groups</button>
        <span>${groupStart + 1}–${groupStart + visible.length} of ${groups.length}</span>
        <button class="button ghost small" type="button" data-smart-group-page="${groupPage + 1}" ${groupStart + visible.length >= groups.length ? "disabled" : ""}>Next groups</button>
      </div>` : ""}` : ""}
  </section>`;
}

function statementReviewPageSize() {
  return window.matchMedia?.(statementPhoneQuery)?.matches ? 1 : 30;
}

function renderStatementCardChoice(section, config, index, institution, existingCardId = "") {
  if (!isCreditStatement(section) || !config.accountId) return "";
  const account = findAccount(config.accountId);
  const ending = creditCardEnding(section.account.maskedIdentifier);
  const cards = account?.cards || [];
  if (!ending && !cards.length) return "";
  const issuerMatches = !account?.institution || sameCardIssuer(account.institution, institution);
  const choices = cards.filter(card => ((!ending || card.lastFour === ending) && issuerMatches) || card.id === existingCardId);
  const newCard = config.cardId === "__new__";
  const fields = `data-statement-section="${index}"`;
  return `
    ${config.cardAmbiguous ? '<p class="statement-warning">More than one card or account matches this ending. Confirm the correct account and card.</p>' : ""}
    ${issuerMatches || existingCardId ? "" : '<p class="statement-warning">Check the issuer saved on this credit account before linking a card.</p>'}
    <div class="form-grid section-gap-small">
      <label class="field span-6"><span class="field-label">Card on this account</span>
        <select class="control" ${fields} data-statement-property="cardId" ${existingCardId ? "disabled" : ""}>
          <option value="">Leave card unassigned</option>
          ${choices.map(card => `<option value="${escapeHtml(card.id)}" ${(existingCardId || config.cardId) === card.id ? "selected" : ""}>${escapeHtml(creditCardLabel(card))}</option>`).join("")}
          ${ending && issuerMatches && !existingCardId ? `<option value="__new__" ${newCard ? "selected" : ""}>Add card ending in ${ending}</option>` : ""}
        </select>
      </label>
      ${newCard ? `<label class="field span-6"><span class="field-label">Card nickname</span>
        <input class="control" ${fields} data-statement-property="cardNickname" maxlength="60" value="${escapeHtml(config.cardNickname ?? `Card ending in ${ending}`)}">
      </label>
      ${cards.some(card => !card.retired) ? `<label class="field span-6"><span class="field-label">Replaces a card (optional)</span>
        <select class="control" ${fields} data-statement-property="replaceCardId">
          <option value="">Add as another active card</option>
          ${cards.filter(card => !card.retired).map(card => `<option value="${escapeHtml(card.id)}" ${config.replaceCardId === card.id ? "selected" : ""}>${escapeHtml(creditCardLabel(card))}</option>`).join("")}
        </select>
      </label>` : ""}` : ""}
    </div>`;
}

function renderStatementImportPreview() {
  const pending = pendingStatementImport;
  if (!pending) return "";
  const { document: input, validation } = pending;
  const warnings = validation.warnings || [];
  const errors = [...(validation.errors || []).map((item) => `${item.path}: ${item.message}`), ...(validation.valid ? statementIssueErrors(input) : [])];
  const title = pending.options?.fromPdf ? "Review statement PDF" : "Review statement JSON";
  const reimport = validation.valid && crossConverterReimport(input, state);
  const creditRepeat = validation.valid ? creditCardPdfReimport(input, state) : null;
  pending.creditRepeat = creditRepeat;
  const close = reimport || creditRepeat ? "Close statement review" : "Discard statement preview";
  const header = `<div class="card-header"><h2 class="card-title" id="statementReviewTitle" tabindex="-1">${title}</h2><button id="statementCancelBtn" type="button" class="button ghost small icon" aria-label="${close}" title="${close}">${actionIcon("x")}</button></div>`;
  if (reimport || creditRepeat?.error) {
    const error = reimport?.error || creditRepeat?.error || errors[0];
    return `<article id="statementImportPreview" class="card statement-preview">${header}
      ${error ? `<div class="statement-error" role="alert"><strong>Import blocked</strong><p>${escapeHtml(error)}</p></div>` :
        `<p role="status"><strong>Already imported</strong> · ${reimport.count} ${reimport.count === 1 ? "transaction matches" : "transactions match"} the saved rows from this PDF.</p>`}
    </article>`;
  }
  const locked = !window.ManimanSecureStorage?.isUnlocked();
  const sections = validation.valid ? input.statements.map((section, sectionIndex) => {
    const config = pending.sections[sectionIndex];
    const savedAccount = creditRepeat?.accountBySection.get(section.statementId);
    const existingCardId = savedAccount ? existingStatementSections(state, statementDocumentIdentity(input), section.statementId, savedAccount)
      .find(item => item.cardId)?.cardId : "";
    const available = state.accounts.filter(account => !isCreditStatement(section) || isCreditAccount(account) || account.id === savedAccount);
    return `<fieldset class="statement-section"><legend>Account ${sectionIndex + 1}: ${escapeHtml(section.account.maskedIdentifier || "identifier unavailable")}</legend>
      <p class="muted">Source account type: ${escapeHtml(section.account.kind || "unknown")} · Currency: ${escapeHtml(section.account.currency || "unknown")}</p>
      <div class="form-grid">
        <label class="field span-6"><span class="field-label">Use account</span><select data-picker="Search accounts" class="control" data-statement-account="${sectionIndex}" ${savedAccount ? "disabled" : ""}>
          <option value="">Choose an account explicitly</option>${available.map((account) => `<option value="${escapeHtml(account.id)}" ${config.accountId === account.id ? "selected" : ""}>${escapeHtml(account.name)}</option>`).join("")}
          <option value="__new__" ${config.accountId === "__new__" ? "selected" : ""}>${isCreditStatement(section) ? "Create a separate credit account" : "Create an account"}</option></select></label>
        ${config.accountId === "__new__" ? `<label class="field span-6"><span class="field-label">New account alias</span><input class="control" data-statement-section="${sectionIndex}" data-statement-property="newAccountName" value="${escapeHtml(config.newAccountName)}" placeholder="Choose a memorable account name"></label>
          <label class="field span-6"><span class="field-label">New account type</span><select class="control" data-statement-section="${sectionIndex}" data-statement-property="newAccountKind">${["savings", "current", "credit_card", "wallet", "cash", "investment"].map((kind) => `<option value="${kind}" ${config.newAccountKind === kind ? "selected" : ""}>${kind.replace(/_/g, " ")}</option>`).join("")}</select></label>` : ""}
        <label class="field span-3"><span class="field-label">${savedAccount ? "Statement start" : "Confirm statement start"}</span><input class="control" type="date" data-statement-section="${sectionIndex}" data-statement-property="periodStart" value="${escapeHtml(config.periodStart)}" ${savedAccount ? "disabled" : ""}></label>
        <label class="field span-3"><span class="field-label">${savedAccount ? "Statement end" : "Confirm statement end"}</span><input class="control" type="date" data-statement-section="${sectionIndex}" data-statement-property="periodEnd" value="${escapeHtml(config.periodEnd)}" ${savedAccount ? "disabled" : ""}></label>
      </div>
      ${renderStatementCardChoice(section, config, sectionIndex, pending.institutionName, existingCardId)}
      <p class="muted">Observed transaction dates: ${escapeHtml(section.observedTransactionRange?.start || "none")} – ${escapeHtml(section.observedTransactionRange?.end || "none")}. This is separate from statement coverage.</p>
      ${renderStatementBalanceChoice(section, config, sectionIndex)}
    </fieldset>`;
  }).join("") : "";
  const flattened = validation.valid ? input.statements.flatMap((section, sectionIndex) => section.transactions.map((row, rowIndex) => ({ row, rowIndex, sectionIndex }))) : [];
  const pageSize = statementReviewPageSize();
  const start = Math.floor(Math.min(pending.reviewIndex || 0, Math.max(0, flattened.length - 1)) / pageSize) * pageSize;
  const end = Math.min(start + pageSize, flattened.length);
  const pageRows = flattened.slice(start, end);
  const profile = input.source?.profile;
  const usesNarrationId = narrationTransferProfiles.has(profile);
  const assignmentRules = activeAssignmentRules(state);
  const verified = new Map(validation.valid && usesNarrationId ?
    statementBulkTransferGroups(input, pending.sections, state, { includeReviewed: true })
      .flat().map(item => [item.key, item.tx]) : []);
  const rows = pageRows.map(({ row, rowIndex, sectionIndex }, index) => {
    const config = pending.sections[sectionIndex];
    const card = isCreditStatement(input.statements[sectionIndex]);
    const choice = config.rows[rowIndex];
    const identity = statementObservationIdentity(input, input.statements[sectionIndex], row);
    const existingObservation = creditRepeat?.observations.get(identity) || (state.statementObservations || []).find(item => item.id === identity);
    const rowKey = `${sectionIndex}:${rowIndex}`;
    const verifiedMatch = verified.get(rowKey);
    const candidates = config.accountId && config.accountId !== "__new__" ? statementMatchCandidates(row, config.accountId, state) : [];
    if (verifiedMatch && !candidates.some(tx => tx.id === verifiedMatch.id)) candidates.unshift(verifiedMatch);
    const hint = !existingObservation && statementOwnAccountHint(row, config.accountId, state);
    const opposite = existingObservation ? [] : usesNarrationId ? (verifiedMatch ? [verifiedMatch] : []) :
      statementOppositeTransferMatches(row, config.accountId, state);
    const linked = (existingObservation || choice.linkTransactionId) && state.transactions.find(tx =>
      tx.id === (existingObservation?.transactionId || choice.linkTransactionId));
    const suggestedAccount = hint?.accountId ? state.accounts.find(account => account.id === hint.accountId) : null;
    const narration = existingObservation
      ? renderNarrationDetails(existingObservation.narrationDetails)
      : renderNarrationDetails(reviewedNarrationDetails(input.source.profile, row, choice), { rowKey });
    let transferHint = "";
    if (opposite.length > 1 || hint?.kind === "ambiguous") {
      transferHint = '<p class="muted">More than one match is possible. Review the other account and any existing transfers.</p>';
    } else if (verifiedMatch && verifiedMatch.type !== "transfer") {
      transferHint = '<p class="muted">The other account has the same statement transaction ID and amount. Link to convert its existing entry into one transfer.</p>';
    } else if (opposite.length === 1) {
      transferHint = `<p class="muted">${usesNarrationId ? "Same statement transaction ID, amount and currency on the other owned account." :
        "Same transfer reference on the other owned account."} Link both sides to one entry.</p>`;
    }
    if (suggestedAccount) {
      const label = escapeHtml(suggestedAccount.name);
      transferHint += `<p class="muted">Possible ${transferDirectionLabel(row.direction)} ${row.direction === "debit" ? "to" : "from"} ${label}. ${hint.kind === "masked" ? "The masked ending matches. Confirm the account." : "The full account number matches."}</p>
        <button class="button ghost small" type="button" data-suggest-transfer="${rowKey}" data-suggest-account="${escapeHtml(suggestedAccount.id)}">Use ${label} for this transfer</button>`;
    }
    const labelSuggestions = existingObservation || choice.linkTransactionId ? "" :
      statementLabelSuggestions(state, input.source.profile, row).map(({ label, phrase, field }) =>
        `<label class="statement-review-check"><input type="checkbox" data-review-label="${escapeHtml(label.id)}"
          data-label-row="${rowKey}" ${choice.labelIds?.includes(label.id) ? "checked" : ""}>
          ${escapeHtml(label.name)} · ${field === "counterparty" ? "Counterparty" : "Description"} matches ${escapeHtml(maskNarratedAccountNumbers(phrase))}</label>`).join("");
    const stagedTags = existingObservation || choice.linkTransactionId ? "" : (choice.explicitTagIds || []).map(id => {
      const tag = state.tags.find(item => item.id === id);
      return `<label class="statement-review-check"><input type="checkbox" checked data-explicit-statement-tag="${escapeHtml(id)}" data-label-row="${rowKey}">
        ${escapeHtml(tag?.name || "Unavailable tag")} · Staged tag</label>`;
    }).join("");
    const assignment = existingObservation || choice.linkTransactionId ? { tags: [], names: [] } :
      statementRuleAssignments(state, row, choice, config.accountId, assignmentRules);
    const ruleTags = assignment.tags.map(tag => `<label class="statement-review-check"><input type="checkbox" data-assignment-statement-tag="${escapeHtml(tag.id)}"
      data-label-row="${rowKey}" ${choice.dismissedRuleTagIds?.includes(tag.id) ? "" : "checked"}> ${escapeHtml(tag.name)}</label>`).join("");
    const ruleMatch = assignment.names.length ? `<p class="muted">Rule · ${escapeHtml(assignment.names[0])}${assignment.names.length > 1 ? ` +${assignment.names.length - 1}` : ""}${assignment.conflict ? " · Choose a category" : ""}</p>` : "";
    const category = !choice.linkTransactionId && ["expense", "income"].includes(choice.type) ?
      `<span class="mobile-only field-label">Category</span><select data-picker="Search categories" class="control" aria-label="Transaction category" data-statement-row="${rowKey}" data-statement-field="categoryId">
        ${statementCategoryChoices(choice.type, choice.categoryId ?? assignment.category?.id ?? "")}</select>` : "";
    const isTransfer = choice.type === "transfer" || verifiedMatch && choice.linkTransactionId === verifiedMatch.id ||
      candidates.some(tx => tx.id === choice.linkTransactionId && tx.type === "transfer") ||
      state.transactions.some(tx => existingObservation && tx.id === existingObservation.transactionId && tx.type === "transfer");
    if (!choice.linkTransactionId && (verifiedMatch || choice.type === "transfer" &&
        opposite.some(tx => tx.accountId === choice.toAccountId || tx.toAccountId === choice.toAccountId))) {
      transferHint += `<label class="statement-review-check"><input type="checkbox" data-statement-row="${rowKey}" data-statement-field="keepSeparate" ${choice.keepSeparate ? "checked" : ""}> I verified this is a separate transaction</label>`;
    }
    const description = linked ? escapeHtml(linked.description) : existingObservation ? "Transaction unavailable" :
      `<textarea class="control statement-edit-description" rows="2" maxlength="16000" aria-label="Transaction description, statement row ${rowIndex + 1}"
        data-statement-description="${rowKey}">${escapeHtml(reviewedStatementDescription(row, choice))}</textarea>`;
    return `<tr role="row" data-statement-index="${start + index}"><td role="cell" class="statement-date">${escapeHtml(row.transactionDate)}<br><span class="muted">Account ${sectionIndex + 1}</span></td><td role="cell" class="statement-description"><span class="mobile-only field-label">Transaction description</span>${description}<br><span class="muted">PDF page ${row.sourceLocation?.page || "?"}, row ${row.sourceLocation?.row || "?"}</span>${renderOriginalStatementDescription(rowKey)}${narration}</td>
      <td role="cell" class="statement-movement">${escapeHtml(formatStatementMovement(row))}<br>${escapeHtml(isTransfer ? transferDirectionLabel(row.direction) : row.direction)}</td>
      <td role="cell" class="statement-treatment"><span class="mobile-only field-label">Treatment</span>${existingObservation ? `<span class="chip">Already imported</span>` : `<select class="control" aria-label="Transaction treatment" data-statement-row="${rowKey}" data-statement-field="type"><option value="">Choose treatment</option>${["expense", "income", "transfer"].map((type) => `<option value="${type}" ${choice.type === type ? "selected" : ""}>${card && type === "income" ? "Card credit or refund" : titleCase(type)}</option>`).join("")}</select>
        ${category}${choice.type === "transfer" && !choice.linkTransactionId ? renderStatementTransferAccountPicker(pending, row, choice, config.accountId, rowKey) : ""}
        ${candidates.length ? `<select class="control" aria-label="Link existing transaction" data-statement-row="${rowKey}" data-statement-field="linkTransactionId" data-verified-match="${escapeHtml(verifiedMatch?.id || "")}"><option value="">Create a new transaction</option>${candidates.map((tx) => `<option value="${escapeHtml(tx.id)}" ${choice.linkTransactionId === tx.id ? "selected" : ""}>${opposite.some(item => item.id === tx.id) ? tx.type === "transfer" ? "Link other side: " : "Link and convert: " : "Link: "}${escapeHtml(tx.description)}${tx.date !== row.transactionDate ? " · " + formatDate(tx.date) : ""}</option>`).join("")}</select>` : ""}${transferHint}${labelSuggestions}${stagedTags}${ruleMatch}${ruleTags}`}</td></tr>`;
  }).join("");
  return `<article id="statementImportPreview" class="card statement-preview">
    ${header}
    ${creditRepeat && !errors.length ? `<p class="statement-status" role="status"><strong>Already imported</strong> · ${creditRepeat.count} ${creditRepeat.count === 1 ? "row matches" : "rows match"} the saved PDF. Review bill or card details below.</p>` : ""}
    ${creditRepeat ? "" : "<p>Review account identity, coverage and transaction treatment before saving. Equal amounts and dates are suggestions for linking, not proof of a duplicate.</p>"}
    ${locked ? `<p class="statement-warning">Unlock the encrypted local vault before committing statement data. <button class="button ghost small" data-jump-view="settings" type="button">Open Settings</button></p>` : ""}
    ${errors.length ? `<div class="statement-error" role="alert"><strong>Import blocked</strong><ul>${errors.slice(0, 10).map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul></div>` : ""}
    ${warnings.length ? `<details class="statement-warning"><summary>${warnings.length} extraction/metadata warnings</summary><ul>${warnings.slice(0, 30).map((item) => `<li>${escapeHtml(`${item.path}: ${item.message}`)}</li>`).join("")}</ul></details>` : ""}
    ${pending.error ? `<p class="statement-error" role="alert">${escapeHtml(pending.error)}</p>` : ""}
    ${validation.valid ? `<div class="statement-mapping" ${pending.transferAccountEditor ? "inert" : ""}><label class="field"><span class="field-label">${creditRepeat ? "Statement issuer" : "Confirm institution name"}</span><input id="statementInstitution" class="control" value="${escapeHtml(pending.institutionName)}" placeholder="Bank, card issuer or wallet" ${creditRepeat ? "disabled" : ""}></label>${sections}
      ${creditRepeat ? "" : `<div class="row-actions"><button id="statementMarkDebits" class="button ghost small" type="button">Mark debit rows as expenses</button><button id="statementMarkCredits" class="button ghost small" type="button">Mark credit rows as income</button></div>
      <p class="muted">Use these bulk actions only after reviewing transfers, refunds, lending and repayments. Linking an existing transaction preserves its classification.</p>`}
      </div>
      ${renderStatementTransferAccountEditor(pending.transferAccountEditor, pending)}
      <div ${pending.transferAccountEditor ? "inert" : ""}>
      ${errors.length ? "" : renderStatementTransferGroups(pending)}
      ${errors.length ? "" : renderStatementSmartGroups(pending)}
      <div class="statement-table-scroll statement-review-scroll"><table class="statement-table statement-review-table" role="table" aria-label="Statement transactions"><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Date</th><th scope="col" role="columnheader">Transaction description</th><th scope="col" role="columnheader">Movement</th><th scope="col" role="columnheader">Confirmed treatment</th></tr></thead><tbody role="rowgroup">${rows || `<tr role="row"><td role="cell" colspan="4">No transaction rows.</td></tr>`}</tbody></table></div>
      <nav class="row-actions statement-row-navigation" aria-label="Statement review navigation">
        <span id="statementRowRange" tabindex="-1">${pageSize === 1 && flattened.length ? `Row ${start + 1} of ${flattened.length}` : `Rows ${flattened.length ? start + 1 : 0}–${end} of ${flattened.length}`}</span>
        <button id="statementPrevPage" class="button ghost small" type="button" aria-describedby="statementRowRange" data-review-index="${Math.max(0, start - pageSize)}" ${start === 0 ? "disabled" : ""}>${pageSize === 1 ? "Previous row" : "Previous page"}</button>
        <button id="statementNextPage" class="button ghost small" type="button" aria-describedby="statementRowRange" data-review-index="${end}" ${end >= flattened.length ? "disabled" : ""}>${pageSize === 1 ? "Next row" : "Next page"}</button>
      </nav>
<div><strong>Projected balances after import</strong><div id="statementBalanceProjection" aria-live="polite">${renderStatementBalanceProjection(pending)}</div></div>
      <label class="statement-review-check"><input id="statementReviewed" type="checkbox" ${pending.reviewed ? "checked" : ""}> I reviewed the transactions, categories, tags, account mappings, dates and extraction warnings.</label>
      <button id="statementCommitBtn" class="button" type="button" ${locked || errors.length ? "disabled" : ""}>Save reviewed statement to encrypted vault</button></div>` : ""}
  </article>`;
}

function renderStatementImportHistory() {
  const batches = (state.importBatches || []).filter(batch => batch.kind === "statement").reverse();
  const rows = batches.map(batch => `<div class="statement-batch">
    <div><strong>${escapeHtml(batch.institution)}</strong><br>
      ${batch.statements.map(section => {
        const account = findAccount(section.accountId);
        const card = account?.cards?.find(item => item.id === section.cardId);
        return `<span class="muted">${escapeHtml(account?.name || "Account")}${card ? " · " + escapeHtml(creditCardLabel(card)) : ""}
          · ${escapeHtml(section.period.start)} – ${escapeHtml(section.period.end)}</span><br>`;
      }).join("")}
      <span class="muted">${escapeHtml(batch.createdAt.slice(0, 10))} · ${batch.observationIds.length} source rows</span></div>
    <details class="statement-batch-actions">
      <summary class="button ghost small" aria-label="Manage ${escapeHtml(batch.institution)} import from ${escapeHtml(batch.createdAt.slice(0, 10))}">Manage import</summary>
      <button type="button" class="button ghost small statement-delete-trigger" data-delete-statement="${escapeHtml(batch.id)}"
        aria-label="Delete statement import from ${escapeHtml(batch.institution)} on ${escapeHtml(batch.createdAt.slice(0, 10))}">Delete import</button>
    </details>
  </div>`).join("");
  return `<article class="card"><h2 class="card-title">Import history</h2>${rows || '<p class="muted">No statement imports yet.</p>'}</article>`;
}

function invalidateStatementReview(pending) {
  pending.reviewed = false;
  const checked = document.querySelector("#statementReviewed");
  if (checked) checked.checked = false;
  const projection = document.querySelector("#statementBalanceProjection");
  if (projection) projection.innerHTML = renderStatementBalanceProjection(pending);
}

function bindStatementTransferAccountEditor(pending) {
  document.querySelectorAll("[data-create-transfer-account]").forEach(button => button.addEventListener("click", () => {
    const [sectionIndex, rowIndex] = button.dataset.createTransferAccount.split(":").map(Number);
    pending.transferAccountEditor = { sectionIndex, rowIndex };
    pending.reviewed = false;
    render();
    document.querySelector("#statementTransferAccountForm #accountName")?.focus();
  }));
  const form = document.querySelector("#statementTransferAccountForm");
  if (!form) return;
  const { sectionIndex, rowIndex } = pending.transferAccountEditor;
  const close = () => {
    pending.transferAccountEditor = null;
    render();
    document.querySelector(`[data-create-transfer-account="${sectionIndex}:${rowIndex}"]`)?.focus();
  };
  form.querySelector("#cancelStatementTransferAccount").addEventListener("click", close);
  const readAccount = bindAccountFields(form);
  form.addEventListener("submit", event => {
    event.preventDefault();
    const { account, error } = readAccount();
    const owned = form.elements.confirmOwnership.checked;
    const duplicates = account?.bankAccountNumber ? [...state.accounts, ...pending.transferAccountDrafts.map(draft => draft.account)]
      .filter(item => item.bankAccountNumber === account.bankAccountNumber) : [];
    const message = error || (!owned ? "Confirm that you own the account." : "") ||
      (duplicates.length ? "That full account number is already in use. Choose the matching account in the transfer row." : "");
    if (message) {
      const feedback = form.querySelector("[role=alert]");
      feedback.hidden = false;
      feedback.textContent = message;
      return;
    }
    const section = pending.sections[sectionIndex];
    const row = section.rows[rowIndex];
    if (row.type !== "transfer" || row.linkTransactionId) return close();
    account.currency = pending.document.statements[sectionIndex].transactions[rowIndex].currency;
    pending.transferAccountDrafts.push({ account, owned });
    row.toAccountId = account.id;
    row.keepSeparate = false;
    pending.reviewed = false;
    close();
  });
}

function renderStatementReviewKeepingFocus(control) {
  control = control?.closest?.(".search-picker")?.querySelector("select") || control;
  const row = control?.closest?.("[data-statement-index]");
  if (row) pendingStatementImport.reviewIndex = Number(row.dataset.statementIndex);
  const { statementAccount, statementRow, statementField, statementDescription, statementSection, statementProperty } = control?.dataset || {};
  render();
  const replacement = statementAccount !== undefined ? document.querySelector(`[data-statement-account="${statementAccount}"]`) :
    statementRow ? document.querySelector(`[data-statement-row="${statementRow}"][data-statement-field="${statementField}"]`) :
    statementDescription ? document.querySelector(`[data-statement-description="${statementDescription}"]`) :
    statementSection !== undefined ? document.querySelector(`[data-statement-section="${statementSection}"][data-statement-property="${statementProperty}"]`) :
    control?.id && document.getElementById(control.id);
  if (replacement && !replacement.disabled) focusPicker(replacement, { preventScroll: true });
  else if (row) document.querySelector("#statementRowRange")?.focus({ preventScroll: true });
}

function bindStatementImportEvents() {
  const pending = pendingStatementImport;
  if (pending) bindStatementTransferAccountEditor(pending);
  document.querySelector(".statement-review-table")?.addEventListener("focusin", event => {
    const row = event.target.closest("[data-statement-index]");
    if (row) pending.reviewIndex = Number(row.dataset.statementIndex);
  });
  document.querySelectorAll("#statementImportPreview [data-original-statement-description]").forEach(disclosure => {
    const [section, row] = disclosure.dataset.originalStatementDescription.split(":").map(Number);
    const data = pending?.document.statements[section]?.transactions[row];
    if (data) bindOriginalStatementDescription(disclosure, [{ data }]);
  });
  document.querySelector("#statementCancelBtn")?.addEventListener("click", () => {
    clearStatementImport();
    render();
    document.querySelector('[data-statement-tab="import"]')?.focus({ preventScroll: true });
  });
  document.querySelector("#statementInstitution")?.addEventListener("input", (event) => { if (pending) {
      pending.institutionName = event.target.value;
      invalidateStatementReview(pending);
    } });
  document.querySelectorAll("[data-statement-account]").forEach((input) => input.addEventListener("change", (event) => {
    const index = Number(input.dataset.statementAccount);
    const section = pending.sections[index];
    const source = pending.document.statements[index];
    clearStatementTransferGroup([section]);
    section.accountId = event.target.value;
    const matches = registeredCardMatches(state, pending.institutionName, source).filter(item => item.account.id === section.accountId);
    section.cardId = matches.length === 1 ? matches[0].card.id :
      section.accountId === "__new__" && isCreditStatement(source) && creditCardEnding(source.account.maskedIdentifier) ? "__new__" : "";
    section.cardAmbiguous = matches.length > 1;
    delete section.cardNickname;
    delete section.replaceCardId;
    section.useClosingBalance = false;
    section.useCardLimits = false;
    section.rows.forEach(row => { row.toAccountId = ""; row.linkTransactionId = ""; row.bankTransferLink = ""; row.keepSeparate = false; });
    pending.reviewed = false;
    renderStatementReviewKeepingFocus(input);
  }));
  document.querySelectorAll("[data-statement-section]").forEach((input) => input.addEventListener("change", (event) => {
    const property = input.dataset.statementProperty;
    const section = pending.sections[Number(input.dataset.statementSection)];
    section[property] = event.target.value;
    if (property === "cardId") {
      if (section.cardId !== "__new__") delete section.replaceCardId;
      pending.reviewed = false;
      renderStatementReviewKeepingFocus(input);
      return;
    }
    invalidateStatementReview(pending);
    const smartReview = document.querySelector("#statementSmartReview");
    if (property === "newAccountName" && pending.smartGrouping && smartReview) {
      smartReview.outerHTML = renderStatementSmartGroups(pending);
      bindStatementSmartGroups(pending);
    }
  }));
  document.querySelectorAll("[data-statement-row]").forEach((input) => input.addEventListener("change", (event) => {
    const [sectionIndex, rowIndex] = input.dataset.statementRow.split(":").map(Number);
    const row = pending.sections[sectionIndex].rows[rowIndex];
    const field = input.dataset.statementField;
    const groupEdit = pending.smartGroupUndo?.find(change => change.key === input.dataset.statementRow);
    if (groupEdit && ["type", "categoryId", "toAccountId"].includes(field) && row[field] !== event.target.value) {
      groupEdit.preserveClassification = true;
    }
    row.bulkTransferLink = "";
    row.bulkTransferBatch = "";
    if (field === "type") classifyStatementRow(row, event.target.value);
    else row[field] = field === "keepSeparate" ? event.target.checked : event.target.value;
    if (field === "linkTransactionId") row.bankTransferLink = row.linkTransactionId === input.dataset.verifiedMatch ? row.linkTransactionId : "";
    if (field !== "keepSeparate") row.keepSeparate = false;
    pending.reviewed = false;
    pending.error = "";
    renderStatementReviewKeepingFocus(input);
  }));
  document.querySelectorAll("[data-statement-description]").forEach(input => input.addEventListener("input", () => {
    const [section, row] = input.dataset.statementDescription.split(":").map(Number);
    pending.sections[section].rows[row].description = input.value;
    pending.reviewed = false;
    document.querySelector("#statementReviewed").checked = false;
  }));
  document.querySelectorAll("[data-review-label]").forEach(input => input.addEventListener("change", () => {
    const [section, row] = input.dataset.labelRow.split(":").map(Number);
    const choice = pending.sections[section].rows[row];
    const checked = new Set(choice.labelIds);
    if (input.checked) checked.add(input.dataset.reviewLabel);
    else checked.delete(input.dataset.reviewLabel);
    choice.labelIds = [...checked];
    invalidateStatementReview(pending);
  }));
  document.querySelectorAll("[data-assignment-statement-tag]").forEach(input => input.addEventListener("change", () => {
    const [section, row] = input.dataset.labelRow.split(":").map(Number);
    const choice = pending.sections[section].rows[row];
    const dismissed = new Set(choice.dismissedRuleTagIds);
    const tagId = input.dataset.assignmentStatementTag;
    if (input.checked) dismissed.delete(tagId);
    else dismissed.add(tagId);
    choice.dismissedRuleTagIds = [...dismissed];
    invalidateStatementReview(pending);
  }));
  document.querySelectorAll("[data-explicit-statement-tag]").forEach(input => input.addEventListener("change", () => {
    const [section, row] = input.dataset.labelRow.split(":").map(Number);
    const choice = pending.sections[section].rows[row];
    const checked = new Set(choice.explicitTagIds);
    const tagId = input.dataset.explicitStatementTag;
    const groupEdit = pending.smartGroupUndo?.find(change => change.key === input.dataset.labelRow);
    if (groupEdit?.tagAdded === tagId) groupEdit.tagAdded = "";
    if (input.checked) checked.add(tagId);
    else checked.delete(tagId);
    choice.explicitTagIds = [...checked];
    invalidateStatementReview(pending);
  }));
  document.querySelectorAll("[data-narration-field]").forEach(input => input.addEventListener("change", () => {
    const [sectionIndex, rowIndex] = input.dataset.narrationRow.split(":").map(Number);
    const choice = pending.sections[sectionIndex].rows[rowIndex];
    const confirmed = new Set(choice.confirmedNarrationFields);
    const field = input.dataset.narrationField;
    if (input.checked) confirmed.add(field);
    else confirmed.delete(field);
    choice.confirmedNarrationFields = [...confirmed];
    pending.reviewed = false;
    document.querySelector("#statementReviewed").checked = false;
    const detail = reviewedNarrationDetails(pending.document.source.profile,
      pending.document.statements[sectionIndex].transactions[rowIndex], choice).find(item => item.field === field);
    input.closest("dd").querySelector("[data-narration-status]").textContent = narrationStatusLabels[detail.status];
  }));
  document.querySelectorAll("[data-suggest-transfer]").forEach(button => button.addEventListener("click", () => {
    const [sectionIndex, rowIndex] = button.dataset.suggestTransfer.split(":").map(Number);
    const section = pending.sections[sectionIndex];
    const row = pending.document.statements[sectionIndex].transactions[rowIndex];
    const hint = statementOwnAccountHint(row, section.accountId, state);
    if (hint?.accountId !== button.dataset.suggestAccount) return;
    classifyStatementRow(section.rows[rowIndex], "transfer");
    Object.assign(section.rows[rowIndex], { type: "transfer", toAccountId: hint.accountId, linkTransactionId: "", bankTransferLink: "", keepSeparate: false, bulkTransferLink: "" });
    pending.reviewed = false;
    render();
  }));
  document.querySelectorAll("[data-bulk-selection]").forEach(input => input.addEventListener("change", () => {
    pending.excludedTransferMatches ||= new Set();
    if (input.checked) pending.excludedTransferMatches.delete(input.dataset.bulkSelection);
    else pending.excludedTransferMatches.add(input.dataset.bulkSelection);
  }));
  document.querySelectorAll("[data-confirm-transfer-group]").forEach(button => button.addEventListener("click", () => {
    const panel = button.closest("[data-transfer-group]");
    const group = statementBulkTransferGroups(pending.document, pending.sections, state)[Number(panel.dataset.transferGroup)];
    const selected = new Set([...panel.querySelectorAll("input:checked")].map(input => input.value));
    if (!group || !selected.size) return;
    (pending.bulkTransferActions ||= []).push(applyStatementTransferGroup(group, selected));
    pending.reviewed = false;
    render();
  }));
  document.querySelector("#undoBulkTransferLinks")?.addEventListener("click", () => {
    const batches = new Set(pending.sections.flatMap(section => section.rows)
      .filter(row => row.bulkTransferLink).map(row => row.bulkTransferBatch));
    const latest = pending.bulkTransferActions?.findLast(id => batches.has(id));
    if (!latest) return;
    clearStatementTransferGroup(pending.sections, latest);
    pending.reviewed = false;
    render();
  });
  [["#statementMarkDebits", "debit", "expense"], ["#statementMarkCredits", "credit", "income"]].forEach(([selector, direction, type]) => {
    document.querySelector(selector)?.addEventListener("click", () => {
      pending.document.statements.forEach((section, index) => section.transactions.forEach((row, rowIndex) => {
        if (row.direction === direction && !pending.sections[index].rows[rowIndex].type) pending.sections[index].rows[rowIndex].type = type;
      }));
      pending.reviewed = false;
      render();
    });
  });
  document.querySelectorAll("[data-review-index]").forEach(button => button.addEventListener("click", () => {
    pending.reviewIndex = Number(button.dataset.reviewIndex);
    render();
    const replacement = document.getElementById(button.id);
    (replacement && !replacement.disabled ? replacement : document.querySelector("#statementRowRange"))?.focus({ preventScroll: true });
    if (statementReviewPageSize() === 1) document.querySelector(".statement-review-scroll")?.scrollIntoView({ block: "nearest" });
  }));
  document.querySelector("#statementReviewed")?.addEventListener("change", (event) => { pending.reviewed = event.target.checked; });
  document.querySelectorAll("[data-statement-checkpoint]").forEach(input => input.addEventListener("change", () => {
    pending.sections[Number(input.dataset.statementCheckpoint)].useClosingBalance = input.checked;
    invalidateStatementReview(pending);
  }));
  document.querySelectorAll("[data-statement-card-limits]").forEach(input => input.addEventListener("change", () => {
    pending.sections[Number(input.dataset.statementCardLimits)].useCardLimits = input.checked;
    invalidateStatementReview(pending);
  }));
  document.querySelector("#statementCommitBtn")?.addEventListener("click", commitPendingStatementImport);
  if (pending) bindStatementSmartGroups(pending);
}

function bindStatementSmartGroups(pending) {
  const panel = document.querySelector("#statementSmartReview");
  if (!panel) return;
  panel.querySelector("#statementSmartGrouping")?.addEventListener("change", event => {
    pending.smartGrouping = event.target.checked;
    render();
    document.querySelector("#statementSmartGrouping")?.focus({ preventScroll: true });
  });
  panel.querySelectorAll("[data-smart-group-id]").forEach(group => group.addEventListener("toggle", () => {
    if (!group.isConnected) return;
    if (group.open) pending.smartOpenGroup = group.dataset.smartGroupId;
    else if (pending.smartOpenGroup === group.dataset.smartGroupId) pending.smartOpenGroup = "";
  }));
  panel.querySelectorAll("[data-smart-selection]").forEach(input => input.addEventListener("change", () => {
    pending.smartExcluded ||= new Set();
    if (input.checked) pending.smartExcluded.delete(input.value);
    else pending.smartExcluded.add(input.value);
    const form = input.closest("form");
    const keys = pending.smartRenderedGroups.get(form.dataset.smartGroupForm);
    const count = keys.filter(key => !pending.smartExcluded.has(key)).length;
    form.querySelector("[data-smart-selected-count]").textContent = `${count} of ${keys.length} rows selected`;
  }));
  panel.querySelectorAll("[data-smart-group-form] select").forEach(input => input.addEventListener("change", () => {
    const id = input.closest("form").dataset.smartGroupForm;
    pending.smartGroupOptions ||= new Map();
    const options = pending.smartGroupOptions.get(id) || {};
    pending.smartGroupOptions.set(id, { ...options, [input.name]: input.value });
    if (input.name === "treatment") {
      pending.smartOpenGroup = id;
      render();
      document.querySelector(`[data-smart-group-form="${id}"] select[name="treatment"]`)?.focus({ preventScroll: true });
    }
  }));
  panel.querySelectorAll("[data-smart-group-page]").forEach(button => button.addEventListener("click", () => {
    pending.smartGroupPage = Number(button.dataset.smartGroupPage);
    render();
    document.querySelector("#statementSmartGrouping")?.focus({ preventScroll: true });
  }));
  panel.querySelectorAll("[data-smart-row-page]").forEach(button => button.addEventListener("click", () => {
    const id = button.closest("form").dataset.smartGroupForm;
    pending.smartRowPages ||= new Map();
    pending.smartRowPages.set(id, Number(button.dataset.smartRowPage));
    pending.smartOpenGroup = id;
    render();
    document.querySelector(`[data-smart-group-id="${id}"] summary`)?.focus({ preventScroll: true });
  }));
  panel.querySelectorAll("[data-smart-group-form]").forEach(form => form.addEventListener("submit", event => {
    event.preventDefault();
    if (vaultOperationDepth || pendingStatementImport !== pending || !pending.smartGrouping) return;
    const values = new FormData(form);
    const groupId = form.dataset.smartGroupForm;
    const keys = pending.smartRenderedGroups.get(groupId) || [];
    const selected = new Set(keys.filter(key => !pending.smartExcluded?.has(key)));
    if (!selected.size) return showToast("Select at least one row in this group.");
    const error = stageStatementSmartGroup(pending, state, groupId, selected, {
      treatment: values.get("treatment"), categoryId: values.get("categoryId"),
      tagId: values.get("tagId"), toAccountId: values.get("toAccountId")
    });
    if (error) return showToast(error);
    pending.smartOpenGroup = groupId;
    render();
    (document.querySelector(`[data-smart-group-id="${groupId}"] summary`) ||
      document.querySelector("#statementSmartGrouping"))?.focus();
    showToast(`Staged changes on ${pending.smartGroupUndo.length} ${pending.smartGroupUndo.length === 1 ? "row" : "rows"}.`);
  }));
  panel.querySelector("#undoStatementSmartGroup")?.addEventListener("click", () => {
    undoStatementSmartGroup(pending);
    render();
    document.querySelector("#statementSmartGrouping")?.focus({ preventScroll: true });
    showToast("Last group changes undone.");
  });
}

function statementCategoryForKind(kind, categories) {
  const id = /credit/.test(kind) ? "acctcat_credit" : kind === "wallet" ? "acctcat_wallet" : kind === "cash" ? "acctcat_cash" : kind === "investment" ? "acctcat_mutual_funds" : "acctcat_savings";
  return categories.some((item) => item.id === id) ? id : categories[0]?.id || "";
}

function prepareStatementCard(account, source, institution, config, knownCardId) {
  const requested = config.cardId || "";
  if (!isCreditStatement(source) || !requested) return { cardId: knownCardId };
  if (knownCardId) {
    return requested === knownCardId ? { cardId: knownCardId } : { error: "This bill is already linked to a saved card." };
  }
  if (account.institution && !sameCardIssuer(account.institution, institution)) {
    return { error: "The statement issuer differs from this credit account. Check the account and issuer." };
  }
  const ending = creditCardEnding(source.account.maskedIdentifier);
  const cards = account.cards || [];
  if (requested !== "__new__") {
    const card = cards.find(item => item.id === requested);
    return card && (!ending || card.lastFour === ending) ? { cardId: card.id } : { error: "Choose a card that matches the statement ending." };
  }
  if (!ending) return { error: "A masked card ending is required to register a card from a statement." };
  if (institution.length > 80) return { error: "Enter a card issuer name of 80 characters or fewer." };
  const replacement = config.replaceCardId;
  if (replacement && !cards.some(card => card.id === replacement && !card.retired)) {
    return { error: "Choose an active card on this account to replace." };
  }
  const change = buildCreditCardEdit(account, "", {
    nickname: config.cardNickname ?? `Card ending in ${ending}`,
    lastFour: ending
  });
  if (change.error) return change;
  const updated = change.account;
  updated.institution ||= institution;
  if (replacement) updated.cards = updated.cards.map(card => card.id === replacement ? { ...card, retired: true } : card);
  return { account: updated, cardId: updated.cards.at(-1).id };
}

function buildStatementImportPlan(input, currentState, configuration, { balancesOnly = false } = {}) {
  const validation = window.ManimanStatement.validateStatementDocument(input);
  if (!validation.valid) return { valid: false, errors: validation.errors.map((item) => `${item.path}: ${item.message}`) };
  const errors = statementIssueErrors(input);
  const reimport = crossConverterReimport(input, currentState);
  if (reimport) {
    if (reimport.error) errors.push(reimport.error);
    if (errors.length) return { valid: false, errors };
    return { valid: true, noChanges: true, nextState: currentState, batch: { skippedCount: reimport.count }, errors: [] };
  }
  const creditRepeat = creditCardPdfReimport(input, currentState);
  if (creditRepeat?.error) return { valid: false, errors: [creditRepeat.error, ...errors] };
  if (configuration.transferAccountEditor) errors.push("Finish or cancel the account draft before saving.");
  if (!configuration.reviewed) errors.push("Confirm that you reviewed every row, mapping and warning.");
  const institution = String(configuration.institutionName || "").trim();
  if (!institution) errors.push("Confirm the institution name.");
  const next = JSON.parse(JSON.stringify(currentState));
  next.statementObservations ||= [];
  next.importBatches ||= [];
  next.statementMappings ||= [];
  const batch = { id: uid("import"), kind: "statement", documentId: statementDocumentIdentity(input), createdAt: new Date().toISOString(), institution, source: input.source, statements: [], observationIds: [], createdTransactionIds: [], createdAccountIds: [], checkpointIds: [], transactionSnapshots: {}, skippedCount: 0, linkedCount: 0 };
  const transferDrafts = new Map((configuration.transferAccountDrafts || []).map(draft => [draft.account.id, draft]));
  let addedCoverage = 0;
  let addedCheckpoint = false;
  let updatedExistingCoverage = false;
  const currentCurrency = currentState.settings.currency;
  const categoriesById = new Map((currentState.transactionCategories || []).map(category => [category.id, category]));
  const tagsById = new Map((currentState.tags || []).map(tag => [tag.id, tag]));
  const assignmentRules = balancesOnly ? [] : activeAssignmentRules(currentState);
  const usesNarrationId = narrationTransferProfiles.has(input.source.profile);
  const stagedLinks = configuration.sections?.some(section => section.rows?.some(row => row.bulkTransferLink));
  const verifiedLinks = new Map(usesNarrationId || stagedLinks ? statementBulkTransferGroups(input, configuration.sections, currentState,
    { includeStaged: true, includeReviewed: usesNarrationId })
    .flat().map(item => [item.key, item.tx.id]) : []);
  input.statements.forEach((section, sectionIndex) => {
    const config = configuration.sections?.[sectionIndex];
    if (!config) return errors.push(`Account ${sectionIndex + 1}: confirm the account mapping.`);
    const savedAccountId = creditRepeat?.accountBySection?.get(section.statementId);
    if (savedAccountId && config.accountId !== savedAccountId) {
      return errors.push(`Account ${sectionIndex + 1}: this PDF is already linked to its original credit account.`);
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(config.periodStart || "") || !isValidDateParts(...String(config.periodStart).split("-").map(Number)) || !/^\d{4}-\d{2}-\d{2}$/.test(config.periodEnd || "") || !isValidDateParts(...String(config.periodEnd).split("-").map(Number)) || config.periodStart > config.periodEnd) {
      errors.push(`Account ${sectionIndex + 1}: confirm a valid statement start and end date.`);
    }
    const currency = section.account.currency || section.transactions[0]?.currency;
    if (currency !== currentCurrency || section.transactions.some((row) => row.currency !== currentCurrency)) {
      errors.push(`Account ${sectionIndex + 1}: this release requires statement currency to match the app currency (${currentCurrency}). Change the app currency or import into a matching vault.`);
    }
    let account = next.accounts.find((item) => item.id === config.accountId);
    if (config.accountId === "__new__") {
      const name = String(config.newAccountName || "").trim();
      if (!name || next.accounts.some((item) => item.name.toLowerCase() === name.toLowerCase())) {
        errors.push(`Account ${sectionIndex + 1}: choose a unique new account alias.`);
      } else {
        account = { id: uid("account"), name, institution, kind: config.newAccountKind || section.account.kind || "savings", maskedIdentifier: section.account.maskedIdentifier || "", currency, categoryId: statementCategoryForKind(config.newAccountKind || section.account.kind || "savings", next.accountCategories), openingBalance: null, openingBalanceDate: "", balanceCheckpoints: [], color: "#0f766e" };
        next.accounts.push(account);
        batch.createdAccountIds.push(account.id);
      }
    }
    if (!account) return errors.push(`Account ${sectionIndex + 1}: select or create an account.`);
    if (isCreditStatement(section) && !isCreditAccount(account)) return errors.push(`Account ${sectionIndex + 1}: select a credit account for the card statement.`);
    if (account.currency && account.currency !== currency) errors.push(`Account ${sectionIndex + 1}: the selected account has a different currency.`);
    const sectionObservationStart = batch.observationIds.length;
    const previousSections = existingStatementSections(next, batch.documentId, section.statementId, account.id);
    const alreadyCovered = previousSections.find(previous => previous.period.start === config.periodStart && previous.period.end === config.periodEnd)
      || (savedAccountId ? previousSections[0] : null);
    if (!alreadyCovered) addedCoverage += 1;
    const coverage = { statementId: section.statementId, accountId: account.id, account: section.account, period: { start: config.periodStart, end: config.periodEnd, status: "user_confirmed" }, originalPeriod: section.period, observedTransactionRange: section.observedTransactionRange, extraction: section.extraction };
    const knownCardId = previousSections.find(item => item.cardId)?.cardId;
    if (isCreditStatement(section)) {
      const card = prepareStatementCard(account, section, institution, config, knownCardId);
      if (card.error) return errors.push(`Account ${sectionIndex + 1}: ${card.error}`);
      if (card.account) Object.assign(account, card.account);
      if (card.cardId) {
        coverage.cardId = card.cardId;
        if (alreadyCovered && alreadyCovered.cardId !== card.cardId) {
          alreadyCovered.cardId = card.cardId;
          updatedExistingCoverage = true;
        }
      }
    }
    const bill = creditBillFromStatement(section);
    if (bill) {
      coverage.cardBill = bill;
      if (alreadyCovered) {
        for (const [key, value] of Object.entries(bill)) {
          const previous = alreadyCovered.cardBill?.[key];
          if (value === null || previous === value) continue;
          if (previous != null) errors.push(`Account ${sectionIndex + 1}: the bill details differ from the prior import. Review the source statement.`);
          else {
            (alreadyCovered.cardBill ||= {})[key] = value;
            updatedExistingCoverage = true;
          }
        }
      }
      if (config.useCardLimits && hasCardLimits(bill)) {
        const date = section.period.end;
        if (canAdoptStatementCreditLimit(account, next, bill, date)) {
          account.creditLimit = { amountMinor: bill.creditLimitMinor, statementDate: date };
          if (alreadyCovered) updatedExistingCoverage = true;
        }
        const fields = ["creditLimitMinor", "availableCreditMinor"].filter(field => bill[field] != null);
        coverage.confirmedCardLimits = fields;
        if (alreadyCovered && fields.some(field => !alreadyCovered.confirmedCardLimits?.includes(field))) {
          alreadyCovered.confirmedCardLimits = [...new Set([...(alreadyCovered.confirmedCardLimits || []), ...fields])];
          updatedExistingCoverage = true;
        }
      }
    }
    if (isCreditStatement(section)) coverage.cardBalanceScope = "statement";
    batch.statements.push(coverage);
    const mappingKey = statementSourceMappingKey(institution, section.account);
    if (mappingKey) {
      const known = next.statementMappings.some((item) => item.key === mappingKey && item.accountId === account.id);
      if (!known) next.statementMappings.push({ key: mappingKey, accountId: account.id, confirmedAt: batch.createdAt, importBatchId: batch.id });
    }
    section.transactions.forEach((row, rowIndex) => {
      const identity = statementObservationIdentity(input, section, row);
      const matched = creditRepeat?.observations?.get(identity);
      const prior = matched || next.statementObservations.find((item) => item.id === identity);
      if (prior) {
        if (prior.accountId !== account.id || (!matched && stableStatementStringify(prior.data) !== stableStatementStringify(row)) || !next.transactions.some((tx) => tx.id === prior.transactionId)) errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: source identity conflicts with an existing observation or its transaction is missing. Reconcile the changed evidence before import.`);
        else batch.skippedCount += 1;
        return;
      }
      const choice = config.rows?.[rowIndex] || {};
      const verifiedLink = verifiedLinks.get(`${sectionIndex}:${rowIndex}`);
      const requestedMatch = choice.bankTransferLink || choice.bulkTransferLink;
      if (requestedMatch && (choice.linkTransactionId !== requestedMatch || verifiedLink !== requestedMatch)) {
        return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: the transfer match changed. Review this row again.`);
      }
      const factor = 10 ** window.ManimanStatement.currencyExponent(row.currency);
      let transaction;
      if (choice.linkTransactionId) {
        transaction = usesNarrationId && verifiedLink === choice.linkTransactionId ? next.transactions.find(tx => tx.id === verifiedLink) :
          statementMatchCandidates(row, account.id, next).find((item) => item.id === choice.linkTransactionId);
        if (!transaction) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: the selected existing transaction does not match this movement.`);
        const existingLeg = next.statementObservations.filter((item) => item.transactionId === transaction.id && item.accountId === account.id && item.documentId === statementDocumentIdentity(input));
        if (existingLeg.length) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: two rows in the same document cannot be linked to the same account movement.`);
        if (usesNarrationId && verifiedLink === transaction.id && transaction.type !== "transfer") {
          const originalSource = next.statementObservations.find(item => item.transactionId === transaction.id);
          const untouched = transaction.statementOrigin?.snapshot === statementTransactionSnapshot(transaction) &&
            originalSource && transaction.description === maskNarratedAccountNumbers(originalSource.data.description);
          const owner = untouched ? next.importBatches.find(item => item.id === transaction.statementOrigin.importBatchId) : null;
          const otherId = transaction.accountId;
          Object.assign(transaction, { type: "transfer", category: "Transfer",
            accountId: row.direction === "debit" ? account.id : otherId,
            toAccountId: row.direction === "debit" ? otherId : account.id });
          setReconciledTransferOrigin(transaction, next.importBatches, new Set([transaction.id]), owner);
        }
        const movement = transaction.type === "transfer" ? transaction.toAccountId === account.id ? "credit" : "debit" : transaction.type === "income" ? "credit" : "debit";
        if (movement !== row.direction) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: debit/credit direction conflicts with the selected transaction.`);
        batch.linkedCount += 1;
      } else {
        if (!["expense", "income", "transfer"].includes(choice.type)) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: choose a transaction treatment or explicitly link an existing transaction.`);
        if (usesNarrationId && verifiedLink && choice.keepSeparate !== true) {
          return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: link the matching transfer or confirm this is separate.`);
        }
        if (choice.description !== undefined && (typeof choice.description !== "string" || choice.description.length > 16000)) {
          return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: enter a valid transaction description.`);
        }
        if (choice.type === "expense" && row.direction !== "debit" || choice.type === "income" && row.direction !== "credit") return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: treatment conflicts with the statement direction.`);
        const assignment = statementRuleAssignments(currentState, row, choice, account.id, assignmentRules);
        const categoryId = choice.categoryId ?? assignment.category?.id;
        const category = categoriesById.get(categoryId);
        if (choice.type !== "transfer" && categoryId && category?.type !== choice.type) {
          return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: choose an available category for this treatment.`);
        }
        const explicitTags = choice.explicitTagIds || [];
        if (!Array.isArray(explicitTags) || explicitTags.some(id => !tagsById.has(id))) {
          return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: remove or replace the unavailable staged tag.`);
        }
        let fromAccountId = account.id;
        let toAccountId = "";
        if (choice.type === "transfer") {
          const draft = transferDrafts.get(choice.toAccountId);
          let other = next.accounts.find((item) => item.id === choice.toAccountId);
          if (!other && draft) {
            const candidate = draft.account;
            if (draft.owned !== true) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: confirm you own the other account.`);
            if (candidate.currency !== row.currency || !candidate.name?.trim() ||
                !next.accountCategories.some(category => category.id === candidate.categoryId)) {
              return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: check the draft account name, category and currency.`);
            }
            if (candidate.bankAccountNumber && (!isBankAccount(candidate) || !isBankAccountNumber(candidate.bankAccountNumber) ||
                next.accounts.some(item => item.bankAccountNumber === candidate.bankAccountNumber))) {
              return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: check the account number or choose the existing account.`);
            }
            other = normalizeAccounts([candidate], next.accountCategories)[0];
            next.accounts.push(other);
            batch.createdAccountIds.push(other.id);
          }
          if (!other || other.id === account.id || other.currency && other.currency !== row.currency) return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: choose a different owned account with the same currency for this transfer.`);
          const opposite = usesNarrationId ? [] : statementOppositeTransferMatches(row, account.id, currentState);
          if (choice.keepSeparate !== true && opposite.some(tx => tx.accountId === other.id || tx.toAccountId === other.id)) {
            return errors.push(`Account ${sectionIndex + 1}, row ${rowIndex + 1}: confirm the matching other side in Link existing transaction before saving.`);
          }
          fromAccountId = row.direction === "debit" ? account.id : other.id;
          toAccountId = row.direction === "debit" ? other.id : account.id;
        }
        const tags = balancesOnly ? [] : [...new Set([
          ...statementLabelSuggestions(currentState, input.source.profile, row).filter(({ label }) => choice.labelIds?.includes(label.id)).map(({ label }) => label.name),
          ...explicitTags.map(id => tagsById.get(id).name),
          ...assignment.tags.filter(tag => !choice.dismissedRuleTagIds?.includes(tag.id)).map(tag => tag.name)
        ])];
        transaction = { id: uid("tx"), type: choice.type, amount: row.amountMinor / factor, amountMinor: row.amountMinor, currency: row.currency, date: row.transactionDate, description: reviewedStatementDescription(row, choice), category: choice.type === "transfer" ? "Transfer" : category?.name || unassignedCategory(choice.type, next.transactionCategories), accountId: fromAccountId, toAccountId, note: "", tags, billId: null, importBatchId: batch.id, classificationStatus: "purpose_unassigned", paymentRail: row.hints?.paymentRail || "", statementEvidence: [] };
        next.transactions.push(transaction);
        batch.createdTransactionIds.push(transaction.id);
      }
      transaction.statementEvidence ||= [];
      transaction.statementEvidence.push(identity);
      const narrationDetails = balancesOnly ? [] : reviewedNarrationDetails(input.source.profile, row, choice);
      next.statementObservations.push({ id: identity, documentId: statementDocumentIdentity(input), statementId: section.statementId, accountId: account.id, transactionId: transaction.id, importBatchId: batch.id, data: row,
        ...(narrationDetails.length ? { narrationDetails } : {}) });
      batch.observationIds.push(identity);
    });
    const useClosingBalance = config.useClosingBalance ?? (configuration.options?.createCheckpoint === true);
    if (useClosingBalance && section.balances?.closing && currency === currentCurrency) {
      if (isCreditAccount(account) !== isCreditStatement(section)) {
        errors.push(`Account ${sectionIndex + 1}: select an account matching the balance type before applying a checkpoint.`);
        return;
      }
      const proposal = statementClosingCheckpoint(section, currency);
      if (!proposal) {
        errors.push(`Account ${sectionIndex + 1}: the closing balance could not be verified. Disable the checkpoint or correct the converter output.`);
        return;
      }
      const decision = statementCheckpointDecision(account, proposal);
      if (decision === "available") {
        if (isCreditStatement(section)) coverage.cardBalanceScope = "account";
        const originalBatch = savedAccountId && alreadyCovered
          ? next.importBatches.find(item => item.statements.includes(alreadyCovered))
          : null;
        const checkpointBatch = originalBatch || batch;
        const checkpoint = { ...proposal, id: uid("checkpoint"), note: "Reviewed statement closing balance",
          importBatchId: checkpointBatch.id, statementOwned: true, statementBatchIds: [checkpointBatch.id] };
        (account.balanceCheckpoints ||= []).push(checkpoint);
        checkpointBatch.checkpointIds.push(checkpoint.id);
        if (originalBatch) {
          alreadyCovered.cardBalanceScope = "account";
          updatedExistingCoverage = true;
        } else {
          addedCheckpoint = true;
        }
      } else if (decision === "matching" && (!alreadyCovered || batch.observationIds.length > sectionObservationStart)) {
        const checkpoint = activeBalanceCheckpoint(account);
        if (checkpoint.statementOwned) {
          if (isCreditStatement(section)) coverage.cardBalanceScope = "account";
          (checkpoint.statementBatchIds ||= []).push(batch.id);
          batch.checkpointIds.push(checkpoint.id);
        }
      }
    }
  });
  if (errors.length) return { valid: false, errors: [...new Set(errors)] };
  batch.createdTransactionIds.forEach((id) => {
    const transaction = next.transactions.find((item) => item.id === id);
    batch.transactionSnapshots[id] = statementTransactionSnapshot(transaction);
    transaction.statementOrigin = { importBatchId: batch.id, snapshot: batch.transactionSnapshots[id] };
  });
  const addedBatch = batch.observationIds.length > 0 || addedCoverage > 0 || addedCheckpoint;
  const noChanges = !addedBatch && !updatedExistingCoverage;
  if (addedBatch) next.importBatches.push(batch);
  return { valid: true, nextState: noChanges ? currentState : next, batch, noChanges, statementDetailsOnly: updatedExistingCoverage && !addedBatch, errors: [] };
}

function statementTransactionSnapshot(transaction) {
  const { statementEvidence, statementOrigin, ...rest } = transaction;
  return stableStatementStringify(rest);
}

function stableStatementStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStatementStringify).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStatementStringify(value[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

function hasOtherCheckpointSource(checkpoint, batchId, batches) {
  return (checkpoint.statementBatchIds || []).some(id => id !== batchId && batches.has(id));
}

function undoStatementImportBatch(currentState, batchId, { keepTransactions = false, keepCheckpoints = [] } = {}) {
  const next = JSON.parse(JSON.stringify(currentState));
  const batch = (next.importBatches || []).find((item) => item.id === batchId && item.kind === "statement");
  if (!batch) return next;
  next.importBatches = next.importBatches.filter(item => item.id !== batchId);
  const remainingBatches = new Set(next.importBatches.filter(item => item.kind === "statement").map(item => item.id));
  const observationsToRemove = new Set(batch.observationIds);
  const affectedTransactions = new Set(batch.createdTransactionIds);
  const stillSupported = new Set();
  next.statementObservations = (next.statementObservations || []).filter(item => {
    if (item.importBatchId === batchId || observationsToRemove.has(item.id)) {
      observationsToRemove.add(item.id);
      affectedTransactions.add(item.transactionId);
      return false;
    }
    stillSupported.add(item.transactionId);
    return true;
  });
  next.transactions = next.transactions.filter((transaction) => {
    const evidence = transaction.statementEvidence || [];
    if (!affectedTransactions.has(transaction.id) && !evidence.some(id => observationsToRemove.has(id))) return true;
    transaction.statementEvidence = evidence.filter(id => !observationsToRemove.has(id));
    const createdByStatement = transaction.statementOrigin || batch.createdTransactionIds.includes(transaction.id);
    if (stillSupported.has(transaction.id)) return true;
    const snapshot = transaction.statementOrigin?.snapshot || batch.transactionSnapshots?.[transaction.id];
    if (!keepTransactions && createdByStatement && snapshot === statementTransactionSnapshot(transaction)) return false;
    if (createdByStatement || transaction.importBatchId === batchId) {
      transaction.importBatchId = "";
      transaction.statementOrigin = null;
    }
    return true;
  });
  const batchCheckpoints = new Set(batch.checkpointIds);
  const kept = new Set(keepCheckpoints);
  next.accounts.forEach(account => {
    account.balanceCheckpoints = (account.balanceCheckpoints || []).filter(checkpoint => {
      if (!batchCheckpoints.has(checkpoint.id) && !checkpoint.statementBatchIds?.includes(batchId)) return true;
      const shared = hasOtherCheckpointSource(checkpoint, batchId, remainingBatches);
      checkpoint.statementBatchIds = (checkpoint.statementBatchIds || []).filter(id => remainingBatches.has(id));
      if (checkpoint.importBatchId === batchId) checkpoint.importBatchId = checkpoint.statementBatchIds[0] || "";
      if (!checkpoint.statementOwned || shared) return true;
      if (!kept.has(checkpoint.id)) return false;
      checkpoint.source = "manual";
      checkpoint.importBatchId = "";
      checkpoint.note = "Retained from a deleted statement import";
      checkpoint.statementOwned = false;
      return true;
    });
  });
  next.statementMappings?.forEach(mapping => {
    if (mapping.importBatchId === batchId) delete mapping.importBatchId;
  });
  return next;
}

function openStatementRemoval(batchId) {
  if (!window.ManimanSecureStorage?.isUnlocked() || vaultOperationDepth) return;
  const dialog = document.querySelector("#statementRemovalDialog");
  const ledger = state;
  const owner = captureVaultContext();
  const batch = ledger.importBatches.find(item => item.kind === "statement" && item.id === batchId);
  if (!batch || !dialog || dialog.open) return;
  const batchIds = new Set(ledger.importBatches.filter(item => item.kind === "statement").map(item => item.id));
  const checkpoints = ledger.accounts.flatMap(account => account.balanceCheckpoints.filter(checkpoint =>
    checkpoint.statementOwned && (batch.checkpointIds.includes(checkpoint.id) || checkpoint.statementBatchIds?.includes(batchId)) &&
    !hasOtherCheckpointSource(checkpoint, batchId, batchIds)
  ).map(checkpoint => ({ account, checkpoint })));
  const transactionName = "transactions";
  const checkpointName = index => `checkpoint-${index}`;
  dialog.innerHTML = `<form class="stack">
    <h2 class="card-title" id="statementRemovalTitle">Delete statement import</h2>
    <p class="statement-removal-warning"><strong>Warning.</strong> This removes ${escapeHtml(batch.institution)} statement evidence from your vault,
      including its coverage and daily balance history. Accounts and saved account numbers are retained.</p>
    ${ledger.savedReports?.length ? '<p class="muted">Saved report versions retain their captured figures and coverage. Manage them in Insights → Saved reports.</p>' : ""}
    <fieldset>
      <legend>Transactions</legend>
      <label><input type="radio" name="${transactionName}" value="keep" required> Keep all transactions</label>
      <label><input type="radio" name="${transactionName}" value="remove"> Remove untouched transactions supported only by this statement</label>
    </fieldset>
    ${checkpoints.map(({ account, checkpoint }, index) => `<fieldset>
      <legend>${escapeHtml(account.name)} · ${escapeHtml(checkpointLabel(checkpoint))}</legend>
      <label><input type="radio" name="${checkpointName(index)}" value="keep" required> Keep as a manual checkpoint</label>
      <label><input type="radio" name="${checkpointName(index)}" value="remove"> Remove checkpoint</label>
    </fieldset>`).join("")}
    <div data-removal-preview></div>
    <p class="statement-error" role="alert" hidden></p>
    <div class="row-actions">
      <button class="button ghost" type="button" data-removal-cancel autofocus>Cancel</button>
      <button class="button statement-delete-confirm" type="submit" disabled>Delete import</button>
    </div>
  </form>`;
  const form = dialog.querySelector("form");
  const preview = form.querySelector("[data-removal-preview]");
  const feedback = form.querySelector("[role=alert]");
  const submit = form.querySelector("[type=submit]");
  const cancel = form.querySelector("[data-removal-cancel]");
  let saving = false;
  const project = () => {
    const fields = new FormData(form);
    const decided = name => ["keep", "remove"].includes(fields.get(name));
    if (!decided(transactionName) || checkpoints.some((_, index) => !decided(checkpointName(index)))) return null;
    return undoStatementImportBatch(ledger, batchId, {
      keepTransactions: fields.get(transactionName) === "keep",
      keepCheckpoints: checkpoints.filter((_, index) => fields.get(checkpointName(index)) === "keep").map(item => item.checkpoint.id)
    });
  };
  const updatePreview = () => {
    const next = project();
    submit.disabled = !next;
    preview.innerHTML = next ? renderStatementRemovalImpact(ledger, next, batch, checkpoints)
      : '<p class="muted">Choose what to keep to see the projected balances.</p>';
  };
  updatePreview();
  form.addEventListener("change", updatePreview);
  cancel.addEventListener("click", () => dialog.close());
  dialog.oncancel = event => { if (saving) event.preventDefault(); };
  dialog.onclose = () => { if (!dialog.open) dialog.replaceChildren(); };
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (saving || vaultOperationDepth || !vaultContextMatches(owner)) return;
    if (state !== ledger) {
      feedback.hidden = false;
      feedback.textContent = "Vault data changed. Close the confirmation and reopen it to review the new impact.";
      return;
    }
    const next = project();
    if (!next) return;
    if (state.game) {
      const retained = new Set(next.transactions.map(tx => tx.id));
      gameActivity(next, { removed: state.transactions.filter(tx => !retained.has(tx.id)) });
    }
    saving = true;
    feedback.hidden = true;
    for (const control of form.elements) control.disabled = true;
    setVaultOperationBusy(true);
    try {
      await window.ManimanSecureStorage.save(next);
    } catch (_) {
      if (!vaultContextMatches(owner)) return;
      feedback.hidden = false;
      feedback.textContent = "The import could not be deleted. Your vault data is unchanged. Try again.";
      return;
    } finally {
      saving = false;
      for (const control of form.elements) control.disabled = false;
      setVaultOperationBusy(false);
    }
    if (!vaultContextMatches(owner)) return;
    state = next;
    dialog.close();
    render();
    document.querySelector('[data-statement-tab="history"]')?.focus({ preventScroll: true });
    void syncEncryptedState();
    showToast("Statement import deleted. Accounts retained.");
  });
  dialog.showModal();
}

function renderStatementRemovalImpact(before, after, batch, checkpoints) {
  const retained = new Set(after.transactions.map(tx => tx.id));
  const removed = before.transactions.filter(tx => !retained.has(tx.id));
  const accounts = new Set([
    ...batch.statements.map(section => section.accountId),
    ...checkpoints.map(item => item.account.id),
    ...removed.flatMap(tx => [tx.accountId, tx.toAccountId])
  ]);
  const affected = before.accounts.filter(account => accounts.has(account.id));
  const remainingCheckpoints = new Set(after.accounts.flatMap(account => account.balanceCheckpoints.map(checkpoint => checkpoint.id)));
  const removedCheckpoints = checkpoints.filter(item => !remainingCheckpoints.has(item.checkpoint.id)).length;
  return `<p><strong>${removed.length} ${removed.length === 1 ? "transaction" : "transactions"} to delete</strong> ·
    ${removedCheckpoints} ${removedCheckpoints === 1 ? "checkpoint" : "checkpoints"} to remove ·
    ${checkpoints.length - removedCheckpoints} to retain as manual</p>
    ${removed.length ? `<details class="format-help"><summary>View transactions to delete</summary>
      <ul class="statement-removal-entries">${removed.map(tx =>
        `<li>${formatDate(tx.date)} · ${escapeHtml(maskNarratedAccountNumbers(tx.description))} · ${formatMoney(tx.amount)}</li>`).join("")}</ul>
    </details>` : ""}
    ${affected.length ? `<p><strong>Projected current balances</strong></p>
      <ul>${affected.map(account => `<li>${escapeHtml(account.name)} ·
        ${formatAccountBalance(accountBalance(account.id, before))} → ${formatAccountBalance(accountBalance(account.id, after))}</li>`).join("")}</ul>` : ""}`;
}

function setVaultOperationBusy(busy) {
  vaultOperationDepth = Math.max(0, vaultOperationDepth + (busy ? 1 : -1));
  const shell = document.querySelector(".shell");
  if (shell) { shell.inert = vaultOperationDepth > 0 || !window.ManimanSecureStorage?.isUnlocked(); shell.setAttribute("aria-busy", String(vaultOperationDepth > 0)); }
}

async function commitPendingStatementImport() {
  if (vaultOperationDepth > 0) return;
  const pending = pendingStatementImport;
  if (!pending || !window.ManimanSecureStorage?.isUnlocked()) return showToast("Unlock the encrypted vault before importing statements.");
  const plan = buildStatementImportPlan(pending.document, state, pending);
  if (!plan.valid) { pending.error = plan.errors.slice(0, 8).join(" "); render(); return; }
  if (plan.noChanges) { clearStatementImport(); statementTab = "history"; render(); showToast("Every source row was already imported. The ledger is unchanged."); return; }
  const button = document.querySelector("#statementCommitBtn");
  if (button) button.disabled = true;
  setVaultOperationBusy(true);
  try {
    applyReviewedStatementGameProgress(plan, pending);
    await window.ManimanSecureStorage.save(plan.nextState);
    if (pendingStatementImport !== pending || !window.ManimanSecureStorage.isUnlocked()) return;
    summarizeGameAwards(state, plan.nextState);
    state = plan.nextState;
    clearStatementImport();
    statementTab = "history";
    render();
    document.querySelector('[data-statement-tab="history"]')?.focus({ preventScroll: true });
    syncEncryptedState();
    showToast(plan.statementDetailsOnly ? "Statement details updated." :
      `${plan.batch.createdTransactionIds.length} transactions saved. ${plan.batch.linkedCount} existing transactions linked. ${plan.batch.skippedCount} source rows already present.`);
  } catch (error) {
    if (pendingStatementImport === pending) { pending.error = "Encrypted save failed. The current ledger is unchanged; retry after checking vault storage."; render(); }
  } finally { setVaultOperationBusy(false); }
}

function applyReviewedStatementGameProgress(plan, pending) {
  const next = plan.nextState;
  if (!next.game?.enabled) return;
  const newIds = new Set(plan.batch.createdTransactionIds);
  const observations = new Set(plan.batch.observationIds);
  const reviewed = new Set();
  const tagged = new Set();
  const events = [];
  const live = new Map(next.transactions.map(tx => [tx.id, tx]));
  if (newIds.size) events.push({ kind: "import" });
  for (const observation of next.statementObservations) {
    if (!observations.has(observation.id)) continue;
    const tx = live.get(observation.transactionId);
    if (!tx) continue;
    reviewed.add(tx.id);
    if (tx.tags?.length) tagged.add(tx.id);
    if (!newIds.has(tx.id) && tx.type !== "transfer") events.push({ kind: "reconcile", type: "overlap", id: observation.id });
  }
  const transferObservations = new Map();
  for (const observation of next.statementObservations) {
    if (!reviewed.has(observation.transactionId) || live.get(observation.transactionId)?.type !== "transfer") continue;
    if (!transferObservations.has(observation.transactionId)) transferObservations.set(observation.transactionId, []);
    transferObservations.get(observation.transactionId).push(observation);
  }
  for (const [id, matched] of transferObservations) {
    const tx = live.get(id);
    const debit = matched.find(item => item.accountId === tx.accountId && item.data.direction === "debit");
    const credit = matched.find(item => item.accountId === tx.toAccountId && item.data.direction === "credit");
    if (!debit || !credit) continue;
    const identity = transferPairKey([debit.id, credit.id]);
    events.push({ kind: "reconcile", type: "transfer", id: identity });
    if (isCreditAccount(next.accounts.find(account => account.id === tx.toAccountId)) &&
        !isCreditAccount(next.accounts.find(account => account.id === tx.accountId))) {
      events.push({ kind: "reconcile", type: "repayment", id: identity });
    }
  }
  for (const coverage of plan.batch.statements) {
    const source = pending.document.statements.find(section => section.statementId === coverage.statementId);
    if (!source) continue;
    const identity = [coverage.accountId, coverage.period.start, coverage.period.end].join(":");
    if (isCreditStatement(source)) {
      if (window.ManimanStatement.verifiedCardClosing(source)) events.push({ kind: "reconcile", type: "card", id: identity });
      continue;
    }
    const balances = source.balances;
    if (source.extraction?.status !== "complete" || source.extraction.excludedRows?.length ||
        !Number.isSafeInteger(balances?.opening?.amountMinor) || !Number.isSafeInteger(balances?.closing?.amountMinor) ||
        balances.opening.position !== "start" || balances.closing.position !== "end" ||
        balances.opening.date !== coverage.period.start || balances.closing.date !== coverage.period.end ||
        !["positive_asset_balance", "signed_balance"].includes(balances.signConvention)) continue;
    const movement = source.transactions.reduce((total, row) => total + BigInt(row.amountMinor) * (row.direction === "credit" ? 1n : -1n), 0n);
    if (BigInt(balances.opening.amountMinor) + movement === BigInt(balances.closing.amountMinor)) {
      events.push({ kind: "reconcile", type: "statement", id: identity });
    }
  }
  gameActivity(next, { recorded: [...newIds], reviewed: [...reviewed], tagged: [...tagged], events });
}

async function importTransactionText(text, fileName = "", options = {}) {
  if (vaultOperationDepth > 0) return showToast("Wait for the current vault operation to finish before importing another file.");
  if (text.length > 20 * 1024 * 1024) return showToast("Import content must be 20 MB or smaller.");
  try {
    const value = JSON.parse(text);
    if (isStatementEnvelope(value)) { stageStatementImport(value, options); return; }
    if (value && typeof value === "object" && !Array.isArray(value) && Array.isArray(value.accounts)) return showToast("This is an app backup. Use Settings → Import backup instead of transaction upload.");
  } catch (error) {
    // Plain text and CSV are handled by the existing transaction parser below.
  }
  const result = parseTransactionUpload(text, fileName, options);
  const { unique, skipped } = uniqueTransactions(result.transactions);
  const importBatchId = result.checkpoint && unique.length ? uid("import") : "";
  if (importBatchId) {
    unique.forEach((tx) => {
      tx.importBatchId = importBatchId;
    });
    result.checkpoint.importBatchId = importBatchId;
  }
  const next = { ...state, accounts: state.accounts.map(account => ({ ...account, balanceCheckpoints: [...(account.balanceCheckpoints || [])] })) };
  const checkpointAdded = result.checkpoint && options.createCheckpoint !== false
    ? addBalanceCheckpoint(result.checkpoint.accountId, result.checkpoint, next)
    : false;

  if (!unique.length && !checkpointAdded) {
    showToast("No valid entries found.");
    return;
  }

  if (unique.length) {
    if (!await addTransactions(unique, { imported: true, ledger: next })) return;
  } else if (!await saveLedgerUpdate(next, () => {}, () => showToast("The balance checkpoint could not be saved."))) return;
  const parts = [];
  if (unique.length) parts.push(`${unique.length} entr${unique.length === 1 ? "y" : "ies"} imported`);
  if (skipped) parts.push(`${skipped} duplicate${skipped === 1 ? "" : "s"} skipped`);
  if (checkpointAdded) parts.push("balance checkpoint saved");
  showToast(`${parts.join(", ")}.`);
  render();
}

function parseTransactionUpload(text, fileName = "", options = {}) {
  const trimmed = text.trim();
  if (!trimmed) return { transactions: [], checkpoint: null };
  const assignmentRules = activeAssignmentRules(state);

  if (fileName.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed.transactions) ? parsed.transactions : [];
      return importResultFromRows(rows, { ...options, preferDayFirst: false, assignmentRules });
    } catch (error) {
      return { transactions: [], checkpoint: null };
    }
  }

  const firstLine = trimmed.split(/\r?\n/)[0] || "";
  if (firstLine.includes(",") && looksLikeCsvHeader(firstLine)) {
    return importResultFromRows(parseCsvRows(trimmed), { ...options, preferDayFirst: true, fileName, assignmentRules });
  }

  return { transactions: parseQuickEntries(trimmed, options).map(tx => applyImportedAssignments(tx, assignmentRules)), checkpoint: null };
}

function applyImportedAssignments(tx, rules, hasExplicitCategory = false) {
  if (!rules.length) return tx;
  const assignment = transactionAssignments(tx, rules);
  const category = hasExplicitCategory ? tx.category : assignment.category?.name || tx.category;
  return { ...tx, category, tags: [...new Set([...tx.tags, ...assignment.tags.map(tag => tag.name)])] };
}

function importResultFromRows(rows, options = {}) {
  const transactions = rows.map((row) => transactionFromObject(row, options)).filter(Boolean);
  return {
    transactions,
    checkpoint: statementCheckpointFromRows(rows, options)
  };
}

function looksLikeCsvHeader(line) {
  const headers = parseCsvLine(line).map((header) => comparableFieldName(header));
  const amountHeaders = new Set([
    ...STATEMENT_FIELD_ALIASES.amount,
    ...STATEMENT_FIELD_ALIASES.debit,
    ...STATEMENT_FIELD_ALIASES.credit
  ].map(comparableFieldName));
  const detailHeaders = new Set([
    ...STATEMENT_FIELD_ALIASES.date,
    ...STATEMENT_FIELD_ALIASES.description
  ].map(comparableFieldName));
  return headers.some((header) => amountHeaders.has(header))
    && headers.some((header) => detailHeaders.has(header));
}

function parseCsvRows(text) {
  const rows = text.split(/\r?\n/).filter(Boolean).map(parseCsvLine);
  const headers = rows.shift().map((header) => normalizeFieldName(header));
  return rows.map((row) => {
    const object = {};
    headers.forEach((header, index) => {
      object[header] = row[index] || "";
    });
    return object;
  });
}

function parseCsvLine(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];
    if (char === "\"" && quoted && next === "\"") {
      cell += "\"";
      index += 1;
    } else if (char === "\"") {
      quoted = !quoted;
    } else if (char === "," && !quoted) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells;
}

function valueFromRow(row, aliases) {
  if (!row) return "";
  const wanted = new Set(aliases.map(comparableFieldName));
  const key = Object.keys(row).find((item) => wanted.has(comparableFieldName(item)));
  return key ? row[key] : "";
}

function numberFromRow(row, aliases) {
  const value = valueFromRow(row, aliases);
  return parseMoneyValue(value);
}

function parseMoneyValue(value) {
  const raw = String(value ?? "").trim();
  if (!raw || raw === "-") return null;
  const negative = /^\s*-/.test(raw) || /\(.+\)/.test(raw) || /\bdr\b/i.test(raw);
  const cleaned = raw.replace(/,/g, "").replace(/[^\d.-]/g, "").replace(/(?!^)-/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return null;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return null;
  return negative && parsed > 0 ? -parsed : parsed;
}

function transactionFromObject(row, options = {}) {
  const explicitType = String(valueFromRow(row, STATEMENT_FIELD_ALIASES.type) || "").toLowerCase();
  const debit = Math.abs(numberFromRow(row, STATEMENT_FIELD_ALIASES.debit) || 0);
  const credit = Math.abs(numberFromRow(row, STATEMENT_FIELD_ALIASES.credit) || 0);
  const rawAmount = numberFromRow(row, STATEMENT_FIELD_ALIASES.amount);
  const amount = debit || credit || Math.abs(rawAmount || 0);
  if (!amount) return null;

  const description = String(valueFromRow(row, STATEMENT_FIELD_ALIASES.description) || "Transaction").trim();
  const toAccount = findAccountByNameOrId(valueFromRow(row, STATEMENT_FIELD_ALIASES.toAccount) || "");
  const isCredit = credit > 0 || /\b(income|credit|cr|deposit|received|receipt)\b/.test(explicitType);
  const isDebit = debit > 0 || /\b(expense|debit|dr|withdrawal|paid|payment)\b/.test(explicitType);
  const type = explicitType === "transfer" || toAccount ? "transfer" : isCredit || (!isDebit && Number(rawAmount) > 0) ? "income" : "expense";
  const account = findAccountByNameOrId(valueFromRow(row, STATEMENT_FIELD_ALIASES.account) || "")
    || findAccount(options.defaultAccountId)
    || detectAccount(description)
    || state.accounts[0];
  const explicitCategory = valueFromRow(row, STATEMENT_FIELD_ALIASES.category);
  const category = type === "transfer" ? "Transfer" : explicitCategory || detectCategory(description, type);
  const explicitTags = normalizeTagInput(valueFromRow(row, STATEMENT_FIELD_ALIASES.tags) || "");
  const tags = explicitTags.length ? explicitTags : detectTags(`${description} ${category}`);
  ensureTags(tags);

  if (type === "transfer" && (!account || !toAccount || account.id === toAccount.id)) return null;

  return applyImportedAssignments({
    id: valueFromRow(row, ["id"]) || uid("tx"),
    type,
    amount,
    description,
    category,
    accountId: account?.id || state.accounts[0]?.id || "",
    toAccountId: type === "transfer" ? toAccount?.id || "" : "",
    date: normalizeDate(valueFromRow(row, STATEMENT_FIELD_ALIASES.date) || todayIso(), { dayFirst: options.preferDayFirst }),
    note: valueFromRow(row, STATEMENT_FIELD_ALIASES.note) || "",
    tags,
    billId: null,
    importBatchId: valueFromRow(row, ["importBatchId", "import_batch_id"]) || ""
  }, options.assignmentRules || [], Boolean(explicitCategory));
}

function statementCheckpointFromRows(rows, options = {}) {
  if (options.createCheckpoint === false) return null;
  const account = findAccount(options.defaultAccountId) || state.accounts[0];
  if (!account || isCreditAccount(account)) return null;

  return rows.reduce((latest, row) => {
    const balance = numberFromRow(row, STATEMENT_FIELD_ALIASES.balance);
    const dateValue = valueFromRow(row, STATEMENT_FIELD_ALIASES.date);
    if (!Number.isFinite(balance) || !dateValue) return latest;
    const date = normalizeDate(dateValue, { dayFirst: options.preferDayFirst });
    if (!date) return latest;
    if (latest && date < latest.date) return latest;
    return {
      id: uid("checkpoint"),
      accountId: account.id,
      date,
      balance,
      position: "end",
      source: "bank_statement",
      note: options.fileName ? `Imported from ${options.fileName}` : "Imported statement balance",
      importBatchId: options.importBatchId || ""
    };
  }, null);
}

function addTransactions(transactions, { tagged = [], reviewed = [], imported = false, ledger = state } = {}) {
  const next = { ...ledger, transactions: [...ledger.transactions, ...transactions], tags: [...ledger.tags] };
  transactions.forEach(tx => ensureTags(tx.tags || [], next));
  gameActivity(next, { recorded: transactions.map(tx => tx.id), tagged, reviewed, events: imported ? [{ kind: "import" }] : [] });
  return saveLedgerUpdate(next, () => {}, () => showToast("The transactions could not be saved. Try again."));
}

function uniqueTransactions(transactions) {
  const seen = new Set(state.transactions.map(transactionFingerprint));
  const unique = [];
  let skipped = 0;

  transactions.forEach((tx) => {
    const fingerprint = transactionFingerprint(tx);
    if (seen.has(fingerprint)) {
      skipped += 1;
      return;
    }
    seen.add(fingerprint);
    unique.push(tx);
  });

  return { unique, skipped };
}

function transactionFingerprint(tx) {
  return [
    tx.date,
    tx.type,
    Number(tx.amount || 0).toFixed(2),
    tx.accountId || "",
    tx.toAccountId || "",
    String(tx.description || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
  ].join("|");
}

function addBalanceCheckpoint(accountId, checkpoint, ledger = state) {
  const account = ledger.accounts.find(item => item.id === accountId);
  const date = normalizeOptionalDate(checkpoint?.date);
  const balance = Number(checkpoint?.balance);
  if (!account || !date || !Number.isFinite(balance)) return false;

  const nextCheckpoint = {
    id: checkpoint.id || uid("checkpoint"),
    date,
    balance,
    position: checkpoint.position === "start" ? "start" : "end",
    source: checkpoint.source === "bank_statement" || checkpoint.source === "account_created" ? checkpoint.source : "manual",
    note: checkpoint.note || "",
    importBatchId: checkpoint.importBatchId || ""
  };
  const exists = (account.balanceCheckpoints || []).some((item) => (
    item.date === nextCheckpoint.date
    && item.position === nextCheckpoint.position
    && item.source === nextCheckpoint.source
    && Number(item.balance) === nextCheckpoint.balance
  ));
  if (exists) return false;

  account.balanceCheckpoints = normalizeBalanceCheckpoints([...(account.balanceCheckpoints || []), nextCheckpoint]);
  return true;
}

function removeBalanceCheckpoint(accountId, checkpointId) {
  const account = findAccount(accountId);
  if (!account?.balanceCheckpoints?.length || !checkpointId) return false;
  const before = account.balanceCheckpoints.length;
  account.balanceCheckpoints = account.balanceCheckpoints.filter((checkpoint) => checkpoint.id !== checkpointId);
  return account.balanceCheckpoints.length !== before;
}

function removeBalanceCheckpoints(predicate) {
  let removed = 0;
  state.accounts.forEach((account) => {
    const checkpoints = account.balanceCheckpoints || [];
    const kept = checkpoints.filter((checkpoint) => {
      if (!predicate(checkpoint, account)) return true;
      removed += 1;
      return false;
    });
    account.balanceCheckpoints = kept;
  });
  return removed;
}

function extractAmount(text) {
  const withoutDates = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ").replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ");
  const matches = withoutDates.match(/-?\d[\d,]*(?:\.\d+)?/g) || [];
  if (!matches.length) return 0;
  return Math.abs(matches
    .map((match) => Number(match.replace(/,/g, "")))
    .filter((number) => Number.isFinite(number))
    .sort((a, b) => Math.abs(b) - Math.abs(a))[0] || 0);
}

function hasNumber(text) {
  return /-?\d[\d,]*(?:\.\d+)?/.test(text);
}

function detectType(text) {
  const lower = text.toLowerCase();
  if (/\btransfer\b/.test(lower) || /\bto\b/.test(lower) && detectTransferAccounts(text)) return "transfer";
  const incomeWords = ["salary", "income", "received", "refund", "reimburse", "paid me", "bonus", "freelance", "invoice", "interest", "dividend"];
  return incomeWords.some((word) => lower.includes(word)) ? "income" : "expense";
}

function detectCategory(text, type) {
  const lower = text.toLowerCase();
  const match = transactionCategories(type).find((category) => category.keywords.some((keyword) => lower.includes(keyword.toLowerCase())));
  return match?.name || defaultCategory(type);
}

function detectAccount(text) {
  const lower = text.toLowerCase();
  return [...state.accounts]
    .sort((a, b) => b.name.length - a.name.length)
    .find((account) => lower.includes(account.name.toLowerCase()));
}

function detectTransferAccounts(text) {
  const lower = text.toLowerCase();
  const parts = lower.split(/\bto\b/);
  if (parts.length < 2) return null;
  const from = state.accounts.find((account) => parts[0].includes(account.name.toLowerCase())) || detectAccount(text);
  const to = state.accounts.find((account) => parts.slice(1).join(" to ").includes(account.name.toLowerCase()));
  if (!from || !to) return null;
  return { from, to };
}

function detectTags(text) {
  const lower = String(text || "").toLowerCase();
  return state.tags
    .filter((tag) => !tag.manualOnly && (tag.keywords.some((keyword) => lower.includes(keyword.toLowerCase())) || lower.includes(tag.name.toLowerCase())))
    .map((tag) => tag.name)
    .slice(0, 5);
}

function detectDate(text) {
  const lower = text.toLowerCase();
  const today = new Date();
  if (lower.includes("yesterday")) return shiftDate(today, -1);
  if (lower.includes("tomorrow")) return shiftDate(today, 1);

  const isoMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (isoMatch) return isoMatch[0];

  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const month = Number(slashMatch[1]);
    const day = Number(slashMatch[2]);
    const year = slashMatch[3] ? normalizeYear(Number(slashMatch[3])) : today.getFullYear();
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${pad(month)}-${pad(day)}`;
    }
  }

  return todayIso();
}

function cleanDescription(text, amount, account, category) {
  let output = text;
  output = output.replace(/\b\d{4}-\d{2}-\d{2}\b/g, " ");
  output = output.replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, " ");
  output = output.replace(/\b-?\d[\d,]*(?:\.\d+)?\b/g, " ");
  output = output.replace(/\b(usd|inr|eur|gbp|aud|cad|sgd|dollar|dollars|bucks|rupees|rs|today|yesterday|tomorrow|from|using|with|on|at|to|transfer)\b/gi, " ");
  state.accounts.forEach((item) => {
    output = output.replace(new RegExp(escapeRegExp(item.name), "gi"), " ");
  });
  if (account) output = output.replace(new RegExp(escapeRegExp(account.name), "gi"), " ");
  output = output.replace(/\s+/g, " ").trim();
  return titleCase(output || category);
}

function confirmDestructiveAction(action, consequence) {
  return window.confirm(`Warning · ${action}\n\n${consequence}`);
}

function deleteTransaction(id) {
  const removed = state.transactions.find((tx) => tx.id === id);
  if (!removed) return;
  const captured = state.savedReports?.some(report => report.versions.some(version => version.rows.some(row => row.id === id)));
  const warning = captured ? "This entry will be removed from the live ledger and its totals. Saved report versions retain their captured figures." :
    "This entry will be removed from the ledger and its totals.";
  if (!confirmDestructiveAction("Delete transaction?", warning)) return;
  state.transactions = state.transactions.filter((tx) => tx.id !== id);
  gameActivity(state, { removed: [removed] });
  const removedCheckpoints = cleanupImportCheckpointsAfterDelete(removed);
  saveState();
  showToast(removedCheckpoints ? "Entry and linked checkpoint deleted." : "Entry deleted.");
  render();
}

function cleanupImportCheckpointsAfterDelete(tx) {
  if (!tx?.importBatchId) return 0;
  if (state.transactions.some((item) => item.importBatchId === tx.importBatchId)) return 0;
  return removeBalanceCheckpoints((checkpoint) => checkpoint.importBatchId === tx.importBatchId);
}

async function toggleBillPaid(id) {
  const bill = state.bills.find((item) => item.id === id);
  if (!bill) return;

  const month = state.settings.selectedMonth;
  if (isBillPaid(bill, month)) {
    if (state.transactions.some(tx => tx.billId === bill.id && tx.date.startsWith(month)) &&
        !confirmDestructiveAction("Mark bill unpaid?", "The linked payment entries for this month will be removed.")) return;
    const removed = state.transactions.filter(tx => tx.billId === id && tx.date.startsWith(month));
    const next = { ...state, bills: state.bills.map(item => item.id === id ? { ...item, paidMonths: item.paidMonths.filter(value => value !== month) } : item),
      transactions: state.transactions.filter(tx => !removed.includes(tx)) };
    gameActivity(next, { removed });
    if (!await saveLedgerUpdate(next, () => {}, () => showToast("Bill status could not be saved."))) return;
    showToast("Bill marked unpaid.");
  } else {
    const next = { ...state, bills: state.bills.map(item => item.id === id ? { ...item, paidMonths: [...item.paidMonths, month] } : item) };
    if (!await addTransactions([{
      id: uid("tx"),
      type: "expense",
      amount: bill.amount,
      description: bill.name,
      category: bill.category,
      accountId: bill.accountId,
      toAccountId: "",
      date: billDateForMonth(bill, month),
      note: "Recurring bill",
      tags: detectTags(`${bill.name} ${bill.category}`),
      billId: bill.id
    }], { ledger: next })) return;
    showToast("Bill paid and logged.");
  }

  render();
}

function monthlyTransactions(month) {
  return state.transactions.filter((tx) => tx.date.startsWith(month));
}

function cashflowTransactions(transactions) {
  return transactions.filter((tx) => tx.type !== "transfer");
}

function sortedTransactions(transactions) {
  return [...transactions].sort((a, b) => {
    const dateSort = b.date.localeCompare(a.date);
    if (dateSort !== 0) return dateSort;
    return b.id.localeCompare(a.id);
  });
}

function total(items) {
  return items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
}

function combinedAccountBalance(accounts) {
  if (!accounts.length) return 0;
  const balances = accounts.map(account => accountBalance(account.id));
  return balances.includes(null) ? null : balances.reduce((sum, balance) => sum + balance, 0);
}

function totalBalance() {
  return combinedAccountBalance(state.accounts);
}

function totalAccountsByKind(kind) {
  return combinedAccountBalance(state.accounts.filter(account => findAccountCategory(account.categoryId)?.kind === kind));
}

function accountMovementAmount(tx, accountId) {
  if (tx.type === "transfer") {
    if (tx.accountId === accountId) return -tx.amount;
    if (tx.toAccountId === accountId) return tx.amount;
    return 0;
  }
  if (tx.accountId !== accountId) return 0;
  return tx.type === "income" ? tx.amount : -tx.amount;
}

function creditStatementEvidence(ledger, accountId) {
  const statements = new Map();
  for (const batch of ledger.importBatches || []) {
    for (const section of batch.statements || []) {
      const period = section.originalPeriod || section.period;
      if (section.accountId === accountId && section.account?.kind === "credit_card" &&
          period?.status !== "unknown" && isCalendarDate(period?.start) && isCalendarDate(period?.end) && period.start <= period.end) {
        statements.set(JSON.stringify([batch.id, section.statementId]), period);
      }
    }
  }
  const evidence = new Map();
  for (const observation of ledger.statementObservations || []) {
    if (observation.accountId !== accountId) continue;
    const period = statements.get(JSON.stringify([observation.importBatchId, observation.statementId]));
    const postingDate = observation.data?.postingDate;
    if (!period && !isCalendarDate(postingDate)) continue;
    if (!evidence.has(observation.transactionId)) evidence.set(observation.transactionId, []);
    evidence.get(observation.transactionId).push({ period, postingDate, batchId: observation.importBatchId });
  }
  return evidence;
}

function creditMovementTiming(checkpoint, entries, checkpointSources) {
  let before = false, after = false, included = false;
  for (const entry of entries) {
    if (entry.period?.end === checkpoint.date && checkpoint.position === "end" && checkpointSources.has(entry.batchId)) {
      included = true;
    } else if (entry.period) {
      if (transactionAppliesAfterCheckpoint({ date: entry.period.start }, checkpoint)) after = true;
      else if (!transactionAppliesAfterCheckpoint({ date: entry.period.end }, checkpoint)) before = true;
    }
    if (isCalendarDate(entry.postingDate)) {
      if (transactionAppliesAfterCheckpoint({ date: entry.postingDate }, checkpoint)) after = true;
      else before = true;
    }
  }
  if (after && (before || included)) return "conflict";
  if (before || included) return "before";
  if (after) return "after";
  return "unverified";
}

function creditActivityAfterCheckpoint(account, ledger, checkpoint, evidence) {
  let unverified = 0, conflicts = 0;
  const movements = [];
  const sources = new Set(checkpoint?.statementBatchIds || []);
  if (checkpoint?.importBatchId) sources.add(checkpoint.importBatchId);
  for (const tx of ledger.transactions) {
    const amount = accountMovementAmount(tx, account.id);
    if (!amount) continue;
    if (checkpoint) {
      const timing = creditMovementTiming(checkpoint, evidence.get(tx.id) || [], sources);
      if (timing === "before") continue;
      if (timing === "conflict") {
        conflicts += 1;
        continue;
      }
      if (timing === "unverified") {
        const laterInLedger = transactionAppliesAfterCheckpoint(tx, checkpoint);
        // Flag movements near an unresolved cutoff even when their purchase date
        // would keep them outside the balance. Preserve the manual date fallback.
        if (laterInLedger || evidence.has(tx.id) || tx.date === checkpoint.date) unverified += 1;
        if (!laterInLedger) continue;
      }
    }
    movements.push({ tx, amount });
  }
  return { movements, unverified, conflicts };
}

function creditBalanceDetails(account, ledger, checkpoint = activeBalanceCheckpoint(account)) {
  const evidence = creditStatementEvidence(ledger, account.id);
  const activity = creditActivityAfterCheckpoint(account, ledger, checkpoint, evidence);
  const opening = checkpoint?.balance ?? account.openingBalance;
  const balance = opening === null ? null : activity.movements.reduce((sum, item) => sum + item.amount, Number(opening || 0));
  return { balance, evidence, ...activity };
}

function accountBalance(accountId, ledger = state) {
  const account = ledger.accounts.find(item => item.id === accountId);
  const checkpoint = activeBalanceCheckpoint(account);
  if (!account || (!checkpoint && account.openingBalance === null)) return null;
  if (isCreditAccount(account)) return creditBalanceDetails(account, ledger, checkpoint).balance;
  const opening = checkpoint ? checkpoint.balance : Number(account.openingBalance || 0);
  return ledger.transactions.reduce((sum, tx) =>
    !checkpoint || transactionAppliesAfterCheckpoint(tx, checkpoint) ? sum + accountMovementAmount(tx, accountId) : sum, opening);
}

function activeBalanceCheckpoint(account) {
  return (account?.balanceCheckpoints || []).reduce((latest, checkpoint) =>
    !latest || compareCheckpointsAsc(checkpoint, latest) > 0 ? checkpoint : latest, null);
}

function latestBalanceCheckpoint(accountId) {
  return activeBalanceCheckpoint(findAccount(accountId));
}

function formatAccountBalance(balance) {
  return balance === null ? "Balance unknown" : formatMoney(balance);
}

function formatCreditBalance(balance) {
  if (balance === null) return "Balance unknown";
  if (balance === 0) return "Settled · " + formatMoney(0);
  return formatMoney(Math.abs(balance)) + (balance < 0 ? " owed" : " in credit");
}

function transactionAppliesAfterCheckpoint(tx, checkpoint) {
  return checkpoint.position === "start" ? tx.date >= checkpoint.date : tx.date > checkpoint.date;
}

function categoryTotals(month) {
  const totals = new Map();
  monthlyTransactions(month)
    .filter((tx) => tx.type === "expense")
    .forEach((tx) => {
      totals.set(tx.category, (totals.get(tx.category) || 0) + tx.amount);
    });

  return Array.from(totals.entries())
    .map(([category, amount]) => ({
      category,
      amount,
      color: transactionCategories("expense").find((item) => item.name === category)?.color || "#6b7280"
    }))
    .sort((a, b) => b.amount - a.amount);
}

function monthlyCategorySpend(month, category) {
  return total(monthlyTransactions(month).filter((tx) => tx.type === "expense" && tx.category === category));
}

function monthlyTrend() {
  return monthSequence(state.settings.selectedMonth, 6).map((month) => {
    const txs = cashflowTransactions(monthlyTransactions(month));
    return {
      month,
      label: shortMonthLabel(month),
      income: total(txs.filter((tx) => tx.type === "income")),
      expense: total(txs.filter((tx) => tx.type === "expense"))
    };
  });
}

function averageTrendValue(rows, key) {
  if (!rows.length) return 0;
  return rows.reduce((sum, row) => sum + row[key], 0) / rows.length;
}

function accountCategoryTotals() {
  const assets = new Map(), liabilities = new Map();
  for (const account of state.accounts) {
    const balance = accountBalance(account.id);
    if (!balance) continue;
    const category = findAccountCategory(account.categoryId);
    const group = balance > 0 ? assets : liabilities;
    const name = isCreditAccount(account) ? (balance > 0 ? "Card credit balances" : "Credit card debt") : category?.name || "Other accounts";
    const row = group.get(name) || { name, amount: 0, color: category?.color || "#53647b" };
    row.amount += Math.abs(balance);
    group.set(name, row);
  }
  const shares = group => {
    const rows = [...group.values()];
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    return rows.map(row => ({ ...row, percent: row.amount / total * 100 }));
  };
  return { assets: shares(assets), liabilities: shares(liabilities) };
}

function upcomingBills(month) {
  return [...state.bills].sort((a, b) => billDateForMonth(a, month).localeCompare(billDateForMonth(b, month)));
}

function budgetStatus(spent, limit) {
  if (!limit) return "Unset";
  if (spent > limit) return "Over";
  if (spent / limit > 0.75) return "Watch";
  return "OK";
}

function getInsights(month) {
  const current = cashflowTransactions(monthlyTransactions(month));
  const priorMonth = shiftMonth(month, -1);
  const prior = cashflowTransactions(monthlyTransactions(priorMonth));
  const currentExpense = total(current.filter((tx) => tx.type === "expense"));
  const priorExpense = total(prior.filter((tx) => tx.type === "expense"));
  const currentIncome = total(current.filter((tx) => tx.type === "income"));
  const transfers = monthlyTransactions(month).filter((tx) => tx.type === "transfer");
  const topCategory = categoryTotals(month)[0];
  const overBudget = state.budgets
    .map((budget) => ({ ...budget, spent: monthlyCategorySpend(month, budget.category) }))
    .filter((budget) => budget.limit > 0 && budget.spent > budget.limit)
    .sort((a, b) => (b.spent - b.limit) - (a.spent - a.limit))[0];

  const insights = [];
  if (priorExpense > 0) {
    const delta = currentExpense - priorExpense;
    insights.push({
      title: delta <= 0 ? "Spending is down" : "Spending is up",
      body: `${formatMoney(Math.abs(delta))} ${delta <= 0 ? "less" : "more"} than ${monthLabel(priorMonth)}.`
    });
  }
  if (topCategory) {
    insights.push({
      title: `${topCategory.category} leads spending`,
      body: `${formatMoney(topCategory.amount)} logged this month.`
    });
  }
  if (overBudget) {
    insights.push({
      title: `${overBudget.category} is over budget`,
      body: `${formatMoney(overBudget.spent - overBudget.limit)} above the monthly limit.`
    });
  }
  if (transfers.length) {
    insights.push({
      title: "Transfers are neutral",
      body: `${formatMoney(total(transfers))} moved between accounts without changing cashflow.`
    });
  }
  if (!insights.length) {
    insights.push({
      title: currentIncome > currentExpense ? "Month is positive" : "Month is quiet",
      body: currentIncome > currentExpense ? `${formatMoney(currentIncome - currentExpense)} left after spending.` : "Add entries to unlock richer trend insights."
    });
  }
  return insights.slice(0, 4);
}

function transactionCategories(type) {
  return state.transactionCategories.filter((category) => category.type === type);
}

function findAccount(accountId) {
  return state.accounts.find((account) => account.id === accountId);
}

function findAccountByName(name) {
  const value = String(name || "").trim().toLowerCase();
  if (!value) return null;
  return state.accounts.find((account) => account.name.toLowerCase() === value)
    || state.accounts.find((account) => account.name.toLowerCase().includes(value) || value.includes(account.name.toLowerCase()));
}

function findAccountByNameOrId(value) {
  const text = String(value || "").trim();
  if (!text) return null;
  return findAccount(text) || findAccountByName(text);
}

function findAccountCategory(categoryId, categories = state.accountCategories) {
  return categories.find((category) => category.id === categoryId);
}

function inferAccountCategoryId(text, categories) {
  const lower = String(text || "").toLowerCase();
  const match = categories.find((category) => lower.includes(category.name.toLowerCase()));
  if (match) return match.id;
  const id = lower.includes("card") ? "acctcat_credit" : lower.includes("cash") ? "acctcat_cash" :
    lower.includes("wallet") ? "acctcat_wallet" : "acctcat_savings";
  return categories.find(category => category.id === id)?.id;
}

function transactionCategoryName(id, categories = state?.transactionCategories) {
  return categories?.find(category => category.id === id)?.name || DEFAULT_TRANSACTION_CATEGORIES.find(category => category.id === id)?.name;
}

function unassignedCategory(type, categories) {
  return transactionCategoryName(type === "income" ? "cat_other_income" : "cat_other_expense", categories);
}

function defaultCategory(type, categories) {
  if (type === "transfer") return "Transfer";
  return type === "income" ? transactionCategoryName("cat_salary", categories) : unassignedCategory(type, categories);
}

function isBillPaid(bill, month) {
  return bill.paidMonths.includes(month);
}

function billDateForMonth(bill, month) {
  const [year, monthIndex] = month.split("-").map(Number);
  const lastDay = new Date(year, monthIndex, 0).getDate();
  return `${month}-${pad(Math.min(bill.dueDay, lastDay))}`;
}

function registerServiceWorker() {
  if (!("serviceWorker" in navigator) || location.protocol === "file:") return;
  navigator.serviceWorker.register("sw.js").catch((error) => {
    console.warn("Service worker registration failed", error);
  });
}

async function exportData() {
  if (!window.ManimanSecureStorage?.isUnlocked()) return showToast("Unlock the vault before exporting its backup.");
  const owner = captureVaultContext();
  try {
    await window.ManimanSecureStorage.flush();
    if (!vaultContextMatches(owner)) return;
    window.ManimanVaultAccess.downloadEnvelope(window.ManimanSecureStorage.getEnvelope());
    showToast("Encrypted vault backup ready. Keep your passphrase or recovery key separately.");
  } catch (_) { showToast("Encrypted export failed. Retry without closing this tab."); }
}

function importData(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  if (!window.ManimanSecureStorage?.isUnlocked()) {
    event.target.value = "";
    return showToast("Unlock the vault before importing a file.");
  }
  const owner = captureVaultContext();
  if (file.size > 20 * 1024 * 1024) {
    showToast("Import files must be 20 MB or smaller.");
    event.target.value = "";
    return;
  }

  const reader = new FileReader();
  reader.onload = async () => {
    let operationStarted = false;
    try {
      if (!vaultContextMatches(owner)) return;
      if (vaultOperationDepth > 0) return showToast("Wait for the current vault operation to finish before importing another file.");
      const parsed = JSON.parse(String(reader.result));
      if (window.ManimanVault?.isEnvelope(parsed)) {
        showToast("To recover an encrypted backup, use Restore on an empty vault's unlock screen. The current vault is unchanged.");
        return;
      }
      if (isStatementEnvelope(parsed)) {
        stageStatementImport(parsed, { createCheckpoint: true });
        return;
      }
      const next = prepareBackupState(parsed);
      if (!confirmDestructiveAction("Replace vault data?", `The selected legacy backup contains ${parsed.transactions.length} transactions. Export the current vault first if you want to keep it.`)) return;
      setVaultOperationBusy(true);
      operationStarted = true;
      await window.ManimanSecureStorage.save(next);
      if (!vaultContextMatches(owner)) return;
      state = next;
      activeView = state.settings.lastView || "dashboard";
      selectedActivityAccountId = state.accounts[0]?.id || "";
      syncEncryptedState();
      showToast("Legacy backup copied into encrypted storage.");
      render();
    } catch (error) {
      if (vaultContextMatches(owner)) showToast("Import rejected before replacement. Choose a supported single-currency Maniman backup with valid metadata.");
    } finally {
      event.target.value = "";
      if (operationStarted) setVaultOperationBusy(false);
    }
  };
  reader.readAsText(file);
}

function ensureTags(tags, ledger = state) {
  normalizeTagInput(tags).forEach((name) => {
    if (!ledger.tags.some((tag) => tag.name === name)) {
      ledger.tags.push({ id: uid("tag"), name, color: "#6b7280", keywords: [name] });
    }
  });
}

function normalizeTagInput(value) {
  if (Array.isArray(value)) return value.map(cleanTagName).filter(Boolean);
  return String(value || "")
    .split(/[,#]/)
    .map(cleanTagName)
    .filter(Boolean);
}

function cleanTagName(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-_]/g, "");
}

function normalizeKeywordInput(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  return String(value || "").split(",").map((item) => item.trim().toLowerCase()).filter(Boolean);
}

function normalizeFieldName(value) {
  return String(value || "").trim().replace(/\s+/g, "").replace(/[-_](.)/g, (_, char) => char.toUpperCase());
}

function comparableFieldName(value) {
  return normalizeFieldName(value).toLowerCase();
}

function normalizeDate(value, options = {}) {
  const text = String(value || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;

  const numericMatch = text.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (numericMatch) {
    const first = Number(numericMatch[1]);
    const second = Number(numericMatch[2]);
    const year = normalizeYear(Number(numericMatch[3]));
    const dayFirst = options.dayFirst || first > 12;
    const day = dayFirst ? first : second;
    const month = dayFirst ? second : first;
    if (isValidDateParts(year, month, day)) return `${year}-${pad(month)}-${pad(day)}`;
  }

  const parsed = Date.parse(text.replace(/\b(\d{1,2})(st|nd|rd|th)\b/gi, "$1"));
  if (Number.isFinite(parsed)) {
    const date = new Date(parsed);
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  return detectDate(text);
}

function normalizeOptionalDate(value) {
  const text = String(value || "").trim();
  return text ? normalizeDate(text, { dayFirst: true }) : "";
}

function isValidDateParts(year, month, day) {
  if (year < 1900 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function compareCheckpointsAsc(a, b) {
  const dateSort = a.date.localeCompare(b.date);
  if (dateSort !== 0) return dateSort;
  return checkpointPositionRank(a) - checkpointPositionRank(b);
}

function compareCheckpointsDesc(a, b) {
  return compareCheckpointsAsc(b, a);
}

function checkpointPositionRank(checkpoint) {
  return checkpoint.position === "end" ? 2 : 1;
}

function checkpointLabel(checkpoint) {
  const prefix = checkpoint.position === "start" ? "Trusted from" : "Trusted after";
  return `${prefix} ${formatDate(checkpoint.date)}: ${formatMoney(checkpoint.balance)}`;
}

function summarizeGameAwards(previous, next) {
  if (!next?.game?.enabled || next.game.awards === previous?.game?.awards) return;
  const earned = Object.keys(next.game.awards || {}).filter(id => !Object.hasOwn(previous?.game?.awards || {}, id));
  if (!earned.length) return;
  const badge = earned.length === 1 && gameEngine?.badges.get(earned[0].split("@")[0]);
  gameRewardNotice = badge ? `${badge.title} unlocked.` : `${earned.length} ${earned.length === 1 ? "badge" : "badges"} unlocked.`;
}

function showToast(message) {
  const reward = gameRewardNotice;
  gameRewardNotice = "";
  dom.toast.textContent = reward ? `${message} ${reward}` : message;
  dom.toast.hidden = false;
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => {
    dom.toast.hidden = true;
  }, reward ? 4800 : 2600);
}

function emptyState(message) {
  return `<div class="empty">${escapeHtml(message)}</div>`;
}

function formatMoney(value) {
  return new Intl.NumberFormat(state.settings.currency === "INR" ? "en-IN" : undefined, {
    style: "currency",
    currency: state.settings.currency,
    maximumFractionDigits: 2
  }).format(Number(value || 0));
}

function formatDate(iso) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" })
    .format(new Date(`${iso}T00:00:00`));
}

function monthLabel(month) {
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" })
    .format(new Date(`${month}-01T00:00:00`));
}

function shortMonthLabel(month) {
  return new Intl.DateTimeFormat(undefined, { month: "short" })
    .format(new Date(`${month}-01T00:00:00`));
}

function monthSequence(endMonth, count) {
  return Array.from({ length: count }, (_, index) => shiftMonth(endMonth, index - count + 1));
}

function shiftMonth(month, delta) {
  const [year, monthIndex] = month.split("-").map(Number);
  const date = new Date(year, monthIndex - 1 + delta, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function getCurrentMonth() {
  return todayIso().slice(0, 7);
}

function todayIso() {
  const date = new Date();
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDate(date, delta) {
  const next = new Date(date);
  next.setDate(next.getDate() + delta);
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

function normalizeYear(year) {
  return year < 100 ? 2000 + year : year;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function uid(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function titleCase(value) {
  return value.replace(/\w\S*/g, (word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#039;"
  }[char]));
}
