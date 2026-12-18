// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { isProjectsPage, projectsView } from "./wall-projects.js";
import { activityOf, commitWhen, daysView, jarvisPoint, moonsAround, mostMoons, orbitView, projectView, slotPoints, weekWords } from "./wall-projects-r9.js";

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";
const now = Date.parse("2026-11-30T12:00:00.000Z");
const pasted = '{"kind":"projects","source":{"state":"ok","why":null},"at":"2026-11-30T11:00:00.000Z","guest":false,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-30T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile"]},"actions":true,"tests":{"state":"failing","at":"2026-11-30T10:04:00.000Z"},"next":"Fix the shuffle"},{"name":"SmallNet","private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":"A private message","days":9,"monthCommits":31,"todos":{"from":"issues","count":1,"more":false,"items":["A private todo"]},"actions":true,"tests":{"state":"passing","at":null},"next":null}],"r9":{"projects":[{"slot":5,"week":3,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,2]},{"slot":6,"week":0,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0]}],"open":{"index":0,"commits":[{"at":"2026-11-30T10:00:00.000Z","message":"Draw the cards in a fan"},{"at":"2026-11-30T08:15:00.000Z","message":"Shuffle with a seed"},{"at":"2026-11-28T21:40:00.000Z","message":"Start the discard pile"},{"at":"2026-11-20T19:05:00.000Z","message":null}],"todos":["Shuffle with a seed","A discard pile"],"run":"tests","brain":{"state":"ok","notes":[{"path":"areas/card-game.md","text":"The card game needs a discard pile."}]}}}}';
const pastedGuest = '{"kind":"projects","source":{"state":"ok","why":null},"at":"2026-11-30T11:00:00.000Z","guest":true,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-30T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile"]},"actions":true,"tests":{"state":"failing","at":"2026-11-30T10:04:00.000Z"},"next":null},{"name":null,"private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":null,"days":9,"monthCommits":31,"todos":{"from":"issues","count":1,"more":false,"items":[]},"actions":true,"tests":{"state":"passing","at":null},"next":null}],"r9":{"projects":[{"slot":5,"week":3,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,2]},{"slot":6,"week":0,"weekMore":false,"recent":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0,0]}],"open":{"index":1,"commits":[],"todos":[],"run":null,"brain":{"state":"guest","notes":[]}}}}';

/** @returns {any} */
function fromTheApi() {
  return JSON.parse(pasted);
}

/**
 * @param {(page: any) => void} change
 * @returns {unknown}
 */
function changed(change) {
  const page = fromTheApi();
  change(page);
  return page;
}

test("the API's real output with r9 is taken, in normal and guest mode, and the plain page still draws from it", () => {
  assert.ok(isProjectsPage(fromTheApi()));
  assert.ok(isProjectsPage(JSON.parse(pastedGuest)));
  const page = fromTheApi();
  assert.equal(projectsView(page, now).cards.length, 2, "without Preact the plain cards draw the same page");
  assert.ok(isProjectsPage({ ...page, r9: { ...page.r9, open: null } }));
});

test("bad r9 parts are refused, and a guest page can't carry a private project's words or the brain", () => {
  const bad = [
    changed((page) => (page.r9.extra = 1)),
    changed((page) => (page.r9 = null)),
    changed((page) => page.r9.projects.pop()),
    changed((page) => (page.r9.projects[1].slot = page.r9.projects[0].slot)),
    changed((page) => (page.r9.projects[0].slot = 12)),
    changed((page) => (page.r9.projects[0].week = 31)),
    changed((page) => (page.r9.projects[0].weekMore = "no")),
    changed((page) => page.r9.projects[0].recent.pop()),
    changed((page) => (page.r9.projects[0].recent[3] = -1)),
    changed((page) => (page.r9.open.index = 2)),
    changed((page) => (page.r9.open.commits = Array.from({ length: 11 }, () => page.r9.open.commits[0]))),
    changed((page) => (page.r9.open.commits[0].message = "a\u202eb")),
    changed((page) => (page.r9.open.commits[0].at = "today")),
    changed((page) => (page.r9.open.todos = Array.from({ length: 9 }, () => "x"))),
    changed((page) => (page.r9.open.run = "x".repeat(61))),
    changed((page) => (page.r9.open.brain.state = "maybe")),
    changed((page) => (page.r9.open.brain.notes = Array.from({ length: 3 }, () => page.r9.open.brain.notes[0]))),
    changed((page) => (page.r9.open.brain = { state: "failed", notes: page.r9.open.brain.notes })),
    changed((page) => (page.r9.open.brain.notes[0].text = "")),
    changed((page) => {
      page.guest = true;
      page.projects.forEach((/** @type {any} */ one) => (one.next = null));
    }),
  ];
  bad.forEach((page, i) => assert.equal(isProjectsPage(page), false, `case ${i}`));
  const guest = JSON.parse(pastedGuest);
  for (const change of [(/** @type {any} */ page) => (page.r9.open.commits = [{ at: "2026-11-21T19:30:00.000Z", message: null }]), (/** @type {any} */ page) => (page.r9.open.todos = ["x"]), (/** @type {any} */ page) => (page.r9.open.run = "tests"), (/** @type {any} */ page) => (page.r9.open.brain = { state: "ok", notes: [] })]) {
    const page = JSON.parse(pastedGuest);
    change(page);
    assert.equal(isProjectsPage(page), false, JSON.stringify(page.r9.open));
  }
  assert.ok(isProjectsPage(guest));
});

