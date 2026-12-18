import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { buildApp as buildRealApp } from "./app.js";
import { createChangeFeed } from "./modules/trains/changes.js";
import { switchKeys, type Config } from "./config.js";
import type { DealWatcher } from "./modules/deals/watcher.js";
import { createExpiryChecker } from "./modules/expiry/checker.js";
import { createTries } from "./modules/system/doctor.js";
import { createWatchers } from "./modules/watchers/watchers.js";
import { createSky } from "./modules/sky/sky.js";
import { createModes, type Modes } from "./modules/modes/modes.js";
import { createReminders } from "./modules/reminders/reminders.js";
import { createChores } from "./modules/chores/chores.js";
import { createSessions } from "./modules/sessions/sessions.js";
import { createMorning } from "./modules/morning/morning.js";
import { createEventFeed } from "./modules/events/feed.js";
import type { SpotifyParts } from "./modules/spotify/routes.js";
import { jarvisTells, pageSwitchedOff, pairConfirmers } from "./modules/wall/routes.js";
import { jarvisTakes } from "./modules/talk/routes.js";
import { sessionsReaders } from "./modules/auth/routes.js";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createLoginSessions, sessionKey, SessionsNotSaved, tokenFingerprint } from "./modules/auth/sessions.js";
import type { Devices, DevicesPage } from "./modules/devices/devices.js";
import type { Explorer, ExplorerPage } from "./modules/explorer/explorer.js";
import { createNextStore } from "./modules/projects/next.js";
import { createGoogleAuth } from "./modules/google/auth.js";
import type { CalendarRead } from "./modules/google/calendar.js";
import type { GoogleParts } from "./modules/google/setup.js";
import { standInSettings } from "./modules/google/stand-in.js";
import type { Projector } from "./modules/projector/projector.js";
import { createStationBoards } from "./modules/stations/board.js";

const config: Config = {
  apiToken: "test-token",
  qbitApiKey: "test-qbit-key",
  jellyfinApiKey: "test-jellyfin-key",
  ntfyTopic: "test-topic",
  healthcheckUrl: "https://hc-ping.com/test",
  deals: { seen: "memory", ebayEnvironment: "production", ebayClientId: "test-ebay-id", ebayClientSecret: "test-ebay-secret", ai: false },
  trains: { key: "test-rail-key", from: "AAA", to: "BBB", boardUrl: "https://api1.raildata.org.uk/test-board" },
  trainAlerts: { days: ["mon", "wed"], start: 420, end: 510, reminder: 405 },
  catchUp: { repos: [], token: "" },
  modes: { bedtimeFrom: null, bedtimeUntil: null },
  phone: { ring: "once", seconds: 30 },
  spotify: { clientId: "", redirectUri: "" },
  wall: { token: "test-wall-token-0123456789abcdef0123", speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false },
  login: { guard: false },
  projector: { host: "192.168.1.23", power: "wake-sleep" },
  morning: { at: 405, days: ["mon", "tue", "wed", "thu", "fri"] },
  network: { adguard: false, adguardUrl: "http://adguard:3000", adguardUser: "", adguardPassword: "", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" },
  media: { jellyfin: false, jellyfinUrl: "http://jellyfin:8096", sonarr: false, sonarrUrl: "http://sonarr:8989", sonarrKey: "", radarr: false, radarrUrl: "http://radarr:7878", radarrKey: "", qbit: false, qbitUrl: "http://qbittorrent:8081", seerr: false, seerrUrl: "http://seerr:5055", seerrKey: "", requests: false },
  beszel: { on: false, url: "http://beszel:8090", user: "", password: "", system: "" },
  kuma: { on: false, url: "http://kuma:3001", slug: "" },
  updates: { on: false },
  drill: { on: false },
  forecast: { on: false, source: "openmeteo", latitude: 0, longitude: 0, metofficeKey: "" },
  github: { on: false, token: "" },
  devices: { on: false, ping: false },
  explorer: { on: false },
  projects: { repos: [], token: "" },
  spend: { on: false },
  features: { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }
};

function buildApp(options: { logger: boolean }) {
  return buildRealApp({ ...options, config });
}

const goodHeader = { authorization: "Bearer test-token" };
const goodCookie = { hub_token: "test-token" };
const hash = "0123456789abcdef0123456789abcdef01234567";

afterEach(() => {
  mock.restoreAll();
});

test("no token gets a 401 with the error body", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/health" });
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.json(), { error: "Unauthorized" });
});

test("the right token in the Authorization header is let in", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/health", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok" });
});

test("the right token in the cookie is let in", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/health", cookies: goodCookie });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "ok" });
});

test("a wrong token in the header is refused", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "GET",
    url: "/health",
    headers: { authorization: "Bearer wrong-token" },
  });
  assert.equal(response.statusCode, 401);
});

test("a wrong token in the cookie is refused", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "GET",
    url: "/health",
    cookies: { hub_token: "wrong-token" },
  });
  assert.equal(response.statusCode, 401);
});

test("a good header wins over a bad cookie", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "GET",
    url: "/health",
    headers: goodHeader,
    cookies: { hub_token: "wrong-token" },
  });
  assert.equal(response.statusCode, 200);
});

const badHeaders = [
  ["a wrong token", "Bearer wrong-token"],
  ["another scheme", "Basic test-token"],
  ["the bare token with no scheme", "test-token"],
  ["Bearer with nothing after it", "Bearer "],
  ["an empty value", ""],
] as const;

for (const [label, value] of badHeaders) {
  test(`a header with ${label} is refused even with a good cookie`, async () => {
    const app = await buildApp({ logger: false });
    const response = await app.inject({
      method: "GET",
      url: "/health",
      headers: { authorization: value },
      cookies: goodCookie,
    });
    assert.equal(response.statusCode, 401);
  });
}

const protectedRoutes = [
  ["GET", "/health"],
  ["GET", "/media/downloads"],
  ["GET", `/media/downloads/${hash}`],
  ["POST", `/media/downloads/${hash}/stop`],
  ["POST", `/media/downloads/${hash}/start`],
  ["GET", "/media/library"],
  ["POST", "/media/library/scan"],
  ["GET", "/system/wifi-reconnects"],
  ["GET", "/system/status"],
  ["GET", "/system/alerts"],
  ["GET", "/system/features"],
  ["GET", "/memory/inbox"],
  ["POST", "/memory/inbox"],
  ["GET", "/deals/status"],
  ["GET", "/deals/searches"],
  ["GET", "/deals/matches"],
  ["GET", "/deals/searches/optiplex/hidden"],
  ["POST", "/deals/check"],
  ["POST", "/phone/find"],
  ["GET", "/trains"],
  ["GET", "/trains/changes"],
  ["GET", "/expiry"],
  ["GET", "/system/doctor"],
  ["GET", "/watchers"],
  ["POST", "/watchers"],
  ["DELETE", "/watchers/0123abcd"],
  ["GET", "/catch-up"]
] as const;

for (const [method, url] of protectedRoutes) {
  test(`${method} ${url} is refused without a token and calls nothing else`, async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
    const app = await buildApp({ logger: false });
    const response = await app.inject({ method, url });
    assert.equal(response.statusCode, 401);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
}

test("an unknown route is a 401 without a token, so it doesn't reveal which routes exist", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/no-such-route" });
  assert.equal(response.statusCode, 401);
});

test("an unknown route is a 404 with a token", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/no-such-route", headers: goodHeader });
  assert.equal(response.statusCode, 404);
});

test("login works without a token and sets the cookie", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { token: "test-token" },
  });
  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers["set-cookie"]), /^hub_token=test-token;/);
});

test("login still refuses a wrong token", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { token: "wrong-token" },
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers["set-cookie"], undefined);
});

test("login still checks its body, which shows the request got past the lock", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: {} });
  assert.equal(response.statusCode, 400);
});

test("with LOGIN_GUARD off, a login over plain http still works and its cookie isn't HTTPS-only", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "http" }, payload: { token: "test-token" } });
  assert.equal(response.statusCode, 200);
  assert.doesNotMatch(String(response.headers["set-cookie"]), /; Secure(;|$)/);
});

test("with LOGIN_GUARD on, the real app refuses a login over plain http and gives an HTTPS-only cookie over https", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, login: { guard: true } } });
  const plain = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "http" }, payload: { token: "test-token" } });
  assert.equal(plain.statusCode, 403);
  assert.equal(plain.headers["set-cookie"], undefined);
  const secure = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: "test-token" } });
  assert.equal(secure.statusCode, 200);
  assert.match(String(secure.headers["set-cookie"]), /; Secure(;|$)/);
  const cookie = await app.inject({ method: "GET", url: "/health", headers: { "x-forwarded-proto": "https" }, cookies: goodCookie });
  assert.equal(cookie.statusCode, 200);
  const header = await app.inject({ method: "GET", url: "/health", headers: goodHeader });
  assert.equal(header.statusCode, 200);
});

test("only POST /auth/login is exempt: a GET to it is refused", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/auth/login" });
  assert.equal(response.statusCode, 401);
});

test("the cookie from login opens the lock, and logout clears it", async () => {
  const app = await buildApp({ logger: false });

  const login = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { token: "test-token" },
  });
  const cookie = login.cookies.find((c) => c.name === "hub_token");
  assert.ok(cookie);
  assert.equal(cookie.httpOnly, true);
  assert.equal(cookie.sameSite, "Strict");
  assert.equal(cookie.path, "/");

  const health = await app.inject({
    method: "GET",
    url: "/health",
    cookies: { hub_token: cookie.value },
  });
  assert.equal(health.statusCode, 200);

  const logout = await app.inject({
    method: "POST",
    url: "/auth/logout",
    cookies: { hub_token: cookie.value },
  });
  assert.equal(logout.statusCode, 200);
  const cleared = logout.cookies.find((c) => c.name === "hub_token");
  assert.ok(cleared);
  assert.equal(cleared.value, "");
  assert.equal(cleared.maxAge, 0);
});

test("the lock uses the token from the settings it's given", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, apiToken: "another-token" } });
  const oldToken = await app.inject({ method: "GET", url: "/health", headers: goodHeader });
  assert.equal(oldToken.statusCode, 401);
  const newToken = await app.inject({
    method: "GET",
    url: "/health",
    headers: { authorization: "Bearer another-token" },
  });
  assert.equal(newToken.statusCode, 200);
});

test("login uses the token from the settings it's given", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, apiToken: "another-token" } });
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "another-token" } });
  assert.equal(response.statusCode, 200);
});

test("an empty token setting keeps the lock shut", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, apiToken: "" } });
  const noToken = await app.inject({ method: "GET", url: "/health" });
  const emptyBearer = await app.inject({ method: "GET", url: "/health", headers: { authorization: "Bearer " } });
  const emptyLogin = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "" } });
  assert.equal(noToken.statusCode, 401);
  assert.equal(emptyBearer.statusCode, 401);
  assert.notEqual(emptyLogin.statusCode, 200);
});

const jarvisToken = "test-jarvis-token-0123456789abcdef0123";
const jarvisHeader = { authorization: `Bearer ${jarvisToken}` };

async function callerApp(settings: Partial<Config> = {}) {
  const counted: string[] = [];
  const tally = { add: (kind: "token" | "login" | "pairing") => void counted.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) };
  const loginSessions = createLoginSessions({ file: join(await mkdtemp(join(tmpdir(), "hub-app-callers-")), "sessions.json") });
  const app = await buildRealApp({ logger: false, config: { ...config, ...settings }, tally, loginSessions });
  const seen: string[] = [];
  app.addHook("onResponse", async (request) => void seen.push(request.caller));
  return { app, counted, seen };
}

test("with JARVIS_API_TOKEN set, Jarvis's token opens what the hub's token opens as a Bearer header, and each request says whose it was", async () => {
  const { app, counted, seen } = await callerApp({ jarvisToken });
  for (const [method, url] of [["GET", "/health"], ["GET", "/system/features"], ["GET", "/memory/inbox"], ["GET", "/auth/sessions"]] as const) {
    const jarvis = await app.inject({ method, url, headers: jarvisHeader });
    const hub = await app.inject({ method, url, headers: goodHeader });
    assert.equal(jarvis.statusCode, hub.statusCode, `${method} ${url}`);
    assert.notEqual(jarvis.statusCode, 401, `${method} ${url}`);
  }
  assert.deepEqual(seen, ["jarvis", "hub", "jarvis", "hub", "jarvis", "hub", "jarvis", "hub"]);
  assert.equal((await app.inject({ method: "GET", url: "/no-such-route", headers: jarvisHeader })).statusCode, 404, "an unknown route is a 404 for Jarvis's token, as for the hub's");
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: goodCookie })).statusCode, 200);
  assert.equal(seen.at(-1), "login", "the hub_token cookie is a browser's login");
  assert.deepEqual(counted, [], "neither token is counted as a wrong one");
  const keysOf = async (one: typeof app) => (await one.inject({ method: "GET", url: "/wall/pages/security", cookies: { wall_token: config.wall.token } })).json().details.cards.find((card: { id: string }) => card.id === "keys").rows;
  assert.deepEqual((await keysOf(app)).at(-1), { k: "Jarvis's token \u00b7 everything", v: "Set", tone: "good" }, "the security page says Jarvis has his own token, never the token");
  assert.ok(!JSON.stringify(await keysOf(app)).includes(jarvisToken));
  assert.deepEqual((await keysOf((await callerApp()).app)).map((row: { k: string }) => row.k), ["Hub token \u00b7 everything", "Wall token \u00b7 reads the wall", "Login guard"], "unset, the Keys card is as before");
});

test("Jarvis's token is never taken as the hub_token cookie, the wall's cookie or at login, and each is refused and counted like any wrong token", async () => {
  const { app, counted, seen } = await callerApp({ jarvisToken });
  const cookie = await app.inject({ method: "GET", url: "/health", cookies: { hub_token: jarvisToken } });
  assert.deepEqual([cookie.statusCode, cookie.json()], [401, { error: "Unauthorized" }]);
  assert.equal((await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: jarvisToken } })).statusCode, 401);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: { token: jarvisToken } });
  assert.deepEqual([login.statusCode, login.headers["set-cookie"]], [401, undefined]);
  assert.deepEqual(counted, ["token", "token", "login"]);
  assert.deepEqual(seen, ["none", "none", "none"]);
  const bad = await app.inject({ method: "GET", url: "/health", headers: { authorization: `Bearer ${jarvisToken}x` }, cookies: goodCookie });
  assert.equal(bad.statusCode, 401, "a wrong header still isn't rescued by a good cookie");
});

test("with LOGIN_GUARD on, the pause covers the login form only: tokens in a header, the wall's token and devices already logged in carry on, with and without logins per device, and wrong tokens sent those ways never start it", async () => {
  const https = { "x-forwarded-proto": "https" };
  for (const sessions of [false, true]) {
    const dir = await mkdtemp(join(tmpdir(), "hub-app-pause-"));
    const app = await buildRealApp({ logger: false, config: { ...config, jarvisToken, login: { guard: true, sessions } }, sessionsFile: join(dir, "sessions.json") });
    const login = (token: string) => app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token } });
    for (let i = 0; i < 30; i++) {
      assert.equal((await app.inject({ method: "GET", url: "/health", headers: { ...https, authorization: "Bearer wrong-token" } })).statusCode, 401);
      assert.equal((await app.inject({ method: "GET", url: "/health", headers: https, cookies: { hub_token: "wrong-token", hub_session: "A".repeat(43) } })).statusCode, 401);
    }
    const first = await login("test-token");
    assert.equal(first.statusCode, 200, "thirty wrong tokens in headers and thirty in cookies haven't paused logins");
    const cookies = Object.fromEntries(first.cookies.filter((one) => one.value !== "").map((one) => [one.name, one.value]));
    assert.deepEqual(Object.keys(cookies), [sessions ? "hub_session" : "hub_token"]);
    for (let i = 0; i < 10; i++) assert.equal((await login("not-the-token")).statusCode, 401);
    assert.equal((await login("test-token")).statusCode, 429, "every login is refused, the right one too");
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: https, cookies })).statusCode, 200, "a device that's already in carries on");
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: goodHeader })).statusCode, 200, "the hub's token in a header");
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: jarvisHeader })).statusCode, 200, "Jarvis's token");
    assert.equal((await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).statusCode, 200, "the wall's token");
    assert.equal((await app.inject({ method: "POST", url: "/auth/logout", headers: https, cookies })).statusCode, 200, "logging out isn't paused");
  }
});

test("with LOGIN_GUARD on, a login with Jarvis's token is a wrong token that counts towards the pause, and with logins per device on his Bearer token still works", async () => {
  const guarded = await buildRealApp({ logger: false, config: { ...config, jarvisToken, login: { guard: true } } });
  for (let i = 0; i < 10; i++) {
    const wrong = await guarded.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: jarvisToken } });
    assert.equal(wrong.statusCode, 401, `try ${i + 1}`);
  }
  assert.equal((await guarded.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: "test-token" } })).statusCode, 429, "ten logins with Jarvis's token pause logins, the right one too");
  assert.equal((await guarded.inject({ method: "GET", url: "/health", headers: jarvisHeader })).statusCode, 200);
  const sessions = await callerApp({ jarvisToken, login: { guard: false, sessions: true } });
  assert.equal((await sessions.app.inject({ method: "GET", url: "/health", headers: jarvisHeader })).statusCode, 200);
  assert.equal((await sessions.app.inject({ method: "GET", url: "/health", cookies: { hub_session: jarvisToken } })).statusCode, 401);
  assert.deepEqual(sessions.seen, ["jarvis", "none"]);
});

test("Jarvis's token can't let a screen in, list the logins or end one; the hub's token and the phone's login can, and the wall's token and no token never reach them", async () => {
  const { app } = await callerApp({ jarvisToken, login: { guard: false, sessions: true } });
  const made = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  const phone = { hub_session: made.cookies.find((one) => one.name === "hub_session")?.value ?? "" };
  const code = async () => (await app.inject({ method: "POST", url: "/wall/pair", payload: {} })).json().code as string;
  const jarvisCode = await code();
  const refused = [
    await app.inject({ method: "POST", url: "/wall/pair/confirm", headers: jarvisHeader, payload: { code: jarvisCode } }),
    await app.inject({ method: "GET", url: "/auth/sessions", headers: jarvisHeader }),
    await app.inject({ method: "DELETE", url: "/auth/sessions/0123456789ab", headers: jarvisHeader }),
    await app.inject({ method: "POST", url: "/auth/sessions/others", headers: jarvisHeader }),
  ];
  assert.deepEqual(refused.map((one) => [one.statusCode, one.json()]), [[403, pairConfirmers], [403, sessionsReaders], [403, sessionsReaders], [403, sessionsReaders]]);
  assert.equal((await app.inject({ method: "GET", url: "/auth/sessions", cookies: phone })).json().sessions.length, 1, "the phone is still logged in");
  for (const who of [{ headers: { authorization: `Bearer ${config.wall.token}` } }, { cookies: { wall_token: config.wall.token } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", ...who, payload: { code: jarvisCode } })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/auth/sessions", ...who })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/auth/sessions/others", ...who })).statusCode, 401);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/pair/confirm", cookies: phone, payload: { code: jarvisCode } })).json(), { paired: true }, "Jarvis's try didn't use the code up");
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/pair/confirm", headers: goodHeader, payload: { code: await code() } })).json(), { paired: true });
  assert.equal((await app.inject({ method: "GET", url: "/auth/sessions", headers: goodHeader })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: phone })).json(), { status: "logged out", count: 0 });
  assert.equal((await app.inject({ method: "DELETE", url: "/auth/sessions/000000000000", headers: goodHeader })).statusCode, 404, "the hub's token gets past the caller check to the route's own answer");
});

test("through the real lock, the phone's login can't take a recording, answer for Jarvis or tell the wall what he's doing, the wall's token never reaches those routes, and his token and the hub's do", async () => {
  const { app } = await callerApp({ jarvisToken });
  const id = "0000000000000001";
  const his = [
    { method: "POST", url: `/talk/${id}/heard`, payload: { text: "switch everything off" } },
    { method: "POST", url: `/talk/${id}/reply`, payload: { text: "Done, all off." } },
    { method: "POST", url: `/talk/${id}/failed`, payload: { text: "ears isn't answering" } },
    { method: "POST", url: `/talk/${id}/voice-done`, payload: {} },
    { method: "POST", url: `/talk/${id}/no-voice`, payload: {} },
    { method: "POST", url: "/wall/jarvis", payload: { activity: "listening", muted: false, heard: null, said: null } },
    { method: "POST", url: "/wall/jarvis/switches", payload: { switches: { JARVIS_WALL: "on" } } },
    { method: "POST", url: "/wall/jarvis/brain", payload: { brain: { builtAt: "2026-11-28T11:59:00.000Z", notes: [], links: [], inbox: [], skipped: 0 } } },
  ] as const;
  const refusal = (url: string) => (url.startsWith("/talk") ? jarvisTakes : jarvisTells);
  for (const one of [{ method: "GET", url: "/talk/next" } as const, { method: "POST", url: `/talk/${id}/voice?part=0`, headers: { "content-type": "audio/wav" }, payload: Buffer.from("RIFF0000WAVE") } as const, ...his]) {
    const login = await app.inject({ ...one, cookies: goodCookie });
    assert.deepEqual([login.statusCode, login.json()], [403, refusal(one.url)], `the login, ${one.url}`);
    for (const wall of [{ headers: { ...("headers" in one ? one.headers : {}), authorization: `Bearer ${config.wall.token}` } }, { cookies: { wall_token: config.wall.token } }]) assert.equal((await app.inject({ ...one, ...wall })).statusCode, 401, `the wall's token, ${one.url}`);
  }
  for (const headers of [jarvisHeader, goodHeader]) {
    for (const one of his) {
      const reply = await app.inject({ ...one, headers });
      assert.equal(reply.statusCode, one.url.startsWith("/talk") ? 404 : 200, `${headers.authorization === goodHeader.authorization ? "hub" : "jarvis"} ${one.url}: past the check, to the route's own answer`);
    }
  }
});

test("with JARVIS_API_TOKEN unset, nothing changes: the same token opens nothing, and the hub's token, a login, the wall's token and the open routes are marked as before", async () => {
  const { app, counted, seen } = await callerApp();
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: jarvisHeader })).statusCode, 401);
  assert.deepEqual(counted, ["token"]);
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: goodHeader })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: goodCookie })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: config.wall.token } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/auth/logout" })).statusCode, 200);
  assert.deepEqual(seen, ["none", "hub", "login", "wall", "wall", "none"]);
  const sessions = await callerApp({ login: { guard: false, sessions: true } });
  const made = await sessions.app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  const held = made.cookies.find((one) => one.name === "hub_session")?.value ?? "";
  assert.equal((await sessions.app.inject({ method: "GET", url: "/health", cookies: { hub_session: held } })).statusCode, 200);
  assert.deepEqual(sessions.seen, ["none", "login"]);
});

test("the deckbuilder's and the phone's location tokens are marked as theirs, and still open only their own routes", async () => {
  const gameToken = "test-game-token-0123456789abcdef01234";
  const placeToken = "test-place-token-0123456789abcdef0123";
  const { app, seen } = await callerApp({ jarvisToken, deckbuilder: { on: true, token: gameToken }, location: { on: true, token: placeToken, keepDays: 90, home: false } });
  const game = await app.inject({ method: "GET", url: "/deckbuilder/cards", headers: { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "https" } });
  assert.notEqual(game.statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder/cards", headers: { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "http" } })).statusCode, 403);
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: { authorization: `Bearer ${gameToken}` } })).statusCode, 401);
  const place = await app.inject({ method: "POST", url: "/location/positions", headers: { authorization: `Bearer ${placeToken}` }, payload: {} });
  assert.notEqual(place.statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: { authorization: `Bearer ${placeToken}` } })).statusCode, 401);
  assert.deepEqual(seen, ["deckbuilder", "none", "none", "location", "none"]);
});

test("strict checking: a route with a schema refuses text where true or false belongs, an unknown field and null, rather than quietly changing or dropping them", async () => {
  const powered: boolean[] = [];
  const remote = { start: async () => {}, status: () => ({ paired: true, pairedAt: null, busy: null, on: null, onSeenAt: null, problem: null }), pair: () => "started", code: async () => "paired", power: async (on: boolean) => (powered.push(on), { sent: true, was: !on, on }), forget: async () => {}, close: () => {} } as unknown as Projector;
  const app = await buildRealApp({ logger: false, config, projector: remote });
  for (const payload of [{ on: "true" }, { on: "false" }, { on: 1 }, { on: 0 }, { on: null }, { on: [true] }, { on: true, extra: 1 }, { on: false, private: null }]) {
    const response = await app.inject({ method: "POST", url: "/projector/power", headers: goodHeader, payload });
    assert.equal(response.statusCode, 400, JSON.stringify(payload));
  }
  assert.deepEqual(powered, [], "nothing refused ever reached the projector");
  const fine = await app.inject({ method: "POST", url: "/projector/power", headers: goodHeader, payload: { on: true } });
  assert.deepEqual([fine.statusCode, powered], [200, [true]]);
  const code = await app.inject({ method: "POST", url: "/projector/pair/code", headers: goodHeader, payload: { code: 123456 } });
  assert.equal(code.statusCode, 400, "a number where text belongs isn't turned into text");
});

test("strict checking: a missing or null number is a 400, never 0, and a number sent as text isn't read as one", async () => {
  const set: Array<[number, string | undefined]> = [];
  const client = { volume: async (percent: number, device: string | undefined) => (set.push([percent, device]), { done: true }) } as unknown as SpotifyParts["client"];
  const app = await buildRealApp({ logger: false, config, spotify: { auth: {} as SpotifyParts["auth"], client } });
  for (const payload of [{ percent: null }, { percent: "50" }, { percent: "" }, { percent: false }, { percent: 50, device: null }, { percent: 50, extra: "x" }, {}]) {
    const response = await app.inject({ method: "POST", url: "/spotify/volume", headers: goodHeader, payload });
    assert.equal(response.statusCode, 400, JSON.stringify(payload));
  }
  assert.deepEqual(set, []);
  assert.equal((await app.inject({ method: "POST", url: "/spotify/volume", headers: goodHeader, payload: { percent: 50 } })).statusCode, 200);
  assert.deepEqual(set, [[50, undefined]]);
});

test("the media module gets its keys from the settings it's given", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => Response.json([]));
  const app = await buildRealApp({
    logger: false,
    config: { ...config, qbitApiKey: "another-qbit-key", jellyfinApiKey: "another-jellyfin-key" },
  });
  await app.inject({ method: "GET", url: "/media/downloads", headers: goodHeader });
  await app.inject({ method: "POST", url: "/media/library/scan", headers: goodHeader });
  const qbitHeaders = new Headers(fetchMock.mock.calls[0].arguments[1]?.headers);
  const jellyfinHeaders = new Headers(fetchMock.mock.calls[1].arguments[1]?.headers);
  assert.equal(qbitHeaders.get("Authorization"), "Bearer another-qbit-key");
  assert.equal(jellyfinHeaders.get("Authorization"), 'MediaBrowser Token="another-jellyfin-key"');
});

test("the features route shows the switches from the settings it's given", async () => {
  const features = { alerts: true, heartbeat: false, dailySummary: true, memoryInbox: false, memoryUpload: false, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: false, events: false, morning: false, switches: false };
  const app = await buildRealApp({ logger: false, config: { ...config, features } });
  const response = await app.inject({ method: "GET", url: "/system/features", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), features);
  assert.equal("loginSessions" in response.json(), false, "with logins per device off, the list is exactly as it was");
});

test("more TVs show on the features list only once they're set up, and only the hub's token reaches them", async () => {
  const plain = await buildRealApp({ logger: false, config });
  assert.equal("tvs" in (await plain.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  assert.equal((await plain.inject({ method: "GET", url: "/projector/tvs", headers: goodHeader })).statusCode, 404);
  const set = { ...config, projectorTvs: { list: [{ id: "den", name: "den", host: "192.168.1.31" }], open: null } };
  const app = await buildRealApp({ logger: false, config: set });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().tvs, true);
  assert.equal((await app.inject({ method: "GET", url: "/projector/tvs", headers: { authorization: `Bearer ${config.wall.token}` } })).statusCode, 401);
  const off = await buildRealApp({ logger: false, config: { ...set, features: { ...config.features, projector: false } } });
  assert.equal("tvs" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
});

test("the app serves /memory/inbox, and switched off it says so", async () => {
  const off = { ...config.features, memoryInbox: false };
  const app = await buildRealApp({ logger: false, config: { ...config, features: off } });
  const response = await app.inject({ method: "GET", url: "/memory/inbox", headers: goodHeader });
  assert.equal(response.statusCode, 404);
  assert.deepEqual(response.json(), { error: "The brain inbox is switched off" });
});

test("switched on, /memory/inbox tries to count rather than saying it's off", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/memory/inbox", headers: goodHeader });
  assert.doesNotMatch(response.body, /switched off/);
});

test("the app trusts Caddy's forwarded protocol, so an HTTPS login gets an HTTPS-only cookie", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "x-forwarded-proto": "https" },
    payload: { token: "test-token" },
  });
  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers["set-cookie"]), /; Secure(;|$)/);
});

test("an HTTP login to the app still gets a cookie it can use", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  assert.equal(response.statusCode, 200);
  assert.doesNotMatch(String(response.headers["set-cookie"]), /; Secure(;|$)/);
});

const dealRoutes = [
  ["GET", "/deals/status"],
  ["GET", "/deals/searches"],
  ["GET", "/deals/matches"],
  ["POST", "/deals/check"],
] as const;

function fakeDealWatcher() {
  const runs: boolean[] = [];
  const watcher: DealWatcher = {
    run: async (_now, force = false) => {
      runs.push(force);
      return { ran: true, checked: 2, alerts: 1, failed: 0, unsent: false };
    },
    problems: () => [],
    status: () => ({ lastRun: null, callsToday: 3, callsPerDay: 1000, alertsToday: 1, alertsPerDay: 60, note: null, problems: [], quiet: null, digest: null }),
    searches: () => [],
    hidden: () => null,
    matches: () => [],
    snooze: async () => true,
    wake: async () => true,
    full: async () => ({ status: "unknown" }),
    detailNames: async () => ({ status: "limit" }),
    categories: async () => ({ status: "limit" }),
    categoryDetails: async () => ({ status: "limit" }),
    cuts: async () => ({ status: "limit" }),
    cutsRefusal: () => "limit",
    explain: async () => ({ status: "limit" }),
  };
  return { watcher, runs };
}

test("the app serves the deal routes when the switch is on and it's given a watcher", async () => {
  const { watcher, runs } = fakeDealWatcher();
  const app = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  for (const [method, url] of dealRoutes) {
    const response = await app.inject({ method, url, headers: goodHeader });
    assert.equal(response.statusCode, 200, `${method} ${url}`);
  }
  assert.deepEqual(runs, [true]);
});

test("with the DEALS switch off, every deal route says so and the watcher is never touched", async () => {
  const { watcher, runs } = fakeDealWatcher();
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, deals: false } }, dealWatcher: watcher });
  for (const [method, url] of dealRoutes) {
    const response = await app.inject({ method, url, headers: goodHeader });
    assert.equal(response.statusCode, 404, `${method} ${url}`);
    assert.deepEqual(response.json(), { error: "The deal watcher is switched off" });
  }
  assert.deepEqual(runs, []);
});

test("without a watcher the deal routes say it's switched off, whatever the switch says", async () => {
  const app = await buildApp({ logger: false });
  for (const [method, url] of dealRoutes) {
    const response = await app.inject({ method, url, headers: goodHeader });
    assert.equal(response.statusCode, 404, `${method} ${url}`);
  }
});

test("a check can't be started with a wrong token or the cookie of someone logged out", async () => {
  const { watcher, runs } = fakeDealWatcher();
  const app = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  for (const headers of [{}, { authorization: "Bearer wrong-token" }, { authorization: "test-token" }, { cookie: "hub_token=" }]) {
    const response = await app.inject({ method: "POST", url: "/deals/check", headers });
    assert.equal(response.statusCode, 401);
  }
  assert.deepEqual(runs, []);
});

test("no deal route ever shows the eBay keys, the ntfy topic or the API token", async () => {
  const { watcher } = fakeDealWatcher();
  const app = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  for (const [method, url] of dealRoutes) {
    const response = await app.inject({ method, url, headers: goodHeader });
    for (const secret of ["test-ebay-id", "test-ebay-secret", "test-topic", "test-token"]) {
      assert.ok(!response.body.includes(secret), `${secret} in ${url}`);
      assert.ok(!JSON.stringify(response.headers).includes(secret), `${secret} in the headers of ${url}`);
    }
  }
});

test("the deal status says where seen listings are kept and which eBay it talks to", async () => {
  const { watcher } = fakeDealWatcher();
  const app = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  const response = await app.inject({ method: "GET", url: "/deals/status", headers: goodHeader });
  assert.deepEqual(response.json(), { lastRun: null, callsToday: 3, callsPerDay: 1000, alertsToday: 1, alertsPerDay: 60, note: null, problems: [], quiet: null, digest: null, seen: "memory", environment: "production", ai: false });
});

test("a deal watcher problem shows in /system/alerts, so it reaches the phone like any other", async () => {
  const { watcher } = fakeDealWatcher();
  watcher.problems = () => [{ code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the keys." }];
  const app = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  const alerts = (await app.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json();
  assert.equal(alerts.ok, false);
  assert.deepEqual(alerts.problems.at(-1), { code: "deals-source", message: "The deal watcher can't check its searches: eBay refused the keys." });
});

test("with the DEALS switch off, the watcher's problems are never asked for or shown", async () => {
  const { watcher } = fakeDealWatcher();
  let asked = 0;
  watcher.problems = () => {
    asked += 1;
    return [{ code: "deals-state", message: "The deal watcher couldn't save its state, so it may repeat or miss alerts after a restart." }];
  };
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, deals: false } }, dealWatcher: watcher });
  const alerts = (await app.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json();
  assert.ok(!JSON.stringify(alerts).includes("deal watcher"));
  assert.equal(asked, 0);
});

test("with no watcher, /system/alerts works as before", async () => {
  const app = await buildApp({ logger: false });
  const response = await app.inject({ method: "GET", url: "/system/alerts", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  assert.ok(!response.body.includes("deal watcher"));
});

test("the app passes the DEALS_AI switch on to the deal routes, and they still need the token", async () => {
  const { watcher } = fakeDealWatcher();
  const off = await buildRealApp({ logger: false, config, dealWatcher: watcher });
  assert.equal((await off.inject({ method: "GET", url: "/deals/ai/matches", headers: goodHeader })).statusCode, 403);
  const on = await buildRealApp({ logger: false, config: { ...config, deals: { ...config.deals, ai: true } }, dealWatcher: watcher });
  const response = await on.inject({ method: "GET", url: "/deals/ai/matches", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json().searches, []);
  assert.equal((await on.inject({ method: "GET", url: "/deals/status", headers: goodHeader })).json().ai, true);
  for (const url of ["/deals/ai/matches", "/deals/ai/listing/110000000001", "/deals/listing/110000000001", "/deals/details?q=ddr4"]) {
    assert.equal((await on.inject({ method: "GET", url })).statusCode, 401, url);
  }
  for (const url of ["/deals/searches/optiplex/snooze", "/deals/searches/optiplex/wake"]) {
    assert.equal((await on.inject({ method: "POST", url })).statusCode, 401, url);
  }
});
test("finding the phone is a route of the hub's, which says when it's switched off", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, findPhone: false } } });
  const response = await app.inject({ method: "POST", url: "/phone/find", headers: goodHeader });
  assert.deepEqual([response.statusCode, response.json()], [404, { error: "Finding the phone is switched off" }]);
});

