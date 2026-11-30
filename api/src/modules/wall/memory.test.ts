import assert from "node:assert/strict";
import { test } from "node:test";
import { beszelRead, box, host } from "../memwatch/fixtures.test.js";
import { memoryUse } from "../memwatch/use.js";
import { memoryPage } from "./memory.js";

const pastedInHub = {"kind":"memory","source":{"state":"ok","why":null},"memoryPct":71.3,"swap":{"totalMB":4096,"usedMB":3500,"pct":85.4},"swapState":"high","top":[{"name":"jellyfin","memoryMB":1240.6,"pct":53.5},{"name":"speech","memoryMB":900,"pct":38.8},{"name":"api","memoryMB":140.4,"pct":6},{"name":"caddy","memoryMB":40,"pct":1.7}],"containers":4,"containersMB":2321,"seenAt":"2026-11-28T11:59:40.000Z"};

const amount = (value: unknown, most: number) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= most;

function fitsHub(page: unknown, where: string): void {
  assert.ok(typeof page === "object" && page !== null, where);
  const one = page as Record<string, unknown>;
  assert.deepEqual(Object.keys(one).sort(), ["containers", "containersMB", "kind", "memoryPct", "seenAt", "source", "swap", "swapState", "top"], where);
  assert.equal(one.kind, "memory");
  const source = one.source as Record<string, unknown>;
  assert.deepEqual(Object.keys(source).sort(), ["state", "why"]);
  assert.ok(["ok", "failed"].includes(source.state as string));
  assert.ok(source.why === null || (typeof source.why === "string" && source.why.length > 0 && source.why.length <= 80), where);
  assert.ok(one.memoryPct === null || amount(one.memoryPct, 100), where);
  assert.ok(["ok", "high", "none", "unknown"].includes(one.swapState as string), where);
  if (one.swap !== null) {
    const swap = one.swap as Record<string, unknown>;
    assert.deepEqual(Object.keys(swap).sort(), ["pct", "totalMB", "usedMB"]);
    assert.ok(amount(swap.totalMB, 2 ** 30) && (swap.totalMB as number) > 0 && amount(swap.usedMB, swap.totalMB as number) && amount(swap.pct, 100), where);
  }
  assert.equal(one.swap === null, one.swapState === "none" || one.swapState === "unknown", where);
  assert.ok(Array.isArray(one.top) && one.top.length <= 8, where);
  for (const user of one.top as Record<string, unknown>[]) {
    assert.deepEqual(Object.keys(user).sort(), ["memoryMB", "name", "pct"]);
    assert.ok(typeof user.name === "string" && /^[A-Za-z0-9][A-Za-z0-9_.\u2026-]{0,39}$/.test(user.name), where);
    assert.ok(amount(user.memoryMB, 2 ** 30) && amount(user.pct, 100), where);
  }
  assert.ok(Number.isInteger(one.containers) && (one.containers as number) >= (one.top as unknown[]).length && (one.containers as number) <= 1000, where);
  assert.ok(amount(one.containersMB, 2 ** 30), where);
  assert.ok(one.seenAt === null || (typeof one.seenAt === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(one.seenAt)), where);
}

test("the memory page the hub pasted in hub/wall-memory.test.js is memoryPage()'s real output", () => {
  assert.deepEqual(memoryPage(memoryUse(beszelRead({ host: host({ swap: { totalMB: 4096, usedMB: 3500 } }) }))), pastedInHub);
});

test("every memory page has exactly the keys and types the wall takes", () => {
  const long = "a".repeat(100);
  const pages = [
    memoryPage(memoryUse(beszelRead())),
    memoryPage(memoryUse(null)),
    memoryPage(memoryUse(beszelRead({ source: { state: "failed", why: "x".repeat(300) }, host: null }))),
    memoryPage(memoryUse(beszelRead({ host: host({ swap: { totalMB: 0, usedMB: 0 }, memoryPct: null, seenAt: null }) }))),
    memoryPage(memoryUse(beszelRead({ host: host({ swap: null }), containers: [box(long, 100), ...Array.from({ length: 20 }, (_, i) => box(`c${i}`, i))] }))),
    memoryPage(memoryUse(beszelRead({ containers: [] }))),
  ];
  for (const [i, page] of pages.entries()) fitsHub(page, `page ${i}`);
  assert.equal(pages[4].top[0].name.length, 40);
  assert.equal(pages[4].top[0].name.endsWith("\u2026"), true);
});
