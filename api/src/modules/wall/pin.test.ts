import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Features, WallSettings } from "../../config.js";
import { readConfig } from "../../config.js";
import { createJarvisDesk } from "./jarvis.js";
import { openOnlyPages, pageShownMs } from "./pages.js";
import { wall } from "./routes.js";
import { createSlideShow, mostLoopMinutes, type ShowAsk } from "./sets.js";
import { createPins, leaveFallbackMinutes, leaveLength, pinLongestMinutes, pinLongestMs, readPaceAsk, readPinAsk, readPinBy, type LeaveNow } from "./pin.js";
import { nothingOpen, noPin, paceNeedsSets, paceNoShow, pinPrivate, pinRoutes, pinsOff, pinSwitchedOff } from "./pin-routes.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };
const openOnlyDetails = Object.fromEntries(openOnlyPages.map((id) => [id, async () => ({ kind: id })]));
const never = () => false;
const morning = Date.parse("2026-12-03T07:40:00Z");

function showAsk(extra: Partial<ShowAsk> = {}): ShowAsk {
  return { sets: [], pages: ["server", "sky", "brain"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words", ...extra };
}

function pinsWith(extra: { mode?: { now: string | null }; leave?: { now: LeaveNow }; sets?: boolean; hidden?: (id: string) => boolean } = {}) {
  const desk = createJarvisDesk();
  const logs: object[] = [];
  const show = extra.sets === true ? createSlideShow(desk) : undefined;
  const leave = extra.leave;
  const pins = createPins({ desk, mode: extra.mode === undefined ? undefined : () => extra.mode?.now ?? null, leave: leave === undefined ? undefined : () => leave.now, show, hidden: extra.hidden === undefined ? undefined : (open) => extra.hidden?.(open.id) === true, hiddenInShow: extra.hidden, log: (facts) => logs.push(facts) });
  return { desk, pins, logs, show };
}

test("a keep ask names how and who, and a page or minutes only where they fit", () => {
  assert.deepEqual(readPinAsk({ how: "keep", by: "words" }), { page: null, how: "keep", minutes: null, by: "words" });
  assert.deepEqual(readPinAsk({ how: "keep", page: "weather", by: "claude" }), { page: "weather", how: "keep", minutes: null, by: "claude" });
  assert.deepEqual(readPinAsk({ how: "for", minutes: 10, by: "jarvis" }), { page: null, how: "for", minutes: 10, by: "jarvis" });
  assert.deepEqual(readPinAsk({ how: "for", minutes: pinLongestMinutes, page: "sky", by: "words" }), { page: "sky", how: "for", minutes: 720, by: "words" });
  assert.deepEqual(readPinAsk({ how: "leave", by: "words" }), { page: "train", how: "leave", minutes: null, by: "words" });
  assert.deepEqual(readPinAsk({ how: "leave", page: "train", by: "words" }), { page: "train", how: "leave", minutes: null, by: "words" });
  for (const body of [null, [], "keep", { how: "keep" }, { how: "hold", by: "words" }, { how: "keep", by: "wand" }, { how: "keep", by: "words", extra: 1 }, { how: "keep", page: "stars", by: "words" }, { how: "keep", page: 3, by: "words" }, { how: "for", by: "words" }, { how: "for", minutes: 0, by: "words" }, { how: "for", minutes: 721, by: "words" }, { how: "for", minutes: 1.5, by: "words" }, { how: "for", minutes: "10", by: "words" }, { how: "keep", minutes: 10, by: "words" }, { how: "leave", minutes: 10, by: "words" }, { how: "leave", page: "sky", by: "words" }]) {
    assert.ok("refused" in (readPinAsk(body) as object), JSON.stringify(body));
  }
  assert.equal(readPinBy({ by: "words" }), "words");
  for (const body of [null, {}, { by: "wand" }, { by: "words", page: "sky" }]) assert.equal(readPinBy(body), null, JSON.stringify(body));
  assert.deepEqual(readPaceAsk({ gapSeconds: 30, by: "words" }), { gapSeconds: 30, loop: null, by: "words" });
  assert.deepEqual(readPaceAsk({ loop: true, by: "claude" }), { gapSeconds: null, loop: true, by: "claude" });
  for (const body of [null, { by: "words" }, { gapSeconds: 4, by: "words" }, { gapSeconds: 601, by: "words" }, { gapSeconds: 10.5, by: "words" }, { loop: "yes", by: "words" }, { loop: true }, { loop: true, by: "words", count: 3 }]) {
    assert.ok("refused" in (readPaceAsk(body) as object), JSON.stringify(body));
  }
});

test("till I leave lasts to the leave nudge's train, and to the fixed fallback when there's no nudge, no train today or a time it can't read", () => {
  const at = new Date(morning);
  assert.deepEqual(leaveLength({ state: "waiting", expected: "08:12" }, at), { forMs: 33 * 60_000, leave: "nudge" });
  assert.deepEqual(leaveLength({ state: "sent", expected: "07:40" }, at), { forMs: 60_000, leave: "nudge" });
  assert.deepEqual(leaveLength({ state: "sent", expected: "07:40" }, new Date(morning + 50_000)), { forMs: 60_000, leave: "nudge" }, "never under a minute");
  const fallback = { forMs: leaveFallbackMinutes * 60_000, leave: "fallback" };
  assert.deepEqual(leaveLength(undefined, at), fallback);
  for (const leave of [{ state: "off today", expected: "08:12" }, { state: "stopped", expected: "08:12" }, { state: "done", expected: "08:12" }, { state: "waiting", expected: null }, { state: "waiting", expected: "soon" }, { state: "waiting", expected: "07:00" }]) assert.deepEqual(leaveLength(leave, at), fallback, JSON.stringify(leave));
  assert.equal(leaveFallbackMinutes, 30);
});

test("keep this up holds the open page past two minutes until something else opens, then lets it be", () => {
  const { desk, pins, logs } = pinsWith();
  assert.deepEqual(pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, 0), { refused: "nothing open" });
  desk.openPage("weather", "words", 0);
  const kept = pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, 1_000);
  assert.deepEqual(kept, { pinned: { id: "weather", tab: "weather", how: "keep", by: "words", ageMs: 0, leftMs: null } });
  assert.equal(desk.view(1_000).page?.shownMs, pinLongestMs);
  assert.equal(desk.view(3 * 3600_000).page?.id, "weather", "still up after three hours");
  assert.equal(pins.view(3 * 3600_000)?.ageMs, 3 * 3600_000 - 1_000);
  desk.openPage("sky", "words", 3 * 3600_000);
  assert.equal(pins.view(3 * 3600_000 + 1), null);
  assert.equal(pins.lastEnd(), "taken over");
  assert.equal(desk.view(3 * 3600_000 + 1).page?.id, "sky", "the new page stays");
  assert.deepEqual(logs[0], { pin: { pinned: "weather", how: "keep", by: "words", minutes: 720, named: false } });
  assert.deepEqual(logs[1], { pin: { ended: "taken over", page: "weather", how: "keep", heldMs: 3 * 3600_000 + 1 - 1_000 } });
});

