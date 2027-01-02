import assert from "node:assert/strict";
import type { Caller } from "../../caller.js";
import type { EventSink } from "../events/feed.js";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Features, WallSettings } from "../../config.js";
import { createSlideShow } from "./sets.js";
import { createFolderPick, homeOf } from "./folders.js";
import { createJarvisDesk, type JarvisDesk } from "./jarvis.js";
import type { WallPicture } from "./picture.js";
import { castTalkFor, noPageDetails, noSuchCode, noSuchPage, notForJarvis, pageByWrong, pageGone, pageDetailsFailed, pageSecondsWrong, pageSwitchedOff, pairBodyLimit, pairNeedsJson, plainHttpPairing, privacyCheckMs, privateInGuest, readPageDetails, switchedOff, tooManyWrongCodes, wall, wallCookie, wallCookieDays, wallLogoutBodyLimit, wallReads, notebookPhotoRead, weatherTopOff, jarvisTells } from "./routes.js";
import { cardOnlyPages, openOnlyPages, outsideTextPages, pageIds, pageShownMs, privateIdsOf, privateNames, tabsOf, wallPages } from "./pages.js";
import { retiredPages, wallTabs } from "./tabs.js";
import type { SlideShow } from "./sets.js";
import { createJarvisSwitches, jarvisSwitchesShape, mostJarvisSwitches } from "./switchboard.js";
import { createBrainMaps } from "./brain.js";
import { createPairings, mostPairings, mostWrongCodes, pairCookie, pairingMs } from "./pairing.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };

async function buildApp(features: Features = allOn, waitMs = 40, picture?: () => Promise<WallPicture>, logs?: string[], guard = false, events?: EventSink) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const codes = ["123456", "123456", "123456"];
  const pairings = createPairings({ makeCode: () => codes.shift() ?? "999999" });
  const app = Fastify({ trustProxy: true, ...(logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } }) });
  await app.register(cookie);
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features, settings, guard, desk, pairings, picture, now: () => clock.at, waitMs, events });
  return { app, clock, desk };
}

test("everything is a 404 that says so while WALL is off", async () => {
  const { app } = await buildApp({ ...allOn, wall: false });
  for (const [method, url] of [["GET", "/wall"], ["GET", "/wall/jarvis"], ["POST", "/wall/jarvis"], ["POST", "/wall/pair"], ["GET", "/wall/pair"], ["POST", "/wall/pair/confirm"], ["POST", "/wall/logout"]] as const) {
    const response = await app.inject({ method, url, payload: method === "POST" ? {} : undefined });
    assert.equal(response.statusCode, 404, url);
    assert.deepEqual(response.json(), switchedOff);
  }
});

test("Jarvis's report is kept and read back", async () => {
  const { app, clock } = await buildApp();
  const posted = await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "listening", muted: false, heard: null, said: null } });
  assert.equal(posted.statusCode, 200);
  assert.deepEqual(posted.json(), { seq: 1, takes: ["using", "yes", "button"] });
  clock.at += 100;
  const read = await app.inject({ method: "GET", url: "/wall/jarvis" });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual(read.json(), { seq: 1, running: true, activity: "listening", muted: false, heard: null, said: null, saidAgeMs: null, lookUp: null, page: null, homeTab: null, ringing: null, opens: 0, backs: 0, privateNow: [] });
});

test("a bad report is a 400 with the reason, and changes nothing", async () => {
  const { app, desk, clock } = await buildApp();
  const response = await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "dancing" } });
  assert.equal(response.statusCode, 400);
  assert.match(response.json().error, /^activity must be one of/);
  assert.equal(desk.view(clock.at).seq, 0);
});

test("a report over 4 KB is refused", async () => {
  const { app } = await buildApp();
  const response = await app.inject({ method: "POST", url: "/wall/jarvis", headers: { "content-type": "application/json" }, payload: JSON.stringify({ activity: "waiting", said: "x".repeat(5000) }) });
  assert.equal(response.statusCode, 413);
});

test("reading with the seq already seen waits for a change", async () => {
  const { app } = await buildApp(allOn, 5000);
  await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "waiting" } });
  const reading = app.inject({ method: "GET", url: "/wall/jarvis?after=1" });
  await new Promise((resolve) => setTimeout(resolve, 30));
  await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "speaking" } });
  const read = await reading;
  assert.equal(read.json().activity, "speaking");
  assert.equal(read.json().seq, 2);
});

test("reading with nothing new answers after the wait with the same seq", async () => {
  const { app } = await buildApp(allOn, 40);
  await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "waiting" } });
  const began = Date.now();
  const read = await app.inject({ method: "GET", url: "/wall/jarvis?after=1" });
  assert.ok(Date.now() - began >= 35);
  assert.equal(read.json().seq, 1);
});

test("after must be -1 or a whole number", async () => {
  const { app } = await buildApp();
  for (const after of ["x", "1.5", "-2", "1e3", "9999999999999999"]) {
    const response = await app.inject({ method: "GET", url: `/wall/jarvis?after=${after}` });
    assert.equal(response.statusCode, 400, after);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis?after=-1" })).statusCode, 200);
});

async function startPairing(app: Awaited<ReturnType<typeof buildApp>>["app"], cookies: Record<string, string> = {}) {
  const response = await app.inject({ method: "POST", url: "/wall/pair", cookies, payload: {} });
  const id = response.cookies.find((one) => one.name === pairCookie)?.value ?? "";
  return { response, id };
}

test("a screen starts pairing: it gets a 6-digit code to show, and a short-lived cookie only it holds", async () => {
  const { app } = await buildApp();
  const { response, id } = await startPairing(app);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { code: "123456", seconds: 300 });
  assert.equal(response.headers["cache-control"], "no-store");
  const set = response.cookies.find((one) => one.name === pairCookie);
  assert.match(id, /^[0-9a-f]{32}$/);
  assert.equal(set?.httpOnly, true);
  assert.equal(set?.sameSite, "Strict");
  assert.equal(set?.maxAge, pairingMs / 1000);
  assert.equal(response.cookies.some((one) => one.name === wallCookie), false, "nothing that reads the wall yet");
});

test("the phone types the code, and the screen's next look gets the wall's cookie for a year and drops its pairing cookie", async () => {
  const { app } = await buildApp();
  const { id } = await startPairing(app);
  const waiting = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  assert.deepEqual(waiting.json(), { state: "waiting", seconds: 300 });
  const confirmed = await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } });
  assert.deepEqual([confirmed.statusCode, confirmed.json()], [200, { paired: true }]);
  const paired = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  assert.deepEqual(paired.json(), { state: "paired", seconds: 0 });
  const given = paired.cookies.find((one) => one.name === wallCookie);
  assert.equal(given?.value, settings.token, "the same read-only access as the wall's token");
  assert.equal(given?.httpOnly, true);
  assert.equal(given?.sameSite, "Strict");
  assert.equal(given?.maxAge, 60 * 60 * 24 * wallCookieDays);
  assert.equal(paired.cookies.find((one) => one.name === pairCookie)?.value, "");
  const again = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  assert.deepEqual(again.json(), { state: "gone", seconds: 0 }, "a pairing gives its cookie once");
  assert.equal(again.cookies.some((one) => one.name === wallCookie), false);
});

