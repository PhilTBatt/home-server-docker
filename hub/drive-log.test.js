// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fakeCanvas } from "./drive-rig.js";
import { eventWords, farWords, fitted, guessedFacts, heardAt, hisAt, hisWords, indexAt, leadWords, lengthWords, measuredFacts, notKnown, nowWords, spreadWords } from "./drive-log-words.js";
import { PageElement, pageEvent } from "./page-dom.js";
import { offline, openPage, replied } from "./page-rig.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const ids = { new: "0000000a", old: "0000000b", real: "0000000c" };

/** @param {string} id @param {Record<string, unknown>} [more] @returns {any} */
const headOf = (id, more = {}) => ({
  v: 1, id, started: "2026-12-14T08:00:00.000Z", lengthMs: 4000, robot: "Pretend robot", pretend: true, wheels: "two", top: 60, why: "asked",
  measured: { heldMs: 3000, movingMs: 2500, reportsASecond: 19.8, back: { usual: 40, worst: 90, count: 50 }, gapMs: 70, lost: 0, picturesASecond: 11.5, sight: { usual: 120, worst: 300, count: 50 }, lateMs: 1000, nearestMm: 210, nearStops: 1, echoesHeard: 0.8, starting: null, stopping: { usual: 100, worst: 100, count: 1 }, batteryLeast: null },
  guessed: { distanceMm: 1234, topMmS: 210, meanMmS: 150, turned: 720 }, wall: null, ...more,
});
const body = {
  everyMs: 100,
  rows: [[0, 0, 0, 0, 0, 0, 0, 0, "let-go", 40, 100], [1000, 0, 200, 0, 200, 1, 0, 0, null, 50, null], [2000, 0, 400, 0, 0, 1, 0, 0, "near", 60, 300], [3000, 100, 400, 90, 100, 1, 0, 0, null, null, 120]],
  echoes: [[500, 0, 100, 0, 0, 700], [900, 0, 180, 0, 0, null], [2500, 0, 400, 90, 0, 300]],
  events: [{ t: 0, kind: "driver", value: "<b>Nunchuk</b>" }, { t: 1000, kind: "go", value: null }, { t: 2000, kind: "stop", value: "near" }],
  eventsLeftOut: 0,
};
const drives = [headOf(ids.new), headOf(ids.old, { started: "2026-12-13T08:00:00.000Z", guessed: { distanceMm: 5000, topMmS: 100, meanMmS: 50, turned: 0 } }), headOf(ids.real, { pretend: false, robot: "Robot", started: "2026-12-12T08:00:00.000Z" })];

/** @param {{ logs?: any, one?: any, films?: any, replies?: Record<string, any> }} [options] */
async function openLogs({ logs = drives, one = body, films = {}, replies = {} } = {}) {
  const canvas = fakeCanvas();
  Object.assign(PageElement.prototype, { getContext: () => canvas.context });
  /** @type {any[]} */
  let kept = logs;
  const each = Object.fromEntries(Object.values(ids).flatMap((id) => [
    [`/api/drive/logs/${id}`, () => ({ head: kept.find((/** @type {any} */ log) => log.id === id), body: one })],
    [`DELETE /api/drive/logs/${id}`, () => ((kept = kept.filter((/** @type {any} */ log) => log.id !== id)), { ok: true })],
  ]));
  const page = await openPage({
    html: read("./drive-log.html"), script: "drive-log.js",
    replies: { "/api/drive/logs": () => ({ logs: kept, films: structuredClone(films) }), ...each, ...replies },
    around: {
      requestAnimationFrame: (/** @type {(now: number) => void} */ run) => setTimeout(() => run(Date.now()), 16),
      performance: { now: () => Date.now() },
      getComputedStyle: () => ({ getPropertyValue: () => "" }),
      devicePixelRatio: 1,
      createImageBitmap: async (/** @type {Blob} */ body) => ({ name: await body.text(), width: 320, height: 240, close() {} }),
    },
  });
  await page.pass(100, 20);
  return {
    ...page, canvas,
    picks: () => page.page.querySelectorAll(".log-pick"),
    methods: () => page.asks.map((ask) => `${ask.method} ${ask.path}`),
    tables: () => page.page.querySelectorAll("#log-numbers section").map((box) => ({ title: box.querySelector("h3")?.textContent, rows: box.querySelectorAll("tr").map((row) => row.children.map((cell) => cell.textContent)) })),
    async set(/** @type {string} */ id, /** @type {string} */ value, /** @type {string} */ type) {
      const part = /** @type {any} */ (page.page.getElementById(id));
      part.value = value;
      part.dispatchEvent(pageEvent(type));
      await page.pass(20, 20);
    },
  };
}

