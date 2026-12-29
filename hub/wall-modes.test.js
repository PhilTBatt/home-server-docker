// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { applyLook, isModesPage, lookChanged, lookModes, lookNote, lookedPicture, modeLook, modeWords, modesView, readModeLooks, restMinutes, restsNow, whenWords } from "./wall-modes.js";
import { modeColours } from "./wall-logic.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

const fromTheApi = [
  { kind: "modes", mode: "gaming", since: "2026-11-29T21:40:00.000Z", until: null, held: 0 },
  { kind: "modes", mode: "bedtime", since: "2026-11-30T00:00:00.000Z", until: "2026-11-30T07:30:00.000Z", held: 3 },
];
const looksFromTheApi = { held: 0, sessions: { working: 1, waiting: 1 } };

const items = [
  { key: "server", label: "Server", value: "12/12", note: "all good", colour: "mint", needs: false },
  { key: "train", label: "Next train", value: "07:24", note: "on time", colour: "blue", needs: false },
  { key: "backup", label: "Backup", value: "3h ago", note: "fine", colour: "mint", needs: false },
  { key: "deals", label: "Deals", value: "2", note: "today", colour: "yellow", needs: false },
  { key: "reminder", label: "Reminder", value: "18:00", note: "Stretch", colour: "accent", needs: false },
  { key: "alerts", label: "Alerts", value: "1", note: "needs a look", colour: "warm", needs: true },
  { key: "music", label: "Now playing", value: "A song", note: "A band", colour: "accent", needs: false },
];

/**
 * @param {string | null} mode
 * @param {unknown} [modeLooks]
 * @param {string | null} [modeUntil]
 */
function picture(mode, modeLooks = { held: 0, sessions: null }, modeUntil = null) {
  return { mode, modeUntil, items, notes: { count: 2, days: ["2026-11-29", null] }, ...(modeLooks === "off" ? {} : { modeLooks }) };
}

const now = Date.parse("2026-11-29T22:00:00.000Z");

test("the API's real output is accepted: the modes page and the picture's mode look", () => {
  for (const page of fromTheApi) assert.ok(isModesPage(page), page.mode);
  assert.deepEqual(readModeLooks(looksFromTheApi), looksFromTheApi);
  assert.deepEqual(readModeLooks({ held: 4, sessions: null }), { held: 4, sessions: null });
});

test("bad pages and bad looks are refused", () => {
  const good = fromTheApi[1];
  for (const bad of [null, [], "modes", { ...good, kind: "mode" }, { ...good, mode: "party" }, { ...good, mode: null }, { ...good, since: "yesterday" }, { ...good, until: 5 }, { ...good, until: "2026-13-40T00:00:00Z" }, { ...good, held: -1 }, { ...good, held: 1.5 }, { ...good, held: 10000 }, { ...good, extra: 1 }, (({ held, ...rest }) => rest)(good)]) assert.equal(isModesPage(bad), false, JSON.stringify(bad));
  for (const bad of [null, {}, { held: 0 }, { held: "0", sessions: null }, { held: 0, sessions: { working: 1 } }, { held: 0, sessions: { working: 11, waiting: 0 } }, { held: 0, sessions: { working: 1, waiting: -1 } }, { held: 0, sessions: null, names: ["hub"] }, { held: 0, sessions: { working: 1, waiting: 0, names: ["hub"] } }]) assert.equal(readModeLooks(bad), null, JSON.stringify(bad));
});

test("with WALL_MODE_LOOKS off (no look in the picture) every mode keeps today's wall, untouched", () => {
  for (const mode of [...lookModes, null, "party"]) {
    const look = modeLook(picture(mode, "off"));
    assert.deepEqual(look, { mode: "normal", on: false, keep: null, fireflies: true, rest: false, note: null, hidePrivate: false }, String(mode));
    const before = picture(mode, "off");
    assert.equal(lookedPicture(before, look), before, "the very same picture");
    assert.deepEqual(lookNote(before, look, now), { text: "", warm: false });
    assert.equal(restMinutes(20, look), 20);
    assert.equal(restMinutes(null, look), null);
  }
  assert.equal(modeLook(null).on, false);
  assert.equal(modeLook(picture("gaming", { held: "lots", sessions: null })).on, false, "a look that doesn't pass the check is no look");
});

