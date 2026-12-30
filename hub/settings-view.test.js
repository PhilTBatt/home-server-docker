// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { iconNames } from "./icons.js";
import { openPage } from "./page-rig.js";
import { foundWords, groupIcon, hubDown, hubDownSays, isGeneralPage, keysApart, lineOf, linkWords, loadWords, queryOf, sameAnswer, settingsError, settingsLinks, shownGroups, titled, unreadable } from "./settings-view.js";

const row = (/** @type {Partial<import("./settings-view.js").GeneralRow>} */ more = {}) => ({ id: "office-days", name: "office days", value: "Tue and Thu", set: true, where: "Change OFFICE_DAYS in the hub's settings file on the server.", link: null, ...more });
const group = (/** @type {import("./settings-view.js").GeneralRow[]} */ rows, id = "day", name = "Your day") => ({ id, name, about: "The days and minutes the hub plans around", rows });
const page = () => ({ groups: [group([row(), row({ id: "walk", name: "the walk to the station", value: "12 minutes", where: "Change LEAVE_WALK_MINUTES in the hub's settings file on the server." })]), group([row({ id: "voice", name: "Jarvis's voice", value: "Jarvis keeps this himself", where: 'Say "set your volume to 60".' }), row({ id: "key-steam", name: "a key for Steam", value: "Not set", set: false, where: "STEAM_API_KEY in api/.env on the server." })], "sound", "Sound")] });

test("the page takes only the shape the hub sends: groups of rows of plain words, and a link only to one of three places it knows", () => {
  assert.equal(isGeneralPage(page()), true);
  for (const link of settingsLinks) assert.equal(isGeneralPage({ groups: [group([row({ link })])] }), true, link);
  for (const bad of [
    null,
    [],
    {},
    { groups: [] },
    { groups: [group([])] },
    { groups: [group([row({ id: "Office Days" })])] },
    { groups: [group([row({ name: "" })])] },
    { groups: [group([row({ value: "x".repeat(81) })])] },
    { groups: [group([row({ set: "yes" })])] },
    { groups: [group([row({ where: "" })])] },
    { groups: [group([row({ link: "https://evil.example/" })])] },
    { groups: [group([row({ link: "javascript:alert(1)" })])] },
    { groups: [group([row({ link: "//evil.example" })])] },
    { groups: [{ ...group([row()]), id: "Not An Id" }] },
    { groups: [{ ...group([row()]), about: "" }] },
  ]) assert.equal(isGeneralPage(bad), false, JSON.stringify(bad)?.slice(0, 120));
  const api = readFileSync(new URL("../api/src/modules/settings/general.ts", import.meta.url), "utf8");
  for (const link of settingsLinks) assert.ok(api.includes(`"${link}"`), `the hub sends ${link}`);
  assert.equal([...api.matchAll(/generalLinks = \{([^}]*)\}/g)][0][1].split(",").length, settingsLinks.length, "and no link this page would refuse");
});

test("the volume rows pass as numbers with their age, as a default, in quiet mode and as not known, and a volume sent as anything but words is refused", () => {
  const say = 'Say "set your volume to 60", or ask "what\'s your volume" to hear it.';
  const sound = (/** @type {unknown[]} */ values) => ({ groups: [group(values.map((value, index) => /** @type {import("./settings-view.js").GeneralRow} */ ({ id: ["voice", "alarm", "reminders"][index], name: "Jarvis's voice: volume", value, set: index === 0, where: say, link: null })), "sound", "Sound")] });
  for (const values of [
    ["60, sent 3 minutes ago", "37 (his default), sent 3 minutes ago", "41, sent just now"],
    ["25 in quiet mode, sent 15 minutes ago", "100 (his default), sent 1 minute ago", "0 in quiet mode, sent just now"],
    ["Not known: Jarvis last sent them over 15 minutes ago", "Not known: Jarvis hasn't sent his volumes yet", "Kept by Jarvis, who doesn't tell the hub"],
  ]) assert.equal(isGeneralPage(sound(values)), true, values.join(" | "));
  for (const values of [[60, "37", "41"], [{ level: 60, ageMs: 1000 }, "37", "41"], [["60"], "37", "41"], [null, "37", "41"], ["", "37", "41"], [`60, sent ${"9".repeat(80)} minutes ago`, "37", "41"]]) assert.equal(isGeneralPage(sound(values)), false, JSON.stringify(values).slice(0, 80));
  const api = readFileSync(new URL("../api/src/modules/settings/general.ts", import.meta.url), "utf8");
  for (const words of ["Not known: Jarvis last sent them over 15 minutes ago", "Not known: Jarvis hasn't sent his volumes yet"]) {
    assert.ok(api.includes(`"${words}"`), words);
    assert.equal(isGeneralPage(sound([words, words, words])), true);
  }
  assert.deepEqual(shownGroups(sound(["60, sent 3 minutes ago", "37 (his default), sent 3 minutes ago", "25 in quiet mode, sent just now"]).groups, "quiet").map((one) => one.rows.map((each) => each.id)), [["reminders"]], "a row's number and its words are searched like any other value");
});

