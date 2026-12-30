import assert from "node:assert/strict";
import { test } from "node:test";
import cookie from "@fastify/cookie";
import Fastify from "fastify";
import { Writable } from "node:stream";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auth, loginBodyLimit, logoutBodyLimit, mostWrongLogins, plainHttpRefused, sessionsAmbiguous, sessionsOff, sessionUnknown, tooManyWrong, wrongLoginWindowMs } from "./routes.js";
import { createLoginSessions, saveAtomically, sessionKey } from "./sessions.js";

async function buildApp(trustProxy = false) {
  const app = Fastify({ trustProxy });
  await app.register(cookie);
  app.register(auth, { prefix: "/auth", apiToken: "test-token" });
  return app;
}

test("login with the right token sets the cookie", async () => {
  const app = await buildApp();
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { token: "test-token" },
  });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "logged in" });
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=test-token;/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Path=\//);
  assert.doesNotMatch(setCookie, /; Secure(;|$)/);
});

test("the login cookie lasts 60 days", async () => {
  const app = await buildApp();
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  assert.match(String(response.headers["set-cookie"]), /; Max-Age=5184000(;|$)/);
});

test("a login token can be at most 200 characters, checked before the token is", async () => {
  const app = await buildApp();
  const long = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "x".repeat(201) } });
  assert.equal(long.statusCode, 400);
  const fits = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "x".repeat(200) } });
  assert.equal(fits.statusCode, 401);
});

test("login with a wrong token is refused and sets no cookie", async () => {
  const app = await buildApp();
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { token: "wrong" },
  });
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers["set-cookie"], undefined);
});

test("login without a token in the body is a 400", async () => {
  const app = await buildApp();
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: {},
  });
  assert.equal(response.statusCode, 400);
});

test("logout clears the cookie", async () => {
  const app = await buildApp();
  const response = await app.inject({ method: "POST", url: "/auth/logout" });
  assert.equal(response.statusCode, 200);
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=;/);
  assert.match(setCookie, /Max-Age=0/);
});

test("a login that came over HTTPS through the proxy gets an HTTPS-only cookie", async () => {
  const app = await buildApp(true);
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "x-forwarded-proto": "https" },
    payload: { token: "test-token" },
  });
  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers["set-cookie"]), /; Secure(;|$)/);
});

test("a login that came over plain HTTP through the proxy still works, with an ordinary cookie", async () => {
  const app = await buildApp(true);
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "x-forwarded-proto": "http" },
    payload: { token: "test-token" },
  });
  assert.equal(response.statusCode, 200);
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=test-token;/);
  assert.doesNotMatch(setCookie, /; Secure(;|$)/);
});

test("without trusting the proxy, its HTTPS header is ignored", async () => {
  const app = await buildApp(false);
  const response = await app.inject({
    method: "POST",
    url: "/auth/login",
    headers: { "x-forwarded-proto": "https" },
    payload: { token: "test-token" },
  });
  assert.doesNotMatch(String(response.headers["set-cookie"]), /; Secure(;|$)/);
});

test("logout over HTTPS clears the cookie with the same HTTPS-only flag", async () => {
  const app = await buildApp(true);
  const response = await app.inject({ method: "POST", url: "/auth/logout", headers: { "x-forwarded-proto": "https" } });
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=;/);
  assert.match(setCookie, /Expires=Thu, 01 Jan 1970/);
  assert.match(setCookie, /; Secure(;|$)/);
});

test("logout over plain HTTP still clears the cookie", async () => {
  const app = await buildApp(true);
  const response = await app.inject({ method: "POST", url: "/auth/logout", headers: { "x-forwarded-proto": "http" } });
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=;/);
  assert.doesNotMatch(setCookie, /; Secure(;|$)/);
});
async function buildGuarded(clock: { at: number }, logs?: string[]) {
  const stream = new Writable({
    write(chunk, _encoding, done) {
      logs?.push(String(chunk));
      done();
    },
  });
  const app = Fastify({ trustProxy: true, logger: logs === undefined ? false : { stream } });
  await app.register(cookie);
  app.register(auth, { prefix: "/auth", apiToken: "test-token", guard: true, now: () => clock.at });
  return app;
}

