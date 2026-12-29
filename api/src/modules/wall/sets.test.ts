import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Features, WallSettings } from "../../config.js";
import { readConfig } from "../../config.js";
import { createJarvisDesk } from "./jarvis.js";
import { openOnlyPages, pageIds, resolvePage, wallPages } from "./pages.js";
import { wallTabs } from "./tabs.js";
import { noShowRunning, setsOff, showControlWrong, wall, wallReads } from "./routes.js";
import { createSlideShow, gapSecondsUsually, leastGapSeconds, mostGapSeconds, mostShowMinutes, mostShowPages, nothingToShow, notShowable, pageSets, pagesOfAsk, readShowAsk, readShowControl, setIds, setsPage, shuffled, showRefreshMs, type ShowAsk } from "./sets.js";

const allOn: Features = { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true };
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };
const openOnlyDetails = Object.fromEntries(openOnlyPages.map((id) => [id, async () => ({ kind: id })]));
const never = () => false;

function ask(extra: Partial<ShowAsk> = {}): ShowAsk {
  return { sets: [], pages: ["server", "sky", "brain"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words", ...extra };
}

test("the five sets from the board, each named, with words to say and only the register's real pages, the city in two", () => {
  assert.deepEqual(setIds, ["visual", "data", "network", "projects", "plans"]);
  assert.deepEqual(pageSets.map((set) => set.name), ["Visual", "Data", "Network", "Projects", "People & plans"]);
  for (const set of pageSets) {
    assert.ok(set.pages.length >= 3 && set.pages.length <= 8, set.id);
    for (const id of set.pages) assert.ok((pageIds.includes(id) || wallTabs.some((tab) => tab.id === id)) && id !== "pages", `${set.id}: ${id}`);
    assert.equal(new Set(set.pages.map((id) => JSON.stringify(resolvePage(id)))).size, set.pages.length, `${set.id}: no two are the same tab`);
    assert.equal(new Set(set.pages).size, set.pages.length, set.id);
    for (const words of set.say) assert.match(words, /^show me [a-z' ]{2,40}[a-z]$/, words);
  }
  assert.deepEqual(pageSets.filter((set) => set.pages.includes("server")).map((set) => set.id), ["visual", "network"]);
  const pageWords = [...wallPages, ...wallTabs].flatMap((page) => page.say);
  for (const words of pageSets.flatMap((set) => set.say)) assert.ok(!pageWords.includes(words), `${words} isn't a page's words`);
  assert.deepEqual([leastGapSeconds, mostGapSeconds, gapSecondsUsually, mostShowPages, mostShowMinutes], [5, 600, 20, 30, 60]);
});

test("a show asks for sets or pages from the list, keeps the gap between 5 seconds and 10 minutes, and caps pages and minutes", () => {
  assert.deepEqual(readShowAsk({ sets: ["network"], by: "words" }), { sets: ["network"], pages: [], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words" });
  assert.deepEqual(readShowAsk({ pages: ["sky"], gapSeconds: 1, count: 500, minutes: 999, order: "shuffled", by: "jarvis" }), { sets: [], pages: ["sky"], gapSeconds: 5, order: "shuffled", count: 30, minutes: 60, by: "jarvis" });
  assert.equal((readShowAsk({ pages: ["sky"], gapSeconds: 4000, by: "claude" }) as ShowAsk).gapSeconds, 600);
  assert.equal((readShowAsk({ pages: ["sky"], gapSeconds: 19.6, count: 0, minutes: 0, by: "claude" }) as ShowAsk).gapSeconds, 20);
  assert.equal((readShowAsk({ pages: ["sky"], count: 0, minutes: 0, by: "claude" }) as ShowAsk).count, 1);
  assert.equal((readShowAsk({ pages: ["sky"], count: 0, minutes: 0, by: "claude" }) as ShowAsk).minutes, 1);
  for (const body of [null, [], "sky", { by: "words" }, { sets: ["network"], pages: ["sky"], by: "words" }, { sets: ["stars"], by: "words" }, { sets: ["data", "data"], by: "words" }, { pages: ["stars"], by: "words" }, { pages: ["sky", "sky"], by: "words" }, { pages: ["sets"], by: "words" }, { pages: ["pages"], by: "words" }, { pages: Array.from({ length: 31 }, () => "sky"), by: "words" }, { pages: ["sky"], by: "wand" }, { pages: ["sky"] }, { pages: ["sky"], gapSeconds: "20", by: "words" }, { pages: ["sky"], gapSeconds: Number.NaN, by: "words" }, { pages: ["sky"], order: "random", by: "words" }, { pages: ["sky"], by: "words", extra: 1 }, { sets: "network", by: "words" }]) {
    assert.ok("refused" in (readShowAsk(body) as object), JSON.stringify(body));
  }
  assert.deepEqual(pagesOfAsk({ sets: ["visual", "network"], pages: [] }), ["server", "sky", "brain", "how", "growth", "explorer", "network", "security"], "two sets are one list, each page once");
  assert.equal(readShowControl({ do: "next", by: "words" }), "next");
  assert.equal(readShowControl({ do: "go on", by: "claude" }), "go on");
  for (const body of [{ do: "skip", by: "words" }, { do: "next" }, { do: "next", by: "wand" }, { do: "next", by: "words", x: 1 }, null]) assert.equal(readShowControl(body), null, JSON.stringify(body));
});

test("a show opens each page in order with the gap between, and ends after one round, sending the wall back", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  const started = show.start(ask(), () => true, 0);
  assert.ok("started" in started);
  assert.deepEqual(started.started, { name: "Your pages", sets: [], page: { id: "server", title: "The server" }, position: 1, count: 3, upNext: [{ id: "sky", title: "Night sky", position: 2 }, { id: "brain", title: "What he knows", position: 3 }], gapSeconds: 20, order: "in order", held: null, leftSeconds: 20, minutesLeft: 60, by: "words" });
  assert.equal(desk.view(0).page?.id, "server");
  assert.equal(desk.view(0).page?.by, "words");
  show.tick(never, 19_999);
  assert.equal(desk.view(19_999).page?.id, "server");
  assert.equal(show.view(never, 20_000)?.page.id, "sky");
  assert.equal(desk.view(20_000).page?.id, "sky");
  assert.equal(show.view(never, 45_000)?.leftSeconds, 15);
  assert.equal(show.view(never, 40_000)?.page.id, "brain");
  assert.deepEqual(show.view(never, 40_000)?.upNext, []);
  assert.equal(show.view(never, 60_000), null);
  assert.equal(desk.view(60_000).page, null, "the wall goes back to its main page");
  assert.equal(show.lastEnd(), "finished");
});

test("how many to show goes round the list again, and the minutes cap ends it whatever is left", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask({ count: 5, gapSeconds: 300, minutes: 25 }), () => true, 0);
  assert.equal(show.view(never, 900_000)?.page.id, "server", "the fourth page is the first again");
  assert.equal(show.view(never, 900_000)?.position, 4);
  assert.equal(show.view(never, 25 * 60_000 - 1)?.minutesLeft, 1);
  assert.equal(show.view(never, 25 * 60_000), null);
  assert.equal(show.lastEnd(), "time");
  assert.equal(desk.view(25 * 60_000).page, null);
});

test("a long gap keeps its page on the wall by opening it again each minute, past the two minutes a page usually shows", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask({ gapSeconds: 600 }), () => true, 0);
  const opens = desk.view(0).opens;
  for (let at = 1_000; at <= 300_000; at += 1_000) show.tick(never, at);
  assert.equal(desk.view(300_000).page?.id, "server");
  assert.ok(desk.view(300_000).opens - opens >= 4 && desk.view(300_000).opens - opens <= 5, String(desk.view(300_000).opens - opens));
  assert.ok((desk.view(300_000).page?.ageMs ?? Infinity) < showRefreshMs);
});

test("going faster part way through a page gives that page the new time, and skips none", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask(), () => true, 0);
  assert.equal(show.view(never, 18_000)?.position, 1);
  show.pace({ gapSeconds: 5, loop: null }, never, 18_000);
  assert.equal(show.view(never, 18_000)?.position, 1);
  assert.equal(show.view(never, 23_000)?.position, 2);
});

