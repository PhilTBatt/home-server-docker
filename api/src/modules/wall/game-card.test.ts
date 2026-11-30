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
