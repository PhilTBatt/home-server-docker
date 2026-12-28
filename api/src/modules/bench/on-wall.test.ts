import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { sessionsOn, testPhone, testSessions } from "../auth/test-phone.js";
import { sweepMs } from "../benchcam/routes.js";
import { setUpBenchCamera } from "../benchcam/setup.js";
import type { BenchGlance } from "../benchcam/types.js";
import { thatsIt } from "../benchcam/words.js";
import { noteMs, tickedMs } from "../guides/bench-wall.js";
import { createWalk, type Walk, type WalkView } from "../guides/walk.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { createBuildOnWall, wallLookMost, wallNeedMost, wallSawMost } from "./on-wall.js";

const apps: { close(): Promise<unknown> }[] = [];
after(async () => {
  for (const app of apps) await app.close();
});

const rails = { top: { x: 0.1, y: -0.2 }, bottom: { x: 0, y: 0 } };
const watching: BenchGlance = { mode: "board", camera: "on", trouble: null, board: "full", rails, frameAt: 900, verdict: null, stop: null };

function rig(more: Partial<WalkView> = {}) {
  let glance: BenchGlance | null = null;
  let at = 1_000;
  let stirred = 0;
  const asked: boolean[] = [];
  const walk = createWalk({ now: () => at });
  walk.start("door");
  while (walk.open()?.mark?.part !== "pico1") walk.move("next");
  const seen: Walk = { ...walk, open: () => { const open = walk.open(); return open === null ? null : { ...open, ...more }; } };
  const build = createBuildOnWall({ walk: seen, glance: (wanted) => { asked.push(wanted); return glance; }, changed: () => void (stirred += 1), now: () => at });
  return { walk, build, asked, is: (next: BenchGlance | null) => { glance = next; build.look(); }, on: (ms: number) => { at += ms; build.look(); }, stirred: () => stirred };
}

test("the page's build carries the step's kind, what to pick up and its holes, with every word cleaned and kept short", () => {
  const { walk, build } = rig();
  const open = walk.open() as WalkView;
  assert.deepEqual(build.read(false), { kind: open.kind, need: open.need, mark: open.mark, live: null, note: null, saw: null });
  assert.deepEqual([open.kind, open.need?.kind, open.mark?.part], ["part", "pico", "pico1"]);
  const long = rig({ need: { kind: "wire", name: `A\u0000 \u202e<b>${"n".repeat(90)}`, look: `l\u200b ${"l".repeat(300)}`, colour: "red" } });
  const need = long.build.read(false)?.need;
  assert.deepEqual([need?.name.length, need?.look.length, need?.colour], [wallNeedMost, wallLookMost, "red"]);
  assert.ok(need?.name.startsWith("A <b>n"), "data, drawn as the letters it is");
  assert.equal(rig({ need: { kind: "wire", name: "\u200b", look: "" } }).build.read(false)?.need, null);
  long.is({ ...watching, verdict: { key: open.key, verdict: { kind: "wrong", what: "end", hole: "b14", want: "b15", colour: "blue" }, say: "s".repeat(300), at: 1_000 } });
  assert.deepEqual([long.build.read(false)?.saw?.say.length, long.build.read(false)?.saw?.hole], [wallSawMost, "b14"]);
});

test("the long ask is stirred the moment the picture starts or stops, a tick or a wrong end comes or goes, or the note does, and never by a new picture", () => {
  const { walk, build, is, on, stirred } = rig();
  is(null);
  assert.deepEqual([build.moves(), stirred()], [0, 0]);
  is(watching);
  assert.deepEqual([build.moves(), stirred()], [1, 1], "it starts");
  for (const frameAt of [1_100, 1_200, 1_300]) is({ ...watching, frameAt, rails: { ...rails, top: { x: frameAt / 10_000, y: 0 } } });
  assert.equal(build.moves(), 1, "a picture a second isn't a page a second");
  const wrong: BenchGlance = { ...watching, verdict: { key: (walk.open() as WalkView).key, verdict: { kind: "wrong", what: "end", hole: "b14", want: "b15", colour: "blue" }, say: "Example.", at: 1_000 } };
  is(wrong);
  assert.equal(build.moves(), 2);
  is({ ...wrong, verdict: { ...(wrong.verdict as NonNullable<BenchGlance["verdict"]>), verdict: { kind: "ticked" }, say: thatsIt } });
  assert.equal(build.moves(), 3);
  on(tickedMs);
  assert.equal(build.moves(), 3);
  on(1);
  assert.equal(build.moves(), 4, "the tick's over");
  is({ ...watching, camera: "lost" });
  assert.deepEqual([build.moves(), build.read(false)?.note], [5, "lost"]);
  is(null);
  assert.deepEqual([build.moves(), build.read(false)?.note], [6, "stopped"]);
  on(noteMs + 1);
  assert.deepEqual([build.moves(), build.read(false)?.note, stirred()], [7, null, 7]);
});

