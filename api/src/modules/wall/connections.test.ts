import assert from "node:assert/strict";
import { test } from "node:test";
import type { Config } from "../../config.js";
import type { Connection } from "../connections/list.js";
import { createConnectionStatus } from "../connections/status.js";
import { connectionsView } from "../connections/view.js";
import { connectionsPage } from "./connections.js";

const madeUp: Connection[] = [
  { id: "alpha", name: "Alpha", hosts: ["alpha.example"], switches: ["ALPHA"], on: () => true, limit: { most: 150, per: "hour" } },
  { id: "beta", name: "Beta", hosts: ["beta.example"], switches: ["BETA"], on: () => true, expiry: ["beta key"] },
  { id: "gamma", name: "Gamma", hosts: ["gamma.example"], switches: ["GAMMA"], on: () => true },
  { id: "delta", name: "Delta", hosts: ["delta.example"], switches: ["DELTA"], on: () => false },
];

export function sampleView() {
  let now = Date.parse("2026-11-30T08:00:00.000Z");
  const status = createConnectionStatus({ list: madeUp, now: () => now });
  for (let i = 0; i < 40; i++) status.note("alpha", { ok: true, status: 200 });
  now += 60_000;
  status.note("gamma", { ok: true, status: 200 });
  now += 60_000;
  status.note("gamma", { ok: false, why: "slow", status: null });
  return connectionsView(status, {} as Config, [{ name: "Beta key", date: "2026-12-10", note: null, daysLeft: 10, overdue: false }], "ok", now);
}

test("the page has what each connection needs on the wall, failing first, then the ones needing a look, then the rest, off last", () => {
  const page = connectionsPage(sampleView(), false);
  assert.deepEqual(Object.keys(page), ["kind", "guest", "at", "since", "summary", "counts", "rows"]);
  assert.deepEqual(page.rows.map((row) => [row.id, row.state, row.needsLook]), [["gamma", "failing", true], ["beta", "waiting", true], ["alpha", "ok", false], ["delta", "off", false]]);
  for (const row of page.rows) assert.deepEqual(Object.keys(row), ["id", "name", "state", "switches", "lastOkAt", "lastFailedAt", "lastFailure", "limit", "expiry", "needsLook"]);
  assert.equal(page.summary, "1 of 3 connections that are on isn't working: Gamma. Beta needs a look: a limit nearly used or a key near expiry.");
});

test("in guest mode the page has nothing at all", () => {
  assert.deepEqual(connectionsPage(sampleView(), true), { kind: "connections", guest: true, at: null, since: null, summary: "", counts: null, rows: [] });
});

test("the pasted fixture in hub/wall-connections.test.js is this output", () => {
  assert.equal(JSON.stringify(connectionsPage(sampleView(), false)), '{"kind":"connections","guest":false,"at":"2026-11-30T08:02:00.000Z","since":"2026-11-30T08:00:00.000Z","summary":"1 of 3 connections that are on isn\'t working: Gamma. Beta needs a look: a limit nearly used or a key near expiry.","counts":{"on":3,"ok":1,"failing":1,"waiting":1,"off":1,"needsLook":2},"rows":[{"id":"gamma","name":"Gamma","state":"failing","switches":["GAMMA"],"lastOkAt":"2026-11-30T08:01:00.000Z","lastFailedAt":"2026-11-30T08:02:00.000Z","lastFailure":"it didn\'t answer in time","limit":null,"expiry":null,"needsLook":true},{"id":"beta","name":"Beta","state":"waiting","switches":["BETA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":{"daysLeft":10,"overdue":false,"near":true},"needsLook":true},{"id":"alpha","name":"Alpha","state":"ok","switches":["ALPHA"],"lastOkAt":"2026-11-30T08:00:00.000Z","lastFailedAt":null,"lastFailure":null,"limit":{"most":150,"per":"hour","used":40,"near":false},"expiry":null,"needsLook":false},{"id":"delta","name":"Delta","state":"off","switches":["DELTA"],"lastOkAt":null,"lastFailedAt":null,"lastFailure":null,"limit":null,"expiry":null,"needsLook":false}]}');
});