function login(app: Awaited<ReturnType<typeof buildGuarded>>, token: string, proto = "https") {
  return app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": proto }, payload: { token } });
}

test("with the guard on, a login over plain http is refused, right token or not, and sets no cookie", async () => {
  const app = await buildGuarded({ at: 0 });
  for (const token of ["test-token", "wrong"]) {
    const response = await login(app, token, "http");
    assert.equal(response.statusCode, 403);
    assert.deepEqual(response.json(), plainHttpRefused);
    assert.equal(response.headers["set-cookie"], undefined);
  }
});

test("with the guard on, a login with no proxy header counts as plain http and is refused", async () => {
  const app = await buildGuarded({ at: 0 });
  const response = await app.inject({ method: "POST", url: "/auth/login", payload: { token: "test-token" } });
  assert.equal(response.statusCode, 403);
});

test("with the guard on, a login over https gets an HTTPS-only cookie with the usual flags", async () => {
  const app = await buildGuarded({ at: 0 });
  const response = await login(app, "test-token");
  assert.equal(response.statusCode, 200);
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=test-token;/);
  assert.match(setCookie, /; Secure(;|$)/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  assert.match(setCookie, /Max-Age=5184000/);
});

test("with the guard on, logout clears the cookie as HTTPS-only even over plain http", async () => {
  const app = await buildGuarded({ at: 0 });
  const response = await app.inject({ method: "POST", url: "/auth/logout", headers: { "x-forwarded-proto": "http" } });
  const setCookie = String(response.headers["set-cookie"]);
  assert.match(setCookie, /^hub_token=;/);
  assert.match(setCookie, /; Secure(;|$)/);
});

test("with the guard on, one wrong token short of the limit still lets the right one in", async () => {
  const clock = { at: 0 };
  const app = await buildGuarded(clock);
  for (let i = 0; i < mostWrongLogins - 1; i++) {
    clock.at = i * 1000;
    assert.equal((await login(app, `wrong-${i}`)).statusCode, 401);
  }
  assert.equal((await login(app, "test-token")).statusCode, 200);
});

test("with the guard on, ten wrong tokens in a minute pause logins, even with the right token, until the first is a minute old", async () => {
  const clock = { at: 0 };
  const app = await buildGuarded(clock);
  assert.equal(mostWrongLogins, 10);
  assert.equal(wrongLoginWindowMs, 60_000);
  for (let i = 0; i < 10; i++) {
    clock.at = i * 1000;
    assert.equal((await login(app, `wrong-${i}`)).statusCode, 401);
  }
  clock.at = 59_999;
  const paused = await login(app, "test-token");
  assert.equal(paused.statusCode, 429);
  assert.deepEqual(paused.json(), tooManyWrong);
  assert.equal(paused.headers["set-cookie"], undefined);
  clock.at = 60_000;
  assert.equal((await login(app, "test-token")).statusCode, 200);
});

test("with the guard on, tries while logins are paused don't lengthen the pause", async () => {
  const clock = { at: 0 };
  const app = await buildGuarded(clock);
  for (let i = 0; i < 10; i++) assert.equal((await login(app, `wrong-${i}`)).statusCode, 401);
  clock.at = 30_000;
  for (let i = 0; i < 50; i++) assert.equal((await login(app, `again-${i}`)).statusCode, 429);
  clock.at = 60_000;
  assert.equal((await login(app, "test-token")).statusCode, 200);
});

test("with the guard on, wrong tokens over plain http are refused without counting", async () => {
  const app = await buildGuarded({ at: 0 });
  for (let i = 0; i < 30; i++) assert.equal((await login(app, `wrong-${i}`, "http")).statusCode, 403);
  assert.equal((await login(app, "test-token")).statusCode, 200);
});

