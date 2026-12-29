import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig, type Config } from "../../config.js";
import type { ExpiryStatus } from "../expiry/checker.js";
import { connectionList, type Connection } from "./list.js";
import { createConnectionStatus } from "./status.js";
import { connectionsView, expiryNearDays, expiryOf, summaryOf } from "./view.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "test-qbit-key", JELLYFIN_API_KEY: "test-jellyfin-key", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", LOGIN_GUARD: "off" };
const keyed = { ...env, STEAM: "on", STEAM_API_KEY: "0123456789ABCDEF0123456789ABCDEF", STEAM_ID: "76561190000000000", XBOX: "on", XBOX_API_KEY: "a1b2c3d4-e5f6-a7b8-c9d0-e1f2a3b4c5d6" };

const madeUp: Connection[] = [
  { id: "alpha", name: "Alpha", hosts: ["alpha.example"], switches: ["ALPHA"], on: () => true, limit: { most: 10, per: "hour" } },
  { id: "beta", name: "Beta", hosts: ["beta.example"], switches: ["BETA"], on: () => true, expiry: ["beta key"] },
  { id: "gamma", name: "Gamma", hosts: ["gamma.example"], switches: ["GAMMA"], on: () => true },
  { id: "delta", name: "Delta", hosts: ["delta.example"], switches: ["DELTA", "DELTA_TOO"], on: () => false },
];
const item = (name: string, daysLeft: number): ExpiryStatus => ({ name, date: "2026-12-01", note: null, daysLeft, overdue: daysLeft < 0 });

test("each connection says off, waiting (not asked since the API started), ok or failing, with its last times, reason, limit and switches", () => {
  let now = Date.parse("2026-11-30T08:00:00.000Z");
  const status = createConnectionStatus({ list: madeUp, now: () => now });
  for (let i = 0; i < 8; i++) status.note("alpha", { ok: true, status: 200 });
  now += 60_000;
  status.note("beta", { ok: false, why: "refused", status: 401 });
  const view = connectionsView(status, {} as Config, [], "ok", now);
  assert.deepEqual(Object.keys(view), ["since", "at", "allWorking", "summary", "counts", "unlisted", "expiryList", "connections"]);
  assert.deepEqual(view.connections.map((row) => [row.id, row.state]), [["alpha", "ok"], ["beta", "failing"], ["gamma", "waiting"], ["delta", "off"]]);
  assert.deepEqual(view.connections[0], { id: "alpha", name: "Alpha", switches: ["ALPHA"], on: true, state: "ok", lastOkAt: "2026-11-30T08:00:00.000Z", lastFailedAt: null, lastFailure: null, status: 200, calls: 8, failed: 0, limit: { most: 10, per: "hour", used: 8, near: true }, expiry: null, needsLook: true });
  assert.deepEqual(view.connections[1], { id: "beta", name: "Beta", switches: ["BETA"], on: true, state: "failing", lastOkAt: null, lastFailedAt: "2026-11-30T08:01:00.000Z", lastFailure: "the key or sign-in was refused", status: 401, calls: 1, failed: 1, limit: null, expiry: null, needsLook: true });
  assert.deepEqual(view.connections[3].switches, ["DELTA", "DELTA_TOO"]);
  assert.equal(view.connections[3].needsLook, false, "an off connection never needs a look");
  const expiring = connectionsView(status, {} as Config, [item("Delta token", 3)], "ok", now).connections[3];
  assert.deepEqual([expiring.state, expiring.expiry?.near, expiring.needsLook], ["off", true, false], "not even with its key near expiry");
  assert.deepEqual(view.counts, { on: 3, ok: 1, failing: 1, waiting: 1, off: 1, needsLook: 2 });
  assert.equal(view.allWorking, false);
  assert.equal(view.summary, "1 of 3 connections that are on isn't working: Beta. Alpha needs a look: a limit nearly used or a key near expiry.");
  assert.deepEqual([view.since, view.at, view.unlisted, view.expiryList], ["2026-11-30T08:00:00.000Z", "2026-11-30T08:01:00.000Z", 0, "ok"]);
});