test("train changes come from the feed the hub was given, only with train alerts on", async () => {
  const feed = createChangeFeed("run-1");
  feed.add(["The 07:14 is cancelled."], new Date());
  const on = await buildRealApp({ logger: false, config, trainChanges: feed });
  const given = await on.inject({ method: "GET", url: "/trains/changes", headers: goodHeader });
  assert.deepEqual([given.statusCode, given.json().run, given.json().changes.length], [200, "run-1", 1]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trainAlerts: false, expiryAlerts: false } }, trainChanges: feed });
  const refused = await off.inject({ method: "GET", url: "/trains/changes", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Train alerts are switched off" }]);
});

test("train times are a route of the hub's, which says when they're switched off", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trains: false } } });
  const response = await app.inject({ method: "GET", url: "/trains", headers: goodHeader });
  assert.deepEqual([response.statusCode, response.json()], [404, { error: "Train times are switched off" }]);
});

function fakeExpiryChecker(fail = false) {
  let reads = 0;
  const checker = createExpiryChecker({
    load: async () => {
      reads++;
      if (fail) throw new Error("expiry/items.json isn't valid JSON");
      return [{ name: "Alpha", date: "2099-01-01", note: null }];
    },
    store: { load: async () => new Map(), save: async () => undefined },
    send: async () => undefined,
  });
  return { checker, reads: () => reads };
}

test("the expiry list is a route of the hub's, given only the checker it was handed and only with the switch on", async () => {
  const { checker, reads } = fakeExpiryChecker();
  const on = await buildRealApp({ logger: false, config, expiryChecker: checker });
  const given = await on.inject({ method: "GET", url: "/expiry", headers: goodHeader });
  assert.deepEqual([given.statusCode, given.json().items.map((item: { name: string }) => item.name)], [200, ["Alpha"]]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, expiryAlerts: false } }, expiryChecker: checker });
  const refused = await off.inject({ method: "GET", url: "/expiry", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Expiry alerts are switched off: they need NTFY_TOPIC in api/.env" }]);
  assert.equal(reads(), 1);
});

test("a problem with the expiry list shows in the alerts with the deal watcher's, only while the switch is on", async () => {
  mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
  const { checker } = fakeExpiryChecker(true);
  await checker.list(new Date()).catch(() => undefined);
  const on = await buildRealApp({ logger: false, config, expiryChecker: checker });
  const problems = (await on.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json().problems as { code: string; message: string }[];
  assert.deepEqual(problems.filter((problem) => problem.code.startsWith("expiry")), [{ code: "expiry-list", message: "The expiry list has a problem: expiry/items.json isn't valid JSON." }]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, expiryAlerts: false } }, expiryChecker: checker });
  const offProblems = (await off.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json().problems as { code: string }[];
  assert.equal(offProblems.some((problem) => problem.code.startsWith("expiry")), false);
});

test("the server doctor is a route of the hub's, asking qBittorrent and Jellyfin with their keys and the board only with train times on", async () => {
  const asked: string[] = [];
  mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    asked.push(`${url} ${new Headers(init?.headers).get("Authorization") ?? new Headers(init?.headers).get("x-apikey")} ${init?.signal instanceof AbortSignal}`);
    if (url.startsWith("http://qbittorrent")) return Response.json([]);
    if (url.startsWith("http://jellyfin")) return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 });
    return new Response(null, { status: 503 });
  });
  const { checker } = fakeExpiryChecker();
  const app = await buildRealApp({ logger: false, config, expiryChecker: checker, doctor: { inbox: async () => 0 } });
  const response = await app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  const byName = Object.fromEntries(response.json().checks.map((check: { name: string; state: string; detail: string }) => [check.name, check]));
  assert.deepEqual([byName.qBittorrent.state, byName.Jellyfin.detail, byName["Expiry list"].state], ["ok", "Answering, with 1 movie and 2 series.", "ok"]);
  assert.equal(byName["Brain inbox"].detail, "No notes waiting.", "the inbox it was handed is used, not the real folder");
  assert.equal(byName["Train times"].state, "problem");
  assert.deepEqual(asked.filter((line) => !line.startsWith("https://api1.raildata.org.uk")), ["http://qbittorrent:8081/api/v2/torrents/info?filter=downloading Bearer test-qbit-key true", 'http://jellyfin:8096/Items/Counts MediaBrowser Token="test-jellyfin-key" true']);
  assert.equal(asked.filter((line) => line.startsWith("https://api1.raildata.org.uk/test-board")).length, 1);
  assert.ok(!response.body.includes("test-qbit-key") && !response.body.includes("test-jellyfin-key") && !response.body.includes("test-rail-key") && !response.body.includes("test-topic") && !response.body.includes("hc-ping"));
  asked.length = 0;
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trains: false, expiryAlerts: false, memoryInbox: false } }, expiryChecker: checker });
  const offReport = (await off.inject({ method: "GET", url: "/system/doctor", headers: goodHeader })).json();
  assert.equal(asked.some((line) => line.startsWith("https://")), false);
  assert.deepEqual(offReport.checks.filter((check: { state: string }) => check.state === "off").map((check: { name: string }) => check.name), ["Backups", "Brain inbox", "Train times", "Expiry list", "Watchers"]);
});

test("with BACKUP_EXPECTED on and no backup ever, the doctor, GET /system/backup, the wall's backup and its health page say so; off, they're as before", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([]));
  const read = async (on: boolean) => {
    const app = await buildRealApp({ logger: false, config: on ? { ...config, backupExpected: { staleDays: 2 } } : config, doctor: { inbox: async () => 0, trains: async () => ({}) }, wallSources: { backup: async () => ({ lastRun: null, lastSuccess: null }) } });
    const doctor = (await app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader })).json();
    const backup = (await app.inject({ method: "GET", url: "/system/backup", headers: goodHeader })).json();
    const picture = (await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json();
    const health = (await app.inject({ method: "GET", url: "/wall/pages/health", cookies: { wall_token: wallToken } })).json().details;
    return { check: doctor.checks.find((check: { name: string }) => check.name === "Backups"), backup, item: picture.items.find((item: { key: string }) => item.key === "backup"), card: health.cards.find((card: { id: string }) => card.id === "backups") };
  };
  const on = await read(true);
  assert.deepEqual([on.check.state, on.check.detail], ["warn", "No backup has run yet, and backups are expected."]);
  assert.match(on.check.next, /^systemctl list-timers home-hub-backup\.timer /);
  assert.deepEqual(on.backup.expected, { staleDays: 2, missing: true });
  assert.deepEqual([on.item.colour, on.item.note], ["yellow", "none yet"]);
  assert.deepEqual([on.card.state, on.card.value], ["warn", "Needs a look"]);
  const off = await read(false);
  assert.deepEqual([off.check.state, off.check.detail], ["off", "Off on purpose: BACKUP_EXPECTED is off, and no backup has run yet."]);
  assert.ok(!("expected" in off.backup));
  assert.deepEqual([off.item.colour, off.item.note], ["grey", "not run yet"]);
  assert.deepEqual([off.card.state, off.card.value], ["off", "None yet"]);
});

test("the server doctor shows the heartbeat's and the alerts' latest outcomes from the tries it was handed", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([]));
  const tries = { heartbeat: createTries(), alerts: createTries() };
  tries.heartbeat.failed(new Date("2026-11-26T11:00:00Z"));
  const app = await buildRealApp({ logger: false, config, tries, doctor: { inbox: async () => 0, trains: async () => ({}) } });
  const report = (await app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader })).json();
  const byName = Object.fromEntries(report.checks.map((check: { name: string; state: string; detail: string }) => [check.name, check]));
  assert.deepEqual([byName.Heartbeat.state, byName.Heartbeat.detail, byName["Phone alerts"].detail], ["problem", "The last ping to Healthchecks.io, 26 Nov at 11:00, failed.", "No alert check has finished since the API started."]);
});

function quietWatchers() {
  return createWatchers({
    sources: { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } },
    send: async () => undefined,
    makeId: () => "0123abcd",
  });
}

test("watchers are a route of the hub's, given only the watchers it was handed and only with the switch on", async () => {
  const watching = quietWatchers();
  const on = await buildRealApp({ logger: false, config, watchers: watching });
  const added = await on.inject({ method: "POST", url: "/watchers", headers: goodHeader, payload: { kind: "disk-free-below", percent: 10 } });
  assert.deepEqual([added.statusCode, added.json().id], [200, "0123abcd"]);
  const listed = await on.inject({ method: "GET", url: "/watchers", headers: goodHeader });
  assert.deepEqual(listed.json().watchers.map((watcher: { what: string }) => watcher.what), ["free disk space to fall below 10%"]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, watchers: false } }, watchers: watching });
  for (const [method, url] of [["GET", "/watchers"], ["POST", "/watchers"], ["DELETE", "/watchers/0123abcd"]] as const) {
    const refused = await off.inject({ method, url, headers: goodHeader, ...(method === "POST" ? { payload: { kind: "disk-free-below", percent: 20 } } : {}) });
    assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Watchers are switched off: they need NTFY_TOPIC in api/.env" }], `${method} ${url}`);
  }
  assert.equal(watching.list().length, 1);
});

test("the server doctor's Watchers check reads the watchers the hub was handed, and is off without them or with the switch off", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([]));
  const watching = quietWatchers();
  watching.add({ watch: { kind: "service-answering", service: "jellyfin" }, hours: 24 }, new Date());
  const watchersCheck = async (app: Awaited<ReturnType<typeof buildRealApp>>) => (await app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader })).json().checks.find((check: { name: string }) => check.name === "Watchers");
  const doctor = { inbox: async () => 0, trains: async () => ({}) };
  assert.deepEqual(await watchersCheck(await buildRealApp({ logger: false, config, watchers: watching, doctor })), { name: "Watchers", state: "ok", detail: "Watching for 1 thing.", next: null });
  assert.equal((await watchersCheck(await buildRealApp({ logger: false, config, doctor }))).state, "off");
  assert.equal((await watchersCheck(await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, watchers: false } }, watchers: watching, doctor }))).state, "off");
});

test("catch-up is a route of the hub's, asking GitHub for the listed repos with the token and reusing the doctor's and the modules' reads", async () => {
  const asked: string[] = [];
  mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    asked.push(`${url} ${new Headers(init?.headers).get("authorization") ?? "-"} ${init?.redirect ?? "-"}`);
    if (url.startsWith("https://api.github.com/")) return Response.json([{ sha: "1".repeat(40), commit: { message: "Add the thing", committer: { date: "2026-11-26T09:00:00Z" } } }]);
    if (url.startsWith("http://qbittorrent")) return Response.json([]);
    if (url.startsWith("http://jellyfin")) return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 });
    return new Response(null, { status: 503 });
  });
  const token = "github_pat_test_0123456789abcdefghij";
  const { checker } = fakeExpiryChecker();
  const watching = quietWatchers();
  watching.add({ watch: { kind: "service-answering", service: "jellyfin" }, hours: 24 }, new Date());
  const app = await buildRealApp({ logger: false, config: { ...config, catchUp: { repos: ["alpha/one"], token } }, expiryChecker: checker, watchers: watching, doctor: { inbox: async () => 2 } });
  const response = await app.inject({ method: "GET", url: "/catch-up?days=3", headers: goodHeader });
  assert.equal(response.statusCode, 200);
  const report = response.json();
  assert.equal(report.days, 3);
  assert.deepEqual(report.repos.map((repo: { repo: string; count: number }) => [repo.repo, repo.count]), [["alpha/one", 1]]);
  assert.deepEqual([report.waiting.inbox, report.waiting.watchers], [{ notes: 2 }, { watching: ["Jellyfin to answer"] }]);
  assert.ok(Array.isArray(report.waiting.expiring.items));
  assert.equal(report.server.state, "problem", "the doctor's line is there, with the board refusing");
  assert.match(report.server.summary, /Train times/);
  const github = asked.filter((line) => line.startsWith("https://api.github.com/"));
  assert.equal(github.length, 1);
  assert.match(github[0], /^https:\/\/api\.github\.com\/repos\/alpha\/one\/commits\?since=\S+&per_page=30 Bearer github_pat_test_0123456789abcdefghij error$/);
  assert.ok(asked.some((line) => line.startsWith("http://qbittorrent")), "the doctor asks qBittorrent as it always does");
  for (const secret of [token, "test-qbit-key", "test-jellyfin-key", "test-rail-key", "test-topic", "hc-ping"]) assert.equal(response.body.includes(secret), false, secret);
});

test("the doctor and catch-up asked together, as the phone page does, ask qBittorrent, Jellyfin and the departure board once between them", async () => {
  const asked: string[] = [];
  mock.method(globalThis, "fetch", async (url: string) => {
    asked.push(url);
    if (url.startsWith("http://qbittorrent")) return Response.json([]);
    if (url.startsWith("http://jellyfin")) return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 });
    return new Response(null, { status: 503 });
  });
  const app = await buildRealApp({ logger: false, config, doctor: { inbox: async () => 0 } });
  const count = (start: string) => asked.filter((url) => url.startsWith(start)).length;
  const [doctor, catchUp] = await Promise.all([app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader }), app.inject({ method: "GET", url: "/catch-up", headers: goodHeader })]);
  assert.deepEqual([doctor.statusCode, catchUp.statusCode], [200, 200]);
  assert.deepEqual([count("http://qbittorrent"), count("http://jellyfin"), count("https://api1.raildata.org.uk/test-board")], [1, 1, 1]);
  assert.equal(catchUp.json().server.summary, doctor.json().summary);
  const again = await app.inject({ method: "GET", url: "/system/doctor", headers: goodHeader });
  assert.equal(again.statusCode, 200);
  assert.deepEqual([count("http://qbittorrent"), count("http://jellyfin"), count("https://api1.raildata.org.uk/test-board")], [1, 1, 2], "a second look within 10 seconds reuses what answered, and asks the board again because it refused");
});

test("catch-up is a 404 when the hub has none, its expiries and watchers say the setting they wait for even when handed what they'd read, and it always counts the brain's inbox", async () => {
  mock.method(globalThis, "fetch", async () => Response.json([]));
  const { checker } = fakeExpiryChecker();
  const watching = quietWatchers();
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, catchUp: false } }, watchers: watching });
  const refused = await off.inject({ method: "GET", url: "/catch-up", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Catch-up is switched off" }]);
  const partsOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, memoryInbox: false, expiryAlerts: false, watchers: false } }, expiryChecker: checker, watchers: watching, doctor: { inbox: async () => 2 } });
  const report = (await partsOff.inject({ method: "GET", url: "/catch-up", headers: goodHeader })).json();
  assert.deepEqual([report.waiting.inbox, report.waiting.expiring, report.waiting.watchers], [{ notes: 2 }, { off: "NTFY_TOPIC" }, { off: "NTFY_TOPIC" }]);
  assert.deepEqual([report.repos, report.commitsAskedAt], [[], null]);
});

test("catch-up gives the doctor's line even when a service it asks doesn't answer, because the doctor's checks wait less than catch-up waits for it", async () => {
  mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    if (url.startsWith("http://qbittorrent")) return new Promise((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    if (url.startsWith("http://jellyfin")) return Response.json({ MovieCount: 1, SeriesCount: 2, EpisodeCount: 3 });
    return new Response(null, { status: 503 });
  });
  const app = await buildRealApp({ logger: false, config, doctor: { inbox: async () => 0 } });
  const report = (await app.inject({ method: "GET", url: "/catch-up", headers: goodHeader })).json();
  assert.equal(report.server.state, "problem");
  assert.match(report.server.summary, /qBittorrent/);
});

test("modes are a route of the hub's, behind the token, given only the modes it was handed and only with the switch on", async () => {
  const handed = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await handed.load(new Date("2026-11-27T12:00:00.000Z"));
  const app = await buildRealApp({ logger: false, config, modes: handed });
  assert.equal((await app.inject({ method: "GET", url: "/mode" })).statusCode, 401);
  const reply = await app.inject({ method: "GET", url: "/mode", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json().mode], [200, "normal"]);
  const posted = await app.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "gaming", by: "phone" } });
  assert.equal(posted.json().mode, "gaming");
  assert.equal(handed.view().mode, "gaming");
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, modes: false } }, modes: handed });
  assert.deepEqual((await off.inject({ method: "GET", url: "/mode", headers: goodHeader })).json(), { error: "Modes are switched off" });
  const none = await buildRealApp({ logger: false, config });
  assert.equal((await none.inject({ method: "GET", url: "/mode", headers: goodHeader })).statusCode, 404);
});

test("the morning is a route of the hub's, behind the token, given only the morning it was handed and only with the switch on, and the wall's picture says its phase", async () => {
  const handed = createMorning({ settings: config.morning, store: { load: async () => "missing", save: async () => {} } });
  const app = await buildRealApp({ logger: false, config, morning: handed });
  assert.equal((await app.inject({ method: "GET", url: "/morning" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/morning", headers: { authorization: `Bearer ${config.wall.token}` } })).statusCode, 401, "the wall's token can't read it");
  assert.equal((await app.inject({ method: "POST", url: "/morning/up", headers: { authorization: `Bearer ${config.wall.token}` }, payload: { by: "phone" } })).statusCode, 401, "or say I'm up");
  const reply = await app.inject({ method: "GET", url: "/morning", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json().at], [200, "06:45"]);
  const picture = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).json();
  assert.deepEqual(Object.keys(picture.morning ?? {}), ["phase", "at", "snoozedUntil"]);
  assert.equal(picture.morning.at, "06:45");
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, morning: false } }, morning: handed });
  assert.deepEqual((await off.inject({ method: "GET", url: "/morning", headers: goodHeader })).json(), { error: "The morning is switched off" });
  assert.equal((await off.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).json().morning, null);
  const none = await buildRealApp({ logger: false, config });
  assert.equal((await none.inject({ method: "GET", url: "/morning", headers: goodHeader })).statusCode, 404);
});

test("reminders are a route of the hub's, behind the token, given only the reminders it was handed and only with the switch on", async () => {
  const handed = createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
  await handed.load(new Date());
  const app = await buildRealApp({ logger: false, config, reminders: handed });
  assert.equal((await app.inject({ method: "GET", url: "/reminders" })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/reminders/due" })).statusCode, 401);
  const posted = await app.inject({ method: "POST", url: "/reminders", headers: goodHeader, payload: { text: "Stretch", at: new Date(Date.now() + 60_000).toISOString() } });
  assert.equal(posted.statusCode, 200);
  assert.equal(handed.list().length, 1);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, reminders: false } }, reminders: handed });
  assert.deepEqual((await off.inject({ method: "GET", url: "/reminders", headers: goodHeader })).json(), { error: "Reminders are switched off: they need NTFY_TOPIC in api/.env" });
  const none = await buildRealApp({ logger: false, config });
  assert.equal((await none.inject({ method: "GET", url: "/reminders/due", headers: goodHeader })).statusCode, 404);
});

test("next-office-day reminders need OFFICE_DAYS and when-I'm-home ones need WHO_HOME, with the hub handing the reminders both", async () => {
  const { createOfficeDays } = await import("./modules/office/days.js");
  const handed = createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
  await handed.load(new Date());
  const none = await buildRealApp({ logger: false, config, reminders: handed });
  for (const kind of ["office", "home"]) assert.equal((await none.inject({ method: "POST", url: "/reminders", headers: goodHeader, payload: { text: "Charger", kind } })).statusCode, 409, kind);
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: { load: async () => "missing", save: async () => {} } });
  const whoHome = { arrivals: () => 0, departures: () => 0, settled: async () => {} };
  const on = { ...config, officeDays: { days: ["tue"] }, whoHome: { on: true as const, phones: ["phone"] }, network: { ...config.network, adguard: true } };
  const app = await buildRealApp({ logger: false, config: on, reminders: handed, office, whoHome });
  for (const kind of ["office", "home"]) assert.equal((await app.inject({ method: "POST", url: "/reminders", headers: goodHeader, payload: { text: "Charger", kind } })).json().kind, kind);
  assert.equal(handed.list().length, 2);
});

test("chores are a route of the hub's, behind the token, given only the chores it was handed and only with the switch on", async () => {
  const handed = createChores({ dir: "/no-such-folder" });
  const app = await buildRealApp({ logger: false, config, chores: handed });
  assert.equal((await app.inject({ method: "POST", url: "/chores/rebuild-api" })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/chores/0123456789abcdef", headers: goodHeader })).json(), { error: "No chore with that id" });
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, chores: false } }, chores: handed });
  assert.deepEqual((await off.inject({ method: "POST", url: "/chores/rebuild-api", headers: goodHeader })).json(), { error: "Chores are switched off" });
  const none = await buildRealApp({ logger: false, config });
  assert.equal((await none.inject({ method: "POST", url: "/chores/rebuild-api", headers: goodHeader })).statusCode, 404);
});

test("sessions are a route of the hub's, behind the token, given only the sessions it was handed and only with the switch on", async () => {
  const handed = createSessions();
  const app = await buildRealApp({ logger: false, config, sessions: handed });
  assert.equal((await app.inject({ method: "POST", url: "/sessions/docker/state", payload: { state: "waiting" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/sessions/docker/state", headers: goodHeader, payload: { state: "waiting" } })).statusCode, 200);
  assert.deepEqual(handed.list().map((one) => one.state), ["waiting"]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, sessions: false } }, sessions: handed });
  assert.deepEqual((await off.inject({ method: "GET", url: "/sessions", headers: goodHeader })).json(), { error: "Sessions are switched off" });
  const none = await buildRealApp({ logger: false, config });
  assert.equal((await none.inject({ method: "GET", url: "/sessions/changes", headers: goodHeader })).statusCode, 404);
});

test("the chores route takes session jobs only while sessions are on", async () => {
  const withSessions = await buildRealApp({ logger: false, config, chores: createChores({ dir: "/no-such-folder" }) });
  const reply = await withSessions.inject({ method: "POST", url: "/chores/session-start-docker", headers: goodHeader });
  assert.notEqual(reply.statusCode, 400);
  const without = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, sessions: false } }, chores: createChores({ dir: "/no-such-folder" }) });
  assert.equal((await without.inject({ method: "POST", url: "/chores/session-start-docker", headers: goodHeader })).statusCode, 400);
});

test("talking to Jarvis from the phone is behind the hub's token like every other route, and a 404 with TALK off", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "GET", url: "/talk/status" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/talk", headers: { "content-type": "application/octet-stream" }, payload: Buffer.alloc(32_000) })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/talk/status", cookies: goodCookie })).json(), { jarvis: false });
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, talk: false } } });
  const refused = await off.inject({ method: "GET", url: "/talk/status", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Talking to Jarvis from the phone is switched off" }]);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().talk, false);
});

test("Spotify's routes are the hub's, behind its token like every other, and a 404 with SPOTIFY off", async () => {
  const fetched = mock.method(globalThis, "fetch", async () => new Response(null, { status: 599 }));
  const status = { signedIn: false, scopes: null, signedInAt: null, refreshedAt: null, signingIn: false, problem: null };
  const auth = { status: async () => status } as unknown as SpotifyParts["auth"];
  const app = await buildRealApp({ logger: false, config, spotify: { auth, client: {} as SpotifyParts["client"] } });
  assert.equal((await app.inject({ method: "GET", url: "/spotify/status" })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/spotify/callback", payload: { state: "abc", code: "def" } })).statusCode, 401);
  const asked = await app.inject({ method: "GET", url: "/spotify/status", cookies: goodCookie });
  assert.deepEqual([asked.statusCode, asked.json()], [200, status]);
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, spotify: false } } });
  const refused = await off.inject({ method: "GET", url: "/spotify/status", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "Spotify is switched off" }]);
  const features = await off.inject({ method: "GET", url: "/system/features", headers: goodHeader });
  assert.equal(features.json().spotify, false);
  assert.equal(fetched.mock.callCount(), 0);
});

const wallToken = config.wall.token;

test("the hub's own mode keeps the wall's private pages shut in guest mode, and only with modes on", async () => {
  const handed = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await handed.load(new Date("2026-11-27T12:00:00.000Z"));
  const privateConfig = { ...config, wall: { ...config.wall, privatePages: ["deals"] } };
  const app = await buildRealApp({ logger: false, config: privateConfig, modes: handed });
  const open = () => app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "deals", by: "words" } });
  assert.equal((await open()).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.equal((await open()).statusCode, 403);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis", headers: { authorization: `Bearer ${wallToken}` } })).json().privateNow, ["deals"]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "server", by: "words" } })).statusCode, 200, "a page that isn't private still opens");
  const modesOff = await buildRealApp({ logger: false, config: { ...privateConfig, features: { ...privateConfig.features, modes: false } }, modes: handed });
  assert.equal((await modesOff.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "deals", by: "words" } })).statusCode, 200, "with modes off the hub has no guest mode to go by");
});

test("the wall's token reads Jarvis's state for the wall and nothing else", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: wallToken } })).statusCode, 200);
  for (const [method, url] of [["GET", "/health"], ["GET", "/system/features"], ["GET", "/mode"], ["POST", "/mode"], ["POST", "/wall/jarvis"], ["GET", "/talk/status"], ["POST", "/phone/find"], ["GET", "/wall/jarvis/"], ["HEAD", "/wall/jarvis"], ["GET", "/wall/pages"], ["POST", "/wall/page"], ["POST", "/wall/page/back"]] as const) {
    assert.equal((await app.inject({ method, url, cookies: { wall_token: wallToken }, payload: method === "POST" ? {} : undefined })).statusCode, 401, `${method} ${url} with the cookie`);
    assert.equal((await app.inject({ method, url, headers: { authorization: `Bearer ${wallToken}` }, payload: method === "POST" ? {} : undefined })).statusCode, 401, `${method} ${url} with the header`);
  }
});

test("the wall's token in the hub's own cookie lets nothing in", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { hub_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_token: wallToken } })).statusCode, 401);
});

test("the hub's token in the wall's cookie is not the wall's token, so it opens nothing", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: "test-token" } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { wall_token: "test-token" } })).statusCode, 401);
});

test("a wrong header isn't rescued by the wall's cookie", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: { authorization: "Bearer wrong" }, cookies: { wall_token: wallToken } })).statusCode, 401);
});

test("only Jarvis, with the hub's token, can report his state", async () => {
  const app = await buildRealApp({ logger: false, config });
  const report = { activity: "thinking", muted: false, heard: null, said: null };
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", payload: report })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", payload: report, cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis", payload: report, headers: goodHeader })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: wallToken } })).json().activity, "thinking");
});

test("pairing needs no token to start or to look, the phone's hub token to confirm, and gives a cookie that reads the wall", async () => {
  const app = await buildRealApp({ logger: false, config });
  const started = await app.inject({ method: "POST", url: "/wall/pair", payload: {} });
  assert.equal(started.statusCode, 200);
  const pairing = started.cookies.find((one) => one.name === "wall_pair")?.value ?? "";
  const { code } = started.json() as { code: string };
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code } })).statusCode, 401, "no token can't confirm");
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code }, cookies: { wall_token: wallToken } })).statusCode, 401, "the wall's own token can't confirm");
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code }, headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code }, headers: goodHeader })).statusCode, 200);
  const paired = await app.inject({ method: "GET", url: "/wall/pair", cookies: { wall_pair: pairing } });
  const given = paired.cookies.find((one) => one.name === "wall_token");
  assert.equal(given?.value, wallToken);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: given?.value ?? "" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { wall_token: given?.value ?? "" } })).statusCode, 401, "and nothing else");
});

test("with LOGIN_GUARD on, a screen can't pair over plain http", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, login: { guard: true } } });
  const plain = await app.inject({ method: "POST", url: "/wall/pair", headers: { "x-forwarded-proto": "http" }, payload: {} });
  assert.equal(plain.statusCode, 403);
  assert.equal(plain.cookies.length, 0);
  assert.equal((await app.inject({ method: "POST", url: "/wall/pair", headers: { "x-forwarded-proto": "https" }, payload: {} })).statusCode, 200);
});

test("the wall's old token login is gone, and needs a token like any unknown route", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "POST", url: "/wall/login", payload: { token: wallToken } })).statusCode, 401);
});

test("with WALL off, the wall's token opens nothing, pairing is a 404, and the hub's token gets a 404 that says so", async () => {
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, wall: false } } });
  assert.equal((await off.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await off.inject({ method: "POST", url: "/wall/pair", payload: {} })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/pair/confirm", payload: { code: "123456" }, headers: goodHeader })).statusCode, 404);
  const refused = await off.inject({ method: "GET", url: "/wall/jarvis", headers: goodHeader });
  assert.deepEqual([refused.statusCode, refused.json()], [404, { error: "The wall is switched off" }]);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().wall, false);
});

test("with no wall token set, an empty one opens nothing", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { token: "", speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false } } });
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: { authorization: "Bearer " } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: "" } })).statusCode, 401);
});

for (const [method, url] of protectedRoutes) {
  test(`${method} ${url} is refused with the wall's token, in the cookie or the header, and calls nothing else`, async () => {
    const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));
    const app = await buildApp({ logger: false });
    assert.equal((await app.inject({ method, url, cookies: { wall_token: wallToken } })).statusCode, 401);
    assert.equal((await app.inject({ method, url, headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401);
    assert.equal(fetchMock.mock.callCount(), 0);
  });
}

test("the wall's logout needs no token, since all it does is clear the screen's own cookie", async () => {
  const app = await buildRealApp({ logger: false, config });
  const response = await app.inject({ method: "POST", url: "/wall/logout" });
  assert.equal(response.statusCode, 200);
  assert.equal(response.cookies.find((one) => one.name === "wall_token")?.value, "");
});

test("the wall's token reads the train page's details, made from the same kept board as the picture, but never the page list", async () => {
  let asked = 0;
  const board = { from: "Northgate", to: "Midtown", buses: 0, messages: [], departures: [{ due: "07:14", expected: "On time", platform: "2", cancelled: false, reason: null, destination: "Midtown" }] };
  const app = await buildRealApp({ logger: false, config, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: async () => (asked++, board), playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const read = await app.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: wallToken } });
  assert.equal(read.statusCode, 200);
  assert.deepEqual(read.json().details.rows.map((row: { leaves: string; platform: string }) => [row.leaves, row.platform]), [["07:14", "2"]]);
  assert.equal(asked, 1);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages", cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/train" })).statusCode, 401);
  const noTrains = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trains: false } } });
  assert.equal((await noTrains.inject({ method: "GET", url: "/wall/pages/train", cookies: { wall_token: wallToken } })).statusCode, 404, "with train times off, the page has nothing more than its card");
});

test("the wall's token reads the server map, its states from the same kept server check as the picture", async () => {
  let asked = 0;
  const report = { state: "warn" as const, summary: "1 thing to look at: qBittorrent.", checkedAt: "", checks: [{ name: "qBittorrent", state: "warn" as const, detail: "Slow.", next: null }, { name: "Memory", state: "ok" as const, detail: "2.1 of 6.6 GB available.", next: null }] };
  const app = await buildRealApp({ logger: false, config, wallSources: { doctor: async () => (asked++, report), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const read = await app.inject({ method: "GET", url: "/wall/pages/server", cookies: { wall_token: wallToken } });
  assert.equal(read.statusCode, 200);
  const details = read.json().details;
  assert.equal(details.kind, "server");
  assert.equal(details.nodes.find((node: { id: string }) => node.id === "qbittorrent").state, "warn");
  assert.deepEqual(details.chips.map((chip: { text: string }) => chip.text), ["1 thing to look at: qBittorrent.", "Memory: 2.1 of 6.6 GB available."]);
  assert.equal(asked, 1);
  const failing = await buildRealApp({ logger: false, config, wallSources: { doctor: async () => Promise.reject(new Error("down")), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const failed = (await failing.inject({ method: "GET", url: "/wall/pages/server", cookies: { wall_token: wallToken } })).json();
  assert.deepEqual([failed.details.chips[0].text, failed.details.nodes.find((node: { id: string }) => node.id === "qbittorrent").state], ["Couldn't run the server check just now", "unchecked"], "a check that fails still gives the map, saying so");
});

test("the wall's token reads the switches page, with what Jarvis last told the hub through his token, but can't tell it his switches itself", async () => {
  const app = await buildRealApp({ logger: false, config });
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: { authorization: `Bearer ${wallToken}` }, payload: { switches: { JARVIS_WALL: "on" } } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: goodHeader, payload: { switches: { JARVIS_WALL: "on", JARVIS_VOICE: "piper" } } })).statusCode, 200);
  const read = await app.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } });
  assert.equal(read.statusCode, 200);
  const details = read.json().details;
  assert.equal(details.kind, "switches");
  assert.deepEqual(details.groups.map((group: { id: string }) => group.id), ["hub", "hand", "jarvis"]);
  assert.equal(details.groups[0].rows.length, Object.keys(switchKeys).length);
  assert.equal(details.flipping, config.features.chores && config.features.switches ? "on" : config.features.chores ? "off" : "chores-off");
  assert.deepEqual(details.groups[1].rows.map((row: { key: string; on: boolean }) => [row.key, row.on]), [["DEALS_AI", config.deals.ai], ["LOGIN_GUARD", config.login.guard], ["LOGIN_SESSIONS", false]]);
  assert.deepEqual(details.groups[2].rows.map((row: { key: string; value: string }) => [row.key, row.value]), [["JARVIS_WALL", "on"], ["JARVIS_VOICE", "piper"]]);
  const guarded = await buildRealApp({ logger: false, config: { ...config, login: { guard: true, sessions: true } } });
  const guardedRows = (await guarded.inject({ method: "GET", url: "/wall/pages/switches", headers: { authorization: `Bearer ${wallToken}` } })).json().details.groups[1].rows;
  assert.deepEqual(guardedRows.map((row: { key: string; on: boolean }) => [row.key, row.on]), [["DEALS_AI", false], ["LOGIN_GUARD", true], ["LOGIN_SESSIONS", true]], "each by-hand switch comes from its own setting");
  const offSwitches = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, switches: false } } });
  const offDetails = (await offSwitches.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(offDetails.flipping, "off");
  assert.equal(offDetails.groups[0].rows.find((row: { key: string }) => row.key === "SWITCHES").on, false);
  assert.deepEqual(offDetails.groups[2].rows, [], "a new start knows nothing Jarvis said before");
});

