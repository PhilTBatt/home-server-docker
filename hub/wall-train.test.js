// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { badgeOf, changeState, changeWords, focusRow, gapBar, isTrainMore, isWallLeave, keyFor, leavePageView, leaveRingMinutes, leaveWanted, missedWords, ringOf, rowView, trainPageView } from "./wall-train.js";

const at = Date.parse("2026-12-01T06:50:00Z");

/**
 * @param {Partial<import("./wall-train.js").WallLeave>} [more]
 * @returns {import("./wall-train.js").WallLeave}
 */
function leave(more = {}) {
  return { kind: "leave", usual: "07:14", train: "07:14", expected: "07:14", late: 0, platform: "1", leaveAt: "06:58", plannedLeaveAt: "06:58", lastCall: "07:02", due: "2026-12-01T06:58:00.000Z", walk: 12, spare: 4, usualCancelled: false, board: "live", ...more };
}

/**
 * @param {Partial<import("./wall-cards.js").TrainChange & { platformWas: string | null, arrivesWas: string | null }>} [more]
 */
function change(more = {}) {
  return { arrives: "07:24", leaves: "07:33", expected: "On time", platform: "15", minutes: 9, bus: false, platformWas: null, arrivesWas: null, ...more };
}

/**
 * @param {string} leaves
 * @param {Partial<import("./wall-train.js").TrainRowMore>} [more]
 * @returns {import("./wall-train.js").TrainRowMore}
 */
function row(leaves, more = {}) {
  return { leaves, expected: "On time", late: false, cancelled: false, bus: false, platform: "1", destination: null, arrives: "08:21", arrivesExpected: "On time", change: change(), tight: false, platformWas: null, changeWas: null, tightChange: null, fallback: { ...change({ leaves: "07:51", platform: "16", minutes: 27 }), reaches: "08:44" }, ...more };
}

/**
 * @param {import("./wall-train.js").TrainRowMore[]} rows
 * @param {Partial<import("./wall-train.js").TrainDetailsMore>} [more]
 * @returns {import("./wall-train.js").TrainDetailsMore}
 */
function details(rows, more = {}) {
  return { kind: "trains", from: "Northgate", via: "Midtown", to: "Southfield", rows, updates: 0, walk: 4, ...more };
}

test("the leave page's data is checked before it's used, and the trains page needs the extra fields only the new switch sends", () => {
  assert.equal(isWallLeave(leave()), true);
  for (const bad of [null, [], { ...leave(), kind: "soon" }, { ...leave(), train: "7:14" }, { ...leave(), late: -1 }, { ...leave(), late: 1.5 }, { ...leave(), walk: 61 }, { ...leave(), due: "soon" }, { ...leave(), board: "maybe" }, { ...leave(), platform: 1 }, { ...leave(), lastCall: "later" }]) assert.equal(isWallLeave(bad), false, JSON.stringify(bad));
  assert.equal(isTrainMore(details([row("07:14")])), true);
  const { walk: _walk, ...old } = details([row("07:14")]);
  assert.equal(isTrainMore(old), false, "without walk it's the old page, drawn by the old card");
  assert.equal(isTrainMore({ ...old, rows: [] }), false, "an empty old board too");
  assert.equal(isTrainMore(details([row("07:14", { changeWas: /** @type {never} */ ({ leaves: "soon", platform: null }) })])), false);
  assert.equal(isTrainMore(details([row("07:14")], { walk: /** @type {never} */ ("4") })), false);
  assert.equal(isTrainMore({ kind: "trains" }), false);
});

test("the leave page comes up by itself only in the last twenty minutes, and steps aside for an opened page, a look-up, bedtime and guest mode", () => {
  const ask = { leave: leave(), now: at, opened: false, lookingUp: false, bedtime: false, guest: false };
  assert.equal(leaveRingMinutes, 20);
  assert.equal(leaveWanted(ask), true);
  assert.equal(leaveWanted({ ...ask, now: Date.parse(ask.leave.due) - 20 * 60_000 }), true);
  assert.equal(leaveWanted({ ...ask, now: Date.parse(ask.leave.due) - 20 * 60_000 - 1 }), false);
  assert.equal(leaveWanted({ ...ask, now: Date.parse(ask.leave.due) }), false, "at the leave time it's gone");
  for (const off of [{ leave: null }, { opened: true }, { lookingUp: true }, { bedtime: true }, { guest: true }]) assert.equal(leaveWanted({ ...ask, ...off }), false, JSON.stringify(off));
});

