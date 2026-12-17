import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp as buildHub } from "../../app.js";
import { readConfig } from "../../config.js";
import { featuresShown } from "../system/shown.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { wallPages } from "../wall/pages.js";
import { privateInGuest } from "../wall/routes.js";
import { tooManyGestures, wand } from "./routes.js";
import { createWand, endingKinds, flickNeedsPage, gestureKinds, gestureWrong, handsKinds, handsWrong, mostEndingsPerSecond, mostGestures, mostGesturesPerSecond, mostSpin, mostStretch, mostStretchTurn, mostStretchesPerSecond, mostThrow, leastStretch, readGesture, touchWrong, twistNeedsTurns } from "./wand.js";

const hubToken = "test-token-0123456789abcdef0123456789";
const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: hubToken, QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };

async function buildApp(options: { hands?: boolean; touch?: boolean; privatePages?: string[]; mode?: string | null; logs?: string[] } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const mode = { now: options.mode ?? null };
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  app.register(wand, { on: true, touch: options.touch ?? false, hands: options.hands ?? true, desk, privatePages: options.privatePages ?? [], mode: () => mode.now, pageDetails: {}, wand: createWand(), now: () => clock.at, waitMs: 40, tallyMs: 60_000 });
  await app.ready();
  return { app, clock, desk, mode };
}

type App = Awaited<ReturnType<typeof buildApp>>["app"];
const gesture = (app: App, payload: object) => app.inject({ method: "POST", url: "/wand/gesture", payload });
const feed = async (app: App, after = -1) => (await app.inject({ method: "GET", url: `/wall/wand?after=${after}` })).json().gestures as { seq: number; kind: string }[];

const good = [
  { seq: 1, kind: "grab" },
  { seq: 2, kind: "let-go", vx: 3.5, vy: -8 },
  { seq: 3, kind: "stretch", zoom: 0.2, turn: -2, x: -1, y: 1 },
  { seq: 4, kind: "stretch", zoom: 5, turn: 2, x: 0.25, y: -0.5 },
  { seq: 5, kind: "stretch-end" },
  { seq: 6, kind: "spin", speed: -4 },
  { seq: 7, kind: "spin", speed: 4 },
  { seq: 8, kind: "rest" },
  { seq: 9, kind: "press" },
  { seq: 10, kind: "release" },
];

const bad: object[] = [
  { seq: 1, kind: "grab", x: 0, y: 0 },
  { seq: 1, kind: "grab", page: "server" },
  { seq: 1, kind: "stretch-end", zoom: 1 },
  { seq: 1, kind: "rest", why: "idle" },
  { seq: 1, kind: "let-go" },
  { seq: 1, kind: "let-go", vx: 1 },
  { seq: 1, kind: "let-go", vy: 1 },
  { seq: 1, kind: "let-go", vx: 1, vy: 1, x: 0 },
  { seq: 1, kind: "let-go", vx: mostThrow + 0.01, vy: 0 },
  { seq: 1, kind: "let-go", vx: 0, vy: -mostThrow - 0.01 },
  { seq: 1, kind: "let-go", vx: Number.NaN, vy: 0 },
  { seq: 1, kind: "let-go", vx: 0, vy: Number.POSITIVE_INFINITY },
  { seq: 1, kind: "let-go", vx: "1", vy: 0 },
  { seq: 1, kind: "let-go", vx: null, vy: 0 },
  { seq: 1, kind: "let-go", vx: [1], vy: 0 },
  { seq: 1, kind: "let-go", vx: true, vy: 0 },
  { seq: 1, kind: "stretch" },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0 },
  { seq: 1, kind: "stretch", zoom: 1, x: 0, y: 0 },
  { seq: 1, kind: "stretch", turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0, turns: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0, page: "server" },
  { seq: 1, kind: "stretch", zoom: leastStretch - 0.01, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: mostStretch + 0.01, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 0, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: -1, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: mostStretchTurn + 0.01, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: -mostStretchTurn - 0.01, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 1.01, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: -1.01 },
  { seq: 1, kind: "stretch", zoom: Number.NaN, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: Number.NaN, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: "1", turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: "0", x: 0, y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: "0", y: 0 },
  { seq: 1, kind: "stretch", zoom: 1, turn: 0, x: 0, y: null },
  { seq: 1, kind: "stretch", zoom: { at: 1 }, turn: 0, x: 0, y: 0 },
  { seq: 1, kind: "spin" },
  { seq: 1, kind: "spin", speed: mostSpin + 0.01 },
  { seq: 1, kind: "spin", speed: -mostSpin - 0.01 },
  { seq: 1, kind: "spin", speed: Number.NaN },
  { seq: 1, kind: "spin", speed: "2" },
  { seq: 1, kind: "spin", speed: 1, vx: 1 },
  { seq: 1, kind: "spin", vx: 1 },
  { seq: 1, kind: "press", x: 0, y: 0 },
  { seq: 1, kind: "press", heldMs: 600 },
  { seq: 1, kind: "press", page: "server" },
  { seq: 1, kind: "release", heldMs: 600 },
  { seq: 1, kind: "release", vx: 0, vy: 0 },
  { seq: 1, kind: "release", x: 0, y: 0 },
];

