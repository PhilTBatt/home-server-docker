// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { foundWords, hubDown, hubDownSays, isGeneralPage, linkWords, loadWords, queryOf, settingsError, settingsLinks, shownGroups, titled, unreadable } from "./settings-view.js";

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
