import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../../app.js";
import { readConfig, switchKeys } from "../../../config.js";
import { dealWatcherFor } from "../../deals/setup.js";
import { createEventFeed } from "../../events/feed.js";
import { createReminders } from "../../reminders/reminders.js";
import { createJarvisDesk } from "../../wall/jarvis.js";
import { retiredPages, wallTabs } from "../../wall/tabs.js";
import { wallPages } from "../../wall/pages.js";
import { noSuchStation, pageSwitchedOff } from "../../wall/routes.js";

const env = { ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])), MODES: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off" };
const everything = {
  NTFY_TOPIC: "test-topic", FORECAST_LATITUDE: "10.00", FORECAST_LONGITUDE: "20.00", RAIL_DATA_KEY: "test-rail-key", TRAINS_FROM: "AAA", TRAINS_TO: "BBB", TRAINS_BOARD_URL: "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard",
  TRAIN_ALERTS: "on", TRAIN_ALERT_DAYS: "tue,thu", TRAIN_ALERT_WINDOW: "07:00-08:30", TRAIN_ALERT_REMINDER: "06:45", STEAM: "on", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000001", LIBRARY: "on", LIBRARY_JELLYFIN_USER: "0123456789abcdef0123456789abcdef", LIBRARY_JELLYFIN_TOKEN: "0123456789abcdef0123456789abcdef",
  TRAIN_EXPLORER: "on", TRAIN_EXPLORER_STANDIN: "on", DEALS: "on", DEALS_PAGE: "on", DEALS_SEEN: "memory", DEALS_AI: "off", EBAY_ENVIRONMENT: "sandbox", EBAY_CLIENT_ID: "test-id", EBAY_CLIENT_SECRET: "test-secret", PRINTER: "on", LOGIN_SESSIONS: "on", EVENTS: "on", SENSORS: "on", SPOTIFY: "on", SPOTIFY_CLIENT_ID: "0123456789abcdef0123456789abcdef", SPOTIFY_REDIRECT_URI: "https://hub.home/spotify.html",
};
const hub = { authorization: `Bearer ${env.API_TOKEN}` };
const screen = { authorization: `Bearer ${env.WALL_TOKEN}` };
const main = wallPages.filter((page) => page.listed !== false).map((page) => page.id);

async function hubWith(lines: Record<string, string>) {
  const desk = createJarvisDesk();
  const events = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 } });
  await events.load();
  const config = readConfig({ ...env, ...lines });
  const dir = await mkdtemp(join(tmpdir(), "by-name-"));
  const dealWatcher = config.features.deals ? dealWatcherFor(config, join(dir, "deals")) : undefined;
  const app = await buildApp({ logger: false, config, dealWatcher, jarvisDesk: desk, opensFile: join(dir, "app-opens.json"), printerDir: dir, workshopLogDir: dir, filamentDir: dir, modelsDir: dir, ...(lines.LIBRARY === undefined ? {} : { events }), reminders: createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} }) });
  const open = async (page: string, more: object = {}) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page, by: "words", ...more } });
  const look = async (page: string) => app.inject({ method: "GET", url: `/wall/look/${page}`, headers: screen });
  return { app, desk, open, look };
}

test("with everything on, every main page and While you slept opens by name and the new look answers for it", async () => {
  const { app, open, look } = await hubWith(everything);
  for (const page of [...main, "overnight"]) {
    assert.equal((await open(page)).statusCode, 200, page);
    assert.equal((await look(page)).statusCode, 200, `${page} is drawn`);
  }
  for (const tab of wallTabs) {
    const reply = await open(tab.id);
    if (reply.statusCode !== 200) assert.deepEqual([tab.id, reply.statusCode, reply.json()], [tab.id, 404, ["stationtwo", "stationthree", "stationfour"].includes(tab.id) ? noSuchStation : pageSwitchedOff]);
  }
  await app.close();
});

test("with next to nothing on, a page that opens is one the new look has, and the ones that are always there open", async () => {
  const { app, open, look } = await hubWith({});
  for (const page of ["ask", "settings", "bench", "inbox", "maze", "robots", "server", "security", "how", "overnight"]) assert.equal((await open(page)).statusCode, 200, page);
  const went: Record<string, string> = {};
  for (const page of main) {
    const opened = (await open(page)).statusCode;
    went[page] = opened === 200 ? `opens, look ${(await look(page)).statusCode}` : `${opened}`;
  }
  const drawn = "opens, look 200";
  const cardOnly = "opens, look 404";
  assert.deepEqual(went, { daymap: cardOnly, calendar: cardOnly, weather: "404", train: cardOnly, departures: "404", server: drawn, security: drawn, how: drawn, ask: drawn, library: "404", games: "404", music: cardOnly, bench: drawn, printer: "404", sky: "404", dealwatch: cardOnly, myroom: "404", inbox: drawn, maze: drawn, robots: drawn, settings: drawn }, "only one with a card of its own opens with nothing behind it, and the new look says it has nothing for it");
  await app.close();
});

test("the train asked for, and the deal picked, reach the page that draws them", async () => {
  const { app, desk, open } = await hubWith(everything);
  await open("trainrun");
  assert.deepEqual([desk.view(Date.now()).page?.id, desk.view(Date.now()).page?.what], ["train", "trainrun"]);
  assert.equal((await open("onedeal", { pick: "made-up-search" })).statusCode, 200);
  assert.deepEqual([desk.view(Date.now()).page?.id, desk.view(Date.now()).page?.tab], ["dealwatch", "onedeal"]);
  for (const pick of ["Made Up", "", 3, "../x", "a".repeat(41)]) assert.equal((await open("onedeal", { pick })).statusCode, 400, String(pick));
  assert.equal((await open("server", { pick: "made-up-search" })).statusCode, 400);
  for (const one of retiredPages.filter((old) => old.page === null)) assert.equal((await open(one.id)).statusCode, 404, one.id);
  await app.close();
});

test("the wall wears its new look unless told otherwise, and in the old one nothing opens by itself after an answer", async () => {
  const said = async (lines: Record<string, string>) => {
    const { app, desk } = await hubWith(lines);
    const picture = (await app.inject({ method: "GET", url: "/wall", headers: screen })).json();
    const report = (activity: string) => app.inject({ method: "POST", url: "/wall/jarvis", headers: hub, payload: { activity, muted: false, heard: null, said: null, lookUp: null, using: [{ id: "server", state: "done" }] } });
    assert.equal((await report("speaking")).statusCode, 200);
    assert.equal((await report("done")).statusCode, 200);
    await app.close();
    return [picture.look, desk.view(Date.now()).page?.id];
  };
  assert.deepEqual(await said({}), ["new", "server"]);
  assert.deepEqual(await said({ WALL_LOOK: "new" }), ["new", "server"]);
  assert.deepEqual(await said({ WALL_LOOK: "old" }), [undefined, undefined]);
});
