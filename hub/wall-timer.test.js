// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { bigTimerShown, bigTimerView, clockOffset, finishShownMs, isTimerRun, isWallTimer, needsLine, offsetsAfter, rememberTimers, ticks, timerSoonSign, timersFrom } from "./wall-timer.js";
import { countdownMostMs, countdownOf, middleFor, timerMiddleMs } from "./wall-logic.js";

const fixture = JSON.parse('{"at":"2026-11-30T19:23:18.000Z","clock":"19:23","day":"Monday evening","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"reminder","label":"Reminder","value":"1m","note":"Tea","colour":"yellow","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[{"text":"Tea","due":"2026-11-30T19:24:06.000Z","from":"2026-11-30T19:20:06.000Z","timer":true},{"text":"Pasta","due":"2026-11-30T19:32:00.000Z","from":"2026-11-30T19:22:00.000Z","timer":true},{"text":"Laundry","due":"2026-11-30T19:57:28.000Z","from":"2026-11-30T19:10:00.000Z","timer":true}],"playing":null,"morning":null,"bigTimer":true}');
const at = Date.parse(fixture.at);
const mixed = JSON.parse('{"at":"2026-11-29T15:30:24.111Z","clock":"15:30","day":"Sunday afternoon","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"server","label":"Server","value":"2/5","note":"qbittorrent needs a look","colour":"warm","needs":true},{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"reminder","label":"Reminder","value":"1m","note":"Tea","colour":"yellow","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[{"text":"Tea","due":"2026-11-29T15:31:10.875Z","from":"2026-11-29T15:27:10.875Z"},{"text":"Pasta","due":"2026-11-29T15:39:04.875Z","from":"2026-11-29T15:29:04.875Z","timer":true},{"text":"Laundry","due":"2026-11-29T16:04:32.875Z","from":"2026-11-29T15:17:02.875Z"}],"playing":null,"morning":null,"bigTimer":true}');

/**
 * @param {string} text
 * @param {string} due
 * @param {string} from
 * @param {boolean} [flagged]
 * @returns {import("./wall-logic.js").WallTimer}
 */
function timer(text, due, from, flagged = true) {
  return flagged ? { text, due, from, timer: true } : { text, due, from };
}

test("the API's real picture is taken as it is, and anything else in the timers is left out", () => {
  assert.deepEqual(timersFrom(fixture.timers), fixture.timers);
  assert.equal(fixture.bigTimer, true);
  const good = fixture.timers[0];
  for (const bad of [null, [], "x", { ...good, text: 4 }, { ...good, text: "a".repeat(29) }, { ...good, due: "soon" }, { ...good, due: "2026-11-30 19:24" }, { ...good, from: null }, { ...good, extra: 1 }, { text: "x", due: good.due }, { ...good, oneOff: true }, { ...good, oneOff: "yes" }, { ...good, timer: false }, { ...good, timer: "yes" }]) assert.equal(isWallTimer(bad), false, JSON.stringify(bad));
  assert.deepEqual(timersFrom([good, { ...good, due: "<b>" }]), [good]);
  assert.deepEqual(timersFrom([good, good, good, good]), [], "more than the hub ever sends is refused whole");
  assert.deepEqual(timersFrom("x"), []);
  const { timer: flag, ...asBefore } = good;
  assert.equal(isWallTimer(asBefore), true, "the picture's timers as they are with WALL_BIG_TIMER off, and a reminder that isn't a timer with it on");
});

test("a timer is a reminder Jarvis set as one (timer true in the picture) due within the hour, as the small ring counts down", () => {
  const now = Date.parse("2026-11-30T19:00:00Z");
  assert.equal(countdownMostMs, 60 * 60 * 1000);
  assert.equal(isTimerRun(timer("x", "2026-11-30T20:00:00Z", "2026-11-30T18:00:00Z"), now), true);
  assert.equal(isTimerRun(timer("x", "2026-11-30T20:00:01Z", "2026-11-30T19:00:00Z"), now), false, "over the hour it keeps today's look");
  assert.equal(isTimerRun(timer("x", "2026-11-30T19:00:00Z", "2026-11-30T18:50:00Z"), now), false, "one that already went off isn't running");
  assert.equal(isTimerRun(timer("x", "2026-11-30T19:30:00Z", "2026-11-30T19:00:00Z", false), now), false, "a one-off reminder without the flag keeps the small countdown");
});

