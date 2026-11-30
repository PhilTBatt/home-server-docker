import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { createGoogleAuth } from "./auth.js";
import type { Calendar, CalendarRead } from "./calendar.js";
import { calendar, calendarOff, google, googleGuest, googleOff } from "./routes.js";
import { grantReply, standInGoogle, standInSettings } from "./stand-in.js";

const emptyRead: CalendarRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", today: "2026-11-30", timeZone: "Europe/London", accounts: [], days: [] };

async function setUp(on = true) {
  const dir = await mkdtemp(join(tmpdir(), "google-routes-"));
  const stand = standInGoogle(() => grantReply("ya29.access", "1//refresh-not-real"));
  const auth = createGoogleAuth({ settings: standInSettings, dir, fetcher: stand.fetcher });
  const asked: number[] = [];
  const reader: Calendar = { read: async (days = 7) => (asked.push(days), { ...emptyRead, days: [] }) };
  const app = Fastify();
  app.register(google, { prefix: "/google", auth: on ? auth : undefined });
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
  app.register(google, { prefix: "/google", auth, guest: () => guest, sessionOf: async (request) => String(request.headers["x-session"] ?? "none") });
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
