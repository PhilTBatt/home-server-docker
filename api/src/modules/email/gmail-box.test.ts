import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { reasonsIn } from "../google/gmail.js";
import { calendarScope, gmailModifyScope, gmailScope, oldGmailScope } from "../google/settings.js";
import { standInGoogle } from "../google/stand-in.js";
import { gatedFetch } from "../lockdown/gate.js";
import { accountRefused, askedToWait, boxAtOnce, boxDayHoldMs, boxHeaderMost, boxPartsDeep, boxPartsMost, boxTries, boxUnitsAMinute, boxUnitsAtOnce, boxWholeMost, createEmailBox, dayDone, EmailBoxProblem, readHeaders, readMail, readPart, sentUnsure, slowDown, tooBigToRead, whyNotReady } from "./gmail-box.js";
import { isThatReply } from "./reply.js";
import { standInGmail, standInMail, standInUnitsAMinute, type StandInFault, type StandInGmailOptions, type StandInMail } from "./stand-in.js";
import type { EmailBox, MailPart } from "./types.js";

const start = Date.parse("2026-12-23T09:00:00Z");
const never = new AbortController().signal;

function boxWith(options: StandInGmailOptions = {}) {
  const clock = { at: start };
  const waits: number[] = [];
  const lines: string[] = [];
  const gmail = standInGmail({ now: () => clock.at, ...options });
  const box = createEmailBox({
    auth: gmail.auth,
    fetcher: gmail.fetcher,
    now: () => clock.at,
    random: () => 0.5,
    log: (line) => lines.push(line),
    wait: async (ms) => {
      waits.push(ms);
      clock.at += ms;
    },
  });
  return { gmail, box, clock, waits, lines };
}

const refusal = (status: number, retry: boolean, message?: RegExp | string) => (error: unknown) => {
  assert.ok(error instanceof EmailBoxProblem, String(error));
  assert.deepEqual([error.status, error.retry], [status, retry]);
  if (typeof message === "string") assert.equal(error.message, message);
  else if (message !== undefined) assert.match(error.message, message);
  return true;
};

const allMail = (part: MailPart | null): MailPart[] => (part === null ? [] : [part, ...part.parts.flatMap(allMail)]);

test("an account is ready only with the wider permission on its own; the others say what to press, and nothing is asked of Gmail for them", async () => {
  const why = (scopes: string[], id: "a" | "b" = "a") => whyNotReady({ id, scopes });
  assert.equal(why([calendarScope, gmailModifyScope]), null);
  assert.equal(why([gmailScope]), "The first Google account only lets the hub see who wrote and the subject: on the hub's Google sign-in page press Sign out beside it, then Sign in with Google, and tick every box");
  assert.match(why([gmailScope, gmailModifyScope]) ?? "", /only lets the hub see/, "Google holds an account with both to the narrower one");
  assert.match(why([oldGmailScope], "b") ?? "", /^The second Google account was signed in with an older Gmail permission: .*Sign out/);
  assert.match(why([calendarScope]) ?? "", /signed in without Gmail: /);

  const { box, gmail } = boxWith({ mail: [standInMail({ id: "m1", at: start })], accounts: { a: { address: "first@example.com", label: "Home", scopes: [gmailScope] }, b: { address: "second@example.com" } } });
  assert.deepEqual((await box.accounts()).map((one) => [one.id, one.label, one.ready, one.why === null]), [["a", "Home", false, false], ["b", null, true, true]]);
  const calls: ((box: EmailBox) => Promise<unknown>)[] = [
    (one) => one.address("a", never),
    (one) => one.ids("a", { most: 10 }, never),
    (one) => one.head("a", "m1", never),
    (one) => one.whole("a", "m1", never),
    (one) => one.label("a", ["m1"], { add: [], remove: ["UNREAD"] }, never),
    (one) => one.latest("a", never),
    (one) => one.since("a", "8000000", never),
    (one) => one.send("a", "To: jo@example.org\r\n\r\nHi", null, never),
  ];
  for (const call of calls) await assert.rejects(call(box), refusal(403, false, /press Sign out/));
  assert.equal(gmail.seen.length, 0);
  await gmail.auth.signOut("b");
  await assert.rejects(box.latest("b", never), refusal(409, false));
  assert.deepEqual((await box.accounts()).map((one) => one.id), ["a"]);
});

