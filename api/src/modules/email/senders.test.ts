import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createOpened } from "./opened.js";
import { openRig, rigFolder, rigNow, RigProblem, type RigMail } from "./open-stand-in.js";
import { createSenders, readStopped, sendersShown, sendersUnread, stopWhys, type SenderTally } from "./senders.js";
import type { OneClick, SenderChecks } from "./types.js";
import { createUndo } from "./undo.js";
import type { Unsubscribed } from "./unsubscribe.js";

const signal = new AbortController().signal;
const senderOf = (address: string, proved = true) => createHash("sha256").update(`${proved ? "" : "unproved "}${address.toLowerCase()}`).digest("hex").slice(0, 16);

type More = { tallies?: Partial<SenderTally>[]; wrote?: string[]; answer?: Unsubscribed; known?: (key: string) => string | null; answerMs?: number };

async function made(mail: readonly RigMail[], more: More = {}) {
  const rig = openRig(mail);
  const dir = await rigFolder();
  const file = join(dir, "stopped.json");
  const state = { at: rigNow };
  const asked: OneClick[] = [];
  const logged: unknown[] = [];
  const log = (facts: unknown, line: string) => void logged.push([facts, line]);
  const opened = createOpened({ box: rig.box, readers: rig.readers, guest: () => false, locked: () => false, now: () => state.at });
  const byAddress = new Map<string, SenderTally>();
  for (const one of mail) {
    const sender = senderOf(one.address ?? "hello@shop.example", (one.checks ?? "passed") === "passed");
    const held = byAddress.get(sender) ?? { sender, total: 0, unopened: 0, aMonth: 0, sample: `${one.account ?? "a"}-${one.id}` };
    byAddress.set(sender, { ...held, total: held.total + 1, unopened: held.unopened + 1, aMonth: held.aMonth + 1 });
  }
  const tallies = [...byAddress.values()].map((one, at) => ({ ...one, ...more.tallies?.[at] }));
  const wrote = new Set((more.wrote ?? []).map((one) => senderOf(one)));
  const again = (print = senderOf) => {
    const undo = createUndo({ box: rig.box, file: join(dir, "undo.json"), now: () => state.at, log });
    const senders = createSenders({ box: rig.box, readers: rig.readers, opened, undo, source: { why: () => null, tallies: () => tallies, senderOf: print, wroteTo: (sender) => wrote.has(sender), known: more.known }, unsubscribe: async (oneClick) => (asked.push(oneClick), more.answer ?? "asked"), file, now: () => state.at, answerMs: more.answerMs, log });
    return { undo, senders };
  };
  return { rig, file, state, asked, logged, again, ...again() };
}

const shop = senderOf("hello@shop.example");
const faked = senderOf("hello@shop.example", false);
const from = (address: string | null, state: SenderChecks["state"] = "passed") => ({ address, checks: { state, domain: null } });
const offer = (id: string, more: Partial<RigMail> = {}): RigMail => ({ id, oneClick: `https://shop.example/u?${id}`, ...more });