test("the newest drive opens by itself, with what was measured kept apart from what was only worked out", async () => {
  const page = await openLogs();
  assert.deepEqual([page.picks().length, page.picks().map((one) => one.getAttribute("aria-current"))], [3, ["true", "false", "false"]]);
  assert.deepEqual([page.shown("log-says"), page.shown("log-one"), page.text("log-more"), page.shown("log-more")], [false, true, "And 0 more that weren't written down.", false]);
  const [measured, guessed] = page.tables();
  assert.deepEqual([measured.title, guessed.title], ["Measured", "Worked out"]);
  assert.ok(measured.rows.some(([name, says]) => name === "Hub to robot and back" && says === "40 ms, and 1 in 20 over 90 ms"));
  assert.ok(!measured.rows.some(([name]) => /distance$|fastest|average|battery/i.test(name)), "nothing counted passes for measured, and a battery it never reported isn't a row");
  assert.deepEqual(guessed.rows.slice(0, 3), [["Distance", "About 1.2 m"], ["Fastest", "About 21 cm a second"], ["Average while moving", "About 15 cm a second"]]);
  assert.match(page.page.getElementById("log-numbers")?.textContent ?? "", /nothing on its wheels to check/);
});

test("another drive opens with a tap, and two are compared side by side, a pretend one only with a pretend one", async () => {
  const page = await openLogs();
  const others = () => page.page.querySelectorAll("#log-with option").map((one) => /** @type {any} */ (one).value);
  assert.deepEqual(others(), ["", ids.old]);
  await page.set("log-with", ids.old, "change");
  const guessed = page.tables()[1].rows;
  assert.deepEqual([guessed[0].length, guessed[1]], [3, ["Distance", "About 1.2 m", "About 5.0 m"]]);
  await page.click(page.picks()[2]);
  assert.deepEqual([page.text("log-lead"), others(), page.tables()[1].rows[0].length], ["Robot, two wheels, starting at top speed 60%. It ended because drive mode was turned off.", [""], 2]);
});

test("a drive Jarvis drove says so on the list and in it, one he drove some of says that, and any other says nothing about him", async () => {
  const his = { measured: { ...headOf(ids.new).measured, heldMs: 0, himselfMs: 2500 } };
  const some = { measured: { ...headOf(ids.old).measured, himselfMs: 1000 }, started: "2026-12-13T08:00:00.000Z" };
  const events = [{ t: 0, kind: "driver", value: "Jarvis" }, { t: 0, kind: "go", value: null }, { t: 1500, kind: "stop", value: "let-go" }, { t: 1900, kind: "pause", value: 6000 }, { t: 2000, kind: "driver", value: "Nunchuk" }, { t: 2000, kind: "go", value: null }, { t: 3000, kind: "stop", value: "let-go" }];
  const rows = [[0, 0, 0, 0, 80, 0.4, 0, 0, null, 40, null], [1500, 0, 100, 0, 0, 0, 0, 0, "let-go", 40, null], [2000, 0, 200, 0, 200, 1, 0, 0, null, 40, null], [3000, 0, 300, 0, 0, 0, 0, 0, "let-go", 40, null]];
  const page = await openLogs({ logs: [headOf(ids.new, his), headOf(ids.old, some), drives[2]], one: { ...body, rows, events } });
  assert.deepEqual(page.picks().map((one) => / · (Jarvis drove[a-z ]*)$/.exec(one.textContent)?.[1]), ["Jarvis drove", "Jarvis drove some of it", undefined]);
  assert.match(page.text("log-lead"), /top speed 60%\. Jarvis drove\. It ended because/);
  const row = (/** @type {string} */ name) => page.tables()[0].rows.find(([one]) => one === name)?.slice(1);
  assert.deepEqual([row("Time Jarvis was driving"), row("Time you were holding to drive")], [["3 s"], ["0 s"]]);
  assert.deepEqual(page.page.querySelectorAll(".log-jump").map((one) => one.children[1].textContent), ["Jarvis took the controls", "Set off", "Stopped", "Stood still for 6 s", "Nunchuk took the controls", "Set off", "Let go"]);
  const at = async (/** @type {number} */ t) => (await page.set("log-when", String(t), "input"), page.text("log-now"));
  assert.deepEqual([await at(0), await at(1500), await at(2000), await at(3000)], ["0:00 · Jarvis driving · About 8 cm a second · robot 40 ms", "0:01 · Standing still · robot 40 ms", "0:02 · About 20 cm a second · robot 40 ms", "0:03 · Not held · robot 40 ms"]);
  await page.click(page.picks()[2]);
  assert.deepEqual([row("Time Jarvis was driving"), /Jarvis/.test(page.text("log-lead")), page.page.querySelectorAll(".log-jump")[2].children[1].textContent], [undefined, false, "Let go"]);
});

