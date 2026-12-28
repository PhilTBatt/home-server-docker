import assert from "node:assert/strict";
import { test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { Features, PhoneSettings, WallSettings } from "../../config.js";
import type { Canvas } from "../canvas/store.js";
import type { ClaudePages } from "../canvas/claude-pages.js";
import { benchedDesk } from "../bench/desk.js";
import { guestDesk } from "../canvas/guest.js";
import { guestPagesDesk } from "../canvas/page-routes.js";
import { talliedDesk } from "../daymap/desk.js";
import { countedDesk, mostTabsAMinute, wallOpenedRoutes, wallTabNotOpen, wallTabPrivate, wallTabShape, wallTabTooMany } from "../opens/wall.js";
import type { Opens } from "../opens/opens.js";
import { binnedDesk } from "../pagereview/review.js";
import { createPhoneWatch } from "../phone/watch.js";
import type { Lights } from "../wled/lights.js";
import { lightsDesk } from "../wled/lights.js";
import { createFolderPick } from "./folders.js";
import { createJarvisDesk, type JarvisDesk } from "./jarvis.js";
import { noOtherTab } from "./moves.js";
import { hiddenLook, openOnlyPages, pageHeldLongestMs, pageShownMs, resolvePage, tabsOf, wallPages, withForcedPrivate } from "./pages.js";
import { ringingNow, ringKeptMs } from "./phone-page.js";
import { createPins } from "./pin.js";
import { anotherPage, noSuchPage, noSuchTab, notOpenNow, notRinging, pageGone, pageSwitchedOff, privateInGuest, wall, type WallDoes, wallLocked } from "./routes.js";
import { createSlideShow } from "./sets.js";
import { homeTabs, retiredPages, wallTabs } from "./tabs.js";
import { createTrail, trailDesk } from "./trail.js";

const allOn = { wall: true } as Features;
const settings: WallSettings = { token: "w".repeat(40), speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false };
const everyDetail = Object.fromEntries([...openOnlyPages, "phone"].map((id) => [id, async () => ({ kind: id })]));
const ring: PhoneSettings = { ring: "repeat", seconds: 30 };

type AppOptions = { privatePages?: string[]; mode?: string | null; locked?: boolean; details?: Record<string, () => Promise<unknown>>; tabsThere?: (page: string) => string[] | undefined; tabAt?: (page: string) => string | undefined; picksTab?: (page: string) => boolean; look?: WallSettings["look"]; waitMs?: number };

async function tabsApp(options: AppOptions = {}) {
  const clock = { at: 1_000_000 };
  const desk = createJarvisDesk();
  const mode = { now: options.mode ?? null };
  const lock = { on: options.locked === true };
  const who: { caller: Caller } = { caller: "hub" };
  const privatePages = withForcedPrivate(options.privatePages ?? []);
  const watch = createPhoneWatch(() => clock.at);
  const show = createSlideShow(desk);
  const pins = createPins({ desk, show });
  watch.onChange(() => desk.stir());
  const counts: string[] = [];
  const handed: WallDoes[] = [];
  const app = Fastify();
  await app.register(cookie);
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => {
    request.caller = who.caller;
  });
  const pageDetails = options.details ?? everyDetail;
  app.register(wall, { prefix: "/wall", features: allOn, settings: { ...settings, privatePages, trackpad: true, ...(options.look === undefined ? {} : { look: options.look }) }, desk, now: () => clock.at, waitMs: options.waitMs ?? 40, mode: () => mode.now, locked: () => lock.on, pageDetails, folders: createFolderPick(), show, pins, ringing: () => ringingNow(watch.view(), ring), tabsThere: options.tabsThere, tabAt: options.tabAt, picksTab: options.picksTab, handed: (does) => void handed.push(does) });
  app.register(wallOpenedRoutes, { prefix: "/wall/opened", opens: { add: async (ids: Record<string, number>) => void counts.push(...Object.keys(ids)) } as unknown as Opens, there: () => true, guest: () => mode.now === "guest", now: () => clock.at, tabs: { desk, hides: () => hiddenLook(privatePages, mode.now), picked: (at) => show.takenOver(at) } });
  await app.ready();
  const post = async (url: string, payload: object) => {
    who.caller = "hub";
    const reply = await app.inject({ method: "POST", url, payload });
    return [reply.statusCode, reply.json()] as [number, Record<string, unknown>];
  };
  const pick = async (page: string, tab: unknown) => {
    who.caller = "wall";
    const reply = await app.inject({ method: "POST", url: "/wall/opened", payload: { page, tab } });
    return [reply.statusCode, reply.body === "" ? null : reply.json()];
  };
  const look = async () => {
    who.caller = "wall";
    return (await app.inject({ url: "/wall/jarvis" })).json();
  };
  const up = async () => {
    const { page } = await look();
    return page === null ? null : [page.id, page.tab ?? null];
  };
  const read = async (id: string) => {
    who.caller = "wall";
    const reply = await app.inject({ url: `/wall/pages/${id}` });
    return [reply.statusCode, reply.json()] as [number, { details?: { kind: string }; error?: string }];
  };
  const open = (page: string, more: object = {}) => post("/wall/page", { page, by: "words", ...more });
  const move = (what: string) => post("/wall/page/move", { move: what, by: "words" });
  return { handed, app, clock, desk, mode, lock, who, watch, show, pins, counts, post, pick, look, up, read, open, move };
}

