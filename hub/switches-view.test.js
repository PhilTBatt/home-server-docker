// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { agoWords, countWords, flipWords, groupWords, isSettingsPage, queryOf, rowMatches, settingWord, settingsError, shownGroups, unreadable, valueWords } from "./switches-view.js";

const row = (/** @type {Partial<import("./switches-view.js").SettingRow>} */ more = {}) => ({ key: "REMINDERS", name: "reminders", value: "on", given: true, on: true, flip: null, say: null, ...more });
const group = (/** @type {import("./switches-view.js").SettingRow[]} */ rows, id = "day", name = "Your day") => ({ id, name, about: "The morning and reminders", on: rows.filter((one) => one.on).length, rows });
const page = () => ({
  flipping: "on",
  hub: { on: 2, off: 2, groups: [group([row({ flip: "switch-off-reminders", say: "reminders" }), row({ key: "COUNTDOWNS", name: "countdowns", value: "off", given: false, on: false })]), group([row({ key: "TRAM_RADAR", name: "trams on the map", value: "live" }), row({ key: "TRAMS", name: "the tram after the train", value: "off", on: false })], "trains", "Trains and maps")] },
  jarvis: { on: 1, off: 0, ageMs: 61_000, groups: [group([row({ key: "JARVIS_EARS", name: "ears", value: "wake" })], "talking", "Talking to him")] },
});

test("the page takes only the shape the hub sends: counts, groups and rows of plain words, and nothing that could be a key or markup", () => {
  assert.equal(isSettingsPage(page()), true);
  assert.equal(isSettingsPage({ ...page(), jarvis: null }), true);
  for (const word of ["wake-sleep", "PL", "ELC", "metoffice", "unset", "set", "x".repeat(16)]) assert.equal(isSettingsPage({ ...page(), hub: { on: 1, off: 1, groups: [group([row({ value: word })])] } }), true, word);
  const api = readFileSync(new URL("../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  assert.ok(api.includes(`export const settingWord = ${settingWord};`), "the hub's rule for a word it may send is this page's rule for a word it takes, to the letter");
  for (const bad of [
    null,
    [],
    { ...page(), flipping: "maybe" },
    { ...page(), hub: { on: 1, off: 1 } },
    { ...page(), hub: { on: -1, off: 1, groups: [] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ value: "a value with spaces" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ value: "sk-ant-0123456789abcdef" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ key: "reminders" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ name: "" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ value: "https://xbl.example/api" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ value: "x".repeat(17) })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ given: "yes" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ say: "" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ flip: "rm -rf" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [{ ...group([row()]), id: "Not An Id" }] } },
    { ...page(), jarvis: { on: 1, off: 0, groups: [] } },
  ]) assert.equal(isSettingsPage(bad), false, JSON.stringify(bad)?.slice(0, 120));
});