test("the three walks pass as rows of minutes, set or not, with or without the change between trains, and a malformed one is refused", () => {
  const api = readFileSync(new URL("../api/src/modules/settings/general.ts", import.meta.url), "utf8");
  const hints = [...api.matchAll(/row\("(walk|train-change|tram-change)", "([^"]+)", [^\n]*?, (?:true|false), "([^"]+)"\)/g)].map(([, id, name, where]) => ({ id, name, where }));
  assert.deepEqual([...new Set(hints.map((one) => one.id))], ["walk", "train-change", "tram-change"]);
  assert.equal(hints.length, 7, "three ways the home walk reads, one for the train change and three for the tram");
  for (const hint of hints) assert.equal(isGeneralPage({ groups: [group([row({ id: hint.id, name: hint.name, value: "12 minutes", where: hint.where })])] }), true, hint.where);
  const walks = (/** @type {Partial<import("./settings-view.js").GeneralRow>[]} */ rows) => ({ groups: [group([row(), ...rows.map((one) => row({ where: hints[0].where, ...one }))])] });
  assert.equal(isGeneralPage(walks([{ id: "walk", name: "the walk from home to the station", value: "12 minutes" }, { id: "train-change", name: "the change between trains", value: "3 minutes" }, { id: "tram-change", name: "from the train to the tram", value: "8 minutes (not set)", set: false }])), true);
  assert.equal(isGeneralPage(walks([{ id: "walk", name: "the walk from home to the station", value: "Not used", set: false }, { id: "tram-change", name: "from the train to the tram", value: "Not used", set: false }])), true);
  for (const bad of [{ id: "train change", value: "3 minutes" }, { id: "train-change", value: /** @type {any} */ (3) }, { id: "train-change", value: "3 minutes", set: /** @type {any} */ (null) }, { id: "train-change", value: "3 minutes", where: "x".repeat(201) }, { id: "train-change", name: "x".repeat(61), value: "3 minutes" }, { id: "train-change", value: "3 minutes", link: "https://example.com/station" }]) assert.equal(isGeneralPage(walks([bad])), false, JSON.stringify(bad).slice(0, 80));
  assert.deepEqual(shownGroups(walks([{ id: "walk", name: "the walk from home to the station", value: "12 minutes" }, { id: "tram-change", name: "from the train to the tram", value: "6 minutes", where: hints[5].where }]).groups, "walk").map((one) => one.rows.map((each) => each.id)), [["walk", "tram-change"]], "searching walk finds the home walk and the tram row, whose hint mentions it");
});

test("search looks in a row's group, name, value and where it's changed, every word having to match", () => {
  assert.equal(queryOf("  Office   DAYS!! "), "office days");
  assert.deepEqual(shownGroups(page().groups, "").map((one) => one.rows.length), [2, 2]);
  assert.deepEqual(shownGroups(page().groups, "office").map((one) => one.rows.map((each) => each.id)), [["office-days"]]);
  assert.deepEqual(shownGroups(page().groups, "volume").map((one) => one.rows.map((each) => each.id)), [["voice"]], "the words that say where it's changed are searched too");
  assert.deepEqual(shownGroups(page().groups, "sound steam").map((one) => one.rows.map((each) => each.id)), [["key-steam"]], "the group's name counts");
  assert.deepEqual(shownGroups(page().groups, "jarviss voice").map((one) => one.rows.map((each) => each.id)), [["voice"]], "an apostrophe is dropped on both sides");
  assert.deepEqual(shownGroups(page().groups, "nothing like this"), []);
  assert.deepEqual([unreadable(""), unreadable("!!!"), unreadable("office!")], [false, true, false]);
  assert.deepEqual(shownGroups(page().groups, "!!!"), [], "something typed that the search can't read finds nothing, rather than everything");
  assert.deepEqual([foundWords(page().groups, ""), foundWords(shownGroups(page().groups, "office"), "office"), foundWords(shownGroups(page().groups, "minutes file"), "minutes file"), foundWords([], "zzz"), foundWords([], "!!!")], ["", "1 setting found.", "1 setting found.", "No setting matches that.", "No setting matches that."]);
});