test("a tab, an old name or a page opens its page at the right tab, and the screen is told which tab and which old drawing", async () => {
  const { open, look, clock } = await tabsApp();
  assert.deepEqual(await open("memory"), [200, { open: "memory", seconds: 120 }]);
  assert.deepEqual((await look()).page, { id: "server", title: "The server", tab: "memory", by: "words", ageMs: 0, old: "memory" });
  const goes: [string, object][] = [
    ["server", { id: "server", tab: "server", old: "server" }],
    ["devices", { id: "server", tab: "network", old: "network" }],
    ["blocked", { id: "server", tab: "blocked", old: "network" }],
    ["timelapse", { id: "printer", tab: "frame", old: "timelapse" }],
    ["model", { id: "bench", tab: "bench", what: "model", old: "model" }],
    ["trainrun", { id: "train", tab: "train", what: "trainrun", old: "trainrun" }],
    ["wednesday", { id: "calendar", tab: "wednesday" }],
    ["tonight", { id: "weather", tab: "tonight" }],
    ["remember", { id: "calendar", tab: "reminder", old: "remember" }],
    ["mum", { id: "ask", tab: "ask" }],
    ["daymap", { id: "daymap", old: "daymap" }],
    ["football", { id: "football", old: "football" }],
  ];
  for (const [name, wanted] of goes) {
    clock.at += 1_000;
    assert.equal((await open(name))[0], 200, name);
    const { by, ageMs, title, ...page } = (await look()).page;
    assert.deepEqual([page, by, ageMs, typeof title], [wanted, "words", 0, "string"], name);
  }
  assert.deepEqual(await open("house"), [404, pageGone]);
  assert.deepEqual(await open("stars"), [400, noSuchPage]);
});

test("every old name that went somewhere opens it, and every tab opens its page", async () => {
  const { open, up } = await tabsApp();
  for (const one of retiredPages) {
    const [code] = await open(one.id);
    assert.equal(code, one.page === null ? 404 : 200, one.id);
    if (one.page !== null) assert.deepEqual(await up(), [one.page, one.tab], one.id);
  }
  for (const tab of wallTabs.filter((one) => one.id !== "daymap")) {
    assert.equal((await open(tab.id))[0], 200, tab.id);
    assert.deepEqual(await up(), [tab.page, tab.id], tab.id);
  }
});

test("a page whose first tab is off or private opens at the first one that isn't; a tab asked for by name that's off says so", async () => {
  const { open, up, mode } = await tabsApp({ details: { wifi: async () => ({}), today: async () => ({}) } });
  await open("settings");
  assert.deepEqual(await up(), ["settings", "switches"], "connections is off");
  assert.deepEqual(await open("connections"), [404, pageSwitchedOff]);
  await open("daymap");
  assert.deepEqual(await up(), ["daymap", "today"], "with no map, your day still has what happened");
  mode.now = "guest";
  await open("settings");
  assert.deepEqual(await up(), ["settings", "wifi"], "and guests get the Wi-Fi");
  assert.deepEqual(await open("switches"), [403, privateInGuest]);
  assert.deepEqual(await open("daymap"), [403, privateInGuest]);
});