test("keep is still at most 12 hours: the desk lets it go then, and the pin says time", () => {
  const { desk, pins } = pinsWith();
  pins.pin({ page: "sky", how: "keep", minutes: null, by: "jarvis" }, 0);
  assert.equal(desk.view(0).page?.by, "jarvis");
  assert.equal(desk.view(pinLongestMs - 1).page?.id, "sky");
  assert.equal(pins.view(pinLongestMs), null);
  assert.equal(pins.lastEnd(), "time");
  assert.equal(desk.view(pinLongestMs).page, null);
});

test("for 10 minutes holds it ten minutes and counts down, and back lets it go at once", () => {
  const { desk, pins } = pinsWith();
  pins.pin({ page: "sky", how: "for", minutes: 10, by: "claude" }, 0);
  assert.equal(desk.view(0).page?.by, "jarvis", "claude opens as jarvis on the desk, as slideshows do");
  assert.equal(pins.view(4 * 60_000)?.leftMs, 6 * 60_000);
  assert.equal(desk.view(9 * 60_000).page?.id, "sky");
  assert.equal(pins.view(10 * 60_000), null);
  assert.equal(pins.lastEnd(), "time");
  pins.pin({ page: "sky", how: "for", minutes: 10, by: "words" }, 20 * 60_000);
  desk.closePage(21 * 60_000);
  assert.equal(pins.view(21 * 60_000), null);
  assert.equal(pins.lastEnd(), "back");
});

