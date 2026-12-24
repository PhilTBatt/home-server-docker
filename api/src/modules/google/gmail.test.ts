import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { GoogleProblem, type GoogleAuth, type SavedAccount } from "./auth.js";
import { addGmail, apiSwitchedOff, createMail, decodeWords, gmailApiOff, inboxUrl, mailFailedKeepMs, mailKeepMs, mailListed, messageUrl, readIds, readMessage, readUnread, senderOf, subjectOf, subjectsOnly, unreadListUrl, type Mail, type MailRead } from "./gmail.js";
import { mail, mailOff } from "./mail-routes.js";
import { calendarScope, gmailScope, googleScopesFor, oldGmailScope, type GoogleAccountId } from "./settings.js";
import { standInGoogle, type SeenRequest, type StandInHandler } from "./stand-in.js";

const start = Date.parse("2026-11-30T08:00:00Z");

function account(id: GoogleAccountId, scopes = [calendarScope, gmailScope], signedInAt = "2026-11-29T00:00:00.000Z"): SavedAccount {
  return { id, label: id === "a" ? "Home" : "Work", refreshToken: "1//not-real-refresh", scopes, signedInAt, refreshedAt: null };
}

function fakeAuth(list: () => SavedAccount[]) {
  const forgot: string[] = [];
  const auth: GoogleAuth = {
    startSignIn: () => ({ url: "", expiresAt: "" }),
    finishSignIn: async () => {
      throw new Error("not here");
    },
    signOut: async () => ({ signedIn: false, revoked: false }),
    status: async () => ({ accounts: [], signingIn: null, redirectUri: "" }),
    accounts: async () => list(),
    accessToken: async (id) => (forgot.includes(id) ? `ya29.token-${id}-renewed` : `ya29.token-${id}`),
    forgetAccess: (id) => {
      forgot.push(id);
    },
  };
  return { auth, forgot };
}

const header = (name: string, value: string) => ({ name, value });
const message = (id: string, from: string, subject: string, ms: number) => ({ id, internalDate: String(ms), payload: { headers: [header("From", from), header("Subject", subject)] } });

function inbox(byToken: Record<string, { unread: number; messages: ReturnType<typeof message>[] }>): StandInHandler {
  return (request) => {
    const token = (request.headers.authorization ?? "").replace("Bearer ", "");
    const box = byToken[token];
    if (box === undefined) return { status: 401 };
    if (request.url.pathname.endsWith("/labels/INBOX")) return { status: 200, body: box.unread === 0 ? {} : { messagesUnread: box.unread } };
    if (request.url.pathname.endsWith("/messages")) return { status: 200, body: { messages: box.messages.map((one) => ({ id: one.id })) } };
    const id = request.url.pathname.split("/").at(-1);
    const found = box.messages.find((one) => one.id === id);
    return found === undefined ? { status: 404 } : { status: 200, body: found };
  };
}

test("Gmail's addresses: the unread count from the inbox label, the unread list in the inbox, and each message's From and Subject only, never a body or a snippet", () => {
  assert.equal(inboxUrl, "https://gmail.googleapis.com/gmail/v1/users/me/labels/INBOX");
  const list = new URL(unreadListUrl());
  assert.equal(list.origin + list.pathname, "https://gmail.googleapis.com/gmail/v1/users/me/messages");
  assert.deepEqual([...list.searchParams], [["labelIds", "INBOX"], ["labelIds", "UNREAD"], ["maxResults", String(mailListed)], ["includeSpamTrash", "false"], ["fields", "messages(id)"]], "gmail.metadata can't use q, so unread is a second label");
  assert.equal(list.searchParams.get("q"), null);
  const one = new URL(messageUrl("18c0ffee"));
  assert.equal(one.pathname, "/gmail/v1/users/me/messages/18c0ffee");
  assert.equal(one.searchParams.get("format"), "metadata");
  assert.deepEqual(one.searchParams.getAll("metadataHeaders"), ["From", "Subject"]);
  assert.equal(one.searchParams.get("fields"), "id,internalDate,payload/headers");
  assert.ok(!one.href.includes("snippet") && !one.href.includes("full") && !one.href.includes("raw"));
  assert.deepEqual(googleScopesFor(true, true), [calendarScope, gmailScope]);
  assert.deepEqual(googleScopesFor(false, true), [gmailScope]);
  assert.equal(gmailScope, "https://www.googleapis.com/auth/gmail.metadata");
  assert.equal(oldGmailScope, "https://www.googleapis.com/auth/gmail.readonly");
});