test("each thing that passes a page on to the desk passes its tab too", () => {
  const nobody = () => false;
  const wrap: [string, (desk: JarvisDesk) => JarvisDesk][] = [
    ["the counts", (desk) => countedDesk(desk, () => undefined, nobody)],
    ["page review", (desk) => binnedDesk(desk, nobody)],
    ["the day's tally", (desk) => talliedDesk(desk, { add: async () => undefined } as unknown as Parameters<typeof talliedDesk>[1])],
    ["the cards", (desk) => guestDesk(desk, {} as Canvas, nobody)],
    ["Claude's pages", (desk) => guestPagesDesk(desk, {} as ClaudePages, nobody)],
    ["the workbench", (desk) => benchedDesk(desk, () => undefined)],
    ["the lights", (desk) => lightsDesk(desk, {} as Lights)],
    ["the way back", (desk) => trailDesk(desk, createTrail())],
  ];
  for (const [name, by] of wrap) {
    const inner = createJarvisDesk();
    const desk = by(inner);
    desk.openPage("server", "words", 1_000, 60_000, "memory");
    assert.deepEqual(inner.view(1_000).page, { id: "server", tab: "memory", by: "words", ageMs: 0, shownMs: 60_000 }, name);
    assert.equal(desk.pickTab("network", 2_000), true, name);
    assert.equal(inner.view(2_000).page?.tab, "network", name);
    assert.equal(desk.view(2_000).page?.tab, "network", name);
    inner.closePage(3_000);
    assert.equal(desk.pickHomeTab("train", 3_000), true, name);
    assert.deepEqual(inner.view(3_000).homeTab, { tab: "train", ageMs: 0 }, name);
  }
});

test("picking tabs keeps a page up only for the longest a page may be held since it was first opened", () => {
  const desk = createJarvisDesk();
  const opened = 5_000;
  desk.openPage("server", "words", opened);
  const tabs = ["memory", "network"];
  let picks = 0;
  let at = opened;
  while (at + 100_000 < opened + pageHeldLongestMs) {
    at += 100_000;
    assert.equal(desk.pickTab(tabs[picks++ % 2] ?? "memory", at), true, `still up after ${at - opened} ms`);
    assert.equal(desk.view(at).page?.id, "server");
  }
  assert.ok(picks > 400, "a pick renews it, long past its own two minutes");
  assert.equal(desk.view(opened + pageHeldLongestMs - 1).page?.id, "server");
  assert.equal(desk.view(opened + pageHeldLongestMs).page, null, "then it closes by itself");
  assert.equal(desk.pickTab("memory", opened + pageHeldLongestMs), false, "and a pick can't bring it back");
  desk.openPage("server", "words", opened + pageHeldLongestMs + 1_000);
  assert.equal(desk.pickTab("memory", opened + pageHeldLongestMs + 101_000), true, "opened again, it starts again");
  assert.equal(desk.view(opened + pageHeldLongestMs + 200_000).page?.tab, "memory");
});

test("a kept page keeps its tab, follows one picked while it's up, and is let go on that one", () => {
  const desk = createJarvisDesk();
  const held: unknown[] = [];
  const pins = createPins({ desk, hold: (open) => (held.push(open), null) });
  assert.ok("pinned" in pins.pin({ page: "memory", how: "keep", minutes: null, by: "words" }, 0));
  assert.deepEqual([desk.view(0).page?.id, desk.view(0).page?.tab, pins.view(0)?.tab], ["server", "memory", "memory"]);
  assert.deepEqual(held, [{ id: "server", tab: "memory" }]);
  desk.pickTab("network", 200_000);
  assert.equal(pins.view(200_000)?.tab, "network", "still kept up, on the tab he picked");
  assert.equal(desk.view(10 * 3600_000).page?.tab, "network", "for the time it was kept for");
  pins.letGo("words", 10 * 3600_000);
  assert.deepEqual(desk.view(10 * 3600_000).page, { id: "server", tab: "network", by: "words", ageMs: 0 });
  desk.openPage("model", "words", 11 * 3600_000);
  pins.pin({ page: null, how: "for", minutes: 5, by: "words" }, 11 * 3600_000);
  assert.equal(desk.view(11 * 3600_000).page?.what, "model", "and what was on the workbench stays on it");
});

