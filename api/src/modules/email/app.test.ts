import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createMail } from "../google/gmail.js";
import { standInSettings } from "../google/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import { leftoverFilesIn } from "../privacy/leftover.js";
import { createEmailBox } from "./gmail-box.js";
import { emailTitle } from "./privacy.js";
import { emailFromServer } from "./routes.js";
import { standInGmail, standInMail } from "./stand-in.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const token = "test-token-0123456789abcdef0123456789";
const jarvisToken = "test-jarvis-token-0123456789abcdef01";
const wallToken = "test-wall-token-0123456789abcdef0123";
const env: Record<string, string> = { API_TOKEN: token, JARVIS_API_TOKEN: jarvisToken, QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", MODES: "on", NTFY_TOPIC: "test-topic", PRIVACY: "on", PRIVACY_FORGET: "on", GMAIL: "on", GOOGLE_CLIENT_ID: standInSettings.clientId, GOOGLE_CLIENT_SECRET: standInSettings.clientSecret };
const phone = { cookies: { hub_token: token }, headers: { "sec-fetch-site": "same-origin" } };
const jarvis = { headers: { authorization: `Bearer ${jarvisToken}` } };

async function built(reader: "on" | "off", dir = join(mkdtempSync(join(tmpdir(), "email-app-")), "email"), more: Record<string, string> = {}) {
  const config = readConfig({ ...env, ...more, EMAIL_READER: reader });
  const gmail = standInGmail({ mail: [standInMail({ id: "one", at: Date.now() - 86_400_000, from: "Hill Garage <service@hillgarage.example>", subject: "Your MOT is due" })] });
  const lockdown = createLockdown({ file: lockdownPath(mkdtempSync(join(tmpdir(), "email-lock-"))) });
  await lockdown.load();
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: config.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date());
  const app = await buildApp({ logger: false, proxyLookup: async () => [], config: { ...config, lockdown: { on: true, suggest: false } }, lockdown, modes, google: { auth: gmail.auth, mail: createMail({ auth: gmail.auth, fetcher: gmail.fetcher }) }, emailParts: { box: createEmailBox({ auth: gmail.auth, fetcher: gmail.fetcher }) }, emailDir: dir, deliveriesFile: join(dirname(dir), "deliveries.json"), privacyFiles: { ...leftoverFilesIn(mkdtempSync(join(tmpdir(), "email-left-"))), email: dir } });
  return { app, gmail, lockdown, modes, dir };
}

test("in the real app the email routes are there only with the switch on, and each one knows who's asking", async () => {
  const off = await built("off");
  assert.equal((await off.app.inject({ method: "GET", url: "/email", ...phone })).statusCode, 404);
  assert.equal((await off.app.inject({ method: "GET", url: "/email/next?lane=quick", ...jarvis })).statusCode, 404);
  await off.app.close();
  const { app } = await built("on");
  const got = async (options: object, url: string) => (await app.inject({ method: "GET", url, ...options })).statusCode;
  const others: [string, object, number][] = [["nobody", {}, 401], ["the hub's token", { headers: { authorization: `Bearer ${token}` } }, 403], ["the wall", { cookies: { wall_token: wallToken } }, 403]];
  for (const [who, options, status] of others) for (const url of ["/email", "/email/senders", "/email/message/a-one", "/email/aloud", "/email/morning"]) assert.ok([status, 401].includes(await got(options, url)), `${url} by ${who}`);
  assert.equal(await got(phone, "/email"), 200);
  assert.equal(await got(phone, "/email/aloud"), 403);
  assert.equal(await got(jarvis, "/email"), 403);
  assert.equal(await got(jarvis, "/email/aloud"), 200);
  await app.close();
});

test("Jarvis's token gets nothing about email through Caddy, only from the server itself, whatever the hub is told about its proxy", async () => {
  const routes: [method: "GET" | "POST", url: string][] = [["GET", "/email/aloud"], ["GET", "/email/morning"], ["POST", "/email/morning/said"], ["POST", "/email/question"], ["POST", "/email/reply"], ["GET", "/email/next?lane=quick"], ["POST", `/email/work/${"0".repeat(16)}`]];
  for (const proxy of [{}, { TRUSTED_PROXY: "caddy" }] as Record<string, string>[]) {
    const { app, gmail } = await built("on", undefined, proxy);
    for (const [method, url] of routes) {
      for (const forwarded of [{ "x-forwarded-for": "192.0.2.7" }, { "X-Forwarded-Proto": "https" }, { "x-forwarded-host": "api.home" }]) {
        const got = await app.inject({ method, url, headers: { ...jarvis.headers, ...forwarded }, ...(method === "POST" ? { payload: {} } : {}) });
        assert.deepEqual([got.statusCode, got.json()], [403, emailFromServer], `${url} ${JSON.stringify(proxy)}`);
      }
    }
    assert.equal(gmail.seen.length, 0);
    assert.equal((await app.inject({ method: "GET", url: "/email/aloud", ...jarvis })).statusCode, 200);
    assert.equal((await app.inject({ method: "GET", url: "/email", ...phone, headers: { ...phone.headers, "x-forwarded-proto": "https", "x-forwarded-for": "192.0.2.7" } })).statusCode, 200, "his phone comes through Caddy");
    await app.close();
  }
});