test("with the guard on, the logs hold counts and never a token, right or wrong", async () => {
  const logs: string[] = [];
  const app = await buildGuarded({ at: 0 }, logs);
  await login(app, "test-token", "http");
  for (let i = 0; i < 10; i++) await login(app, `guess-PURPLE-${i}`);
  await login(app, "test-token");
  const all = logs.join("");
  assert.doesNotMatch(all, /test-token|PURPLE/);
  const login_ = logs.map((line) => JSON.parse(line)).filter((line) => line.login !== undefined);
  assert.deepEqual(login_.map((line) => line.login), [
    { refused: "plain http" },
    ...Array.from({ length: 10 }, (_, i) => ({ refused: "wrong token", wrongInLastMinute: i + 1 })),
    { refused: "paused", wrongInLastMinute: 10 },
  ]);
});

test("with the guard off, there's no limit on wrong tokens", async () => {
  const app = await buildApp(true);
  for (let i = 0; i < 50; i++) {
    const response = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: `wrong-${i}` } });
    assert.equal(response.statusCode, 401);
  }
  const response = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "https" }, payload: { token: "test-token" } });
  assert.equal(response.statusCode, 200);
});

test("each wrong token at login is counted for the security page, with the guard on or off, and the right one isn't", async () => {
  for (const guard of [false, true]) {
    const counted: string[] = [];
    const app = Fastify({ trustProxy: true });
    await app.register(cookie);
    app.register(auth, { prefix: "/auth", apiToken: "test-token", guard, tally: { add: (kind) => void counted.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) } });
    const headers = { "x-forwarded-proto": "https" };
    await app.inject({ method: "POST", url: "/auth/login", headers, payload: { token: "wrong-one" } });
    await app.inject({ method: "POST", url: "/auth/login", headers, payload: { token: "wrong-two" } });
    await app.inject({ method: "POST", url: "/auth/login", headers, payload: { token: "test-token" } });
    assert.deepEqual(counted, ["login", "login"], `guard ${guard}`);
  }
});

async function buildWithSessions(options: { guard?: boolean; clock?: { at: number }; logs?: string[]; file?: string; tally?: string[]; disk?: { failing: boolean } } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "hub-auth-sessions-"));
  const file = options.file ?? join(dir, "sessions.json");
  const clock = options.clock ?? { at: Date.parse("2026-11-28T12:00:00.000Z") };
  const stream = new Writable({
    write(chunk, _encoding, done) {
      options.logs?.push(String(chunk));
      done();
    },
  });
  const app = Fastify({ trustProxy: true, logger: options.logs === undefined ? false : { stream } });
  await app.register(cookie);
  app.decorateRequest("caller", "hub");
  const disk = options.disk;
  const save = async (to: string, text: string) => {
    if (disk?.failing === true) throw new Error("disk full");
    await saveAtomically(to, text);
  };
  const sessions = createLoginSessions({ file, now: () => clock.at, log: (facts, message) => app.log.info({ session: facts }, message), save });
  const tally = options.tally;
  app.register(auth, { prefix: "/auth", apiToken: "test-token", guard: options.guard, now: () => clock.at, sessions, tally: tally === undefined ? undefined : { add: (kind) => void tally.push(kind), view: () => ({ token: 0, login: 0, pairing: 0, since: null }) } });
  return { app, sessions, file, clock };
}

const https = { "x-forwarded-proto": "https" };
const phoneAgent = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

async function sessionLogin(app: Awaited<ReturnType<typeof buildWithSessions>>["app"], agent = phoneAgent) {
  const response = await app.inject({ method: "POST", url: "/auth/login", headers: { ...https, "user-agent": agent }, payload: { token: "test-token" } });
  const given = response.cookies.find((one) => one.name === "hub_session");
  return { response, value: given?.value ?? "" };
}