test("an account signed in with the older gmail.readonly isn't asked, and says to sign out and sign in again for the narrower permission", async () => {
  const stand = standInGoogle(() => ({ status: 200, body: { messagesUnread: 1 } }));
  const { auth } = fakeAuth(() => [account("a", [calendarScope, oldGmailScope])]);
  const read = await createMail({ auth, fetcher: stand.fetcher, now: () => start }).read();
  assert.equal(stand.seen.length, 0, "its wider token is never used");
  assert.deepEqual([read.accounts[0].state, read.accounts[0].unread], ["no-access", null]);
  assert.match(read.accounts[0].why ?? "", /older, wider Gmail permission: sign out, then sign in again and tick every box/);
  assert.match(read.accounts[0].why ?? "", /^The first Google account was signed in/, "the sentence starts with a capital");
  assert.ok(googleScopesFor(true, true).every((scope) => scope !== oldGmailScope), "the sign-in never asks it again");
});

test("a sender built to stall the name pattern is read in a moment, and odd senders read as they did before", () => {
  const read: [string, string | null][] = [
    ["Corner Shop   <shop@example.org>  ", "Corner Shop"],
    ["Corner Shop<shop@example.org>", "Corner Shop"],
    ["Corner Shop\n <shop@example.org>", "Corner Shop"],
    ["Corner\n Shop <shop@example.org>", "Corner Shop <shop@example.org>"],
    ["Corner Shop <a@example.org> <shop@example.org>", "Corner Shop <a@example.org>"],
    ["Corner <Shop <shop@example.org>", "Corner <Shop"],
    ["Corner Shop <shop@example.org>>", "Corner Shop <shop@example.org>>"],
    ["Corner Shop <shop@example.org> ltd", "Corner Shop <shop@example.org> ltd"],
    ["Café  <cafe@example.org>", "Café"],
    ["  <shop@example.org>", "shop@example.org"],
    ["a < b", "a < b"],
    ["<>", null],
    ["", null],
  ];
  for (const [from, name] of read) assert.equal(senderOf(from), name, JSON.stringify(from));
  const started = performance.now();
  assert.equal(senderOf(`a${" ".repeat(300_000)}b`), "a b");
  assert.equal(senderOf(`Corner Shop${" ".repeat(300_000)}<shop@example.org>`), "Corner Shop");
  const took = performance.now() - started;
  assert.ok(took < 2_000, `${Math.round(took)} ms; 300,000 spaces took the old pattern over 20 seconds`);
});

