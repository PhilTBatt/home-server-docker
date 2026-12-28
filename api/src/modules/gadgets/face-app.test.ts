import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testSessions } from "../auth/test-phone.js";
import { withJarvisLight } from "../jarvislight/setup.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { createGadgets } from "./gadgets.js";
import { fewest, gadgetsApp, hub, jarvis, nets, overHttps, page, phone } from "./test-app.js";

async function hubWithFace() {
  const dir = await mkdtemp(join(tmpdir(), "face-"));
  const config = readConfig({ ...fewest, ...sessionsOn, WALL: "on", MODES: "on", PICO_GADGETS: "on", LOCKDOWN: "on" });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  const lockdown = createLockdown({ file: lockdownPath(dir) });
  await lockdown.load();
  const jarvisDesk = withJarvisLight(config, undefined, { mode: () => modes.view().mode, locked: () => lockdown.locked() });
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, lockdown, jarvisDesk, gadgets: { gadgets, file, nets, buttonsFile: join(dir, "gadget-buttons.json"), partsFile: join(dir, "gadget-parts.json") }, pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json"), pageFavouritesFile: join(dir, "wall-favourites.json") });
  const added = await gadgets.add({ name: "Jarvis's face", kind: "face" }, new Date());
  assert.ok(typeof added === "object");
  const mine = async (query = "?face=1") => (await app.inject({ url: `/gadgets/mine${query}`, headers: overHttps(added.token) })).json();
  const tell = async (activity: string) => (await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity } })).statusCode;
  return { app, modes, lockdown, mine, tell, id: added.gadget.id };
}

test("with only PICO_GADGETS on, what Jarvis reports reaches the face on its next ask, with its options beside it", async () => {
  const { app, mine, tell, modes, lockdown, id } = await hubWithFace();
  const first = await mine();
  assert.deepEqual([first.kind, first.parts, first.face, first.options], ["face", ["face"], { eyes: "awake" }, { rowslow: false }]);
  assert.equal((await mine("")).face, undefined, "a plain read is as it was, so nothing that changes is kept on the Pico's flash");
  assert.equal((await mine("?face=2")).face, undefined);
  assert.equal(await tell("thinking"), 200);
  assert.deepEqual((await mine()).face, { eyes: "awake", show: "thinking" });
  assert.equal((await app.inject({ method: "PUT", url: `/gadgets/${id}/options`, cookies: phone, headers: page, payload: { rowslow: true } })).statusCode, 200);
  assert.deepEqual((await mine()).options, { rowslow: true });
  await modes.set({ mode: "bedtime", by: "phone", until: null }, new Date());
  assert.equal((await mine()).face.eyes, "asleep");
  await modes.set({ mode: "away", by: "phone", until: null }, new Date());
  assert.deepEqual((await mine()).face, { eyes: "dark" });
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await lockdown.lock("phone", new Date());
  assert.deepEqual((await mine()).face, { eyes: "dark" });
  await app.close();
});

test("a gadget with no light grid is told nothing about the face, and nobody but a gadget is", async () => {
  const { app, gadgets } = await gadgetsApp({ PICO_GADGETS: "on" });
  const box = await gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
  assert.ok(typeof box === "object");
  assert.equal((await app.inject({ url: "/gadgets/mine?face=1", headers: overHttps(box.token) })).json().face, undefined);
  assert.equal((await app.inject({ url: "/gadgets/mine?face=1", headers: hub })).statusCode, 403);
  await app.close();
});