test("opening the same page again the ordinary way takes it over too, so its own two minutes win", () => {
  const { desk, pins } = pinsWith();
  pins.pin({ page: "sky", how: "keep", minutes: null, by: "words" }, 0);
  desk.openPage("sky", "words", 5_000);
  assert.equal(pins.view(5_001), null);
  assert.equal(pins.lastEnd(), "taken over");
  assert.equal(desk.view(5_000 + pageShownMs).page, null);
});

test("a kept page that's binned in page review is let go at once and the wall sent back, so a hold can't outlast the bin", () => {
  const binned = new Set<string>();
  const { desk, pins, logs } = pinsWith({ hidden: (id) => binned.has(id) });
  pins.pin({ page: "sky", how: "keep", minutes: null, by: "claude" }, 0);
  assert.equal(pins.view(60_000)?.id, "sky");
  binned.add("sky");
  assert.equal(pins.view(60_001), null);
  assert.equal(pins.lastEnd(), "binned");
  assert.equal(desk.view(60_001).page, null, "and it's off the wall, not left up for 12 hours");
  assert.deepEqual(logs.at(-1), { pin: { ended: "binned", page: "sky", how: "keep", heldMs: 60_001 } });
  assert.equal(pins.letGo("words", 60_002), null, "nothing kept, so let go doesn't open it again");
  assert.equal(desk.view(60_002).page, null);
});

test("let it go gives the page its usual two minutes from now, and says no when nothing's kept", () => {
  const { desk, pins } = pinsWith();
  assert.equal(pins.letGo("words", 0), null);
  pins.pin({ page: "sky", how: "keep", minutes: null, by: "words" }, 0);
  const was = pins.letGo("words", 3600_000);
  assert.equal(was?.id, "sky");
  assert.equal(pins.view(3600_000), null);
  assert.equal(pins.lastEnd(), "let go");
  assert.equal(desk.view(3600_000 + pageShownMs - 1).page?.id, "sky");
  assert.equal(desk.view(3600_000 + pageShownMs).page, null);
});

test("a kept page is let go, and the wall sent back, when the mode changes to bedtime or guest, never by other changes", () => {
  for (const [to, why] of [["bedtime", "bedtime"], ["guest", "guest"]] as const) {
    const mode = { now: "normal" as string | null };
    const { desk, pins } = pinsWith({ mode });
    pins.pin({ page: "sky", how: "keep", minutes: null, by: "words" }, 0);
    mode.now = "gaming";
    assert.equal(pins.view(1_000)?.id, "sky");
    mode.now = null;
    assert.equal(pins.view(2_000)?.id, "sky", "an unknown mode lets nothing go");
    mode.now = to;
    assert.equal(pins.view(3_000), null, to);
    assert.equal(pins.lastEnd(), why);
    assert.equal(desk.view(3_000).page, null, `${to}: back to the main page`);
  }
  const mode = { now: "bedtime" as string | null };
  const { pins } = pinsWith({ mode });
  pins.pin({ page: "sky", how: "keep", minutes: null, by: "words" }, 0);
  assert.equal(pins.view(1_000)?.id, "sky", "kept at bedtime on purpose stays: only a change lets go");
  mode.now = "guest";
  assert.equal(pins.view(2_000), null);
});

test("a page or a loop started at bedtime or for guests stays up in that mode, an unknown mode aside, and is let go the next time the mode starts", () => {
  for (const at of ["bedtime", "guest"]) {
    const mode = { now: at as string | null };
    const kept = pinsWith({ mode });
    kept.pins.pin({ page: "sky", how: "keep", minutes: null, by: "words" }, 0);
    const looped = pinsWith({ sets: true, mode });
    looped.show?.start(showAsk(), () => true, 0);
    looped.pins.pace({ gapSeconds: null, loop: true, by: "words" }, 0);
    const up = (now: number) => {
      looped.pins.tick(now);
      return [kept.pins.view(now)?.id ?? null, looped.show?.view(never, now)?.loop ?? null];
    };
    for (const [now, next] of [[1_000, at], [2_000, null], [3_000, at], [4_000, "normal"]] as const) {
      mode.now = next;
      assert.deepEqual(up(now), ["sky", true], `${at}, then ${next}`);
    }
    mode.now = at;
    assert.deepEqual(up(5_000), [null, null], `${at} again`);
    assert.equal(kept.pins.lastEnd(), at);
    assert.deepEqual([kept.desk.view(5_000).page, looped.desk.view(5_000).page], [null, null], "back to the main page");
  }
});

