import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { createMail } from "../google/gmail.js";
import { standInSettings } from "../google/stand-in.js";
import { createLockdown, lockdownPath } from "../lockdown/lockdown.js";
import { leftoverFilesIn } from "../privacy/leftover.js";
import { createEmailBox } from "./gmail-box.js";
import { standInGmail } from "./stand-in.js";

const switches = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_INBOX", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "MODES", "REMINDERS", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "WALL", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES"];
const token = "test-token-0123456789abcdef0123456789";
const env: Record<string, string> = { API_TOKEN: token, JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef01", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(switches.map((name) => [name, "off"])), NTFY_TOPIC: "test-topic", GMAIL: "on", EMAIL_READER: "on", GOOGLE_CLIENT_ID: standInSettings.clientId, GOOGLE_CLIENT_SECRET: standInSettings.clientSecret };
const phone = { cookies: { hub_token: token }, headers: { "sec-fetch-site": "same-origin", origin: "https://hub.home" } };

test("in the real app a lockdown stops what's being asked of Gmail there and then, not at the next look round", async (t) => {
  const config = readConfig(env);
  const gmail = standInGmail({ mail: [] });
  const lockdown = createLockdown({ file: lockdownPath(mkdtempSync(join(tmpdir(), "email-lock-"))) });
  await lockdown.load();
  const asked: AbortSignal[] = [];
  const box = createEmailBox({ auth: gmail.auth, fetcher: gmail.fetcher });
  const hanging = (_account: unknown, signal: AbortSignal) =>
    new Promise<string>((_resolve, reject) => {
      asked.push(signal);
      signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true });
    });
  const dir = join(mkdtempSync(join(tmpdir(), "email-app-")), "email");
  const app = await buildApp({ logger: false, proxyLookup: async () => [], config: { ...config, lockdown: { on: true, suggest: false } }, lockdown, google: { auth: gmail.auth, mail: createMail({ auth: gmail.auth, fetcher: gmail.fetcher }) }, emailParts: { box: { ...box, latest: hanging } }, emailDir: dir, privacyFiles: { ...leftoverFilesIn(mkdtempSync(join(tmpdir(), "email-left-"))), email: dir } });
  t.after(() => app.close());
  assert.equal((await app.inject({ method: "POST", url: "/email/look/count", ...phone, payload: {} })).statusCode, 202);
  for (let turn = 0; turn < 1_000 && asked.length < 2; turn += 1) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(asked.map((one) => one.aborted), [false, false]);
  await lockdown.lock("phone", new Date());
  assert.deepEqual(asked.map((one) => one.aborted), [true, true]);
});
