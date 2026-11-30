import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { afterPress, deckFirstLook, countLine, deckButtonsFor, deckCatalog, deckIds, deckLayout, deckRequest, deckSizes, doneLine, isDeckView, isPressed, labelOf, mostLines, sizeLine } from "./deck.js";

const fixture = {
  keys: 15,
  model: "MK.2",
  columns: 5,
  rows: 3,
  buttons: ["back", "find-phone", "projector-on", "projector-off", "music-play-pause", "music-next", "timer-5", "timer-25", "mode-normal", "mode-bedtime", "mode-coding", "mode-gaming", "mode-guest", "mode-away", "page-today", "page-weather", "page-server", "page-music", "page-remember"],
  presses: { back: 1, "find-phone": 0, "projector-on": 0, "projector-off": 0, "music-play-pause": 0, "music-next": 2, "timer-5": 0, "timer-25": 0, "mode-normal": 0, "mode-bedtime": 0, "mode-coding": 0, "mode-gaming": 0, "mode-guest": 0, "mode-away": 0, "page-today": 0, "page-weather": 0, "page-server": 0, "page-music": 0, "page-remember": 0 },
  total: 3,
  most: [{ button: "music-next", presses: 2 }, { button: "back", presses: 1 }],
  since: "2026-11-29T12:00:00.000Z",
};
const allOn = { wall: true, findPhone: true, projector: true, spotify: true, reminders: true, modes: true };
const now = new Date("2026-11-29T12:00:00.000Z");

test("the API's real GET /deck reply, pasted from its shape test, is accepted", () => {
  assert.equal(isDeckView(fixture), true);
  assert.deepEqual(deckIds, fixture.buttons, "the phone page and the API list the same buttons in the same order");
});

test("isDeckView refuses a wrong size, an unknown button, bad counts and odd fields", () => {
  const bad = [
    null,
    [],
    { ...fixture, keys: 12 },
    { ...fixture, model: "XL" },
    { ...fixture, columns: 3 },
    { ...fixture, buttons: [...fixture.buttons, "run-chore"] },
    { ...fixture, buttons: "back" },
    { ...fixture, presses: { ...fixture.presses, back: -1 } },
    { ...fixture, presses: { ...fixture.presses, back: 1.5 } },
    { ...fixture, presses: { ...fixture.presses, nope: 1 } },
    { ...fixture, total: "3" },
    { ...fixture, most: [{ button: "back", presses: 0 }] },
    { ...fixture, most: Array.from({ length: 6 }, () => ({ button: "back", presses: 1 })) },
    { ...fixture, most: [{ button: "<b>", presses: 1 }] },
    { ...fixture, since: "soon" },
    { ...fixture, since: 5 },
  ];
  for (const value of bad) assert.equal(isDeckView(value), false, JSON.stringify(value).slice(0, 80));
  assert.equal(isDeckView({ ...fixture, since: null, most: [], total: 0 }), true);
  for (const size of deckSizes) assert.equal(isDeckView({ ...fixture, keys: size.keys, model: size.model, columns: size.columns, rows: size.rows }), true, size.model);
  assert.equal(isPressed({ button: "back", presses: 2, saved: true }), true);
  for (const value of [{ button: "nope", presses: 1, saved: true }, { button: "back", presses: -1, saved: true }, { button: "back", presses: 1 }]) assert.equal(isPressed(value), false);
});

test("every button has a short label, and only finding the phone, the projector off, guest and away ask first", () => {
  for (const one of deckCatalog) assert.ok(one.label.length >= 3 && one.label.length <= 14, one.id);
  assert.deepEqual(deckCatalog.filter((one) => one.ask !== null).map((one) => one.id), ["find-phone", "projector-off", "mode-guest", "mode-away"]);
  assert.equal(labelOf("music-next"), "Next song");
});

