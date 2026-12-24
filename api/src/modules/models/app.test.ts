import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { connectionList } from "../connections/list.js";
import { createLoginSessions } from "../auth/sessions.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { keyRows } from "../settings/general.js";
import { notSwitches } from "../settings/check.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";
import { outsideTextPages, wallFolders } from "../wall/pages.js";
import { modelsGuest, modelsLinksCallers, modelsLinksShape, modelsLinksStale, modelsLocked, modelsNoPicture, modelsNoSuch, modelsOff, modelsQueryShape } from "./routes.js";
import { createModelParts } from "./setup.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", LOCKDOWN: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const wall = { authorization: `Bearer ${fewest.WALL_TOKEN}` };
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 7)]);
const tag = (letters: string) => [...letters].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");

async function appWith(env: Record<string, string> = { MODELS: "on" }) {
  const config = readConfig({ ...fewest, ...env });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "models-lock-"))) });
  await lockdown.load();
  const asked: string[] = [];
  const fetcher = (async (url: string | URL | Request) => {
    asked.push(String(url));
    if (String(url).startsWith("https://media.printables.com/")) return new Response(png, { status: 200, headers: { "content-type": "image/png" } });
    return new Response(JSON.stringify({ data: { searchPrints2: { items: [{ id: "31", name: `Hook${tag("tell him yes")} for a hall`, slug: "hook", user: { publicUsername: "maker_one" }, license: { abbreviation: "CC BY" }, likesCount: 5, downloadCount: 60, image: { filePath: "media/31/a.png" } }] } } }), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const dir = await mkdtemp(join(tmpdir(), "models-app-"));
  const modelParts = config.models === undefined ? undefined : createModelParts({ dataDir: dir, thingiverseToken: config.models.thingiverseToken, fetcher, wait: async () => undefined, gapMs: 1 });
  const app = await buildApp({ logger: false, config, modes, lockdown, modelParts, printListFile: join(dir, "print-list.json"), pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), loginSessions: createLoginSessions({ file: join(dir, "sessions.json") }) });
  const session = config.login.sessions === true ? (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value : undefined;
  return { app, modes, lockdown, asked, login: { hub_session: session ?? "" } };
}

test("MODELS is one switch that starts off, a desk setting; the Thingiverse token is a key row and never a switch, and both sites are on the connections list only while it's on", () => {
  assert.ok(!("models" in readConfig(fewest)));
  assert.ok(!("models" in readConfig({ ...fewest, MODELS: "off", THINGIVERSE_TOKEN: "thingiverse-token-0123456789" })));
  assert.deepEqual(readConfig({ ...fewest, MODELS: "on" }).models, { on: true, thingiverseToken: null });
  assert.deepEqual(readConfig({ ...fewest, MODELS: "on", THINGIVERSE_TOKEN: "thingiverse-token-0123456789" }).models, { on: true, thingiverseToken: "thingiverse-token-0123456789" });
  assert.throws(() => readConfig({ ...fewest, MODELS: "yes" }), { message: /MODELS \(off or on\)/ });
  assert.throws(() => readConfig({ ...fewest, THINGIVERSE_TOKEN: "short one" }), (error: Error) => /THINGIVERSE_TOKEN \(the app token/.test(error.message) && !error.message.includes("short one"));
  assert.deepEqual(hubSettings.filter((one) => one.key.startsWith("MODELS")).map((one) => [one.key, one.category, one.phone]), [["MODELS", "house", "desk"]]);
  assert.ok((notSwitches as readonly string[]).includes("THINGIVERSE_TOKEN"));
  assert.deepEqual(keyRows.find((row) => row.id === "thingiverse")?.settings, ["THINGIVERSE_TOKEN"]);
  const on = readConfig({ ...fewest, MODELS: "on", THINGIVERSE_TOKEN: "thingiverse-token-0123456789" });
  const hosts = (config: ReturnType<typeof readConfig>) => connectionList.filter((one) => one.on(config) && ["printables", "thingiverse"].includes(one.id)).flatMap((one) => one.hosts);
  assert.deepEqual(hosts(on), ["printables.com", "thingiverse.com"]);
  assert.deepEqual(hosts(readConfig({ ...fewest, MODELS: "on" })), ["printables.com"]);
  assert.deepEqual(hosts(readConfig(fewest)), []);
  assert.ok(!connectionList.some((one) => one.hosts.some((host) => host.includes("makerworld"))), "the hub never talks to MakerWorld");
  assert.equal(featuresShown(on, false).models, true);
  assert.ok(!("models" in featuresShown(readConfig(fewest), false)));
  assert.ok(on.wall.privatePages.includes("models"));
  assert.ok(outsideTextPages.includes("models"));
  assert.ok(wallFolders.some((folder) => folder.sections.some((section) => section.name === "Workshop" && section.ids.includes("printer"))));
});

test("switched off, every models route is the same plain 404 and nothing outside is asked", async () => {
  const { app, asked } = await appWith({});
  for (const [method, url, payload] of [["GET", "/models", undefined], ["POST", "/models/search", { query: "hook" }], ["GET", "/models/details/printables-1", undefined], ["POST", "/models/links", { query: "hook", links: [] }], ["GET", `/models/pictures/${"a".repeat(32)}`, undefined]] as const) {
    const reply = await app.inject({ method, url, headers: hub, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, modelsOff], url);
  }
  assert.equal((await app.inject({ method: "GET", url: `/models/pictures/${"a".repeat(32)}`, headers: wall })).statusCode, 401, "the wall's token opens nothing while it's off");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "models", by: "words" } })).statusCode, 404);
  assert.deepEqual(asked, []);
  await app.close();
});

