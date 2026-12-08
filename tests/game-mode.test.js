const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const { createEngine, createProgress } = require("../game-mode/progress.js");
const catalogue = require("../game-mode/catalogue-v1.json");
const vault = require("../lib/secure-storage.js");
const { publish } = require("../tools/publish-game-catalogue.cjs");

const engine = createEngine(catalogue);
const start = Date.parse("2026-12-07T12:00:00Z");
const nextWeek = Date.parse("2026-12-14T12:00:00Z");
const day = 86400000;
const make = () => createProgress("Asia/Kolkata", start);
const review = { kind: "review" };
const budget = { kind: "budget", scope: "groceries", period: "2026-12", created: true };
const weekly = { type: "weekly", objectives: [
  { lane: "capture", task: "dates", target: 3 },
  { lane: "review", task: "review", target: 3 },
  { lane: "plan", task: "budget", target: 1 }
] };

test("catalogue contains each documented family and only published definitions render", () => {
  assert.equal(catalogue.badges.length, 425);
  assert.equal(engine.badges.size, 417);
  assert.equal(engine.families.size, 35);
  assert.equal(new Set(catalogue.badges.map(row => row[0])).size, 425);
  assert.equal(new Set(catalogue.badges.map(row => row[1])).size, 425);
  assert.equal(engine.badges.has("daily.1000000"), false);
  assert.equal(engine.badges.has("daily.3000"), true);
  assert.equal(engine.milestones(make(), "record").list.at(-1).threshold, 1000000);
  assert.equal(engine.milestones(make(), "active-transfer").list.at(-1).threshold, 100);
  assert.equal(engine.level(25000), 15);
  const invalid = structuredClone(catalogue);
  invalid.art.glyphs["pencil-line"] = '" onload="alert(1)';
  assert.throws(() => createEngine(invalid), /artwork/);
});

test("manual entries, daily batches and statement rows cross the same recording milestones", () => {
  const rows = Array.from({ length: 60 }, (_, i) => ({
    kind: "record", date: `2026-11-${String(i % 30 + 1).padStart(2, "0")}`
  }));
  const bulk = engine.update(make(), { events: [...rows, { kind: "import" }], now: start });
  const split = rows.reduce((game, row, i) => engine.update(game, { events: [row], now: start + i }), make());
  assert.deepEqual(bulk.awards, split.awards);
  assert.equal(bulk.counts.record, 60);
  assert.equal(bulk.counts.coverage, 30);
  assert.equal(bulk.week.activity.dates, 30);
});

test("daily work advances the weekly objective once and completion earns exactly 50 XP", () => {
  let game = engine.update(make(), { command: weekly, now: start });
  game = engine.update(game, { command: { type: "daily", task: "review", target: 2 }, now: start });
  game = engine.update(game, { events: [review, review], now: start });
  assert.equal(game.daily.complete, true);
  assert.equal(game.counts.daily, 1);
  assert.equal(game.week.activity.review, 2);
  assert.equal(game.xp, 0);
  const events = [review, budget, ...["07", "08", "09"].map(date => ({ kind: "record", date: "2026-12-" + date }))];
  game = engine.update(game, { events, now: start + 2 * day });
  assert.equal(game.weekly.status, "complete");
  assert.equal(game.xp, 50);
  assert.equal(game.completedWeeks, 1);
  assert.equal(engine.update(game, { command: weekly, now: start + 3 * day }).xp, 50);
});

test("ordinary work completes one automatic daily quest, and an explicit objective still takes precedence", () => {
  const saved = engine.update(make(), { events: [{ kind: "record", date: "2026-12-07" }], now: start });
  assert.deepEqual(saved.daily, { day: "2026-12-07", task: "dates", target: 1, complete: true });
  assert.equal(saved.counts.daily, 1);
  assert.ok(saved.awards["daily.1"]);
  const sameDay = engine.update(saved, { events: [review, budget], now: start });
  assert.equal(sameDay.counts.daily, 1);
  const chosen = engine.update(make(), { command: { type: "daily", task: "review", target: 3 }, now: start });
  const worked = engine.update(chosen, { events: [{ kind: "record", date: "2026-12-07" }], now: start });
  assert.equal(worked.daily.complete, false);
  assert.equal(worked.daily.task, "review");
});

test("earned gallery exposes every awarded family and the activity link retains contextual objectives", () => {
  const view = vm.createContext({});
  vm.runInContext(fs.readFileSync(require.resolve("../game-mode/view.js"), "utf8"), view);
  const game = engine.update(make(), { command: weekly, events: [{ kind: "record", date: "2026-12-07" }, review], now: start });
  const content = view.ManimanGameView.earned(game, engine, new Map());
  for (const title of ["First Entry", "First Review", "First Daily Quest"]) assert.match(content, new RegExp(title));
  const context = engine.dateContext(game, start);
  const ledger = view.ManimanGameView.activity(game, engine, context, "transactions", require("../game-mode/progress.js").LABELS);
  assert.match(ledger, /value="earned"/);
  assert.match(ledger, /Record transactions for distinct dates/);
  assert.match(ledger, /1\/3/);
  const budgets = view.ManimanGameView.activity(game, engine, context, "budgets", require("../game-mode/progress.js").LABELS);
  assert.match(budgets, /Review a spending limit/);
  assert.doesNotMatch(budgets, /distinct dates/);
});