test("in the API's real picture with a timer among ordinary reminders, only the flagged one is the big countdown, and the others keep today's look", () => {
  const timers = timersFrom(mixed.timers);
  assert.deepEqual(timers, mixed.timers);
  const now = Date.parse(mixed.at);
  assert.deepEqual(timers.map((one) => isTimerRun(one, now)), [false, true, false]);
  const view = bigTimerView(timers, now, { hidden: false });
  assert.deepEqual([view?.main.label, view?.others], ["Pasta", []]);
  assert.deepEqual(rememberTimers([], mixed).map((one) => one.text), ["Pasta"]);
  assert.equal(bigTimerView(timers.filter((one) => one.timer !== true), now, { hidden: false }), null, "without a flagged one there's no big countdown, however soon a reminder is");
});
test("the leave-now countdown, as the API puts it among the timers with the flag, is the big countdown", () => {
  const now = Date.parse("2026-12-01T06:30:00.000Z");
  const leave = { text: "Leave for the 07:14", due: "2026-12-01T06:58:00.000Z", from: "2026-12-01T05:58:00.000Z", timer: /** @type {true} */ (true) };
  assert.deepEqual(timersFrom([leave]), [leave]);
  assert.equal(isTimerRun(leave, now), true);
  assert.equal(bigTimerView([leave], now, { hidden: false })?.main.label, "Leave for the 07:14");
});

test("one big ring of 60 ticks, every fifth one longer, starting at the top", () => {
  assert.equal(ticks.length, 60);
  assert.deepEqual(ticks.slice(0, 6), [{ angle: 0, long: true }, { angle: 6, long: false }, { angle: 12, long: false }, { angle: 18, long: false }, { angle: 24, long: false }, { angle: 30, long: true }]);
});

test("the newest timer is the big one, sweeping clockwise from the top, with the time left, its words and when it's done; the others are on the side in the order they were set", () => {
  const view = bigTimerView(timersFrom(fixture.timers), at, { hidden: false });
  assert.ok(view !== null);
  assert.deepEqual(view.main, { key: "Pasta|2026-11-30T19:32:00.000Z|2026-11-30T19:22:00.000Z", left: "8:42", label: "Pasta", note: "done at 19:32", gone: 8, head: 46.8, finished: false });
  assert.deepEqual(view.others, [
    { name: "Laundry", note: "done at 19:57", left: "34:10", done: 101, soon: false },
    { name: "Tea", note: "almost done", left: "0:48", done: 288, soon: true },
  ]);
  assert.deepEqual(view.says, ["\u201cHow long left?\u201d"], "only what Jarvis can do without his hub actions");
});

test("the ring is full when a timer starts and its ticks go dark one by one", () => {
  const one = [timer("Eggs", "2026-11-30T19:10:00Z", "2026-11-30T19:00:00Z")];
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T19:00:00Z"), { hidden: false })?.main.gone, 0);
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T19:00:10Z"), { hidden: false })?.main.gone, 1);
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T19:05:00Z"), { hidden: false })?.main.gone, 30);
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T19:09:59Z"), { hidden: false })?.main.gone, 60);
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T19:09:59Z"), { hidden: false })?.main.left, "0:01");
  assert.equal(bigTimerView(one, Date.parse("2026-11-30T18:59:00Z"), { hidden: false })?.main.gone, 0, "a wall clock behind the hub's never shows more than full");
});

