(function (root) {
  "use strict";
  const html = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const artColor = (value, fallback) => /^#[0-9a-f]{6}$/i.test(value || "") ? value : fallback;

  function artwork(badge, engine) {
    const shape = engine.catalogue.art.shapes[badge.shape];
    const color = artColor(engine.catalogue.colors[badge.theme], "#254fb3");
    const finish = engine.catalogue.finishes.find(item => item.id === badge.finish);
    const rim = artColor(finish?.rim, "#cbd5e1");
    const glyph = engine.catalogue.art.glyphs[badge.glyph];
    const markInFlame = ["flame-number", "double-flame"].includes(badge.glyph);
    const mark = markInFlame ? badge.mark.replace(/W$/, "") : badge.mark;
    const inner = ["platinum", "two-tone", "prismatic"].includes(badge.finish) ? `<path d="${shape}" transform="translate(4 4) scale(.889)" fill="none" stroke="#fff" stroke-opacity=".65"/>` : "";
    return `<svg class="game-medal" viewBox="0 0 72 72" aria-hidden="true" focusable="false">
      <path d="${shape}" fill="${color}" stroke="${rim}" stroke-width="3"/>${inner}
      <path d="${glyph}" transform="translate(20 ${badge.mark && !markInFlame ? 13 : 20})" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      ${badge.family.startsWith("active-") ? '<path d="M49 13h12v11H49zM49 16h12" fill="none" stroke="#fff" stroke-width="1.5"/>' : ""}
      ${mark ? `<text x="36" y="${markInFlame ? 45 : 58}" fill="#fff" text-anchor="middle" font-size="11" font-weight="700">${html(mark)}</text>` : ""}
    </svg>`;
  }

  const button = (action, label, value = "", secondary = false) => `<button class="button${secondary ? " ghost" : ""}" type="button" data-game-action="${action}" value="${html(value)}">${html(label)}</button>`;
  const objective = (item, activity, labels) => {
    const n = Math.min(activity[item.task] || 0, item.target);
    return `<li><span>${html(labels[item.task])}</span><strong>${n} / ${item.target}</strong></li>`;
  };

  function questSelect(options, labels, name, title) {
    return `<label class="field"><span class="field-label">${title}</span><select class="control" name="${name}" required>
      ${options.map(item => `<option value="${item.task}">${html(labels[item.task])} · ${item.target}</option>`).join("")}
    </select></label>`;
  }

  const pageTasks = {
    dashboard: ["dates", "import", "review", "tag", "transfer", "overlap", "balance", "budget", "goal"],
    transactions: ["dates", "review", "tag", "transfer"], imports: ["dates", "import", "review", "overlap"],
    accounts: ["balance", "transfer"], budgets: ["budget"], goals: ["goal"], bills: ["dates"]
  };

  function earnedBadges(game, engine) {
    return Object.entries(game.awards).reverse().sort((a, b) => String(b[1]).localeCompare(String(a[1]))).flatMap(([award, date]) => {
      const [id, scope] = award.split("@");
      const badge = engine.badges.get(id);
      return badge ? [{ ...badge, award, date, scope: scope ? decodeURIComponent(scope) : "" }] : [];
    });
  }

  function activity(game, engine, context, page, labels) {
    const badges = earnedBadges(game, engine);
    const featured = badges.find(badge => badge.award === game.pinned) || badges[0];
    const tasks = pageTasks[page] || [];
    const daily = game.daily?.day === context.day ? game.daily : null;
    const weekly = game.weekly?.week === context.week ? game.weekly.objectives.find(item => tasks.includes(item.task) && !item.complete) : null;
    const showDaily = daily && tasks.includes(daily.task);
    const weeklyProgress = weekly ? Math.min(game.week?.activity[weekly.task] || 0, weekly.target) : 0;
    const dailyProgress = showDaily ? Math.min(game.day?.activity[daily.task] || 0, daily.target) : 0;
    const today = showDaily ? (daily.complete ? "Daily done" : `${labels[daily.task]} · ${dailyProgress}/${daily.target}`)
      : !daily ? "Daily quest" : "";
    return `<aside class="game-activity" aria-label="Game progress">
      <button class="button ghost game-activity-reward" type="button" data-game-action="open" value="earned">
        ${featured ? artwork(featured, engine) : ""}<span>${badges.length ? `${badges.length} ${badges.length === 1 ? "badge" : "badges"}` : "Rewards"}</span>
      </button>
      ${weekly || today ? `<button class="button ghost game-activity-objective" type="button" data-game-action="open" value="quests">
        ${weekly ? `<span>${html(labels[weekly.task])}</span><strong>${weeklyProgress}/${weekly.target}</strong>` : `<span>${html(today)}</span>`}
      </button>` : ""}
      <span class="game-activity-xp">${game.xp.toLocaleString()} XP</span>
    </aside>`;
  }

  function earned(game, engine, names) {
    const badges = earnedBadges(game, engine);
    const level = engine.level(game.xp);
    const high = engine.catalogue.levels[level];
    const low = engine.catalogue.levels[level - 1];
    const frame = engine.catalogue.rewards.find(reward => reward.kind === "frame" && reward.id === game.equippedFrame);
    const featured = badges.find(badge => badge.award === game.pinned) || badges[0];
    const accent = ["accent-blue", "accent-mint"].includes(game.equippedAccent) ? " game-" + game.equippedAccent : "";
    return `<div class="game-earned">
      <section class="game-earned-header${accent}" aria-label="Level and rewards">
        ${frame ? `<svg class="game-profile game-${frame.id}" viewBox="0 0 48 48" role="img" aria-label="${html(frame.title)}"><circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="24" cy="19" r="6" fill="currentColor"/><path d="M12 36a12 12 0 0 1 24 0" fill="currentColor"/></svg>` : featured ? artwork(featured, engine) : ""}
        <div><strong>Level ${level} · ${game.xp.toLocaleString()} XP</strong>
          ${high ? `<progress max="${high - low}" value="${game.xp - low}" aria-label="XP toward Level ${level + 1}"></progress>` : ""}
        </div>
        <span class="chip">${game.shields} ${game.shields === 1 ? "shield" : "shields"}</span>
      </section>
      ${badges.length ? `<div class="game-earned-grid">${badges.map(badge => `<article class="game-earned-badge">
        ${artwork(badge, engine)}
        <h3>${html(badge.title)}</h3>
        ${badge.scope ? `<p class="muted">${html(names.get(badge.scope) || (engine.families.get(badge.family).scope === "account" ? "Previous account" : "Previous category"))}</p>` : ""}
        <details><summary>Details</summary><p>${html(badge.criteria)}</p><p class="muted">Earned ${html(badge.date)}</p>
        ${button("pin", game.pinned === badge.award ? "Unpin badge" : "Pin badge", badge.award, true)}</details>
      </article>`).join("")}</div>` : '<p class="muted">Your earned badges will appear here after your first recorded or reviewed activity.</p>'}
      ${Object.keys(game.rewards).length ? `<details class="format-help"><summary>Profile rewards</summary><div class="game-reward-actions">${engine.catalogue.rewards.filter(reward => Object.hasOwn(game.rewards, reward.id)).map(reward =>
        button("equip", `${[game.equippedFrame, game.equippedAccent].includes(reward.id) ? "Remove" : "Equip"} ${reward.title}`, reward.id, true)).join("")}</div></details>` : ""}
    </div>`;
  }

  function quests(game, options, context, labels) {
    const daily = game.daily?.day === context.day ? game.daily : null;
    const weekly = game.weekly?.week === context.week ? game.weekly : null;
    const dayWork = game.day?.key === context.day ? game.day.activity : {};
    const weekWork = game.week?.key === context.week ? game.week.activity : {};
    return `<div class="game-quest-layout">
      <section class="card" aria-labelledby="gameDailyTitle"><h3 class="card-title" id="gameDailyTitle">Daily quest</h3>
        ${daily ? `<ul class="game-objectives">${objective(daily, dayWork, labels)}</ul><span class="chip${daily.complete ? " green" : ""}">${daily.complete ? "Complete" : "Today"}</span>` :
          options.daily.length ? `<p class="muted">Your first completed action can count today.</p><details class="format-help"><summary>Choose an objective</summary><form class="stack" data-game-form="daily">${questSelect(options.daily, labels, "daily", "Today’s objective")}<button class="button" type="submit">Set objective</button></form></details>` :
            '<p class="muted">Add or review an entry to start.</p>'}
      </section>
      <section class="card" aria-labelledby="gameWeeklyTitle"><h3 class="card-title" id="gameWeeklyTitle">Weekly quest</h3>
        ${weekly ? `<ul class="game-objectives">${weekly.objectives.map(item => objective(item, weekWork, labels)).join("")}</ul>
          <p class="muted">${weekly.status === "complete" ? "Quest completed" : "Ends Sunday · +15 XP for completion · −20 XP if missed"}</p>
          ${weekly.status === "active" ? weekly.shield ? '<p class="muted">XP Shield equipped</p>' : game.shields ? button("shield", "Equip XP Shield", "", true) : "" : ""}` :
          Object.values(options.weekly).every(items => items.length) ? `<details class="format-help"><summary>Choose weekly goals</summary><form class="stack" data-game-form="weekly">
            ${questSelect(options.weekly.capture, labels, "capture", "Recording or reconciliation")}
            ${questSelect(options.weekly.review, labels, "review", "Review")}
            ${questSelect(options.weekly.plan, labels, "plan", "Planning")}
            <p class="muted">Ends Sunday · Up to 50 XP · −20 XP if missed</p>
            <button class="button" type="submit">Commit to weekly quest</button>
          </form></details>` : '<p class="muted">Add a budget or goal and record activity to unlock a weekly quest.</p>'}
        ${game.lastWeek?.status === "expired" ? `<p class="muted">${game.lastWeek.shield ? "An XP Shield protected the last missed quest." : "The last committed quest expired · −20 XP applied."}</p>` : ""}
      </section>
    </div>`;
  }

  function rewards(game, engine, { familyKey = "record", scope = "", showAll = false, scopes = [] } = {}) {
    const family = engine.families.get(familyKey);
    const { count, list, next } = engine.milestones(game, familyKey, scope);
    const visible = showAll ? list : list.filter(badge => badge.earned || badge === next);
    return `<section class="card section-gap-small" aria-labelledby="gameRewardsTitle">
      <div class="card-header"><h3 class="card-title" id="gameRewardsTitle">Badge collection</h3><span class="chip">${Object.keys(game.awards).length} earned</span></div>
      <div class="game-filter">
        <label class="field"><span class="field-label">Badge family</span><select class="control" data-game-family>
          ${[...engine.families.values()].map(item => `<option value="${item.key}"${item.key === familyKey ? " selected" : ""}>${html(item.label)}</option>`).join("")}
        </select></label>
        ${family?.scope !== "vault" ? `<label class="field"><span class="field-label">${family.scope === "account" ? "Account" : "Category"}</span><select class="control" data-game-scope>
          ${scopes.map(item => `<option value="${html(item.id)}"${item.id === scope ? " selected" : ""}>${html(item.name)}</option>`).join("")}
        </select></label>` : ""}
        ${list.length > visible.length || showAll ? button("all", showAll ? "Show earned and next" : "Show every tier", "", true) : ""}
      </div>
      <div class="game-badge-list">
        ${visible.map(badge => `<article class="game-badge${badge.earned ? "" : " game-badge-locked"}">
          ${artwork(badge, engine)}
          <div><h4>${html(badge.title)}</h4><p class="muted">${html(badge.criteria)}</p>
          <p class="game-badge-state">${badge.earned ? "Earned " + html(badge.earned) : "Locked · " + Math.min(count, badge.threshold).toLocaleString() + " / " + badge.threshold.toLocaleString()}</p>
          ${badge.earned ? button("pin", game.pinned === badge.award ? "Unpin badge" : "Pin badge", badge.award, true) : ""}</div>
        </article>`).join("")}
      </div>
      ${Object.keys(game.rewards).length ? `<h4>Cosmetics</h4><div class="game-reward-actions">${engine.catalogue.rewards.filter(reward => Object.hasOwn(game.rewards, reward.id)).map(reward =>
        button("equip", `${[game.equippedFrame, game.equippedAccent].includes(reward.id) ? "Remove" : "Equip"} ${reward.title}`, reward.id, true)).join("")}</div>` : ""}
    </section>`;
  }

  function workbench(work) {
    if (!work) return "";
    const options = items => items.map(item => `<option value="${html(item.id)}">${html(item.name)}</option>`).join("");
    return `<section class="card section-gap-small" aria-labelledby="gameReviewTitle">
      <h3 class="card-title" id="gameReviewTitle">Review and reconcile</h3>
      ${work.review.length ? `<form data-game-form="review" class="stack">
        <p class="muted">Confirm the current classifications on these entries.</p>
        ${work.review.map(row => `<label class="game-review-row"><input type="checkbox" name="review" value="${html(row.id)}"> <span>${html(row.description)} <small class="muted">${html(row.category)}</small></span></label>`).join("")}
        <button class="button ghost" type="submit">Confirm selected classifications</button>
      </form>` : ""}
      ${work.accounts.length ? `<details class="format-help"><summary>Verify a balance or close a month</summary>
        <form class="stack" data-game-form="balance">${questFieldHtml("Account", "account", options(work.accounts))}
          <label class="field"><span class="field-label">Balance date</span><input class="control" type="date" name="date" max="${work.day}" required></label>
          <label class="field"><span class="field-label">Independently checked balance</span><input class="control" type="number" step="any" name="amount" required></label>
          <button class="button ghost" type="submit">Verify balance</button>
        </form>
        ${work.closable.length ? `<form class="stack section-gap-small" data-game-form="close">
          ${questFieldHtml("Account scope", "scope", '<option value="">All accounts with confirmed balances</option>' + options(work.closable))}
          <label class="field"><span class="field-label">Ledger month</span><input class="control" type="month" name="period" max="${work.previousMonth}" required></label>
          <label><input type="checkbox" required> I reviewed the ledger and confirmed its statement coverage or closing balances.</label>
          <button class="button ghost" type="submit">Close month</button>
        </form>` : ""}</details>` : ""}
      ${work.budgets.length ? `<details class="format-help"><summary>Set or review budget targets</summary>
        <form class="stack" data-game-form="target">${questFieldHtml("Budget category", "category", options(work.budgets))}
          <p class="muted">Use the current limit as the challenge target for ${html(work.nextMonth)}.</p>
          <button class="button ghost" type="submit">Set next month’s target</button>
        </form>
        ${work.targets.length ? `<form class="stack section-gap-small" data-game-form="budget-close">
          ${questFieldHtml("Closed budget month", "target", options(work.targets))}
          <label><input type="checkbox" required> I confirmed all spending for this category and month.</label>
          <button class="button ghost" type="submit">Check against target</button>
        </form>` : ""}</details>` : ""}
    </section>`;
  }

  function questFieldHtml(label, name, options) {
    return `<label class="field"><span class="field-label">${label}</span><select class="control" name="${name}" required>${options}</select></label>`;
  }

  root.ManimanGameView = { activity, earned, earnedBadges, quests, rewards, workbench };
})(globalThis);
