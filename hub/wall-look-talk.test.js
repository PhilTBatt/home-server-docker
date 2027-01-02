// @ts-check
import assert from "node:assert/strict";
import { test } from "node:test";
import { isLookPage } from "./wall-look.js";
import { askingNow, askRoom, cutAt, look, saidParts, talkPage, thingAt } from "./wall-look-talk.js";
import { lookPages } from "./wall-look-pages.js";
import * as fixtures from "./wall-look-fixtures/talk.js";
import { drawn, onTop, outsideArea } from "./wall-look-fixtures/drawn.js";

const base = { running: true, muted: false, heard: null, said: null, lookUp: null, sinceMs: 0 };
/** @param {Record<string, any>} more @returns {any} */
const bodyOf = (more) => talkPage({ ...base, ...more }, 0)?.tabs[0].body;
const heard = { text: "What’s on tomorrow?", voice: "owner", slot: null, ageMs: 0 };

test("everything he can be doing is a page the screen takes, with no label on another", () => {
  for (const [name, page] of Object.entries(fixtures)) {
    assert.ok(isLookPage(page), name);
    const [tab] = page.tabs;
    assert.ok(look.fits(tab.id, tab.body.draw), name);
    for (const more of [{}, { still: false, t: 3 }]) {
      const { written } = drawn(look, page, tab.id, more);
      assert.deepEqual([onTop(written), outsideArea(written)], [[], []], name);
    }
  }
});

test("nothing comes up when he isn't running, is waiting, is done, or the answer is odd", () => {
  for (const odd of [null, "x", [], {}, { ...base, running: false, activity: "speaking" }, { ...base, activity: "waiting" }, { ...base, activity: "done" }, { ...base, activity: "dancing" }]) assert.equal(talkPage(odd, 0), null);
});

test("listening quotes him only once it's been heard, and says who only when the voice was checked", () => {
  assert.deepEqual([bodyOf({ activity: "heard" }).big, bodyOf({ activity: "heard" }).sub], ["Go on", ""]);
  const said = bodyOf({ activity: "listening", heard });
  assert.deepEqual([said.sub, said.rows], ["“What’s on tomorrow?”", [["Heard by", "the hub’s mic"], ["Who", "you"], ["To stop", "say “never mind”"]]]);
  assert.deepEqual(bodyOf({ activity: "listening", heard: { ...heard, voice: null } }).rows.length, 2);
  assert.equal(bodyOf({ activity: "listening", heard: { ...heard, voice: "other", slot: 2 } }).rows[1][1], "someone I know");
  assert.equal(bodyOf({ activity: "listening", muted: true }).big, "The mic’s off");
});

test("thinking names what he's really looking at, one ring each, and never guesses", () => {
  const one = bodyOf({ activity: "thinking", heard, using: [{ id: "calendar", name: "Calendar", state: "done" }, { id: "weather", name: "Weather", state: "looking" }] });
  assert.deepEqual([one.sub, one.rows], ["Checking your calendar and the weather.", [["Looking at", "2 things"], ["Calendar", "done"], ["Weather", "looking"]]]);
  assert.equal(one.draw.things.length, 2);
  assert.equal(bodyOf({ activity: "thinking", heard }).sub, "Working it out.");
  assert.equal(bodyOf({ activity: "thinking" }).sub, "Working it out.", "nothing heard can be a long think, or his own doing, as well as a typed question");
  assert.equal(bodyOf({ activity: "thinking", heard, using: [{ id: "server", name: "The server", state: "done" }] }).sub, "I’ve checked the server.");
  assert.deepEqual(bodyOf({ activity: "thinking", heard, using: "x" }).draw.things, []);
  assert.deepEqual(bodyOf({ activity: "thinking", heard, using: [{ id: 3 }, null, { id: "a", name: "A", state: "nearly" }] }).draw.things, []);
  const failed = bodyOf({ activity: "thinking", heard, using: [{ id: "trains", name: "Trains", state: "failed" }] });
  assert.deepEqual([failed.sub, failed.rows], ["Working it out.", [["Trains", "no answer"]]]);
  assert.equal(bodyOf({ activity: "thinking", heard, using: Array.from({ length: 9 }, (_, i) => ({ id: "hub", name: `The hub ${i}`, state: "done" })) }).draw.things.length, 4);
});