test("expiry settles once, can drop a level and uses a pre-equipped shield exactly once", () => {
  const game = engine.update({ ...make(), xp: 105, highWater: 105, shields: 1 }, { command: weekly, now: start });
  const missed = engine.update(game, { now: nextWeek });
  assert.equal(missed.xp, 85);
  assert.equal(engine.level(missed.xp), 1);
  assert.equal(engine.update(missed, { now: nextWeek + day }).xp, 85);
  const protectedGame = engine.update(game, { command: { type: "shield" }, now: start });
  const expired = engine.update(protectedGame, { now: nextWeek });
  assert.equal(expired.shields, 0);
  assert.equal(expired.xp, 105);
  assert.equal(expired.lastWeek.shield, true);
  assert.equal(expired.completedWeeks, 0);
});

test("many genuine reconciliations in a month earn one activity month and reject repeated evidence", () => {
  const events = Array.from({ length: 10 }, (_, i) => ({ kind: "reconcile", type: "transfer", id: `pair-${i}`, manual: i === 0 }));
  const game = engine.update(make(), { events: [...events, ...events], now: start });
  assert.equal(game.counts.transfer, 10);
  assert.equal(game.counts["active-any"], 1);
  assert.equal(game.counts["active-transfer"], 1);
  assert.ok(game.awards["manual-match.1"]);
  const january = engine.update(game, { events: [{ ...events[0], id: "new-pair" }], now: Date.parse("2027-01-02T12:00:00Z") });
  assert.equal(january.counts["active-transfer"], 2);
});

test("On Target uses an advance target, counts each closed category month once, and carries no penalty", () => {
  const target = { kind: "target", period: "2027-01", scope: "groceries", limit: 6000 };
  const planned = engine.update(make(), { events: [target, { ...target, limit: 7000 }], now: start });
  const close = { kind: "budget-close", period: "2027-01", scope: "groceries", spent: 5700 };
  const done = engine.update(planned, { events: [close, close], now: Date.parse("2027-02-03T12:00:00Z") });
  assert.equal(done.targets["2027-01@groceries"], 6000);
  assert.equal(done.counts["on-target@groceries"], 1);
  assert.ok(done.awards["on-target.1@groceries"]);
  assert.equal(done.xp, 0);
});

test("restore reattaches packed game flags to the same encrypted transaction snapshot", async () => {
  const state = {
    version: 4, game: make(), transactions: Array.from({ length: 23 }, (_, i) => ({
      id: `tx-${i}`, amount: i + 1, ...(i % 8 ? { gameCredit: i % 8 } : {})
    }))
  };
  const { envelope, key } = await vault.createEnvelope("synthetic game vault", state);
  assert.deepEqual((await vault.unlockEnvelope(envelope, "synthetic game vault")).state, state);
  const reordered = { ...state, transactions: [...state.transactions].reverse().slice(3) };
  const saved = await vault.seal(envelope, key, reordered);
  assert.deepEqual((await vault.unlockEnvelope(saved, "synthetic game vault")).state, reordered);
  const oldState = { version: 4, transactions: state.transactions.map(({ gameCredit, ...row }) => row) };
  const older = await vault.seal(envelope, key, oldState);
  assert.deepEqual((await vault.unlockEnvelope(older, "synthetic game vault")).state, oldState);
});

test("app credit remains idempotent across edit, delete and reimport of statement evidence", () => {
  const context = vm.createContext({
    document: { addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; } },
    window: {}, console, Date, URLSearchParams, ManimanEngine: engine, Game: createProgress
  });
  vm.runInContext(fs.readFileSync(require.resolve("../app.js"), "utf8"), context);
  const result = vm.runInContext(`
    gameEngine = ManimanEngine;
    const entry = { id: "entry1", date: "2026-12-08", statementEvidence: ["same-row"] };
    const original = { game: Game("UTC"), transactions: [entry] };
    gameActivity(original, { recorded: ["entry1"], reviewed: ["entry1"] });
    gameActivity(original, { recorded: ["entry1"], reviewed: ["entry1"] });
    const deleted = { ...original, transactions: [] };
    gameActivity(deleted, { removed: original.transactions });
    const restored = { ...deleted, transactions: [{ ...entry, id: "entry2" }] };
    gameActivity(restored, { recorded: ["entry2"], reviewed: ["entry2"], tagged: ["entry2"] });
    ({ counts: restored.game.counts, flags: restored.transactions[0].gameCredit });
  `, context);
  assert.equal(result.counts.record, 1);
  assert.equal(result.counts.review, 1);
  assert.equal(result.counts.tag, 1);
  assert.equal(result.flags, 7);
});

test("publication posts only the public JSON, verifies it and treats an existing revision as immutable", async () => {
  const role = Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url");
  const environment = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: `synthetic.${role}.test` };
  const calls = [];
  async function request(url, options) {
    calls.push({ url, options });
    if (options.method === "POST") return { status: 409, ok: false };
    return { ok: true, json: async () => [{ payload: catalogue, published_at: "2026-01-01T00:00:00Z" }] };
  }
  assert.equal(await publish({ environment, request }), 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.pathname, "/rest/v1/game_catalogues");
  assert.deepEqual(JSON.parse(calls[0].options.body).payload, catalogue);
  assert.equal(calls[1].url.searchParams.get("version"), "eq.1");
});
