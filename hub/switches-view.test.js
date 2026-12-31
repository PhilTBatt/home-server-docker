// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { useLimitSeconds } from "../api/src/modules/use/jobs.ts";
import { iconNames } from "./icons.js";
import { openPage, replied } from "./page-rig.js";
import { hubDownSays } from "./settings-view.js";
import { categoryIcon, sharedWhy, sharedWhyWords, stateWords, howAskSays, howDeskSays, howTapSays, howWords, jarvisCountWords, jarvisNotToldSays, jarvisSoonSays, keyNamer, whyWords, deskAfterSays, flipUnpickedMs, flipUnpickedSays, keptCopySays, keptStepsSays, putBackAgainSays, sameChanges, applyAsk, applyMost, applyWhatSays, askScrollWords, barWords, checkElsewhereSays, flipUnsureDetail, hiddenWaitingWords, canApply, changesOf, checkLoginSays, checkOddSays, checkRowOf, checkRowWords, checkUnreachedSays, generalWords, isCheckAnswer, keptWaiting, listWords, markWords, notPutBackSays, putBackSays, restoredWaiting, askedBeforeWords, runCheck, toggledWaiting, agoWords, askWords, countWords, createFlipGate, cutAfter, flipAnswerOf, flipAskedSays, flipDownSays, flipEndWords, flipFetchMs, flipGaveUpSays, flipGiveUpMs, flipGonesToEnd, flipIdOf, flipLoginSays, flipPollMs, flipPostMs, flipRunningSays, flipSlowMs, flipSlowSays, flipStep, flipUnknownDetail, flipUnknownSays, flipUnknownWaitMs, flipWhatSays, flipWords, runFlip, groupWords, isSettingsPage, queryOf, rowMatches, settingWord, settingsError, shownGroups, unreadable, valueWords, flipRequestId } from "./switches-view.js";

const row = (/** @type {Partial<import("./switches-view.js").SettingRow>} */ more = {}) => ({ key: "REMINDERS", name: "reminders", value: "on", given: true, on: true, flip: null, say: null, tap: false, warning: null, ...more });
const group = (/** @type {import("./switches-view.js").SettingRow[]} */ rows, id = "day", name = "Your day") => ({ id, name, about: "The morning and reminders", on: rows.filter((one) => one.on).length, rows });
const page = () => ({
  flipping: "on",
  tapping: false,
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
    { ...page(), tapping: "yes" },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ tap: 1 })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ warning: "" })])] } },
    { ...page(), hub: { on: 1, off: 1, groups: [group([row({ warning: "x".repeat(201) })])] } },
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
  assert.equal(rowMatches(row({ key: "WALL_MAP", name: "the map of the UK on the wall", value: "off", on: false }), group([], "pages", "Pages on the wall"), "on"), false, "on by itself asks what's on, so a name or a category with the word in it doesn't count");
  assert.equal(rowMatches(row({ key: "WALL_MAP", name: "the map of the UK on the wall", value: "off", on: false }), group([], "pages", "Pages on the wall"), "map on the wall"), true, "inside a longer search it's just a word");
  assert.deepEqual([rowMatches(trains.rows[0], trains, "on"), rowMatches(trains.rows[1], trains, "off"), rowMatches(trains.rows[0], trains, "off")], [false, true, false], "trams on the map is set to live, which isn't the word on; the tram after the train is off");
  assert.equal(rowMatches(day.rows[0], day, "on"), true);
  assert.deepEqual([unreadable(""), unreadable("   "), unreadable("!!!"), unreadable("\u0442\u0440\u0430\u043c"), unreadable("tram!")], [false, false, true, true, false], "something typed that the search can't read finds nothing, rather than everything");
  assert.equal(rowMatches(trains.rows[0], trains, "tram reminders"), false);
  assert.equal(rowMatches(day.rows[0], day, ""), true);
  assert.deepEqual(shownGroups(page().hub.groups, "tram", "all").map((one) => [one.id, one.rows.map((each) => each.key)]), [["trains", ["TRAM_RADAR", "TRAMS"]]]);
  assert.deepEqual(shownGroups(page().hub.groups, "", "off").map((one) => one.rows.map((each) => each.key)), [["COUNTDOWNS"], ["TRAMS"]]);
  assert.deepEqual(shownGroups(page().hub.groups, "tram", "on").map((one) => one.rows.map((each) => each.key)), [["TRAM_RADAR"]]);
  assert.deepEqual(shownGroups(page().hub.groups, "nothing like this", "all"), [], "a category with nothing left isn't shown");
  const [narrow] = shownGroups(page().hub.groups, "", "off");
  assert.deepEqual([narrow.size, narrow.on, groupWords(narrow, true), groupWords({ ...day, size: 2 }, false)], [2, 1, "1 shown, 1 of 2 on", "1 of 2 on"], "the count beside a category is always the whole category's, whatever is shown");
  assert.deepEqual([groupWords({ ...day, size: 2 }, false, 1), groupWords(narrow, true, 2), groupWords({ ...day, size: 2 }, false, 0)], ["1 of 2 on, 1 waiting", "1 shown, 1 of 2 on, 2 waiting", "1 of 2 on"], "a folded or filtered category says how many of its switches are waiting to change, shown or not");
  assert.deepEqual([hiddenWaitingWords(0), hiddenWaitingWords(1), hiddenWaitingWords(3)], ["", " 1 waiting change isn't shown by this search or filter.", " 3 waiting changes aren't shown by this search or filter."]);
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

test("the question says which way and what happens, with the warning the hub sent, and Not now is the button in front", () => {
  assert.deepEqual(askWords(row({ tap: true })), { button: "Switch off", question: "Switch off reminders?", what: flipWhatSays, warning: "", yes: "Yes, switch it off" });
  assert.deepEqual(askWords(row({ key: "ALERTS", name: "phone alerts when something's wrong", tap: true, warning: "The hub stops telling your phone when something's wrong." })).warning, "The hub stops telling your phone when something's wrong.");
  assert.deepEqual([askWords(row({ on: false, value: "off" })).button, askWords(row({ on: false, value: "off" })).question, askWords(row({ on: false, value: "off" })).yes], ["Switch on", "Switch on reminders?", "Yes, switch it on"]);
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  assert.match(html, /<button id="switches-ask-no" type="button" autofocus>Not now<\/button>\s*<button id="switches-ask-yes" type="button"><\/button>/, "Not now comes first and takes the focus, so Enter or a stray tap means no");
  assert.equal(flipIdOf({ id: "0123456789abcdef", job: "switch-on-reminders" }), "0123456789abcdef");
  for (const bad of [null, {}, { id: "../settings" }, { id: "0123456789ABCDEF" }, { id: 12 }]) assert.equal(flipIdOf(bad), null);
});