test("a change is OK with two minutes over the walk, tight within them, short under the walk or when it's gone", () => {
  assert.deepEqual([9, 6, 5, 4, 3, 0].map((minutes) => changeState(minutes, 4, false)), ["ok", "ok", "tight", "tight", "short", "short"]);
  assert.equal(changeState(9, 4, true), "short");
  assert.equal(changeState(null, 4, false), "muted");
  assert.equal(changeState(9, null, false), "muted");
  assert.deepEqual([badgeOf("ok", 9), badgeOf("tight", 4), badgeOf("short", 3), badgeOf("muted", null)], ["OK · 9 min", "Tight · 4 min", "Short · 3 min", "Change"]);
  assert.deepEqual(keyFor(4).map((one) => [one.label, one.text]), [["OK", "6+ min"], ["Tight", "4 to 5 min"], ["Short", "under 4, or gone"]]);
  assert.deepEqual(keyFor(null), []);
});

test("the change on every row is in the hub's words, with the station from the board, never a fixed name", () => {
  assert.equal(changeWords("Midtown", change()), "Change at Midtown: 07:24 to 07:33, platform 15 (9 min)");
  assert.equal(changeWords("Elsewhere", change({ expected: "07:36", platform: null, minutes: null, bus: true })), "Change at Elsewhere: 07:24 to 07:36, by bus");
  const page = trainPageView(details([row("07:14"), row("07:29")], { via: "Another Place" }), { checkedAt: "", focus: null, guest: false });
  for (const one of page.rows) assert.match(one.change?.words ?? "", /^Change at Another Place: /);
  const source = readFileSync(new URL("./wall-train.js", import.meta.url), "utf8") + readFileSync(new URL("./src/wall-train-view.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /Change at [A-Z]/, "the station is always the board's, never written in");
});

test("every row keeps a clean slot for a tram line, empty until trams come", () => {
  const one = rowView(row("07:14"), "Midtown", 4, null);
  assert.equal(one.tram, null);
  assert.ok("tram" in one);
});

test("a row shows a platform move, a moved connection's platform, and a missed change with what you're on now", () => {
  const moved = rowView(row("07:14", { platform: "2", platformWas: "1", change: change({ platform: "12", platformWas: "15" }) }), "Midtown", 4, "07:14");
  assert.deepEqual([moved.platform, moved.platformWas, moved.change?.platformWas, moved.focus], ["2", "1", "15", true]);
  const missed = row("07:14", { expected: "07:22", change: change({ leaves: "07:51", platform: "16", minutes: 19 }), changeWas: { leaves: "07:33", platform: "15" }, tightChange: change({ minutes: 1 }) });
  assert.equal(missedWords(missed), "Your 07:33 is down to 1 min, so you're now on the 07:51.");
  assert.equal(missedWords({ ...missed, tightChange: null }), "Your 07:33 can't be made now, so you're now on the 07:51.");
  assert.equal(missedWords({ ...missed, change: null, tightChange: null }), "Your 07:33 can't be made now, and there's no other connection on the board yet.");
  assert.equal(missedWords({ ...missed, cancelled: true }), "");
  assert.equal(rowView(missed, "Midtown", 4, null).note, "Your 07:33 is down to 1 min, so you're now on the 07:51.");
  assert.equal(rowView(row("07:14", { change: null }), "Midtown", 4, null).note, "No connection on the board yet");
  const cancelled = rowView(row("07:14", { cancelled: true, expected: "Cancelled" }), "Midtown", 4, null);
  assert.deepEqual([cancelled.status, cancelled.tone, cancelled.change, cancelled.note], ["Cancelled", "warm", null, ""]);
  assert.deepEqual([rowView(row("07:14", { expected: "07:20" }), "Midtown", 4, null).status, rowView(row("07:14", { expected: "07:20" }), "Midtown", 4, null).leavesWas], ["6 min late", "07:14"]);
});

test("the trains page follows your train, or the first running one, with its line, its change against the walk and the next one if you miss it", () => {
  const rows = [row("07:14", { cancelled: true, expected: "Cancelled", change: null }), row("07:29"), row("07:44", { change: change({ minutes: 4 }) })];
  assert.equal(focusRow(rows, null)?.leaves, "07:29");
  assert.equal(focusRow(rows, "07:44")?.leaves, "07:44");
  assert.equal(focusRow(rows, "07:14")?.leaves, "07:29", "a cancelled train isn't followed");
  const page = trainPageView(details(rows, { updates: 2 }), { checkedAt: "07:21", focus: "07:44", guest: false });
  assert.equal(page.title, "Northgate → Southfield");
  assert.equal(page.sub, "Change at Midtown · 2 updates on the board · checked 07:21");
  const journey = page.journey;
  assert.ok(journey !== null);
  assert.deepEqual([journey.kicker, journey.title, journey.change?.state, journey.change?.badge, journey.change?.foot], ["Your train", "On the 07:44 · arrive 08:21", "tight", "Tight · 4 min", "4 min to change · you need about 4 to cross"]);
  assert.deepEqual(journey.stops.map((stop) => [stop.kind, stop.name, stop.time]), [["from", "Northgate", "07:44"], ["change", "Midtown · change trains", "07:24"], ["to", "Southfield", "08:21"]]);
  assert.equal(journey.fallbackTitle, "If you miss the 07:33");
  assert.deepEqual(journey.fallbacks, [{ time: "07:51", platform: "platform 16", arrive: "arrive 08:44" }]);
  assert.deepEqual(page.rows.map((one) => one.focus), [false, false, true]);
  assert.equal(trainPageView(details(rows), { checkedAt: "", focus: "07:44", guest: true }).journey?.kicker, "Next train", "a guest isn't shown which train is yours");
  assert.equal(trainPageView(details(rows), { checkedAt: "", focus: "07:44", guest: true }).journey?.title.startsWith("On the 07:29"), true);
  assert.equal(trainPageView(details([]), { checkedAt: "", focus: null, guest: false }).empty, "Nothing on the board right now. It only looks about two hours ahead.");
});

test("a re-planned journey says so, strikes the old connection and shows the new change", () => {
  const missed = row("07:14", { expected: "07:22", arrivesExpected: "08:44", change: change({ arrives: "07:32", arrivesWas: "07:24", leaves: "07:51", platform: "16", minutes: 19 }), changeWas: { leaves: "07:33", platform: "15" } });
  const journey = trainPageView(details([missed]), { checkedAt: "", focus: "07:14", guest: false }).journey;
  assert.ok(journey !== null);
  assert.equal(journey.replanned, "Your 07:33 can't be made now, so you're now on the 07:51.");
  assert.deepEqual([journey.stops[1].time, journey.stops[1].timeWas, journey.stops[1].noteWas, journey.stops[1].note], ["07:32", "07:24", "07:33, platform 15", "then 07:51, platform 16"]);
  assert.deepEqual([journey.change?.wasWords, journey.change?.words], ["07:33, platform 15", "Change at Midtown: 07:32 to 07:51, platform 16 (19 min)"]);
  const gone = trainPageView(details([{ ...missed, change: null, fallback: null }]), { checkedAt: "", focus: "07:14", guest: false }).journey;
  assert.deepEqual([gone?.change?.state, gone?.change?.badge], ["short", "Missed"]);
});

test("the gap bar fills to fifteen minutes and marks the walk", () => {
  assert.deepEqual(gapBar(9, 4), { fill: 0.6, mark: 4 / 15 });
  assert.deepEqual(gapBar(27, 4), { fill: 1, mark: 4 / 15 });
  assert.deepEqual(gapBar(null, null), { fill: 0, mark: null });
});

test("the countdown ring lights what's left of twenty minutes, clockwise to the top", () => {
  assert.deepEqual(ringOf(20 * 60_000), { lit: 60, angle: 0 });
  assert.deepEqual(ringOf(5 * 60_000), { lit: 15, angle: 270 });
  assert.deepEqual(ringOf(0), { lit: 0, angle: 360 });
  assert.deepEqual(ringOf(40 * 60_000), { lit: 60, angle: 0 });
});

test("the leave page counts down to the door, names the walk and the station from the board, and shows your train's change", () => {
  const view = leavePageView(leave(), details([row("07:14"), row("07:29"), row("07:44"), row("07:59"), row("06:59")]), { now: at, clock: "06:50" });
  assert.deepEqual([view.title, view.door, view.big, view.says, view.line, view.walkLine, view.now], ["Office day · leave by 06:58", "Out the door · 06:58", "8", "until you leave", "Leave by 06:58", "12 min walk to Northgate", "06:50"]);
  assert.deepEqual(view.ring, ringOf(8 * 60_000));
  assert.deepEqual(view.card, { status: "On time", tone: "good", title: "07:14 from Northgate", platform: "Platform 1", change: "Change at Midtown: 07:24 to 07:33, platform 15 (9 min)", changeState: "ok", badge: "OK · 9 min", arrive: "Arrive Southfield 08:21" });
  assert.equal(view.late, null);
  assert.deepEqual(view.later.map((one) => one.leaves), ["07:29", "07:44", "07:59"], "later trains only, three at most");
  assert.equal(view.laterTitle, "Later trains");
  assert.equal(view.note, "");
});

test("before the train page is read, the leave page still counts down from the nudge's own facts", () => {
  const view = leavePageView(leave({ late: 6, expected: "07:20", leaveAt: "07:04" }), null, { now: at, clock: "06:50" });
  assert.deepEqual([view.card.title, view.card.status, view.card.change, view.card.arrive, view.walkLine, view.later.length], ["07:14 from the station", "6 min late", "", "", "12 min walk to the station", 0]);
});

test("a late train steps the ring back: the late card shows the new leave time against the planned one, and the change at its new time", () => {
  const late = row("07:14", { expected: "07:20", change: change({ arrives: "07:30", arrivesWas: "07:24", minutes: 3 }) });
  const view = leavePageView(leave({ late: 6, expected: "07:20", leaveAt: "07:04", due: "2026-12-01T07:04:00.000Z" }), details([late, row("07:29"), row("07:44")]), { now: at, clock: "06:50" });
  assert.equal(view.big, "14");
  assert.ok(view.late !== null);
  assert.deepEqual([view.late.headline, view.late.leaveWas, view.late.leaveNow, view.late.left, view.late.was], ["The train's 6 min late, so the ring steps back", "06:58", "07:04", "14", "min, was 8"]);
  assert.equal(view.late.detail, "The 07:14 now leaves 07:20. Change at Midtown: 07:30 to 07:33, platform 15 (3 min)");
  assert.ok(view.late.to < view.late.from, "the step back runs from the old point to the new");
  assert.deepEqual([view.card.changeState, view.card.badge], ["short", "Short · 3 min"]);
  assert.equal(view.later.length, 1, "room for one later train beside the late card");
  const cancelled = leavePageView(leave({ train: "07:29", usualCancelled: true, leaveAt: "07:13", due: "2026-12-01T07:13:00.000Z" }), null, { now: Date.parse("2026-12-01T07:00:00Z"), clock: "07:00" });
  assert.equal(cancelled.late?.headline, "The 07:14 is cancelled, so it's the 07:29");
});

test("after the nudge the page counts to the last call, and a board it couldn't read says the times are timetabled", () => {
  const view = leavePageView(leave({ kind: "last", due: "2026-12-01T07:02:00.000Z", board: "timetable" }), null, { now: at, clock: "06:50" });
  assert.deepEqual([view.title, view.door, view.says, view.line, view.last, view.late], ["Last call · go by 07:02", "Last call · 07:02", "until the last call", "Go by 07:02", true, null]);
  assert.equal(view.note, "The board couldn't be read just now, so these are timetabled times.");
});

test("the wall draws the leave page only with Preact loaded, hides what it covers, and takes it off the remote's pointer", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const body = wall.slice(wall.indexOf("function showLeave("), wall.indexOf("function showTrains("));
  assert.match(body, /const views = leaving\.wanted \? preactPages\.viewsFor\(picture, "wall-train-view"\) : null;/);
  assert.match(body, /const on = leave !== null && leaving\.wanted && drawer !== null;/);
  assert.match(body, /document\.body\.classList\.toggle\("ln-on", on\);/);
  assert.ok(body.indexOf("loaded.forgetLeave(into)") > 0);
  assert.match(wall, /leaving\.on = showLeave\(picture, now, lookUpOn\);\n  bigTimer\.on = !leaving\.on && bigTimerShown\(/);
  assert.match(wall, /!document\.body\.classList\.contains\("ln-on"\) && (?:!document\.body\.classList\.contains\("[a-z0-9-]+"\) && )*!fullPages/, "the pointer skips what the leave page hides");
  assert.match(wall, /fullPages\.push\("tn-shown"\);/);
  assert.match(wall, /const id = pages\.opened\?\.page\.id \?\? \(leaving\.wanted \|\| /, "the train details are read while the leave page wants them");
  assert.match(wall, /if \(leaving\.on\) return leaveSpot;/);
  const trains = wall.slice(wall.indexOf("function showTrains("), wall.indexOf("function showPageMap("));
  assert.match(trains, /const details = isTrainMore\(got\) \? got : null;/);
  assert.match(trains, /const views = details === null \? null : preactPages\.viewsFor\(state\.picture, "wall-train-view"\);/);
  assert.ok(trains.indexOf("loaded.forgetTrains(into)") > 0);
  assert.match(wall, /const trainsShown = showTrains\(open, now\);/);
  assert.match(wall, /if \(setsShown \|\| trainsShown \|\| memoryShown/);
});

test("the pages' CSS is prefixed, at least 14px, linked from the wall, and pauses its animations unless the page is up", () => {
  const css = readFileSync(new URL("./wall-train.css", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.ok(html.includes('<link rel="stylesheet" href="wall-train.css">'));
  assert.ok(html.includes('<section id="ln" class="ln-page"') && html.includes('<section id="tn" class="tn-page"'));
  const classes = new Set([...css.matchAll(/\.([a-z][a-z0-9-]*)/g)].map((match) => match[1]));
  const outside = ["stage", "system", "top", "clock", "middle", "morning", "quiet", "music", "music-side", "bt", "gc-card", "wx-top", "jarvis", "arcs", "moons", "sun", "visualiser", "countdown", "label", "t-good", "t-warm", "t-muted", "s-ok", "s-tight", "s-short", "s-muted"];
  for (const name of classes) assert.ok(name.startsWith("ln-") || name.startsWith("tn-") || outside.includes(name), name);
  const others = ["./wall.css", "./wall-low-power.css", "./wall-pong.css", "./wall-sky.css", "./style.css"].map((path) => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");
  for (const name of classes) if (name.startsWith("ln-") || name.startsWith("tn-")) assert.ok(!others.includes(`.${name}`), `${name} clashes`);
  for (const match of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(match[1]) >= 14, match[0]);
  const still = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  for (const name of [".ln-head-dot::after", ".ln-small-back", ".tn-stop-change .tn-stop-dot::after", ".ln-page", ".tn-page"]) assert.ok(still.includes(name), name);
  const running = [...css.matchAll(/animation: ([a-z-]+) [^;]*infinite;\n  animation-play-state: paused;/g)].map((match) => match[1]);
  assert.deepEqual(running.sort(), ["bt-glow", "ln-step", "tn-pulse"], "three moving layers, each paused until its page is up");
  assert.match(css, /body\.ln-on \.ln-head-dot::after \{\n  animation-play-state: running;/);
  assert.match(css, /body\.ln-on \.ln-small-back \{\n  animation-play-state: running;/);
  assert.match(css, /\.stage\.tn-shown \.tn-journey\.tn-risk \.tn-stop-change \.tn-stop-dot::after \{\n  animation-play-state: running;/);
});

test("the leave ring stays out of Jarvis's caption at the bottom of the stage", () => {
  const css = readFileSync(new URL("./wall-train.css", import.meta.url), "utf8");
  const wall = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
  /** @param {string} text @param {string} rule @param {string} name */
  const px = (text, rule, name) => {
    const body = text.slice(text.indexOf(`${rule} {`));
    const found = body.slice(0, body.indexOf("}")).match(new RegExp(`\\n  ${name}: (-?\\d+)px;`));
    assert.ok(found, `${rule} ${name}`);
    return Number(found[1]);
  };
  const dialTop = px(css, ".ln-dial", "top");
  const size = px(css, ".ln-orbit", "width");
  const radius = size / 2;
  const cx = px(css, ".ln-orbit", "left") + radius;
  const cy = dialTop + px(css, ".ln-orbit", "top") + radius;
  const captionLeft = px(wall, ".caption", "left");
  const captionTop = px(wall, ".caption", "top");
  let lowest = -Infinity;
  for (let x = captionLeft; x <= 1280 - captionLeft; x += 1) {
    if (Math.abs(x - cx) >= radius) continue;
    lowest = Math.max(lowest, cy + Math.sqrt(radius * radius - (x - cx) * (x - cx)));
  }
  assert.ok(lowest < captionTop, `the ring reaches ${Math.round(lowest)}px over the caption, which starts at ${captionTop}px`);
  assert.ok(dialTop + px(css, ".ln-door", "top") >= 80, "the door label stays under the title");
  assert.equal(px(css, ".ln-now", "top") - dialTop, 326, "Now stays level with the ring's nine o'clock");
});