test("the hands kinds and their limits are the contract's, and the four that put things down are marked as endings", () => {
  assert.deepEqual([...handsKinds], ["grab", "let-go", "stretch", "stretch-end", "spin", "rest", "press", "release", "pause", "resume"]);
  assert.deepEqual([...endingKinds], ["let-go", "stretch-end", "rest", "release", "resume"]);
  assert.deepEqual([mostThrow, leastStretch, mostStretch, mostStretchTurn, mostSpin], [8, 0.2, 5, 2, 4]);
  assert.equal(handsWrong, 'With HANDS on, a gesture can also be { seq, kind } with kind grab, press, release, stretch-end, rest, pause or resume, { seq, kind: "let-go", vx, vy } with vx and vy from -8 to 8, { seq, kind: "stretch", zoom, turn, x, y } with zoom from 0.2 to 5, turn from -2 to 2 and x and y from -1 to 1, or { seq, kind: "spin", speed } with speed from -4 to 4');
  assert.equal(gestureWrong, "A gesture must be { seq, kind } with kind tap, flick-up, flick-down, twist, hold-start, hold-end; page only with flick-up, turns only with twist", "the wand's own words are as they were");
});

test("with HANDS on each new kind is read exactly as sent, at the ends of its range too", () => {
  for (const one of good) assert.deepEqual(readGesture(one, false, true), one, JSON.stringify(one));
  assert.deepEqual(readGesture({ seq: 0, kind: "let-go", vx: 0, vy: 0 }, false, true), { seq: 0, kind: "let-go", vx: 0, vy: 0 }, "a let-go with no throw");
  const zeros = readGesture({ seq: 1, kind: "stretch", zoom: 1, turn: -0, x: -0, y: -0 }, false, true);
  assert.ok(!("refused" in zeros) && [zeros.turn, zeros.x, zeros.y].every((value) => Object.is(value, 0)), "a minus nought is sent on as nought");
  const still = readGesture({ seq: 1, kind: "let-go", vx: -0, vy: -0 }, false, true);
  assert.ok(!("refused" in still) && Object.is(still.vx, 0) && Object.is(still.vy, 0));
  const stopped = readGesture({ seq: 1, kind: "spin", speed: -0 }, false, true);
  assert.ok(!("refused" in stopped) && Object.is(stopped.speed, 0));
});

test("with HANDS off every new kind is refused with the wand's old words, whatever WALL_TOUCH says", () => {
  for (const one of good) {
    assert.deepEqual(readGesture(one), { refused: gestureWrong }, JSON.stringify(one));
    assert.deepEqual(readGesture(one, true), { refused: gestureWrong }, JSON.stringify(one));
    assert.deepEqual(readGesture(one, true, false), { refused: gestureWrong }, JSON.stringify(one));
  }
});

test("with HANDS on a new kind with a key missing, a key too many, a number out of range or something that isn't a number is refused in plain words", () => {
  for (const wrong of bad) assert.deepEqual(readGesture(wrong, false, true), { refused: handsWrong }, JSON.stringify(wrong));
  for (const one of good) {
    assert.deepEqual(readGesture({ ...one, source: "camera" }, false, true), { refused: handsWrong }, `${one.kind} with one more key`);
    assert.deepEqual(readGesture({ ...one, seq: -1 }, false, true), { refused: gestureWrong }, `${one.kind} with a seq below nought`);
    assert.deepEqual(readGesture({ ...one, seq: 1.5 }, false, true), { refused: gestureWrong }, `${one.kind} with a seq that isn't whole`);
    assert.deepEqual(readGesture({ ...one, seq: "1" }, false, true), { refused: gestureWrong }, `${one.kind} with a seq in quotes`);
    assert.deepEqual(readGesture({ kind: one.kind }, false, true), { refused: gestureWrong }, `${one.kind} with no seq`);
  }
  for (const kind of ["Grab", "letgo", "let_go", "stretch-start", "flick", "aim", "wake", "sleep", "palm-start", "pinch-start", "Press", "pressed", "released", "pinch-hold", "hold"]) assert.deepEqual(readGesture({ seq: 1, kind }, false, true), { refused: gestureWrong }, kind);
  for (const body of [null, [], "grab", 7, [{ seq: 1, kind: "grab" }]]) assert.deepEqual(readGesture(body, false, true), { refused: gestureWrong }, JSON.stringify(body));
});