test("buttons are shown only while their switch is on, and a page key only when the wall lists that page", () => {
  assert.equal(deckButtonsFor(fixture, allOn, null).length, 19);
  assert.deepEqual(deckButtonsFor(fixture, {}, null), []);
  assert.deepEqual(deckButtonsFor(fixture, { modes: true }, null).map((one) => one.id), ["mode-normal", "mode-bedtime", "mode-coding", "mode-gaming", "mode-guest", "mode-away"]);
  const pages = deckButtonsFor(fixture, { wall: true }, ["server", "today", "music"]).map((one) => one.id);
  assert.deepEqual(pages, ["back", "page-today", "page-server", "page-music"]);
  assert.deepEqual(deckButtonsFor({ ...fixture, buttons: ["back"] }, allOn, null).map((one) => one.id), ["back"], "a button the API doesn't list isn't drawn");
});

test("the layout fills the keys in order, pads with blanks, and pages with a More key when there are more buttons than keys", () => {
  const all = deckButtonsFor(fixture, allOn, null);
  const fifteen = deckLayout(all, 15, 0);
  assert.deepEqual([fifteen.keys.length, fifteen.sheets, fifteen.keys[14]], [15, 2, { kind: "more", sheet: 0, sheets: 2 }]);
  const second = deckLayout(all, 15, 1);
  assert.deepEqual(second.keys.filter((key) => key.kind === "button").map((key) => key.kind === "button" && key.button.id), ["page-today", "page-weather", "page-server", "page-music", "page-remember"]);
  assert.equal(second.keys.filter((key) => key.kind === "empty").length, 9);
  assert.equal(deckLayout(all, 15, 2).sheet, 0, "More from the last page goes back to the first");
  const xl = deckLayout(all, 32, 0);
  assert.deepEqual([xl.keys.length, xl.sheets, xl.keys.filter((key) => key.kind === "empty").length], [32, 1, 13]);
  const mini = deckLayout(all, 6, 0);
  assert.deepEqual([mini.keys.length, mini.sheets], [6, 4]);
  assert.deepEqual(deckLayout(all.slice(0, 6), 6, 0).sheets, 1, "exactly six fit a Mini with no More key");
  assert.deepEqual(deckLayout([], 8, 0).keys.map((key) => key.kind), Array(8).fill("empty"));
});

test("each key asks the route the hub already has for it, and nothing else", () => {
  const byId = Object.fromEntries(deckCatalog.map((one) => [one.id, one]));
  const asked = (id, playing = null) => {
    const request = deckRequest(byId[id], now, playing);
    return [request.path, JSON.parse(request.body)];
  };
  assert.deepEqual(asked("back"), ["/api/wall/page/back", { by: "wand" }]);
  assert.deepEqual(asked("page-weather"), ["/api/wall/page", { page: "weather", by: "wand" }]);
  assert.deepEqual(asked("find-phone"), ["/api/phone/find", {}]);
  assert.deepEqual(asked("projector-on"), ["/api/projector/power", { on: true }]);
  assert.deepEqual(asked("projector-off"), ["/api/projector/power", { on: false }]);
  assert.deepEqual(asked("music-play-pause", true), ["/api/spotify/pause", {}]);
  assert.deepEqual(asked("music-play-pause", false), ["/api/spotify/play", {}]);
  assert.deepEqual(asked("music-play-pause", null), ["/api/spotify/play", {}]);
  assert.deepEqual(asked("music-next"), ["/api/spotify/next", {}]);
  assert.deepEqual(asked("timer-5"), ["/api/reminders", { text: "5 minute timer", at: "2026-11-29T12:05:00.000Z", timer: true }]);
  assert.deepEqual(asked("timer-25"), ["/api/reminders", { text: "25 minute timer", at: "2026-11-29T12:25:00.000Z", timer: true }]);
  for (const mode of ["normal", "bedtime", "coding", "gaming", "guest", "away"]) assert.deepEqual(asked(`mode-${mode}`), ["/api/mode", { mode, by: "phone" }]);
  for (const one of deckCatalog) assert.equal(deckRequest(one, now, null).method, "POST");
});

