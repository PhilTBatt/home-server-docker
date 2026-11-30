import assert from "node:assert/strict";
import { test } from "node:test";
import { staleAfterMs } from "./read.js";
import { gibibyte, mebibyte, swapOf, swapStaleMs } from "./swap.js";

const at = Date.parse("2026-11-28T12:00:00Z");
const pb = (when: number) => new Date(when).toISOString().replace("T", " ");
const stats = (inner: Record<string, unknown>, created = at - 40_000) => ({ stats: inner, created: pb(created) });

test("swap is Beszel's [total, used] bytes in whole MB, the same staleness as the temperatures", () => {
  assert.equal(swapStaleMs, staleAfterMs);
  assert.deepEqual(swapOf(stats({ swap: [2 * gibibyte, 512 * mebibyte] }), at), { totalMB: 2048, usedMB: 512 });
  assert.deepEqual(swapOf(stats({ swap: [3 * gibibyte, 3 * gibibyte] }), at), { totalMB: 3072, usedMB: 3072 });
  assert.deepEqual(swapOf(stats({ swap: [1000 * mebibyte + 300_000, 0] }), at), { totalMB: 1000, usedMB: 0 });
});

test("an older agent's GB fields are used when the bytes are missing, and no swap fields at all means no swap, as Beszel leaves zeros out", () => {
  assert.deepEqual(swapOf(stats({ s: 4, su: 1.5 }), at), { totalMB: 4096, usedMB: 1536 });
  assert.deepEqual(swapOf(stats({ cpu: 3 }), at), { totalMB: 0, usedMB: 0 });
  assert.deepEqual(swapOf(stats({ s: 2 }), at), { totalMB: 2048, usedMB: 0 });
});

test("stale, future, odd or impossible stats give no swap rather than a guess", () => {
  assert.equal(swapOf(stats({ swap: [gibibyte, 0] }, at - swapStaleMs - 1), at), null);
  assert.equal(swapOf(stats({ swap: [gibibyte, 0] }, at + swapStaleMs + 1), at), null);
  for (const inner of [{ swap: "lots" }, { swap: [1, 2, 3] }, { swap: [gibibyte] }, { swap: [-1, 0] }, { swap: [gibibyte, 2 * gibibyte] }, { swap: [Number.NaN, 0] }, { swap: [2 ** 60, 0] }, { swap: null }, { s: -1 }, { s: 2, su: 3 }, { s: "4" }, { su: Infinity }]) {
    assert.equal(swapOf(stats(inner), at), null, JSON.stringify(inner));
  }
  for (const odd of [null, undefined, 3, "x", [], { stats: [] }, { stats: { swap: [1, 0] } }, { stats: { swap: [1, 0] }, created: "yesterday" }, { stats: { swap: [1, 0] }, created: "x".repeat(41) }]) assert.equal(swapOf(odd, at), null);
});