test("search looks in a switch's plain name, its name in the file, its category and the words shown for its value, every word having to match", () => {
  assert.equal(queryOf("  Train   ALERTS!! "), "train alerts");
  assert.equal(queryOf("x".repeat(100)).length, 40);
  const [day, trains] = page().hub.groups;
  assert.equal(rowMatches(trains.rows[0], trains, "tram"), true);
  assert.equal(rowMatches(trains.rows[0], trains, "tram radar"), true, "the name in the file, with spaces for its underscores");
  assert.equal(rowMatches(trains.rows[0], trains, "maps live"), true, "the category and the value");
  assert.equal(queryOf("Who's home?"), "whos home");
  assert.equal(rowMatches(row({ name: "who's home" }), day, queryOf("who's")), true, "an apostrophe is dropped on both sides");
  assert.equal(rowMatches(row({ name: "who\u2019s home" }), day, "whos"), true);
  assert.equal(rowMatches(day.rows[1], day, "off"), true, "off finds a switch shown as off (not set)");
  assert.equal(rowMatches(day.rows[1], day, "not set"), true, "the words on the screen can be searched");
  assert.equal(rowMatches(day.rows[1], day, "unset"), false, "a word the page never shows finds nothing");
  assert.equal(rowMatches(row({ key: "PHONE_INBOX", name: "answers sent to your phone", value: "off", on: false }), day, "on"), false, "on is matched as a whole word, so the on in phone doesn't count");
  assert.equal(rowMatches(trains.rows[0], trains, "on"), true, "trams on the map has the word on in its name, and it's on");
  assert.deepEqual([unreadable(""), unreadable("   "), unreadable("!!!"), unreadable("\u0442\u0440\u0430\u043c"), unreadable("tram!")], [false, false, true, true, false], "something typed that the search can't read finds nothing, rather than everything");
  assert.equal(rowMatches(trains.rows[0], trains, "tram reminders"), false);
  assert.equal(rowMatches(day.rows[0], day, ""), true);
  assert.deepEqual(shownGroups(page().hub.groups, "tram", "all").map((one) => [one.id, one.rows.map((each) => each.key)]), [["trains", ["TRAM_RADAR", "TRAMS"]]]);
  assert.deepEqual(shownGroups(page().hub.groups, "", "off").map((one) => one.rows.map((each) => each.key)), [["COUNTDOWNS"], ["TRAMS"]]);
  assert.deepEqual(shownGroups(page().hub.groups, "tram", "on").map((one) => one.rows.map((each) => each.key)), [["TRAM_RADAR"]]);
  assert.deepEqual(shownGroups(page().hub.groups, "nothing like this", "all"), [], "a category with nothing left isn't shown");
  const [narrow] = shownGroups(page().hub.groups, "", "off");
  assert.deepEqual([narrow.size, narrow.on, groupWords(narrow, true), groupWords({ ...day, size: 2 }, false)], [2, 1, "1 shown, 1 of 2 on", "1 of 2 on"], "the count beside a category is always the whole category's, whatever is shown");
});

test("the words are plain: no line reads as its default and not set, a hidden value only as set, and a switch Jarvis can flip says what to say", () => {
  assert.deepEqual(["on", "off", "live", "set"].map((value) => valueWords(row({ value }))), ["on", "off", "live", "set (not shown)"]);
  assert.deepEqual(["unset", "off", "once", "wake-sleep"].map((value) => valueWords(row({ value, given: false }))), ["not set", "off (not set)", "once (not set)", "wake-sleep (not set)"]);
  assert.equal(countWords({ on: 62, off: 41 }), "62 on, 41 off");
  assert.deepEqual([0, 59_000, 61_000, 600_000].map(agoWords), ["just now", "just now", "a minute ago", "10 minutes ago"]);
  assert.equal(flipWords(row()), "");
  assert.equal(flipWords(row({ flip: "switch-off-reminders", say: "reminders" })), 'It can be switched by asking Jarvis: say "switch off reminders".');
  assert.equal(flipWords(row({ key: "TALK", name: "talk to Jarvis from the phone", value: "off", on: false, flip: "switch-on-talk", say: "talk to Jarvis" })), 'It can be switched by asking Jarvis: say "switch on talk to Jarvis".', "by the name Jarvis knows, not the page's longer one");
  assert.equal(settingsError({ error: "The settings page is switched off" }, 404), "The settings page is switched off");
  assert.equal(settingsError("<html>", 502), "the hub replied 502");
});

test("the switches page draws with textContent only, changes nothing on the hub, and the phone links to it only when the hub says it's on", () => {
  const script = readFileSync(new URL("./switches.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^)]*)\)/g)].map(([, asked]) => asked), ['"/api/settings"'], "one read, and no POST, PUT or DELETE");
  assert.doesNotMatch(script, /method:/);
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="switches\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?! type="module" src="switches\.js")/, "no inline script, so it runs under the hub's content security policy");
  assert.doesNotMatch(html, / style="| on[a-z]+="/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /switchesLink\.hidden = features\.settings !== true;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<p id="switches-link" hidden><a class="sign-in-link" href="switches\.html">/);
});
