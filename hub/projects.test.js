import assert from "node:assert/strict";
import { test } from "node:test";
import { activityStrip, agoText, answerFrom, brainFrom, cardCounts, cardView, ideaNote, nextToSend, projectFrom, projectsSummary, savedNextFrom, stripDays, stripLabel, testsView, timeline, todoLine, todosText, wallBody } from "./projects.js";

const answerText = '{"source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","nextState":"ok","projects":[{"owner":"example-user","name":"card-game","source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","private":false,"pushedAt":"2026-11-29T10:05:00.000Z","defaultBranch":"main","lastCommit":{"sha":"a1b2c3d","at":"2026-11-29T10:00:00.000Z","message":"Draw the cards in a fan"},"commits":[{"sha":"a1b2c3d","at":"2026-11-29T10:00:00.000Z","message":"Draw the cards in a fan"},{"sha":"b2c3d4e","at":"2026-11-29T08:15:00.000Z","message":"Shuffle with a seed"},{"sha":"c3d4e5f","at":"2026-11-28T21:40:00.000Z","message":"Start the discard pile"},{"sha":"d4e5f60","at":"2026-11-26T19:05:00.000Z","message":""}],"month":{"month":"2026-11","days":9,"commits":31,"more":false},"todos":{"from":"file","count":2,"more":false,"items":[{"text":"A discard pile","number":null},{"text":"Card art for the starter deck","number":null}]},"actions":true,"tests":{"name":"tests","status":"completed","conclusion":"success","updatedAt":"2026-11-29T10:04:00.000Z"},"next":{"text":"Make the discard pile work","at":"2026-11-28T20:00:00.000Z"}},{"owner":"example-user","name":"small-net","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","private":true,"pushedAt":"2026-11-21T19:31:00.000Z","defaultBranch":"main","lastCommit":{"sha":"e5f6071","at":"2026-11-21T19:30:00.000Z","message":"Train on the bigger set"},"commits":[{"sha":"e5f6071","at":"2026-11-21T19:30:00.000Z","message":"Train on the bigger set"}],"month":{"month":"2026-11","days":4,"commits":6,"more":false},"todos":{"from":"issues","count":1,"more":false,"items":[{"text":"Loss goes flat after epoch 3","number":12}]},"actions":false,"tests":null,"next":null}]}';
const brainText = '{"state":"ok","words":["card-game","card game","cardgame"],"files":[{"path":"index.md","lines":[{"line":1,"text":"- [[card game]]"}],"more":false},{"path":"areas/card-game.md","lines":[{"line":1,"text":"# The card game"},{"line":4,"text":"The Card Game needs a discard pile."}],"more":false},{"path":"inbox/2026-11-28-idea.md","lines":[{"line":1,"text":"Idea for example-user/card-game"}],"more":false}],"more":false,"stopped":false}';
const now = Date.parse("2026-11-29T12:30:00.000Z");

test("GET /projects's pasted output (from api/src/modules/projects/app-pages.test.ts) is accepted as it is", () => {
  const answer = answerFrom(JSON.parse(answerText));
  assert.ok(answer !== null);
  assert.deepEqual(answer.projects.map((one) => one.name), ["card-game", "small-net"]);
  assert.ok(projectFrom(JSON.parse(answerText).projects[0]) !== null, "one project, as GET /projects/<owner>/<repo> gives it");
});

test("the brain search's pasted output is accepted as it is", () => {
  const found = brainFrom(JSON.parse(brainText));
  assert.ok(found !== null);
  assert.deepEqual(found.files.map((file) => file.path), ["index.md", "areas/card-game.md", "inbox/2026-11-28-idea.md"]);
});

test("bad answers are refused: extra or missing keys, hidden characters, too many, wrong types", () => {
  const good = JSON.parse(answerText);
  const bad = [
    { ...good, extra: 1 },
    { ...good, nextState: "maybe" },
    { ...good, projects: Array.from({ length: 13 }, () => good.projects[0]) },
    { ...good, projects: [{ ...good.projects[0], name: "card\u202egame" }] },
    { ...good, projects: [{ ...good.projects[0], commits: [{ sha: "not hex!", at: "2026-11-29T10:00:00.000Z", message: "x" }] }] },
    { ...good, projects: [{ ...good.projects[0], next: { text: "x".repeat(201), at: "2026-11-29T10:00:00.000Z" } }] },
    { ...good, projects: [{ ...good.projects[0], todos: { ...good.projects[0].todos, items: [{ text: "<b>x</b>\u0000", number: null }] } }] },
    { ...good, projects: [{ ...good.projects[0], tests: { ...good.projects[0].tests, status: "exploded" } }] },
    { ...good, projects: [{ ...good.projects[0], private: "no" }] },
  ];
  for (const one of bad) assert.equal(answerFrom(one), null, JSON.stringify(one).slice(0, 80));
  const brain = JSON.parse(brainText);
  for (const one of [{ ...brain, state: "failed" }, { ...brain, files: Array.from({ length: 9 }, () => brain.files[0]) }, { ...brain, files: [{ ...brain.files[0], lines: [{ line: -1, text: "x" }] }] }, { ...brain, words: ["a", "b", "c", "d"] }]) assert.equal(brainFrom(one), null);
});