test("waiting on a pairing is a long poll that answers as soon as the phone confirms it", { timeout: 5_000 }, async () => {
  const { app } = await buildApp(allOn, 2_000);
  const { id } = await startPairing(app);
  const started = Date.now();
  const looking = app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  await new Promise((resolve) => setTimeout(resolve, 50));
  await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } });
  const response = await looking;
  assert.equal(response.json().state, "paired");
  assert.ok(Date.now() - started < 1_500, "it didn't wait out the 2 seconds");
});

test("a code lasts 5 minutes, then the screen is told it's gone and starts again", async () => {
  const { app, clock } = await buildApp();
  const { id } = await startPairing(app);
  clock.at += pairingMs;
  const confirmed = await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } });
  assert.deepEqual([confirmed.statusCode, confirmed.json()], [404, noSuchCode]);
  const looked = await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  assert.deepEqual(looked.json(), { state: "gone", seconds: 0 });
  assert.equal(looked.cookies.find((one) => one.name === pairCookie)?.value, "");
});

test("a screen asking again replaces its own pairing, and two screens never share a code", async () => {
  const { app } = await buildApp();
  const first = await startPairing(app);
  const again = await startPairing(app, { [pairCookie]: first.id });
  assert.equal(again.response.json().code, "123456", "its old code is free again, so it can come back");
  assert.notEqual(again.id, first.id);
  const other = await startPairing(app);
  assert.match(other.response.json().code, /^\d{6}$/);
  assert.notEqual(other.response.json().code, "123456", "the second screen's code was made again, as 123456 was taken");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: first.id } })).json().state, "gone");
});

test(`at most ${mostPairings} screens pair at once`, async () => {
  const { app } = await buildApp();
  for (let i = 0; i < mostPairings; i++) assert.equal((await startPairing(app)).response.statusCode, 200);
  const refused = await startPairing(app);
  assert.equal(refused.response.statusCode, 429);
  assert.equal(refused.id, "");
});

test("a wrong code is refused, and after five wrong codes every waiting pairing is dropped so it can't be guessed", async () => {
  const { app } = await buildApp();
  const { id } = await startPairing(app);
  for (let i = 1; i < mostWrongCodes; i++) {
    const wrong = await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
    assert.deepEqual([wrong.statusCode, wrong.json()], [404, noSuchCode]);
  }
  const fifth = await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
  assert.deepEqual([fifth.statusCode, fifth.json()], [429, tooManyWrongCodes]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } })).statusCode, 404, "the right code is gone too");
  assert.equal((await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } })).json().state, "gone");
});

test("a right code resets the count of wrong ones", async () => {
  const { app } = await buildApp();
  await startPairing(app);
  for (let i = 1; i < mostWrongCodes; i++) await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } })).statusCode, 200);
  await startPairing(app);
  for (let i = 1; i < mostWrongCodes; i++) assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } })).statusCode, 404);
});

test("a code must be six digits, and a pairing cookie that isn't one of the hub's is ignored", async () => {
  const { app } = await buildApp();
  for (const payload of [{ code: "12345" }, { code: "1234567" }, { code: 123456 }, { code: "12345a" }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload })).statusCode, 400, JSON.stringify(payload));
  }
  for (const id of ["nope", "0".repeat(31), `${"0".repeat(32)}x`]) {
    assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } })).json(), { state: "gone", seconds: 0 });
  }
});

test("pairing logs say what happened, never a code or a pairing's cookie", async () => {
  const logs: string[] = [];
  const { app } = await buildApp(allOn, 40, undefined, logs);
  const { id } = await startPairing(app);
  await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "999000" } });
  await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } });
  await app.inject({ method: "GET", url: "/wall/pair", cookies: { [pairCookie]: id } });
  const all = logs.join("");
  assert.ok(!all.includes("123456") && !all.includes("999000") && !all.includes(id) && !all.includes(settings.token), all.slice(0, 400));
  for (const said of ["a screen started pairing, showing a code", "a pairing code was wrong", "a screen was paired from the phone", "a paired screen took its login and can show the wall"]) assert.ok(all.includes(said), said);
});

test("the old token login is gone: the wall's page pairs from the phone instead", async () => {
  const { app } = await buildApp();
  assert.equal((await app.inject({ method: "POST", url: "/wall/login", payload: { token: settings.token } })).statusCode, 404);
});

test("logging out clears the wall's cookie", async () => {
  const { app } = await buildApp();
  const response = await app.inject({ method: "POST", url: "/wall/logout" });
  assert.equal(response.statusCode, 200);
  const cleared = response.cookies.find((one) => one.name === wallCookie);
  assert.equal(cleared?.value, "");
});

const sample = { at: "2026-11-30T07:02:00.000Z", clock: "07:02", day: "Monday morning", phase: "morning", mode: "normal", modeUntil: null, speaking: "wobble", remote: false, wand: false, weatherTop: "off" as const, standby: null, notes: null, music: null, items: [], train: null, timers: [], playing: null, morning: null } satisfies WallPicture;

test("the wall's picture is given as it was made, never kept by the browser", async () => {
  const { app } = await buildApp(allOn, 40, async () => sample);
  for (const url of ["/wall", "/wall/"]) {
    const response = await app.inject({ method: "GET", url });
    assert.equal(response.statusCode, 200, url);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.deepEqual(response.json(), sample);
  }
});

test("with no picture to give it says so, and one that fails is a 502 in plain words", async () => {
  const none = await buildApp();
  assert.deepEqual([(await none.app.inject({ method: "GET", url: "/wall" })).statusCode, (await none.app.inject({ method: "GET", url: "/wall" })).json()], [503, { error: "The wall has nothing to show yet" }]);
  const failing = await buildApp(allOn, 40, async () => Promise.reject(new Error("secret detail")));
  const response = await failing.app.inject({ method: "GET", url: "/wall" });
  assert.deepEqual([response.statusCode, response.json()], [502, { error: "Couldn't put the wall's picture together" }]);
});

test("asking for a code needs a JSON body, so another site's page can't ask for one without the browser asking first", async () => {
  const { app } = await buildApp();
  const plain = await app.inject({ method: "POST", url: "/wall/pair", headers: { "content-type": "text/plain" }, payload: "x" });
  assert.deepEqual([plain.statusCode, plain.json()], [415, pairNeedsJson]);
  assert.equal(plain.cookies.length, 0);
  const form = await app.inject({ method: "POST", url: "/wall/pair", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "a=b" });
  assert.equal(form.statusCode, 415);
  const disguised = await app.inject({ method: "POST", url: "/wall/pair", headers: { "content-type": "text/plain; charset=application/json" }, payload: "{}" });
  assert.equal(disguised.statusCode, 415, "JSON named anywhere but the start isn't JSON");
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair", headers: { "content-type": "application/json; charset=utf-8" }, payload: "{}" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair", payload: {} })).statusCode, 200);
});