test("lists come a page at a time up to what's asked, once each, without spam or the bin, and only gmail.googleapis.com is asked, never following a redirect", async () => {
  const mail = Array.from({ length: 1203 }, (_, index) => standInMail({ id: `m${index}`, at: start - index * 1000, labels: index === 5 ? ["SPAM"] : index === 6 ? ["TRASH"] : ["INBOX"] }));
  const { box, gmail } = boxWith({ mail });
  assert.equal((await box.ids("a", { most: 5000 }, never)).length, 1201);
  assert.equal(gmail.seen.length, 3);
  assert.deepEqual((await box.ids("a", { q: "in:inbox", labels: ["INBOX"], most: 501 }, never)).length, 501);
  assert.deepEqual(gmail.seen.slice(3).map((one) => one.url.searchParams.get("maxResults")), ["500", "1"]);
  assert.deepEqual(await box.ids("a", { q: "nothinglikethis", most: 10 }, never), []);
  assert.deepEqual(await box.ids("a", { most: 1 }, never), [{ id: "m0", threadId: "m0" }]);
  assert.ok(gmail.seen.every((one) => one.method === "GET" && one.url.origin === "https://gmail.googleapis.com" && one.redirect === "error" && one.signal && one.url.searchParams.get("includeSpamTrash") === "false"));
  await assert.rejects(box.ids("a", { labels: ["IN BOX"], most: 1 }, never), refusal(400, false));
  assert.equal(await box.address("a", never), "first@example.com");
  const asked = gmail.seen.length;
  await box.address("a", never);
  assert.equal(gmail.seen.length, asked, "his own address is asked for once a sign-in");
});

test("a head has the headers the hub uses, in Gmail's order with every copy, and no words of the email but Google's own snippet", async () => {
  const odd = standInMail({ id: "m1", at: start, from: "Bank <no-reply@bank.example>", text: "Words nobody asked for", headers: [{ name: "Authentication-Results", value: "mx.google.com; dmarc=fail" }, { name: "X-Private", value: "left out" }, { name: "AUTHENTICATION-RESULTS", value: "mx.google.com; dmarc=pass header.from=bank.example" }, { name: "List-Unsubscribe", value: "<https://bank.example/u>" }] });
  const { box, gmail } = boxWith({ mail: [odd] });
  const head = await box.head("a", "m1", never);
  assert.deepEqual([head?.account, head?.id, head?.threadId, head?.at, head?.labels, head?.root], ["a", "m1", "m1", start, ["INBOX", "UNREAD"], null]);
  assert.deepEqual(head?.headers.map((one) => one.name), ["Delivered-To", "From", "To", "Subject", "Date", "Message-ID", "Authentication-Results", "AUTHENTICATION-RESULTS", "List-Unsubscribe"]);
  assert.equal(gmail.seen[0].url.searchParams.get("format"), "metadata");
  assert.equal(gmail.seen[0].url.searchParams.has("metadataHeaders"), false, "Google doesn't say whether asking by name gives every copy, so they're picked out here");
  assert.equal(await box.head("a", "gone1", never), null);
  assert.equal(await box.head("a", "../profile", never), null);
  assert.equal(gmail.seen.length, 2, "something that isn't an id is never put in an address");
});

