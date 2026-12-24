import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import { createGoogleAuth } from "./auth.js";
import type { Calendar, CalendarRead } from "./calendar.js";
import { alreadySignedIn, calendar, calendarOff, google, googleFromPage, googleGuest, googleOff } from "./routes.js";
import { grantReply, standInGoogle, standInSettings } from "./stand-in.js";
import { youtubeScope } from "./settings.js";
import { addGmail } from "./gmail.js";
import { addYoutube } from "./youtube.js";
import { youtubeRefused } from "../library/youtube.js";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createLoginSessions } from "../auth/sessions.js";
import type { SpotifyAuth } from "../spotify/auth.js";

const emptyRead: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [], days: [] };

const origins = ["https://hub.home"];
const page = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };

function fromThePage(app: FastifyInstance): void {
  app.addHook("onRequest", async (request) => {
    request.caller = "login";
    Object.assign(request.headers, page);
  });
}

async function setUp(on = true) {
  const dir = await mkdtemp(join(tmpdir(), "google-routes-"));
  const stand = standInGoogle(() => grantReply("ya29.access", "1//refresh-not-real"));
  const auth = createGoogleAuth({ settings: standInSettings, dir, fetcher: stand.fetcher });
  const asked: number[] = [];
  const reader: Calendar = { read: async (days = 7) => (asked.push(days), { ...emptyRead, days: [] }) };
  const app = Fastify();
  fromThePage(app);
  app.register(google, { prefix: "/google", auth: on ? auth : undefined, origins });
  app.register(calendar, { prefix: "/calendar", calendar: on ? reader : undefined });
  await app.ready();
  return { app, asked, stand };
}

test("with GOOGLE_CALENDAR off every route is a 404 saying how to switch it on", async () => {
  const { app } = await setUp(false);
  for (const [method, url] of [["GET", "/google/accounts"], ["POST", "/google/sign-in"], ["POST", "/google/callback"], ["POST", "/google/sign-out"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "POST" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, googleOff], url);
  }
  const reply = await app.inject({ method: "GET", url: "/calendar" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, calendarOff]);
});

test("the sign-in takes an account a or b and an optional label, and finishes through the callback", async () => {
  const { app, stand } = await setUp();
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "c" } })).statusCode, 400);
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "a", label: "<b>" } })).statusCode, 400);
  const started = (await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "b", label: "Work" } })).json();
  assert.match(started.url, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const state = new URL(started.url).searchParams.get("state");
  assert.equal((await app.inject({ method: "POST", url: "/google/callback", payload: { state: "bad state!" } })).statusCode, 400);
  const done = await app.inject({ method: "POST", url: "/google/callback", payload: { state, code: "4/code-not-real" } });
  assert.deepEqual([done.statusCode, done.json().id], [200, "b"]);
  const status = (await app.inject({ method: "GET", url: "/google/accounts" })).json();
  assert.deepEqual(status.accounts.map((one: { id: string; signedIn: boolean; label: string | null }) => [one.id, one.signedIn, one.label]), [["a", false, null], ["b", true, "Work"]]);
  assert.equal(status.redirectUri, "http://127.0.0.1:8411/");
  assert.ok(!JSON.stringify(status).includes("refresh-not-real"));
  const out = await app.inject({ method: "POST", url: "/google/sign-out", payload: { account: "b" } });
  assert.deepEqual(out.json(), { signedIn: false, revoked: true });
  assert.equal(stand.seen.at(-1)?.url.href, "https://oauth2.googleapis.com/revoke");
});

test("GET /calendar reads 7 days unless asked for 1 to 7, never cached", async () => {
  const { app, asked } = await setUp();
  const reply = await app.inject({ method: "GET", url: "/calendar" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json().today], [200, "no-store", "2026-11-30"]);
  await app.inject({ method: "GET", url: "/calendar?days=2" });
  assert.deepEqual(asked, [7, 2]);
  for (const bad of ["0", "8", "x", "2&days=3"]) assert.equal((await app.inject({ method: "GET", url: `/calendar?days=${bad}` })).statusCode, 400, bad);
});