test("one of Jarvis's drives beside one from before he could drive says nought for the old one, whichever is open", async () => {
  const page = await openLogs({ logs: [headOf(ids.new, { measured: { ...headOf(ids.new).measured, himselfMs: 1500 } }), drives[1]] });
  const row = () => page.tables()[0].rows.find(([one]) => one === "Time Jarvis was driving");
  await page.set("log-with", ids.old, "change");
  assert.deepEqual(row(), ["Time Jarvis was driving", "2 s", "0 s"]);
  await page.click(page.picks()[1]);
  assert.equal(row(), undefined);
  await page.set("log-with", ids.new, "change");
  assert.deepEqual(row(), ["Time Jarvis was driving", "0 s", "2 s"]);
});

test("a replay moves on its own, pauses, goes faster, stops at the end and starts again", async () => {
  const page = await openLogs();
  const at = () => Number(/** @type {any} */ (page.page.getElementById("log-when")).value);
  await page.click("log-go");
  await page.pass(1000, 20);
  const slow = at();
  assert.ok(slow > 800 && slow < 1200, String(slow));
  assert.equal(page.text("log-go"), "Pause");
  await page.click("log-go");
  const held = at();
  await page.pass(500, 20);
  assert.deepEqual([at(), page.text("log-go")], [held, "Play"]);
  await page.click("log-fast");
  await page.click("log-go");
  await page.pass(400, 20);
  assert.ok(at() - held > 1200, `${at() - held}`);
  await page.pass(1500, 20);
  assert.deepEqual([at(), page.text("log-go")], [4000, "Play again"]);
  await page.click("log-go");
  assert.ok(at() < 500);
});

test("the slider and what happened both go to that moment, and names on it are only ever words", async () => {
  const page = await openLogs();
  await page.set("log-when", "2000", "input");
  assert.equal(page.text("log-now"), "0:02 · Something's in the way · robot 60 ms · picture 300 ms");
  const jumps = page.page.querySelectorAll(".log-jump");
  assert.deepEqual(jumps.map((one) => one.children[1].textContent), ["<b>Nunchuk</b> took the controls", "Set off", "Something's in the way"]);
  assert.equal(page.page.querySelectorAll("#log-events b").length, 0);
  await page.click(jumps[1]);
  assert.match(page.text("log-now"), /^0:01 · About 20 cm a second/);
});

test("each chart shows one thing, leaves a gap where nothing's known, and isn't drawn with nothing to show", async () => {
  const page = await openLogs();
  const paths = page.page.querySelectorAll(".log-path").map((one) => one.getAttribute("d") ?? "");
  assert.deepEqual([paths.length, paths.map((path) => path.split("M").length - 1)], [3, [1, 1, 2]]);
  assert.equal(page.page.querySelectorAll(".log-line").length, 1, "only the picture has a line it slows at");
  const blind = await openLogs({ one: { ...body, rows: body.rows.map((row) => [...row.slice(0, 10), null]) } });
  assert.equal(blind.page.querySelectorAll(".log-path").length, 2);
});