test("at zero the ring lights up and flashes with Done for 30 seconds, then the next timer or nothing", () => {
  const list = [timer("Eggs", "2026-11-30T19:10:00Z", "2026-11-30T19:00:00Z"), timer("Bread", "2026-11-30T19:40:00Z", "2026-11-30T19:05:00Z")];
  const done = bigTimerView(list, Date.parse("2026-11-30T19:10:00Z"), { hidden: false });
  assert.deepEqual(done?.main, { key: "Eggs|2026-11-30T19:10:00Z|2026-11-30T19:00:00Z", left: "0:00", label: "Eggs", note: "Done", gone: 0, head: 0, finished: true });
  assert.deepEqual(done?.others.map((one) => one.name), ["Bread"]);
  assert.deepEqual(done?.says, [], "snoozing and setting another need Jarvis's hub actions, so they aren't offered");
  assert.equal(bigTimerView(list, Date.parse("2026-11-30T19:10:00Z") + finishShownMs - 1, { hidden: false })?.main.finished, true);
  const after = bigTimerView(list, Date.parse("2026-11-30T19:10:00Z") + finishShownMs, { hidden: false });
  assert.deepEqual([after?.main.label, after?.main.finished, after?.others], ["Bread", false, []]);
  assert.equal(bigTimerView([list[0]], Date.parse("2026-11-30T19:10:00Z") + finishShownMs, { hidden: false }), null);
  assert.equal(finishShownMs, 30_000);
});

test("only timers get the big look: a repeating reminder, or one due over an hour away, leaves it to today's countdown", () => {
  const now = Date.parse("2026-11-30T19:00:00Z");
  assert.equal(bigTimerView([timer("Dentist", "2026-11-30T20:30:00Z", "2026-11-29T09:00:00Z")], now, { hidden: false }), null);
  assert.equal(bigTimerView([timer("Pills", "2026-11-30T19:30:00Z", "2026-11-29T19:30:00Z", false)], now, { hidden: false }), null);
  assert.equal(bigTimerView([timer("Dentist", "2026-11-30T19:30:00Z", "2026-11-29T09:00:00Z")], now, { hidden: false })?.main.gone, 30, "in its last hour, swept over the hour like the small ring");
  assert.equal(bigTimerView([], at, { hidden: false }), null);
});
test("no more than two others are on the side", () => {
  const list = ["A", "B", "C", "D"].map((text, i) => timer(text, `2026-11-30T19:${30 + i}:00Z`, `2026-11-30T19:0${i}:00Z`));
  const view = bigTimerView(list, Date.parse("2026-11-30T19:10:00Z"), { hidden: false });
  assert.deepEqual([view?.main.label, view?.others.map((one) => one.name)], ["D", ["A", "B"]]);
});

test("the API's real picture in guest mode, with no reminder words but the timer's, is taken as it is and still draws the big countdown and the small ring", () => {
  const guest = JSON.parse('{"at":"2026-11-29T15:30:24.111Z","clock":"15:30","day":"Sunday afternoon","phase":"daytime","mode":"guest","modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"reminder","label":"Reminder","value":"1m","note":"","colour":"yellow","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[{"text":"","due":"2026-11-29T15:31:12.111Z","from":"2026-11-29T15:27:24.111Z"},{"text":"Pasta","due":"2026-11-29T15:39:06.111Z","from":"2026-11-29T15:29:06.111Z","timer":true},{"text":"","due":"2026-11-29T16:04:24.111Z","from":"2026-11-29T15:17:24.111Z"}],"playing":null,"morning":null,"bigTimer":true}');
  const timers = timersFrom(guest.timers);
  assert.deepEqual(timers, guest.timers);
  assert.deepEqual(timers.map((one) => one.text), ["", "Pasta", ""]);
  const now = Date.parse(guest.at);
  assert.equal(bigTimerView(timers, now, { hidden: false })?.main.label, "Pasta");
  assert.deepEqual(rememberTimers([], guest).map((one) => one.text), ["Pasta"]);
  const middle = middleFor({ items: guest.items, phase: guest.phase, train: null, timers, arrival: null, now });
  assert.deepEqual(middle, { kind: "timer", timer: timers[0] });
  assert.equal(countdownOf(timers, now)?.timer.due, guest.timers[0].due);
});

