import assert from "node:assert/strict";
import { test } from "node:test";
import { laterReminders, waitingReminders } from "./reminder-tags.js";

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