test("in guest mode the sign-in and its callback are refused, and the callback must come from the login that started it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "google-routes-"));
  const stand = standInGoogle(() => grantReply("ya29.access", "1//refresh-not-real"));
  const auth = createGoogleAuth({ settings: standInSettings, dir, fetcher: stand.fetcher });
  let guest = false;
  const app = Fastify();
  fromThePage(app);
  app.register(google, { prefix: "/google", auth, origins, guest: () => guest, sessionOf: async (request) => String(request.headers["x-session"] ?? "none") });
  await app.ready();
  const started = (await app.inject({ method: "POST", url: "/google/sign-in", headers: { "x-session": "one" }, payload: { account: "a" } })).json();
  const state = new URL(started.url).searchParams.get("state");
  const other = await app.inject({ method: "POST", url: "/google/callback", headers: { "x-session": "two" }, payload: { state, code: "4/code-not-real" } });
  assert.equal(other.statusCode, 400, "another login can't finish it");
  assert.equal(stand.seen.length, 0);
  const again = (await app.inject({ method: "POST", url: "/google/sign-in", headers: { "x-session": "one" }, payload: { account: "a" } })).json();
  const done = await app.inject({ method: "POST", url: "/google/callback", headers: { "x-session": "one" }, payload: { state: new URL(again.url).searchParams.get("state"), code: "4/code-not-real" } });
  assert.equal(done.statusCode, 200);
  guest = true;
  for (const [url, payload] of [["/google/sign-in", { account: "b" }], ["/google/callback", { state: "abc", code: "4/x" }]] as const) {
    const reply = await app.inject({ method: "POST", url, headers: { "x-session": "one" }, payload });
    assert.deepEqual([reply.statusCode, reply.json()], [403, googleGuest], url);
  }
  assert.equal(stand.seen.length, 1);
  assert.equal((await app.inject({ method: "GET", url: "/google/accounts" })).statusCode, 200);
});

test("an account that's signed in has to be signed out before it's signed in again, so its old sign-in is always cancelled at Google", async () => {
  const { app, stand } = await setUp();
  const started = (await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "a", label: "Home" } })).json();
  assert.equal((await app.inject({ method: "POST", url: "/google/callback", payload: { state: new URL(started.url).searchParams.get("state"), code: "4/code-not-real" } })).statusCode, 200);
  const again = await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "a", label: "Home" } });
  assert.deepEqual([again.statusCode, again.json()], [409, alreadySignedIn("a")]);
  assert.equal(alreadySignedIn("a").error, "The first Google account is already signed in: sign it out first, which asks Google to cancel its old sign-in, then sign in again");
  assert.equal(alreadySignedIn("b").error, "The second Google account is already signed in: sign it out first, which asks Google to cancel its old sign-in, then sign in again");
  for (const words of [addGmail, addYoutube, youtubeRefused(401, true)]) assert.match(words, /sign out/, words);
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "b", label: "Work" } })).statusCode, 200, "the other slot is free");
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-out", payload: { account: "a" } })).statusCode, 200);
  assert.equal(stand.seen.at(-1)?.url.href, "https://oauth2.googleapis.com/revoke");
  assert.equal((await app.inject({ method: "POST", url: "/google/sign-in", payload: { account: "a", label: "Home" } })).statusCode, 200, "once it's signed out it can be signed in again");
});

