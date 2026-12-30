import assert from "node:assert/strict";
import { test } from "node:test";
import { laterReminders, reminderGroups, reminderTime, waitingReminders } from "./reminder-tags.js";

const one = (kind, text, extra = {}) => ({ id: "0000000a", text, kind, mode: null, first: "2026-12-01T09:00:00.000Z", at: null, repeat: null, urgent: false, snoozedTo: null, firedAt: null, createdAt: "2026-12-01T09:00:00.000Z", ...extra });

test("reminders waiting for the next office day or for getting home get their tags, office first, and timed ones are left to the list", () => {
  assert.deepEqual(waitingReminders([one("home", "Bins"), one("reminder", "Stretch", { at: "2026-12-01T19:00:00.000Z" }), one("office", "Charger"), one("mode", "Gaming")]), [
    { text: "Charger", kind: "office", tag: "next office day" },
    { text: "Bins", kind: "home", tag: "when I'm home" },
  ]);
});

test("one that has gone off or been snoozed has no tag, odd entries are skipped, and at most four show", () => {
  assert.deepEqual(waitingReminders([one("home", "Bins", { firedAt: "2026-12-01T18:00:00.000Z" }), one("office", "Charger", { snoozedTo: "2026-12-01T18:10:00.000Z" }), null, [], { kind: "home" }, one("home", 5)]), []);
  assert.equal(waitingReminders(Array.from({ length: 6 }, (_, i) => one("home", `n${i}`))).length, 4);
});

test("things for Jarvis to do later are listed with their id for cancelling, timed ones soonest first and those waiting for home last, until they've gone off", () => {
  const listed = laterReminders([one("ask", "Stop the music", { id: "0000000b", at: "2026-12-01T21:00:00.000Z" }), one("ask", "Music on", { id: "0000000c", home: true }), one("ask", "Wall standby", { id: "0000000d", at: "2026-12-01T20:00:00.000Z" }), one("home", "Bins"), one("ask", "Done already", { id: "0000000e", at: null, firedAt: "2026-12-01T18:00:00.000Z" })]);
  assert.deepEqual(listed.map((item) => [item.id, item.home, item.at]), [["0000000d", false, "2026-12-01T20:00:00.000Z"], ["0000000b", false, "2026-12-01T21:00:00.000Z"], ["0000000c", true, null]]);
  assert.match(listed[2].tag, /when I'm home/);
  assert.deepEqual(laterReminders([one("ask", "No time"), one("ask", "Bad id", { id: "../x", at: "2026-12-01T20:00:00.000Z" }), null]), []);
  assert.deepEqual(waitingReminders([one("ask", "Music on", { home: true })]), [], "the office and home tags stay for their own kinds");
});

test("every reminder the hub can hold that waits for home or the office is listed, so none is there without a word", () => {
  const waiting = Array.from({ length: 50 }, (_, at) => ({ id: `000000${String(at).padStart(2, "0")}`, text: `Thing ${at}`, kind: "home", at: null, snoozedTo: null, firedAt: null }));
  assert.equal(reminderGroups(waiting, new Date(2026, 11, 14, 8, 5))[0].rows.length, 50);
});

test("something for Jarvis to do says at only before a bare time, never before a day", () => {
  const ask = (/** @type {string} */ id, /** @type {Date} */ at) => ({ id, text: "Stop the music", kind: "ask", at: at.toISOString(), snoozedTo: null, firedAt: null });
  const now = new Date(2026, 11, 14, 8, 5);
  const groups = reminderGroups([ask("0000000a", new Date(2026, 11, 14, 21, 5)), ask("0000000b", new Date(2026, 11, 16, 21, 5))], now);
  const tags = groups.flatMap((group) => group.rows.map((row) => row.tag));
  assert.match(tags[0], /^Jarvis does it at \d/);
  assert.match(tags[1], /^Jarvis does it Wed/);
});

test("a reminder later today has only its time, one within 5 days its weekday, and one from 6 days on its date too", () => {
  const now = new Date(2026, 11, 14, 8, 5);
  assert.doesNotMatch(reminderTime(new Date(2026, 11, 14, 23, 0), now), /Mon|Dec/);
  for (const days of [1, 5]) assert.doesNotMatch(reminderTime(new Date(2026, 11, 14 + days, 9, 0), now), /Dec/, `${days} days`);
  assert.match(reminderTime(new Date(2026, 11, 15, 0, 1), now), /Tue/, "tomorrow just after midnight isn't today");
  for (const days of [6, 7]) assert.match(reminderTime(new Date(2026, 11, 14 + days, 7, 0), now), /Dec/, `${days} days`);
  assert.match(reminderTime(new Date(2027, 11, 13, 7, 0), now), /Dec/, "nearly a year on");
});

test("one that repeats says how often and an urgent one says so, on timed ones and ones waiting for a place, and a plain one says neither", () => {
  const now = new Date(2026, 11, 14, 8, 5);
  const at = new Date(2026, 11, 14, 21, 5).toISOString();
  const rows = reminderGroups([one("reminder", "Tablets", { at, repeat: "daily", urgent: true }), one("reminder", "Stretch", { at, repeat: "weekdays" }), one("reminder", "Bins", { at, repeat: "weekly" }), one("reminder", "Ring", { at }), one("home", "Charger", { urgent: true })], now).flatMap((group) => group.rows);
  assert.deepEqual(rows.map((row) => [row.text, row.more]), [["Tablets", "every day \u00b7 urgent"], ["Stretch", "weekdays"], ["Bins", "every week"], ["Ring", undefined], ["Charger", "urgent"]]);
});