test("following a flip: waiting, running and a hub that's restarting all carry on, and only the hub's own list of switches says how it ended", () => {
  const done = (/** @type {number} */ exit, /** @type {string[]} */ output = []) => flipAnswerOf(200, { state: "done", exit, output });
  assert.deepEqual([flipAnswerOf(200, { state: "waiting" }), flipAnswerOf(200, { state: "running" })], [{ kind: "waiting" }, { kind: "running" }]);
  for (const [status, reply] of /** @type {[number | null, unknown][]} */ ([[null, null], [502, null], [503, "<html>"], [504, null], [200, null], [200, { state: "odd" }]])) assert.deepEqual(flipAnswerOf(status, reply), { kind: "down" }, `${status}`);
  assert.deepEqual([flipAnswerOf(500, { error: "x" }), flipAnswerOf(403, null)], [{ kind: "odd", status: 500 }, { kind: "odd", status: 403 }], "an answer that isn't the restart is never called one");
  assert.deepEqual(flipAnswerOf(200, { state: "done", output: ["it ended"] }), { kind: "done", exit: -1, last: "it ended" }, "a result with no exit code still ends the wait");
  assert.deepEqual([flipAnswerOf(401, { error: "x" }), flipAnswerOf(404, { error: "No chore with that id" })], [{ kind: "login" }, { kind: "gone" }]);
  assert.deepEqual(done(0, ["writing", "the API is back with REMINDERS=on", " "]), { kind: "done", exit: 0, last: "the API is back with REMINDERS=on" });
  assert.deepEqual(flipAnswerOf(200, { state: "refused", why: "not a job the runner knows" }), { kind: "stopped", why: "not a job the runner knows" });
  assert.deepEqual(flipAnswerOf(200, { state: "dropped", why: null }), { kind: "unpicked" });
  assert.equal(flipAnswerOf(200, { state: "refused", why: "y".repeat(500) }).kind === "stopped" && /** @type {{ why: string }} */ (flipAnswerOf(200, { state: "refused", why: "y".repeat(500) })).why.length, 200);
  const walk = [{ kind: "waiting" }, { kind: "running" }, { kind: "down" }, { kind: "down" }, { kind: "down" }, { kind: "running" }].map((answer, at) => flipStep(/** @type {import("./switches-view.js").FlipAnswer} */ (answer), at * 2000));
  assert.deepEqual(walk.map((step) => step.say), [flipAskedSays, flipRunningSays, flipDownSays, flipDownSays, flipDownSays, flipRunningSays]);
  assert.ok(walk.every((step) => step.end === "no"), "three failed reads in a row are the restart, not an ending");
  assert.deepEqual(flipStep(done(0), 30_000), { say: "", end: "read", detail: "" }, "a chore that says it's done isn't believed until the switches are read back");
  assert.deepEqual(flipStep(done(70), 30_000), { say: "", end: "read", detail: putBackSays });
  assert.equal(putBackSays, "The hub didn't come back healthy, so its settings file was put back as it was.");
  assert.equal(flipStep(done(69), 30_000).detail, notPutBackSays);
  assert.equal(notPutBackSays, `The hub couldn't put its settings file back, and the runner kept a copy of the old one beside it. ${keptStepsSays}`);
  assert.match(keptStepsSays, /^At the desk, from ~\/docker: open api\/\.env in VS Code .*, then delete the copy with rm api\/\.env\.kept\.\*, then recreate the API with docker compose up -d api\. Until the copy is gone, every list from this page is refused\.$/);
  assert.deepEqual(flipStep(done(67, ["REMINDERS isn't in api/.env exactly once"]), 30_000).detail, "REMINDERS isn't in api/.env exactly once");
  assert.equal(flipStep(done(66, ["api/.env isn't a plain file, so nothing was changed"]), 30_000).detail, "Api/.env isn't a plain file, so nothing was changed", "the runner's line starts with a capital, as it follows a full stop");
  const kept = "a copy of api/.env from a run that didn't finish is beside it (its name starts .env.kept.), so nothing was changed: check api/.env is as you want it, then delete the copy";
  assert.equal(flipStep(done(68, [kept]), 30_000).detail, keptCopySays, "a leftover copy gets the steps, in order");
  assert.equal(keptCopySays, "A copy of api/.env from an earlier run that didn't finish is still beside it, so the runner won't take a list. At the desk, from ~/docker: open api/.env and the copy (its name starts api/.env.kept.) in VS Code, the copy being the file as it was before that run, and make api/.env as you want it; then delete the copy with rm api/.env.kept.*, then recreate the API with docker compose up -d api. Until the copy is gone, every list from this page is refused.", "a leftover copy from an earlier run gets its own steps: that run's lines, not this list's");
  assert.equal(flipStep(done(68, ["couldn't keep a copy of api/.env, so nothing was changed"]), 30_000).detail, "Couldn't keep a copy of api/.env, so nothing was changed");
  assert.deepEqual(flipStep({ kind: "gone" }, 30_000, flipGonesToEnd), { say: "", end: "read", detail: "" }, "a hub that's forgotten the chore after its restart: read the switches");
  assert.deepEqual([flipStep({ kind: "gone" }, 4_000, 1), flipStep({ kind: "gone" }, 6_000, flipGonesToEnd - 1)], [{ say: flipRunningSays, end: "no", detail: "" }, { say: flipRunningSays, end: "no", detail: "" }], "one or two in a row is the moment the runner is picking it up, not an ending");
  assert.equal(flipStep({ kind: "odd", status: 500 }, 4_000).say, "The hub answered 500 when asked how it's going. Still checking.");
  assert.equal(flipStep({ kind: "stopped", why: "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?" }, 130_000).say, "It wasn't changed: the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?", "no full stop after a question mark");
  assert.deepEqual(flipStep({ kind: "unpicked" }, 120_000), { say: flipUnpickedSays, end: "stop", detail: "" }, "the hub dropped it: nothing ran");
  assert.equal(flipUnpickedSays, "The server's runner didn't pick this up within 2 minutes, so nothing changed. It may have been busy with another job, or couldn't tell whether the hub is locked down, so try again in a few minutes. If it keeps happening, at the desk systemctl is-active \"home-hub-runner@$USER.path\" should print active, and journalctl -u \"home-hub-runner@$USER\" says what the runner did.");
  assert.deepEqual(flipStep({ kind: "waiting" }, flipUnpickedMs), { say: flipUnpickedSays, end: "stop", detail: "" }, "still waiting after two and a half minutes: the runner refuses anything that old, so stop");
  assert.equal(flipUnpickedMs, 150_000);
  assert.deepEqual(flipStep({ kind: "waiting" }, flipUnpickedMs - 1), { say: `${flipAskedSays} ${flipSlowSays}`, end: "no", detail: "" });
  for (const kind of ["running", "down", "gone"]) assert.equal(flipStep(/** @type {import("./switches-view.js").FlipAnswer} */ ({ kind }), flipUnpickedMs, 1).end, "no", `${kind} keeps the longer wait`);
  assert.deepEqual([flipAnswerOf(200, { state: "dropped", why: "anything" }), flipAnswerOf(200, { state: "refused", why: "that job isn't on the runner's list" })], [{ kind: "unpicked" }, { kind: "stopped", why: "that job isn't on the runner's list" }]);
  assert.doesNotMatch(flipGaveUpSays, /restarting/, "giving up doesn't claim to know what the hub is doing");
  assert.deepEqual(flipStep({ kind: "login" }, 30_000), { say: flipLoginSays, end: "stop", detail: "" });
  assert.deepEqual(flipStep({ kind: "stopped", why: "the runner didn't pick it up within 2 minutes" }, 130_000), { say: "It wasn't changed: the runner didn't pick it up within 2 minutes.", end: "stop", detail: "" });
  assert.equal(flipStep({ kind: "down" }, flipSlowMs).say, `${flipDownSays} ${flipSlowSays}`);
  assert.equal(flipStep({ kind: "running" }, flipSlowMs - 1).say, flipRunningSays);
  assert.deepEqual(flipStep({ kind: "running" }, flipGiveUpMs), { say: flipGaveUpSays, end: "read", detail: flipGaveUpSays }, "after six minutes it stops checking, and still reads the switches once");
  assert.equal(flipStep(done(0), flipGiveUpMs + 1).end, "read");
  const asked = row({ tap: true, on: false, value: "off" });
  const after = (/** @type {boolean} */ on) => /** @type {import("./switches-view.js").SettingsPage} */ ({ ...page(), hub: { on: 1, off: 0, groups: [group([row({ on, value: on ? "on" : "off" })])] } });
  assert.equal(flipEndWords([asked], after(true), ""), "Reminders is on.");
  assert.equal(flipEndWords([asked], after(true), "ignored when it worked"), "Reminders is on.");
  for (const says of [notPutBackSays, keptCopySays]) assert.equal(flipEndWords([asked], after(true), says), `Reminders is on. ${says}`, "what's left to do at the desk is said even when the change went in");
  assert.equal(flipEndWords([asked], after(false), putBackSays), `Reminders is still off. ${putBackSays}`);
  assert.equal(flipEndWords([row({ tap: true })], after(true), ""), "Reminders is still on.");
  assert.equal(flipEndWords([row({ tap: true })], after(false), ""), "Reminders is off.");
  assert.equal(flipEndWords([asked], null, ""), "Couldn't read the switches back to check. Reload this page to see whether reminders is on.");
  assert.match(flipEndWords([row({ key: "GONE", tap: true })], after(true), ""), /^Couldn't find reminders/);
});

/**
 * @param {[number | null, unknown][]} answers
 * @param {{ after?: boolean | null, tick?: number }} [more]
 */
function flipWith(answers, more = {}) {
  /** @type {{ url: string, method: string, body: string, ms: number }[]} */
  const asked = [];
  /** @type {string[]} */
  const said = [];
  /** @type {number[]} */
  const waits = [];
  let clock = 0;
  let reads = 0;
  const left = [...answers];
  /** @type {import("./switches-view.js").FlipDeps} */
  const deps = {
    ask: async (url, init, ms) => {
      asked.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : "", ms });
      const [status, reply] = left.shift() ?? [null, null];
      return { status, reply };
    },
    wait: async (ms) => {
      waits.push(ms);
      clock += more.tick ?? ms;
    },
    now: () => clock,
    say: (text) => void said.push(text),
    read: async () => {
      reads += 1;
      const on = more.after === undefined ? true : more.after;
      return on === null ? null : /** @type {import("./switches-view.js").SettingsPage} */ ({ ...page(), hub: { on: 1, off: 0, groups: [group([row({ on, value: on ? "on" : "off" })])] } });
    },
  };
  return { deps, asked, said, waits, reads: () => reads };
}

const taken = /** @type {[number, unknown]} */ ([200, { id: "0123456789abcdef", job: "switch-on-reminders" }]);
const off = () => row({ tap: true, on: false, value: "off" });

test("a flip sends one POST with the switch and the way, follows the chore through the hub's restart, and ends on what the hub's own list says", async () => {
  const run = flipWith([taken, [200, { state: "waiting" }], [200, { state: "running" }], [null, null], [502, null], [200, { state: "running" }], [200, { state: "done", exit: 0, output: [] }]]);
  assert.equal(await runFlip(run.deps, [off()]), "Reminders is on.");
  assert.deepEqual(run.asked[0], { url: "/api/settings/flip", method: "POST", body: '{"changes":[{"key":"REMINDERS","on":true}]}', ms: flipPostMs });
  assert.deepEqual(run.asked.filter((one) => one.method !== "GET").length, 1, "one POST, however long the follow");
  assert.deepEqual(run.asked.slice(1).map((one) => [one.url, one.ms]), Array.from({ length: 6 }, () => ["/api/chores/0123456789abcdef", flipFetchMs]));
  assert.deepEqual(run.waits, Array.from({ length: 6 }, () => flipPollMs), "a wait before every look, so it can never spin");
  assert.deepEqual(run.said, ["Asking the hub to switch on reminders.", flipAskedSays, flipRunningSays, flipDownSays, flipDownSays, flipRunningSays]);
  assert.equal(run.reads(), 1, "the switches are read back once, at the end");
  const turnedOff = flipWith([taken, [200, { state: "done", exit: 0 }]], { after: false });
  assert.equal(await runFlip(turnedOff.deps, [row({ tap: true })]), "Reminders is off.");
  assert.equal(turnedOff.asked[0].body, '{"changes":[{"key":"REMINDERS","on":false}]}');
});

test("a flip that doesn't work says so plainly: refused at the door, put back, dropped, logged out, or never finishing", async () => {
  const refused = flipWith([[403, { error: "That didn't come from the hub's own page" }]]);
  assert.equal(await runFlip(refused.deps, [off()]), "Nothing was changed: That didn't come from the hub's own page.");
  assert.deepEqual([refused.asked.length, refused.reads(), refused.waits.length], [1, 0, 0], "a refusal ends it: nothing is followed");
  const putBack = flipWith([taken, [200, { state: "done", exit: 70, output: ["x"] }]], { after: false });
  assert.equal(await runFlip(putBack.deps, [off()]), `Reminders is still off. ${putBackSays}`);
  const dropped = flipWith([taken, [200, { state: "waiting" }], [200, { state: "dropped", why: "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?" }]]);
  assert.equal(await runFlip(dropped.deps, [off()]), flipUnpickedSays);
  const unpicked = flipWith([taken, ...Array.from({ length: 100 }, () => /** @type {[number, unknown]} */ ([200, { state: "waiting" }]))]);
  assert.equal(await runFlip(unpicked.deps, [off()]), flipUnpickedSays);
  assert.deepEqual([unpicked.asked.length, unpicked.reads()], [1 + flipUnpickedMs / flipPollMs, 0], "it stops at two and a half minutes, not six");
  assert.equal(dropped.reads(), 0);
  const loggedOut = flipWith([taken, [401, null]]);
  assert.equal(await runFlip(loggedOut.deps, [off()]), flipLoginSays);
  const never = flipWith([taken, ...Array.from({ length: 400 }, () => /** @type {[number, unknown]} */ ([200, { state: "running" }]))], { after: false });
  assert.equal(await runFlip(never.deps, [off()]), `Reminders is still off. ${flipGaveUpSays}`);
  assert.equal(never.asked.length, 1 + flipGiveUpMs / flipPollMs, "it stops asking after six minutes");
  assert.ok(never.said.includes(`${flipRunningSays} ${flipSlowSays}`));
  const noRead = flipWith([taken, [200, { state: "done", exit: 0 }]], { after: null });
  assert.equal(await runFlip(noRead.deps, [off()]), "Couldn't read the switches back to check. Reload this page to see whether reminders is on.");
});

