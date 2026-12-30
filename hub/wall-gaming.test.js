// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { friendsShown, friendStarsMost, friendsView, gamingView, isWallFriends, longHours, playTimeR9View, sparkR9View, starAngles, starCentre } from "./wall-gaming.js";

/** @param {Partial<import("./wall-gaming.js").WallFriendStar>} [fields] @returns {import("./wall-gaming.js").WallFriendStar} */
const star = (fields = {}) => ({ platform: "steam", name: "Player One", state: "online", game: "Test Fortress", same: true, ...fields });
const friends = { on: 4, off: 7, stars: [star(), star({ platform: "xbox", name: "Player Two", game: "Made-up Racer", same: false }), star({ name: "Player Three", game: null, same: false, state: "away" })] };
const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const css = readFileSync(new URL("./wall-gaming.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const tsx = readFileSync(new URL("./src/wall-gaming-view.tsx", import.meta.url), "utf8");

test("friends from the picture are checked strictly: exact keys, platforms, states, names up to 40, games up to 80 or null, at most 6 stars", () => {
  assert.equal(isWallFriends(friends), true);
  assert.equal(isWallFriends({ on: 0, off: 0, stars: [] }), true);
  const bad = [null, [], { on: 1, off: 0 }, { on: -1, off: 0, stars: [] }, { on: 1.5, off: 0, stars: [] }, { on: 1, off: 0, stars: [], extra: 1 }, { on: 7, off: 0, stars: Array.from({ length: friendStarsMost + 1 }, () => star()) }];
  for (const one of bad) assert.equal(isWallFriends(one), false, JSON.stringify(one));
  for (const one of [{ platform: "psn" }, { state: "offline" }, { name: "" }, { name: " " }, { name: "x".repeat(41) }, { game: "" }, { game: "y".repeat(81) }, { same: "yes" }, { id: "1" }]) assert.equal(isWallFriends({ on: 1, off: 0, stars: [{ ...star(), ...one }] }), false, JSON.stringify(one));
});

test("stars sit on an orbit round Jarvis in fixed slots (no bottom slot, which is the caption's), labels away from Jarvis, same game marked", () => {
  const view = friendsView(friends);
  assert.equal(view.count, "4 on, 7 off");
  assert.equal(friendsView({ on: 0, off: 3, stars: [] }).count, "Nobody on, 3 off");
  assert.deepEqual(view.stars.map((one) => one.side), ["left", "right", "left"]);
  assert.deepEqual(view.stars[0], { x: 427, y: 289, side: "left", tone: "steam", name: "Player One", line: "Test Fortress", same: true, delay: "0s" });
  assert.equal(view.stars[2].line, "Away", "no game says the state");
  for (const angle of starAngles) assert.ok(angle <= 0 || angle >= 145, `slot ${angle} keeps clear of the caption under Jarvis`);
  const full = friendsView({ on: 9, off: 0, stars: Array.from({ length: 6 }, (_, at) => star({ name: `Player ${at}` })) });
  for (const one of full.stars) {
    assert.ok(one.y <= 461, "no star below Jarvis's caption line");
  }
  assert.equal(full.stars.find((one) => one.side === "top")?.x, starCentre.x);
});

test("friends show only in gaming mode with some to show, and step aside for a page, standby, bedtime, the morning, a look-up or the big timer", () => {
  assert.deepEqual(gamingView(friends, true), { friends: friendsView(friends), still: true });
  const shown = { friends, mode: "gaming", opened: false, resting: false, bedtime: false, morningOn: false, lookingUp: false, bigTimer: false };
  assert.equal(friendsShown(shown), true);
  assert.equal(friendsShown({ ...shown, friends: null }), false);
  for (const mode of ["normal", "bedtime", "away", "coding", "guest", null]) assert.equal(friendsShown({ ...shown, mode }), false, String(mode));
  for (const key of ["opened", "resting", "bedtime", "morningOn", "lookingUp", "bigTimer"]) assert.equal(friendsShown({ ...shown, [key]: true }), false, key);
});

test("the old look's card of what's being played is gone from the wall: no box, no words, and a picture that still says a game draws nothing", () => {
  for (const [name, text] of Object.entries({ wall, css, html, tsx })) assert.doesNotMatch(text, /isWallGame|gameCard|picture\??\.game\b|g9-card|cornerView/, name);
});

test("play time: the big total, more or less than last week, five games with last week faint behind, eight weeks", () => {
  /** @type {import("./wall-playtime.js").PlayTimePage} */
  const page = { kind: "playtime", at: "2026-11-30T21:00:00.000Z", week: { start: "2026-11-30", minutes: 680, games: [0, 1, 2, 3, 4, 5].map((n) => ({ platform: n % 2 === 0 ? "steam" : "xbox", id: String(n), name: `Game ${n}`, minutes: 300 - n * 40, lastWeek: n === 1 ? 0 : 100 })) }, lastWeek: { start: "2026-11-23", minutes: 530 }, weeks: Array.from({ length: 8 }, (_, n) => ({ start: new Date(Date.UTC(2026, 9, 5 + n * 7)).toISOString().slice(0, 10), minutes: n * 60 })), playing: null, check: [], kept: { sessions: 1, from: null } };
  const view = playTimeR9View(page, "You asked");
  assert.deepEqual([view.hours, view.minutes, view.versus, view.versusTone], ["11", "20", "2 h 30 min more than last week", "more"]);
  assert.deepEqual([view.nowPct, view.lastPct], [100, 78]);
  assert.equal(view.rows.length, 5);
  assert.equal(view.more, "and 1 more");
  assert.deepEqual(view.rows.map((row) => row.colour), [0, 1, 2, 3, 0]);
  assert.deepEqual([view.rows[0].now, view.rows[0].last, view.rows[1].last], ["5 h", "last week 1 h 40 min", "new this week"]);
  assert.equal(view.weeks.length, 8);
  const less = playTimeR9View({ ...page, week: { ...page.week, minutes: 45 } }, "");
  assert.deepEqual([less.hours, less.minutes, less.versus, less.versusTone], ["", "45", "8 h 05 min less than last week", "less"]);
  assert.equal(playTimeR9View({ ...page, lastWeek: { ...page.lastWeek, minutes: 680 } }, "").versus, "The same as last week");
  assert.deepEqual([longHours(0), longHours(59), longHours(60), longHours(61)], ["0 min", "59 min", "1 h", "1 h 01 min"]);
});

test("the spark's card says the game in its kicker, and in guest mode only that an achievement came", () => {
  const spark = { seq: 3, platform: /** @type {"steam"} */ ("steam"), game: "Test Fortress", name: "Lamplighter" };
  assert.deepEqual(sparkR9View(spark, { guestNow: false }), { kicker: "Achievement · Test Fortress", name: "Lamplighter", tone: "steam" });
  assert.deepEqual(sparkR9View(spark, { guestNow: true }), { kicker: "Steam achievement", name: "Achievement unlocked", tone: "steam" });
});

test("the wall: the friends, the page and the spark are drawn only by Preact, and each box is forgotten when it goes", () => {
  const show = wall.slice(wall.indexOf("function showFriends("), wall.indexOf("function showLookUp("));
  assert.match(show, /const drawer = on \? gamingDrawer\(\) : null;/);
  assert.match(show, /document\.body\.classList\.toggle\("g9-on", drawer !== null\);/);
  const gaming = wall.slice(wall.indexOf("function showGaming("), wall.indexOf("function showFriends("));
  assert.match(gaming, /loaded\.forgetGaming\(layer\)/);
  assert.match(gaming, /layer\.hidden = true;/);
  assert.match(gaming, /gamingView\(friends, stillNow\(stillMotion\.matches, picture\)\)/);
  const page = wall.slice(wall.indexOf("function showPlaytime("), wall.indexOf("let achievements = sparkStart();"));
  assert.match(page, /box\.hidden = drawer === null;/);
  assert.match(page, /loaded\.forgetPlayTime\(byId\("g9-pt-body"\)\)/);
  const spark = wall.slice(wall.indexOf("function showSpark("), wall.indexOf("function gamingDrawer("));
  assert.match(spark, /loaded\.forgetSpark\(byId\("g9-sk-body"\)\)/);
  assert.match(spark, /held: drawer === null \|\| pages\.opened !== null/, "one that comes before the drawing's there waits for it");
});

test("while the dim wall shows, the hidden items and fireflies come off targets() and Jarvis stays in the middle", () => {
  const targets = wall.slice(wall.indexOf("function targets("), wall.indexOf("function showBuilt("));
  assert.match(targets, /!document\.body\.classList\.contains\("g9-on"\)/);
  const spot = wall.slice(wall.indexOf("function jarvisSpot("), wall.indexOf("function currentMiddle("));
  assert.match(spot, /if \(document\.body\.classList\.contains\("g9-on"\)\) return centre;/);
  assert.match(css, /body\.g9-on \.stage > \.system \.items,\nbody\.g9-on \.stage > \.system \.fireflies \{\n  opacity: 0;/);
});

test("styles: their own file, every class prefixed g9-, every class the views use is styled, text at least 14px, the stars still when told and gone when hidden", () => {
  assert.match(html, /<link rel="stylesheet" href="wall-gaming\.css">/);
  for (const name of css.match(/\.[a-z][\w-]*/g) ?? []) assert.ok(name.startsWith(".g9-") || ["stage", "system", "items", "fireflies", "orbit-line", "middle", "top", "clock", "pt-shown"].includes(name.slice(1)) || /^\.\d/.test(name), name);
  const used = new Set([...tsx.matchAll(/["` ](g9-[a-z0-9-]*[a-z0-9])(?![a-z0-9$-])/g)].map((m) => m[1]));
  assert.ok(used.size > 40);
  for (const name of used) assert.ok(css.includes(`.${name}`), name);
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
  assert.match(css, /\.g9-wall\.g9-still \.g9-dot \{\n  animation: none;\n\}/);
  assert.match(css, /\.g9-layer\[hidden\],\n\.g9-page\[hidden\],\n\.g9-burst\[hidden\] \{\n  display: none;/);
  assert.equal((css.match(/animation: /g) ?? []).length, 3, "moving layers: the twinkle, its still rule and the spark card");
  assert.ok(!/dangerouslySetInnerHTML|className=|style="/.test(tsx));
});

test("in gaming mode, Online now moves below the ring's own line and stops when the ring shows them, and stays where it was when it doesn't", () => {
  const wall = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const gaming = readFileSync(new URL("./wall-gaming.css", import.meta.url), "utf8");
  const px = (/** @type {string} */ sheet, /** @type {RegExp} */ rule) => Number(rule.exec(sheet)?.[1] ?? NaN);
  const tagTop = px(wall, /^\.so-tag \{[^}]*\n {2}top: (\d+)px;/m);
  const tagGap = px(wall, /^\.so-tag \{[^}]*\n {2}gap: (\d+)px;/m);
  const lineSize = px(wall, /^\.so-line \{[^}]*\n {2}font-size: (\d+)px;/m);
  const stopSize = px(wall, /^\.so-stop \{[^}]*\n {2}font-size: (\d+)px;/m);
  const tagBottom = tagTop + lineSize * 1.3 + tagGap + stopSize * 1.3;
  const alone = px(gaming, /^\.g9-online \{[^}]*\n {2}top: (\d+)px;/m);
  const moved = px(wall, /^\.system:has\(> \.so-tag:not\(\[hidden\]\)\) ~ \.g9-layer \.g9-online \{\s*top: (\d+)px;/m);
  assert.ok(alone < tagBottom, "it would sit on the ring's line");
  assert.ok(moved >= tagBottom + 12, `${moved} against the ring's line ending near ${Math.round(tagBottom)}`);
  assert.ok(moved + 2 * 20 < starCentre.y - 60, "and stays clear of the friends round the middle");
});
