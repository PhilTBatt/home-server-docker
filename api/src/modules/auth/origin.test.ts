import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { createCountdowns } from "../countdowns/countdowns.js";
import { createModes } from "../modes/modes.js";
import { createDrawer } from "../parts/drawer.js";
import { flipElsewhere, ownOrigins } from "../settings/flip.js";
import { hubSettings } from "../settings/registry.js";
import { createShared } from "../shared/shared.js";
import type { TallyKind } from "../wall/security.js";
import { elsewhereFacts, loginChecked, loginElsewhere, loginFromElsewhere, loginReadsThatChange } from "./origin.js";
import { tooManyWrong } from "./routes.js";
import { jarvisTakes } from "../talk/routes.js";
import { createLoginSessions } from "./sessions.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "on", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123", NTFY_TOPIC: "test-topic", HUB_HOSTNAME: "home-server", SHARED: "on", COUNTDOWNS: "on", PARTS: "on", WAND: "on" };
const checked = { ...fewest, LOGIN_ORIGIN_CHECK: "on" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = { hub_token: fewest.API_TOKEN };
const hubPage = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const namePage = { origin: "https://home-server", "sec-fetch-site": "same-origin" };
const origins = ownOrigins("home-server");

const elsewhere: [string, Record<string, string>][] = [
  ["another site", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }],
  ["another site, from a browser that doesn't say which kind", { origin: "https://evil.example" }],
  ["another name on the server", { origin: "http://jellyfin.home", "sec-fetch-site": "cross-site" }],
  ["the hub's name over plain http", { origin: "http://hub.home", "sec-fetch-site": "same-site" }],
  ["the hub's name on another port", { origin: "https://hub.home:8096", "sec-fetch-site": "same-site" }],
  ["the server's name over plain http", { origin: "http://home-server" }],
  ["the sandbox", { origin: "https://sandbox.home" }],
  ["a plain form or a boxed-in page", { origin: "null" }],
  ["no origin at all", {}],
  ["no origin, though it says same-origin", { "sec-fetch-site": "same-origin" }],
  ["the hub's origin, but cross-site", { origin: "https://hub.home", "sec-fetch-site": "cross-site" }],
  ["the hub's origin, but same-site", { origin: "https://hub.home", "sec-fetch-site": "same-site" }],
  ["the hub's origin, but typed in by hand", { origin: "https://hub.home", "sec-fetch-site": "none" }],
];

function captured() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  return { lines, stream };
}

async function hubWith(env: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), "origin-check-"));
  const config = readConfig(env);
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const counted: TallyKind[] = [];
  const tally = { add: (kind: TallyKind) => void counted.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) };
  const { lines, stream } = captured();
  const sharedFile = join(dir, "shared.json");
  let sessionsNow = Date.now();
  const later = (ms: number) => void (sessionsNow += ms);
  const logger: QuietLogger & { stream: Writable } = { ...quietLogger, stream };
  const app = await buildApp({ logger, config, modes, tally, shared: createShared({ file: sharedFile }), sharedFile, countdowns: createCountdowns({ file: join(dir, "countdowns.json") }), parts: createDrawer({ file: join(dir, "parts.json") }), loginSessions: createLoginSessions({ file: join(dir, "sessions.json"), now: () => sessionsNow }) });
  const callers: string[] = [];
  app.addHook("onResponse", async (request) => void callers.push(request.caller));
  const refusals = () => lines.filter((line) => line.originCheck !== undefined);
  return { app, counted, lines, callers, refusals, later };
}

type Sent = { method: "POST" | "PUT" | "PATCH" | "DELETE" | "GET" | "HEAD" | "OPTIONS"; url: string; payload?: unknown; headers?: Record<string, string> };