test("a slideshow of tabs changes tab on the same page, and picking one by hand takes over from it", async () => {
  const { show, up, clock, pick, look } = await tabsApp();
  show.start({ sets: [], pages: ["memory", "network", "sky"], gapSeconds: 20, order: "in order", count: null, minutes: 60, by: "words" }, () => true, clock.at);
  assert.deepEqual(await up(), ["server", "memory"]);
  clock.at += 20_000;
  assert.deepEqual(await up(), ["server", "network"]);
  assert.deepEqual(await pick("server", "health"), [204, null]);
  assert.equal((await look()).show, null);
  assert.deepEqual(await up(), ["server", "health"]);
});

test("a tab's old details are read by any of its names while its page is open, and by none once it's gone", async () => {
  const { open, read, clock } = await tabsApp();
  assert.deepEqual(await read("memory"), [404, notOpenNow]);
  await open("server");
  for (const [name, kind] of [["memory", "memory"], ["network", "network"], ["blocked", "network"], ["devices", "devices"], ["github", "github"], ["growth", "growth"]]) assert.equal((await read(name))[1].details?.kind, kind, name);
  assert.deepEqual(await read("weather"), [404, notOpenNow]);
  assert.deepEqual(await read("house"), [404, noSuchPage]);
  await open("frame");
  assert.equal((await read("frame"))[1].details?.kind, "timelapse");
  await open("games");
  for (const name of ["games", "playtime", "whichgames"]) assert.equal((await read(name))[1].details?.kind, "playtime", name);
  clock.at += pageShownMs;
  assert.deepEqual(await read("playtime"), [404, notOpenNow]);
});

test("in guest mode every private tab is refused by every name it has, to open, to read and to pick, and one that's up goes at once", async () => {
  const { open, read, pick, up, mode, desk, clock } = await tabsApp({ mode: "guest" });
  const hides = hiddenLook(withForcedPrivate([]), "guest");
  for (const tab of wallTabs) {
    const shut = hides.tab(tab.page, tab.id);
    if (tab.page === tab.id && !hides.page(tab.page)) continue;
    assert.deepEqual((await open(tab.id))[0], shut ? 403 : 200, tab.id);
    desk.openPage(tab.page, "words", clock.at);
    if (shut) assert.deepEqual(await read(tab.id), [403, privateInGuest], tab.id);
    clock.at += 60_000;
    assert.deepEqual(await pick(tab.page, tab.id), shut ? [403, wallTabPrivate] : [204, null], tab.id);
  }
  for (const one of retiredPages.filter((old) => old.page !== null)) assert.equal((await open(one.id))[0], hides.page(one.id) ? 403 : 200, one.id);
  mode.now = "normal";
  await open("health");
  assert.deepEqual(await up(), ["server", "health"]);
  mode.now = "guest";
  assert.equal(await up(), null);
  await open("server");
  assert.deepEqual(await up(), ["server", "server"], "the city is still theirs");
});

test("a page with nothing left to show guests is refused in guest mode, never opened empty", async () => {
  const { open, up, mode } = await tabsApp({ details: { connections: async () => ({}), remember: async () => ({}) } });
  for (const page of ["settings", "calendar"]) assert.equal((await open(page))[0], 200, page);
  mode.now = "guest";
  for (const page of ["settings", "calendar"]) assert.deepEqual(await open(page), [403, privateInGuest], `${page} has only private tabs here: no guest Wi-Fi, no Google`);
  assert.equal(await up(), null);
  for (const page of ["server", "how", "music"]) assert.equal((await open(page))[0], 200, page);
});

test("in lockdown there's no page, no tab of Home's and no ringing phone", async () => {
  const { open, look, watch, desk, clock, lock } = await tabsApp();
  desk.pickHomeTab("outside", clock.at);
  watch.started();
  assert.deepEqual([(await look()).homeTab, (await look()).ringing.state], [{ tab: "outside", ageMs: 0 }, "ringing"]);
  lock.on = true;
  const { page, homeTab, ringing, lockdown } = await look();
  assert.deepEqual([page, homeTab, ringing, lockdown], [null, null, null, true]);
  assert.deepEqual(await open("weather"), [423, wallLocked]);
  lock.on = false;
  assert.equal((await open("weather"))[0], 200);
  assert.equal((await look()).page?.id, "weather", "the first page after it's undone stays up, though no screen had looked since");
});

