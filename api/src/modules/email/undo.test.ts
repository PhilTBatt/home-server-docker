import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { openRig, rigFolder, rigNow, RigProblem, type RigMail } from "./open-stand-in.js";
import { createUndo, readUndo, stillKept, undoIdsTotal, undoSmallMost, UndoClosed, UndoNotSaved, type UndoEntry, type UndoWhat } from "./undo.js";

const signal = new AbortController().signal;
const day = 86_400_000;
const sender = "0123456789abcdef";
const many = (count: number, more: Partial<RigMail> = {}): RigMail[] => Array.from({ length: count }, (_one, at) => ({ id: `m${at}`, ...more }));
const idsOf = (count: number, from = 0) => Array.from({ length: count }, (_one, at) => `m${from + at}`);

async function made(mail: readonly RigMail[], more: { now?: () => number } = {}) {
  const rig = openRig(mail);
  const file = join(await rigFolder(), "undo.json");
  const logged: unknown[] = [];
  const again = () => createUndo({ box: rig.box, file, now: more.now ?? (() => rigNow), log: (facts, line) => logged.push([facts, line]) });
  return { rig, file, undo: again(), again, logged };
}

test("archiving takes INBOX off and an undo puts back exactly those, once", async () => {
  const { rig, undo, file } = await made([...many(3), { id: "other", labels: ["UNREAD"] }]);
  const id = await undo.begin("archived", { sender, key: "a-m0" });
  assert.equal(await undo.archive(id, "a", ["m0", "m1", "m1"], signal), 2);
  assert.deepEqual([rig.labels("a-m0"), rig.labels("a-m2"), rig.labels("a-other")], [["UNREAD"], ["INBOX", "UNREAD"], ["UNREAD"]]);
  const [row] = await undo.list();
  assert.deepEqual(row, { id, what: "archived", sender, first: "a-m0", count: 2, at: new Date(rigNow).toISOString(), until: new Date(rigNow + 30 * day).toISOString() });
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.deepEqual(await undo.run(id, signal), { count: 2 });
  assert.deepEqual([rig.labels("a-m0").includes("INBOX"), rig.labels("a-m1").includes("INBOX"), rig.labels("a-other")], [true, true, ["UNREAD"]]);
  assert.equal(await undo.run(id, signal), "none");
  assert.deepEqual(await undo.list(), []);
  assert.deepEqual(rig.calls.map((one) => one.change), [{ add: [], remove: ["INBOX"] }, { add: ["INBOX"], remove: [] }]);
});

test("what's to be undone is on disk before Gmail is asked, so a crash in between still leaves an undo", async () => {
  const { rig, undo, file, again } = await made(many(2));
  const id = await undo.begin("archived", { sender });
  const go = rig.pause();
  const going = undo.archive(id, "a", ["m0", "m1"], signal);
  while (rig.count("label") === 0) await new Promise((resolve) => setTimeout(resolve, 2));
  const kept = readUndo(readFileSync(file, "utf8"));
  assert.deepEqual(kept?.[0].taken, [{ account: "a", label: "INBOX", ids: ["m0", "m1"], back: 0 }]);
  assert.equal(kept?.[0].state, "begun");
  go();
  await going;
  assert.equal(readUndo(readFileSync(file, "utf8"))?.[0].state, "done");
  assert.deepEqual(await again().run(id, signal), { count: 2 });
  assert.ok(rig.labels("a-m0").includes("INBOX"));
});

test("a note that can't be saved means nothing is changed in Gmail", async () => {
  const rig = openRig(many(1));
  let broken = false;
  const undo = createUndo({ box: rig.box, file: join(await rigFolder(), "undo.json"), now: () => rigNow, save: async () => (broken ? Promise.reject(new Error("full")) : undefined) });
  const id = await undo.begin("archived", { sender });
  broken = true;
  await assert.rejects(undo.archive(id, "a", ["m0"], signal), UndoNotSaved);
  await assert.rejects(undo.begin("archived", { sender }), UndoNotSaved);
  assert.equal(rig.count("label"), 0);
  assert.deepEqual(await undo.list(), []);
});

