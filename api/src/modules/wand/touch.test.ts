import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp as buildHub } from "../../app.js";
import { readConfig } from "../../config.js";
import { featuresShown } from "../system/shown.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { resolvePage, wallPages } from "../wall/pages.js";
import { privateInGuest } from "../wall/routes.js";
import { noPageToSwipe, notSwiped, wand } from "./routes.js";
import { createWand, gestureWrong, mostZoom, nextPage, readGesture, touchWrong } from "./wand.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };

async function buildApp(options: { touch?: boolean; privatePages?: string[]; mode?: string | null; details?: Partial<Record<string, () => Promise<unknown>>> } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const mode = { now: options.mode ?? null };
  const app = Fastify();
  app.register(wand, { on: true, touch: options.touch ?? true, desk, privatePages: options.privatePages ?? [], mode: () => mode.now, pageDetails: options.details ?? {}, wand: createWand(), now: () => clock.at, waitMs: 40 });
  await app.ready();
  return { app, clock, desk, mode };
}

const gesture = (app: Awaited<ReturnType<typeof buildApp>>["app"], payload: object) => app.inject({ method: "POST", url: "/wand/gesture", payload });
const firstPages = wallPages.map((page) => page.id).filter((id) => !notSwiped.includes(id));

test("touching the wall comes with the wand, whatever a line left for WAND or WALL_TOUCH says", () => {
  for (const left of ["on", "off", "yes"]) {
    assert.equal("touch" in readConfig({ ...env, WALL_TOKEN: "", WAND: left, WALL_TOUCH: left }).wall, false, left);
    assert.equal(readConfig({ ...env, WAND: left, WALL_TOUCH: left }).wall.touch, true, left);
  }
});