test("keep the trains up till I leave follows the leave nudge's train and lets go when he's left or the train's gone", () => {
  const leave = { now: { state: "waiting", expected: "08:12" } as LeaveNow };
  const { desk, pins } = pinsWith({ leave });
  const kept = pins.pin({ page: "train", how: "leave", minutes: null, by: "words" }, morning);
  assert.deepEqual("pinned" in kept && kept.pinned, { id: "train", tab: "train", how: "leave", by: "words", ageMs: 0, leftMs: 33 * 60_000, leave: "nudge" });
  leave.now = { state: "sent", expected: "08:12" };
  assert.equal(pins.view(morning + 60_000)?.id, "train");
  leave.now = { state: "stopped", expected: "08:12" };
  assert.equal(pins.view(morning + 120_000), null);
  assert.equal(pins.lastEnd(), "left");
  assert.equal(desk.view(morning + 120_000).page, null);
});

test("a train that slips keeps its page up until it goes", () => {
  const leave = { now: { state: "waiting", expected: "08:12" } as LeaveNow };
  const { desk, pins } = pinsWith({ leave });
  pins.pin({ page: "train", how: "leave", minutes: null, by: "words" }, morning);
  leave.now = { state: "sent", expected: "08:40" };
  pins.view(morning + 60_000);
  desk.view(morning + 60_000);
  assert.equal(pins.view(morning + 45 * 60_000)?.id, "train");
  assert.equal(desk.view(morning + 45 * 60_000).page?.id, "train");
  assert.equal(pins.view(morning + 62 * 60_000), null);
});

test("till I leave without a nudge to follow keeps the trains up for the fallback, and the nudge's later state can't end it", () => {
  const { desk, pins } = pinsWith();
  const kept = pins.pin({ page: "train", how: "leave", minutes: null, by: "words" }, morning);
  assert.equal("pinned" in kept && kept.pinned.leave, "fallback");
  assert.equal(desk.view(morning + 29 * 60_000).page?.id, "train");
  assert.equal(pins.view(morning + 30 * 60_000), null);
  const off = { now: { state: "off today", expected: null } as LeaveNow };
  const later = pinsWith({ leave: off });
  later.pins.pin({ page: "train", how: "leave", minutes: null, by: "words" }, morning);
  assert.equal(later.pins.view(morning + 60_000)?.leave, "fallback");
});

test("a private page open in guest mode isn't this page, and keeping one takes over a running slideshow", () => {
  const { desk, pins } = pinsWith({ hidden: (id) => id === "mail" });
  desk.openPage("mail", "words", 0);
  assert.deepEqual(pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, 0), { refused: "nothing open" });
  const sets = pinsWith({ sets: true });
  sets.show?.start(showAsk(), () => true, 0);
  sets.pins.pin({ page: null, how: "keep", minutes: null, by: "words" }, 1_000);
  assert.equal(sets.show?.view(never, 1_000), null);
  assert.equal(sets.show?.lastEnd(), "taken over");
  assert.equal(sets.desk.view(25_000).page?.id, "server", "the show's page stays, kept");
});

test("pace changes a running show's speed and loops it round until stopped, at most 12 hours, and says when there's none", () => {
  assert.equal(pinsWith().pins.pace({ gapSeconds: 10, loop: null, by: "words" }, 0), "no sets");
  const { desk, pins, show } = pinsWith({ sets: true });
  assert.equal(pins.pace({ gapSeconds: 10, loop: null, by: "words" }, 0), "no show");
  show?.start(showAsk(), () => true, 0);
  const faster = pins.pace({ gapSeconds: 10, loop: null, by: "words" }, 0);
  assert.equal(typeof faster === "object" && faster.gapSeconds, 10);
  assert.equal(typeof faster === "object" && "loop" in faster, false, "no loop field until it loops");
  assert.equal(desk.view(10_000).page === null ? null : (show?.view(never, 10_000)?.page.id ?? null), "sky");
  const opensBefore = desk.view(10_000).opens;
  const looped = pins.pace({ gapSeconds: null, loop: true, by: "words" }, 10_000);
  assert.equal(desk.view(10_000).opens, opensBefore + 1, "the show's page is opened again, so every screen's long poll hears the change");
  assert.equal(typeof looped === "object" && looped.loop, true);
  assert.equal(typeof looped === "object" && looped.minutesLeft, mostLoopMinutes);
  assert.deepEqual(typeof looped === "object" && looped.upNext.map((one) => one.id), ["brain", "server"], "up next goes round");
  assert.equal(show?.view(never, 30_000)?.page.id, "server", "round again instead of finishing");
  assert.equal(show?.view(never, 30_000)?.position, 1);
  assert.equal(show?.view(never, 3 * 3600_000)?.page.id !== undefined, true, "still going after three hours");
  assert.equal(show?.control("next", never, 3 * 3600_000 + 1) !== "ended", true);
  const unlooped = pins.pace({ gapSeconds: null, loop: false, by: "words" }, 4 * 3600_000);
  assert.equal(typeof unlooped === "object" && unlooped.minutesLeft, 60);
});