test("an undo that stops half way says so, and carries on from there when it's asked again, even after a restart", async () => {
  const { rig, undo, again } = await made(many(1200, { labels: ["INBOX"] }));
  const id = await undo.begin("archived", { sender });
  for (const from of [0, 400, 800]) assert.equal(await undo.archive(id, "a", idsOf(400, from), signal), 400);
  rig.fail("label", () => new RigProblem(503, true), { skip: 1 });
  assert.equal(await undo.run(id, signal), "failed");
  assert.ok(rig.labels("a-m0").includes("INBOX"));
  assert.ok(!rig.labels("a-m600").includes("INBOX"));
  assert.equal((await undo.list())[0].count, 1200);
  const before = rig.count("label");
  assert.deepEqual(await again().run(id, signal), { count: 1200 });
  assert.equal(rig.count("label") - before, 2);
  assert.ok([...rig.mails.values()].every((one) => one.labels.includes("INBOX")));
});

test("an archive that failed half way can still be undone, and one Google refused outright leaves nothing to undo", async () => {
  const { rig, undo } = await made(many(4));
  const id = await undo.begin("archived", { sender });
  await undo.archive(id, "a", ["m0", "m1"], signal);
  rig.fail("label", () => new RigProblem(504, false), { after: true });
  await assert.rejects(undo.archive(id, "a", ["m2", "m3"], signal));
  assert.equal((await undo.list())[0].count, 4);
  assert.deepEqual(await undo.run(id, signal), { count: 4 });
  assert.ok(["m0", "m1", "m2", "m3"].every((one) => rig.labels(`a-${one}`).includes("INBOX")));
  const next = await undo.begin("archived", { sender });
  rig.fail("label", () => new RigProblem(403));
  await assert.rejects(undo.archive(next, "a", ["m0"], signal));
  assert.deepEqual(await undo.list(), []);
});

test("one email that's gone from Gmail doesn't stop the rest from coming back", async () => {
  const { rig, undo } = await made(many(3));
  const id = await undo.begin("archived", { sender });
  await undo.archive(id, "a", ["m0", "m1", "m2"], signal);
  rig.fail("label", () => new RigProblem(502, false));
  assert.deepEqual(await undo.run(id, signal), { count: 3 });
  assert.deepEqual(rig.calls.slice(-3).map((one) => one.ids), [["m0"], ["m1"], ["m2"]]);
});

test("one that's gone for good is skipped, on the way out and on the way back", async () => {
  const { rig, undo } = await made(many(3));
  const id = await undo.begin("archived", { sender });
  rig.fail("label", () => new RigProblem(404, false));
  rig.fail("label", () => new RigProblem(404, false));
  assert.equal(await undo.archive(id, "a", ["m0", "m1", "m2"], signal), 3);
  assert.ok(!rig.labels("a-m2").includes("INBOX"));
  const only = await undo.begin("archived", { sender });
  await undo.archive(only, "a", ["m1"], signal);
  rig.fail("label", () => new RigProblem(404, false));
  assert.deepEqual(await undo.run(only, signal), { count: 1 }, "an undo whose one email has gone finishes rather than failing for ever");
});

test("emails archived again after half an undo go back on the list to undo", async () => {
  const { rig, undo } = await made(many(900, { labels: ["INBOX"] }));
  const id = await undo.begin("archived", { sender });
  for (const from of [0, 400]) await undo.archive(id, "a", idsOf(from === 0 ? 400 : 500, from), signal);
  rig.fail("label", () => new RigProblem(503, true), { skip: 1 });
  assert.equal(await undo.run(id, signal), "failed");
  assert.ok(rig.labels("a-m0").includes("INBOX"));
  assert.equal(await undo.archive(id, "a", idsOf(50), signal), 50);
  assert.ok(!rig.labels("a-m0").includes("INBOX"));
  assert.deepEqual(await undo.run(id, signal), { count: 900 });
  assert.ok([...rig.mails.values()].every((one) => one.labels.includes("INBOX")), "every one is back in the inbox");
});