test("the summary in plain words, for none on, one, all working and several failing", () => {
  const row = (name: string, state: "ok" | "failing" | "off" | "waiting", needsLook = false) => ({ id: name.toLowerCase(), name, switches: [], on: state !== "off", state, lastOkAt: null, lastFailedAt: null, lastFailure: null, status: null, calls: 0, failed: 0, limit: null, expiry: null, needsLook });
  assert.equal(summaryOf([row("A", "off")]), "No outside connection is switched on.");
  assert.equal(summaryOf([row("A", "ok"), row("B", "off")]), "The one connection that's on is working.");
  assert.equal(summaryOf([row("A", "ok"), row("B", "waiting")]), "1 of 2 connections that are on is working, and 1 hasn't been used since the hub started.");
  assert.equal(summaryOf([row("A", "waiting"), row("B", "waiting")]), "None of the 2 connections that are on has been used since the hub started.");
  assert.equal(summaryOf([row("A", "waiting")]), "The one connection that's on hasn't been used since the hub started.");
  assert.equal(summaryOf([row("A", "ok"), row("B", "ok")]), "All 2 connections that are on are working.");
  assert.equal(summaryOf([row("A", "failing", true), row("B", "failing", true), row("C", "failing", true), row("D", "ok", true), row("E", "ok", true)]), "3 of 5 connections that are on aren't working: A, B and C. D and E need a look: a limit nearly used or a key near expiry.");
});

test("with most of them failing at once the summary names a few and counts the rest, so it always fits the wall's page", () => {
  const rows = (state: "failing" | "ok") => connectionList.map((one) => ({ id: one.id, name: one.name, switches: [], on: true, state, lastOkAt: null, lastFailedAt: null, lastFailure: null, status: null, calls: 0, failed: 0, limit: null, expiry: null, needsLook: true }));
  const half = Math.floor(connectionList.length / 2);
  const all = summaryOf(rows("failing"));
  const [a, b, c] = connectionList;
  assert.equal(all, `${connectionList.length} of ${connectionList.length} connections that are on aren't working: ${a.name}, ${b.name}, ${c.name} and ${connectionList.length - 3} more.`);
  for (const text of [all, summaryOf(rows("ok")), summaryOf([...rows("failing").slice(0, half), ...rows("ok").slice(half)])]) assert.ok([...text].length <= 300, `${[...text].length}: the wall draws a blank page for anything longer`);
  assert.match(summaryOf(rows("failing").slice(0, 4)), /: [^:]+, [^:]+, [^:]+ and [^:]+\.$/, "four are still all named");
  assert.ok(summaryOf(rows("failing").slice(0, 4)).endsWith(`and ${connectionList[3].name}.`));
});

test("a key's expiry comes from the expiry list by the connection's words, the soonest one, with days left only, near within 30 days", () => {
  const beta = madeUp[1];
  const gamma = madeUp[2];
  assert.equal(expiryOf(beta, null), null, "with the expiry list off there's nothing");
  assert.equal(expiryOf(beta, [item("Passport", 3)]), null);
  assert.deepEqual(expiryOf(beta, [item("Beta key (home)", 40), item("BETA KEY", 12)]), { daysLeft: 12, overdue: false, near: true });
  assert.deepEqual(expiryOf(beta, [item("Beta key", expiryNearDays)]), { daysLeft: 30, overdue: false, near: true });
  assert.deepEqual(expiryOf(beta, [item("Beta key", expiryNearDays + 1)]), { daysLeft: 31, overdue: false, near: false });
  assert.deepEqual(expiryOf(beta, [item("Beta key", -2)]), { daysLeft: -2, overdue: true, near: true });
  assert.deepEqual(expiryOf(gamma, [item("Gamma token", 5)]), { daysLeft: 5, overdue: false, near: true }, "without words of its own, its id is the word");
  const status = createConnectionStatus({ list: madeUp });
  status.note("beta", { ok: true, status: 200 });
  const view = connectionsView(status, {} as Config, [item("Beta key", 3)], "ok", Date.now());
  assert.ok(!JSON.stringify(view).includes("Beta key"), "the expiry item's own name isn't repeated");
  assert.equal(view.connections[1].needsLook, true);
});

test("the real list's view never holds a key, a token or an address after the host, whatever was asked", () => {
  const config = readConfig(keyed);
  const status = createConnectionStatus();
  status.seen("api.steampowered.com");
  status.answered("steam", { ok: true, status: 200 });
  status.note("xbox", { ok: false, why: "limited", status: 429 });
  const text = JSON.stringify(connectionsView(status, config, null, "off", Date.now()));
  for (const secret of ["0123456789ABCDEF", "76561190000000000", "a1b2c3d4", "test-token", "test-qbit-key", "test-jellyfin-key"]) assert.ok(!text.includes(secret), secret);
  const view = JSON.parse(text);
  assert.deepEqual(view.connections.filter((row: { on: boolean }) => row.on).map((row: { id: string; state: string }) => [row.id, row.state]), [["steam", "ok"], ["xbox", "failing"]]);
  assert.equal(view.connections.find((row: { id: string }) => row.id === "xbox").lastFailure, "it said the hub asked too often");
});
