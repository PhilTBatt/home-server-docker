// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { aboutWords, archivedWords, cameWhen, dayAndTime, draftRow, emailLinkIn, headsMissing, inPlace, isDraft, isEmailReply, isLately, isMessage, isPictures, isPulled, isReady, isSenders, isUndoList, itemRow, kindWords, latelyRow, linkRow, londonAt, lookStates, lookView, manyLines, messageView, moreWords, mostWords, noteWords, notReadWords, oneLine, pickedTime, pulledRow, remindTimes, saysWhy, secretInsideLine, secretLine, senderRow, signedOutWords, spentWords, stillGoing, stoppedRow, toldKey, undoRow, warnedRow } from "./email-view.js";
import { away, pageReplies } from "./page-replies.js";

const now = Date.parse(away(0));
const good = pageReplies()["/api/email"];
const senders = pageReplies()["/api/email/senders"];
const [boiler, car, secret] = good.important;
const given = { jarvis: true, notNow: false, now };
const idle = { state: "never", why: null, counted: null, costMostUsd: null, minutesAbout: null, done: 0, total: null, heads: null, asked: 0, spentUsd: 0, skipped: 0, skippedWhy: null, finishedAt: null };
const message = { key: "a-m10", from: "Hollin Lettings", address: "office@hollinlettings.example", domain: "hollinlettings.example", checked: "passed", to: "a", label: "Home", subject: "Boiler visit", at: away(0), inbox: true, secret: false, warn: null, readable: true, text: "Hello\n\nThursday?", cut: false, hiddenWords: 0, attachments: 0, pictures: 0, links: [{ words: "your account", host: "example.com", address: "https://example.com/a", hides: null }], gmail: "https://mail.google.com/mail/#all/1", unsubscribe: "one-press", replyTo: "office@hollinlettings.example", replyNote: null };
const pulled = { what: "booking", title: "Boiler visit", date: "2026-12-17", time: "10:30", until: "12:30", place: "At home", amount: null, code: null, remind: away(86_400_000), calendar: "https://calendar.google.com/calendar/render?action=TEMPLATE" };
const draft = { id: "d1", key: "a-m10", state: "ready", why: null, to: "office@hollinlettings.example", toNote: null, subject: "Re: Boiler visit", text: "Thursday's fine", notes: [] };
const ready = { yes: "0123456789abcdef", account: "a", to: draft.to, subject: draft.subject, text: draft.text };

/** @param {any} one */
const like = (one) => one;

test("every kind and state the hub sends has its word here, so neither list drifts from the hub's own", () => {
  const types = readFileSync(new URL("../api/src/modules/email/types.ts", import.meta.url), "utf8");
  const kinds = [.../emailKinds = \[([^\]]+)\]/.exec(types)?.[1].matchAll(/"([a-z]+)"/g) ?? []].map((one) => one[1]);
  assert.deepEqual(Object.keys(kindWords), kinds);
  assert.equal(lookStates.length, 7);
  const shown = /const unseen = \/(\[[^\]]+\])\/gu;/.exec(readFileSync(new URL("./email-view.js", import.meta.url), "utf8"))?.[1];
  assert.equal(shown, /export const unseenCharacters = \/(\[[^\]]+\])\+\/gu;/.exec(readFileSync(new URL("../api/src/unseen.ts", import.meta.url), "utf8"))?.[1]);
});

