import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { connectionList } from "../connections/list.js";
import { createDeliveries } from "../deliveries/deliveries.js";
import { createGoogleAuth, readSaved, tokensFile } from "../google/auth.js";
import { createMail } from "../google/gmail.js";
import { calendarScope, gmailModifyScope, gmailScope, googleScopesFor, hasScope, oldGmailScope, type GoogleSettings } from "../google/settings.js";
import { hubSettings } from "../settings/registry.js";
import { featuresShown } from "../system/shown.js";
import { trialConfig } from "../trial/trial.js";
import { createEmailBox } from "./gmail-box.js";
import { readEmailReader } from "./settings.js";
import { standInGmail, standInMail } from "./stand-in.js";

const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const google = { GOOGLE_CLIENT_ID: "123456789012-abcdefghij0123456789klmnopqrstuv.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "GOCSPX-madeUpSecretForTests01" };
const gmail = { ...fewest, ...google, GMAIL: "on" };
const start = Date.parse("2026-12-23T09:00:00Z");

test("EMAIL_READER is off unless on, needs GMAIL, is a desk setting, and turns the phone's email reader on in the features list", () => {
  assert.equal(readConfig(gmail).google?.reader, undefined);
  assert.deepEqual(readConfig({ ...gmail, EMAIL_READER: "off" }).google, readConfig(gmail).google, "off, the sign-in is as it was");
  assert.equal(readConfig({ ...gmail, EMAIL_READER: "on" }).google?.reader, true);
  assert.throws(() => readConfig({ ...fewest, EMAIL_READER: "on" }), { message: "Settings in api/.env with a value that isn't allowed: EMAIL_READER (on needs GMAIL=on too, since it reads the same Gmail through the same sign-in)" });
  assert.throws(() => readConfig({ ...fewest, ...google, GOOGLE_CALENDAR: "on", EMAIL_READER: "on" }), /EMAIL_READER \(on needs GMAIL=on too/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...gmail, EMAIL_READER: value }), { message: "Settings in api/.env with a value that isn't allowed: EMAIL_READER (off or on)" }, value);
  assert.deepEqual([readEmailReader({}, true), readEmailReader({ EMAIL_READER: "on" }, true)], [{ on: false, notAllowed: [] }, { on: true, notAllowed: [] }]);
  assert.deepEqual(hubSettings.find((one) => one.key === "EMAIL_READER"), { key: "EMAIL_READER", name: "finding what matters in your email, by Claude", category: "day", phone: "desk" });
  const shown = (env: Record<string, string>) => (featuresShown(readConfig(env), false) as Record<string, unknown>).emailReader;
  assert.deepEqual([shown(fewest), shown(gmail), shown({ ...gmail, EMAIL_READER: "on" })], [undefined, undefined, true]);
  assert.ok(connectionList.find((one) => one.id === "google")?.switches.includes("EMAIL_READER"));
  assert.equal(trialConfig(readConfig({ ...gmail, EMAIL_READER: "on" })).google, undefined, "a trial hub asks nothing of his Gmail");
});

test("the sign-in asks for one Gmail permission, never two: the wider one with the reader on, the narrow one with it off", () => {
  assert.equal(gmailModifyScope, "https://www.googleapis.com/auth/gmail.modify");
  const scopes = (env: Record<string, string>) => readConfig({ ...gmail, GOOGLE_CALENDAR: "on", ...env }).google?.scopes;
  assert.deepEqual(scopes({}), [calendarScope, gmailScope]);
  assert.deepEqual(scopes({ EMAIL_READER: "on" }), [calendarScope, gmailModifyScope]);
  assert.deepEqual(googleScopesFor(true, false, false, true), [calendarScope], "without Gmail the reader asks for nothing");
  assert.deepEqual([hasScope([gmailModifyScope], gmailScope), hasScope([gmailScope], gmailModifyScope), hasScope([oldGmailScope], gmailScope)], [true, false, false]);
});