test("only the wall's own read asks the phone for pictures, and only for one it's about to show, and a guest's page never asks the bench at all", () => {
  const { walk, build, asked, is } = rig();
  is(watching);
  assert.deepEqual(asked, [false]);
  assert.notEqual(build.read(false)?.live, null);
  assert.deepEqual(asked, [false, false, true]);
  const guest = build.read(true);
  assert.deepEqual([guest?.kind, guest?.live, guest?.note, guest?.saw, asked.length], ["part", null, null, null, 3]);
  for (const other of [{ ...watching, mode: "piece", board: null }, { ...watching, camera: "finding" }, { ...watching, camera: "lost" }, { ...watching, board: "half" }, null] as const) {
    is(other);
    asked.length = 0;
    assert.equal(build.read(false)?.live, null);
    assert.equal(asked.includes(true), false, `${other?.mode} ${other?.camera} ${other?.board}: the TV shows no picture, so the phone's asked for none`);
  }
  walk.close();
  assert.equal(build.read(false), null, "nothing open, nothing of it");
  walk.begin({ what: "pc", id: "pc-1", title: "Example PC", steps: [{ id: "one", short: "One", say: "One.", done: "One." }] });
  assert.equal(build.read(false), null, "a PC isn't a board");
});

test("the camera says so the moment it stops, and once a second besides, so a tick that's had its time goes by itself", async () => {
  const app = Fastify();
  apps.push(app);
  let told = 0;
  const { desk } = setUpBenchCamera(app, { prefix: "/benchcam", on: true, walk: createWalk(), looksOn: false, jarvisToken: true, origins: [], guest: () => false, locked: () => false, ownerOf: async () => "someone", changed: () => void (told += 1) });
  desk.start("board", "someone", false, Date.now());
  desk.stop(Date.now());
  assert.equal(told, 1);
  await app.ready();
  await new Promise((resolve) => setTimeout(resolve, sweepMs + 200));
  assert.ok(told >= 2);
});

const settings = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", PRIVACY: "on", PRIVACY_FORGET: "on", LOCKDOWN: "on", LOGIN_GUARD: "off", MODES: "on", ...sessionsOn };
const wall = { authorization: `Bearer ${settings.WALL_TOKEN}` };
const jarvis = { authorization: `Bearer ${settings.JARVIS_API_TOKEN}` };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const phone = { headers: own, cookies: testPhone };
async function hub(more: Record<string, string> = {}) {
  const config = readConfig({ ...settings, ...more });
  const folder = await mkdtemp(join(tmpdir(), "bench-wall-"));
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  const app = await buildApp({ logger: false, config, modes, lockdown, circuitsFile: join(folder, "circuits.json"), benchBuildsFile: join(folder, "bench-builds.json"), pcFile: join(folder, "pc.json"), opensFile: join(folder, "app-opens.json"), workshopLogDir: folder, modelsDir: folder, loginSessions: testSessions() });
  apps.push(app);
  const page = async () => {
    const reply = await app.inject({ url: "/wall/look/bench", headers: wall });
    assert.equal(reply.statusCode, 200, reply.body);
    return reply.json().tabs.find((tab: { id: string }) => tab.id === "bench").body.draw;
  };
  const picture = async (who: object = { headers: wall }) => (await app.inject({ url: "/benchcam/frame?t=7", ...who })).statusCode;
  const ask = async (rev: number) => (await app.inject({ url: `/wall/bench/look?after=${rev}`, headers: wall })).json();
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", ...phone, payload: { guide: "door" } })).statusCode, 201);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", ...phone, payload: { to: "step", step: 3 } })).json().open.mark.part, "pico1");
  return { app, modes, lockdown, page, picture, ask };
}

