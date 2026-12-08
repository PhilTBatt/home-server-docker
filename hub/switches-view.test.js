// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { agoWords, askWords, countWords, createFlipGate, cutAfter, flipAnswerOf, flipAskedSays, flipDownSays, flipEndWords, flipFetchMs, flipGaveUpSays, flipGiveUpMs, flipGonesToEnd, flipIdOf, flipLoginSays, flipPollMs, flipPostMs, flipRunningSays, flipSlowMs, flipSlowSays, flipStep, flipUnknownDetail, flipUnknownSays, flipUnknownWaitMs, flipWhatSays, flipWords, runFlip, groupWords, isSettingsPage, queryOf, rowMatches, settingWord, settingsError, shownGroups, unreadable, valueWords } from "./switches-view.js";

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
  assert.deepEqual(flipAnswerOf(200, { state: "dropped", why: null }), { kind: "stopped", why: "the hub's runner didn't take it" });
  assert.equal(flipAnswerOf(200, { state: "refused", why: "y".repeat(500) }).kind === "stopped" && /** @type {{ why: string }} */ (flipAnswerOf(200, { state: "refused", why: "y".repeat(500) })).why.length, 200);
  const walk = [{ kind: "waiting" }, { kind: "running" }, { kind: "down" }, { kind: "down" }, { kind: "down" }, { kind: "running" }].map((answer, at) => flipStep(/** @type {import("./switches-view.js").FlipAnswer} */ (answer), at * 2000));
  assert.deepEqual(walk.map((step) => step.say), [flipAskedSays, flipRunningSays, flipDownSays, flipDownSays, flipDownSays, flipRunningSays]);
  assert.ok(walk.every((step) => step.end === "no"), "three failed reads in a row are the restart, not an ending");
  assert.deepEqual(flipStep(done(0), 30_000), { say: "", end: "read", detail: "" }, "a chore that says it's done isn't believed until the switches are read back");
  assert.deepEqual(flipStep(done(70), 30_000), { say: "", end: "read", detail: "The hub didn't come back with it changed, so the line was put back." });
  assert.match(flipStep(done(69), 30_000).detail, /needs fixing in api\/\.env on the server/);
  assert.deepEqual(flipStep(done(67, ["REMINDERS isn't in api/.env exactly once"]), 30_000).detail, "REMINDERS isn't in api/.env exactly once");
  assert.deepEqual(flipStep({ kind: "gone" }, 30_000, flipGonesToEnd), { say: "", end: "read", detail: "" }, "a hub that's forgotten the chore after its restart: read the switches");
  assert.deepEqual([flipStep({ kind: "gone" }, 4_000, 1), flipStep({ kind: "gone" }, 6_000, flipGonesToEnd - 1)], [{ say: flipRunningSays, end: "no", detail: "" }, { say: flipRunningSays, end: "no", detail: "" }], "one or two in a row is the moment the runner is picking it up, not an ending");
  assert.equal(flipStep({ kind: "odd", status: 500 }, 4_000).say, "The hub answered 500 when asked how it's going. Still checking.");
  assert.equal(flipStep({ kind: "stopped", why: "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?" }, 130_000).say, "It wasn't changed: the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?", "no full stop after a question mark");
  assert.doesNotMatch(flipGaveUpSays, /restarting/, "giving up doesn't claim to know what the hub is doing");
  assert.deepEqual(flipStep({ kind: "login" }, 30_000), { say: flipLoginSays, end: "stop", detail: "" });
  assert.deepEqual(flipStep({ kind: "stopped", why: "the runner didn't pick it up within 2 minutes" }, 130_000), { say: "It wasn't changed: the runner didn't pick it up within 2 minutes.", end: "stop", detail: "" });
  assert.equal(flipStep({ kind: "down" }, flipSlowMs).say, `${flipDownSays} ${flipSlowSays}`);
  assert.equal(flipStep({ kind: "running" }, flipSlowMs - 1).say, flipRunningSays);
  assert.deepEqual(flipStep({ kind: "running" }, flipGiveUpMs), { say: flipGaveUpSays, end: "read", detail: flipGaveUpSays }, "after six minutes it stops checking, and still reads the switches once");
  assert.equal(flipStep(done(0), flipGiveUpMs + 1).end, "read");
  const asked = row({ tap: true, on: false, value: "off" });
  const after = (/** @type {boolean} */ on) => /** @type {import("./switches-view.js").SettingsPage} */ ({ ...page(), hub: { on: 1, off: 0, groups: [group([row({ on, value: on ? "on" : "off" })])] } });
  assert.equal(flipEndWords(asked, after(true), ""), "Reminders is on.");
  assert.equal(flipEndWords(asked, after(true), "ignored when it worked"), "Reminders is on.");
  assert.equal(flipEndWords(asked, after(false), "The hub didn't come back with it changed, so the line was put back."), "Reminders is still off. The hub didn't come back with it changed, so the line was put back.");
  assert.equal(flipEndWords(row({ tap: true }), after(true), ""), "Reminders is still on.");
  assert.equal(flipEndWords(row({ tap: true }), after(false), ""), "Reminders is off.");
  assert.equal(flipEndWords(asked, null, ""), "Couldn't read the switches back to check. Reload this page to see whether reminders is on.");
  assert.match(flipEndWords(row({ key: "GONE", tap: true }), after(true), ""), /^Couldn't find reminders/);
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
  assert.equal(await runFlip(run.deps, off()), "Reminders is on.");
  assert.deepEqual(run.asked[0], { url: "/api/settings/flip", method: "POST", body: '{"key":"REMINDERS","on":true}', ms: flipPostMs });
  assert.deepEqual(run.asked.filter((one) => one.method !== "GET").length, 1, "one POST, however long the follow");
  assert.deepEqual(run.asked.slice(1).map((one) => [one.url, one.ms]), Array.from({ length: 6 }, () => ["/api/chores/0123456789abcdef", flipFetchMs]));
  assert.deepEqual(run.waits, Array.from({ length: 6 }, () => flipPollMs), "a wait before every look, so it can never spin");
  assert.deepEqual(run.said, ["Asking the hub to switch on reminders.", flipAskedSays, flipRunningSays, flipDownSays, flipDownSays, flipRunningSays]);
  assert.equal(run.reads(), 1, "the switches are read back once, at the end");
  const turnedOff = flipWith([taken, [200, { state: "done", exit: 0 }]], { after: false });
  assert.equal(await runFlip(turnedOff.deps, row({ tap: true })), "Reminders is off.");
  assert.equal(turnedOff.asked[0].body, '{"key":"REMINDERS","on":false}');
});

