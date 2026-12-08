(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.ManimanGameProgress = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const VERSION = 1;
  const DAY_MS = 86400000;
  const FLAGS = Object.freeze({ record: 1, review: 2, tag: 4 });
  const LANES = {
    capture: { xp: 10, tasks: ["dates", "import", "balance"] },
    review: { xp: 15, tasks: ["review", "transfer", "overlap"] },
    plan: { xp: 10, tasks: ["budget", "goal"] }
  };
  const LABELS = {
    dates: "Record transactions for distinct dates", import: "Save a reviewed statement",
    balance: "Reconcile an account balance", review: "Confirm classifications",
    transfer: "Match a transfer", overlap: "Resolve a statement overlap",
    budget: "Review a spending limit", goal: "Check a savings goal", tag: "Confirm a tag"
  };
  const RECON = {
    transfer: ["transfer", "active-transfer"],
    statement: ["statement", "active-statement"],
    card: ["card-bill", "active-card"],
    repayment: ["card-payment", "active-repayment"],
    balance: ["manual-balance", "active-manual"],
    overlap: ["overlap"],
    "account-close": ["account-close"],
    "ledger-close": ["ledger-close"]
  };
  const formatters = new Map();
  const clone = value => JSON.parse(JSON.stringify(value));
  const key = (name, scope) => scope ? name + "@" + encodeURIComponent(scope) : name;
  const dayOrdinal = day => Date.parse(day + "T00:00:00Z") / DAY_MS;
  const monthOrdinal = month => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  const fromOrdinal = day => new Date(day * DAY_MS).toISOString().slice(0, 10);

  function localDay(now, zone) {
    let format = formatters.get(zone);
    if (!format) {
      format = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
      formatters.set(zone, format);
    }
    const parts = Object.fromEntries(format.formatToParts(new Date(now)).map(part => [part.type, part.value]));
    return parts.year + "-" + parts.month + "-" + parts.day;
  }

  function dateContext(now, zone) {
    const day = localDay(now, zone);
    const ordinal = dayOrdinal(day);
    const weekday = new Date(ordinal * DAY_MS).getUTCDay();
    const monday = ordinal - ((weekday + 6) % 7);
    return { day, ordinal, week: fromOrdinal(monday), weekOrdinal: Math.floor(monday / 7), month: day.slice(0, 7) };
  }

  function createProgress(zone, now = Date.now()) {
    localDay(now, zone);
    return {
      version: VERSION, enabled: true, zone, xp: 0, highWater: 0, shields: 0,
      counts: {}, spans: {}, awards: {}, rewards: {}, outcomes: {}, targets: {},
      goalTargets: {}, tombstones: {}, day: null, week: null, daily: null, weekly: null,
      lastWeek: null, expirations: 0, completedWeeks: 0, equippedFrame: "", equippedAccent: "", pinned: ""
    };
  }

  function createEngine(catalogue) {
    if (catalogue?.version !== VERSION || !Array.isArray(catalogue.badges) || !Array.isArray(catalogue.families)) {
      throw new Error("Unsupported Game Mode catalogue");
    }
    const families = new Map(catalogue.families.map(family => [family.key, family]));
    const badges = new Map();
    const byFamily = new Map();
    const geometry = /^[\d\s,.+\-MmLlHhVvCcSsQqTtAaZz]+$/;
    for (const row of catalogue.badges) {
      const [id, title, threshold, criteria, shape, theme, glyph, finish, mark, published] = row;
      const family = id.split(".")[0];
      if (!families.has(family) || badges.has(id) || !Number.isSafeInteger(threshold) || threshold < 1) throw new Error("Invalid badge definition");
      for (const path of [catalogue.art?.shapes?.[shape], catalogue.art?.glyphs?.[glyph]]) {
        if (typeof path !== "string" || !geometry.test(path)) throw new Error("Invalid badge artwork.");
      }
      if (!published) continue;
      const badge = { id, family, title, threshold, criteria, shape, theme, glyph, finish, mark };
      badges.set(id, badge);
      if (!byFamily.has(family)) byFamily.set(family, []);
      byFamily.get(family).push(badge);
    }
    for (const entries of byFamily.values()) entries.sort((a, b) => a.threshold - b.threshold);
    const rewardThresholds = [
      [100, "frame-silver"], [300, "frame-blue"], [750, "frame-mint"], [1000, "frame-gold"],
      [1500, "frame-two-tone"], [7500, "frame-platinum"], [15000, "frame-prismatic"]
    ];

    function raise(game, family, value, day, scope = "") {
      const id = key(family, scope);
      if (value <= (game.counts[id] || 0)) return;
      const previous = game.counts[id] || 0;
      game.counts[id] = value;
      for (const badge of byFamily.get(family) || []) {
        if (badge.threshold > value) break;
        if (badge.threshold <= previous) continue;
        game.awards[key(badge.id, scope)] ||= day;
      }
    }

    function add(game, family, day, scope = "") {
      raise(game, family, (game.counts[key(family, scope)] || 0) + 1, day, scope);
    }

    function period(game, family, ordinal, day, scope = "", streak = "") {
      if (!Number.isSafeInteger(ordinal)) return false;
      const bits = game.spans[key(family, scope)] ||= {};
      const bucket = Math.floor(ordinal / 30);
      const mask = 1 << (ordinal - bucket * 30);
      if ((bits[bucket] || 0) & mask) return false;
      bits[bucket] = (bits[bucket] || 0) | mask;
      add(game, family, day, scope);
      if (streak) {
        const contains = i => {
          const block = Math.floor(i / 30);
          return Boolean((bits[block] || 0) & (1 << (i - block * 30)));
        };
        let start = ordinal;
        let end = ordinal;
        while (contains(start - 1)) start--;
        while (contains(end + 1)) end++;
        raise(game, streak, end - start + 1, day, scope);
      }
      return true;
    }

    function xp(game, delta, day) {
      game.xp = Math.max(0, game.xp + delta);
      if (game.xp <= game.highWater) return;
      for (const threshold of [150, 500]) {
        if (game.highWater < threshold && game.xp >= threshold) game.shields++;
      }
      game.highWater = game.xp;
      raise(game, "xp", game.highWater, day);
      for (const [threshold, reward] of rewardThresholds) {
        if (game.highWater >= threshold) game.rewards[reward] ||= day;
      }
    }

    function refresh(game, context) {
      if (game.weekly && game.weekly.week < context.week) {
        const expired = game.weekly;
        if (expired.status === "active") {
          if (!expired.shield) xp(game, -20, context.day);
          game.expirations++;
          game.lastWeek = { status: "expired", week: expired.week, shield: expired.shield };
        }
        game.weekly = null;
      }
      if (game.day?.key !== context.day) game.day = { key: context.day, activity: {}, dates: {} };
      if (game.week?.key !== context.week) game.week = { key: context.week, activity: {}, dates: {} };
      if (game.daily?.day !== context.day) game.daily = null;
    }

    function tally(game, task, date = "") {
      for (const span of [game.day, game.week]) {
        if (date) {
          if (Object.hasOwn(span.dates, date)) continue;
          span.dates[date] = 1;
        }
        span.activity[task] = (span.activity[task] || 0) + 1;
      }
    }

    function settleQuests(game, context) {
      if (game.daily && !game.daily.complete && (game.day.activity[game.daily.task] || 0) >= game.daily.target) {
        game.daily.complete = true;
        period(game, "daily", context.ordinal, context.day, "", "daily-streak");
        if (game.counts.daily >= 10) game.rewards["accent-blue"] ||= context.day;
      }
      const committed = game.weekly;
      if (committed?.status !== "active") return;
      for (const objective of committed.objectives) {
        if (!objective.complete && (game.week.activity[objective.task] || 0) >= objective.target) {
          objective.complete = true;
          xp(game, LANES[objective.lane].xp, context.day);
        }
      }
      if (!committed.objectives.every(objective => objective.complete)) return;
      committed.status = "complete";
      if (committed.shield) game.shields++;
      if (game.lastWeek?.status === "expired") raise(game, "return", 1, context.day);
      period(game, "weekly", context.weekOrdinal, context.day, "", "weekly-streak");
      game.completedWeeks++;
      if (game.completedWeeks % 8 === 0) game.shields++;
      if (game.completedWeeks >= 12) game.rewards["accent-mint"] ||= context.day;
      xp(game, 15, context.day);
      game.lastWeek = { status: "complete", week: context.week, shield: false };
    }

    function unique(game, kind, identity) {
      if (!identity) return false;
      const id = key(kind, identity);
      if (Object.hasOwn(game.outcomes, id)) return false;
      game.outcomes[id] = 1;
      return true;
    }

    function recordReconciliation(game, event, context) {
      const [family, active] = RECON[event.type] || [];
      if (!family || !unique(game, family, event.id)) return;
      const { day } = context;
      if (event.type.endsWith("-close")) period(game, family, monthOrdinal(event.period), day, event.scope);
      else add(game, family, day);
      period(game, "active-any", monthOrdinal(context.month), day);
      if (active) period(game, active, monthOrdinal(context.month), day);
      if (event.type === "transfer" && event.manual) raise(game, "manual-match", 1, day);
      if (event.type === "balance" && event.cash) raise(game, "cash", 1, day);
      if (["statement", "card", "balance", "account-close", "ledger-close"].includes(event.type)) tally(game, "balance");
      if (["transfer", "repayment", "overlap"].includes(event.type)) tally(game, event.type === "overlap" ? "overlap" : "transfer");
    }

    function recordActivity(game, event, context) {
      const { day, weekOrdinal, month } = context;
      switch (event.kind) {
        case "record":
          add(game, "record", day);
          period(game, "coverage", dayOrdinal(event.date), day);
          if (Number.isSafeInteger(dayOrdinal(event.date))) tally(game, "dates", event.date);
          break;
        case "review":
          add(game, "review", day);
          tally(game, "review");
          break;
        case "tag":
          add(game, "tag", day);
          tally(game, "tag");
          break;
        case "import":
          tally(game, "import");
          break;
        case "reconcile":
          recordReconciliation(game, event, context);
          break;
        case "budget": {
          if (event.created) raise(game, "budget-set", 1, day);
          if (event.period !== month) break;
          period(game, "budget-week", weekOrdinal, day);
          period(game, "budget-month", monthOrdinal(month), day);
          if (unique(game, "budget-week", key(context.week, event.scope))) tally(game, "budget");
          break;
        }
        case "target": {
          const id = key(event.period, event.scope);
          if (event.period > month && event.limit > 0 && !Object.hasOwn(game.targets, id)) game.targets[id] = event.limit;
          break;
        }
        case "budget-close": {
          const id = key(event.period, event.scope);
          const limit = game.targets[id];
          if (event.period >= month || !(limit > 0) || !unique(game, "budget-close", id)) break;
          if (event.spent <= limit) {
            period(game, "on-target", monthOrdinal(event.period), day, event.scope, "target-streak");
            add(game, "target-pair-" + event.period, day);
            if (game.counts["target-pair-" + event.period] >= 2) raise(game, "target-pair", 2, day);
          }
          break;
        }
        case "goal": {
          if (!(event.target > 0)) break;
          const id = key("goal", event.id);
          if (event.created) raise(game, "goal-set", 1, day);
          game.goalTargets[id] ||= event.target;
          if (event.saved >= game.goalTargets[id] / 2) raise(game, "goal-half", 1, day);
          if (event.saved >= game.goalTargets[id]) raise(game, "goal-reached", 1, day);
          if (unique(game, "goal-week", key(context.week, event.id))) tally(game, "goal");
          break;
        }
      }
    }

    function update(progress, { events = [], command = null, now = Date.now() } = {}) {
      const game = clone(progress);
      const context = dateContext(now, game.zone);
      refresh(game, context);
      if (command?.type === "toggle") game.enabled = command.enabled;
      if (!game.enabled) return game;
      const beforeDay = { ...game.day.activity };
      for (const event of events) recordActivity(game, event, context);
      if (!game.daily && command?.type !== "daily") {
        const task = Object.keys(game.day.activity).find(id => game.day.activity[id] > (beforeDay[id] || 0));
        if (task) game.daily = { day: context.day, task, target: 1, complete: false };
      }
      if (command?.type === "daily" && !game.daily && Object.hasOwn(LABELS, command.task) && Number.isSafeInteger(command.target) && command.target > 0) {
        game.daily = { day: context.day, task: command.task, target: command.target, complete: false };
      }
      if (command?.type === "weekly" && !game.weekly && command.objectives.length === 3 &&
          new Set(command.objectives.map(item => item.lane)).size === 3 &&
          command.objectives.every(item => LANES[item.lane]?.tasks.includes(item.task) && Number.isSafeInteger(item.target) && item.target > 0)) {
        game.weekly = { week: context.week, status: "active", shield: false, objectives: command.objectives.map(item => ({ ...item, complete: false })) };
      }
      if (command?.type === "shield" && game.weekly?.status === "active" && !game.weekly.shield && game.shields > 0) {
        game.shields--;
        game.weekly.shield = true;
      }
      if (command?.type === "equip" && Object.hasOwn(game.rewards, command.id)) {
        if (command.id.startsWith("frame-")) game.equippedFrame = game.equippedFrame === command.id ? "" : command.id;
        if (command.id.startsWith("accent-")) game.equippedAccent = game.equippedAccent === command.id ? "" : command.id;
      }
      if (command?.type === "pin" && Object.hasOwn(game.awards, command.id)) game.pinned = game.pinned === command.id ? "" : command.id;
      settleQuests(game, context);
      return game;
    }

    function milestones(progress, family, scope = "") {
      const count = progress.counts[key(family, scope)] || 0;
      const list = byFamily.get(family) || [];
      const result = list.map(badge => ({ ...badge, award: key(badge.id, scope), earned: progress.awards[key(badge.id, scope)] || "" }));
      return { count, list: result, next: result.find(badge => !badge.earned) };
    }

    return {
      catalogue, families, badges, update, milestones,
      level: value => catalogue.levels.filter(threshold => value >= threshold).length,
      dateContext: (game, now = Date.now()) => dateContext(now, game.zone)
    };
  }

  return { createProgress, createEngine, dateContext, FLAGS, LANES, LABELS, key };
});