test("with the settings list on, the wall's token reads every switch by category on the switches page, never a value, and never in guest mode", async () => {
  const read = async (app: Awaited<ReturnType<typeof buildRealApp>>) => (await app.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } })).json().details;
  const before = await read(await buildRealApp({ logger: false, config }));
  assert.deepEqual(Object.keys(before), ["kind", "flipping", "groups", "jarvisAgeMs"], "with no list handed to it the page is the one it always was");
  const handed = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await handed.load(new Date("2026-11-27T12:00:00.000Z"));
  const seen = { REMINDERS_LATER: { value: "on", given: true }, MORNING: { value: "off", given: true }, FORECAST_SOURCE: { value: "plantedvalue", given: true } };
  const listed = { ...config, settings: { on: true as const, seen, flip: false } };
  const app = await buildRealApp({ logger: false, config: listed, modes: handed });
  const reply = await app.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } });
  const { categories, ...rest } = reply.json().details;
  assert.equal(JSON.stringify(rest), JSON.stringify(before), "the rest of the page is byte for byte the same");
  assert.equal(categories.length, 16);
  assert.equal("phone" in reply.json().details, false, "with SETTINGS_FLIP off the wall isn't told about the phone's Apply");
  const flipping = { ...config, features: { ...config.features, chores: true, switches: true } };
  const told = async (flip: boolean) => read(await buildRealApp({ logger: false, config: { ...flipping, settings: { on: true as const, seen, flip } } }));
  assert.deepEqual([(await told(true)).phone, "phone" in (await told(false)), (await told(false)).flipping], [true, false, "on"], "with SETTINGS_FLIP on and switch flipping on, the wall says the phone can change them");
  assert.deepEqual(categories[0].rows.slice(0, 2), [{ key: "MORNING", name: "the wake-up in the morning", on: false }, { key: "REMINDERS_LATER", name: "things for Jarvis to do later", on: true }]);
  assert.deepEqual(Object.keys(categories[0]), ["id", "name", "rows"]);
  assert.equal(reply.body.includes("plantedvalue"), false, "a setting's value never goes to the wall");
  assert.equal(categories.flatMap((category: { rows: { key: string; on: boolean }[] }) => category.rows).find((row: { key: string }) => row.key === "FORECAST_SOURCE").on, true);
  for (const asWall of [{ cookies: { wall_token: wallToken } }, { headers: { authorization: `Bearer ${wallToken}` } }]) assert.equal((await app.inject({ method: "GET", url: "/settings", ...asWall })).statusCode, 401, "the settings list itself still refuses the wall's token");
  assert.equal((await app.inject({ method: "GET", url: "/settings", headers: goodHeader })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.equal(JSON.stringify(await read(app)), JSON.stringify(before), "a guest sees the page as it was, as GET /settings is refused in guest mode");
  assert.equal("categories" in (await app.inject({ method: "GET", url: "/wall/pages/switches", headers: goodHeader })).json().details, false, "whoever asks in guest mode, the hub's own token too");
  const hiding = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await hiding.load(new Date("2026-11-27T12:00:00.000Z"));
  const hidden = await buildRealApp({ logger: false, config: { ...listed, wall: { ...config.wall, privatePages: ["switches"] } }, modes: hiding });
  assert.equal((await hidden.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } })).json().details.categories.length, 16);
  await hidden.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "guest", by: "phone" } });
  assert.equal((await hidden.inject({ method: "GET", url: "/wall/pages/switches", cookies: { wall_token: wallToken } })).statusCode, 403, "and on WALL_PRIVATE_PAGES it's still hidden from guests altogether");
});

test("the wall's token reads the map of maps, with the pages that have a full page, and none of the private ones in guest mode", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, modes: true }, wall: { ...config.wall, privatePages: ["brain"] } }, modes });
  const read = async () => (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  const normal = await read();
  assert.equal(normal.kind, "pages");
  assert.deepEqual(normal.pages.find((page: { id: string }) => page.id === "switches"), { id: "switches", title: "The switches", say: "show me the switches", full: true, private: false });
  assert.equal(normal.pages.find((page: { id: string }) => page.id === "deals").full, false);
  assert.equal(normal.pages.find((page: { id: string }) => page.id === "brain").private, true);
  mode = "guest";
  const guest = await read();
  assert.deepEqual([guest.guest, guest.hidden, guest.pages.some((page: { id: string }) => page.id === "brain")], [true, 1, false]);
  const trainsOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trains: false } } });
  const offMap = (await trainsOff.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(offMap.pages.find((page: { id: string }) => page.id === "train").full, false, "a page whose source is switched off is only a card");
  const trainsOn = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, trains: true } } });
  const onMap = (await trainsOn.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(onMap.pages.find((page: { id: string }) => page.id === "train").full, true);
  const modesOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, modes: false }, wall: { ...config.wall, privatePages: ["brain"] } }, modes });
  const offMode = (await modesOff.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([offMode.guest, offMode.hidden, offMode.pages.some((page: { id: string }) => page.id === "brain")], [false, 0, true], "with modes off there's no guest mode, even if the modes part says guest");
});

test("the wall's token reads the phone page, how finding the phone rings and nothing rung yet, and nothing with finding the phone off", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, findPhone: true }, phone: { ring: "repeat", seconds: 45 } } });
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/phone", cookies: { wall_token: wallToken } })).json().details, { kind: "phone", ring: "repeat", limit: 45, ringing: null, last: null });
  const off = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, findPhone: false } } });
  assert.equal((await off.inject({ method: "GET", url: "/wall/pages/phone", cookies: { wall_token: wallToken } })).statusCode, 404);
  const map = (await off.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "phone").full, false);
});

test("the wall's token reads what happened today from the events feed, at the wall's own reach, and nothing with the feed off", async () => {
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 } });
  await feed.load();
  feed.post("hub.started");
  feed.post("mode.switched", { to: "work", from: "normal", by: "voice" });
  feed.post("session.waiting", { name: "docs" });
  feed.post("phone.rang");
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, modes: true, events: true } }, modes, events: feed });
  const read = async () => (await app.inject({ method: "GET", url: "/wall/pages/today", cookies: { wall_token: wallToken } })).json().details;
  const home = await read();
  assert.equal(home.kind, "today");
  assert.deepEqual([home.reach, home.events.map((one: { kind: string }) => one.kind)], ["home", ["hub.started", "mode.switched", "phone.rang"]], "a session waiting is only ever Phil's");
  assert.equal(home.events[1].title, "Mode: Work, by voice");
  mode = "guest";
  const guest = await read();
  assert.deepEqual([guest.reach, guest.events.map((one: { kind: string }) => one.kind)], ["room", ["mode.switched", "phone.rang"]], "guests see only what anyone in the room may");
  const modesOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, modes: false, events: true } }, modes, events: feed });
  const offMode = (await modesOff.inject({ method: "GET", url: "/wall/pages/today", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(offMode.reach, "room", "with modes off the hub can't tell guests are there, so the wall gets the room's reach");
  const feedOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, events: false } }, events: feed });
  assert.equal((await feedOff.inject({ method: "GET", url: "/wall/pages/today", cookies: { wall_token: wallToken } })).statusCode, 404);
  const map = (await feedOff.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "today").full, false, "with the feed off it's only a card");
});

test("the wall's token reads how far we've come, with the records' dates and the repos catch-up reads", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, catchUp: true, chores: false }, catchUp: { ...config.catchUp, repos: ["alpha/one", "alpha/two"] } }, decisions: async () => [{ file: "0006-jarvis-uses-the-engines-own-ripgrep", number: "0006", date: "2026-11-16", title: "Jarvis uses the engine's own ripgrep" }, { file: "0099-later", number: "0099", date: "2026-11-29", title: "Later" }] });
  const details = (await app.inject({ method: "GET", url: "/wall/pages/timeline", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([details.kind, details.records, details.repos, details.tests, details.now], ["timeline", 2, 2, null, { number: "0099", title: "Later", date: "2026-11-29" }]);
  assert.equal(details.steps.find((step: { title: string }) => step.title === "Jarvis").date, "2026-11-16");
  const unread = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, catchUp: false } }, decisions: async () => Promise.reject(new Error("no folder")) });
  const unreadDetails = (await unread.inject({ method: "GET", url: "/wall/pages/timeline", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([unreadDetails.records, unreadDetails.repos], [null, null], "no folder, and catch-up off means no repo count");
});

test("the brain page shows the summary Jarvis last gave through his token, which the wall's own token can't give", async () => {
  const app = await buildRealApp({ logger: false, config });
  const brain = { builtAt: "2026-11-28T11:59:00.000Z", notes: [{ path: "me/about.md", title: "About me", about: null, reviewed: null, changedAt: "2026-11-27T10:00:00.000Z" }], links: [], inbox: [{ title: "A note", day: "2026-11-28" }], skipped: 0 };
  const closed = await app.inject({ method: "GET", url: "/wall/pages/brain", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }], "the brain's titles are only given while its page is up");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "switches", by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/brain", cookies: { wall_token: wallToken } })).statusCode, 404, "another page being up doesn't open the brain's");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "brain", by: "words" } })).statusCode, 200);
  const before = (await app.inject({ method: "GET", url: "/wall/pages/brain", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([before.kind, before.told], ["brain", false]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/brain", headers: { authorization: `Bearer ${wallToken}` }, payload: { brain } })).statusCode, 401);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/brain", headers: goodHeader, payload: { brain: { ...brain, notes: [{ ...brain.notes[0], text: "the note" }] } } })).statusCode, 400);
  const told = await app.inject({ method: "POST", url: "/wall/jarvis/brain", headers: goodHeader, payload: { brain } });
  assert.deepEqual([told.statusCode, told.json()], [200, { notes: 1, inbox: 1 }]);
  const after = (await app.inject({ method: "GET", url: "/wall/pages/brain", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([after.told, after.notes, after.folders[0].name, after.inbox.count], [true, 1, "me", 1]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page/back", headers: goodHeader, payload: { by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/brain", cookies: { wall_token: wallToken } })).statusCode, 404, "closed again, so no titles");
  const big = { ...brain, notes: Array.from({ length: 1000 }, (_, i) => ({ path: `projects/n${i}.md`, title: "x".repeat(80), about: "y".repeat(160), reviewed: "2026-11-01", changedAt: "2026-11-27T10:00:00.000Z" })) };
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/brain", headers: goodHeader, payload: { brain: big } })).statusCode, 200, "a full brain fits the body limit");
});

test("the wall's token reads how Jarvis works, from the switches he last told the hub and the hub's own", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, talk: false } } });
  const before = (await app.inject({ method: "GET", url: "/wall/pages/how", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([before.kind, before.told, before.steps.find((part: { id: string }) => part.id === "mic").state], ["how", false, "untold"]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/jarvis/switches", headers: goodHeader, payload: { switches: { JARVIS_WALL: "on", JARVIS_HUB_TOOLS: "on", JARVIS_EARS: "wake", JARVIS_PHONE: "on", JARVIS_ENGINE: "sdk" } } })).statusCode, 200);
  const after = (await app.inject({ method: "GET", url: "/wall/pages/how", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(after.told, true);
  assert.deepEqual(after.steps.find((part: { id: string }) => part.id === "claude"), { id: "claude", state: "on", value: "sdk", blockedBy: [] });
  assert.deepEqual(after.reach.find((part: { id: string }) => part.id === "phone"), { id: "phone", state: "blocked", value: null, blockedBy: ["TALK"] });
});

test("the wall's token reads the code page, saying what's off, and with chores on the latest run-tests result's counts", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, catchUp: false, chores: false } } });
  const off = (await app.inject({ method: "GET", url: "/wall/pages/code", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([off.kind, off.tests, off.commits], ["code", { none: "chores-off" }, { none: "catch-up-off" }]);
  const run = { id: "0123456789abcdef", state: "done" as const, job: "run-tests", exit: 0, timedOut: false, seconds: 300, startedAt: "2026-11-30T09:00:00Z", endedAt: "2026-11-30T09:05:00Z", limitSeconds: 2400, why: null, output: ["== api", "ℹ tests 1814", "ℹ pass 1814", "ℹ fail 0"] };
  const asked: string[] = [];
  const withChores = await buildRealApp({ logger: false, config: { ...config, catchUp: { ...config.catchUp, repos: [] } }, chores: { request: async () => ({ refused: "no", status: 409 }), result: async () => null, latest: async (job) => (asked.push(job), run) } });
  const on = (await withChores.inject({ method: "GET", url: "/wall/pages/code", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual(on.tests, { at: "2026-11-30T09:05:00Z", ok: true, timedOut: false, suites: [{ id: "api", name: "The API", tests: 1814, pass: 1814, fail: 0 }] });
  assert.deepEqual(on.commits, { none: "no-repos" });
  assert.deepEqual(asked, ["run-tests"]);
  const days: number[] = [];
  const withCommits = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, chores: false } }, catchUp: { read: async () => Promise.reject(new Error("not this")), commits: async (count) => (days.push(count), [{ repo: "alpha/one", count: 1, more: false, latestAt: new Date().toISOString(), days: [{ day: new Date().toISOString().slice(0, 10), commits: [{ sha: "abcdef1", at: new Date().toISOString(), message: "Add the code page" }] }] }]) } });
  const commits = (await withCommits.inject({ method: "GET", url: "/wall/pages/code", cookies: { wall_token: wallToken } })).json().details.commits;
  assert.deepEqual([commits.total, commits.latest[0].what, commits.latest[0].repo, days], [1, "Add the code page", "one", [28]]);
});

test("the wall's token reads the health page, from the same kept server check as the picture and the hub's own readings", async () => {
  let asked = 0;
  const report = { state: "ok" as const, summary: "", checkedAt: "", checks: [{ name: "Jellyfin", state: "ok" as const, detail: "Answering.", next: null }, { name: "Heartbeat", state: "ok" as const, detail: "Pinged.", next: null }] };
  const app = await buildRealApp({ logger: false, config, status: async () => ({ uptimeSeconds: 3600, memoryTotalMB: 8000, memoryAvailableMB: 3000, diskTotalGB: 200, diskAvailableGB: 150 }), wallSources: { doctor: async () => (asked++, report), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const details = (await app.inject({ method: "GET", url: "/wall/pages/health", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(details.kind, "health");
  assert.deepEqual([details.memory, details.disk, details.upSeconds, details.beat], [{ used: 5000, total: 8000 }, { used: 50, total: 200 }, 3600, true]);
  assert.equal(details.groups[1].tiles.find((one: { id: string }) => one.id === "jellyfin").line, "Answering.");
  assert.equal(asked, 1);
  const failing = await buildRealApp({ logger: false, config, status: async () => Promise.reject(new Error("no")), wallSources: { doctor: async () => Promise.reject(new Error("down")), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const failed = (await failing.inject({ method: "GET", url: "/wall/pages/health", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([failed.state, failed.memory], ["unknown", null], "with nothing to read, the page still comes and says so");
});

test("the wall's token reads the security page, which counts wrong tokens, logins and pairing codes, but never a missing token or the right one", async () => {
  const app = await buildRealApp({ logger: false, config, startedAt: new Date(Date.now() - 60_000), bootTime: async () => new Date("2026-11-24T09:12:00.000Z"), wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  const read = async () => (await app.inject({ method: "GET", url: "/wall/pages/security", cookies: { wall_token: wallToken } })).json().details;
  const first = await read();
  assert.equal(first.kind, "security");
  assert.deepEqual([first.quiet, first.wrong], [true, 0]);
  assert.equal(first.cards.find((card: { id: string }) => card.id === "running").rows[1].v, "Tue 24 Nov, 09:12");
  await app.inject({ method: "GET", url: "/health" });
  await app.inject({ method: "GET", url: "/health", headers: goodHeader });
  await app.inject({ method: "GET", url: "/health", headers: { authorization: "Bearer wrong-token" } });
  await app.inject({ method: "GET", url: "/system/features", cookies: { hub_token: "old-token" } });
  await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: "old-wall-token" } });
  await app.inject({ method: "POST", url: "/auth/login", payload: { token: "wrong-token" } });
  await app.inject({ method: "POST", url: "/wall/pair/confirm", headers: goodHeader, payload: { code: "000000" } });
  const after = await read();
  assert.equal(after.wrong, 5, "three wrong tokens on routes, one at login and one pairing code");
  assert.deepEqual(after.cards.find((card: { id: string }) => card.id === "today").rows.slice(0, 2).map((row: { v: string }) => row.v), ["4", "1"]);
  assert.equal(after.knocks, 5);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/security" })).statusCode, 401);
});

test("the wall's token reads the wall's picture, made from the hub's own reads", async () => {
  const app = await buildRealApp({ logger: false, config, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  for (const url of ["/wall", "/wall/"]) {
    const response = await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } });
    assert.equal(response.statusCode, 200, url);
    assert.deepEqual(response.json().items.map((item: { key: string }) => item.key), ["server", "backup", "alerts"]);
    assert.equal(response.json().speaking, "wobble");
    assert.equal(response.json().remote, false);
  }
  const remote = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, remote: true } }, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  assert.equal((await remote.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().remote, true, "WALL_REMOTE reaches the page");
  const resting = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, standby: 20 } }, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
  assert.equal((await resting.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().standby, 20, "WALL_STANDBY reaches the page");
  const inbox = async () => ({ count: 2, days: ["2026-11-28", null] });
  const notesFor = async (memoryInbox: boolean, notes: boolean) => (await (await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, memoryInbox }, wall: { ...config.wall, notes } }, inboxDays: inbox })).inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().notes;
  assert.deepEqual(await notesFor(true, true), { count: 2, days: ["2026-11-28", null] }, "notes waiting reach the page as fireflies");
  assert.equal(await notesFor(true, false), null, "with WALL_NOTES off there are none, and the inbox isn't read for the wall");
  assert.equal(await notesFor(false, true), null, "with MEMORY_INBOX off the hub doesn't read the inbox at all");
  const tune = { kind: "track" as const, name: "Now", by: ["A Band"], album: null, uri: "spotify:track:x", durationMs: 200_000 };
  const musicFor = async (music: boolean) => (await (await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, music } }, wallSources: { playing: async () => ({ active: true, playing: true, item: tune, progressMs: 1_000, device: null, shuffle: null, repeat: null, context: null }), queue: async () => ({ next: [tune] }) } })).inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().music;
  assert.deepEqual(await musicFor(true), { progressMs: 1_000, durationMs: 200_000, device: null, next: [{ title: "Now", by: "A Band" }] }, "WALL_MUSIC brings the song's progress and what's next");
  assert.equal(await musicFor(false), null);
  const bigTimerFor = async (reminders: boolean, bigTimer: boolean) => (await (await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, reminders }, wall: { ...config.wall, ...(bigTimer ? { bigTimer: true as const } : {}) } }, wallSources: { reminders: () => [] } })).inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().bigTimer;
  assert.equal(await bigTimerFor(true, true), true, "WALL_BIG_TIMER reaches the page");
  assert.equal(await bigTimerFor(true, false), undefined, "off, the picture is as before");
  assert.equal(await bigTimerFor(false, true), undefined, "without REMINDERS there are no timers, so the look stays off");
  const surfacesFor = async (surfaces: boolean) => (await (await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, ...(surfaces ? { surfaces: true as const } : {}) } } })).inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().surfaces;
  assert.equal(await surfacesFor(true), true, "WALL_SURFACES reaches the page");
  assert.equal(await surfacesFor(false), undefined, "off, the picture is as before");
  const castFor = async (wall: boolean, cast: boolean) => (await (await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, wall }, wall: { ...config.wall, ...(cast ? { cast: true as const } : {}) } } })).inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().cast;
  assert.equal(await castFor(true, true), true, "WALL_CAST reaches the page");
  assert.equal(await castFor(true, false), undefined, "off, the picture is as before");
  const castTalkApp = async (castTalk: boolean, talk = true) => buildRealApp({ logger: false, config: { ...config, apiToken: "test-token", jarvisToken, features: { ...config.features, wall: true, talk }, wall: { ...config.wall, cast: true as const, ...(castTalk ? { castTalk: true as const } : {}) } } });
  const talkOn = await castTalkApp(true);
  const talkOff = await castTalkApp(false);
  const asWall = { method: "GET" as const, url: "/wall", cookies: { wall_token: wallToken } };
  const asLogin = { method: "GET" as const, url: "/wall", cookies: { hub_token: "test-token" } };
  const still = (picture: Record<string, unknown>) => Object.keys(picture).filter((key) => key !== "castTalk").sort();
  assert.equal((await talkOn.inject(asLogin)).json().castTalk, true, "WALL_CAST_TALK reaches a page opened with the phone's login");
  assert.equal((await talkOn.inject({ ...asLogin, cookies: { ...asLogin.cookies, ...asWall.cookies } })).json().castTalk, true, "and one that holds the wall's cookie as well");
  assert.equal((await talkOn.inject({ method: "GET", url: "/wall", headers: { authorization: "Bearer test-token" } })).json().castTalk, true, "and the hub's token");
  assert.equal("castTalk" in (await talkOn.inject(asWall)).json(), false, "a screen with only the wall's cookie is never offered it");
  assert.equal("castTalk" in (await talkOn.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${jarvisToken}` } })).json(), false, "nor Jarvis's token");
  assert.equal("castTalk" in (await talkOff.inject(asLogin)).json(), false, "off, the picture is as before for the login");
  assert.equal("castTalk" in (await (await castTalkApp(true, false)).inject(asLogin)).json(), false, "and with TALK off");
  assert.deepEqual(still((await talkOn.inject(asLogin)).json()), still((await talkOff.inject(asLogin)).json()), "nothing else in the picture changes");
  assert.equal((await talkOn.inject({ method: "POST", url: "/talk", cookies: asWall.cookies, headers: { "content-type": "application/octet-stream" }, payload: Buffer.alloc(32_000) })).statusCode, 401, "the wall's cookie still can't send a recording");
  assert.equal((await app.inject({ method: "HEAD", url: "/wall", cookies: { wall_token: wallToken } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/wall" })).statusCode, 401);
});

test("with both network switches off, GET /network is a 404 and the wall's network page has no details, so the map shows it as a card only", async () => {
  const app = await buildRealApp({ logger: false, config });
  const reply = await app.inject({ method: "GET", url: "/network", headers: goodHeader });
  assert.equal(reply.statusCode, 404);
  assert.match(reply.json().error, /switched off/);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/network", cookies: { wall_token: wallToken } })).statusCode, 404);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "network").full, false);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id);
  assert.ok(!listed.includes("network") && listed.includes("server"), "Jarvis isn't given the network page's words while it's off");
  const opened = await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "network", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [404, pageSwitchedOff]);
});

test("with a network switch on, the hub's token reads GET /network as the hub, the wall reads the page with guest mode applied, and the wall's token can't read GET /network", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const asked: boolean[] = [];
  const page = (guest: boolean) => ({ kind: "network" as const, guest, adguard: { state: "ok" as const, why: null, queries: 1, blocked: 0, statsHours: 24, logCapped: false }, tailscale: { state: "off" as const, why: null }, devices: [] });
  const network = { page: async (guest: boolean) => (asked.push(guest), page(guest)) };
  const on = { ...config, network: { ...config.network, adguard: true, adguardUser: "hub-reader", adguardPassword: "adguard-pass" } };
  const app = await buildRealApp({ logger: false, config: on, modes, network });
  assert.deepEqual((await app.inject({ method: "GET", url: "/network", headers: goodHeader })).json(), page(false));
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "network"), "listed once a switch is on");
  const closed = await app.inject({ method: "GET", url: "/wall/pages/network", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }], "the network's details are only given while its page is up");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "network", by: "words" } })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/network", cookies: { wall_token: wallToken } })).json().details, page(false));
  mode = "guest";
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/network", cookies: { wall_token: wallToken } })).json().details, page(true));
  assert.deepEqual((await app.inject({ method: "GET", url: "/network", headers: goodHeader })).json().guest, false, "the hub's own read is never the guests' view");
  assert.deepEqual(asked, [false, false, true, false]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/network", ...auth })).statusCode, 401);
  assert.equal(asked.length, 4);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "network").full, true);
  const tailscaleOnly = await buildRealApp({ logger: false, config: { ...config, network: { ...config.network, tailscale: true, tailscaleClientId: "test-client-id-0123", tailscaleClientSecret: "test-client-secret-0123456789" } }, network });
  assert.equal((await tailscaleOnly.inject({ method: "GET", url: "/network", headers: goodHeader })).statusCode, 200);
});

test("a real network read logs only how many devices and each source's state, never a name, address, domain or secret", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const secret = "adguard-pass-never-logged";
  const fetcher = (async (url: string) => {
    const path = new URL(url).pathname;
    if (path === "/control/clients") return Response.json({ clients: [{ name: "Secret Laptop", ids: ["192.0.2.77"] }] });
    if (path === "/control/stats") return Response.json({ num_dns_queries: 3, num_blocked_filtering: 1, top_clients: [{ "192.0.2.77": 3 }] });
    return Response.json({ data: [{ client: "192.0.2.77", question: { name: "hidden.example.com" }, reason: "FilteredBlackList", time: new Date().toISOString() }], oldest: "" });
  }) as typeof fetch;
  const original = globalThis.fetch;
  globalThis.fetch = fetcher;
  try {
    const on = { ...config, network: { ...config.network, adguard: true, adguardUrl: "http://adguard.example:3000", adguardUser: "hub-reader", adguardPassword: secret } };
    const app = await buildRealApp({ logger: { stream } as never, config: on });
    const page = (await app.inject({ method: "GET", url: "/network", headers: goodHeader })).json();
    assert.equal(page.devices[0].name, "Secret Laptop");
  } finally {
    globalThis.fetch = original;
  }
  const read = lines.map((line) => JSON.parse(line)).filter((line) => line.network !== undefined);
  assert.deepEqual(read.map((line) => [line.level, line.network]), [[30, { devices: 1, adguard: "ok", tailscale: "off" }]]);
  const all = lines.join("\n");
  for (const hidden of ["Secret Laptop", "192.0.2.77", "hidden.example.com", secret, "hub-reader"]) assert.ok(!all.includes(hidden), hidden);
});

test("with SERVER_BESZEL off, GET /containers is a 404 saying how to switch it on", async () => {
  const app = await buildRealApp({ logger: false, config });
  const reply = await app.inject({ method: "GET", url: "/containers", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Container states are switched off: set SERVER_BESZEL to on in api/.env" }]);
});

test("with SERVER_BESZEL on, the hub's token reads GET /containers and the wall's token can't, as for /network", async () => {
  let asked = 0;
  const shown = { source: { state: "ok" as const, why: null }, host: null, containers: [], dropped: 0, stale: 0 };
  const beszel = { read: async () => (asked++, shown) };
  const on = { ...config, beszel: { ...config.beszel, on: true, user: "hub@example.org", password: "fake-beszel-pass" } };
  const app = await buildRealApp({ logger: false, config: on, beszel });
  const reply = await app.inject({ method: "GET", url: "/containers", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/containers", ...auth })).statusCode, 401);
  assert.equal(asked, 1);
});

test("a real Beszel read logs only counts and the state, never a name, the email, the password or the token", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const password = "fake-beszel-pass-never-logged";
  const token = "fake-beszel-token-never-logged-0123";
  const fetcher = (async (url: string) => {
    const path = new URL(url).pathname;
    if (path.endsWith("/auth-with-password")) return Response.json({ token, record: { id: "userid000000001", email: "hub@example.org", role: "readonly" } });
    if (path.endsWith("/systems/records")) return Response.json({ items: [{ id: "abcdefghij12345", name: "secret-box", status: "up", info: {} }] });
    if (path.endsWith("/containers/records")) return Response.json({ items: [{ system: "abcdefghij12345", name: "secret-container", status: "Up 1 hour", health: 2, updated: Date.now() }] });
    return Response.json({ items: [] });
  }) as typeof fetch;
  const original = globalThis.fetch;
  globalThis.fetch = fetcher;
  try {
    const on = { ...config, beszel: { on: true, url: "http://beszel.example:8090", user: "hub@example.org", password, system: "" } };
    const app = await buildRealApp({ logger: { stream } as never, config: on });
    const read = (await app.inject({ method: "GET", url: "/containers", headers: goodHeader })).json();
    assert.deepEqual([read.source.state, read.containers[0].name], ["ok", "secret-container"]);
  } finally {
    globalThis.fetch = original;
  }
  const logged = lines.map((line) => JSON.parse(line)).filter((line) => line.beszel !== undefined);
  assert.equal(logged.length, 1);
  assert.deepEqual([logged[0].level, Object.keys(logged[0].beszel), logged[0].beszel.containers, logged[0].beszel.state], [30, ["containers", "dropped", "stale", "ms", "state"], 1, "ok"]);
  const all = lines.join("\n");
  for (const hidden of ["secret-box", "secret-container", "hub@example.org", password, token]) assert.ok(!all.includes(hidden), hidden);
});

test("with HEALTH_KUMA and SECURITY_UPDATES off, GET /monitors and GET /updates are 404s saying how to switch them on", async () => {
  const app = await buildRealApp({ logger: false, config });
  const monitors = await app.inject({ method: "GET", url: "/monitors", headers: goodHeader });
  assert.deepEqual([monitors.statusCode, monitors.json()], [404, { error: "Kuma's monitors are switched off: set HEALTH_KUMA to on in api/.env" }]);
  const updates = await app.inject({ method: "GET", url: "/updates", headers: goodHeader });
  assert.deepEqual([updates.statusCode, updates.json()], [404, { error: "The update count is switched off: set SECURITY_UPDATES to on in api/.env" }]);
});

test("with HEALTH_KUMA and SECURITY_UPDATES on, the hub's token reads GET /monitors and GET /updates and the wall's token can't", async () => {
  const asked = { kuma: 0, updates: 0 };
  const monitorsShown = { source: { state: "ok" as const, why: null }, title: null, monitors: [], up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 };
  const updatesShown = { source: { state: "ok" as const, why: null }, checkedAt: "2026-11-28T12:00:00.000Z", total: 3, security: 1, reboot: false, stale: false };
  const kuma = { read: async () => (asked.kuma++, monitorsShown) };
  const updates = { read: async () => (asked.updates++, updatesShown) };
  const on = { ...config, kuma: { on: true, url: "http://kuma:3001", slug: "home" }, updates: { on: true } };
  const app = await buildRealApp({ logger: false, config: on, kuma, updates });
  for (const [url, shown] of [["/monitors", monitorsShown], ["/updates", updatesShown]] as const) {
    const reply = await app.inject({ method: "GET", url, headers: goodHeader });
    assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"], url);
    for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url, ...auth })).statusCode, 401, url);
  }
  assert.deepEqual(asked, { kuma: 1, updates: 1 });
});

test("the health page reads Kuma and the security page reads the update count only while they're on, alongside their other reads", async () => {
  const report = { state: "ok" as const, summary: "", checkedAt: "", checks: [] };
  const sources = { doctor: async () => report, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const asked = { kuma: 0, updates: 0 };
  const kuma = { read: async () => (asked.kuma++, { source: { state: "failed" as const, why: "couldn't reach Kuma" }, title: null, monitors: [], up: 0, down: 0, pending: 0, maintenance: 0, unknown: 0, incident: null, dropped: 0 }) };
  const updates = { read: async () => (asked.updates++, Promise.reject(new Error("never shown"))) };
  const status = async () => ({ uptimeSeconds: 1, memoryTotalMB: 1, memoryAvailableMB: 1, diskTotalGB: 1, diskAvailableGB: 1 });
  const off = await buildRealApp({ logger: false, config, status, kuma, updates, wallSources: sources });
  for (const page of ["health", "security"]) assert.equal((await off.inject({ method: "GET", url: `/wall/pages/${page}`, cookies: { wall_token: wallToken } })).statusCode, 200);
  assert.deepEqual(asked, { kuma: 0, updates: 0 }, "nothing is asked while both are off");
  const on = await buildRealApp({ logger: false, config: { ...config, kuma: { on: true, url: "http://kuma:3001", slug: "home" }, updates: { on: true } }, status, kuma, updates, wallSources: sources });
  for (const page of ["health", "security"]) assert.equal((await on.inject({ method: "GET", url: `/wall/pages/${page}`, cookies: { wall_token: wallToken } })).statusCode, 200, page);
  assert.deepEqual(asked, { kuma: 1, updates: 1 }, "a failed count still gives the page");
});

test("a real Kuma read logs only counts, milliseconds and the state, never a monitor's name, the page's title or Kuma's address", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const fetcher = (async (url: string) => {
    const path = new URL(url).pathname;
    if (path === "/api/status-page/home") return Response.json({ config: { slug: "home", title: "secret-title" }, incidents: [{ title: "secret-incident", pin: true }], publicGroupList: [{ name: "secret-group", monitorList: [{ id: 1, name: "secret-monitor", type: "http" }] }] });
    if (path === "/api/status-page/heartbeat/home") return Response.json({ heartbeatList: { "1": [{ status: 0, time: new Date(Date.now() - 60_000).toISOString(), msg: "", ping: null }] }, uptimeList: { "1_24": 0.5 } });
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  const original = globalThis.fetch;
  globalThis.fetch = fetcher;
  try {
    const on = { ...config, kuma: { on: true, url: "http://uptime.example:3001", slug: "home" } };
    const app = await buildRealApp({ logger: { stream } as never, config: on });
    const read = (await app.inject({ method: "GET", url: "/monitors", headers: goodHeader })).json();
    assert.deepEqual([read.source.state, read.monitors[0].name, read.down, read.incident], ["ok", "secret-monitor", 1, "secret-incident"]);
  } finally {
    globalThis.fetch = original;
  }
  const logged = lines.map((line) => JSON.parse(line)).filter((line) => line.kuma !== undefined);
  assert.equal(logged.length, 1);
  assert.deepEqual([logged[0].level, Object.keys(logged[0].kuma), logged[0].kuma.monitors, logged[0].kuma.down, logged[0].kuma.state], [30, ["monitors", "down", "dropped", "ms", "state"], 1, 1, "ok"]);
  const all = lines.join("\n");
  for (const hidden of ["secret-title", "secret-group", "secret-monitor", "secret-incident", "uptime.example"]) assert.ok(!all.includes(hidden), hidden);
});

const mediaPageShown = { kind: "media" as const, sources: { jellyfin: { state: "ok" as const, why: null }, sonarr: { state: "off" as const, why: null }, radarr: { state: "off" as const, why: null }, qbit: { state: "off" as const, why: null }, seerr: { state: "off" as const, why: null } }, playing: [], newest: [], coming: [], downloads: [], requests: [], requestsOn: false };

function standMedia() {
  const asked: string[] = [];
  const media = {
    page: async () => (asked.push("page"), mediaPageShown),
    poster: async (id: string) => (asked.push(`poster ${id}`), { type: "image/jpeg", body: new Uint8Array([1, 2, 3]) }),
    search: async () => (asked.push("search"), { found: [], dropped: 0 }),
    request: async () => (asked.push("request"), { ok: true as const, status: "pending" }),
    posters: { get: async () => null, size: () => ({ entries: 0, bytes: 0 }) },
  };
  return { media, asked };
}

test("with every media switch off, GET /media and the posters are 404s, the requests are 404s, the wall's media page has no details, and nothing is asked", async () => {
  const { media, asked } = standMedia();
  const app = await buildRealApp({ logger: false, config, media });
  const reply = await app.inject({ method: "GET", url: "/media", headers: goodHeader });
  assert.equal(reply.statusCode, 404);
  assert.match(reply.json().error, /switched off/);
  assert.equal((await app.inject({ method: "GET", url: "/media/poster/sonarr-series-1", headers: goodHeader })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: "/media/poster/sonarr-series-1", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/media/search", headers: goodHeader, payload: { query: "x" } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/media/request", headers: goodHeader, payload: { mediaId: 1, kind: "film" } })).statusCode, 404);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/media", cookies: { wall_token: wallToken } })).statusCode, 404);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "media").full, false);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id);
  assert.ok(!listed.includes("media") && listed.includes("server"), "\"what's new to watch\" isn't one of Jarvis's page words while every media switch is off");
  const opened = await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "media", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [404, pageSwitchedOff]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: goodHeader })).json().page, null);
  assert.deepEqual(asked, []);
  assert.equal((await app.inject({ method: "GET", url: "/media/downloads", cookies: { wall_token: wallToken } })).statusCode, 401, "the old media routes stay the hub's own");
});

test("with a media switch on, the hub's token reads GET /media, the wall reads the page only while it's open, and the wall's token reads posters and nothing else of it", async () => {
  const { media, asked } = standMedia();
  const on = { ...config, media: { ...config.media, jellyfin: true } };
  const app = await buildRealApp({ logger: false, config: on, media });
  assert.deepEqual((await app.inject({ method: "GET", url: "/media", headers: goodHeader })).json(), mediaPageShown);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "media"), "listed once a switch is on");
  const closed = await app.inject({ method: "GET", url: "/wall/pages/media", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "media", by: "words" } })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/media", cookies: { wall_token: wallToken } })).json().details, mediaPageShown);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }]) {
    const poster = await app.inject({ method: "GET", url: "/media/poster/radarr-movie-12", ...auth });
    assert.deepEqual([poster.statusCode, poster.headers["content-type"], poster.headers["x-content-type-options"]], [200, "image/jpeg", "nosniff"]);
    assert.equal((await app.inject({ method: "GET", url: "/media", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/media/search", payload: { query: "x" }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/media/request", payload: { mediaId: 1, kind: "film" }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/media/library/scan", ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "GET", url: "/media/poster/radarr-movie-12" })).statusCode, 401);
  const wallOff = await buildRealApp({ logger: false, config: { ...on, features: { ...on.features, wall: false } }, media });
  assert.equal((await wallOff.inject({ method: "GET", url: "/media/poster/radarr-movie-12", cookies: { wall_token: wallToken } })).statusCode, 401, "with the wall off its token opens nothing");
  assert.equal((await app.inject({ method: "POST", url: "/media/search", headers: goodHeader, payload: { query: "x" } })).statusCode, 404, "requests stay off until MEDIA_REQUESTS");
  assert.deepEqual(asked, ["page", "page", "poster radarr-movie-12", "poster radarr-movie-12"]);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "media").full, true);
});

test("with MEDIA_REQUESTS on, the hub's token can search and request, and the wall's can't", async () => {
  const { media, asked } = standMedia();
  const on = { ...config, media: { ...config.media, seerr: true, seerrKey: "seerr-key-0123456789", requests: true } };
  const found = { mediaId: 7, kind: "film" as const, title: "Paper Moons", year: 2020, status: "none" as const };
  const mediaLookUp = async (kind: "film" | "series", mediaId: number) => (asked.push(`found ${kind} ${mediaId}`), { ...found, kind, mediaId });
  const app = await buildRealApp({ logger: false, config: on, media: { ...media, search: async () => (asked.push("search"), { found: [found], dropped: 0 }) }, mediaLookUp });
  assert.equal((await app.inject({ method: "POST", url: "/media/request", headers: goodHeader, payload: { mediaId: 7, kind: "film" } })).statusCode, 409, "only after a search");
  assert.deepEqual((await app.inject({ method: "POST", url: "/media/search", headers: goodHeader, payload: { query: "paper moons" } })).json(), { found: [found] });
  assert.deepEqual((await app.inject({ method: "GET", url: "/media/found/film/7", headers: goodHeader })).json(), { kind: "film", mediaId: 7, title: "Paper Moons", year: 2020, status: "none" });
  assert.deepEqual((await app.inject({ method: "POST", url: "/media/request", headers: goodHeader, payload: { mediaId: 7, kind: "film" } })).json(), { ok: true, status: "pending" });
  assert.equal((await app.inject({ method: "POST", url: "/media/request", cookies: { wall_token: wallToken }, payload: { mediaId: 7, kind: "film" } })).statusCode, 401);
  for (const auth of [{ cookies: { wall_token: wallToken } }, { headers: { authorization: `Bearer ${wallToken}` } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/media/found/film/7", ...auth })).statusCode, 401);
  assert.deepEqual(asked, ["search", "found film 7", "request"]);
});

test("a real media read logs only each source's state and counts, never a key", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const keys = { sonarrKey: "sonarr-key-never-logged-0123", radarrKey: "radarr-key-never-logged-0123", seerrKey: "seerr-key-never-logged-0123" };
  const original = globalThis.fetch;
  globalThis.fetch = (async () => new Response("refused", { status: 500 })) as typeof fetch;
  try {
    const on = { ...config, media: { ...config.media, ...keys, jellyfin: true, sonarr: true, radarr: true, qbit: true, seerr: true } };
    const app = await buildRealApp({ logger: { stream } as never, config: on });
    const page = (await app.inject({ method: "GET", url: "/media", headers: goodHeader })).json();
    assert.deepEqual(Object.values(page.sources).map((source) => (source as { state: string }).state), ["failed", "failed", "failed", "failed", "failed"]);
    for (const source of Object.values(page.sources)) assert.ok(((source as { why: string }).why).length <= 80);
  } finally {
    globalThis.fetch = original;
  }
  const read = lines.map((line) => JSON.parse(line)).filter((line) => line.media !== undefined);
  assert.deepEqual(read.map((line) => [line.level, line.media]), [[30, { jellyfin: "failed", sonarr: "failed", radarr: "failed", qbit: "failed", seerr: "failed", shown: 0, dropped: 0 }]]);
  const all = lines.join("\n");
  for (const hidden of [...Object.values(keys), config.jellyfinApiKey, config.qbitApiKey]) assert.ok(!all.includes(hidden), hidden);
});

const wandSources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };

test("with WAND on the phone moves and gestures with the hub's token, the wall reads them with its own, and the wall's token can't post or take", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, wand: true } }, wallSources: wandSources });
  const wall = { authorization: `Bearer ${wallToken}` };
  assert.equal((await app.inject({ method: "GET", url: "/wall", headers: wall })).json().wand, true, "WAND reaches the page");
  for (const [method, url, payload] of [["POST", "/wand/move", { seq: 1, x: 0, y: 0 }], ["POST", "/wand/gesture", { seq: 1, kind: "tap" }], ["GET", "/wand/state", undefined], ["GET", "/wand/take", undefined], ["GET", "/wall/wand/", undefined], ["HEAD", "/wall/wand", undefined]] as const) {
    assert.equal((await app.inject({ method, url, payload, headers: wall })).statusCode, 401, `${method} ${url} with the wall's header`);
    assert.equal((await app.inject({ method, url, payload, cookies: { wall_token: wallToken } })).statusCode, 401, `${method} ${url} with the wall's cookie`);
    assert.equal((await app.inject({ method, url, payload })).statusCode, 401, `${method} ${url} with no token`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1" })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wand/move", headers: goodHeader, payload: { seq: 1, x: 0.5, y: 0.5 } })).json(), { seq: 1, kept: true });
  const flung = await app.inject({ method: "POST", url: "/wand/gesture", headers: goodHeader, payload: { seq: 1, kind: "flick-up", page: "server" } });
  assert.equal(flung.json().open, "server");
  const seen = await app.inject({ method: "GET", url: "/wall/wand?after=-1&pointing=card:server", cookies: { wall_token: wallToken } });
  assert.deepEqual([seen.statusCode, seen.json().x, seen.json().gestures], [200, 0.5, [{ seq: 2, kind: "flick-up", page: "server" }]]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/jarvis", headers: wall })).json().page.by, "wand", "the page opened by the wand is the one the wall follows");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wand/state", headers: goodHeader })).json(), { pointing: { kind: "card", key: "server", title: "The server" }, open: "server" });
  const taken = await app.inject({ method: "GET", url: "/wand/take", headers: goodHeader });
  assert.deepEqual([taken.statusCode, taken.json().id, taken.json().title], [200, "server", "The server"]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "train", by: "wand" } })).statusCode, 200, "wand is a way a page is opened");
  await app.close();
});