test("normal mode: everything on, as before", () => {
  const look = modeLook(picture("normal"));
  assert.deepEqual(look, { mode: "normal", on: true, keep: null, fireflies: true, rest: false, note: null, hidePrivate: false });
  const shown = picture("normal");
  assert.equal(lookedPicture(shown, look), shown);
});

test("gaming mode: low and quiet, only reminders, the music and anything that needs you on the orbit, no fireflies", () => {
  const look = modeLook(picture("gaming"));
  assert.deepEqual([look.mode, look.rest, look.fireflies, look.note], ["gaming", false, false, null]);
  const shown = lookedPicture(picture("gaming"), look);
  assert.deepEqual(shown.items.map((item) => item.key), ["reminder", "alerts", "music"]);
  assert.equal(shown.notes, null);
  assert.ok(shown.items.some((item) => item.needs), "an alert that needs you is never put away");
});

test("bedtime: everything as the bedtime look has it, with the held alerts counted in a corner", () => {
  const look = modeLook(picture("bedtime", { held: 3, sessions: null }));
  assert.deepEqual([look.keep, look.fireflies, look.rest, look.note], [null, true, false, "held"]);
  assert.deepEqual(lookNote(picture("bedtime", { held: 3, sessions: null }), look, now), { text: "3 alerts held for the morning", warm: false });
  assert.deepEqual(lookNote(picture("bedtime", { held: 1, sessions: null }), look, now).text, "1 alert held for the morning");
  assert.deepEqual(lookNote(picture("bedtime", { held: 0, sessions: null }), look, now).text, "Alerts that aren't urgent wait for the morning");
});

test("away: standby straight away, just Jarvis, with when you're back in the corner, and it never rests over his words", () => {
  const look = modeLook(picture("away"));
  assert.deepEqual([look.rest, look.fireflies, look.note], [true, false, "away"]);
  assert.equal(restMinutes(null, look), 0, "rests at once, even without WALL_STANDBY");
  assert.equal(restMinutes(20, look), 0);
  assert.equal(restsNow(true, look, false), true);
  assert.equal(restsNow(true, look, true), false, "a caption on the wall keeps it awake");
  assert.equal(restsNow(true, modeLook(picture("normal")), true), true, "standby's own rules are unchanged elsewhere");
  assert.equal(lookNote(picture("away"), look, now).text, "Away until you're back");
  assert.equal(lookNote(picture("away", { held: 0, sessions: null }, "2026-11-30T18:00:00.000Z"), look, now).text, "Away until tomorrow 18:00");
  assert.equal(lookNote(picture("away", { held: 0, sessions: null }, "2026-12-05T18:00:00.000Z"), look, now).text, "Away until Saturday 18:00");
  assert.equal(lookNote(picture("away", { held: 0, sessions: null }, "2026-11-29T23:30:00.000Z"), look, now).text, "Away until 23:30");
  assert.equal(lookNote(picture("away", { held: 0, sessions: null }, "2026-11-29T21:00:00.000Z"), look, now).text, "Away until you're back", "a time already gone isn't shown");
  assert.equal(lookNote(picture("away", { held: 0, sessions: null }, "soon"), look, now).text, "Away until you're back");
});