test("the wand's own kinds and the touch kinds are read just as before with HANDS on or off", () => {
  const old: [object, object][] = [
    [{ seq: 1, kind: "tap" }, { seq: 1, kind: "tap" }],
    [{ seq: 1, kind: "flick-down" }, { seq: 1, kind: "flick-down" }],
    [{ seq: 1, kind: "hold-start" }, { seq: 1, kind: "hold-start" }],
    [{ seq: 1, kind: "hold-end" }, { seq: 1, kind: "hold-end" }],
    [{ seq: 1, kind: "flick-up", page: "server" }, { seq: 1, kind: "flick-up", page: "server" }],
    [{ seq: 1, kind: "twist", turns: -0.5 }, { seq: 1, kind: "twist", turns: -0.5 }],
    [{ seq: 1, kind: "flick-up" }, { refused: flickNeedsPage }],
    [{ seq: 1, kind: "twist", turns: 2 }, { refused: twistNeedsTurns }],
    [{ seq: 1, kind: "tap", vx: 1, vy: 1 }, { refused: gestureWrong }],
    [{ seq: 1, kind: "tap", speed: 1 }, { refused: gestureWrong }],
    [{ seq: 1, kind: "twist", turns: 0.1, turn: 0.1 }, { refused: gestureWrong }],
    [{ seq: 1, kind: "wave" }, { refused: gestureWrong }],
  ];
  for (const [given, read] of old) for (const touch of [false, true]) for (const hands of [false, true]) assert.deepEqual(readGesture(given, touch, hands), read, `${JSON.stringify(given)} touch ${touch} hands ${hands}`);
  assert.equal(gestureKinds.length, 6);
  for (const hands of [false, true]) {
    assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0 }, true, hands), { seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0 });
    assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 2, turn: 0, x: 0, y: 0 }, true, hands), { refused: touchWrong });
    assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 0.5, x: 0, y: 0 }, true, hands), { refused: touchWrong }, "a pinch keeps its own range");
    assert.deepEqual(readGesture({ seq: 1, kind: "swipe", way: "next" }, true, hands), { seq: 1, kind: "swipe", way: "next" });
    assert.deepEqual(readGesture({ seq: 1, kind: "swipe", way: "next" }, false, hands), { refused: gestureWrong });
    assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0 }, false, hands), { refused: gestureWrong });
  }
});

test("HANDS is left out unless on, and on needs WALL and WAND on", () => {
  assert.equal("hands" in readConfig(env).wall, false);
  assert.equal("hands" in readConfig({ ...env, WAND: "on", HANDS: "off" }).wall, false);
  assert.equal(readConfig({ ...env, WAND: "on", HANDS: "on" }).wall.hands, true);
  assert.equal("touch" in readConfig({ ...env, WAND: "on", HANDS: "on" }).wall, false, "it doesn't switch touch on with it");
  for (const value of ["yes", "On", "1", "true"]) assert.throws(() => readConfig({ ...env, WAND: "on", HANDS: value }), /HANDS \(in the top-level \.env: off or on\)/, value);
  assert.throws(() => readConfig({ ...env, HANDS: "on" }), /HANDS \(in the top-level \.env: on needs WALL=on and WAND=on in api\/\.env too\)/);
  assert.throws(() => readConfig({ ...env, WALL: "off", WAND: "on", HANDS: "on" }), /HANDS \(in the top-level \.env: on needs WALL=on and WAND=on in api\/\.env too\)/);
});