test("a flip that doesn't work says so plainly: refused at the door, put back, dropped, logged out, or never finishing", async () => {
  const refused = flipWith([[409, { error: "REMINDERS is already on" }]]);
  assert.equal(await runFlip(refused.deps, off()), "Nothing was changed: REMINDERS is already on.");
  assert.deepEqual([refused.asked.length, refused.reads(), refused.waits.length], [1, 0, 0], "a refusal ends it: nothing is followed");
  const putBack = flipWith([taken, [200, { state: "done", exit: 70, output: ["x"] }]], { after: false });
  assert.equal(await runFlip(putBack.deps, off()), "Reminders is still off. The hub didn't come back with it changed, so the line was put back.");
  const dropped = flipWith([taken, [200, { state: "waiting" }], [200, { state: "dropped", why: "the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?" }]]);
  assert.equal(await runFlip(dropped.deps, off()), "It wasn't changed: the runner didn't pick it up within 2 minutes: is home-hub-runner@<user>.path enabled?");
  assert.equal(dropped.reads(), 0);
  const loggedOut = flipWith([taken, [401, null]]);
  assert.equal(await runFlip(loggedOut.deps, off()), flipLoginSays);
  const never = flipWith([taken, ...Array.from({ length: 400 }, () => /** @type {[number, unknown]} */ ([200, { state: "running" }]))], { after: false });
  assert.equal(await runFlip(never.deps, off()), `Reminders is still off. ${flipGaveUpSays}`);
  assert.equal(never.asked.length, 1 + flipGiveUpMs / flipPollMs, "it stops asking after six minutes");
  assert.ok(never.said.includes(`${flipRunningSays} ${flipSlowSays}`));
  const noRead = flipWith([taken, [200, { state: "done", exit: 0 }]], { after: null });
  assert.equal(await runFlip(noRead.deps, off()), "Couldn't read the switches back to check. Reload this page to see whether reminders is on.");
});

test("a 404 while the runner is picking the chore up doesn't end the follow, three in a row does, and a lost answer to the flip itself is never called nothing changed", async () => {
  const gap = flipWith([taken, [200, { state: "waiting" }], [404, { error: "No chore with that id" }], [200, { state: "running" }], [404, null], [404, null], [200, { state: "done", exit: 0 }]]);
  assert.equal(await runFlip(gap.deps, off()), "Reminders is on.");
  assert.equal(gap.asked.length, 7, "it carried on past each short gap");
  const forgotten = flipWith([taken, [200, { state: "running" }], [null, null], [404, null], [404, null], [404, null], [200, { state: "running" }]], { after: true });
  assert.equal(await runFlip(forgotten.deps, off()), "Reminders is on.");
  assert.equal(forgotten.asked.length, 6, "three in a row after the restart: the hub has forgotten the chore, so its list of switches is the answer");
  const lost = flipWith([[null, null]], { after: false });
  assert.equal(await runFlip(lost.deps, off()), `Reminders is still off. ${flipUnknownDetail}`);
  assert.deepEqual([lost.said[1], lost.waits, lost.reads(), lost.asked.length], [flipUnknownSays, [flipUnknownWaitMs], 1, 1], "it waits, reads the switches, and doesn't send the flip again");
  const lostButDone = flipWith([[null, null]], { after: true });
  assert.equal(await runFlip(lostButDone.deps, off()), "Reminders is on.");
  const noId = flipWith([[200, { ok: true }]], { after: false });
  assert.equal(await runFlip(noId.deps, off()), `Reminders is still off. ${flipUnknownDetail}`, "a 200 with no chore id isn't known to have done nothing either");
});