test("with sessions on, the right token gives a hub_session cookie with today's flags, clears hub_token and answers as before", async () => {
  const { app, sessions } = await buildWithSessions();
  const { response, value } = await sessionLogin(app);
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "logged in" });
  assert.match(value, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(value.includes("test-token"), false);
  const setCookies = ([] as string[]).concat(response.headers["set-cookie"] ?? []);
  const session = setCookies.find((line) => line.startsWith("hub_session=")) ?? "";
  assert.match(session, /HttpOnly/);
  assert.match(session, /SameSite=Strict/);
  assert.match(session, /Path=\//);
  assert.match(session, /Max-Age=5184000/);
  assert.match(session, /; Secure(;|$)/, "https through the proxy, so secure, as today");
  const cleared = setCookies.find((line) => line.startsWith("hub_token=")) ?? "";
  assert.match(cleared, /^hub_token=;/);
  assert.match(cleared, /Expires=Thu, 01 Jan 1970/);
  assert.equal(setCookies.some((line) => line.includes("test-token")), false, "the token is never put in a cookie");
  assert.equal(await sessions.keyOf(value), sessionKey(value));
});

test("with sessions on and plain http without the guard, the session cookie isn't marked secure, as today's", async () => {
  const { app } = await buildWithSessions();
  const response = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "http" }, payload: { token: "test-token" } });
  const session = ([] as string[]).concat(response.headers["set-cookie"] ?? []).find((line) => line.startsWith("hub_session=")) ?? "";
  assert.match(session, /^hub_session=[A-Za-z0-9_-]{43};/);
  assert.doesNotMatch(session, /; Secure(;|$)/);
});

test("with sessions on, a wrong token makes no session and no cookie, and is counted", async () => {
  const tally: string[] = [];
  const { app, sessions } = await buildWithSessions({ tally });
  const response = await app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token: "wrong" } });
  assert.equal(response.statusCode, 401);
  assert.equal(response.headers["set-cookie"], undefined);
  assert.deepEqual(await sessions.list(null), []);
  assert.deepEqual(tally, ["login"]);
});

test("with sessions and the guard on, plain http is refused and ten wrong tokens pause logins, making no session", async () => {
  const clock = { at: 0 };
  const { app, sessions } = await buildWithSessions({ guard: true, clock });
  const plain = await app.inject({ method: "POST", url: "/auth/login", headers: { "x-forwarded-proto": "http" }, payload: { token: "test-token" } });
  assert.equal(plain.statusCode, 403);
  assert.deepEqual(plain.json(), plainHttpRefused);
  assert.equal(plain.headers["set-cookie"], undefined);
  for (let i = 0; i < 10; i++) await app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token: `wrong-${i}` } });
  const paused = await app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token: "test-token" } });
  assert.equal(paused.statusCode, 429);
  assert.deepEqual(paused.json(), tooManyWrong);
  assert.equal(paused.headers["set-cookie"], undefined);
  assert.deepEqual(await sessions.list(null), []);
  clock.at = 60_000;
  const { response } = await sessionLogin(app);
  assert.equal(response.statusCode, 200);
  assert.match(String(response.headers["set-cookie"]), /hub_session=[^;]+;[^,]*Secure/);
});