test("an email Gmail gave a new Message-ID still has the hub's own beside it, which is how a reply is known in Sent", async () => {
  const { box } = boxWith({ mail: [standInMail({ id: "s1", at: start, labels: ["SENT"], headers: [{ name: "X-Google-Original-Message-ID", value: "<ours@example.com>" }] })] });
  const raw = await box.whole("a", "s1", never);
  assert.ok(raw !== null && isThatReply(raw, "", { messageId: "<ours@example.com>", to: "jo@example.org", subject: "Re: Boiler", text: "Yes" }));
});

test("a whole email comes with its parts; words kept behind an attachment can be fetched, a real attachment never", async () => {
  const bill = { name: "bill.pdf", type: "application/pdf", size: 3, data: Buffer.from("pdf").toString("base64") };
  const notes = { name: "notes.txt", type: "text/plain", size: 5, data: Buffer.from("notes").toString("base64") };
  const { box, gmail } = boxWith({ mail: [standInMail({ id: "m1", at: start, text: "Plain", html: "<p>Rich</p>", attachments: [bill, notes] }), standInMail({ id: "m2", at: start, text: "A long one", apart: true, attachments: [bill] })] });
  const first = await box.whole("a", "m1", never);
  assert.deepEqual(allMail(first?.root ?? null).map((one) => [one.mimeType, one.filename, one.data === null ? null : Buffer.from(one.data, "base64url").toString("utf8")]), [["multipart/mixed", "", null], ["multipart/alternative", "", null], ["text/plain", "", "Plain"], ["text/html", "", "<p>Rich</p>"], ["application/pdf", "bill.pdf", null], ["text/plain", "notes.txt", null]]);
  for (const one of allMail(first?.root ?? null).filter((part) => part.filename !== "")) await assert.rejects(box.part("a", "m1", one.attachmentId as string, never), refusal(400, false, /never its attachments/), one.filename);
  const second = allMail((await box.whole("a", "m2", never))?.root ?? null);
  const words = second.find((one) => one.mimeType === "text/plain")?.attachmentId as string;
  assert.equal((await box.part("a", "m2", words, never))?.toString("utf8"), "A long one");
  await assert.rejects(box.part("b", "m2", words, never), refusal(400, false));
  await assert.rejects(box.part("a", "m1", words, never), refusal(400, false));
  assert.ok(gmail.seen.filter((one) => one.url.pathname.includes("/attachments/")).length === 1);
  gmail.vanish("a", "m2");
  assert.equal(await box.whole("a", "m2", never), null);
  assert.equal(await box.part("a", "m2", words, never), null);
});

test("an email over 6 MB isn't read whole: its outline is, and its words only if they're apart and small enough", async () => {
  const long = "x".repeat(boxWholeMost);
  const { box, gmail, lines } = boxWith({ mail: [standInMail({ id: "big", at: start, text: "Hello", html: long }), standInMail({ id: "apart", at: start, text: long, apart: true })] });
  const big = await box.whole("a", "big", never);
  assert.deepEqual([big?.snippet, big?.headers.some((one) => one.name === "From"), allMail(big?.root ?? null).map((one) => [one.mimeType, one.data])], ["Hello", true, [["multipart/alternative", null], ["text/plain", null], ["text/html", null]]]);
  assert.equal(gmail.seen.length, 2);
  assert.ok(lines.some((line) => /too big to read whole/.test(line)));
  const apart = await box.whole("a", "apart", never);
  assert.equal(await box.part("a", "apart", apart?.root?.attachmentId as string, never), null);
  const attachments = Array.from({ length: 40 }, (_, i) => ({ name: `${i}${"n".repeat(20_000)}`, type: "text/plain", size: 9, data: null }));
  const huge = boxWith({ mail: [standInMail({ id: "huge", at: start, text: "Hello", html: long, attachments })] });
  await assert.rejects(huge.box.whole("a", "huge", never), (error: EmailBoxProblem) => error instanceof EmailBoxProblem && !error.retry && error.message === tooBigToRead && !accountRefused(error), "an outline too big as well is that one email's trouble");
});