test("a look-up shows up to four real sites in place of the web", () => {
  const { draw, sub, rows } = bodyOf({ activity: "looking", heard, using: [{ id: "web", name: "The web", state: "looking" }], lookUp: { step: "reading", searches: 2, cards: [{ site: "example.org", state: "read" }, { site: "example.com", state: "reading" }, { site: "example.net", state: "not read" }] } });
  assert.deepEqual(draw.things.map((/** @type {any} */ one) => [one.name, one.state]), [["example.org", "done"], ["example.com", "looking"], ["example.net", "failed"]]);
  assert.deepEqual([sub, rows], ["Checking the web.", [["Looking at", "3 things"], ["Searches", "2"], ["Read", "example.org"]]]);
  assert.equal(bodyOf({ activity: "looking", heard, lookUp: { step: "asking", searches: 0, cards: [] } }).sub, "Looking it up on the web.");
});

test("what he says is a short first line and all the rest of it, never a headline he didn't say", () => {
  assert.deepEqual(saidParts("Dry but cold. About four degrees. I’d take a coat, sir."), { big: "Dry but cold", sub: "About four degrees. I’d take a coat, sir." });
  assert.deepEqual(saidParts("The trains are running a bit late tonight, sir."), { big: "The trains are running a bit", sub: "late tonight, sir." });
  assert.deepEqual(saidParts("It’s 4.5 degrees. Cold."), { big: "It’s 4.5 degrees", sub: "Cold." });
  assert.deepEqual(saidParts(""), { big: "", sub: "" });
  const long = Array.from({ length: 12 }, (_, i) => `This is sentence number ${i + 1} of it.`).join(" ");
  const { big, sub } = saidParts(long);
  assert.ok(big.length <= 28 && sub.length <= 200);
  assert.match(sub, /number 12 of it\.$/);
  assert.equal(bodyOf({ activity: "speaking" }).big, "Answering");
  assert.equal(cutAt("one two three four", 10), "one two…");
});

test("the hub's own facts come under his words first, then what he looked at, and odd ones are left out", () => {
  const using = [{ id: "server", name: "The server", state: "done" }];
  const rows = (/** @type {unknown} */ given) => bodyOf({ activity: "speaking", said: "Two are down.", using, rows: given }).rows;
  assert.deepEqual(rows([["Running", "19 of 21"]]), [["Running", "19 of 21"], ["Looked at", "The server"]]);
  assert.deepEqual(rows([["Wind", "strong now"], ["Next", "18:30 Five-a-side"], ["Rain", "none"]]), [["Wind", "strong now"], ["Next", "18:30 Five-a-side"], ["Rain", "none"]]);
  for (const odd of [undefined, null, "x", [["one"], ["", "x"], [1, 2], null]]) assert.deepEqual(rows(odd), [["Looked at", "The server"]]);
});

test("while he talks nothing says how to stop him, since the hub isn't told whether ears can hear anyone over him", () => {
  assert.deepEqual(bodyOf({ activity: "speaking", said: "Two are down." }).rows, []);
  const more = [{ said: "Two are down." }, { said: "Two are down.", heard }, { using: [{ id: "server", name: "The server", state: "done" }] }, { rows: [["Running", "19 of 21"]] }, { muted: true }];
  for (const one of more) assert.doesNotMatch(JSON.stringify(talkPage({ ...base, activity: "speaking", ...one }, 0)), /to stop|“stop”|hey jarvis/i, JSON.stringify(one));
});

