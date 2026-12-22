import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { EventSink } from "../events/feed.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { hubSettings } from "../settings/registry.js";
import { notSwitches } from "../settings/check.js";
import { cameraPicture } from "./fixtures.js";
import { cameraCallers, printerLocked, printerOff } from "./routes.js";
import type { StandInMode } from "./stand-in.js";
import { liveRig, rigEnv, worked, type PrinterRig } from "./test-rig.js";
import { noProof, noSuchLook, printWatchOff, verdictShape, watchForJarvis } from "./watch-routes.js";
import { confirmMs, watchDefaults, watchNeeds, watchNumbers } from "./watch.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { cookie: `wall_token=${fewest.WALL_TOKEN}` };
const phone = testPhone;
const on = { ...rigEnv, PRINT_WATCH: "on" };
const failed = { verdict: "failed", kind: "spaghetti", sure: 0.95 };

async function hubWith(mode: StandInMode = "developer", more: { lockdown?: Lockdown; env?: Record<string, string> } = {}) {
  const pings: Notification[] = [];
  const posted: string[] = [];
  const events = { post: (kind: string) => (posted.push(kind), null) } as unknown as EventSink;
  const config = readConfig({ ...fewest, ...(more.env ?? on), PRIVACY: "on", ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const rig = await liveRig(mode, { dir: await mkdtemp(join(tmpdir(), "watch-app-")), events, send: async (note) => void pings.push(note), watch: config.printWatch?.settings });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config, modes, printer: rig.parts, ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  return { app, rig, pings, posted };
}

async function printing(rig: PrinterRig, layer = 3): Promise<void> {
  rig.standIn.startPrint("hook", "finish", 40);
  for (let steps = 0; steps < 60 && (rig.parts.watch.facts().link?.printer?.layer ?? 0) < layer; steps++) {
    rig.standIn.step();
    rig.standIn.cameraFrame(cameraPicture(0));
    await rig.tick(1000);
  }
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "printing");
}

async function shown(rig: PrinterRig, picture: number, ms = 1000): Promise<void> {
  for (let passed = 0; passed < ms; passed += 1000) {
    rig.standIn.cameraFrame(cameraPicture(picture));
    await rig.tick(1000);
  }
}

test("PRINT_WATCH is off unless on, needs the printer and Jarvis's own token, is a desk switch with three number settings, and the phone is told when it's on", async () => {
  assert.ok(!("printWatch" in readConfig({ ...fewest, ...rigEnv })));
  assert.ok(!("printWatch" in readConfig({ ...fewest, ...rigEnv, PRINT_WATCH: "off" })));
  assert.deepEqual(readConfig({ ...fewest, ...on }).printWatch, { on: true, settings: watchDefaults });
  assert.deepEqual(readConfig({ ...fewest, ...on, PRINT_WATCH_MINUTES: "2", PRINT_WATCH_FROM_LAYER: "5", PRINT_WATCH_DAILY: "30" }).printWatch?.settings, { everyMinutes: 2, fromLayer: 5, mostADay: 30 });
  assert.throws(() => readConfig({ ...fewest, PRINT_WATCH: "on" }), (error: Error) => error.message.includes(watchNeeds));
  const { JARVIS_API_TOKEN: _none, ...noToken } = fewest;
  assert.throws(() => readConfig({ ...noToken, ...on }), (error: Error) => error.message.includes(watchNeeds), "the hub's token is Claude Code's too, so it can't be the one the picture goes to");
  assert.throws(() => readConfig({ ...fewest, ...on, PRINT_WATCH_MINUTES: "0" }), /PRINT_WATCH_MINUTES \(how many minutes/);
  assert.throws(() => readConfig({ ...fewest, ...on, PRINT_WATCH: "yes" }), /PRINT_WATCH \(off or on\)/);
  assert.deepEqual(hubSettings.find((one) => one.key === "PRINT_WATCH"), { key: "PRINT_WATCH", name: "Jarvis watching prints for failures, by Claude", category: "house", phone: "desk" });
  for (const name of watchNumbers) assert.ok(notSwitches.includes(name), name);
  const off = await hubWith("developer", { env: rigEnv });
  assert.ok(!("printWatch" in (await off.app.inject({ url: "/system/features", headers: hub })).json()));
  for (const [method, url] of [["GET", "/printer/watch"], ["GET", "/printer/watch/frame"], ["GET", "/printer/watch/next"], ["POST", "/printer/watch/0123456789abcdef/verdict"]] as const) {
    const reply = await off.app.inject({ method, url, headers: jarvis, ...(method === "POST" ? { payload: failed } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, printWatchOff], url);
  }
  await off.app.close();
  const none = await buildApp({ logger: false, loginSessions: testSessions(), config: readConfig(fewest) });
  assert.deepEqual((await none.inject({ url: "/printer/watch", headers: jarvis })).json(), printerOff);
  await none.close();
  const lit = await hubWith();
  assert.equal((await lit.app.inject({ url: "/system/features", headers: hub })).json().printWatch, true);
  await lit.app.close();
});

test("the desk is Jarvis's alone: the hub's token, the phone's login, the wall and no token can't take a picture or answer one, and his token still can't read the camera", async () => {
  const { app, rig } = await hubWith();
  await printing(rig);
  await shown(rig, 1, 2000);
  for (const who of [{ headers: hub }, { cookies: phone }]) {
    const next = await app.inject({ url: "/printer/watch/next", ...who });
    assert.deepEqual([next.statusCode, next.json()], [403, watchForJarvis]);
    const answer = await app.inject({ method: "POST", url: "/printer/watch/0123456789abcdef/verdict", ...who, payload: failed });
    assert.deepEqual([answer.statusCode, answer.json()], [403, watchForJarvis]);
  }
  for (const url of ["/printer/watch", "/printer/watch/next", "/printer/watch/frame"]) assert.deepEqual([(await app.inject({ url, headers: wall })).statusCode, (await app.inject({ url })).statusCode], [401, 401], url);
  for (const url of ["/printer/camera", "/printer/camera/last", "/printer/prints/0123456789ab/frame", "/printer/lapse", "/printer/watch/frame"]) {
    const reply = await app.inject({ url, headers: jarvis });
    assert.deepEqual([reply.statusCode, reply.json()], [403, cameraCallers], `${url}: the desk is the camera's one door for him`);
  }
  assert.equal((await app.inject({ url: "/printer/watch/frame", headers: hub })).statusCode, 403);
  const taken = await app.inject({ url: "/printer/watch/next", headers: jarvis });
  assert.equal(taken.statusCode, 200, "the picture was still waiting: nobody else took it");
  const look = taken.json() as { look: string; photo: string; layer: number; layers: number };
  assert.deepEqual(Object.keys(look).sort(), ["layer", "layers", "look", "photo"]);
  assert.match(look.look, /^[0-9a-f]{16}$/);
  assert.ok([0, 1].some((index) => Buffer.from(look.photo, "base64").equals(cameraPicture(index))), "the camera's own picture, whole");
  assert.equal(taken.headers["cache-control"], "no-store");
  for (const bad of [{}, { verdict: "failed" }, { verdict: "failed", sure: 1, action: "stop" }, { verdict: "stop", sure: 1 }]) assert.deepEqual((await app.inject({ method: "POST", url: `/printer/watch/${look.look}/verdict`, headers: jarvis, payload: bad })).json(), verdictShape);
  assert.deepEqual((await app.inject({ method: "POST", url: "/printer/watch/ffffffffffffffff/verdict", headers: jarvis, payload: failed })).json(), noSuchLook);
  assert.deepEqual((await app.inject({ method: "POST", url: "/printer/watch/nope/verdict", headers: jarvis, payload: failed })).json(), noSuchLook);
  assert.deepEqual((await app.inject({ method: "POST", url: `/printer/watch/${look.look}/verdict`, headers: jarvis, payload: { verdict: "fine", sure: 0.9 } })).json(), { done: true });
  assert.equal((await app.inject({ method: "POST", url: `/printer/watch/${look.look}/verdict`, headers: jarvis, payload: failed })).statusCode, 404, "once");
  await app.close();
});

test("in Developer Mode two sure failed verdicts on different pictures pause the print, ping the phone with a link and no picture, and post one event; nothing is ever stopped", async () => {
  const { app, rig, pings, posted } = await hubWith("developer");
  await printing(rig);
  await shown(rig, 1, 2000);
  const first = (await app.inject({ url: "/printer/watch/next", headers: jarvis })).json() as { look: string };
  assert.deepEqual((await worked(rig, app.inject({ method: "POST", url: `/printer/watch/${first.look}/verdict`, headers: jarvis, payload: failed }))).json(), { done: true });
  const card = (await app.inject({ url: "/printer/watch", cookies: phone })).json();
  assert.deepEqual([card.on, card.state, card.acted, card.proof, card.last.verdict, card.last.kind, /^\d\d:\d\d$/.test(card.last.clock), card.today, card.mostADay], [true, "watching", null, false, "failed", "spaghetti", true, 1, 150]);
  assert.deepEqual([pings.length, rig.parts.watch.facts().link?.printer?.state], [0, "printing"], "one verdict does nothing");
  await shown(rig, 2, confirmMs + 1000);
  const second = await app.inject({ url: "/printer/watch/next", headers: jarvis });
  assert.equal(second.statusCode, 200);
  assert.ok(Buffer.from(second.json().photo, "base64").equals(cameraPicture(2)), "a newer picture");
  await worked(rig, app.inject({ method: "POST", url: `/printer/watch/${second.json().look}/verdict`, headers: jarvis, payload: failed }));
  await rig.run(3000);
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "paused");
  const sent = rig.standIn.seen().commands.filter((command) => command !== "pushall" && command !== "get_version" && command !== "ledctrl");
  assert.deepEqual(sent, ["pause"], "paused once, and never stopped or resumed");
  assert.equal(pings.length, 1);
  assert.deepEqual([pings[0]?.title, pings[0]?.click, pings[0]?.urgent ?? false], ["Print paused by Jarvis", appLinks.printer, false]);
  assert.doesNotMatch(JSON.stringify(pings[0]), /\/9j\/|\/api\/|attach|hook/, "no picture, no address of one and no file name leaves the house");
  assert.deepEqual(posted.filter((kind) => kind === "print.watch.paused"), ["print.watch.paused"]);
  const after = (await app.inject({ url: "/printer/watch", cookies: phone })).json();
  assert.deepEqual([after.state, after.acted, after.proof], ["acted", "paused", true]);
  const proof = await app.inject({ url: "/printer/watch/frame", cookies: phone });
  assert.deepEqual([proof.statusCode, proof.headers["content-type"], proof.headers["cache-control"], proof.rawPayload.equals(cameraPicture(2))], [200, "image/jpeg", "no-store", true]);
  for (let rounds = 0; rounds < 12; rounds++) await shown(rig, rounds % 3, 60_000);
  assert.deepEqual([pings.length, rig.standIn.seen().commands.filter((command) => command === "pause" || command === "stop" || command === "resume")], [1, ["pause"]], "it never acts twice for one print and never resumes it");
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "paused");
  await app.close();
});

test("bound to the cloud the printer refuses the pause, so the hub only pings, urgently, and the print carries on", async () => {
  const { app, rig, pings, posted } = await hubWith("cloud");
  await printing(rig);
  await shown(rig, 1, 2000);
  const first = (await app.inject({ url: "/printer/watch/next", headers: jarvis })).json() as { look: string };
  await worked(rig, app.inject({ method: "POST", url: `/printer/watch/${first.look}/verdict`, headers: jarvis, payload: failed }));
  await shown(rig, 2, confirmMs + 1000);
  const second = (await app.inject({ url: "/printer/watch/next", headers: jarvis })).json() as { look: string };
  await worked(rig, app.inject({ method: "POST", url: `/printer/watch/${second.look}/verdict`, headers: jarvis, payload: failed }));
  await rig.run(3000);
  assert.equal(rig.parts.watch.facts().link?.printer?.state, "printing");
  assert.deepEqual([pings.length, pings[0]?.title, pings[0]?.urgent, pings[0]?.click], [1, "The print looks like it has failed", true, appLinks.printer]);
  assert.deepEqual(posted.filter((kind) => kind === "print.watch.paused"), [], "no event for a pause it didn't make");
  assert.equal(rig.standIn.seen().commands.includes("stop"), false);
  assert.equal(rig.parts.watch.facts().link?.mode.control.state, "refused");
  assert.equal((await app.inject({ url: "/printer/watch", cookies: phone })).json().acted, "pinged");
  await app.close();
});

test("in guest mode and while locked down there are no looks: nothing is handed to Jarvis, the card is blank and a verdict is refused", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, rig, pings } = await hubWith("developer", { lockdown });
  await printing(rig);
  await shown(rig, 1, 2000);
  const first = (await app.inject({ url: "/printer/watch/next", headers: jarvis })).json() as { look: string };
  await worked(rig, app.inject({ method: "POST", url: `/printer/watch/${first.look}/verdict`, headers: jarvis, payload: failed }));
  await shown(rig, 2, confirmMs + 1000);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.equal((await app.inject({ url: "/printer/watch/next", headers: jarvis })).statusCode, 204, "a picture was waiting, and a guest in the house means it isn't sent");
  const blank = (await app.inject({ url: "/printer/watch", cookies: phone })).json();
  assert.deepEqual([blank.guest, blank.state, blank.last, blank.acted, blank.proof, blank.today], [true, "idle", null, null, false, 0]);
  assert.equal((await app.inject({ url: "/printer/watch/frame", cookies: phone })).statusCode, 409);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  await shown(rig, 2, confirmMs + 2000);
  const waiting = (await app.inject({ url: "/printer/watch/next", headers: jarvis })).json() as { look: string };
  assert.match(waiting.look, /^[0-9a-f]{16}$/);
  state.locked = true;
  const refused = await app.inject({ method: "POST", url: `/printer/watch/${waiting.look}/verdict`, headers: jarvis, payload: failed });
  assert.deepEqual([refused.statusCode, refused.json()], [423, printerLocked]);
  assert.equal((await app.inject({ url: "/printer/watch/next", headers: jarvis })).statusCode, 204);
  assert.equal((await app.inject({ url: "/printer/watch", cookies: phone })).statusCode, 423);
  assert.equal((await app.inject({ url: "/printer/watch/frame", cookies: phone })).statusCode, 423);
  assert.deepEqual([pings.length, rig.standIn.seen().commands.includes("pause")], [0, false], "a verdict that arrives while locked changes nothing");
  state.locked = false;
  assert.deepEqual((await app.inject({ url: "/printer/watch/frame", cookies: phone })).json(), noProof);
  await app.close();
});