test("with sessions on, a login that can't be saved is a 500 with no cookie", async () => {
  const dir = await mkdtemp(join(tmpdir(), "hub-auth-sessions-"));
  const { app } = await buildWithSessions({ file: join(dir, "missing", "sessions.json") });
  const { response } = await sessionLogin(app);
  assert.equal(response.statusCode, 500);
  assert.equal(response.headers["set-cookie"], undefined);
  assert.match(response.json().error, /couldn't be saved/);
});

test("with sessions off, the session routes are 404s that say how to switch them on", async () => {
  const app = await buildApp(true);
  for (const [method, url] of [["GET", "/auth/sessions"], ["DELETE", "/auth/sessions/0123456789ab"], ["POST", "/auth/sessions/others"]] as const) {
    const response = await app.inject({ method, url });
    assert.equal(response.statusCode, 404, `${method} ${url}`);
    assert.deepEqual(response.json(), sessionsOff);
  }
  assert.deepEqual(sessionsOff, { error: "Logins per device are switched off: set LOGIN_SESSIONS to on in api/.env" });
});

test("the session list gives handles, labels and times, newest seen first, marking this device; no key or cookie", async () => {
  const { app, clock } = await buildWithSessions();
  const phone = await sessionLogin(app);
  clock.at += 1000;
  const mac = await sessionLogin(app, "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15");
  const response = await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: phone.value } });
  assert.equal(response.statusCode, 200);
  assert.equal(response.headers["cache-control"], "no-store");
  const { sessions } = response.json();
  assert.deepEqual(sessions.map((one: { label: string; current: boolean }) => [one.label, one.current]), [["Mac \u00b7 Safari", false], ["Android phone \u00b7 Chrome", true]]);
  assert.deepEqual(Object.keys(sessions[0]), ["id", "label", "createdAt", "lastSeenAt", "current"]);
  for (const secret of [phone.value, mac.value, sessionKey(phone.value), sessionKey(mac.value)]) assert.equal(response.body.includes(secret), false);
  const bearer = (await app.inject({ method: "GET", url: "/auth/sessions" })).json().sessions;
  assert.deepEqual(bearer.map((one: { current: boolean }) => one.current), [false, false], "without a session cookie nothing is current");
});

test("logging out another device by its handle leaves this one, and this device's own clears its cookie", async () => {
  const { app, sessions } = await buildWithSessions();
  const phone = await sessionLogin(app);
  const other = await sessionLogin(app);
  const otherId = sessionKey(other.value).slice(0, 12);
  const response = await app.inject({ method: "DELETE", url: `/auth/sessions/${otherId}`, cookies: { hub_session: phone.value } });
  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.json(), { status: "logged out", id: otherId });
  assert.equal(response.headers["set-cookie"], undefined, "this device's cookie stays");
  assert.equal(await sessions.keyOf(other.value), null);
  assert.notEqual(await sessions.keyOf(phone.value), null);
  const phoneId = sessionKey(phone.value).slice(0, 12);
  const own = await app.inject({ method: "DELETE", url: `/auth/sessions/${phoneId}`, headers: https, cookies: { hub_session: phone.value } });
  assert.equal(own.statusCode, 200);
  const cleared = String(own.headers["set-cookie"]);
  assert.match(cleared, /^hub_session=;/);
  assert.match(cleared, /Expires=Thu, 01 Jan 1970/);
  assert.equal(await sessions.keyOf(phone.value), null);
});

test("logging out an unknown handle is a 404; a handle that isn't 12 lower-case hex is a 400; a shared prefix is a 409", async () => {
  const { app, file, sessions } = await buildWithSessions();
  await sessionLogin(app);
  const unknown = await app.inject({ method: "DELETE", url: "/auth/sessions/000000000000" });
  assert.equal(unknown.statusCode, 404);
  assert.deepEqual(unknown.json(), sessionUnknown);
  for (const id of ["0123456789AB", "0123456789a", "0123456789abc", "zzzzzzzzzzzz", "..%2F..%2Fetc"]) assert.equal((await app.inject({ method: "DELETE", url: `/auth/sessions/${id}` })).statusCode, 400, id);
  assert.equal((await sessions.list(null)).length, 1);
  const good = { label: "Mac \u00b7 Safari", createdAt: "2026-11-28T10:00:00.000Z", lastSeenAt: "2026-11-28T11:00:00.000Z" };
  await writeFile(file, JSON.stringify({ version: 1, sessions: [{ ...good, key: `abcdefabcdef${"1".repeat(52)}` }, { ...good, key: `abcdefabcdef${"2".repeat(52)}` }] }));
  const fresh = await buildWithSessions({ file });
  const twins = await fresh.app.inject({ method: "DELETE", url: "/auth/sessions/abcdefabcdef" });
  assert.equal(twins.statusCode, 409);
  assert.deepEqual(twins.json(), sessionsAmbiguous);
  assert.equal((await fresh.sessions.list(null)).length, 2);
});