test("the timer's words are Phil's, shown as the wall already shows them, and just Timer while the reminder page is private in guest mode", () => {
  const view = bigTimerView(timersFrom(fixture.timers), at, { hidden: true });
  assert.deepEqual([view?.main.label, ...(view?.others.map((one) => one.name) ?? [])], ["Timer", "Timer", "Timer"]);
  assert.deepEqual(view?.says, ["\u201cHow long left?\u201d"]);
  assert.equal(bigTimerView([timer("  ", "2026-11-30T19:30:00Z", "2026-11-30T19:20:00Z")], at, { hidden: false })?.main.label, "Timer");
});

test("a timer that went off stays known for its finish, one cancelled before its time doesn't, and a snoozed one is the new one alone", () => {
  const eggs = timer("Eggs", "2026-11-30T19:10:00.000Z", "2026-11-30T19:00:00.000Z");
  const bread = timer("Bread", "2026-11-30T19:40:00.000Z", "2026-11-30T19:05:00.000Z");
  const later = timer("Dentist", "2026-11-30T21:00:00.000Z", "2026-11-29T09:00:00.000Z");
  const daily = timer("Pills", "2026-11-30T19:20:00.000Z", "2026-11-29T19:20:00.000Z", false);
  const known = rememberTimers([], { at: "2026-11-30T19:09:40.000Z", timers: [eggs, daily, bread] });
  assert.deepEqual(known, [eggs, bread], "a repeating reminder isn't kept");
  assert.deepEqual(rememberTimers([], { at: "2026-11-30T19:09:40.000Z", timers: [eggs, later] }), [eggs], "nor one over an hour away");
  assert.deepEqual(rememberTimers(known, { at: "2026-11-30T19:10:05.000Z", timers: [bread] }), [bread, eggs], "it went off before this picture, so it's done");
  assert.deepEqual(rememberTimers(known, { at: "2026-11-30T19:09:50.000Z", timers: [bread] }), [bread], "gone before its time: cancelled");
  assert.deepEqual(rememberTimers(known, { at: "2026-11-30T19:30:00.000Z", timers: [bread] }), [bread], "forgotten long after");
  assert.deepEqual(rememberTimers(known, { at: "nope", timers: [bread] }), []);
  assert.deepEqual(rememberTimers(known, { at: "2026-11-30T19:10:05.000Z", timers: "x" }), [eggs]);
});

test("snoozed as the API does it (due the snooze, from when it went off), the finish stops and the snoozed timer takes the ring", () => {
  const eggs = timer("Eggs", "2026-11-30T19:10:00.000Z", "2026-11-30T19:00:00.000Z");
  const bread = timer("Bread", "2026-11-30T19:40:00.000Z", "2026-11-30T19:05:00.000Z");
  const wentOff = rememberTimers(rememberTimers([], { at: "2026-11-30T19:09:40.000Z", timers: [eggs, bread] }), { at: "2026-11-30T19:10:05.000Z", timers: [bread] });
  assert.deepEqual(wentOff, [bread, eggs], "the old entry is kept as went off");
  assert.equal(bigTimerView(wentOff, Date.parse("2026-11-30T19:10:08.000Z"), { hidden: false })?.main.finished, true);
  const snoozed = timer("Eggs", "2026-11-30T19:15:03.000Z", "2026-11-30T19:10:03.000Z");
  const after = rememberTimers(wentOff, { at: "2026-11-30T19:10:12.000Z", timers: [snoozed, bread] });
  assert.deepEqual(after, [snoozed, bread], "no Done left next to the snoozed timer");
  const view = bigTimerView(after, Date.parse("2026-11-30T19:10:15.000Z"), { hidden: false });
  assert.deepEqual([view?.main.label, view?.main.finished, view?.main.left, view?.main.gone, view?.others.map((one) => one.name)], ["Eggs", false, "4:48", 3, ["Bread"]]);
});

