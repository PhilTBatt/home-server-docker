import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { secretInsideLine, secretLine } from "./secret.js";
import { aloudWaitMs, createImportant, EmailNotSaved, itemOf, mostImportant, rank, reminderKinds, reminderWords, sameThing, worthOf } from "./important.js";
import { learnedOf, teach, unteach } from "./learn.js";
import { emailKit } from "./look-stand-in.js";
import { standInMail } from "./stand-in.js";
import { lookNotDone } from "./setup.js";
import { newData, type KeptMail } from "./store.js";
import { emailKinds } from "./types.js";

const dayMs = 86_400_000;
const signal = new AbortController().signal;
const at = Date.parse("2026-12-23T10:00:00.000Z");
const day = (days: number) => new Date(at + days * dayMs).toISOString().slice(0, 10);
let serial = 0;
const mail = (more: Partial<KeptMail> = {}): KeptMail => {
  serial += 1;
  return { key: `a-k${serial}`, threadId: `t${serial}`, at: at - dayMs, judgedAt: at, by: "claude", verdict: "matters", kind: "other", line: `Thing number ${"abcdefghijklmnopqrstuvwxyz"[serial % 26].repeat(4)}`, doBy: null, waiting: false, secret: false, warn: null, sender: serial.toString(16).padStart(16, "0"), state: "open", read: false, inbox: true, list: false, remindAt: null, tell: null, grave: false, ...more };
};
const dataOf = (...mails: KeptMail[]) => {
  const data = newData();
  for (const one of mails) data.judged.set(one.key, one);
  return data;
};
const keys = (mails: KeptMail[]) => mails.map((one) => one.key);

test("what's still worth doing comes first, then the newest", () => {
  const plain = mail({ at: at - dayMs });
  const older = mail({ at: at - 50 * dayMs });
  const waiting = mail({ at: at - 40 * dayMs, waiting: true });
  const due = mail({ at: at - 90 * dayMs, doBy: day(4), kind: "car" });
  const bill = mail({ at: at - 80 * dayMs, doBy: day(-10), kind: "bill" });
  assert.deepEqual(keys(rank(dataOf(plain, older, waiting, due, bill), at)), keys([bill, due, waiting, plain, older]));
});

test("within what's worth doing it's the soonest day first: overdue bills, then what's due, someone waiting among next week's, then the rest", () => {
  const soon = mail({ at: at - 60 * dayMs, doBy: day(5), kind: "booking" });
  const later = mail({ at: at - dayMs, doBy: day(52), kind: "ticket" });
  const middle = mail({ at: at - 9 * dayMs, doBy: day(11), kind: "car" });
  const waiting = mail({ waiting: true, at: at - 20 * dayMs });
  const overdue = mail({ kind: "bill", doBy: day(-2), at: at - 30 * dayMs });
  const passed = mail({ kind: "health", doBy: day(-2) });
  const owed = mail({ kind: "tax", at: at - 30 * dayMs });
  const warning = mail({ secret: true, kind: "account", line: secretLine });
  const plain = mail();
  assert.deepEqual(keys(rank(dataOf(plain, later, owed, waiting, middle, warning, passed, soon, overdue), at)), keys([overdue, passed, warning, soon, waiting, middle, later, owed, plain]));
});

test("a security warning is always among the 30, and how many there are in all is known", async () => {
  const busy = Array.from({ length: 40 }, (_, i) => mail({ doBy: day(0), kind: "car", line: `Odd ${i}` }));
  const warning = mail({ secret: true, kind: "account", line: secretLine, at: at - 10 * dayMs });
  const kept = rank(dataOf(...busy, warning), at);
  assert.equal(kept.length, mostImportant);
  assert.ok(keys(kept).includes(warning.key));
  assert.equal(new Set(keys(rank(dataOf(...busy, warning), at, Number.POSITIVE_INFINITY))).size, 41);
  const kit = emailKit({ mail: Array.from({ length: 34 }, (_, i) => standInMail({ id: `m${i}`, at: at - (i + 1) * dayMs, from: `Garage ${i} <desk@garage${i}.example>`, subject: `Your MOT is due ${"abcdefghijklmnopqrstuvwxyzabcdefgh"[i].repeat(5)}`, text: `Book it by ${day(20)}.` })) });
  await kit.looked();
  const view = await kit.email.view();
  assert.deepEqual([view.important.length, view.importantOf], [30, 34]);
  await kit.email.important.done(view.important[0].key);
  const next = await kit.email.view();
  assert.deepEqual([next.important.length, next.importantOf], [30, 33]);
});