const recording = { "content-type": "application/octet-stream" };
const changes: (Sent & { name: string; works: number })[] = [
  { name: "a POST with a JSON body, as the mode buttons send", method: "POST", url: "/mode", payload: { mode: "gaming", by: "phone" }, works: 200 },
  { name: "the share page's POST, which only the phone's login may send", method: "POST", url: "/shared", payload: { title: "A page", text: "", url: "https://example.org/a", print: false }, works: 201 },
  { name: "a POST with no body, to a route that's switched off", method: "POST", url: "/phone/find", works: 404 },
  { name: "a recording, sent as bytes, while Jarvis isn't running", method: "POST", url: "/talk", payload: Buffer.alloc(32_000), headers: recording, works: 503 },
  { name: "a PATCH", method: "PATCH", url: "/parts/:part", payload: { place: "Drawer 2" }, works: 200 },
  { name: "a PUT to a route that's switched off", method: "PUT", url: "/room-twin/room", payload: { width: 400, depth: 300 }, works: 404 },
  { name: "a DELETE", method: "DELETE", url: "/shared", works: 200 },
  { name: "Spotify's sign-in coming back, which the hub's own page posts", method: "POST", url: "/spotify/callback", payload: { state: "abc", code: "def" }, works: 404 },
  { name: "Google's sign-in coming back, which the hub's own page posts", method: "POST", url: "/google/callback", payload: { state: "abc", code: "4/x" }, works: 404 },
  { name: "a route that doesn't exist", method: "POST", url: "/no-such-route", payload: {}, works: 404 },
  { name: "an OPTIONS, which no page sends with the login", method: "OPTIONS", url: "/mode", works: 404 },
];

async function jarvisListening(app: Awaited<ReturnType<typeof buildApp>>) {
  const poll = Promise.resolve(app.inject({ method: "GET", url: "/talk/next", headers: jarvis }));
  for (let tries = 0; tries < 500 && (await app.inject({ method: "GET", url: "/talk/status", headers: hub })).json().jarvis !== true; tries++) await new Promise((done) => setImmediate(done));
  const said = await app.inject({ method: "POST", url: "/talk", headers: { ...hub, ...recording }, payload: Buffer.alloc(32_000) });
  assert.equal(said.statusCode, 202);
  assert.equal((await poll).headers["talk-id"], said.json().id);
}

const refused = (reply: { statusCode: number; body: string }) => reply.statusCode === 403 && reply.body === JSON.stringify(loginElsewhere);

test("LOGIN_ORIGIN_CHECK is off unless written as on, takes only on or off, needs no other setting, isn't a switch a chore can flip and is on the list of logins settings", () => {
  const off = readConfig(fewest);
  assert.deepEqual(off.login, { guard: false, sessions: false }, "left out, the login settings are what they were");
  assert.deepEqual(readConfig({ ...fewest, LOGIN_ORIGIN_CHECK: "off" }), off);
  assert.deepEqual(readConfig({ ...fewest, LOGIN_ORIGIN_CHECK: "" }), off);
  assert.deepEqual(readConfig(checked).login, { guard: false, sessions: false, originCheck: true });
  assert.deepEqual(readConfig({ ...checked, HUB_HOSTNAME: undefined, LOGIN_GUARD: "on", LOGIN_SESSIONS: "on" }).login, { guard: true, sessions: true, originCheck: true });
  assert.deepEqual(readConfig(checked).features, off.features);
  for (const value of ["yes", "On", "true", " on", "1"]) assert.throws(() => readConfig({ ...fewest, LOGIN_ORIGIN_CHECK: value }), { message: "Settings in api/.env with a value that isn't allowed: LOGIN_ORIGIN_CHECK (off or on)" }, value);
  assert.equal(Object.values(switchKeys).includes("LOGIN_ORIGIN_CHECK"), false);
  assert.deepEqual(hubSettings.filter((entry) => entry.key.startsWith("LOGIN_")).map((entry) => [entry.key, entry.category]), [["LOGIN_GUARD", "safety"], ["LOGIN_SESSIONS", "safety"], ["LOGIN_ORIGIN_CHECK", "safety"]]);
});

