// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { gameCardShown, gameCardView, isWallGame, sessionLength } from "./wall-game.js";

const fromTheApi = JSON.parse('{"platform":"steam","name":"Test Fortress","since":"2026-11-29T19:05:00.000Z"}');
const song = { title: "Midnight Drive", by: "The Test Band" };
const at = Date.parse("2026-11-29T20:17:30.000Z");
const shownState = { game: fromTheApi, mode: "gaming", opened: false, resting: false, bedtime: false, morningOn: false, lookingUp: false, bigTimer: false };

test("the API's game card is accepted as it comes, and anything off-shape is refused", () => {
  assert.ok(isWallGame(fromTheApi));
  assert.ok(isWallGame({ platform: "xbox", name: "Test Racer", since: null }));
  assert.ok(isWallGame({ platform: "console", name: "Xbox on", since: "2026-11-29T19:05:00.000Z" }));
  for (const bad of [null, [], "x", { ...fromTheApi, platform: "psn" }, { ...fromTheApi, name: "" }, { ...fromTheApi, name: "x".repeat(121) }, { ...fromTheApi, since: "yesterday" }, { ...fromTheApi, extra: 1 }, { platform: "steam", name: "x" }]) assert.equal(isWallGame(bad), false, JSON.stringify(bad));
});

test("the session's length reads in minutes, then hours and minutes", () => {
  assert.equal(sessionLength(20_000), "Just started");
  assert.equal(sessionLength(-5), "Just started");
  assert.equal(sessionLength(12 * 60_000 + 59_000), "12 min");
  assert.equal(sessionLength(72 * 60_000), "1 h 12 min");
  assert.equal(sessionLength(125 * 60_000), "2 h 05 min");
});

test("the card says the platform, the game, how long this session's been, since when, and the song with spoken controls", () => {
  assert.deepEqual(gameCardView(fromTheApi, song, at), { platform: "Steam", tone: "steam", name: "Test Fortress", length: "1 h 12 min", started: "since 19:05", song, says: ["\u201cNext song\u201d", "\u201cPause the music\u201d", "\u201cTurn it down\u201d"] });
  assert.deepEqual(gameCardView({ platform: "xbox", name: "Test Racer", since: null }, null, at), { platform: "Xbox", tone: "xbox", name: "Test Racer", length: "Playing now", started: "", song: null, says: ["\u201cPlay some music\u201d"] });
  assert.equal(gameCardView({ platform: "console", name: "Xbox on", since: null }, null, at).length, "On now");
  assert.ok(!JSON.stringify(gameCardView(fromTheApi, song, at)).includes("one more"), "no one-more-game timer, Phil's call");
});

test("the card shows only in gaming mode with a game, and steps aside for a page, standby, bedtime, the morning, a look-up or the big timer", () => {
  assert.equal(gameCardShown(shownState), true);
  assert.equal(gameCardShown({ ...shownState, game: null }), false);
  for (const mode of ["normal", "bedtime", "away", "coding", "guest", null]) assert.equal(gameCardShown({ ...shownState, mode }), false, String(mode));
  for (const key of ["opened", "resting", "bedtime", "morningOn", "lookingUp", "bigTimer"]) assert.equal(gameCardShown({ ...shownState, [key]: true }), false, key);
});

test("the wall has the card's parts, each class prefixed gc- and new to wall.css", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  for (const id of ["gc", "gc-platform", "gc-name", "gc-length", "gc-started", "gc-song", "gc-says"]) assert.ok(html.includes(`id="${id}"`), id);
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const first = css.indexOf(".gc-card {");
  assert.ok(first > 0 && css.indexOf(".gc-card {", first + 1) === -1, "defined once");
  assert.ok(!/\.gc-[a-z-]+[^{]*\{[^}]*animation/.test(css), "the card has no animation for the projector's weak chip");
});