test("a recorded drive plays its video with the map, says when it wasn't recording, and the video can go on its own", async () => {
  const picture = (/** @type {any} */ ask) => new Response(new Blob([ask.path]), { status: 200, headers: { "content-type": "image/jpeg" } });
  const film = `/api/drive/logs/${ids.new}/film`;
  const page = await openLogs({
    films: { [ids.new]: { frames: 3, bytes: 23_400_000 } },
    replies: { [film]: () => ({ times: [1000, 1100, 2000] }), ...Object.fromEntries([0, 1, 2].map((n) => [`${film}/${n}`, picture])), [`DELETE ${film}`]: () => ({ deleted: ids.new }) },
  });
  const asked = () => page.asks.filter((ask) => ask.path.startsWith(`${film}/`)).map((ask) => ask.path.split("/").at(-1));
  assert.deepEqual([page.shown("log-film"), page.shown("log-film-delete"), /video$/.test(page.picks()[0].textContent), /video$/.test(page.picks()[1].textContent)], [true, true, true, false]);
  await page.set("log-when", "1100", "input");
  await page.pass(100, 20);
  assert.deepEqual([asked().at(-1), page.text("log-film-says")], ["1", "The camera's video, 23 MB"]);
  await page.set("log-when", "2000", "input");
  await page.pass(100, 20);
  assert.equal(asked().at(-1), "2");
  const before = asked().length;
  await page.set("log-when", "3500", "input");
  await page.pass(100, 20);
  assert.deepEqual([asked().length, page.text("log-film-says")], [before, "It wasn't recording then"]);
  await page.click("log-film-delete");
  assert.deepEqual([page.text("log-film-delete"), page.text("log-delete")], ["Tap again to delete it for good", "Delete this drive"]);
  await page.click("log-delete");
  assert.deepEqual([page.text("log-film-delete"), page.methods().some((one) => one.startsWith("DELETE"))], ["Delete the video", false], "one tap on each deletes nothing");
  await page.click("log-film-delete");
  await page.click("log-film-delete");
  await page.pass(100, 20);
  assert.deepEqual([page.methods().filter((one) => one.startsWith("DELETE")), page.shown("log-film"), page.shown("log-film-delete"), page.shown("log-one"), page.picks().length], [[`DELETE ${film}`], false, false, true, 3]);
});

test("a video that can't be loaded says so and doesn't keep asking, and one with no video shows none", async () => {
  const film = `/api/drive/logs/${ids.new}/film`;
  const page = await openLogs({ films: { [ids.new]: { frames: 1, bytes: 10 } }, replies: { [film]: () => ({ times: [0] }), [`${film}/0`]: () => replied(404, { error: "gone" }) } });
  await page.pass(500, 20);
  assert.equal(page.text("log-film-says"), "That picture couldn't be loaded");
  assert.equal(page.asks.filter((ask) => ask.path === `${film}/0`).length, 1);
  await page.click(page.picks()[1]);
  assert.deepEqual([page.shown("log-film"), page.shown("log-film-delete")], [false, false]);
});

test("a picture that can't be loaded takes the last one off the screen, so it never stands in for another moment", async () => {
  const film = `/api/drive/logs/${ids.new}/film`;
  const page = await openLogs({ films: { [ids.new]: { frames: 2, bytes: 10 } }, replies: { [film]: () => ({ times: [0, 1100] }), [`${film}/0`]: () => new Response(new Blob(["one"]), { status: 200 }), [`${film}/1`]: () => replied(404, { error: "gone" }) } });
  await page.pass(200, 20);
  const last = () => page.canvas.calls.filter(([name, , , wide, high]) => name === "drawImage" || (name === "clearRect" && wide === 320 && high === 240)).at(-1)?.[0];
  assert.equal(last(), "drawImage");
  await page.set("log-when", "1100", "input");
  await page.pass(100, 20);
  assert.deepEqual([last(), page.text("log-film-says")], ["clearRect", "That picture couldn't be loaded"]);
});

test("videos with no drive to go with are still told, and can be deleted, even with no drives at all", async () => {
  const lost = "0000000f";
  for (const logs of [drives, []]) {
    /** @type {any} */
    const films = { [lost]: { frames: 3, bytes: 5_000_000 } };
    const page = await openLogs({ logs, films, replies: { [`DELETE /api/drive/logs/${lost}/film`]: () => (delete films[lost], { deleted: lost }) } });
    assert.deepEqual([page.shown("log-loose"), page.text("log-loose-says")], [true, "1 video has no drive to play beside (5 MB)"]);
    await page.click("log-loose-delete");
    assert.equal(page.methods().some((one) => one.startsWith("DELETE")), false);
    await page.click("log-loose-delete");
    await page.pass(100, 20);
    assert.deepEqual([page.methods().filter((one) => one.startsWith("DELETE")), page.shown("log-loose")], [[`DELETE /api/drive/logs/${lost}/film`], false]);
  }
});