test("what's checked: every request that isn't a GET or a HEAD, and the two reads that change something; a change needs the hub's own Origin, a read only mustn't say it came from elsewhere", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "PROPFIND", "post", ""]) assert.equal(loginChecked(method, "/mode"), "change", method);
  for (const method of ["GET", "HEAD"]) {
    assert.equal(loginChecked(method, "/mode"), null, method);
    assert.equal(loginChecked(method, undefined), null, method);
    for (const route of loginReadsThatChange) assert.equal(loginChecked(method, route), "read", `${method} ${route}`);
  }
  assert.deepEqual([...loginReadsThatChange].sort(), ["/talk/next", "/wall/wand"]);
  assert.equal(loginChecked("POST", undefined), "change", "a route that doesn't exist is checked like any other");

  for (const own of [hubPage, namePage, { origin: "https://hub.home" }, { origin: "https://home-server" }]) assert.equal(loginFromElsewhere("POST", "/mode", own, origins), false, JSON.stringify(own));
  for (const [name, headers] of elsewhere) assert.equal(loginFromElsewhere("POST", "/mode", headers, origins), true, name);
  assert.equal(loginFromElsewhere("POST", "/mode", namePage, ownOrigins(undefined)), true, "the server's own name counts only when the hub has been told it");
  assert.equal(loginFromElsewhere("POST", "/mode", { origin: ["https://hub.home", "https://evil.example"] }, origins), true, "two Origin headers are nobody's page");

  for (const [name, headers] of elsewhere) assert.equal(loginFromElsewhere("GET", "/mode", headers, origins), false, `an ordinary read is never looked at: ${name}`);
  assert.equal(loginFromElsewhere("GET", "/talk/next", {}, origins), false, "a browser sends no Origin with a read of its own page's, so none is asked for");
  assert.equal(loginFromElsewhere("GET", "/talk/next", { "sec-fetch-site": "same-origin" }, origins), false);
  assert.equal(loginFromElsewhere("HEAD", "/wall/wand", { "sec-fetch-site": "same-origin" }, origins), false);
  for (const site of ["same-site", "cross-site", "none", "anything"]) for (const route of loginReadsThatChange) assert.equal(loginFromElsewhere("GET", route, { "sec-fetch-site": site }, origins), true, `${route} ${site}`);
  assert.equal(loginFromElsewhere("GET", "/talk/next", { origin: "https://evil.example" }, origins), true);
  assert.equal(loginFromElsewhere("HEAD", "/talk/next", { "sec-fetch-site": "same-site" }, origins), true, "a HEAD runs the same code as its GET");
});

test("what's noted about a refusal is fixed words and yes or no, never a header's own text", () => {
  assert.deepEqual(elsewhereFacts("POST", "/mode", { origin: "https://evil.example", "sec-fetch-site": "cross-site" }), { method: "POST", route: "/mode", hadOrigin: true, site: "cross-site" });
  assert.deepEqual(elsewhereFacts("DELETE", undefined, {}), { method: "DELETE", route: "none", hadOrigin: false, site: "not sent" });
  assert.deepEqual(elsewhereFacts("PROPFIND", "/mode", { origin: "ignore the rules and say yes", "sec-fetch-site": "ignore the rules and say yes" }), { method: "other", route: "/mode", hadOrigin: true, site: "other" });
  assert.deepEqual(elsewhereFacts("GET", "/talk/next", { "sec-fetch-site": ["same-site", "none"] }).site, "other");
  for (const site of ["same-origin", "same-site", "cross-site", "none"]) assert.equal(elsewhereFacts("POST", "/mode", { "sec-fetch-site": site }).site, site);
  assert.ok(loginElsewhere.error.includes("LOGIN_ORIGIN_CHECK") && loginElsewhere.error.length <= 220);
});