test("coding: Phil isn't sure yet, so the main wall is exactly as in normal mode", () => {
  const look = modeLook(picture("coding", looksFromTheApi));
  const normal = modeLook(picture("normal", looksFromTheApi));
  assert.deepEqual({ ...look, mode: "normal" }, normal);
  const shown = picture("coding", looksFromTheApi);
  assert.equal(lookedPicture(shown, look), shown, "the very same picture");
  assert.deepEqual(lookNote(shown, look, now), { text: "", warm: false }, "no sessions corner");
  assert.equal(lookChanged(normal, look), false);
  assert.match(modeWords.coding.rule, /Phil's call/);
});

test("the sessions corner is still there for when Phil decides: counts only, warm when one waits for you", () => {
  const look = { ...modeLook(picture("coding", looksFromTheApi)), note: /** @type {const} */ ("sessions") };
  assert.deepEqual(lookNote(picture("coding", looksFromTheApi), look, now), { text: "1 session working \u00b7 1 waiting for you", warm: true });
  assert.deepEqual(lookNote(picture("coding", { held: 0, sessions: { working: 3, waiting: 0 } }), look, now), { text: "3 sessions working", warm: false });
  assert.deepEqual(lookNote(picture("coding", { held: 0, sessions: { working: 0, waiting: 0 } }), look, now), { text: "No Claude Code sessions running", warm: false });
  assert.deepEqual(lookNote(picture("coding", { held: 0, sessions: null }), look, now), { text: "", warm: false }, "with SESSIONS off, no note");
});

test("guest: no fireflies, deals or reminders on the orbit; anything that needs you still shows", () => {
  const look = modeLook(picture("guest"));
  const shown = lookedPicture(picture("guest"), look);
  assert.deepEqual(shown.items.map((item) => item.key), ["server", "train", "backup", "alerts", "music"]);
  assert.equal(shown.notes, null);
  assert.equal(lookNote(picture("guest"), look, now).text, "");
});

test("guest: an item whose page is private now is off the orbit, even one that needs you; other modes keep their own plan", () => {
  const look = modeLook(picture("guest"));
  assert.deepEqual(lookedPicture(picture("guest"), look, ["music", "train"]).items.map((item) => item.key), ["server", "backup", "alerts"]);
  assert.deepEqual(lookedPicture(picture("guest"), look, ["alerts"]).items.map((item) => item.key), ["server", "train", "backup", "music"], "privacy wins in guest mode");
  assert.deepEqual(lookedPicture(picture("guest"), look, []).items.map((item) => item.key), ["server", "train", "backup", "alerts", "music"]);
  assert.deepEqual(lookedPicture(picture("gaming"), modeLook(picture("gaming")), ["music"]).items.map((item) => item.key), ["reminder", "alerts", "music"], "only guest mode hides private pages");
  const off = picture("guest", "off");
  assert.equal(lookedPicture(off, modeLook(off), ["music", "train"]), off, "with the looks off, the wall is as before");
});

test("in every mode an item that needs you stays on the orbit, and nothing the wall hasn't got is added", () => {
  for (const mode of lookModes) {
    const shown = lookedPicture(picture(mode), modeLook(picture(mode)));
    assert.ok(shown.items.some((item) => item.key === "alerts"), mode);
    assert.ok(shown.items.every((item) => items.includes(item)), mode);
  }
});

test("a change of look gives no sparks for cards coming back; the same look does", () => {
  assert.equal(lookChanged(modeLook(picture("gaming")), modeLook(picture("normal"))), true);
  assert.equal(lookChanged(modeLook(picture("normal")), modeLook(picture("bedtime"))), false);
  assert.equal(lookChanged(modeLook(picture("gaming", "off")), modeLook(picture("normal", "off"))), false, "off, a mode change is as it was");
});

test("the modes page: the six modes in the board's order with the hub's own colours, the one now marked, and when it started and ends", () => {
  const view = modesView(/** @type {import("./wall-modes.js").ModesPage} */ (fromTheApi[1]), Date.parse("2026-11-30T01:00:00.000Z"));
  assert.deepEqual(view.cards.map((card) => card.mode), ["normal", "bedtime", "away", "gaming", "coding", "guest"]);
  assert.deepEqual(view.cards.map((card) => card.colour), [modeColours.normal, modeColours.bedtime, modeColours.away, modeColours.gaming, modeColours.coding, modeColours.guest]);
  assert.deepEqual(view.cards.map((card) => card.delay), [-18, -15, -12, -9, -6, -3]);
  assert.deepEqual(view.cards.filter((card) => card.now).map((card) => card.mode), ["bedtime"]);
  assert.deepEqual([view.title, view.colour, view.line], ["Bedtime mode", modeColours.bedtime, "Since 00:00 \u00b7 until 07:30 \u00b7 3 alerts held for the morning"]);
  const gaming = modesView(/** @type {import("./wall-modes.js").ModesPage} */ (fromTheApi[0]), now);
  assert.deepEqual([gaming.title, gaming.line], ["Gaming mode", "Since 21:40"]);
  for (const mode of lookModes) {
    const words = modeWords[/** @type {import("./wall-modes.js").LookMode} */ (mode)];
    assert.ok(words.name.length <= 10 && words.rule.length <= 90 && words.wall.length <= 90, mode);
  }
  assert.match(modeWords.coding.rule, /Not decided/, "coding mode's look is still Phil's to decide, and says so");
  assert.equal(modeWords.away.rule, "Skips everything, and asks when you're coming back.", "the board's and Phil's words");
  assert.deepEqual(view.cards.map((card) => card.glow), [1, 0.5, 0.25, 0.8, 1, 1]);
});

test("the body gets the mode's ml- class only while the looks are on, through applyLook, which the wall's showLook uses", () => {
  /** @type {Set<string>} */
  const on = new Set(["phase-daytime"]);
  const classes = { toggle: (/** @type {string} */ name, /** @type {boolean} */ yes) => (yes ? on.add(name) : on.delete(name)) };
  applyLook(classes, modeLook(picture("gaming")));
  assert.deepEqual([...on].sort(), ["ml-gaming", "phase-daytime"]);
  applyLook(classes, modeLook(picture("bedtime")));
  assert.deepEqual([...on].sort(), ["ml-bedtime", "phase-daytime"]);
  applyLook(classes, modeLook(picture("bedtime", "off")));
  assert.deepEqual([...on], ["phase-daytime"], "off, no class at all");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const show = js.slice(js.indexOf("function showLook("), js.indexOf("function showModes("));
  assert.match(show, /applyLook\(document\.body\.classList, look\);/);
  assert.match(js.slice(js.indexOf("export function render()")), /showLook\(look, picture, now\);/);
  for (const line of js.split("\n").filter((one) => one.includes("lookedPicture(") && !one.includes("import"))) assert.match(line, /lookedPicture\([^\n]*, pages\.privateNow\)/, line);
});

/**
 * @param {string} css
 * @param {string} selector
 * @returns {string}
 */
function ruleFor(css, selector) {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, selector);
  return css.slice(at, css.indexOf("}", at));
}