test("GET /wall and the phone's features carry touch: true only with the wand", async () => {
  const read = async (wand: boolean) => {
    const whole = readConfig(env);
    const config = wand ? whole : { ...whole, wall: { ...whole.wall, wand: false, touch: undefined } };
    const app = await buildHub({ logger: false, config });
    const picture = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${wallToken}` } })).json();
    const features = (await app.inject({ method: "GET", url: "/system/features", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).json();
    await app.close();
    return { picture, features, shown: featuresShown(config, false) };
  };
  const off = await read(false);
  assert.deepEqual(["touch" in off.picture, "touch" in off.features, "touch" in off.shown], [false, false, false]);
  const on = await read(true);
  assert.deepEqual([on.picture.touch, on.features.touch, on.shown.touch], [true, true, true]);
});

test("swipe and pinch are refused as before while WALL_TOUCH is off, and checked strictly when it's on", () => {
  assert.deepEqual(readGesture({ seq: 1, kind: "swipe", way: "next" }), { refused: gestureWrong });
  assert.deepEqual(readGesture({ seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0 }), { refused: gestureWrong });
  assert.deepEqual(readGesture({ seq: 1, kind: "swipe", way: "next" }, true), { seq: 1, kind: "swipe", way: "next" });
  assert.deepEqual(readGesture({ seq: 2, kind: "pinch", zoom: 2.5, x: -0.5, y: 0.25 }, true), { seq: 2, kind: "pinch", zoom: 2.5, x: -0.5, y: 0.25 });
  assert.deepEqual(readGesture({ seq: 2, kind: "pinch", zoom: 1, x: -0, y: 0 }, true), { seq: 2, kind: "pinch", zoom: 1, x: 0, y: 0 });
  for (const wrong of [{ seq: 1, kind: "swipe" }, { seq: 1, kind: "swipe", way: "up" }, { seq: 1, kind: "swipe", way: "next", page: "server" }, { seq: 1, kind: "pinch", zoom: 0.5, x: 0, y: 0 }, { seq: 1, kind: "pinch", zoom: mostZoom + 0.1, x: 0, y: 0 }, { seq: 1, kind: "pinch", zoom: 2, x: 2, y: 0 }, { seq: 1, kind: "pinch", zoom: 2, x: 0 }, { seq: 1, kind: "pinch", zoom: Number.NaN, x: 0, y: 0 }, { seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0, turns: 1 }]) assert.deepEqual(readGesture(wrong, true), { refused: touchWrong }, JSON.stringify(wrong));
  assert.deepEqual(readGesture({ seq: -1, kind: "swipe", way: "next" }, true), { refused: gestureWrong });
  assert.deepEqual(readGesture({ seq: 3, kind: "tap" }, true), { seq: 3, kind: "tap" }, "the wand's own gestures are unchanged");
});

test("the next page goes round the wall's pages in order, either way, skipping what isn't shown", () => {
  const all = () => true;
  const ids = wallPages.filter((page) => page.listed !== false).map((page) => page.id);
  assert.ok(ids.length === 21 && !ids.includes("football"));
  assert.equal(nextPage("football", "next", all), ids[0], "from a page off the list it goes on round the list");
  assert.equal(nextPage(null, "next", all), ids[0]);
  assert.equal(nextPage(null, "back", all), ids[ids.length - 1]);
  assert.equal(nextPage(ids[0], "next", all), ids[1]);
  assert.equal(nextPage(ids[0], "back", all), ids[ids.length - 1]);
  assert.equal(nextPage(ids[ids.length - 1], "next", all), ids[0]);
  assert.equal(nextPage(ids[0], "next", (id) => id !== ids[1]), ids[2]);
  assert.equal(nextPage("nowhere", "next", all), ids[0]);
  assert.equal(nextPage(null, "next", () => false), null);
});

test("a swipe opens the next page on the wall by wand, and the wall's feed carries it", async () => {
  const { app, desk, clock } = await buildApp();
  const first = await gesture(app, { seq: 1, kind: "swipe", way: "next" });
  assert.deepEqual(first.json(), { seq: 1, kept: true, open: firstPages[0], seconds: 120 });
  assert.deepEqual(desk.view(clock.at).page, { id: firstPages[0], ...(resolvePage(firstPages[0])?.tab === null ? {} : { tab: resolvePage(firstPages[0])?.tab }), by: "wand", ageMs: 0 });
  assert.equal((await gesture(app, { seq: 2, kind: "swipe", way: "next" })).json().open, firstPages[1]);
  assert.equal((await gesture(app, { seq: 3, kind: "swipe", way: "back" })).json().open, firstPages[0]);
  assert.equal((await gesture(app, { seq: 3, kind: "swipe", way: "next" })).json().kept, false, "a repeated swipe opens nothing");
  assert.equal(desk.view(clock.at).page?.id, firstPages[0]);
  const feed = (await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json();
  assert.deepEqual(feed.gestures.map((one: { kind: string; way: string; page: string }) => [one.kind, one.way, one.page]), [["swipe", "next", firstPages[0]], ["swipe", "next", firstPages[1]], ["swipe", "back", firstPages[0]]]);
  clock.at += 120_000;
  assert.equal((await gesture(app, { seq: 4, kind: "swipe", way: "next" })).json().open, firstPages[0], "a page that's had its time counts as shut");
  await app.close();
});

test("a swipe never lands on the built page, a private page in guest mode, or a page whose source is off", async () => {
  const ids = wallPages.map((page) => page.id);
  const { app, desk, clock, mode } = await buildApp({ privatePages: [ids[1]], mode: "guest", details: { weather: async () => ({}), built: async () => ({}) } });
  desk.openPage(ids[0], "words", clock.at);
  assert.equal((await gesture(app, { seq: 1, kind: "swipe", way: "next" })).json().open, ids[2], "the private page is passed in guest mode");
  mode.now = null;
  desk.openPage(ids[0], "words", clock.at);
  assert.equal((await gesture(app, { seq: 2, kind: "swipe", way: "next" })).json().open, ids[1], "and shown outside it");
  const seen = new Set<string>();
  for (let seq = 3; seq < 3 + ids.length * 2; seq++) {
    clock.at += 1_000;
    seen.add((await gesture(app, { seq, kind: "swipe", way: "next" })).json().open);
  }
  assert.ok(!seen.has("built"), "never the built page, even with its details there");
  assert.ok(!seen.has("library"), "an open-only page with no details isn't swiped to");
  assert.ok(seen.has("weather"), "one with details is");
  await app.close();
});

test("with nothing to show a swipe is answered 409 and reaches no wall; a private flick in guest mode is still refused", async () => {
  const ids = wallPages.map((page) => page.id);
  const { app } = await buildApp({ privatePages: ids, mode: "guest" });
  const refused = await gesture(app, { seq: 1, kind: "swipe", way: "next" });
  assert.deepEqual([refused.statusCode, refused.json()], [409, noPageToSwipe]);
  assert.deepEqual([(await gesture(app, { seq: 2, kind: "flick-up", page: ids[0] })).statusCode, (await gesture(app, { seq: 3, kind: "flick-up", page: ids[0] })).json()], [403, privateInGuest]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().gestures, []);
  await app.close();
});

test("a pinch reaches the wall with its zoom and centre, and touch gestures are 400s with WALL_TOUCH off", async () => {
  const { app } = await buildApp();
  assert.deepEqual((await gesture(app, { seq: 1, kind: "pinch", zoom: 2, x: 0.5, y: -0.5 })).json(), { seq: 1, kept: true });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).json().gestures, [{ seq: 1, kind: "pinch", zoom: 2, x: 0.5, y: -0.5 }]);
  await app.close();
  const off = (await buildApp({ touch: false })).app;
  for (const payload of [{ seq: 1, kind: "swipe", way: "next" }, { seq: 1, kind: "pinch", zoom: 2, x: 0, y: 0 }]) {
    const answer = await gesture(off, payload);
    assert.deepEqual([answer.statusCode, answer.json()], [400, { error: gestureWrong }]);
  }
  await off.close();
});