test("pause and stay on this one hold the page until go on, which keeps the time that was left; next and back step and restart the gap", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask(), () => true, 0);
  const paused = show.control("pause", never, 5_000);
  assert.ok(paused !== null && paused !== "ended");
  assert.equal(paused.held, "paused");
  assert.equal(paused.leftSeconds, null);
  assert.equal(show.view(never, 500_000)?.page.id, "server");
  const goneOn = show.control("go on", never, 500_000);
  assert.ok(goneOn !== null && goneOn !== "ended");
  assert.equal(goneOn.leftSeconds, 15);
  assert.equal(show.view(never, 515_000)?.page.id, "sky");
  assert.equal((show.control("stay", never, 516_000) as { held: string }).held, "stay");
  assert.equal((show.control("next", never, 517_000) as { page: { id: string }; held: string }).page.id, "brain", "next still steps while it's held");
  assert.equal((show.control("back", never, 518_000) as { page: { id: string } }).page.id, "sky");
  assert.equal((show.control("back", never, 519_000) as { page: { id: string } }).page.id, "server");
  assert.equal((show.control("back", never, 520_000) as { position: number }).position, 1, "back stops at the first");
  show.control("go on", never, 521_000);
  assert.equal(show.view(never, 521_000)?.leftSeconds, 20, "after a step the whole gap is left");
  assert.equal(show.control("stop", never, 522_000), "ended");
  assert.equal(desk.view(522_000).page, null);
  assert.equal(show.lastEnd(), "stopped");
  assert.equal(show.control("next", never, 523_000), null, "nothing to tell once it's over");
});