test("the orbit keeps the key facts on each planet: commits this week, to-dos and failing tests", () => {
  const view = orbitView(fromTheApi(), now, { by: "You asked" });
  assert.ok(view !== null);
  assert.equal(view.by, "You asked");
  assert.deepEqual(view.planets.map((one) => [one.name, one.lines.map((line) => line.text), one.tests, one.broken, one.tone]), [
    ["card-game", ["3 commits this week", "4 to-dos \u00b7 tests failing"], "bad", true, "busy"],
    ["SmallNet", ["No commits this week", "1 to-do \u00b7 tests pass"], "good", false, "month"],
  ]);
  assert.equal(view.planets[0].lines[1].warm, true);
  assert.equal(view.planets[0].label, "card-game: 3 commits this week, 4 to-dos \u00b7 tests failing");
  assert.deepEqual([view.count, view.busy, view.failing], ["2 projects", "1 busy this week", "1 project with tests failing"]);
  assert.equal(view.planets[0].moons.length, 4);
  assert.equal(view.planets[0].latest, true);
  assert.equal(view.planets[0].d, 44, "size grows with days this month");
  assert.equal(view.moving, 2 + 2 + 1 + 1, "Jarvis's ring and glow, two moon rings, one cracked ring, one newest pulse");
  const page = fromTheApi();
  assert.deepEqual([view.planets[0].x, view.planets[0].y], [slotPoints[page.r9.projects[0].slot].x, slotPoints[page.r9.projects[0].slot].y], "each planet sits at the place the hub gave it");
  assert.equal(orbitView({ ...page, r9: undefined }, now), null, "no r9, no orbit");
  assert.equal(moonsAround(40, 20).length, 20);
  assert.equal(Math.min(99, mostMoons), 8);
});

test("in guest mode the orbit names private projects only as private, and the note says so", () => {
  const view = orbitView(JSON.parse(pastedGuest), now);
  assert.ok(view !== null);
  assert.deepEqual(view.planets.map((one) => one.name), ["card-game", "A private project"]);
  assert.match(view.note, /^Guest mode/);
  const late = orbitView(fromTheApi(), now, { guestNow: true });
  assert.equal(late?.planets[1].name, "A private project", "a page read before guest mode is blanked at once");
});

test("every place on the map is on the stage, clear of the heading, the summary and Jarvis's caption, and no two are close", () => {
  for (const point of slotPoints) {
    assert.ok(point.x >= 150 && point.x <= 1130 && point.y >= 110 && point.y <= 530, JSON.stringify(point));
    assert.ok(!(point.x > 390 - 110 && point.x < 890 + 110 && point.y + 30 + 16 + 60 > 543), `caption: ${JSON.stringify(point)}`);
    assert.ok(Math.hypot(point.x - jarvisPoint.x, point.y - jarvisPoint.y) > 150, "clear of Jarvis");
  }
  for (const [i, a] of slotPoints.entries()) for (const b of slotPoints.slice(i + 1)) assert.ok(Math.abs(a.x - b.x) >= 220 || Math.abs(a.y - b.y) >= 110 || (Math.abs(a.x - b.x) >= 160 && Math.abs(a.y - b.y) >= 90), `${JSON.stringify(a)} ${JSON.stringify(b)}`);
});