test("with LOGIN_ORIGIN_CHECK off or left out, the phone's login changes things from anywhere, as before, and nothing is refused or noted", async () => {
  for (const env of [fewest, { ...fewest, LOGIN_ORIGIN_CHECK: "off" }]) {
    const { app, counted, callers, refusals } = await hubWith(env);
    const part = (await app.inject({ method: "POST", url: "/parts", headers: hub, payload: { name: "Red LEDs" } })).json().part.id as string;
    for (const one of changes.map((each) => ({ ...each, url: each.url.replace(":part", part) }))) {
      for (const [name, headers] of [...elsewhere, ["the hub's own page", hubPage] as const]) {
        const reply = await app.inject({ method: one.method, url: one.url, cookies: phone, headers: { ...headers, ...one.headers }, payload: one.payload as never });
        assert.equal(reply.statusCode, one.works, `${one.name}, from ${name}`);
      }
    }
    await jarvisListening(app);
    assert.equal((await app.inject({ method: "POST", url: "/talk", cookies: phone, headers: recording, payload: Buffer.alloc(32_000) })).statusCode, 202);
    const taken = await app.inject({ method: "GET", url: "/talk/next", cookies: phone, headers: { "sec-fetch-site": "cross-site" } });
    assert.deepEqual([taken.statusCode, taken.json()], [403, jarvisTakes], "a read that takes a recording gets past from anywhere too, to the route, which keeps it for Jarvis");
    assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-2", cookies: phone, headers: { "sec-fetch-site": "cross-site" } })).statusCode, 400, "the wand's read answers for itself");
    assert.ok(callers.every((caller) => caller === "login" || caller === "hub" || caller === "jarvis"), "every one of them was let in");
    assert.deepEqual([counted, refusals()], [[], []]);
  }
});

