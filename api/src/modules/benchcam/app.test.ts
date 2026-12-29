import assert from "node:assert/strict";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { after, test } from "node:test";
import { buildApp, wallTokenRoutes } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createLoginSessions } from "../auth/sessions.js";
import { sessionsOn, testPhone, testSessions } from "../auth/test-phone.js";
import { wallLockedOut } from "../lockdown/gate.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { madeJpeg } from "../notebook/stand-in.js";
import { londonDayOf } from "../rtt/clock.js";
import { hubSettings } from "../settings/registry.js";
import { benchOff, benchAskers, benchCircuitReaders, benchForJarvis, benchFrameRead, benchFromPhone, benchGuest, benchLocked, benchLooker, benchPictures, benchTaken, lookHeader, mostFrameBytes, mostLookBytes, notYourBench, sessionHeader } from "./routes.js";
import { flatSize, lookScale } from "./flat.js";
import { createLookCount } from "./looks.js";
import { benchNote } from "./setup.js";
import { nothingWrong } from "./test-rig.js";
import type { LookPost, SeenPost } from "./types.js";
import * as words from "./words.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const looksOn = { CIRCUITS_PHOTO_CHECK: "on", ...sessionsOn };
const secret = Buffer.from("EXAMPLE-PICTURE-OF-A-DESK-0123456789", "latin1");
const squared = flatSize("half", lookScale.half);
const picture = madeJpeg({ width: squared.width, height: squared.height, scan: secret, comment: true });

type Made = { settings?: Record<string, string>; guest?: boolean; locked?: boolean; stream?: Writable; looked?: string };
const apps: { close(): Promise<unknown> }[] = [];
after(async () => {
  for (const app of apps) await app.close();
});

const picoStep = 3;

async function made(options: Made = {}) {
  const settings: Record<string, string> = { ...fewest, ...sessionsOn, MODES: "on", LOCKDOWN: "on", BENCH_CAMERA: "on", ...options.settings };
  const config = readConfig(settings);
  const folder = await mkdtemp(join(tmpdir(), "bench-app-"));
  const benchLooksFile = join(folder, "bench-looks.json");
  if (options.looked !== undefined) await writeFile(benchLooksFile, options.looked);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(folder) });
  await lockdown.load();
  const app = await buildApp({ logger: options.stream === undefined ? false : ({ ...quietLogger, stream: options.stream } as QuietLogger & { stream: Writable }), config, modes, lockdown, circuitsFile: join(folder, "circuits.json"), benchBuildsFile: join(folder, "builds.json"), benchLooksFile, workshopLogDir: folder, loginSessions: config.login.sessions === true ? testSessions() : undefined });
  apps.push(app);
  const cookies = config.login.sessions === true ? testPhone : { hub_token: fewest.API_TOKEN };
  const phone = { headers: own, cookies };
  const guest = (on: boolean) => modes.set({ mode: on ? "guest" : "normal", by: "phone", until: null }, new Date());
  let session = "";
  const start = async (more: object = {}) => {
    const reply = await app.inject({ method: "POST", url: "/benchcam/start", ...phone, payload: { mode: "board", ...more } });
    if (reply.statusCode === 200) session = reply.json().session;
    return reply;
  };
  const seen = (more: Partial<SeenPost> = {}) => app.inject({ method: "POST", url: "/benchcam/seen", ...phone, payload: { session, camera: "on", trouble: null, board: "half", rails: null, verdict: null, tapped: null, answer: null, ...more } });
  const frame = (payload: Buffer = picture) => app.inject({ method: "PUT", url: "/benchcam/frame", headers: { ...own, "content-type": "image/jpeg" }, cookies, payload });
  const look = (more: Partial<LookPost> = {}, payload: Buffer = picture) => app.inject({ method: "POST", url: "/benchcam/look", headers: { ...own, "content-type": "image/jpeg", [lookHeader]: Buffer.from(JSON.stringify({ session, ask: "step", key: null, by: "asked", request: null, ...more })).toString("base64url") }, cookies, payload });
  const build = async (guide = "door") => {
    const opened = await app.inject({ method: "POST", url: "/guides/open", ...phone, payload: { guide } });
    if (opened.statusCode === 201) await app.inject({ method: "POST", url: "/guides/open/move", ...phone, payload: { to: "step", step: picoStep } });
    return opened;
  };
  return { app, phone, cookies, folder, guest, lockdown, start, seen, frame, look, build, id: () => session };
}