test("deleting asks twice, goes to the next one, and says when there's nothing left", async () => {
  const page = await openLogs({ logs: drives.slice(0, 1) });
  await page.click("log-delete");
  assert.deepEqual([page.text("log-delete"), page.methods().some((one) => one.startsWith("DELETE"))], ["Tap again to delete it for good", false]);
  await page.pass(5100, 100);
  assert.equal(page.text("log-delete"), "Delete this drive", "it forgets the first tap");
  await page.click("log-delete");
  await page.click("log-delete");
  await page.pass(100, 20);
  assert.ok(page.methods().includes(`DELETE /api/drive/logs/${ids.new}`));
  assert.deepEqual([page.shown("log-one"), page.shown("log-list"), page.shown("log-again")], [false, false, false]);
  assert.match(page.text("log-says"), /^No drives yet/);
});

test("a drive that can't be deleted says so by the button, and stays", async () => {
  const page = await openLogs({ replies: { [`DELETE /api/drive/logs/${ids.new}`]: () => replied(500, { error: "It's still there" }) } });
  assert.equal(page.shown("log-wrong"), false);
  await page.click("log-delete");
  await page.click("log-delete");
  await page.pass(100, 20);
  assert.deepEqual([page.text("log-wrong"), page.shown("log-wrong"), page.shown("log-one"), page.picks().length], ["It's still there", true, true, 3]);
  await page.click(page.picks()[1]);
  assert.equal(page.shown("log-wrong"), false);
});

test("a drive that's slow to open says it's coming, and one that comes after the list was asked for again is left alone", async () => {
  /** @type {(value: any) => void} */
  let late = () => undefined;
  let there = true;
  const page = await openLogs({ replies: { "/api/drive/logs": () => (there ? { logs: drives } : replied(503, { error: "Not now" })), [`/api/drive/logs/${ids.old}`]: () => new Promise((done) => (late = done)) } });
  await page.click(page.picks()[1]);
  await page.pass(600, 20);
  assert.deepEqual([page.text("log-says"), page.shown("log-says")], ["Opening that drive", true]);
  there = false;
  await page.click("log-again");
  await page.pass(100, 20);
  late({ head: drives[1], body });
  await page.pass(100, 20);
  assert.deepEqual([page.text("log-says"), page.shown("log-one")], ["Not now", false]);
});

test("the hub's own words are shown when it says no, with a way to try again", async () => {
  let answer = /** @type {any} */ (() => replied(409, { error: "Not while guests are here" }));
  const page = await openLogs({ replies: { "/api/drive/logs": () => answer() } });
  assert.deepEqual([page.text("log-says"), page.shown("log-again"), page.shown("log-one")], ["Not while guests are here", true, false]);
  answer = () => offline;
  await page.click("log-again");
  await page.pass(100, 20);
  assert.equal(page.text("log-says"), "Can't reach the hub");
  answer = () => ({ logs: drives });
  await page.click("log-again");
  await page.pass(100, 20);
  assert.deepEqual([page.shown("log-says"), page.shown("log-again"), page.shown("log-one")], [false, false, true]);
});

test("a drive that has gone since says so and leaves the others there", async () => {
  const page = await openLogs({ replies: { [`/api/drive/logs/${ids.old}`]: () => replied(404, { error: "That drive isn't kept any more" }) } });
  await page.click(page.picks()[1]);
  assert.deepEqual([page.text("log-says"), page.shown("log-one"), page.shown("log-list")], ["That drive isn't kept any more", false, true]);
  await page.click(page.picks()[0]);
  assert.deepEqual([page.shown("log-says"), page.shown("log-one")], [false, true]);
});