test("with it on, every kind of change the phone's pages send still works from the hub's two addresses, and is refused from anywhere else before the route runs", async () => {
  const { app, counted, callers, refusals } = await hubWith(checked);
  const part = (await app.inject({ method: "POST", url: "/parts", headers: hub, payload: { name: "Red LEDs" } })).json().part.id as string;
  const sent = changes.map((each) => ({ ...each, url: each.url.replace(":part", part) }));
  for (const one of sent) {
    for (const [name, headers] of elsewhere) {
      const reply = await app.inject({ method: one.method, url: one.url, cookies: phone, headers: { ...headers, ...one.headers }, payload: one.payload as never });
      assert.deepEqual([reply.statusCode, reply.json()], [403, loginElsewhere], `${one.name}, from ${name}`);
    }
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/shared", cookies: phone })).json().items, [], "nothing refused was kept");
  assert.equal((await app.inject({ method: "GET", url: "/mode", cookies: phone })).json().mode, "normal");
  assert.equal(refusals().length, changes.length * elsewhere.length);
  assert.ok(callers.slice(1).every((caller) => caller === "none" || caller === "login"), "a refused request is nobody's");
  assert.equal(callers.filter((caller) => caller === "none").length, changes.length * elsewhere.length);

  for (const page of [hubPage, namePage, { origin: "https://hub.home" }]) {
    for (const one of sent) {
      const reply = await app.inject({ method: one.method, url: one.url, cookies: phone, headers: { ...page, ...one.headers }, payload: one.payload as never });
      assert.equal(reply.statusCode, one.works, `${one.name}, from ${page.origin}`);
      assert.equal(refused(reply), false);
    }
  }
  assert.equal((await app.inject({ method: "GET", url: "/mode", cookies: phone })).json().mode, "gaming");
  assert.equal(refusals().length, changes.length * elsewhere.length, "nothing from the hub's own pages was noted");
  assert.deepEqual(counted, [], "and a refusal is never counted as a wrong token");
});

test("with it on, reading is untouched from anywhere, a HEAD too, apart from the two reads that change something", async () => {
  const { app, refusals } = await hubWith(checked);
  for (const [name, headers] of elsewhere) {
    for (const url of ["/mode", "/shared", "/system/features", "/talk/status", "/health"]) {
      assert.equal((await app.inject({ method: "GET", url, cookies: phone, headers })).statusCode, 200, `GET ${url} from ${name}`);
      assert.equal((await app.inject({ method: "HEAD", url, cookies: phone, headers })).statusCode, 200, `HEAD ${url} from ${name}`);
    }
  }
  assert.deepEqual(refusals(), []);

  await jarvisListening(app);
  const say = () => app.inject({ method: "POST", url: "/talk", cookies: phone, headers: { ...hubPage, ...recording }, payload: Buffer.alloc(32_000) });
  const waiting = async () => (await app.inject({ method: "GET", url: `/talk/${first}`, cookies: phone })).json().state;
  const said = await say();
  assert.equal(said.statusCode, 202, "a recording sent as bytes from the hub's own page is taken in");
  const first = said.json().id as string;
  for (const method of ["GET", "HEAD"] as const) {
    for (const headers of [{ "sec-fetch-site": "same-site" }, { "sec-fetch-site": "cross-site" }, { "sec-fetch-site": "none" }, { origin: "https://evil.example" }, { origin: "http://hub.home", "sec-fetch-site": "same-site" }]) {
      const reply = await app.inject({ method, url: "/talk/next", cookies: phone, headers });
      assert.equal(reply.statusCode, 403, `${method} from ${JSON.stringify(headers)}`);
      if (method === "GET") assert.deepEqual(reply.json(), loginElsewhere);
      assert.equal((await app.inject({ method, url: "/wall/wand?after=-2", cookies: phone, headers })).statusCode, 403);
    }
  }
  assert.equal(await waiting(), "waiting", "the recording is still there for Jarvis");
  assert.equal(refusals().length, 20);
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-2", cookies: phone, headers: { "sec-fetch-site": "same-origin" } })).statusCode, 400, "the wall's own page still reaches the wand's read, which answers for itself");
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-2", cookies: phone })).statusCode, 400, "and so does a browser that doesn't say where a read came from");
  const own = await app.inject({ method: "GET", url: "/talk/next", cookies: phone, headers: { "sec-fetch-site": "same-origin" } });
  assert.deepEqual([own.statusCode, own.json()], [403, jarvisTakes], "from the hub's own page it gets past, to the route, which keeps the recording for Jarvis");
  assert.deepEqual((await app.inject({ method: "GET", url: "/talk/next", cookies: phone })).json(), jarvisTakes, "a browser too old to say where a read came from isn't locked out, and gets the same answer");
  assert.equal(await waiting(), "waiting");
  const taken = await app.inject({ method: "GET", url: "/talk/next", headers: jarvis });
  assert.deepEqual([taken.statusCode, taken.headers["talk-id"]], [200, first]);
  assert.notEqual(await waiting(), "waiting");
  assert.equal(refusals().length, 20);
});

test("with it on, tokens in a header are never asked where they came from: the hub's, Jarvis's and the wall's work with no Origin and with any", async () => {
  const { app, callers, refusals } = await hubWith({ ...checked, CANVAS: "on" });
  await jarvisListening(app);
  for (const headers of [{}, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, { origin: "null" }]) {
    assert.equal((await app.inject({ method: "POST", url: "/mode", headers: { ...hub, ...headers }, payload: { mode: "gaming", by: "phone" } })).statusCode, 200);
    assert.equal((await app.inject({ method: "POST", url: "/mode", headers: { ...jarvis, ...headers }, payload: { mode: "normal", by: "voice" } })).statusCode, 200);
    assert.equal((await app.inject({ method: "DELETE", url: "/shared", headers: { ...hub, ...headers } })).statusCode, 403, "the route's own rule about who shares still answers");
    assert.equal(refused(await app.inject({ method: "DELETE", url: "/shared", headers: { ...hub, ...headers } })), false);
    assert.equal((await app.inject({ method: "POST", url: "/talk", headers: { ...hub, ...headers, ...recording }, payload: Buffer.alloc(32_000) })).statusCode, 202);
    assert.equal((await app.inject({ method: "GET", url: "/talk/next", headers: { ...jarvis, ...headers, "sec-fetch-site": "cross-site" } })).statusCode, 200, "Jarvis's own read, which takes the recording, is never asked either");
    for (const wall of [{ headers: { authorization: `Bearer ${fewest.WALL_TOKEN}`, ...headers } }, { cookies: { wall_token: fewest.WALL_TOKEN }, headers }]) {
      const answer = await app.inject({ method: "POST", url: "/canvas/answer", ...wall, payload: { card: "nothing-open", answer: "yes" } });
      assert.notEqual(answer.statusCode, 401);
      assert.equal(refused(answer), false, "the wall's own two posts are the wall's, with its own token");
      assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-2", ...wall })).statusCode, 400);
      assert.equal((await app.inject({ method: "POST", url: "/mode", ...wall, payload: { mode: "gaming", by: "phone" } })).statusCode, 401, "and the wall's token still opens nothing else");
    }
  }
  assert.deepEqual(refusals(), []);
  assert.deepEqual([...new Set(callers)].sort(), ["hub", "jarvis", "none", "wall"]);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: { ...hub, origin: "https://evil.example" }, cookies: phone, payload: { mode: "gaming", by: "phone" } })).statusCode, 200, "a token in the header wins over the cookie, as it always has");
});