test("a yes says how it counts, and only a question from his phone says to tap", () => {
  const room = { say: "“yes, go ahead”", counts: "only in your voice", ms: 10_000, ageMs: 2_000, from: "room" };
  const spoken = bodyOf({ activity: "needs", said: "Restart Jellyfin, sir?", yes: room, sinceMs: 500 });
  assert.deepEqual([spoken.big, spoken.sub, spoken.rows], ["Yes or no?", "“Restart Jellyfin, sir?”", [["Say", "“yes, go ahead”"], ["Counts", "only in your voice"], ["Listening for", "10\u00a0seconds"]]]);
  assert.equal(spoken.draw.left, 0.75);
  assert.equal(bodyOf({ activity: "needs", yes: { ...room, ageMs: 60_000 } }).draw.left, 0);
  assert.deepEqual([bodyOf({ activity: "needs", yes: { ...room, ms: null } }).rows.length, bodyOf({ activity: "needs", yes: { ...room, ms: null } }).draw.left], [2, null]);
  const phone = bodyOf({ activity: "needs", yes: { ...room, say: "tap yes", counts: "only on your phone", from: "phone" } });
  assert.deepEqual([phone.rows[0], phone.draw.words[0]], [["On your phone", "tap yes"], "Tap yes"]);
  const typed = bodyOf({ activity: "needs", yes: { ...room, say: "type yes where he runs", counts: "typed, not spoken" } });
  assert.deepEqual([typed.rows[0][0], typed.draw.words[0]], ["To say yes", "Type yes"]);
  const older = bodyOf({ activity: "needs", said: "Restart Jellyfin, sir?" });
  assert.deepEqual([older.rows, older.draw.words, older.draw.left], [[], null, null]);
  for (const body of [spoken, typed, older]) assert.equal(JSON.stringify(body).toLowerCase().includes("tap"), false);
});

test("the ring for a yes runs down between two reads", () => {
  /** @type {number[]} */
  const ends = [];
  const page = structuredClone(fixtures.asking);
  const spy = { ...look, paint: (/** @type {any} */ pen, /** @type {any} */ f) => {
    const arc = pen.arc.bind(pen);
    pen.arc = (/** @type {any[]} */ ...given) => {
      if (given[6] === 8) ends.push(given[4] - given[3]);
      arc(...given);
    };
    look.paint(pen, f);
  } };
  drawn(spy, page, "yes", { still: false, t: 100 });
  drawn(spy, page, "yes", { still: false, t: 102 });
  assert.ok(ends[1] < ends[0] - 1, ends.join());
});

test("one to four things are spread out inside the drawing", () => {
  for (const count of [1, 2, 3, 4]) for (let i = 0; i < count; i++) assert.ok(thingAt(i, count) - 131 >= 699 && thingAt(i, count) + 131 <= 1824, `${count}`);
});

test("the wall finds this drawing by its page", async () => {
  assert.equal((await lookPages.talk()).look, look);
});

const room = { say: "“yes, go ahead”", counts: "only in your voice", ms: 10_000, ageMs: 2_000, from: "room" };
const tapped = { ...room, say: "tap yes", counts: "only on your phone", from: "phone" };
const typed = { ...room, say: "type yes where he runs", counts: "typed, not spoken", ms: null };

test("what he asked is there whole, and a question on the phone or typed says where it is, never what he last said out loud", () => {
  const long = "I want to change the open circuit: add an LED (colour red) at b9 and b12. Undo on the phone takes it back. I’m asking because words that aren’t yours, from outside the house, have come into this chat.";
  assert.equal(bodyOf({ activity: "needs", said: long, yes: room }).sub, `“${long}”`);
  const longer = `${"word ".repeat(110)}word?`;
  const first = bodyOf({ activity: "needs", said: longer, saidAgeMs: 0, yes: room });
  const next = bodyOf({ activity: "needs", said: longer, saidAgeMs: 0, sinceMs: 12_500, yes: room });
  assert.ok(first.sub.length <= askRoom + 2 && first.rows.length === 0, "the rows make room, since how to answer is under the drawing too");
  assert.equal([first.sub, next.sub].map((one) => one.slice(1, -1)).join(" "), longer);
  assert.equal(bodyOf({ activity: "needs", said: "It’s dry until six.", yes: tapped }).sub, "He’s asked you on your phone.");
  assert.equal(bodyOf({ activity: "needs", yes: typed }).sub, "He’s asked you where he runs.");
});

test("while he listens, his question is there rather than what was heard before it", () => {
  const before = { ...heard, ageMs: 9_000 };
  const asked = bodyOf({ activity: "listening", heard: before, said: "Do you want the 08:48 instead?", saidAgeMs: 500 });
  assert.deepEqual([asked.sub, asked.rows], ["Do you want the 08:48 instead?", [["Heard by", "the hub’s mic"], ["To stop", "say “never mind”"]]]);
  assert.equal(bodyOf({ activity: "listening", heard: before, said: "It’s dry until six.", saidAgeMs: 500 }).sub, "", "an answer asks nothing, and the old words aren’t what he’s hearing now");
  assert.equal(bodyOf({ activity: "listening", heard: before, said: "Reminder: ring the dentist.", saidAgeMs: 500, answers: ["done"] }).sub, "Reminder: ring the dentist.");
  assert.equal(bodyOf({ activity: "listening", heard: { ...heard, ageMs: 100 }, said: "Do you want the 08:48?", saidAgeMs: 5_000 }).sub, "“What’s on tomorrow?”");
});