test("logging out the other devices keeps this one and counts the rest; with no session cookie, it logs out every device", async () => {
  const { app, sessions } = await buildWithSessions();
  const phone = await sessionLogin(app);
  await sessionLogin(app);
  await sessionLogin(app);
  const response = await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: { hub_session: phone.value } });
  assert.deepEqual(response.json(), { status: "logged out", count: 2 });
  assert.deepEqual((await sessions.list(null)).length, 1);
  assert.notEqual(await sessions.keyOf(phone.value), null);
  assert.deepEqual((await app.inject({ method: "POST", url: "/auth/sessions/others" })).json(), { status: "logged out", count: 1 });
  assert.equal(await sessions.keyOf(phone.value), null);
});

test("with sessions on, logout ends this device's session and clears both cookies; a dead cookie is still cleared", async () => {
  const { app, sessions } = await buildWithSessions();
  const phone = await sessionLogin(app);
  const other = await sessionLogin(app);
  const response = await app.inject({ method: "POST", url: "/auth/logout", headers: https, cookies: { hub_session: phone.value } });
  assert.deepEqual(response.json(), { status: "logged out" });
  const setCookies = ([] as string[]).concat(response.headers["set-cookie"] ?? []);
  assert.ok(setCookies.some((line) => /^hub_session=;.*Secure/.test(line)));
  assert.ok(setCookies.some((line) => /^hub_token=;.*Secure/.test(line)));
  assert.equal(await sessions.keyOf(phone.value), null);
  assert.notEqual(await sessions.keyOf(other.value), null, "other devices stay logged in");
  const again = await app.inject({ method: "POST", url: "/auth/logout", cookies: { hub_session: phone.value } });
  assert.equal(again.statusCode, 200);
  assert.ok(([] as string[]).concat(again.headers["set-cookie"] ?? []).some((line) => line.startsWith("hub_session=;")));
});

test("with sessions on, the logs never hold the token, a cookie or a session's key", async () => {
  const logs: string[] = [];
  const { app } = await buildWithSessions({ logs, guard: true });
  const phone = await sessionLogin(app);
  const other = await sessionLogin(app);
  await app.inject({ method: "POST", url: "/auth/login", headers: https, payload: { token: "guess-PURPLE" } });
  await app.inject({ method: "GET", url: "/auth/sessions", cookies: { hub_session: phone.value } });
  await app.inject({ method: "DELETE", url: `/auth/sessions/${sessionKey(other.value).slice(0, 12)}`, cookies: { hub_session: phone.value } });
  await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: { hub_session: phone.value } });
  await app.inject({ method: "POST", url: "/auth/logout", headers: https, cookies: { hub_session: phone.value } });
  const all = logs.join("");
  for (const secret of ["test-token", "PURPLE", phone.value, other.value, sessionKey(phone.value), sessionKey(other.value), "Pixel"]) assert.equal(all.includes(secret), false, secret);
  const events = logs.map((line) => JSON.parse(line)).filter((line) => line.session !== undefined).map((line) => line.session.event);
  assert.deepEqual(events, ["login", "login", "removed", "removed", "logout"]);
});