test("pressed twice it's one undo, and an archive still going is waited for, then stops", async () => {
  const { rig, undo } = await made(many(4));
  const id = await undo.begin("archived", { sender });
  let go: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (go = resolve));
  const label = rig.box.label;
  rig.box.label = async (...given) => {
    if (given[2].remove.length > 0) await gate;
    await label(...given);
  };
  const first = undo.archive(id, "a", ["m0", "m1"], signal);
  const second = undo.archive(id, "a", ["m2", "m3"], signal);
  await new Promise((resolve) => setTimeout(resolve, 20));
  const undone = [undo.run(id, signal), undo.run(id, signal)];
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual([undo.room(id), rig.count("label")], [0, 0]);
  go();
  assert.equal(await first, 2);
  await assert.rejects(second, UndoClosed);
  assert.deepEqual(await Promise.all(undone), [{ count: 2 }, { count: 2 }]);
  assert.deepEqual(rig.calls.map((one) => [one.ids, one.change?.add]), [[["m0", "m1"], []], [["m0", "m1"], ["INBOX"]]]);
  assert.ok([...rig.mails.values()].every((one) => one.labels.includes("INBOX")));
});

test("stopping a sender and Not important are undone through whoever did them, and a failure there leaves the undo", async () => {
  const { undo } = await made([]);
  const told: unknown[] = [];
  let broken = true;
  undo.when("not-important", (entry) => {
    if (broken) throw new Error("not saved");
    told.push([entry.sender, entry.key, entry.kind]);
  });
  const id = await undo.begin("not-important", { sender, key: "b-x1", kind: "parcel" });
  assert.deepEqual((await undo.list()).map((one) => [one.what, one.first, one.count]), [["not-important", "b-x1", 0]]);
  assert.equal(await undo.run(id, signal), "failed");
  broken = false;
  assert.deepEqual(await undo.run(id, signal), { count: 0 });
  assert.deepEqual(told, [[sender, "b-x1", "parcel"]]);
});

test("an undo lasts 30 days, and no archive or stop inside them ever goes to make room", async () => {
  let at = rigNow;
  const { undo, again } = await made(many(1), { now: () => at });
  const id = await undo.begin("archived", { sender });
  await undo.archive(id, "a", ["m0"], signal);
  at += 30 * day - 1;
  assert.equal((await undo.list()).length, 1);
  at += 1;
  assert.equal((await undo.list()).length, 0);
  assert.equal(await undo.run(id, signal), "none");
  assert.equal((await again().kept()).items, 0);
  const entry = (last: number, what: UndoWhat, ids = 1): UndoEntry => ({ id: String(last).padStart(16, "0"), what, at: last, last, state: "done", sender, key: null, kind: null, was: null, taken: [{ account: "a", label: "INBOX", ids: Array.from({ length: ids }, (_one, n) => `x${n}`), back: 0 }] });
  const presses = Array.from({ length: undoSmallMost + 300 }, (_one, n) => entry(rigNow + 10 + n, n % 2 === 0 ? "done" : "not-important", 0));
  const kept = stillKept([entry(rigNow, "archived", undoIdsTotal), entry(rigNow + 1, "stopped", 500), ...presses], rigNow + 5_000);
  assert.deepEqual([kept.length, kept.at(-1)?.what, kept.at(-2)?.what], [undoSmallMost + 2, "archived", "stopped"]);
});

test("the newest press is first, however often a stopped sender writes, and every one can be reached", async () => {
  let at = rigNow;
  const { undo } = await made(many(260), { now: () => at });
  const mistake = await undo.begin("archived", { sender: "00000000000000aa" });
  await undo.archive(mistake, "a", idsOf(30), signal);
  const stops: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    at += 60_000;
    stops.push(await undo.begin("stopped", { sender: `00000000000000${String(i).padStart(2, "0")}` }));
  }
  at += 60_000;
  const later = await undo.begin("archived", { sender });
  await undo.archive(later, "a", ["m40"], signal);
  at += day;
  for (const [i, stop] of stops.entries()) await undo.archive(stop, "a", [`m${50 + i}`], signal);
  const all = (await undo.list()).map((one) => one.id);
  assert.deepEqual([all.length, all[0], all.at(-1)], [14, later, mistake]);
  assert.deepEqual(await undo.run(mistake, signal), { count: 30 });
});