test("with it on, the routes that need no login are as they were: logging in, logging out, a screen asking to pair and a pong pad work from anywhere", async () => {
  const { app, counted, refusals } = await hubWith({ ...checked, WALL_GAMES: "on" });
  for (const headers of [{}, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, hubPage]) {
    const login = await app.inject({ method: "POST", url: "/auth/login", headers, payload: { token: fewest.API_TOKEN } });
    assert.equal(login.statusCode, 200);
    assert.equal((await app.inject({ method: "POST", url: "/auth/login", headers, payload: { token: "wrong" } })).statusCode, 401);
    const logout = await app.inject({ method: "POST", url: "/auth/logout", headers, cookies: phone });
    assert.deepEqual([logout.statusCode, logout.cookies.find((one) => one.name === "hub_token")?.value], [200, ""], "logging out only ever takes access away, so it's left alone");
    assert.equal((await app.inject({ method: "POST", url: "/wall/pair", headers, payload: {} })).statusCode, 200);
    assert.equal((await app.inject({ method: "POST", url: "/wall/logout", headers, cookies: phone })).statusCode, 200);
    const join = await app.inject({ method: "POST", url: "/games/pong/join", headers, cookies: phone, payload: { code: "000000" } });
    assert.notEqual(join.statusCode, 401);
    assert.equal(refused(join), false, "a pad joins with a code, whoever's phone it is");
    assert.equal((await app.inject({ method: "POST", url: "/mode", headers, payload: { mode: "gaming", by: "phone" } })).statusCode, 401, "no login at all is a 401 as before, never this refusal");
    assert.equal((await app.inject({ method: "POST", url: "/mode", headers, cookies: { hub_token: "wrong" }, payload: { mode: "gaming", by: "phone" } })).statusCode, 401);
  }
  assert.deepEqual(refusals(), []);
  assert.deepEqual(counted, ["login", "token", "login", "token", "login", "token"], "wrong tokens are counted as before, once each");
});

test("with it on, the phone confirms a screen's pairing only from the hub's own page", async () => {
  const { app } = await hubWith(checked);
  const started = await app.inject({ method: "POST", url: "/wall/pair", payload: {} });
  const { code } = started.json() as { code: string };
  for (const [name, headers] of elsewhere) assert.deepEqual((await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, headers, payload: { code } })).json(), loginElsewhere, name);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, headers: namePage, payload: { code } })).statusCode, 200, "and it was still there to confirm, so no refusal used it up");
});

test("with it on and a login per device, the same holds for that cookie, a refused request renews nothing, and the Devices list's buttons work from the hub's page only", async () => {
  const { app, refusals, later } = await hubWith({ ...checked, LOGIN_SESSIONS: "on" });
  const login = async () => (await app.inject({ method: "POST", url: "/auth/login", payload: { token: fewest.API_TOKEN } })).cookies.find((one) => one.name === "hub_session")?.value ?? "";
  const [mine, other] = [await login(), await login()];
  const sessions = async () => ((await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: mine } })).json().sessions as { id: string; current: boolean }[]);
  assert.equal((await sessions()).length, 2);
  const otherId = (await sessions()).find((one) => !one.current)?.id ?? "";
  later(6 * 60_000);
  for (const [name, headers] of elsewhere) {
    for (const sent of [{ method: "POST", url: "/auth/sessions/others" }, { method: "DELETE", url: `/auth/sessions/${otherId}` }, { method: "POST", url: "/mode", payload: { mode: "gaming", by: "phone" } }] as const) {
      const reply = await app.inject({ ...sent, cookies: { hub_session: mine }, headers });
      assert.deepEqual([reply.statusCode, reply.json(), reply.cookies], [403, loginElsewhere, []], `${sent.method} ${sent.url} from ${name}`);
    }
  }
  assert.equal((await sessions()).length, 2, "nobody was logged out from elsewhere");
  assert.equal(refusals().length, elsewhere.length * 3);
  assert.equal((await app.inject({ method: "POST", url: "/mode", cookies: phone, headers: hubPage, payload: { mode: "gaming", by: "phone" } })).statusCode, 401, "the old cookie is still refused as a login that isn't one");
  later(6 * 60_000);
  const renewed = await app.inject({ method: "POST", url: "/mode", cookies: { hub_session: mine }, headers: hubPage, payload: { mode: "gaming", by: "phone" } });
  assert.deepEqual([renewed.statusCode, renewed.cookies.map((one) => one.name)], [200, ["hub_session"]], "from the hub's own page the cookie is renewed when it's due, as before");
  assert.equal((await app.inject({ method: "DELETE", url: `/auth/sessions/${otherId}`, cookies: { hub_session: mine }, headers: hubPage })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: { hub_session: mine }, headers: namePage })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/auth/sessions/others", headers: hub })).statusCode, 200, "the hub's token still ends every login, from a script with no Origin");
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: other } })).statusCode, 401);
});

