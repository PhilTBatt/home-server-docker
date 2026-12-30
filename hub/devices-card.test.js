// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { afterLogOut, loggedOutText, othersCount, recentDays, seenFormat, seenWords, sessionsFrom, sessionWords, switchesOff } from "./devices-card.js";

const timeOf = (/** @type {string} */ at) => at.slice(11, 16);
const phone = { id: "0123456789ab", label: "Android phone \u00b7 Chrome", createdAt: "2026-11-20T09:00:00.000Z", lastSeenAt: "2026-11-29T10:30:00.000Z", current: true };
const laptop = { id: "abcdef012345", label: "Windows PC \u00b7 Edge", createdAt: "2026-11-21T09:00:00.000Z", lastSeenAt: "2026-11-28T18:05:00.000Z", current: false };

test("the API's list of logins is taken as it is, in its order", () => {
  assert.deepEqual(sessionsFrom({ sessions: [phone, laptop] }), [phone, laptop]);
  assert.deepEqual(sessionsFrom({ sessions: [] }), []);
});

test("a reply that isn't a list of logins is refused rather than shown in part", () => {
  for (const reply of [null, [], {}, { sessions: {} }, { sessions: [null] }, { sessions: [{ ...phone, id: "0123456789AB" }] }, { sessions: [{ ...phone, id: "0123456789abc" }] }, { sessions: [{ ...phone, id: "../../x" }] }, { sessions: [{ ...phone, label: "" }] }, { sessions: [{ ...phone, label: "x".repeat(61) }] }, { sessions: [{ ...phone, label: 3 }] }, { sessions: [{ ...phone, lastSeenAt: "soon" }] }, { sessions: [{ ...phone, createdAt: null }] }, { sessions: [{ ...phone, current: "yes" }] }, { sessions: [phone, { ...laptop, current: undefined }] }]) {
    assert.equal(sessionsFrom(reply), null, JSON.stringify(reply));
  }
});

test("this device is named as such, and every other one says when it was last seen", () => {
  assert.deepEqual(sessionWords(phone, timeOf), { name: "Android phone \u00b7 Chrome", sub: "This device" });
  assert.deepEqual(sessionWords(laptop, timeOf), { name: "Windows PC \u00b7 Edge", sub: "Last seen 18:05" });
  assert.equal(seenWords("2026-10-01T09:00:00.000Z", Date.parse("2026-11-30T09:00:00.000Z")), "1 Oct", "the day before the month, whatever the phone's language");
});

test("the other devices are counted without this one, and the count is said in words", () => {
  assert.equal(othersCount([phone, laptop]), 1);
  assert.equal(othersCount([phone]), 0);
  assert.equal(othersCount([laptop, { ...laptop, id: "111111111111" }]), 2);
  assert.equal(loggedOutText(0), "No other devices were logged in.");
  assert.equal(loggedOutText(1), "Logged out 1 other device.");
  assert.equal(loggedOutText(3), "Logged out 3 other devices.");
});

test("last seen within 6 days says the weekday and time, and longer ago says the date", () => {
  const now = Date.parse("2026-11-29T12:00:00.000Z");
  const day = 24 * 60 * 60 * 1000;
  const recent = { weekday: "short", hour: "2-digit", minute: "2-digit" };
  assert.equal(recentDays, 6);
  assert.deepEqual(seenFormat("2026-11-29T11:00:00.000Z", now), recent);
  assert.deepEqual(seenFormat(new Date(now - 6 * day).toISOString(), now), recent);
  assert.deepEqual(seenFormat(new Date(now - 6 * day - 1).toISOString(), now), { day: "numeric", month: "short" });
  assert.deepEqual(seenFormat("2026-10-01T09:00:00.000Z", now), { day: "numeric", month: "short" });
  assert.deepEqual(seenFormat("2025-12-01T09:00:00.000Z", now), { day: "numeric", month: "short", year: "numeric" });
  assert.equal("weekday" in seenFormat("2026-10-01T09:00:00.000Z", now), false, "an old one never says only a weekday");
});

test("any 401 from logging a device out shows the login form, as logging this device out does", () => {
  for (const current of [true, false]) assert.equal(afterLogOut(401, current), "login", `current ${current}`);
  assert.equal(afterLogOut(200, true), "login");
  assert.equal(afterLogOut(404, true), "login");
  assert.equal(afterLogOut(200, false), "reload");
  assert.equal(afterLogOut(404, false), "reload");
  for (const status of [400, 403, 409, 500, 502]) {
    assert.equal(afterLogOut(status, false), "error", String(status));
    assert.equal(afterLogOut(status, true), "error", String(status));
  }
});

test("the switches line never lists a login per device, on or off", () => {
  const labels = { alerts: "alerts", loginSessions: "a login per device", wall: "the wall" };
  assert.deepEqual(switchesOff({ alerts: false, wall: true }, labels), ["alerts"]);
  assert.deepEqual(switchesOff({ alerts: false, wall: true, loginSessions: false }, labels), ["alerts"]);
  assert.deepEqual(switchesOff({ alerts: true, wall: true, loginSessions: true }, labels), []);
  assert.deepEqual(switchesOff({ newThing: false }, labels), ["newThing"]);
});