test("with LOGIN_GUARD on, pairing over plain http is refused, so its cookies only ever go over https", async () => {
  const { app } = await buildApp(allOn, 40, undefined, undefined, true);
  const plain = await app.inject({ method: "POST", url: "/wall/pair", headers: { "x-forwarded-proto": "http" }, payload: {} });
  assert.deepEqual([plain.statusCode, plain.json()], [403, plainHttpPairing]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pair", headers: { "x-forwarded-proto": "http" } })).statusCode, 403);
  const secure = await app.inject({ method: "POST", url: "/wall/pair", headers: { "x-forwarded-proto": "https" }, payload: {} });
  const id = secure.cookies.find((one) => one.name === pairCookie);
  assert.equal(id?.secure, true);
  await app.inject({ method: "POST", url: "/wall/pair/confirm", headers: { "x-forwarded-proto": "https" }, payload: { code: "123456" } });
  const paired = await app.inject({ method: "GET", url: "/wall/pair", headers: { "x-forwarded-proto": "https" }, cookies: { [pairCookie]: id?.value ?? "" } });
  assert.equal(paired.cookies.find((one) => one.name === wallCookie)?.secure, true);
});

test("wrong codes only count for 5 minutes, so typos days apart never drop the screens that are pairing", async () => {
  const { app, clock } = await buildApp();
  const { id } = await startPairing(app);
  for (let i = 1; i < mostWrongCodes; i++) await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
  clock.at += pairingMs - 1_000;
  await app.inject({ method: "POST", url: "/wall/pair", cookies: { [pairCookie]: id }, payload: {} });
  clock.at += 2_000;
  const later = await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
  assert.deepEqual([later.statusCode, later.json()], [404, noSuchCode], "the old ones are more than 5 minutes old now");
});

test("a look that's cut off just as its code is confirmed doesn't take the login, so the screen's next look still can", { timeout: 5_000 }, async () => {
  const real = createPairings({ makeCode: () => "123456" });
  let collected = 0;
  const pairings = {
    ...real,
    wait: async (_id: string, _ms: number, signal: AbortSignal) => {
      await new Promise((resolve) => signal.addEventListener("abort", resolve, { once: true }));
      return { state: "paired" as const, seconds: 60 };
    },
    collect: (id: string, now: number) => {
      collected++;
      return real.collect(id, now);
    },
  };
  const app = Fastify();
  await app.register(cookie);
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk: createJarvisDesk(), pairings, waitMs: 2_000 });
  const started = await app.inject({ method: "POST", url: "/wall/pair", payload: {} });
  const id = started.cookies.find((one) => one.name === pairCookie)?.value ?? "";
  await app.listen({ port: 0, host: "127.0.0.1" });
  try {
    const port = (app.server.address() as import("node:net").AddressInfo).port;
    const looking = new AbortController();
    const dropped = fetch(`http://127.0.0.1:${port}/wall/pair`, { headers: { cookie: `${pairCookie}=${id}` }, signal: looking.signal }).catch(() => "dropped");
    await new Promise((resolve) => setTimeout(resolve, 50));
    looking.abort();
    assert.equal(await dropped, "dropped");
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(collected, 0);
  } finally {
    await app.close();
  }
});

test("a screen paired from the phone posts an event, and a wrong code posts none", async () => {
  const posted: unknown[] = [];
  const { app } = await buildApp(allOn, 40, undefined, undefined, false, { post: (kind, facts) => (posted.push([kind, facts]), null) });
  await startPairing(app);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "654321" } })).statusCode, 404);
  assert.deepEqual(posted, []);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" } })).statusCode, 200);
  assert.deepEqual(posted, [["screen.paired", undefined]]);
});

test("the wall's token may read the wall, one page's details, today's events, the events feed, the wand, the media page's posters, the album covers, the weather along the top and the newest clip of his voice and the music bars' loudness and the night sky and the new look's pages and the picture of the room and the marble maze, and the lab notebook's photos only as its own read (while the notebook is there), and nothing else", () => {
  assert.deepEqual([...wallReads].sort(), ["GET /events/feed", "GET /events/today", "GET /library/poster/:id", "GET /media/poster/:id", "GET /spotify/cover/:id", "GET /wall", "GET /wall/bench/look", "GET /wall/jarvis", "GET /wall/look/:page", "GET /wall/loudness", "GET /wall/maze", "GET /wall/pages/:id", "GET /wall/room/:layer", "GET /wall/sky", "GET /wall/voice/clip", "GET /wall/voice/next", "GET /wall/wand", "GET /wall/weather"]);
  assert.equal(notebookPhotoRead, "GET /notebook/photos/:photo");
  for (const route of [notebookPhotoRead, "GET /notebook", "POST /notebook/search", "POST /notebook", "POST /notebook/:id/brain", "GET /workshop-log/all", "DELETE /workshop-log/notebook/:id", "GET /media", "POST /media/search", "POST /media/request", "GET /media/downloads", "POST /media/library/scan"]) assert.ok(!wallReads.has(route), route);
  for (const route of ["GET /library", "GET /library/search", "GET /library/titles/:id", "GET /library/sessions", "POST /library/play", "GET /library/stream/:id", "GET /library/youtube", "GET /library/youtube/search", "POST /library/show"]) assert.ok(!wallReads.has(route), route);
});

const openOnlyDetails = Object.fromEntries(openOnlyPages.map((id) => [id, async () => ({ kind: id })]));

async function pagesApp(options: { privatePages?: string[]; mode?: string | null; logs?: string[]; pageDetails?: Partial<Record<string, () => Promise<unknown>>> } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  await app.register(cookie);
  const mode = { now: options.mode ?? null };
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: options.privatePages ?? [] }, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails: options.pageDetails ?? openOnlyDetails });
  return { app, clock, desk, mode };
}