async function signedIn(reader: boolean, scopes: string[]) {
  const dir = await mkdtemp(join(tmpdir(), "email-sign-in-"));
  const mail = [standInMail({ id: "m1", at: start - 60_000, from: "Parcels <hello@parcels.example>", subject: "Your Hollin Tea order is out for delivery" }), standInMail({ id: "m2", at: start - 120_000, subject: "Read already", labels: ["INBOX"] }), standInMail({ account: "b", id: "n1", at: start - 60_000, subject: "On the other account" })];
  const stand = standInGmail({ mail, now: () => start, accounts: { a: { address: "first@example.com", scopes }, b: { address: "second@example.com" } } });
  const settings = readConfig({ ...gmail, ...(reader ? { EMAIL_READER: "on" } : {}) }).google as GoogleSettings;
  const auth = createGoogleAuth({ settings, dir, fetcher: stand.fetcher, now: () => start });
  const signIn = async (id: "a" | "b") => auth.finishSignIn({ code: `stand-in-code-${id}`, state: new URL(auth.startSignIn(id, null).url).searchParams.get("state") as string });
  await signIn("a");
  return { dir, stand, auth, signIn, gone: () => rm(dir, { recursive: true, force: true }) };
}

test("today's unread email and deliveries read with either permission, whichever way the switch is, and only the older one is still refused", async () => {
  for (const reader of [true, false]) {
    for (const scopes of [[gmailScope], [gmailModifyScope], [calendarScope, gmailModifyScope]]) {
      const { stand, auth, dir, gone } = await signedIn(reader, scopes);
      try {
        const name = `${reader ? "on" : "off"} ${scopes.join(" ")}`;
        const mail = createMail({ auth, fetcher: stand.fetcher, now: () => start });
        const read = await mail.read();
        assert.deepEqual([read.accounts[0].state, read.accounts[0].unread, read.accounts[0].messages.map((one) => [one.from, one.subject])], ["ok", 1, [["Parcels", "Your Hollin Tea order is out for delivery"]]], name);
        assert.ok(stand.seen.filter((one) => one.url.hostname === "gmail.googleapis.com").every((one) => one.method === "GET" && !one.url.searchParams.has("q") && one.url.searchParams.get("format") !== "full"), name);
        const view = await createDeliveries({ mail, file: join(dir, "deliveries.json"), now: () => start }).view(false);
        assert.deepEqual(view.deliveries.map((one) => [one.shop, one.status]), [["Hollin Tea", "out"]], name);
      } finally {
        await gone();
      }
    }
    const older = await signedIn(reader, [oldGmailScope]);
    try {
      const read = await createMail({ auth: older.auth, fetcher: older.stand.fetcher, now: () => start }).read();
      assert.deepEqual([read.accounts[0].state, read.accounts[0].unread], ["no-access", null]);
      assert.equal(older.stand.seen.filter((one) => one.url.hostname === "gmail.googleapis.com").length, 0);
    } finally {
      await older.gone();
    }
  }
});

test("the Google page is told what's missing: the wider permission only while the reader's on, and nothing once an account has it, the reader off again included", async () => {
  for (const [reader, scopes, missing] of [[true, [gmailScope], [gmailModifyScope]], [true, [gmailModifyScope], []], [false, [gmailModifyScope], []], [false, [gmailScope], []], [false, [oldGmailScope], [gmailScope]]] as [boolean, string[], string[]][]) {
    const { auth, stand, gone } = await signedIn(reader, scopes);
    try {
      assert.deepEqual((await auth.status()).accounts[0].missing, missing, `${reader} ${scopes.join(" ")}`);
      const ready = (await createEmailBox({ auth, fetcher: stand.fetcher }).accounts())[0].ready;
      assert.equal(ready, scopes.includes(gmailModifyScope));
    } finally {
      await gone();
    }
  }
});

test("signing one account out to sign it in again with the wider permission leaves the other one signed in and working", async () => {
  const { auth, stand, signIn, dir, gone } = await signedIn(true, [gmailScope]);
  try {
    await signIn("b");
    const box = createEmailBox({ auth, fetcher: stand.fetcher, now: () => start });
    const signal = new AbortController().signal;
    assert.deepEqual((await box.accounts()).map((one) => [one.id, one.ready]), [["a", false], ["b", true]]);
    assert.deepEqual(await auth.signOut("a"), { signedIn: false, revoked: true });
    assert.deepEqual(readSaved(await readFile(join(dir, tokensFile), "utf8"))?.map((one) => [one.id, one.refreshToken]), [["b", "1//stand-in-b"]]);
    assert.equal((await box.head("b", "n1", signal))?.id, "n1");
    stand.scopes("a", [gmailModifyScope]);
    await signIn("a");
    assert.deepEqual((await box.accounts()).map((one) => [one.id, one.ready]), [["a", true], ["b", true]]);
    assert.equal((await box.whole("a", "m1", signal))?.id, "m1");
    assert.equal(await box.address("b", signal), "second@example.com");
  } finally {
    await gone();
  }
});