test("with WAND off, or WALL off, every wand route is a 404 and the picture says the wand is off", async () => {
  for (const off of [config, { ...config, wall: { ...config.wall, wand: true }, features: { ...config.features, wall: false } }]) {
    const app = await buildRealApp({ logger: false, config: off, wallSources: wandSources });
    for (const [method, url] of [["POST", "/wand/move"], ["POST", "/wand/gesture"], ["GET", "/wand/state"], ["GET", "/wand/take"]] as const) {
      const response = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? { seq: 1, x: 0, y: 0 } : undefined });
      assert.deepEqual([response.statusCode, response.json()], [404, { error: "The wand is switched off" }], url);
    }
    assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1", headers: goodHeader })).statusCode, 404);
    if (off.features.wall) {
      assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 404);
      assert.equal((await app.inject({ method: "GET", url: "/wall", headers: goodHeader })).json().wand, false);
    } else assert.equal((await app.inject({ method: "GET", url: "/wall/wand?after=-1", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401, "with the wall off its token opens nothing");
    await app.close();
  }
});

async function sessionsApp(on: boolean, options: { file?: string; clock?: { at: number } } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "hub-app-sessions-"));
  const file = options.file ?? join(dir, "sessions.json");
  const clock = options.clock ?? { at: Date.now() };
  const counted: string[] = [];
  const loginSessions = createLoginSessions({ file, now: () => clock.at });
  const tally = { add: (kind: "token" | "login" | "pairing") => void counted.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) };
  const app = await buildRealApp({ logger: false, config: { ...config, login: { guard: false, sessions: on } }, loginSessions, tally });
  return { app, counted, loginSessions, file, clock };
}

async function sessionCookieFrom(app: Awaited<ReturnType<typeof sessionsApp>>["app"]) {
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  assert.equal(response.statusCode, 200);
  const given = response.cookies.find((one) => one.name === "hub_session");
  assert.ok(given);
  return given.value;
}


test("logins per device: the Bearer token still opens every route, on or off", async () => {
  for (const on of [false, true]) {
    const { app } = await sessionsApp(on);
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: goodHeader })).statusCode, 200, `on ${on}`);
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: { authorization: "Bearer wrong" } })).statusCode, 401, `on ${on}`);
  }
});

test("logins per device off: the hub_token cookie works as today and a hub_session cookie opens nothing, uncounted", async () => {
  const { app, counted, loginSessions } = await sessionsApp(false);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: goodCookie })).statusCode, 200);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  assert.equal(login.cookies.find((one) => one.name === "hub_token")?.value, "test-token", "off, login sets today's cookie");
  assert.equal(login.cookies.find((one) => one.name === "hub_session"), undefined);
  const made = await createLoginSessions({ file: join(await mkdtemp(join(tmpdir(), "hub-app-sessions-")), "s.json") }).create(undefined);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: made } })).statusCode, 401);
  assert.deepEqual(counted, [], "as today, a cookie the hub doesn't use isn't counted");
  assert.deepEqual(await loginSessions.list(null), []);
  for (const [method, url] of [["GET", "/auth/sessions"], ["POST", "/auth/sessions/others"], ["DELETE", "/auth/sessions/0123456789ab"]] as const) {
    assert.equal((await app.inject({ method, url, headers: goodHeader })).statusCode, 404, `${method} ${url}`);
  }
});

test("logins per device on: the old hub_token cookie is refused and counted like any wrong token, even holding the right token", async () => {
  const { app, counted } = await sessionsApp(true);
  const response = await app.inject({ method: "GET", url: "/health", cookies: goodCookie });
  assert.equal(response.statusCode, 401);
  assert.deepEqual(response.json(), { error: "Unauthorized" });
  assert.deepEqual(counted, ["token"]);
});

test("logins per device on: a session cookie from login opens the routes, and its logout closes them again", async () => {
  const { app, loginSessions } = await sessionsApp(true);
  const value = await sessionCookieFrom(app);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: value } })).json().sessions[0].current, true);
  const logout = await app.inject({ method: "POST", url: "/auth/logout", cookies: { hub_session: value } });
  assert.equal(logout.statusCode, 200);
  assert.equal(logout.cookies.find((one) => one.name === "hub_session")?.value, "");
  assert.equal(logout.cookies.find((one) => one.name === "hub_token")?.value, "");
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 401);
  assert.deepEqual(await loginSessions.list(null), []);
});

test("logins per device on: a removed, unknown, malformed or expired session is refused and counted", async () => {
  const clock = { at: Date.parse("2026-11-28T12:00:00.000Z") };
  const { app, counted } = await sessionsApp(true, { clock });
  const removed = await sessionCookieFrom(app);
  const id = sessionKey(removed).slice(0, 12);
  assert.equal((await app.inject({ method: "DELETE", url: `/auth/sessions/${id}`, headers: goodHeader })).statusCode, 200);
  const expiring = await sessionCookieFrom(app);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: expiring } })).statusCode, 200);
  clock.at += 60 * 24 * 60 * 60 * 1000 + 1;
  const unknown = "B".repeat(43);
  for (const value of [removed, unknown, "short", "", expiring]) {
    assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 401, value);
  }
  assert.deepEqual(counted, ["token", "token", "token", "token", "token"]);
});

test("logins per device on: a session cookie stops working on every device once its session is logged out from another", async () => {
  const { app } = await sessionsApp(true);
  const phone = await sessionCookieFrom(app);
  const laptop = await sessionCookieFrom(app);
  const others = await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: { hub_session: phone } });
  assert.deepEqual(others.json(), { status: "logged out", count: 1 });
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: laptop } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: phone } })).statusCode, 200);
});

test("logins per device on: a bad header still wins over a good session cookie, as it does over today's cookie", async () => {
  const { app } = await sessionsApp(true);
  const value = await sessionCookieFrom(app);
  for (const [, header] of badHeaders) {
    assert.equal((await app.inject({ method: "GET", url: "/health", headers: { authorization: header }, cookies: { hub_session: value } })).statusCode, 401, header);
  }
});

test("logins per device on: the wall's token and cookie read the wall as before, and never reach the session routes", async () => {
  const { app } = await sessionsApp(true);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { wall_token: wallToken } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { wall_token: wallToken } })).statusCode, 401);
  for (const [method, url] of [["GET", "/auth/sessions"], ["POST", "/auth/sessions/others"], ["DELETE", "/auth/sessions/0123456789ab"]] as const) {
    assert.equal((await app.inject({ method, url, cookies: { wall_token: wallToken } })).statusCode, 401, `${method} ${url} with the wall's cookie`);
    assert.equal((await app.inject({ method, url, headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 401, `${method} ${url} with the wall's token`);
    assert.equal((await app.inject({ method, url })).statusCode, 401, `${method} ${url} with nothing`);
  }
  const value = await sessionCookieFrom(app);
  assert.equal((await app.inject({ method: "GET", url: "/wall/jarvis", cookies: { hub_session: value } })).statusCode, 200, "a session reads the wall as the token does");
});

test("logins per device: the routes that skip the lock are only the login, the hub's logout, the wall's pairing and the wall's logout", async () => {
  for (const on of [false, true]) {
    const { app } = await sessionsApp(on);
    assert.equal((await app.inject({ method: "POST", url: "/auth/login", payload: { token: "wrong" } })).statusCode, 401, "a wrong login is the login's own 401");
    assert.equal((await app.inject({ method: "POST", url: "/wall/logout" })).statusCode, 200);
    assert.equal((await app.inject({ method: "POST", url: "/auth/logout" })).statusCode, 200, "the hub's logout needs no login");
    assert.equal((await app.inject({ method: "GET", url: "/auth/sessions" })).statusCode, 401);
  }
});

test("logins per device: the features list says whether they're on", async () => {
  for (const on of [false, true]) {
    const { app } = await sessionsApp(on);
    const features = (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json();
    if (on) assert.equal(features.loginSessions, true);
    else assert.deepEqual(features, config.features, "off, the list is exactly as before, with no loginSessions key");
  }
});

test("logins per device on: a sessions file the hub didn't write lets nobody in by cookie, fail closed, and the token still works", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hub-app-sessions-"));
  const file = join(dir, "sessions.json");
  const real = await createLoginSessions({ file: join(dir, "real.json") }).create(undefined);
  await writeFile(file, JSON.stringify({ version: 1, sessions: [{ key: sessionKey(real), label: "Phil's phone", createdAt: "2026-11-28T10:00:00.000Z", lastSeenAt: "2026-11-28T10:00:00.000Z" }] }));
  const { app } = await sessionsApp(true, { file });
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: real } })).statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", headers: goodHeader })).statusCode, 200);
  const fresh = await sessionCookieFrom(app);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: fresh } })).statusCode, 200, "logging in again writes a good file");
});

test("logins per device on: the API's own logs never hold the token, a session cookie or its key", async () => {
  const lines: string[] = [];
  const { Writable } = await import("node:stream");
  const dir = await mkdtemp(join(tmpdir(), "hub-app-sessions-"));
  const stream = new Writable({ write(chunk, _encoding, done) { lines.push(String(chunk)); done(); } });
  const app = await buildRealApp({ logger: { stream } as unknown as boolean, config: { ...config, login: { guard: false, sessions: true } }, sessionsFile: join(dir, "sessions.json") });
  const login = await app.inject({ method: "POST", url: "/auth/login", headers: { "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36" }, payload: { token: "test-token" } });
  const value = login.cookies.find((one) => one.name === "hub_session")?.value ?? "";
  await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } });
  await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: value } });
  await app.inject({ method: "GET", url: "/health", cookies: goodCookie });
  await app.inject({ method: "DELETE", url: `/auth/sessions/${sessionKey(value).slice(0, 12)}`, headers: goodHeader, cookies: { hub_session: value } });
  await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  await app.inject({ method: "POST", url: "/auth/logout", headers: goodHeader });
  const all = lines.join("");
  const events = lines.map((line) => JSON.parse(line)).filter((line) => line.session !== undefined).map((line) => line.session);
  assert.deepEqual(events.map((one) => one.event), ["login", "removed", "login"]);
  for (const one of events) assert.deepEqual(Object.keys(one).sort(), ["count", "event", "id"]);
  for (const secret of ["test-token", value, sessionKey(value), "Pixel"]) assert.equal(all.includes(secret), false, secret);
});

test("logins per device on: changing API_TOKEN ends every login made with the old one and empties the file, and the same token keeps them", async () => {
  const { Writable } = await import("node:stream");
  const dir = await mkdtemp(join(tmpdir(), "hub-app-sessions-"));
  const file = join(dir, "sessions.json");
  const lines: string[] = [];
  const stream = new Writable({ write(chunk, _encoding, done) { lines.push(String(chunk)); done(); } });
  const first = "first-token-0123456789abcdef0123456789";
  const second = "second-token-0123456789abcdef012345678";
  const on = { guard: false, sessions: true };
  const before = await buildRealApp({ logger: false, config: { ...config, apiToken: first, login: on }, sessionsFile: file });
  const login = await before.inject({ method: "POST", url: "/auth/login", payload: { token: first } });
  const value = login.cookies.find((one) => one.name === "hub_session")?.value ?? "";
  assert.equal((await before.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 200);
  const saved = JSON.parse(await readFile(file, "utf8"));
  assert.deepEqual(Object.keys(saved), ["version", "token", "sessions"]);
  assert.equal(saved.token, tokenFingerprint(first));
  assert.match(saved.token, /^[0-9a-f]{64}$/);
  assert.equal(saved.sessions.length, 1);
  assert.equal((await readFile(file, "utf8")).includes(first), false);

  const same = await buildRealApp({ logger: { stream } as unknown as boolean, config: { ...config, apiToken: first, login: on }, sessionsFile: file });
  assert.equal((await same.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 200, "a restart with the same token keeps the login");
  assert.equal(JSON.parse(await readFile(file, "utf8")).sessions.length, 1);
  assert.deepEqual(lines.map((line) => JSON.parse(line)).filter((line) => line.session !== undefined), []);

  const changed = await buildRealApp({ logger: { stream } as unknown as boolean, config: { ...config, apiToken: second, login: on }, sessionsFile: file });
  const refused = await changed.inject({ method: "GET", url: "/health", cookies: { hub_session: value } });
  assert.equal(refused.statusCode, 401, "the old login is refused once the token has changed");
  assert.equal(refused.cookies.find((one) => one.name === "hub_session")?.value, "");
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, token: tokenFingerprint(second), sessions: [] });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  const events = lines.map((line) => JSON.parse(line)).filter((line) => line.session !== undefined);
  assert.deepEqual(events.map((line) => [line.level, line.session]), [[40, { event: "token changed", count: 1 }]]);
  for (const secret of [first, second, value, sessionKey(value), tokenFingerprint(first), tokenFingerprint(second)]) assert.equal(lines.join("").includes(secret), false);
  assert.equal((await changed.inject({ method: "GET", url: "/health", headers: { authorization: `Bearer ${second}` } })).statusCode, 200);
  const again = await changed.inject({ method: "POST", url: "/auth/login", payload: { token: second } });
  const fresh = again.cookies.find((one) => one.name === "hub_session")?.value ?? "";
  assert.equal((await changed.inject({ method: "GET", url: "/health", cookies: { hub_session: fresh } })).statusCode, 200);

  const back = await buildRealApp({ logger: false, config: { ...config, apiToken: first, login: on }, sessionsFile: file });
  assert.equal((await back.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 401, "going back to the old token doesn't bring the old login back");
  assert.equal((await back.inject({ method: "GET", url: "/health", cookies: { hub_session: fresh } })).statusCode, 401);
});

test("logins per device on: logging in again from a browser that's already in ends its old login as the new one is made, and a failed login ends nothing", async () => {
  const { app, file } = await sessionsApp(true);
  const kept = () => readFile(file, "utf8").then((text) => (JSON.parse(text) as { sessions: { key: string }[] }).sessions.map((one) => one.key));
  const old = await sessionCookieFrom(app);
  const other = await sessionCookieFrom(app);
  assert.deepEqual((await kept()).sort(), [sessionKey(old), sessionKey(other)].sort(), "a login that carries no cookie ends nobody's");

  const wrong = await app.inject({ method: "POST", url: "/auth/login", cookies: { hub_session: old }, payload: { token: "not-the-token" } });
  assert.equal(wrong.statusCode, 401);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: old } })).statusCode, 200, "a failed login leaves the old one alone");
  assert.equal((await kept()).length, 2);

  const again = await app.inject({ method: "POST", url: "/auth/login", cookies: { hub_session: old }, payload: { token: "test-token" } });
  assert.equal(again.statusCode, 200);
  const fresh = again.cookies.find((one) => one.name === "hub_session")?.value ?? "";
  assert.notEqual(fresh, old);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: fresh } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: old } })).statusCode, 401, "the browser's old login is ended");
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: other } })).statusCode, 200, "another device's login isn't");
  assert.deepEqual((await kept()).sort(), [sessionKey(fresh), sessionKey(other)].sort());
  const listed = await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: fresh } });
  assert.equal(listed.json().sessions.length, 2);

  const stale = await app.inject({ method: "POST", url: "/auth/login", cookies: { hub_session: old }, payload: { token: "test-token" } });
  assert.equal(stale.statusCode, 200, "a cookie whose login has already ended, or that isn't one at all, is no bar to logging in");
  const junk = await app.inject({ method: "POST", url: "/auth/login", cookies: { hub_session: "not a session" }, payload: { token: "test-token" } });
  assert.equal(junk.statusCode, 200);
  assert.equal((await kept()).length, 4);

  const real = createLoginSessions({ file: join(await mkdtemp(join(tmpdir(), "hub-app-sessions-")), "sessions.json") });
  const stuck = await buildRealApp({ logger: false, config: { ...config, login: { guard: false, sessions: true } }, loginSessions: { ...real, removeKey: async () => Promise.reject(new SessionsNotSaved("disk full")) } });
  const first = await sessionCookieFrom(stuck);
  const second = await stuck.inject({ method: "POST", url: "/auth/login", cookies: { hub_session: first }, payload: { token: "test-token" } });
  assert.equal(second.statusCode, 200, "if ending the old login can't be saved, the new login still works");
  assert.equal((await stuck.inject({ method: "GET", url: "/health", cookies: { hub_session: second.cookies.find((one) => one.name === "hub_session")?.value ?? "" } })).statusCode, 200);
});

test("logins per device on: a sessions file from before the token's fingerprint was kept is emptied once, and an empty one is only stamped", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hub-app-sessions-"));
  const file = join(dir, "sessions.json");
  const real = "B".repeat(43);
  const on = { guard: false, sessions: true };
  await writeFile(file, JSON.stringify({ version: 1, sessions: [{ key: sessionKey(real), label: "Android phone \u00b7 Chrome", createdAt: "2026-11-28T10:00:00.000Z", lastSeenAt: new Date().toISOString() }] }));
  const app = await buildRealApp({ logger: false, config: { ...config, login: on }, sessionsFile: file });
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: real } })).statusCode, 401);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { version: 1, token: tokenFingerprint("test-token"), sessions: [] });
  const fresh = await sessionCookieFrom(app);
  const next = await buildRealApp({ logger: false, config: { ...config, login: on }, sessionsFile: file });
  assert.equal((await next.inject({ method: "GET", url: "/health", cookies: { hub_session: fresh } })).statusCode, 200, "it happens once: logins made after it survive a restart");
});

test("logins per device on: a refused hub_token cookie is also cleared, with the login cookie's path, and counted once", async () => {
  const { app, counted } = await sessionsApp(true);
  const response = await app.inject({ method: "GET", url: "/health", cookies: goodCookie });
  assert.equal(response.statusCode, 401);
  const cleared = response.cookies.find((one) => one.name === "hub_token");
  assert.equal(cleared?.value, "");
  assert.equal(cleared?.path, "/");
  assert.ok((cleared?.expires?.getTime() ?? Infinity) <= Date.now(), "it's set to have expired");
  assert.equal(response.cookies.find((one) => one.name === "hub_session"), undefined);
  assert.deepEqual(counted, ["token"]);
  const guarded = await buildRealApp({ logger: false, config: { ...config, login: { guard: true, sessions: true } }, loginSessions: createLoginSessions({ file: join(await mkdtemp(join(tmpdir(), "hub-app-sessions-")), "sessions.json") }) });
  const header = String((await guarded.inject({ method: "GET", url: "/health", cookies: goodCookie })).headers["set-cookie"]);
  assert.match(header, /^hub_token=;/);
  assert.match(header, /Secure/, "with the guard on it's cleared as https-only, as it was set");
});

test("logins per device off: a refused cookie is left as it is, as before", async () => {
  const { app } = await sessionsApp(false);
  for (const cookies of [{ hub_token: "wrong" }, { hub_session: "B".repeat(43) }] as Record<string, string>[]) {
    const response = await app.inject({ method: "GET", url: "/health", cookies });
    assert.equal(response.statusCode, 401);
    assert.equal(response.headers["set-cookie"], undefined, JSON.stringify(cookies));
  }
});

test("logins per device on: a session cookie that isn't live is cleared when refused, a live one never is, and each is counted once", async () => {
  const { app, counted } = await sessionsApp(true);
  const removed = await sessionCookieFrom(app);
  assert.equal((await app.inject({ method: "DELETE", url: `/auth/sessions/${sessionKey(removed).slice(0, 12)}`, headers: goodHeader })).statusCode, 200);
  for (const value of [removed, "B".repeat(43), "short"]) {
    const response = await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } });
    assert.equal(response.statusCode, 401);
    const cleared = response.cookies.find((one) => one.name === "hub_session");
    assert.equal(cleared?.value, "", value);
    assert.equal(cleared?.path, "/", value);
  }
  assert.deepEqual(counted, ["token", "token", "token"]);
  const live = await sessionCookieFrom(app);
  const wrongHeader = await app.inject({ method: "GET", url: "/health", headers: { authorization: "Bearer wrong" }, cookies: { hub_session: live } });
  assert.equal(wrongHeader.statusCode, 401);
  assert.equal(wrongHeader.cookies.find((one) => one.name === "hub_session"), undefined, "a live session isn't cleared by a wrong header beside it");
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: live } })).statusCode, 200);
});

test("logins per device: logout needs no login, clears both cookies, and only ends a session whose cookie it finds", async () => {
  for (const on of [false, true]) {
    const { app, loginSessions } = await sessionsApp(on);
    const bare = await app.inject({ method: "POST", url: "/auth/logout" });
    assert.equal(bare.statusCode, 200, `on ${on}`);
    assert.equal(bare.cookies.find((one) => one.name === "hub_token")?.value, "", `on ${on}`);
    const stale = await app.inject({ method: "POST", url: "/auth/logout", cookies: { hub_token: "wrong", hub_session: "B".repeat(43) } });
    assert.equal(stale.statusCode, 200, `on ${on}`);
    if (on) {
      const kept = await sessionCookieFrom(app);
      await app.inject({ method: "POST", url: "/auth/logout", cookies: { hub_session: "C".repeat(43) } });
      assert.equal((await loginSessions.list(null)).length, 1, "another cookie's logout leaves this one");
      assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: kept } })).statusCode, 200);
    }
  }
});

test("logins per device on: when a session's last-seen is written, its cookie is renewed for 60 days in that reply, and not in between", async () => {
  const clock = { at: Date.parse("2026-11-28T12:00:00.000Z") };
  const { app } = await sessionsApp(true, { clock });
  const value = await sessionCookieFrom(app);
  const renewed = async () => (await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).cookies.find((one) => one.name === "hub_session");
  clock.at += 60_000;
  assert.equal(await renewed(), undefined);
  clock.at += 4 * 60_000;
  const given = await renewed();
  assert.equal(given?.value, value, "the same cookie, renewed");
  assert.equal(given?.maxAge, 60 * 24 * 60 * 60);
  assert.equal(given?.httpOnly, true);
  assert.equal(given?.sameSite, "Strict");
  assert.equal(given?.path, "/");
  clock.at += 60_000;
  assert.equal(await renewed(), undefined);
  clock.at += 50 * 24 * 60 * 60 * 1000;
  assert.equal((await renewed())?.value, value, "a device used again within 60 days stays logged in");
  clock.at += 50 * 24 * 60 * 60 * 1000;
  assert.equal((await app.inject({ method: "GET", url: "/health", cookies: { hub_session: value } })).statusCode, 200);
});

test("without the forecast's coordinates, GET /forecast and GET /forecast/compare are 404s saying it needs them", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const url of ["/forecast", "/forecast/compare"]) {
    const reply = await app.inject({ method: "GET", url, headers: goodHeader });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The forecast is switched off: it needs FORECAST_LATITUDE and FORECAST_LONGITUDE" }], url);
  }
});

test("with FORECAST on, the hub's token reads GET /forecast and the wall's token can't, and the comparison needs both sources", async () => {
  const shown = { on: true, chosen: "openmeteo" as const, sources: [], summary: null, credit: "Weather data by Open-Meteo.com" };
  const compared = { note: "n", readingNote: "r", since: null, hoursCompared: 0, leads: [] };
  let asked = 0;
  const forecast = { read: () => (asked++, shown), compare: async () => compared, refresh: async () => undefined, start: () => () => undefined };
  const one = { ...config, forecast: { on: true, source: "openmeteo" as const, latitude: 10, longitude: 20, metofficeKey: "" } };
  const app = await buildRealApp({ logger: false, config: one, forecast });
  const reply = await app.inject({ method: "GET", url: "/forecast", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/forecast", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/forecast/compare", ...auth })).statusCode, 401);
  }
  assert.equal(asked, 1);
  assert.deepEqual((await app.inject({ method: "GET", url: "/forecast/compare", headers: goodHeader })).statusCode, 404);
  const both = { ...config, forecast: { on: true, source: "both" as const, latitude: 10, longitude: 20, metofficeKey: "fake-metoffice-key-0123456789" } };
  const bothApp = await buildRealApp({ logger: false, config: both, forecast });
  const comparison = await bothApp.inject({ method: "GET", url: "/forecast/compare", headers: goodHeader });
  assert.deepEqual([comparison.statusCode, comparison.json(), comparison.headers["cache-control"]], [200, compared, "no-store"]);
});

test("with WALL_WEATHER and WALL_WEATHER_TOP on, the wall's token reads the weather page and the top edge, and still not the forecast itself", async () => {
  const now = new Date().toISOString();
  const hourly = { at: now, temp: 6.4, feels: 4.1, rainChance: 80, rainMm: 3.2, sky: "rain" as const, windMph: 18.2, gustMph: 31, day: true };
  const shown = { on: true, chosen: "openmeteo" as const, sources: [{ source: "openmeteo" as const, state: "ok" as const, why: null, fetchedAt: now, stale: false, now: hourly, hours: [hourly], days: [] }], summary: "6\u00b0C and raining now", credit: "Weather data by Open-Meteo.com" };
  const forecast = { read: () => shown, compare: async () => ({ note: "n", readingNote: "r", since: null, hoursCompared: 0, leads: [] }), refresh: async () => undefined, start: () => () => undefined };
  const on = { ...config, forecast: { on: true, source: "openmeteo" as const, latitude: 10, longitude: 20, metofficeKey: "" }, wall: { ...config.wall, weather: true, weatherTop: "on" as const } };
  const app = await buildRealApp({ logger: false, config: on, forecast });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json();
  assert.deepEqual(listed.pages.find((page: { id: string }) => page.id === "weather"), { id: "weather", title: "The weather", say: ["what's the weather doing", "show me the weather", "show me the forecast"], private: false });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "weather", by: "words" } })).statusCode, 200);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }]) {
    const page = await app.inject({ method: "GET", url: "/wall/pages/weather", ...auth });
    assert.equal(page.statusCode, 200);
    const details = page.json().details;
    assert.deepEqual([details.kind, details.state, details.credit, details.now], ["weather", "ok", "Weather data by Open-Meteo.com", { temp: 6, feels: 4, sky: "rain", windMph: 18, gustMph: 31, rainChance: 80, day: true }]);
    const top = await app.inject({ method: "GET", url: "/wall/weather", ...auth });
    assert.deepEqual([top.statusCode, top.json(), top.headers["cache-control"]], [200, { sky: "rain", intensity: 2, windMph: 18, day: true, ripples: true }, "no-store"]);
    for (const url of ["/forecast", "/forecast/compare", "/wall/pages", "/wall/weather/"]) assert.equal((await app.inject({ method: "GET", url, ...auth })).statusCode, 401, url);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/weather" })).statusCode, 401, "no token, no weather");
  const calm = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, weatherTop: "calm" as const } }, forecast });
  assert.equal((await calm.inject({ method: "GET", url: "/wall/weather", cookies: { wall_token: wallToken } })).json().ripples, false);
  for (const weatherTop of ["calm", "on"] as const) {
    const told = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, weatherTop } }, forecast, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
    assert.equal((await told.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().weatherTop, weatherTop, "the wall's picture carries the top edge's switch");
  }
  const guest = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await guest.load(new Date("2026-11-27T12:00:00.000Z"));
  const guestApp = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, privatePages: ["deals"] } }, forecast, modes: guest });
  assert.equal((await guestApp.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.equal((await guestApp.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "weather", by: "words" } })).statusCode, 200, "the weather isn't private, so it shows in guest mode");
  assert.equal((await guestApp.inject({ method: "GET", url: "/wall/pages/weather", cookies: { wall_token: wallToken } })).statusCode, 200);
  assert.equal((await guestApp.inject({ method: "GET", url: "/wall/weather", cookies: { wall_token: wallToken } })).statusCode, 200);
});