test("the countdown goes by the hub's clock: the wall's offset from the pictures' times, the largest of the last few since a kept picture is older", () => {
  let offsets = /** @type {number[]} */ ([]);
  offsets = offsetsAfter(offsets, { at: "2026-11-30T19:00:00.000Z" }, Date.parse("2026-11-30T19:00:05.000Z"));
  offsets = offsetsAfter(offsets, { at: "2026-11-30T19:00:20.000Z" }, Date.parse("2026-11-30T19:00:35.000Z"));
  offsets = offsetsAfter(offsets, { at: "nope" }, Date.parse("2026-11-30T19:01:00.000Z"));
  assert.deepEqual(offsets, [-5000, -15000]);
  assert.equal(clockOffset(offsets), -5000, "a wall 5 seconds fast, one picture kept 10 seconds by the hub");
  assert.equal(clockOffset([]), 0);
  for (let i = 0; i < 6; i++) offsets = offsetsAfter(offsets, { at: "2026-11-30T19:05:00.000Z" }, Date.parse("2026-11-30T19:05:00.000Z") - 2000);
  assert.deepEqual(offsets, [2000, 2000, 2000, 2000]);
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /bigTimerView\(bigTimer\.known, now \+ clockOffset\(bigTimer\.offsets\),/);
  assert.match(js, /bigTimer\.offsets = picture\.bigTimer === true \? offsetsAfter\(bigTimer\.offsets, picture, Date\.now\(\)\) : \[\];/);
});

test("standby is held off only while the big look is actually up, or the small ring's last minutes", () => {
  assert.equal(timerSoonSign(null, false), false);
  assert.equal(timerSoonSign(null, true), true);
  assert.equal(timerSoonSign({ remainingMs: timerMiddleMs }, false), true);
  assert.equal(timerSoonSign({ remainingMs: timerMiddleMs + 1 }, false), false);
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /timerSoon: timerSoonSign\(soonest, bigTimer\.on\),/);
  assert.doesNotMatch(js.slice(js.indexOf("const signs = "), js.indexOf("const key = signKey(signs);")), /bigView/);
});

test("when the big ring changes to another timer its dot jumps there rather than swinging back round", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(css, /\.bt-head-arm\.bt-jump \{\n  transition: none;\n\}/);
  assert.match(js, /timerHead\.classList\.toggle\("bt-jump", main\.key !== bigTimer\.mainKey\);\n  bigTimer\.mainKey = main\.key;\n  timerHead\.style\.transform/);
});

test("with WALL_BIG_TIMER off the page's DOM is as before: the timers' parts are made only when the big look is first up", () => {
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.doesNotMatch(html, /bt-|id="bt"/);
  const top = js.slice(0, js.indexOf("export function render()"));
  assert.doesNotMatch(top.replace(/function timerParts\(\) \{[\s\S]*?\n\}\n/, ""), /byId\("bt-ring"\)|timerTicks\.map/, "nothing is built at load");
  assert.match(js, /if \(bigTimer\.on \|\| bigTimer\.parts !== null\) timerParts\(\)\.box\.setAttribute/);
  assert.match(js, /if \(bigTimer\.parts !== null\) return bigTimer\.parts;/);
});
test("the big look is up only with WALL_BIG_TIMER on and a timer running or just done, and steps aside for a page, the morning, bedtime and a look-up", () => {
  const view = bigTimerView(timersFrom(fixture.timers), at, { hidden: false });
  const base = { on: true, view, opened: false, morningOn: false, bedtime: false, lookingUp: false };
  assert.equal(bigTimerShown(base), true);
  for (const over of [{ on: false }, { view: null }, { opened: true }, { morningOn: true }, { bedtime: true }, { lookingUp: true }]) assert.equal(bigTimerShown({ ...base, ...over }), false, JSON.stringify(over));
});

test("something that needs a look is never hidden by it: it's said on the side in orange", () => {
  assert.equal(needsLine(fixture.items), "");
  assert.equal(needsLine([{ label: "Server", needs: true }, { label: "Backup", needs: false }]), "Server needs a look");
  assert.equal(needsLine([{ label: "Server", needs: true }, { label: "Alerts", needs: true }, { label: "Backup", needs: true }]), "Server and 2 more need a look");
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /showBigTimer\(bigView, needsLine\(picture\?\.items \?\? \[\]\)\)/);
});