test("over a page, what he's waiting on an answer to and how to give it", () => {
  const now = (/** @type {Record<string, any>} */ more) => askingNow({ ...base, ...more });
  assert.deepEqual(now({ activity: "needs", said: "I want to turn the projector on.", yes: room }), { text: "I want to turn the projector on.", hint: "Say “yes, go ahead”" });
  assert.deepEqual(now({ activity: "needs", said: "It’s dry until six.", yes: tapped }), { text: "Jarvis needs a yes or no.", hint: "Tap yes or no on your phone" });
  assert.deepEqual(now({ activity: "needs", yes: typed }), { text: "Jarvis needs a yes or no.", hint: "Type yes where he runs" });
  assert.deepEqual(now({ activity: "needs", said: "Restart Jellyfin, sir?" }), { text: "Restart Jellyfin, sir?", hint: null }, "an older Jarvis");
  assert.deepEqual(now({ activity: "listening", said: "Shall I?", saidAgeMs: 0 }), { text: "Shall I?", hint: null });
  assert.deepEqual(now({ activity: "waiting", said: "Reminder: ring the dentist.", saidAgeMs: 30_000, answers: ["done"] }), { text: "Reminder: ring the dentist.", hint: null });
  for (const over of [{ activity: "waiting", said: "Shall I?", saidAgeMs: 0 }, { activity: "speaking", said: "Shall I?", saidAgeMs: 0 }, { activity: "listening", said: "It’s dry.", saidAgeMs: 0 }, { activity: "needs", running: false }]) assert.equal(now(over), null, JSON.stringify(over));
  assert.equal(askingNow(null), null);
});

/** @param {any} page @param {string} tab @param {Record<string, any>} [more] @returns {any} */
const resting = (page, tab, more = {}) => {
  const body = page.tabs.find((/** @type {any} */ one) => one.id === tab).body;
  return { t: 6, tab, from: tab, e: 1, a: 1, draw: body.draw, draws: Object.fromEntries(page.tabs.map((/** @type {any} */ one) => [one.id, one.body?.draw ?? null])), body, page, flip: false, pick: null, still: false, spin: 0, look: null, ...more };
};

test("at rest each thing he's doing moves only round its own middle, never under the ring in the corner, and wider when four things are being looked at", () => {
  /** @param {string} name @returns {any} */
  const box = (name) => look.moves?.(resting(/** @type {Record<string, any>} */ (fixtures)[name], /** @type {Record<string, any>} */ (fixtures)[name].tabs[0].id));
  assert.deepEqual(box("full"), [786, 36, 1714, 964]);
  assert.deepEqual(box("waiting"), [786, 36, 1714, 964]);
  assert.deepEqual(box("muted"), [953, 203, 1547, 797]);
  assert.deepEqual(box("talking"), [710, 0, 1790, 1040]);
  assert.deepEqual(box("long"), [710, 0, 1790, 1040]);
  for (const name of ["asking", "tapping", "typing", "older"]) assert.deepEqual(box(name), [860, 20, 1640, 800], name);
  for (const name of ["thinking", "none", "phone"]) assert.deepEqual(box(name), [805, 260, 1695, 750], name);
  for (const name of ["four", "web"]) assert.deepEqual(box(name), [796, 260, 1704, 750], name);
  const many = structuredClone(fixtures.four);
  many.tabs[0].body.draw.things = Array.from({ length: 7 }, () => ({ name: "Calendar", state: "looking" }));
  const wide = look.moves?.(resting(many, "thinking")) ?? [0, 0, 0, 0];
  assert.ok(wide[0] <= thingAt(0, 7) - 34 && wide[2] >= thingAt(6, 7) + 34, String(wide));
  for (const name of Object.keys(fixtures)) assert.ok(box(name)[0] >= 132 + 96, name);
  assert.equal(look.moves?.(resting({ tabs: [{ id: "listening", body: { draw: { thing: "singing" } } }] }, "listening")), null);
});