test("show off comes with show mum: the same switch, a longer page, the same in guest mode, and Jarvis's own count of his answers", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const counts = { at: "2026-12-18T10:00:00Z", commits: 723, patches: 345, tests: 900, days: [["2026-08-25", 1, 0]] as [string, number, number][] };
  const monthTally = { add: async () => {}, view: async () => ({ since: "2026-12-18", whole: false, counts: { mornings: 0, trains: 2, reminders: 0, bins: 0 } }), kept: async () => ({ items: 1, oldest: null }), forget: async () => {} };
  const preactOn = { ...config, jarvisToken: "fake-jarvis-token-0123456789abcdef", features: { ...config.features, modes: true }, wall: { ...config.wall, preact: true as const } };
  const mine = { authorization: "Bearer fake-jarvis-token-0123456789abcdef" };
  const off = await buildRealApp({ logger: false, config: preactOn, wallSources: sources });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "showoff"));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "showoff", by: "words" } })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/jarvis/answered", headers: mine, payload: { answered: 5 } })).statusCode, 404);
  const modes = { view: () => ({ mode: "guest" as const, since: "2026-12-18T10:00:00Z", until: null, by: "phone" as const, overriddenAt: null }), watch: () => {}, onChange: () => {} } as unknown as Modes;
  const on = await buildRealApp({ logger: false, config: { ...preactOn, wall: { ...preactOn.wall, privatePages: ["brain"], showMum: { stops: ["hello"] } } }, wallSources: sources, modes, codeCounts: async () => counts, monthTally, decisions: async () => null });
  const listed = (await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((page: { id: string }) => page.id === "showoff");
  assert.ok(listed.say.includes("show off") && listed.say.includes("show them what you can do"));
  assert.equal((await on.inject({ method: "POST", url: "/wall/jarvis/answered", cookies: goodCookie, payload: { answered: 5 } })).statusCode, 403, "the phone's login doesn't speak for him");
  assert.equal((await on.inject({ method: "POST", url: "/wall/jarvis/answered", headers: mine, payload: { answered: "lots" } })).statusCode, 400);
  assert.deepEqual((await on.inject({ method: "POST", url: "/wall/jarvis/answered", headers: mine, payload: { answered: 412 } })).json(), { answered: 412 });
  const wall = { cookies: { wall_token: wallToken } };
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/showoff", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.deepEqual((await on.inject({ method: "POST", url: "/wall/page", headers: mine, payload: { page: "showoff", by: "words" } })).json(), { open: "showoff", seconds: 160 });
  assert.equal((await on.inject({ method: "GET", url: "/wall/jarvis", ...wall })).json().page.shownMs, 160_000);
  const read = await on.inject({ method: "GET", url: "/wall/pages/showoff", headers: mine });
  assert.equal(read.statusCode, 200, "Jarvis reads it to say each stop's line");
  const details = read.json().details;
  assert.deepEqual(details.stops.map((stop: { id: string }) => stop.id), ["hello", "city", "built", "month"], "the sky, the brain and the boards have nothing here, so they're left out");
  assert.deepEqual(details.stops[2].frames.at(-1).commits, 723);
  assert.deepEqual(details.stops[3].tiles.map((tile: { id: string; value: number }) => [tile.id, tile.value]), [["answers", 412], ["trains", 2]]);
  assert.ok(details.say.length > 0);
  const pages = (await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages as { id: string; say: string[]; private: boolean }[];
  for (const words of details.say as string[]) {
    const offered = pages.find((page) => page.say.includes(words));
    assert.equal(offered?.private, false, words);
    assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: mine, payload: { page: offered?.id, by: "words" } })).statusCode, 200, `${words} works while guests are here`);
    assert.equal((await on.inject({ method: "GET", url: `/wall/pages/${offered?.id}`, ...wall })).statusCode, 200, words);
  }
  assert.deepEqual((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mum", by: "words" } })).json(), { open: "mum", seconds: 120 }, "show mum is as it was");
});

test("with WALL_SHOW_MUM off the tour isn't listed or opened; on, show mum opens it, the wall's token reads its stops while it's open, and the picture is unchanged", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const preactOn = { ...config, wall: { ...config.wall, preact: true as const } };
  const off = await buildRealApp({ logger: false, config: preactOn, wallSources: sources });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "mum"));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mum", by: "words" } })).statusCode, 404);
  const offPicture = (await off.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json();
  const beszel = { read: async () => ({ source: { state: "ok" as const, why: null }, host: null, containers: [{ name: "docker-jellyfin-1", health: "none" as const, status: "Up", cpu: 40, memoryMB: 900, image: "example/image:1", seenAt: "2026-12-01T22:29:00.000Z" }, { name: "docker-api-1", health: "healthy" as const, status: "Up", cpu: 2, memoryMB: 90, image: "example/image:1", seenAt: "2026-12-01T22:29:00.000Z" }], dropped: 0, stale: 0 }) };
  const on = await buildRealApp({ logger: false, config: { ...preactOn, beszel: { ...config.beszel, on: true }, wall: { ...preactOn.wall, showMum: { stops: ["hello", "weather", "server", "fact"] } } }, wallSources: sources, beszel });
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((page: { id: string }) => page.id === "mum"), { id: "mum", title: "Show mum", say: ["show mum", "show mum what you can do", "show my mum what you can do", "show us what you can do", "give us the tour"], private: false });
  const wall = { cookies: { wall_token: wallToken } };
  assert.deepEqual(Object.keys((await on.inject({ method: "GET", url: "/wall", ...wall })).json()).sort(), Object.keys(offPicture).sort(), "the picture has no new key");
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/mum", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mum", by: "words" } })).statusCode, 200);
  const page = await on.inject({ method: "GET", url: "/wall/pages/mum", ...wall });
  assert.equal(page.statusCode, 200);
  const details = page.json().details;
  assert.deepEqual(details.stops.map((stop: { id: string }) => stop.id), ["hello", "server"], "the forecast and AdGuard are off here, so their stops are left out");
  assert.equal(details.stops[1].line, "This is my home. 2 helpers orbit it.");
  assert.ok(!JSON.stringify(details).includes("jellyfin"), "no container's name");
  assert.ok(details.say.includes("show me the server"));
  const hiding = await buildRealApp({ logger: false, config: { ...preactOn, beszel: { ...config.beszel, on: true }, wall: { ...preactOn.wall, privatePages: ["server"], showMum: { stops: ["hello"] } } }, wallSources: sources, beszel });
  assert.equal((await hiding.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mum", by: "words" } })).statusCode, 200);
  assert.ok(!(await hiding.inject({ method: "GET", url: "/wall/pages/mum", ...wall })).json().details.say.includes("show me the server"), "a private page is never offered, guest mode or not");
  const wallOff = await buildRealApp({ logger: false, config: { ...preactOn, features: { ...config.features, wall: false }, wall: { ...preactOn.wall, showMum: { stops: ["hello"] } } }, wallSources: sources });
  assert.equal((await wallOff.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).statusCode, 404);
});

test("with WALL_SKY off the sky's routes are 404s, the page isn't listed and the picture has no sky key; on, the wall's token reads the page and the sky behind it, and only the hub's token the summary", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const off = await buildRealApp({ logger: false, config, wallSources: sources });
  for (const url of ["/sky", "/wall/sky"]) assert.equal((await off.inject({ method: "GET", url, headers: goodHeader })).statusCode, 404, url);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "sky"));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "sky", by: "words" } })).statusCode, 404);
  assert.equal("sky" in (await off.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json(), false);
  const sky = createSky({ latitude: 10, longitude: 20 }, () => Date.parse("2026-12-01T22:30:00Z"));
  const on = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, sky: { latitude: 10, longitude: 20 } } }, wallSources: sources, sky });
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((page: { id: string }) => page.id === "sky"), { id: "sky", title: "The night sky", say: ["show me the sky", "show me the night sky", "show me the stars"], private: false });
  assert.equal((await on.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().sky, true);
  const wall = { cookies: { wall_token: wallToken } };
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/sky", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "sky", by: "words" } })).statusCode, 200);
  const page = await on.inject({ method: "GET", url: "/wall/pages/sky", ...wall });
  assert.equal(page.statusCode, 200);
  assert.equal(page.json().details.kind, "sky");
  const back = await on.inject({ method: "GET", url: "/wall/sky", ...wall });
  assert.deepEqual([back.statusCode, back.json().at, back.json().stars.length > 0], [200, "2026-12-01T22:30:00.000Z", true]);
  assert.equal((await on.inject({ method: "GET", url: "/sky", ...wall })).statusCode, 401, "the summary is the hub's token's");
  assert.equal((await on.inject({ method: "GET", url: "/wall/sky" })).statusCode, 401, "no token, no sky");
  const summary = await on.inject({ method: "GET", url: "/sky", headers: goodHeader });
  assert.deepEqual(Object.keys(summary.json()).sort(), ["at", "dark", "moon", "planets", "starsUp", "sunAlt"]);
  const wallOff = await buildRealApp({ logger: false, config: { ...config, features: { ...config.features, wall: false }, wall: { ...config.wall, sky: { latitude: 10, longitude: 20 } } }, wallSources: sources, sky });
  for (const url of ["/sky", "/wall/sky"]) assert.equal((await wallOff.inject({ method: "GET", url, headers: goodHeader })).statusCode, 404, url);
});

test("with WALL_CITY_WINDOW off the window over the city isn't listed or opened; on, with the sky, the wall's token reads tonight's sky in view, the city's states from Beszel and frost from the forecast, and nothing changes elsewhere", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const sky = createSky({ latitude: 10, longitude: 20 }, () => Date.parse("2026-12-01T22:30:00Z"));
  const skyOn = { ...config, wall: { ...config.wall, sky: { latitude: 10, longitude: 20 }, preact: true as const } };
  const off = await buildRealApp({ logger: false, config: skyOn, wallSources: sources, sky });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "window"));
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "window", by: "words" } })).statusCode, 404);
  const offPicture = (await off.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json();
  const beszel = { read: async () => ({ source: { state: "ok" as const, why: null }, host: null, containers: [{ name: "docker-jellyfin-1", health: "none" as const, status: "Up", cpu: 40, memoryMB: 900, image: "example/image:1", seenAt: "2026-12-01T22:29:00.000Z" }], dropped: 0, stale: 0 }) };
  const on = await buildRealApp({ logger: false, config: { ...skyOn, beszel: { ...config.beszel, on: true }, wall: { ...skyOn.wall, cityWindow: true } }, wallSources: sources, sky, beszel });
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((page: { id: string }) => page.id === "window"), { id: "window", title: "The window over the city", say: ["show me the window", "show me the city at night", "show me the window over the city", "show me the city under the stars"], private: false });
  const wall = { cookies: { wall_token: wallToken } };
  const onPicture = (await on.inject({ method: "GET", url: "/wall", ...wall })).json();
  assert.deepEqual(Object.keys(onPicture).sort(), Object.keys(offPicture).sort(), "the picture has no new key");
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/window", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "window", by: "words" } })).statusCode, 200);
  const page = await on.inject({ method: "GET", url: "/wall/pages/window", ...wall });
  assert.equal(page.statusCode, 200);
  const details = page.json().details;
  assert.equal(details.kind, "window");
  assert.ok(details.stars.length > 0 && details.stars.every(([az, alt]: number[]) => az >= 90 && az <= 270 && alt >= 0 && alt <= 75));
  assert.deepEqual(details.buildings.find((one: { id: string }) => one.id === "jellyfin"), { id: "jellyfin", district: "media", state: "up", cpu: 40 });
  assert.equal(details.buildings.find((one: { id: string }) => one.id === "sonarr").state, "problem");
  assert.equal(details.weather, null, "no forecast here, so no frost and no temperature");
  assert.equal(details.planes, null);
  assert.ok(!JSON.stringify(details).includes("latitude") && !JSON.stringify(details).includes("longitude"), "the place is never sent");
});

test("with PLANES off GET /planes is a 404 and the window's planes stay null; on, the hub's token reads them, the wall's can't, and the window gets them only while it's open", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const sky = createSky({ latitude: 10, longitude: 20 }, () => Date.parse("2026-12-01T22:30:00Z"));
  const windowOn = { ...config, wall: { ...config.wall, sky: { latitude: 10, longitude: 20 }, preact: true as const, cityWindow: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: windowOn, wallSources: sources, sky });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/planes", headers: goodHeader })).statusCode, (await off.inject({ method: "GET", url: "/planes", headers: goodHeader })).json()], [404, { error: "Planes are switched off: set PLANES to on in api/.env" }]);
  await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "window", by: "words" } });
  const offDetails = (await off.inject({ method: "GET", url: "/wall/pages/window", ...wall })).json().details;
  assert.equal(offDetails.planes, null);
  assert.ok(!offDetails.credit.includes("adsb.lol"));
  let asked = 0;
  const seenPlane = { callsign: "TEST12", type: "A320", kind: "large" as const, km: 5.4, az: 180.2, alt: 30.04, feet: 10020, mph: 345, heading: "east" as const };
  const planes = { read: async () => (asked++, { at: new Date("2026-12-01T22:30:00Z"), planes: [seenPlane], inRadius: 1, left: 449 }), view: async () => (asked++, { at: "2026-12-01T22:30:00.000Z", radiusKm: 20, count: 1, planes: [], left: 449, credit: "Planes: adsb.lol (ODbL)" }) };
  const on = await buildRealApp({ logger: false, config: { ...windowOn, planes: { latitude: 10, longitude: 20, radiusKm: 20, key: "" } }, wallSources: sources, sky, planes });
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/window", ...wall })).statusCode, 404);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/planes", ...auth })).statusCode, 401);
  assert.equal(asked, 0, "nothing asks the feed while no page showing planes is open and nobody asked");
  const read = await on.inject({ method: "GET", url: "/planes", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().count, asked], [200, 1, 1]);
  await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "window", by: "words" } });
  const details = (await on.inject({ method: "GET", url: "/wall/pages/window", ...wall })).json().details;
  assert.deepEqual(details.planes, [{ az: 180.2, alt: 30, label: "TEST12 \u00b7 10,000 ft" }]);
  assert.ok(details.credit.endsWith("planes: adsb.lol (ODbL)"));
  assert.equal(asked, 2);
});

test("without the house, street and postcode GET /bins is a 404 that says it needs them and the wall's picture has no bin card; on, the hub's token reads it, the wall's can't, the picture gets the evening card and the phone is told it's on", async () => {
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config, wallSources: sources });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/bins", headers: goodHeader })).statusCode, (await off.inject({ method: "GET", url: "/bins/evening", headers: goodHeader })).json()], [404, { error: "Bin days are switched off: they need BINS_HOUSE, BINS_STREET and BINS_POSTCODE in api/.env" }]);
  assert.ok(!("bins" in (await off.inject({ method: "GET", url: "/wall", ...wall })).json()));
  const card = { key: "2026-12-08", title: "Bins out tonight", bins: ["Black bin"], line: "The black bin goes out tonight for tomorrow's collection.", note: null };
  const bins = { refresh: async () => false, view: async () => ({ at: "t", updated: "u", stale: false, next: [], tomorrow: ["black bin"], note: null, credit: "c", tried: null, failed: null }), card: async () => card, evening: async () => ({ due: null, said: null, waiting: "before" as const }), said: async () => false };
  const on = await buildRealApp({ logger: false, config: { ...config, bins: { premisesUrl: "https://opendata.leeds.gov.uk/a.csv", jobsUrl: "https://opendata.leeds.gov.uk/b.csv", house: "1", street: "Made Up Road", postcode: "ZZ99ZZ", evening: 1080 } }, wallSources: sources, bins });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/bins", ...auth })).statusCode, 401);
  const read = await on.inject({ method: "GET", url: "/bins", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().tomorrow], [200, ["black bin"]]);
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall", ...wall })).json().bins, card);
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().bins, true);
});

test("with WALL_BUILT_PAGES off nothing about built pages shows; on, the hub's token shows and keeps them and the wall's token only reads the open one", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const off = await buildRealApp({ logger: false, config, wallSources: sources });
  const offList = (await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json();
  assert.ok(!offList.pages.some((page: { id: string }) => page.id === "built"));
  assert.deepEqual((await off.inject({ method: "POST", url: "/wall/built", headers: goodHeader, payload: { title: "Tomorrow", cards: ["backup", "alerts"] } })).json(), { error: "Pages Jarvis builds are switched off: set WALL_BUILT_PAGES to on, with WALL on, in api/.env" });
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "kepta", by: "words" } })).statusCode, 400, "kept names mean nothing while it's off");
  assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "pages", by: "words" } })).statusCode, 200);
  const offMap = (await off.inject({ method: "GET", url: "/wall/pages/pages", headers: goodHeader })).json().details;
  assert.ok(!offMap.pages.some((page: { id: string }) => page.id === "built"), "nor on the map of maps");
  const dir = await mkdtemp(join(tmpdir(), "hub-built-app-"));
  const on = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, builtPages: true } }, wallSources: sources, builtPagesFile: join(dir, "wall", "built-pages.json") });
  const refused = await on.inject({ method: "POST", url: "/wall/built", headers: goodHeader, payload: { title: "Tomorrow", cards: ["train", "weather"] } });
  assert.deepEqual([refused.statusCode, refused.json().error], [400, "Those cards are switched off on the hub just now: train, weather. The cards that are on: backup, alerts"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }]) {
    for (const url of ["/wall/built", "/wall/built/keep", "/wall/built/forget"]) assert.equal((await on.inject({ method: "POST", url, ...auth, payload: { title: "Tomorrow", cards: ["backup", "alerts"] } })).statusCode, 401, url);
  }
  assert.equal((await on.inject({ method: "POST", url: "/wall/built", headers: goodHeader, payload: { title: "Tomorrow", cards: ["backup", "alerts"] } })).statusCode, 200);
  const read = await on.inject({ method: "GET", url: "/wall/pages/built", cookies: { wall_token: wallToken } });
  assert.deepEqual(read.json().details, { kind: "built", title: "Tomorrow", cards: ["backup", "alerts"], kept: false, shelf: ["backup", "alerts"], hidden: [], weather: null });
  assert.equal((await on.inject({ method: "POST", url: "/wall/built/keep", headers: goodHeader, payload: { by: "words" } })).json().kept, "kepta");
  assert.equal((await stat(join(dir, "wall", "built-pages.json"))).mode & 0o777, 0o600);
  const map = (await on.inject({ method: "GET", url: "/wall/pages/pages", headers: goodHeader })).json().details;
  assert.equal(map.pages.at(-1)?.id, "kepta", "kept pages come after the listed ones");
  assert.deepEqual(map.pages.filter((page: { id: string }) => page.id === "built" || page.id === "kepta"), [{ id: "built", title: "The page Jarvis made", say: "show me the page you made", full: true, private: false }, { id: "kepta", title: "Tomorrow", say: "show me the tomorrow page", full: true, private: false }]);
});

test("with WALL_WEATHER and WALL_WEATHER_TOP off, or FORECAST off, the weather page is left off the list and never opened, and the top edge is a 404", async () => {
  const shown = { on: true, chosen: "openmeteo" as const, sources: [], summary: null, credit: "Weather data by Open-Meteo.com" };
  let asked = 0;
  const forecast = { read: () => (asked++, shown), compare: async () => ({ note: "n", readingNote: "r", since: null, hoursCompared: 0, leads: [] }), refresh: async () => undefined, start: () => () => undefined };
  const forecastOn = { ...config, forecast: { on: true, source: "openmeteo" as const, latitude: 10, longitude: 20, metofficeKey: "" } };
  for (const off of [config, forecastOn, { ...config, wall: { ...config.wall, weather: true, weatherTop: "on" as const } }]) {
    const app = await buildRealApp({ logger: false, config: off, forecast });
    const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json();
    assert.ok(!listed.pages.some((page: { id: string }) => page.id === "weather"), "Jarvis isn't told the weather page's words while it's off");
    assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "weather", by: "words" } })).json(), pageSwitchedOff);
    const top = await app.inject({ method: "GET", url: "/wall/weather", cookies: { wall_token: wallToken } });
    assert.deepEqual([top.statusCode, top.json()], [404, { error: "The weather along the top is switched off: set WALL_WEATHER_TOP to calm or on, with FORECAST on, in api/.env" }]);
    const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
    assert.equal(map.pages.find((page: { id: string }) => page.id === "weather").full, false);
    const quiet = await buildRealApp({ logger: false, config: off, forecast, wallSources: { doctor: async () => ({ state: "ok", summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined } });
    assert.equal((await quiet.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().weatherTop, "off", "the wall's picture tells the page the top edge is off, so it never asks for the weather");
  }
  assert.equal(asked, 0);
});

const githubShown = {
  source: { state: "ok" as const, why: null },
  at: "2026-11-28T10:00:00.000Z",
  login: "example-user",
  repos: [
    { owner: "example-user", name: "alpha", private: true, fork: false, archived: false, language: "TypeScript", pushedAt: "2026-11-28T09:00:00.000Z", stars: 0, openIssues: 1, defaultBranch: "main", description: "A private description", detail: { languages: [{ name: "TypeScript", pct: 100 }], pulls: { count: 1, more: false, items: [{ number: 2, title: "A private title", draft: false, byBot: false }] }, run: { name: "private-run", status: "completed" as const, conclusion: "success" as const, updatedAt: null }, runKnown: true, weeks: null } },
    { owner: "example-user", name: "beta", private: false, fork: false, archived: false, language: null, pushedAt: null, stars: 1, openIssues: 0, defaultBranch: "main", description: null, detail: null },
  ],
  more: false,
  languages: [{ name: "TypeScript", pct: 100 }],
  year: null,
};

function standGithub() {
  const asked: string[] = [];
  const github = { read: () => (asked.push("read"), githubShown), refresh: async () => (asked.push("refresh"), githubShown), start: () => asked.push("start"), stop: () => asked.push("stop") };
  return { github: github as never, asked };
}

const githubOn = { ...config, github: { on: true, token: "github_pat_test_0123456789abcdefghij" } };

test("with GITHUB off, GET /github is a 404 saying how to switch it on, and the page isn't listed, opened or read", async () => {
  const { github, asked } = standGithub();
  const app = await buildRealApp({ logger: false, config, github });
  const reply = await app.inject({ method: "GET", url: "/github", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The GitHub page is switched off: set GITHUB to on in api/.env" }]);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id);
  assert.ok(!listed.includes("github") && listed.includes("server"));
  const opened = await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "github", by: "words" } });
  assert.deepEqual([opened.statusCode, opened.json()], [404, pageSwitchedOff]);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/github", cookies: { wall_token: wallToken } })).statusCode, 404);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(map.pages.find((page: { id: string }) => page.id === "github").full, false);
  assert.deepEqual(asked, []);
});

test("with GITHUB on, the hub's token reads GET /github, the wall's token can't, and the wall reads the page only through its page route while it's open", async () => {
  const { github, asked } = standGithub();
  const app = await buildRealApp({ logger: false, config: githubOn, github });
  const reply = await app.inject({ method: "GET", url: "/github", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, githubShown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/github", ...auth })).statusCode, 401);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "github" && page.title === "Your GitHub"));
  const closed = await app.inject({ method: "GET", url: "/wall/pages/github", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "github", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/github", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.repoCount, page.repos[0].name, page.repos[0].pulls.items[0].title, page.login, page.guest], [2, "alpha", "A private title", "example-user", false]);
  assert.deepEqual(asked, ["read", "read"], "routes only read what the timer kept, and nothing starts a round");
});

test("in guest mode the wall's GitHub page keeps private repos nameless, and WALL_PRIVATE_PAGES can hide it whole", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const { github } = standGithub();
  const app = await buildRealApp({ logger: false, config: { ...githubOn, features: { ...githubOn.features, modes: true } }, modes, github });
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "github", by: "words" } })).statusCode, 200);
  mode = "guest";
  const page = (await app.inject({ method: "GET", url: "/wall/pages/github", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.guest, page.login, page.repos[0].name, page.repos[0].description, page.repos[0].pulls.items[0].title, page.repos[0].run.name, page.repos[1].name], [true, null, null, null, null, null, "beta"]);
  for (const hidden of ["alpha", "A private description", "A private title", "private-run", "example-user"]) assert.ok(!JSON.stringify(page).includes(hidden), hidden);
  const hiding = await buildRealApp({ logger: false, config: { ...githubOn, features: { ...githubOn.features, modes: true }, wall: { ...githubOn.wall, privatePages: ["github"] } }, modes, github });
  assert.equal((await hiding.inject({ method: "GET", url: "/wall/pages/github", cookies: { wall_token: wallToken } })).statusCode, 403);
});

const projectsShown = {
  source: { state: "ok" as const, why: null },
  at: "2026-11-29T12:00:00.000Z",
  projects: [{ owner: "example-user", name: "alpha", source: { state: "ok" as const, why: null }, at: "2026-11-29T12:00:00.000Z", private: true, pushedAt: null, defaultBranch: "main", lastCommit: { sha: "abcdef1", at: "2026-11-29T11:00:00.000Z", message: "A private message" }, commits: [], month: { month: "2026-11", days: 3, commits: 5, more: false }, todos: { from: "file" as const, count: 1, more: false, items: [{ text: "A private todo", number: null }] }, actions: false, tests: null }],
};

async function standProjects() {
  const asked: string[] = [];
  const projects = { read: () => (asked.push("read"), projectsShown), refresh: async () => (asked.push("refresh"), projectsShown), start: () => asked.push("start"), stop: () => asked.push("stop") };
  const projectsNext = createNextStore({ file: join(await mkdtemp(join(tmpdir(), "projects106-app-")), "next.json") });
  return { projects: projects as never, projectsNext, asked };
}

const projectsOn = { ...config, projects: { repos: ["example-user/alpha"], token: "github_pat_test_projects_0123456789ab" } };

test("with PROJECTS_GITHUB_TOKEN empty, GET /projects is a 404 and the page isn't listed or read", async () => {
  const { projects, projectsNext, asked } = await standProjects();
  const app = await buildRealApp({ logger: false, config: githubOn, projects, projectsNext });
  const reply = await app.inject({ method: "GET", url: "/projects", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The projects page is switched off: set PROJECTS_GITHUB_TOKEN in api/.env (and PROJECTS, if you want to pick the repos)" }]);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "projects"));
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.deepEqual(asked, []);
});

test("with only PROJECTS_GITHUB_TOKEN set, GET /projects answers with the token's own repos", async () => {
  const { projects, projectsNext, asked } = await standProjects();
  const app = await buildRealApp({ logger: false, config: { ...config, projects: { repos: [], token: "github_pat_test_projects_0123456789ab" } }, projects, projectsNext });
  const reply = await app.inject({ method: "GET", url: "/projects", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json().projects.map((one: { name: string }) => one.name)], [200, ["alpha"]]);
  assert.ok(asked.includes("read"));
});

test("with PROJECTS set, the hub's token reads and writes the projects, the wall's token can do neither, and the wall reads its page only while it's open, without the private words in guest mode", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const { projects, projectsNext, asked } = await standProjects();
  const on = { ...projectsOn, features: { ...projectsOn.features, modes: true } };
  const app = await buildRealApp({ logger: false, config: on, modes, projects, projectsNext });
  assert.equal((await app.inject({ method: "GET", url: "/projects", headers: goodHeader })).json().projects[0].name, "alpha");
  const set = await app.inject({ method: "PUT", url: "/projects/example-user/alpha/next", headers: goodHeader, payload: { text: "Ship the page" } });
  assert.equal(set.json().next.text, "Ship the page");
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/projects", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "PUT", url: "/projects/example-user/alpha/next", payload: { text: "x" }, ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).statusCode, 404, "only while it's open");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "projects", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.kind, page.projects[0].name, page.projects[0].next, page.projects[0].todos.items], ["projects", "alpha", "Ship the page", ["A private todo"]]);
  mode = "guest";
  const guest = JSON.stringify((await app.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).json().details);
  for (const hidden of ["alpha", "Ship the page", "A private todo", "A private message"]) assert.ok(!guest.includes(hidden), hidden);
  const phone = JSON.stringify((await app.inject({ method: "GET", url: "/projects", headers: goodHeader })).json());
  for (const hidden of ["alpha", "Ship the page", "A private todo", "A private message"]) assert.ok(!phone.includes(hidden), `phone: ${hidden}`);
  assert.equal((await app.inject({ method: "GET", url: "/projects/example-user/alpha", headers: goodHeader })).statusCode, 403);
  const hiding = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, privatePages: ["projects"] } }, modes, projects, projectsNext });
  assert.equal((await hiding.inject({ method: "GET", url: "/wall/pages/projects", cookies: { wall_token: wallToken } })).statusCode, 403);
  assert.ok(!asked.includes("refresh") && !asked.includes("start"), "routes only read what the timer kept");
});

test("the project page's brain search needs PROJECTS_BRAIN and the hub's token, never the wall's, and is refused in guest mode", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const { projects, projectsNext } = await standProjects();
  const searched: string[] = [];
  const projectsBrain = { find: async (name: string) => (searched.push(name), { state: "ok" as const, words: [name], files: [{ path: "areas/alpha.md", lines: [{ line: 1, text: "alpha notes" }], more: false }], more: false, stopped: false }) };
  const url = "/projects/example-user/alpha/brain";
  const off = await buildRealApp({ logger: false, config: projectsOn, projects, projectsNext, projectsBrain });
  assert.equal((await off.inject({ method: "GET", url, headers: goodHeader })).statusCode, 404, "PROJECTS_BRAIN is off");
  const on = { ...projectsOn, projectsBrain: { on: true as const }, features: { ...projectsOn.features, modes: true } };
  const app = await buildRealApp({ logger: false, config: on, modes, projects, projectsNext, projectsBrain });
  const reply = await app.inject({ method: "GET", url, headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json().files[0].path], [200, "areas/alpha.md"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url, ...auth })).statusCode, 401);
  mode = "guest";
  assert.equal((await app.inject({ method: "GET", url, headers: goodHeader })).statusCode, 403);
  assert.deepEqual(searched, ["alpha"]);
});

test("GET /github never asks GitHub itself: before the server's timer runs a round it says GitHub is being read for the first time", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => lines.push(line) };
  const token = "github_pat_test_neverlogged_0123456789";
  const asked: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    asked.push(`${url} ${(init?.headers as Record<string, string>).authorization === `Bearer ${token}`}`);
    const path = new URL(url).pathname;
    if (path === "/user") return Response.json({ login: "secret-login" });
    if (path === "/user/repos") return Response.json([{ name: "secret-repo", owner: { login: "secret-login" }, private: true, default_branch: "main", description: "secret words" }]);
    if (path.endsWith("/pulls")) return Response.json([{ number: 1, title: "secret title" }]);
    if (path.endsWith("/actions/runs")) return Response.json({ workflow_runs: [{ name: "secret run", status: "completed", conclusion: "failure" }] });
    if (path.endsWith("/stats/commit_activity")) return new Response("{}", { status: 202 });
    return Response.json({ TypeScript: 10 });
  }) as typeof fetch;
  try {
    const app = await buildRealApp({ logger: { stream } as never, config: { ...githubOn, github: { on: true, token } } });
    assert.equal((await app.inject({ method: "GET", url: "/github", headers: goodHeader })).json().source.state, "failed", "nothing is read until the server's timer starts a round");
    assert.deepEqual(asked, []);
  } finally {
    globalThis.fetch = original;
  }
  assert.ok(!lines.join("\n").includes(token));
});

test("with WALL_MODE_LOOKS and MODES on, the wall's picture carries the mode's look, the coding look counts sessions, and the modes page opens and reads", async () => {
  const handed = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await handed.load(new Date("2026-11-27T12:00:00.000Z"));
  const working = createSessions();
  working.set("hub", "working", new Date());
  working.set("site", "waiting", new Date());
  const quiet = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined };
  const on = { ...config, wall: { ...config.wall, modeLooks: true } };
  const app = await buildRealApp({ logger: false, config: on, modes: handed, sessions: working, wallSources: quiet });
  const picture = (await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json();
  assert.deepEqual([picture.mode, picture.modeLooks], ["normal", { held: 0, sessions: null }]);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json();
  assert.deepEqual(listed.pages.find((page: { id: string }) => page.id === "modes"), { id: "modes", title: "The modes", say: ["show me the modes", "show me my modes", "show me the wall's modes"], private: false });
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "coding", by: "phone" } })).json().mode, "coding");
  const coding = await buildRealApp({ logger: false, config: on, modes: handed, sessions: working, wallSources: quiet });
  assert.deepEqual((await coding.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().modeLooks, { held: 0, sessions: { working: 1, waiting: 1 } }, "counts only, never a session's name");
  assert.equal((await coding.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "modes", by: "words" } })).statusCode, 200);
  const page = await coding.inject({ method: "GET", url: "/wall/pages/modes", cookies: { wall_token: wallToken } });
  assert.equal(page.statusCode, 200);
  const details = page.json().details;
  assert.deepEqual(Object.keys(details), ["kind", "mode", "since", "until", "held"]);
  assert.deepEqual([details.kind, details.mode, details.until, details.held], ["modes", "coding", null, 0]);
  assert.ok(!JSON.stringify(details).includes("hub") && !JSON.stringify(details).includes("site"));
  for (const url of ["/mode", "/sessions"]) assert.equal((await coding.inject({ method: "GET", url, cookies: { wall_token: wallToken } })).statusCode, 401, `the wall's token still can't read ${url}`);
  assert.equal((await coding.inject({ method: "POST", url: "/mode", headers: goodHeader, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  assert.equal((await coding.inject({ method: "GET", url: "/wall/pages/modes", cookies: { wall_token: wallToken } })).statusCode, 200, "the modes aren't private, so the page shows in guest mode unless it's put on the private list");
  const privateApp = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, privatePages: ["modes"] } }, modes: handed, sessions: working, wallSources: quiet });
  assert.equal((await privateApp.inject({ method: "GET", url: "/wall/pages/modes", cookies: { wall_token: wallToken } })).statusCode, 403);
});

test("with WALL_MODE_LOOKS off, or MODES off, the picture has no mode look and the modes page is left off the list and never opened", async () => {
  const handed = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await handed.load(new Date("2026-11-27T12:00:00.000Z"));
  const quiet = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined };
  for (const off of [config, { ...config, features: { ...config.features, modes: false }, wall: { ...config.wall, modeLooks: true } }]) {
    const app = await buildRealApp({ logger: false, config: off, modes: handed, wallSources: quiet });
    const picture = (await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json();
    assert.ok(!("modeLooks" in picture), "the picture is as it was before");
    const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json();
    assert.ok(!listed.pages.some((page: { id: string }) => page.id === "modes"), "Jarvis isn't told the modes page's words while it's off");
    assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "modes", by: "words" } })).json(), pageSwitchedOff);
    const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
    assert.equal(map.pages.find((page: { id: string }) => page.id === "modes").full, false);
  }
});

test("with WALL_REMEMBER on and REMINDERS on, the remember page is listed with show me my reminders, read only while it's open, and drops the words in guest mode", async () => {
  const kept = createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
  const soon = new Date(Date.now() + 20 * 60_000);
  await kept.add({ text: "Bins out", at: soon, repeat: null, urgent: false, kind: "reminder", mode: null }, new Date());
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const on = { ...config, wall: { ...config.wall, remember: true as const, notes: true } };
  const app = await buildRealApp({ logger: false, config: on, reminders: kept, modes, inboxDays: async () => ({ count: 2, days: ["2026-11-28", null] }) });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "remember"), { id: "remember", title: "What to remember", say: ["what do i need to remember", "show me my reminders", "show me what i need to remember"], private: false });
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "reminder").say, ["show me the reminders"], "the card gives its words to the page while it's on");
  const closed = await app.inject({ method: "GET", url: "/wall/pages/remember", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }]);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "remember", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/remember", cookies: { wall_token: wallToken } })).json().details;
  const items = page.columns.flatMap((column: { items: { text: string | null; next: boolean }[] }) => column.items);
  assert.deepEqual([page.kind, page.guest, items.length, items[0].text, items[0].next, page.notes], ["remember", false, 1, "Bins out", true, { state: "ok", count: 2, days: ["2026-11-28", null] }]);
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([map.pages.find((one: { id: string }) => one.id === "remember").full, map.pages.find((one: { id: string }) => one.id === "reminder").say], [true, "show me the reminders"]);
  mode = "guest";
  const guest = (await app.inject({ method: "GET", url: "/wall/pages/remember", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(guest.guest, true);
  assert.ok(!JSON.stringify(guest).includes("Bins"), "a guest sees the times, never the words");
  const hiding = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, privatePages: ["remember"] } }, reminders: kept, modes });
  assert.equal((await hiding.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "remember", by: "words" } })).statusCode, 403, "WALL_PRIVATE_PAGES can hide it whole");
  const hidingList = (await hiding.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(hidingList.find((one: { id: string }) => one.id === "reminder").say, ["show me my reminders", "show me the reminders"], "while it's private now, the reminder card keeps show me my reminders");
  assert.equal(hidingList.find((one: { id: string }) => one.id === "remember").private, true);
  const hidingMap = (await hiding.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.equal(hidingMap.pages.find((one: { id: string }) => one.id === "reminder").say, "show me my reminders");
  mode = "normal";
  assert.deepEqual((await hiding.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((one: { id: string }) => one.id === "reminder").say, ["show me the reminders"], "out of guest mode the page takes them again");
});

test("with WALL_REMEMBER off, or on with REMINDERS off, the remember page is quietly left off the list and the reminder card keeps its words", async () => {
  const kept = createReminders({ store: { load: async () => "missing", save: async () => {} }, send: async () => {} });
  for (const off of [config, { ...config, features: { ...config.features, reminders: false }, wall: { ...config.wall, remember: true as const } }]) {
    const app = await buildRealApp({ logger: false, config: off, reminders: kept });
    const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
    assert.ok(!listed.some((page: { id: string }) => page.id === "remember"));
    const card = listed.find((page: { id: string }) => page.id === "reminder");
    assert.deepEqual(card?.say, ["show me my reminders", "show me the reminders"]);
    assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "remember", by: "words" } })).json(), pageSwitchedOff);
    const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
    assert.deepEqual([map.pages.find((one: { id: string }) => one.id === "remember").full, map.pages.find((one: { id: string }) => one.id === "reminder").say], [false, "show me my reminders"]);
  }
});