test("in guest mode, back with only private pages before stays on this page and keeps the show going", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask({ pages: ["mail", "sky", "brain"] }), () => true, 0);
  show.control("next", never, 1_000);
  const guest = (id: string) => id === "mail";
  const back = show.control("back", guest, 2_000);
  assert.ok(back !== null && back !== "ended", "the show isn't ended");
  assert.equal(back.page.id, "sky");
  assert.equal(back.position, 2);
  assert.equal(desk.view(2_000).page?.id, "sky");
  assert.equal((show.control("next", guest, 3_000) as { page: { id: string } }).page.id, "brain");
  assert.equal((show.control("back", guest, 4_000) as { page: { id: string } }).page.id, "sky", "back to a page guests may see still works");
});

test("a clock moved back doesn't stretch the gap or the show's minutes", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask({ minutes: 10 }), () => true, 1_000_000);
  const view = show.view(never, 400_000);
  assert.ok(view !== null);
  assert.equal(view.leftSeconds, 20, "the gap is never more than the gap");
  assert.equal(view.minutesLeft, 10, "the minutes are never more than asked");
  assert.equal(show.view(never, 420_000)?.page.id, "sky");
  assert.equal(show.view(never, 400_000 + 600_000), null, "it ends ten minutes after the clock went back");
  assert.equal(show.lastEnd(), "time");
});

test("next on the last page ends the show", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask({ pages: ["sky"] }), () => true, 0);
  assert.equal(show.control("next", never, 1_000), "ended");
  assert.equal(show.lastEnd(), "finished");
});

test("shuffled shows each page once in a mixed order", () => {
  const values = [0.1, 0.9, 0.4, 0.7, 0.2];
  const desk = createJarvisDesk();
  const show = createSlideShow(desk, () => values.shift() ?? 0);
  const started = show.start(ask({ pages: ["server", "sky", "brain", "how", "timeline"], order: "shuffled" }), () => true, 0);
  assert.ok("started" in started);
  const seen = [started.started.page.id, ...started.started.upNext.map((page) => page.id)];
  assert.notDeepEqual(seen, ["server", "sky", "brain", "how"]);
  assert.deepEqual(shuffled(["a", "b", "c"], () => 0.99), ["a", "b", "c"]);
  assert.deepEqual(shuffled(["a", "b", "c"], () => 0), ["b", "c", "a"]);
});