test("GET /wall and the phone's features carry hands: true only with HANDS on", async () => {
  const read = async (more: Record<string, string>) => {
    const config = readConfig({ ...env, ...more });
    const app = await buildHub({ logger: false, config });
    const picture = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${wallToken}` } })).json();
    const features = (await app.inject({ method: "GET", url: "/system/features", headers: { authorization: `Bearer ${hubToken}` } })).json();
    await app.close();
    return { picture, features, shown: featuresShown(config, false) };
  };
  const off = await read({ WAND: "on", WALL_TOUCH: "on" });
  assert.deepEqual(["hands" in off.picture, "hands" in off.features, "hands" in off.shown], [false, false, false]);
  const on = await read({ WAND: "on", HANDS: "on" });
  assert.deepEqual([on.picture.hands, on.features.hands, on.shown.hands], [true, true, true]);
  assert.deepEqual(["touch" in on.picture, "touch" in on.features], [false, false]);
});

test("with HANDS on the hub's token sends each new kind and the wall reads it with its own, but the wall's token can't send one", async () => {
  const app = await buildHub({ logger: false, config: readConfig({ ...env, WAND: "on", HANDS: "on" }) });
  const hub = { authorization: `Bearer ${hubToken}` };
  const wall = { authorization: `Bearer ${wallToken}` };
  for (const payload of good) {
    assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", headers: wall, payload })).statusCode, 401, `${payload.kind} with the wall's header`);
    assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", cookies: { wall_token: wallToken }, payload })).statusCode, 401, `${payload.kind} with the wall's cookie`);
    assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", payload })).statusCode, 401, `${payload.kind} with no token`);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1", headers: wall })).json().gestures, [], "nothing the wall's token tried got through");
  for (const payload of good) assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload })).statusCode, 200, payload.kind);
  const seen = await app.inject({ method: "GET", url: "/wall/wand?after=-1", cookies: { wall_token: wallToken } });
  assert.deepEqual(seen.json().gestures.map((one: { kind: string }) => one.kind), ["grab", "let-go", "stretch", "stretch-end", "spin", "spin", "rest", "press", "release"]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: wall })).json().page, null, "none of them opened a page");
  await app.close();
});

test("with HANDS off the whole hub answers each new kind with a 400 and the wand's old words, and the wall hears nothing", async () => {
  const app = await buildHub({ logger: false, config: readConfig({ ...env, WAND: "on", WALL_TOUCH: "on" }) });
  const hub = { authorization: `Bearer ${hubToken}` };
  for (const payload of good) {
    const answer = await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload });
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: gestureWrong }], payload.kind);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1", headers: { authorization: `Bearer ${wallToken}` } })).json(), { seq: 0, at: null, x: 0, y: 0, active: false, gestures: [] });
  await app.close();
});

test("each new kind reaches the wall with its own fields and nothing more, and the answer is only { seq, kept }", async () => {
  const { app, desk, clock } = await buildApp();
  const sent = good.filter((one) => one.seq !== 3);
  for (const [index, payload] of sent.entries()) {
    const answer = await gesture(app, payload);
    assert.deepEqual([answer.statusCode, answer.json()], [200, { seq: index + 1, kept: true }], payload.kind);
  }
  assert.deepEqual(await feed(app), [
    { seq: 1, kind: "grab" },
    { seq: 2, kind: "let-go", vx: 3.5, vy: -8 },
    { seq: 3, kind: "stretch", zoom: 5, turn: 2, x: 0.25, y: -0.5 },
    { seq: 4, kind: "stretch-end" },
    { seq: 5, kind: "spin", speed: -4 },
    { seq: 6, kind: "spin", speed: 4 },
    { seq: 7, kind: "rest" },
    { seq: 8, kind: "press" },
    { seq: 9, kind: "release" },
  ]);
  assert.deepEqual(await feed(app, 5), [{ seq: 6, kind: "spin", speed: 4 }, { seq: 7, kind: "rest" }, { seq: 8, kind: "press" }, { seq: 9, kind: "release" }]);
  assert.equal(desk.view(clock.at).page, null, "the hub opens nothing: the wall decides");
  await app.close();
});

test("with HANDS off the route answers each new kind and each broken one with a 400 and the wand's old words", async () => {
  const { app } = await buildApp({ hands: false, touch: true });
  for (const payload of [...good, ...bad]) {
    const answer = await gesture(app, payload);
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: gestureWrong }], JSON.stringify(payload));
  }
  assert.deepEqual(await feed(app), []);
  assert.deepEqual((await gesture(app, { seq: 1, kind: "tap" })).json(), { seq: 1, kept: true }, "and the wand's own tap still goes");
  await app.close();
});