test("Home's tabs are picked only with nothing open, last two minutes, and the ones guests don't get are kept from them", async () => {
  const { open, look, clock, mode, pick } = await tabsApp();
  assert.deepEqual(await open("home", { tab: "server" }), [200, { open: "home", seconds: 120, tab: "server" }]);
  assert.deepEqual((await look()).homeTab, { tab: "server", ageMs: 0 });
  assert.equal((await look()).page, null, "Home isn't a page");
  mode.now = "guest";
  assert.equal((await look()).homeTab, null);
  assert.deepEqual(await open("home", { tab: "train" }), [403, privateInGuest]);
  assert.deepEqual(await pick("home", "print"), [403, wallTabPrivate]);
  assert.deepEqual(await pick("home", "outside"), [204, null]);
  mode.now = null;
  clock.at += pageShownMs - 1;
  assert.deepEqual((await look()).homeTab, { tab: "outside", ageMs: pageShownMs - 1 });
  clock.at += 1;
  assert.equal((await look()).homeTab, null);
  assert.deepEqual(await open("home", { tab: "memory" }), [400, noSuchTab]);
  assert.deepEqual(await open("home"), [200, { open: "home", seconds: 120 }]);
  await open("weather");
  assert.deepEqual(await open("home", { tab: "next" }), [409, anotherPage]);
  assert.equal((await look()).page?.id, "weather");
  assert.deepEqual(await open("home"), [200, { open: "home", seconds: 120 }]);
  assert.equal((await look()).page, null, "asked for with no tab, as picking Home on the list of every page does, it goes there from any page");
  await open("weather");
  assert.deepEqual(await pick("home", "next"), [409, wallTabNotOpen]);
});

test("a tab picked on the wall's screen moves the hub's page to it, gives it two minutes more and is never counted", async () => {
  const { open, pick, up, look, clock, counts, app, who, mode } = await tabsApp();
  await open("server");
  clock.at += 100_000;
  const before = await look();
  assert.deepEqual(await pick("server", "memory"), [204, null]);
  const after = await look();
  assert.deepEqual([after.page.tab, after.page.ageMs, after.opens, after.seq > before.seq], ["memory", 0, before.opens, true]);
  clock.at += 100_000;
  assert.deepEqual(await up(), ["server", "memory"]);
  assert.deepEqual(counts, []);
  for (const [page, tab] of [["server", "moon"], ["server", "nowhere"], ["server", 3], ["server", "trainrun"], ["server", "devices"], ["home", "memory"]] as const) assert.deepEqual(await pick(page, tab), [400, wallTabShape], `${page} ${tab}`);
  assert.deepEqual(await pick("sky", "moon"), [409, wallTabNotOpen], "only the page that's up");
  await open("sky", { seconds: 600 });
  assert.deepEqual(await pick("sky", "moon"), [204, null]);
  assert.deepEqual([(await look()).page.shownMs, (await look()).page.tab], [600_000, "moon"], "a longer time is never cut short");
  clock.at += 600_000;
  assert.deepEqual(await pick("sky", "planets"), [409, wallTabNotOpen], "nor a page that has gone");
  for (const caller of ["hub", "login", "jarvis"] as const) {
    who.caller = caller;
    assert.equal((await app.inject({ method: "POST", url: "/wall/opened", payload: { page: "sky", tab: "moon" } })).statusCode, 403, `${caller}: the others use POST /wall/page`);
  }
  mode.now = "guest";
  await open("sky");
  assert.deepEqual(await pick("sky", "moon"), [204, null], "guests can pick too");
  assert.deepEqual(counts, []);
});

test("at most 60 tabs a minute are taken, apart from the 20 pages that count", async () => {
  const { open, pick, clock, app, who } = await tabsApp();
  await open("sky", { seconds: 600 });
  for (let i = 0; i < mostTabsAMinute; i++) assert.deepEqual(await pick("sky", i % 2 === 0 ? "moon" : "sky"), [204, null]);
  assert.deepEqual(await pick("sky", "moon"), [429, wallTabTooMany]);
  who.caller = "wall";
  assert.equal((await app.inject({ method: "POST", url: "/wall/opened", payload: { page: "sky" } })).statusCode, 204, "the count has a limit of its own");
  clock.at += 60_000;
  assert.deepEqual(await pick("sky", "moon"), [204, null]);
});