test("who fills the inbox: the most never opened first, names and addresses read live, one that's gone or isn't them left out", async () => {
  const { senders, rig } = await made(
    [
      { id: "s1", name: "Shop", address: "hello@shop.example", oneClick: "https://shop.example/u" },
      { id: "n1", name: "News", address: "news@paper.example" },
      { id: "p1", name: "Bank", address: "x@bank-help.example", pretending: "not the bank", oneClick: "https://bank-help.example/u" },
      { id: "f1", name: null, address: "f@failed.example", checks: "failed", oneClick: "https://failed.example/u" },
      { id: "g1", address: "gone@gone.example" },
      { id: "o1", address: "one@once.example" },
      { id: "w1", address: "wrong@wrong.example" },
    ],
    { tallies: [{ total: 40, unopened: 30, aMonth: 9 }, { total: 90, unopened: 80, aMonth: 31 }, { total: 9, unopened: 9 }, { total: 8, unopened: 8 }, { total: 99, unopened: 99 }, { total: 2, unopened: 2 }, { total: 99, unopened: 98, sample: "a-s1" }] },
  );
  rig.remove("a-g1");
  const view = await senders.view(signal);
  assert.deepEqual([view.ready, view.why, view.stopped], [true, null, []]);
  assert.deepEqual(view.senders, [
    { id: senderOf("news@paper.example"), name: "News", address: "news@paper.example", aMonth: 31, unopened: 80, total: 90, stop: "archive-only", suspicious: false, proved: true },
    { id: shop, name: "Shop", address: "hello@shop.example", aMonth: 9, unopened: 30, total: 40, stop: "one-press", suspicious: false, proved: true },
    { id: senderOf("x@bank-help.example"), name: "Bank", address: "x@bank-help.example", aMonth: 1, unopened: 9, total: 9, stop: "archive-only", suspicious: true, proved: true },
    { id: senderOf("f@failed.example", false), name: null, address: "f@failed.example", aMonth: 1, unopened: 8, total: 8, stop: "archive-only", suspicious: true, proved: false },
  ]);
  const crowd = await made(Array.from({ length: 60 }, (_one, at) => ({ id: `m${at}`, address: `x${at}@shop.example` })), { tallies: Array.from({ length: 60 }, () => ({ total: 5, unopened: 5 })) });
  assert.equal((await crowd.senders.view(signal)).senders.length, sendersShown);
  crowd.rig.box.head = async () => Promise.reject(new RigProblem(503, true));
  crowd.senders.clear();
  const broken = await made([{ id: "m1" }], { tallies: [{ total: 5, unopened: 5 }] });
  broken.rig.box.head = async () => Promise.reject(new RigProblem(503, true));
  await assert.rejects(broken.senders.view(signal), /503/);
});

test("a sender whose email couldn't be read just now is left out and that's said, never as if the list were whole", async () => {
  const { senders, rig } = await made([{ id: "s1" }, { id: "n1", account: "b", address: "news@paper.example" }], { tallies: [{ total: 5, unopened: 5 }, { total: 90, unopened: 80 }] });
  const { head } = rig.box;
  rig.box.head = async (account, id, stop) => (account === "b" ? Promise.reject(new RigProblem(503, true)) : head(account, id, stop));
  const part = await senders.view(signal);
  assert.deepEqual([part.ready, part.why, part.senders.map((one) => one.address)], [true, sendersUnread, ["hello@shop.example"]]);
  rig.box.head = head;
  const whole = await senders.view(signal);
  assert.deepEqual([whole.why, whole.senders.map((one) => one.address)], [null, ["news@paper.example", "hello@shop.example"]]);
});

test("Stop these asks them once, with the newest way they gave in each account, and what they send after is archived, counted and undoable", async () => {
  const { senders, undo, rig, asked, file, state } = await made([offer("old", { at: rigNow - 9e6 }), offer("new", { at: rigNow - 1e6 }), offer("work", { account: "b", at: rigNow - 2e6 }), { id: "other", address: "someone@else.example" }]);
  const done = await senders.stop(shop, false, signal);
  assert.ok(done !== "unknown" && "how" in done);
  assert.deepEqual([done.how, done.why], ["asked", null]);
  assert.deepEqual(asked.map((one) => one.address).sort(), ["https://shop.example/u?new", "https://shop.example/u?work"]);
  assert.ok(rig.labels("a-new").includes("INBOX"));
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual([senders.stopped(from("Hello@Shop.example")), senders.stopped(from("someone@else.example")), senders.stopped(from(null))], [true, false, false]);
  rig.put({ id: "next" });
  rig.put({ id: "sent", labels: ["SENT"] });
  const headOf = (id: string) => rig.readers.headOf({ account: "a", id, threadId: "t", labels: [...rig.labels(`a-${id}`)], at: state.at, snippet: "", headers: [], root: null }, "");
  await senders.arrived("a", [headOf("next"), headOf("other"), headOf("sent")], signal);
  assert.deepEqual([rig.labels("a-next"), rig.labels("a-other"), rig.labels("a-sent")], [["UNREAD"], ["INBOX", "UNREAD"], ["SENT"]]);
  const view = await senders.view(signal);
  assert.deepEqual(view.stopped, [{ id: shop, name: "Corner Shop", address: "hello@shop.example", proved: true, how: "asked", at: new Date(rigNow).toISOString(), archivedSince: 1 }]);
  assert.ok(!view.senders.some((one) => one.id === shop));
  assert.deepEqual((await undo.list()).map((one) => [one.id, one.what, one.count]), [[done.undo, "stopped", 1]]);
  assert.deepEqual(await undo.run(done.undo as string, signal), { count: 1 });
  assert.deepEqual([senders.stopped(from("hello@shop.example")), rig.labels("a-next").includes("INBOX")], [false, true]);
  assert.deepEqual(readStopped(readFileSync(file, "utf8")), []);
});