test("pages that can't be shown are skipped at the start, a private page is skipped when guest mode starts part-way, and a show with nothing left ends", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  assert.deepEqual(show.start(ask(), () => false, 0), { refused: nothingToShow });
  assert.equal(desk.view(0).page, null);
  const started = show.start(ask({ pages: ["server", "deals", "sky", "brain"] }), (id) => id !== "server", 0);
  assert.ok("started" in started);
  assert.equal(started.started.page.id, "deals");
  const guest = (id: string) => id === "sky";
  assert.deepEqual(show.view(guest, 0)?.upNext.map((page) => page.id), ["brain"]);
  assert.equal(show.view(guest, 20_000)?.page.id, "brain", "the private page is stepped over");
  const desk2 = createJarvisDesk();
  const show2 = createSlideShow(desk2);
  show2.start(ask({ pages: ["deals", "mail"] }), () => true, 0);
  assert.equal(show2.view(() => true, 1_000), null);
  assert.equal(show2.lastEnd(), "nothing left");
});

test("another page opened on the wall takes over from the show, which ends and leaves that page up", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask(), () => true, 0);
  desk.openPage("weather", "wand", 1_000);
  assert.equal(show.view(never, 2_000), null);
  assert.equal(show.lastEnd(), "taken over");
  assert.equal(desk.view(2_000).page?.id, "weather");
});

test("a new show replaces the one running", () => {
  const desk = createJarvisDesk();
  const show = createSlideShow(desk);
  show.start(ask(), () => true, 0);
  show.start(ask({ sets: ["network"], pages: [] }), () => true, 1_000);
  assert.equal(show.view(never, 1_000)?.name, "Network");
  assert.equal(desk.view(1_000).page?.id, "server");
});

test("logs hold numbers and set words, never page names", () => {
  const lines: object[] = [];
  const desk = createJarvisDesk();
  const show = createSlideShow(desk, Math.random, (facts) => lines.push(facts));
  show.start(ask(), () => true, 0);
  show.control("next", never, 1_000);
  show.control("stop", never, 2_000);
  const text = JSON.stringify(lines);
  for (const id of ["server", "sky", "brain"]) assert.ok(!text.includes(id), id);
  assert.deepEqual(lines[0], { show: { started: true, pages: 3, count: 3, gapSeconds: 20, minutes: 60, shuffled: false, by: "words" } });
});

test("the sets page and the sets list skip switched-off and unbuilt pages, and private ones while guests are here", () => {
  assert.equal(notShowable("sets", openOnlyDetails), true);
  assert.equal(notShowable("sky", {}), true, "an open-only page with no details is switched off");
  assert.equal(notShowable("server", { server: undefined }), true, "a page whose details are switched off");
  assert.equal(notShowable("server", {}), false, "a card page with no details shows its card");
  assert.equal(notShowable("deals", undefined), false);
  const page = setsPage({ sky: async () => ({}), playtime: async () => ({}) }, ["playtime"], false);
  assert.equal(page.kind, "sets");
  assert.deepEqual(page.sets.find((set) => set.id === "visual")?.pages.map((one) => one.id), ["server", "sky", "how"]);
  assert.equal(page.sets.find((set) => set.id === "visual")?.skipped, 3, "the brain, how it was built and the explorer have no details here");
  assert.deepEqual(page.sets.find((set) => set.id === "data")?.pages.find((one) => one.id === "games"), { id: "games", title: "Games", private: true });
  const guest = setsPage({ sky: async () => ({}), playtime: async () => ({}) }, ["playtime"], true);
  assert.equal(guest.sets.find((set) => set.id === "data")?.pages.some((one) => one.id === "games"), false);
  assert.equal(guest.guest, true);
});

async function showApp(options: { on?: boolean; privatePages?: string[]; mode?: string | null; logs?: string[]; waitMs?: number } = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const app = Fastify(options.logs === undefined ? {} : { logger: { level: "info", stream: { write: (line: string) => void options.logs?.push(line) } } });
  await app.register(cookie);
  const mode = { now: options.mode ?? null };
  const show = options.on === false ? undefined : createSlideShow(desk);
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages: options.privatePages ?? [] }, desk, now: () => clock.at, waitMs: options.waitMs ?? 40, mode: () => mode.now, pageDetails: { ...openOnlyDetails, server: undefined }, show });
  return { app, clock, desk, mode };
}