test("what's done, warned about, long gone or opened long ago is out", () => {
  const out = [
    mail({ verdict: "rest" }),
    mail({ warn: "It isn't who it says" }),
    mail({ state: "done" }),
    mail({ state: "not-important" }),
    mail({ read: true, at: at - 40 * dayMs }),
    mail({ kind: "parcel", doBy: day(-1) }),
    mail({ kind: "booking", at: at - 30 * dayMs }),
    mail({ kind: "car", doBy: day(-40), at: at - 100 * dayMs }),
    mail({ secret: true, kind: "account", at: at - 20 * dayMs }),
  ];
  const kept = [mail({ kind: "parcel", doBy: day(0) }), mail({ kind: "ticket", doBy: day(30), at: at - 200 * dayMs }), mail({ read: true, at: at - 40 * dayMs, doBy: day(3) }), mail({ read: true, at: at - 3 * dayMs }), mail({ secret: true, kind: "account" }), mail({ state: "reminded" })];
  for (const [i, one] of out.entries()) assert.equal(worthOf(one, at), null, `out ${i}`);
  const data = dataOf(...out, ...kept);
  assert.deepEqual(keys(rank(data, at)).sort(), keys(kept).sort());
  data.answered.set(`a-${kept[3].threadId}`, at);
  assert.ok(!keys(rank(data, at)).includes(kept[3].key), "one he's answered is out");
});

test("three from one sender, the same thing once, and 30 in all", () => {
  const sender = "f".repeat(16);
  const lines = ["Boots order", "Garden chairs", "Lamp repair", "Kettle recall", "Window quote"];
  const one = lines.map((line, i) => mail({ sender, line, at: at - (i + 1) * dayMs }));
  assert.deepEqual(keys(rank(dataOf(...one), at)), keys(one.slice(0, 3)));
  const first = mail({ sender, kind: "bill", line: "Your water bill is £30 and due soon", doBy: day(3), at: at - 9 * dayMs });
  const again = mail({ sender, kind: "bill", line: "Reminder that your water bill is due", doBy: day(3), at: at - 2 * dayMs });
  assert.ok(sameThing(first, again));
  assert.deepEqual(keys(rank(dataOf(first, again), at)), [again.key]);
  assert.ok(!sameThing(first, { ...again, doBy: day(33) }), "next month's bill is another one");
  assert.ok(!sameThing(first, { ...again, sender: "e".repeat(16) }));
  assert.equal(rank(dataOf(...Array.from({ length: 60 }, (_, i) => mail({ line: `Odd ${i}` }))), at).length, mostImportant);
});

test("Not important once lowers that sender for that kind, and twice, or once from a list, hides it", () => {
  const sender = "d".repeat(16);
  const one = mail({ sender, kind: "bill", doBy: day(3), line: "First bill" });
  const two = mail({ sender, kind: "bill", doBy: day(9), line: "Second bill" });
  const three = mail({ sender, kind: "bill", doBy: day(2), line: "Third bill" });
  const other = mail({ sender, kind: "car", doBy: day(3), line: "Car thing" });
  const stranger = mail({ at: at - 5 * dayMs });
  const data = dataOf(three, other, stranger);
  assert.equal(rank(data, at)[0].key, three.key);
  teach(data, one, at);
  assert.equal(learnedOf(data.lessons, sender, "bill"), "less");
  assert.deepEqual(keys(rank(data, at)), keys([other, three, stranger]), "it drops below what's worth doing");
  teach(data, two, at);
  assert.deepEqual(keys(rank(data, at)), keys([other, stranger]), "a third doesn't come back, another kind still does");
  unteach(data, two);
  assert.equal(learnedOf(data.lessons, sender, "bill"), "less");
  teach(data, { ...two, list: true }, at);
  assert.equal(learnedOf(data.lessons, sender, "bill"), "never");
  const listed = dataOf(mail({ sender, kind: "ticket", doBy: day(3) }));
  teach(listed, mail({ sender, kind: "ticket", list: true }), at);
  assert.deepEqual(rank(listed, at), []);
  const warned = mail({ sender, kind: "account", secret: true });
  const person = mail({ sender, kind: "person" });
  const still = dataOf(warned, person);
  for (const taught of [warned, person]) for (let i = 0; i < 3; i += 1) teach(still, { ...taught, key: `a-t${i}` }, at);
  assert.deepEqual(keys(rank(still, at)).sort(), keys([warned, person]).sort(), "an account warning and a person writing are never hidden");
});

