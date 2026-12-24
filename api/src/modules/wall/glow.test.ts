import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createEventFeed, eventKinds, type EventKind } from "../events/feed.js";
import { lockedPicture } from "../lockdown/gate.js";
import { modeNames } from "../modes/modes.js";
import { looks } from "../wled/lights.js";
import { activityStates, eventMoments, glowStateOf, glowTable, modeHex, momentColours, momentFor, momentKinds, momentOf, stateTable } from "./glow.js";
import { activities } from "./jarvis.js";
import { buildPicture, type WallSources } from "./picture.js";

const at = new Date("2026-12-03T19:23:18.000Z");
const sources: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };
const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };

test("WALL_GLOW is left out when unset or off, kept as dim or on, and anything else is refused", () => {
  assert.equal("glow" in readConfig(base).wall, false);
  assert.equal("glow" in readConfig({ ...base, WALL_GLOW: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_GLOW: "dim" }).wall.glow, "dim");
  assert.equal(readConfig({ ...base, WALL_GLOW: "on" }).wall.glow, "on");
  for (const value of ["yes", "On", "1", "bright", "low"]) assert.throws(() => readConfig({ ...base, WALL_GLOW: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_GLOW (off or dim or on)" }, value);
});

test("WALL_GLOW dim or on needs the wall, and off is fine without it", () => {
  assert.throws(() => readConfig({ ...base, WALL_TOKEN: "", WALL_GLOW: "on" }), /WALL_GLOW \(dim or on needs WALL_TOKEN set too\)/);
  assert.throws(() => readConfig({ ...base, WALL_TOKEN: "", WALL_GLOW: "dim" }), /WALL_GLOW \(dim or on needs WALL_TOKEN set too\)/);
  assert.equal("glow" in readConfig({ ...base, WALL_TOKEN: "", WALL_GLOW: "off" }).wall, false);
});

test("the picture carries glow only when it's set, and nothing else changes", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("glow" in off, false);
  for (const level of ["dim", "on"] as const) {
    const on = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, glow: level }, at);
    assert.equal(on.glow, level);
    const { glow, ...rest } = on;
    assert.equal(glow, level);
    assert.deepEqual(rest, off, "nothing else changes");
    assert.deepEqual(Object.keys(on), ["at", "clock", "day", "phase", "mode", "modeUntil", "speaking", "remote", "wand", "weatherTop", "standby", "notes", "music", "items", "train", "timers", "playing", "morning", "retry", "preact", "devicesR9", "gamesR9", "glow"], "the keys the hub's fixture in hub/wall-glow.test.js has");
  }
});

test("GET /wall carries glow only with WALL_GLOW set to dim or on", async () => {
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    assert.equal(answer.statusCode, 200);
    return answer.json() as Record<string, unknown>;
  };
  assert.equal((await read({ WALL_GLOW: "dim" })).glow, "dim");
  assert.equal((await read({ WALL_GLOW: "on" })).glow, "on");
  assert.equal("glow" in (await read({ WALL_GLOW: "off" })), false);
  assert.equal("glow" in (await read({})), false);
});

test("lockdown keeps the glow's level, like low power, and leaves it out when it's off", async () => {
  const on = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, glow: "dim" }, at);
  assert.equal(lockedPicture(on).glow, "dim");
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("glow" in lockedPicture(off), false);
});

test("WALL_GLOW_STATES is left out unless on, needs WALL_GLOW, and anything else is refused", () => {
  assert.equal("glowStates" in readConfig({ ...base, WALL_GLOW: "on" }).wall, false);
  assert.equal("glowStates" in readConfig({ ...base, WALL_GLOW: "on", WALL_GLOW_STATES: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_GLOW: "dim", WALL_GLOW_STATES: "on" }).wall.glowStates, true);
  assert.throws(() => readConfig({ ...base, WALL_GLOW_STATES: "on" }), /WALL_GLOW_STATES \(on needs WALL_GLOW set to dim or on too\)/);
  assert.throws(() => readConfig({ ...base, WALL_GLOW: "off", WALL_GLOW_STATES: "on" }), /WALL_GLOW_STATES \(on needs WALL_GLOW set to dim or on too\)/);
  for (const value of ["yes", "On", "1", "listening"]) assert.throws(() => readConfig({ ...base, WALL_GLOW: "on", WALL_GLOW_STATES: value }), /WALL_GLOW_STATES \(off or on\)/, value);
});