test("a 404 while the runner is picking the chore up doesn't end the follow, three in a row does, and a lost answer to the flip itself is never called nothing changed", async () => {
  const gap = flipWith([taken, [200, { state: "waiting" }], [404, { error: "No chore with that id" }], [200, { state: "running" }], [404, null], [404, null], [200, { state: "done", exit: 0 }]]);
  assert.equal(await runFlip(gap.deps, [off()]), "Reminders is on.");
  assert.equal(gap.asked.length, 7, "it carried on past each short gap");
  const forgotten = flipWith([taken, [200, { state: "running" }], [null, null], [404, null], [404, null], [404, null], [200, { state: "running" }]], { after: true });
  assert.equal(await runFlip(forgotten.deps, [off()]), "Reminders is on.");
  assert.equal(forgotten.asked.length, 6, "three in a row after the restart: the hub has forgotten the chore, so its list of switches is the answer");
  const lost = flipWith([[null, null]], { after: false });
  assert.equal(await runFlip(lost.deps, [off()]), `Reminders is still off. ${flipUnknownDetail}`);
  assert.deepEqual([lost.said[1], lost.waits, lost.reads(), lost.asked.length], [flipUnknownSays, [flipUnknownWaitMs], 1, 1], "it waits, reads the switches, and doesn't send the flip again");
  const lostButDone = flipWith([[null, null]], { after: true });
  assert.equal(await runFlip(lostButDone.deps, [off()]), "Reminders is on.");
  for (const [status, reply] of /** @type {[number, unknown][]} */ ([[409, { error: "A chore is already waiting for the runner to pick it up" }], [409, { error: "REMINDERS is already on", key: "REMINDERS" }], [500, null], [502, null], [503, { error: "x" }]])) {
    const resent = flipWith([[status, reply]], { after: true });
    const end = await runFlip(resent.deps, [off()]);
    assert.equal(end, "Reminders is on.", `${status}: the answer a second copy of a request gets when the first was taken, so the switches are read and the truth said`);
    assert.deepEqual([resent.waits, resent.reads(), resent.asked.length], [[flipUnknownWaitMs], 1, 1], `${status}: it waits, reads, and doesn't send again`);
    assert.match(resent.said[1], /^The hub didn't take that just now: .+\. An earlier try may have gone through, so I can't tell yet\. Checking the switches in a moment\.$/);
    const notYet = flipWith([[status, reply]], { after: false });
    assert.equal(await runFlip(notYet.deps, [off()]), `Reminders is still off. ${flipUnsureDetail}`, `${status}: never "Nothing was changed" when it can't know`);
  }
  for (const status of [400, 401, 403, 404, 413, 415]) {
    const sure = flipWith([[status, { error: "no" }]]);
    assert.equal(await runFlip(sure.deps, [off()]), "Nothing was changed: no.", `${status} is a refusal a taken request never gets`);
    assert.deepEqual([sure.reads(), sure.waits.length], [0, 0]);
  }
  const noId = flipWith([[200, { ok: true }]], { after: false });
  assert.equal(await runFlip(noId.deps, [off()]), `Reminders is still off. ${flipUnknownDetail}`, "a 200 with no chore id isn't known to have done nothing either");
});

test("the gate: only a row the hub marked can be asked about, only a yes after a question sends, one at a time, and closing the question forgets it", () => {
  const gate = createFlipGate();
  assert.equal(gate.yes(), null, "a yes with no question sends nothing");
  assert.equal(gate.ask([row()]), false, "a row with no button can't be asked about");
  assert.equal(gate.ask([off(), row()]), false, "nor a list with one such row in it");
  assert.equal(gate.ask([]), false, "nor an empty list");
  assert.equal(gate.ask(Array.from({ length: applyMost + 1 }, (_, at) => row({ key: `SWITCH_${at}`, tap: true }))), false, "nor more than the most at once");
  assert.equal(gate.ask([off()]), true);
  assert.equal(gate.ask([row({ key: "ALERTS", tap: true })]), false, "one question at a time");
  gate.close();
  assert.deepEqual([gate.asking(), gate.yes(), gate.busy()], [null, null, false], "Not now, Escape or a tap outside: the yes button then does nothing");
  const list = [off(), row({ key: "ALERTS", tap: true })];
  assert.equal(gate.ask(list), true);
  list.push(row({ key: "MODES", tap: true }));
  assert.deepEqual(gate.yes()?.map((one) => one.key), ["REMINDERS", "ALERTS"], "the yes sends the list as it was when the question was asked, whatever's been marked since");
  assert.deepEqual([gate.busy(), gate.yes(), gate.ask([off()])], [true, null, false], "while one flip is under way a second yes or question is refused");
  gate.close();
  assert.equal(gate.busy(), true, "the question closing after a yes doesn't end the flip");
  gate.done();
  assert.deepEqual([gate.busy(), gate.ask([off()])], [false, true]);
});