test("a look that's waiting answers when lockdown starts and when it's undone, each time with no page, and the undo doesn't bring one back", async () => {
  const lock = { on: false };
  const logs: string[] = [];
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  await app.register(cookie);
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: [] }, desk, waitMs: 5_000, locked: () => lock.on, show, pageDetails: openOnlyDetails });
  const read = async (after: number) => (await app.inject({ method: "GET", url: `/wall/jarvis?after=${after}` })).json();
  show.start({ sets: [], pages: ["server", "sky"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words" }, () => true, Date.now());
  const before = await read(-1);
  assert.equal(before.page.id, "server");
  const started = performance.now();
  const waiting = read(before.seq);
  lock.on = true;
  const locked = await waiting;
  assert.ok(performance.now() - started < 4_000, "before the look's own time was up");
  assert.deepEqual([locked.lockdown, locked.page, locked.show], [true, null, null]);
  assert.equal((await read(-1)).seq, locked.seq, "closed once, not at every look");
  desk.openPage("server", "words", Date.now());
  const undoing = read((await read(-1)).seq);
  lock.on = false;
  const undone = await undoing;
  assert.deepEqual(["lockdown" in undone, undone.page], [false, null]);
  assert.deepEqual(logs.flatMap((line) => (JSON.parse(line).page?.closed === true ? [JSON.parse(line).page.why] : [])), ["locked down", "lockdown undone"]);
  await app.close();
});

test("the hub lists the wall's pages with the words that open them, which are private, and how long one shows", async () => {
  const { app } = await pagesApp({ privatePages: ["deals"] });
  const listed = await app.inject({ method: "GET", url: "/wall/pages" });
  assert.equal(listed.statusCode, 200);
  const body = listed.json();
  assert.equal(body.seconds, 120);
  assert.deepEqual(body.pages.map((page: { id: string }) => page.id), pageIds);
  assert.deepEqual(body.pages.find((page: { id: string }) => page.id === "dealwatch"), { id: "dealwatch", title: "Deals", say: wallPages.find((page) => page.id === "dealwatch")?.say, private: true, listed: true, tabs: wallTabs.filter((tab) => tab.page === "dealwatch").map((tab) => ({ id: tab.id, title: tab.title, say: tab.say, private: true, ...(tab.of === undefined ? {} : { of: tab.of }) })) });
  assert.equal(body.pages.find((page: { id: string }) => page.id === "server").private, false);
});

test("a page that gives its details only while open, and has none because its switches are off, is left off the list and never opened, whichever page it is", async () => {
  const logs: string[] = [];
  const { app } = await pagesApp({ pageDetails: { brain: async () => ({ kind: "brain" }) }, logs });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json();
  assert.deepEqual(listed.pages.map((page: { id: string }) => page.id), pageIds.filter((id) => ["daymap", "settings", "calendar", "how", "ask", "train", "server", "security", "music", "dealwatch", "overnight", "robots"].includes(id) || (tabsOf(id).length === 0 && !openOnlyPages.includes(id))));
  assert.deepEqual(listed.pages.find((page: { id: string }) => page.id === "server").tabs.map((tab: { id: string }) => tab.id), ["server", "health", "code"], "and of its tabs, only the ones with something behind them");
  assert.ok(!JSON.stringify(listed).includes("what's new to watch"), "Jarvis isn't told the media page's words while it's off");
  assert.ok(!JSON.stringify(listed).includes("weather doing"), "nor the weather page's");
  assert.ok(!JSON.stringify(listed).includes("show me the memory"), "nor the memory tab's");
  const goneOnes = retiredPages.filter((one) => one.page === null).map((one) => one.id);
  const stillThere = ["remember", "github", "mum", "calendar", "daymap", "dealwatch"];
  const switchedOffPages = openOnlyPages.filter((id) => id !== "brain" && !cardOnlyPages.includes(id) && !goneOnes.includes(id) && !stillThere.includes(id));
  for (const page of goneOnes) {
    const refused = await app.inject({ method: "POST", url: "/wall/page", payload: { page, by: "words" } });
    assert.deepEqual([refused.statusCode, refused.json()], [404, pageGone], page);
  }
  for (const page of switchedOffPages) {
    const refused = await app.inject({ method: "POST", url: "/wall/page", payload: { page, by: "words" } });
    assert.deepEqual([refused.statusCode, refused.json()], [404, pageSwitchedOff], page);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null, "nothing was opened");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "brain", by: "words" } })).statusCode, 200, "an open-only page with details opens");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "words" } })).statusCode, 200, "a page that isn't open-only opens without details, as its card");
  for (const page of stillThere) assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page, by: "words" } })).statusCode, 200, `${page} went to a tab that's there without it`);
  const refusedLines = logs.map((line) => JSON.parse(line)).filter((line) => line.page?.refused === "switched off");
  assert.deepEqual(refusedLines.map((line) => line.page), switchedOffPages.map((id) => ({ id, by: "words", refused: "switched off" })));
  const on = await pagesApp({ pageDetails: openOnlyDetails });
  assert.deepEqual((await on.app.inject({ method: "GET", url: "/wall/pages" })).json().pages.map((page: { id: string }) => page.id), pageIds, "with them on every page is listed");
});

test("opening a page puts it on the screen's long poll, with who opened it, and back takes it off", async () => {
  const { app, clock } = await pagesApp();
  const opened = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "backup", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [200, { open: "backup", seconds: 120 }]);
  clock.at += 5_000;
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, { id: "security", tab: "backup", by: "words", ageMs: 5_000, title: "Security", old: "backup" });
  const back = await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  assert.deepEqual([back.statusCode, back.json()], [200, { back: true }]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "jarvis" } })).json(), { back: false });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().backs, 2, "each back is counted, open or not");
});

test("a page can be opened for its own length: the view says it only when it isn't two minutes, the page goes after it, and the log says the seconds only when asked", async () => {
  const logs: string[] = [];
  const { app, clock } = await pagesApp({ logs });
  const opened = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "backup", by: "words", seconds: 30 } });
  assert.deepEqual([opened.statusCode, opened.json()], [200, { open: "backup", seconds: 30 }]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, { id: "security", tab: "backup", by: "words", ageMs: 0, shownMs: 30_000, title: "Security", old: "backup" });
  clock.at += 29_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "security");
  clock.at += 1_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null, "gone after its 30 seconds");
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "backup", by: "words", seconds: 600 } });
  clock.at += 599_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.shownMs, 600_000, "still up long after two minutes");
  clock.at += 1_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null, "gone after its 10 minutes");
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "backup", by: "words" } });
  assert.equal("shownMs" in (await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, false, "a plain open is exactly as before");
  const lines = logs.map((line) => JSON.parse(line) as { page?: Record<string, unknown> }).filter((line) => line.page !== undefined);
  assert.deepEqual(lines.map((line) => line.page), [{ id: "backup", by: "words", seconds: 30 }, { id: "backup", by: "words", seconds: 600 }, { id: "backup", by: "words" }]);
});

test("an open-only page's details last as long as the page itself", async () => {
  const { app, clock } = await pagesApp();
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "brain", by: "words", seconds: 300 } });
  clock.at += 200_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/brain" })).statusCode, 200, "past two minutes, but inside its five");
  clock.at += 100_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/brain" })).statusCode, 404);
});

test("seconds must be a whole number from 10 to 600, or the page isn't opened", async () => {
  const { app } = await pagesApp();
  for (const seconds of [9, 601, 0, -10, 30.5, "30", null, 3600]) {
    const response = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "jarvis", seconds } });
    assert.deepEqual([response.statusCode, response.json()], [400, pageSecondsWrong], JSON.stringify(seconds));
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
  for (const seconds of [10, 120, 600]) assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "jarvis", seconds } })).json(), { open: "server", seconds });
});

test("only a listed page, opened in a known way, is taken", async () => {
  const { app } = await pagesApp();
  for (const payload of [{ page: "stars", by: "words" }, { page: "Server", by: "words" }, { by: "words" }, { page: "server" }, { page: "server", by: "claude" }, { page: "server", by: "phone" }, ["server", "words"]]) {
    const response = await app.inject({ method: "POST", url: "/wall/page", payload });
    assert.equal(response.statusCode, 400, JSON.stringify(payload));
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: "server" })).statusCode, 415);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "stars", by: "words" } })).json(), noSuchPage);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "x" } })).json(), pageByWrong);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page/back", payload: {} })).json(), pageByWrong);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
});