test("everything from Gmail is read strictly: ids, dates, headers, and parts to a depth of 12 and 200 in all", () => {
  const good = { id: "m1", threadId: "t1", internalDate: "1766484000000", labelIds: ["INBOX", 5, "bad label"], snippet: "x".repeat(900), payload: { mimeType: "text/plain", headers: [{ name: "From", value: "a@example.org" }], body: { size: 5, data: "SGVsbG8" } } };
  const read = readMail("a", good, true);
  assert.deepEqual([read?.at, read?.labels, read?.snippet.length, read?.root?.data], [1766484000000, ["INBOX"], 500, "SGVsbG8"]);
  assert.equal(readMail("a", { ...good, threadId: undefined }, false)?.threadId, "m1");
  for (const [name, bad] of Object.entries({ id: { ...good, id: "../x" }, "no id": { ...good, id: undefined }, "a number for a date": { ...good, internalDate: 1766484000000 }, "no date": { ...good, internalDate: undefined }, labels: { ...good, labelIds: "INBOX" }, "no payload": { ...good, payload: undefined }, words: "junk", list: [good] })) assert.equal(readMail("a", bad, true), null, name);
  assert.deepEqual(readHeaders([{ name: "From", value: 5 }, { name: "Fr\nom", value: "x" }, { name: "X-Other", value: "x" }, "junk", { name: "Subject", value: "y".repeat(boxHeaderMost + 10) }]).map((one) => [one.name, one.value.length]), [["Subject", boxHeaderMost]]);
  assert.equal(readHeaders(Array.from({ length: 300 }, () => ({ name: "To", value: "x" }))).length, 100);
  assert.deepEqual(readHeaders("junk"), []);
  let deep: Record<string, unknown> = { mimeType: "text/plain" };
  for (let i = 0; i < 40; i += 1) deep = { mimeType: "multipart/mixed", parts: [deep] };
  assert.equal(allMail(readPart(deep)).length, boxPartsDeep);
  assert.equal(allMail(readPart({ mimeType: "multipart/mixed", parts: Array.from({ length: 900 }, () => ({ mimeType: "text/plain" })) })).length, boxPartsMost);
  assert.deepEqual(readPart({ mimeType: "text/plain", partId: "0/..", body: { size: -1, data: "not base64!", attachmentId: "a/b" } }), { partId: "", mimeType: "text/plain", filename: "", headers: [], size: 0, data: null, attachmentId: null, parts: [] });
  assert.equal(readPart({ mimeType: "text" }), null);
});