test("the switches page draws with textContent only, a flip only ever starts from the gate's yes, and the phone links to it only when the hub says it's on", () => {
  const script = readFileSync(new URL("./switches.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(script, /method:|"POST"|\.click\(\)|keydown|keyup|keypress|askYes\.focus/, "the page's own script sends nothing but reads, presses no button for you and listens to no keys");
  assert.deepEqual([...script.matchAll(/(?:fetch|asked)\(("[^"]*")/g)].map(([, asked]) => asked).sort(), ['"/api/settings"', '"/api/settings"'], "its own requests are the two reads; the check is runCheck's, the flip and its follow are runFlip's");
  assert.match(script, /askNo\.addEventListener\("click", \(\) => ask\.close\(\)\);\nask\.addEventListener\("close", \(\) => gate\.close\(\)\);\nask\.addEventListener\("click", \(event\) => \{\n  if \(event\.target === ask\) ask\.close\(\);\n\}\);\naskYes\.addEventListener\("click", \(\) => \{\n  const rows = gate\.yes\(\);\n  ask\.close\(\);\n  if \(rows !== null\) void flip\(rows\);\n\}\);\napplyButton\.addEventListener\("click", \(\) => question\(\)\);/, "Not now, Escape and a tap outside only close; the yes button asks the gate");
  assert.equal([...script.matchAll(/\bflip\(/g)].length, 2, "flip is written once and called once");
  assert.equal([...script.matchAll(/gate\.yes\(\)/g)].length, 1);
  assert.match(script, /function question\(\) \{\n  if \(ask\.open \|\| !canApply\(waiting\.length, check, gate\.busy\(\)\) \|\| !gate\.ask\(waiting\)\) return;\n  const words = applyAsk\(waiting\);/, "a question only opens for a list the hub's check passed, and only if the gate takes it");
  assert.equal([...script.matchAll(/\bquestion\(/g)].length, 2, "the question is written once and opened from one place: Apply");
  assert.match(script, /function mark\(row\) \{\n  if \(gate\.busy\(\) \|\| ask\.open\) return;\n  const next = toggledWaiting\(waiting, row\);\n  if \(next === waiting\) return;\n  waiting = next;\n  status\(""\);\n  void recheck\(\);\n\}/, "a tap on a row only marks it, and every change to the list is checked with the hub");
  assert.match(script, /button\.addEventListener\("click", \(\) => mark\(row\)\);/, "a row's button marks; it never sends");
  assert.match(script, /  check = \{ state: "checking", answer: null, said: "" \};\n  render\(\);\n  const found = await runCheck\(asked, waiting\);\n  if \(mine !== checks\) return;\n  check = found;\n  render\(\);/, "Apply is off while the hub is asked, and an answer about an older list is dropped");
  assert.match(script, /  applyButton\.disabled = !canApply\(waiting\.length, check, gate\.busy\(\)\);/, "Apply can be pressed only when the check passed");
  assert.match(script, /  bar\.hidden = waiting\.length === 0;\n  barSays\.textContent = barWords\(waiting, check, gate\.busy\(\), sameChanges\(changesOf\(waiting\), putBack\), keyNamer\(page\)\);/);
  assert.match(script, /  recheckButton\.hidden = check\.state !== "blocked" && check\.state !== "failed";/);
  const css = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(css, /\.switches-bar-buttons button\[hidden\] \{\n  display: none;\n\}/, "the page gives its buttons a display of their own, which would otherwise show one that's marked hidden");
  assert.match(script, /clearButton\.addEventListener\("click", \(\) => \{\n  if \(gate\.busy\(\) \|\| ask\.open\) return;\n  waiting = \[\];\n  status\(""\);\n  void recheck\(\);\n\}\);/);
  assert.match(script, /if \(tapping && marked\) \{[^}]*const stuck = checkRowOf\(check, row\.key\);\n    if \(stuck !== null\) says\.push\(made\("span", "switches-warning small", checkRowWords\(stuck, row, keyNamer\(page\)\)\)\);[^]*?words\.append\(\.\.\.says\);/, "the warning goes under the row it's about");
  assert.ok(script.includes(`function question() {
  if (ask.open || !canApply(waiting.length, check, gate.busy()) || !gate.ask(waiting)) return;
  const words = applyAsk(waiting);
  askQuestion.textContent = words.question;
  askWhat.textContent = words.what;
  askWarning.textContent = words.warning;
  askWarning.hidden = words.warning === "";
  askList.replaceChildren(
    ...words.lines.map((line) => {
      const item = made("li", "", line.text);
      if (line.warning !== "") item.append(made("span", "switches-warning small", line.warning));
      return item;
    }),
  );
  askList.hidden = words.lines.length === 0;
  askScroll.hidden = true;
  askScroll.textContent = askScrollWords(words.lines.length);
  askYes.textContent = words.yes;
  try {
    ask.showModal();
    askNo.focus({ preventScroll: true });
    ask.scrollTop = 0;
    askScroll.hidden = ask.scrollHeight <= ask.clientHeight;
  } catch {
    gate.close();
  }
}`), "the question is drawn afresh from applyAsk every time: its heading, what happens, its warning, every line with its own warning, the yes; it opens at the top with Not now focused (Enter means no), says when the list runs past the screen, and is forgotten if it can't open");
  assert.equal([...script.matchAll(/ask(?:Question|What|Warning|List|Scroll|Yes)\.(?:textContent|hidden|replaceChildren|append)\b/g)].length, 10, "nothing else draws on the question");
  assert.equal(askScrollWords(20), "All 20 are listed below. Scroll down past the last one to reach the buttons.");
  assert.match(script, /const tapping = page !== null && page\.tapping && row\.tap;[^]*item\.append\(words, tapping \? flipButton\(row, marked, said\) : made/, "a button only where the hub says so");
  assert.match(script, /button\.disabled = gate\.busy\(\) \|\| \(!marked && toggledWaiting\(waiting, row\) === waiting\);/, "and none can be pressed while one flip is under way, or to mark more than the most");
  assert.match(script, /async function flip\(rows\) \{\n  try \{\n    keep\(waitingKey, null\);\n    keep\(askedKey, [^\n]*\n    render\(\);\n    const said = await runFlip\(/, "the buttons are redrawn disabled before anything is sent");
  assert.match(script, /\n    putBack = said\.includes\(putBackSays\) \? changesOf\(rows\) : \[\];\n    status\(said\);\n/, "a list that was put back is remembered, and any other ending forgets it");
  assert.match(script, /\} catch \{\n    status\("Something went wrong on this page/, "a fault in the page itself is said, not swallowed");
  assert.match(script, /const signal = cutAfter\(ms\);\n    const response = await fetch\(url, \{ \.\.\.more, \.\.\.\(signal === undefined \? \{\} : \{ signal \}\) \}\);/, "every request is cut off after its time, so a stalled one can't hold the buttons for ever");
  assert.match(script, /for \(let tries = 0; tries < 3; tries \+= 1\) \{/, "the read back is tried three times, since the hub has only just come back");
  assert.match(script, /if \(code === 200 && isSettingsPage\(reply\)\) \{\n      page = reply;\n      return reply;/, "and what it reads becomes what the page shows");
  assert.equal(typeof cutAfter(1000) === "object" && cutAfter(1000) instanceof AbortSignal, true);
  const real = AbortSignal.timeout;
  try {
    Object.defineProperty(AbortSignal, "timeout", { value: undefined, configurable: true, writable: true });
    assert.equal(cutAfter(1000), undefined, "a browser too old to cut a request off still sends it");
  } finally {
    Object.defineProperty(AbortSignal, "timeout", { value: real, configurable: true, writable: true });
  }
  assert.match(script, /\} finally \{\n    gate\.done\(\);\n    if \(page !== null\) waiting = keptWaiting\(page, waiting\);\n    void recheck\(\);\n  \}/, "and come back whatever happens, with only the marks that still mean something");
  assert.match(script, /async function recheck\(\) \{\n  keepWaiting\(\);\n  checks \+= 1;\n  const mine = checks;\n  if \(waiting\.length === 0\) \{\n    check = \{ state: "none", answer: null, said: "" \};\n    render\(\);\n    return;\n  \}/, "which redraws at once, before anything is asked");
  const view = readFileSync(new URL("./switches-view.js", import.meta.url), "utf8");
  assert.deepEqual([...view.matchAll(/method: "([A-Z]+)"/g)].map(([, method]) => method), ["POST", "POST"], "two POSTs in the whole page: the check, which changes nothing, and the flip");
  assert.deepEqual([...view.matchAll(/ask\("(\/api\/settings\/[a-z]+)", \{ method: "POST"/g)].map(([, url]) => url), ["/api/settings/check", "/api/settings/flip"]);
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="switches\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?! type="module" src="switches\.js")/, "no inline script, so it runs under the hub's content security policy");
  assert.doesNotMatch(html, / style="| on[a-z]+="/);
  assert.match(html, /<button id="switches-apply" type="button" disabled>Apply<\/button>/, "Apply starts off, until the hub's check has passed");
  assert.match(html, /<div id="switches-bar" class="switches-bar" hidden>/);
  assert.match(html, /<p id="switches-jarvis-only" class="small" hidden>Jarvis's switches are only shown here\. To change one, set it in his settings file on the server, then restart him\.<\/p>/, "the page says what it doesn't cover, but only once it can change anything, so with tapping off it's the page it was");
  assert.match(script, /  jarvisOnly\.hidden = !page\.tapping;/);
  assert.match(html, /<dialog id="switches-ask" class="switches-ask" aria-labelledby="switches-ask-question">\n      <h2 id="switches-ask-question"><\/h2>\n      <p id="switches-ask-what" class="small"><\/p>\n      <p id="switches-ask-scroll" class="switches-ask-scroll" hidden><\/p>\n      <p id="switches-ask-warning" class="switches-warning" hidden><\/p>\n      <ul id="switches-ask-list" class="switches-ask-list" hidden><\/ul>\n      <div class="switches-ask-buttons">/, "the buttons come after the whole list");
  const looks = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(looks, /\.switches-ask \{\n  max-height: calc\(100dvh - 2rem\);\n  overflow-y: auto;\n\}/, "a long question scrolls as a whole, so the yes is under the last line");
  assert.doesNotMatch(looks, /\.switches-ask-list \{[^}]*(max-height|overflow)/, "and the list isn't a box of its own that hides lines while the yes sits in view");
  assert.match(script, /    const every = whole\.find\(\(one\) => one\.id === group\.id\)\?\.rows \?\? group\.rows;\n    const marks = waiting\.filter\(\(one\) => every\.some\(\(row\) => row\.key === one\.key\)\)\.length;\n[^]*?line: groupWords\(group, narrowed, marks\)/, "a category's tile counts its waiting changes from all its switches, shown or not");
  assert.match(script, /  draw\(hubList, hub, narrowed, page\.hub\.groups\);/);
  assert.match(script, /  const hidden = waiting\.filter\(\(one\) => !\[\.\.\.hub, \.\.\.his\]\.some\(\(group\) => group\.rows\.some\(\(row\) => row\.key === one\.key\)\)\)\.length;\n  found\.textContent = narrowed \? `.*\$\{hiddenWaitingWords\(hidden\)\}` : "";/, "and a search or filter that hides a waiting change says so");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /switchesLink\.hidden = features\.settings !== true;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<p id="switches-link"><a class="row door" href="switches\.html">/);
});

const marked = () => [row({ tap: true, on: false, value: "off" }), row({ key: "ALERTS", name: "phone alerts when something's wrong", tap: true, warning: "The hub stops telling your phone when something's wrong." }), row({ key: "COUNTDOWNS", name: "countdowns", tap: true, on: false, value: "off", given: false })];
const found = (/** @type {Partial<import("./switches-view.js").CheckFound>} */ more = {}) => ({ missing: [], wrong: [], with: [], other: false, ...more });
/** @type {import("./switches-view.js").CheckState} */
const passed = { state: "ok", answer: { ok: true, rows: [], general: null }, said: "" };

test("the waiting list: a tap marks a row or takes it out, only a row with a button can be marked, 20 at most, and after the hub is read again only the marks that still mean something stay", () => {
  const [reminders, alerts, countdowns] = marked();
  assert.deepEqual(toggledWaiting([], reminders), [reminders]);
  assert.deepEqual(toggledWaiting([reminders], alerts), [reminders, alerts], "in the order tapped");
  assert.deepEqual(toggledWaiting([reminders, alerts], row({ tap: true, on: false })), [alerts], "a second tap takes it out, by the switch's name");
  const noButton = [reminders];
  assert.equal(toggledWaiting(noButton, row({ key: "CHORES" })), noButton, "a row with no button is never marked");
  const full = Array.from({ length: applyMost }, (_, at) => row({ key: `SWITCH_${at}`, tap: true }));
  assert.equal(toggledWaiting(full, reminders), full, "the list stops at the most the hub takes");
  assert.equal(toggledWaiting(full, full[3]).length, applyMost - 1, "though one can always be taken out");
  const hub = readFileSync(new URL("../api/src/modules/chores/chores.ts", import.meta.url), "utf8");
  assert.ok(hub.includes(`export const applyMost = ${applyMost};`), "the page's most is the hub's");
  assert.deepEqual(changesOf([reminders, alerts, countdowns]), [{ key: "REMINDERS", on: true }, { key: "ALERTS", on: false }, { key: "COUNTDOWNS", on: true }], "each change is the opposite of how the switch is now");
  assert.deepEqual([markWords(reminders), markWords(alerts)], ["Will switch on when you apply", "Will switch off when you apply"]);
  const after = (/** @type {import("./switches-view.js").SettingRow[]} */ rows, tapping = true) => /** @type {import("./switches-view.js").SettingsPage} */ ({ ...page(), tapping, hub: { on: 1, off: 1, groups: [group(rows)] } });
  const nowOn = row({ tap: true, on: true, value: "on" });
  assert.deepEqual(keptWaiting(after([nowOn, alerts]), [reminders, alerts]), [alerts], "one that changed is done with; one still as it was stays marked");
  assert.deepEqual(keptWaiting(after([reminders, alerts]), [reminders, alerts]), [reminders, alerts], "after a put-back every mark is still there to try again");
  assert.deepEqual(keptWaiting(after([{ ...reminders, tap: false }, alerts]), [reminders, alerts]), [alerts], "one the hub no longer offers a button for is dropped");
  assert.deepEqual(keptWaiting(after([alerts]), [reminders, alerts]), [alerts], "and one that's gone from the list");
  assert.deepEqual(keptWaiting(after([reminders, alerts], false), [reminders, alerts]), [], "if the hub stops taking taps at all, nothing stays marked");
  assert.equal(keptWaiting(after([{ ...reminders, name: "reminders, renamed" }]), [reminders])[0].name, "reminders, renamed", "what stays is the row as the hub now sends it");
});

test("the check's answer is taken only in its exact shape, and its warnings are plain sentences built from settings' names", () => {
  const blocked = { ok: false, rows: [{ key: "TRAINS", ...found({ missing: ["TRAINS_FROM", "TRAINS_TO"] }) }], general: null };
  assert.equal(isCheckAnswer({ ok: true, rows: [], general: null }), true);
  assert.equal(isCheckAnswer(blocked), true);
  assert.equal(isCheckAnswer({ ok: false, rows: [], general: found({ other: true }) }), true);
  for (const bad of [null, [], {}, { ok: true }, { ok: "yes", rows: [], general: null }, { ok: true, rows: [{ key: "TRAINS", ...found() }], general: null }, { ok: false, rows: [], general: null }, { ok: false, rows: [{ ...found() }], general: null }, { ok: false, rows: [{ key: "trains", ...found() }], general: null }, { ok: false, rows: [{ key: "TRAINS", ...found({ missing: ["a secret value"] }) }], general: null }, { ok: false, rows: [{ key: "TRAINS", ...found({ wrong: ["sk-ant-0123456789"] }) }], general: null }, { ok: false, rows: [{ key: "TRAINS", ...found({ with: ["https://example.invalid"] }) }], general: null }, { ok: false, rows: [{ key: "TRAINS", missing: [], wrong: [], with: [] }], general: null }, { ok: false, rows: [{ key: "TRAINS", ...found({ missing: "TRAINS_FROM" }) }], general: null }, { ok: false, rows: [], general: { missing: [1], wrong: [], with: [], other: false } }, { ok: false, rows: Array.from({ length: applyMost + 1 }, () => ({ key: "TRAINS", ...found() })), general: null }, { ok: false, rows: [{ key: "TRAINS", ...found({ missing: Array.from({ length: 61 }, () => "TRAINS_FROM") }) }], general: null }]) assert.equal(isCheckAnswer(bad), false, JSON.stringify(bad)?.slice(0, 120));
  assert.deepEqual([listWords([]), listWords(["A"]), listWords(["A", "B"]), listWords(["A", "B", "C"])], ["", "A", "A and B", "A, B and C"]);
  const trains = row({ key: "TRAINS", name: "train times", tap: true, on: false, value: "off" });
  assert.equal(checkRowWords(found({ missing: ["TRAINS_FROM", "TRAINS_TO"] }), trains), `Train times needs TRAINS_FROM and TRAINS_TO set first, in the hub's settings file on the server. ${deskAfterSays}`);
  const sets = row({ key: "WALL_PAGE_SETS", name: "page sets and slideshows", tap: true, on: false, value: "off" });
  assert.equal(checkRowWords(found({ wrong: ["WALL_PAGE_SETS"], with: ["WALL", "WALL_PREACT"] }), sets), `Page sets and slideshows doesn't fit with WALL and WALL_PREACT as they are now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`, "its own name isn't repeated as something it clashes with");
  const wall = row({ key: "WALL", name: "the wall", tap: true });
  assert.equal(checkRowWords(found({ wrong: ["WAND"] }), wall), `The wall doesn't fit with WAND as it is now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`);
  assert.equal(checkRowWords(found({ missing: ["NTFY_TOPIC"], wrong: ["SPEND"], with: ["SPEND", "ALERTS"] }), trains), `Train times needs NTFY_TOPIC set first, in the hub's settings file on the server. It doesn't fit with SPEND and ALERTS as they are now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`);
  assert.equal(checkRowWords(found({ wrong: ["WALL"] }), wall), `The hub wouldn't start with the wall switched off. That needs sorting out in the hub's settings file on the server first. ${deskAfterSays}`, "a problem with nothing else to name still says what it is");
  assert.equal(checkRowWords(found({ other: true }), trains), `The hub wouldn't start with train times switched on. That needs sorting out in the hub's settings file on the server first. ${deskAfterSays}`);
  assert.equal(generalWords(found({ wrong: ["TRAM_RADAR"], with: ["TRAMS", "TRAM_RADAR"] })), "Something else would stop the hub starting: look at TRAM_RADAR and TRAMS in the hub's settings file on the server first.");
  assert.equal(generalWords(found({ other: true })), "Something else would stop the hub starting. That needs looking at on the server first.");
  /** @type {import("./switches-view.js").CheckState} */
  const stuck = { state: "blocked", answer: blocked, said: "" };
  assert.deepEqual(checkRowOf(stuck, "TRAINS")?.missing, ["TRAINS_FROM", "TRAINS_TO"]);
  assert.equal(checkRowOf(stuck, "REMINDERS"), null);
  assert.equal(checkRowOf({ ...stuck, state: "checking" }, "TRAINS"), null, "an answer about an older list is never shown under a row");
  assert.equal(checkRowOf(passed, "TRAINS"), null);
});

test("the bar counts what's waiting and says where the check is up to, and Apply can only be pressed once the hub has said the list would start", () => {
  /** @type {import("./switches-view.js").CheckState} */
  const none = { state: "none", answer: null, said: "" };
  /** @type {import("./switches-view.js").CheckState} */
  const checking = { state: "checking", answer: null, said: "" };
  /** @type {import("./switches-view.js").CheckState} */
  const failed = { state: "failed", answer: null, said: checkUnreachedSays };
  /** @type {import("./switches-view.js").CheckState} */
  const one = { state: "blocked", answer: { ok: false, rows: [{ key: "TRAINS", ...found({ missing: ["TRAINS_FROM"] }) }], general: null }, said: "" };
  /** @type {import("./switches-view.js").CheckState} */
  const two = { state: "blocked", answer: { ok: false, rows: [{ key: "TRAINS", ...found({ missing: ["TRAINS_FROM"] }) }, { key: "WALL", ...found({ wrong: ["WAND"] }) }], general: found({ wrong: ["TRAM_RADAR"] }) }, said: "" };
  const trains = row({ key: "TRAINS", name: "train times", tap: true, on: false, value: "off" });
  const wall = row({ key: "WALL", name: "the wall", tap: true });
  const [reminders, alerts] = marked();
  assert.equal(barWords([reminders], checking, false), "1 change waiting. Checking the hub would start with it.");
  assert.equal(barWords([reminders, alerts, wall], checking, false), "3 changes waiting. Checking the hub would start with them.");
  assert.equal(barWords([reminders, alerts], passed, false), "2 changes waiting. Nothing changes until you apply.");
  assert.equal(barWords([reminders, alerts], passed, false, true), `2 changes waiting. ${putBackAgainSays}`, "the same list that was put back says so, and how to see why");
  assert.equal(putBackAgainSays, "This list stopped the hub starting last time, so its settings were put back as they were, and that failed start's log went with it. To find which switch did it, take one out and try again.", "the failed start's log is gone after a put-back, so the words never send him to it");
  assert.equal(barWords([reminders, alerts], checking, false, true), "2 changes waiting. Checking the hub would start with them.");
  assert.equal(deskAfterSays, "This check only sees the settings the hub started with, so after changing its settings file, restart the hub on the server (docker compose up -d api, in ~/docker), then Check again.");
  const was = [{ key: "REMINDERS", on: false }, { key: "ALERTS", on: true }];
  assert.deepEqual([sameChanges([...was].reverse(), was), sameChanges(was.slice(0, 1), was), sameChanges([{ key: "REMINDERS", on: true }, was[1]], was), sameChanges([], []), sameChanges(was, [])], [true, false, false, false, false]);
  assert.equal(barWords([reminders, trains], one, false), `2 changes waiting. Train times needs TRAINS_FROM set first, in the hub's settings file on the server. ${deskAfterSays} Or take it out.`, "with one stuck, the bar says the reason itself, since the row may be off the screen");
  assert.equal(barWords([reminders, trains, wall], two, false), "3 changes waiting. 2 can't go through yet: train times and the wall. The reason is under each one. Take them out, or fix them in the hub's settings file on the server and restart the hub there (docker compose up -d api, in ~/docker), then Check again. Something else would stop the hub starting: look at TRAM_RADAR in the hub's settings file on the server first.");
  assert.equal(barWords([reminders, alerts], { state: "blocked", answer: { ok: false, rows: [], general: found({ other: true }) }, said: "" }, false), `2 changes waiting. Something else would stop the hub starting. That needs looking at on the server first. ${deskAfterSays}`);
  assert.equal(barWords([reminders, alerts], one, false), "2 changes waiting.", "a warning about a switch that isn't in the list any more isn't shown");
  assert.equal(barWords([reminders, alerts], failed, false), `2 changes waiting. ${checkUnreachedSays}`);
  assert.equal(barWords([reminders], none, false), "1 change waiting.");
  const full = Array.from({ length: applyMost }, (_, at) => row({ key: `SWITCH_${at}`, tap: true }));
  assert.equal(barWords(full, passed, false), `${applyMost} changes waiting (${applyMost} is the most at once). Nothing changes until you apply.`);
  assert.deepEqual([barWords([reminders], passed, true), barWords([reminders, alerts], one, true)], ["Making this change now.", "Making these 2 changes now."], "while the changes are being made the bar says so, whatever the last check said");
  assert.equal(canApply(2, passed, false), true);
  for (const state of [none, checking, failed, one, two]) assert.equal(canApply(2, state, false), false, state.state);
  assert.equal(canApply(2, passed, true), false, "not while a flip is under way");
  assert.equal(canApply(0, passed, false), false, "not with nothing waiting");
  assert.equal(canApply(applyMost + 1, passed, false), false);
});

test("the check is one POST of the whole waiting list, and anything but a clean answer leaves Apply off with the reason", async () => {
  /** @type {{ url: string, method: string, body: string, ms: number }[]} */
  const sent = [];
  const asking = (/** @type {number | null} */ status, /** @type {unknown} */ reply) => /** @type {import("./switches-view.js").FlipDeps["ask"]} */ (async (url, init, ms) => (sent.push({ url, method: init?.method ?? "GET", body: typeof init?.body === "string" ? init.body : "", ms }), { status, reply }));
  const ok = { ok: true, rows: [], general: null };
  assert.deepEqual(await runCheck(asking(200, ok), marked()), { state: "ok", answer: ok, said: "" });
  assert.deepEqual(sent, [{ url: "/api/settings/check", method: "POST", body: '{"changes":[{"key":"REMINDERS","on":true},{"key":"ALERTS","on":false},{"key":"COUNTDOWNS","on":true}]}', ms: flipPostMs }]);
  const blocked = { ok: false, rows: [{ key: "REMINDERS", ...found({ missing: ["NTFY_TOPIC"] }) }], general: null };
  assert.deepEqual(await runCheck(asking(200, blocked), marked()), { state: "blocked", answer: blocked, said: "" });
  const elsewhere = { ok: false, rows: [{ key: "CHORES", ...found({ missing: ["X_Y"] }) }], general: null };
  assert.deepEqual(await runCheck(asking(200, elsewhere), marked()), { state: "failed", answer: null, said: checkElsewhereSays }, "a blocked answer that names none of the listed switches still gives a reason by the bar, and Check again");
  const partly = { ok: false, rows: [{ key: "CHORES", ...found() }, { key: "ALERTS", ...found() }], general: null };
  assert.equal((await runCheck(asking(200, partly), marked())).state, "blocked");
  const broad = { ok: false, rows: [{ key: "CHORES", ...found() }], general: found({ missing: ["X_Y"] }) };
  assert.equal((await runCheck(asking(200, broad), marked())).state, "blocked", "one with a general problem has its reason in the bar already");
  assert.deepEqual(await runCheck(asking(null, null), marked()), { state: "failed", answer: null, said: checkUnreachedSays });
  assert.deepEqual(await runCheck(asking(401, null), marked()), { state: "failed", answer: null, said: checkLoginSays });
  assert.deepEqual(await runCheck(asking(409, { error: "ALERTS is already off", key: "ALERTS" }), marked()), { state: "failed", answer: null, said: "The hub won't take this list: ALERTS is already off." });
  assert.deepEqual(await runCheck(asking(502, "<html>"), marked()), { state: "failed", answer: null, said: hubDownSays });
  for (const odd of [null, "ok", { ok: true }, { ok: true, rows: [{ key: "REMINDERS", ...found() }], general: null }, { ok: false, rows: [{ key: "REMINDERS", ...found({ missing: ["a value"] }) }], general: null }]) assert.deepEqual(await runCheck(asking(200, odd), marked()), { state: "failed", answer: null, said: checkOddSays }, "a 200 that isn't the answer's shape never lets Apply through");
  for (const state of [checkUnreachedSays, checkLoginSays, checkOddSays]) assert.ok(state.length > 20 && state.length < 120);
});

test("Apply asks one question that lists every change with its warning, and a list is sent whole and reported whole", async () => {
  const [reminders, alerts, countdowns] = marked();
  assert.deepEqual(applyAsk([reminders]), { question: "Switch on reminders?", what: flipWhatSays, warning: "", lines: [], yes: "Yes, switch it on" }, "a list of one is asked as a single flip always was");
  assert.equal(applyAsk([alerts]).warning, "The hub stops telling your phone when something's wrong.");
  assert.deepEqual(applyAsk([reminders, alerts, countdowns]), { question: "Make these 3 changes?", what: applyWhatSays, warning: "", lines: [{ text: "Switch on reminders", warning: "" }, { text: "Switch off phone alerts when something's wrong", warning: "The hub stops telling your phone when something's wrong." }, { text: "Switch on countdowns", warning: "" }], yes: "Yes, make all 3" });
  assert.match(applyWhatSays, /restarts itself once\. If it doesn't come back, every line is put back\./);
  const after = (/** @type {Record<string, boolean>} */ now) => /** @type {import("./switches-view.js").SettingsPage} */ ({ ...page(), hub: { on: 1, off: 1, groups: [group([reminders, alerts, countdowns].map((one) => ({ ...one, on: now[one.key] ?? one.on })))] } });
  const list = [reminders, alerts, countdowns];
  assert.equal(flipEndWords(list, after({ REMINDERS: true, ALERTS: false, COUNTDOWNS: true }), "ignored when it worked"), "All 3 are changed: reminders is on, phone alerts when something's wrong is off and countdowns is on.");
  assert.equal(flipEndWords(list, after({}), putBackSays), `None of the 3 changed. ${putBackSays}`);
  assert.equal(flipEndWords(list, after({ REMINDERS: true }), "the last line the chore printed"), "1 of 3 changed. Still as they were: phone alerts when something's wrong and countdowns. the last line the chore printed");
  assert.equal(flipEndWords(list, after({ REMINDERS: true, ALERTS: false }), ""), "2 of 3 changed. Still as it was: countdowns.");
  assert.equal(flipEndWords(list, null, putBackSays), `Couldn't read the switches back to check. ${putBackSays} Reload this page to see how the 3 changes ended.`);
  assert.equal(flipEndWords([reminders, row({ key: "GONE", name: "a switch that's gone", tap: true })], after({ REMINDERS: true }), ""), "1 of 2 changed. Still as it was: a switch that's gone.", "one the hub no longer lists counts as not changed");
  const run = flipWith([[200, { id: "0123456789abcdef", job: "switches-apply" }], [200, { state: "running" }], [null, null], [200, { state: "done", exit: 0, output: [] }]]);
  run.deps.read = async () => after({ REMINDERS: true, ALERTS: false, COUNTDOWNS: true });
  assert.equal(await runFlip(run.deps, list), "All 3 are changed: reminders is on, phone alerts when something's wrong is off and countdowns is on.");
  assert.deepEqual(run.asked[0], { url: "/api/settings/flip", method: "POST", body: '{"changes":[{"key":"REMINDERS","on":true},{"key":"ALERTS","on":false},{"key":"COUNTDOWNS","on":true}]}', ms: flipPostMs });
  assert.equal(run.asked.filter((one) => one.method !== "GET").length, 1, "one POST for the whole list");
  assert.equal(run.said[0], "Asking the hub to make 3 changes.");
  const refused = flipWith([[409, { error: "The hub wouldn't start with those changes", check: { ok: false, rows: [], general: null } }]]);
  assert.equal(await runFlip(refused.deps, list), "Nothing was changed: The hub wouldn't start with those changes.");
  const putBack = flipWith([[200, { id: "0123456789abcdef", job: "switches-apply" }], [200, { state: "done", exit: 70, output: ["x"] }]]);
  putBack.deps.read = async () => after({});
  assert.equal(await runFlip(putBack.deps, list), `None of the 3 changed. ${putBackSays}`);
});

test("the instructions are above the lists, and a row with no button says the hub's reason under its name, only on a page that can change anything", () => {
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  const script = readFileSync(new URL("./switches.js", import.meta.url), "utf8");
  assert.match(html, /<div id="switches-all" hidden>\n      <details class="fold page-help">\n        <summary>.*How to change one.*<\/summary>\n        <p id="switches-how" class="small"><\/p>/, "the instructions come first, folded, above the search and every list");
  assert.equal(html.match(/id="switches-how"/g)?.length, 1);
  assert.ok(html.indexOf('id="switches-how"') < html.indexOf('id="switches-hub"') && html.indexOf('id="switches-how"') < html.indexOf('id="switches-jarvis"'));
  assert.match(script, /\n  how\.textContent = howWords\(page\);\n/);
  const tapping = { ...page(), tapping: true };
  assert.deepEqual([howWords(tapping), howWords(page()), howWords({ ...page(), flipping: "off" }), howWords({ ...page(), flipping: "chores-off" })], [howTapSays, howAskSays, howDeskSays, howDeskSays]);
  assert.match(howTapSays, /^Tap the switches you want, then Apply: nothing changes until you say yes/);
  assert.ok(howTapSays.includes("A switch with no button says why."));
  assert.equal(howAskSays, "A switch that says so can be switched by asking Jarvis, who asks your yes first. Every other one is changed by hand on the server: set it in the hub's settings file, then restart the hub (docker compose up -d api, in ~/docker), or in Jarvis's, then restart him.", "with nothing tapped from the phone it says how it's done by hand");
  assert.equal(howDeskSays, "Nothing on this page changes a switch. They're changed by hand on the server: set one in the hub's settings file, then restart the hub (docker compose up -d api, in ~/docker), or in Jarvis's, then restart him.");
  const why = "Changed by hand, in the hub's settings file on the server.";
  assert.equal(whyWords(tapping, row({ why })), why);
  assert.equal(whyWords(tapping, row({ why, tap: true })), "", "a row with a button never also says it can't be changed");
  assert.equal(whyWords(tapping, row()), "", "a hub from before this sends no reason, and the row is as it was");
  assert.equal(whyWords(page(), row({ why })), "", "a page that changes nothing has no buttons to explain");
  assert.equal(isSettingsPage({ ...page(), hub: { on: 1, off: 1, groups: [group([row({ why })])] } }), true);
  for (const bad of ["", 5, null, "x".repeat(201)]) assert.equal(isSettingsPage({ ...page(), hub: { on: 1, off: 1, groups: [group([row({ why: /** @type {string} */ (bad) })])] } }), false, String(bad));
  assert.match(script, /\n  const why = page === null \? "" : whyWords\(page, row\);\n  if \(why !== "" && why !== shared\) words\.append\(made\("span", "switches-why small", why\)\);\n/, "the reason goes in the row it's about, as text");
  const api = readFileSync(new URL("../api/src/modules/settings/flip.ts", import.meta.url), "utf8");
  const reasons = [...api.matchAll(/\nexport const noTap[A-Za-z]+ = "([^"]+)";/g)].map(([, words]) => words);
  assert.equal(reasons.length, 5);
  for (const words of reasons) assert.equal(isSettingsPage({ ...page(), hub: { on: 1, off: 1, groups: [group([row({ why: words })])] } }), true, `the page takes the hub's reason: ${words}`);
});

test("Jarvis's switches not sent yet: just after the hub starts the page says they're on their way, and otherwise what it always said", () => {
  const none = { ...page(), jarvis: null };
  assert.equal(jarvisCountWords(page()), "1 on, 0 off, as he last told the hub a minute ago.");
  assert.equal(jarvisCountWords(none), jarvisNotToldSays);
  assert.equal(jarvisNotToldSays, "Jarvis hasn't told the hub his switches yet. He does when he's running, as long as he has his login for the hub (JARVIS_API_TOKEN).");
  assert.equal(jarvisCountWords({ ...none, jarvisSoon: true }), jarvisSoonSays);
  assert.equal(jarvisSoonSays, "Waiting for Jarvis to send them: the hub has only just started, and he does every few minutes.");
  assert.equal(jarvisCountWords({ ...page(), jarvisSoon: true }), "1 on, 0 off, as he last told the hub a minute ago.", "what he's sent always wins");
  assert.deepEqual([isSettingsPage({ ...none, jarvisSoon: true }), isSettingsPage({ ...none, jarvisSoon: false }), isSettingsPage({ ...none, jarvisSoon: "yes" })], [true, false, false]);
  const api = readFileSync(new URL("../api/src/modules/settings/general.ts", import.meta.url), "utf8");
  assert.ok(api.includes('export const jarvisTellsEvery = "every few minutes";') && jarvisSoonSays.includes("every few minutes"), "the phone's words and the hub's say the same wait");
  assert.match(readFileSync(new URL("./switches.js", import.meta.url), "utf8"), /\n  jarvisCount\.textContent = jarvisCountWords\(page\);\n/);
});

test("the check's warnings name each setting in plain words with its key in brackets, and a setting with no plain name by its key", () => {
  const named = keyNamer({ ...page(), hub: { on: 0, off: 3, groups: [group([row({ key: "TRAINS", name: "train times", on: false }), row({ key: "WALL", name: "the wall" })]), group([row({ key: "WALL_PREACT", name: "the wall's new drawing" })], "wall", "The wall")] } });
  assert.deepEqual([named("TRAINS"), named("WALL_PREACT"), named("TRAINS_FROM"), named("JARVIS_EARS")], ["train times (TRAINS)", "the wall's new drawing (WALL_PREACT)", "TRAINS_FROM", "JARVIS_EARS"], "only the hub's own switches have a plain name here");
  assert.equal(keyNamer(null)("TRAINS"), "TRAINS");
  const found = (/** @type {Partial<import("./switches-view.js").CheckFound>} */ more = {}) => ({ missing: [], wrong: [], with: [], other: false, ...more });
  const alerts = row({ key: "TRAIN_ALERTS", name: "morning train alerts to your phone", tap: true, on: false, value: "off" });
  const sets = row({ key: "WALL_PAGE_SETS", name: "page sets and slideshows", tap: true, on: false, value: "off" });
  assert.equal(checkRowWords(found({ missing: ["TRAINS_FROM"], with: ["TRAINS"] }), alerts, named), `Morning train alerts to your phone needs TRAINS_FROM set first, in the hub's settings file on the server. It doesn't fit with train times (TRAINS) as it is now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`);
  assert.equal(checkRowWords(found({ wrong: ["WALL_PAGE_SETS"], with: ["WALL", "WALL_PREACT"] }), sets, named), `Page sets and slideshows doesn't fit with the wall (WALL) and the wall's new drawing (WALL_PREACT) as they are now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`);
  assert.equal(checkRowWords(found({ missing: ["WALL", "WALL_TOKEN"] }), sets, named), `Page sets and slideshows needs the wall (WALL) and WALL_TOKEN set first, in the hub's settings file on the server. ${deskAfterSays}`, "what it needs is named the same way");
  assert.equal(checkRowWords(found({ wrong: ["WALL_PAGE_SETS"], with: ["WALL"] }), sets), `Page sets and slideshows doesn't fit with WALL as it is now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays}`, "without the page's names it says the keys, as before");
  assert.equal(generalWords(found({ wrong: ["TRAINS"], with: ["TRAINS_TO"] }), named), "Something else would stop the hub starting: look at train times (TRAINS) and TRAINS_TO in the hub's settings file on the server first.");
  const one = { state: /** @type {const} */ ("blocked"), answer: { ok: false, rows: [{ key: "TRAIN_ALERTS", ...found({ with: ["TRAINS"] }) }], general: found({ wrong: ["WALL"] }) }, said: "" };
  assert.equal(barWords([alerts], one, false, false, named), `1 change waiting. Morning train alerts to your phone doesn't fit with train times (TRAINS) as it is now: change them together, or sort it out in the hub's settings file on the server first. ${deskAfterSays} Or take it out. Something else would stop the hub starting: look at the wall (WALL) in the hub's settings file on the server first.`, "the bar says the same names as the row");
});

test("the restart's words say the wait the runner really gives the hub, and an unpicked list names the runner's other reasons", () => {
  const runner = readFileSync(new URL("../host/runner.sh", import.meta.url), "utf8");
  const apply = runner.slice(runner.indexOf("\napply_job() {\n"));
  const waits = [...apply.slice(0, apply.indexOf("\n}\n")).matchAll(/timeout --kill-after=15 (\d+) docker compose --ansi never up -d --no-deps --force-recreate --wait api/g)].map(([, seconds]) => Number(seconds));
  assert.deepEqual(waits, [120, 120], "the restart with the changes, then the one after putting them back");
  assert.equal(flipDownSays, `The hub is restarting: it's given ${waits[0] / 60} minutes to come back, and if it doesn't, its settings are put back. This page carries on by itself.`);
  assert.ok(flipGiveUpMs > (waits[0] + waits[1] + 30) * 1000, "the page keeps checking for longer than both restarts can take");
  assert.match(runner, /\n  unsure\)\n    say "the hub couldn't say it isn't locked down, so no chore runs and the requests are left as they are/, "the runner leaves a request alone while it can't tell about a lockdown");
  assert.match(runner, /say "another run is going, so this one leaves the requests to it"/, "and while another run has the lock");
  assert.match(flipUnpickedSays, /It may have been busy with another job, or couldn't tell whether the hub is locked down, so try again in a few minutes\./);
  assert.match(flipUnpickedSays, /systemctl is-active "home-hub-runner@\$USER\.path" should print active, and journalctl -u "home-hub-runner@\$USER" says what the runner did\.$/);
});

test("every flip carries a request id of its own in the header the hub reads, in the shape the hub takes, so a request the browser sends twice is answered once", async () => {
  /** @type {Record<string, string>[]} */
  const sent = [];
  const send = async () => {
    const run = flipWith([[409, { error: "The hub wouldn't start with those changes", check: { ok: false, rows: [], general: null } }]]);
    const ask = run.deps.ask;
    run.deps.ask = async (url, init, ms) => {
      sent.push(/** @type {Record<string, string>} */ (init?.headers ?? {}));
      return ask(url, init, ms);
    };
    await runFlip(run.deps, [off()]);
  };
  await send();
  await send();
  const hub = readFileSync(new URL("../api/src/modules/settings/flip.ts", import.meta.url), "utf8");
  const header = /^export const flipRequestHeader = "([a-z-]+)";$/m.exec(hub)?.[1] ?? "";
  const shape = /typeof given === "string" && \/(\^\[0-9a-f\]\{32\}\$)\/\.test\(given\)/.exec(hub)?.[1] ?? "no pattern found";
  assert.equal(header, "x-flip-request");
  assert.deepEqual(sent.map((headers) => Object.keys(headers)), [["content-type", header], ["content-type", header]]);
  for (const headers of sent) assert.match(headers[header], new RegExp(shape));
  assert.notEqual(sent[0][header], sent[1][header], "a new id for each flip, so only a true repeat matches");
  const ids = new Set(Array.from({ length: 200 }, () => flipRequestId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[0-9a-f]{32}$/);
  const view = readFileSync(new URL("./switches-view.js", import.meta.url), "utf8");
  assert.equal([...view.matchAll(/flipRequestId\(\)/g)].length, 2, "made in one place, used once: the check sends none");
  assert.match(view, /crypto\.getRandomValues\(new Uint8Array\(16\)\)/, "from the browser's own random numbers, which work on plain http too");
});

/** @param {Partial<import("./switches-view.js").SettingRow>} more */
const tappable = (more) => ({ key: "RECAP", name: "the evening recap", value: "off", given: true, on: false, flip: null, say: null, tap: true, warning: null, ...more });
/** @param {any[]} rows */
const tapPage = (rows) => ({ flipping: "on", tapping: true, hub: { on: 1, off: 1, groups: [{ id: "day", name: "Your day", about: "What the day holds", on: 1, rows }] }, jarvis: null });

test("changes waiting to be applied come back after a reload, a trip to log in or back to the hub, and only while they'd still change something", async () => {
  const rows = [tappable({}), tappable({ key: "WRAPPED", name: "the year's page", on: true, value: "on" }), tappable({ key: "CHORES", name: "dev chores", tap: false, why: "Changed by hand." })];
  /** @type {Map<string, string>} */
  const kept = new Map();
  const sessionStorage = { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) };
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  const open = (/** @type {any} */ reply) => openPage({ html, script: "switches.js", around: { sessionStorage }, replies: { "/api/settings": reply, "/api/settings/check": { ok: true, rows: [], general: null } } });
  const first = await open(tapPage(rows));
  const button = (/** @type {any} */ page, /** @type {string} */ name) => page.byId("switches-hub").querySelectorAll(".switches-row").find((/** @type {any} */ row) => row.textContent.includes(name))?.querySelector("button");
  button(first, "the evening recap").click();
  button(first, "the year's page").click();
  await first.settle();
  assert.equal(first.text("switches-bar-words"), "2 changes waiting. Nothing changes until you apply.");
  const out = await open(() => replied(401, { error: "no" }));
  assert.equal(out.shown("switches-bar"), false);
  const again = await open(tapPage(rows));
  assert.deepEqual([again.shown("switches-bar"), again.text("switches-bar-words"), again.byId("switches-apply").disabled], [true, "2 changes waiting. Nothing changes until you apply.", false]);
  const done = await open(tapPage([{ ...rows[0], on: true, value: "on" }, rows[1], rows[2]]));
  assert.equal(done.text("switches-bar-words"), "1 change waiting. Nothing changes until you apply.", "one that's been made since isn't waiting any more");
  await done.click("switches-clear");
  const cleared = await open(tapPage(rows));
  assert.equal(cleared.shown("switches-bar"), false);
});

const tilesOf = (/** @type {any} */ page) => page.byId("switches-hub").querySelectorAll(".page-tile");
const panelOf = (/** @type {any} */ page, /** @type {string} */ id) => page.byId("switches-hub").querySelectorAll(".page-panel").find((/** @type {any} */ one) => one.id === `switches-hub-${id}`);

test("each category is a tile that says how many are on, a tap opens its switches under its row of two, and it stays open when a switch is tapped", async () => {
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  const three = tapPage([tappable({}), tappable({ key: "WRAPPED", name: "the year's page", on: true, value: "on" })]);
  three.hub.groups.push({ ...three.hub.groups[0], id: "wall", name: "The wall", on: 0, rows: [tappable({ key: "GLOW", name: "the glow" })] }, { ...three.hub.groups[0], id: "lab", name: "Lab", on: 0, rows: [tappable({ key: "LAB", name: "lab mode" })] });
  const page = await openPage({ html, script: "switches.js", replies: { "/api/settings": three, "/api/settings/check": { ok: true, rows: [], general: null } } });
  assert.deepEqual(tilesOf(page).map((/** @type {any} */ one) => one.textContent), ["Your day1 of 2 on", "The wall0 of 1 on", "Lab0 of 1 on"]);
  assert.deepEqual(page.byId("switches-hub").children.map((/** @type {any} */ one) => one.id || one.dataset.at), ["tile day", "tile wall", "switches-hub-day", "switches-hub-wall", "tile lab", "switches-hub-lab"]);
  assert.deepEqual([panelOf(page, "day").hidden, tilesOf(page)[0].getAttribute("aria-expanded")], [true, "false"]);
  tilesOf(page)[0].click();
  assert.deepEqual([panelOf(page, "day").hidden, tilesOf(page)[0].getAttribute("aria-expanded"), panelOf(page, "wall").hidden], [false, "true", true]);
  const [recap, year] = panelOf(page, "day").querySelectorAll(".switches-tap");
  assert.deepEqual([recap, year].map((one) => [one.getAttribute("role"), one.getAttribute("aria-label"), one.getAttribute("aria-checked")]), [["switch", "the evening recap", "false"], ["switch", "the year's page", "true"]]);
  recap.click();
  await page.settle();
  assert.equal(panelOf(page, "day").hidden, false, "drawn again, and still open");
  assert.equal(panelOf(page, "day").querySelector(".switches-tap").getAttribute("aria-checked"), "true", "it shows where it will go");
  assert.match(panelOf(page, "day").querySelector(".is-waiting").textContent, /Will switch on when you apply/);
  const waitingButton = panelOf(page, "day").querySelector(".is-waiting .switches-tap");
  assert.deepEqual((waitingButton.getAttribute("aria-describedby") ?? "").split(" ").map((/** @type {string} */ id) => page.byId(id)?.textContent), ["Will switch on when you apply"], "read out with the button, which already shows where it will go");
  assert.equal(panelOf(page, "day").querySelectorAll(".switches-tap")[1].getAttribute("aria-describedby"), null);
  assert.equal(tilesOf(page)[0].textContent, "Your day1 of 2 on, 1 waiting");
  tilesOf(page)[0].click();
  assert.equal(panelOf(page, "day").hidden, true);
  page.byId("switches-query").value = "glow";
  page.byId("switches-query").dispatchEvent({ type: "input", bubbles: true });
  assert.deepEqual([tilesOf(page).length, panelOf(page, "wall").hidden, panelOf(page, "day")], [0, false, undefined], "a search shows what it found, with nothing to open");
});

test("a switch with no toggle shows its state and its name in the file, and a reason several share is said once", async () => {
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  const byHand = "Changed by hand, in the hub's settings file on the server.";
  const rows = [tappable({ key: "ONE", tap: false, why: byHand }), tappable({ key: "TWO", tap: false, why: byHand }), tappable({ key: "THREE", tap: false, why: "A choice, not on or off.", value: "metoffice", on: true }), tappable({ key: "FOUR" })];
  const page = await openPage({ html, script: "switches.js", replies: { "/api/settings": tapPage(rows) } });
  const drawn = panelOf(page, "day").querySelectorAll(".switches-row").map((/** @type {any} */ one) => one.textContent);
  assert.deepEqual(drawn, ["the evening recapONEOff", "the evening recapTWOOff", "the evening recapTHREEA choice, not on or off.Metoffice", "the evening recap"]);
  assert.equal(panelOf(page, "day").querySelector(".switches-by-hand").textContent, "Where there's no button: changed by hand, in the hub's settings file on the server.");
  assert.equal(sharedWhy(/** @type {any} */ (tapPage(rows)), rows.slice(1)), "", "one on its own keeps its reason in its row");
  const offOnly = "It can only be switched off here.";
  assert.equal(sharedWhy(/** @type {any} */ (tapPage(rows)), [...rows.slice(0, 2), ...["A", "B", "C"].map((key) => /** @type {any} */ (tappable({ key, tap: false, why: offOnly })))]), offOnly, "the commonest reason is the one said once");
  assert.equal(sharedWhyWords("By hand."), "Where there's no button: by hand.");
  assert.deepEqual([stateWords(row({ value: "off", given: false })), stateWords(row({ value: "set" })), stateWords(row({ value: "unset" }))], ["Off", "set (not shown)", "not set"]);
});

test("every category the hub has gets a picture of its own, and an unknown one still gets one", () => {
  const registry = readFileSync(new URL("../api/src/modules/settings/registry.ts", import.meta.url), "utf8");
  const ids = [...registry.matchAll(/\{ id: "([a-z]+)", name: "[^"]+", about:/g)].map(([, id]) => id);
  assert.equal(ids.length, 16);
  assert.equal(new Set(ids.map(categoryIcon)).size, 16);
  assert.ok([...ids, "constructor"].every((id) => iconNames.includes(categoryIcon(id))));
});

test("what was kept is only ever taken as names the page can flip, never as anything else", () => {
  const page = /** @type {any} */ (tapPage([tappable({}), tappable({ key: "CHORES", tap: false })]));
  assert.deepEqual(restoredWaiting(page, JSON.stringify([{ key: "RECAP", on: true }, { key: "RECAP", on: true }, { key: "CHORES", on: true }, { key: "NOPE", on: true }, null, 4])).map((row) => row.key), ["RECAP"]);
  for (const text of [null, "", "{", "4", "null", '{"key":"RECAP"}', JSON.stringify([{ key: "RECAP", on: false }])]) assert.deepEqual(restoredWaiting(page, text), [], String(text));
  assert.deepEqual(restoredWaiting({ ...page, tapping: false }, JSON.stringify([{ key: "RECAP", on: true }])), []);
  const many = Array.from({ length: applyMost + 5 }, (_, n) => tappable({ key: `SWITCH_${n}` }));
  assert.equal(restoredWaiting(/** @type {any} */ (tapPage(many)), JSON.stringify(many.map((row) => ({ key: row.key, on: true })))).length, applyMost, "no more than can be applied at once");
});

test("Switches and Settings say what to do by hand, not only which file, and name a file only in the steps that need it", () => {
  assert.match(howTapSays, /One you change by hand counts once you've restarted the hub: docker compose up -d api, in ~\/docker on the server\.$/);
  const hub = readFileSync(new URL("./switches-view.js", import.meta.url), "utf8").split("\n").filter((line) => /\.env/.test(line));
  assert.deepEqual(hub.map((line) => /^export const (\w+)/.exec(line)?.[1] ?? "flipStep"), ["keptStepsSays", "keptCopySays", "flipStep"], "the steps for a copy left behind have to name it");
  for (const file of ["./switches.html", "./settings.html", "./settings-view.js", "./voice-view.js", "./page-review-view.js", "./google.js", "./spotify-sheet.js", "../api/src/modules/settings/general.ts", "../api/src/modules/settings/waiting.ts"]) assert.doesNotMatch(readFileSync(new URL(file, import.meta.url), "utf8"), /\.env\b/, file);
});

test("the page loaded again while the hub's still making the changes says so, and never that they're waiting to be applied", async () => {
  const rows = [tappable({}), tappable({ key: "WRAPPED", name: "the year's page", on: true, value: "on" })];
  /** @type {Map<string, string>} */
  const kept = new Map();
  const sessionStorage = { getItem: (/** @type {string} */ key) => kept.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void kept.set(key, value), removeItem: (/** @type {string} */ key) => void kept.delete(key) };
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  const id = "0123456789abcdef";
  const open = () => openPage({ html, script: "switches.js", around: { sessionStorage }, replies: { "/api/settings": tapPage(rows), "/api/settings/check": { ok: true, rows: [], general: null }, "/api/settings/flip": { id }, [`/api/chores/${id}`]: { state: "waiting" } } });
  const first = await open();
  for (const button of first.byId("switches-hub").querySelectorAll(".switches-tap")) {
    button.click();
    await first.settle();
    break;
  }
  await first.click("switches-apply");
  await first.click("switches-ask-yes");
  await first.pass(2_100);
  assert.match(first.text("switches-flip-status"), /^Asked\. /);
  const again = await open();
  assert.deepEqual([again.shown("switches-bar"), again.text("switches-flip-status")], [false, askedBeforeWords(`${Date.now()} 1`, Date.now())]);
  assert.match(again.text("switches-flip-status"), /^You asked the hub to make a change just now, and this page was loaded again before it heard how that went\. It may still be about to happen/);
  assert.match(askedBeforeWords(`0 3`, 125_000), /^You asked the hub to make 3 changes 2 minutes ago,/);
  assert.match(askedBeforeWords(`0 1`, 65_000), /^You asked the hub to make a change a minute ago,/);
  for (const text of [null, "", "x", "5", "0 0", "9999999999999 2"]) assert.equal(askedBeforeWords(text, 60_000), "", String(text));
  assert.equal(askedBeforeWords("0 2", flipGiveUpMs), "", "after six minutes it's long over");
  again.replies[`/api/chores/${id}`] = { state: "refused", why: "The hub is locked down" };
  await again.byId("switches-hub").querySelector(".switches-tap").click();
  await again.settle();
  await again.click("switches-apply");
  await again.click("switches-ask-yes");
  await again.pass(20_000);
  assert.match(again.text("switches-flip-status"), /locked down/);
  assert.equal((await open()).text("switches-flip-status"), "", "once it's heard how it went, there's nothing left to say");
});

test("a browser that keeps nothing between pages still opens Switches and takes a tap", async () => {
  const no = () => {
    throw new Error("The operation is insecure");
  };
  const page = await openPage({ html: readFileSync(new URL("./switches.html", import.meta.url), "utf8"), script: "switches.js", around: { sessionStorage: { getItem: no, setItem: no, removeItem: no } }, replies: { "/api/settings": tapPage([tappable({})]), "/api/settings/check": { ok: true, rows: [], general: null } } });
  assert.equal(page.shown("switches-hub"), true);
  page.byId("switches-hub").querySelector(".switches-tap").click();
  await page.settle();
  assert.equal(page.text("switches-bar-words"), "1 change waiting. Nothing changes until you apply.");
});

test("a change behind a measurement always begins before the page stops waiting for it", () => {
  for (const [job, seconds] of Object.entries(useLimitSeconds)) assert.ok(seconds * 1000 < flipUnpickedMs, job);
});
