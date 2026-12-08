(function (root) {
  "use strict";

  let gameSelection = { familyKey: "record", scope: "", showAll: false };
  let gameRefreshAt = 0;

  function gameChoices(ledger, game, context, work) {
    const workDone = game.week?.key === context.week ? game.week.activity : {};
    const hasCapture = ledger.accounts.length > 0;
    const canReview = work.review.length > 0 || workDone.review > 0;
    const hasPlan = ledger.budgets.some(item => item.limit > 0) || ledger.goals.length > 0;
    const hasTransfer = ledger.transactions.some(tx => tx.type === "transfer") || workDone.transfer > 0;
    const task = (name, target = 1) => ({ task: name, target });
    const reviewCount = Math.max(1, Math.min(10, work.review.length + (workDone.review || 0)));
    const weekly = {
      capture: [...(hasCapture ? [task("dates", 3), task("import")] : []), ...(work.accounts.length || workDone.balance ? [task("balance")] : [])],
      review: [...(canReview ? [task("review", reviewCount)] : []), ...(hasTransfer ? [task("transfer")] : []), ...(workDone.overlap ? [task("overlap")] : [])],
      plan: [...(ledger.budgets.some(item => item.limit > 0) ? [task("budget")] : []), ...(ledger.goals.length ? [task("goal")] : [])]
    };
    const daily = [...(hasCapture ? [task("dates")] : []), ...(work.review.length ? [task("review", Math.min(3, work.review.length))] : []),
      ...(hasTransfer ? [task("transfer")] : []), ...(work.accounts.length ? [task("balance")] : []),
      ...(hasPlan ? weekly.plan : [])];
    return { weekly, daily };
  }

  function gameWorkbench(context) {
    const previousMonth = monthSequence(context.month, 2)[0];
    const [year, month] = context.month.split("-").map(Number);
    const nextMonth = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 7);
    const budgets = transactionCategories("expense").filter(category => state.budgets.some(budget => budget.category === category.name && budget.limit > 0));
    const targets = [];
    for (const category of transactionCategories("expense")) {
      const ending = "@" + encodeURIComponent(category.id);
      for (const [target, limit] of Object.entries(state.game.targets)) {
        if (!target.endsWith(ending)) continue;
        const period = target.slice(0, 7);
        if (period >= context.month || Object.hasOwn(state.game.outcomes, window.ManimanGameProgress.key("budget-close", target))) continue;
        targets.push({ id: target, name: category.name + " · " + monthLabel(period) + " · " + formatMoney(limit) });
      }
    }
    const review = [];
    for (const transaction of state.transactions) {
      if (!(transaction.gameCredit & 2)) review.push(transaction);
      if (review.length === 10) break;
    }
    return {
      day: context.day, previousMonth, nextMonth, budgets, targets,
      accounts: state.accounts,
      closable: state.accounts.filter(account => (account.balanceCheckpoints || []).length || state.game.balanceChecks?.[account.id]),
      review
    };
  }

  function mountGameWorkspace(slot) {
    const context = gameEngine.dateContext(state.game);
    const game = state.game;
    if (gameRefreshAt < Date.now() && !vaultOperationDepth && (game.pending?.length || game.weekly?.week < context.week)) {
      gameRefreshAt = Date.now() + 1000;
      const next = { ...state, game: gameEngine.update(game) };
      if (game.pending?.length) { next.game = game; gameActivity(next); }
      void saveLedgerUpdate(next, render, () => showToast("Game Mode progress could not be refreshed."));
    }
    if (activeView !== "game") {
      slot.innerHTML = window.ManimanGameView.activity(game, gameEngine, context, activeView, window.ManimanGameProgress.LABELS);
      slot.querySelectorAll("[data-game-action=open]").forEach(control => control.addEventListener("click", () => openGameMode(control.value)));
      return;
    }
    const tabs = [["earned", "Earned"], ["quests", "Quests"], ["catalogue", "All badges"]];
    const toolbar = `<div class="transaction-tools game-navigation" role="group" aria-label="Game Mode sections">
      ${tabs.map(([value, label]) => `<button class="transaction-tool" type="button" data-game-action="panel" value="${value}" aria-pressed="${gamePanel === value}">${label}</button>`).join("")}
    </div>`;
    const work = gamePanel === "quests" ? gameWorkbench(context) : null;
    const choices = work ? gameChoices(state, game, context, work) : null;
    const family = gameEngine.families.get(gameSelection.familyKey);
    const scopes = family.scope === "account" ? state.accounts : family.scope === "category" ? transactionCategories("expense") : [];
    if (!scopes.some(item => item.id === gameSelection.scope)) gameSelection.scope = scopes[0]?.id || "";
    const names = new Map([...state.accounts, ...state.transactionCategories].map(item => [item.id, item.name]));
    slot.innerHTML = toolbar + (gamePanel === "earned" ? window.ManimanGameView.earned(game, gameEngine, names) :
      gamePanel === "catalogue" ? window.ManimanGameView.rewards(game, gameEngine, { ...gameSelection, scopes }) :
        window.ManimanGameView.quests(game, choices, context, window.ManimanGameProgress.LABELS)
        + `<details class="format-help section-gap-small"><summary>Review and reconcile</summary>${window.ManimanGameView.workbench(work)}</details>`);
    slot.onchange = event => {
      if (event.target.matches("[data-game-family]")) {
        gameSelection = { familyKey: event.target.value, scope: "", showAll: false };
        mountGameMode();
        slot.querySelector("[data-game-family]").focus();
      } else if (event.target.matches("[data-game-scope]")) {
        gameSelection.scope = event.target.value;
        mountGameMode();
        slot.querySelector("[data-game-scope]").focus();
      }
    };
    slot.onclick = event => {
      const control = event.target.closest("[data-game-action]");
      if (!control) return;
      const type = control.dataset.gameAction;
      if (type === "panel") {
        gamePanel = control.value;
        mountGameMode();
        slot.querySelector('[data-game-action="panel"][aria-pressed="true"]')?.focus();
        return;
      }
      if (type === "all") {
        gameSelection.showAll = !gameSelection.showAll;
        mountGameMode();
        slot.querySelector("[data-game-action=all]")?.focus();
        return;
      }
      void saveGameInteraction({ type, id: control.value }, [], control);
    };
    slot.onsubmit = event => { event.preventDefault(); if (work) void submitGameForm(event.target, context, choices, work); };
  }

  async function saveGameInteraction(command, events, control, extra = {}) {
    if (!gameEngine || !state.game?.enabled || vaultOperationDepth) return false;
    const next = { ...state, ...extra };
    if (command?.type === "review-work") gameActivity(next, { reviewed: command.ids });
    else next.game = gameEngine.update(state.game, { command, events });
    if (extra.balanceCheck) {
      const item = extra.balanceCheck;
      const month = item.date.slice(0, 7);
      next.game.balanceChecks = { ...next.game.balanceChecks };
      next.game.balanceChecks[item.accountId] = { ...next.game.balanceChecks[item.accountId], [month]: item.date };
      delete next.balanceCheck;
    }
    const formType = control?.form?.dataset.gameForm;
    const action = control?.dataset.gameAction;
    return saveLedgerUpdate(next, () => {
      render();
      const target = action ? dom.viewRoot.querySelector(`[data-game-action="${action}"]`) :
        formType ? dom.viewRoot.querySelector(`[data-game-form="${formType}"] button`) : null;
      (target || dom.viewRoot.querySelector("[data-game-family]"))?.focus({ preventScroll: true });
      showToast("Progress saved.");
    }, () => showToast("Game Mode progress could not be saved."));
  }

  function gameBalanceAt(account, day) {
    // A manual check compares against a balance the ledger can establish at that date.
    const checkpoints = (account.balanceCheckpoints || []).filter(item => item.date <= day).sort(compareCheckpointsAsc);
    const checkpoint = checkpoints.at(-1);
    if (!checkpoint && (account.openingBalance == null || account.openingBalanceDate && account.openingBalanceDate > day)) return null;
    const seed = checkpoint?.balance ?? Number(account.openingBalance);
    return state.transactions.reduce((total, tx) => {
      if (tx.date > day || (checkpoint && !transactionAppliesAfterCheckpoint(tx, checkpoint))) return total;
      if (!checkpoint && account.openingBalanceDate && tx.date < account.openingBalanceDate) return total;
      return total + accountMovementAmount(tx, account.id);
    }, seed);
  }

  function submitGameForm(form, context, choices, work) {
    if (!state.game?.enabled || gameEngine.dateContext(state.game).day !== context.day) {
      mountGameMode();
      return showToast("A new quest day has started. Review the current options.");
    }
    const values = new FormData(form);
    const control = form.querySelector("[type=submit]");
    const type = form.dataset.gameForm;
    if (type === "daily") {
      const item = choices.daily.find(task => task.task === values.get("daily"));
      if (item) return saveGameInteraction({ type, ...item }, [], control);
    } else if (type === "weekly") {
      const objectives = Object.entries(choices.weekly).map(([lane, items]) => {
        const item = items.find(task => task.task === values.get(lane));
        return item && { ...item, lane };
      });
      if (objectives.every(Boolean)) return saveGameInteraction({ type, objectives }, [], control);
    } else if (type === "review") {
      const ids = values.getAll("review").filter(id => work.review.some(row => row.id === id));
      if (ids.length) return saveGameInteraction({ type: "review-work", ids }, [], control);
      showToast("Select transactions to confirm.");
    } else if (type === "balance") {
      const account = findAccount(values.get("account"));
      const date = String(values.get("date"));
      const amount = Number(values.get("amount"));
      if (!account || !isCalendarDate(date) || date > context.day || !Number.isFinite(amount)) return;
      const balance = gameBalanceAt(account, date);
      const factor = 10 ** window.ManimanStatement.currencyExponent(state.settings.currency);
      if (balance === null || Math.round(balance * factor) !== Math.round(amount * factor)) return showToast("The checked balance does not match the ledger at that date.");
      return saveGameInteraction(null, [{ kind: "reconcile", type: "balance", id: `${account.id}:${date}`, cash: account.categoryId === "acctcat_cash" }], control,
        { balanceCheck: { accountId: account.id, date } });
    } else if (type === "close") {
      const period = String(values.get("period"));
      const scope = String(values.get("scope") || "");
      if (!/^\d{4}-\d{2}$/.test(period) || period >= context.month) return;
      const { end } = calendarMonthBounds(period);
      const accounts = scope ? state.accounts.filter(account => account.id === scope) : state.accounts;
      const verified = accounts.filter(account => state.game.balanceChecks?.[account.id]?.[period] === end ||
        (account.balanceCheckpoints || []).some(checkpoint => checkpoint.date === end && checkpoint.position === "end" && checkpoint.source === "bank_statement"));
      if (!verified.length || scope && verified.length !== accounts.length) return showToast("Verify a month-end balance for the selected account first.");
      const events = verified.map(account => ({ kind: "reconcile", type: "account-close", id: `${account.id}:${period}`, period, scope: account.id }));
      if (!scope) events.push({ kind: "reconcile", type: "ledger-close", id: period, period });
      return saveGameInteraction(null, events, control);
    } else if (type === "target") {
      const category = work.budgets.find(item => item.id === values.get("category"));
      const budget = state.budgets.find(item => item.category === category?.name);
      if (budget) return saveGameInteraction(null, [{ kind: "target", period: work.nextMonth, scope: category.id, limit: budget.limit }], control);
    } else if (type === "budget-close") {
      const target = work.targets.find(item => item.id === values.get("target"));
      if (!target) return;
      const [period, categoryId] = target.id.split("@");
      const scope = decodeURIComponent(categoryId);
      const category = state.transactionCategories.find(item => item.id === scope);
      if (category) return saveGameInteraction(null, [{ kind: "budget-close", period, scope, spent: monthlyCategorySpend(period, category.name) }], control);
    }
  }

  function focusPicker(control, options) {
    if (!control) return;
    const picker = searchablePickers.get(control);
    picker?.sync();
    (picker?.input || control).focus(options);
  }

  root.ManimanGameWorkspace = { mount: mountGameWorkspace };
})(globalThis);