const every: [string, string, object | undefined][] = [
  ["GET", "/benchcam", undefined], ["GET", "/benchcam/circuit", undefined], ["GET", "/benchcam/frame", undefined], ["GET", "/benchcam/next", undefined], ["GET", "/benchcam/look/next", undefined],
  ["POST", "/benchcam/start", { mode: "board" }], ["POST", "/benchcam/seen", {}], ["POST", "/benchcam/stop", {}], ["PUT", "/benchcam/frame", {}], ["POST", "/benchcam/ask", { ask: "point" }], ["POST", "/benchcam/wait", { on: true }], ["POST", "/benchcam/wanted", {}], ["POST", "/benchcam/look", {}], ["POST", "/benchcam/look/0123456789abcdef/answer", { failed: "too-slow" }],
];

test("with the switch on the bench camera's in the features, and every one of its routes is in the list these tests walk", async () => {
  const { app } = await made();
  assert.equal((await app.inject({ url: "/system/features", headers: hub })).json().benchCamera, true);
  await app.ready();
  const printed = app.printRoutes({ commonPrefix: false });
  const at = printed.indexOf("bench");
  assert.ok(at > 0);
  for (const [method, url] of every) assert.equal(app.hasRoute({ method: method as never, url: url === "/benchcam" ? "/benchcam/" : url.replace("0123456789abcdef", ":look") }), true, `${method} ${url}`);
});

test("with BENCH_CAMERA off, or not there, no camera session can start: every route says so to whoever may ask, and the walk-through goes on without it", async () => {
  for (const settings of [{ BENCH_CAMERA: "off" }, { BENCH_CAMERA: "" }]) {
    const { app, phone, build, look } = await made({ settings: { ...looksOn, ...settings } });
    assert.equal("benchCamera" in (await app.inject({ url: "/system/features", headers: hub })).json(), false);
    for (const [method, url, payload] of every) {
      const who = /next|answer|wanted/.test(url) ? { headers: jarvis } : phone;
      const reply = await app.inject({ method: method as never, url, ...who, ...(payload === undefined ? {} : { payload }) });
      assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The bench camera is switched off: set BENCH_CAMERA to on in api/.env", off: true }], `${method} ${url}`);
    }
    for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ url: "/benchcam", headers })).statusCode, (await app.inject({ url: "/benchcam", headers })).json().off], [404, true]);
    assert.deepEqual([(await app.inject({ url: "/benchcam/frame", headers: wall })).statusCode, (await app.inject({ url: "/benchcam/frame", headers: jarvis })).statusCode], [404, 403], "the wall hears it's off, and nobody new may ask");
    assert.equal((await look()).statusCode, 404);
    assert.equal((await build("room")).statusCode, 201);
    assert.equal((await app.inject({ method: "POST", url: "/guides/open/move", ...phone, payload: { to: "next" } })).json().open.step, picoStep + 1);
    assert.equal((await app.inject({ method: "POST", url: "/guides/open/without", ...phone, payload: { said: "a red wire" } })).statusCode, 200);
    assert.equal((await app.inject({ url: "/bench", ...phone })).json().draw.circuit.parts.length, 4, "the page draws the board from the workbench instead");
  }
});

test("BENCH_CAMERA is off unless it says on, needs nothing else, takes no other word and is in the settings list, for the phone to turn either way", () => {
  for (const off of [{}, { BENCH_CAMERA: "off" }, { BENCH_CAMERA: "" }]) assert.equal("benchCamera" in readConfig({ ...fewest, ...off }), false);
  assert.deepEqual(readConfig({ ...fewest, BENCH_CAMERA: "on" }).benchCamera, { on: true });
  assert.deepEqual(readConfig({ ...fewest, BENCH_CAMERA: "on", JARVIS_API_TOKEN: "", LOGIN_SESSIONS: "off" }).benchCamera, { on: true });
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...fewest, BENCH_CAMERA: value }), /BENCH_CAMERA/);
  assert.deepEqual(hubSettings.find((one) => one.key === "BENCH_CAMERA"), { key: "BENCH_CAMERA", name: "Jarvis watching a build through your phone", category: "phone", phone: "both" });
});

