import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { testSessions } from "../auth/test-phone.js";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { createEventFeed, createEventStore } from "../events/feed.js";
import { wallOff } from "../library/routes.js";
import { createNotebook } from "../notebook/book.js";
import { pageReviewOff } from "../pagereview/routes.js";
import { stationWallOff } from "../stations/routes.js";
import { explorerWallOff } from "../trainexplorer/routes.js";
import { growthOff } from "./growth-routes.js";
import { openOnlyPages, pageIds, resolvePage } from "./pages.js";
import { noPageDetails, noSuchPage, notOpenNow, pageGone, pageSwitchedOff, privateInGuest, switchedOff } from "./routes.js";
import { retiredPages } from "./tabs.js";

const apiToken = "test-token-0123456789abcdef0123456789";
const wallToken = "test-wall-token-0123456789abcdef0123";
const hub = { authorization: `Bearer ${apiToken}` };
const screen = { wall_token: wallToken };

const whole: Record<string, string> = {
  API_TOKEN: apiToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])),
  WALL_TOKEN: wallToken, NTFY_TOPIC: "test-topic", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00",
  RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard",
  TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "tue,thu", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45",
  STEAM: "on", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000001",
  LIBRARY: "on", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef",
  DEVICES: "on", GOODNIGHT: "on", PARTY: "on", MODELS: "on", TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab",
  FOOTBALL: "on", FOOTBALL_KEY: "0123456789abcdef0123456789abcdef", FOOTBALL_TEAM: "1234",
  DEALS: "on", DEALS_PAGE: "on", DEALS_SEEN: "memory", DEALS_AI: "off", EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: "test-id", EBAY_CLIENT_SECRET: "test-secret",  PRINTER: "on", LOGIN_SESSIONS: "on",
};

const noTrains = { RAIL_DATA_KEY: "", TRAIN_ALERTS: "off" };
const noPlace = { FORECAST_LATITUDE: "", FORECAST_LONGITUDE: "" };
const noTopic = { NTFY_TOPIC: "", TRAIN_ALERTS: "off", DEALS: "off", DEALS_PAGE: "off" };

const behindSwitches: { id: string; without?: Record<string, string>; private?: true; stays?: true }[] = [
  { id: "train", without: noTrains, private: true, stays: true },
  { id: "departures", without: noTrains },
  { id: "commute", without: { TRAIN_ALERTS: "off" }, private: true },
  { id: "trainrun", without: { TRAIN_EXPLORER: "off", TRAIN_EXPLORER_STANDIN: "off" }, private: true },
  { id: "weather", without: noPlace },
  { id: "sky", without: noPlace },
  { id: "window", without: noPlace },
  { id: "remember", without: noTopic, private: true, stays: true },
  { id: "playtime", without: { STEAM: "off" }, private: true },
  { id: "library", without: { LIBRARY: "off" } },
  { id: "projects", without: { PROJECTS_GITHUB_TOKEN: "" } },
  { id: "football", without: { FOOTBALL: "off" } },
  { id: "dealwatch", without: { DEALS_PAGE: "off" }, stays: true },
  { id: "models", without: { MODELS: "off" }, private: true },
  { id: "goodnight", without: { GOODNIGHT: "off" }, private: true },
  { id: "today", private: true },
  { id: "growth", private: true },
  { id: "built" },
  { id: "mum" },
  { id: "showoff" },
  { id: "connections", private: true },
  { id: "diagnostics" },
  { id: "circuit" },
  { id: "pc" },
  { id: "printer", without: { PRINTER: "off" }, private: true, stays: true },
  { id: "model", private: true },
  { id: "timelapse", without: { PRINTER: "off" }, private: true },
];
const alwaysThere = ["server", "backup", "alerts", "deals", "reminder", "music", "switches", "security", "health", "code", "how", "brain", "timeline", "roadmap", "pages", "ask", "bench", "settings", "calendar", "overnight", "robots", "drive", "inbox"];
const ownSwitch = ["network", "media", "github", "memory", "wifi", "devices", "explorer", "mail", "daymap", "mission", "room", "canvas", "claudepage", "map", "traindiagram", "trainmap", "shared", "sensors", "myroom", "maze"];

const switchedOffWords = [["GET", "/page-review", pageReviewOff], ["GET", "/city/growth", growthOff], ["POST", "/library/show", wallOff]] as const;
const wallPagesOff = [["/stations/show", { station: "GGG" }, stationWallOff], ["/train-explorer/show", { from: "XAC", at: "12:33" }, explorerWallOff]] as const;

