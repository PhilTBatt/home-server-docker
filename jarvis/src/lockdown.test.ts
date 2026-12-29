import assert from "node:assert/strict";
import { test } from "node:test";
import { actionsEnv, hubReadTools, hubServerFor } from "./hub-tools.js";
import type { EarsAnswer, EarsCall } from "./ears-client.js";
import { noNumbers, type Helped } from "./look-up.js";
import { alreadyLockedSay, earsMuter, lockAskSay, lockDown, lockdownLine, lockdownOffNote, lockdownWordIn, lockedHelper, lockedLookUpWhy, lockedSay, lockedUnsavedSay, lockFailedSay, lockYesIn, lockYesNeeded, onLockdownWord, undoSay, watchLockdown, withLockdownLine, type LockdownAsk } from "./lockdown.js";

const signal = new AbortController().signal;

test("lockdown and lock it down are caught on their own or as the last sentence, with Jarvis's name and fillers; undo words are caught to be refused", () => {
  for (const said of ["Lockdown.", "Jarvis, lockdown", "Hey Jarvis, lock down now.", "Lock it down, please", "LOCKDOWN!", "Wait. Lockdown.", "Lock the hub down."]) assert.equal(lockdownWordIn(said), "lock", said);
  for (const said of ["Undo the lockdown.", "Jarvis, unlock the hub", "End lockdown please", "Lift the lockdown"]) assert.equal(lockdownWordIn(said), "undo", said);
  for (const said of ["Is the hub locked down?", "Lockdown?", "What does lockdown do", "Tell me about the lockdown", "Lockdown and play music", "Lockdown. What's the time?", "the lockdown in 2020"]) assert.equal(lockdownWordIn(said), null, said);
});

function standIn(answer: (path: string, init: RequestInit) => { status: number; fields: Record<string, unknown> } | Error) {
  const asked: string[] = [];
  const ask: LockdownAsk = async (path, init) => {
    asked.push(`${init.method ?? "GET"} ${path}${init.body === undefined ? "" : ` ${String(init.body)}`}`);
    const reply = answer(path, init);
    if (reply instanceof Error) throw reply;
    return reply;
  };
  return { ask, asked };
}

test("the code word posts by voice to the hub, says it's locked, and never asks the hub to undo", async () => {
  let changed = true;
  const hub = standIn(() => ({ status: 200, fields: { changed, saved: true, locked: true } }));
  assert.deepEqual(await lockDown(hub.ask, signal), { say: lockedSay });
  changed = false;
  assert.deepEqual(await lockDown(hub.ask, signal), { say: alreadyLockedSay });
  assert.deepEqual(hub.asked, ['POST /lockdown {"by":"voice"}', 'POST /lockdown {"by":"voice"}']);
  assert.deepEqual(await onLockdownWord(hub.ask)("undo", signal), { say: undoSay });
  assert.equal(hub.asked.length, 2, "undo never reaches the hub");
});

test("off at the hub, refused, unreachable or without hub tools, it says it couldn't and to use the phone", async () => {
  assert.deepEqual(await lockDown(standIn(() => ({ status: 404, fields: { error: "Lockdown is switched off" } })).ask, signal), { say: lockFailedSay, note: lockdownOffNote });
  assert.equal((await lockDown(standIn(() => ({ status: 500, fields: { error: "broke" } })).ask, signal)).say, lockFailedSay);
  assert.equal((await lockDown(standIn(() => new Error("no route")).ask, signal)).note, "couldn't reach the hub: no route");
  assert.equal((await lockDown(null, signal)).say, lockFailedSay);
  assert.match(lockFailedSay, /phone/);
});

test("the watch reads the hub, mutes ears while locked, keeps the last answer when the hub can't be asked, and counts unknown as shut", async () => {
  const stop = new AbortController();
  let locked: boolean | Error = false;
  const mutes: string[] = [];
  const notes: string[] = [];
  let tick: () => void = () => {};
  const hub = standIn(() => (locked instanceof Error ? locked : { status: 200, fields: { locked } }));
  const watch = watchLockdown({ ask: hub.ask, signal: stop.signal, mute: async () => void mutes.push("mute"), note: (line) => void notes.push(line), wait: () => new Promise((resolve) => (tick = () => resolve())) });
  assert.equal(watch.shut(), true, "not read yet: look-ups stay shut");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([watch.locked(), watch.shut(), watch.line()], [false, false, null]);
  locked = true;
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([watch.locked(), watch.shut(), watch.line()], [true, true, lockdownLine]);
  assert.deepEqual(mutes, ["mute"]);
  locked = new Error("down");
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(watch.locked(), true, "kept");
  assert.deepEqual(mutes, ["mute", "mute"], "still muted while the hub can't be asked");
  locked = false;
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(watch.shut(), false);
  assert.equal(mutes.length, 2, "open again, ears is left as it is: only Phil unmutes it");
  watch.saw(true);
  assert.equal(watch.shut(), true, "the code word shuts at once");
  assert.ok(notes.some((line) => line.includes("couldn't ask the hub")));
  watch.close();
  stop.abort();
  tick();
});