test("senders keep their name only (or the address when there's none), subjects are tidied and cut, and encoded words are read", () => {
  assert.equal(senderOf('"Corner Shop" <shop@example.org>'), "Corner Shop");
  assert.equal(senderOf("Corner Shop <shop@example.org>"), "Corner Shop");
  assert.equal(senderOf("<hub@example.org>"), "hub@example.org");
  assert.equal(senderOf("hub@example.org"), "hub@example.org");
  assert.equal(senderOf("=?UTF-8?B?Q2Fmw6k=?= <cafe@example.org>"), "Caf\u00e9");
  assert.equal(senderOf("=?iso-8859-1?Q?Caf=E9_Bar?= <cafe@example.org>"), "Caf\u00e9 Bar");
  assert.equal(senderOf(undefined), null);
  assert.equal(subjectOf("=?utf-8?Q?Your_order?= =?utf-8?Q?_is_on_its_way?="), "Your order is on its way");
  assert.equal(subjectOf("a\u202eb\u0000c\n d"), "a b c d");
  assert.equal(subjectOf("x".repeat(150)), `${"x".repeat(99)}\u2026`);
  assert.equal(subjectOf("   "), null);
  assert.equal(decodeWords("=?made-up?B?abc?="), "=?made-up?B?abc?=", "a charset it doesn't know is left as it came");
  assert.equal(decodeWords("=?koi8-r?B?8NLJ18XU?= =?windows-1251?Q?_=EC=E8=F0?="), "\u041f\u0440\u0438\u0432\u0435\u0442 \u043c\u0438\u0440", "every charset Node knows is read");
  assert.equal(decodeWords("=?windows-1252?Q?=93Hi=94?="), "\u201cHi\u201d");
  assert.equal(decodeWords("=?UTF-8?B?w4PC?= \r\n =?utf-8*en?B?qQ==?= there"), "\u00c3\u00a9 there", "a letter cut in half between two words is put back together");
  assert.equal(decodeWords("a =?utf-8?Q?b?= c =?utf-8?Q?d?==?utf-8?Q?e?= f"), "a b c de f");
  assert.deepEqual(readMessage(message("1", "A <a@example.org>", "Hi", 1764489600000)), { id: "1", from: "A", subject: "Hi", at: "2025-11-30T08:00:00.000Z" });
  assert.deepEqual(readMessage({ id: "1", snippet: "the body", payload: { headers: [] } }), { id: "1", from: null, subject: null, at: null }, "a snippet is never kept");
  assert.deepEqual(readMessage({ id: "../x", payload: { headers: [] } }), { from: null, subject: null, at: null }, "an id that isn't one is left out, so that row doesn't open");
  assert.equal(readMessage("junk"), null);
  assert.deepEqual(readIds({ messages: [{ id: "a1" }, { id: "../x" }, "junk"] }), ["a1"]);
  assert.deepEqual(readIds({}), []);
  assert.equal(readIds({ messages: "x" }), null);
  assert.equal(readUnread({}), 0);
  assert.equal(readUnread({ messagesUnread: 3 }), 3);
  assert.equal(readUnread({ messagesUnread: -1 }), null);
  assert.equal(apiSwitchedOff({ error: { code: 403, errors: [{ reason: "accessNotConfigured" }] } }), true);
  assert.equal(apiSwitchedOff({ error: { code: 403, details: [{ reason: "SERVICE_DISABLED" }] } }), true);
  assert.equal(apiSwitchedOff({ error: { code: 403, details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } }), false);
});

test("both accounts are read with GETs to gmail.googleapis.com only, a token without gmail.metadata says to sign out, then sign in again and tick every box, and the log has letters and counts only", async () => {
  const boxes = {
    "ya29.token-a": { unread: 2, messages: [message("a1", '"Corner Shop" <shop@example.org>', "Your order", start - 60_000), message("a2", "hub@example.org", "Hello there", start - 120_000)] },
  };
  const stand = standInGoogle(inbox(boxes));
  const lines: string[] = [];
  const { auth } = fakeAuth(() => [account("a"), account("b", [calendarScope])]);
  const reader = createMail({ auth, fetcher: stand.fetcher, now: () => start, log: (line) => lines.push(line) });
  const read = await reader.read();
  assert.deepEqual(read.source, { state: "ok", why: null });
  assert.equal(read.at, new Date(start).toISOString());
  assert.deepEqual(read.accounts[0], { id: "a", label: "Home", state: "ok", why: null, unread: 2, more: 0, messages: [{ id: "a1", from: "Corner Shop", subject: "Your order", at: new Date(start - 60_000).toISOString() }, { id: "a2", from: "hub@example.org", subject: "Hello there", at: new Date(start - 120_000).toISOString() }] });
  assert.equal(read.accounts[1].state, "no-access");
  assert.match(read.accounts[1].why ?? "", new RegExp(`${addGmail}$`));
  assert.equal(read.accounts[1].unread, null);
  assert.ok(stand.seen.every((one: SeenRequest) => one.method === "GET" && one.url.hostname === "gmail.googleapis.com" && one.redirect === "error" && one.signal));
  assert.ok(stand.seen.every((one: SeenRequest) => one.headers.authorization === "Bearer ya29.token-a"), "the second account, without Gmail, isn't asked");
  assert.equal(stand.seen.length, 4, "the count, the list and two messages");
  const said = lines.join("\n");
  for (const secret of ["Corner", "shop@", "hub@example.org", "Your order", "Hello", "Home", "ya29"]) assert.ok(!said.includes(secret), secret);
  assert.match(said, /read 2 unread and 2 headers for account a in \d+ ms/);
});