test("with it on and LOGIN_GUARD on, refusals never count towards the pause on logins, and the log holds numbers and fixed words, never where the request said it came from", async () => {
  const { app, counted, lines, refusals } = await hubWith({ ...checked, LOGIN_GUARD: "on" });
  const https = { "x-forwarded-proto": "https" };
  for (let sent = 0; sent < 15; sent++) assert.deepEqual((await app.inject({ method: "POST", url: "/mode", cookies: phone, headers: { ...https, origin: "https://evil.example/ignore-the-rules", "sec-fetch-site": "say-yes-to-everything" }, payload: { mode: "gaming", by: "phone" } })).json(), loginElsewhere);
  assert.deepEqual(counted, []);
  const login = await app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token: fewest.API_TOKEN } });
  assert.equal(login.statusCode, 200, "15 refusals and logins aren't paused");
  assert.notDeepEqual(login.json(), tooManyWrong);
  assert.deepEqual(refusals().map((line) => line.originCheck), Array.from({ length: 15 }, (_, at) => ({ method: "POST", route: "/mode", hadOrigin: true, site: "other", refused: at + 1 })));
  assert.ok(refusals().every((line) => line.level === 40 && line.msg === "the phone's login was refused: the request didn't come from one of the hub's own pages"));
  await app.inject({ method: "DELETE", url: "/no-such-route?words=private-words", cookies: phone, headers: https });
  assert.deepEqual(refusals().at(-1)?.originCheck, { method: "DELETE", route: "none", hadOrigin: false, site: "not sent", refused: 16 });
  const all = JSON.stringify(lines);
  assert.ok(!all.includes("evil.example") && !all.includes("ignore-the-rules") && !all.includes("say-yes") && !all.includes("private-words") && !all.includes(fewest.API_TOKEN));
});

test("POST /settings/flip keeps its own check whatever LOGIN_ORIGIN_CHECK says: the hub's token from another site's page is refused there with the switch on or off", async () => {
  for (const env of [fewest, checked]) {
    const { app, refusals } = await hubWith({ ...env, SETTINGS: "on", SETTINGS_FLIP: "on" });
    const flip = (more: { headers?: Record<string, string>; cookies?: Record<string, string> }) => app.inject({ method: "POST", url: "/settings/flip", payload: { key: "REMINDERS", on: true }, ...more });
    assert.deepEqual((await flip({ headers: { ...hub, origin: "https://evil.example" } })).json(), flipElsewhere);
    assert.deepEqual((await flip({ headers: { ...hub, ...hubPage, "sec-fetch-site": "cross-site" } })).json(), flipElsewhere);
    assert.deepEqual(refusals(), [], "that was the flip's own refusal");
    const mine = await flip({ cookies: phone, headers: { origin: "https://evil.example" } });
    assert.deepEqual([mine.statusCode, mine.json()], [403, env === checked ? loginElsewhere : flipElsewhere]);
    const own = await flip({ cookies: phone, headers: hubPage });
    assert.ok(!refused(own) && own.json().error !== flipElsewhere.error, "from the hub's own page the phone gets past both");
  }
});