test("a gadget's Home closes the page and shows the first of the tabs Home has now, and its Back leaves Home's tab alone", async () => {
  const { handed, open, up, look, mode } = await tabsApp({ privatePages: ["calendar"], tabsThere: (page) => (page === "home" ? ["next", "outside", "print"] : undefined) });
  const [does] = handed;
  const tab = async () => (await look()).homeTab?.tab ?? null;
  await does.move("nexttab", "wand");
  assert.equal(await tab(), "outside");
  await open("server");
  await does.move("close", "wand");
  assert.deepEqual([await up(), await tab()], [null, "outside"]);
  await open("server");
  assert.deepEqual(await does.home("wand"), { code: 200, body: { open: "home" } });
  assert.deepEqual([await up(), await tab()], [null, "next"]);
  await does.move("nexttab", "wand");
  await does.home("wand");
  assert.equal(await tab(), "next", "from Home on another tab");
  mode.now = "guest";
  await does.home("wand");
  assert.equal(await tab(), "outside", "a guest's first tab is the first a guest may see");
});

test("in the new look your day picks its own bit even with no map, and in the old one it's the first that's there", async () => {
  const details = { today: async () => ({}), commute: async () => ({}), wifi: async () => ({}) };
  const picksTab = (page: string) => page === "daymap" || page === "settings";
  const now = await tabsApp({ details, picksTab, look: "new" });
  await now.open("daymap");
  assert.deepEqual(await now.up(), ["daymap", null], "the bit it is now, or goodnight at ten, not always the commute");
  await now.open("commute");
  assert.deepEqual(await now.up(), ["daymap", "commute"], "asked for by name it still opens");
  await now.open("settings");
  assert.deepEqual(await now.up(), ["settings", "switches"], "a page with a first tab of its own name is as it was");
  const old = await tabsApp({ details, picksTab });
  await old.open("daymap");
  assert.deepEqual(await old.up(), ["daymap", "commute"]);
});

test("next tab and previous tab go round the tabs that are there now, on Home when nothing's open", async () => {
  const there: Record<string, string[]> = { server: ["server", "memory", "code"], home: ["next", "outside", "print"] };
  const { open, move, up, look, mode, clock } = await tabsApp({ tabsThere: (page) => there[page], tabAt: (page) => (page === "home" ? "outside" : page === "daymap" ? "commute" : undefined) });
  await open("server");
  const next = await move("nexttab");
  assert.deepEqual(next, [200, { move: "nexttab", phrase: "next-tab", open: "server", tab: "memory", seconds: 120, title: "Memory" }]);
  assert.equal((await move("nexttab"))[1].tab, "code");
  assert.equal((await move("nexttab"))[1].tab, "server", "round to the first");
  assert.deepEqual((await move("previoustab"))[1], { move: "previoustab", phrase: "previous-tab", open: "server", tab: "code", seconds: 120, title: "The code" });
  await open("calendar");
  assert.equal((await move("nexttab"))[1].tab, "month", "with nothing said about a page, all its tabs are there");
  await open("friday");
  assert.equal((await move("nexttab"))[1].tab, "month", "from a day it goes on from the week it's on");
  await open("daymap");
  assert.equal((await move("nexttab"))[1].tab, "today", "your day goes on from the bit that's up");
  await open("football");
  assert.deepEqual(await move("nexttab"), [409, noOtherTab]);
  assert.deepEqual(await up(), ["football", null]);
  clock.at += pageShownMs;
  assert.deepEqual((await move("nexttab"))[1], { move: "nexttab", phrase: "next-tab", open: "home", tab: "print", seconds: 120, title: "Print" });
  assert.deepEqual((await look()).homeTab, { tab: "print", ageMs: 0 });
  mode.now = "guest";
  assert.equal((await move("nexttab"))[1].tab, "next");
  assert.equal((await move("nexttab"))[1].tab, "outside");
  assert.equal((await move("nexttab"))[1].tab, "next", "a guest never lands on the print");
  await open("server");
  assert.deepEqual(await move("nexttab"), [409, noOtherTab], "and only the city is theirs");
});