test("an email in a shape the hub doesn't know is left out and counted, not a reason to stop", async () => {
  const { box, gmail, lines } = boxWith({ mail: [standInMail({ id: "m1", at: start })] });
  const strange = standInGoogle(() => ({ status: 200, body: { id: "m1", surprise: true } }));
  const other = createEmailBox({ auth: gmail.auth, fetcher: strange.fetcher, now: () => start, log: (line) => lines.push(line) });
  assert.equal(await other.head("a", "m1", never), null);
  assert.equal(await other.whole("a", "m1", never), null);
  assert.equal(lines.filter((line) => /shape the hub doesn't know/.test(line)).length, 2);
  await assert.rejects(other.latest("a", never), refusal(502, false));
  assert.notEqual(await box.head("a", "m1", never), null);
});

test("only the inbox and unread labels can ever change, a thousand emails at a time, and one alone costs less", async () => {
  const mail = Array.from({ length: 2300 }, (_, index) => standInMail({ id: `m${index}`, at: start - index }));
  const { box, gmail } = boxWith({ mail });
  for (const label of ["TRASH", "SPAM", "STARRED", "IMPORTANT", "CATEGORY_PROMOTIONS", "inbox", "SENT", ""]) {
    await assert.rejects(box.label("a", ["m1"], { add: [label], remove: [] }, never), refusal(400, false, /only ever changes/), label);
    await assert.rejects(box.label("a", ["m1"], { add: [], remove: ["INBOX", label] }, never), refusal(400, false), label);
  }
  await assert.rejects(box.label("a", ["m1"], { add: ["INBOX"], remove: ["INBOX"] }, never), refusal(400, false));
  await assert.rejects(box.label("a", ["m1", "../x"], { add: [], remove: ["INBOX"] }, never), refusal(400, false));
  await box.label("a", [], { add: [], remove: ["INBOX"] }, never);
  await box.label("a", ["m1"], { add: [], remove: [] }, never);
  assert.equal(gmail.seen.length, 0);
  await box.label("a", ["m0"], { add: [], remove: ["UNREAD"] }, never);
  assert.match(gmail.seen[0].url.pathname, /\/messages\/m0\/modify$/);
  await box.label("a", [...mail.map((one) => one.id), "m0"], { add: [], remove: ["INBOX"] }, never);
  assert.deepEqual(gmail.seen.slice(1).map((one) => (JSON.parse(one.body) as { ids: string[] }).ids.length), [1000, 1000, 300]);
  assert.deepEqual([gmail.labels("a", "m0"), gmail.labels("a", "m2299")], [[], ["UNREAD"]]);
  await box.label("a", ["gone1"], { add: ["INBOX"], remove: [] }, never);
  assert.deepEqual(gmail.refused, []);
});

test("what's new since a place in the history comes once each across pages, without drafts, spam or what he sent, and a place that's too old says so", async () => {
  const { box, gmail } = boxWith({ mail: [standInMail({ id: "m1", at: start })] });
  const from = await box.latest("a", never);
  assert.deepEqual(await box.since("a", from, never), { added: [], historyId: from });
  gmail.deliver(...Array.from({ length: 700 }, (_, index) => standInMail({ id: `n${index}`, at: start + index })), standInMail({ id: "d1", at: start, labels: ["DRAFT"] }), standInMail({ id: "s1", at: start, labels: ["SPAM"] }), standInMail({ id: "mine", at: start, labels: ["SENT"] }), standInMail({ id: "n0", at: start }));
  const got = await box.since("a", from, never);
  assert.ok(got !== "too-old");
  assert.deepEqual([got.added.length, got.added[0], got.historyId], [700, { id: "n0", threadId: "n0" }, await box.latest("a", never)]);
  gmail.forgetHistory("a");
  assert.equal(await box.since("a", from, never), "too-old");
  assert.equal(await box.since("a", "not a number", never), "too-old");
});

test("an email is sent once: never again after a lost answer, a 500 or a page that isn't an answer, and it says it can't be sure", async () => {
  const raw = "From: first@example.com\r\nTo: jo@example.org\r\nSubject: Re: Boiler\r\n\r\nFriday's fine \u2713";
  const { box, gmail } = boxWith({ mail: [standInMail({ id: "m1", at: start })] });
  const sent = await box.send("a", raw, "m1", never);
  assert.deepEqual([gmail.outbox.length, gmail.outbox[0].id, gmail.outbox[0].threadId, gmail.outbox[0].raw], [1, sent.id, "m1", raw]);
  for (const kind of ["lost-after", "lost", "broken", "unavailable", "not-json"] as StandInFault[]) {
    const before = gmail.seen.length;
    gmail.fault(kind, { on: "send" });
    await assert.rejects(box.send("a", raw, null, never), refusal(504, false, sentUnsure), kind);
    assert.equal(gmail.seen.length, before + 1, kind);
  }
  assert.equal(gmail.outbox.length, 2, "only the one whose answer was lost went");
  for (const kind of ["slow-down", "user-rate", "signed-out"] as StandInFault[]) {
    gmail.fault(kind, { on: "send" });
    await box.send("a", raw, null, never);
  }
  assert.equal(gmail.outbox.length, 5, "turned away before it was taken, so it's asked again and goes once");
  gmail.fault("bad-ask", { on: "send" });
  await assert.rejects(box.send("a", raw, null, never), refusal(400, false), "a plain no is a 4xx, never the 502 that means it might have gone");
  await assert.rejects(box.send("a", raw, "nothread", never), refusal(404, false, /nothing was sent/));
  await assert.rejects(box.send("a", "To: jo@example.org", null, never), refusal(400, false));
  await assert.rejects(box.send("a", `To: jo@example.org\r\n\r\n${"x".repeat(1024 * 1024)}`, null, never), refusal(400, false));
  assert.equal(gmail.outbox.length, 5);
});

test("a slow-down waits twice as long each time, or as long as Google says, and five tries is the end of it", async () => {
  const mail = [standInMail({ id: "m1", at: start })];
  for (const kind of ["slow-down", "slow-down-words", "user-rate", "project-rate", "broken", "unavailable", "lost", "not-json"] as StandInFault[]) {
    const { box, gmail, waits } = boxWith({ mail });
    gmail.fault(kind, { times: 2 });
    assert.equal((await box.head("a", "m1", never))?.id, "m1", kind);
    assert.deepEqual(waits, [1500, 2500], kind);
    waits.length = 0;
    gmail.fault(kind, { times: 99 });
    const before = gmail.seen.length;
    await assert.rejects(box.head("a", "m1", never), refusal(kind.startsWith("slow") || kind.endsWith("rate") ? 429 : 502, true), kind);
    assert.equal(gmail.seen.length - before, boxTries, kind);
    assert.deepEqual(waits, [1500, 2500, 4500, 8500], kind);
  }
  for (const kind of ["slow-down-header", "slow-down-until"] as StandInFault[]) {
    const { box, gmail, waits } = boxWith({ mail });
    gmail.fault(kind, { seconds: 20 });
    await box.head("a", "m1", never);
    assert.deepEqual(waits, [20_500], kind);
  }
});

test("told to wait longer than a minute, the hub says so at once and asks nothing until then; the other account carries on", async () => {
  const { box, gmail, clock, waits } = boxWith({ mail: [standInMail({ id: "m1", at: start }), standInMail({ account: "b", id: "n1", at: start })] });
  gmail.fault("slow-down-until", { seconds: 600, account: "a" });
  await assert.rejects(box.head("a", "m1", never), refusal(429, true, slowDown));
  await assert.rejects(box.head("a", "m1", never), refusal(429, true, slowDown));
  assert.deepEqual([gmail.seen.length, waits], [1, []]);
  assert.equal((await box.head("b", "n1", never))?.id, "n1");
  clock.at += 601_000;
  assert.equal((await box.head("a", "m1", never))?.id, "m1");
  gmail.fault("day-limit", { account: "a" });
  await assert.rejects(box.head("a", "m1", never), refusal(429, true, dayDone));
  await assert.rejects(box.head("a", "m1", never), refusal(429, true, slowDown));
  clock.at += boxDayHoldMs;
  assert.equal((await box.head("a", "m1", never))?.id, "m1");
});

test("a token that ran out is renewed once; a second no, a missing permission and a switched-off API each say what's wrong without asking again", async () => {
  const mail = [standInMail({ id: "m1", at: start })];
  const renewed = boxWith({ mail });
  renewed.gmail.expire("a");
  assert.equal((await renewed.box.head("a", "m1", never))?.id, "m1");
  assert.deepEqual([renewed.gmail.forgot, renewed.waits], [["a"], []]);
  const twice = boxWith({ mail });
  twice.gmail.fault("signed-out", { times: 2 });
  await assert.rejects(twice.box.head("a", "m1", never), refusal(409, false, /turned down the saved sign-in .*press Sign out/));
  assert.equal(twice.gmail.seen.length, 2);
  for (const [kind, status, words] of [["no-scope", 403, /refused to share the first Google account's email: .*tick every box/], ["api-off", 502, /Gmail API isn't enabled/]] as const) {
    const { box, gmail } = boxWith({ mail });
    gmail.fault(kind);
    await assert.rejects(box.head("a", "m1", never), refusal(status, false, words));
    assert.equal(gmail.seen.length, 1, kind);
  }
  assert.deepEqual(reasonsIn({ error: { errors: [{ reason: "authError" }, "junk", { reason: "<b>" }], details: [{ reason: "SERVICE_DISABLED" }] } }), ["authError", "SERVICE_DISABLED"]);
  assert.deepEqual([reasonsIn(null), reasonsIn({ error: "x" })], [[], []]);
  const at = (header: string | null, text = "") => askedToWait(new Headers(header === null ? {} : { "retry-after": header }), text, start);
  assert.deepEqual([at("30"), at(new Date(start + 5000).toUTCString()), at(null, "Retry after 2026-12-23T09:00:15.501Z"), at(null, "Too many requests"), at("soon"), at(new Date(start - 5000).toUTCString())], [30_000, 5000, 15_501, null, null, 0]);
});

test("hundreds at once go five at a time and never near Google's 6,000 a minute, sharing it evenly rather than all at the start", async () => {
  const mail = Array.from({ length: 600 }, (_, index) => standInMail({ id: `m${index}`, at: start - index }));
  const { box, gmail, clock, lines } = boxWith({ mail });
  let most = 0;
  const heads = await Promise.all(
    mail.map(async (one, index) => {
      const head = index % 5 === 0 ? await box.whole("a", one.id, never) : await box.head("a", one.id, never);
      most = Math.max(most, gmail.units("a"));
      return head;
    }),
  );
  assert.equal(heads.filter((one) => one !== null).length, 600);
  const units = 480 * 20 + 120 * 60;
  assert.ok(most <= boxUnitsAMinute + boxUnitsAtOnce && most < standInUnitsAMinute, `${most} in a minute`);
  assert.equal(gmail.mostAtOnce(), boxAtOnce);
  assert.deepEqual(lines, [], "Google never had to say slow down");
  const minutes = (clock.at - start) / 60_000;
  assert.ok(Math.abs(minutes - (units - boxUnitsAtOnce) / boxUnitsAMinute) < 0.1, `${minutes} minutes`);
});

test("stopping works at any time: while waiting for a place, for Google's limit, for an answer or for the next try, and lets the next one in", async () => {
  const mail = [standInMail({ id: "m1", at: start })];
  const gmail = standInGmail({ mail, now: () => start });
  const box = createEmailBox({ auth: gmail.auth, fetcher: gmail.fetcher, now: () => start });
  gmail.fault("hang", { times: boxAtOnce });
  const stop = new AbortController();
  const hanging = Array.from({ length: boxAtOnce + 3 }, () => box.head("a", "m1", stop.signal));
  const queued = box.head("a", "m1", never);
  const ended = Promise.allSettled(hanging);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(gmail.seen.length, boxAtOnce);
  stop.abort(new Error("stopped"));
  assert.ok((await ended).every((one) => one.status === "rejected" && (one.reason as Error).message === "stopped"));
  assert.equal((await queued)?.id, "m1");
  const trying = new AbortController();
  gmail.fault("unavailable", { times: 9 });
  const failing = box.head("a", "m1", trying.signal);
  setTimeout(() => trying.abort(new Error("stopped")), 20);
  await assert.rejects(failing, /stopped/);
  gmail.mend();
  await assert.rejects(box.head("a", "m1", AbortSignal.abort(new Error("already"))), /already/);
  for (let i = 0; i < 9; i += 1) await box.head("a", "m1", never);
  assert.ok(gmail.units("a") > boxUnitsAtOnce / 2);
  const limited = new AbortController();
  const wholes = Array.from({ length: 9 }, () => box.whole("a", "m1", limited.signal));
  const over = Promise.allSettled(wholes);
  setTimeout(() => limited.abort(new Error("stopped")), 30);
  assert.ok((await over).some((one) => one.status === "rejected" && (one.reason as Error).message === "stopped"));
});

test("stopping just as Gmail answers leaves no loose failure behind, which would take the whole hub down", async () => {
  const loose: unknown[] = [];
  const heard = (reason: unknown) => loose.push(reason);
  process.on("unhandledRejection", heard);
  try {
    const stop = new AbortController();
    const { auth } = standInGmail({ now: () => start });
    const busy: typeof fetch = async () => {
      stop.abort(new Error("stopped"));
      return new Response(null, { status: 503 });
    };
    await assert.rejects(createEmailBox({ auth, fetcher: busy }).head("a", "m1", stop.signal), /stopped/);
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.deepEqual(loose, []);
  } finally {
    process.off("unhandledRejection", heard);
  }
});

test("while the hub is locked down nothing leaves it, an email being sent included, and it says so rather than trying again", async () => {
  const gmail = standInGmail({ mail: [standInMail({ id: "m1", at: start })], now: () => start });
  const box = createEmailBox({ auth: gmail.auth, fetcher: gatedFetch(gmail.fetcher, () => true, []), now: () => start });
  await assert.rejects(box.head("a", "m1", never), refusal(423, true, /locked down/));
  await assert.rejects(box.send("a", "To: jo@example.org\r\n\r\nHi", null, never), refusal(423, true, /locked down/));
  assert.equal(gmail.seen.length, 0);
});

test("the log has account letters, counts, statuses and milliseconds, never an id, a sender, a subject, a word or an address", async () => {
  const mail: StandInMail[] = [standInMail({ id: "secretid1", at: start, from: "Private Person <private@person.example>", subject: "Very private", text: "Private words" }), standInMail({ id: "secretid2", at: start })];
  const { box, gmail, lines } = boxWith({ mail });
  for (const kind of ["slow-down-until", "broken", "signed-out"] as StandInFault[]) gmail.fault(kind);
  await box.whole("a", "secretid1", never);
  await box.label("a", ["secretid1", "secretid2"], { add: [], remove: ["INBOX", "UNREAD"] }, never);
  await box.send("a", "To: private@person.example\r\nSubject: Very private\r\n\r\nPrivate words", null, never);
  assert.ok(lines.length >= 5);
  const said = lines.join("\n");
  assert.doesNotMatch(said, /secretid|private|person|example|ya29|words/i);
  assert.match(said, /email: account a: 2 changed \(-INBOX -UNREAD\) in \d+ ms/);
});

test("nothing in the hub can delete, bin, filter or draft, Gmail's mail is changed from one file, and sending is called from the reply's file only", () => {
  const here = new URL("../../../src/modules/email/", import.meta.url);
  const source = (name: string) => readFileSync(new URL(name, here), "utf8");
  const reached = new Set([...source("gmail-box.ts").matchAll(/\$\{gmailBase\}([^`?]*)/g)].map((one) => one[1].replace(/\$\{[^}]*\}/g, "*")));
  assert.deepEqual([...reached].sort(), ["/history", "/messages", "/messages/*", "/messages/*/attachments/*", "/messages/*/modify", "/messages/batchModify", "/messages/send", "/profile"]);
  assert.deepEqual([...source("gmail-box.ts").matchAll(/method: (.*)/g)].map((one) => one[1]), ['posting ? "POST" : "GET",']);
  const callers = readdirSync(here).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.includes("stand-in") && /\bbox\??\.send\b/.test(source(name)));
  assert.deepEqual(callers.filter((name) => name !== "reply.ts"), []);
  for (const name of callers) assert.equal(source(name).match(/\bbox\??\.send\b/g)?.length, 1, name);
  const modules = new URL("../", here);
  const asking = readdirSync(modules, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts") && !name.includes("stand-in") && /gmail\.googleapis\.com|\bgmailBase\b/.test(readFileSync(new URL(name, modules), "utf8")));
  assert.deepEqual(asking.sort(), ["email/gmail-box.ts", "google/gmail.ts"]);
});