test("the gate: only a row the hub marked can be asked about, only a yes after a question sends, one at a time, and closing the question forgets it", () => {
  const gate = createFlipGate();
  assert.equal(gate.yes(), null, "a yes with no question sends nothing");
  assert.equal(gate.ask(row()), false, "a row with no button can't be asked about");
  assert.equal(gate.ask(off()), true);
  assert.equal(gate.ask(row({ key: "ALERTS", tap: true })), false, "one question at a time");
  gate.close();
  assert.deepEqual([gate.asking(), gate.yes(), gate.busy()], [null, null, false], "Not now, Escape or a tap outside: the yes button then does nothing");
  assert.equal(gate.ask(off()), true);
  assert.equal(gate.yes()?.key, "REMINDERS");
  assert.deepEqual([gate.busy(), gate.yes(), gate.ask(off())], [true, null, false], "while one flip is under way a second yes or question is refused");
  gate.close();
  assert.equal(gate.busy(), true, "the question closing after a yes doesn't end the flip");
  gate.done();
  assert.deepEqual([gate.busy(), gate.ask(off())], [false, true]);
});

test("the switches page draws with textContent only, a flip only ever starts from the gate's yes, and the phone links to it only when the hub says it's on", () => {
  const script = readFileSync(new URL("./switches.js", import.meta.url), "utf8");
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(script, /method:|"POST"|\.click\(\)|keydown|keyup|keypress|askYes\.focus/, "the page's own script sends nothing but reads, presses no button for you and listens to no keys");
  assert.deepEqual([...script.matchAll(/(?:fetch|asked)\(("[^"]*")/g)].map(([, asked]) => asked).sort(), ['"/api/settings"', '"/api/settings"'], "its own requests are the two reads; the flip and its follow are runFlip's");
  assert.match(script, /askNo\.addEventListener\("click", \(\) => ask\.close\(\)\);\nask\.addEventListener\("close", \(\) => gate\.close\(\)\);\nask\.addEventListener\("click", \(event\) => \{\n  if \(event\.target === ask\) ask\.close\(\);\n\}\);\naskYes\.addEventListener\("click", \(\) => \{\n  const row = gate\.yes\(\);\n  ask\.close\(\);\n  if \(row !== null\) void flip\(row\);\n\}\);/, "Not now, Escape and a tap outside only close; the yes button asks the gate");
  assert.equal([...script.matchAll(/\bflip\(/g)].length, 2, "flip is written once and called once");
  assert.equal([...script.matchAll(/gate\.yes\(\)/g)].length, 1);
  assert.match(script, /function question\(row\) \{\n  if \(ask\.open \|\| !gate\.ask\(row\)\) return;/, "a question only opens if the gate takes it");
  assert.match(script, /  try \{\n    ask\.showModal\(\);\n    askNo\.focus\(\);\n  \} catch \{\n    gate\.close\(\);\n  \}/, "Not now has the focus, so Enter means no; and if the question can't open, it's forgotten");
  assert.match(script, /if \(page !== null && page\.tapping && row\.tap\) \{/, "a button only where the hub says so");
  assert.match(script, /button\.disabled = gate\.busy\(\);/, "and none can be pressed while one flip is under way");
  assert.match(script, /async function flip\(row\) \{\n  try \{\n    render\(\);\n    status\(await runFlip\(/, "the buttons are redrawn disabled before anything is sent");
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
  assert.match(script, /\} finally \{\n    gate\.done\(\);\n    render\(\);\n  \}/, "and come back whatever happens");
  const view = readFileSync(new URL("./switches-view.js", import.meta.url), "utf8");
  assert.deepEqual([...view.matchAll(/method: "([A-Z]+)"/g)].map(([, method]) => method), ["POST"], "one POST in the whole page");
  const html = readFileSync(new URL("./switches.html", import.meta.url), "utf8");
  assert.match(html, /<script type="module" src="switches\.js"><\/script>/);
  assert.doesNotMatch(html, /<script(?! type="module" src="switches\.js")/, "no inline script, so it runs under the hub's content security policy");
  assert.doesNotMatch(html, / style="| on[a-z]+="/);
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(app, /switchesLink\.hidden = features\.settings !== true;/);
  const index = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(index, /<p id="switches-link" hidden><a class="sign-in-link" href="switches\.html">/);
});
