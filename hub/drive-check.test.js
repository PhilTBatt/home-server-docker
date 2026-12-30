// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { findingsOf, isNewReport, isStill, thresholds, turnsAlone } from "./drive-check.js";
import { lookOf } from "./drive-rig.js";

/** @typedef {import("./drive-check.js").Seen} Seen */
const names = ["left", "right"];
let at = 0;
/** @param {number[]} wheels @param {number | null} battery @param {(boolean | null)[] | null} [felt] @param {number} [gapMs] @returns {Seen} */
const seen = (wheels, battery, felt = wheels.map(() => true), gapMs = 100) => ({ at: (at += gapMs), look: { ...lookOf({ wheels, battery }), live: felt === null ? null : { told: wheels.map((one) => 1500 + Math.round(one * 500)), felt } } });
/** @param {(number | null)[]} volts */
const rest = (...volts) => [volts[0], ...volts].map((one) => seen([0, 0], one));
/** @param {number} wheel @param {(number | null)[]} volts @param {boolean | null} [felt] */
const turning = (wheel, volts, felt = true) => volts.map((one) => seen([0, 0].map((_, index) => (index === wheel ? 0.25 : 0)), one, [0, 0].map((_, index) => (index === wheel ? felt : true))));
/** @param {number} wheel @param {(number | null)[]} volts @param {boolean | null} [felt] */
const turn = (wheel, volts, felt = true) => [seen([0, 0], 5.9), ...turning(wheel, volts, felt)];
const good = [turn(0, [5.4, 5.7, 5.7]), turn(1, [5.5, 5.7, 5.7])];
/** @param {Partial<Parameters<typeof findingsOf>[0]>} [more] */
const found = (more = {}) => findingsOf({ names, rest: rest(5.9, 5.9, 5.9), wheels: good, done: true, ...more });

test("a good robot: the pack's volts, each signal there, and how far each wheel pulled it down", () => {
  assert.deepEqual(found(), {
    head: "Finished. This is what it saw",
    parts: [
      { title: "Battery pack", is: "good", says: ["5.9 V at rest, and steady"] },
      { title: "Left wheel", is: "good", says: ["The signal's there on GP0", "Dipped 0.5 V while it was told to turn, from 5.9 to 5.4 V"] },
      { title: "Right wheel", is: "good", says: ["The signal's there on GP1", "Dipped 0.4 V while it was told to turn, from 5.9 to 5.5 V"] },
    ],
  });
});

test("no dip blames nothing by itself, since a strong pack hardly dips, and says which wires to look at if it didn't turn", () => {
  const both = found({ rest: rest(5.2, 5.2, 5.2), wheels: [turn(0, [5.1, 5.2, 5.2]), turn(1, [5.1, 5.2, 5.2])] }).parts;
  for (const { is, says } of both.slice(1)) assert.deepEqual([is, says[1]], ["unsure", "No dip: 5.2 V still, 5.1 V while told to turn. If it turned, that's fine: strong batteries hardly dip. If it didn't, check its red, brown and orange wires"]);
  assert.match(found({ wheels: [turn(0, [3.9, 5.7, 5.7])] }).parts[1].says[1], /^Dipped 2\.0 V .* it looks like tired batteries or a loose pack wire$/);
});

test("no dip says more only when another wheel clearly dipped in the same run, and still only if it didn't turn", () => {
  const { is, says } = found({ wheels: [good[0], turn(1, [5.9, 5.8, 5.9])] }).parts[2];
  assert.deepEqual([is, says[1]], ["odd", "No dip: 5.9 V still, 5.8 V while told to turn, though another wheel did dip. If this one didn't turn, it looks like its red, brown or orange wire isn't joined"]);
  for (const other of [turn(0, [5.7, 5.8, 5.8]), turn(0, [3.9, 5.7, 5.7])]) assert.equal(found({ wheels: [other, turn(1, [5.9, 5.8, 5.9])] }).parts[2].is, "unsure", "a small dip, or a loose pack's, isn't enough to go by");
});