test("an empty inbox asks only for the count; more unread than listed are counted; a 401 renews once; a 403 is no access; a switched-off API says so", async () => {
  const empty = standInGoogle(inbox({ "ya29.token-a": { unread: 0, messages: [] } }));
  const read = await createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: empty.fetcher, now: () => start }).read();
  assert.deepEqual([read.accounts[0].unread, read.accounts[0].messages, empty.seen.length], [0, [], 1]);

  const many = standInGoogle(inbox({ "ya29.token-a": { unread: 40, messages: [message("m1", "A <a@example.org>", "One", start)] } }));
  assert.equal((await createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: many.fetcher, now: () => start }).read()).accounts[0].more, 39);

  const renewing = fakeAuth(() => [account("a")]);
  const renewed = standInGoogle(inbox({ "ya29.token-a-renewed": { unread: 0, messages: [] } }));
  assert.equal((await createMail({ auth: renewing.auth, fetcher: renewed.fetcher, now: () => start }).read()).accounts[0].state, "ok");
  assert.deepEqual(renewing.forgot, ["a"]);

  const refused = standInGoogle(() => ({ status: 403, body: { error: { code: 403, details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } } }));
  const no = await createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: refused.fetcher, now: () => start }).read();
  assert.equal(no.accounts[0].state, "no-access");
  assert.match(no.accounts[0].why ?? "", /sign out, then sign in again and tick every box/);
  assert.equal(no.source.state, "failed");

  for (const reason of ["userRateLimitExceeded", "rateLimitExceeded"]) {
    const busy = await createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: standInGoogle(() => ({ status: 403, body: { error: { code: 403, errors: [{ reason }] } } })).fetcher, now: () => start }).read();
    assert.deepEqual([busy.accounts[0].state, busy.accounts[0].why], ["failed", "Google asked the hub to slow down"], "too fast isn't a permission he has to sign in again for");
  }

  const off = standInGoogle(() => ({ status: 403, body: { error: { code: 403, errors: [{ reason: "accessNotConfigured" }] } } }));
  const offRead = await createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: off.fetcher, now: () => start }).read();
  assert.deepEqual([offRead.accounts[0].state, offRead.accounts[0].why], ["failed", gmailApiOff]);

  const none = await createMail({ auth: fakeAuth(() => []).auth, fetcher: off.fetcher, now: () => start }).read();
  assert.deepEqual(none.source, { state: "failed", why: "No Google account is signed in yet: open google.html on the hub" });
});

test("a read is kept 2 minutes (1 after a failure), and signing in again starts a new read straight away", async () => {
  let at = start;
  let signedInAt = "2026-11-29T00:00:00.000Z";
  let scopes = [gmailScope];
  const stand = standInGoogle(inbox({ "ya29.token-a": { unread: 0, messages: [] } }));
  const reader = createMail({ auth: fakeAuth(() => [account("a", scopes, signedInAt)]).auth, fetcher: stand.fetcher, now: () => at });
  await reader.read();
  at += mailKeepMs - 1;
  await reader.read();
  assert.equal(stand.seen.length, 1);
  at += 1;
  await reader.read();
  assert.equal(stand.seen.length, 2);
  scopes = [];
  signedInAt = "2026-11-30T09:00:00.000Z";
  assert.equal((await reader.read()).accounts[0].state, "no-access");
  at += mailFailedKeepMs - 1;
  scopes = [gmailScope];
  signedInAt = "2026-11-30T09:01:00.000Z";
  assert.equal((await reader.read()).accounts[0].state, "ok", "a fresh sign-in with Gmail doesn't wait for the failed read to run out");
});