test("a looping show is stopped when the mode changes to bedtime or guest, and a one-round show isn't watched", () => {
  const mode = { now: "normal" as string | null };
  const { desk, pins, show } = pinsWith({ sets: true, mode });
  show?.start(showAsk(), () => true, 0);
  pins.pace({ gapSeconds: null, loop: true, by: "words" }, 0);
  mode.now = "coding";
  pins.tick(1_000);
  assert.notEqual(show?.view(never, 1_000), null);
  mode.now = "bedtime";
  pins.tick(2_000);
  assert.equal(show?.view(never, 2_000), null);
  assert.equal(show?.lastEnd(), "stopped");
  assert.equal(desk.view(2_000).page, null);
});

async function pinApp(options: { on?: boolean; sets?: boolean; privatePages?: string[]; mode?: { now: string | null } } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const app = Fastify();
  await app.register(cookie);
  const mode = options.mode ?? { now: null };
  const show = options.sets === true ? createSlideShow(desk) : undefined;
  const hidden = (id: string) => mode.now === "guest" && (options.privatePages ?? []).includes(id);
  const pins = options.on === false ? undefined : createPins({ desk, mode: () => mode.now, show, hidden: (open) => hidden(open.id), hiddenInShow: hidden });
  const pageDetails = { ...openOnlyDetails, mail: undefined };
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: options.privatePages ?? [] }, desk, now: () => clock.at, waitMs: 40, mode: () => mode.now, pageDetails, show, pins });
  app.register(pinRoutes, { prefix: "/wall/pin", pins, privatePages: options.privatePages ?? [], mode: () => mode.now, pageDetails, now: () => clock.at });
  return { app, clock, desk, mode };
}

test("with pins off every pin route is a 404 and the wall's view has no pin, as before", async () => {
  const { app } = await pinApp({ on: false });
  for (const [method, url] of [["GET", "/wall/pin"], ["POST", "/wall/pin"], ["POST", "/wall/pin/off"], ["POST", "/wall/pin/pace"]] as const) {
    const answer = await app.inject({ method, url, payload: method === "POST" ? { how: "keep", by: "words" } : undefined });
    assert.deepEqual([answer.statusCode, answer.json()], [404, pinsOff], url);
  }
  assert.equal("pin" in (await app.inject({ method: "GET", url: "/wall/jarvis" })).json(), false);
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "sky", by: "words" } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.shownMs, undefined, "two minutes, as before");
});

test("the pin routes keep a page up, show it in the wall's view, refuse what they should and let it go", async () => {
  const { app, clock } = await pinApp({ privatePages: ["calendar"], mode: { now: "guest" } });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pin" })).json(), { pin: null, lastEnd: null, longestMinutes: 720, leaveFallbackMinutes: 30 });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().pin, null);
  const none = await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "keep", by: "words" } });
  assert.deepEqual([none.statusCode, none.json()], [409, nothingOpen]);
  const wrong = await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "keep", by: "wand" } });
  assert.equal(wrong.statusCode, 400);
  const privately = await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "keep", page: "calendar", by: "words" } });
  assert.deepEqual([privately.statusCode, privately.json()], [403, pinPrivate]);
  const switched = await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "keep", page: "mail", by: "words" } });
  assert.deepEqual([switched.statusCode, switched.json()], [404, pinSwitchedOff]);
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "sky", by: "words" } });
  const kept = await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "for", minutes: 15, by: "words" } });
  assert.deepEqual(kept.json(), { pin: { id: "sky", tab: "sky", how: "for", by: "words", ageMs: 0, leftMs: 15 * 60_000 } });
  clock.at += 5 * 60_000;
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(view.page.id, "sky");
  assert.equal(view.page.shownMs, 15 * 60_000);
  assert.deepEqual(view.pin, { id: "sky", tab: "sky", how: "for", by: "words", ageMs: 5 * 60_000, leftMs: 10 * 60_000 });
  const off = await app.inject({ method: "POST", url: "/wall/pin/off", payload: { by: "words" } });
  assert.deepEqual(off.json(), { letGo: true, page: "sky", seconds: 120 });
  const again = await app.inject({ method: "POST", url: "/wall/pin/off", payload: { by: "words" } });
  assert.deepEqual([again.statusCode, again.json()], [409, noPin]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin/off", payload: {} })).statusCode, 400);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pin" })).json().lastEnd, "let go");
});