test("back can be told to close only a page, or only a tab, by any of its names", async () => {
  const { open, post, up } = await tabsApp();
  const back = (only: string) => post("/wall/page/back", { by: "words", only });
  await open("memory");
  for (const other of ["network", "sky", "weather", "house", "phone"]) assert.deepEqual(await back(other), [409, anotherPage], other);
  assert.deepEqual(await back("memory"), [200, { back: true }]);
  await open("memory");
  assert.deepEqual(await back("server"), [200, { back: true }], "the page's own name closes it at any tab");
  await open("timelapse");
  assert.deepEqual(await back("timelapse"), [200, { back: true }]);
  await open("folderserver");
  assert.deepEqual(await up(), ["settings", "pages"]);
  assert.deepEqual(await back("folderday"), [409, anotherPage]);
  assert.deepEqual(await back("folderserver"), [200, { back: true }]);
});

test("the list has the main pages first, each page's tabs with their own words and whether guests get them, and what's off the list marked", async () => {
  const { app } = await tabsApp();
  const body = (await app.inject({ url: "/wall/pages" })).json();
  const pages = body.pages as { id: string; listed: boolean; private: boolean; tabs: { id: string; title: string; say: string[]; private: boolean; of?: string }[] }[];
  assert.deepEqual(pages.filter((page) => page.listed).map((page) => page.id), wallPages.filter((page) => page.listed !== false).map((page) => page.id));
  assert.equal(pages.findIndex((page) => !page.listed), 17, "every page on the list comes before any that's off it");
  const server = pages.find((page) => page.id === "server");
  assert.deepEqual(server?.tabs.map((tab) => [tab.id, tab.private, tab.of ?? null]), [["server", false, null], ["health", true, null], ["memory", true, null], ["network", true, null], ["growth", true, null], ["code", true, null], ["blocked", true, "network"]]);
  assert.deepEqual(server?.tabs.find((tab) => tab.id === "memory")?.say, ["show me the memory", "show me what's using the memory", "show me the swap"]);
  assert.equal(server?.private, false);
  assert.deepEqual(pages.find((page) => page.id === "bench")?.tabs.map((tab) => [tab.id, tab.private, tab.of ?? null]), [["bench", false, null], ["circuit", false, "bench"], ["pc", false, "bench"], ["model", false, "bench"]]);
  assert.deepEqual(pages.find((page) => page.id === "football")?.tabs, []);
  assert.deepEqual(pages.find((page) => page.id === "phone"), { id: "phone", title: "Where's my phone?", say: ["show me the phone"], private: false, listed: false, send: false, tabs: [] });
});