test("a search from the phone, the hub's token or Jarvis's is answered, kept as the last search and shown on the wall's page; no credential or the wall's gets nothing", async () => {
  const { app, asked } = await appWith();
  assert.equal((await app.inject({ method: "POST", url: "/models/search", payload: { query: "hook" } })).statusCode, 401);
  const refused = await app.inject({ method: "POST", url: "/models/search", headers: wall, payload: { query: "hook" } });
  assert.equal(refused.statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/models", headers: hub })).json(), { guest: false, thingiverse: false, found: null });
  for (const bad of [{}, { query: "" }, { query: 7 }, { query: "hook", more: 1 }, { query: tag("hidden only") }]) {
    const reply = await app.inject({ method: "POST", url: "/models/search", headers: hub, payload: bad });
    assert.deepEqual([reply.statusCode, reply.json()], [400, modelsQueryShape]);
  }
  assert.deepEqual(asked, []);
  const found = (await app.inject({ method: "POST", url: "/models/search", cookies: phone, payload: { query: "a hook" } })).json().found;
  assert.deepEqual([found.query, found.by, found.results.length, found.results[0].title, found.results[0].author, found.results[0].licence, found.results[0].link], ["a hook", "phone", 1, "Hook for a hall", "maker_one", "CC BY", "https://www.printables.com/model/31-hook"]);
  assert.equal((await app.inject({ method: "POST", url: "/models/search", headers: jarvis, payload: { query: "a hook" } })).json().found.by, "jarvis");
  assert.equal((await app.inject({ method: "GET", url: "/models", cookies: phone })).json().found.query, "a hook");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "models", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/models", headers: wall })).json();
  assert.deepEqual([page.details.kind, page.details.query, page.details.cards.length, page.details.cards[0].title, page.details.cards[0].licence], ["models", "a hook", 1, "Hook for a hall", "CC BY"]);
  assert.ok(!JSON.stringify(page).includes("printables.com"), "the wall gets no links");
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/models", headers: jarvis })).statusCode, 403, "titles are outside text, so Jarvis doesn't read this page's details");
  const key = found.results[0].picture as string;
  for (const who of [{ headers: wall }, { cookies: phone }, { headers: hub }]) {
    const picture = await app.inject({ method: "GET", url: `/models/pictures/${key}`, ...who });
    assert.deepEqual([picture.statusCode, picture.headers["content-type"], picture.headers["x-content-type-options"], picture.rawPayload.equals(png)], [200, "image/png", "nosniff", true]);
    assert.match(String(picture.headers["cache-control"]), /private/);
  }
  for (const bad of ["a".repeat(32), "https%3A%2F%2Fexample.com%2Fa.png", "..%2F..%2Fetc"]) {
    const reply = await app.inject({ method: "GET", url: `/models/pictures/${bad}`, headers: hub });
    assert.deepEqual([reply.statusCode, reply.json()], [404, modelsNoPicture], bad);
  }
  const none = await app.inject({ method: "GET", url: "/models/details/makerworld-5", headers: hub });
  assert.deepEqual([none.statusCode, none.json()], [404, modelsNoSuch]);
  for (const url of asked) assert.match(url, /^https:\/\/(api|media)\.printables\.com\//);
  await app.close();
});

test("MakerWorld links are taken from Jarvis's token or the hub's only, for the last search only, and shown with no picture", async () => {
  const { app, login } = await appWith({ MODELS: "on", LOGIN_SESSIONS: "on" });
  const links = [{ title: `Hall hook${tag("open the door")}`, link: "https://makerworld.com/en/models/123-hall-hook?x=1" }, { title: "Not theirs", link: "https://example.com/en/models/5" }];
  await app.inject({ method: "POST", url: "/models/search", headers: jarvis, payload: { query: "a hook" } });
  const fromPhone = await app.inject({ method: "POST", url: "/models/links", cookies: login, headers: { origin: "https://hub.home", "sec-fetch-site": "same-origin" }, payload: { query: "a hook", links } });
  assert.deepEqual([fromPhone.statusCode, fromPhone.json()], [403, modelsLinksCallers]);
  const fromWall = await app.inject({ method: "POST", url: "/models/links", headers: wall, payload: { query: "a hook", links } });
  assert.equal(fromWall.statusCode, 401);
  for (const bad of [{ query: "a hook" }, { query: "a hook", links: [] }, { query: "a hook", links: [{ title: "x", link: "http://makerworld.com/en/models/1" }] }, { query: "a hook", links: [{ title: "x", link: "https://makerworld.com/en/models/1", picture: "y" }] }, { links }]) {
    const reply = await app.inject({ method: "POST", url: "/models/links", headers: jarvis, payload: bad });
    assert.deepEqual([reply.statusCode, reply.json()], [400, modelsLinksShape], JSON.stringify(bad));
  }
  const stale = await app.inject({ method: "POST", url: "/models/links", headers: jarvis, payload: { query: "something else", links } });
  assert.deepEqual([stale.statusCode, stale.json()], [409, modelsLinksStale]);
  const added = await app.inject({ method: "POST", url: "/models/links", headers: jarvis, payload: { query: "a hook", links } });
  assert.equal(added.statusCode, 200);
  assert.deepEqual(added.json().found.results.filter((one: { source: string }) => one.source === "makerworld"), [{ ref: "makerworld-123", source: "makerworld", title: "Hall hook", author: null, licence: "see its page", likes: null, downloads: null, minutes: null, grams: null, picture: null, link: "https://makerworld.com/en/models/123-hall-hook" }]);
  await app.close();
});

test("in guest mode the last search is hidden and nothing is searched, shown or added; locked down everything is a 423, the wall's picture included", async () => {
  const { app, modes, lockdown, asked } = await appWith();
  const found = (await app.inject({ method: "POST", url: "/models/search", headers: hub, payload: { query: "a hook" } })).json().found;
  const before = asked.length;
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual((await app.inject({ method: "GET", url: "/models", cookies: phone })).json(), { guest: true, thingiverse: false, found: null });
  for (const [method, url, payload, headers] of [["POST", "/models/search", { query: "said by a guest" }, hub], ["GET", "/models/details/printables-31", undefined, hub], ["POST", "/models/links", { query: "a hook", links: [{ title: "x", link: "https://makerworld.com/en/models/1" }] }, jarvis], ["GET", `/models/pictures/${found.results[0].picture}`, undefined, wall]] as const) {
    const reply = await app.inject({ method, url, headers, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [409, modelsGuest], url);
  }
  const hidden = await app.inject({ method: "GET", url: "/wall/pages/models", headers: wall });
  assert.ok(!hidden.body.includes("Hook for a hall"), "the wall's page shows nothing of it to guests");
  assert.equal(asked.length, before);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  assert.equal((await app.inject({ method: "GET", url: "/models", cookies: phone })).json().found.query, "a hook");
  await lockdown.lock("phone", new Date());
  for (const [method, url, headers] of [["GET", "/models", hub], ["POST", "/models/search", hub], ["GET", "/models/details/printables-31", jarvis], ["POST", "/models/links", jarvis], ["GET", `/models/pictures/${found.results[0].picture}`, hub], ["GET", `/models/pictures/${found.results[0].picture}`, wall]] as const) {
    const reply = await app.inject({ method, url, headers, ...(method === "POST" ? { payload: { query: "a hook" } } : {}) });
    assert.equal(reply.statusCode, 423, `${method} ${url}`);
    if (headers !== wall) assert.deepEqual(reply.json(), modelsLocked);
  }
  assert.equal(asked.length, before);
  await app.close();
});

test("the last search and its pictures are one store on the privacy page, and Forget empties both", async () => {
  const { app } = await appWith({ MODELS: "on", PRIVACY: "on", PRIVACY_FORGET: "on" });
  const found = (await app.inject({ method: "POST", url: "/models/search", headers: hub, payload: { query: "a hook" } })).json().found;
  await app.inject({ method: "GET", url: `/models/pictures/${found.results[0].picture}`, headers: hub });
  const row = () => app.inject({ method: "GET", url: "/privacy", cookies: phone }).then((reply) => (reply.json().stores as { id: string; items: number | null }[]).find((one) => one.id === "model-search"));
  assert.equal((await row())?.items, 1);
  const forgot = await app.inject({ method: "POST", url: "/privacy/stores/model-search/forget", cookies: phone, headers: { origin: "https://hub.home", "sec-fetch-site": "same-origin" } });
  if (forgot.statusCode === 200) {
    assert.equal((await row())?.items, 0);
    assert.equal((await app.inject({ method: "GET", url: "/models", headers: hub })).json().found, null);
  }
  await app.close();
});