test("a card says when he last worked on it, the days this month, the to-dos, the tests and his next step", () => {
  const answer = answerFrom(JSON.parse(answerText));
  assert.ok(answer !== null);
  assert.deepEqual(cardView(answer.projects[0], now), { key: "example-user/card-game", name: "card-game", owner: "example-user", locked: false, last: "Last worked 2 hours ago", message: "Draw the cards in a fan", days: "9 days this month", todos: "2 to-dos in TODO.md", tests: { tone: "good", words: "Tests passing" }, next: "Make the discard pile work", nextEmpty: false, stale: "" });
  const second = cardView(answer.projects[1], now);
  assert.deepEqual([second.locked, second.last, second.todos, second.tests.words, second.nextEmpty, second.stale], [true, "Last worked 7 days ago", "1 open issue", "No GitHub Actions", true, "GitHub refused the read (403): check the token's permissions"]);
});

test("the timeline groups commits by London day, newest first", () => {
  const answer = answerFrom(JSON.parse(answerText));
  assert.ok(answer !== null);
  assert.deepEqual(timeline(answer.projects[0].commits, now), [
    { day: "Today", commits: [{ sha: "a1b2c3d", time: "10:00", message: "Draw the cards in a fan" }, { sha: "b2c3d4e", time: "08:15", message: "Shuffle with a seed" }] },
    { day: "Yesterday", commits: [{ sha: "c3d4e5f", time: "21:40", message: "Start the discard pile" }] },
    { day: "Thu 26 Nov", commits: [{ sha: "d4e5f60", time: "19:05", message: "(no message)" }] },
  ]);
  assert.deepEqual(timeline([{ sha: "abcdef0", at: "2026-07-01T23:30:00.000Z", message: "summer" }], Date.parse("2026-07-10T12:00:00.000Z"))[0].day, "Thu 2 Jul", "in summer, 23:30 UTC is the next London day");
});

test("words for times, tests and to-dos", () => {
  assert.deepEqual(["2026-11-29T12:29:40.000Z", "2026-11-29T12:00:00.000Z", "2026-11-29T11:00:00.000Z", "2026-11-28T12:00:00.000Z", "2026-11-01T12:00:00.000Z", "2026-08-01T12:00:00.000Z"].map((at) => agoText(at, now)), ["just now", "30 min ago", "1 hour ago", "1 day ago", "4 weeks ago", "4 months ago"]);
  const run = { name: "tests", status: "completed", conclusion: "failure", updatedAt: null };
  assert.equal(testsView(run, true).tone, "bad");
  assert.equal(testsView({ ...run, status: "in_progress", conclusion: null }, true).tone, "busy");
  assert.equal(testsView(null, null).words, "Tests not read yet");
  assert.equal(todosText({ from: "issues", count: 50, more: true, items: [] }), "50+ open issues");
  assert.equal(todosText({ from: "none", count: 0, more: false, items: [] }), "No open to-dos");
  assert.equal(todoLine({ text: "Save checkpoints", number: 9 }), "#9 Save checkpoints");
});

test("an idea goes to the inbox with the project named, and the next step is tidied before it's sent", () => {
  const answer = answerFrom(JSON.parse(answerText));
  assert.ok(answer !== null);
  assert.deepEqual(ideaNote(answer.projects[0], "", "  Cards that burn  "), { title: "Idea for card-game", text: "Project: example-user/card-game\n\nCards that burn\n" });
  assert.equal(ideaNote(answer.projects[0], "x".repeat(100), "y")?.title.length, 80);
  assert.equal(ideaNote(answer.projects[0], "t", "   "), null);
  assert.equal(nextToSend("  Draw the\n cards  "), "Draw the cards");
  assert.equal(nextToSend("   "), null);
  assert.equal(nextToSend("x".repeat(201)), undefined);
  assert.deepEqual(savedNextFrom({ next: { text: "Ship it", at: "2026-11-29T12:00:00.000Z" } }), { text: "Ship it", at: "2026-11-29T12:00:00.000Z" });
  assert.equal(savedNextFrom({ next: null }), null);
  assert.equal(savedNextFrom({ next: 5 }), undefined);
});