test("with page sets off the routes say so and the wall's view has no show in it, as before", async () => {
  const { app } = await showApp({ on: false });
  for (const [method, url] of [["GET", "/wall/sets"], ["POST", "/wall/show"], ["POST", "/wall/show/control"]] as const) {
    const answer = await app.inject({ method, url, payload: method === "POST" ? { pages: ["sky"], by: "words" } : undefined });
    assert.deepEqual([answer.statusCode, answer.json()], [404, setsOff], url);
  }
  assert.equal("show" in (await app.inject({ method: "GET", url: "/wall/jarvis" })).json(), false);
  assert.ok(!wallReads.has("GET /wall/sets") && !wallReads.has("POST /wall/show"), "the wall's own token can't read the sets or start a show");
});

test("the hub lists the sets with the pages it can show, starts a show, and the wall's view carries it", async () => {
  const logs: string[] = [];
  const { app, clock } = await showApp({ privatePages: ["mail"], logs });
  const listed = await app.inject({ method: "GET", url: "/wall/sets" });
  assert.equal(listed.statusCode, 200);
  const body = listed.json();
  assert.equal(body.show, null);
  assert.deepEqual(body.gapSeconds, { least: 5, most: 600, usually: 20 });
  assert.deepEqual(body.most, { pages: 30, minutes: 60 });
  assert.deepEqual(body.sets.find((set: { id: string }) => set.id === "network").pages.map((page: { id: string }) => page.id), ["network", "security", "explorer"], "the server's details are off, so it's skipped");
  assert.equal(body.sets.find((set: { id: string }) => set.id === "plans").pages.find((page: { id: string }) => page.id === "mail").private, true);
  const started = await app.inject({ method: "POST", url: "/wall/show", payload: { sets: ["network"], gapSeconds: 2, by: "jarvis" } });
  assert.equal(started.statusCode, 200);
  assert.equal(started.json().show.gapSeconds, 5);
  assert.equal(started.json().show.page.id, "network");
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.deepEqual([view.page.id, view.page.tab], ["server", "network"]);
  assert.equal(view.page.by, "jarvis");
  assert.equal(view.show.name, "Network");
  clock.at += 5_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "security");
  const paused = await app.inject({ method: "POST", url: "/wall/show/control", payload: { do: "pause", by: "words" } });
  assert.equal(paused.json().show.held, "paused");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/show/control", payload: { do: "skip", by: "words" } })).json(), showControlWrong);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/show/control", payload: { do: "stop", by: "words" } })).json(), { ended: true });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
  const none = await app.inject({ method: "POST", url: "/wall/show/control", payload: { do: "next", by: "words" } });
  assert.deepEqual([none.statusCode, none.json()], [409, noShowRunning]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/sets" })).json().lastEnd, "stopped");
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["server"], by: "words" } })).statusCode, 409, "a page whose details are off can't be shown");
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["stars"], by: "words" } })).statusCode, 400);
  const text = logs.join("\n");
  for (const id of ["network", "devices", "security", "explorer"]) assert.ok(!text.includes(`"${id}"`), id);
});

test("a screen that's waiting hears pause, stay, go on and a step that stays on the same page at once, and none of them counts as another page opened", { timeout: 20_000 }, async () => {
  const { app, clock, desk } = await showApp({ waitMs: 15_000 });
  await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["sky", "brain"], by: "words" } });
  const opens = desk.view(clock.at).opens;
  for (const [what, held, left] of [["pause", "paused", null], ["stay", "stay", null], ["go on", null, 15], ["back", null, 20]] as const) {
    if (what === "pause") clock.at += 5_000;
    const { seq } = desk.view(clock.at);
    const started = performance.now();
    const waiting = app.inject({ url: `/wall/jarvis?after=${seq}` });
    await new Promise((resolve) => setTimeout(resolve, 20));
    await app.inject({ method: "POST", url: "/wall/show/control", payload: { do: what, by: "words" } });
    const heard = (await waiting).json();
    assert.deepEqual([heard.show.held, heard.show.leftSeconds, heard.show.page.id, heard.page.id], [held, left, "sky", "sky"], what);
    assert.ok(performance.now() - started < 7_500, `${what} was heard long before the wait was up`);
  }
  assert.equal(desk.view(clock.at).opens, opens);
});