test("a Google sign-in is started, finished and signed out only from the hub's own page by his login, never with the hub's token or Jarvis's, and Jarvis's token counts as its own login for Spotify's", async () => {
  const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
  const hubToken = "test-token-0123456789abcdef0123456789";
  const jarvisToken = "jarvis-token-0123456789abcdef0123456789";
  const hub = { authorization: `Bearer ${hubToken}` };
  const jarvis = { authorization: `Bearer ${jarvisToken}` };
  for (const sessions of ["off", "on"]) {
    const config = readConfig({ API_TOKEN: hubToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", LOGIN_SESSIONS: sessions, ...Object.fromEntries(switches.map((name) => [name, "off"])), JARVIS_API_TOKEN: jarvisToken });
    const dir = await mkdtemp(join(tmpdir(), "google-routes-"));
    const settings = { ...standInSettings, scopes: [...standInSettings.scopes, youtubeScope], youtube: true };
    const auth = createGoogleAuth({ settings, dir, fetcher: standInGoogle(() => grantReply("ya29.access", "1//refresh-not-real")).fetcher });
    const who: string[] = [];
    const spotifyAuth: SpotifyAuth = { startSignIn: (from) => (who.push(`start ${from}`), { url: "https://accounts.spotify.com/authorize?x=1", expiresAt: "2026-12-03T00:10:00.000Z" }), finishSignIn: async (_answer, from) => (who.push(`finish ${from}`), { signedIn: true as const, scopes: [] }), signOut: async () => undefined, status: async () => ({ signedIn: false, scopes: null, signedInAt: null, refreshedAt: null, signingIn: false, problem: null }), accessToken: async () => "unused", forgetAccess: () => undefined };
    const app = await buildApp({ logger: false, config: { ...config, google: settings, features: { ...config.features, spotify: true } }, google: { auth }, spotify: { auth: spotifyAuth, client: {} as never }, loginSessions: sessions === "on" ? createLoginSessions({ file: join(dir, "sessions.json") }) : undefined });
    const post = async (url: string, headers: Record<string, string>, payload: object) => {
      const got = await app.inject({ method: "POST", url, headers, payload });
      return { status: got.statusCode, body: got.json() };
    };
    const { cookies } = await app.inject({ method: "POST", url: "/auth/login", payload: { token: hubToken } });
    const cookie = cookies.filter((one) => one.value !== "").map((one) => `${one.name}=${one.value}`).join("; ");
    const signedIn = { cookie, ...page };
    const started = await post("/google/sign-in", signedIn, { account: "a" });
    const asked = new URL(started.body.url).searchParams;
    assert.equal(asked.get("scope"), `${standInSettings.scopes[0]} ${youtubeScope}`, sessions);
    const others: [string, Record<string, string>][] = [["the hub's token", hub], ["Jarvis's token", jarvis], ["the hub's token dressed as the page", { ...hub, ...page }], ["Jarvis's dressed as the page", { ...jarvis, ...page }], ["another site with his login", { cookie, origin: "https://evil.example", "sec-fetch-site": "cross-site" }], ["his login with no page", { cookie }]];
    for (const [name, headers] of others) for (const [url, payload] of [["/google/sign-in", { account: "a" }], ["/google/callback", { state: asked.get("state"), code: "4/code-not-real" }], ["/google/sign-out", { account: "a" }]] as const) assert.deepEqual(await post(url, headers, payload), { status: 403, body: googleFromPage }, `${name} ${url} ${sessions}`);
    const own = await post("/google/callback", signedIn, { state: asked.get("state"), code: "4/code-not-real" });
    assert.deepEqual([own.status, own.body.id], [200, "a"], `${sessions}: and none of those spoiled his`);
    assert.equal((await app.inject({ method: "GET", url: "/google/accounts", headers: hub })).statusCode, 200);
    assert.equal((await post("/google/sign-out", signedIn, { account: "a" })).status, 200, sessions);
    for (const headers of [hub, jarvis]) {
      assert.equal((await app.inject({ method: "POST", url: "/spotify/sign-in", headers })).statusCode, 200);
      assert.equal((await app.inject({ method: "POST", url: "/spotify/callback", headers, payload: { state: "abc", code: "def" } })).statusCode, 200);
    }
    assert.deepEqual(who, ["start token", "finish token", "start token jarvis", "finish token jarvis"], sessions);
    await app.close();
  }
});

test("GET /calendar never carries the guest counts or colours the wall's calendar keeps", async () => {
  const event = { account: "a" as const, title: "Football", start: "2026-11-30T19:00:00.000Z", end: "2026-11-30T20:00:00.000Z", allDay: false, kind: "event" as const, tentative: false, location: null };
  const app = Fastify();
  app.register(calendar, { prefix: "/calendar", calendar: { read: async () => ({ ...emptyRead, days: [{ date: "2026-11-30", events: [{ ...event, guests: { yes: 9, asked: 10 }, colour: 3 }], more: 0 }] }) } });
  assert.deepEqual((await app.inject({ method: "GET", url: "/calendar" })).json().days[0].events, [event]);
  await app.close();
});