test("the whole list passes Jarvis's own rules for one, with everything on and everything he's made", async () => {
  const { app } = await tabsApp();
  const body = (await app.inject({ url: "/wall/pages" })).json() as { pages: { id: string; title: string; say: string[]; tabs?: { id: string; title: string; say: string[]; bare?: string[] }[] }[] };
  const idPattern = /^[a-z]{1,20}$/;
  const sayPattern = /^[a-z][a-z' ]{2,60}[a-z]$/;
  const most = 120;
  const madeAndProjects = 12 + 12;
  assert.ok(body.pages.length + madeAndProjects <= most, `${body.pages.length} pages: over ${most} and he throws the whole list away`);
  for (const one of body.pages.flatMap((page) => [page, ...(page.tabs ?? [])])) {
    assert.match(one.id, idPattern);
    assert.ok(one.title.length > 0 && one.title.length <= 60, one.id);
    assert.ok(one.say.length <= 10, one.id);
    for (const words of one.say) assert.match(words, sayPattern, one.id);
    for (const words of (one as { bare?: string[] }).bare ?? []) assert.match(words, sayPattern, one.id);
  }
  assert.ok(Buffer.byteLength(JSON.stringify(body)) < 40_000);
});

test("a ringing phone comes up for the screen the moment it starts, whoever rang it, says how it ended, and goes by itself without touching the page that's up", async () => {
  const { app, watch, clock, look, open, up, who, desk } = await tabsApp({ waitMs: 5_000 });
  await open("sky");
  const first = await look();
  assert.equal(first.ringing, null);
  const wait = (seq: number) => {
    who.caller = "wall";
    return app.inject({ url: `/wall/jarvis?after=${seq}` }).then((reply) => reply.json());
  };
  const soon = async (seq: number, does: () => void) => {
    const started = performance.now();
    const waiting = wait(seq);
    setTimeout(does, 20);
    const answer = await waiting;
    assert.ok(performance.now() - started < 900, "told at once, not at the next look");
    return answer;
  };
  const rang = await soon(first.seq, () => watch.started());
  assert.deepEqual(rang.ringing, { state: "ringing", ms: 0, limit: 30, sends: 1, failed: 0, seconds: null });
  assert.deepEqual([rang.page.id, rang.opens], ["sky", first.opens], "it isn't a page opening");
  clock.at += 14_000;
  watch.sent(3, 1);
  const found = await soon((await look()).seq, () => watch.stopped("found"));
  assert.deepEqual(found.ringing, { state: "found", ms: 0, limit: 30, sends: 3, failed: 1, seconds: 14 });
  clock.at += ringKeptMs.found - 1;
  assert.equal((await look()).ringing.state, "found");
  const last = (await look()).seq;
  const gone = await soon(last, () => {
    clock.at += 1;
    desk.stir();
  });
  assert.equal(gone.ringing, null);
  assert.deepEqual(await up(), ["sky", "sky"], "and the page underneath is still there");
});

test("time running out shows for 5 seconds and a phone buzzed once for 10, and a screen that's waiting hears it go within a second or so", async () => {
  const waitMs = 30_000;
  const { watch, clock, look, app, who } = await tabsApp({ waitMs });
  watch.started();
  clock.at += 30_000;
  watch.stopped("time");
  assert.deepEqual((await look()).ringing, { state: "over", ms: 0, limit: 30, sends: 1, failed: 0, seconds: 30 });
  clock.at += 4_999;
  assert.equal((await look()).ringing.state, "over");
  clock.at += 1;
  assert.equal((await look()).ringing, null);
  watch.rang();
  assert.deepEqual((await look()).ringing, { state: "once", ms: 0, limit: 30, sends: 1, failed: 0, seconds: null });
  clock.at += 9_999;
  assert.equal((await look()).ringing.state, "once");
  const { seq } = await look();
  who.caller = "wall";
  const started = performance.now();
  const waiting = app.inject({ url: `/wall/jarvis?after=${seq}` });
  setTimeout(() => (clock.at += 1), 20);
  assert.equal((await waiting).json().ringing, null, "with nothing else to stir it");
  const took = performance.now() - started;
  assert.ok(took < waitMs / 3, `it took ${Math.round(took)} ms of a ${waitMs} ms wait, so the wait ran out before the ring's end was seen`);
  assert.deepEqual(ringKeptMs, { found: 3_000, time: 5_000, once: 10_000 });
});

test("the phone's old page opens only what's ringing: otherwise nothing opens and it says what to say, and guests see it unless it's private", async () => {
  const { open, look, watch, mode, clock } = await tabsApp();
  assert.deepEqual(await open("phone"), [409, notRinging]);
  assert.equal(notRinging.error, "It isn't ringing. Say find my phone");
  assert.equal((await look()).page, null);
  watch.started();
  assert.deepEqual(await open("phone"), [200, { open: "phone", seconds: 10 }]);
  assert.deepEqual([(await look()).page, (await look()).opens], [null, 0]);
  mode.now = "guest";
  assert.equal((await look()).ringing.state, "ringing");
  watch.stopped("found");
  clock.at += 60_000;
  watch.rang();
  assert.equal((await open("phone"))[0], 200, "buzzed once counts too");
  const shut = await tabsApp({ privatePages: ["phone"], mode: "guest" });
  shut.watch.started();
  assert.equal((await shut.look()).ringing, null);
  assert.deepEqual(await shut.open("phone"), [409, notRinging]);
  shut.mode.now = "normal";
  assert.equal((await shut.look()).ringing.state, "ringing");
});

test("every tab's page is a page, and every bar has a tab with its page's name first, but your day's", () => {
  for (const tab of wallTabs) assert.deepEqual(resolvePage(tab.id), { page: tab.page, tab: tab.id });
  for (const page of wallPages.filter((one) => one.listed !== false)) assert.equal(tabsOf(page.id)[0].id, page.id === "daymap" ? "stopa" : page.id);
  assert.deepEqual(homeTabs.map((tab) => tab.id), ["next", "outside", "train", "server", "print"]);
});