test("with HANDS on the route answers a broken new kind with a 400 in plain words, and none reaches the wall", async () => {
  const { app } = await buildApp();
  for (const payload of bad) {
    const answer = await gesture(app, payload);
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: handsWrong }], JSON.stringify(payload));
  }
  const padded = await gesture(app, { seq: 1, kind: "grab", pad: "x".repeat(600) });
  assert.equal(padded.statusCode, 413, "a gesture's body stays tiny");
  assert.deepEqual(await feed(app), []);
  await app.close();
});

test("the wand's own gestures answer and reach the wall just the same with HANDS on as with it off", async () => {
  const run = async (hands: boolean) => {
    const { app, desk, clock } = await buildApp({ hands, privatePages: ["deals"], mode: "guest" });
    const answers: unknown[] = [];
    for (const payload of [{ seq: 1, kind: "tap" }, { seq: 2, kind: "twist", turns: 0.25 }, { seq: 2, kind: "twist", turns: 0.5 }, { seq: 3, kind: "hold-start" }, { seq: 4, kind: "hold-end" }, { seq: 5, kind: "flick-down" }, { seq: 6, kind: "flick-up", page: "server" }, { seq: 7, kind: "flick-up", page: "deals" }, { seq: 8, kind: "flick-up" }, { seq: 9, kind: "wave" }, { seq: 10, kind: "swipe", way: "next" }]) {
      const answer = await gesture(app, payload);
      answers.push([answer.statusCode, answer.json()]);
    }
    const seen = await feed(app);
    const open = desk.view(clock.at).page;
    await app.close();
    return { answers, seen, open };
  };
  const off = await run(false);
  assert.deepEqual(await run(true), off);
  assert.deepEqual(off.answers.at(-4), [403, privateInGuest]);
  assert.deepEqual(off.open, { id: "server", by: "wand", ageMs: 0 });
});

test("in guest mode with every page private the new kinds still reach the wall and open nothing, and a private flick is still refused", async () => {
  const ids = wallPages.map((page) => page.id);
  const { app, desk, clock } = await buildApp({ privatePages: ids, mode: "guest" });
  for (const payload of good) assert.equal((await gesture(app, payload)).statusCode, 200, payload.kind);
  assert.equal(desk.view(clock.at).page, null);
  const flick = await gesture(app, { seq: 20, kind: "flick-up", page: ids[0] });
  assert.deepEqual([flick.statusCode, flick.json()], [403, privateInGuest]);
  assert.equal(desk.view(clock.at).page, null);
  const state = (await app.inject({ method: "GET", url: "/wand/state" })).json();
  assert.deepEqual(state, { pointing: null, open: null });
  assert.ok((await feed(app)).every((one) => !("page" in one)), "no new kind ever carries a page");
  await app.close();
});

test("a run of stretches takes one place in what's kept for the wall: the newest wins, and the grab before it and the let-go after it are still there", async () => {
  const { app, clock } = await buildApp();
  await gesture(app, { seq: 1, kind: "grab" });
  for (let i = 0; i < 40; i++) {
    clock.at += 125;
    assert.equal((await gesture(app, { seq: 2 + i, kind: "stretch", zoom: 1 + i / 32, turn: 0, x: 0, y: 0 })).statusCode, 200, `stretch ${i}`);
  }
  clock.at += 125;
  await gesture(app, { seq: 50, kind: "stretch-end" });
  await gesture(app, { seq: 51, kind: "let-go", vx: 1, vy: 0 });
  assert.deepEqual(await feed(app), [
    { seq: 1, kind: "grab" },
    { seq: 41, kind: "stretch", zoom: 2.21875, turn: 0, x: 0, y: 0 },
    { seq: 42, kind: "stretch-end" },
    { seq: 43, kind: "let-go", vx: 1, vy: 0 },
  ]);
  assert.deepEqual(await feed(app, 41), [{ seq: 42, kind: "stretch-end" }, { seq: 43, kind: "let-go", vx: 1, vy: 0 }]);
  await app.close();
});

