import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Notification } from "../notify/notifier.js";
import type { TallyView } from "../wall/security.js";
import { createLockdown, lockdownPath } from "./lockdown.js";
import { createSuggester, reasonOf, suggestAgainMs, suggestAt, suggestion } from "./suggest.js";

const quiet: TallyView = { token: 0, login: 0, pairing: 0, since: "00:00" };
const night = new Date("2026-11-30T22:00:00.000Z");
const nextDay = new Date("2026-12-01T09:00:00.000Z");

test("many wrong logins, wrong tokens or wrong pairing codes today, or a new device while away, are reasons; fewer aren't", () => {
  assert.equal(reasonOf({ tally: quiet, newDeviceAway: false }), null);
  assert.equal(reasonOf({ tally: { ...quiet, login: suggestAt.login - 1, token: suggestAt.token - 1, pairing: suggestAt.pairing - 1 }, newDeviceAway: false }), null);
  assert.deepEqual(reasonOf({ tally: { ...quiet, login: suggestAt.login }, newDeviceAway: false }), { reason: "wrong logins", count: 10 });
  assert.deepEqual(reasonOf({ tally: { ...quiet, token: suggestAt.token }, newDeviceAway: false }), { reason: "wrong tokens", count: 30 });
  assert.deepEqual(reasonOf({ tally: { ...quiet, pairing: suggestAt.pairing }, newDeviceAway: false }), { reason: "wrong pairings", count: 10 });
  assert.deepEqual(reasonOf({ tally: quiet, newDeviceAway: true }), { reason: "new device away", count: 1 });
});

test("the suggestion says why in fixed words and numbers, opens the app, isn't urgent and says the hub never locks itself", () => {
  const note = suggestion({ reason: "wrong logins", count: 12 });
  assert.deepEqual(note, { title: "Home Hub: lock down?", message: "12 wrong logins to the hub today, so the login guard has been busy. If that wasn't you, lock the hub down from the phone. The hub never locks down by itself.", tags: "warning", click: "https://hub.home/#security", priority: 4, unbatched: true, view: { label: "Open the hub", url: "https://hub.home/#security" } });
  assert.equal(note.urgent, undefined);
  assert.match(suggestion({ reason: "new device away", count: 1 }).message, /^A new device joined the home network while the hub is in away mode\./);
});

async function setUp(tally: { view: TallyView }) {
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "suggest-"))) });
  await lockdown.load();
  const sent: Notification[] = [];
  const suggester = createSuggester({ lockdown, tally: () => tally.view, send: async (notification) => void sent.push(notification) });
  return { lockdown, sent, suggester };
}

test("it suggests at most once a London day, never locks by itself, and never while already locked", async () => {
  const tally = { view: { ...quiet, login: 15 } };
  const { lockdown, sent, suggester } = await setUp(tally);
  assert.equal(await suggester.check(night), "sent");
  assert.equal(await suggester.check(night), "today");
  assert.equal(lockdown.locked(), false, "only a suggestion");
  assert.equal(sent.length, 1);
  await lockdown.lock("phone", nextDay);
  assert.equal(await suggester.check(nextDay), "locked");
  assert.equal(sent.length, 1);
});

test("a new device counts only while away, and is forgotten once looked at", async () => {
  const tally = { view: quiet };
  const { sent, suggester } = await setUp(tally);
  suggester.newDevice(false);
  assert.equal(await suggester.check(night), "none");
  suggester.newDevice(true);
  assert.equal(await suggester.check(night), "sent");
  assert.match(sent[0].message, /away mode/);
  suggester.newDevice(true);
  assert.equal(await suggester.check(night), "today");
  assert.equal(await suggester.check(nextDay), "none", "the day's look forgot it");
});

test("a send that fails is tried again ten minutes later, and one that goes isn't sent twice", async () => {
  const lockdown = createLockdown({ file: lockdownPath(await mkdtemp(join(tmpdir(), "suggest-"))) });
  await lockdown.load();
  let tries = 0;
  const suggester = createSuggester({ lockdown, tally: () => ({ ...quiet, token: 40 }), send: async () => {
    tries++;
    if (tries === 1) throw new Error("ntfy down");
  } });
  assert.equal(await suggester.check(night), "unsent");
  assert.equal(await suggester.check(new Date(night.getTime() + suggestAgainMs - 1000)), "unsent");
  assert.equal(tries, 1);
  assert.equal(await suggester.check(new Date(night.getTime() + suggestAgainMs)), "sent");
  assert.equal(await suggester.check(new Date(night.getTime() + 2 * suggestAgainMs)), "today");
  assert.equal(tries, 2);
});