test("from the phone's camera to the wall and back: the page is asked for again at once, a picture never does that, and guests, Jarvis and a lockdown get none of it", async () => {
  const { app, modes, lockdown, page, picture, ask } = await hub({ BENCH_CAMERA: "on" });
  const first = await page();
  assert.deepEqual([first.thing, first.build.kind, first.build.need.kind, first.build.live, first.build.note, first.build.saw], ["circuit", "part", "pico", null, null, null]);
  const { session } = (await app.inject({ method: "POST", url: "/benchcam/start", ...phone, payload: { mode: "board" } })).json();
  const seen = (more: object = {}) => app.inject({ method: "POST", url: "/benchcam/seen", ...phone, payload: { session, camera: "on", trouble: null, board: "full", rails, verdict: null, tapped: null, answer: null, ...more } });
  let { rev, key } = await ask(-1);
  const next = async (step: () => Promise<unknown>) => {
    const from = Date.now();
    const held = ask(rev);
    await new Promise((resolve) => setImmediate(resolve));
    await step();
    const got = await held;
    assert.ok(Date.now() - from < 2_000, "the ask came back by itself, not when its wait ran out");
    assert.ok(got.rev > rev);
    const was = key;
    ({ rev, key } = got);
    return was === got.key ? "camera" : "step";
  };
  assert.equal(await next(() => seen()), "camera");
  assert.equal((await seen()).json().wanted, false, "the wall hasn't read the page yet, so the phone sends no pictures");
  const on = await page();
  assert.deepEqual([on.build.live.board, on.build.live.rails, on.key], ["full", rails, first.key]);
  assert.equal((await seen()).json().wanted, true);
  const frame = () => app.inject({ method: "PUT", url: "/benchcam/frame", headers: { ...own, "content-type": "image/jpeg" }, cookies: testPhone, payload: madeJpeg() });
  assert.equal((await frame()).statusCode, 204);
  await seen();
  assert.equal((await ask(-1)).rev, rev, "a new picture moves nothing");
  assert.deepEqual([await picture(), await picture(phone), await picture({ headers: jarvis }), await picture({ headers: { authorization: `Bearer ${settings.API_TOKEN}` } })], [200, 200, 403, 403]);
  assert.equal(await next(() => seen({ verdict: { key: on.key, verdict: { kind: "ticked" } } })), "step");
  const ticked = await page();
  assert.deepEqual([ticked.at, ticked.build.saw], [4, { kind: "ticked", say: thatsIt, hole: null, want: null }]);
  assert.equal(await next(() => seen({ camera: "lost", trouble: "moved" })), "camera");
  const lost = await page();
  assert.deepEqual([lost.build.live, lost.build.note], [null, "lost"]);
  assert.equal(await next(() => seen()), "camera");
  assert.equal((await app.inject({ url: "/wall/look/bench", headers: jarvis })).statusCode, 403);
  const his = await app.inject({ url: "/bench", headers: jarvis });
  assert.deepEqual([his.statusCode, /"(?:live|saw|note|frameAt)"/.test(his.body)], [200, false]);
  assert.equal(await next(() => app.inject({ method: "POST", url: "/benchcam/stop", ...phone, payload: { session } })), "camera");
  assert.equal((await page()).build.note, "stopped");
  await modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  const guest = await page();
  assert.deepEqual([guest.build.kind, guest.build.live, guest.build.note, guest.build.saw], ["part", null, null, null]);
  assert.notEqual(await picture(), 200);
  await modes.set({ mode: "normal", by: "phone", until: null }, new Date());
  await lockdown.lock("phone", new Date());
  assert.deepEqual([(await app.inject({ url: "/wall/look/bench", headers: wall })).statusCode, await picture()], [423, 423]);
});

test("while the TV has only a step's words, or the parts laid out, the phone's asked for no pictures", async () => {
  const { app, page } = await hub({ BENCH_CAMERA: "on" });
  const move = (payload: object) => app.inject({ method: "POST", url: "/guides/open/move", ...phone, payload });
  const wanted = async () => {
    const { session } = (await app.inject({ method: "POST", url: "/benchcam/start", ...phone, payload: { mode: "board" } })).json();
    const seen = async () => (await app.inject({ method: "POST", url: "/benchcam/seen", ...phone, payload: { session, camera: "on", trouble: null, board: "full", rails, verdict: null, tapped: null, answer: null } })).json().wanted;
    await seen();
    const draw = await page();
    return [draw.thing, draw.apart, await seen()];
  };
  assert.deepEqual(await wanted(), ["circuit", false, true]);
  await move({ to: "apart" });
  assert.deepEqual(await wanted(), ["circuit", true, false]);
  assert.equal((await app.inject({ method: "POST", url: "/guides/open", ...phone, payload: { guide: "shortcut-pad" } })).statusCode, 201);
  assert.deepEqual(await wanted(), ["words", false, false]);
});

test("with the bench camera switched off the page still says what to pick up and where, and nothing of a camera", async () => {
  const { page, picture } = await hub();
  const { build } = await page();
  assert.deepEqual([build.kind, build.mark.part, build.live, build.note, build.saw, await picture()], ["part", "pico1", null, null, null, 404]);
});