test("with WALL_PROJECTS_R9 the cards get a 28-day strip, big counts and a summary, and Show on the wall names the project", () => {
  const answer = answerFrom(JSON.parse(answerText));
  assert.ok(answer !== null);
  const strip = activityStrip(answer.projects[0].commits, now);
  assert.equal(strip.length, stripDays);
  assert.deepEqual(strip.slice(-4), ["on", "off", "on", "on"]);
  assert.equal(stripLabel(answer.projects[0], now), "Commits on 3 of the last 28 days");
  const thirty = Array.from({ length: 30 }, (_, i) => ({ sha: (0x1000000 + i).toString(16), at: new Date(now - i * 3_600_000).toISOString(), message: "x" }));
  assert.deepEqual(activityStrip(thirty, now).slice(0, 3), ["unknown", "unknown", "unknown"], "days before the oldest of 30 commits read are unknown");
  assert.deepEqual(cardCounts(answer.projects[0]), [{ value: "9", label: "days this month", tone: "none" }, { value: "2", label: "open to-dos", tone: "none" }, { value: "Passing", label: "tests", tone: "good" }]);
  assert.deepEqual(cardCounts(answer.projects[1]).map((one) => [one.value, one.label]), [["4", "days this month"], ["1", "open issues"], ["\u2013", "No GitHub Actions"]]);
  assert.equal(projectsSummary(answer.projects, now), "2 projects \u00b7 1 busy this week \u00b7 last commit 2 hours ago");
  assert.equal(projectsSummary([], now), "");
  assert.deepEqual(JSON.parse(wallBody(null)), { page: "projects", by: "wand" });
  assert.deepEqual(JSON.parse(wallBody(answer.projects[1])), { page: "projects", project: "example-user/small-net", by: "wand" });
});

test("the tab only draws the new parts with the hub's projectsR9 switch, and the wall buttons also need the wall", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const folder = existsSync("hub/projects-tab.js") ? "hub" : ".";
  const tab = readFileSync(`${folder}/projects-tab.js`, "utf8");
  assert.match(tab, /const r9 = \(\) => options\.r9\?\.\(\) === true;/);
  assert.match(tab, /const wallOn = \(\) => r9\(\) && options\.wall\?\.\(\) === true;/);
  assert.match(tab, /if \(r9\(\)\) \{\n        const strip/);
  assert.match(tab, /listWall\.hidden = !wallOn\(\);/);
  assert.match(tab, /pageWall\.hidden = !wallOn\(\);/);
  const app = readFileSync(`${folder}/app.js`, "utf8");
  assert.match(app, /createProjectsTab\(\{ over: levels\.over, ideas: \(\) => knownFeatures\?\.memoryUpload === true, r9: \(\) => knownFeatures\?\.projectsR9 === true, wall: \(\) => knownFeatures\?\.wall === true \}\)/);
  const html = readFileSync(`${folder}/index.html`, "utf8");
  assert.match(html, /<div id="projects-r9-head" class="projects-r9-head" hidden>/);
  assert.match(html, /<button id="project-wall" class="projects-wall" type="button" hidden>/);
});

test("the tab's code keeps to plain ASCII, with any other character as an escape", async () => {
  const { readFileSync, existsSync } = await import("node:fs");
  const folder = existsSync("hub/projects-tab.js") ? "hub" : ".";
  for (const file of ["projects-tab.js", "projects.js", "projects.test.js"]) assert.doesNotMatch(readFileSync(`${folder}/${file}`, "utf8"), /[^\x00-\x7f]/, file);
});

test("up to 12 projects are taken, and a project not read yet says so without a warning", () => {
  const good = JSON.parse(answerText);
  assert.ok(answerFrom({ ...good, projects: Array.from({ length: 12 }, () => good.projects[0]) }) !== null);
  const reading = { ...good, source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, projects: [{ ...good.projects[0], source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, lastCommit: null, commits: [] }] };
  const answer = answerFrom(reading);
  assert.ok(answer !== null);
  const card = cardView(answer.projects[0], now);
  assert.deepEqual([card.stale, card.last], ["", "Not read from GitHub yet"]);
  assert.equal(answerFrom({ ...good, source: { state: "maybe", why: null } }), null);
});

test("the tab says the projects are being read for the first time, not that none are listed", async () => {
  const { readFileSync } = await import("node:fs");
  const tab = readFileSync(new URL("./projects-tab.js", import.meta.url), "utf8");
  assert.match(tab, /answer\.source\.state === "reading" \? "Reading the projects from GitHub for the first time\."/);
});

test("yesterday's commits and the strip's days hold when the clocks change", () => {
  const commits = [{ sha: "abcdef0", at: "2026-10-24T12:00:00.000Z", message: "autumn" }];
  const late = Date.parse("2026-10-25T23:30:00.000Z");
  assert.equal(timeline(commits, late)[0].day, "Yesterday");
  assert.deepEqual(activityStrip(commits, late).slice(-3), ["off", "on", "off"]);
  assert.deepEqual(activityStrip([{ ...commits[0], at: "2027-03-28T12:00:00.000Z" }], Date.parse("2027-03-28T23:30:00.000Z")).slice(-3), ["off", "on", "off"]);
});