test("a sender who's pretending, isn't proved or gave no safe way is never contacted, only archived", async () => {
  for (const [more, why] of [[{ pretending: "not them" }, stopWhys.suspicious], [{ checks: "failed" }, stopWhys.faked], [{ checks: "not-checked" }, stopWhys.unproved], [{ oneClick: undefined }, stopWhys.none]] as const) {
    const { senders, asked } = await made([offer("m1", more as Partial<RigMail>)]);
    const done = await senders.stop("checks" in more ? faked : shop, false, signal);
    assert.deepEqual([done !== "unknown" && "how" in done && done.how, done !== "unknown" && done.why, asked.length], ["archive-only", why, 0]);
    assert.ok(senders.stopped(from("hello@shop.example", "checks" in more ? more.checks : "passed")));
  }
  for (const answer of ["refused", "unsafe", "failed"] as const) {
    const { senders } = await made([offer("m1")], { answer });
    const done = await senders.stop(shop, false, signal);
    assert.deepEqual([done !== "unknown" && "how" in done && done.how, done !== "unknown" && done.why], ["archive-only", stopWhys[answer]]);
  }
});

test("stopping somebody who fakes an address leaves the real one's email alone, and the other way round", async () => {
  const { senders, rig, asked, state } = await made([offer("real"), { id: "junk", checks: "failed" }, { id: "unsure", checks: "not-checked" }], { tallies: [{ total: 5, unopened: 5 }, { total: 9, unopened: 9 }] });
  assert.deepEqual((await senders.view(signal)).senders.map((one) => [one.id, one.proved, one.total]), [[faked, false, 9], [shop, true, 5]]);
  const headOf = (id: string) => rig.readers.headOf({ account: "a", id, threadId: "t", labels: [...rig.labels(`a-${id}`)], at: state.at, snippet: "", headers: [], root: null }, "");
  const arrive = async (id: string, checks: SenderChecks["state"]) => {
    rig.put({ id, checks });
    await senders.arrived("a", [headOf(id)], signal);
    return rig.labels(`a-${id}`).includes("INBOX");
  };
  await senders.stop(faked, false, signal);
  assert.equal(asked.length, 0, "the real sender isn't asked to stop because of a fake");
  assert.deepEqual([await arrive("r1", "passed"), await arrive("f1", "failed"), await arrive("n1", "not-checked")], [true, false, false]);
  assert.deepEqual([senders.stopped(from("hello@shop.example")), senders.stopped(from("hello@shop.example", "failed"))], [false, true]);
  assert.equal(await senders.start(faked), true);
  await senders.stop(shop, false, signal);
  assert.equal(asked.length, 1);
  assert.deepEqual([await arrive("r2", "passed"), await arrive("f2", "failed")], [false, true]);
  const old = await made([{ id: "real" }, { id: "junk", checks: "failed" }]);
  assert.deepEqual([(await old.senders.archive(faked, signal) as { count: number }).count, old.rig.labels("a-real").includes("INBOX"), old.rig.labels("a-junk").includes("INBOX")], [1, true, false]);
});

test("somebody he's written to is asked about before it's stopped, even when what came can't be proved theirs", async () => {
  const { senders } = await made([{ id: "m1", checks: "not-checked" }], { wrote: ["hello@shop.example"] });
  const first = await senders.stop(faked, false, signal);
  assert.ok(first !== "unknown" && "confirm" in first && first.confirm);
});

test("someone he's written to is only stopped when he presses it again", async () => {
  const { senders, asked, state } = await made([offer("m1")], { wrote: ["hello@shop.example"] });
  for (const sure of [false, true]) {
    const first = await senders.stop(shop, sure, signal);
    assert.ok(first !== "unknown" && "confirm" in first && first.confirm);
    assert.deepEqual([asked.length, senders.stopped(from("hello@shop.example"))], [0, false]);
    state.at += 11 * 60_000;
  }
  await senders.stop(shop, false, signal);
  const done = await senders.stop(shop, true, signal);
  assert.ok(done !== "unknown" && "how" in done && done.how === "asked");
  assert.equal(asked.length, 1);
});