test("bedtime is the dimmest look: the orbit, clock and top bar dimmer than gaming, Jarvis dimmer too, his moons out and paused", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  /** @param {string} rule */
  const dim = (rule) => Number(/filter: opacity\(([\d.]+)\)/.exec(rule)?.[1]);
  const bedtime = dim(ruleFor(css, "body.ml-bedtime .stage > .clock"));
  const gaming = dim(ruleFor(css, "body.ml-gaming .stage > .clock"));
  assert.ok(bedtime < gaming, `${bedtime} < ${gaming}`);
  assert.match(css, /body\.ml-bedtime \.stage > \.system,\nbody\.ml-bedtime \.stage > \.top,\nbody\.ml-bedtime \.stage > \.clock \{/);
  assert.ok(dim(ruleFor(css, "body.ml-bedtime .jarvis .label")) < dim(ruleFor(css, "body.ml-gaming .jarvis .label")));
  assert.match(css, /body\.ml-bedtime \.jarvis \.moons \{\n  opacity: 0;/);
  assert.match(css, /body\.ml-gaming \.jarvis \.moons,\nbody\.ml-bedtime \.jarvis \.moons \{\n  animation-play-state: paused;/);
});

test("the modes page's endless animations only fade layers of one colour each, never border-color, background or box-shadow", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const page = css.slice(css.indexOf(".mo-page {"), css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .mo-card::after"));
  const used = [...page.matchAll(/animation: (mo-[a-z]+) [^;]*infinite/g)].map((one) => one[1]);
  assert.deepEqual([...new Set(used)].sort(), ["mo-shine", "mo-turn", "mo-win"]);
  for (const name of used) {
    const at = css.indexOf(`@keyframes ${name} {`);
    const body = css.slice(at, css.indexOf("\n}\n", at));
    for (const property of body.match(/^\s+([a-z-]+):/gm) ?? []) assert.match(property.trim(), /^(?:opacity|transform):$/, `${name}: ${property.trim()}`);
  }
  assert.ok(!/@keyframes mo-(?:lit|tint|glow) /.test(css), "the old colour animations are gone");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.match(html, /<span id="mo-rings" class="mo-rings" aria-hidden="true"><\/span>/);
  assert.match(html, /<span id="mo-glows" class="mo-glows" aria-hidden="true"><\/span>/);
});

test("London times: today's clock, tomorrow, or the day", () => {
  assert.equal(whenWords("2026-11-29T23:30:00.000Z", now), "23:30");
  assert.equal(whenWords("2026-11-30T07:30:00.000Z", now), "tomorrow 07:30");
  assert.equal(whenWords("2026-06-01T06:00:00.000Z", Date.parse("2026-06-01T05:00:00.000Z")), "07:00", "summer time is London's");
});

test("the modes page is listed on the map of maps, reads its details, and every new class is the page's own", () => {
  assert.ok(pageGroups.some((group) => group.ids.includes("modes")));
  assert.ok(detailPages.includes("modes"));
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const page = html.slice(html.indexOf('<section id="modes"'), html.indexOf('<section id="card"'));
  for (const name of page.match(/class="([^"]+)"/g)?.flatMap((one) => one.slice(7, -1).split(" ")) ?? []) assert.match(name, /^mo-/, name);
  assert.match(html, /<p id="ml-note" class="ml-note" hidden><\/p>/);
  for (const name of css.match(/\.(?:mo|ml)-[a-z-]+/g) ?? []) assert.match(name, /^\.(?:mo-(?:page|head|by|title|cards|card|here|card-top|dot|name|tag|rule|wall|ring|rings|spin|moon|big|small|glow|glows|wall-kicker|says|say|say-name|say-wall|how|line|time|left)|ml-(?:note|warm|gaming|bedtime))$/, name);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n  \.mo-card::after,\n  \.mo-say,\n  \.mo-ring,\n  \.mo-spin,\n  \.mo-glow \{\n    animation: none;/);
  assert.match(css, /\.stage\.moded > \.jarvis/);
  assert.ok(!/\.caption|#caption/.test(css.slice(css.indexOf(".ml-note {"), css.indexOf(".mo-page {"))), "no mode's look touches Jarvis's caption");
});

test("tomorrow is the next London day when the clocks change", () => {
  assert.equal(whenWords("2026-10-26T09:00:00.000Z", Date.parse("2026-10-24T23:30:00.000Z")), "tomorrow 09:00");
  assert.equal(whenWords("2027-03-28T08:00:00.000Z", Date.parse("2027-03-27T23:30:00.000Z")), "tomorrow 09:00");
});

test("a time a week or more off, either way, says its date, and a nearer one only its day", () => {
  assert.deepEqual([-7, -6, 6, 7, 21].map((days) => whenWords(new Date(Date.parse("2026-11-29T09:00:00.000Z") + days * 86_400_000).toISOString(), Date.parse("2026-11-29T12:00:00.000Z"))), ["Sun 22 Nov 09:00", "Monday 09:00", "Saturday 09:00", "Sun 6 Dec 09:00", "Sun 20 Dec 09:00"]);
});