test("with SPEND off, GET and POST /spend are 404s saying how to switch it on", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/spend", headers: goodHeader, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The spend watcher is switched off: set SPEND to on in api/.env" }]);
  }
});

test("with SPEND on, the hub's token tells and reads /spend, a warning goes through the given sender, and the wall's token can't do either", async () => {
  const sent: string[] = [];
  const app = await buildRealApp({ logger: false, config: { ...config, spend: { on: true } }, spendFile: join(await mkdtemp(join(tmpdir(), "hub-app-spend-")), "spend", "sent.json"), spendSend: async (notification) => void sent.push(notification.message) });
  const totals = { day: { date: "2026-11-29", usd: 5.5 }, week: { from: "2026-11-23", usd: 6 }, month: { month: "2026-11", usd: 7 }, limits: { day: 5, month: null } };
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/spend", payload: { ...totals, warn: { period: "day", percent: 100 } }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/spend", ...auth })).statusCode, 401);
  }
  assert.deepEqual(sent, []);
  const told = await app.inject({ method: "POST", url: "/spend", headers: goodHeader, payload: { ...totals, warn: { period: "day", percent: 100 } } });
  assert.deepEqual([told.statusCode, told.json(), sent.length], [200, { warned: true }, 1]);
  const again = await app.inject({ method: "POST", url: "/spend", headers: goodHeader, payload: { ...totals, warn: { period: "day", percent: 100 } } });
  assert.deepEqual([again.statusCode, again.json(), sent.length], [200, { warned: false, repeat: true }, 1]);
  assert.deepEqual((await app.inject({ method: "GET", url: "/spend", headers: goodHeader })).json().spend, totals);
});

test("with NOTIFY_BATCH off, GET /notify/held is a 404 saying how to switch it on, even when a batcher is passed in", async () => {
  const batcher = { load: async () => {}, take: () => false, tick: async () => {}, view: () => ({ minutes: 30, count: 0, titles: [], nextAt: null }) };
  for (const app of [await buildRealApp({ logger: false, config }), await buildRealApp({ logger: false, config, batcher })]) {
    const reply = await app.inject({ method: "GET", url: "/notify/held", headers: goodHeader });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Batching phone alerts is switched off: set NOTIFY_BATCH to on in api/.env" }]);
  }
});

test("with NOTIFY_BATCH on, the hub's token reads GET /notify/held and the wall's token can't", async () => {
  const shown = { minutes: 30, count: 1, titles: [{ at: "2026-11-29T12:00:00.000Z", title: "Deal: GPU" }], nextAt: "2026-11-29T12:30:00.000Z" };
  const batcher = { load: async () => {}, take: () => false, tick: async () => {}, view: () => shown };
  const app = await buildRealApp({ logger: false, config: { ...config, notifyBatch: { on: true, minutes: 30 } }, batcher });
  const reply = await app.inject({ method: "GET", url: "/notify/held", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/notify/held", ...auth })).statusCode, 401);
});

test("WALL_VOICE: the wall's token hears of and takes the newest clip of his voice but can't post one, the picture says voice only while on, and off the routes are gone", async () => {
  const wav = Buffer.alloc(44 + 4800);
  wav.write("RIFF", 0, "latin1");
  wav.writeUInt32LE(36 + 4800, 4);
  wav.write("WAVEfmt ", 8, "latin1");
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24_000, 24);
  wav.writeUInt32LE(48_000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36, "latin1");
  wav.writeUInt32LE(4800, 40);
  const on = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, voice: true } } });
  const asWall = { cookies: { wall_token: wallToken } };
  assert.equal((await on.inject({ method: "POST", url: "/wall/voice", ...asWall, headers: { "content-type": "audio/wav" }, payload: wav })).statusCode, 401, "the wall can't speak for him");
  assert.equal((await on.inject({ method: "POST", url: "/wall/voice", headers: { ...goodHeader, "content-type": "audio/wav" }, payload: wav })).statusCode, 409, "no wall is listening yet");
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/voice/next?after=-1", ...asWall })).json(), { seq: 0, clip: null });
  const posting = on.inject({ method: "POST", url: "/wall/voice", headers: { ...goodHeader, "content-type": "audio/wav" }, payload: wav });
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/voice/next?after=0", ...asWall })).json(), { seq: 1, clip: { ms: 100 } });
  assert.equal((await on.inject({ method: "GET", url: "/wall/voice/clip?seq=1", ...asWall })).statusCode, 200);
  assert.equal((await posting).json().seq, 1, "the post answers once the wall took the clip");
  assert.equal((await on.inject({ method: "GET", url: "/wall", ...asWall })).json().voice, true);
  assert.equal((await on.inject({ method: "POST", url: "/wall/voice/stop", ...asWall })).statusCode, 401, "the wall can't stop him either");
  assert.deepEqual((await on.inject({ method: "POST", url: "/wall/voice/stop", headers: goodHeader })).json(), { seq: 2 });
  const off = await buildRealApp({ logger: false, config });
  assert.equal((await off.inject({ method: "GET", url: "/wall", ...asWall })).json().voice, undefined, "off, the picture is as before");
  assert.equal((await off.inject({ method: "GET", url: "/wall/voice/next?after=0", ...asWall })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/voice", headers: { ...goodHeader, "content-type": "audio/wav" }, payload: wav })).statusCode, 404);
});

test("with NIGHTLY_TESTS off, GET /chores/nightly is a 404, the morning and the code page are as they were, even when a nightly is passed in", async () => {
  const view = { at: "04:00", day: "2026-11-30", fresh: true, state: "failed" as const, endedAt: "2026-11-30T04:10:30Z", failed: ["jarvis" as const], timedOut: false, missed: null };
  const nightly = { load: async () => {}, tick: async () => {}, view: () => view };
  const morning = createMorning({ settings: config.morning, store: { load: async () => "missing", save: async () => {} } });
  for (const app of [await buildRealApp({ logger: false, config, morning }), await buildRealApp({ logger: false, config, morning, nightly }), await buildRealApp({ logger: false, config: { ...config, nightly: { on: true, at: 240 }, features: { ...config.features, chores: false } }, morning, nightly })]) {
    const reply = await app.inject({ method: "GET", url: "/chores/nightly", headers: goodHeader });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The nightly tests are switched off: set NIGHTLY_TESTS to on in api/.env, with CHORES=on" }]);
    assert.ok(!("nightly" in (await app.inject({ method: "GET", url: "/morning", headers: goodHeader })).json()));
    assert.ok(!("nightly" in (await app.inject({ method: "GET", url: "/wall/pages/code", cookies: { wall_token: wallToken } })).json().details));
  }
});

test("with NIGHTLY_TESTS on, the hub's token reads GET /chores/nightly and the wall's can't; the morning and the code page carry the same view", async () => {
  const view = { at: "04:00", day: "2026-11-30", fresh: true, state: "failed" as const, endedAt: "2026-11-30T04:10:30Z", failed: ["jarvis" as const], timedOut: false, missed: null };
  const nightly = { load: async () => {}, tick: async () => {}, view: () => view };
  const morning = createMorning({ settings: config.morning, store: { load: async () => "missing", save: async () => {} } });
  const app = await buildRealApp({ logger: false, config: { ...config, nightly: { on: true, at: 240 } }, morning, nightly });
  const reply = await app.inject({ method: "GET", url: "/chores/nightly", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, view, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/chores/nightly", ...auth })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "GET", url: "/morning", headers: goodHeader })).json().nightly, view);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/code", cookies: { wall_token: wallToken } })).json().details.nightly, view);
  assert.equal((await app.inject({ method: "GET", url: "/chores/0123456789abcdef", headers: goodHeader })).statusCode, 404, "a chore's own id is still read as before");
  const picture = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${wallToken}` } })).json();
  assert.deepEqual(Object.keys(picture.morning ?? {}), ["phase", "at", "snoozedUntil"], "the wall's picture of the morning is unchanged");
});

test("with EXPLAIN off, /explain is a 404 saying how to switch it on, and POST /chores/explain is never a chore", async () => {
  const app = await buildRealApp({ logger: false, config, chores: createChores({ dir: join(tmpdir(), "hub-app-explain-b76-none") }) });
  const reply = await app.inject({ method: "POST", url: "/explain", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Explaining is switched off: set EXPLAIN to on in api/.env (it needs CHORES=on and the runner)" }]);
  assert.equal((await app.inject({ method: "GET", url: "/explain/latest", headers: goodHeader })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/chores/explain", headers: goodHeader })).statusCode, 400, "only POST /explain asks, with its facts");
  assert.equal("explain" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false, "so the phone page never asks GET /explain/latest");
});

test("with EXPLAIN on, the hub's token asks and the facts are states only, and the wall's token can't ask or read", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hub-app-explain-b76-"));
  const { mkdir, readdir, readFile } = await import("node:fs/promises");
  await mkdir(join(dir, "requests"));
  await mkdir(join(dir, "results"));
  const app = await buildRealApp({ logger: false, config: { ...config, explain: { on: true } }, explainDir: dir, status: async () => ({ uptimeSeconds: 3600, memoryTotalMB: 8000, memoryAvailableMB: 3000, diskTotalGB: 200, diskAvailableGB: 150 }), wallSources: { doctor: async () => ({ state: "warn", summary: "1 thing to look at", checkedAt: "2026-11-29T12:00:00.000Z", checks: [{ name: "Disk", state: "warn", detail: "a detail with words", next: "something to try" }] }) } });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/explain", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/explain/latest", ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().explain, true, "so the phone page asks for the latest");
  const asked = await app.inject({ method: "POST", url: "/explain", headers: goodHeader });
  assert.equal(asked.statusCode, 200);
  const { id } = asked.json() as { id: string };
  assert.match(id, /^[0-9a-f]{16}$/);
  assert.deepEqual((await readdir(join(dir, "requests"))).sort(), [`${id}.facts`, `${id}.job`]);
  const facts = (await readFile(join(dir, "requests", `${id}.facts`), "utf8")).trim().split("\n");
  assert.ok(facts.length > 3);
  for (const line of facts) assert.match(line, /^(check|tile|card|switch) [a-z0-9-]{1,40} (ok|warn|problem|off|on|unchecked|unknown)$/);
  assert.ok(facts.includes("switch chores on"));
  assert.ok(facts.includes("check disk warn"), "the server check's states are in");
  assert.ok(facts.includes("card health-page warn"), "and the health page's");
  assert.ok(!facts.join(" ").includes("words"), "never a check's words");
  assert.equal((await app.inject({ method: "GET", url: `/explain/${id}`, headers: goodHeader })).json().state, "waiting");
  assert.deepEqual((await app.inject({ method: "GET", url: "/explain/latest", headers: goodHeader })).json(), { latest: null });
});

test("with BACKUP_DRILL off, GET /backup-drill is a 404 saying how to switch it on, the drill is never read and the security page and alerts are as before", async () => {
  let asked = 0;
  const drill = { read: async () => (asked++, Promise.reject(new Error("never read"))), problems: () => (asked++, [{ code: "backup-drill-failed" as const, message: "never shown" }]) };
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const app = await buildRealApp({ logger: false, config, drill, wallSources: sources, bootTime: async () => null });
  const reply = await app.inject({ method: "GET", url: "/backup-drill", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The restore drill's result is switched off: set BACKUP_DRILL to on in api/.env" }]);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/security", cookies: { wall_token: wallToken } })).json();
  assert.ok(!JSON.stringify(page).includes("Restore drill"));
  const alerts = (await app.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json();
  assert.ok(!JSON.stringify(alerts).includes("drill"));
  assert.equal(asked, 0);
});

test("with BACKUP_DRILL on, the hub's token reads GET /backup-drill and the wall's can't; the security page shows the drill after the last backup, and a failed drill is an alert", async () => {
  let asked = 0;
  const failedDrill = { source: { state: "ok" as const, why: null }, checkedAt: "2026-12-01T05:00:12.000Z", result: "fail" as const, bytes: 12, step: "compare" as const, stale: false };
  const drill = { read: async () => (asked++, failedDrill), problems: () => [{ code: "backup-drill-failed" as const, message: "The last backup restore drill failed: the restored copy didn't match the original." }] };
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const app = await buildRealApp({ logger: false, config: { ...config, drill: { on: true } }, drill, wallSources: sources, bootTime: async () => null });
  const reply = await app.inject({ method: "GET", url: "/backup-drill", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, failedDrill, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/backup-drill", ...auth })).statusCode, 401);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/security", cookies: { wall_token: wallToken } })).json().details;
  const running = page.cards.find((card: { id: string }) => card.id === "running");
  assert.deepEqual(running.rows.map((row: { k: string }) => row.k), ["Last backup", "Restore drill", "Server running since", "The hub running since"]);
  assert.deepEqual(running.rows[1], { k: "Restore drill", v: "Failed \u00b7 Tue 1 Dec", tone: "warn" });
  assert.equal(running.look, true);
  const alerts = (await app.inject({ method: "GET", url: "/system/alerts", headers: goodHeader })).json();
  assert.deepEqual(alerts.problems.at(-1), { code: "backup-drill-failed", message: "The last backup restore drill failed: the restored copy didn't match the original." });
  assert.equal(asked, 2);
});

test("with PATTERNS off, /patterns and its posts are 404s saying how to switch it on", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const [method, url] of [["GET", "/patterns"], ["POST", "/patterns/offered"], ["POST", "/patterns/accept"]] as const) {
    const reply = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? { key: "bedtime" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Patterns are switched off: set PATTERNS to on in api/.env" }]);
  }
});

test("with PATTERNS on, only the hub's token reads and posts /patterns: the wall's token gets nothing", async () => {
  const seen: string[] = [];
  const patterns = {
    load: async () => {},
    sync: async () => 0,
    view: () => ({ offerable: false, blocked: null, patterns: [], offered: null, since: "2026-11-29", days: 0 }),
    offer: async (key: string) => (seen.push(`offer ${key}`), { offered: key }),
    accept: async (key: string) => (seen.push(`accept ${key}`), { done: "set the reminder 0000000e" }),
  };
  const events = { post: () => null, load: async () => {}, answer: () => ({ day: "2026-11-29", seq: 0, all: true, events: [], more: 0 }), waitForChange: async () => {}, previous: () => [], waiters: () => 0 };
  const app = await buildRealApp({ logger: false, config: { ...config, patterns: { on: true } }, patterns, events });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/patterns", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/patterns/offered", payload: { key: "bedtime" }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/patterns/accept", payload: { key: "bedtime" }, ...auth })).statusCode, 401);
  }
  assert.deepEqual(seen, []);
  assert.equal((await app.inject({ method: "GET", url: "/patterns", headers: goodHeader })).json().since, "2026-11-29");
  assert.deepEqual((await app.inject({ method: "POST", url: "/patterns/offered", headers: goodHeader, payload: { key: "bedtime" } })).json(), { offered: "bedtime" });
  assert.deepEqual((await app.inject({ method: "POST", url: "/patterns/accept", headers: goodHeader, payload: { key: "bedtime" } })).json(), { done: "set the reminder 0000000e" });
  assert.deepEqual(seen, ["offer bedtime", "accept bedtime"]);
});

const memoryBeszel = { ...config.beszel, on: true, user: "hub@example.org", password: "fake-beszel-pass" };
const memoryShown = { source: { state: "ok" as const, why: null }, host: { name: "your-server", status: "up" as const, cpu: 10, memoryPct: 80, diskPct: 40, load: null, hottest: null, temperatures: [], uptimeSeconds: 60, updates: null, agent: null, seenAt: "2026-11-28T11:59:40.000Z", swap: { totalMB: 2048, usedMB: 1900 } }, containers: [{ name: "jellyfin", health: "none" as const, status: "Up", cpu: 1, memoryMB: 900, image: "x", seenAt: "2026-11-28T11:59:40.000Z" }], dropped: 0, stale: 0 };

test("with MEMORY_WATCH off, GET /memory-watch is a 404 and the memory page isn't listed or opened, even with Beszel on", async () => {
  for (const on of [config, { ...config, beszel: memoryBeszel }]) {
    const app = await buildRealApp({ logger: false, config: on, beszel: { read: async () => memoryShown } });
    const reply = await app.inject({ method: "GET", url: "/memory-watch", headers: goodHeader });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The memory watch is switched off: set MEMORY_WATCH (and SERVER_BESZEL) to on in api/.env" }]);
    const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id);
    assert.ok(!listed.includes("memory") && listed.includes("server"));
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "memory", by: "words" } })).statusCode, 404);
  }
});

test("with MEMORY_WATCH on, the hub's token reads GET /memory-watch, the wall's can't, and the wall reads the memory page only while it's open", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, beszel: memoryBeszel, memoryWatch: { on: true } }, beszel: { read: async () => memoryShown } });
  const reply = await app.inject({ method: "GET", url: "/memory-watch", headers: goodHeader });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.deepEqual([reply.json().swapState, reply.json().top[0].name, reply.json().swap.pct], ["high", "jellyfin", 92.8]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/memory-watch", ...auth })).statusCode, 401);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "memory" && page.title === "What's using the memory"));
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/memory", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "memory", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/memory", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.kind, page.memoryPct, page.top.length, page.containersMB], ["memory", 80, 1, 900]);
});

test("with MISSION off, GET /mission is a 404 saying how to switch it on, the lab's reports are never read and mission control isn't a page", async () => {
  let asked = 0;
  const app = await buildRealApp({ logger: false, config, mission: { read: async () => (asked++, Promise.reject(new Error("never read"))) } });
  const reply = await app.inject({ method: "GET", url: "/mission", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Mission control is switched off: set MISSION to on in api/.env" }]);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "mission"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mission", by: "words" } })).statusCode, 404);
  assert.equal(asked, 0);
});

test("with MISSION on, the hub's token reads GET /mission, the wall's can't, and the wall reads mission control only while it's open", async () => {
  const empty = { source: { state: "empty" as const, why: null }, pulled: null, tries: [], nights: [], skipped: 0, needsYou: [], slept: { from: "2026-11-30T18:00:00.000Z", to: "2026-12-01T07:30:00.000Z", tries: 0, patchesTested: 0, patchesApplied: 0, suites: 0, suitesPassed: 0, nights: 0, tasks: 0, patchesMade: 0, needsYou: 0 }, at: "2026-12-01T07:30:00.000Z" };
  const app = await buildRealApp({ logger: false, config: { ...config, mission: { on: true } }, mission: { read: async () => empty } });
  const reply = await app.inject({ method: "GET", url: "/mission", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/mission", ...auth })).statusCode, 401);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "mission" && page.title === "Mission control"));
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/mission", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mission", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/mission", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.kind, page.guest, page.source.state, page.latest, page.night], ["mission", false, "empty", null, null]);
});

test("with DECK off, GET /deck and POST /deck/press are 404s saying how to switch it on", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const [method, url] of [["GET", "/deck"], ["POST", "/deck/press"]] as const) {
    const reply = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? { button: "back" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The deck is switched off: set DECK to on in api/.env" }]);
  }
});

test("with DECK on, the hub's token counts presses and reads them with the deck's size, and the wall's token can do neither", async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const deckFile = join(await mkdtemp(join(tmpdir(), "b86app-")), "presses.json");
  const app = await buildRealApp({ logger: false, config: { ...config, deck: { on: true, keys: 32 } }, deckFile });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "POST", url: "/deck/press", payload: { button: "back" }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "GET", url: "/deck", ...auth })).statusCode, 401);
  }
  const pressed = await app.inject({ method: "POST", url: "/deck/press", headers: goodHeader, payload: { button: "page-weather" } });
  assert.deepEqual([pressed.statusCode, pressed.json()], [200, { button: "page-weather", presses: 1, saved: true }]);
  const view = (await app.inject({ method: "GET", url: "/deck", headers: goodHeader })).json();
  assert.deepEqual([view.keys, view.model, view.columns, view.rows, view.total, view.most], [32, "XL", 8, 4, 1, [{ button: "page-weather", presses: 1 }]]);
});

test("MUSIC_BARS: off, the loudness routes are a 404 and the picture is as before; on with WALL_MUSIC, Jarvis's token posts a level, the wall's token only reads it, and it's given only while he says ears is unmuted", async () => {
  const off = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, music: true } } });
  assert.equal((await off.inject({ method: "GET", url: "/wall/loudness", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/wall/loudness", headers: goodHeader, payload: { level: 5 } })).statusCode, 404);
  assert.equal("musicBars" in (await off.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json(), false);
  const noMusic = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, music: false, musicBars: true } } });
  assert.equal((await noMusic.inject({ method: "GET", url: "/wall/loudness", cookies: { wall_token: wallToken } })).statusCode, 404, "without WALL_MUSIC there are no bars to move");
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, music: true, musicBars: true } } });
  assert.equal((await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json().musicBars, true);
  const report = (muted: boolean | null) => app.inject({ method: "POST", url: "/wall/jarvis", headers: goodHeader, payload: { activity: "waiting", muted, heard: null, said: null } });
  const read = async () => (await app.inject({ method: "GET", url: "/wall/loudness", cookies: { wall_token: wallToken } })).json();
  const post = (level: number | null, auth: Record<string, unknown> = { headers: goodHeader }) => app.inject({ method: "POST", url: "/wall/loudness", payload: { level }, ...auth });
  assert.deepEqual((await post(40)).json(), { wanted: false }, "no screen has asked yet");
  assert.deepEqual(await read(), { level: null }, "Jarvis hasn't said ears is unmuted, so it counts as muted");
  await report(false);
  assert.deepEqual((await post(40)).json(), { wanted: true });
  assert.deepEqual(await read(), { level: 40 });
  await report(true);
  assert.deepEqual(await read(), { level: null }, "muted means muted");
  await report(false);
  assert.deepEqual(await read(), { level: null }, "the level from before the mute is gone");
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await post(9, auth)).statusCode, 401, "the wall's token never posts");
  for (const payload of [{ level: 101 }, { level: -1 }, { level: 1.5 }, { level: "5" }, { level: 5, words: "x" }, {}, []]) assert.equal((await app.inject({ method: "POST", url: "/wall/loudness", headers: goodHeader, payload })).statusCode, 400, JSON.stringify(payload));
});

test("GET /nfc is a 404 until NFC is on, then needs the hub's token and never the wall's", async () => {
  const off = await buildRealApp({ logger: false, config });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/nfc", headers: goodHeader })).statusCode], [404]);
  const app = await buildRealApp({ logger: false, config: { ...config, nfc: { on: true } } });
  const reply = await app.inject({ method: "GET", url: "/nfc", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json().flows], [200, ["up", "leave", "bedtime"]]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/nfc", ...auth })).statusCode, 401);
  const listed = (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json();
  assert.equal(listed.nfc, true);
  assert.equal(Object.keys(listed).filter((name) => name !== "nfc").length, 23, "not a feature or a switch chore, so the runner's list doesn't change");
});

test("with DOG_LOG off, /dogs is a 404 saying how to switch it on and the features list is as it was", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const method of ["GET", "POST"] as const) {
    const reply = await app.inject({ method, url: "/dogs", headers: goodHeader, payload: method === "POST" ? { what: "fed", by: "phone" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The dog log is switched off: set DOG_LOG to on in api/.env" }]);
  }
  assert.equal("dogLog" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
});

test("with DOG_LOG on, the features list says so, and the wall's token can neither read nor write the dog log", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, dogLog: { on: true } } });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().dogLog, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/dogs", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/dogs", payload: { what: "fed", by: "phone" }, ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/dogs", headers: goodHeader, payload: { what: "bathed", by: "phone" } })).statusCode, 400);
});

test("without a lab notebook, every /notebook route is a 404 that says so, the features list is as it was and the wall has no notebook page", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, preact: true } } });
  for (const [method, url] of [["GET", "/notebook"], ["POST", "/notebook"], ["POST", "/notebook/search"], ["GET", "/notebook/photos/0123456789abcdef"], ["POST", "/notebook/0123456789ab/brain"], ["DELETE", "/notebook/0123456789ab"]] as const) {
    const reply = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The lab notebook is switched off" }], `${method} ${url}`);
  }
  assert.equal("labNotebook" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "notebook"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "notebook", by: "words" } })).statusCode, 404);
});

test("with LAB_NOTEBOOK on, the hub's token logs and reads, the wall's token only reads photos (never in guest mode) and the page's details, and the page needs WALL_PREACT too", async () => {
  const { mkdtemp, readdir, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createNotebook } = await import("./modules/notebook/book.js");
  const { madeJpeg } = await import("./modules/notebook/stand-in.js");
  const dir = await mkdtemp(join(tmpdir(), "app-notebook-"));
  const inbox = await mkdtemp(join(tmpdir(), "app-notebook-inbox-"));
  try {
    let mode = "normal";
    const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
    const notebook = createNotebook({ folder: dir });
    const app = await buildRealApp({ logger: false, config: { ...config, labNotebook: { on: true }, wall: { ...config.wall, preact: true } }, modes, notebook, notebookInbox: inbox });
    assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().labNotebook, true);
    const entry = (await app.inject({ method: "POST", url: "/notebook", headers: goodHeader, payload: { kind: "board", title: "Blink board", notes: "Dim" } })).json().entry;
    const photo = (await app.inject({ method: "POST", url: `/notebook/${entry.id}/photos`, headers: { ...goodHeader, "content-type": "image/jpeg" }, payload: madeJpeg() })).json().photo;
    assert.equal((await app.inject({ method: "POST", url: `/notebook/${entry.id}/brain`, headers: goodHeader })).statusCode, 201);
    assert.equal((await readdir(inbox)).length, 1);
    for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
      assert.equal((await app.inject({ method: "GET", url: "/notebook", ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "POST", url: "/notebook/search", payload: { query: "blink" }, ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "POST", url: "/notebook", payload: { kind: "board", title: "x", notes: "" }, ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "DELETE", url: `/notebook/${entry.id}`, ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "POST", url: `/notebook/${entry.id}/brain`, ...auth })).statusCode, 401);
    }
    assert.equal((await app.inject({ method: "GET", url: `/notebook/photos/${photo}`, cookies: { wall_token: wallToken } })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: `/notebook/photos/${photo}` })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "notebook", by: "words" } })).statusCode, 200);
    const details = (await app.inject({ method: "GET", url: "/wall/pages/notebook", cookies: { wall_token: wallToken } })).json().details;
    assert.deepEqual([details.kind, details.count, details.entries[0].title, details.entries[0].photo], ["notebook", 1, "Blink board", photo]);
    mode = "guest";
    const guest = (await app.inject({ method: "GET", url: "/wall/pages/notebook", cookies: { wall_token: wallToken } })).json().details;
    assert.deepEqual([guest.guest, guest.entries], [true, []]);
    assert.equal((await app.inject({ method: "GET", url: `/notebook/photos/${photo}`, cookies: { wall_token: wallToken } })).statusCode, 403);
    assert.equal((await app.inject({ method: "GET", url: "/notebook", headers: goodHeader })).statusCode, 403, "in guest mode the list isn't read");
    assert.equal((await app.inject({ method: "POST", url: "/notebook/search", headers: goodHeader, payload: { query: "blink" } })).statusCode, 403, "in guest mode the notebook isn't searched");
    mode = "normal";
    const plain = await buildRealApp({ logger: false, config: { ...config, labNotebook: { on: true } }, modes, notebook });
    assert.equal((await plain.inject({ method: "GET", url: "/notebook", headers: goodHeader })).statusCode, 200, "the notebook itself doesn't need the wall");
    assert.equal((await plain.inject({ method: "GET", url: `/notebook/photos/${photo}`, headers: goodHeader })).statusCode, 200, "the hub's token reads photos without WALL_PREACT");
    for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }]) assert.equal((await plain.inject({ method: "GET", url: `/notebook/photos/${photo}`, ...auth })).statusCode, 401, "without WALL_PREACT the wall's token reads no photo");
    assert.equal((await plain.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "notebook", by: "words" } })).statusCode, 404, "the page is Preact only, so it needs WALL_PREACT=on");
    const noUpload = await buildRealApp({ logger: false, config: { ...config, labNotebook: { on: true }, features: { ...config.features, memoryUpload: false } }, modes, notebook, notebookInbox: inbox });
    assert.deepEqual((await noUpload.inject({ method: "POST", url: "/notebook/ffffffffffff/brain", headers: goodHeader })).json(), { error: "Sending to the brain's inbox is switched off" });
  } finally {
    await rm(dir, { recursive: true, force: true });
    await rm(inbox, { recursive: true, force: true });
  }
});

test("with PARTY off, every /party route is a 404 saying how to switch it on, the features list is as it was and the wall has no party page", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, preact: true } } });
  for (const [method, url] of [["GET", "/party"], ["POST", "/party/start"], ["POST", "/party/skip"], ["POST", "/party/playlist"], ["DELETE", "/party/games/00000001"]] as const) {
    const reply = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Party mode is switched off: set PARTY to on in api/.env" }], `${method} ${url}`);
  }
  assert.equal("party" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "party"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "party", by: "words" } })).statusCode, 404);
});

test("with PARTY on, the hub's token runs the party, the wall's token reads only the page's details (guest mode too), the page needs WALL_PREACT, and the console's game is tracked", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createParty } = await import("./modules/party/party.js");
  const dir = await mkdtemp(join(tmpdir(), "app-party-"));
  try {
    let mode = "normal";
    const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
    const party = createParty({ file: join(dir, "party.json") });
    const playing = { active: true, playing: true, item: { kind: "track", name: "Neon Harbour", by: ["Paper Satellites"], album: null, uri: "spotify:track:0123456789abcdefghijkl", durationMs: 200_000 }, progressMs: 1000, device: null, shuffle: null, repeat: null, context: null };
    const client = { playing: async () => playing, queue: async () => ({ current: playing.item, next: [] }) };
    const spotify = { auth: {}, client } as unknown as SpotifyParts;
    const xbox = { read: () => ({ platform: "xbox", source: { state: "ok" }, at: null, online: "online", playing: { id: "1", name: "Rocket League", detail: null, since: null }, recent: [], achievements: [], budget: { perHour: 100, usedLastHour: 0 } }) } as never;
    const app = await buildRealApp({ logger: false, config: { ...config, party: { on: true, lights: false }, xbox: { on: true, key: "test-xbox-key-0123456789abcdef" }, wall: { ...config.wall, preact: true } }, modes, party, spotify, xbox, partyEveryMs: 20 });
    assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().party, true);
    for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
      assert.equal((await app.inject({ method: "GET", url: "/party", ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "POST", url: "/party/start", payload: {}, ...auth })).statusCode, 401);
      assert.equal((await app.inject({ method: "POST", url: "/party/skip", payload: {}, ...auth })).statusCode, 401);
    }
    assert.equal((await app.inject({ method: "POST", url: "/party/start", headers: goodHeader, payload: { guests: 4 } })).statusCode, 200);
    const partyNow = async () => (await app.inject({ method: "GET", url: "/party", headers: goodHeader })).json();
    let page = await partyNow();
    for (let tries = 0; tries < 3_000 && (page.songs?.count !== 1 || page.playing?.name !== "Rocket League"); tries++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      page = await partyNow();
    }
    assert.deepEqual([page.on, page.guests, page.music.playing.song], [true, 4, "Neon Harbour"]);
    assert.equal(page.songs.count, 1, "the song playing was heard while the party's on");
    assert.deepEqual([page.playing?.name, page.playing?.by], ["Rocket League", "console"], "the Xbox's game was tracked while the party's on");
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "party", by: "words" } })).statusCode, 200);
    const details = (await app.inject({ method: "GET", url: "/wall/pages/party", cookies: { wall_token: wallToken } })).json().details;
    assert.deepEqual([details.kind, details.guests, details.songs, details.music.playing.song], ["party", 4, 1, "Neon Harbour"]);
    mode = "guest";
    const guest = (await app.inject({ method: "GET", url: "/wall/pages/party", cookies: { wall_token: wallToken } })).json().details;
    assert.equal(guest.kind, "party", "the party page is made to be guest-safe, so guest mode shows it as it is");
    mode = "normal";
    const plain = await buildRealApp({ logger: false, config: { ...config, party: { on: true, lights: false }, features: { ...config.features, spotify: false } }, modes, party });
    assert.equal((await plain.inject({ method: "GET", url: "/party", headers: goodHeader })).json().music, null, "with Spotify off the party has no music");
    assert.equal((await plain.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "party", by: "words" } })).statusCode, 404, "the page is Preact only, so it needs WALL_PREACT=on");
    await plain.close();
    await app.close();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("PARTY_LIGHTS hands the party's start and end to the lights, and with it off the lights never hear of a party", async () => {
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = await mkdtemp(join(tmpdir(), "app-party-lights-"));
  try {
    for (const lights of [true, false]) {
      const lit: boolean[] = [];
      const app = await buildRealApp({ logger: false, config: { ...config, party: { on: true, lights }, features: { ...config.features, spotify: false } }, partyFile: join(dir, `party-${lights}.json`), partyLights: (on) => lit.push(on) });
      assert.equal((await app.inject({ method: "POST", url: "/party/start", headers: goodHeader, payload: { guests: 3 } })).statusCode, 200);
      assert.equal((await app.inject({ method: "POST", url: "/party/guests", headers: goodHeader, payload: { guests: 4 } })).statusCode, 200);
      assert.equal((await app.inject({ method: "POST", url: "/party/end", headers: goodHeader, payload: {} })).statusCode, 200);
      assert.deepEqual(lit, lights ? [true, false] : [], `PARTY_LIGHTS ${lights ? "on" : "off"}`);
      await app.close();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("without the parts drawer, /parts is a 404 that says so and the features list is as it was", async () => {
  const app = await buildRealApp({ logger: false, config });
  for (const [method, url] of [["GET", "/parts"], ["POST", "/parts"], ["POST", "/parts/lookup"]] as const) {
    const reply = await app.inject({ method, url, headers: goodHeader, payload: method === "POST" ? { name: "LED" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The parts drawer is switched off" }]);
  }
  assert.equal("parts" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
});

test("with PARTS on, the features list says so, the hub's token reads the drawer, and the wall's token can neither read nor change it", async () => {
  const { mkdtemp } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { createDrawer } = await import("./modules/parts/drawer.js");
  const parts = createDrawer({ file: join(await mkdtemp(join(tmpdir(), "p156-app-")), "parts.json") });
  const app = await buildRealApp({ logger: false, config: { ...config, parts: { deals: false } }, parts });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().parts, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/parts", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/parts", payload: { name: "LED" }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/parts/lookup", payload: { code: "1" }, ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/parts", headers: goodHeader, payload: { name: "LED" } })).statusCode, 201);
  assert.equal((await app.inject({ method: "GET", url: "/parts", headers: goodHeader })).json().kinds, 1);
});

test("with OFFICE_DAYS empty, /office-days is a 404 even when office days are passed in; set, the hub's token reads and changes it and the wall's token can't", async () => {
  const { createOfficeDays } = await import("./modules/office/days.js");
  const office = createOfficeDays({ settings: { days: ["tue"] }, store: { load: async () => "missing", save: async () => {} } });
  const off = await buildRealApp({ logger: false, config, office });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/office-days", headers: goodHeader })).statusCode], [404]);
  const app = await buildRealApp({ logger: false, config: { ...config, officeDays: { days: ["tue"] } }, office });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/office-days", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/office-days/one-off", payload: { when: "tomorrow", office: true }, ...auth })).statusCode, 401);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/office-days", headers: goodHeader })).json().days, ["tue"]);
  assert.equal((await app.inject({ method: "POST", url: "/office-days/one-off", headers: goodHeader, payload: { when: "tomorrow", office: true } })).json().day.office, true);
  const quiet = await buildRealApp({ logger: false, config: { ...config, officeDays: { days: ["tue"] }, features: { ...config.features, trainAlerts: false } }, office });
  assert.equal((await quiet.inject({ method: "POST", url: "/office-days/one-off", headers: goodHeader, payload: { when: "tomorrow", office: true } })).json().trains, false, "train alerts off: no watching promised");
  const alerting = await buildRealApp({ logger: false, config: { ...config, officeDays: { days: ["tue"] }, trainAlerts: { ...config.trainAlerts, days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] } }, office });
  assert.equal((await alerting.inject({ method: "POST", url: "/office-days/one-off", headers: goodHeader, payload: { when: "tomorrow", office: true } })).json().trains, true);
});

test("with LEAVE_NUDGE on, On my way is taken without the change watch and stops the nudge, GET /trains/leave reads it, and the wall's picture gets its countdown; off, both routes are 404s", async () => {
  const { createOnBoard } = await import("./modules/trains/change-watch.js");
  const { withLeaveTap } = await import("./modules/trains/leave.js");
  const stops: string[] = [];
  const due = new Date(Date.now() + 30 * 60_000).toISOString();
  const view = { state: "waiting" as const, day: "2026-12-01", usual: "07:14", train: "07:14", expected: "07:14", platform: null, usualCancelled: false, leaveAt: "07:02", lastCall: null, stoppedBy: null, board: "live" as const };
  const nudge = { see: () => {}, tick: async () => "waiting" as const, stop: (by: string) => void stops.push(by), watchHome: () => {}, load: async () => {}, view: () => view, timer: (_now: Date, oneOff: boolean) => ({ text: "Leave for the 07:14", due, from: due, ...(oneOff ? { timer: true as const } : {}) }) };
  const onBoard = withLeaveTap(createOnBoard(), nudge);
  const off = await buildRealApp({ logger: false, config, onBoard, leave: nudge });
  assert.equal((await off.inject({ method: "GET", url: "/trains/leave", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/trains/on-board", headers: goodHeader })).statusCode, 404);
  assert.deepEqual((await off.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).json().timers, []);
  const on = { ...config, leave: { nudge: true, train: "07:14", walk: 12, spare: 0, link: null } };
  const app = await buildRealApp({ logger: false, config: on, onBoard, leave: nudge });
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/trains/leave", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/trains/on-board", ...auth })).statusCode, 401);
  }
  assert.deepEqual((await app.inject({ method: "GET", url: "/trains/leave", headers: goodHeader })).json(), view);
  assert.equal((await app.inject({ method: "POST", url: "/trains/on-board", headers: goodHeader })).statusCode, 200);
  assert.deepEqual(stops, ["tap"]);
  assert.equal(onBoard.peek(new Date())?.leaves, "07:14", "the tap names the nudge's train");
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${config.wall.token}` } })).json().timers, [{ text: "Leave for the 07:14", due, from: due }]);
});