test("a report missed just as it was told to turn could have held the dip, so only a still one straight before counts as no dip", () => {
  const late = turn(0, [5.9, 5.9, 5.9]);
  for (const one of late.slice(1)) one.at += thresholds.justBeforeMs - 90;
  assert.match(found({ wheels: [late] }).parts[1].says[1], /but a report was missed, so it could have dipped$/);
  assert.match(found({ wheels: [turn(0, [5.9, 5.9, 5.9])] }).parts[1].says[1], /strong batteries hardly dip/);
  const both = [seen([0, 0], 5.9), seen([0.2, 0.2], 5.9), ...turning(0, [5.9, 5.9, 5.9])];
  assert.match(found({ wheels: [both] }).parts[1].says[1], /could have dipped$/);
});

test("a wheel told to turn before the robot ever said it was still gets no opinion on power: the dip could be the last wheel's", () => {
  const { is, says } = found({ wheels: [good[0], [...turning(0, [5.4]), ...turning(1, [5.4, 5.7, 5.7])]] }).parts[2];
  assert.deepEqual([is, says], ["unsure", ["The signal's there on GP1", "Can't tell about its power, because the robot never said it was still first"]]);
});

test("the first look at rest may hold the end of an earlier turn, so it isn't counted, nor is the first still one after turning", () => {
  const [first, ...others] = rest(5.9, 5.9, 5.9);
  assert.equal(found({ rest: [{ ...first, look: { ...first.look, battery: 5.1 } }, ...others] }).parts[0].is, "good");
  assert.equal(found({ rest: [...turning(0, [5.2]), seen([0, 0], 5.1), ...others] }).parts[0].is, "good");
});