test("pressed twice they're asked once, and an unknown one or one whose email isn't theirs does nothing", async () => {
  const { senders, asked } = await made([offer("m1")]);
  await Promise.all([senders.stop(shop, false, signal), senders.stop(shop, false, signal)]);
  await senders.stop(shop, false, signal);
  assert.equal(asked.length, 1);
  assert.equal(await senders.stop("0".repeat(16), false, signal), "unknown");
  const other = await made([offer("m1"), { id: "x1", address: "x@evil.example" }], { tallies: [{ sample: "a-x1" }] });
  assert.equal(await other.senders.stop(shop, false, signal), "unknown");
  assert.equal(other.asked.length, 0);
});

test("a stop is kept over a restart, and Start again lets them back in", async () => {
  const { senders, again, undo } = await made([offer("m1")]);
  await senders.stop(shop, false, signal);
  const next = again();
  await next.senders.load();
  assert.ok(next.senders.stopped(from("hello@shop.example")));
  assert.equal(next.senders.nameOf(shop), "Corner Shop");
  assert.equal(await next.senders.start(shop), true);
  assert.equal(await next.senders.start(shop), false);
  assert.ok(!next.senders.stopped(from("hello@shop.example")));
  assert.equal((await undo.list()).length, 1);
});

test("with the folder's key lost a stopped sender is still stopped, and its Undo still lets it back", async () => {
  const { senders, again } = await made([offer("m1")]);
  const stop = await senders.stop(shop, false, signal);
  assert.ok(typeof stop === "object" && "undo" in stop && stop.undo !== null);
  const fresh = (address: string, proved = true) => createHash("sha256").update(`new ${proved ? "proved" : "not"} ${address.toLowerCase()}`).digest("hex").slice(0, 16);
  const next = again(fresh);
  await next.senders.load();
  assert.deepEqual([next.senders.stopped(from("hello@shop.example")), next.senders.stopped(from("other@shop.example")), next.senders.stopped(from("hello@shop.example", "failed")), (await next.senders.view(signal)).stopped[0].id], [true, false, false, fresh("hello@shop.example")]);
  const later = again(fresh);
  assert.deepEqual(await later.undo.run(stop.undo, signal), { count: 0 });
  await later.senders.load();
  assert.ok(!later.senders.stopped(from("hello@shop.example")));
});

test("Archive all of these takes only the ones whose real address is exactly theirs, in both accounts, with one undo", async () => {
  const mail: RigMail[] = [
    { id: "m1" }, { id: "m2", address: "HELLO@shop.example" }, { id: "w1", account: "b" },
    { id: "named", name: "hello@shop.example", address: "thief@evil.example" }, { id: "longer", address: "hello@shop.example.evil.example" }, { id: "early", address: "nothello@shop.example" },
    { id: "done", labels: ["UNREAD"] },
  ];
  const { senders, undo, rig } = await made(mail);
  const done = await senders.archive(shop, signal);
  assert.ok(done !== "unknown");
  assert.equal(done.count, 3);
  assert.deepEqual([...rig.mails.values()].filter((one) => !one.labels.includes("INBOX")).map((one) => one.id).sort(), ["done", "m1", "m2", "w1"]);
  assert.deepEqual((await undo.list()).map((one) => [one.id, one.what, one.count]), [[done.undo, "archived", 3]]);
  assert.deepEqual(await undo.run(done.undo as string, signal), { count: 3 });
  assert.deepEqual(rig.labels("a-done"), ["UNREAD"]);
  assert.ok(rig.labels("b-w1").includes("INBOX"));
  assert.deepEqual(await senders.archive("0".repeat(16), signal), "unknown");
});

test("one the hub has already judged isn't read again, and one it knows is someone else's is left alone", async () => {
  const known = (key: string) => (key === "a-m1" ? shop : key === "a-named" ? senderOf("thief@evil.example") : null);
  const { senders, rig } = await made([{ id: "m1" }, { id: "m2" }, { id: "named", name: "hello@shop.example", address: "thief@evil.example" }], { known });
  const done = await senders.archive(shop, signal);
  assert.equal(done !== "unknown" && done.count, 2);
  assert.deepEqual(rig.calls.filter((one) => one.call === "head").map((one) => one.ids[0]), ["m1", "m2"]);
  assert.ok(rig.labels("a-named").includes("INBOX"));
});