test("who may do what, for every caller on every route", async () => {
  const { app, phone, cookies } = await made({ settings: looksOn });
  const may: Record<string, { words: object; login: boolean; elsewhere: boolean; jarvis: boolean; hub: boolean; wall: boolean }> = {
    "GET /benchcam": { words: {}, login: true, elsewhere: true, jarvis: true, hub: true, wall: false },
    "GET /benchcam/circuit": { words: benchCircuitReaders, login: true, elsewhere: true, jarvis: false, hub: false, wall: false },
    "GET /benchcam/frame": { words: benchPictures, login: true, elsewhere: true, jarvis: false, hub: false, wall: true },
    "GET /benchcam/next": { words: benchForJarvis, login: false, elsewhere: false, jarvis: true, hub: false, wall: false },
    "GET /benchcam/look/next": { words: benchLooker, login: false, elsewhere: false, jarvis: true, hub: false, wall: false },
    "POST /benchcam/start": { words: benchFromPhone, login: true, elsewhere: false, jarvis: false, hub: false, wall: false },
    "POST /benchcam/seen": { words: benchFromPhone, login: true, elsewhere: false, jarvis: false, hub: false, wall: false },
    "POST /benchcam/stop": { words: benchFromPhone, login: true, elsewhere: false, jarvis: false, hub: false, wall: false },
    "PUT /benchcam/frame": { words: benchFromPhone, login: true, elsewhere: false, jarvis: false, hub: false, wall: false },
    "POST /benchcam/ask": { words: benchAskers, login: true, elsewhere: false, jarvis: true, hub: false, wall: false },
    "POST /benchcam/wait": { words: benchAskers, login: true, elsewhere: false, jarvis: true, hub: false, wall: false },
    "POST /benchcam/wanted": { words: benchForJarvis, login: false, elsewhere: false, jarvis: true, hub: false, wall: false },
    "POST /benchcam/look": { words: benchFromPhone, login: true, elsewhere: false, jarvis: false, hub: false, wall: false },
    "POST /benchcam/look/0123456789abcdef/answer": { words: benchLooker, login: false, elsewhere: false, jarvis: true, hub: false, wall: false },
  };
  const elsewhere = { origin: "https://evil.example", "sec-fetch-site": "cross-site" };
  for (const [method, url, payload] of every) {
    const rule = may[`${method} ${url}`];
    assert.ok(rule !== undefined, `${method} ${url}`);
    const send = async (who: { headers?: Record<string, string>; cookies?: Record<string, string> }) => {
      if (url === "/benchcam/look/next" && who.headers === jarvis) return { statusCode: 204, body: "" };
      return app.inject({ method: method as never, url, headers: who.headers ?? {}, cookies: who.cookies ?? {}, ...(payload === undefined ? {} : { payload }) });
    };
    const check = async (who: string, sent: Parameters<typeof send>[0], allowed: boolean, refused: 401 | 403) => {
      const reply = await send(sent);
      if (allowed) assert.ok(reply.statusCode !== 401 && reply.statusCode !== 403, `${who}: ${method} ${url} gave ${reply.statusCode}`);
      else assert.equal(reply.statusCode, refused, `${who}: ${method} ${url}`);
      if (!allowed && refused === 403) assert.deepEqual(JSON.parse(reply.body), rule.words, `${who}: ${method} ${url}`);
    };
    await check("the phone", phone, rule.login, 403);
    await check("the phone's login from another site", { headers: elsewhere, cookies }, rule.elsewhere, 403);
    await check("the phone's login with no origin", { cookies }, rule.elsewhere, 403);
    await check("Jarvis", { headers: jarvis }, rule.jarvis, 403);
    await check("the hub's token", { headers: hub }, rule.hub, 403);
    await check("the wall", { headers: wall }, rule.wall, 401);
    await check("the wall's cookie", { cookies: { wall_token: fewest.WALL_TOKEN } }, rule.wall, 401);
    await check("the hub's token as a cookie", { headers: own, cookies: { hub_token: fewest.API_TOKEN } }, false, 401);
    await check("nobody", { headers: own }, false, 401);
  }
  assert.deepEqual([...wallTokenRoutes].filter((route) => route.includes("/benchcam")), [benchFrameRead]);
});

test("the picture goes from the phone to the phone and the wall only, cleaned, never kept on disk, and never to Jarvis or the hub's token", async () => {
  const { app, phone, folder, start, seen, frame, build } = await made();
  assert.equal((await frame()).statusCode, 404, "no camera, no picture");
  await build();
  assert.equal((await start()).statusCode, 200);
  await seen();
  assert.equal((await frame()).statusCode, 204);
  for (const who of [phone, { headers: wall }]) {
    const got = await app.inject({ url: "/benchcam/frame?t=12345", ...who });
    assert.equal(got.statusCode, 200);
    assert.deepEqual([got.headers["content-type"], got.headers["cache-control"], got.headers["x-content-type-options"], got.headers["content-security-policy"]], ["image/jpeg", "no-store", "nosniff", "default-src 'none'; sandbox"]);
    assert.match(got.rawPayload.toString("latin1"), /EXAMPLE-PICTURE/);
    assert.doesNotMatch(got.rawPayload.toString("latin1"), /Exif|GPS|made-up phone|comment/);
  }
  for (const headers of [hub, jarvis]) {
    const refused = await app.inject({ url: "/benchcam/frame", headers });
    assert.deepEqual([refused.statusCode, refused.json()], [403, benchPictures]);
    assert.doesNotMatch((await app.inject({ url: "/benchcam", headers })).body, /EXAMPLE-PICTURE|base64|jpeg/);
  }
  assert.equal((await frame(Buffer.from("not a picture"))).statusCode, 415);
  assert.equal((await frame(Buffer.concat([picture, Buffer.from("more")]))).statusCode, 415);
  assert.equal((await frame(madeJpeg({ scan: Buffer.alloc(mostFrameBytes, 1) }))).statusCode, 413);
  assert.deepEqual((await readdir(folder)).filter((name) => /bench|jpg|frame/.test(name)), []);
  assert.equal((await app.inject({ method: "POST", url: "/benchcam/stop", ...phone, payload: {} })).statusCode, 204);
  assert.equal((await app.inject({ url: "/benchcam/frame", headers: wall })).statusCode, 404, "gone the moment it stops");
  const after = await seen();
  assert.deepEqual([after.statusCode, after.json()], [404, { error: words.endings.stopped, ended: "stopped" }]);
});