test("the wall draws it only with the picture's bigTimer, keeps the small ring otherwise, and keeps the wall awake while it's up", () => {
  const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  assert.match(js, /const bigView = picture\?\.bigTimer === true \? bigTimerView\(/);
  assert.match(js, /bigTimer\.known = picture\.bigTimer === true \? rememberTimers\(bigTimer\.known, picture\) : \[\];/);
  assert.match(js, /countdown\.toggleAttribute\("hidden", counting === null \|\| picture\?\.phase === "bedtime" \|\| bigTimer\.on\);/);
  assert.match(js, /const chosen = bigTimer\.on \|\| leaving\.on \? null : wanted;/);
  assert.match(js, /middle: chosen !== null \|\| bigTimer\.on \|\| leaving\.on,/, "music steps aside for it");
  assert.match(js, /!document\.body\.classList\.contains\("big-timer"\)/, "the pointer skips the hidden orbit");
  assert.match(js, /hidden: pages\.privateNow\.includes\("reminder"\)/);
});

test("its markup and styles: every bt- class is drawn in its own block of wall.css, nothing else used the prefix, it moves aside for the caption, animations run only while it's up and only fade a layer, and reduced motion stills them", () => {
  const css = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  const js = readFileSync(new URL("./wall-timer.js", import.meta.url), "utf8") + readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const start = css.indexOf("\n.bt {\n");
  const closing = css.indexOf("@media (prefers-reduced-motion: reduce) {\n  .bt-head::after,", start);
  const end = css.indexOf("\n}\n", closing) + 3;
  assert.ok(start > 0 && closing > start && end > closing, "the block ends at its own reduced-motion rule");
  const block = () => css.slice(start, end);
  assert.doesNotMatch(css.slice(0, start), /\.bt[-\s{,.:]/, "no class before this block uses the prefix");
  assert.doesNotMatch(css.slice(end), /\.bt[-\s{,.:]/, "nor after it");
  const classes = [...js.matchAll(/made(?:WithId)?\("[a-z]+", (?:[^"]*\? )?"([^"]*)"(?: : "([^"]*)")?/g)].flatMap((match) => match.slice(1).join(" ").split(/\s+/)).filter((name) => name.startsWith("bt-"));
  assert.ok(classes.length >= 20);
  for (const name of new Set([...classes, "bt-lit", "bt-done", "bt-jump"])) assert.match(block(), new RegExp(`\\.${name}[\\s,.:{~\\[]`), name);
  for (const id of ["bt-needs", "bt", "bt-dial", "bt-ring", "bt-head", "bt-left", "bt-label", "bt-note", "bt-also", "bt-others", "bt-say-title", "bt-says"]) assert.ok(js.includes(`"${id}")`), id);
  assert.match(block(), /body\.big-timer\.captioned \.bt-dial \{\n  transform: translateY\(-60px\) scale\(0\.78\);/);
  for (const name of ["bt-glow", "bt-flash", "bt-soon"]) {
    assert.match(block(), new RegExp(`@keyframes ${name} `));
    const at = block().indexOf(`@keyframes ${name} {`);
    const frames = block().slice(at, block().indexOf("\n}\n", at));
    for (const property of frames.match(/^\s+([a-z-]+):/gm) ?? []) assert.equal(property.trim(), "opacity:", `${name} only fades`);
  }
  assert.equal((block().match(/animation: bt-/g) ?? []).length, 3);
  assert.equal((block().match(/animation-play-state: paused;/g) ?? []).length, 4, "its three, and the moons hidden behind it");
  assert.match(block(), /body\.big-timer \.jarvis \.moons \{\n  animation-play-state: paused;/);
  assert.equal((block().match(/body\.big-timer [^{]*\{\n  animation-play-state: running;/g) ?? []).length, 3);
  assert.match(block(), /\.bt-head::after \{[^}]*animation: bt-glow/);
  assert.match(block(), /\.bt-other\.bt-soon::after \{[^}]*animation: bt-soon/);
  assert.match(block(), /@media \(prefers-reduced-motion: reduce\) \{\n  \.bt-head::after,\n  \.bt-ring\.bt-done \.bt-tick,\n  \.bt-other\.bt-soon::after \{\n    animation: none;/);
});