test("the words are plain", () => {
  assert.deepEqual([titled("office days"), titled("Jarvis's voice")], ["Office days", "Jarvis's voice"]);
  assert.deepEqual(settingsLinks.map(linkWords), ["Open the Switches page", "Open its page", "Open Routines"]);
  assert.equal(settingsError({ error: "The Settings page is switched off" }, 404), "The Settings page is switched off");
  assert.equal(settingsError("<html>", 502), "the hub replied 502");
  assert.deepEqual([502, 503, 504].map((status) => loadWords("the settings", "<html>", status)), [hubDownSays, hubDownSays, hubDownSays], "a hub that's restarting is called that");
  assert.deepEqual([loadWords("the settings", "<html>", 500), loadWords("the switches", { error: "The Settings page is switched off" }, 404)], ["Couldn't load the settings: the hub replied 500.", "Couldn't load the switches: The Settings page is switched off."]);
  assert.deepEqual([hubDown(null), hubDown(500), hubDown(501), hubDown(505)], [false, false, false, false]);
  for (const [file, what] of [["settings.js", "the settings"], ["switches.js", "the switches"]]) assert.match(readFileSync(new URL(file, import.meta.url), "utf8"), new RegExp(`if \\(!response\\.ok\\) \\{\\n      message\\.textContent = loadWords\\("${what}", reply, response\\.status\\);`), file);
});

