// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { build } from "esbuild";
import { footballCredit, isFootballMatch, isFootballPage, isFootballView, matchShown, tableNote, watchedText } from "./football.js";
import { footballCardLines } from "./football-card.js";
import { footballPageView, ordinal } from "./wall-football.js";
import { isFootballDrawer, isPageMapDrawer } from "./wall-preact.js";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { wiringProblems } from "./card-wiring.js";

const locked = JSON.parse("{\"kind\":\"football\",\"source\":{\"state\":\"ok\",\"why\":null},\"at\":\"2026-11-29T09:45:00.000Z\",\"credit\":\"Football data provided by the Football-Data.org API\",\"competition\":\"PL\",\"competitionName\":\"Premier League\",\"team\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\"},\"watchedAt\":null,\"rule\":\"Scores and the table stay hidden until you tap I've watched it, or 90 minutes after Match of the Day starts (Sat 22:30 and Sun 22:30), whichever comes first\",\"next\":[{\"id\":106,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T17:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"17:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":107,\"competition\":\"PL\",\"matchday\":15,\"kickoff\":\"2026-12-13T15:00:00.000Z\",\"day\":\"Sun 13 Dec\",\"time\":\"15:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":108,\"competition\":\"PL\",\"matchday\":16,\"kickoff\":\"2026-12-20T15:00:00.000Z\",\"day\":\"Sun 20 Dec\",\"time\":\"15:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}],\"recent\":[{\"id\":105,\"competition\":\"PL\",\"matchday\":13,\"kickoff\":\"2026-11-28T15:00:00.000Z\",\"day\":\"Sat 28 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"score\":null,\"locked\":true,\"unlocksAt\":\"2026-11-29T00:00:00.000Z\",\"unlocks\":\"Sun 00:00\"},{\"id\":104,\"competition\":\"PL\",\"matchday\":12,\"kickoff\":\"2026-11-22T15:00:00.000Z\",\"day\":\"Sun 22 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":{\"home\":1,\"away\":2},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":103,\"competition\":\"PL\",\"matchday\":11,\"kickoff\":\"2026-11-08T15:00:00.000Z\",\"day\":\"Sun 8 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"score\":{\"home\":2,\"away\":2},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":102,\"competition\":\"PL\",\"matchday\":10,\"kickoff\":\"2026-11-01T15:00:00.000Z\",\"day\":\"Sun 1 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":{\"home\":0,\"away\":0},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":101,\"competition\":\"PL\",\"matchday\":9,\"kickoff\":\"2026-10-25T14:00:00.000Z\",\"day\":\"Sun 25 Oct\",\"time\":\"14:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"score\":{\"home\":3,\"away\":1},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}],\"round\":{\"matchday\":14,\"matches\":[{\"id\":201,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T12:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"12:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"away\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":202,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T15:00:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"away\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":106,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T17:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"17:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":203,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-06T14:00:00.000Z\",\"day\":\"Sun 6 Dec\",\"time\":\"14:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"away\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}]},\"table\":{\"locked\":true,\"why\":\"unwatched\",\"waiting\":1,\"unlocksAt\":\"2026-11-29T00:00:00.000Z\",\"unlocks\":\"Sun 00:00\"},\"standing\":null}");
const watched = JSON.parse("{\"kind\":\"football\",\"source\":{\"state\":\"ok\",\"why\":null},\"at\":\"2026-11-29T09:45:00.000Z\",\"credit\":\"Football data provided by the Football-Data.org API\",\"competition\":\"PL\",\"competitionName\":\"Premier League\",\"team\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\"},\"watchedAt\":\"2026-11-28T23:10:00.000Z\",\"rule\":\"Scores and the table stay hidden until you tap I've watched it, or 90 minutes after Match of the Day starts (Sat 22:30 and Sun 22:30), whichever comes first\",\"next\":[{\"id\":106,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T17:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"17:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":107,\"competition\":\"PL\",\"matchday\":15,\"kickoff\":\"2026-12-13T15:00:00.000Z\",\"day\":\"Sun 13 Dec\",\"time\":\"15:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":108,\"competition\":\"PL\",\"matchday\":16,\"kickoff\":\"2026-12-20T15:00:00.000Z\",\"day\":\"Sun 20 Dec\",\"time\":\"15:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}],\"recent\":[{\"id\":105,\"competition\":\"PL\",\"matchday\":13,\"kickoff\":\"2026-11-28T15:00:00.000Z\",\"day\":\"Sat 28 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"score\":{\"home\":2,\"away\":1},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":104,\"competition\":\"PL\",\"matchday\":12,\"kickoff\":\"2026-11-22T15:00:00.000Z\",\"day\":\"Sun 22 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":{\"home\":1,\"away\":2},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":103,\"competition\":\"PL\",\"matchday\":11,\"kickoff\":\"2026-11-08T15:00:00.000Z\",\"day\":\"Sun 8 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"score\":{\"home\":2,\"away\":2},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":102,\"competition\":\"PL\",\"matchday\":10,\"kickoff\":\"2026-11-01T15:00:00.000Z\",\"day\":\"Sun 1 Nov\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":{\"home\":0,\"away\":0},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":101,\"competition\":\"PL\",\"matchday\":9,\"kickoff\":\"2026-10-25T14:00:00.000Z\",\"day\":\"Sun 25 Oct\",\"time\":\"14:00\",\"provisional\":false,\"status\":\"finished\",\"home\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"away\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"score\":{\"home\":3,\"away\":1},\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}],\"round\":{\"matchday\":14,\"matches\":[{\"id\":201,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T12:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"12:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"away\":{\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":202,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T15:00:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"15:00\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false},\"away\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":106,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-05T17:30:00.000Z\",\"day\":\"Sat 5 Dec\",\"time\":\"17:30\",\"provisional\":false,\"status\":\"upcoming\",\"home\":{\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false},\"away\":{\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"},{\"id\":203,\"competition\":\"PL\",\"matchday\":14,\"kickoff\":\"2026-12-06T14:00:00.000Z\",\"day\":\"Sun 6 Dec\",\"time\":\"14:00\",\"provisional\":true,\"status\":\"upcoming\",\"home\":{\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false},\"away\":{\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false},\"score\":null,\"locked\":false,\"unlocksAt\":null,\"unlocks\":\"\"}]},\"table\":{\"locked\":false,\"rows\":[{\"position\":1,\"id\":1002,\"name\":\"Testford Town FC\",\"short\":\"Testford\",\"tla\":\"TST\",\"ours\":false,\"played\":13,\"won\":9,\"drawn\":2,\"lost\":2,\"goalDifference\":15,\"points\":29,\"form\":\"W,L,D,W,L\"},{\"position\":2,\"id\":1001,\"name\":\"Example United FC\",\"short\":\"Example Utd\",\"tla\":\"EXU\",\"ours\":true,\"played\":13,\"won\":8,\"drawn\":2,\"lost\":3,\"goalDifference\":13,\"points\":26,\"form\":\"W,D,D,W,W\"},{\"position\":3,\"id\":1003,\"name\":\"Sampleton Rovers FC\",\"short\":\"Sampleton\",\"tla\":\"SAM\",\"ours\":false,\"played\":13,\"won\":7,\"drawn\":2,\"lost\":4,\"goalDifference\":11,\"points\":23,\"form\":\"W,L,D,W,L\"},{\"position\":4,\"id\":1004,\"name\":\"Madeup City FC\",\"short\":\"Madeup City\",\"tla\":\"MDC\",\"ours\":false,\"played\":13,\"won\":6,\"drawn\":2,\"lost\":5,\"goalDifference\":9,\"points\":20,\"form\":\"W,L,D,W,L\"},{\"position\":5,\"id\":1005,\"name\":\"Placeholder Athletic\",\"short\":\"Placeholder\",\"tla\":\"PLA\",\"ours\":false,\"played\":13,\"won\":5,\"drawn\":2,\"lost\":6,\"goalDifference\":7,\"points\":17,\"form\":\"W,L,D,W,L\"},{\"position\":6,\"id\":1006,\"name\":\"Nowhere Wanderers\",\"short\":\"Nowhere\",\"tla\":\"NOW\",\"ours\":false,\"played\":13,\"won\":4,\"drawn\":2,\"lost\":7,\"goalDifference\":5,\"points\":14,\"form\":\"W,L,D,W,L\"}]},\"standing\":{\"position\":2,\"played\":13,\"points\":26,\"goalDifference\":13,\"form\":\"W,D,D,W,W\"}}");

/**
 * @typedef {{ tag: string, class: string, label?: string, text?: string, children?: Tree[] }} Tree
 * @typedef {{ type: unknown, props: Record<string, unknown> }} Node
 */

/** @returns {Promise<{ FootballPage: (props: { view: import("./wall-football.js").FootballPageView }) => Node, drawFootball: unknown, forgetFootball: unknown }>} */
async function views() {
  const built = await build({ entryPoints: [new URL("./src/wall-football-view.tsx", import.meta.url).pathname], bundle: true, format: "esm", write: false, logLevel: "silent", absWorkingDir: new URL(".", import.meta.url).pathname });
  return import(`data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`);
}

/**
 * @param {unknown} node
 * @returns {Tree[]}
 */
function tree(node) {
  if (Array.isArray(node)) return node.flatMap(tree);
  if (node === null || node === undefined || typeof node === "boolean") return [];
  if (typeof node === "string" || typeof node === "number") return [{ tag: "#text", class: "", text: String(node) }];
  const one = /** @type {Node} */ (node);
  if (typeof one.type === "function") return tree(one.type(one.props));
  if (one.type === undefined || typeof one.type !== "string") return tree(one.props.children);
  const children = tree(one.props.children);
  /** @type {Tree} */
  const out = { tag: one.type, class: String(one.props.class ?? "") };
  if (typeof one.props["aria-label"] === "string") out.label = one.props["aria-label"];
  if (children.length > 0 && children.every((child) => child.tag === "#text")) out.text = children.map((child) => child.text).join("");
  else if (children.length > 0) out.children = children;
  return [out];
}

/**
 * @param {Tree[]} trees
 * @returns {Tree[]}
 */
function flat(trees) {
  return trees.flatMap((one) => [one, ...flat(one.children ?? [])]);
}

test("the API's own answers, locked and watched, are taken as they are", () => {
  assert.ok(isFootballPage(locked));
  assert.ok(isFootballPage(watched));
  assert.ok(isFootballView({ ...locked, kind: undefined }));
  assert.equal(locked.credit, footballCredit);
});

test("anything else is refused, and so is a locked match or table that carries a score, a position or rows", () => {
  const match = locked.recent[0];
  assert.equal(isFootballMatch(match), true);
  const bad = [null, [], {}, { ...locked, kind: "mail" }, { ...locked, next: "soon" }, { ...locked, recent: [{ ...match, score: { home: 2, away: 1 } }] }, { ...locked, recent: [{ ...match, status: "won" }] }, { ...locked, table: { ...locked.table, rows: [] } }, { ...locked, standing: { position: 2, played: 13, points: 26, goalDifference: 13, form: null } }, { ...locked, next: Array.from({ length: 13 }, () => match) }, { ...watched, table: { locked: false, rows: [{ ...watched.table.rows[0], form: "WIN" }] } }];
  for (const one of bad) assert.equal(isFootballPage(one), false, JSON.stringify(one).slice(0, 80));
});

test("a match row says the score and our result once unlocked, Hidden with when it unlocks while locked, and nothing to hide for one to come", () => {
  assert.deepEqual(matchShown(locked.recent[0]), { when: "Sat 28 Nov \u00b7 15:00", home: "Example Utd", away: "Testford", homeTla: "EXU", awayTla: "TST", ours: "home", middle: "Hidden", note: "Unlocks Sun 00:00", outcome: "", tone: "hidden" });
  assert.deepEqual(matchShown(watched.recent[0]), { when: "Sat 28 Nov \u00b7 15:00", home: "Example Utd", away: "Testford", homeTla: "EXU", awayTla: "TST", ours: "home", middle: "2\u20131", note: "", outcome: "W", tone: "win" });
  assert.deepEqual(watched.recent.map((/** @type {import("./football.js").FootballMatch} */ one) => matchShown(one).outcome), ["W", "W", "D", "D", "W"]);
  assert.deepEqual([matchShown(locked.next[1]).note, matchShown(locked.next[0]).middle], ["Time to be confirmed", "v"]);
  assert.equal(matchShown({ ...locked.recent[0], status: "live", unlocks: "Sun 00:00" }).note, "Live: score hidden");
  assert.equal(matchShown({ ...locked.next[0], status: "postponed" }).note, "Postponed");
});

test("the table's note says why it's hidden and when it unlocks", () => {
  assert.equal(tableNote(locked.table), "The table is hidden: it would give away a match you haven't watched. It unlocks Sun 00:00.");
  assert.equal(tableNote({ locked: true, why: "unwatched", waiting: 3, unlocksAt: null, unlocks: "" }), "The table is hidden: it would give away 3 matches you haven't watched.");
  assert.equal(tableNote({ locked: true, why: "live", waiting: 1, unlocksAt: null, unlocks: "" }), "The table is hidden while a match is being played.");
  assert.equal(tableNote({ locked: true, why: "unread", waiting: 0, unlocksAt: null, unlocks: "" }), "The table is hidden until this round's matches can be read.");
  assert.equal(isFootballView({ ...locked, table: { locked: true, why: "unread", waiting: 0, unlocksAt: null, unlocks: "" } }), true);
  assert.equal(isFootballView({ ...locked, table: { locked: true, why: "unread", waiting: 1, unlocksAt: null, unlocks: "" } }), false);
  assert.equal(isFootballView({ ...locked, table: { locked: true, why: "unwatched", waiting: 0, unlocksAt: null, unlocks: "" } }), false);
  assert.equal(tableNote(watched.table), "");
  assert.deepEqual([watchedText(0), watchedText(1), watchedText(4)], ["Nothing new to unlock.", "Unlocked 1 result.", "Unlocked 4 results."]);
});

test("the phone's card lines never carry a locked score, the table or the position, and do once watched", () => {
  if (!isFootballView(locked) || !isFootballView(watched)) throw new Error("fixtures");
  const before = footballCardLines(locked);
  assert.deepEqual([before.team, before.standing, before.table, before.tableNote], ["Example United FC \u00b7 Premier League", "Position hidden until you've watched it.", [], "The table is hidden: it would give away a match you haven't watched. It unlocks Sun 00:00."]);
  assert.equal(before.recent[0], "Sat 28 Nov \u00b7 15:00 \u00b7 Example Utd Hidden Testford \u00b7 Unlocks Sun 00:00");
  assert.ok(!JSON.stringify(before).includes("2\u20131"));
  const after = footballCardLines(watched);
  assert.deepEqual([after.standing, after.recent[0], after.table.length, after.table[1]], ["2 of 6, 26 points from 13, form WDDWW", "Sat 28 Nov \u00b7 15:00 \u00b7 Example Utd 2\u20131 Testford \u00b7 W", 6, "2. Example Utd  26 pts  +13  \u2190"]);
  assert.deepEqual(after.next, ["Sat 5 Dec \u00b7 17:30 \u00b7 Placeholder v Example Utd", "Sun 13 Dec \u00b7 15:00 \u00b7 Example Utd v Madeup City \u00b7 Time to be confirmed", "Sun 20 Dec \u00b7 15:00 \u00b7 Sampleton v Example Utd \u00b7 Time to be confirmed"]);
});

test("the wall's view puts the next match first, then two more, the last five, the round and the table or why it's hidden", () => {
  const before = footballPageView(locked);
  assert.deepEqual([before.title, before.kicker, before.hero, before.upcoming.length, before.recent.length, before.standing], ["Example Utd", "Premier League", { against: "Placeholder", venue: "Away", when: "Sat 5 Dec \u00b7 17:30", note: "" }, 1, 5, "Position hidden until you've watched it"]);
  assert.deepEqual([before.round.title, before.round.rows.length, before.round.more, before.table], ["Matchday 14", 4, "", { locked: true, note: "The table is hidden: it would give away a match you haven't watched. It unlocks Sun 00:00.", rows: [] }]);
  const after = footballPageView(watched);
  assert.deepEqual([after.standing, after.table.locked, after.table.rows[1]], ["2nd \u00b7 26 points from 13", false, { pos: "2", tla: "EXU", name: "Example Utd", played: "13", gd: "+13", points: "26", ours: true }]);
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal), ["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]);
  const many = footballPageView({ ...locked, round: { matchday: 14, matches: Array.from({ length: 12 }, (_, i) => ({ ...locked.round.matches[0], id: i + 1 })) } });
  assert.deepEqual([many.round.rows.length, many.round.more], [10, "and 2 more"]);
  assert.equal(footballPageView({ ...locked, source: { state: "failed", why: "couldn't read football-data.org" } }).note, "The last read failed, so this is from earlier: couldn't read football-data.org.");
});

test("the views file has both drawing functions the wall's guard asks for, and isn't taken for the map of maps", async () => {
  const drawn = await views();
  assert.equal(isFootballDrawer(drawn), true);
  assert.equal(isPageMapDrawer(drawn), false);
  for (const one of [null, {}, { drawFootball: () => {} }, { forgetFootball: () => {} }, { drawPageMap: () => {}, forgetPageMap: () => {} }]) assert.equal(isFootballDrawer(one), false);
});

test("locked, the page draws Hidden where the score would be and the lock instead of the table; watched, the scores and all six rows", async () => {
  const { FootballPage } = await views();
  const before = flat(tree(FootballPage({ view: footballPageView(locked) })));
  const byClass = (/** @type {Tree[]} */ all, /** @type {string} */ name) => all.filter((one) => one.class.split(" ").includes(name));
  assert.deepEqual(byClass(before, "fb-team").map((one) => one.text), ["Example Utd"]);
  assert.deepEqual(byClass(before, "fb-against").map((one) => one.text), ["Placeholder"]);
  assert.equal(byClass(before, "fb-mid").filter((one) => one.text === "Hidden").length, 1);
  assert.equal(byClass(before, "fb-lock").length, 1);
  assert.equal(byClass(before, "fb-line").length, 0);
  assert.ok(!JSON.stringify(before).includes("2\u20131"));
  assert.deepEqual(byClass(before, "fb-credit").map((one) => one.text), [footballCredit]);
  const after = flat(tree(FootballPage({ view: footballPageView(watched) })));
  assert.equal(byClass(after, "fb-line").length, 7, "a heading line and six teams");
  assert.deepEqual(byClass(after, "fb-mine").filter((one) => one.class.startsWith("fb-line")).map((one) => one.children?.[1].text), ["EXU"]);
  assert.ok(byClass(after, "fb-mid").some((one) => one.text === "2\u20131"));
  assert.deepEqual(byClass(after, "fb-outcome").map((one) => one.text), ["W", "W", "D", "D", "W"]);
});

test("every class the page draws is prefixed fb- and styled in wall-football.css, which no other sheet shares, with text at 14px or more and nothing that moves for ever", () => {
  const source = readFileSync(new URL("./src/wall-football-view.tsx", import.meta.url), "utf8") + readFileSync(new URL("./wall.html", import.meta.url), "utf8").split('<section id="football"')[1].split("</section>")[0];
  const sheet = readFileSync(new URL("./wall-football.css", import.meta.url), "utf8");
  const used = new Set([...source.matchAll(/\b(fb-[a-z0-9-]+)/g)].map((match) => match[1]).filter((name) => !name.endsWith("-")));
  const styled = new Set([...sheet.matchAll(/\.(fb-[a-z0-9-]+)/g)].map((match) => match[1]));
  for (const name of used) if (name !== "fb-locked") assert.ok(styled.has(name), name);
  for (const tone of ["plain", "hidden", "live", "off", "win", "draw", "loss"]) assert.ok(tone === "plain" || styled.has(`fb-${tone}`), tone);
  for (const file of readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".css") && name !== "wall-football.css")) assert.equal(/\.fb-[a-z]/.test(readFileSync(new URL(`./${file}`, import.meta.url), "utf8")), false, file);
  for (const match of sheet.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(match[1]) >= 14, match[0]);
  assert.deepEqual([...sheet.matchAll(/@keyframes/g)].length, 0);
  assert.ok(!/infinite/.test(sheet));
  for (const rule of sheet.split("}").filter((one) => one.includes("{"))) assert.match(rule.split("{")[0], /\.fb-/, rule);
});