test("a log-out that can't be saved is a 500 and the device stays listed, for one device and for the others", async () => {
  const disk = { failing: false };
  const { app, sessions } = await buildWithSessions({ disk });
  const phone = await sessionLogin(app);
  const laptop = await sessionLogin(app);
  disk.failing = true;
  const one = await app.inject({ method: "DELETE", url: `/auth/sessions/${sessionKey(laptop.value).slice(0, 12)}`, cookies: { hub_session: phone.value } });
  assert.equal(one.statusCode, 500);
  assert.match(one.json().error, /couldn't be saved/);
  const others = await app.inject({ method: "POST", url: "/auth/sessions/others", cookies: { hub_session: phone.value } });
  assert.equal(others.statusCode, 500);
  const own = await app.inject({ method: "DELETE", url: `/auth/sessions/${sessionKey(phone.value).slice(0, 12)}`, cookies: { hub_session: phone.value } });
  assert.equal(own.statusCode, 500);
  assert.equal(own.headers["set-cookie"], undefined, "this device's cookie isn't cleared when its log-out wasn't saved");
  assert.equal((await sessions.list(null)).length, 2);
  assert.notEqual(await sessions.keyOf(laptop.value), null);
});

test("logging out when the login can't be ended on the hub is a 500 that says so, never logged out, and this browser's cookies are still cleared", async () => {
  const disk = { failing: false };
  const { app, sessions } = await buildWithSessions({ disk });
  const phone = await sessionLogin(app);
  disk.failing = true;
  const response = await app.inject({ method: "POST", url: "/auth/logout", headers: https, cookies: { hub_session: phone.value } });
  assert.equal(response.statusCode, 500);
  assert.match(response.json().error, /couldn't be saved/);
  const setCookies = ([] as string[]).concat(response.headers["set-cookie"] ?? []);
  for (const name of ["hub_session", "hub_token"]) assert.ok(setCookies.some((line) => line.startsWith(`${name}=;`) && line.includes("Expires=Thu, 01 Jan 1970")), name);
  assert.equal((await sessions.list(null)).length, 1, "it's still listed, so it can be ended from another device");
  disk.failing = false;
  const again = await app.inject({ method: "POST", url: "/auth/logout", headers: https, cookies: { hub_session: phone.value } });
  assert.deepEqual([again.statusCode, again.json(), (await sessions.list(null)).length], [200, { status: "logged out" }, 0]);
});

test("a login or logout body up to its small limit works as before, and one byte more is a 413 before it's read as JSON, so no token is checked or counted", async () => {
  const counted: string[] = [];
  const app = Fastify();
  await app.register(cookie);
  app.register(auth, { prefix: "/auth", apiToken: "test-token", tally: { add: (kind: string) => void counted.push(kind) } as never });
  const padded = (start: string, bytes: number) => `${start}${" ".repeat(bytes - start.length - 1)}}`;
  const send = (url: string, payload: string) => app.inject({ method: "POST", url, headers: { "content-type": "application/json" }, payload });
  assert.deepEqual([loginBodyLimit, logoutBodyLimit], [1024, 256]);
  const fits = await send("/auth/login", padded('{"token":"test-token"', loginBodyLimit));
  assert.deepEqual([fits.statusCode, fits.json(), fits.cookies[0]?.name], [200, { status: "logged in" }, "hub_token"]);
  const wrong = await send("/auth/login", padded('{"token":"wrong"', loginBodyLimit));
  assert.equal(wrong.statusCode, 401);
  assert.deepEqual(counted, ["login"]);
  for (const start of ['{"token":"test-token"', '{"token":"wrong"', '{"token":[[[[[[[[']) {
    const over = await send("/auth/login", padded(start, loginBodyLimit + 1));
    assert.deepEqual([over.statusCode, over.json().code, over.cookies.length], [413, "FST_ERR_CTP_BODY_TOO_LARGE", 0], start);
  }
  assert.deepEqual(counted, ["login"], "a body over the limit never reaches the token check");
  const unsized = await app.inject({ method: "POST", url: "/auth/login", headers: { "content-type": "text/plain" }, payload: "x".repeat(loginBodyLimit + 1) });
  assert.equal(unsized.statusCode, 413, "whatever it says it is");
  const out = await send("/auth/logout", padded("{", logoutBodyLimit));
  assert.deepEqual([out.statusCode, out.json()], [200, { status: "logged out" }]);
  assert.equal((await send("/auth/logout", padded("{", logoutBodyLimit + 1))).statusCode, 413);
  assert.equal((await app.inject({ method: "POST", url: "/auth/logout" })).statusCode, 200, "the page's own logout sends no body");
});