test("when stretches come mixed with other gestures and more than 20 are waiting, old stretches go first and nothing else is lost", async () => {
  const { app, clock } = await buildApp();
  await gesture(app, { seq: 1, kind: "grab" });
  for (let i = 0; i < 15; i++) {
    clock.at += 300;
    await gesture(app, { seq: 10 + i * 2, kind: "stretch", zoom: 1 + i / 10, turn: 0, x: 0, y: 0 });
    await gesture(app, { seq: 11 + i * 2, kind: "twist", turns: 0.1 });
  }
  await gesture(app, { seq: 100, kind: "let-go", vx: 0, vy: 0 });
  const seen = await feed(app);
  assert.equal(seen.length, mostGestures);
  assert.deepEqual([seen[0].kind, seen.at(-1)?.kind], ["grab", "let-go"]);
  assert.equal(seen.filter((one) => one.kind === "twist").length, 15);
  assert.deepEqual(seen.filter((one) => one.kind === "stretch").map((one) => (one as unknown as { zoom: number }).zoom), [2.2, 2.3, 2.4], "the three newest stretches are the ones kept");
  assert.deepEqual(seen.map((one) => one.seq), [...seen.map((one) => one.seq)].sort((a, b) => a - b), "still in the order they came");
  for (let i = 0; i < 25; i++) {
    clock.at += 300;
    await gesture(app, { seq: 200 + i, kind: "hold-end" });
  }
  const later = await feed(app);
  assert.deepEqual([later.length, later.every((one) => one.kind === "hold-end")], [mostGestures, true], "with no stretch to spare the oldest goes, as before");
  await app.close();
});

test("stretches are counted on their own, 10 a second, so a full second of them leaves a let-go, a stretch-end, a rest and the wand's own gestures their room", async () => {
  const { app, clock } = await buildApp();
  assert.deepEqual([mostStretchesPerSecond, mostEndingsPerSecond, mostGesturesPerSecond], [10, 10, 10]);
  for (let i = 0; i < mostStretchesPerSecond; i++) assert.equal((await gesture(app, { seq: i, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 })).statusCode, 200);
  const over = await gesture(app, { seq: 20, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 });
  assert.deepEqual([over.statusCode, over.json()], [429, tooManyGestures]);
  for (let i = 0; i < mostGesturesPerSecond; i++) assert.equal((await gesture(app, { seq: 30 + i, kind: i % 2 === 0 ? "grab" : "tap" })).statusCode, 200, "a grab shares the wand's own 10 a second");
  assert.equal((await gesture(app, { seq: 45, kind: "grab" })).statusCode, 429);
  assert.equal((await gesture(app, { seq: 46, kind: "spin", speed: 1 })).statusCode, 429);
  assert.equal((await gesture(app, { seq: 47, kind: "hold-end" })).statusCode, 429, "the wand's own limit is as it was");
  for (const [index, payload] of [{ kind: "stretch-end" }, { kind: "let-go", vx: 2, vy: 0 }, { kind: "rest" }].entries()) {
    const answer = await gesture(app, { seq: 50 + index, ...payload });
    assert.deepEqual([answer.statusCode, answer.json().kept], [200, true], `${payload.kind} gets through a full second`);
  }
  assert.deepEqual((await feed(app)).slice(-3).map((one) => one.kind), ["stretch-end", "let-go", "rest"]);
  clock.at += 1_000;
  assert.equal((await gesture(app, { seq: 60, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 })).statusCode, 200);
  await app.close();
});

test("the four that put things down have 10 a second of their own, and more than that are answered 429", async () => {
  const { app, clock } = await buildApp();
  for (let i = 0; i < mostEndingsPerSecond; i++) assert.equal((await gesture(app, { seq: i, ...[{ kind: "let-go", vx: 0, vy: 0 }, { kind: "stretch-end" }, { kind: "rest" }, { kind: "release" }][i % 4] })).statusCode, 200);
  for (const payload of [{ kind: "let-go", vx: 0, vy: 0 }, { kind: "stretch-end" }, { kind: "rest" }, { kind: "release" }]) {
    const answer = await gesture(app, { seq: 50, ...payload });
    assert.deepEqual([answer.statusCode, answer.json()], [429, tooManyGestures], payload.kind);
  }
  assert.equal((await gesture(app, { seq: 60, kind: "tap" })).statusCode, 200, "and they don't use up the wand's own room");
  assert.equal((await gesture(app, { seq: 61, kind: "press" })).statusCode, 200, "a press shares the wand's own room, not the endings'");
  assert.equal((await gesture(app, { seq: 62, kind: "stretch", zoom: 1, turn: 0, x: 0, y: 0 })).statusCode, 200);
  clock.at += 1_000;
  assert.equal((await gesture(app, { seq: 70, kind: "rest" })).statusCode, 200);
  await app.close();
});

