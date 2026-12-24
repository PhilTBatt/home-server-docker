import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createGoogleAuth } from "../google/auth.js";
import { gmailModifyScope, gmailScope } from "../google/settings.js";
import { standInSettings } from "../google/stand-in.js";
import { mailboxFrom, readMailbox, standInGmail, standInMail, standInSearch, standInUnitsAMinute, type StandInGmail } from "./stand-in.js";

const start = Date.parse("2026-12-23T09:00:00Z");
const day = 86_400_000;
const base = "https://gmail.googleapis.com/gmail/v1/users/me";

type Reply = { status: number; headers: Headers; text: string; body: any };

async function ask(gmail: StandInGmail, path: string, body?: unknown, method = body === undefined ? "GET" : "POST", account: "a" | "b" = "a"): Promise<Reply> {
  const token = await gmail.auth.accessToken(account);
  const response = await gmail.fetcher(`${base}${path}`, { method, headers: { Authorization: `Bearer ${token}` }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const text = await response.text();
  let read: unknown = null;
  try {
    read = JSON.parse(text);
  } catch {
    read = null;
  }
  return { status: response.status, headers: response.headers, text, body: read };
}

const letters = [
  standInMail({ id: "m1", at: start - day, from: "Amazon <orders@amazon.example>", subject: "Your printer is on its way", text: "Order 204-1234567 for the printer" }),
  standInMail({ id: "m2", at: start - 2 * day, from: "Jo Bloggs <jo@example.org>", subject: "Boiler", text: "Can you let the engineer in on Friday?", labels: ["INBOX"] }),
  standInMail({ id: "m3", at: start - 40 * day, from: "Deals <deals@shop.example>", subject: "50% off", text: "Everything must go", labels: ["INBOX", "UNREAD", "CATEGORY_PROMOTIONS"] }),
  standInMail({ id: "m4", at: start - 3 * day, from: "first@example.com", to: "jo@example.org", subject: "Re: Boiler", text: "Yes, that's fine", labels: ["SENT"], threadId: "m2" }),
  standInMail({ id: "m5", at: start - 3 * day, from: "Winner <win@scam.invalid>", subject: "You have won", text: "Click", labels: ["SPAM", "UNREAD"] }),
  standInMail({ account: "b", id: "n1", at: start - day, subject: "The other account" }),
];

const ids = (reply: Reply) => (reply.body.messages ?? []).map((one: { id: string }) => one.id);

test("the pretend Gmail lists newest first with the searches the hub uses, leaves spam out, and leaves the list out when nothing matches", async () => {
  const gmail = standInGmail({ mail: letters, now: () => start });
  const found = async (q: string) => ids(await ask(gmail, `/messages?${new URLSearchParams({ q }).toString()}`));
  assert.deepEqual(ids(await ask(gmail, "/messages")), ["m1", "m2", "m4", "m3"]);
  assert.deepEqual(ids(await ask(gmail, "/messages", undefined, "GET", "b")), ["n1"]);
  assert.deepEqual(await found("in:inbox is:unread"), ["m1", "m3"]);
  assert.deepEqual(await found("in:sent"), ["m4"]);
  assert.deepEqual(await found("in:inbox -category:promotions"), ["m1", "m2"]);
  assert.deepEqual(await found("-in:sent -category:{promotions social}"), ["m1", "m2"]);
  assert.deepEqual(await found("from:jo"), ["m2"]);
  assert.deepEqual(await found("from:orders@amazon.example"), ["m1"]);
  assert.deepEqual(await found("subject:(printer way)"), ["m1"]);
  assert.deepEqual(await found("subject:boiler OR subject:printer"), ["m1", "m2", "m4"]);
  assert.deepEqual(await found('"let the engineer in"'), ["m2"]);
  assert.deepEqual(await found("engineer printer"), []);
  assert.deepEqual(await found(`after:${Math.floor((start - 2 * day) / 1000)} before:${Math.floor((start - day) / 1000)}`), ["m2"]);
  assert.deepEqual(await found("newer_than:30d"), ["m1", "m2", "m4"]);
  assert.deepEqual(await found("older_than:1m"), ["m3"]);
  assert.deepEqual(await found("after:2026/12/22 before:2026/12/23"), ["m1"], "a date is midnight in California, 8 am here");
  assert.deepEqual(await found("rfc822msgid:<m2@example.org>"), ["m2"]);
  assert.deepEqual(await found("in:anywhere won"), ["m5"]);
  const none = await ask(gmail, "/messages?q=nothinglikethis");
  assert.deepEqual(none.body, { resultSizeEstimate: 0 });
  assert.equal((await ask(gmail, "/messages?q=wibble:yes")).status, 400, "an operator it doesn't know is refused, so a test finds out");
  assert.throws(() => standInSearch("(a", start));
  assert.deepEqual(ids(await ask(gmail, "/messages?labelIds=INBOX&labelIds=UNREAD&maxResults=1&fields=messages(id),nextPageToken")), ["m1"]);
});

test("pages are 500 at most and carry on where the last one ended", async () => {
  const gmail = standInGmail({ mail: Array.from({ length: 1100 }, (_, index) => standInMail({ id: `p${index}`, at: start - index * 60_000 })), now: () => start });
  const first = await ask(gmail, "/messages?maxResults=500&fields=messages(id,threadId),nextPageToken");
  assert.deepEqual([first.body.messages.length, first.body.messages[0], "resultSizeEstimate" in first.body], [500, { id: "p0", threadId: "p0" }, false]);
  const second = await ask(gmail, `/messages?maxResults=500&pageToken=${first.body.nextPageToken}`);
  const third = await ask(gmail, `/messages?maxResults=500&pageToken=${second.body.nextPageToken}`);
  assert.deepEqual([second.body.messages[0].id, third.body.messages.length, third.body.nextPageToken], ["p500", 100, undefined]);
  assert.equal((await ask(gmail, "/messages?maxResults=501")).status, 400);
});

test("one email comes with only the headers asked for, or whole with real parts: both kinds of words, HTML alone, words behind an attachment, another charset and both sorts of base64", async () => {
  const words = (id: string, more: Partial<Parameters<typeof standInMail>[0]>) => standInMail({ id, at: start, ...more });
  const gmail = standInGmail({
    mail: [
      words("both", { text: "Plain \u00a31.20", html: "<p>Rich \u00a31.20</p>", attachments: [{ name: "bill.pdf", type: "application/pdf", size: 3, data: Buffer.from("pdf").toString("base64") }] }),
      words("rich", { html: "<style>p{color:red}</style><p>It's here &amp; now</p>" }),
      words("apart", { text: "A long one", apart: true }),
      words("odd", { text: "Caf\u00e9 \u20ac5", charset: "windows-1252" }),
      words("padded", { text: "ab??>>", padded: true }),
      words("empty", { text: "", labels: [] }),
    ],
    now: () => start,
  });
  const head = await ask(gmail, "/messages/both?format=metadata&metadataHeaders=from&metadataHeaders=Subject");
  assert.deepEqual(head.body.payload, { mimeType: "multipart/mixed", headers: [{ name: "From", value: "Corner Shop <hello@shop.example>" }, { name: "Subject", value: "Hello" }] });
  assert.deepEqual([head.body.internalDate, typeof head.body.historyId, head.body.snippet], [String(start), "string", "Plain \u00a31.20"]);
  const whole = (await ask(gmail, "/messages/both?format=full")).body.payload;
  assert.deepEqual([whole.mimeType, whole.parts[0].mimeType, whole.parts[0].partId, whole.parts[0].parts.map((one: any) => one.partId)], ["multipart/mixed", "multipart/alternative", "0", ["0.0", "0.1"]]);
  assert.equal(Buffer.from(whole.parts[0].parts[1].body.data, "base64url").toString("utf8"), "<p>Rich \u00a31.20</p>");
  assert.deepEqual([whole.parts[1].filename, whole.parts[1].body.data], ["bill.pdf", undefined]);
  assert.equal(Buffer.from((await ask(gmail, `/messages/both/attachments/${whole.parts[1].body.attachmentId}`)).body.data, "base64url").toString("utf8"), "pdf");
  const rich = (await ask(gmail, "/messages/rich?format=full")).body;
  assert.deepEqual([rich.payload.mimeType, rich.snippet], ["text/html", "It&#39;s here &amp; now"]);
  const apart = (await ask(gmail, "/messages/apart")).body.payload.body;
  assert.equal(apart.data, undefined);
  assert.equal(Buffer.from((await ask(gmail, `/messages/apart/attachments/${apart.attachmentId}`)).body.data, "base64url").toString("utf8"), "A long one");
  const odd = (await ask(gmail, "/messages/odd")).body.payload;
  assert.equal(new TextDecoder("windows-1252").decode(Buffer.from(odd.body.data, "base64url")), "Caf\u00e9 \u20ac5");
  assert.match(odd.headers.at(-1).value, /charset="windows-1252"/);
  assert.equal((await ask(gmail, "/messages/padded")).body.payload.body.data, "YWI_Pz4-");
  const bare = (await ask(gmail, "/messages/empty")).body;
  assert.deepEqual(["labelIds" in bare, bare.payload.body], [false, { size: 0 }]);
  gmail.vanish("a", "rich");
  assert.equal((await ask(gmail, "/messages/rich")).status, 404);
  assert.ok(ids(await ask(gmail, "/messages")).includes("rich"), "still in the list, gone when it's asked for");
});

test("labels change one at a time or many, the history says so, and an old place in it is a 404", async () => {
  const gmail = standInGmail({ mail: letters, now: () => start });
  const before = (await ask(gmail, "/profile")).body;
  assert.deepEqual([before.emailAddress, before.historyId], ["first@example.com", "8000000"]);
  assert.deepEqual((await ask(gmail, "/messages/m1/modify", { addLabelIds: [], removeLabelIds: ["UNREAD"] })).body.labelIds, ["INBOX"]);
  const batch = await ask(gmail, "/messages/batchModify", { ids: ["m1", "m2", "not-there"], removeLabelIds: ["INBOX"] });
  assert.deepEqual([batch.status, batch.text], [204, ""]);
  assert.deepEqual([gmail.labels("a", "m1"), gmail.labels("a", "m2")], [[], []]);
  assert.equal((await ask(gmail, "/messages/m1/modify", { addLabelIds: ["SENT"] })).status, 400);
  assert.equal((await ask(gmail, "/messages/batchModify", { ids: Array.from({ length: 1001 }, () => "m1"), removeLabelIds: ["INBOX"] })).status, 400);
  gmail.deliver(standInMail({ id: "new1", at: start, subject: "Just in" }));
  const since = (await ask(gmail, `/history?startHistoryId=${before.historyId}&historyTypes=messageAdded`)).body;
  assert.deepEqual(since.history.map((one: any) => one.messagesAdded[0].message.id), ["new1"]);
  assert.equal((await ask(gmail, `/history?startHistoryId=${before.historyId}`)).body.history.length, 4);
  assert.deepEqual((await ask(gmail, `/history?startHistoryId=${since.historyId}`)).body, { historyId: since.historyId });
  gmail.forgetHistory("a");
  assert.equal((await ask(gmail, `/history?startHistoryId=${before.historyId}`)).status, 404);
});

test("what's sent is kept in an outbox and found in Sent, under a Message-ID of Gmail's own unless it's told to keep ours, and anything that deletes, bins or makes a filter is refused and written down", async () => {
  const gmail = standInGmail({ mail: letters, now: () => start });
  const raw = Buffer.from("From: first@example.com\r\nTo: jo@example.org\r\nSubject: Re: Boiler\r\nMessage-ID: <x1@example.com>\r\nContent-Transfer-Encoding: quoted-printable\r\n\r\nCaf=C3=A9 at=\r\n one").toString("base64url");
  const sent = (await ask(gmail, "/messages/send", { raw, threadId: "m2" })).body;
  assert.deepEqual([sent.threadId, sent.labelIds], ["m2", ["SENT"]]);
  assert.deepEqual([gmail.outbox.length, gmail.outbox[0].text, gmail.outbox[0].headers[1]], [1, "Caf\u00e9 at one", { name: "To", value: "jo@example.org" }]);
  const byOurs = "/messages?q=in:sent%20rfc822msgid:x1@example.com";
  assert.deepEqual([ids(await ask(gmail, byOurs)), ids(await ask(gmail, "/messages?q=in:sent"))[0]], [[], sent.id]);
  const keeps = standInGmail({ mail: letters, now: () => start, keepsMessageIds: true });
  assert.deepEqual(ids(await ask(keeps, byOurs)), []);
  await ask(keeps, "/messages/send", { raw });
  assert.equal(ids(await ask(keeps, byOurs)).length, 1);
  gmail.fault("lost-after", { on: "send" });
  await assert.rejects(ask(gmail, "/messages/send", { raw }), TypeError);
  assert.equal(gmail.outbox.length, 2, "it went, only the answer was lost");
  for (const [method, path] of [["DELETE", "/messages/m1"], ["POST", "/messages/m1/trash"], ["POST", "/messages/batchDelete"], ["POST", "/settings/filters"], ["POST", "/messages/import"]] as const) assert.equal((await ask(gmail, path, {}, method)).status, 403, path);
  assert.deepEqual(gmail.refused, ["DELETE /messages/m1", "POST /messages/m1/trash", "POST /messages/batchDelete", "POST /settings/filters", "POST /messages/import"]);
  assert.ok(gmail.mail("a", "m1") !== null);
});

test("it charges units and refuses past 6,000 a minute, and every fault comes when it's asked for and then goes away", async () => {
  let at = start;
  const gmail = standInGmail({ mail: letters, now: () => at });
  for (let i = 0; i < 100; i += 1) assert.equal((await ask(gmail, "/messages/m1")).status, 200);
  assert.equal(gmail.units("a"), standInUnitsAMinute);
  const over = await ask(gmail, "/profile");
  assert.deepEqual([over.status, over.body.error.errors[0].reason], [403, "userRateLimitExceeded"]);
  assert.equal((await ask(gmail, "/profile", undefined, "GET", "b")).status, 200, "each account has its own");
  at += 60_000;
  assert.equal((await ask(gmail, "/profile")).status, 200);
  const shown: Record<string, [number, string | null]> = {};
  for (const kind of ["slow-down", "slow-down-words", "slow-down-header", "slow-down-until", "user-rate", "project-rate", "day-limit", "no-scope", "api-off", "signed-out", "broken", "unavailable", "gone", "not-json"] as const) {
    gmail.fault(kind, { seconds: 7 });
    const reply = await ask(gmail, "/profile");
    shown[kind] = [reply.status, reply.body?.error?.errors?.[0]?.reason ?? null];
    if (kind === "slow-down-header") assert.equal(reply.headers.get("retry-after"), "7");
    if (kind === "slow-down-until") assert.match(reply.body.error.message, new RegExp(`Retry after ${new Date(at + 7000).toISOString()}`));
    assert.equal((await ask(gmail, "/profile")).status, 200, `${kind} comes once`);
  }
  assert.deepEqual(shown, { "slow-down": [429, "rateLimitExceeded"], "slow-down-words": [429, null], "slow-down-header": [429, "rateLimitExceeded"], "slow-down-until": [429, "rateLimitExceeded"], "user-rate": [403, "userRateLimitExceeded"], "project-rate": [403, "rateLimitExceeded"], "day-limit": [403, "dailyLimitExceeded"], "no-scope": [403, "insufficientPermissions"], "api-off": [403, "accessNotConfigured"], "signed-out": [401, "authError"], broken: [500, null], unavailable: [503, "backendError"], gone: [404, "notFound"], "not-json": [200, null] });
  gmail.fault("broken", { id: "m1", times: 3 });
  assert.deepEqual([(await ask(gmail, "/messages/m1")).status, (await ask(gmail, "/messages/m2")).status, (await ask(gmail, "/messages/m1?format=full")).status], [500, 200, 500], "one email can be the only one that never comes");
  gmail.mend();
  gmail.fault("broken", { on: "token" });
  await assert.rejects(gmail.auth.accessToken("a"), { status: 502 });
  gmail.fault("invalid-grant", { on: "token", account: "b" });
  await assert.rejects(gmail.auth.accessToken("b"), { status: 409 });
  assert.deepEqual((await gmail.auth.accounts()).map((one) => one.id), ["a"], "a sign-in Google no longer takes is gone, as the hub's own does it");
  gmail.fault("lost");
  await assert.rejects(ask(gmail, "/profile"), TypeError);
  gmail.fault("hang", { on: "list" });
  assert.equal((await ask(gmail, "/profile")).status, 200, "a fault for one kind of ask leaves the others alone");
  const stop = new AbortController();
  const waiting = gmail.fetcher(`${base}/messages`, { headers: { Authorization: "Bearer ya29.stand-in-a-1" }, signal: stop.signal });
  setTimeout(() => stop.abort(), 5);
  await assert.rejects(waiting, { name: "AbortError" });
});

test("the narrow permission can't search, read a whole email or change one, both on one sign-in are refused the same way, and none at all is a 403", async () => {
  const gmail = standInGmail({ mail: letters, now: () => start });
  const tried = async () => [(await ask(gmail, "/messages?labelIds=INBOX")).status, (await ask(gmail, "/messages/m1?format=metadata")).status, (await ask(gmail, "/messages?q=printer")).status, (await ask(gmail, "/messages/m1")).status, (await ask(gmail, "/messages/m1/modify", { removeLabelIds: ["UNREAD"] })).status];
  assert.deepEqual(await tried(), [200, 200, 200, 200, 200]);
  gmail.scopes("a", [gmailScope]);
  assert.deepEqual(await tried(), [200, 200, 403, 403, 403]);
  gmail.scopes("a", [gmailScope, gmailModifyScope]);
  assert.deepEqual(await tried(), [200, 200, 403, 403, 403]);
  gmail.scopes("a", []);
  assert.deepEqual(await tried(), [403, 403, 403, 403, 403]);
});

test("the hub's real sign-in works against it: the code, renewing, a token that ran out, and signing out", async () => {
  const dir = await mkdtemp(join(tmpdir(), "email-stand-in-"));
  try {
    const gmail = standInGmail({ mail: letters, now: () => start });
    const auth = createGoogleAuth({ settings: { ...standInSettings, gmail: true, scopes: [gmailModifyScope] }, dir, fetcher: gmail.fetcher, now: () => start });
    const state = new URL(auth.startSignIn("a", "Home").url).searchParams.get("state") as string;
    assert.deepEqual(await auth.finishSignIn({ code: "stand-in-code-a", state }), { signedIn: true, id: "a", scopes: [gmailModifyScope], missing: [] });
    const first = await auth.accessToken("a");
    auth.forgetAccess("a");
    assert.notEqual(await auth.accessToken("a"), first);
    gmail.expire("a");
    assert.equal((await gmail.fetcher(`${base}/profile`, { headers: { Authorization: `Bearer ${await auth.accessToken("a")}` } })).status, 401);
    gmail.fault("invalid-grant", { on: "token" });
    auth.forgetAccess("a");
    await assert.rejects(auth.accessToken("a"), /no longer accepts the saved sign-in/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a mailbox is read from a file of one email a line, or one list, with the headers in either shape, and a broken line says which", async () => {
  const dir = await mkdtemp(join(tmpdir(), "email-mailbox-"));
  try {
    const file = join(dir, "mail.jsonl");
    const lines = [{ account: "a", id: "x1", threadId: "x1", labels: ["INBOX"], at: "2026-12-20T10:00:00Z", headers: { From: "A <a@example.org>", Received: ["one", "two"] }, text: "Hello", html: null, attachments: ["bill.pdf"] }, letters[0]];
    await writeFile(file, `${lines.map((one) => JSON.stringify(one)).join("\n")}\n`);
    const read = mailboxFrom(file);
    assert.deepEqual([read.length, read[0].at, read[0].headers, read[0].attachments[0].name], [2, Date.parse("2026-12-20T10:00:00Z"), [{ name: "From", value: "A <a@example.org>" }, { name: "Received", value: "one" }, { name: "Received", value: "two" }], "bill.pdf"]);
    assert.deepEqual(read[1], letters[0]);
    assert.deepEqual(readMailbox(JSON.stringify(lines)), read);
    assert.throws(() => readMailbox(`${JSON.stringify(letters[0])}\n{"account":"c"}`), /Email 2 in the pretend mailbox/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
