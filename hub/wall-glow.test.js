// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { activityStates, createGlow, eventsOffGapMs, fedMoments, feedAddress, firstAddress, followGlow, freshMs, freshSeen, gapMs, glowBackoff, glowBackoffMostMs, glowLayerId, glowLevelOf, glowOffGapMs, glowPeaks, glowShown, glowStateOf, glowStates, glowStatesOf, glowTable, modeEchoMs, momentColours, momentFor, momentKinds, momentOf, mostQueued, newsMoments, pulseClass, pulseMs, queued, readFeedNews, seenMoments, stateClasses, stateColour, stateTable, steadyClass, stillClass, stillMs } from "./wall-glow.js";
import { modeColours } from "./wall-logic.js";
import { stillNow } from "./wall-low-power.js";

const picture = JSON.parse('{"at":"2026-12-03T19:23:18.000Z","clock":"19:23","day":"Thursday evening","phase":"daytime","mode":null,"modeUntil":null,"speaking":"wobble","remote":false,"wand":false,"weatherTop":"off","standby":null,"notes":null,"music":null,"items":[{"key":"backup","label":"Backup","value":"never","note":"not run yet","colour":"grey","needs":false},{"key":"alerts","label":"Alerts","value":"0","note":"nothing waiting","colour":"grey","needs":false}],"train":null,"timers":[],"playing":null,"morning":null,"glow":"dim"}');
const firstAnswer = JSON.parse('{"day":"2026-12-03","seq":20790000001,"all":true,"events":[{"seq":20790000001,"at":"2026-12-03T19:20:00.000Z","kind":"mode.switched","audience":"room","title":"Mode: Gaming, by voice","facts":{"to":"gaming","from":"normal","by":"voice"}}],"more":0,"reach":"home"}');
const laterAnswer = JSON.parse('{"day":"2026-12-03","seq":20790000004,"all":false,"events":[{"seq":20790000002,"at":"2026-12-03T19:21:00.000Z","kind":"reminder.due","audience":"home","title":"A reminder went off","facts":{"id":"r7","urgent":false,"late":false}},{"seq":20790000003,"at":"2026-12-03T19:21:00.000Z","kind":"backup.ran","audience":"home","title":"The backup ran","facts":{"ok":true}},{"seq":20790000004,"at":"2026-12-03T19:21:00.000Z","kind":"container.unhealthy","audience":"home","title":"speech became unhealthy","facts":{"name":"speech"}}],"more":0,"reach":"home"}');
const css = readFileSync(new URL("./wall-glow.css", import.meta.url), "utf8");
const wallCss = readFileSync(new URL("./wall.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
const js = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
const lowPowerCss = readFileSync(new URL("./wall-low-power.css", import.meta.url), "utf8");
const at = Date.parse("2026-12-03T19:21:10.000Z");

test("the glow's level comes from the API's real picture, and anything but dim or on means no glow", () => {
  assert.equal(glowLevelOf(picture), "dim");
  assert.equal(glowLevelOf({ ...picture, glow: "on" }), "on");
  const { glow, ...off } = picture;
  assert.equal(glow, "dim");
  assert.equal(glowLevelOf(off), null);
  for (const bad of [null, undefined, "on", 1, [], { glow: "off" }, { glow: true }, { glow: "ON" }, { glow: null }]) assert.equal(glowLevelOf(bad), null, JSON.stringify(bad));
});

test("the table is the API's own, pasted from api/src/modules/wall/glow.ts, so real lights can read the same moments", () => {
  assert.equal(JSON.stringify(glowTable()), '{"colours":{"speaking":"#5FD4F4","page":"#8FA8FF","timer":"#F5D547","alert":"#FF9F5A","mode":"#5EE3B0"},"modes":{"normal":"#5FD4F4","gaming":"#FF9F5A","coding":"#F5D547","bedtime":"#8FA8FF","guest":"#5EE3B0","away":"#A9B8CA"},"events":{"mode.switched":{"kind":"mode"},"reminder.due":{"kind":"timer"},"trains.changed":{"kind":"alert"},"container.stopped":{"kind":"alert"},"container.unhealthy":{"kind":"alert"},"monitor.down":{"kind":"alert"},"backup.ran":{"kind":"alert","when":{"ok":false}},"watcher.fired":{"kind":"alert"},"sound.heard":{"kind":"alert"},"phone.rang":{"kind":"alert"}}}');
});

test("Jarvis's states, their colour and the activities behind them are the API's own, pasted from api/src/modules/wall/glow.ts, so real lights speak the glow's language", () => {
  assert.equal(JSON.stringify(stateTable()), '{"states":["listening","thinking","speaking"],"colour":"#5FD4F4","activities":{"heard":"listening","listening":"listening","thinking":"thinking","looking":"thinking","speaking":"speaking"}}');
});

test("five moments, each its own colour, all taken from the mode colours", () => {
  assert.deepEqual([...momentKinds], ["speaking", "page", "timer", "alert", "mode"]);
  const colours = momentKinds.map((kind) => momentColours[kind]);
  assert.equal(new Set(colours).size, 5);
  for (const colour of colours) assert.ok(Object.values(modeColours).includes(colour), colour);
  assert.deepEqual(glowPeaks, { dim: 0.35, on: 0.7 });
  assert.ok(glowPeaks.dim < glowPeaks.on);
});

test("events become moments only by the table, each kind in its own colour whatever the mode", () => {
  assert.deepEqual(momentOf(firstAnswer.events[0]), { kind: "mode", colour: modeColours.guest, mode: "gaming" });
  assert.deepEqual(laterAnswer.events.map(momentOf), [{ kind: "timer", colour: momentColours.timer }, null, { kind: "alert", colour: momentColours.alert }]);
  assert.deepEqual(momentOf({ kind: "backup.ran", facts: { ok: false } }), { kind: "alert", colour: momentColours.alert });
  assert.deepEqual(momentOf({ kind: "mode.switched", facts: { to: "party" } }), { kind: "mode", colour: momentColours.mode, mode: "party" });
  for (const bad of [null, {}, { kind: "deal.found", facts: { count: 1 } }, { kind: "hub.started", facts: {} }, { kind: "toString", facts: {} }, { kind: "phone.rang" }, { kind: 3, facts: {} }]) assert.equal(momentOf(bad), null, JSON.stringify(bad));
  assert.deepEqual(momentOf({ kind: "phone.rang", facts: {} }), { kind: "alert", colour: momentColours.alert });
});

test("the feed's real answers are read, and anything odd is refused whole", () => {
  assert.deepEqual(readFeedNews(firstAnswer)?.seq, 20790000001);
  assert.equal(readFeedNews(firstAnswer)?.all, true);
  assert.equal(readFeedNews(laterAnswer)?.events.length, 3);
  assert.deepEqual(readFeedNews({ day: "2026-12-03", seq: 20790000001, reach: "room", events: [], more: 0 }), { seq: 20790000001, all: false, events: [] });
  for (const bad of [null, [], { seq: -1, events: [] }, { seq: 1.5, events: [] }, { seq: 1, events: null }, { seq: 1, events: [], all: "yes" }, { seq: 1, events: [{ seq: 2, at: "soon", kind: "phone.rang", facts: {} }] }, { seq: 1, events: [{ seq: 2, at: "2026-12-03T19:21:00.000Z", kind: "phone.rang" }] }, { seq: 1, events: Array.from({ length: 501 }, () => ({ seq: 2, at: "2026-12-03T19:21:00.000Z", kind: "phone.rang", facts: {} })) }]) assert.equal(readFeedNews(bad), null, JSON.stringify(bad).slice(0, 80));
});

test("the first read only learns where the feed is, so the day's earlier events never pulse", () => {
  const first = readFeedNews(firstAnswer);
  assert.ok(first !== null);
  assert.deepEqual(newsMoments(first, null, at), { seq: 20790000001, moments: [] });
  const later = readFeedNews(laterAnswer);
  assert.ok(later !== null);
  assert.deepEqual(newsMoments(later, 20790000001, at), { seq: 20790000004, moments: [{ kind: "timer", colour: momentColours.timer }, { kind: "alert", colour: momentColours.alert }] });
  assert.deepEqual(newsMoments(later, 20790000003, at).moments, [{ kind: "alert", colour: momentColours.alert }]);
  assert.deepEqual(newsMoments({ ...later, all: true }, 20690000009, at).moments.length, 2, "a new day's whole answer: the events of the last minute pulse");
  assert.deepEqual(newsMoments({ ...later, all: true }, 20690000009, at + freshMs + 1).moments, [], "and older ones don't");
});

test("the wall's own state: speaking starting, any page change and a mode change pulse, never the first look", () => {
  let seen = freshSeen();
  let got = seenMoments(seen, { speaking: true, page: "trains", mode: "normal" }, 0);
  assert.deepEqual(got.moments, []);
  seen = got.seen;
  got = seenMoments(seen, { speaking: true, page: "trains", mode: "normal" }, 1000);
  assert.deepEqual(got.moments, [], "still speaking is not a new moment");
  got = seenMoments(got.seen, { speaking: false, page: "trains", mode: "normal" }, 2000);
  assert.deepEqual(got.moments, []);
  got = seenMoments(got.seen, { speaking: true, page: "trains", mode: "normal" }, 3000);
  assert.deepEqual(got.moments, [momentFor("speaking")]);
  got = seenMoments(got.seen, { speaking: true, page: null, mode: "normal" }, 4000);
  assert.deepEqual(got.moments, [{ kind: "page", colour: momentColours.page }], "going back is a page change too");
  got = seenMoments(got.seen, { speaking: true, page: "weather", mode: "gaming" }, 5000);
  assert.deepEqual(got.moments, [{ kind: "page", colour: momentColours.page }, { kind: "mode", colour: momentColours.mode, mode: "gaming" }]);
  got = seenMoments(got.seen, { speaking: true, page: "weather", mode: null }, 6000);
  assert.deepEqual(got.moments, [], "a picture with no mode isn't a change of colour");
  got = seenMoments(got.seen, { speaking: true, page: "weather", mode: "coding" }, 7000);
  assert.deepEqual(got.moments, [], "nor is the first picture's mode, after none was known");
  got = seenMoments(seenMoments(freshSeen(), { speaking: false, page: null, mode: null }, 0).seen, { speaking: false, page: null, mode: "gaming" }, 100);
  assert.deepEqual(got.moments, [], "so a wall that loads in gaming mode doesn't pulse");
});

test("a mode switch the feed already pulsed isn't pulsed again when the picture catches up, nor twice from the feed", () => {
  let seen = seenMoments(freshSeen(), { speaking: false, page: null, mode: "normal" }, 0).seen;
  const fed = fedMoments(seen, [momentFor("mode", "gaming"), momentFor("timer")], 1000);
  assert.deepEqual(fed.moments, [momentFor("mode", "gaming"), momentFor("timer")]);
  seen = fed.seen;
  assert.deepEqual(fedMoments(seen, [momentFor("mode", "gaming")], 2000).moments, []);
  assert.deepEqual(seenMoments(seen, { speaking: false, page: null, mode: "gaming" }, 1000 + modeEchoMs - 1).moments, []);
  const late = seenMoments(seen, { speaking: false, page: null, mode: "gaming" }, 1000 + modeEchoMs);
  assert.deepEqual(late.moments, [momentFor("mode", "gaming")]);
  const fromPicture = seenMoments(seenMoments(freshSeen(), { speaking: false, page: null, mode: "normal" }, 0).seen, { speaking: false, page: null, mode: "coding" }, 500);
  assert.deepEqual(fedMoments(fromPicture.seen, [momentFor("mode", "coding")], 900).moments, [], "and the other way round");
});

test("the queue keeps one of each kind, newest first in its place, and at most three", () => {
  let q = queued([], momentFor("alert"));
  q = queued(q.queue, momentFor("mode", "gaming"));
  assert.deepEqual(q, { queue: [momentFor("alert"), momentFor("mode", "gaming")], dropped: 0 });
  q = queued(q.queue, momentFor("mode", "coding"));
  assert.deepEqual(q, { queue: [momentFor("alert"), momentFor("mode", "coding")], dropped: 1 });
  q = queued(q.queue, momentFor("page"));
  q = queued(q.queue, momentFor("timer"));
  assert.equal(mostQueued, 3);
  assert.deepEqual(q, { queue: [momentFor("mode", "coding"), momentFor("page"), momentFor("timer")], dropped: 1 });
});

test("no glow while it's off, the page is hidden, at bedtime or while fitting the corners", () => {
  const on = { level: /** @type {"on"} */ ("on"), hidden: false, bedtime: false, fitting: false };
  assert.equal(glowShown(on), true);
  assert.equal(glowShown({ ...on, level: "dim" }), true);
  assert.equal(glowShown({ ...on, level: null }), false);
  assert.equal(glowShown({ ...on, hidden: true }), false);
  assert.equal(glowShown({ ...on, bedtime: true }), false);
  assert.equal(glowShown({ ...on, fitting: true }), false);
});

function fakeWall() {
  /** @type {{ run: () => void, ms: number, gone: boolean }[]} */
  const timers = [];
  const classes = new Set();
  /** @type {Map<string, string>} */
  const props = new Map();
  const layer = { hidden: /** @type {boolean | string} */ (true), classList: { add: (/** @type {string} */ name) => void classes.add(name), remove: (/** @type {string[]} */ ...names) => names.forEach((name) => classes.delete(name)) }, style: { setProperty: (/** @type {string} */ name, /** @type {string} */ value) => void props.set(name, value) } };
  let now = 0;
  const glow = createGlow(layer, { now: () => now, later: (run, ms) => {
    const timer = { run, ms, gone: false };
    timers.push(timer);
    return () => void (timer.gone = true);
  } });
  const step = () => {
    const next = timers.find((timer) => !timer.gone);
    assert.ok(next !== undefined, "a timer is waiting");
    next.gone = true;
    now += next.ms;
    next.run();
    return next.ms;
  };
  const waiting = () => timers.filter((timer) => !timer.gone).length;
  /** @type {import("./wall-glow.js").GlowSigns} */
  const signs = { level: "on", speaking: false, page: null, mode: "normal", hidden: false, bedtime: false, fitting: false, still: false };
  return { glow, layer, classes, props, step, waiting, signs, setNow: (/** @type {number} */ ms) => void (now = ms) };
}

test("a page change pulses once in its colour at the level's peak, then the layer hides again", () => {
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  assert.equal(wall.layer.hidden, true);
  wall.glow.see({ ...wall.signs, page: "trains" });
  assert.equal(wall.layer.hidden, false);
  assert.deepEqual([...wall.classes], [pulseClass]);
  assert.equal(wall.props.get("--wg-c"), momentColours.page);
  assert.equal(wall.props.get("--wg-peak"), "0.7");
  assert.equal(wall.step(), pulseMs);
  assert.equal(wall.layer.hidden, true);
  assert.deepEqual([...wall.classes], []);
  assert.equal(wall.step(), gapMs);
  assert.equal(wall.waiting(), 0);
  assert.deepEqual(wall.glow.counts, { pulses: 1, stills: 0, dropped: 0, fromFeed: 0, fromWall: 1 });
});

test("dim is the same pulse at a lower peak, and reduced motion or low power gets a still glow instead", () => {
  const wall = fakeWall();
  wall.glow.see({ ...wall.signs, level: "dim", still: true });
  wall.glow.take([momentFor("alert")]);
  assert.deepEqual([...wall.classes], [stillClass]);
  assert.equal(wall.props.get("--wg-peak"), "0.35");
  assert.equal(wall.props.get("--wg-c"), momentColours.alert);
  assert.equal(wall.step(), stillMs);
  assert.equal(wall.glow.counts.stills, 1);
  assert.equal(stillNow(false, { lowPower: true }), true, "low power counts as still, so it takes the still glow");
});

test("moments that come together play one after another, a gap between, and no more than three wait", () => {
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  wall.glow.take([momentFor("timer"), momentFor("alert"), momentFor("mode", "gaming"), momentFor("page"), momentFor("speaking")]);
  const colours = [wall.props.get("--wg-c")];
  while (wall.waiting() > 0) {
    wall.step();
    if (!wall.layer.hidden) colours.push(wall.props.get("--wg-c"));
  }
  assert.deepEqual(colours, [momentColours.timer, momentColours.mode, momentColours.page, momentColours.speaking]);
  assert.equal(wall.glow.counts.pulses, 4);
  assert.equal(wall.glow.counts.dropped, 1);
  assert.equal(wall.glow.counts.fromFeed, 5);
});

test("hiding the page, bedtime or turning it off stops a pulse at once and drops what was waiting; nothing piles up while hidden", () => {
  for (const change of [{ hidden: true }, { bedtime: true }, { level: null }, { fitting: true }]) {
    const wall = fakeWall();
    wall.glow.see(wall.signs);
    wall.glow.take([momentFor("timer"), momentFor("alert")]);
    assert.equal(wall.layer.hidden, false);
    wall.glow.see({ ...wall.signs, ...change });
    assert.equal(wall.layer.hidden, true, JSON.stringify(change));
    assert.deepEqual([...wall.classes], []);
    assert.equal(wall.waiting(), 0);
    wall.glow.take([momentFor("alert")]);
    wall.glow.see({ ...wall.signs, ...change, page: "trains" });
    assert.equal(wall.layer.hidden, true);
    wall.glow.see(wall.signs);
    assert.equal(wall.layer.hidden, false, "the page change back is a moment of its own");
    assert.equal(wall.glow.counts.dropped, 3);
  }
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  wall.glow.take([momentFor("timer")]);
  wall.glow.hush();
  assert.equal(wall.layer.hidden, true);
  assert.equal(wall.waiting(), 0);
});

/**
 * @param {(Response | Error)[]} answers
 * @param {{ on?: () => boolean }} [extra]
 */
function fakeFeed(answers, extra = {}) {
  const stop = new AbortController();
  /** @type {string[]} */
  const asked = [];
  /** @type {number[]} */
  const pauses = [];
  /** @type {import("./wall-glow.js").Moment[][]} */
  const taken = [];
  let refusals = 0;
  const deps = {
    signal: stop.signal,
    on: extra.on ?? (() => true),
    ask: async (/** @type {string} */ address) => {
      asked.push(address);
      const next = answers.shift();
      if (next === undefined) {
        stop.abort();
        throw new Error("done");
      }
      if (next instanceof Error) throw next;
      return next;
    },
    refused: (/** @type {Response} */ response) => {
      if (response.status !== 401) return false;
      refusals++;
      return true;
    },
    pause: async (/** @type {number} */ ms) => void pauses.push(ms),
    take: (/** @type {import("./wall-glow.js").Moment[]} */ moments) => void taken.push(moments),
    now: () => at,
  };
  return { deps, asked, pauses, taken, refusals: () => refusals };
}

/**
 * @param {unknown} body
 * @param {number} [status]
 */
function answer(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("it learns where the feed is, then waits on it for what's new, always asking for the wall's reach", async () => {
  const feed = fakeFeed([answer({ ...firstAnswer, all: undefined }), answer(laterAnswer), answer({ ...laterAnswer, events: [] })]);
  await followGlow(feed.deps);
  assert.deepEqual(feed.asked.slice(0, 3), [firstAddress, feedAddress(20790000001), feedAddress(20790000004)]);
  assert.equal(firstAddress, "/api/events/today?for=home&most=1");
  for (const address of feed.asked) assert.match(address, /[?&]for=home(&|$)/);
  assert.deepEqual(feed.taken, [[{ kind: "timer", colour: momentColours.timer }, { kind: "alert", colour: momentColours.alert }]]);
  assert.deepEqual(feed.pauses, []);
});

test("events off (404) waits a minute and starts again; bad answers and failures back off; 401 shows the pairing and stops", async () => {
  const off = fakeFeed([answer({ error: "The events feed is switched off" }, 404), answer(firstAnswer)]);
  await followGlow(off.deps);
  assert.deepEqual(off.pauses, [eventsOffGapMs]);
  assert.deepEqual(off.asked.slice(0, 2), [firstAddress, firstAddress]);
  const bad = fakeFeed([answer(firstAnswer), answer({ seq: "x" }), answer({}, 423), new Error("network"), answer(laterAnswer)]);
  await followGlow(bad.deps);
  assert.deepEqual(bad.pauses, [glowBackoff(1), glowBackoff(2), glowBackoff(3)]);
  assert.deepEqual(bad.asked.slice(0, 5), [firstAddress, feedAddress(20790000001), feedAddress(20790000001), feedAddress(20790000001), feedAddress(20790000001)]);
  assert.equal(bad.taken.length, 1);
  assert.equal(glowBackoff(40), glowBackoffMostMs);
  const refused = fakeFeed([answer(firstAnswer), answer({}, 401), answer(laterAnswer)]);
  assert.deepEqual(await followGlow(refused.deps), { reads: 1, failures: 0 });
  assert.equal(refused.refusals(), 1);
  assert.equal(refused.asked.length, 2);
});

test("with the glow off or the page hidden it doesn't ask at all, and starts afresh after", async () => {
  let on = false;
  const feed = fakeFeed([answer(firstAnswer), answer(laterAnswer)], { on: () => on });
  feed.deps.pause = async (ms) => {
    feed.pauses.push(ms);
    on = true;
  };
  await followGlow(feed.deps);
  assert.deepEqual(feed.pauses, [glowOffGapMs]);
  assert.deepEqual(feed.asked.slice(0, 2), [firstAddress, feedAddress(20790000001)]);
});

test("wall.html has the one layer at the stage's end and loads the sheet; wall.js wires it in four lines", () => {
  assert.match(html, /<link rel="stylesheet" href="wall-glow\.css">/);
  assert.match(html, new RegExp(`<div id="${glowLayerId}" class="wg-glow" aria-hidden="true" hidden></div>\\n    </div>`));
  assert.equal(html.split(`id="${glowLayerId}"`).length, 2);
  assert.match(js, /const glow = createGlow\(byId\(glowLayerId\)\);/);
  assert.match(js, /glow\.see\(\{ level: touching \? null : glowLevelOf\(picture\), speaking: state\.jarvis\?\.activity === "speaking", page: pages\.opened\?\.page\.id \?\? null, mode: picture\?\.mode \?\? null, hidden: document\.hidden, bedtime: picture\?\.phase === "bedtime", fitting: document\.body\.classList\.contains\("fitting"\), still: stillNow\(stillMotion\.matches, picture\), state: glowStateOf\(glowStatesOf\(picture\), connected \? state\.jarvis : null\) \}\);/);
  assert.match(js, /if \(!touching\) void followGlow\(\{ signal: running\.signal, on: \(\) => glowLevelOf\(state\.picture\) !== null && !document\.hidden,/);
  assert.match(js, /if \(document\.hidden\) glow\.hush\(\);/);
  assert.doesNotMatch(js, /wg-/, "the classes live in wall-glow.js and wall-glow.css only");
});

test("the sheet: its own wg- prefix, nothing wall.css uses, one layer that only fades its opacity, never a shadow", () => {
  const classes = [...css.matchAll(/\.([a-z][\w-]*)/g)].map((match) => match[1]).filter((name) => name !== "captioned");
  assert.ok(wallCss.includes("captioned") || js.includes('"captioned"'), "captioned is the wall's own body class");
  assert.ok(classes.length > 0);
  for (const name of classes) {
    assert.match(name, /^wg-/, name);
    assert.doesNotMatch(wallCss, new RegExp(`\\.${name}\\b`), name);
  }
  assert.doesNotMatch(css, /box-shadow|filter|backdrop|transition/);
  const frames = /@keyframes wg-pulse \{([\s\S]*?)\n\}/.exec(css);
  assert.ok(frames !== null);
  const properties = [...frames[1].matchAll(/([a-z-]+):/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(properties)], ["opacity"]);
  assert.match(css, /will-change: opacity;/);
  assert.match(css, /pointer-events: none;/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\n {2}\.wg-glow\.wg-pulse \{\n {4}animation: none;\n {4}opacity: var\(--wg-peak\);/);
  assert.match(css, /body\.captioned \.wg-glow \{\n {2}--wg-b: 0px;/, "the bottom edge steps aside while Jarvis's caption shows");
  assert.match(css, /\.wg-glow\.wg-pulse \{\n {2}animation: wg-pulse 1\.8s /);
  assert.equal(pulseMs, 1800);
});

test("low power stops the pulse's animation and still shows the still glow, since that's only an opacity", () => {
  assert.match(lowPowerCss, /body\.low-power \*,[\s\S]*animation: none !important;/);
  assert.doesNotMatch(lowPowerCss, /wg-|opacity: 0/);
  assert.match(css, /\.wg-glow\.wg-still \{\n {2}opacity: var\(--wg-peak\);\n\}/);
});

test("Jarvis's states show only with glowStates in the picture beside a glow level, from his real activity words", () => {
  assert.equal(glowStatesOf(picture), false, "the API's picture without WALL_GLOW_STATES");
  assert.equal(glowStatesOf({ ...picture, glowStates: true }), true);
  assert.equal(glowStatesOf({ ...picture, glow: undefined, glowStates: true }), false, "never without a level");
  assert.equal(glowStatesOf({ ...picture, glowStates: "on" }), false);
  const jarvis = { running: true, activity: "listening" };
  assert.equal(glowStateOf(false, jarvis), null, "off, no state");
  assert.equal(glowStateOf(true, jarvis), "listening");
  assert.equal(glowStateOf(true, { ...jarvis, activity: "heard" }), "listening", "the wake word heard means he's listening");
  assert.equal(glowStateOf(true, { ...jarvis, activity: "thinking" }), "thinking");
  assert.equal(glowStateOf(true, { ...jarvis, activity: "looking" }), "thinking");
  assert.equal(glowStateOf(true, { ...jarvis, activity: "speaking" }), "speaking");
  for (const activity of ["waiting", "done", "needs", "toString", "constructor"]) assert.equal(glowStateOf(true, { ...jarvis, activity }), null, activity);
  assert.equal(glowStateOf(true, { ...jarvis, running: false }), null, "not running, no state");
  assert.equal(glowStateOf(true, null), null, "not connected, no state");
  assert.deepEqual(Object.keys(stateClasses), [...glowStates]);
  assert.ok(new Set(Object.values(activityStates)).size === glowStates.length);
});

test("with the states off the glow is exactly as before: Jarvis listening or thinking never lights it", () => {
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  for (const activity of ["listening", "thinking", "heard", "looking"]) {
    wall.glow.see({ ...wall.signs, state: glowStateOf(glowStatesOf(picture), { running: true, activity }) });
    assert.equal(wall.layer.hidden, true, activity);
    assert.deepEqual([...wall.classes], [], activity);
  }
  assert.equal(wall.waiting(), 0);
  assert.equal("states" in wall.glow.counts, false);
});

test("each state has its own calm look in Jarvis's colour, steady while it lasts, and goes when he's done", () => {
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  for (const state of glowStates) {
    wall.glow.see({ ...wall.signs, state });
    assert.equal(wall.layer.hidden, false, state);
    assert.deepEqual([...wall.classes], [stateClasses[state]], state);
    assert.equal(wall.props.get("--wg-c"), stateColour, state);
    assert.equal(wall.waiting(), 0, "a state needs no timer");
  }
  wall.glow.see({ ...wall.signs, state: "listening", level: "dim" });
  assert.equal(wall.props.get("--wg-peak"), "0.35");
  wall.glow.see({ ...wall.signs, state: "thinking", still: true });
  assert.deepEqual([...wall.classes].sort(), [stateClasses.thinking, steadyClass].sort(), "reduced motion or low power: steady");
  wall.glow.see({ ...wall.signs, state: null });
  assert.equal(wall.layer.hidden, true);
  assert.deepEqual([...wall.classes], []);
  assert.equal(stateColour, momentColours.speaking);
  assert.notEqual(stateColour, momentColours.mode, "green stays the mode change's");
  assert.notEqual(stateColour, momentColours.alert);
});

test("an alert or a mode change plays over a state in its own colour, and the state comes back after", () => {
  const wall = fakeWall();
  wall.glow.see({ ...wall.signs, state: "thinking" });
  wall.glow.take([momentFor("alert")]);
  assert.deepEqual([...wall.classes], [pulseClass], "the alert wins");
  assert.equal(wall.props.get("--wg-c"), momentColours.alert);
  wall.glow.see({ ...wall.signs, state: "thinking" });
  assert.deepEqual([...wall.classes], [pulseClass], "a state never cuts an alert short");
  wall.step();
  wall.step();
  assert.deepEqual([...wall.classes], [stateClasses.thinking]);
  wall.glow.see({ ...wall.signs, state: "listening", mode: "gaming" });
  assert.deepEqual([...wall.classes], [pulseClass]);
  assert.equal(wall.props.get("--wg-c"), momentColours.mode, "a mode change is green, whatever state he's in");
  assert.equal(momentColours.mode, modeColours.guest);
  wall.step();
  wall.step();
  assert.deepEqual([...wall.classes], [stateClasses.listening]);
});

test("speaking keeps its one pulse when he starts, then the speaking state follows it", () => {
  const wall = fakeWall();
  wall.glow.see(wall.signs);
  wall.glow.see({ ...wall.signs, speaking: true, state: "speaking" });
  assert.deepEqual([...wall.classes], [pulseClass]);
  assert.equal(wall.props.get("--wg-c"), momentColours.speaking);
  wall.step();
  wall.step();
  assert.deepEqual([...wall.classes], [stateClasses.speaking]);
});

test("hidden, bedtime or turned off: no state shows, and it comes back when the wall shows again", () => {
  for (const change of [{ hidden: true }, { bedtime: true }, { level: null }, { fitting: true }]) {
    const wall = fakeWall();
    wall.glow.see({ ...wall.signs, state: "listening" });
    assert.equal(wall.layer.hidden, false);
    wall.glow.see({ ...wall.signs, ...change, state: "listening" });
    assert.equal(wall.layer.hidden, true, JSON.stringify(change));
    wall.glow.see({ ...wall.signs, state: "listening" });
    assert.deepEqual([...wall.classes], [stateClasses.listening], JSON.stringify(change));
  }
});

test("the states' sheet only changes opacity, calm and slow, and stands still with reduced motion or low power", () => {
  for (const name of ["wg-breathe", "wg-speak"]) {
    const frames = new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css);
    assert.ok(frames !== null, name);
    assert.deepEqual([...new Set([...frames[1].matchAll(/([a-z-]+):/g)].map((match) => match[1]))], ["opacity"], name);
  }
  assert.match(css, /\.wg-glow\.wg-listening \{\n {2}opacity: calc\(var\(--wg-peak\) \* 0\.4\);\n\}/, "listening is steady and low");
  assert.match(css, /\.wg-glow\.wg-thinking \{\n {2}opacity: [^\n]+\n {2}animation: wg-breathe 4s ease-in-out infinite;/, "thinking breathes slowly");
  assert.match(css, /\.wg-glow\.wg-speaking \{\n {2}opacity: [^\n]+\n {2}animation: wg-speak 1\.8s /, "speaking keeps the speaking pulse's beat");
  assert.match(css, /\.wg-glow\.wg-steady \{\n {2}animation: none;/);
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.wg-glow\.wg-thinking,\n {2}\.wg-glow\.wg-speaking \{\n {4}animation: none;/);
});