const dir = await mkdtemp(join(tmpdir(), "pages-there-"));
after(() => rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));

const at = "2026-12-18T10:00:00.000Z";
const league = { source: { state: "ok" as const, why: null }, at, season: 2026, matchday: 1, round: [], roundRead: true, recentRead: true, recent: [], team: [], table: null, dropped: 0 };
const ran = { startedAt: at, endedAt: at, running: false, done: 0, total: 0, state: "ok" as const, summary: "All fine.", needCount: 0, needs: [], offer: null, steps: [] };

async function hubWith(lines: Record<string, string>, mode = "normal") {
  const parts = {
    modes: { view: () => ({ mode, since: at, until: null, by: "phone", held: 0 }) },
    reminders: { list: () => [] },
    commute: { view: async () => ({ at, month: "2026-12", lateFrom: 2, stats: { journeys: 0 }, months: [], journeys: [], today: [], kept: { journeys: 0, from: null }, trams: "not counted" }), see: () => {}, tap: () => {} },
    playTime: { load: async () => {}, view: () => ({ state: "ok", days: [], games: [] }), sessions: () => [] },
    library: { shelves: async () => ({ kind: "library", shelves: [] }), shown: () => null },
    football: { read: () => league, refresh: async () => league, start: () => {}, stop: () => {} },
    footballWatched: { load: async () => ({ ids: [], at: null }) },
    dealWatcher: { searches: () => [], status: () => ({ alertsToday: 0, problems: [] }), problems: () => [], matches: () => [] },
    projects: { read: () => ({ source: { state: "ok", why: null }, at, projects: [] }), refresh: async () => {}, start: () => {}, stop: () => {} },
    projectsNext: { read: async () => ({ state: "ok", steps: {} }) },
    diagnostics: { since: () => ran, fresh: async () => ran, latest: () => ran },
    devices: { page: async () => ({ kind: "devices", counts: { known: 2, online: 1, newToday: 0, named: 2 }, scout: { state: "ok" }, devices: [] }) },
    houseMap: { page: async () => ({ kind: "house", rooms: [], placed: [] }) },
    monthTally: { add: async () => {}, view: async () => ({ since: "2026-12-18", whole: false, counts: { mornings: 0, trains: 0, reminders: 0, bins: 0 } }), kept: async () => ({ items: 0, oldest: null }), forget: async () => {} },
  } as object;
  return buildApp({
    logger: false,
    loginSessions: testSessions(),
    config: readConfig({ ...whole, ...lines }),
    ...parts,
    events: createEventFeed({ store: createEventStore(join(dir, "events")) }),
    notebook: createNotebook({ folder: join(dir, "notebook") }),
    builtPagesFile: join(dir, "built.json"),
    opensFile: join(dir, "app-opens.json"),
    printerDir: dir,
    pageReviewFile: join(dir, "review.json"),
    partyFile: join(dir, "party.json"),
    circuitsFile: join(dir, "circuits.json"),
    pcFile: join(dir, "pc.json"),
    decisions: async () => null,
    codeCounts: async () => null,
    doctor: { trains: async () => ({ from: "Northgate", to: "Midtown", departures: [], buses: 0, messages: [] }) },
    wallSources: { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) },
  });
}

type App = Awaited<ReturnType<typeof hubWith>>;

type Listed = { id: string; private: boolean; tabs?: { id: string; private: boolean }[] };

async function listedOn(app: App) {
  const reply = await app.inject({ method: "GET", url: "/wall/pages", headers: hub });
  const pages = reply.json().pages as Listed[];
  return new Map(pages.flatMap((page) => [[page.id, page.private] as const, ...(page.tabs ?? []).map((tab) => [tab.id, tab.private] as const)]));
}

function listedAs(id: string): string {
  const place = resolvePage(id);
  return place?.what ?? place?.tab ?? place?.page ?? id;
}

async function opened(app: App, id: string) {
  const open = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: id, by: "words" } });
  const details = await app.inject({ method: "GET", url: `/wall/pages/${id}`, cookies: screen });
  return { open: [open.statusCode, open.json().error ?? null], details: [details.statusCode, details.json().error ?? null] };
}

test("every one of the wall's pages is either in this table, always there with the wall, or has a switch of its own", () => {
  const named = [...behindSwitches.map((page) => page.id), ...alwaysThere, ...ownSwitch];
  assert.equal(new Set(named).size, named.length);
  assert.deepEqual(pageIds.filter((id) => !named.some((name) => resolvePage(name)?.page === id)), [], "a new page goes in one of the three lists");
  assert.deepEqual(openOnlyPages.filter((id) => !named.includes(id) && resolvePage(id) !== null), [], "and so does each part with a read of its own");
});