test("with no room left for more ids an archive is refused, and nothing older is forgotten for it", async () => {
  const file = join(await rigFolder(), "undo.json");
  const taken = (from: number) => [{ account: "a", label: "INBOX", ids: Array.from({ length: 20_000 }, (_one, n) => `y${from}n${n}`), back: 0 }];
  const done = Array.from({ length: undoIdsTotal / 20_000 }, (_one, n) => ({ id: String(n).padStart(16, "0"), what: "archived", at: rigNow - n, last: rigNow - n, state: "done", sender, key: null, kind: null, was: null, taken: taken(n) }));
  writeFileSync(file, JSON.stringify({ v: 1, done }));
  const rig = openRig(many(1));
  const undo = createUndo({ box: rig.box, file, now: () => rigNow });
  const id = await undo.begin("archived", { sender });
  assert.equal(undo.room(id), 0);
  assert.equal(await undo.archive(id, "a", ["m0"], signal), 0);
  assert.ok(rig.labels("a-m0").includes("INBOX"));
  assert.equal((await undo.list()).length, done.length);
});

test("a damaged list is kept as .bad and never read as anything else", async () => {
  const { undo, file, again, logged } = await made([]);
  await undo.begin("archived", { sender });
  const good = JSON.parse(readFileSync(file, "utf8")) as { v: 1; done: Record<string, unknown>[] };
  const spoilt = [{ ...good.done[0], what: "deleted" }, { ...good.done[0], extra: 1 }, { ...good.done[0], taken: [{ account: "a", label: "TRASH", ids: [], back: 0 }] }, { ...good.done[0], taken: [{ account: "a", label: "INBOX", ids: ["../x"], back: 0 }] }, { ...good.done[0], taken: [{ account: "a", label: "INBOX", ids: ["x"], back: 2 }] }, { ...good.done[0], sender: "someone@shop.example" }];
  for (const one of spoilt) assert.equal(readUndo(JSON.stringify({ v: 1, done: [one] })), null, JSON.stringify(one));
  assert.notEqual(readUndo(JSON.stringify(good)), null);
  writeFileSync(file, JSON.stringify({ v: 1, done: [spoilt[0]] }));
  const next = again();
  assert.deepEqual(await next.list(), []);
  assert.ok(existsSync(`${file}.bad`));
  assert.equal(logged.length, 1);
  await next.begin("archived", { sender });
  await next.forget();
  assert.deepEqual([existsSync(file), existsSync(`${file}.bad`), (await next.kept()).items], [false, false, 0]);
});

test("nothing about who wrote or what about is on disk or in the log", async () => {
  const { undo, file, logged } = await made([{ id: "m0", name: "Zebedee", address: "zebedee@shop.example", subject: "Quince" }]);
  const id = await undo.begin("archived", { sender, key: "a-m0" });
  await undo.archive(id, "a", ["m0"], signal);
  assert.doesNotMatch(readFileSync(file, "utf8"), /zebedee|quince|shop/i);
  await undo.run(id, signal);
  assert.doesNotMatch(JSON.stringify(logged), /zebedee|quince|shop|m0/i);
});

test("an archive that slowed down part way through one at a time keeps an undo for the ones it moved", async () => {
  const { rig, undo } = await made(many(4));
  const id = await undo.begin("archived", { sender });
  const label = rig.box.label;
  let singles = 0;
  rig.box.label = async (account, ids, change, stop) => {
    if (ids.length > 1) throw new RigProblem(404, false);
    singles += 1;
    if (singles === 3) throw new RigProblem(429);
    return label(account, ids, change, stop);
  };
  await assert.rejects(undo.archive(id, "a", ["m0", "m1", "m2", "m3"], signal));
  rig.box.label = label;
  assert.equal((await undo.list())[0].count, 2);
  assert.deepEqual(await undo.run(id, signal), { count: 2 });
  assert.ok(["m0", "m1"].every((one) => rig.labels(`a-${one}`).includes("INBOX")));
});

test("senders given new fingerprints keep their undos", async () => {
  const { undo, again } = await made(many(2));
  const id = await undo.begin("stopped", { sender });
  await undo.renamed(new Map([[sender, "00000000000000bb"]]));
  assert.equal(await undo.latest("stopped", "00000000000000bb"), id);
  assert.equal(await again().latest("stopped", "00000000000000bb"), id);
});