test("a third email from a sender he's said no to twice doesn't come back, a different kind does, and Undo takes it back", async () => {
  const bill = (id: string, days: number, subject: string) => standInMail({ id, at: at - days * dayMs, from: "Tool Club <hello@toolclub.example>", subject, text: `Pay by ${day(20 + days)}.` });
  const kit = emailKit({ mail: [bill("one", 9, "Invoice for drill hire"), bill("two", 8, "Invoice for saw hire")] });
  await kit.looked();
  assert.deepEqual(keys(kit.email.important.ranked()).sort(), ["a-one", "a-two"]);
  const first = await kit.email.important.notImportant("a-one");
  const second = await kit.email.important.notImportant("a-two");
  assert.ok(typeof first === "object" && "ok" in first && first.undo !== null && typeof second === "object" && "ok" in second && second.undo !== null);
  assert.deepEqual(kit.email.important.ranked(), []);
  kit.clock.at += 60_000;
  await kit.email.daily.tick();
  kit.gmail.deliver(standInMail({ id: "three", at: kit.clock.at, from: "Tool Club <hello@toolclub.example>", subject: "Invoice for ladder hire", text: "Pay soon." }), standInMail({ id: "four", at: kit.clock.at, from: "Tool Club <hello@toolclub.example>", subject: "We couldn't deliver your parcel", text: `We tried to deliver your parcel. Choose a new day by ${day(2)}.` }));
  await kit.email.daily.tick();
  assert.deepEqual(keys(kit.email.important.ranked()), ["a-four"]);
  assert.deepEqual(await kit.undo.run(second.undo, AbortSignal.timeout(5_000)), { count: 0 });
  assert.ok(keys(kit.email.important.ranked()).includes("a-two"), "it's back on the list");
  assert.equal(learnedOf(kit.store.data().lessons, kit.store.senderOf("hello@toolclub.example"), "bill"), "less");
});

test("Done takes one off and its undo puts it back; one that isn't saved changes nothing", async () => {
  const kit = emailKit();
  await kit.looked();
  const done = await kit.email.important.done("a-mot1");
  assert.ok(typeof done === "object" && "ok" in done && done.undo !== null);
  assert.ok(!keys(kit.email.important.ranked()).includes("a-mot1"));
  assert.deepEqual(await kit.undo.run(done.undo, signal), { count: 0 });
  assert.equal(await kit.undo.run(done.undo, signal), "none");
  assert.ok(keys(kit.email.important.ranked()).includes("a-mot1"));
  assert.equal(await kit.email.important.done("a-nothing"), "unknown");
  const broken = createImportant({ store: { ...kit.store, save: () => Promise.reject(new Error("disk full")) }, heads: { get: async () => null }, undo: kit.undo, now: () => at });
  await assert.rejects(broken.done("a-mot1"), EmailNotSaved);
  assert.equal(kit.store.data().judged.get("a-mot1")?.state, "open");
});

test("one that's gone from Gmail drops out, and Gmail not answering still leaves the plain lines", async () => {
  const kit = emailKit();
  await kit.looked();
  kit.clock.at += 11 * 60_000;
  kit.gmail.vanish("a", "mot1");
  const items = await kit.email.important.items();
  assert.ok(!items.some((one) => one.key === "a-mot1"));
  assert.equal(kit.store.data().judged.has("a-mot1"), false);
  kit.clock.at += 11 * 60_000;
  kit.gmail.fault("no-scope", { times: 1_000 });
  const blind = await kit.email.important.items();
  assert.equal(blind.length, items.length);
  assert.ok(blind.every((one) => one.from === null && one.subject === null) && blind.some((one) => one.line !== null));
});

test("with Gmail not answering Jarvis still gets the plain lines, before he stops waiting for them", async () => {
  const his = readFileSync(new URL("../../../../jarvis/src/email-words.ts", import.meta.url), "utf8");
  const waits = Number(/emailQuickMs = ([\d_]+);/.exec(his)?.[1].replaceAll("_", ""));
  assert.ok(aloudWaitMs <= waits - 3_000, `${aloudWaitMs} of his ${waits}`);
  const kit = emailKit();
  await kit.looked();
  const limits = new Set<AbortSignal>();
  const never = (_key: string, limit: AbortSignal) => {
    limits.add(limit);
    return new Promise<null>((_got, failed) => limit.addEventListener("abort", () => failed(limit.reason), { once: true }));
  };
  const got = await createImportant({ store: kit.store, heads: { get: never }, undo: kit.undo, now: () => kit.clock.at, waitMs: 50 }).aloud();
  assert.deepEqual([got.count > 3, got.lines.length, limits.size], [true, 3, 1]);
});