test("nothing on the page sits in the caption's place under Jarvis: the middle column ends above it, and the notes sit at the edges", () => {
  const sheet = readFileSync(new URL("./wall-football.css", import.meta.url), "utf8");
  assert.match(sheet, /\.fb-round \{\n {2}left: 404px;\n {2}width: 466px;\n\}/);
  assert.match(sheet, /\.fb-note \{[^}]*right: 32px;[^}]*top: 30px;/);
  assert.match(sheet, /\.fb-credit \{[^}]*left: 32px;/);
});

test("wall.html links the sheet and gives Preact its own box, and wall.js draws the page only through the views file, taking it down when it closes", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-football\.css">/);
  assert.match(html, /<section id="football" class="fb-page" aria-label="Football" hidden>\n\s*<div class="fb-head">.*<\/div>\n\s*<div id="fb-box" class="fb-box"><\/div>\n\s*<span class="fb-time" aria-hidden="true"><span id="fb-left" class="fb-left"><\/span><\/span>\n\s*<\/section>/);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showFootball("), wall.indexOf("function showPageMap("));
  assert.match(body, /const views = page === null \? null : preactPages\.viewsFor\(state\.picture, "wall-football-view"\);/);
  assert.match(body, /const on = open !== null && page !== null && drawer !== null;/);
  assert.match(body, /loaded\.forgetFootball\(into\);/);
  assert.match(wall, /const footballShown = showFootball\(open, now\);/);
  assert.match(wall, /^  if \([^\n]*\bfootballShown \|\|/m);
  assert.match(wall, /export const fullPages = \[[^\]]*"fb-shown"/);
  assert.ok(detailPages.includes("football"));
  assert.ok(pageGroups.find((group) => group.name === "Around the house")?.ids.includes("football"));
});

test("the phone asks for GET /football only when the features list says football, and asks before unlocking", () => {
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.deepEqual(wiringProblems("football-card", "football", "loadFootball"), []);
  assert.match(app, /@property \{boolean\} \[football\]/);
  assert.match(app, /showFootball\(features\.football === true\);/);
  const card = readFileSync(new URL("./football-card.js", import.meta.url), "utf8");
  assert.match(card, /if \(!confirm\("Unlock the scores and the table\? Only do this once you've watched Match of the Day\."\)\) return;\n {2}button\.disabled = true;/);
  assert.match(card, /body: JSON\.stringify\(\{ by: "phone" \}\)/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<section id="football-card" class="card" aria-labelledby="football-heading" hidden>/);
});