test("with guests here an old page that's hidden is hidden under every name it's read by", async () => {
  const watching = { kind: "media", playing: [{ who: "MADE-UP-WATCHER" }] };
  const { app, mode } = await pagesApp({ privatePages: ["media"], mode: "guest", pageDetails: { media: async () => watching, library: async () => ({ kind: "library" }) } });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "library", by: "words" } })).statusCode, 200);
  for (const name of ["media", "downloads"]) {
    const read = await app.inject({ method: "GET", url: `/wall/pages/${name}` });
    assert.deepEqual([read.statusCode, read.json()], [403, privateInGuest], name);
    assert.ok(!read.body.includes("MADE-UP-WATCHER"));
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/everything" })).statusCode, 200, "the rest of the page is still read");
  const listed = (await app.inject({ method: "GET", url: "/wall/pages" })).json().pages.find((page: { id: string }) => page.id === "library");
  assert.deepEqual(listed.tabs.filter((tab: { private: boolean }) => tab.private).map((tab: { id: string }) => tab.id), ["media", "downloads"], "and Jarvis is told both are private");
  mode.now = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "library", by: "words" } })).statusCode, 200);
  for (const name of ["media", "downloads"]) assert.deepEqual((await app.inject({ method: "GET", url: `/wall/pages/${name}` })).json().details, watching, name);
});

test("a private page isn't opened in guest mode, and one already open disappears when guest mode starts", async () => {
  const { app, mode } = await pagesApp({ privatePages: ["deals"], mode: "guest" });
  const refused = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "deals", by: "words" } });
  assert.deepEqual([refused.statusCode, refused.json()], [403, privateInGuest]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "words" } })).statusCode, 200, "every other page shows in guest mode");
  mode.now = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", payload: { page: "deals", by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "dealwatch");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().privateNow, [], "outside guest mode the private list isn't sent");
  mode.now = "guest";
  const inGuest = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual([inGuest.page, inGuest.privateNow], [null, privateIdsOf(["deals"])], "in guest mode the screen is told which pages to keep shut, for anything it opens itself");
  mode.now = null;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "dealwatch", "without modes the hub has no guest mode, so nothing is hidden");
});

test("a screen waiting on the long poll hears within a second or so when guest mode starts or ends, so a private page goes at once", { timeout: 10_000 }, async () => {
  const app = Fastify();
  await app.register(cookie);
  const mode = { now: "normal" as string | null };
  const desk = createJarvisDesk();
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: ["deals"] }, desk, waitMs: 8_000, mode: () => mode.now });
  desk.openPage("deals", "words", Date.now());
  const seq = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json().seq;
  const started = Date.now();
  setTimeout(() => (mode.now = "guest"), 100);
  const answered = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${seq}` })).json();
  assert.ok(Date.now() - started < privacyCheckMs * 2 + 500, `took ${Date.now() - started} ms`);
  assert.deepEqual([answered.page, answered.privateNow], [null, privateIdsOf(["deals"])]);
  const quiet = Date.now();
  setTimeout(() => (mode.now = "bedtime"), 100);
  const out = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${seq}` })).json();
  assert.ok(Date.now() - quiet < privacyCheckMs * 2 + 500);
  assert.deepEqual([out.page?.id, out.privateNow], ["dealwatch", []]);
  await app.close();
  const calm = Fastify();
  await calm.register(cookie);
  const calmMode = { now: "normal" };
  calm.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: ["deals"] }, desk: createJarvisDesk(), waitMs: 2_500, mode: () => calmMode.now });
  const calmSeq = (await calm.inject({ method: "GET", url: "/wall/jarvis" })).json().seq;
  setTimeout(() => (calmMode.now = "bedtime"), 100);
  const unchanged = Date.now();
  await calm.inject({ method: "GET", url: `/wall/jarvis?after=${calmSeq}` });
  assert.ok(Date.now() - unchanged >= 2_300, "a mode change that hides nothing doesn't wake it");
  await calm.close();
});