test("one he's archived isn't on the list or read out, at once from here and in ten minutes from Gmail, and Undo brings it back", async () => {
  const kit = emailKit();
  await kit.looked();
  const listed = async () => (await kit.email.important.items()).map((one) => one.key);
  assert.ok((await listed()).includes("a-agent1"));
  const count = (await kit.email.important.aloud()).count;
  const done = await kit.email.opening.archive("a-agent1", AbortSignal.timeout(5_000));
  assert.ok(!(await listed()).includes("a-agent1"));
  assert.equal((await kit.email.important.aloud()).count, count - 1);
  await kit.email.opening.undo.run(done?.undo ?? "", AbortSignal.timeout(5_000));
  assert.ok((await listed()).includes("a-agent1"));
  await kit.box.label("a", ["mot1"], { add: [], remove: ["INBOX"] }, AbortSignal.timeout(5_000));
  assert.ok((await listed()).includes("a-mot1"));
  kit.clock.at += 11 * 60_000;
  assert.ok(!(await listed()).includes("a-mot1"));
  const filed = emailKit({ mail: [standInMail({ id: "filed", at, from: "Hill Garage <service@hillgarage.example>", subject: "Your MOT is due", labels: ["UNREAD"] })] });
  await filed.looked();
  assert.deepEqual((await filed.email.important.items()).map((one) => one.key), ["a-filed"], "one a filter kept out of the inbox was never archived by him");
});

test("a reminder has fixed words by kind and never a word of the email", async () => {
  const kit = emailKit();
  await kit.looked();
  const when = new Date(kit.clock.at + dayMs);
  assert.deepEqual(await kit.email.important.remind("a-mot1", when), { ok: true, undo: null });
  assert.deepEqual(kit.reminded, [{ text: "An email to deal with: the car one", at: when }]);
  const item = (await kit.email.important.items()).find((one) => one.key === "a-mot1");
  assert.equal(item?.remindAt, when.toISOString());
  assert.equal(kit.email.important.reminded("00000001"), "a-mot1");
  kit.cancelled.add("00000001");
  assert.equal((await kit.email.important.items()).find((one) => one.key === "a-mot1")?.remindAt, null, "one he's cancelled since isn't still promised");
  assert.equal(await kit.email.important.remind("a-nothing", when), "unknown", "one he hasn't opened and the hub hasn't judged");
  await kit.email.opening.view("a-spam1", AbortSignal.timeout(5_000));
  assert.deepEqual(await kit.email.important.remind("a-spam1", when), { ok: true, undo: null });
  assert.deepEqual([kit.reminded.at(-1)?.text, kit.email.important.reminded("00000002")], ["An email to deal with", "a-spam1"]);
  assert.deepEqual(await kit.email.important.remind("a-mot1", new Date(kit.clock.at - 1)), { refused: "A reminder needs a time that's still to come, within a year" });
  const off = emailKit({ remind: undefined });
  await off.looked();
  const refused = await off.email.important.remind("a-mot1", when);
  assert.ok(typeof refused === "object" && "refused" in refused && /switched off/.test(refused.refused));
  for (const kind of emailKinds) assert.ok(reminderWords(kind).length <= 200 && reminderKinds[kind].length > 0);
});

test("a secret one shows the fixed line and never its subject, and aloud never has one", async () => {
  const kit = emailKit();
  await kit.looked();
  const secret = kit.store.data().judged.get("a-signin1");
  assert.ok(secret !== undefined);
  const item = itemOf({ ...secret, line: "Something else" }, { subject: "Your code is 12345" } as never, at);
  assert.deepEqual([item.subject, item.line], [null, "A security message: open it to read it"]);
  const aloud = await kit.email.important.aloud();
  assert.equal(aloud.lines.length, 3);
  assert.equal(aloud.count, kit.email.important.ranked().filter((one) => !one.secret).length);
  assert.ok(aloud.lines.every((line) => !/security|@/.test(line)));
});