test("a whole step: he starts, sees the step, ticks it, and Jarvis's wait is answered with the next one", async () => {
  const { app, start, seen, build } = await made();
  await build();
  await start();
  const first = (await seen()).json();
  assert.deepEqual([first.step.step, first.step.kind, first.looks, first.jarvis, first.waiting, first.wanted, first.circuit.length], [picoStep, "part", { on: false, usedToday: 0, most: 60, thisBuild: 0 }, { here: false, muted: null }, false, false, 16]);
  assert.deepEqual((await app.inject({ url: "/benchcam/next?muted=yes", headers: jarvis })).json().lines, [], "his first question has no after and gets no old line");
  const opened = (await app.inject({ url: "/benchcam/next?after=0&muted=yes", headers: jarvis })).json();
  assert.deepEqual([opened.lines[0].kind, opened.lines[0].listen], ["opened", true]);
  const waiting = app.inject({ url: `/benchcam/next?after=${opened.last}&muted=no`, headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const ticked = (await seen({ verdict: { key: first.step.key, verdict: { kind: "ticked" } } })).json();
  assert.deepEqual([ticked.step.step, ticked.jarvis], [picoStep + 1, { here: true, muted: false }]);
  const next = (await waiting).json();
  assert.equal(next.lines[0].say, `That's it. ${ticked.step.say}`);
  assert.equal((await app.inject({ url: "/guides/open", headers: jarvis })).json().open.step, picoStep + 1, "the one walk moved");
  const his = (await app.inject({ url: "/benchcam", headers: jarvis })).json();
  assert.deepEqual([his.open, his.step.step, his.circuit.board, his.circuit.parts[0].kind, "wanted" in his], [true, picoStep + 1, "full", "pico", false]);
  assert.deepEqual(["circuit" in (await app.inject({ url: "/benchcam", headers: hub })).json(), JSON.stringify(his).includes("import ")], [false, false]);
  for (const query of ["after=-1", "after=x", "after=1&muted=maybe"]) assert.equal((await app.inject({ url: `/benchcam/next?${query}`, headers: jarvis })).statusCode, 400);
});

test("the phone reads the circuit it's building, with no code in it, and its mark is the one each tick carries", async () => {
  const { app, phone, start, seen, build } = await made();
  await build("room");
  await start();
  const { circuit } = (await seen()).json();
  const read = (await app.inject({ url: "/benchcam/circuit", ...phone })).json();
  assert.deepEqual([read.mark, read.circuit.code], [circuit, ""]);
  assert.ok(read.circuit.wires.length > 5);
  await build("door");
  assert.notEqual((await seen()).json().circuit, circuit);
});

test("Jarvis asks, the phone answers, and he gets the words; with looks off a closer look is refused in words", async () => {
  const { app, start, seen, look, build } = await made();
  assert.deepEqual((await app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point" } })).json(), { error: words.cameraNotOn, say: words.cameraNotOn });
  await build();
  await start();
  await seen();
  const waiting = app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point", said: "is it this one?" } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const { ask } = (await seen()).json();
  assert.equal(ask.ask, "point");
  await seen({ answer: { ask: ask.id, pointed: { holes: [], sure: false }, cannot: null } });
  const answer = await waiting;
  assert.deepEqual([answer.statusCode, answer.json()], [200, { say: words.noFinger, did: "pointed", kind: "step" }]);
  assert.deepEqual((await app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "board" } })).json(), { say: words.lookOff, did: "nothing", kind: "unsure" });
  assert.deepEqual([(await look()).statusCode, (await look()).json()], [404, { error: words.lookOff }]);
  assert.equal((await app.inject({ url: "/benchcam/look/next", headers: hub })).statusCode, 403);
  for (const payload of [{}, { ask: "sing" }, { ask: "point", more: 1 }]) assert.equal((await app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload })).statusCode, 400);
  assert.deepEqual((await app.inject({ method: "POST", url: "/benchcam/wait", headers: jarvis, payload: { on: true } })).json(), { waiting: true, say: words.waitingNow });
  assert.equal((await seen()).json().waiting, true);
  assert.equal((await app.inject({ method: "POST", url: "/benchcam/wait", headers: jarvis, payload: { waiting: true } })).statusCode, 400);
});

