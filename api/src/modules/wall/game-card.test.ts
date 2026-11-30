import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPicture } from "./picture.js";
import { friendsCardOf, gameCardOf } from "./game-card.js";
import { gameNow } from "../games/now.js";
import { steamOf, xboxOf } from "../games/stand-in.js";

const at = new Date("2026-11-29T20:00:00.000Z");
const sources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
const gaming = () => ({ mode: "gaming" as const, since: "2026-11-29T19:00:00.000Z", until: null, by: "voice" as const, held: 0 });
const playing = () => gameNow({ steam: () => steamOf({ appid: 440, name: "Test Fortress", since: "2026-11-29T19:05:00.000Z" }) });

test("the game card is there only in gaming mode, with the platform, the game's name and when the session started", () => {
  assert.deepEqual(gameCardOf("gaming", playing), { platform: "steam", name: "Test Fortress", since: "2026-11-29T19:05:00.000Z" });
  for (const mode of ["normal", "bedtime", "away", "coding", "guest", null] as const) assert.equal(gameCardOf(mode, playing), null, String(mode));
  assert.equal(gameCardOf("gaming", undefined), null, "with no reader there's nothing to show");
  assert.equal(gameCardOf("gaming", () => null), null);
  assert.equal(gameCardOf("gaming", () => { throw new Error("broken"); }), null);
});