test("lockdown off at the hub (404) leaves look-ups open with nothing said, and he knows it's off; on again, he knows that too", async () => {
  const stop = new AbortController();
  const notes: string[] = [];
  let tick: () => void = () => {};
  let reply: { status: number; fields: Record<string, unknown> } | Error = { status: 404, fields: {} };
  const watch = watchLockdown({ ask: standIn(() => reply).ask, signal: stop.signal, note: (line) => void notes.push(line), wait: () => new Promise((resolve) => (tick = () => resolve())) });
  await new Promise((resolve) => setImmediate(resolve));
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([watch.shut(), watch.off()], [false, true]);
  reply = new TypeError("fetch failed");
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([watch.shut(), watch.off(), notes], [false, true, []], "nor is the hub starting again said while it's off");
  reply = { status: 500, fields: {} };
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(notes.length, 1, "but a hub that answers and can't say is");
  reply = { status: 200, fields: { locked: false } };
  tick();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual([watch.shut(), watch.off()], [false, false]);
  stop.abort();
  tick();
});

test("a locked helper refuses every look-up without asking the web, and an open one passes through", async () => {
  let shut = true;
  const asked: string[] = [];
  const answered: Helped = { answer: "Yes.", error: null, numbers: noNumbers, found: [], opened: [], refused: [] };
  const helper = lockedHelper(async (question) => (asked.push(question), answered), () => shut);
  assert.equal((await helper("weather?", signal)).error, lockedLookUpWhy);
  assert.deepEqual(asked, []);
  shut = false;
  assert.equal(await helper("weather?", signal), answered);
  assert.deepEqual(asked, ["weather?"]);
});

test("ears is muted with POST /mute, and a refusal is an error", async () => {
  const calls: string[] = [];
  let status = 200;
  const call: EarsCall = async (method, path) => (calls.push(`${method} ${path}`), { status, error: status === 200 ? null : "nope" } as EarsAnswer);
  await earsMuter(call)();
  status = 401;
  await assert.rejects(earsMuter(call)(), /nope/);
  assert.deepEqual(calls, ["POST /mute", "POST /mute"]);
});

test("the live fact says it's locked, only the phone undoes it and he can't, and joins other lines", async () => {
  for (const words of [/locked down/, /look-ups are off/, /mic is muted/, /Only Phil's phone can undo it/, /you can't/]) assert.match(lockdownLine, words);
  const watch = { shut: () => true, off: () => false, locked: () => true, saw: () => {}, line: () => lockdownLine, close: () => {} };
  assert.equal(await withLockdownLine(() => "first", watch)?.(), `first\n\n${lockdownLine}`);
  assert.equal(await withLockdownLine(undefined, { ...watch, line: () => null })?.(), null);
  const first = () => "x";
  assert.equal(withLockdownLine(first, undefined), first);
});

test("his MCP server is started with MCP_LOCKDOWN=on, so it refuses his hub tools while locked; get_lockdown is one of his read tools", () => {
  assert.deepEqual(actionsEnv({ ...hubServerFor("t"), lockdown: true }), { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on", MCP_LOCKDOWN: "on" });
  assert.deepEqual(actionsEnv(hubServerFor("t")), { MCP_ACTIONS: "off", MCP_HIDE_OFF: "on" });
  assert.ok(hubReadTools.includes("get_lockdown"));
});

test("a yes to the lockdown question is yes, yeah, do it or the code word again, with his name and fillers; anything else isn't", () => {
  for (const said of ["Yes.", "Yeah", "Jarvis, yes please.", "Do it!", "Yes, lock it down.", "Go ahead", "Lockdown."]) assert.equal(lockYesIn(said), true, said);
  for (const said of ["No.", "Wait", "Cancel", "Yes?", "Not yet", "What's the time?", "Yes and play music", "Undo the lockdown"]) assert.equal(lockYesIn(said), false, said);
  assert.equal(lockAskSay, "Lock everything down?");
});

test("whether he asks first is read fresh from GET /lockdown each time: yes only when the hub says confirm and isn't locked, no when it's off, and yes when the hub can't say", async () => {
  const hub = standIn(() => ({ status: 200, fields: { locked: false, confirm: true } }));
  assert.equal(await lockYesNeeded(hub.ask)(signal), true);
  assert.equal(await lockYesNeeded(hub.ask)(signal), true);
  assert.deepEqual(hub.asked, ["GET /lockdown", "GET /lockdown"], "never an old answer, so an undo on the phone a moment ago can't skip the question");
  assert.equal(await lockYesNeeded(standIn(() => ({ status: 200, fields: { locked: false } })).ask)(signal), false);
  assert.equal(await lockYesNeeded(standIn(() => ({ status: 200, fields: { locked: true, confirm: true } })).ask)(signal), false, "already locked: no question, it says so");
  assert.equal(await lockYesNeeded(standIn(() => ({ status: 404, fields: {} })).ask)(signal), false);
  assert.equal(await lockYesNeeded(standIn(() => new Error("down")).ask)(signal), true);
  assert.equal(await lockYesNeeded(standIn(() => ({ status: 500, fields: {} })).ask)(signal), true);
  assert.equal(await lockYesNeeded(standIn(() => ({ status: 200, fields: { confirm: true } })).ask)(signal), true);
});

test("a lockdown the hub couldn't save is said as one a restart would undo, new or already on, and never as one only the phone can", async () => {
  for (const changed of [true, false]) {
    const reply = await lockDown(standIn(() => ({ status: 200, fields: { changed, saved: false, locked: true } })).ask, signal);
    assert.deepEqual(reply, { say: lockedUnsavedSay, note: "the hub couldn't save it, so a restart of the API would undo it" });
  }
  assert.doesNotMatch(lockedUnsavedSay, /only/i);
});