test("the wall's view loses the pin when Phil says back", async () => {
  const { app } = await pinApp();
  await app.inject({ method: "POST", url: "/wall/pin", payload: { how: "keep", page: "weather", by: "claude" } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().pin.id, "weather");
  await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(view.pin, null);
  assert.equal(view.page, null);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pin" })).json().lastEnd, "back");
});

test("pace needs page sets and a running show", async () => {
  const bare = await pinApp();
  const noSets = await bare.app.inject({ method: "POST", url: "/wall/pin/pace", payload: { loop: true, by: "words" } });
  assert.deepEqual([noSets.statusCode, noSets.json()], [404, paceNeedsSets]);
  const { app } = await pinApp({ sets: true });
  const noShow = await app.inject({ method: "POST", url: "/wall/pin/pace", payload: { loop: true, by: "words" } });
  assert.deepEqual([noShow.statusCode, noShow.json()], [409, paceNoShow]);
  await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["sky", "brain"], by: "words" } });
  const paced = await app.inject({ method: "POST", url: "/wall/pin/pace", payload: { loop: true, gapSeconds: 45, by: "words" } });
  assert.equal(paced.json().show.loop, true);
  assert.equal(paced.json().show.gapSeconds, 45);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().show.loop, true);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin/pace", payload: { gapSeconds: 3, by: "words" } })).statusCode, 400);
});

test("WALL_PINS is off unless on, and on needs the wall", () => {
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
  const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  assert.equal("pins" in readConfig(base).wall, false);
  assert.equal("pins" in readConfig({ ...base, WALL_PINS: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PINS: "on" }).wall.pins, true);
  assert.throws(() => readConfig({ ...base, WALL_TOKEN: "", WALL_PINS: "on" }), /WALL_PINS \(on needs WALL_TOKEN set too\)/);
  assert.throws(() => readConfig({ ...base, WALL_PINS: "yes" }), /WALL_PINS/);
});

test("in the whole app pins answer only with WALL_PINS on, and with it off the wall's view and page lengths are exactly as before", async () => {
  const { buildApp } = await import("../../app.js");
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
  const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  const auth = { authorization: `Bearer ${env.API_TOKEN}` };
  const wallAuth = { authorization: `Bearer ${env.WALL_TOKEN}` };
  const off = await buildApp({ logger: false, config: readConfig(base) });
  assert.equal((await off.inject({ method: "GET", url: "/wall/pin", headers: auth })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: auth, payload: { page: "today", by: "words" } })).statusCode, 200);
  const before = (await off.inject({ method: "GET", url: "/wall/jarvis", headers: auth })).json();
  assert.equal("pin" in before, false);
  assert.equal("shownMs" in before.page, false);
  await off.close();
  const on = await buildApp({ logger: false, config: readConfig({ ...base, WALL_PINS: "on" }) });
  assert.equal((await on.inject({ method: "GET", url: "/wall/pin", headers: wallAuth })).statusCode, 401, "the wall's token doesn't read the pin route: it gets the pin in its own view");
  const kept = await on.inject({ method: "POST", url: "/wall/pin", headers: auth, payload: { how: "keep", page: "today", by: "claude" } });
  assert.equal(kept.statusCode, 200);
  assert.equal((await on.inject({ method: "GET", url: "/wall/jarvis", headers: wallAuth })).json().pin.how, "keep");
  const leave = await on.inject({ method: "POST", url: "/wall/pin", headers: auth, payload: { how: "leave", by: "words" } });
  assert.equal(leave.json().pin.leave, "fallback", "no leave nudge in this app, so the fallback");
  await on.close();
});