test("the page takes only the hub's own shape, and a wrong part anywhere refuses the lot", () => {
  assert.equal(isEmailReply(good), true);
  for (const bad of [null, [], { ...good, on: false }, { ...good, jarvis: 1 }, { ...good, accounts: [{ ...good.accounts[0], id: "c" }] }, { ...good, look: { ...good.look, state: "asleep" } }, { ...good, look: { ...good.look, done: -1 } }, { ...good, look: { ...good.look, spentUsd: "0.4" } }, { ...good, important: Array.from({ length: 31 }, () => boiler) }, { ...good, warned: [{ ...good.warned[0], why: null }] }, { ...good, drafts: [{ ...good.drafts[0], state: "sent" }] }, { ...good, undo: [{ ...good.undo[0], what: "deleted" }] }, { ...good, undo: undefined }, { ...good, undoMore: undefined }, { ...good, late: [{ id: "a", label: null, since: "then", why: null }] }, { ...good, missed: [{ id: "a", label: null, from: away(0) }] }, { ...good, aside: [{ what: "tokens", at: away(0) }] }, { ...good, forClaude: undefined }, { ...good, unread: [{ id: "a", label: null, count: 1, since: "then" }] }, { ...good, look: { ...good.look, skipped: null } }, { ...good, look: { ...good.look, skippedWhy: "tired" } }]) assert.equal(isEmailReply(bad), false, JSON.stringify(bad)?.slice(0, 80));
  for (const bad of [{ key: "a-../../x" }, { key: "c-1" }, { kind: "cake" }, { doBy: "2026-02-31" }, { doBy: "14 January" }, { at: "soon" }, { waiting: "yes" }, { secret: null }, { remindAt: "x" }, { from: 4 }, { proved: "yes" }, { stopped: null }]) assert.equal(isEmailReply({ ...good, important: [{ ...boiler, ...bad }] }), false, JSON.stringify(bad));
  assert.equal(isMessage(message), true);
  for (const bad of [{ checked: "maybe" }, { to: "c" }, { text: null }, { gmail: "https://example.com/" }, { gmail: "javascript:alert(1)" }, { links: [{ words: "x" }] }, { hiddenWords: 1.5 }, { key: "m10" }, { secret: undefined }]) assert.equal(isMessage({ ...message, ...bad }), false, JSON.stringify(bad));
  assert.equal(isPulled({ items: [pulled] }), true);
  for (const bad of [{ calendar: "https://calendar.example/" }, { time: "25:00" }, { date: "2026-13-01" }, { what: "link" }, { remind: "later" }]) assert.equal(isPulled({ items: [{ ...pulled, ...bad }] }), false, JSON.stringify(bad));
  assert.deepEqual([isPictures({ pictures: [{ id: "ab12", alt: null }] }), isPictures({ pictures: [{ id: "../mail", alt: "" }] }), isPictures({ pictures: [{ id: "https://example.com/a.png", alt: "" }] })], [true, false, false]);
  assert.deepEqual([isSenders(senders), isSenders({ ...senders, senders: [{ ...senders.senders[0], stop: "email" }] }), isSenders({ ...senders, stopped: [{ ...senders.stopped[0], at: null }] })], [true, false, false]);
  assert.deepEqual([isDraft(draft), isDraft({ ...draft, to: null }), isDraft({ ...draft, text: null }), isDraft({ ...draft, state: "writing", text: null }), isDraft({ ...draft, notes: [4] })], [true, false, false, true, false]);
  assert.deepEqual([isReady(ready), isReady({ ...ready, yes: "" }), isReady({ ...ready, to: "" }), isReady({ ...ready, text: "" })], [true, false, false, false]);
});

test("a stranger's words lose what can't be seen: on one line everything, in an email everything but its lines", () => {
  assert.equal(oneLine("Pay\u200bPal\u202e  \n now\u2066"), "PayPal now");
  assert.equal(oneLine(null), "");
  assert.equal(manyLines("Hi\u200b\r\n\r\n\r\n\r\n\r\n\r\nthere\u202e\ta\u0007b"), "Hi\n\n\nthere\tab");
});