const devicesShown: DevicesPage = { kind: "devices", guest: false, scout: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", ping: "off", pingWhy: null, answered: null, others: [] }, counts: { known: 1, online: 1, newToday: 0, named: 1 }, devices: [{ id: "0123456789ab", name: "Xbox", named: true, kind: "console", online: true, firstSeen: "2026-11-28T12:00:00.000Z", lastSeen: "2026-11-29T12:00:00.000Z", today: "000000000000100000000000", days: [], ip: "192.168.50.40", mac: "00:1a:2b:00:11:33", random: false }] };

function standDevices() {
  const asked: unknown[] = [];
  const tracker: Devices = {
    check: async () => void asked.push("check"),
    page: async (guest) => (asked.push(["page", guest]), guest ? { ...devicesShown, guest, devices: devicesShown.devices.map((device) => ({ ...device, ip: null, mac: null, random: null, firstSeen: null, lastSeen: null, today: null })) } : devicesShown),
    name: async (id, name, kind) => (asked.push(["name", id, name, kind]), "ok"),
  };
  return { tracker, asked };
}

const devicesOn = { ...config, devices: { on: true, ping: false } };

test("with DEVICES off, GET /devices and naming are 404s, and the devices page isn't listed or opened", async () => {
  const { tracker, asked } = standDevices();
  const app = await buildRealApp({ logger: false, config, devices: tracker });
  assert.equal((await app.inject({ method: "GET", url: "/devices", headers: goodHeader })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/devices/0123456789ab/name", headers: goodHeader, payload: { name: "Xbox" } })).statusCode, 404);
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id);
  assert.ok(!listed.includes("devices"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "devices", by: "words" } })).statusCode, 404);
  assert.deepEqual(asked, []);
});

test("with DEVICES on, the hub's token reads and names devices, the wall's token can't, and the wall reads the page only while it's open", async () => {
  const { tracker, asked } = standDevices();
  const app = await buildRealApp({ logger: false, config: devicesOn, devices: tracker });
  const reply = await app.inject({ method: "GET", url: "/devices", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [200, devicesShown]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/devices", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/devices/0123456789ab/name", payload: { name: "x" }, ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/devices/0123456789ab/name", headers: goodHeader, payload: { name: "Xbox", kind: "console" } })).statusCode, 200);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "devices" && page.title === "Every device"));
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/devices", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "devices", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/devices", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual(page, devicesShown);
  assert.deepEqual(asked, [["page", false], ["name", "0123456789ab", "Xbox", "console"], ["page", false]]);
});

test("in guest mode GET /devices and the wall's page carry no addresses, and WALL_PRIVATE_PAGES can hide the page", async () => {
  const modes = { view: () => ({ mode: "guest" }), set: () => ({}) } as unknown as Modes;
  const { tracker, asked } = standDevices();
  const on = { ...devicesOn, features: { ...devicesOn.features, modes: true } };
  const app = await buildRealApp({ logger: false, config: on, modes, devices: tracker });
  const reply = (await app.inject({ method: "GET", url: "/devices", headers: goodHeader })).json();
  assert.doesNotMatch(JSON.stringify(reply), /192\.168|00:1a/);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "devices", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/devices", cookies: { wall_token: wallToken } })).json().details;
  assert.doesNotMatch(JSON.stringify(page), /192\.168|00:1a/);
  assert.deepEqual(asked, [["page", true], ["page", true]]);
  const hiding = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, privatePages: ["devices"] } }, modes, devices: tracker });
  assert.equal((await hiding.inject({ method: "GET", url: "/wall/pages/devices", cookies: { wall_token: wallToken } })).statusCode, 403);
});

const explorerShown: ExplorerPage = { kind: "explorer", guest: false, everyMinutes: 60, lastLooked: "2026-11-29T12:00:00.000Z", looks: { mdns: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", asked: 2, heard: 1, cut: false }, ssdp: { state: "ok", why: null, at: "2026-11-29T12:00:00.000Z", asked: 1, heard: 0, cut: false } }, counts: { devices: 1, services: 1, couldUse: 1 }, devices: [{ deviceId: null, name: "Front Room TV", named: false, kind: null, ip: "192.168.50.40", uses: ["cast"], note: "Could cast to it: Google Cast or AirPlay", services: [{ from: "mdns", type: "_googlecast._tcp", what: "Google Cast", use: "cast", name: "Front Room TV", detail: "Example TV" }] }], more: 0 };

function standExplorer() {
  const asked: boolean[] = [];
  const reader: Explorer = { page: async (guest) => (asked.push(guest), guest ? { ...explorerShown, guest, devices: explorerShown.devices.map((device) => ({ ...device, ip: null })) } : explorerShown) };
  return { reader, asked };
}

test("with EXPLORER off, or on without DEVICES, GET /explorer is a 404 and the explorer page isn't listed or opened", async () => {
  const { reader, asked } = standExplorer();
  for (const one of [config, { ...config, explorer: { on: true } }]) {
    const app = await buildRealApp({ logger: false, config: one, explorer: reader });
    assert.equal((await app.inject({ method: "GET", url: "/explorer", headers: goodHeader })).statusCode, 404);
    assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "explorer"));
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "explorer", by: "words" } })).statusCode, 404);
  }
  assert.deepEqual(asked, []);
});

test("with EXPLORER on, the hub's token reads GET /explorer, the wall's can't, and the wall reads the page only while it's open, with no addresses in guest mode", async () => {
  const { reader, asked } = standExplorer();
  const { tracker } = standDevices();
  const on = { ...devicesOn, explorer: { on: true } };
  const app = await buildRealApp({ logger: false, config: on, devices: tracker, explorer: reader });
  assert.deepEqual((await app.inject({ method: "GET", url: "/explorer", headers: goodHeader })).json(), explorerShown);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/explorer", ...auth })).statusCode, 401);
  assert.ok((await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; title: string }) => page.id === "explorer" && page.title === "What's out there?"));
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/explorer", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "explorer", by: "words" } })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall/pages/explorer", cookies: { wall_token: wallToken } })).json().details, explorerShown);
  const modes = { view: () => ({ mode: "guest" }), set: () => ({}) } as unknown as Modes;
  const guestApp = await buildRealApp({ logger: false, config: { ...on, features: { ...on.features, modes: true } }, modes, devices: tracker, explorer: reader });
  assert.doesNotMatch(JSON.stringify((await guestApp.inject({ method: "GET", url: "/explorer", headers: goodHeader })).json()), /192\.168/);
  assert.equal((await guestApp.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "explorer", by: "words" } })).statusCode, 200);
  assert.doesNotMatch(JSON.stringify((await guestApp.inject({ method: "GET", url: "/wall/pages/explorer", cookies: { wall_token: wallToken } })).json()), /192\.168/);
  assert.deepEqual(asked, [false, false, true, true]);
});

test("with HOUSE_MAP off, or on without DEVICES, every /house-map route is a 404 and the house page isn't listed or opened", async () => {
  const { tracker, asked } = standDevices();
  for (const one of [devicesOn, { ...config, houseMap: { on: true as const }, wall: { ...config.wall, preact: true as const } }, { ...devicesOn, wall: { ...devicesOn.wall, preact: true as const } }]) {
    const app = await buildRealApp({ logger: false, config: one, devices: tracker });
    assert.equal((await app.inject({ method: "GET", url: "/house-map", headers: goodHeader })).statusCode, 404);
    assert.equal((await app.inject({ method: "PUT", url: "/house-map/rooms", headers: goodHeader, payload: { rooms: [] } })).statusCode, 404);
    assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "house"));
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "house", by: "words" } })).statusCode, 404);
  }
  assert.deepEqual(asked, []);
});

test("with HOUSE_MAP on, the hub's token draws rooms and places devices, the wall's can't, and the wall's page needs WALL_PREACT too", async () => {
  const { tracker } = standDevices();
  const houseMapFile = join(await mkdtemp(join(tmpdir(), "app-house-")), "house-map.json");
  const on = { ...devicesOn, houseMap: { on: true as const } };
  const app = await buildRealApp({ logger: false, config: on, devices: tracker, houseMapFile });
  assert.equal((await app.inject({ method: "PUT", url: "/house-map/rooms", headers: goodHeader, payload: { rooms: [{ name: "Lounge", x: 0, y: 0, width: 10, height: 8 }] } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/house-map/devices/0123456789ab", headers: goodHeader, payload: { x: 2, y: 3 } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/house-map", headers: goodHeader })).json();
  assert.deepEqual(page.placed, [{ id: "0123456789ab", name: "Xbox", kind: "console", online: true, x: 2, y: 3, room: "Lounge" }]);
  assert.deepEqual(page.rooms, [{ name: "Lounge", x: 0, y: 0, width: 10, height: 8, placed: 1, online: 1 }]);
  assert.doesNotMatch(JSON.stringify(page), /192\.168|00:1a/, "no address is on the map");
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/house-map", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "PUT", url: "/house-map/rooms", payload: { rooms: [] }, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "DELETE", url: "/house-map/devices/0123456789ab", ...auth })).statusCode, 401);
  }
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((one: { id: string }) => one.id === "house"), "no wall page without WALL_PREACT, since it has no plain twin");
  const wall = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, preact: true as const } }, devices: tracker, houseMapFile });
  assert.ok((await wall.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((one: { id: string; title: string }) => one.id === "house" && one.title === "The house map"));
  assert.equal((await wall.inject({ method: "GET", url: "/wall/pages/house", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await wall.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "house", by: "words" } })).statusCode, 200);
  assert.deepEqual((await wall.inject({ method: "GET", url: "/wall/pages/house", cookies: { wall_token: wallToken } })).json().details.placed, page.placed);
  const modes = { view: () => ({ mode: "guest" }), set: () => ({}) } as unknown as Modes;
  const guest = await buildRealApp({ logger: false, config: { ...on, features: { ...on.features, modes: true } }, modes, devices: tracker, houseMapFile });
  const shown = (await guest.inject({ method: "GET", url: "/house-map", headers: goodHeader })).json();
  assert.deepEqual([shown.guest, shown.home], [true, null]);
});

test("with HOUSE_MAP and PRIVACY on, the house map is on what the hub knows about me and only the phone's login forgets it, which empties the plan; with HOUSE_MAP off it isn't listed", async () => {
  const { tracker } = standDevices();
  const houseMapFile = join(await mkdtemp(join(tmpdir(), "app-house-privacy-")), "house-map.json");
  const privacy = { on: true as const, forget: true };
  const app = await buildRealApp({ logger: false, config: { ...devicesOn, houseMap: { on: true as const }, privacy }, devices: tracker, houseMapFile });
  assert.equal((await app.inject({ method: "PUT", url: "/house-map/rooms", headers: goodHeader, payload: { rooms: [{ name: "Lounge", x: 0, y: 0, width: 10, height: 8 }] } })).statusCode, 200);
  assert.equal((await app.inject({ method: "PUT", url: "/house-map/devices/0123456789ab", headers: goodHeader, payload: { x: 2, y: 3 } })).statusCode, 200);
  const rows = (await app.inject({ method: "GET", url: "/privacy", headers: goodHeader })).json().stores as { id: string; title: string; place: string; read: string; items: number | null; unit: string; oldest: string | null; forget: string }[];
  const row = rows.find((one) => one.id === "house-map");
  assert.deepEqual([row?.title, row?.place, row?.read, row?.items, row?.unit, row?.oldest, row?.forget], ["Your house map", "disk", "ok", 2, "items", null, "yes"]);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/house-map/forget", headers: goodHeader, payload: { yes: "house-map" } })).statusCode, 403);
  assert.equal(JSON.parse(await readFile(houseMapFile, "utf8")).rooms.length, 1, "the hub's token forgets nothing");
  const forgot = await app.inject({ method: "POST", url: "/privacy/house-map/forget", cookies: goodCookie, payload: { yes: "house-map" } });
  assert.deepEqual([forgot.statusCode, forgot.json().done, forgot.json().row.items], [200, "forgot", 0]);
  assert.deepEqual(JSON.parse(await readFile(houseMapFile, "utf8")), { rooms: [], placed: {} });
  const page = (await app.inject({ method: "GET", url: "/house-map", headers: goodHeader })).json();
  assert.deepEqual([page.rooms, page.placed, page.counts.placed, page.counts.waiting], [[], [], 0, devicesShown.devices.length]);
  const off = await buildRealApp({ logger: false, config: { ...devicesOn, privacy }, devices: tracker, houseMapFile });
  assert.ok(!((await off.inject({ method: "GET", url: "/privacy", headers: goodHeader })).json().stores as { id: string }[]).some((one) => one.id === "house-map"));
});

test("with ROOM_TWIN off every /room-twin route is a 404, and the room page isn't listed or opened", async () => {
  const app = await buildRealApp({ logger: false, config: { ...config, wall: { ...config.wall, preact: true as const } } });
  assert.equal((await app.inject({ method: "GET", url: "/room-twin", headers: goodHeader })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/room-twin/drafts", headers: goodHeader, payload: {} })).statusCode, 404);
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "room"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "room", by: "words" } })).statusCode, 404);
});

test("with ROOM_TWIN on the hub's token sets the room and layouts, the wall's can't, devices come from the tracker, and the wall's page needs WALL_ROOM_TWIN", async () => {
  const { tracker } = standDevices();
  const roomTwinFile = join(await mkdtemp(join(tmpdir(), "app-room-")), "room-twin.json");
  const on = { ...devicesOn, roomTwin: { on: true as const } };
  const app = await buildRealApp({ logger: false, config: on, devices: tracker, roomTwinFile });
  assert.equal((await app.inject({ method: "PUT", url: "/room-twin/room", headers: goodHeader, payload: { width: 400, depth: 500, height: 250 } })).statusCode, 200);
  const added = await app.inject({ method: "POST", url: "/room-twin/layouts", headers: goodHeader, payload: { name: "Now", items: [], devices: [{ id: "0123456789ab", x: 200, y: 20, z: 50 }], projector: { x: 200, y: 400, z: 120, aim: 0, tilt: 0, throw: 1.2, parts: [] } } });
  assert.equal(added.statusCode, 200);
  const draft = await app.inject({ method: "POST", url: "/room-twin/drafts", headers: goodHeader, payload: { name: "Idea", items: [], devices: [], projector: null } });
  assert.equal(draft.statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/room-twin", headers: goodHeader })).json();
  assert.deepEqual(page.layouts.map((layout: { name: string; by: string; current: boolean }) => [layout.name, layout.by, layout.current]), [["Now", "app", true], ["Idea", "ai", false]]);
  assert.deepEqual(page.layouts[0].devices, [{ id: "0123456789ab", x: 200, y: 20, z: 50, name: "Xbox", kind: "console", online: true, known: true }]);
  assert.equal(page.layouts[0].beam.surface, "back wall");
  assert.doesNotMatch(JSON.stringify(page), /192\.168|00:1a/, "no address in the room");
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/room-twin", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/room-twin/drafts", payload: {}, ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "PUT", url: "/room-twin/room", payload: {}, ...auth })).statusCode, 401);
  }
  assert.ok(!(await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((one: { id: string }) => one.id === "room"), "no wall page without WALL_ROOM_TWIN");
  const wall = await buildRealApp({ logger: false, config: { ...on, wall: { ...on.wall, preact: true as const, roomTwin: true as const } }, devices: tracker, roomTwinFile });
  assert.ok((await wall.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((one: { id: string; title: string }) => one.id === "room" && one.title === "Your room in 3D"));
  assert.equal((await wall.inject({ method: "GET", url: "/wall/pages/room", cookies: { wall_token: wallToken } })).statusCode, 404);
  assert.equal((await wall.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "room", by: "words" } })).statusCode, 200);
  const details = (await wall.inject({ method: "GET", url: "/wall/pages/room", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([details.kind, details.layout.name, details.layouts], ["room", "Now", 2]);
  const alone = await buildRealApp({ logger: false, config: { ...config, roomTwin: { on: true as const } }, roomTwinFile });
  assert.equal((await alone.inject({ method: "GET", url: "/room-twin", headers: goodHeader })).json().devices.state, "off", "without DEVICES the room has furniture and the projector only");
});

const xboxShown = { platform: "xbox", source: { state: "ok", why: null }, at: "2026-11-29T18:00:00.000Z", online: "online", playing: { id: "1111111111", name: "Test Racer", since: "2026-11-29T17:40:00.000Z", detail: null }, recent: [], achievements: [], budget: { perHour: 120, usedLastHour: 4 } };

function standXbox() {
  const asked: string[] = [];
  const xbox = { read: () => (asked.push("read"), xboxShown), refresh: async () => (asked.push("refresh"), xboxShown), get: async () => (asked.push("get"), {}), budget: { perHour: 120, take: () => true, used: () => 0, left: () => 120, load: async () => undefined }, start: () => asked.push("start"), stop: () => asked.push("stop") };
  return { xbox: xbox as never, asked };
}

test("with XBOX off, GET /xbox is a 404 saying how to switch it on, and the reader isn't touched", async () => {
  const { xbox, asked } = standXbox();
  const app = await buildRealApp({ logger: false, config, xbox });
  const reply = await app.inject({ method: "GET", url: "/xbox", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "Xbox is switched off: set XBOX to on in api/.env" }]);
  assert.deepEqual(asked, []);
});

test("with XBOX on, the hub's token reads GET /xbox from the last read, and the wall's token can't", async () => {
  const { xbox, asked } = standXbox();
  const app = await buildRealApp({ logger: false, config: { ...config, xbox: { on: true, key: "test-xbox-key-0123456789abcdef" } }, xbox });
  const reply = await app.inject({ method: "GET", url: "/xbox", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, xboxShown, "no-store"]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/xbox", ...auth })).statusCode, 401);
  assert.deepEqual(asked, ["read"], "the route only reads what the timer kept");
});

test("with GOOGLE_CALENDAR on, the calendar page is listed with show my calendar, read only while open, titles hidden in guest mode, and /calendar and /google are the hub's alone", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const read: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [{ id: "a", label: "Home", state: "ok", why: null, more: false }], days: [{ date: "2026-11-30", more: 0, events: [{ account: "a", title: "Dentist", start: "2026-11-30T14:00:00.000Z", end: "2026-11-30T14:30:00.000Z", allDay: false, kind: "event", tentative: false, location: "Somewhere" }] }] };
  const asked: number[] = [];
  const parts: GoogleParts = { auth: createGoogleAuth({ settings: standInSettings, dir: "/nowhere-b108", fetcher: async () => new Response("", { status: 500 }) }), calendar: { read: async (days = 7) => (asked.push(days), read) } };
  const on = { ...config, google: standInSettings };
  const app = await buildRealApp({ logger: false, config: on, modes, google: parts });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "calendar"), { id: "calendar", title: "Your calendar", say: ["show my calendar", "show me my calendar", "show me the calendar", "put my calendar on the wall"], private: false });
  const closed = await app.inject({ method: "GET", url: "/wall/pages/calendar", cookies: { wall_token: wallToken } });
  assert.equal(closed.statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "calendar", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/calendar", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.kind, page.guest, page.days[0].events[0].title, page.days[0].events[0].time], ["calendar", false, "Dentist", "14:00"]);
  assert.ok(!JSON.stringify(page).includes("Somewhere"));
  assert.equal(asked.at(-1), 4);
  mode = "guest";
  const guest = (await app.inject({ method: "GET", url: "/wall/pages/calendar", cookies: { wall_token: wallToken } })).json().details;
  assert.ok(!JSON.stringify(guest).includes("Dentist") && !JSON.stringify(guest).includes("Home"), "a guest sees times, never titles or labels");
  for (const url of ["/calendar", "/google/accounts"]) {
    assert.equal((await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } })).statusCode, 401, `${url} isn't the wall's`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/calendar", headers: goodHeader })).json().days[0].events[0].location, "Somewhere", "the hub's own token gets the whole read");
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", cookies: { wall_token: wallToken }, payload: { account: "a" } })).statusCode, 401);
  const off = await buildRealApp({ logger: false, config, modes });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "calendar"));
  assert.equal((await off.inject({ method: "GET", url: "/calendar", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "GET", url: "/google/accounts", headers: goodHeader })).statusCode, 404);
});

test("with Google on, a sign-in started by one login can't be finished by another, and guest mode refuses the sign-in and its callback", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const dir = await mkdtemp(join(tmpdir(), "hub-app-google-"));
  const parts: GoogleParts = { auth: createGoogleAuth({ settings: standInSettings, dir, fetcher: async () => new Response(JSON.stringify({ access_token: "ya29.access-not-real", token_type: "Bearer", expires_in: 3599, refresh_token: "1//refresh-not-real", scope: standInSettings.scopes[0] }), { status: 200 }) }) };
  const loginSessions = createLoginSessions({ file: join(dir, "sessions.json") });
  const app = await buildRealApp({ logger: false, config: { ...config, google: standInSettings, login: { guard: false, sessions: true } }, modes, google: parts, loginSessions });
  const login = async () => (await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } })).cookies.find((one) => one.name === "hub_session")?.value ?? "";
  const [one, two] = [await login(), await login()];
  const start = async () => new URL((await app.inject({ method: "POST", url: "/google/sign-in", cookies: { hub_session: one }, payload: { account: "a" } })).json().url).searchParams.get("state");
  assert.equal((await app.inject({ method: "POST", url: "/google/callback", cookies: { hub_session: two }, payload: { state: await start(), code: "4/code-not-real" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/google/callback", cookies: { hub_session: one }, payload: { state: await start(), code: "4/code-not-real" } })).statusCode, 200);
  mode = "guest";
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", cookies: { hub_session: one }, payload: { account: "a" } })).statusCode, 403);
  assert.equal((await app.inject({ method: "POST", url: "/google/callback", headers: goodHeader, payload: { state: "abc", code: "4/x" } })).statusCode, 403);
});

test("with GMAIL on, the mail page is listed with show me my email, gives unread counts only while open, nothing in guest mode, and /mail is the hub's alone", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const read = { source: { state: "ok" as const, why: null }, at: "2026-11-30T08:00:00.000Z", accounts: [{ id: "a" as const, label: "Home", state: "ok" as const, why: null, unread: 2, more: 1, messages: [{ from: "Corner Shop", subject: "Your order", at: "2026-11-30T07:59:00.000Z" }] }] };
  const parts: GoogleParts = { auth: createGoogleAuth({ settings: { ...standInSettings, gmail: true }, dir: "/nowhere-b109", fetcher: async () => new Response("", { status: 500 }) }), mail: { read: async () => read } };
  for (const privatePages of [["mail"], []]) {
    mode = "normal";
    const on = { ...config, google: { ...standInSettings, gmail: true }, wall: { ...config.wall, privatePages } };
    const app = await buildRealApp({ logger: false, config: on, modes, google: parts });
    const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
    assert.deepEqual(listed.find((page: { id: string }) => page.id === "mail"), { id: "mail", title: "Your email", say: ["show me my email", "show my email", "show me my inbox", "put my email on the wall"], private: privatePages.length > 0 });
    assert.equal((await app.inject({ method: "GET", url: "/wall/pages/mail", cookies: { wall_token: wallToken } })).statusCode, 404, "not while it's closed");
    assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "mail", by: "words" } })).statusCode, 200);
    const page = (await app.inject({ method: "GET", url: "/wall/pages/mail", cookies: { wall_token: wallToken } })).json().details;
    assert.deepEqual(page, { kind: "mail", source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", guest: false, accounts: [{ id: "a", label: "Home", state: "ok", unread: 2 }] });
    mode = "guest";
    const guest = await app.inject({ method: "GET", url: "/wall/pages/mail", cookies: { wall_token: wallToken } });
    if (privatePages.length > 0) assert.equal(guest.statusCode, 403);
    else assert.deepEqual(guest.json().details.accounts, [], "even off the private list, a guest gets no counts");
    for (const url of ["/mail", "/mail/subjects"]) assert.equal((await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } })).statusCode, 401, `${url} isn't the wall's`);
    assert.equal((await app.inject({ method: "GET", url: "/mail", headers: goodHeader })).json().accounts[0].messages[0].from, "Corner Shop");
    assert.ok(!JSON.stringify((await app.inject({ method: "GET", url: "/mail/subjects", headers: goodHeader })).json()).includes("Corner"));
    assert.equal((await app.inject({ method: "GET", url: "/calendar", headers: goodHeader })).statusCode, 404, "Gmail alone doesn't switch the calendar on");
  }
  const off = await buildRealApp({ logger: false, config, modes });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "mail"));
  assert.equal((await off.inject({ method: "GET", url: "/mail", headers: goodHeader })).statusCode, 404);
});

test("with DELIVERIES off nothing changes; on, GET /deliveries is the hub's alone, the wall's picture gets a card for what's coming today, guest mode gets nothing, and the privacy page lists the store", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const now = new Date().toISOString();
  let reads = 0;
  const read = { source: { state: "ok" as const, why: null }, at: now, accounts: [{ id: "a" as const, label: "Home", state: "ok" as const, why: null, unread: 2, more: 0, messages: [{ from: "Made-up Sender", subject: "Your Hollin Tea order is out for delivery", at: now }, { from: "Made-up Sender", subject: "Free delivery on all orders", at: now }] }] };
  const parts: GoogleParts = { auth: createGoogleAuth({ settings: { ...standInSettings, gmail: true }, dir: "/nowhere-b232", fetcher: async () => new Response("", { status: 500 }) }), mail: { read: async () => (reads++, read) } };
  const sources = { doctor: async () => ({ state: "ok" as const, summary: "", checkedAt: "", checks: [] }), problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined };
  const wall = { authorization: `Bearer ${config.wall.token}` };
  const dir = await mkdtemp(join(tmpdir(), "deliveries-app-"));
  const gmail = { ...config, google: { ...standInSettings, gmail: true }, privacy: { on: true as const, forget: false } };
  const off = await buildRealApp({ logger: false, config: gmail, modes, google: parts, wallSources: sources, deliveriesFile: join(dir, "off.json") });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/deliveries", headers: goodHeader })).statusCode, (await off.inject({ method: "GET", url: "/deliveries", headers: goodHeader })).json()], [404, { error: "Deliveries are switched off: set DELIVERIES to on in api/.env (it needs GMAIL=on)" }]);
  assert.equal("deliveries" in (await off.inject({ method: "GET", url: "/wall", headers: wall })).json(), false);
  assert.equal("deliveries" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  assert.ok(!(await off.inject({ method: "GET", url: "/privacy", headers: goodHeader })).json().stores.some((one: { id: string }) => one.id === "deliveries"));
  assert.equal(reads, 0, "Gmail isn't asked for deliveries while it's off");
  const app = await buildRealApp({ logger: false, config: { ...gmail, deliveries: { on: true } }, modes, google: parts, wallSources: sources, deliveriesFile: join(dir, "on.json") });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().deliveries, true);
  for (const auth of [{ headers: wall }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await app.inject({ method: "GET", url: "/deliveries", ...auth })).statusCode, 401);
  const list = (await app.inject({ method: "GET", url: "/deliveries", headers: goodHeader })).json();
  assert.deepEqual(list.deliveries.map((one: { shop: string; status: string; today: boolean }) => [one.shop, one.status, one.today]), [["Hollin Tea", "out", true]]);
  assert.equal(reads, 1);
  assert.deepEqual((await app.inject({ method: "GET", url: "/wall", headers: wall })).json().deliveries, { count: 1, shops: ["Hollin Tea"], more: 0 });
  const store = (await app.inject({ method: "GET", url: "/privacy", headers: goodHeader })).json().stores.find((one: { id: string }) => one.id === "deliveries");
  assert.equal(store.items, 1);
  mode = "guest";
  assert.equal("deliveries" in (await app.inject({ method: "GET", url: "/wall", headers: wall })).json(), false, "no card in guest mode");
  const guest = (await app.inject({ method: "GET", url: "/deliveries", headers: goodHeader })).json();
  assert.deepEqual([guest.guest, guest.deliveries], [true, []]);
  assert.equal(reads, 1, "still asked at most every 10 minutes");
});

test("with WALL_PREACT and WALL_LEAVE_R9 both on, the wall's picture gets the leave page and the train page its walk, fallbacks and moves; with either off, both are exactly as before", async () => {
  const due = new Date(Date.now() + 10 * 60_000).toISOString();
  const view = { state: "waiting" as const, day: "2026-12-01", usual: "07:14", train: "07:14", expected: "07:20", platform: "1", usualCancelled: false, leaveAt: "07:08", lastCall: "07:12", stoppedBy: null, board: "live" as const };
  const nudge = { see: () => {}, tick: async () => "waiting" as const, stop: () => {}, watchHome: () => {}, load: async () => {}, view: () => view, timer: () => ({ text: "Leave for the 07:14", due, from: due }) };
  const trains = async () => ({ from: "Northgate", via: "Midtown", to: "Southfield", walk: 4, messages: [], journeys: [{ leaves: "07:14", expected: "07:20", cancelled: false, bus: false, platform: "1", arrives: "07:24", arrivesExpected: "07:30", tight: null, best: { leaves: "07:33", expected: "On time", platform: "15", arrives: "08:21", arrivesExpected: "On time", change: 3, bus: false }, fallback: null }] });
  const leave = { nudge: true, train: "07:14", walk: 12, spare: 4, link: null };
  const read = async (wall: Partial<Config["wall"]>) => {
    const app = await buildRealApp({ logger: false, config: { ...config, leave, wall: { ...config.wall, ...wall } }, leave: nudge, wallSources: { trains } });
    const auth = { authorization: `Bearer ${config.wall.token}` };
    const picture = (await app.inject({ method: "GET", url: "/wall", headers: auth })).json();
    const page = (await app.inject({ method: "GET", url: "/wall/pages/train", headers: auth })).json();
    await app.close();
    return { picture, page: page.details };
  };
  for (const wall of [{}, { preact: true as const }, { leaveR9: true as const }]) {
    const { picture, page } = await read(wall);
    assert.equal("leave" in picture, false, JSON.stringify(wall));
    assert.equal("walk" in page, false);
    assert.equal("fallback" in page.rows[0], false);
  }
  const { picture, page } = await read({ preact: true, leaveR9: true });
  assert.deepEqual(picture.leave, { kind: "leave", usual: "07:14", train: "07:14", expected: "07:20", late: 6, platform: "1", leaveAt: "07:08", plannedLeaveAt: "06:58", lastCall: "07:12", due, walk: 12, spare: 4, usualCancelled: false, board: "live" });
  assert.equal(page.walk, 4);
  assert.deepEqual([page.rows[0].fallback, page.rows[0].platformWas, page.rows[0].changeWas, page.rows[0].change.platformWas], [null, null, null, null]);
});