test("with WALL_GAME_CARD the picture carries game, its keys and types pinned for the wall; off, the key isn't there and the picture is as before", async () => {
  const before = await buildPicture({ ...sources, mode: gaming, game: playing }, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("game" in before, false);
  const on = await buildPicture({ ...sources, mode: gaming, game: playing }, { speaking: "wobble", trainAlerts: null, gameCard: true }, at);
  assert.deepEqual(Object.keys(on.game ?? {}), ["platform", "name", "since"]);
  assert.equal(typeof on.game?.name, "string");
  assert.match(on.game?.since ?? "", /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.ok(["steam", "xbox", "console"].includes(on.game?.platform ?? ""));
  const { game, ...rest } = on;
  assert.deepEqual(rest, before, "nothing else changes");
  const normal = await buildPicture({ ...sources, mode: () => ({ ...gaming(), mode: "normal" as const }), game: playing }, { speaking: "wobble", trainAlerts: null, gameCard: true }, at);
  assert.equal(normal.game, null, "outside gaming mode the card's key is null");
  const xbox = await buildPicture({ ...sources, mode: gaming, game: () => gameNow({ xbox: () => xboxOf({ id: "1111111111", name: "Test Racer", since: null }) }) }, { speaking: "wobble", trainAlerts: null, gameCard: true }, at);
  assert.deepEqual(xbox.game, { platform: "xbox", name: "Test Racer", since: null });
});

test("with ACHIEVEMENTS the picture carries sparks, each pinned to seq, platform, game and name, in every mode (the wall drops those of bedtime and away, so they never replay after); off, the key isn't there", async () => {
  const sparks = () => [{ seq: 3, platform: "xbox" as const, game: "Test Racer", name: "First lap" }];
  const before = await buildPicture({ ...sources, mode: gaming, sparks }, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("sparks" in before, false);
  const on = await buildPicture({ ...sources, mode: gaming, sparks }, { speaking: "wobble", trainAlerts: null, sparks: true }, at);
  assert.equal(JSON.stringify(on.sparks), '[{"seq":3,"platform":"xbox","game":"Test Racer","name":"First lap"}]');
  const { sparks: shown, ...rest } = on;
  assert.deepEqual(rest, before);
  for (const mode of ["bedtime", "away"] as const) assert.deepEqual((await buildPicture({ ...sources, mode: () => ({ ...gaming(), mode }), sparks }, { speaking: "wobble", trainAlerts: null, sparks: true }, at)).sparks, sparks(), mode);
  assert.deepEqual((await buildPicture({ ...sources, sparks: () => { throw new Error("broken"); } }, { speaking: "wobble", trainAlerts: null, sparks: true }, at)).sparks, []);
});

test("in guest mode the picture's sparks carry no achievement or game name, only a neutral one, so a guest's screen never gets them", async () => {
  const sparks = () => [{ seq: 3, platform: "xbox" as const, game: "Test Racer", name: "First lap" }];
  const guest = await buildPicture({ ...sources, mode: () => ({ ...gaming(), mode: "guest" as const }), sparks }, { speaking: "wobble", trainAlerts: null, sparks: true }, at);
  assert.equal(JSON.stringify(guest.sparks), '[{"seq":3,"platform":"xbox","game":"","name":"Achievement unlocked"}]');
  assert.ok(!JSON.stringify(guest).includes("First lap") && !JSON.stringify(guest).includes("Test Racer"));
});

const friendsRead = { at: "2026-11-29T20:00:00.000Z", accounts: [{ platform: "steam" as const, state: "ok" as const, why: null, online: 7, friends: 20, checked: 20 }, { platform: "xbox" as const, state: "failed" as const, why: "nope", online: 0, friends: 0, checked: 0 }], online: Array.from({ length: 7 }, (_, n) => ({ platform: "steam" as const, name: `Player ${n}`, state: "online" as const, game: n === 0 ? "Test Fortress" : null, sameGame: n === 0 })), more: 2 };

test("friends on the wall: only in gaming mode, only after a read that worked, six stars at most, counts from the accounts that answered", () => {
  assert.deepEqual(friendsCardOf("gaming", friendsRead), { on: 9, off: 11, stars: friendsRead.online.slice(0, 6).map((one) => ({ platform: one.platform, name: one.name, state: one.state, game: one.game, same: one.sameGame })) });
  for (const mode of ["normal", "bedtime", "away", "coding", "guest", null] as const) assert.equal(friendsCardOf(mode, friendsRead), null, String(mode));
  assert.equal(friendsCardOf("gaming", null), null);
  assert.equal(friendsCardOf("gaming", { at: null, accounts: [], online: [], more: 0 }), null, "not read yet");
  assert.equal(friendsCardOf("gaming", { ...friendsRead, accounts: [friendsRead.accounts[1]], online: [], more: 0 }), null, "nothing answered");
});

test("WALL_GAMES_R9 adds gamesR9 to the picture and nothing else; friends are asked only with it on and only in gaming mode", async () => {
  const before = await buildPicture({ ...sources, mode: gaming }, { speaking: "wobble", trainAlerts: null }, at);
  const on = await buildPicture({ ...sources, mode: gaming }, { speaking: "wobble", trainAlerts: null, gamesR9: true }, at);
  const { gamesR9, ...rest } = on;
  assert.equal(gamesR9, true);
  assert.deepEqual(rest, before);
  let asked = 0;
  const friends = async () => {
    asked++;
    return friendsRead;
  };
  assert.equal("friends" in (await buildPicture({ ...sources, mode: gaming, friends }, { speaking: "wobble", trainAlerts: null }, at)), false);
  assert.equal(asked, 0);
  const normal = await buildPicture({ ...sources, mode: () => ({ ...gaming(), mode: "normal" as const }), friends }, { speaking: "wobble", trainAlerts: null, gamesR9: true }, at);
  assert.equal(normal.friends, null);
  assert.equal(asked, 0, "outside gaming mode friends aren't asked");
  const shown = await buildPicture({ ...sources, mode: gaming, friends }, { speaking: "wobble", trainAlerts: null, gamesR9: true }, at);
  assert.equal(asked, 1);
  assert.deepEqual(Object.keys(shown.friends ?? {}), ["on", "off", "stars"]);
  assert.deepEqual(Object.keys(shown.friends?.stars[0] ?? {}), ["platform", "name", "state", "game", "same"]);
  const slow = await buildPicture({ ...sources, mode: gaming, friends: () => new Promise<never>(() => undefined) }, { speaking: "wobble", trainAlerts: null, gamesR9: true, waitMs: 20 }, at);
  assert.equal(slow.friends, null, "a slow read doesn't hold the picture up");
});
