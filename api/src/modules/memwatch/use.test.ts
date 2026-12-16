import assert from "node:assert/strict";
import { test } from "node:test";
import { beszelRead, box, host, seenAt } from "./fixtures.test.js";
import { memoryUse, mostTop, sizeWords, swapNotification, swapPct, swapWarnPct } from "./use.js";

test("the memory watch ranks the containers by memory, biggest first, each with its share of all the containers' memory", () => {
  const use = memoryUse(beszelRead());
  assert.deepEqual(use, {
    source: { state: "ok", why: null },
    memoryPct: 71.3,
    swap: { totalMB: 4096, usedMB: 1024, pct: 25 },
    swapState: "ok",
    top: [
      { name: "jellyfin", memoryMB: 1240.6, pct: 53.5 },
      { name: "speech", memoryMB: 900, pct: 38.8 },
      { name: "api", memoryMB: 140.4, pct: 6 },
      { name: "caddy", memoryMB: 40, pct: 1.7 },
    ],
    containers: 4,
    containersMB: 2321,
    seenAt,
  });
});

test("swap over 75% is high, 75% itself isn't, no swap at all is none, and an unread swap is unknown", () => {
  assert.equal(swapWarnPct, 75);
  assert.equal(memoryUse(beszelRead({ host: host({ swap: { totalMB: 4000, usedMB: 3000 } }) })).swapState, "ok");
  assert.equal(memoryUse(beszelRead({ host: host({ swap: { totalMB: 4000, usedMB: 3001 } }) })).swapState, "high");
  const none = memoryUse(beszelRead({ host: host({ swap: { totalMB: 0, usedMB: 0 } }) }));
  assert.deepEqual([none.swap, none.swapState], [null, "none"]);
  for (const swap of [null, undefined]) {
    const unknown = memoryUse(beszelRead({ host: host({ swap }) }));
    assert.deepEqual([unknown.swap, unknown.swapState], [null, "unknown"]);
  }
  assert.equal(swapPct(0, 0), 0);
  assert.equal(swapPct(10, 20), 100);
});

test("containers without a memory reading are counted but not ranked, ties go by name, and at most eight are listed", () => {
  const many = Array.from({ length: 12 }, (_, i) => box(`c${String(i).padStart(2, "0")}`, 100));
  const use = memoryUse(beszelRead({ containers: [...many, box("odd", null)] }));
  assert.equal(use.top.length, mostTop);
  assert.deepEqual(use.top.map((one) => one.name), ["c00", "c01", "c02", "c03", "c04", "c05", "c06", "c07"]);
  assert.equal(use.containers, 13);
  assert.equal(use.containersMB, 1200);
  const empty = memoryUse(beszelRead({ containers: [box("idle", 0)] }));
  assert.deepEqual(empty.top, [{ name: "idle", memoryMB: 0, pct: 0 }]);
});

test("a failed or missing Beszel read says so with its why and nothing else", () => {
  const blank = { memoryPct: null, swap: null, swapState: "unknown", top: [], containers: 0, containersMB: 0, seenAt: null };
  assert.deepEqual(memoryUse(null), { source: { state: "failed", why: null }, ...blank });
  assert.deepEqual(memoryUse(beszelRead({ source: { state: "failed", why: "couldn't reach Beszel" }, host: null, containers: [] })), { source: { state: "failed", why: "couldn't reach Beszel" }, ...blank });
  assert.deepEqual(memoryUse(beszelRead({ source: { state: "failed", why: "Beszel can't reach its agent just now" }, host: host() })).source, { state: "failed", why: "Beszel can't reach its agent just now" });
  assert.equal(memoryUse(beszelRead({ source: { state: "off", why: "x".repeat(200) } })).source.why?.length, 80);
});

test("the phone warning names the swap's use and the biggest container, only when swap is high", () => {
  assert.equal(swapNotification(memoryUse(beszelRead())), null);
  assert.equal(swapNotification(memoryUse(beszelRead({ host: host({ swap: null }) }))), null);
  const high = swapNotification(memoryUse(beszelRead({ host: host({ swap: { totalMB: 4096, usedMB: 3500 } }) })));
  assert.deepEqual(high, {
    title: "Home Hub: swap is 85% full",
    message: "The server is using 3.4 GB of 4.0 GB of swap, so it's short of memory and may slow down. Using the most memory: jellyfin, 1.2 GB.",
    tags: "warning", click: "https://hub.home/#health",
  });
  const lone = swapNotification(memoryUse(beszelRead({ containers: [], host: host({ swap: { totalMB: 1024, usedMB: 1024 } }) })));
  assert.equal(lone?.message, "The server is using 1.0 GB of 1.0 GB of swap, so it's short of memory and may slow down.");
  assert.deepEqual([sizeWords(140.4), sizeWords(1023.6), sizeWords(1024), sizeWords(0)], ["140 MB", "1024 MB", "1.0 GB", "0 MB"]);
});