test("a page that has gone from the wall is never opened or read, though its own part of the hub is still there", async () => {
  const app = await hubWith({});
  const text = (await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).body;
  const gone = retiredPages.filter((one) => one.page === null).map((one) => one.id);
  assert.deepEqual(gone, ["house", "notebook", "party", "railradar", "reach", "sets", "trams", "wrapped", "modes"]);
  for (const id of gone) {
    assert.deepEqual(await opened(app, id), { open: [404, pageGone.error], details: [404, noSuchPage.error] }, id);
    assert.ok(!text.includes(`"${id}"`), id);
  }
  await app.close();
});

test("with what it needs set, every page that had a switch is listed, opens and gives the wall its details, and shows no more than before in guest mode", async () => {
  const app = await hubWith({});
  const listed = await listedOn(app);
  const guests = await hubWith({}, "guest");
  for (const page of behindSwitches) {
    assert.equal(listed.get(listedAs(page.id)), page.private === true, `${page.id}: listed, and private only if it always was`);
    assert.deepEqual(await opened(app, page.id), { open: [200, null], details: [200, null] }, page.id);
    assert.deepEqual(await opened(guests, page.id), page.private === true ? { open: [403, privateInGuest.error], details: [403, privateInGuest.error] } : { open: [200, null], details: [200, null] }, `${page.id} in guest mode`);
  }
  await Promise.all([app.close(), guests.close()]);
});

test("without what it needs, each of them is a plain 404: not listed, never opened and no details", async () => {
  const groups = new Map<string, string[]>();
  for (const page of behindSwitches) if (page.without !== undefined) groups.set(JSON.stringify(page.without), [...(groups.get(JSON.stringify(page.without)) ?? []), page.id]);
  for (const [lines, ids] of groups) {
    const app = await hubWith(JSON.parse(lines) as Record<string, string>);
    const listed = await listedOn(app);
    for (const id of ids) {
      const goes = behindSwitches.find((page) => page.id === id)?.stays !== true;
      assert.equal(listed.has(listedAs(id)), !goes, `${id}: only a page with a card of its own stays on the list`);
      await app.inject({ method: "POST", url: "/wall/page/back", headers: hub, payload: { by: "words" } });
      assert.deepEqual(await opened(app, id), goes ? { open: [404, pageSwitchedOff.error], details: [404, notOpenNow.error] } : { open: [200, null], details: [404, noPageDetails.error] }, `${id} without ${lines}`);
    }
    await app.close();
  }
});

test("without WALL_TOKEN there's no wall at all: each page is the same plain 404, in words Jarvis knows", async () => {
  const app = await hubWith({ WALL_TOKEN: "" });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages", headers: hub })).json(), switchedOff);
  for (const page of behindSwitches) {
    const open = await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: page.id, by: "words" } });
    const details = await app.inject({ method: "GET", url: `/wall/pages/${page.id}`, headers: hub });
    assert.deepEqual([open.statusCode, open.json(), details.statusCode, details.json()], [404, switchedOff, 404, switchedOff], page.id);
    assert.equal((await app.inject({ method: "GET", url: `/wall/pages/${page.id}`, cookies: screen })).statusCode, 401, `${page.id}: the wall's old login opens nothing`);
  }
  for (const url of ["/wall", "/wall/looking", "/wall/sets", "/wall/jarvis"]) {
    const reply = await app.inject({ method: "GET", url, headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [404, switchedOff], url);
  }
  for (const [method, url, off] of switchedOffWords) {
    const reply = await app.inject({ method, url, headers: hub, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, off], url);
    assert.match(off.error, / is switched off: it needs WALL_TOKEN in api\/\.env/, url);
  }
  for (const [url, payload, off] of wallPagesOff) {
    const reply = await app.inject({ method: "POST", url, headers: hub, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [404, off], url);
    assert.match(off.error, /needs WALL_TOKEN in api\/\.env/, url);
  }
  await app.close();
});

test("a page named in WALL_PRIVATE_PAGES stays shut in guest mode, whichever of them it is", async () => {
  const app = await hubWith({ WALL_PRIVATE_PAGES: behindSwitches.map((page) => page.id).join(",") }, "guest");
  for (const page of behindSwitches) assert.deepEqual(await opened(app, page.id), { open: [403, privateInGuest.error], details: [403, privateInGuest.error] }, page.id);
  await app.close();
});