test("with DEALS_PAGE on, the deal watcher's page is listed, gives one row per search only while open, nothing in guest mode, and /deals/page is the hub's alone", async () => {
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const { watcher } = fakeDealWatcher();
  const searched: DealWatcher = { ...watcher, searches: () => [{ id: "ram", name: "DDR4 RAM", group: "ram", on: true, source: "ebay", query: "ddr4", everyMinutes: 30, lastChecked: null, watchingSince: null, matches: 0, total: 0, complete: true, problem: null, snoozed: false, snoozedUntil: null, alertsToday: 0, alertsPerDay: null, guidePrice: 4000, hidden: null, options: null, notes: [], callsToday: 0, health: [] }] };
  const on = { ...config, deals: { ...config.deals, page: true as const }, wall: { ...config.wall, preact: true as const } };
  const app = await buildRealApp({ logger: false, config: on, modes, dealWatcher: searched });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(listed.find((page: { id: string }) => page.id === "dealwatch"), { id: "dealwatch", title: "The deal watcher", say: ["show me the deal watcher", "show me my deals", "show me the deals page", "put the deal watcher on the wall"], private: false });
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/dealwatch", cookies: { wall_token: wallToken } })).statusCode, 404, "not while it's closed");
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "dealwatch", by: "words" } })).statusCode, 200);
  const page = (await app.inject({ method: "GET", url: "/wall/pages/dealwatch", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([page.kind, page.guest, page.watching, page.rows.map((row: { id: string; verdict: string; guide: number }) => [row.id, row.verdict, row.guide])], ["dealwatch", false, 1, [["ram", "empty", 4000]]]);
  mode = "guest";
  const guest = (await app.inject({ method: "GET", url: "/wall/pages/dealwatch", cookies: { wall_token: wallToken } })).json().details;
  assert.deepEqual([guest.guest, guest.rows, guest.watching], [true, [], 0], "even off the private list, a guest gets no rows");
  for (const url of ["/deals/page", "/deals/ai/page"]) assert.equal((await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } })).statusCode, 401, `${url} isn't the wall's`);
  assert.equal((await app.inject({ method: "GET", url: "/deals/page", headers: goodHeader })).json().rows[0].guide, 4000);
  const plain = await buildRealApp({ logger: false, config: { ...on, wall: config.wall }, modes, dealWatcher: searched });
  assert.ok(!(await plain.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "dealwatch"), "the page is drawn by Preact only, so it needs WALL_PREACT too");
  assert.equal((await plain.inject({ method: "GET", url: "/deals/page", headers: goodHeader })).statusCode, 200, "the phone's card doesn't");
  const off = await buildRealApp({ logger: false, config, modes, dealWatcher: searched });
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "dealwatch"));
  assert.equal((await off.inject({ method: "GET", url: "/deals/page", headers: goodHeader })).statusCode, 404);
});

const gameToken = "deckbuilder-test-token-0123456789abcdef";
const madeUpRun = { id: "run-0001", seed: "42", version: "0.4.2", startedAt: "2025-06-01T20:00:00Z", endedAt: "2025-06-01T20:40:00Z", cards: ["stone-fist"], choices: [], floor: 9, won: true, endedBy: "won" };

async function deckbuilderApp(extra: Partial<Config> = {}) {
  const dir = await mkdtemp(join(tmpdir(), "p134-app-"));
  await writeFile(join(dir, "cards.json"), JSON.stringify({ cards: [{ id: "stone-fist", name: "Stone Fist", element: "Earth", type: "Attack", cost: 1, numbers: { damage: 6 } }] }));
  return buildRealApp({ logger: false, config: { ...config, deckbuilder: { on: true, token: gameToken }, ...extra }, deckbuilderDir: dir });
}

test("with DECKBUILDER off, /deckbuilder is a 404 saying how to switch it on and the features list is as it was", async () => {
  const app = await buildRealApp({ logger: false, config });
  const reply = await app.inject({ method: "GET", url: "/deckbuilder", headers: goodHeader });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The deckbuilder is switched off: set DECKBUILDER to on in api/.env" }]);
  assert.equal("deckbuilder" in (await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  const game = await app.inject({ method: "POST", url: "/deckbuilder/runs", headers: { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "https" }, payload: madeUpRun });
  assert.equal(game.statusCode, 401, "no token is known for the game while it's off");
});

test("the game's own token posts runs and reads the card table over https, and nothing else; over plain http it's refused", async () => {
  const app = await deckbuilderApp();
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().deckbuilder, true);
  const game = { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "https" };
  const posted = await app.inject({ method: "POST", url: "/deckbuilder/runs", headers: game, payload: madeUpRun });
  assert.deepEqual([posted.statusCode, posted.json()], [201, { stored: true, runs: 1 }]);
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder/cards", headers: game })).statusCode, 200);
  for (const [method, url] of [["GET", "/deckbuilder"], ["GET", "/deckbuilder/runs/run-0001"], ["POST", "/deckbuilder/cards/stone-fist"], ["GET", "/system/status"], ["GET", "/dogs"], ["GET", "/wall/picture"], ["POST", "/phone/find"]] as const) {
    const reply = await app.inject({ method, url, headers: game, payload: method === "POST" ? { numbers: { damage: 9 }, by: "phone" } : undefined });
    assert.equal(reply.statusCode, 401, `${method} ${url}`);
  }
  const plain = await app.inject({ method: "POST", url: "/deckbuilder/runs", headers: { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "http" }, payload: { ...madeUpRun, id: "run-0002" } });
  assert.deepEqual([plain.statusCode, plain.json()], [403, { error: "Send runs to https://api.home: the game's token is refused over plain http" }]);
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder", headers: goodHeader })).json().runs.runs, 1, "the plain http one wasn't kept");
  for (const headers of [{ cookie: `wall_token=${gameToken}`, "x-forwarded-proto": "https" }, { authorization: `Bearer ${gameToken}x`, "x-forwarded-proto": "https" }, { authorization: `Bearer ${wallToken}`, "x-forwarded-proto": "https" }]) {
    assert.equal((await app.inject({ method: "POST", url: "/deckbuilder/runs", headers, payload: madeUpRun })).statusCode, 401);
  }
});

test("the hub's token reads the summary and changes a card; with logins per device on, the game's token still works", async () => {
  const app = await deckbuilderApp();
  const changed = await app.inject({ method: "POST", url: "/deckbuilder/cards/stone-fist", headers: goodHeader, payload: { numbers: { damage: 7 }, by: "phone" } });
  assert.equal(changed.json().card.numbers.damage, 7);
  assert.equal((await app.inject({ method: "GET", url: "/deckbuilder?element=Earth", headers: goodHeader })).json().cards[0].numbers.damage, 7);
  const sessions = await deckbuilderApp({ login: { guard: true, sessions: true } });
  const posted = await sessions.inject({ method: "POST", url: "/deckbuilder/runs", headers: { authorization: `Bearer ${gameToken}`, "x-forwarded-proto": "https" }, payload: madeUpRun });
  assert.equal(posted.statusCode, 201);
});

test("with HOUSE_SOUNDS off, /sounds is a 404 saying how to switch it on and the features list is as it was; on, the hub's token keeps and reads a label, the events feed gets it, and the wall's token can neither read nor write", async () => {
  const off = await buildRealApp({ logger: false, config });
  for (const method of ["GET", "POST"] as const) {
    const reply = await off.inject({ method, url: "/sounds", headers: goodHeader, payload: method === "POST" ? { label: "beeping" } : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "House sounds are switched off: set HOUSE_SOUNDS to on in api/.env" }]);
  }
  assert.equal("houseSounds" in (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json(), false);
  const feed = createEventFeed({ store: { load: async () => "missing", append: async () => {}, prune: async () => 0 } });
  await feed.load();
  const app = await buildRealApp({ logger: false, config: { ...config, houseSounds: { on: true }, features: { ...config.features, events: true } }, events: feed });
  assert.equal((await app.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().houseSounds, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) {
    assert.equal((await app.inject({ method: "GET", url: "/sounds", ...auth })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url: "/sounds", payload: { label: "beeping" }, ...auth })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/sounds", headers: goodHeader, payload: { label: "beeping" } })).statusCode, 201);
  assert.deepEqual(feed.answer(0, "owner").events.filter((one) => one.kind === "sound.heard").map((one) => [one.facts, one.audience, one.title]), [[{ label: "beeping" }, "home", "Jarvis heard beeping"]]);
  const read = (await app.inject({ method: "GET", url: "/sounds", headers: goodHeader })).json();
  assert.deepEqual([read.listening, read.sounds.map((one: { label: string }) => one.label)], [null, ["beeping"]]);
  const { createJarvisDesk } = await import("./modules/wall/jarvis.js");
  const desk = createJarvisDesk();
  const muted = await buildRealApp({ logger: false, config: { ...config, houseSounds: { on: true } }, jarvisDesk: desk });
  desk.report({ activity: "waiting", muted: true, heard: null, said: null, lookUp: null }, Date.now());
  assert.deepEqual((await muted.inject({ method: "POST", url: "/sounds", headers: goodHeader, payload: { label: "doorbell" } })).json(), { kept: false, why: "muted" });
  assert.equal((await muted.inject({ method: "GET", url: "/sounds", headers: goodHeader })).json().listening, false);
  desk.report({ activity: "waiting", muted: false, heard: null, said: null, lookUp: null }, Date.now());
  assert.equal((await muted.inject({ method: "POST", url: "/sounds", headers: goodHeader, payload: { label: "doorbell" } })).statusCode, 201);
});

test("with STATION_BOARDS off /stations is a 404 and the departures page isn't listed; on, any station's board reads with the hub's token, never the wall's, and a show opens the page with that station", async () => {
  const preactOn = { ...config, wall: { ...config.wall, preact: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: preactOn });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/stations/board?station=GGG", headers: goodHeader })).statusCode, (await off.inject({ method: "GET", url: "/stations", headers: goodHeader })).json()], [404, { error: "Station boards are switched off: they need RAIL_DATA_KEY and TRAINS_BOARD_URL in api/.env" }]);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "departures"));
  const offFeatures = (await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json();
  assert.ok(!("stationBoards" in offFeatures) && !("stationBoardsWall" in offFeatures));
  const asked: string[] = [];
  const fetcher = (async (url: string) => (asked.push(url), new Response(JSON.stringify({ crs: url.includes("/GGG?") ? "GGG" : "AAA", locationName: url.includes("/GGG?") ? "Gamma" : "Alpha", trainServices: [{ std: "08:14", etd: "On time", platform: "2", destination: [{ locationName: "Delta" }], delayReason: "a made-up reason" }] }), { status: 200 }))) as typeof fetch;
  const settings = { key: "test-rail-key", boardUrl: "https://api1.raildata.org.uk/test-board", names: [{ name: "Gamma Town", crs: "GGG" }], home: "AAA" };
  const noWall = await buildRealApp({ logger: false, config: { ...config, stationBoards: settings }, stationBoards: createStationBoards(settings, { fetcher }) });
  assert.equal((await noWall.inject({ method: "POST", url: "/stations/show", headers: goodHeader, payload: { station: "GGG" } })).statusCode, 404, "no Preact, no page");
  assert.deepEqual((await noWall.inject({ method: "GET", url: "/stations", headers: goodHeader })).json(), { names: [{ name: "Gamma Town", crs: "GGG" }], home: true, wall: false });
  const on = await buildRealApp({ logger: false, config: { ...preactOn, stationBoards: settings }, stationBoards: createStationBoards(settings, { fetcher }) });
  const features = (await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json();
  assert.deepEqual([features.stationBoards, features.stationBoardsWall], [true, true]);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/stations/board?station=GGG", ...auth })).statusCode, 401);
  const read = await on.inject({ method: "GET", url: "/stations/board?station=gamma%20town", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().name, read.json().departures[0].reason], [200, "Gamma", "a made-up reason"]);
  assert.ok((await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string; say: string[] }) => page.id === "departures" && page.say.includes("show me the departure board")));
  const home = (await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "departures", by: "words" } }));
  assert.equal(home.statusCode, 200);
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/departures", ...wall })).json().details.name, "Alpha", "opened by its words, it shows home's station");
  const shown = await on.inject({ method: "POST", url: "/stations/show", headers: goodHeader, payload: { station: "ggg", by: "jarvis" } });
  assert.deepEqual(shown.json(), { shown: "GGG", name: "Gamma", trains: 1, seconds: 120 });
  assert.equal((await on.inject({ method: "GET", url: "/wall/jarvis", ...wall })).json().page.id, "departures");
  const details = (await on.inject({ method: "GET", url: "/wall/pages/departures", ...wall })).json().details;
  assert.deepEqual([details.kind, details.state, details.name, details.rows], ["departures", "ok", "Gamma", [{ due: "08:14", destination: "Delta", via: null, platform: "2", expected: "On time", cancelled: false }]]);
  assert.ok(!JSON.stringify(details).includes("made-up reason"), "the wall never gets the board's reasons");
  assert.equal((await on.inject({ method: "POST", url: "/stations/show", ...wall, payload: { station: "GGG" } })).statusCode, 401, "the wall's token can't put a board up");
  assert.deepEqual(asked, ["https://api1.raildata.org.uk/test-board/GGG?numRows=10", "https://api1.raildata.org.uk/test-board/AAA?numRows=10"], "each board asked once, then kept");
});

test("with TRAIN_EXPLORER off its routes are 404s, the page isn't listed and nothing is asked; on with the stand-in, the hub's token reads a train's run, the wall's can't, and the wall gets it only while its page is open", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const preactOn = { ...config, wall: { ...config.wall, preact: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: preactOn, wallSources: sources });
  assert.equal((await off.inject({ method: "GET", url: "/train-explorer/run?from=XAC&at=12:33", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "POST", url: "/train-explorer/show", headers: goodHeader, payload: { from: "XAC", at: "12:33" } })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "trainrun"));
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainExplorer, undefined);
  const on = await buildRealApp({ logger: false, config: { ...preactOn, trainExplorer: { standIn: true, token: "", tokenKind: "access" } }, wallSources: sources });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainExplorer, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/train-explorer/run?from=XAC&at=12:33", ...auth })).statusCode, 401);
  const read = await on.inject({ method: "GET", url: "/train-explorer/run?from=Alpha%20Central&at=12:33", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().train.departs, read.json().standIn], [200, "12:33", true]);
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.find((page: { id: string }) => page.id === "trainrun"), { id: "trainrun", title: "A train's journey", say: ["show me that train again", "show me the train again"], private: false });
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/trainrun", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/train-explorer/show", ...wall, payload: { from: "XAC", at: "12:33" } })).statusCode, 401, "the wall's token can't put a train up");
  const shown = await on.inject({ method: "POST", url: "/train-explorer/show", headers: goodHeader, payload: { from: "XAC", at: "12:33", to: "XEB", by: "jarvis" } });
  assert.deepEqual([shown.statusCode, shown.json()], [200, { shown: true, seconds: 120 }]);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/trainrun", ...wall })).json().details;
  assert.deepEqual([details.kind, details.state, details.train.from, details.train.to, details.stops.length], ["trainrun", "ok", "Alpha Central", "Echo Bridge", 6]);
  const noWall = await buildRealApp({ logger: false, config: { ...config, trainExplorer: { standIn: true, token: "", tokenKind: "access" } }, wallSources: sources });
  assert.equal((await noWall.inject({ method: "GET", url: "/train-explorer/run?from=XAC&at=12:33", headers: goodHeader })).statusCode, 200, "the run needs no wall");
  assert.equal((await noWall.inject({ method: "POST", url: "/train-explorer/show", headers: goodHeader, payload: { from: "XAC", at: "12:33" } })).statusCode, 404, "putting it up does");
});

test("the journey search needs TRAIN_JOURNEYS as well as the explorer: off, its routes are 404s and the phone isn't offered it; on, the hub's token searches, the wall's can't, and journeys put up show on the train explorer's page", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const preactOn = { ...config, wall: { ...config.wall, preact: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const explorerOnly = await buildRealApp({ logger: false, config: { ...preactOn, trainExplorer: { standIn: true, token: "", tokenKind: "access" } }, wallSources: sources });
  assert.equal((await explorerOnly.inject({ method: "GET", url: "/train-explorer/journeys?from=XAC&to=XGL&leave=12:00", headers: goodHeader })).statusCode, 404);
  assert.equal((await explorerOnly.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainJourneys, undefined);
  const on = await buildRealApp({ logger: false, config: { ...preactOn, trainExplorer: { standIn: true, token: "", tokenKind: "access", journeys: true } }, wallSources: sources });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainJourneys, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/train-explorer/journeys?from=XAC&to=XGL&leave=12:00&day=tomorrow", ...auth })).statusCode, 401);
  const found = await on.inject({ method: "GET", url: "/train-explorer/journeys?from=Alpha%20Central&to=Golf%20Lane&leave=12:00&day=tomorrow", headers: goodHeader });
  assert.equal(found.statusCode, 200);
  assert.ok(found.json().options.length > 0 && found.json().options[0].changes === 1);
  assert.equal((await on.inject({ method: "POST", url: "/train-explorer/journeys/show", ...wall, payload: { from: "XAC", to: "XGL", leave: "12:00", day: "tomorrow" } })).statusCode, 401);
  const shown = await on.inject({ method: "POST", url: "/train-explorer/journeys/show", headers: goodHeader, payload: { from: "XAC", to: "XGL", leave: "12:00", day: "tomorrow", by: "jarvis" } });
  assert.equal(shown.statusCode, 200);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/trainrun", ...wall })).json().details;
  assert.deepEqual([details.kind, details.state, details.train, details.journeys.from, details.journeys.to, details.journeys.day], ["trainrun", "ok", null, "Alpha Central", "Golf Lane", "tomorrow"]);
});

test("with WATCHERS_TRAINS off a train-due watcher is refused as before and the wall's picture has no trainWatch; on with the stand-in, one is added, listed and carded on the wall", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const quietSources = { finished: async () => [], disk: async () => ({ freeGB: 50, totalGB: 100 }), answering: { qbittorrent: async () => [], jellyfin: async () => ({}) } };
  const explorer = { trainExplorer: { standIn: true, token: "", tokenKind: "access" as const } };
  const ask = { kind: "train-due", from: "Alpha Central", at: "12:33", day: "tomorrow" };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: { ...config, ...explorer }, wallSources: sources, watchers: createWatchers({ sources: quietSources, send: async () => undefined }) });
  const refused = await off.inject({ method: "POST", url: "/watchers", headers: goodHeader, payload: ask });
  assert.deepEqual([refused.statusCode, refused.json()], [400, { error: "kind must be one of download-finished, disk-free-below, service-answering" }]);
  assert.ok(!("trainWatch" in (await off.inject({ method: "GET", url: "/wall", ...wall })).json()));
  const on = await buildRealApp({ logger: false, config: { ...config, ...explorer, watchTrains: true }, wallSources: sources, watchers: createWatchers({ sources: quietSources, send: async () => undefined }) });
  const added = await on.inject({ method: "POST", url: "/watchers", headers: goodHeader, payload: ask });
  assert.deepEqual([added.statusCode, added.json().kind, added.json().from, added.json().minutes, added.json().standIn], [200, "train-due", "Alpha Central", 10, true]);
  assert.equal((await on.inject({ method: "POST", url: "/watchers", ...wall, payload: ask })).statusCode, 401, "the wall's token can't add one");
  const listed = (await on.inject({ method: "GET", url: "/watchers", headers: goodHeader })).json().watchers;
  assert.deepEqual(listed.map((one: { now: { state: string } }) => one.now.state), ["watching"]);
  const card = (await on.inject({ method: "GET", url: "/wall", ...wall })).json().trainWatch;
  assert.deepEqual(card.map((one: { from: string; at: string; state: string }) => [one.from, one.at, one.state]), [["Alpha Central", "12:33", "watching"]]);
  assert.ok(!("dot" in card[0]));
});

test("with TRAIN_SHARE off its route is a 404 and the phone's card is hidden; on with the stand-in, On my way names the train to share, the wall's train is next, and the wall's token can't read it", async () => {
  const { createOnBoard } = await import("./modules/trains/change-watch.js");
  const { withLeaveTap } = await import("./modules/trains/leave.js");
  const view = { state: "sent" as const, day: "2026-12-01", usual: "07:18", train: "07:18", expected: "07:18", platform: null, usualCancelled: false, leaveAt: "07:02", lastCall: null, stoppedBy: null, board: "live" as const };
  const nudge = { see: () => {}, tick: async () => "sent" as const, stop: () => {}, watchHome: () => {}, load: async () => {}, view: () => view, timer: () => null };
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const explorerOn = { ...config, wall: { ...config.wall, preact: true as const }, trainExplorer: { standIn: true, token: "", tokenKind: "access" as const }, trains: { ...config.trains, from: "XAC", to: "XEB" }, trainAlerts: { ...config.trainAlerts, reminder: 0, start: 1, end: 23 * 60 }, leave: { nudge: true, train: "07:18", walk: 12, spare: 0, link: null } };
  const off = await buildRealApp({ logger: false, config: explorerOn, onBoard: withLeaveTap(createOnBoard(), nudge), leave: nudge, wallSources: sources });
  assert.equal((await off.inject({ method: "GET", url: "/train-share/link", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainShare, undefined);
  const on = await buildRealApp({ logger: false, config: { ...explorerOn, trainShare: { view: "detailed" } }, onBoard: withLeaveTap(createOnBoard(), nudge), leave: nudge, wallSources: sources });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainShare, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, { cookies: { wall_token: wallToken } }, {}]) assert.equal((await on.inject({ method: "GET", url: "/train-share/link", ...auth })).statusCode, 401);
  assert.equal((await on.inject({ method: "GET", url: "/train-share/link", headers: goodHeader })).statusCode, 404, "nothing to share yet");
  assert.equal((await on.inject({ method: "POST", url: "/train-explorer/show", headers: goodHeader, payload: { from: "XBJ", at: "12:05" } })).statusCode, 200);
  const shown = (await on.inject({ method: "GET", url: "/train-share/link", headers: goodHeader })).json();
  assert.deepEqual([shown.source, shown.train.departs, shown.standIn], ["shown", "12:05", true]);
  assert.match(shown.link, /^https:\/\/www\.realtimetrains\.co\.uk\/service\/gb-nr:SC1205\/\d{4}-\d{2}-\d{2}\/detailed$/);
  assert.equal((await on.inject({ method: "POST", url: "/trains/on-board", headers: goodHeader })).statusCode, 200);
  const boarded = (await on.inject({ method: "GET", url: "/train-share/link", headers: goodHeader })).json();
  assert.deepEqual([boarded.source, boarded.train.departs, boarded.guessed], ["on-board", "07:18", false]);
  assert.match(boarded.link, /gb-nr:SA0718\//);
});

test("with RAIL_RADAR off its routes are 404s and the page isn't listed; on with the stand-in, the hub's token reads the radar, the wall's can't, and the wall gets its map details only while the page is open and the map is on", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const mapOn = { ...config, wall: { ...config.wall, preact: true as const, map: true as const }, trainExplorer: { standIn: true, token: "", tokenKind: "access" as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: mapOn, wallSources: sources });
  assert.equal((await off.inject({ method: "GET", url: "/rail-radar", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "GET", url: "/rail-stations", headers: goodHeader })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "railradar"));
  const radar = { box: { west: -3, south: 52, east: -2.5, north: 52.3 }, stations: ["TQA", "TQB"], everyMinutes: 10 };
  const on = await buildRealApp({ logger: false, config: { ...mapOn, railRadar: radar }, wallSources: sources });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().railRadar, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/rail-radar", ...auth })).statusCode, 401);
  const read = await on.inject({ method: "GET", url: "/rail-radar", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().standIn, read.json().stations.map((one: { code: string }) => one.code)], [200, true, ["XBJ", "XEB"]]);
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/railradar", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "railradar", by: "words" } })).statusCode, 200);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/railradar", ...wall })).json().details;
  assert.deepEqual([details.kind, details.standIn, details.stations.length], ["railradar", true, 8]);
  const noMap = await buildRealApp({ logger: false, config: { ...mapOn, wall: { ...mapOn.wall, map: undefined }, railRadar: radar }, wallSources: sources });
  assert.equal((await noMap.inject({ method: "GET", url: "/rail-radar", headers: goodHeader })).statusCode, 200, "the radar needs no wall");
  assert.ok(!(await noMap.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "railradar"), "the page needs the map");
});

test("with REACH_MAP off /reach is a 404 and the page isn't listed; on with the stand-in, the hub's token reads times and names with no position, and the wall gets positions only while the page is open and the map is on", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const mapOn = { ...config, wall: { ...config.wall, preact: true as const, map: true as const }, trainExplorer: { standIn: true, token: "", tokenKind: "access" as const, journeys: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const off = await buildRealApp({ logger: false, config: mapOn, wallSources: sources });
  assert.equal((await off.inject({ method: "GET", url: "/reach", headers: goodHeader })).statusCode, 404);
  assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "reach"));
  const reach = { time: "08:00", from: "home" as const, work: null, standIn: true };
  const on = await buildRealApp({ logger: false, config: { ...mapOn, reach }, wallSources: sources });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().reach, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/reach", ...auth })).statusCode, 401);
  const read = await on.inject({ method: "GET", url: "/reach", headers: goodHeader });
  assert.deepEqual([read.statusCode, read.json().standIn, read.json().state, read.json().from], [200, true, "ready", "home"]);
  assert.ok(read.json().stations.length > 0);
  const untimed = read.body.replace(/"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '"a time"');
  assert.equal(untimed.includes(read.json().at), false, "a time's own 55th second isn't a position");
  assert.doesNotMatch(untimed, /55\.\d|"origin"|"lon"|"lat"/, "no position in the reply");
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/reach", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "reach", by: "words" } })).statusCode, 200);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/reach", ...wall })).json().details;
  assert.deepEqual([details.kind, details.guest, details.state, details.origin], ["reach", false, "ready", [1.612, 55.206]]);
  const noMap = await buildRealApp({ logger: false, config: { ...mapOn, wall: { ...mapOn.wall, map: undefined }, reach }, wallSources: sources });
  assert.equal((await noMap.inject({ method: "GET", url: "/reach", headers: goodHeader })).statusCode, 200, "the map needs no wall");
  assert.ok(!(await noMap.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.some((page: { id: string }) => page.id === "reach"), "the page needs the map");
  const noSearch = await buildRealApp({ logger: false, config: { ...mapOn, trainExplorer: { ...mapOn.trainExplorer, journeys: undefined }, reach }, wallSources: sources });
  assert.equal((await noSearch.inject({ method: "GET", url: "/reach", headers: goodHeader })).statusCode, 404, "it needs the journey search");
});

test("when to leave needs LEAVE_PLANNER: off, its routes are 404s and the phone isn't offered it; on, the hub's token plans from the tram timetable and the journey search and sets the nudge's train for the day, and the wall's token can't", async () => {
  const { createLeaveNudge } = await import("./modules/trains/leave.js");
  const { dayAfter, londonDayOf } = await import("./modules/rtt/clock.js");
  const every = Array.from({ length: 130 }, (_, step): [string, number, number, string] => ["ALL", 300 + step * 10, 315 + step * 10, "Far End"]);
  const timetable = { version: 1 as const, built: new Date().toISOString(), services: { ALL: { days: "1111111", start: "20200101", end: "20991231", plus: [], minus: [] } }, out: null, home: null, stops: [], trips: 1, places: [{ to: "Example Quay", found: 1, trams: every }] };
  const tramTimetable = { refresh: async () => false, view: async () => Promise.reject(new Error("unused")), stops: async () => [], timetable: async () => timetable };
  const nudge = createLeaveNudge({ nudge: true, train: "07:14", walk: 12, spare: 5, link: null }, { days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], send: async () => undefined });
  const base = { ...config, trainAlerts: { ...config.trainAlerts, start: 0, end: 23 * 60 }, leave: { nudge: true, train: "07:14", walk: 12, spare: 5, link: null }, trainExplorer: { standIn: true, token: "", tokenKind: "access" as const, journeys: true as const }, tramTimetable: { url: "https://odata.tfgm.com/x.zip", change: 8, out: { from: "Example Square", to: "Example Quay" }, home: { from: "Example Quay", to: "Example Square" }, places: ["Example Quay"] } };
  const off = await buildRealApp({ logger: false, config: base, leave: nudge, tramTimetable });
  assert.equal((await off.inject({ method: "GET", url: "/leave-plan", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().leavePlan, undefined);
  const on = await buildRealApp({ logger: false, config: { ...base, leavePlan: { places: [{ name: "Work", stop: "Example Quay", walk: 4 }] } }, leave: nudge, tramTimetable });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().leavePlan, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, {}]) assert.equal((await on.inject({ method: "GET", url: "/leave-plan/when?place=Work&arrive=09:00&day=tomorrow", ...auth })).statusCode, 401);
  const plan = await on.inject({ method: "GET", url: "/leave-plan/when?place=Work&arrive=09:00&day=tomorrow", headers: goodHeader });
  assert.equal(plan.statusCode, 200);
  assert.deepEqual([plan.json().found, plan.json().tram.departs, plan.json().standIn, plan.json().nudge.settable, plan.json().train.legs[0].from.code], [true, "08:40", true, false, "XAC"], "the stand-in plans between its own stations, never TRAINS_FROM's, and can't set the nudge");
  const set = await on.inject({ method: "POST", url: "/leave-plan/set", headers: goodHeader, payload: { place: "Work", arrive: "09:00", day: "tomorrow", by: "jarvis" } });
  assert.equal(set.statusCode, 409);
  assert.deepEqual(nudge.chosen(new Date()), []);
  const { createJourneySearch } = await import("./modules/journeys/search.js");
  const { createRttClient } = await import("./modules/rtt/client.js");
  const { createRttStandIn } = await import("./modules/rtt/stand-in.js");
  const keyed = createJourneySearch(createRttClient({ standIn: false, token: "made-up-rtt-token-0123456789", tokenKind: "access" }, { fetcher: createRttStandIn(Date.now) }));
  const live = await buildRealApp({ logger: false, config: { ...base, trains: { ...config.trains, from: "XAC", to: "XGL" }, leavePlan: { places: [{ name: "Work", stop: "Example Quay", walk: 4 }] } }, leave: nudge, tramTimetable, journeySearch: keyed });
  const setLive = await live.inject({ method: "POST", url: "/leave-plan/set", headers: goodHeader, payload: { place: "Work", arrive: "09:00", day: "tomorrow", by: "jarvis" } });
  assert.equal(setLive.statusCode, 200);
  assert.deepEqual(nudge.chosen(new Date()), [{ day: dayAfter(londonDayOf(Date.now()), 1), train: setLive.json().plan.nudge.train }]);
  const noAlerts = await buildRealApp({ logger: false, config: { ...base, leavePlan: { places: [{ name: "Work", stop: "Example Quay", walk: 4 }] }, features: { ...base.features, trainAlerts: false } }, leave: nudge, tramTimetable });
  assert.equal((await noAlerts.inject({ method: "GET", url: "/leave-plan", headers: goodHeader })).statusCode, 404, "no train alerts, no nudge, nothing to set");
});

test("with DISRUPTIONS off its routes are 404s and features don't list it; on, the hub's token reads it, the wall's can't, and a looked-up journey gets a disruption line", async () => {
  const off = await buildRealApp({ logger: false, config });
  assert.equal((await off.inject({ method: "GET", url: "/disruptions", headers: goodHeader })).statusCode, 404);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().disruptions, undefined);
  const settings = { source: "board" as const, url: "", key: "", evening: 19 * 60, morning: 6 * 60 + 30 };
  const on = await buildRealApp({ logger: false, config: { ...config, disruptions: settings, trainExplorer: { standIn: true, token: "", tokenKind: "access", journeys: true } }, doctor: { trains: async () => ({ from: "Testford", to: "Madeup", departures: [], buses: 1, messages: [] }) } });
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().disruptions, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, {}]) assert.equal((await on.inject({ method: "GET", url: "/disruptions", ...auth })).statusCode, 401);
  const view = (await on.inject({ method: "GET", url: "/disruptions?day=today", headers: goodHeader })).json();
  assert.equal(view.sources.board, "ok");
  assert.equal(view.items[0].bus, true);
  assert.equal(view.sources.feed, "off");
  const found = (await on.inject({ method: "GET", url: "/train-explorer/journeys?from=XAC&to=XGL&leave=12:00&day=tomorrow", headers: goodHeader })).json();
  assert.equal(typeof found.disruption.line, "string");
  await on.close();
});

test("with TRAIN_DIAGRAM and TRAIN_MAP_LINE off their routes are 404s, the pages aren't listed and stations stay unknown to the map's marks; on with the stand-in, the diagram and the train map open as pages whose details the wall reads only while open", async () => {
  const sources = { doctor: undefined, problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }), trains: undefined, playing: undefined, deals: undefined, reminders: undefined, mode: undefined, morning: undefined, notes: undefined };
  const mapOn = { ...config, wall: { ...config.wall, preact: true as const, map: true as const, mapMarks: true as const }, trainExplorer: { standIn: true, token: "", tokenKind: "access" as const, journeys: true as const } };
  const wall = { cookies: { wall_token: wallToken } };
  const listed = async (app: Awaited<ReturnType<typeof buildRealApp>>) => (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages.map((page: { id: string }) => page.id).filter((id: string) => id === "traindiagram" || id === "trainmap");
  const station = { by: "claude", marks: [{ kind: "pin", at: { station: "Golf Lane" } }] };
  const off = await buildRealApp({ logger: false, config: mapOn, wallSources: sources });
  for (const url of ["/train-lines/diagram", "/train-lines/map"]) assert.equal((await off.inject({ method: "GET", url, headers: goodHeader })).statusCode, 404, url);
  assert.equal((await off.inject({ method: "POST", url: "/train-lines/show", headers: goodHeader, payload: { view: "diagram" } })).statusCode, 404);
  assert.deepEqual(await listed(off), []);
  assert.equal((await off.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainDiagram, undefined);
  assert.equal((await off.inject({ method: "POST", url: "/wall/map/marks", headers: goodHeader, payload: station })).statusCode, 400, "no station book with the map line off");
  const on = await buildRealApp({ logger: false, config: { ...mapOn, trainLines: { diagram: true, map: true, routeBox: null } }, wallSources: sources });
  assert.deepEqual(await listed(on), ["traindiagram", "trainmap"]);
  assert.equal((await on.inject({ method: "GET", url: "/system/features", headers: goodHeader })).json().trainDiagram, true);
  for (const auth of [{ headers: { authorization: `Bearer ${wallToken}` } }, wall, {}]) assert.equal((await on.inject({ method: "GET", url: "/train-lines/diagram", ...auth })).statusCode, 401);
  assert.deepEqual((await on.inject({ method: "GET", url: "/train-lines/diagram", headers: goodHeader })).json().state, "none");
  assert.equal((await on.inject({ method: "GET", url: "/train-lines/map", headers: goodHeader })).json().state, "none");
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/traindiagram", ...wall })).statusCode, 404, "open-only: not while it's shut");
  const shown = await on.inject({ method: "POST", url: "/train-lines/show", headers: goodHeader, payload: { view: "diagram", by: "jarvis" } });
  assert.deepEqual([shown.statusCode, shown.json().view], [200, "diagram"]);
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages/traindiagram", ...wall })).json().details.kind, "traindiagram");
  assert.equal((await on.inject({ method: "POST", url: "/train-lines/show", headers: goodHeader, payload: { view: "map" } })).statusCode, 200);
  const details = (await on.inject({ method: "GET", url: "/wall/pages/trainmap", ...wall })).json().details;
  assert.deepEqual([details.kind, details.places], ["trainmap", 8]);
  assert.equal((await on.inject({ method: "POST", url: "/wall/map/marks", headers: goodHeader, payload: station })).statusCode, 200, "the station book finds the stand-in's station");
  const noMap = await buildRealApp({ logger: false, config: { ...mapOn, wall: { ...mapOn.wall, map: undefined, mapMarks: undefined }, trainLines: { diagram: true, map: true, routeBox: null } }, wallSources: sources });
  assert.deepEqual(await listed(noMap), ["traindiagram"], "the train map needs the map");
  assert.equal((await noMap.inject({ method: "GET", url: "/train-lines/map", headers: goodHeader })).statusCode, 200, "its summary needs no wall");
});
