import assert from "node:assert/strict";
import { test } from "node:test";
import { busyStates, byHandLines, coolForMs, createPowerRule, freshMs, giveUpMs, offByHand, type RuleFacts } from "./power-rule.js";
import type { PrintState } from "./state.js";

const start = Date.parse("2026-12-30T10:00:00.000Z");
const minute = 60_000;
const ticked = { auto: true, keepOnce: false };

function cooled(at: number, more: Partial<RuleFacts> = {}): RuleFacts {
  return { live: true, sending: false, state: "finished", nozzle: { now: 31, target: 0 }, bed: { now: 29, target: 0 }, updating: false, reportAt: at, plugOn: true, auto: true, ...more };
}

function armed(below = 45) {
  const rule = createPowerRule({ coolBelow: below });
  assert.equal(rule.ended("finished", true, start, ticked), "armed");
  return rule;
}

function runs(rule: ReturnType<typeof createPowerRule>, from: number, forMs: number, facts: (at: number) => RuleFacts): { cutAt: number | null } {
  for (let at = from; at <= from + forMs; at += 1000) if (rule.tick(at, facts(at)) === "cut") return { cutAt: at };
  return { cutAt: null };
}

test("the power is cut only once a finished print has stayed under the safe temperature for a few minutes", () => {
  const rule = armed();
  assert.equal(rule.tick(start, cooled(start, { nozzle: { now: 180, target: 0 } })), "wait");
  assert.deepEqual([rule.view().armed, rule.view().why], [true, "hot"]);
  assert.equal(rule.tick(start + minute, cooled(start + minute, { nozzle: { now: 45, target: 0 } })), "wait", "exactly the limit is not under it");
  assert.equal(rule.view().why, "hot");
  assert.equal(rule.tick(start + 2 * minute, cooled(start + 2 * minute, { bed: { now: 46, target: 0 } })), "wait", "the bed counts as much as the nozzle");
  const cool = start + 3 * minute;
  assert.equal(rule.tick(cool, cooled(cool)), "wait");
  assert.deepEqual([rule.view().why, rule.view().coolAt], ["cooling", cool + coolForMs]);
  assert.equal(rule.tick(cool + coolForMs - 1, cooled(cool + coolForMs - 1)), "wait");
  assert.equal(rule.tick(cool + coolForMs, cooled(cool + coolForMs)), "cut");
  rule.done();
  assert.deepEqual([rule.view().armed, rule.view().dropped], [false, "cut"]);
  assert.equal(rule.tick(cool + coolForMs + 1000, cooled(cool + coolForMs + 1000)), "wait", "one cut, never a second");
});

test("warming back up starts the wait again, so a few cool minutes must be unbroken", () => {
  const rule = armed();
  assert.equal(rule.tick(start, cooled(start)), "wait");
  assert.equal(rule.tick(start + 2 * minute, cooled(start + 2 * minute, { nozzle: { now: 60, target: 0 } })), "wait");
  assert.equal(rule.tick(start + 3 * minute, cooled(start + 3 * minute)), "wait");
  assert.equal(rule.tick(start + 3 * minute + coolForMs - 1000, cooled(start + 3 * minute + coolForMs - 1000)), "wait");
  assert.equal(rule.tick(start + 3 * minute + coolForMs, cooled(start + 3 * minute + coolForMs)), "cut");
});

test("it never cuts in the middle of a print, whatever else is true, and a new print disarms it for good", () => {
  for (const state of busyStates) {
    const rule = armed();
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, { state })).cutAt, null, state);
    assert.deepEqual([rule.view().armed, rule.view().dropped], [false, "busy"], state);
    assert.equal(runs(rule, start + 21 * minute, 20 * minute, (at) => cooled(at)).cutAt, null, `${state}: cooling afterwards cuts nothing without a new finished print`);
  }
  const rule = armed();
  rule.started();
  assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at)).cutAt, null, "a print that started since disarms it");
  const never = createPowerRule({ coolBelow: 45 });
  assert.equal(runs(never, start, 20 * minute, (at) => cooled(at)).cutAt, null, "nothing finished, nothing cut");
});

test("it never cuts while a heater's target is above zero or can't be read", () => {
  for (const facts of [{ nozzle: { now: 30, target: 220 } }, { bed: { now: 30, target: 60 } }, { nozzle: { now: 30, target: 1 } }, { nozzle: { now: 30, target: null } }, { bed: null }, { nozzle: null }] as Partial<RuleFacts>[]) {
    const rule = armed();
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, facts)).cutAt, null, JSON.stringify(facts));
    assert.deepEqual([rule.view().armed, rule.view().why], [true, "heater"], JSON.stringify(facts));
  }
  const unread = armed();
  assert.equal(runs(unread, start, 20 * minute, (at) => cooled(at, { nozzle: { now: null, target: 0 } })).cutAt, null);
  assert.equal(unread.view().why, "hot", "a temperature that isn't known is not a cool one");
});

