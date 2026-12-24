import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { roomParts } from "../lights/setup.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes, type Mode } from "../modes/modes.js";
import { hubSettings } from "../settings/registry.js";
import { leastGapMs } from "./light.js";
import { breatheEffect, showBri } from "./strip.js";
import { jarvisLightNeeds, readJarvisLight } from "./settings.js";
import { withJarvisLight } from "./setup.js";
import { pretendStrip, recordedState } from "./stand-in.js";

const fewest = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", NTFY_TOPIC: "test-topic" };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wled = { WLED: "on", WLED_URL: "http://192.168.1.40" };

async function hubWith(settings: Record<string, string>, more: { mode?: Mode; locked?: boolean } = {}) {
  const config = readConfig({ ...fewest, ...settings, ...(more.locked === true ? { LOCKDOWN: "on" } : {}) });
  const strip = pretendStrip();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  if (more.mode !== undefined) await modes.set({ mode: more.mode, by: "phone", until: null }, new Date());
  const lockdown = more.locked === true ? createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "jarvis-light-lock-"))) }) : undefined;
  const { lights, shows } = roomParts(config, { fetcher: strip.fetcher });
  const jarvisDesk = withJarvisLight(config, undefined, { shows, mode: () => modes.view().mode, locked: () => lockdown?.locked() === true });
  const app = await buildApp({ logger: false, config, modes, lockdown, jarvisDesk });
  const tell = async (activity: string) => {
    const reply = await app.inject({ method: "POST", url: "/wall/jarvis", headers: jarvis, payload: { activity } });
    for (const show of shows ?? []) await show.settled();
    await lights?.settled();
    return reply.statusCode;
  };
  return { app, strip, tell, lockdown, config };
}

test("JARVIS_LIGHT is left out unless on, needs the light strip, and anything else is refused in the usual words", () => {
  assert.ok(!("jarvisLight" in readConfig(fewest)), "left out, the config is as it was");
  assert.ok(!("jarvisLight" in readConfig({ ...fewest, ...wled, JARVIS_LIGHT: "off" })));
  assert.deepEqual(readConfig({ ...fewest, ...wled, JARVIS_LIGHT: "on" }).jarvisLight, { on: true });
  assert.equal(Object.keys(readConfig({ ...fewest, ...wled, JARVIS_LIGHT: "on" }).features).length, Object.keys(readConfig(fewest).features).length);
  assert.throws(() => readConfig({ ...fewest, JARVIS_LIGHT: "on" }), { message: `Settings in api/.env with a value that isn't allowed: ${jarvisLightNeeds}` });
  assert.throws(() => readConfig({ ...fewest, ...wled, JARVIS_LIGHT: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: JARVIS_LIGHT (off or on)" });
  assert.deepEqual(readJarvisLight(false, { strip: false }), { settings: null, notAllowed: [] });
  assert.ok(jarvisLightNeeds.startsWith("JARVIS_LIGHT "));
  assert.ok(!Object.values(switchKeys).includes("JARVIS_LIGHT"), "not a switch chore");
});

test("it's one switch the phone can flip either way, and the runner's own list agrees", async () => {
  const entry = hubSettings.find((one) => one.key === "JARVIS_LIGHT");
  assert.deepEqual(entry, { key: "JARVIS_LIGHT", name: "lights that show what Jarvis is doing", category: "jarvis", phone: "both" });
  assert.equal(hubSettings.filter((one) => /JARVIS_LIGHT|JARVIS_LAMP|JARVIS_STRIP/.test(one.key)).length, 1, "one switch for every light that shows him");
  const runner = await readFile(new URL("../../../../host/runner.sh", import.meta.url), "utf8");
  assert.match(/^apply_both="([^"]*)"$/m.exec(runner)?.[1] ?? "", /(?:^| )JARVIS_LIGHT(?: |$)/);
  assert.doesNotMatch(/^apply_off_only="([^"]*)"$/m.exec(runner)?.[1] ?? "", /JARVIS_LIGHT/);
});

test("with it off Jarvis's reports change nothing on the strip, which is never read", async () => {
  const { strip, tell } = await hubWith(wled);
  assert.equal(await tell("speaking"), 200);
  assert.equal(await tell("waiting"), 200);
  assert.deepEqual(strip.asks, []);
});

test("with it on the strip shows what Jarvis reports and is put back when he's done", async () => {
  const { strip, tell } = await hubWith({ ...wled, JARVIS_LIGHT: "on" });
  assert.equal(await tell("speaking"), 200);
  assert.equal(strip.state().bri, showBri);
  assert.equal(strip.state().seg[0].fx, breatheEffect);
  await new Promise((resolve) => setTimeout(resolve, leastGapMs + 50));
  assert.equal(await tell("needs"), 200);
  assert.deepEqual(strip.state(), recordedState);
});

test("nothing shows when away or in lockdown, and bedtime is dim", async () => {
  const away = await hubWith({ ...wled, JARVIS_LIGHT: "on" }, { mode: "away" });
  await away.tell("speaking");
  assert.deepEqual(away.strip.asks, []);
  const locked = await hubWith({ ...wled, JARVIS_LIGHT: "on" }, { locked: true });
  await locked.lockdown?.load();
  await locked.lockdown?.lock("phone", new Date());
  await locked.tell("speaking");
  assert.deepEqual(locked.strip.asks, []);
  const bed = await hubWith({ ...wled, JARVIS_LIGHT: "on" }, { mode: "bedtime" });
  await bed.tell("thinking");
  assert.equal(bed.strip.state().bri, 16);
});