test("the Settings page draws with textContent only, makes one read and changes nothing but through his voice's own card, and the phone links to it only when the hub says it's on", () => {
  const script = readFileSync(new URL("./settings.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...script.matchAll(/fetch\(([^)]*)\)/g)].map(([, asked]) => asked), ['"/api/settings/general"'], "one read, and no POST, PUT or DELETE");
  assert.doesNotMatch(script, /method:/);
  assert.match(script, /link\.href = row\.link;/, "a link is only ever one the shape check let through");
  const html = readFileSync(new URL("./settings.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="settings\.js"><\/script>/);
  assert.match(html, /Only Jarvis's voice, and how he says a word, are changed from this page\. Once you've changed the hub's settings file, restart the hub on the server: docker compose up -d api, in ~\/docker\. A key is never shown\./);
  assert.doesNotMatch(html, /<script(?! type="module" src="settings\.js")/, "no inline script, so it runs under the hub's content security policy");
  assert.doesNotMatch(html, / style="| on[a-z]+="/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /settingsLink\.hidden = features\.settingsGeneral !== true;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<p id="settings-link" hidden><a class="row door" href="settings\.html">/);
  const switches = readFileSync(new URL("./switches.js", import.meta.url), "utf8");
  assert.doesNotMatch(switches, /settings\/general/, "the Switches page and the Settings page are two pages, each with its own read");
});

test("each part of Settings says its answer on its tile, with a volume or a day where there's one", () => {
  const told = (/** @type {string} */ value) => group([row({ id: "voice", value }), row({ id: "alarm", value: "50 (his default), sent just now" })], "sound", "Sound");
  assert.equal(lineOf(told("60, sent just now")), "Volumes 60, 50");
  assert.equal(lineOf(told("Not known")), "Not known");
  assert.equal(lineOf(page().groups[0]), "Office days: Tue and Thu");
  assert.equal(lineOf(group([row({ id: "routines", name: "routines", value: "2 saved, of 20 at most" })], "does")), "Routines: 2 saved");
  assert.equal(lineOf(group([row(), row()], "waiting")), "2 parts waiting");
  assert.equal(lineOf(group([row({ value: "11 pages" })], "guest")), "11 pages");
  const keys = group([row({ id: "knows" }), row({ id: "key-a", value: "Not set", set: false }), row({ id: "key-b", value: "Set" }), row({ id: "key-c", value: "Half set", set: false })], "privacy");
  assert.equal(lineOf(keys), "1 of 3 keys set, 1 half set");
  assert.deepEqual([keysApart(keys).there.map((one) => one.id), keysApart(keys).missing.map((one) => one.id)], [["knows", "key-b", "key-c"], ["key-a"]]);
  const waiting = row({ value: "Waiting", set: false, where: "Soon." });
  assert.deepEqual(sameAnswer(group([waiting, waiting])), { value: "Waiting", where: "Soon." });
  for (const rows of [[waiting], [waiting, row()], [row(), row()], [waiting, { ...waiting, where: "Later." }], [waiting, { ...waiting, link: "switches.html" }]]) assert.equal(sameAnswer(group(rows)), null);
  assert.ok(["switches", "sound", "his-voice", "day", "does", "guest", "privacy", "waiting", "constructor"].every((id) => iconNames.includes(groupIcon(id))));
});

test("Settings opens as closed tiles; a tap opens one, how to change a row is behind it, and the keys that aren't set are folded with their number", async () => {
  const html = readFileSync(new URL("./settings.html", import.meta.url), "utf8");
  const soon = { value: "Waiting", set: false, where: "He sends them soon." };
  const general = { groups: [group([row()]), group([row({ id: "voice", ...soon }), row({ id: "alarm", ...soon })], "sound", "Sound"), group([row({ id: "key-a", name: "a key for A", value: "Set" }), row({ id: "key-b", name: "a key for B", value: "Not set", set: false })], "privacy", "Privacy and keys")] };
  const rig = await openPage({ html, script: "settings.js", replies: { "/api/settings/general": general } });
  const panel = (/** @type {string} */ id) => rig.page.querySelectorAll(".page-panel").find((one) => one.id === `settings-groups-${id}`);
  assert.deepEqual(["day", "sound", "privacy"].map((id) => panel(id)?.hidden), [true, true, true]);
  rig.page.querySelectorAll(".page-tile")[2].click();
  assert.equal(panel("privacy")?.hidden, false);
  assert.match(panel("day")?.querySelector("details")?.textContent ?? "", /^Office daysTue and ThuChange OFFICE_DAYS/);
  assert.equal(panel("sound")?.textContent, "WaitingHe sends them soon.", "the same answer for all of them is said once");
  assert.equal(panel("privacy")?.querySelector(".settings-missing summary")?.textContent, "1 not set");
  rig.byId("settings-query").value = "not set";
  rig.byId("settings-query").dispatchEvent({ type: "input", bubbles: true });
  assert.deepEqual([rig.page.querySelectorAll(".page-tile").length, rig.page.querySelectorAll(".settings-missing").length, rig.page.querySelectorAll(".settings-name").map((one) => one.textContent)], [0, 0, ["A key for B"]], "a search never leaves what it found folded away");
  assert.equal(rig.page.querySelector(".settings-row details")?.open, true, "and says where it's changed straight away");
  assert.equal(rig.page.querySelector(".page-found h2")?.textContent, "Privacy and keys");
});

test("a voice answer that comes late leaves the row that's open open, and the focus on it", async () => {
  const html = readFileSync(new URL("./settings.html", import.meta.url), "utf8");
  /** @type {(value: unknown) => void} */
  let answer = () => {};
  const voice = { jarvis: false, token: true, looking: false, state: "known", ageMs: 1000, engine: "kokoro", voices: null, pick: null, trouble: null, code: null, usage: null, words: null };
  const rig = await openPage({ html, script: "settings.js", replies: { "/api/settings/general": { groups: [group([row()])] }, "/api/voice": () => new Promise((resolve) => (answer = resolve)) } });
  rig.page.querySelector(".page-tile")?.click();
  const before = rig.page.querySelector(".settings-row details");
  const top = before?.querySelector("summary");
  top?.focus();
  if (before) before.open = true;
  before?.dispatchEvent({ type: "toggle" });
  answer(voice);
  await rig.settle();
  assert.equal(rig.page.querySelectorAll(".page-tile").length, 2, "the voice's tile came");
  const after = rig.page.querySelector(".settings-row details");
  assert.deepEqual([after === before, after?.open, rig.page.activeElement === after?.querySelector("summary")], [false, true, true]);
});