test("a screen that says which pages it was last told are private is answered at once when that's no longer so, even if guest mode changed between its polls", { timeout: 10_000 }, async () => {
  const app = Fastify();
  await app.register(cookie);
  const mode = { now: "normal" as string | null };
  const desk = createJarvisDesk();
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: ["deals", "server"] }, desk, waitMs: 4_000, mode: () => mode.now });
  desk.openPage("deals", "words", Date.now());
  const first = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual([first.page?.id, first.privateNow], ["dealwatch", []]);
  mode.now = "guest";
  const started = Date.now();
  const answered = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${first.seq}&private=` })).json();
  assert.ok(Date.now() - started < 300, `took ${Date.now() - started} ms`);
  assert.deepEqual([answered.page, answered.privateNow], [null, privateIdsOf(["deals", "server"])]);
  const held = Date.now();
  setTimeout(() => (mode.now = "normal"), 1_500);
  const out = (await app.inject({ method: "GET", url: `/wall/jarvis?after=${first.seq}&private=${[...privateIdsOf(["deals", "server"]), "brain"].reverse().join(",")}` })).json();
  assert.ok(Date.now() - held >= 1_400, "a screen already told the same pages waits, whatever order it sends them in and with names that aren't private");
  assert.deepEqual([out.page?.id, out.privateNow], ["dealwatch", []]);
  mode.now = "guest";
  const stale = Date.now();
  await app.inject({ method: "GET", url: `/wall/jarvis?after=${first.seq}&private=deals` });
  assert.ok(Date.now() - stale < 300, "one told only some of them is answered at once");
  for (const bad of ["Deals", "deals,", ",deals", "deals,,server", "deals%20server", "a".repeat(21), Array.from({ length: 151 }, () => "deals").join(",")]) {
    assert.equal((await app.inject({ method: "GET", url: `/wall/jarvis?after=${first.seq}&private=${bad}` })).statusCode, 400, bad);
  }
  assert.equal((await app.inject({ method: "GET", url: `/wall/jarvis?after=${first.seq}&private=deals&private=server` })).statusCode, 400, "given twice");
  await app.close();
});

test("the logs say which page, how it was opened and what was refused, and nothing else", async () => {
  const logs: string[] = [];
  const { app } = await pagesApp({ privatePages: ["deals"], mode: "guest", logs });
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "server", by: "jarvis" } });
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "deals", by: "words" } });
  await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  const lines = logs.map((line) => JSON.parse(line)).filter((line) => line.page !== undefined);
  assert.deepEqual(lines.map((line) => [line.msg, line.page]), [
    ["a page was opened on the wall", { id: "server", by: "jarvis" }],
    ["a private page wasn't opened on the wall, in guest mode", { id: "deals", by: "words", refused: "private in guest mode" }],
    ["the wall was sent back to its main page", { by: "words", wasOpen: true }],
  ]);
});

test("a screen reads a page's details with the wall's token, never a private page in guest mode, and a page with no details says so", { timeout: 5_000 }, async () => {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  await app.register(cookie);
  const mode = { now: "normal" as string | null };
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: ["train"] }, mode: () => mode.now, pageDetails: { train: async () => ({ kind: "trains", rows: [] }), backup: async () => Promise.reject(new Error("the backup state file is missing")) } });
  const read = await app.inject({ method: "GET", url: "/wall/pages/train" });
  assert.equal(read.statusCode, 200);
  assert.equal(read.headers["cache-control"], "no-store");
  assert.deepEqual([read.json().id, read.json().details], ["train", { kind: "trains", rows: [] }]);
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wall/pages/server" })).statusCode, (await app.inject({ method: "GET", url: "/wall/pages/server" })).json()], [404, noPageDetails]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/stars" })).json(), noSuchPage);
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wall/pages/backup" })).statusCode, (await app.inject({ method: "GET", url: "/wall/pages/backup" })).json()], [502, pageDetailsFailed]);
  mode.now = "guest";
  assert.deepEqual([(await app.inject({ method: "GET", url: "/wall/pages/train" })).statusCode, (await app.inject({ method: "GET", url: "/wall/pages/train" })).json()], [403, privateInGuest]);
  assert.ok(wallReads.has("GET /wall/pages/:id") && !wallReads.has("GET /wall/pages"), "screens read one page's details, never the list with its words");
  const failed = logs.map((line) => JSON.parse(line)).filter((line) => line.msg === "a page's details couldn't be read");
  assert.deepEqual(failed.map((line) => [line.level, line.page]), [[40, { id: "backup", why: "the backup state file is missing" }], [40, { id: "backup", why: "the backup state file is missing" }]], "a warning with the page and the hub's own reason");
  await app.close();
});

test("the brain's details are given only while its page has been up less than the two minutes a page stays", async () => {
  const app = Fastify();
  await app.register(cookie);
  const desk = createJarvisDesk();
  const clock = { at: 5_000_000 };
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk, now: () => clock.at, pageDetails: { brain: async () => ({ kind: "brain" }) } });
  const read = async () => (await app.inject({ method: "GET", url: "/wall/pages/brain" })).statusCode;
  assert.equal(await read(), 404);
  desk.openPage("brain", "jarvis", clock.at);
  assert.equal(await read(), 200);
  clock.at += pageShownMs - 1;
  assert.equal(await read(), 200, "still up");
  clock.at += 1;
  assert.equal(await read(), 404, "after two minutes with nobody saying back, the titles aren't given");
  await app.close();
  const real = createJarvisDesk();
  const stuck: JarvisDesk = { ...real, view: (at) => ({ ...real.view(at), page: { id: "brain", by: "jarvis", ageMs: pageShownMs } }) };
  const guarded = Fastify();
  await guarded.register(cookie);
  guarded.register(wall, { prefix: "/wall", features: allOn, settings, desk: stuck, now: () => clock.at, pageDetails: { brain: async () => ({ kind: "brain" }) } });
  assert.equal((await guarded.inject({ method: "GET", url: "/wall/pages/brain" })).statusCode, 404, "the route keeps its own two-minute limit, whatever the desk says");
  await guarded.close();
});

test("Jarvis tells the wall his switches, they come back on the switches page, and a bad list is a 400 naming the shape", async () => {
  const logs: string[] = [];
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  await app.register(cookie);
  const told = createJarvisSwitches();
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features: allOn, settings, jarvisSwitches: told, now: () => 7_000, pageDetails: { switches: async () => told.view(7_000) } });
  const posted = await app.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: { JARVIS_VOICE: "kokoro", JARVIS_WALL: "on", JARVIS_GUEST: "off" } } });
  assert.deepEqual([posted.statusCode, posted.json()], [200, { count: 3 }]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/switches" })).json().details.switches, [["JARVIS_VOICE", "kokoro"], ["JARVIS_WALL", "on"], ["JARVIS_GUEST", "off"]]);
  await app.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: { JARVIS_VOICE: "kokoro", JARVIS_WALL: "on", JARVIS_GUEST: "off" } } });
  const changes = logs.filter((line) => line.includes("Jarvis told the wall his switches"));
  assert.equal(changes.length, 1, "the same list again isn't logged");
  assert.deepEqual(JSON.parse(changes[0]).jarvisSwitches, { count: 3, on: 2 });
  assert.ok(!logs.join("").includes("kokoro"), "the log has counts, never his settings");
  const refused = await app.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: { JARVIS_PERSONA: "a long persona text" } } });
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: jarvisSwitchesShape }]);
  const big = await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: { "content-type": "application/json" }, payload: JSON.stringify({ switches: { JARVIS_WALL: "on" }, pad: "x".repeat(5000) }) });
  assert.equal(big.statusCode, 413);
  const names = (count: number) => Object.fromEntries(Array.from({ length: count }, (_, i) => [`JARVIS_LONGER_NAMES_${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}_AB`, "off"]));
  assert.equal(Object.keys(names(1))[0].length, 25, "a little longer than his longest name today");
  const most = await app.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: names(mostJarvisSwitches) } });
  assert.deepEqual([most.statusCode, most.json()], [200, { count: 110 }], "110 of them fit under the body limit");
  const over = await app.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: names(mostJarvisSwitches + 1) } });
  assert.deepEqual([over.statusCode, over.json()], [400, { error: jarvisSwitchesShape }]);
  const off = Fastify();
  await off.register(cookie);
  off.register(wall, { prefix: "/wall", features: { ...allOn, wall: false }, settings });
  assert.deepEqual([(await off.inject({ method: "POST", url: "/wall/jarvis/switches", payload: { switches: {} } })).statusCode], [404]);
  assert.ok(!wallReads.has("POST /wall/jarvis/switches"), "the wall's own token can't tell the hub Jarvis's switches");
});

test("each wrong pairing code is counted for the security page, the one that drops every pairing too, and a right one isn't", async () => {
  const counted: string[] = [];
  const codes = ["123456", "654321"];
  const app = Fastify({ trustProxy: true });
  await app.register(cookie);
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features: allOn, settings, pairings: createPairings({ makeCode: () => codes.shift() ?? "999999" }), tally: { add: (kind) => void counted.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) } });
  await startPairing(app);
  for (let i = 0; i < mostWrongCodes; i++) await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "000000" } });
  assert.deepEqual(counted, Array.from({ length: mostWrongCodes }, () => "pairing"), "the fifth, which drops them all, counts too");
  await startPairing(app);
  await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "654321" } });
  assert.equal(counted.length, mostWrongCodes, "a right code isn't counted");
});

test("a look-up coming off the wall posts lookup.finished with how many sites it read (not those only found), once, and nothing without a feed or with WALL_LOOKUPS off", async () => {
  const lookUp = { step: "reading", searches: 2, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "not read" }, { site: "example.com", state: "found" }, { site: "example.edu", state: "reading" }] };
  for (const [lookUps, withFeed] of [[true, true], [true, false], [false, true]] as const) {
    const posts: { kind: string; facts: unknown; at: string | undefined }[] = [];
    const events: EventSink = {
      post(kind, facts, at) {
        posts.push({ kind, facts, at: at?.toISOString() });
        return null;
      },
    };
    const clock = { at: 1_000_000 };
    const app = Fastify();
    await app.register(cookie);
    app.decorateRequest("caller", "hub");
    app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, lookUps }, desk: createJarvisDesk(), now: () => clock.at, waitMs: 40, events: withFeed ? events : undefined });
    await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "looking", muted: null, heard: null, said: null, lookUp } });
    clock.at += 1_000;
    await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "speaking", muted: null, heard: null, said: null } });
    clock.at += 1_000;
    await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "done", muted: null, heard: null, said: null } });
    assert.deepEqual(posts, lookUps && withFeed ? [{ kind: "lookup.finished", facts: { sites: 1 }, at: new Date(1_001_000).toISOString() }] : []);
  }
});

test("with WALL_LOOKUPS off a look-up's cards are dropped as they come in, and with it on they're kept for the wall, logged only as counts", async () => {
  const lookUp = { step: "reading", searches: 2, cards: [{ site: "example.org", state: "read" }, { site: "example.net", state: "not read" }, { site: "example.com", state: "found" }] };
  for (const lookUps of [false, true]) {
    const logs: string[] = [];
    const clock = { at: 1_000_000 };
    const desk = createJarvisDesk();
    const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
    await app.register(cookie);
    app.decorateRequest("caller", "hub");
    app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, lookUps }, desk, now: () => clock.at, waitMs: 40 });
    const posted = await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "looking", muted: null, heard: null, said: null, lookUp } });
    assert.equal(posted.statusCode, 200);
    assert.deepEqual(desk.view(clock.at).lookUp, lookUps ? lookUp : null);
    assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().lookUp, lookUps ? lookUp : null);
    clock.at += 4_200;
    await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "thinking", muted: null, heard: null, said: null, lookUp: { ...lookUp, step: "answering" } } });
    clock.at += 1_000;
    await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "speaking", muted: null, heard: null, said: null } });
    const told = logs.map((line) => JSON.parse(line) as { msg: string; wall?: unknown }).filter((line) => line.msg.includes("look-up"));
    if (!lookUps) {
      assert.deepEqual(told, []);
      continue;
    }
    assert.deepEqual(
      told.map((line) => [line.msg, line.wall]),
      [
        ["a look-up went up on the wall", { lookUp: { started: true, step: "reading" } }],
        ["a look-up came off the wall", { lookUp: { ended: true, lastStep: "answering", shownMs: 5_200, searches: 2, cards: 3, found: 1, read: 1, notRead: 1, stillReading: 0 } }],
      ],
    );
    assert.ok(logs.every((line) => !line.includes("example.")), "no site's name is ever logged");
  }
});

test("the weather along the top is a no-store read of the hub's small answer, quiet in the log, and a 404 saying how to switch it on when it's off", async () => {
  const logs: string[] = [];
  const top = { sky: "rain" as const, intensity: 2 as const, windMph: 14, day: true, ripples: false };
  let asked = 0;
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  await app.register(cookie);
  app.register(wall, { prefix: "/wall", features: allOn, settings, weatherTop: () => (asked++, top) });
  const read = await app.inject({ method: "GET", url: "/wall/weather" });
  assert.deepEqual([read.statusCode, read.json(), read.headers["cache-control"], asked], [200, top, "no-store", 1]);
  assert.deepEqual(logs.map((line) => JSON.parse(line)).filter((line) => line.level < 40), [], "screens read it every 5 minutes, so it logs warnings only");
  const off = Fastify();
  await off.register(cookie);
  off.register(wall, { prefix: "/wall", features: allOn, settings });
  const refused = await off.inject({ method: "GET", url: "/wall/weather" });
  assert.deepEqual([refused.statusCode, refused.json()], [404, weatherTopOff]);
  const wallOff = Fastify();
  await wallOff.register(cookie);
  wallOff.register(wall, { prefix: "/wall", features: { ...allOn, wall: false }, settings, weatherTop: () => top });
  assert.deepEqual((await wallOff.inject({ method: "GET", url: "/wall/weather" })).json(), switchedOff);
  await Promise.all([app.close(), off.close(), wallOff.close()]);
});

test("Jarvis's token never reads the details of a page that holds outside text, whichever page that is; the wall, the phone and the hub's token do", async () => {
  assert.ok(outsideTextPages.length > 0);
  for (const id of outsideTextPages) {
    assert.ok(privateNames.includes(id), id);
    const desk = createJarvisDesk();
    desk.openPage(id, "words", 1_000_000);
    let reads = 0;
    const ask = { hidden: () => false, desk, now: () => 1_000_100, warn: () => undefined, pageDetails: { [id]: async () => ({ read: ++reads }) } };
    assert.deepEqual(await readPageDetails(id, { ...ask, caller: "jarvis" }), { code: 403, body: notForJarvis }, id);
    assert.equal(reads, 0, `${id} wasn't read for him at all`);
    for (const caller of ["wall", "login", "hub"]) assert.equal((await readPageDetails(id, { ...ask, caller })).code, 200, `${id} for ${caller}`);
    assert.equal(reads, 3);
    for (const tab of wallTabs.filter((one) => one.was?.includes(id) === true)) assert.deepEqual(await readPageDetails(tab.id, { ...ask, caller: "jarvis" }), { code: 403, body: notForJarvis }, `${tab.id} is the same read by its tab's name`);
  }
  const desk = createJarvisDesk();
  desk.openPage("server", "words", 1_000_000);
  const plain = await readPageDetails("server", { caller: "jarvis", hidden: () => false, desk, now: () => 1_000_100, warn: () => undefined, pageDetails: { server: async () => ({ nodes: 3 }) } });
  assert.equal(plain.code, 200, "a page of the hub's own words is still his to read");
});