test("nothing to say aloud says why: not looked yet, nobody signed in, or truly nothing", async () => {
  const kit = emailKit();
  assert.deepEqual(await kit.email.aloud(), { count: 0, lines: [], why: "look" });
  await kit.looked();
  const got = await kit.email.aloud();
  assert.ok(got.count > 0 && got.why === undefined);
  const quiet = emailKit({ mail: [] });
  await quiet.looked();
  assert.deepEqual(await quiet.email.aloud(), { count: 0, lines: [] });
  quiet.box.accounts = async () => [{ id: "a", label: null, ready: false, why: "Sign out, then sign in again" }];
  assert.deepEqual(await quiet.email.aloud(), { count: 0, lines: [], why: "sign-in" });
});

test("Not important covers the older copies of the same thing too, so an old one doesn't come up in its place", () => {
  const same = { sender: "aa", kind: "bill" as const, doBy: day(5) };
  const older = mail({ key: "a-old", at: at - 9 * dayMs, ...same });
  assert.deepEqual(keys(rank(dataOf(older, mail({ key: "a-new", at: at - dayMs, ...same })), at)), ["a-new"]);
  assert.deepEqual(keys(rank(dataOf(older, mail({ key: "a-new", at: at - dayMs, state: "not-important", ...same })), at)), []);
});

test("Done covers the older copies of the same thing, and Undo brings back just the one", async () => {
  const kit = emailKit();
  await kit.looked();
  const water = () => keys(kit.email.important.ranked()).filter((key) => key.startsWith("a-bill"));
  assert.deepEqual(water(), ["a-bill2"]);
  const done = await kit.email.important.done("a-bill2");
  assert.ok(typeof done === "object" && "ok" in done && done.undo !== null);
  assert.deepEqual(water(), []);
  await kit.undo.run(done.undo, signal);
  assert.deepEqual(water(), ["a-bill2"]);
  assert.deepEqual(keys(rank(dataOf(mail({ key: "a-old", sender: "aa", kind: "bill", doBy: day(5), state: "done", at: at - 9 * dayMs }), mail({ key: "a-new", sender: "aa", kind: "bill", doBy: day(5), at: at - dayMs })), at)), ["a-new"], "a newer reminder still comes up");
});

test("one with a code further down is kept as long as any other, and a plain security message two weeks", () => {
  const old = { secret: true, kind: "bill" as const, at: at - 40 * dayMs };
  assert.deepEqual(keys(rank(dataOf(mail({ ...old, key: "a-inside", line: secretInsideLine }), mail({ ...old, key: "a-plain", line: secretLine })), at)), ["a-inside"]);
});

test("two bills from one firm on the same day are two things, and a reminder of one is the same thing", () => {
  const bill = (line: string | null) => mail({ sender: "aa", kind: "bill", doBy: day(5), line });
  assert.equal(sameThing(bill("Your gas bill of \u00a340.00 is due on 5 January."), bill("Your electricity bill of \u00a362.10 is due on 5 January.")), false);
  assert.equal(sameThing(bill("Your water bill of \u00a342 is due by 5 January."), bill("A reminder that \u00a342.00 for water is due on 5 January.")), true);
  assert.equal(sameThing(bill("Your water bill is due by 5 January."), bill("Reminder: your water bill is due by 5 January.")), true);
  assert.equal(sameThing(bill(null), bill("Your water bill is due by 5 January.")), true);
});

test("a look that's counting, waiting for Start, running, stopped or failed is never told as nothing that matters", async () => {
  const mail = Array.from({ length: 30 }, (_, i) => standInMail({ id: `m${i}`, at: at - (i + 1) * dayMs, from: `Sam ${i} <sam@place${i}.example>`, subject: `Hello again ${"abcdefghijklmnopqrstuvwxyzabcd"[i]}` }));
  const nothing = (why: string) => ({ count: 0, lines: [], why });
  const kit = emailKit({ mail });
  await kit.email.ready();
  kit.email.look.count();
  assert.deepEqual(await kit.email.aloud(), nothing("counting"));
  await kit.email.look.settled();
  assert.deepEqual(await kit.email.aloud(), nothing("counted"));
  kit.email.look.start();
  kit.flags.jarvis = false;
  assert.deepEqual(await kit.email.aloud(), nothing("running"));
  await kit.email.look.stop();
  assert.deepEqual([kit.email.look.view().state, await kit.email.aloud()], ["stopped", nothing("stopped")]);
  const dead = emailKit({ mail });
  dead.claude.fail("claude-failed", 1_000);
  await dead.looked();
  assert.deepEqual([dead.email.look.view().state, await dead.email.aloud()], ["failed", nothing("failed")]);
  const uncounted = emailKit({ mail });
  await uncounted.email.ready();
  uncounted.gmail.fault("no-scope", { times: 1_000 });
  uncounted.email.look.count();
  await uncounted.email.look.settled();
  assert.deepEqual([uncounted.email.look.view().state, uncounted.email.look.view().total], ["failed", null]);
  uncounted.box.accounts = async () => [{ id: "a", label: null, ready: true, why: null }];
  assert.deepEqual(await uncounted.email.aloud(), nothing("uncounted"));
  assert.deepEqual([lookNotDone({ state: "done", counted: 9, total: 9 }), lookNotDone({ state: "counted", counted: 0, total: 0 }), lookNotDone({ state: "never", counted: null, total: null })], [null, null, "look"]);
});