test("the picture carries glowStates only beside a glow level, GET /wall too, and lockdown leaves it out", async () => {
  const glowOnly = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, glow: "on" }, at);
  const withStates = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, glow: "on", glowStates: true }, at);
  const { glowStates, ...rest } = withStates;
  assert.equal(glowStates, true);
  assert.deepEqual(rest, glowOnly, "nothing else changes");
  assert.equal("glowStates" in (await buildPicture(sources, { speaking: "wobble", trainAlerts: null, glowStates: true }, at)), false, "never without a level");
  assert.equal("glowStates" in lockedPicture(withStates), false);
  const read = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const answer = await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } });
    await app.close();
    return answer.json() as Record<string, unknown>;
  };
  assert.equal((await read({ WALL_GLOW: "dim", WALL_GLOW_STATES: "on" })).glowStates, true);
  assert.equal("glowStates" in (await read({ WALL_GLOW: "dim" })), false);
});

test("each of the five moments has its own colour, every one a mode colour, the same as the WLED strip's", () => {
  assert.deepEqual([...momentKinds], ["speaking", "page", "timer", "alert", "mode"]);
  const colours = momentKinds.map((kind) => momentColours[kind]);
  assert.equal(new Set(colours).size, 5);
  for (const colour of colours) assert.ok(Object.values(modeHex).includes(colour), colour);
  for (const mode of modeNames) {
    const [r, g, b] = looks[mode].colour;
    assert.equal(modeHex[mode], `#${[r, g, b].map((one) => one.toString(16).padStart(2, "0").toUpperCase()).join("")}`, mode);
  }
});

test("events become moments only by the table, each kind in its own colour whatever the mode, a failed backup but not a good one", () => {
  for (const to of ["gaming", "bedtime", "normal", "away", "party", "constructor"]) assert.deepEqual(momentOf("mode.switched", { to, from: "normal", by: "voice" }), { kind: "mode", colour: modeHex.guest }, to);
  assert.deepEqual(momentOf("reminder.due", { id: "r1", urgent: false, late: false }), { kind: "timer", colour: momentColours.timer });
  assert.deepEqual(momentOf("backup.ran", { ok: false }), { kind: "alert", colour: momentColours.alert });
  assert.equal(momentOf("backup.ran", { ok: true }), null);
  for (const kind of ["trains.changed", "container.stopped", "container.unhealthy", "monitor.down", "watcher.fired", "sound.heard", "phone.rang"] as const) assert.deepEqual(momentOf(kind, {}), { kind: "alert", colour: momentColours.alert }, kind);
  for (const kind of ["hub.started", "deal.found", "note.arrived", "session.waiting", "spend.warned", "dogs.fed", "monitor.up", "container.started", "place.arrived", "lookup.finished"] as const) assert.equal(momentOf(kind, {}), null, kind);
  assert.equal(momentOf("toString" as EventKind, {}), null);
  assert.deepEqual(momentFor("speaking"), { kind: "speaking", colour: modeHex.normal });
  assert.deepEqual(momentFor("page"), { kind: "page", colour: modeHex.bedtime });
});

test("every event the glow takes is a real kind that a screen can see (room or home), never one only the owner sees", () => {
  for (const kind of Object.keys(eventMoments)) {
    assert.ok(Object.hasOwn(eventKinds, kind), kind);
    assert.notEqual(eventKinds[kind as EventKind], "owner", kind);
  }
});