test("the numbers in words: what isn't known says so, and never as nought", () => {
  const blank = headOf(ids.new);
  Object.assign(blank.measured, { back: null, sight: null, reportsASecond: null, picturesASecond: null, nearestMm: null, echoesHeard: null, starting: null, stopping: null, batteryLeast: 5.04 });
  const measured = measuredFacts(blank);
  assert.equal(measured.filter((fact) => fact.says === notKnown).length, 8);
  assert.deepEqual(measured.at(-1), { name: "Lowest battery", says: "5.0 volts" });
  const guessed = guessedFacts({ ...blank, guessed: { distanceMm: 0, topMmS: null, meanMmS: null, turned: 0 }, wall: { share: 0.874, runs: 2 } });
  assert.deepEqual(guessed.slice(1, 3).map((fact) => fact.says), [notKnown, notKnown]);
  assert.equal(guessed[3].says, "About 0 degrees");
  assert.equal(guessedFacts(headOf(ids.new))[3].says, "About 2 full turns");
  assert.equal(guessed[4].says, "Really goes 87 cm for each metre it counts (2 runs)");
  assert.deepEqual([farWords(994), farWords(1000), lengthWords(59_400), lengthWords(61_000), spreadWords({ usual: 5, worst: 5, count: 1 }), spreadWords({ usual: 5, worst: 9, count: 19 })], ["99 cm", "1.0 m", "59 s", "1 min 1 s", "5 ms", "5 ms, and 9 ms at worst"]);
  assert.equal(leadWords({ ...blank, why: "something new" }), "Pretend robot, two wheels, starting at top speed 60%. It ended because it was stopped.");
  assert.deepEqual([eventWords({ t: 0, kind: "view", value: null }), eventWords({ t: 0, kind: "pause", value: 65_000 }), eventWords({ t: 0, kind: "late", value: 300 }), eventWords({ t: 0, kind: "odd", value: 1 })], ["No camera", "Stood still for 1 min 5 s", "The picture fell 300 ms behind", "Something else"]);
  assert.equal(nowWords(undefined), "");
  const named = [{ t: 0, kind: "driver", value: "Jarvis" }];
  assert.deepEqual([hisWords(blank), hisAt(blank, named, 5)], ["", false], "a controller that's only called Jarvis isn't him");
});

test("the map: a moment finds its row, an echo lands where it was heard, and the whole route fits inside", () => {
  const rows = /** @type {[number][]} */ ([[0], [100], [200], [900]]);
  assert.deepEqual([-5, 0, 150, 200, 899, 5000].map((t) => indexAt(rows, t)), [0, 0, 1, 2, 2, 3]);
  const spot = heardAt([0, 100, 100, 90, 0, 500]);
  assert.deepEqual([Math.round(spot?.x ?? 0), Math.round(spot?.y ?? 0), heardAt([0, 0, 0, 0, 0, null])], [600, 100, null]);
  const spots = [{ x: -4000, y: 200 }, { x: 900, y: -3000 }, { x: 0, y: 5000 }];
  const { put } = fitted(spots, 390, 300, 24);
  for (const { x, y } of [...spots, { x: 0, y: 0 }]) {
    const [across, down] = put(x, y);
    assert.ok(across >= 23.9 && across <= 366.1 && down >= 23.9 && down <= 276.1, `${across} ${down}`);
  }
  assert.ok(put(0, 100)[1] < put(0, 0)[1], "ahead is up");
  assert.ok(put(100, 0)[0] > put(0, 0)[0], "right is right");
});

test("the page only talks to the drives' own addresses, runs nothing written in it, and has every part it asks for", () => {
  const [html, script] = [read("./drive-log.html"), read("./drive-log.js")];
  assert.doesNotMatch(html, /style=|<style|onclick|<script>/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML/);
  for (const [, id] of script.matchAll(/part\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), id);
  assert.equal([...script.matchAll(/fetch\(/g)].length, 2);
  assert.match(script, /fetch\(`\/api\/drive\/logs\/\$\{id\}\/film\/\$\{n\}`/);
  assert.match(script, /fetch\(`\/api\/drive\$\{path\}`/);
});

test("two drives tapped quickly: the second opens, and nothing says it's still opening", async () => {
  /** @type {(value: any) => void} */
  let late = () => undefined;
  const page = await openLogs({ replies: { [`/api/drive/logs/${ids.old}`]: () => new Promise((done) => (late = done)) } });
  await page.click(page.picks()[1]);
  await page.pass(200, 20);
  await page.click(page.picks()[2]);
  await page.pass(600, 20);
  assert.deepEqual([page.shown("log-one"), page.shown("log-says"), page.picks()[2].getAttribute("aria-current")], [true, false, "true"]);
  late({ head: drives[1], body });
  await page.pass(100, 20);
  assert.deepEqual([page.shown("log-says"), page.picks()[2].getAttribute("aria-current")], [false, "true"]);
});
