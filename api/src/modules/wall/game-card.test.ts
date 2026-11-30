import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPicture } from "./picture.js";
import { gameCardOf } from "./game-card.js";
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