test("it starts by itself when the hub starts listening, and never before", async () => {
  const { app, dir } = await built("on");
  await app.ready();
  assert.equal(existsSync(dir), false);
  await app.listen({ port: 0, host: "127.0.0.1" });
  for (let i = 0; i < 100 && !existsSync(join(dir, "key")); i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(existsSync(join(dir, "key")));
  await app.close();
});

test("in the real app guest mode and a lockdown hide email from the phone and from Jarvis", async () => {
  const { app, lockdown, modes, gmail } = await built("on");
  const both = async () => [(await app.inject({ method: "GET", url: "/email", ...phone })).statusCode, (await app.inject({ method: "GET", url: "/email/aloud", ...jarvis })).statusCode];
  await modes.set({ mode: "guest", until: null, by: "phone" }, new Date());
  assert.deepEqual(await both(), [409, 409]);
  await modes.set({ mode: "normal", until: null, by: "phone" }, new Date());
  await lockdown.lock("phone", new Date());
  assert.deepEqual(await both(), [423, 423]);
  assert.equal(gmail.seen.length, 0);
  await app.close();
});

test("the hub's own copy of the unread list goes when an email's archived, and again when that's undone", async () => {
  const { app } = await built("on");
  const unread = async () => (await app.inject({ method: "GET", url: "/mail", ...phone })).json().accounts.map((one: { messages: { id: string }[] }) => one.messages.map((message) => message.id));
  const tap = async (url: string) => (await app.inject({ method: "POST", url, ...phone, headers: { ...phone.headers, origin: "https://hub.home" }, payload: {} })).json();
  assert.equal((await app.inject({ method: "GET", url: "/email", ...phone })).statusCode, 200);
  assert.deepEqual((await unread()).flat(), ["one"]);
  const { undo } = await tap("/email/message/a-one/archive");
  assert.deepEqual((await unread()).flat(), []);
  assert.deepEqual(await tap(`/email/undo/${undo}`), { count: 1 });
  assert.deepEqual((await unread()).flat(), ["one"]);
  await app.close();
});

test("no word out of a subject reaches the wall, its new Home page included: only how many parcels, and shops from the hub's own list", async () => {
  const { app, gmail } = await built("on", undefined, { DELIVERIES: "on" });
  gmail.deliver(standInMail({ id: "p1", at: Date.now() - 1_000, subject: "Your Hollin Tea order is out for delivery" }), standInMail({ id: "p2", at: Date.now() - 2_000, subject: "Your Amazon order is out for delivery" }));
  assert.equal((await app.inject({ method: "GET", url: "/deliveries", ...phone })).json().count, 2);
  for (const url of ["/wall/look/home", "/wall"]) {
    const { statusCode, body } = await app.inject({ method: "GET", url, cookies: { wall_token: wallToken } });
    assert.deepEqual([statusCode, /Amazon/.test(body), /Hollin/.test(body)], [200, true, false], url);
  }
  await app.close();
});

test("What the hub knows about me lists it and its Forget clears the folder; switched off, what's left is listed and forgotten too", async () => {
  const { app, dir } = await built("on");
  assert.equal((await app.inject({ method: "GET", url: "/email", ...phone })).statusCode, 200);
  assert.deepEqual(readdirSync(dir), ["key"]);
  writeFileSync(join(dir, "judged.json.bad"), "old");
  const rowOf = async (from: typeof app) => ((await from.inject({ method: "GET", url: "/privacy", ...phone })).json().stores as { id: string; title: string; items: number }[]).find((one) => one.id === "email");
  assert.equal((await rowOf(app))?.title, emailTitle);
  assert.equal((await app.inject({ method: "POST", url: "/privacy/email/forget", ...phone, payload: { yes: "email" } })).statusCode, 200);
  assert.deepEqual(readdirSync(dir), ["key"]);
  await app.close();
  const left = join(mkdtempSync(join(tmpdir(), "email-left-")), "email");
  mkdirSync(left);
  writeFileSync(join(left, "judged.json"), "{}");
  const off = await built("off", left);
  assert.equal((await rowOf(off.app))?.title, `${emailTitle} (switched off)`);
  assert.equal((await off.app.inject({ method: "POST", url: "/privacy/email/forget", ...phone, payload: { yes: "email" } })).statusCode, 200);
  assert.deepEqual(readdirSync(left), []);
  assert.equal(await rowOf(off.app), undefined);
  await off.app.close();
});
