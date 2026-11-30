import assert from "node:assert/strict";
import { test } from "node:test";
import { waitingReminders } from "./reminder-tags.js";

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
