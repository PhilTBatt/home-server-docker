import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import type { Caller } from "../../caller.js";
import { readConfig } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import { countsOnly, type MailRead } from "./gmail.js";
import { mail, mailForPhone, mailGuest, mailLocked, type MailRouteOptions } from "./mail-routes.js";
import type { GoogleParts } from "./setup.js";
import { standInSettings } from "./stand-in.js";

const read: MailRead = { source: { state: "ok", why: null }, at: "2026-11-30T08:00:00.000Z", accounts: [{ id: "a", label: "Home", state: "ok", why: null, unread: 3, more: 2, messages: [{ from: "Corner Shop", subject: "Your order", at: "2026-11-30T07:59:00.000Z" }] }] };
const counts = { source: read.source, at: read.at, countsOnly: true, accounts: [{ id: "a", label: "Home", state: "ok", why: null, unread: 3 }] };

async function mailApp(options: MailRouteOptions) {
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = request.headers["x-test-caller"] as Caller));
  await app.register(mail, { prefix: "/mail", ...options });
  return (url: string, caller: Caller) => app.inject({ method: "GET", url, headers: { "x-test-caller": caller } });
}

test("with the email reader on, GET /mail/subjects is counts only and GET /mail is the phone's login alone, so no token ever gets a sender or a subject", async () => {
  assert.deepEqual(countsOnly(read), counts);
  let asked = 0;
  const get = await mailApp({ mail: { read: async () => (asked++, read) }, reader: { guest: () => false, locked: () => false } });
  for (const caller of ["jarvis", "hub", "wall", "none"] as Caller[]) {
    const refused = await get("/mail", caller);
    assert.deepEqual([refused.statusCode, refused.json()], [403, mailForPhone], caller);
  }
  assert.equal(asked, 0, "refused before Gmail's asked");
  for (const caller of ["jarvis", "hub"] as Caller[]) {
    const reply = await get("/mail/subjects", caller);
    assert.deepEqual([reply.statusCode, reply.headers["cache-control"], reply.json()], [200, "no-store", counts], caller);
  }
  const phone = await get("/mail", "login");
  assert.deepEqual([phone.statusCode, phone.json()], [200, read]);
});

test("with the email reader on, guest mode and lockdown hide the lot, today's card included, even if they start while Gmail's answering", async () => {
  let [guest, locked, starts] = [false, false, null as "guest" | "locked" | null];
  let asked = 0;
  const get = await mailApp({
    mail: {
      read: async () => {
        asked++;
        if (starts === "guest") guest = true;
        if (starts === "locked") locked = true;
        return read;
      },
    },
    reader: { guest: () => guest, locked: () => locked },
  });
  for (const [url, caller] of [["/mail", "login"], ["/mail/subjects", "jarvis"]] as const) {
    for (const [what, status, why] of [["guest", 409, mailGuest], ["locked", 423, mailLocked]] as const) {
      [guest, locked, starts] = [what === "guest", what === "locked", null];
      const before = await get(url, caller);
      assert.deepEqual([before.statusCode, before.json(), asked], [status, why, 0], `${url} ${what}: refused before Gmail's asked`);
      [guest, locked, starts] = [false, false, what];
      const during = await get(url, caller);
      assert.deepEqual([during.statusCode, during.json()], [status, why], `${url} ${what} as it's read`);
      asked = 0;
    }
  }
});

test("with the email reader off nothing changes: Jarvis's token still gets subjects without senders, in guest mode too", async () => {
  const get = await mailApp({ mail: { read: async () => read } });
  assert.deepEqual((await get("/mail", "hub")).json(), read);
  assert.deepEqual((await get("/mail/subjects", "jarvis")).json().accounts[0].messages, [{ subject: "Your order", at: "2026-11-30T07:59:00.000Z" }]);
});

test("in the app, EMAIL_READER decides it: Jarvis's own token and the hub's get counts, guest mode nothing, and off it's as it was", async () => {
  const jarvisToken = "test-jarvis-token-0123456789abcdef01";
  const env: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", JARVIS_API_TOKEN: jarvisToken, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", LOGIN_GUARD: "off", MODES: "on" };
  for (const key of ["DAILY_SUMMARY", "DEALS", "TRAIN_ALERTS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "MORNING", "SWITCHES"]) env[key] = "off";
  const hubToken = env.API_TOKEN;
  let mode = "normal";
  const modes = { view: () => ({ mode }), set: () => ({}) } as unknown as Modes;
  const google = { auth: { accounts: async () => [], status: async () => ({ accounts: [], signingIn: null, redirectUri: "" }) }, mail: { read: async () => read } } as unknown as GoogleParts;
  const config = readConfig(env);
  for (const reader of [true, false]) {
    mode = "normal";
    const app = await buildApp({ logger: false, config: { ...config, google: { ...standInSettings, gmail: true, reader } }, modes, google });
    const get = (url: string, bearer: string) => app.inject({ method: "GET", url, headers: { authorization: `Bearer ${bearer}` } });
    for (const bearer of [jarvisToken, hubToken]) {
      const subjects = await get("/mail/subjects", bearer);
      assert.equal(subjects.statusCode, 200);
      assert.equal(JSON.stringify(subjects.json()).includes("Your order"), !reader);
      assert.equal((await get("/mail", bearer)).statusCode, reader ? 403 : 200);
    }
    assert.equal((await app.inject({ method: "GET", url: "/mail", cookies: { hub_token: hubToken } })).json().accounts[0].messages[0].from, "Corner Shop", "the phone still gets its card");
    assert.equal((await get("/system/features", hubToken)).json().emailReader, reader ? true : undefined);
    mode = "guest";
    assert.equal((await get("/mail/subjects", jarvisToken)).statusCode, reader ? 409 : 200);
    assert.equal((await app.inject({ method: "GET", url: "/mail", cookies: { hub_token: hubToken } })).statusCode, reader ? 409 : 200);
    await app.close();
  }
});