test("three seconds of stretching at 8 a second with a grab, twists and holds going on lose no let-go, stretch-end or rest", async () => {
  const { app, clock } = await buildApp();
  let seq = 0;
  const statuses: number[] = [];
  const send = async (payload: object) => statuses.push((await gesture(app, { seq: ++seq, ...payload })).statusCode);
  await send({ kind: "grab" });
  for (let i = 0; i < 24; i++) {
    clock.at += 125;
    await send({ kind: "stretch", zoom: 1 + i / 24, turn: i / 48, x: 0, y: 0 });
    if (i % 4 === 0) await send({ kind: "twist", turns: 0.01 });
    if (i % 8 === 1) await send({ kind: "hold-start" });
    if (i % 8 === 5) await send({ kind: "hold-end" });
  }
  await send({ kind: "stretch-end" });
  await send({ kind: "let-go", vx: -6, vy: 2 });
  await send({ kind: "rest" });
  assert.ok(statuses.every((status) => status === 200), statuses.join(","));
  const seen = await feed(app);
  assert.ok(seen.length <= mostGestures);
  assert.deepEqual(seen.slice(-3), [{ seq: seq - 2, kind: "stretch-end" }, { seq: seq - 1, kind: "let-go", vx: -6, vy: 2 }, { seq, kind: "rest" }]);
  assert.equal(seen[0].kind, "grab");
  await app.close();
});

test("a stretch that arrives late, after its stretch-end, is answered kept: false and never shown, so the wall can't be left stretching", async () => {
  const { app } = await buildApp();
  await gesture(app, { seq: 10, kind: "stretch", zoom: 1.5, turn: 0, x: 0, y: 0 });
  assert.deepEqual((await gesture(app, { seq: 12, kind: "stretch-end" })).json(), { seq: 2, kept: true });
  assert.deepEqual((await gesture(app, { seq: 11, kind: "stretch", zoom: 1.6, turn: 0, x: 0, y: 0 })).json(), { seq: 2, kept: false });
  assert.deepEqual((await gesture(app, { seq: 12, kind: "let-go", vx: 0, vy: 0 })).json(), { seq: 2, kept: false }, "a let-go sent with a seq already used is told so, to send again with a new one");
  assert.deepEqual((await gesture(app, { seq: 13, kind: "let-go", vx: 0, vy: 0 })).json(), { seq: 3, kept: true });
  assert.deepEqual((await feed(app)).map((one) => one.kind), ["stretch", "stretch-end", "let-go"]);
  await app.close();
});

test("a wall waiting on the long poll wakes for a grab and reads it straight away", async () => {
  const { app } = await buildApp();
  const waiting = app.inject({ method: "GET", url: "/wall/wand?after=0" });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await gesture(app, { seq: 1, kind: "grab" });
  assert.deepEqual((await waiting).json().gestures, [{ seq: 1, kind: "grab" }]);
  await app.close();
});

test("the minute's tally counts the new kinds by kind and holds no speed, zoom, turn or position", async () => {
  const logs: string[] = [];
  const { app, clock } = await buildApp({ logs });
  await gesture(app, { seq: 1, kind: "grab" });
  await gesture(app, { seq: 2, kind: "stretch", zoom: 1.234567, turn: 0.345678, x: 0.456789, y: -0.567891 });
  await gesture(app, { seq: 3, kind: "stretch", zoom: 2.345678, turn: -1.456789, x: 0.678912, y: 0.789123 });
  await gesture(app, { seq: 4, kind: "stretch-end" });
  await gesture(app, { seq: 5, kind: "let-go", vx: 6.789123, vy: -7.891234 });
  await gesture(app, { seq: 6, kind: "spin", speed: 3.912345 });
  await gesture(app, { seq: 7, kind: "rest" });
  await gesture(app, { seq: 8, kind: "let-go", vx: 9.123456, vy: 0 });
  await gesture(app, { seq: 7, kind: "rest" });
  await gesture(app, { seq: 9, kind: "press" });
  await gesture(app, { seq: 10, kind: "release" });
  await gesture(app, { seq: 11, kind: "press" });
  clock.at += 1;
  await app.close();
  const told = logs.map((line) => JSON.parse(line)).filter((line) => line.wand !== undefined);
  assert.deepEqual(told.map((line) => line.wand), [{ moves: 0, stale: 0, refused: 0, gestures: { grab: 1, stretch: 2, "stretch-end": 1, "let-go": 1, spin: 1, rest: 1, press: 2, release: 1 }, wrongPointings: 0, opened: 0, took: 0, privateShut: 0 }]);
  const all = logs.join("\n");
  for (const secret of ["1.234567", "0.345678", "0.456789", "0.567891", "2.345678", "1.456789", "0.678912", "0.789123", "6.789123", "7.891234", "3.912345", "9.123456", "zoom", "turn", "speed", "vx", "vy"]) assert.ok(!all.includes(secret), secret);
  assert.ok(!all.includes("/wand/gesture"), "the route logs warnings only, so no gesture is logged one by one");
});