test("pointing with nobody answering is over in about four seconds", async () => {
  const { app, start, seen, build } = await made();
  await build();
  await start();
  await seen();
  const began = Date.now();
  const reply = await app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point" } });
  assert.deepEqual(reply.json(), { say: words.noPointer, did: "nothing", kind: "unsure" });
  assert.ok(Date.now() - began >= 3_900 && Date.now() - began < 5_500, `${Date.now() - began} ms`);
});

test("a look goes to Jarvis once with only what it needs, his answer is checked, and the words come back to the one who asked", async () => {
  const { app, start, seen, look, build } = await made({ settings: looksOn });
  await build();
  await start();
  await seen();
  assert.deepEqual([(await look()).statusCode, (await look()).json()], [503, { error: words.failures["no-jarvis"] }], "he isn't there to look");
  await app.inject({ url: "/benchcam/next", headers: jarvis });
  const waiting = app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "step", said: "is that right?" } });
  const taking = app.inject({ url: "/benchcam/look/next", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal((await seen()).json().ask.ask, "step");
  const sent = await look();
  assert.equal(sent.statusCode, 202, sent.body);
  const taken = (await taking).json();
  assert.deepEqual(Object.keys(taken).sort(), ["ask", "circuit", "flat", "height", "look", "mode", "photo", "piece", "request", "since", "step", "width"]);
  assert.deepEqual([taken.look, taken.ask, taken.request, taken.mode, taken.flat, taken.piece, taken.since], [sent.json().look, "step", "is that right?", "board", { board: "half", scale: 44, rails: null }, null, { before: [], now: ["pico1"] }]);
  assert.deepEqual([taken.circuit.parts.length, taken.circuit.wires.length, taken.circuit.parts[0].legs.length], [1, 0, 40], "only what's been placed so far");
  assert.doesNotMatch(Buffer.from(taken.photo, "base64").toString("latin1"), /Exif|GPS|comment/);
  const answer = (payload: object) => app.inject({ method: "POST", url: `/benchcam/look/${taken.look}/answer`, headers: jarvis, payload });
  for (const payload of [{}, { failed: "his own words" }, { answer: nothingWrong, failed: "too-slow" }, { say: "hello" }]) assert.equal((await answer(payload)).statusCode, 400);
  const done = await answer({ answer: { ...nothingWrong, verdict: "wrong", findings: [{ kind: "wrong-way-round", part: "pico1", sure: "high" }] } });
  assert.deepEqual([done.statusCode, done.json()], [200, { done: true, kept: true }]);
  assert.deepEqual((await waiting).json(), { say: "The Pico looks the wrong way round. Pin 1 goes in c1.", did: "looked", kind: "wrong" });
  assert.equal((await answer({ failed: "too-slow" })).statusCode, 404, "answered once");
  assert.deepEqual((await seen()).json().looks, { on: true, usedToday: 1, most: 60, thisBuild: 1 });
  assert.equal((await look({}, madeJpeg({ scan: Buffer.alloc(mostLookBytes, 1) }))).statusCode, 413);
  assert.equal((await look({ key: 999 })).statusCode, 409);
  assert.equal((await look({ session: "0".repeat(32) })).statusCode, 404);
});