test("the pretend robot has no wires, so it's said and none are blamed", () => {
  const all = found({ pretend: true, rest: rest(5.6, 5.6, 5.6), wheels: [turn(0, [5.6, 5.6, 5.6]), turn(1, [5.6, 5.6, 5.6])] });
  assert.match(all.head, /pretend robot, so none of it's about real wires$/);
  assert.deepEqual(all.parts[1].says.slice(1), ["No dip: 5.6 V still, 5.6 V while told to turn"]);
});

test("a pin that's told to pulse and doesn't is said, one that comes and goes is counted, and one that couldn't be looked at isn't guessed", () => {
  const dead = found({ wheels: [turn(0, [5.9, 5.9, 5.9], false)] }).parts[1];
  assert.equal(dead.is, "odd");
  assert.match(dead.says[0], /^GP0 isn't moving, though it's being told to\. It looks like/);
  assert.equal(dead.says[1], "Can't tell about its power without a steady signal", "its other wires aren't blamed too");
  const some = [...turn(0, [5.4, 5.6], true), ...turn(0, [5.6, 5.6], false)];
  assert.match(found({ wheels: [some] }).parts[1].says[0], /comes and goes: there in 2 of 4 reports$/);
  assert.equal(found({ wheels: [some] }).parts[1].says[1], "Can't tell about its power without a steady signal", "a dip isn't put down to it either");
  assert.equal(found({ wheels: [turn(0, [5.4, 5.6, 5.6], null)] }).parts[1].says[0], "Couldn't look at the signal on GP0");
});

test("a robot whose program is older than the check is told apart from one with no battery wire", () => {
  const quiet = (/** @type {Seen[]} */ all) => all.map((one) => ({ ...one, look: { ...one.look, live: null } }));
  const all = found({ rest: quiet(rest(null, null, null)), wheels: [quiet(turn(0, [null, null, null])), quiet(turn(1, [null, null, null]))] });
  assert.match(all.parts[0].says[0], /program looks older than this check, so update the robot from the Gadgets page/);
  assert.deepEqual(all.parts.map((one) => one.is), ["unsure", "unsure", "unsure"]);
  assert.deepEqual(all.parts.slice(1).map((one) => one.says), [["It was told to turn, but the robot didn't say what its signal was doing"], ["It was told to turn, but the robot didn't say what its signal was doing"]]);
});

test("with no battery wire it only checks the signals, says so, and gives no opinion on power", () => {
  const all = found({ rest: rest(null, null, null), wheels: [turn(0, [null, null, null]), turn(1, [null, null, null])] });
  assert.match(all.parts[0].says[0], /^No battery reading\. Its wire isn't fitted, or it's come loose\. This can only check the signals/);
  assert.match(found({ rest: rest(null) }).parts[0].says[0], /^Only 0 readings/, "one report with none isn't enough to say so");
  assert.deepEqual(all.parts.slice(1).map((one) => one.says), [["The signal's there on GP0"], ["The signal's there on GP1"]]);
});

test("a pack that's off, low or jumping about is said, and off or jumping says nothing of a wheel's power", () => {
  const off = found({ rest: rest(0, 0.1, 0), wheels: [turn(0, [0, 0, 0])] });
  assert.equal(off.parts[0].says[0], "0.0 V. It looks switched off, flat or not joined");
  assert.equal(off.parts[1].says[1], "Can't tell about its power with nothing from the pack");
  const loose = found({ rest: rest(5.9, 3.1, 5.8) });
  assert.equal(loose.parts[0].says[0], "Jumped between 3.1 and 5.9 V with nothing turning. It looks like a loose ground or pack wire");
  assert.match(loose.parts[1].says[1], /^Can't tell about its power while/);
  assert.match(found({ rest: rest(4.1, 4.1, 4.1) }).parts[0].says[0], /^4\.1 V at rest\. That looks low/);
});

test("stopped early says how far it got, and nothing about a wheel it never reached or hardly heard about", () => {
  assert.equal(found({ rest: rest(5.9), wheels: [], done: false }).head, "Stopped early, before any wheel turned");
  const all = found({ wheels: [turn(0, [5.9, 5.9])], done: false });
  assert.equal(all.head, "Stopped early. It got as far as the left wheel");
  assert.deepEqual(all.parts.slice(1), [
    { title: "Left wheel", is: "unsure", says: ["Only 2 reports while it was told to turn. That's too few to say"] },
    { title: "Right wheel", is: "unsure", says: ["Not reached, so nothing to say"] },
  ]);
  assert.deepEqual(found({ rest: rest(5.9, 5.9) }).parts.map((one) => one.is), ["unsure", "unsure", "unsure"]);
});

test("only what the robot says it was doing counts, not when the look came: one from before the wheel started or with both turning is left out", () => {
  const early = [...rest(5.9, 5.9, 5.9), ...turn(0, [5.9])];
  assert.match(found({ wheels: [early] }).parts[1].says[0], /^Only 1 report while it was told to turn/);
  assert.match(found({ wheels: [rest(5.9, 5.9, 5.9)] }).parts[1].says[0], /^The robot never said it was turning this one/);
  const both = seen([0.2, 0.2], 5).look;
  assert.deepEqual([turnsAlone(both, 0), isStill(both), isStill(seen([0, 0.01], 5).look), isStill(seen([], 5).look), turnsAlone(seen([0.2, 0], 5).look, 2)], [false, false, true, false, false]);
  const silent = seen([0.2, 0], 5).look;
  assert.equal(turnsAlone({ ...silent, live: { told: [0, 1500], felt: [true, true] } }, 0), false, "no pulse was being sent");
  assert.equal(turnsAlone({ ...silent, live: null }, 0), true);
});

test("a gap in the reports could hide a dip, so no dip then blames nothing", () => {
  const gappy = turn(0, [5.9, 5.9, 5.9, 5.9]);
  gappy[3].at += thresholds.holeMs + 100;
  const { is, says } = found({ wheels: [gappy] }).parts[1];
  assert.deepEqual([is, /could have dipped$/.test(says[1])], ["unsure", true]);
});

test("one report seen in two looks counts once, and none counts with the robot gone", () => {
  const robot = /** @type {NonNullable<import("./drive-shared.js").Look["robot"]>} */ (lookOf().robot);
  const one = (/** @type {number} */ when, /** @type {number} */ ageMs, more = {}) => ({ at: when, look: { ...lookOf({ robot: { ...robot, ageMs }, ...more }) } });
  const first = one(1000, 20);
  assert.equal(isNewReport(null, first), true);
  assert.equal(isNewReport(first, one(1100, 125)), false, "the same one, a little older");
  assert.equal(isNewReport(first, one(1100, 10)), true);
  assert.equal(isNewReport(first, one(1200, 60)), true);
  assert.equal(isNewReport(first, one(1050, 70, { wheels: [0.25, 0] })), true);
  assert.equal(isNewReport(null, one(1000, 20, { robot: { ...robot, there: false } })), false);
  assert.equal(isNewReport(null, one(1000, 20, { robot: null })), false);
});