test("a held pinch's press and release reach the wall as their own kinds, apart from the phone's hold-start and hold-end, and a release seen again is told so", async () => {
  const { app } = await buildApp();
  for (const payload of [{ seq: 1, kind: "hold-start" }, { seq: 2, kind: "press" }, { seq: 3, kind: "release" }, { seq: 4, kind: "hold-end" }]) assert.deepEqual((await gesture(app, payload)).json(), { seq: payload.seq, kept: true }, payload.kind);
  assert.deepEqual((await gesture(app, { seq: 3, kind: "release" })).json(), { seq: 4, kept: false }, "a release sent again with an old seq is told to send with a new one");
  assert.deepEqual(await feed(app), [{ seq: 1, kind: "hold-start" }, { seq: 2, kind: "press" }, { seq: 3, kind: "release" }, { seq: 4, kind: "hold-end" }]);
  await app.close();
});

test("with HANDS off a press or a release is refused with the wand's old words and the phone's hold-start still goes", async () => {
  const { app } = await buildApp({ hands: false });
  for (const kind of ["press", "release"]) {
    const answer = await gesture(app, { seq: 1, kind });
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: gestureWrong }], kind);
  }
  assert.deepEqual((await gesture(app, { seq: 1, kind: "hold-start" })).json(), { seq: 1, kept: true });
  assert.deepEqual(await feed(app), [{ seq: 1, kind: "hold-start" }]);
  await app.close();
});

test("pause and resume, for a hand that has stopped taking moves for now and one that takes them again, are bare kinds the wall reads only with HANDS on, and resume is an ending", async () => {
  for (const kind of ["pause", "resume"]) {
    assert.deepEqual(readGesture({ seq: 4, kind }, false, true), { seq: 4, kind });
    assert.deepEqual(readGesture({ seq: 4, kind }), { refused: gestureWrong }, `${kind} with HANDS off`);
    assert.deepEqual(readGesture({ seq: 4, kind }, true, false), { refused: gestureWrong }, `${kind} with only WALL_TOUCH on`);
    for (const extra of [{ why: "talking" }, { x: 0, y: 0 }, { source: "camera" }, { paused: true }]) assert.deepEqual(readGesture({ seq: 4, kind, ...extra }, false, true), { refused: handsWrong }, `${kind} with ${Object.keys(extra).join(" and ")}`);
  }
  const logs: string[] = [];
  const { app, clock } = await buildApp({ logs });
  assert.deepEqual((await gesture(app, { seq: 1, kind: "pause" })).json(), { seq: 1, kept: true });
  assert.deepEqual((await gesture(app, { seq: 2, kind: "resume" })).json(), { seq: 2, kept: true });
  assert.deepEqual((await gesture(app, { seq: 2, kind: "resume" })).json(), { seq: 2, kept: false }, "a resume sent again with an old seq is told to send with a new one");
  assert.deepEqual(await feed(app), [{ seq: 1, kind: "pause" }, { seq: 2, kind: "resume" }]);
  for (let i = 0; i < mostGesturesPerSecond - 1; i++) assert.equal((await gesture(app, { seq: 10 + i, kind: "tap" })).statusCode, 200);
  assert.equal((await gesture(app, { seq: 30, kind: "pause" })).statusCode, 429, "a pause shares the wand's own room");
  assert.equal((await gesture(app, { seq: 31, kind: "resume" })).statusCode, 200, "a resume has the endings' room, so a busy hand can't leave the wall paused");
  clock.at += 1;
  await app.close();
  const told = logs.map((line) => JSON.parse(line)).filter((line) => line.wand !== undefined);
  assert.deepEqual(told.map((line) => line.wand.gestures), [{ pause: 1, resume: 2, tap: mostGesturesPerSecond - 1 }], "the tally counts them by kind");
  const off = await buildHub({ logger: false, config: readConfig({ ...env, WAND: "on", WALL_TOUCH: "on" }) });
  for (const kind of ["pause", "resume"]) {
    const answer = await off.inject({ method: "POST", url: "/wand/gesture", headers: { authorization: `Bearer ${hubToken}` }, payload: { seq: 1, kind } });
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: gestureWrong }], `${kind} with HANDS off`);
  }
  await off.close();
});