test("in guest mode the sets list leaves private pages out and a show skips them", async () => {
  const { app } = await showApp({ privatePages: ["mail", "calendar"], mode: "guest" });
  const plans = (await app.inject({ method: "GET", url: "/wall/sets" })).json().sets.find((set: { id: string }) => set.id === "plans");
  assert.deepEqual(plans.pages.map((page: { id: string }) => page.id), ["train"]);
  const started = await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["mail", "calendar", "sky"], by: "words" } });
  assert.equal(started.json().show.page.id, "sky");
  assert.equal(started.json().show.count, 1);
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["mail"], by: "words" } })).statusCode, 409);
});

test("opening a page or saying back ends the show", async () => {
  const { app } = await showApp();
  await app.inject({ method: "POST", url: "/wall/show", payload: { sets: ["visual"], by: "words" } });
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "weather", by: "words" } });
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(view.show, null);
  assert.equal(view.page.id, "weather");
  await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["sky", "brain"], by: "words" } });
  await app.inject({ method: "POST", url: "/wall/page", payload: { page: "sky", by: "words" } });
  const same = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(same.show, null, "asking for the very page that's showing ends the show too, leaving that page up for its two minutes");
  assert.equal(same.page.id, "sky");
  await app.inject({ method: "POST", url: "/wall/show", payload: { sets: ["visual"], by: "words" } });
  await app.inject({ method: "POST", url: "/wall/page/back", payload: { by: "words" } });
  const back = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(back.show, null);
  assert.equal(back.page, null);
});

test("a page opened for a while ends the show and stays up for its own seconds, and the show's own pages keep the usual length", async () => {
  const { app, clock } = await showApp();
  await app.inject({ method: "POST", url: "/wall/show", payload: { pages: ["sky", "brain"], gapSeconds: 600, by: "words" } });
  const showing = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(showing.page.id, "sky");
  assert.equal("shownMs" in showing.page, false, "a show's page has the usual two minutes, opened again each minute");
  const opened = await app.inject({ method: "POST", url: "/wall/page", payload: { page: "weather", by: "jarvis", seconds: 300 } });
  assert.deepEqual(opened.json(), { open: "weather", seconds: 300 });
  const view = (await app.inject({ method: "GET", url: "/wall/jarvis" })).json();
  assert.equal(view.show, null);
  assert.equal(view.page.shownMs, 300_000);
  clock.at += 200_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page.id, "weather", "past two minutes, still up: the show doesn't come back");
  clock.at += 100_000;
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis" })).json().page, null);
});

test("in the whole app the sets are listed and one plays, and without them the wall's view has no show", async () => {
  const { buildApp } = await import("../../app.js");
  const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off"};
  const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
  const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };
  const auth = { authorization: `Bearer ${env.API_TOKEN}` };
  const read = readConfig(base);
  const off = await buildApp({ logger: false, config: { ...read, wall: { ...read.wall, pageSets: undefined } } });
  assert.equal((await off.inject({ method: "GET", url: "/wall/sets", headers: auth })).statusCode, 404);
  assert.equal("show" in (await off.inject({ method: "GET", url: "/wall/jarvis", headers: auth })).json(), false);
  await off.close();
  const on = await buildApp({ logger: false, config: read });
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: auth, payload: { page: "sets", by: "words" } })).statusCode, 404, "the page of sets has gone from the wall, and the sets themselves haven't");
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/sets", headers: auth })).json().sets.map((set: { id: string }) => set.id), setIds);
  assert.equal((await on.inject({ method: "GET", url: "/wall/jarvis", headers: auth })).json().show, null);
  const started = await on.inject({ method: "POST", url: "/wall/show", headers: auth, payload: { sets: ["projects"], by: "claude" } });
  assert.equal(started.statusCode, 200);
  assert.equal((await on.inject({ method: "GET", url: "/wall/jarvis", headers: auth })).json().show.by, "claude");
  await on.close();
});