test("it never cuts when it can't see the printer: no live link, no state, an unknown state or a stale report", () => {
  for (const [facts, why] of [[{ live: false }, "unseen"], [{ state: null }, "unseen"], [{ state: "unknown" }, "state"], [{ state: "failed" }, "state"]] as [Partial<RuleFacts>, string][]) {
    const rule = armed();
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, facts)).cutAt, null, JSON.stringify(facts));
    assert.deepEqual([rule.view().armed, rule.view().why], [true, why], JSON.stringify(facts));
  }
  const stale = armed();
  assert.equal(runs(stale, start + freshMs + 1000, 20 * minute, () => cooled(start)).cutAt, null);
  assert.equal(stale.view().why, "stale");
  const none = armed();
  assert.equal(runs(none, start, 20 * minute, (at) => cooled(at, { reportAt: null })).cutAt, null);
  const back = armed();
  assert.equal(runs(back, start, 5 * minute, (at) => cooled(at, { live: false })).cutAt, null);
  assert.equal(runs(back, start + 5 * minute + 1000, coolForMs - 2000, (at) => cooled(at)).cutAt, null, "the cool minutes are counted afresh once it's seen again");
  assert.notEqual(runs(back, start + 5 * minute + coolForMs - 1000, 5000, (at) => cooled(at)).cutAt, null);
});

test("it never cuts while the printer is updating itself, or hasn't said whether it is, and off by hand is refused during an update", () => {
  for (const updating of [true, null]) {
    const rule = armed();
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, { updating })).cutAt, null, String(updating));
    assert.deepEqual([rule.view().armed, rule.view().why], [true, "updating"]);
  }
  const during = armed();
  assert.equal(runs(during, start, coolForMs - 1000, (at) => cooled(at)).cutAt, null);
  assert.equal(during.tick(start + coolForMs, cooled(start + coolForMs, { updating: true })), "wait", "an update that starts in the last second still stops it");
  assert.equal(runs(during, start + coolForMs + 1000, coolForMs - 2000, (at) => cooled(at)).cutAt, null, "and the cool minutes are counted afresh after it");
  for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(offByHand(cooled(start, { updating: true }), 45, confirm), { ok: false, why: "printing", line: byHandLines.updating });
  assert.deepEqual(offByHand(cooled(start, { updating: null }), 45, null), { ok: false, why: "confirm", confirm: "unseen", line: byHandLines.unseen });
});

test("while the hub is sending the next print nothing cuts the power, a send that fails leaves the turn-off waiting, and off by hand is refused whatever else is known", () => {
  const rule = armed();
  assert.equal(runs(rule, start, coolForMs - 1000, (at) => cooled(at)).cutAt, null);
  assert.equal(rule.tick(start + coolForMs, cooled(start + coolForMs, { sending: true })), "wait");
  assert.deepEqual([rule.view().armed, rule.view().why, rule.view().coolAt], [true, "sending", null]);
  const failed = start + coolForMs + minute;
  assert.equal(runs(rule, failed, coolForMs - 1000, (at) => cooled(at)).cutAt, null, "the cool minutes are counted afresh");
  assert.notEqual(runs(rule, failed + coolForMs - 1000, minute, (at) => cooled(at)).cutAt, null);
  const sent = armed();
  assert.equal(sent.tick(start, cooled(start, { sending: true })), "wait");
  sent.started();
  assert.equal(runs(sent, start + 1000, 20 * minute, (at) => cooled(at)).cutAt, null, "a print that did start takes it away");
  for (const facts of [{}, { live: false }, { state: null }] as Partial<RuleFacts>[]) for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(offByHand(cooled(start, { ...facts, sending: true }), 45, confirm), { ok: false, why: "printing", line: byHandLines.sending });
});

test("a failed print never arms it, nor does a stopped one, one whose end the hub missed, or one it isn't sure of", () => {
  for (const [result, sure, said] of [["failed", true, "failed"], ["stopped", true, "ignored"], ["unknown", true, "ignored"], ["finished", false, "ignored"]] as const) {
    const rule = createPowerRule({ coolBelow: 45 });
    assert.equal(rule.ended(result, sure, start, ticked), said);
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, { state: result === "failed" ? "failed" : "idle" })).cutAt, null, result);
    assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at)).cutAt, null, result);
  }
  const rule = armed();
  assert.equal(rule.ended("failed", true, start + minute, ticked), "failed", "a failure after a finished print disarms the earlier one");
  assert.equal(runs(rule, start + minute, 20 * minute, (at) => cooled(at)).cutAt, null);
});