test("moving the wall's page logs the move, who it's by, its phrase and the page's short name, never a page's or a slideshow's title", async () => {
  const logs: string[] = [];
  const planted = "Quokka Dossier Nine";
  const stepped = { name: `${planted} set`, sets: [], page: { id: "server", title: planted }, position: 1, count: 2, upNext: [{ id: "deals", title: `${planted} next` }], gapSeconds: 30, order: "in order", held: null, leftSeconds: 20, minutesLeft: 5, by: "words" };
  let running = false;
  const show = { control: () => (running ? stepped : null), tick: () => undefined, takenOver: () => undefined, view: () => null, lastEnd: () => null } as unknown as SlideShow;
  const app = Fastify({ logger: { level: "info", stream: { write: (line: string) => void logs.push(line) } } });
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, trackpad: true }, desk: createJarvisDesk(), now: () => 1_000_000, waitMs: 40, pageDetails: openOnlyDetails, show, folders: createFolderPick() });
  const move = async (what: string) => (await app.inject({ method: "POST", url: "/wall/page/move", payload: { move: what, by: "wand" } })).json();
  const next = await move("next");
  const up = await move("up");
  running = true;
  const step = await move("next");
  running = false;
  const closed = await move("close");
  assert.deepEqual([typeof next.open, up.open, step.show.page.title, closed.back], ["string", homeOf(next.open)?.folder, planted, true], "a page was opened, then its folder, a slideshow was stepped and the wall was sent back");
  const titles = [next.title, up.title, planted];
  for (const title of titles) assert.ok(typeof title === "string" && title.length > 3 && title !== next.open && title !== up.open, `${title} is a title, not a short name`);
  const all = logs.join("\n");
  for (const title of titles) assert.ok(!all.includes(title), `${title} is in the log`);
  assert.deepEqual(logs.map((line) => JSON.parse(line)).filter((line) => line.move !== undefined).map((line) => [line.msg, line.move]), [
    ["the wall's page was moved", { do: "next", by: "wand", phrase: "show-next", open: next.open }],
    ["the wall's page was moved", { do: "up", by: "wand", phrase: "up-a-level", open: up.open }],
    ["the wall's page was moved", { do: "next", by: "wand", phrase: "show-next", show: true }],
    ["the wall's page was moved", { do: "close", by: "wand", phrase: "back" }],
  ]);
  await app.close();
});