test("a row says who it's from, the plain line, when, the kind, the date and who's waiting, and a security message is one fixed line under who it's from", () => {
  assert.deepEqual(itemRow(boiler, now), { key: "a-m10", from: "Hollin Lettings", line: "The letting agent wants to know which day suits for the boiler visit", when: "11 Dec", kind: "Home", by: { text: "By 18 December", late: false }, waiting: true, answered: false, note: "", warn: "", remind: "", doBy: "2026-12-18" });
  assert.deepEqual([itemRow(boiler, now, true).waiting, itemRow(boiler, now, true).answered, itemRow({ ...boiler, stopped: true }, now).note], [false, true, "Archived, since you stopped them"]);
  assert.deepEqual([itemRow(car, now).by?.text, itemRow(car, now).remind], ["By 14 January 2027", "I'll remind you Tue 15 Dec, 08:05"]);
  assert.deepEqual(itemRow({ ...boiler, doBy: "2026-12-11" }, now).by, { text: "Was due 11 December", late: true });
  assert.deepEqual([itemRow({ ...boiler, line: null }, now).line, itemRow({ ...boiler, line: null, subject: null }, now).line, itemRow({ ...boiler, from: null }, now).from, itemRow({ ...boiler, from: null, address: null }, now).from], ["Boiler visit", "(No subject)", "office@hollinlettings.example", "(No sender)"]);
  const hushed = itemRow({ ...secret, subject: "481920 is your code", line: "Your code is 481920" }, now);
  assert.deepEqual([hushed.from, hushed.line, hushed.kind], ["Bank", secretLine, ""]);
  assert.doesNotMatch(JSON.stringify(hushed), /481920/);
  assert.equal(itemRow({ ...secret, proved: false }, now).from, "bank.example", "a name nobody proved is never shown, only the address's own site");
  assert.equal(itemRow({ ...secret, proved: false, from: null, address: null }, now).from, "An email");
  const inside = itemRow({ ...boiler, secret: true, subject: null, line: secretInsideLine }, now);
  assert.deepEqual([inside.from, inside.line, inside.kind], ["Hollin Lettings", secretInsideLine, "Home"], "a real one with a code further down still says who it's from");
  assert.deepEqual(warnedRow(good.warned[0], now), { key: "a-m20", from: "Parcel Co", address: "help@parcel-co.invalid", why: "It says it's Parcel Co, but it came from parcel-co.invalid", when: "13 Dec" });
  assert.deepEqual([cameWhen("2025-03-04T10:00:00Z", now), cameWhen(null, now)], ["4 Mar 2025", ""]);
});