test("GET /mail gives senders and subjects, GET /mail/subjects leaves the senders out, and with GMAIL off both are a 404 saying so", async () => {
  const read: MailRead = { source: { state: "ok", why: null }, at: new Date(start).toISOString(), accounts: [{ id: "a", label: "Home", state: "ok", why: null, unread: 1, more: 0, messages: [{ id: "a1", from: "Corner Shop", subject: "Your order", at: new Date(start).toISOString() }] }] };
  const reader: Mail = { read: async () => read };
  const app = Fastify();
  app.register(mail, { prefix: "/mail", mail: reader });
  const off = Fastify();
  off.register(mail, { prefix: "/mail" });
  const all = await app.inject({ method: "GET", url: "/mail" });
  assert.deepEqual([all.statusCode, all.headers["cache-control"], all.json()], [200, "no-store", read]);
  const subjects = (await app.inject({ method: "GET", url: "/mail/subjects" })).json();
  assert.deepEqual(subjects, subjectsOnly(read));
  assert.ok(!JSON.stringify(subjects).includes("a1"), "an email's id is for the phone's own page, never for a tool");
  assert.deepEqual(subjects.accounts[0].messages, [{ subject: "Your order", at: new Date(start).toISOString() }]);
  assert.ok(!JSON.stringify(subjects).includes("Corner"));
  for (const url of ["/mail", "/mail/subjects"]) {
    const reply = await off.inject({ method: "GET", url });
    assert.deepEqual([reply.statusCode, reply.json()], [404, mailOff], url);
  }
  const failing = Fastify();
  failing.register(mail, { prefix: "/mail", mail: { read: async () => Promise.reject(new GoogleProblem(409, "not signed in")) } });
  assert.deepEqual((await failing.inject({ method: "GET", url: "/mail" })).statusCode, 409);
});

test("the senders and subjects held in memory are counted, and forgetting them drops them so the next read asks Gmail again", async () => {
  const google = standInGoogle(inbox({ "ya29.token-a": { unread: 2, messages: [message("m1", "A <a@example.org>", "One", start), message("m2", "B <b@example.org>", "Two", start)] } }));
  const mailbox = createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: google.fetcher, now: () => start });
  assert.equal(mailbox.held?.(), null);
  await mailbox.read();
  assert.deepEqual(mailbox.held?.(), { messages: 2, at: "2026-11-30T08:00:00.000Z" });
  const asked = google.seen.length;
  mailbox.forget?.();
  assert.equal(mailbox.held?.(), null);
  await mailbox.read();
  assert.equal(google.seen.length, asked * 2);
});

test("a read still going when the copy's forgotten is never kept, and the next ask doesn't wait for it", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const full = inbox({ "ya29.token-a": { unread: 1, messages: [message("m1", "Shop <shop@example.com>", "Archived since", start)] } });
  const empty = inbox({ "ya29.token-a": { unread: 0, messages: [] } });
  let archived = false;
  const stand = standInGoogle(async (request) => {
    if (archived) return empty(request);
    await gate;
    return full(request);
  });
  const reader = createMail({ auth: fakeAuth(() => [account("a")]).auth, fetcher: stand.fetcher, now: () => start });
  const before = reader.read();
  await new Promise((resolve) => setTimeout(resolve, 20));
  archived = true;
  reader.forget?.();
  const after = await Promise.race([reader.read(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 500))]);
  archived = false;
  release();
  assert.ok(after !== null, "it didn't wait for the older read");
  assert.equal(after.accounts[0].unread, 0);
  assert.equal((await before).accounts[0].unread, 1);
  assert.equal((await reader.read()).accounts[0].unread, 0, "and the older read, ending later, isn't what the next ask gets");
});

test("a read asked for after an account signs out doesn't wait for, or keep, the read still going for the accounts before: the signed-out account's mail isn't in it", async () => {
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const boxes = inbox({ "ya29.token-a": { unread: 1, messages: [message("m1", "Home Sender <home@example.com>", "For home", start)] }, "ya29.token-b": { unread: 1, messages: [message("m2", "Work Sender <work@example.com>", "For work", start)] } });
  const stand = standInGoogle(async (request) => {
    if ((request.headers.authorization ?? "").endsWith("token-b")) await gate;
    return boxes(request);
  });
  let list = [account("a"), account("b")];
  const reader = createMail({ auth: fakeAuth(() => list).auth, fetcher: stand.fetcher, now: () => start });
  const before = reader.read();
  await new Promise((resolve) => setTimeout(resolve, 20));
  list = [account("a")];
  const after = await Promise.race([reader.read(), new Promise<null>((resolve) => setTimeout(() => resolve(null), 500))]);
  release();
  assert.ok(after !== null, "it didn't wait for the older read");
  assert.deepEqual(after.accounts.map((one) => one.id), ["a"]);
  assert.doesNotMatch(JSON.stringify(after), /Work Sender|For work/);
  assert.deepEqual((await before).accounts.map((one) => one.id), ["a", "b"]);
  assert.doesNotMatch(JSON.stringify(await reader.read()), /Work Sender|For work/, "and the older read, ending later, isn't what the next ask gets");
});
