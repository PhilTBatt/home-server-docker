import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createModes } from "../modes/modes.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { cardOnlyPages, wallPages } from "../wall/pages.js";
import { createOpens } from "./opens.js";
import { opensGuest } from "./routes.js";
import { countedDesk, countedWallPages, mostAMinute, notCountedPages, sameAgainMs, wallOpenedRoutes, wallOpenedShape, wallOpenedTooMany, wallOpenedWallOnly, wallTitles } from "./wall.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", WAND: "on", WALL_PINS: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };

async function wallApp(options: { guest?: boolean } = {}) {
  const config = readConfig(fewest);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "", send: async () => {} });
  await modes.load(new Date());
  if (options.guest === true) await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  const app = await buildApp({ logger: false, config, modes, opens: createOpens({ file }), opensFile: file });
  const page = (payload: object) => app.inject({ method: "POST", url: "/wall/page", headers: hub, payload });
  const wallRows = async () => {
    const view = (await app.inject({ url: "/opens", headers: hub })).json();
    return { view, counts: Object.fromEntries(view.opened.filter((row: { id: string }) => row.id.startsWith("wall:")).map((row: { id: string; total: number }) => [row.id, row.total])) };
  };
  return { app, modes, page, wallRows };
}

test("a page Phil opens himself on the wall is counted: by his words, from the phone, with a flick or a swipe, or kept up by name; Jarvis's own, slideshows and page review aren't", async () => {
  const { app, page, wallRows } = await wallApp();
  assert.equal((await page({ page: "train", by: "words" })).statusCode, 200);
  assert.equal((await page({ page: "train", by: "words" })).statusCode, 200, "asked again while it's up");
  assert.equal((await page({ page: "server", by: "wand" })).statusCode, 200);
  assert.equal((await page({ page: "music", by: "jarvis" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wand/gesture", headers: hub, payload: { seq: 1, kind: "flick-up", page: "how" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/show", headers: hub, payload: { pages: ["deals", "music"], by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/page-review/show", cookies: phone, headers: own, payload: { page: "ask" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { how: "keep", page: "backup", by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pin", headers: hub, payload: { how: "keep", by: "words" } })).statusCode, 200, "keeping up the page that's there isn't opening it");
  const { view, counts } = await wallRows();
  assert.deepEqual(counts, { "wall:train": 1, "wall:server": 1, "wall:how": 1, "wall:security": 1 });
  assert.equal(view.titles["wall:train"], "Your trains");
  assert.ok(view.never.includes("wall:music") && view.never.includes("wall:dealwatch") && view.never.includes("wall:ask"));
  for (const id of ["wall:memory", "wall:showoff", "wall:canvas", "wall:claudepage", "wall:train"]) assert.ok(!view.never.includes(id), id);
  assert.ok(!view.never.includes("wall:weather"), "a page whose source is off isn't there, so it isn't listed as never opened");
});

test("with guests here nothing opened on the wall is counted, and the phone's views of it are refused", async () => {
  const { app, modes, page, wallRows } = await wallApp({ guest: true });
  assert.equal((await page({ page: "how", by: "words" })).statusCode, 200);
  const refused = await app.inject({ method: "POST", url: "/wall/opened", headers: wall, payload: { page: "server" } });
  assert.deepEqual([refused.statusCode, refused.json()], [409, opensGuest]);
  assert.equal((await app.inject({ url: "/opens", headers: hub })).statusCode, 409);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.deepEqual((await wallRows()).counts, {}, "once they've gone, nothing from their visit is there");
});

test("the wall's own screen says what it opened there by itself (the TV's remote, a tap, a hand), and only the wall's token can", async () => {
  const { app, wallRows } = await wallApp();
  const opened = (payload: unknown, headers: Record<string, string> = wall, cookies: Record<string, string> = {}) => app.inject({ method: "POST", url: "/wall/opened", headers, cookies, payload: payload as object });
  assert.equal((await opened({ page: "server" })).statusCode, 204);
  assert.equal((await opened({ page: "backup" }, {}, { wall_token: fewest.WALL_TOKEN })).statusCode, 204, "the wall's cookie works as its token does");
  for (const [headers, cookies, status] of [[hub, {}, 403], [{ ...own }, phone, 403], [{}, {}, 401]] as const) {
    const reply = await opened({ page: "how" }, headers, cookies);
    assert.equal(reply.statusCode, status, JSON.stringify(headers));
    if (status === 403) assert.deepEqual(reply.json(), wallOpenedWallOnly);
  }
  for (const bad of [{}, { page: "nowhere" }, { page: "server", by: "wand" }, { page: "showoff" }, { page: "house" }, { page: "canvas" }, { page: "weather" }, { page: 1 }, ["server"], null]) {
    const reply = await opened(bad);
    assert.deepEqual([reply.statusCode, reply.json()], [400, wallOpenedShape], JSON.stringify(bad));
  }
  assert.equal((await app.inject({ method: "POST", url: "/wall/opened", headers: { ...wall, "content-type": "application/json" }, payload: `{"page":"server${" ".repeat(400)}"}` })).statusCode, 413);
  assert.deepEqual((await wallRows()).counts, { "wall:server": 1, "wall:security": 1 }, "an old name counts for the page it went to");
});

test("the same page from the wall's screen counts once in 10 seconds, and at most 20 a minute count", async () => {
  let now = 1_000_000;
  const file = join(await mkdtemp(join(tmpdir(), "opens-")), "app-opens.json");
  const opens = createOpens({ file });
  let failed = 0;
  const app = Fastify();
  app.decorateRequest("caller", "wall");
  await app.register(wallOpenedRoutes, { prefix: "/wall/opened", opens, there: () => true, guest: () => false, now: () => now, failed: () => void failed++ });
  const send = (page: string) => app.inject({ method: "POST", url: "/wall/opened", payload: { page } });
  const total = async (id: string) => (await opens.view(new Date(now))).opened.find((row) => row.id === id)?.total ?? 0;
  await send("server");
  now += sameAgainMs - 1;
  await send("server");
  assert.equal(await total("wall:server"), 1);
  now += 1;
  await send("server");
  assert.equal(await total("wall:server"), 2);
  const many = countedWallPages.filter((id) => id !== "server").slice(0, mostAMinute);
  const statuses = [];
  for (const id of many) statuses.push((await send(id)).statusCode);
  assert.deepEqual(statuses, [...Array(mostAMinute - 2).fill(204), 429, 429]);
  assert.deepEqual((await send(many.at(-1) as string)).json(), wallOpenedTooMany);
  now += 60_000;
  assert.equal((await send(many.at(-1) as string)).statusCode, 204);
  assert.equal(await total(`wall:${many.at(-1)}`), 1);
  assert.equal(failed, 0);
  await app.close();
});

test("only what's on the list counts from the desk: by his words or the wand, not already up, nothing in guest mode or lockdown, and never the tour or Claude's pages", () => {
  for (const id of ["showoff", ...cardOnlyPages]) assert.ok(notCountedPages.includes(id) && !countedWallPages.includes(id), id);
  assert.deepEqual([...countedWallPages, ...notCountedPages].sort(), wallPages.map((page) => page.id).sort());
  assert.equal(wallTitles["wall:server"], "The server");
  const counted: string[] = [];
  let quiet = false;
  let binned = false;
  const inner = createJarvisDesk();
  const desk = countedDesk({ ...inner, openPage: (id, by, at, forMs, tab) => (binned ? inner.view(at).seq : inner.openPage(id, by, at, forMs, tab)) }, (id) => void counted.push(id), () => quiet);
  let at = 0;
  const open = (id: string, by: "words" | "wand" | "jarvis") => desk.openPage(id, by, (at += 1_000));
  open("server", "words");
  open("server", "words");
  open("music", "jarvis");
  open("security", "wand");
  open("showoff", "words");
  open("canvas", "wand");
  quiet = true;
  open("music", "words");
  quiet = false;
  binned = true;
  open("how", "words");
  binned = false;
  at += 200_000;
  open("memory", "wand");
  open("network", "words");
  assert.deepEqual(counted, ["server", "security", "server"], "a tab counts as its page, once while that's up");
  assert.equal(inner.view(at).page?.tab, "network");
});

test("a guest's or the wall's view never reads the counts, and the count is a number with the page's name, nothing more", async () => {
  const { app, wallRows } = await wallApp();
  await app.inject({ method: "POST", url: "/wall/opened", headers: wall, payload: { page: "server" } });
  assert.equal((await app.inject({ url: "/opens", headers: wall })).statusCode, 401);
  const { view } = await wallRows();
  const row = view.opened.find((one: { id: string }) => one.id === "wall:server");
  assert.deepEqual(Object.keys(row).sort(), ["days", "id", "last", "last30", "total"]);
  assert.deepEqual(Object.keys(view).sort(), ["days", "never", "opened", "since", "titles", "today"]);
  assert.ok(Object.values(view.titles).every((title) => wallPages.some((page) => page.title === title)));
  assert.equal((await app.inject({ url: "/opens", headers: hub })).json().opened.length, 1);
});