test("unticked, or told to leave it on this time, it cuts nothing", () => {
  const unticked = createPowerRule({ coolBelow: 45 });
  assert.equal(unticked.ended("finished", true, start, { auto: false, keepOnce: false }), "unticked");
  assert.equal(runs(unticked, start, 20 * minute, (at) => cooled(at)).cutAt, null);
  const once = createPowerRule({ coolBelow: 45 });
  assert.equal(once.ended("finished", true, start, { auto: true, keepOnce: true }), "kept");
  assert.equal(runs(once, start, 20 * minute, (at) => cooled(at)).cutAt, null);
  const later = armed();
  assert.equal(later.tick(start, cooled(start)), "wait");
  later.keep();
  assert.equal(later.view().dropped, "kept");
  assert.equal(runs(later, start, 20 * minute, (at) => cooled(at)).cutAt, null, "asked while it was cooling");
  const off = armed();
  assert.equal(off.tick(start, cooled(start)), "wait");
  assert.equal(runs(off, start + 1000, 20 * minute, (at) => cooled(at, { auto: false })).cutAt, null, "unticked while it was cooling");
  assert.equal(runs(off, start + 21 * minute, 20 * minute, (at) => cooled(at)).cutAt, null, "and ticking it again doesn't bring that print back");
});

test("a plug that's already off, or can't be read, is left alone, and it gives up after a few hours", () => {
  const already = armed();
  assert.equal(runs(already, start, 20 * minute, (at) => cooled(at, { plugOn: false })).cutAt, null);
  assert.equal(already.view().dropped, "off");
  const unread = armed();
  assert.equal(runs(unread, start, 20 * minute, (at) => cooled(at, { plugOn: null })).cutAt, null);
  assert.deepEqual([unread.view().armed, unread.view().why], [true, "plug"]);
  const slow = armed();
  assert.equal(slow.tick(start + giveUpMs, cooled(start + giveUpMs, { live: false })), "wait");
  assert.equal(slow.view().armed, true);
  assert.equal(slow.tick(start + giveUpMs + 1000, cooled(start + giveUpMs + 1000)), "wait");
  assert.deepEqual([slow.view().armed, slow.view().dropped], [false, "gave up"]);
  const back = armed();
  assert.equal(back.tick(start - minute, cooled(start - minute)), "wait");
  assert.equal(back.view().dropped, "gave up", "a clock that went backwards cuts nothing");
});

test("the safe temperature is the one it was given", () => {
  const rule = armed(35);
  assert.equal(runs(rule, start, 20 * minute, (at) => cooled(at, { nozzle: { now: 40, target: 0 } })).cutAt, null);
  assert.notEqual(runs(rule, start + 21 * minute, 20 * minute, (at) => cooled(at, { nozzle: { now: 34.9, target: 0 }, bed: { now: 30, target: 0 } })).cutAt, null);
});

test("off by hand is refused in the middle of a print, asks first when it's hot or out of sight, and is otherwise allowed", () => {
  for (const state of busyStates) for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(offByHand(cooled(start, { state }), 45, confirm), { ok: false, why: "printing", line: byHandLines.printing }, state);
  for (const state of ["idle", "finished", "failed"] as PrintState[]) assert.deepEqual(offByHand(cooled(start, { state }), 45, null), { ok: true }, state);
  for (const facts of [{ nozzle: { now: 200, target: 0 } }, { bed: { now: 45, target: 0 } }, { nozzle: { now: 30, target: 220 } }, { bed: { now: null, target: 0 } }] as Partial<RuleFacts>[]) {
    assert.deepEqual(offByHand(cooled(start, facts), 45, null), { ok: false, why: "confirm", confirm: "hot", line: byHandLines.hot(45) }, JSON.stringify(facts));
    assert.deepEqual(offByHand(cooled(start, facts), 45, "unseen"), { ok: false, why: "confirm", confirm: "hot", line: byHandLines.hot(45) }, "the wrong yes is no yes");
    assert.deepEqual(offByHand(cooled(start, facts), 45, "hot"), { ok: true });
  }
  for (const facts of [{ live: false }, { state: null }, { state: "unknown" }, { live: false, state: "printing" }] as Partial<RuleFacts>[]) {
    assert.deepEqual(offByHand(cooled(start, facts), 45, null), { ok: false, why: "confirm", confirm: "unseen", line: byHandLines.unseen }, JSON.stringify(facts));
    assert.deepEqual(offByHand(cooled(start, facts), 45, "hot"), { ok: false, why: "confirm", confirm: "unseen", line: byHandLines.unseen });
    assert.deepEqual(offByHand(cooled(start, facts), 45, "unseen"), { ok: true });
  }
});