test("in guest mode every route is refused, the picture's dropped at once and a waiting question is answered with why", async () => {
  const { app, phone, guest, start, seen, frame, build } = await made();
  await build();
  await start();
  await seen();
  await frame();
  const waiting = app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point" } });
  const lines = app.inject({ url: "/benchcam/next?after=999", headers: jarvis });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await guest(true);
  const look = await app.inject({ url: "/benchcam/frame", headers: wall });
  assert.deepEqual([look.statusCode, look.json()], [409, benchGuest]);
  const answer = await waiting;
  assert.deepEqual([answer.statusCode, answer.json()], [409, { ...benchGuest, say: words.endings.guest }]);
  const next = await lines;
  assert.ok(next.statusCode === 409 || next.json().lines.length === 1, "he's told, or had the opening line already");
  for (const [method, url, payload] of every) {
    const who = /next|answer|wanted/.test(url) ? { headers: jarvis } : phone;
    const reply = await app.inject({ method: method as never, url, ...who, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [409, benchGuest], `${method} ${url}`);
  }
  await guest(false);
  const over = await seen();
  assert.deepEqual([over.statusCode, over.json().ended], [404, "guest"], "it doesn't start again by itself when they've gone");
  assert.equal((await frame()).statusCode, 404);
});

test("guests arriving end it within a second or so even when nobody asks for anything", async () => {
  const { app, guest, start, seen, frame, build } = await made();
  await build();
  await start();
  await seen();
  await frame();
  const waiting = app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point" } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await guest(true);
  const began = Date.now();
  assert.equal((await waiting).json().say, words.endings.guest);
  assert.ok(Date.now() - began < 2_500, `${Date.now() - began} ms`);
});

test("a lockdown ends it on the spot and refuses everything, the wall's token included", async () => {
  const { app, phone, lockdown, start, seen, frame, build } = await made();
  await build();
  await start();
  await seen();
  await frame();
  const waiting = app.inject({ method: "POST", url: "/benchcam/ask", headers: jarvis, payload: { ask: "point" } });
  await new Promise((resolve) => setTimeout(resolve, 20));
  const began = Date.now();
  await lockdown.lock("phone", new Date());
  const answer = await waiting;
  assert.ok(Date.now() - began < 700, `${Date.now() - began} ms`);
  assert.deepEqual([answer.statusCode, answer.json()], [423, { ...benchLocked, say: words.endings.locked }]);
  for (const [method, url, payload] of every) {
    const who = /next|answer|wanted/.test(url) ? { headers: jarvis } : phone;
    const reply = await app.inject({ method: method as never, url, ...who, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, benchLocked], `${method} ${url}`);
  }
  const shown = await app.inject({ url: "/benchcam/frame", headers: wall });
  assert.deepEqual([shown.statusCode, shown.json()], [423, wallLockedOut]);
});

test("another phone is told the bench is in use and can take it over, and only the phone that has it sends its pictures or stops it", async () => {
  const folder = await mkdtemp(join(tmpdir(), "bench-two-"));
  const app = await buildApp({ logger: false, config: readConfig({ ...fewest, ...looksOn, BENCH_CAMERA: "on" }), circuitsFile: join(folder, "circuits.json"), benchBuildsFile: join(folder, "builds.json"), workshopLogDir: folder, loginSessions: createLoginSessions({ file: join(folder, "sessions.json") }) });
  apps.push(app);
  const logIn = async () => ({ hub_session: (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value ?? "" });
  const [first, second] = [await logIn(), await logIn()];
  const start = (cookies: Record<string, string>, more: object = {}) => app.inject({ method: "POST", url: "/benchcam/start", headers: own, cookies, payload: { mode: "board", ...more } });
  const frame = (cookies: Record<string, string>) => app.inject({ method: "PUT", url: "/benchcam/frame", headers: { ...own, "content-type": "image/jpeg" }, cookies, payload: picture });
  const seen = (cookies: Record<string, string>, session: string) => app.inject({ method: "POST", url: "/benchcam/seen", headers: own, cookies, payload: { session, camera: "on", trouble: null, board: null, rails: null, verdict: null, tapped: null, answer: null } });
  const { session } = (await start(first)).json();
  const refused = await start(second);
  assert.deepEqual([refused.statusCode, refused.json()], [409, benchTaken]);
  for (const reply of [await frame(second), await app.inject({ method: "POST", url: "/benchcam/stop", headers: own, cookies: second, payload: {} })]) assert.deepEqual([reply.statusCode, reply.json()], [409, notYourBench]);
  const look = await app.inject({ method: "POST", url: "/benchcam/look", headers: { ...own, "content-type": "image/jpeg", [lookHeader]: Buffer.from(JSON.stringify({ session, ask: "step", key: null, by: "asked", request: null })).toString("base64url") }, cookies: second, payload: picture });
  assert.deepEqual([look.statusCode, look.json()], [409, notYourBench], "even knowing the session's name");
  assert.equal((await frame(first)).statusCode, 204);
  assert.equal((await start(first)).statusCode, 200, "the same phone just starts again");
  assert.deepEqual((await seen(first, session)).json(), { error: words.endings.taken, ended: "taken" });
  for (const late of [await app.inject({ method: "POST", url: "/benchcam/stop", headers: own, cookies: first, payload: { session } }), await app.inject({ method: "PUT", url: "/benchcam/frame", headers: { ...own, "content-type": "image/jpeg", "benchcam-session": session }, cookies: first, payload: picture })]) assert.deepEqual([late.statusCode, late.json()], [404, benchOff], "the window it was taken from can't stop the new one or put its picture there");
  assert.equal((await frame(first)).statusCode, 204, "and the new one is still on");
  assert.equal((await start(second, { take: true })).statusCode, 200);
  assert.equal((await frame(first)).statusCode, 409);
  assert.equal((await frame(second)).statusCode, 204);
  for (const payload of [{}, { mode: "film" }, { mode: "board", record: true }]) assert.equal((await app.inject({ method: "POST", url: "/benchcam/start", headers: own, cookies: first, payload })).statusCode, 400);
});

test("a camera session that's over, on the same phone, can't stop the one that took its place or put a picture in it, however late its goodbye comes", async () => {
  const { app, phone, cookies, start, seen, build } = await made();
  await build();
  const stop = (payload: object) => app.inject({ method: "POST", url: "/benchcam/stop", ...phone, payload });
  const frameFrom = (session: string) => app.inject({ method: "PUT", url: "/benchcam/frame", headers: { ...own, "content-type": "image/jpeg", [sessionHeader]: session }, cookies, payload: picture });
  const first = (await start()).json().session;
  await seen();
  const second = (await start()).json().session;
  assert.notEqual(first, second);
  for (const session of [first, "", 1, { toString: 1 }]) assert.equal((await stop({ session })).statusCode, 404);
  assert.equal((await frameFrom(first)).statusCode, 404);
  assert.equal((await app.inject({ url: "/benchcam/frame", headers: wall })).statusCode, 404, "nothing of the old one's is on the TV");
  assert.equal((await seen()).statusCode, 200, "the new one is still going");
  assert.equal((await frameFrom(second)).statusCode, 204);
  assert.equal((await stop({ session: second })).statusCode, 204);
  assert.equal((await seen()).json().ended, "stopped");
});

test("with no login per device the bench still works, and the hub's token kept in a cookie is what counts as the phone", async () => {
  const { app, start, seen, frame, build } = await made({ settings: { LOGIN_SESSIONS: "off" } });
  await build();
  assert.equal((await start()).statusCode, 200);
  assert.equal((await seen()).statusCode, 200);
  assert.equal((await frame()).statusCode, 204);
  assert.equal((await app.inject({ url: "/benchcam/frame", cookies: { hub_token: fewest.API_TOKEN } })).statusCode, 200);
  assert.equal((await app.inject({ url: "/benchcam/frame", headers: hub })).statusCode, 403, "the same token as a header is still refused");
});

test("before Jarvis has a token of his own the hub's stands in for his words, but never for a picture", async () => {
  const { app, start, seen, build } = await made({ settings: { JARVIS_API_TOKEN: "" } });
  await build();
  await start();
  await seen();
  assert.equal((await app.inject({ url: "/benchcam/next", headers: hub })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/benchcam/wait", headers: hub, payload: { on: true } })).statusCode, 200);
  assert.deepEqual((await app.inject({ url: "/benchcam/look/next", headers: hub })).json(), benchLooker);
  assert.deepEqual((await app.inject({ url: "/benchcam/frame", headers: hub })).json(), benchPictures);
});

test("starting the camera puts the build back on the TV when the TV has moved on, opens it no second time, and shows nothing with no build open", async () => {
  const { app, phone, start, build } = await made();
  const up = async () => {
    const { page, opens } = (await app.inject({ url: "/wall/jarvis", headers: wall })).json();
    return [page?.id ?? null, opens];
  };
  await start();
  assert.deepEqual(await up(), [null, 0]);
  await build();
  assert.deepEqual(await up(), ["bench", 1]);
  await start();
  assert.deepEqual(await up(), ["bench", 1], "it's up already, so it doesn't open again");
  await app.inject({ method: "POST", url: "/wall/page/back", ...phone, payload: { by: "wand" } });
  assert.deepEqual(await up(), [null, 1]);
  assert.equal((await start()).statusCode, 200);
  assert.deepEqual(await up(), ["bench", 2]);
});

test("Jarvis can ask the phone to open the bench, which starts nothing: one notification, and a flag the open hub page reads", async () => {
  const sent: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (_input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    sent.push(String(init?.body ?? ""));
    return new Response("{}");
  }) as typeof fetch;
  try {
    const { app, phone, start } = await made({ settings: { NTFY_TOPIC: "test-topic" } });
    const want = () => app.inject({ method: "POST", url: "/benchcam/wanted", headers: jarvis, payload: {} });
    const first = await want();
    assert.deepEqual([first.statusCode, first.json()], [202, { asked: true, there: false }]);
    assert.equal((await want()).statusCode, 202);
    assert.equal(sent.length, 1, "asking again within the minute doesn't buzz again");
    assert.ok(sent[0]?.includes(benchNote.message));
    const read = (await app.inject({ url: "/benchcam", ...phone })).json();
    assert.deepEqual([read.open, read.wanted], [false, true]);
    assert.deepEqual((await want()).json(), { asked: true, there: true });
    await start();
    assert.equal((await app.inject({ url: "/benchcam", ...phone })).json().wanted, false, "it's open now");
    assert.deepEqual((await want()).json(), { asked: false, there: true });
  } finally {
    globalThis.fetch = original;
  }
  const note: Notification = benchNote;
  assert.match(note.click ?? "", /^https:\/\/hub\.home\/benchcam\.html$/);
});

test("a notification that didn't go is never said to have reached his phone, and asking again sends it", async () => {
  const replies = [500, 200];
  let sent = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}", { status: replies[sent++] ?? 200 })) as typeof fetch;
  try {
    const { app } = await made({ settings: { NTFY_TOPIC: "test-topic" } });
    const want = async () => (await app.inject({ method: "POST", url: "/benchcam/wanted", headers: jarvis, payload: {} })).json();
    assert.deepEqual([await want(), sent], [{ asked: false, there: false }, 1]);
    assert.deepEqual([await want(), sent], [{ asked: true, there: false }, 2], "the first never went, so this one is sent");
    assert.deepEqual([await want(), sent], [{ asked: true, there: false }, 2], "that one went, so it isn't sent again");
    const quiet = await made({ settings: { NTFY_TOPIC: "" } });
    for (const time of ["first", "second"]) assert.deepEqual((await quiet.app.inject({ method: "POST", url: "/benchcam/wanted", headers: jarvis, payload: {} })).json(), { asked: false, there: false }, `${time}, with nowhere to send one`);
  } finally {
    globalThis.fetch = original;
  }
});

test("nothing of a picture, or of what he asked, reaches the log", async () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const { app, start, seen, frame, look, build } = await made({ settings: looksOn, stream });
  await build();
  await start();
  await seen();
  await frame();
  await app.inject({ url: "/benchcam/next", headers: jarvis });
  const sent = await look({ request: "EXAMPLE-WORDS he said" });
  assert.equal(sent.statusCode, 202, sent.body);
  const taken = (await app.inject({ url: "/benchcam/look/next", headers: jarvis })).json();
  assert.equal(taken.request, "EXAMPLE-WORDS he said");
  await app.inject({ method: "POST", url: `/benchcam/look/${taken.look}/answer`, headers: jarvis, payload: { answer: { ...nothingWrong, say: "EXAMPLE-WORDS" } } });
  await frame(Buffer.from("EXAMPLE-PICTURE that isn't one"));
  const log = lines.join("");
  assert.match(log, /a bench picture is waiting for Jarvis/);
  assert.match(log, /"ended":"bad answer"/);
  assert.doesNotMatch(log, /EXAMPLE|base64/);
  assert.ok(!log.includes(taken.photo.slice(0, 40)));
});

test("a hub that's restarted goes on from the looks it had already asked for today", async () => {
  const { start, seen } = await made({ looked: `${JSON.stringify({ date: londonDayOf(Date.now()), count: 41 })}\n` });
  await start();
  assert.equal((await seen()).json().looks.usedToday, 41);
});

test("a count of the day's looks that can't be read or saved is said in the log, the count goes on, and a first run says nothing", async () => {
  const lines: string[] = [];
  const stream = new Writable({
    write(chunk: Buffer, _encoding, done) {
      lines.push(chunk.toString());
      done();
    },
  });
  const about = () => lines.flatMap((line) => /closer looks went to Claude today couldn't be (read|saved)/.exec(line)?.[1] ?? []);
  await made({ stream });
  assert.deepEqual(about(), []);
  const { folder } = await made({ stream, looked: "EXAMPLE" });
  assert.deepEqual(about(), ["read"]);
  const count = createLookCount(2, folder, (line) => lines.push(line));
  assert.deepEqual([count.spend(1), count.spend(1), count.spend(1), count.today(1)], [true, true, false, 2]);
  for (let tries = 0; tries < 200 && about().length < 4; tries++) await new Promise((done) => setTimeout(done, 5));
  assert.deepEqual(about(), ["read", "read", "saved", "saved"]);
  assert.ok(!lines.join("").includes("EXAMPLE"));
});

test("the wall is given the picture only while the bench is what's on it, and a read from any other page never asks his phone for one", async () => {
  const { app, phone, start, seen, frame, build } = await made();
  await build();
  await start();
  await seen();
  await frame();
  const onWall = async () => (await app.inject({ url: "/wall/jarvis", headers: hub })).json().page?.id ?? null;
  const read = async () => (await app.inject({ url: "/benchcam/frame", headers: wall })).statusCode;
  assert.deepEqual([await onWall(), await read()], ["bench", 200]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } })).statusCode, 200);
  assert.deepEqual([await onWall(), await read()], [null, 404]);
  assert.equal((await app.inject({ url: "/benchcam/frame", ...phone })).statusCode, 200, "his own phone still sees it");
});