test("only Jarvis, or the hub's token he uses without his own, tells the wall what he's doing, his switches and the brain's summary", async () => {
  const who: { caller: Caller } = { caller: "login" };
  const app = Fastify();
  await app.register(cookie);
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = who.caller));
  const desk = createJarvisDesk();
  const switches = createJarvisSwitches();
  const brainMaps = createBrainMaps();
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk, jarvisSwitches: switches, brainMaps, now: () => 1_000_000, waitMs: 40 });
  const brain = { builtAt: "2026-11-28T11:59:00.000Z", notes: [{ path: "me/about.md", title: "About me", about: null, reviewed: null, changedAt: "2026-11-27T10:00:00.000Z" }], links: [], inbox: [], skipped: 0 };
  const his = [
    { url: "/wall/jarvis", payload: { activity: "speaking", muted: false, heard: null, said: "Done, all off." } },
    { url: "/wall/jarvis/switches", payload: { switches: { JARVIS_WALL: "on" } } },
    { url: "/wall/jarvis/brain", payload: { brain } },
  ];
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as const) {
    who.caller = caller;
    for (const one of his) {
      const refused = await app.inject({ method: "POST", ...one });
      assert.deepEqual([refused.statusCode, refused.json()], [403, jarvisTells], `${caller} ${one.url}`);
    }
  }
  assert.equal(desk.view(1_000_000).seq, 0, "nothing was put up as his");
  assert.deepEqual([switches.view(1_000_000), brainMaps.view(1_000_000)], [null, null], "and no switches or summary were taken as his");
  for (const caller of ["jarvis", "hub"] as const) {
    who.caller = caller;
    for (const one of his) assert.equal((await app.inject({ method: "POST", ...one })).statusCode, 200, `${caller} ${one.url}`);
  }
  await app.close();
});

test("castTalkFor offers hold to talk only with WALL_CAST_TALK and TALK on and the wall there, and only to the phone's login or the hub's token", () => {
  const on = { castTalk: true as const };
  const features = { wall: true, talk: true };
  assert.equal(castTalkFor(on, features, "login"), true);
  assert.equal(castTalkFor(on, features, "hub"), true);
  for (const caller of ["wall", "jarvis", "deckbuilder", "location", "none"] as const) assert.equal(castTalkFor(on, features, caller), false, caller);
  assert.equal(castTalkFor({}, features, "login"), false, "off by default");
  assert.equal(castTalkFor(on, { wall: true, talk: false }, "login"), false, "needs TALK");
  assert.equal(castTalkFor(on, { wall: false, talk: true }, "login"), false, "needs the wall");
});

test("a screen asking for a pairing code, or logging out, sends at most a small body: up to the limit works as before, one byte more is a 413 and starts no pairing", async () => {
  const { app } = await buildApp();
  const padded = (bytes: number) => `{${" ".repeat(bytes - 2)}}`;
  const send = (url: string, payload: string) => app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload });
  assert.deepEqual([pairBodyLimit, wallLogoutBodyLimit], [256, 256]);
  const over = await send("/wall/pair", padded(pairBodyLimit + 1));
  assert.deepEqual([over.statusCode, over.cookies.length], [413, 0]);
  const fits = await send("/wall/pair", padded(pairBodyLimit));
  assert.deepEqual([fits.statusCode, fits.json().code, fits.cookies[0]?.name], [200, "123456", pairCookie], "the first code is still unused");
  assert.equal((await send("/wall/logout", padded(wallLogoutBodyLimit + 1))).statusCode, 413);
  const out = await send("/wall/logout", padded(wallLogoutBodyLimit));
  assert.deepEqual([out.statusCode, out.json()], [200, { status: "logged out" }]);
});

test("what he's looking at and the yes he waits for reach the wall; guests see only the hub", async () => {
  const app = Fastify();
  await app.register(cookie);
  app.decorateRequest("caller", "hub");
  const mode = { now: "normal" };
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk: createJarvisDesk(), now: () => 1000, waitMs: 20, mode: () => mode.now });
  const post = (payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "needs", ...payload } });
  assert.equal((await post({ using: [{ id: "mail", state: "looking" }], yes: { counts: "phone", from: "phone", ms: 60_000 } })).statusCode, 200);
  const shown = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual([shown.using, shown.yes.say], [[{ id: "mail", name: "Your mail", state: "looking" }], "tap yes"]);
  mode.now = "guest";
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().using, [{ id: "hub", name: "The hub", state: "looking" }]);
  const bad = await post({ using: [{ id: "mail", state: "looking", subject: "Your parcel" }] });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.json().error, /^using must be a list/);
});

test("the facts under his words reach a screen, never Jarvis, guests or a locked wall", async () => {
  const desk = createJarvisDesk();
  const now: { mode: string; locked: boolean; caller: "wall" | "jarvis" } = { mode: "normal", locked: false, caller: "wall" };
  const app = Fastify();
  await app.register(cookie);
  app.decorateRequest("caller", "wall");
  app.addHook("onRequest", async (request) => void (request.caller = now.caller));
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk, now: () => 1000, waitMs: 20, mode: () => now.mode, locked: () => now.locked });
  const rows = async () => (await app.inject({ method: "GET", url: "/wall/jarvis" })).json().rows;
  desk.report({ activity: "speaking", muted: false, heard: null, said: "Just the one.", lookUp: null }, 1000);
  desk.tellRows?.([["Next", "18:30 Dentist"]]);
  assert.deepEqual(await rows(), [["Next", "18:30 Dentist"]]);
  now.caller = "jarvis";
  assert.equal(await rows(), undefined);
  now.caller = "wall";
  now.mode = "guest";
  assert.equal(await rows(), undefined);
  now.mode = "normal";
  now.locked = true;
  assert.equal(await rows(), undefined);
});

test("in lockdown the wall isn't told what he's looking at", async () => {
  const desk = createJarvisDesk();
  let locked = false;
  const app = Fastify();
  await app.register(cookie);
  app.decorateRequest("caller", "hub");
  app.register(wall, { prefix: "/wall", features: allOn, settings, desk, now: () => 1000, waitMs: 20, locked: () => locked });
  await app.inject({ method: "POST", url: "/wall/jarvis", payload: { activity: "thinking", using: [{ id: "mail", state: "looking" }] } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().using.length, 1);
  locked = true;
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual([view.lockdown, "using" in view], [true, false]);
});