test("the table pasted in hub/wall-glow.test.js is this code's real table", () => {
  assert.equal(JSON.stringify(glowTable()), '{"colours":{"speaking":"#5FD4F4","page":"#8FA8FF","timer":"#F5D547","alert":"#FF9F5A","mode":"#5EE3B0"},"modes":{"normal":"#5FD4F4","gaming":"#FF9F5A","coding":"#F5D547","bedtime":"#8FA8FF","guest":"#5EE3B0","away":"#A9B8CA"},"events":{"mode.switched":{"kind":"mode"},"reminder.due":{"kind":"timer"},"trains.changed":{"kind":"alert"},"container.stopped":{"kind":"alert"},"container.unhealthy":{"kind":"alert"},"monitor.down":{"kind":"alert"},"backup.ran":{"kind":"alert","when":{"ok":false}},"watcher.fired":{"kind":"alert"},"sound.heard":{"kind":"alert"},"phone.rang":{"kind":"alert"}}}');
  const table = glowTable();
  table.colours.alert = "#000000";
  assert.equal(momentColours.alert, modeHex.gaming, "a copy, so a reader can't change the moments");
});

test("Jarvis's states pasted in hub/wall-glow.test.js are this code's real states, each from an activity he really reports", () => {
  assert.equal(JSON.stringify(stateTable()), '{"states":["listening","thinking","speaking"],"colour":"#5FD4F4","activities":{"heard":"listening","listening":"listening","thinking":"thinking","looking":"thinking","speaking":"speaking"}}');
  for (const activity of Object.keys(activityStates)) assert.ok((activities as readonly string[]).includes(activity), activity);
  assert.deepEqual(activities.map(glowStateOf), [null, "listening", "listening", "thinking", "thinking", "speaking", null, null]);
  for (const odd of ["toString", "constructor", "__proto__", ""]) assert.equal(glowStateOf(odd), null, odd);
});

test("the feed answers pasted in hub/wall-glow.test.js are the feed's real answers", async () => {
  let now = new Date("2026-12-03T19:20:00.000Z");
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 }, now: () => now });
  await feed.load();
  feed.post("mode.switched", { to: "gaming", from: "normal", by: "voice" });
  const first = feed.answer(-1, "home", 1);
  now = new Date("2026-12-03T19:21:00.000Z");
  feed.post("reminder.due", { id: "r7", urgent: false, late: false });
  feed.post("backup.ran", { ok: true });
  feed.post("container.unhealthy", { name: "speech" });
  assert.equal(JSON.stringify({ ...first, reach: "home" }), '{"day":"2026-12-03","seq":20790000001,"all":true,"events":[{"seq":20790000001,"at":"2026-12-03T19:20:00.000Z","kind":"mode.switched","audience":"room","title":"Mode: Gaming, by voice","facts":{"to":"gaming","from":"normal","by":"voice"}}],"more":0,"reach":"home"}');
  assert.equal(JSON.stringify({ ...feed.answer(first.seq, "home"), reach: "home" }), '{"day":"2026-12-03","seq":20790000004,"all":false,"events":[{"seq":20790000002,"at":"2026-12-03T19:21:00.000Z","kind":"reminder.due","audience":"home","title":"A reminder went off","facts":{"id":"r7","urgent":false,"late":false}},{"seq":20790000003,"at":"2026-12-03T19:21:00.000Z","kind":"backup.ran","audience":"home","title":"The backup ran","facts":{"ok":true}},{"seq":20790000004,"at":"2026-12-03T19:21:00.000Z","kind":"container.unhealthy","audience":"home","title":"speech became unhealthy","facts":{"name":"speech"}}],"more":0,"reach":"home"}');
  assert.deepEqual(feed.answer(first.seq, "home").events.map((event) => momentOf(event.kind, event.facts)), [{ kind: "timer", colour: momentColours.timer }, null, { kind: "alert", colour: momentColours.alert }]);
});