test("the done lines say what happened in plain words", () => {
  const byId = Object.fromEntries(deckCatalog.map((one) => [one.id, one]));
  assert.equal(doneLine(byId["page-today"], null), "Opened Today on the wall.");
  assert.equal(doneLine(byId["music-play-pause"], true), "Paused.");
  assert.equal(doneLine(byId["timer-25"], null), "Timer set for 25 minutes.");
  assert.equal(doneLine(byId["mode-guest"], null), "Switched to guest mode.");
});

test("the counts read as numbers only, with the most pressed and which real deck would hold what's been used", () => {
  assert.deepEqual(mostLines(fixture), ["Next song \u00b7 2", "Wall back \u00b7 1"]);
  assert.equal(countLine(fixture, () => "29 Nov"), "3 presses since 29 Nov.");
  assert.equal(countLine({ ...fixture, total: 0, since: null, most: [] }, () => "never"), "No presses counted yet. Each button you use is counted here, numbers only.");
  assert.equal(sizeLine(fixture), "You've used 2 different buttons: a Stream Deck Mini (6 keys) would hold them.");
  const nine = { ...fixture, presses: Object.fromEntries(fixture.buttons.map((id, index) => [id, index < 9 ? 1 : 0])) };
  assert.match(sizeLine(nine) ?? "", /9 different buttons: a Stream Deck MK\.2 \(15 keys\)/);
  assert.equal(sizeLine({ ...fixture, presses: { ...fixture.presses, back: 0, "music-next": 0 } }), null);
  const one = { ...fixture, presses: { ...fixture.presses, back: 0 } };
  assert.equal(sizeLine(one), "You've used 1 different button: a Stream Deck Mini (6 keys) would hold it.");
});

test("afterPress puts a press's count in and works out the total and most pressed again", () => {
  const after = afterPress(fixture, { button: "back", presses: 5 }, now);
  assert.deepEqual([after.total, after.most, after.since], [7, [{ button: "back", presses: 5 }, { button: "music-next", presses: 2 }], fixture.since]);
  const first = afterPress({ ...fixture, presses: { ...fixture.presses, back: 0, "music-next": 0 }, total: 0, most: [], since: null }, { button: "timer-5", presses: 1 }, now);
  assert.deepEqual([first.total, first.most, first.since], [1, [{ button: "timer-5", presses: 1 }], "2026-11-29T12:00:00.000Z"]);
  assert.equal(isDeckView(after), true);
});

test("with deck not in the features list the first look asks nothing and hides the tab, and with it listed it asks once", async () => {
  /** @type {string[]} */
  const asked = [];
  const view = { keys: 6, model: "Stream Deck Mini", columns: 3, rows: 2, buttons: ["back"], presses: {}, total: 0, most: [], since: null };
  const ask = /** @type {typeof fetch} */ (async (url) => (asked.push(String(url)), new Response(JSON.stringify(view), { status: 200 })));
  assert.deepEqual(await deckFirstLook(false, ask), { shown: false, view: null });
  assert.deepEqual(asked, []);
  const on = await deckFirstLook(true, ask);
  assert.equal(on.shown, true);
  assert.deepEqual(asked, ["/api/deck"]);
  const off = await deckFirstLook(true, /** @type {typeof fetch} */ (async () => new Response("{}", { status: 404 })));
  assert.deepEqual(off, { shown: false, view: null });
});

test("on a phone the 32 keys are 4 across, so each key is big enough to press, and wider screens keep the XL's 8 by 4", () => {
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.deck-cols-8 \{\n  grid-template-columns: repeat\(8, minmax\(0, 1fr\)\);/);
  const phone = /@media \(max-width: 480px\) \{\n((?:  .*\n|\n)*?)\}\n/.exec(css.slice(css.indexOf(".deck-cols-8 {")))?.[1] ?? "";
  assert.match(phone, /\.deck-cols-8 \{\n    grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
  assert.match(phone, /\.deck-cols-8 \.deck-key \{\n    border-radius: 12px;\n    font-size: 0\.64rem;/);
});
