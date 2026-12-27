import assert from "node:assert/strict";
import { test } from "node:test";
import { historyKeptMs, memoryHistory, memoryRecords, unverifiedShapes, usedMBOf } from "./history.js";
import { createBeszel } from "./read.js";

const hour = 3_600_000;
const mebibyte = 1024 * 1024;
const midnight = Date.parse("2026-12-20T00:00:00Z");
const yesterday = midnight - 24 * hour;
const mem = (usedMB: number) => [7_800 * mebibyte, usedMB * mebibyte, 500 * mebibyte, 0];
const dated = (at: number, usedMB: number) => ({ created: new Date(at).toISOString().replace("T", " "), stats: { mem: mem(usedMB) } });

test("used memory is read from the bytes, or from an older record's gigabytes, and anything odd is left out", () => {
  assert.equal(usedMBOf({ mem: mem(5_200), mu: 99 }), 5_200);
  assert.equal(usedMBOf({ mu: 5 }), 5_120);
  for (const bad of [null, {}, { mu: 0 }, { mu: "5" }, { mem: [1, 2] }, { mem: [100, 200, 0, 0] }, { mem: "x", mu: 5 }, { mem: [mebibyte, -1, 0, 0] }, { mu: Number.NaN }]) assert.equal(usedMBOf(bad), null, JSON.stringify(bad));
  assert.equal(memoryRecords({ items: "x" }), null);
  assert.deepEqual(memoryRecords({ items: [dated(midnight, 5_000), { created: "soon", stats: { mu: 5 } }, null, { created: "2026-12-20 00:00:00.000Z", stats: {} }] }), [{ at: midnight, usedMB: 5_000 }]);
});

test("yesterday is the average of its own day's long records, and never made from a few", () => {
  const long = Array.from({ length: 14 }, (_, i) => ({ at: yesterday + i * 2 * hour, usedMB: i === 0 || i === 13 ? 9_000 : 5_000 + i * 10 }));
  assert.equal(memoryHistory(long, [], yesterday, midnight, midnight + hour).yesterdayMB, 5_065, "the record that ended at midnight belongs to the day before it");
  assert.equal(memoryHistory(long.slice(0, 5), [], yesterday, midnight, midnight + hour).yesterdayMB, null);
  assert.deepEqual(memoryHistory([], [], yesterday, midnight, midnight + hour), { yesterdayMB: null, busiest: null });
});

test("busiest is today's highest twenty minutes, by the middle of them", () => {
  const short = [{ at: midnight + 5 * 60_000, usedMB: 9_999 }, { at: midnight + 18 * hour, usedMB: 5_900 }, { at: midnight + 9 * hour, usedMB: 5_900 }, { at: midnight + 10 * hour, usedMB: 5_100 }, { at: midnight + 30 * hour, usedMB: 9_999 }];
  assert.deepEqual(memoryHistory([], short, yesterday, midnight, midnight + 19 * hour).busiest, { usedMB: 5_900, at: "2026-12-20T08:50:00.000Z" });
});

test("what hasn't been seen for real is written down", () => {
  assert.ok(unverifiedShapes.length >= 3);
  for (const one of unverifiedShapes) assert.ok(one.what !== "" && one.why.length > 20, one.what);
});

test("the history is read with the same read-only login, for this server's own records from London midnights, and kept ten minutes", async () => {
  let ms = Date.parse("2026-07-10T15:00:00Z");
  const systemId = "abcdefghij12345";
  const filters: string[] = [];
  let broken = false;
  const fetcher = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (init?.method === "POST") return reply({ token: "tok", record: { role: "readonly" } });
    const filter = url.searchParams.get("filter") ?? "";
    if (url.pathname.includes("/systems/")) return reply({ items: [{ id: systemId, name: "your-server", status: "up", updated: new Date(ms).toISOString(), info: {} }] });
    if (url.pathname.includes("/containers/")) return reply({ items: [] });
    if (filter.includes("type='1m'")) return reply({ items: [] });
    filters.push(filter);
    if (broken) return reply({ message: "no" }, 500);
    const from = Date.parse("2026-07-08T23:00:00Z");
    if (filter.includes("type='120m'")) return reply({ items: Array.from({ length: 12 }, (_, i) => dated(from + (i + 1) * 2 * hour, 5_000)) });
    return reply({ items: [dated(Date.parse("2026-07-10T14:20:00Z"), 5_600)] });
  }) as typeof fetch;
  const beszel = createBeszel({ on: true, url: "http://beszel.invalid", user: "u", password: "p", system: "" } as never, { fetcher, now: () => ms });
  const read = () => beszel.memoryHistory?.();
  assert.deepEqual(await read(), { yesterdayMB: 5_000, busiest: { usedMB: 5_600, at: "2026-07-10T14:10:00.000Z" } });
  assert.deepEqual(filters.sort(), [`(system='${systemId}' && type='120m' && created>='2026-07-08 23:00:00.000Z')`, `(system='${systemId}' && type='20m' && created>='2026-07-09 23:00:00.000Z')`]);
  await read();
  assert.equal(filters.length, 2);
  ms += historyKeptMs + 1;
  broken = true;
  assert.equal(await read(), null, "one that can't be read is not known, never nought");
});

test("at London's midnight yesterday moves on by a day and the day that's over isn't today's busiest any more", async () => {
  let ms = Date.parse("2026-07-10T22:55:00Z");
  const fetcher = (async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const filter = url.searchParams.get("filter") ?? "";
    const from = Date.parse((/created>='([^']+)'/.exec(filter)?.[1] ?? "").replace(" ", "T"));
    const items = init?.method === "POST" ? [] : url.pathname.includes("/systems/") ? [{ id: "abcdefghij12345", name: "your-server", status: "up", updated: new Date(ms).toISOString(), info: {} }] : filter.includes("type='120m'") ? Array.from({ length: 12 }, (_, i) => dated(from + (i + 1) * 2 * hour, from < Date.parse("2026-07-09T12:00:00Z") ? 4_000 : 5_000)) : filter.includes("type='20m'") && Date.parse("2026-07-10T18:20:00Z") >= from ? [dated(Date.parse("2026-07-10T18:20:00Z"), 5_600)] : [];
    return new Response(JSON.stringify({ items, token: "tok", record: { role: "readonly" } }), { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const beszel = createBeszel({ on: true, url: "http://beszel.invalid", user: "u", password: "p", system: "" } as never, { fetcher, now: () => ms });
  assert.deepEqual(await beszel.memoryHistory?.(), { yesterdayMB: 4_000, busiest: { usedMB: 5_600, at: "2026-07-10T18:10:00.000Z" } });
  ms += 6 * 60_000;
  assert.deepEqual(await beszel.memoryHistory?.(), { yesterdayMB: 5_000, busiest: null });
});
