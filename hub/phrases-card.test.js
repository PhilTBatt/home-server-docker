// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPhrasesView, phraseSheet, phrasesFound, phrasesNote, works } from "./phrases-card.js";

const time = { id: "time", does: "say the time", says: ["what time is it", "what's the time", "tell me the time", "do you know the time", "what time's it"], parts: null, room: true, phone: "asks first", typed: "to Claude", when: null, switches: ["JARVIS_HUB_TOOLS"], hub: [] };
const snooze = { id: "reminder-snooze", does: "snooze the reminder he just said", says: ["snooze"], parts: "snooze it, or remind me again in [any time up to a day]", room: true, phone: null, typed: "his code", when: "within 5 minutes of a reminder", switches: ["JARVIS_REMINDERS"], hub: ["REMINDERS"] };
const fixture = { phrases: [time, snooze], toldAt: "2026-12-05T12:00:00.000Z", stale: false };

test("the API's answer to GET /phrases is taken, and anything else is refused", () => {
  assert.ok(isPhrasesView(fixture));
  assert.ok(isPhrasesView({ phrases: [], toldAt: null, stale: false }));
  for (const bad of [null, [], {}, { ...fixture, stale: "no" }, { ...fixture, phrases: [{ ...time, says: [] }] }, { ...fixture, phrases: [{ ...time, phone: "always" }] }, { ...fixture, phrases: [{ ...time, typed: "maybe" }] }, { ...fixture, phrases: [{ ...time, room: 1 }] }]) assert.equal(isPhrasesView(bad), false, JSON.stringify(bad));
});

test("a phrase's sheet has every other way to say it, what the hub knows about where it works, and the switch it needs", () => {
  if (!isPhrasesView(fixture)) throw new Error("fixture");
  const [clock, snooze] = fixture.phrases;
  const sheet = phraseSheet({ ...clock, switches: ["JARVIS_HUB_TOOLS"] });
  assert.deepEqual([sheet.title, sheet.does, sheet.needs], ['"what time is it"', "Say the time.", "Needs JARVIS_HUB_TOOLS"]);
  assert.equal(sheet.also, clock.says.slice(1).map((one) => `"${one}"`).join(", "));
  assert.deepEqual(sheet.ways.map((one) => one.text), ["In the room", "Phone: asks you first", "Typed: goes to Claude"]);
  const other = phraseSheet(snooze);
  assert.match(other.also, /^Any: snooze it, or remind me again in \[any time up to a day\]/);
  assert.deepEqual(other.ways.map((one) => one.text), ["In the room", "Typed: works", "within 5 minutes of a reminder"]);
  assert.equal(phraseSheet({ ...clock, switches: [] }).needs, "");
  assert.deepEqual(phraseSheet({ ...clock, room: false, phone: "says why" }).ways.map((one) => one.text), ["Not in the room", "Phone: says to use the room or the app", "Typed: goes to Claude"]);
});

test("finding a phrase looks at every way to say it and what it does, ignores case and spaces around, and the dropdown goes by room, phone and typed alone", () => {
  if (!isPhrasesView(fixture)) throw new Error("fixture");
  const base = { ...fixture.phrases[0], parts: null, when: null };
  const phrases = /** @type {import("./phrases-card.js").PhraseView[]} */ ([
    { ...base, id: "bins", does: "says which bins go out", says: ["which bins", "is it Bin Day"], room: true, phone: null, typed: "to Claude" },
    { ...base, id: "find", does: "rings this phone", says: ["find my phone"], room: true, phone: "asks first", typed: "to Claude" },
    { ...base, id: "sky", does: "the weather", says: ["will it rain"], room: false, phone: "as a question", typed: "his code" },
    { ...base, id: "why", does: "explains", says: ["why"], room: true, phone: "says why", typed: "to Claude" },
  ]);
  const ids = (/** @type {string} */ find, where = "anywhere") => phrasesFound(phrases, find, where).map((one) => one.id);
  assert.deepEqual([ids(""), ids("  BIN day "), ids("rings"), ids("Weather"), ids("nothing like it")], [["bins", "find", "sky", "why"], ["bins"], ["find"], ["sky"], []]);
  assert.deepEqual([ids("", "room"), ids("", "phone"), ids("", "typed"), ids("bins", "phone")], [["bins", "find", "why"], ["find", "sky"], ["sky"], []]);
  assert.deepEqual(works.map((one) => one.id), ["anywhere", "room", "phone", "typed"]);
});

test("the note says how many, that the rest goes to Claude, when it's stale, and when Jarvis hasn't told the hub yet", () => {
  if (!isPhrasesView(fixture)) throw new Error("fixture");
  assert.equal(phrasesNote(fixture), "2 things his own code handles, from his switches that are on. Say one your own way and it goes to Claude, who works out which you mean while JARVIS_HUB_ACTIONS is on. A few, like lockdown, need the words here.");
  assert.match(phrasesNote({ ...fixture, stale: true }), /over 15 minutes ago/);
  assert.match(phrasesNote({ phrases: [], toldAt: null, stale: false }), /JARVIS_HUB_TOOLS/);
});