test("two different amounts are never the same thing, dated or not, so Done on one leaves the other", () => {
  const bill = (line: string, more: Partial<KeptMail> = {}) => mail({ sender: "aa", kind: "bill", line, ...more });
  const pairs: [KeptMail, KeptMail][] = [
    [bill("Your December electricity bill of \u00a384.20 is ready.", { state: "done" }), bill("Your November electricity bill of \u00a379.10 is ready.", { at: at - 31 * dayMs })],
    [bill("Your payment of \u00a312.99 failed and needs paying again.", { state: "done" }), bill("Your payment of \u00a3240 failed and needs paying again.", { at: at - 9 * dayMs })],
    [bill("Your parking penalty of \u00a335 is due on 5 January.", { doBy: day(13), state: "done" }), bill("Your parking penalty of \u00a370 is due.", { at: at - 9 * dayMs })],
  ];
  for (const [newer, older] of pairs) {
    assert.equal(sameThing(newer, older), false, older.line ?? "");
    assert.deepEqual(keys(rank(dataOf(newer, older), at)), [older.key]);
  }
  assert.equal(sameThing(bill("Your December electricity bill of \u00a384.20 is ready."), bill("Reminder: your December electricity bill of \u00a384.20 is ready.")), true);
});

test("two emails with a code further down are two things, though the fixed line's the same", () => {
  const inside = (more: Partial<KeptMail>) => mail({ sender: "aa", kind: "home", secret: true, line: secretInsideLine, ...more });
  const [tenancy, deposit] = [inside({}), inside({ at: at - 3 * dayMs })];
  assert.deepEqual(keys(rank(dataOf(tenancy, deposit), at)), [tenancy.key, deposit.key]);
  assert.equal(sameThing(inside({ threadId: "talk" }), inside({ threadId: "talk" })), true, "unless it's one conversation");
});

test("Done and Not important can both be undone for 30 days, over a restart, and Done puts a reminder's row back as it was", async () => {
  const kit = emailKit();
  await kit.looked();
  const [one, two] = keys(kit.email.important.ranked());
  await kit.email.important.remind(one, new Date(kit.clock.at + 40 * dayMs));
  await kit.email.important.done(one);
  await kit.email.important.notImportant(two);
  await kit.email.close();
  const next = emailKit({ dir: kit.dir, gmail: kit.gmail, start: kit.clock.at + 29 * dayMs });
  await next.email.ready();
  const { undo, undoMore } = await next.email.view();
  assert.deepEqual([undo.map((row) => row.what).sort(), undoMore], [["done", "not-important"], 0]);
  for (const row of undo) assert.deepEqual(await next.undo.run(row.id, signal), { count: 0 });
  assert.deepEqual([one, two].map((key) => next.store.data().judged.get(key)?.state), ["reminded", "open"]);
  assert.deepEqual(next.store.data().lessons, []);
});

test("the same button pressed on two phones at once does its one thing once", async () => {
  const kit = emailKit();
  await kit.looked();
  const [one, two, three] = keys(kit.email.important.ranked());
  const when = new Date(kit.clock.at + dayMs);
  assert.deepEqual(await Promise.all([kit.email.important.remind(one, when), kit.email.important.remind(one, when)]), [{ ok: true, undo: null }, { ok: true, undo: null }]);
  await kit.email.important.remind(one, when);
  assert.equal(kit.reminded.length, 1);
  kit.cancelled.add("00000001");
  await kit.email.important.remind(one, when);
  assert.equal(kit.reminded.length, 2, "one he's cancelled since can be set again");
  await Promise.all([kit.email.important.done(two), kit.email.important.done(two), kit.email.important.notImportant(three), kit.email.important.notImportant(three)]);
  assert.equal((await kit.undo.list()).length, 2);
});