test("the look says each step plainly: what it counted, the time and the most it costs, how far it's got, why it's waiting, and when it finished", () => {
  const counted = like({ ...idle, state: "counted", counted: 12_400, costMostUsd: 0.61, minutesAbout: 45 });
  const running = like({ ...counted, state: "running", done: 3_600, total: 14_400, asked: 180, spentUsd: 0.14 });
  assert.deepEqual([lookView(like(idle), given).presses, lookView(like({ ...idle, state: "counting" }), given).line], [["count"], "Counting..."]);
  assert.equal(lookView(counted, given).line, "12,400 emails over two years. It goes through all of them. About 45 minutes, and $0.61 of Claude at most. You can close this.");
  assert.deepEqual([lookView(counted, given).presses, lookView(counted, { ...given, notNow: true }).presses], [["start", "not-now"], ["count"]]);
  assert.match(lookView(counted, { ...given, jarvis: false }).why, /^Jarvis isn't running/);
  assert.equal(lookView(like({ ...counted, minutesAbout: null, costMostUsd: null }), given).line, "12,400 emails over two years. It goes through all of them. You can close this.");
  assert.equal(lookView(like({ ...counted, heads: 9_000 }), given).line, "12,400 emails over two years. It goes through 9,000: everything unread for two years, what you'd opened in the last six months, and older ones about renewals, bookings and the like. About 45 minutes, and $0.61 of Claude at most. You can close this.");
  assert.match(lookView(like({ ...running, heads: 9_000 }), given).line, /^25% of the way through 9,000 emails\./);
  assert.deepEqual(lookView(like({ ...counted, counted: 0 }), given).presses, ["count"], "nothing to look through has no Start");
  assert.deepEqual(lookView(running, given), { place: "card", why: "", finished: "", line: "25% of the way through 12,400 emails. 180 sent to Claude, $0.14 so far.", bar: { done: 3_600, total: 14_400 }, presses: ["stop"] });
  assert.equal(lookView(like({ ...running, why: "Waiting for Jarvis" }), given).why, "Waiting for Jarvis");
  assert.equal(lookView(like({ ...running, asked: 0, total: null }), given).line, "Looking through 12,400 emails. None sent to Claude yet.");
  assert.match(lookView(like({ ...running, done: 14_450 }), given).line, /^99% of the way/, "it isn't all of it while Claude's still reading");
  assert.deepEqual([lookView(like({ ...running, state: "stopped" }), given).line, lookView(like({ ...running, state: "stopped" }), given).presses], ["Stopped 25% of the way through 12,400 emails. Start carries on from there.", ["start", "again"]]);
  assert.deepEqual(lookView(like({ ...idle, state: "failed", why: "Google wouldn't answer" }), given).presses, ["count"], "with nothing counted there's nothing to carry on");
  const done = lookView({ ...good.look, done: 14_400, total: 14_400 }, given);
  assert.deepEqual([done.place, done.line, done.presses, done.finished], ["fold", "Went through 9,000 of your 12,400 emails: everything unread for two years, what you'd opened in the last six months, and older ones about renewals, bookings and the like. 480 sent to Claude, $0.41.", ["again"], "Sat 12 Dec, 08:05"]);
  assert.deepEqual([mostWords(0.61), mostWords(0.611), mostWords(0.001), spentWords(0), spentWords(0.004), spentWords(0.414)], ["$0.61", "$0.62", "$0.01", "$0", "under $0.01", "$0.41"], "the most it can cost is never rounded down");
  assert.deepEqual([aboutWords(1), aboutWords(45), aboutWords(100)], ["About a minute", "About 45 minutes", "About 1.5 hours"]);
  assert.deepEqual([stillGoing({ ...good, look: running }), stillGoing(good), stillGoing({ ...good, drafts: [{ ...good.drafts[0], state: "writing" }] })], [true, false, true]);
});

test("an opened email shows the name and the real address, its warnings, how it was checked, and offers Claude nothing for a security message", () => {
  const view = messageView(like(message), now);
  assert.deepEqual([view.from, view.address, view.to, view.checked, view.warns, view.claude, view.archive], ["Hollin Lettings", "office@hollinlettings.example", "To Home · Mon 14 Dec, 08:05", "Checked: it did come from hollinlettings.example", [], true, true]);
  assert.deepEqual(messageView(like({ ...message, checked: "failed", warn: "It isn't them", hiddenWords: 240 }), now).warns, ["It isn't them", "It had 240 hidden words in it, left out here."]);
  assert.match(messageView(like({ ...message, checked: "failed" }), now).warns[0], /^The checks on who sent this failed/);
  assert.match(messageView(like({ ...message, checked: "not-checked" }), now).checked, /^Not checked/);
  assert.deepEqual([messageView(like({ ...message, secret: true }), now).claude, messageView(like({ ...message, inbox: false }), now).archive], [false, false]);
  const plain = messageView(like({ ...message, from: null, address: null, subject: null, text: "", cut: true, pictures: 3, attachments: 1 }), now);
  assert.deepEqual([plain.from, plain.address, plain.subject, plain.text, plain.pictures, plain.attachments], ["No name given", "No address given", "(No subject)", "There are no words in this email.", "3 pictures not shown", "1 attachment: open it in Gmail to see it."]);
});

test("an email the hub couldn't read says so, sends him to Gmail and offers Claude nothing", () => {
  const view = messageView(like({ ...message, readable: false, text: "", cut: true }), now);
  assert.deepEqual([view.text, view.cut, view.claude], [notReadWords, "", false]);
  assert.match(notReadWords, /couldn't read this one.*Open it in Gmail/);
  assert.equal(isMessage({ ...message, readable: undefined }), false);
});

test("what Gmail can't prove is a sender's is a row of its own, and stopping it says the real ones still come", () => {
  const club = { id: "s1", name: "Book Club", address: "hello@bookclub.example", aMonth: 9, unopened: 30, total: 40, stop: "archive-only", suspicious: false, proved: true };
  const rows = [club, { ...club, proved: false }, { ...club, proved: false, suspicious: true }].map((one) => senderRow(like(one)));
  assert.deepEqual(rows.map((row) => row.count), ["9 a month, 30 never opened", "9 a month, 30 never opened. Gmail can't prove these are theirs", "9 a month, 30 never opened. Gmail can't prove these are theirs"]);
  assert.deepEqual(rows.map((row) => /still reaches you/.test(row.will)), [false, true, true]);
  assert.deepEqual(rows.map((row) => /won't contact them/.test(row.will)), [false, false, true]);
  const stopped = { id: "s1", name: "Book Club", address: "hello@bookclub.example", proved: false, how: "archive-only", at: away(0), archivedSince: 0 };
  assert.match(stoppedRow(like(stopped), now).under, /^What Gmail can't prove is theirs is archived since/);
  assert.match(stoppedRow(like({ ...stopped, proved: true }), now).under, /^Archived as they come since/);
});

test("a row Gmail couldn't be read for says so nowhere in the row, and keeps the line, the kind, the date and why it's doubted", () => {
  const nobody = { from: null, address: null, subject: null };
  const row = itemRow({ ...boiler, ...nobody }, now);
  assert.deepEqual([row.from, row.line, row.when, row.kind, row.by?.text], ["An email", "The letting agent wants to know which day suits for the boiler visit", "11 Dec", "Home", "By 18 December"]);
  assert.equal(itemRow({ ...boiler, ...nobody, line: null }, now).line, "");
  assert.deepEqual(warnedRow({ ...good.warned[0], ...nobody }, now), { key: "a-m20", from: "An email", address: "", why: "It says it's Parcel Co, but it came from parcel-co.invalid", when: "13 Dec" });
  const missing = (/** @type {any[]} */ important, /** @type {any[]} */ warned = []) => headsMissing({ important, warned });
  assert.deepEqual([missing([boiler, { ...car, ...nobody }]), missing([boiler], [{ ...good.warned[0], ...nobody }]), missing(good.important, good.warned), missing([{ ...secret, ...nobody }]), missing([{ ...boiler, from: null, address: null }])], [true, true, false, false, false]);
});

test("a Google account that's signed out is named, by its label when the page has seen it, and two or none say nothing here", () => {
  const [home, work] = good.accounts;
  assert.equal(signedOutWords([home], new Map([["b", "Work"]])), "Work isn't signed in, so its email isn't looked through.");
  assert.equal(signedOutWords([home], new Map(), ["b"]), "Your second account isn't signed in, so its email isn't looked through.");
  assert.equal(signedOutWords([work], new Map(), ["a"]), "Your first account isn't signed in, so its email isn't looked through.");
  assert.deepEqual([signedOutWords([home], new Map()), signedOutWords([home], new Map(), [])], ["", ""], "with only ever one account there's nothing signed out");
  assert.deepEqual([isEmailReply({ ...good, signedOut: ["b"] }), isEmailReply({ ...good, signedOut: ["c"] }), isEmailReply({ ...good, signedOut: "b" })], [true, false, false]);
  assert.deepEqual([signedOutWords([home, work], new Map()), signedOutWords([], new Map())], ["", ""]);
});

test("a link says where it really goes, worked out here from its address, and one that isn't a web address is left out", () => {
  const link = { words: "your account", host: "example.com", address: "https://example.com/a?b=c", hides: null };
  assert.deepEqual(linkRow(link), { words: "your account", goes: "goes to example.com", hides: "", address: "https://example.com/a?b=c" });
  assert.equal(linkRow({ ...link, host: "bank.example", address: "https://else.invalid/" })?.goes, "goes to else.invalid", "the hub's word for it isn't taken");
  assert.equal(linkRow({ ...link, words: "www.bank.example", host: "bank.example", address: "https://else.invalid/", hides: "bank.example" })?.hides, "It says bank.example but goes to else.invalid");
  assert.match(linkRow({ ...link, address: "https://bank.example@else.invalid/" })?.hides ?? "", /goes to else\.invalid$/);
  assert.equal(linkRow({ ...link, address: "https://b\u0430nk.example/" })?.goes, "goes to xn--bnk-6cd.example", "letters that only look like others show as they are");
  assert.equal(linkRow({ ...link, words: "\u200b" })?.words, "A link with no words");
  for (const address of ["javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "intent://x", "not an address"]) assert.equal(linkRow({ ...link, address }), null, address);
});

test("a date or code pulled out says when, where and how much, offers a reminder only when it's still to come, and keeps the code apart", () => {
  assert.deepEqual(pulledRow(like(pulled), now), { title: "Boiler visit", facts: ["Thu 17 December 2026, 10:30 to 12:30", "At home"], code: "", remind: { at: pulled.remind, words: "Tue 15 Dec, 08:05" }, calendar: pulled.calendar });
  assert.equal(pulledRow(like({ ...pulled, remind: away(-1) }), now).remind, null);
  assert.deepEqual(pulledRow(like({ ...pulled, what: "code", title: "Locker", date: null, time: null, until: null, place: null, code: "HL-20931", remind: null }), now).code, "HL-20931");
});

test("the reminder's times are London's, tonight goes once it's too late for it, and a time already gone can't be picked", () => {
  const times = (/** @type {string} */ at) => remindTimes(Date.parse(at)).map((one) => [one.name, new Date(one.at).toISOString()]);
  assert.deepEqual(times("2026-12-14T08:05:00Z"), [["Tonight", "2026-12-14T19:00:00.000Z"], ["Tomorrow", "2026-12-15T09:00:00.000Z"], ["In a week", "2026-12-21T09:00:00.000Z"]]);
  assert.deepEqual(times("2026-07-14T08:05:00Z")[0], ["Tonight", "2026-07-14T18:00:00.000Z"]);
  assert.deepEqual(times("2026-12-14T19:30:00Z")[0], ["Tonight", "2026-12-14T21:00:00.000Z"]);
  assert.equal(times("2026-12-14T21:30:00Z")[0][0], "Tomorrow");
  assert.deepEqual(times("2026-03-28T10:00:00Z")[1], ["Tomorrow", "2026-03-29T08:00:00.000Z"], "the day the clocks go forward");
  assert.equal(londonAt("2026-10-25", "09:00"), Date.parse("2026-10-25T09:00:00Z"));
  assert.deepEqual([pickedTime("2026-12-14T08:00", now), pickedTime("", now), pickedTime("2026-02-31T09:00", now), pickedTime("2026-12-20T18:30", now)], [null, null, null, Date.parse("2026-12-20T18:30:00Z")]);
  assert.equal(dayAndTime(Date.parse("2027-01-13T09:00:00Z"), now), "Wed 13 Jan 2027, 09:00");
});

test("a reminder is never offered for after the day it's needed by, and the day before is", () => {
  const names = (/** @type {string} */ at, /** @type {string} */ doBy) => remindTimes(Date.parse(at), doBy).map((one) => one.name);
  assert.deepEqual(names("2026-12-14T08:05:00Z", "2026-12-18"), ["Tonight", "Tomorrow", "The day before"]);
  assert.deepEqual(names("2026-12-14T08:05:00Z", "2027-01-14"), ["Tonight", "Tomorrow", "In a week", "The day before"]);
  assert.deepEqual(names("2026-12-14T08:05:00Z", "2026-12-15"), ["Tonight", "Tomorrow"]);
  assert.deepEqual(names("2026-12-14T08:05:00Z", "2026-12-14"), ["Tonight"]);
  assert.deepEqual(names("2026-12-14T21:30:00Z", "2026-12-14"), ["In an hour"]);
  assert.deepEqual(names("2026-12-14T08:05:00Z", "2026-12-10"), ["Tonight", "Tomorrow", "In a week"], "one that's already late has the usual times");
  assert.equal(new Date(remindTimes(Date.parse("2026-12-14T08:05:00Z"), "2026-12-18")[2].at).toISOString(), "2026-12-17T09:00:00.000Z");
});

test("rows stay where they are while the list grows: new ones join at the end, what he's dealt with goes, and what's only been pushed out stays if it should", () => {
  const one = (/** @type {string} */ key, line = key) => ({ ...boiler, key: `a-${key}`, line });
  const keys = (/** @type {any[]} */ items) => items.map((item) => item.key.slice(2));
  const [a, b, c, d] = ["a", "b", "c", "d"].map((key) => one(key));
  assert.deepEqual(keys(inPlace([b, c], [d, c, a, b], () => false)), ["b", "c", "d", "a"]);
  assert.deepEqual(keys(inPlace([b, c], [d, c], () => false)), ["c", "d"]);
  assert.deepEqual(keys(inPlace([b, c], [d, c], (key) => key === "a-b")), ["b", "c", "d"]);
  assert.equal(inPlace([one("b", "old")], [one("b", "new")], () => false)[0].line, "new");
  assert.equal(inPlace([a], Array.from({ length: 30 }, (_, at) => one(`n${at}`)), () => true).length, 30);
  assert.deepEqual([moreWords(30, 39), moreWords(30, 30), moreWords(0, 4)], ["30 of 39: more come up as you clear these.", "", ""]);
});

test("what he read lately says who and what, a security message only who, and an answer is matched to its email by the hub's own words", () => {
  const { mail } = pageReplies()["/api/email/lately"];
  assert.deepEqual(latelyRow(mail[0], now), { key: "a-m13", from: "Hollin Dental", subject: "Your check-up", when: "12 Dec" });
  assert.deepEqual(latelyRow({ ...mail[0], secret: true, proved: false, subject: "481920" }, now), { key: "a-m13", from: "hollindental.example", subject: secretLine, when: "12 Dec" });
  assert.deepEqual([isLately({ mail }), isLately({ mail: [{ ...mail[0], key: "x" }] }), isLately({ mail: Array.from({ length: 21 }, () => mail[0]) })], [true, false, false]);
  const told = { told: [{ say: "Your order number is PS40718.", key: "a-m1", at: away(0) }] };
  assert.deepEqual([toldKey(told, "Your order number is PS40718."), toldKey(told, "Something else"), toldKey({ told: [{ ...told.told[0], key: "../x" }] }, "Your order number is PS40718."), toldKey(null, "")], ["a-m1", null, null, null]);
  assert.deepEqual([emailLinkIn("#calendar/email/0a1b2c3d"), emailLinkIn("#calendar/email"), emailLinkIn("#calendar/email/../../x")], ["0a1b2c3d", null, null]);
});

test("a sender's row says how many and exactly what Stop will do, one that may be pretending is never contacted, and what's stopped or undoable says since when", () => {
  assert.deepEqual(senderRow(senders.senders[0]), { id: "s1", name: "Book Club", address: "hello@bookclub.example", count: "31 a month, 214 never opened", will: "Asks them to stop, and archives anything they still send. One that matters is still listed.", archiving: "" });
  assert.equal(senderRow({ ...senders.senders[0], stop: "archive-only" }).will, "Archives anything they send. They haven't given a safe way to ask them to stop. One that matters is still listed.");
  assert.match(senderRow({ ...senders.senders[1], stop: "one-press" }).will, /the hub won't contact them\. One that matters is still listed\.$/);
  assert.deepEqual([senderRow({ ...senders.senders[0], name: null, aMonth: 0.3 }).name, senderRow({ ...senders.senders[0], name: null }).address, senderRow({ ...senders.senders[0], aMonth: 0.3 }).count], ["hello@bookclub.example", "", "Under one a month, 214 never opened"]);
  assert.deepEqual(stoppedRow(senders.stopped[0], now).under, "Asked to stop on 5 Dec, 4 archived since");
  assert.deepEqual([undoRow(good.undo[0], now).words, undoRow({ ...good.undo[0], what: "stopped" }, now).words, undoRow({ ...good.undo[0], what: "not-important", name: null }, now).words, undoRow({ ...good.undo[0], what: "done", count: 0 }, now).words, undoRow(good.undo[0], now).under], ["Archived 214 emails from Book Club", "Stopped Book Club", "Not important", "Done: Book Club", "13 Dec · can be undone until 12 Jan 2027"]);
});

test("a reply waiting says so, and what went wrong is said in the hub's own words", () => {
  assert.deepEqual(draftRow(good.drafts[0]), { id: "d1", words: "Jarvis wrote a reply: read it", under: "To office@hollinlettings.example · Re: Boiler visit", open: true });
  assert.equal(draftRow({ ...good.drafts[0], state: "writing" }).open, false);
  assert.equal(draftRow({ ...good.drafts[0], state: "failed", why: "Claude didn't answer" }).under, "Claude didn't answer · To office@hollinlettings.example · Re: Boiler visit");
  assert.deepEqual([saysWhy("Couldn't open it", 502, { error: "Google didn't answer." }), saysWhy("Couldn't open it", 500, null), saysWhy("Couldn't open it", 0, null)], ["Couldn't open it: Google didn't answer.", "Couldn't open it: the hub replied 500.", "Couldn't open it: couldn't reach the hub."]);
});

test("archiving says when it's still going or stopped and how many are left, at the button and on the sender's row", () => {
  assert.deepEqual([{ count: 214, undo: "u1" }, { count: 0, undo: null }, { undo: null }, { count: 200, undo: "u1", left: 1_800, more: "going" }, { count: 1, undo: "u1", left: 243, more: "stopped" }].map(archivedWords), ["Archived 214 emails.", "There were none in the inbox.", "Archived.", "Archived 200 emails so far, and it's still going: up to 1,800 left.", "Archived 1 email, then it stopped with up to 243 left. Press Archive all of these again to carry on."]);
  const one = { ...senders.senders[0], archiving: { count: 200, left: 1_800, going: true } };
  assert.equal(isSenders({ ...senders, senders: [one] }), true);
  assert.equal(isSenders({ ...senders, senders: [{ ...one, archiving: { count: 200 } }] }), false);
  assert.equal(senderRow(one).archiving, "Archived 200 emails so far, and it's still going: up to 1,800 left.");
});

test("what the look skipped and why is said once it's done, and nothing when it skipped none", () => {
  assert.equal(lookView({ ...good.look, heads: 12_400, skipped: 1_732, skippedWhy: "most" }, given).line, "Went through 12,400 emails. 480 sent to Claude, $0.41. 1,732 less likely ones weren't, since that's as many as one look sends: the hub's own rules judged them.");
  assert.equal(lookView({ ...good.look, why: "The Work account couldn't be read, so it only has the other one" }, given).finished, "Sat 12 Dec, 08:05 \u00b7 not all of it", "it's said with the fold shut too");
  assert.match(lookView({ ...good.look, heads: 12_400, skipped: 1, skippedWhy: "cost" }, given).line, / 1 less likely one wasn't, since it had spent the most it said it would: the hub's own rules judged it\.$/);
  assert.doesNotMatch(lookView(good.look, given).line, /less likely/);
});

test("an account that isn't being read, email missed in a long gap and a file set aside are each one plain line, and none is said twice", () => {
  const names = new Map();
  assert.deepEqual(noteWords(good, names, now), []);
  const late = [{ id: "a", label: "Home", since: away(-8 * 3_600_000), why: "Couldn't reach Gmail" }, { id: "b", label: "Work", since: null, why: null }];
  assert.deepEqual(noteWords({ ...good, late }, names, now), ["Home hasn't been read properly since Mon 14 Dec, 00:05, so what's come since isn't here. Couldn't reach Gmail."], "one that isn't signed in has its own line already");
  const missed = [{ id: "a", label: null, from: "2026-07-01T09:00:00.000Z", until: "2026-10-15T09:00:00.000Z" }];
  assert.deepEqual(noteWords({ ...good, missed }, new Map([["a", "Home"]]), now), ["Email that came to Home from 1 July to 15 October wasn't gone through: the hub hadn't read it for over 60 days. Press Look again, inside Looked through my email, to go through it."]);
  const aside = ["judged", "key", "undo", "stopped"].map((what) => ({ what, at: away(0) }));
  const said = noteWords({ ...good, aside, look: { ...good.look, state: "never", total: null } }, names, now);
  assert.equal(new Set(said).size, 4);
  assert.ok(said.every((one) => one.includes("was damaged, so it was put aside on 14 December.")));
  assert.match(said[0], /Press Look through my email to go through it\.$/);
  assert.deepEqual([isUndoList({ undo: [good.undo[0]] }), isUndoList({ undo: [{ ...good.undo[0], id: "../x" }] }), isUndoList([])], [true, false, false]);
});

test("email that's waited over a day for Claude, and any Google won't give, are each one plain line with no words from it", () => {
  const said = (/** @type {Record<string, unknown>} */ more) => noteWords(/** @type {any} */ ({ ...good, ...more }), new Map([["b", "Work"]]), now);
  assert.deepEqual(said({ forClaude: 1 }), ["1 new email has waited over a day for Claude, so it isn't here yet. It's gone through once Claude can be asked."]);
  assert.deepEqual(said({ forClaude: 12, jarvis: false }), ["12 new emails have waited over a day for Claude, so they aren't here yet. They're gone through once Claude can be asked. Jarvis isn't running, and he's the one who asks."]);
  const unread = [{ id: "a", label: "Home", count: 1, since: away(-5 * 86_400_000) }, { id: "b", label: null, count: 3, since: away(-9 * 86_400_000) }];
  assert.deepEqual(said({ unread }), ["One email that came to Home around 9 December couldn't be read: Google hasn't given it to the hub, which keeps asking. Look in Gmail in the meantime.", "3 emails that came to Work since 5 December couldn't be read: Google hasn't given them to the hub, which keeps asking. Look in Gmail in the meantime."]);
});
