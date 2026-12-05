// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPhrasesView, phraseLines, phrasesNote, waysText } from "./phrases-card.js";

const time = { id: "time", does: "say the time", says: ["what time is it", "what's the time", "tell me the time", "do you know the time", "what time's it"], parts: null, room: true, phone: "asks first", typed: "to Claude", when: null, switches: ["JARVIS_CLOCK"], hub: [] };
const snooze = { id: "reminder-snooze", does: "snooze the reminder he just said", says: ["snooze"], parts: "snooze it, or remind me again in [any time up to a day]", room: true, phone: null, typed: "his code", when: "within 5 minutes of a reminder", switches: ["JARVIS_REMINDERS"], hub: ["REMINDERS"] };
const fixture = { phrases: [time, snooze], toldAt: "2026-12-05T12:00:00.000Z", stale: false };

test("the API's answer to GET /phrases is taken, and anything else is refused", () => {
  assert.ok(isPhrasesView(fixture));
  assert.ok(isPhrasesView({ phrases: [], toldAt: null, stale: false }));
  for (const bad of [null, [], {}, { ...fixture, stale: "no" }, { ...fixture, phrases: [{ ...time, says: [] }] }, { ...fixture, phrases: [{ ...time, phone: "always" }] }, { ...fixture, phrases: [{ ...time, typed: "maybe" }] }, { ...fixture, phrases: [{ ...time, room: 1 }] }]) assert.equal(isPhrasesView(bad), false, JSON.stringify(bad));
});

test("each entry is its first way to say it and what it does, then its general shape, up to three more ways, and where it works", () => {
  if (!isPhrasesView(fixture)) throw new Error("fixture");
  assert.deepEqual(phraseLines(fixture.phrases[0]), { head: '"what time is it": say the time', also: 'Also "what\'s the time", "tell me the time", "do you know the time" and 1 more', ways: "say it in the room · phone: asks you first" });
  assert.deepEqual(phraseLines(fixture.phrases[1]), { head: '"snooze": snooze the reminder he just said', also: "Any: snooze it, or remind me again in [any time up to a day]", ways: "say it in the room · typed: works · within 5 minutes of a reminder" });
  assert.equal(waysText({ ...fixture.phrases[0], room: false, phone: "says why" }), "phone: says to use the room or the app");
});

test("the note says how many, that the rest goes to Claude, when it's stale, and when Jarvis hasn't told the hub yet", () => {
  if (!isPhrasesView(fixture)) throw new Error("fixture");
  assert.equal(phrasesNote(fixture), "2 things his own code handles, from his switches that are on. Anything else goes to Claude.");
  assert.match(phrasesNote({ ...fixture, stale: true }), /over 15 minutes ago/);
  assert.match(phrasesNote({ phrases: [], toldAt: null, stale: false }), /JARVIS_PHRASES/);
});
