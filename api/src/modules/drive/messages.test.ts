import assert from "node:assert/strict";
import { test } from "node:test";
import { forHandheld, isJpeg, readAfter, readHand, readMenu, readReady, readReport, readSetup, readStart, readSticks, readView, readWiring } from "./messages.js";
import { buttonsMost, usualSetup } from "./shared.js";

const sticks = { v: 1, boot: "9f3a1c2e", n: 812, kind: "nunchuk", go: true, drive: 0.62, slide: -0.2, spin: 0, buttons: 0 };
const report = { v: 1, boot: "51d00c7a", n: 77, got: 912, pretend: false, wheels: [0.4, 0.4], stopped: null, sweep: [{ a: -30, mm: 412 }, { a: -15, mm: null }], at: { x: 120, y: -40, turn: 85 }, battery: null };
const ready = { v: 1, boot: "77aa01fe", name: "Robot", kind: "phone", after: -1 };

function refuses(read: (value: unknown) => unknown, good: object, changes: Record<string, unknown[]>): void {
  assert.deepEqual(read(good), good);
  for (const [key, values] of Object.entries(changes)) for (const value of values) assert.equal(read({ ...good, [key]: value }), null, `${key}: ${JSON.stringify(value)}`);
  for (const key of Object.keys(good)) assert.equal(read(Object.fromEntries(Object.entries(good).filter(([name]) => name !== key))), null, `without ${key}`);
  for (const value of [{ ...good, more: 1 }, [], [good], null, undefined, "sticks", 7, true]) assert.equal(read(value), null, JSON.stringify(value));
}

test("sticks are read exactly, and anything that isn't is refused whole", () => {
  refuses(readSticks, sticks, { v: [2, "1"], boot: ["9F3A1C2E", "9f3a", "9f3a1c2e0", 9], n: [-1, 1.5, 2 ** 31, "1"], kind: ["wheel", "", 1, "constructor"], go: [1, "true", null], drive: [1.001, -1.001, "0.5", null, Number.NaN, Number.POSITIVE_INFINITY], slide: [2], spin: [-2], buttons: [-1, 0.5, buttonsMost + 1, "1"] });
  assert.notEqual(readSticks({ ...sticks, buttons: buttonsMost }), null, "bits he adds later are taken");
});

test("the Nunchuk's extra buttons are four bits or left out, and nothing else is taken with them", () => {
  const hand = { ...sticks, y: 0.5 };
  assert.deepEqual(readHand(hand), hand);
  for (const extra of [0, 1, 15]) assert.deepEqual(readHand({ ...hand, extra }), { ...hand, extra });
  for (const extra of [-1, 16, 1.5, "1", null, true, [1]]) assert.equal(readHand({ ...hand, extra }), null, JSON.stringify(extra));
  for (const bad of [{ ...hand, extra: 1, more: 1 }, { ...hand, extra: 1, kind: "pad" }]) assert.equal(readHand(bad), null);
  assert.equal(readSticks({ ...sticks, extra: 1 }), null, "only the Nunchuk's own way in");
  assert.deepEqual(readHand({ ...hand, drawing: true }), { ...hand, drawing: true });
  for (const drawing of [false, 1, "true", null]) assert.equal(readHand({ ...hand, drawing }), null, JSON.stringify(drawing));
});

test("a robot's report is read exactly", () => {
  refuses(readReport, report, { v: [0], boot: ["x"], n: [-1], got: [-1, 0.5], pretend: [0], wheels: [[0.4], [0, 0, 0, 0], [0, 2], "00", [0, null]], stopped: ["tired", "off", ""], sweep: [Array.from({ length: 10 }, () => ({ a: 0, mm: 1 })), [{ a: 91, mm: 1 }], [{ a: 0, mm: -1 }], [{ a: 0, mm: 5001 }], [{ a: 0 }], [{ a: 0, mm: 1, x: 1 }], [null], {}], at: [{ x: 0, y: 0 }, { x: 0, y: 0, turn: 361 }, { x: 100_001, y: 0, turn: 0 }, { x: 0, y: "0", turn: 0 }, []], battery: [-1, 21, "5"] });
  for (const more of [{ at: null }, { stopped: "near" }, { battery: 4.8 }, { wheels: [0, 0, 0] }, { sweep: [] }]) assert.deepEqual(readReport({ ...report, ...more }), { ...report, ...more });
});

