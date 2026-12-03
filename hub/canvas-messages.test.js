// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPageMessage, checkShape, newRateState, shouldClose, takeTurn } from "./canvas-messages.js";

const frame = {};
/** @param {unknown} data @param {Record<string, unknown>} [extra] */
const send = (data, extra = {}) => /** @type {{ source: unknown, origin: string, data: unknown, ports?: ArrayLike<unknown> }} */ ({ source: frame, origin: "null", data, ...extra });

test("good messages pass", () => {
  const state = newRateState();
  for (const value of [undefined, "B", "2.0 V", "fast: 50%", 3, 0, true, false, "a".repeat(16)]) {
    const data = value === undefined ? { hub: "page", v: 1, type: "answered" } : { hub: "page", v: 1, type: "answered", value };
    assert.equal(checkPageMessage(send(data), frame, ["answered"], state, 0).ok, true, String(value));
  }
});

test("bad messages are dropped", () => {
  const cases = [
    null,
    "text",
    [1],
    { hub: "page", v: 1 },
    { hub: "card", v: 1, type: "done" },
    { hub: "page", v: 2, type: "done" },
    { hub: "page", v: 1, type: "unlock" },
    { hub: "page", v: 1, type: "next" },
    { hub: "page", v: 1, type: "done", value: "a".repeat(17) },
    { hub: "page", v: 1, type: "done", value: "<b>x</b>" },
    { hub: "page", v: 1, type: "done", value: "say \"hi\"" },
    { hub: "page", v: 1, type: "done", value: "line\nbreak" },
    { hub: "page", v: 1, type: "done", value: "abc\u2028" },
    { hub: "page", v: 1, type: "done", value: NaN },
    { hub: "page", v: 1, type: "done", value: Infinity },
    { hub: "page", v: 1, type: "done", value: { a: 1 } },
    { hub: "page", v: 1, type: "done", value: [1] },
    { hub: "page", v: 1, type: "done", extra: 1 },
    Object.assign(Object.create(null), { hub: "page", v: 1, type: "done" }),
    new Map(),
  ];
  for (const data of cases) assert.equal(checkShape(data, ["done", "answered"]).ok, false, JSON.stringify(data));
});

test("messages from elsewhere are dropped", () => {
  const state = newRateState();
  const data = { hub: "page", v: 1, type: "done" };
  assert.equal(checkPageMessage(send(data, { source: {} }), frame, ["done"], state, 0).ok, false);
  assert.equal(checkPageMessage(send(data, { origin: "https://hub.home" }), frame, ["done"], state, 0).ok, false);
  assert.equal(checkPageMessage(send(data), null, ["done"], state, 0).ok, false);
  assert.equal(checkPageMessage(send(data, { ports: [{}] }), frame, ["done"], state, 0).ok, false);
});

test("the rate limit holds and recovers", () => {
  const state = newRateState();
  for (let i = 0; i < 10; i += 1) assert.equal(takeTurn(state, i), true);
  assert.equal(takeTurn(state, 11), false);
  assert.equal(state.dropped, 1);
  assert.equal(takeTurn(state, 10000), true);
});

test("the wall closes a page after too many bad messages", () => {
  const state = newRateState();
  for (let i = 0; i < 20; i += 1) checkPageMessage(send({ hub: "page", v: 1, type: "unlock" }), frame, ["done"], state, i);
  assert.equal(shouldClose(state), true);
});