test("a project's page puts progress and what's broken first, then commits, to-dos and the brain", () => {
  const view = projectView(fromTheApi(), now);
  assert.ok(view !== null);
  assert.equal(view.name, "card-game");
  assert.equal(view.last, "Last commit 2 hours ago");
  assert.deepEqual(view.stats.map((one) => [one.value, one.label]), [["9", "days this month"], ["31", "commits this month"], ["3", "this week"], ["4", "open to-dos"], ["Failing", "tests"]]);
  assert.deepEqual(view.broken, [{ title: "Tests failing", detail: "The latest \u201ctests\u201d run on the main branch failed", when: "Since an hour ago" }]);
  assert.equal(view.days.length, 28);
  assert.deepEqual(view.days.slice(-3).map((one) => one.tone), ["on", "off", "on"]);
  assert.equal(view.days[27].today, true);
  assert.equal(view.daysLabel, "Worked 3 of the last 28 days");
  assert.equal(view.next, "Fix the shuffle");
  assert.deepEqual(view.commits.map((one) => one.when), ["Today 10:00", "Today 08:15", "Sat 28 Nov", "Fri 20 Nov"]);
  assert.equal(view.commits[3].message, "(no message)");
  assert.deepEqual([view.todosHead, view.todos, view.todosMore], ["4 open in TODO.md", ["Shuffle with a seed", "A discard pile"], "and 2 more"]);
  assert.deepEqual([view.brainHead, view.notes, view.brainEmpty], ["From the brain", [{ path: "areas/card-game.md", text: "The card game needs a discard pile." }], ""]);
  assert.equal(view.moving, 2, "today's day and the warm glow");
  const page = fromTheApi();
  assert.equal(projectView({ ...page, r9: { ...page.r9, open: null } }, now), null, "no project open shows the orbit");
});

test("when nothing is broken it says so, and when GitHub can't be read that's what's broken", () => {
  const page = fromTheApi();
  page.projects[0].tests = { state: "passing", at: "2026-11-30T10:04:00.000Z" };
  const fine = projectView(page, now);
  assert.deepEqual([fine?.broken, fine?.fine, fine?.moving], [[], "The latest test run passed an hour ago", 1]);
  page.projects[0].state = "failed";
  assert.deepEqual(projectView(page, now)?.broken.map((one) => one.title), ["Couldn\u2019t be read from GitHub"]);
  page.projects[0].state = "ok";
  page.source = { state: "failed", why: "GitHub refused the read (403)" };
  assert.deepEqual(projectView(page, now)?.broken.map((one) => [one.title, one.detail]), [["GitHub couldn\u2019t be read", "GitHub refused the read (403)"]]);
});

test("a private project's page in guest mode shows counts only and says what's hidden", () => {
  const view = projectView(JSON.parse(pastedGuest), now);
  assert.ok(view !== null);
  assert.deepEqual([view.name, view.message, view.commits, view.commitsEmpty, view.todos, view.todosEmpty, view.next, view.brainEmpty], ["A private project", "", [], "Hidden while guests are here", [], "Hidden while guests are here", "Hidden while guests are here", "Not shown while guests are here"]);
  assert.deepEqual(view.stats.map((one) => one.value), ["9", "31", "0", "1", "Passing"]);
  const text = JSON.stringify(view);
  for (const words of ["SmallNet", "A private message", "A private todo", "secret run", "Fix the shuffle", "discard pile"]) assert.ok(!text.includes(words), words);
});

test("words for activity, the week and days read naturally", () => {
  assert.equal(activityOf(/** @type {any} */ ({ days: 0 }), { slot: 0, week: 0, weekMore: false, recent: [] }), "quiet");
  assert.equal(activityOf(/** @type {any} */ ({ days: 2 }), { slot: 0, week: 0, weekMore: false, recent: [] }), "month");
  assert.equal(activityOf(/** @type {any} */ ({ days: 2 }), { slot: 0, week: 1, weekMore: false, recent: [] }), "busy");
  assert.equal(weekWords({ slot: 0, week: 1, weekMore: false, recent: [] }), "1 commit this week");
  assert.equal(weekWords({ slot: 0, week: 30, weekMore: true, recent: [] }), "30+ commits this week");
  assert.deepEqual(daysView([null, 0, 1, 3]).map((one) => one.tone), ["unknown", "off", "on", "more"]);
  assert.equal(commitWhen("2026-11-29T22:10:00.000Z", now), "Yest. 22:10");
});