test("what the motors are told and what their pins do is one entry for each wheel, and a robot that says nothing of it is still read", () => {
  assert.equal("live" in (readReport(report) ?? {}), false);
  for (const live of [null, { told: [0, 3000], felt: [null, null] }, { told: [1727, 1273], felt: [true, false] }]) assert.deepEqual(readReport({ ...report, live }), { ...report, live });
  const three = { wheels: [0, 0, 0], live: { told: [1500, 1500, 1500], felt: [true, true, null] } };
  assert.deepEqual(readReport({ ...report, ...three }), { ...report, ...three });
  for (const live of [{}, [], "on", 1, false, { told: [0, 0] }, { felt: [null, null] }, { told: [0, 0], felt: [null, null], more: 1 }, { told: [0], felt: [null] }, { told: [0, 0, 0], felt: [null, null, null] }, { told: [0, 0], felt: [true] }, { told: [-1, 0], felt: [true, true] }, { told: [3001, 0], felt: [true, true] }, { told: [1500.5, 0], felt: [true, true] }, { told: ["1500", 0], felt: [true, true] }, { told: [null, 0], felt: [true, true] }, { told: [0, 0], felt: [1, true] }, { told: [0, 0], felt: ["true", true] }]) assert.equal(readReport({ ...report, live }), null, JSON.stringify(live));
});

test("a 3DS is sent the look without the two parts it doesn't know, and everything else as it is", () => {
  assert.deepEqual(forHandheld({ n: 4, echoes: [], live: null, wiring: true }), { n: 4, echoes: [] });
  for (const said of [null, "word", { error: "no" }, { on: false }]) assert.equal(forHandheld(said), said);
});

test("a camera's name is trimmed, cleaned of characters that can't be seen, and never empty or long", () => {
  refuses(readReady, ready, { v: [2], boot: [""], name: ["", "  ", "\u200b", "x".repeat(25), 7], kind: ["camera", 1], after: [-2, 0.5, "0"] });
  assert.equal(readReady({ ...ready, name: "  Ro\u202ebot\u200b " })?.name, "Robot");
});

test("the set-up is read exactly", () => {
  refuses(readSetup, usualSetup, { wheels: ["four", 2], top: [0, 10, 30, 120, "60", 60.5], trim: [[0, 0], [0, 0, 101], [0, 0, 0.5], "000"], flip: [[true, false], [1, 0, 0], null] });
});

test("the small ones are read exactly", () => {
  assert.deepEqual([readStart({ robot: "real" }), readStart({ robot: "pretend" }), readStart({ robot: "both" }), readStart({ robot: "real", now: 1 }), readStart(null)], ["real", "pretend", null, null, null]);
  assert.deepEqual([readView({ to: "next" }), readView({ to: "pretend-robot" }), readView({ to: "Shed!" }), readView({ to: "x".repeat(17) }), readView({}), readView("next")], ["next", "pretend-robot", null, null, null, null]);
  assert.deepEqual([readMenu({ open: true }), readMenu({ open: false }), readMenu({ open: 1 }), readMenu({})], [true, false, null, null]);
  assert.deepEqual([readWiring({ on: true }), readWiring({ on: false }), readWiring({ on: 1 }), readWiring({ on: true, more: 1 }), readWiring(null)], [true, false, null, null, null]);
  assert.deepEqual([readAfter(undefined), readAfter("-1"), readAfter("812"), readAfter("-2"), readAfter("1.5"), readAfter(""), readAfter(["1", "2"]), readAfter("99999999999")], [-1, -1, 812, null, null, null, null, null]);
  assert.deepEqual([isJpeg(Buffer.from([0xff, 0xd8, 0xff, 0xe0])), isJpeg(Buffer.from([0xff, 0xd8])), isJpeg(Buffer.from("PNG!")), isJpeg({}), isJpeg("\u00ff\u00d8..")], [true, false, false, false, false]);
});