test("a big one is done a hundred at a time, answers before it's finished, and stops at an undo with everything put back", async () => {
  const { senders, undo, rig } = await made(Array.from({ length: 450 }, (_one, at) => ({ id: `m${at}` })), { answerMs: 1 });
  const label = rig.box.label;
  let batches = 0;
  rig.box.label = async (...given) => {
    if (given[2].remove.length > 0) {
      batches += 1;
      assert.ok(given[1].length <= 100);
    }
    await new Promise((resolve) => setTimeout(resolve, 5));
    await label(...given);
  };
  const done = await senders.archive(shop, signal);
  assert.ok(done !== "unknown" && done.undo !== null && done.count >= 100);
  if (done.count < 450) {
    assert.deepEqual([done.more, (done.left ?? 0) + done.count], ["going", 450]);
    const undone = await undo.run(done.undo, signal);
    assert.ok(typeof undone === "object" && undone.count >= 100);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.ok([...rig.mails.values()].every((one) => one.labels.includes("INBOX")));
    assert.ok(batches < 5);
  }
});

test("one that stops half way says how many it did, and those can be undone", async () => {
  const { senders, undo, rig } = await made(Array.from({ length: 250 }, (_one, at) => ({ id: `m${at}` })));
  rig.fail("label", () => new RigProblem(503, true), { skip: 1 });
  const done = await senders.archive(shop, signal);
  assert.ok(done !== "unknown" && done.undo !== null);
  assert.deepEqual([done.count, done.left, done.more], [100, 150, "stopped"]);
  assert.deepEqual((await senders.view(signal)).senders[0]?.archiving, { count: 100, left: 150, going: false });
  assert.ok(typeof (await undo.run(done.undo, signal)) === "object");
  assert.ok([...rig.mails.values()].every((one) => one.labels.includes("INBOX")));
});

test("a stopped sender's email that couldn't be archived is handed back to be tried again, and goes the next time", async () => {
  const { senders, rig, state } = await made([offer("m1")]);
  await senders.stop(shop, false, signal);
  rig.put({ id: "next" });
  const head = rig.readers.headOf({ account: "a", id: "next", threadId: "t", labels: ["INBOX"], at: state.at, snippet: "", headers: [], root: null }, "");
  for (const status of [429, 503]) {
    rig.fail("label", () => new RigProblem(status, true));
    assert.deepEqual(await senders.arrived("a", [head], signal), ["next"]);
    assert.ok(rig.labels("a-next").includes("INBOX"));
  }
  assert.deepEqual(await senders.arrived("a", [head], signal), []);
  assert.ok(!rig.labels("a-next").includes("INBOX"));
  assert.equal((await senders.view(signal)).stopped[0].archivedSince, 1);
});

test("only a sender he stopped has a name and address on disk, it's strictly read, and Forget clears it", async () => {
  const { senders, file, again, logged } = await made([offer("m1", { name: "Zebedee" })]);
  await senders.stop(shop, false, signal);
  const good = JSON.parse(readFileSync(file, "utf8")) as { v: 1; stopped: Record<string, unknown>[] };
  assert.equal(good.stopped[0].address, "hello@shop.example");
  assert.doesNotMatch(JSON.stringify(logged), /zebedee|shop\.example/i);
  for (const spoilt of [{ address: "a@b.example, c@d.example" }, { address: "a@b.example\nx" }, { name: "x\u202e" }, { how: "emailed" }, { proved: "yes" }, { archivedSince: -1 }, { id: "x" }, { more: 1 }]) assert.equal(readStopped(JSON.stringify({ v: 1, stopped: [{ ...good.stopped[0], ...spoilt }] })), null, JSON.stringify(spoilt));
  await senders.forget();
  assert.deepEqual([existsSync(file), senders.stopped(from("hello@shop.example")), (await senders.kept()).items], [false, false, 0]);
  writeFileSync(file, "{}");
  const next = again();
  assert.equal((await next.senders.kept()).items, 0);
  assert.ok(existsSync(`${file}.bad`));
});