test("the pages' CSS is its own file, linked from wall.html, with prefixed classes, text of 14px or more, paused when hidden and stepping aside for the caption", () => {
  const css = readFileSync(`${hubFolder}/wall-projects.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  const wallCss = readFileSync(`${hubFolder}/wall.css`, "utf8") + readFileSync(`${hubFolder}/wall-sky.css`, "utf8") + readFileSync(`${hubFolder}/wall-pong.css`, "utf8") + readFileSync(`${hubFolder}/wall-low-power.css`, "utf8") + readFileSync(`${hubFolder}/style.css`, "utf8");
  assert.match(html, /<link rel="stylesheet" href="wall-projects.css">/);
  assert.match(html, /<div id="pjr-orbit" class="pjr-box" hidden><\/div>/);
  assert.match(html, /<div id="pjr-project" class="pjr-box" hidden><\/div>/);
  assert.doesNotMatch(wallCss, /\.pj[orp]-/, "no pjo-, pjp- or pjr- class anywhere else");
  for (const name of new Set(css.replace(/url\([^)]*\)|"[^"]*"/g, "").match(/\.[a-z][a-z0-9-]*/g) ?? [])) assert.match(name, /^\.(?:pj[orp]-[a-z-]+|pj-(?:page|head|problem|cards|note)|t-(?:busy|month|quiet)|r-(?:good|bad|busy|none)|d-(?:on|more|off|unknown)|captioned)$/, name);
  for (const size of css.match(/font-size:\s*[\d.]+px/g) ?? []) assert.ok(Number(/[\d.]+/.exec(size)?.[0]) >= 14, size);
  for (const frames of css.match(/@keyframes [a-z-]+/g) ?? []) assert.match(frames, /@keyframes pj[op]-/);
  assert.match(css, /\.pjr-box\[hidden\] \{\n  display: none;/, "a hidden box draws nothing, so nothing in it moves");
  assert.match(css, /body\.captioned \.pjp-todos \{\n  opacity: 0\.12;/, "the panel under Jarvis's caption steps aside while he speaks");
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.pjr-box \*/);
  assert.doesNotMatch(css, /@import|url\(/);
  const lowPower = readFileSync(`${hubFolder}/wall-low-power.css`, "utf8");
  assert.match(lowPower, /body\.low-power \*,[\s\S]*animation: none !important/, "low power stops every animation, these included");
});

test("wall.js draws the projects page with Preact only when r9 is there and the views are loaded, and forgets them before the plain draw", () => {
  const wall = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const show = /function showProjects\([\s\S]*?\n\}\n/.exec(wall)?.[0] ?? "";
  assert.match(show, /preactPages\.viewsFor\(state\.picture, "wall-projects-view"\)/);
  assert.match(show, /preactPages\.viewsFor\(state\.picture, "wall-project-view"\)/);
  assert.match(show, /const key = `\$\{path\} /, "the drawing path is in the redraw key");
  const drawn = /function projectsDrawn\([\s\S]*?\n\}\n/.exec(wall)?.[0] ?? "";
  assert.match(drawn, /forgetProjects\(orbitBox\)/);
  assert.match(drawn, /forgetProject\(projectBox\)/);
  assert.match(wall, /export const fullPages = \[[^\]]*"pj-shown"/, "the whole page keeps the pointer off the main wall's items");
});

test("the map has a place for each of up to 12 projects, the first 9 where they always were", () => {
  assert.equal(slotPoints.length, 12);
  assert.deepEqual(slotPoints.slice(0, 9).map((point) => `${point.x},${point.y}`), ["640,122", "904,168", "376,168", "1090,284", "190,284", "962,420", "318,420", "1130,530", "150,530"]);
  const page = fromTheApi();
  const twelve = { ...page, projects: Array.from({ length: 12 }, () => page.projects[0]), r9: { ...page.r9, open: null, projects: Array.from({ length: 12 }, (_, slot) => ({ ...page.r9.projects[0], slot })) } };
  assert.ok(isProjectsPage(twelve));
  assert.equal(orbitView(twelve, now)?.planets.length, 12);
  const reading = { ...page, source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, r9: { ...page.r9, open: null }, projects: page.projects.map((/** @type {any} */ one) => ({ ...one, state: "reading", tests: null, actions: null })) };
  const orbit = orbitView(reading, now);
  assert.deepEqual([orbit?.problem, orbit?.planets[0].broken, orbit?.planets[0].lines.at(-1)], ["", false, { text: "Not read yet", warm: false }]);
  assert.equal(orbitView({ ...reading, projects: [], r9: { projects: [], open: null } }, now)?.emptyText, "Reading your projects from GitHub for the first time");
});

test("yesterday is the London day before when the clocks change", () => {
  assert.equal(commitWhen("2026-10-24T12:00:00.000Z", Date.parse("2026-10-25T23:30:00.000Z")), "Yest. 13:00");
  assert.equal(commitWhen("2027-03-28T12:00:00.000Z", Date.parse("2027-03-28T23:30:00.000Z")), "Yest. 13:00");
});
