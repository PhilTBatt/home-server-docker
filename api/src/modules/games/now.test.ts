import assert from "node:assert/strict";
import { test } from "node:test";
import { steamOf, xboxOf } from "./stand-in.js";
import { achievementsNow, freshAchievements, gameNow, playingNow, readersOf, steamTwoWeeks } from "./now.js";

test("what's playing comes from Steam and Xbox alike, with a platform, an id, a tidy name and when the session started", () => {
  const steam = steamOf({ appid: 440, name: "  Test\u0007 Fortress\n", since: "2026-11-29T19:00:00.000Z" });
  const xbox = xboxOf({ id: "1111111111", name: "Test Racer", since: "2026-11-29T19:30:00.000Z" });
  assert.deepEqual(playingNow({ steam: () => steam, xbox: () => xbox }), [
    { platform: "steam", id: "440", name: "Test Fortress", since: "2026-11-29T19:00:00.000Z" },
    { platform: "xbox", id: "1111111111", name: "Test Racer", since: "2026-11-29T19:30:00.000Z" },
  ]);
  assert.deepEqual(gameNow({ steam: () => steam, xbox: () => xbox }), { platform: "xbox", id: "1111111111", name: "Test Racer", since: "2026-11-29T19:30:00.000Z" }, "the newer session wins");
  assert.equal(gameNow({}), null);
  assert.equal(gameNow({ steam: () => steamOf(null), xbox: () => xboxOf(null) }), null);
  assert.deepEqual(gameNow({ steam: () => steamOf({ appid: null, name: "A Shortcut", since: "2026-11-29T19:00:00.000Z" }) }), { platform: "steam", id: "name:a shortcut", name: "A Shortcut", since: "2026-11-29T19:00:00.000Z" }, "a non-Steam shortcut has no app id, so its name is its id");
  assert.equal(gameNow({ steam: () => { throw new Error("broken"); } }), null, "a reader that throws is nothing playing");
  const long = "x".repeat(200);
  assert.equal([...(gameNow({ xbox: () => xboxOf({ id: "1", name: long, since: null }) })?.name ?? "")].length, 80);
});

test("the devices hook (patch 99) says Xbox on only when neither Steam nor Xbox knows the game", () => {
  const on = () => ({ name: "", since: "2026-11-29T19:00:00.000Z" });
  assert.deepEqual(gameNow({ console: on }), { platform: "console", id: "console", name: "Xbox on", since: "2026-11-29T19:00:00.000Z" });
  assert.deepEqual(gameNow({ console: on, xbox: () => xboxOf({ id: "1111111111", name: "Test Racer", since: null }) })?.platform, "xbox");
  assert.deepEqual(gameNow({ console: on, steam: () => steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T18:00:00.000Z" }) })?.platform, "steam");
  assert.equal(gameNow({ console: () => null }), null);
});

test("achievements from both come as one list, newest first, each with a key that's the same every read", () => {
  const steam = steamOf(null, [{ appid: 440, name: "Test Fortress", unlocked: 2, total: 9, at: "2026-11-29T20:00:00.000Z", latest: [{ apiname: "WIN_ONE", name: "Won one", unlockedAt: "2026-11-29T19:10:00.000Z" }, { apiname: "NO_TIME", name: "No time", unlockedAt: null }] }]);
  const xbox = xboxOf(null, [{ gameId: "1111111111", game: "Test Racer", id: "7", name: "First lap", unlockedAt: "2026-11-29T19:20:00.000Z", gamerscore: 10 }]);
  const all = achievementsNow({ steam: () => steam, xbox: () => xbox });
  assert.deepEqual(all, [
    { platform: "xbox", key: "xbox:1111111111:7", gameId: "1111111111", game: "Test Racer", name: "First lap", unlockedAt: "2026-11-29T19:20:00.000Z" },
    { platform: "steam", key: "steam:440:WIN_ONE", gameId: "440", game: "Test Fortress", name: "Won one", unlockedAt: "2026-11-29T19:10:00.000Z" },
  ]);
  assert.deepEqual(freshAchievements(new Set(["steam:440:WIN_ONE"]), all, "2026-11-29T19:00:00.000Z").map((one) => one.key), ["xbox:1111111111:7"], "one already seen isn't fresh");
  assert.deepEqual(freshAchievements(new Set(), all, "2026-11-29T19:15:00.000Z").map((one) => one.key), ["xbox:1111111111:7"], "one unlocked before the watch began isn't fresh");
});

test("Steam's two weeks of minutes are there to check play time against, and readersOf wraps the readers", () => {
  const steam = steamOf(null, [], [{ appid: 440, name: "Test Fortress", minutes2Weeks: 95 }]);
  assert.deepEqual(steamTwoWeeks(steam), [{ id: "440", name: "Test Fortress", minutes: 95 }]);
  assert.deepEqual(steamTwoWeeks(null), []);
  const readers = readersOf({ steam: { read: () => steam } });
  assert.deepEqual(Object.keys(readers), ["steam"]);
  assert.equal(readers.steam?.(), steam);
});

test("a service that's stopped answering isn't still playing: what it last said counts for a quarter of an hour", () => {
  const steam = steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T19:00:00.000Z" });
  const xbox = xboxOf({ id: "1111111111", name: "Test Racer", since: "2026-11-29T19:30:00.000Z" });
  const at = (clock: string) => playingNow({ steam: () => steam, xbox: () => xbox, now: () => Date.parse(`2026-11-29T${clock}:00.000Z`) }).map((game) => game.platform);
  assert.deepEqual([at("20:01"), at("20:15"), at("20:16")], [["steam", "xbox"], ["steam", "xbox"], []]);
  assert.equal(gameNow({ steam: () => steam, console: () => ({ name: "", since: null }), now: () => Date.parse("2026-11-29T23:00:00.000Z") })?.platform, "console", "and a console that's on can still be said");
});
