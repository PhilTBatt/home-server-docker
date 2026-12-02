// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { existsSync, readFileSync } from "node:fs";
import { agoWords, guestNote, isProjectsPage, most, pageKeys, projectKeys, projectsNote, projectsView, testKeys, todoKeys, todosHead, testsView } from "./wall-projects.js";
import { pageGroups } from "./wall-pages.js";
import { detailPages } from "./wall-cards.js";

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";
const now = Date.parse("2026-11-29T12:00:00.000Z");

const pasted = '{"kind":"projects","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","guest":false,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-29T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile","Card art for the starter deck"]},"actions":true,"tests":{"state":"passing","at":"2026-11-29T10:04:00.000Z"},"next":"Make the discard pile work"},{"name":"small-net","private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":"Train on the bigger set","days":4,"monthCommits":6,"todos":{"from":"issues","count":2,"more":false,"items":["Loss goes flat after epoch 3","Save checkpoints"]},"actions":false,"tests":null,"next":"Try a smaller learning rate"},{"name":"house-app","private":false,"state":"failed","lastAt":"2026-11-29T11:40:00.000Z","lastMessage":"Projects on the wall","days":27,"monthCommits":212,"todos":null,"actions":true,"tests":{"state":"running","at":"2026-11-29T11:41:00.000Z"},"next":null}]}';
const pastedGuest = '{"kind":"projects","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","guest":true,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-29T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile","Card art for the starter deck"]},"actions":true,"tests":{"state":"passing","at":"2026-11-29T10:04:00.000Z"},"next":null},{"name":null,"private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":null,"days":4,"monthCommits":6,"todos":{"from":"issues","count":2,"more":false,"items":[]},"actions":false,"tests":null,"next":null},{"name":"house-app","private":false,"state":"failed","lastAt":"2026-11-29T11:40:00.000Z","lastMessage":"Projects on the wall","days":27,"monthCommits":212,"todos":null,"actions":true,"tests":{"state":"running","at":"2026-11-29T11:41:00.000Z"},"next":null}]}';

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

test("the API's real output is taken, in normal and guest mode, with the keys the API test pins", () => {
  const page = fromTheApi();
  assert.ok(isProjectsPage(page));
  assert.ok(isProjectsPage(JSON.parse(pastedGuest)));
  assert.deepEqual(Object.keys(page).sort(), pageKeys);
  assert.deepEqual(Object.keys(page.projects[0]).sort(), projectKeys);
  assert.deepEqual(Object.keys(page.projects[0].todos).sort(), todoKeys);
  assert.deepEqual(Object.keys(page.projects[0].tests).sort(), testKeys);
  assert.ok(isProjectsPage({ ...page, projects: [], source: { state: "ok", why: null }, at: null }), "no projects at all is a page too");
});

test("bad input is refused: wrong kinds, keys, counts, words, and a guest page carrying private words or a next step", () => {
  const bad = [
    null,
    [],
    "projects",
    changed((page) => (page.kind = "github")),
    changed((page) => (page.extra = 1)),
    changed((page) => delete page.at),
    changed((page) => (page.source.state = "fine")),
    changed((page) => (page.projects = Array.from({ length: most.projects + 1 }, () => page.projects[0]))),
    changed((page) => (page.projects[0].name = "")),
    changed((page) => (page.projects[0].name = " padded")),
    changed((page) => (page.projects[0].name = "a\u202eb")),
    changed((page) => (page.projects[0].lastMessage = "x".repeat(most.message + 1))),
    changed((page) => (page.projects[0].lastAt = "yesterday")),
    changed((page) => (page.projects[0].days = 32)),
    changed((page) => (page.projects[0].days = 1.5)),
    changed((page) => (page.projects[0].monthCommits = -1)),
    changed((page) => (page.projects[0].todos.from = "code")),
    changed((page) => (page.projects[0].todos.items = ["a", "b", "c", "d"])),
    changed((page) => (page.projects[0].todos.count = 2)),
    changed((page) => (page.projects[0].todos = { from: "none", count: 1, more: false, items: [] })),
    changed((page) => (page.projects[0].tests.state = "green")),
    changed((page) => (page.projects[0].actions = "yes")),
    changed((page) => (page.projects[0].next = "x".repeat(most.next + 1))),
    changed((page) => (page.projects[0].state = "stale")),
    changed((page) => ((page.guest = true), (page.projects = [page.projects[0]]))),
    changed((page) => ((page.guest = true), (page.projects = [{ ...page.projects[1], next: null }]))),
  ];
  for (const one of bad) assert.equal(isProjectsPage(one), false, JSON.stringify(one));
});

test("each card says its last commit, days this month, tests, to-dos and next step in plain words", () => {
  const view = projectsView(fromTheApi(), now);
  assert.equal(view.cards.length, 3);
  assert.equal(view.wide, true);
  const [cards, net, house] = view.cards;
  assert.deepEqual([cards.name, cards.locked, cards.last, cards.message, cards.days, cards.daysLabel, cards.commits], ["card-game", false, "Last commit 2 hours ago", "Draw the cards in a fan", "9", "days this month", "31 commits"]);
  assert.deepEqual(cards.tests, { tone: "good", words: "Tests passing" });
  assert.deepEqual([cards.todosHead, cards.todos, cards.todosMore], ["4 open in TODO.md", ["Shuffle with a seed", "A discard pile", "Card art for the starter deck"], "and 1 more"]);
  assert.deepEqual([cards.next, cards.nextEmpty], ["Make the discard pile work", false]);
  assert.deepEqual([net.locked, net.last, net.tests, net.todosHead], [true, "Last commit 7 days ago", { tone: "none", words: "No GitHub Actions" }, "2 open issues"]);
  assert.deepEqual([house.stale, house.tests.tone, house.next, house.nextEmpty], [true, "busy", "No next step yet: type one in the hub app", true]);
  assert.match(view.problem, /^GitHub refused the read \(403\)/);
  assert.equal(view.note, projectsNote);
});

test("guest mode shows private projects by counts only and no next steps", () => {
  const view = projectsView(JSON.parse(pastedGuest), now);
  assert.deepEqual(view.cards.map((card) => card.name), ["card-game", "A private project", "house-app"]);
  assert.deepEqual(view.cards.map((card) => card.next), ["", "", ""]);
  assert.deepEqual(view.cards[1].todos, []);
  assert.equal(view.cards[1].message, "");
  assert.equal(view.note, guestNote);
});

test("a page read before the wall turned to guest mode is blanked the same way at once", () => {
  const late = projectsView(fromTheApi(), now, { guestNow: true });
  const guest = projectsView(JSON.parse(pastedGuest), now);
  assert.deepEqual(late.cards.map((card) => card.name), ["card-game", "A private project", "house-app"]);
  assert.deepEqual(late.cards.map((card) => card.next), ["", "", ""]);
  assert.deepEqual(late.cards.map((card) => card.nextEmpty), [true, true, true]);
  assert.deepEqual(late.cards[1].todos, []);
  assert.equal(late.cards[1].todosMore, "");
  assert.equal(late.cards[1].message, "");
  assert.equal(late.note, guestNote);
  assert.deepEqual(late.cards[1], guest.cards[1]);
  assert.deepEqual(late.cards[0].todos, guest.cards[0].todos);
  assert.equal(projectsView(fromTheApi(), now, { guestNow: false }).cards[1].name, "small-net");
  assert.match(readFileSync(`${hubFolder}/wall.js`, "utf8"), /projectsView\(page, Date\.now\(\), \{ guestNow: state\.picture\?\.mode === "guest" \}\)/);
});

test("times, tests and to-dos read naturally at the edges", () => {
  assert.equal(agoWords(null, now), "No commits yet");
  assert.equal(agoWords(new Date(now - 30_000).toISOString(), now), "just now");
  assert.equal(agoWords(new Date(now - 3_600_000).toISOString(), now), "an hour ago");
  assert.equal(agoWords(new Date(now - 36 * 3_600_000).toISOString(), now), "yesterday");
  assert.equal(agoWords("2026-10-01T12:00:00.000Z", now), "on 1 Oct");
  assert.deepEqual(testsView({ ...fromTheApi().projects[0], tests: { state: "failing", at: null } }), { tone: "bad", words: "Tests failing" });
  assert.deepEqual(testsView({ ...fromTheApi().projects[0], actions: null, tests: null }), { tone: "none", words: "Tests not read yet" });
  assert.equal(todosHead(null), "To-dos not read yet");
  assert.equal(todosHead({ from: "none", count: 0, more: false, items: [] }), "No TODO.md or issues");
  assert.equal(todosHead({ from: "issues", count: 50, more: true, items: [] }), "50+ open issues");
  assert.equal(todosHead({ from: "issues", count: 1, more: false, items: [] }), "1 open issue");
  assert.equal(todosHead({ from: "file", count: 0, more: false, items: [] }), "Nothing open in TODO.md");
  assert.equal(projectsView({ ...fromTheApi(), projects: [] }, now).empty, true);
});

test("the page is wired in: listed for details, grouped on the map of maps, drawn in wall.html, with pj- classes only its own", () => {
  assert.ok(detailPages.includes("projects"));
  assert.ok(pageGroups.some((group) => group.ids.includes("projects")));
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  for (const id of ["projects", "pj-by", "pj-problem", "pj-cards", "pj-note", "pj-left"]) assert.ok(html.includes(`id="${id}"`), id);
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  assert.match(js, /stage\.classList\.toggle\("pj-shown", shown\)/);
  assert.match(js, /export const fullPages = \[[^\]]*"pj-shown"/);
  const drawn = js.slice(js.indexOf("function projectCard"), js.indexOf("\nfunction ", js.indexOf("function showProjects")));
  const classes = [...drawn.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length > 15);
  for (const one of classes) assert.match(one, /^pj-/, one);
  assert.doesNotMatch(drawn, /innerHTML|srcdoc/);
  const section = html.slice(html.indexOf('<section id="projects"'), html.indexOf("</section>", html.indexOf('<section id="projects"')));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^pjr?-/, one);
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const first = css.indexOf(".pj-");
  assert.ok(first > 0);
  assert.equal(css.slice(0, first).includes("pj-"), false, "no earlier rule uses the pj- prefix");
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.pj-page \{\s*animation: none;/);
});

test("up to 12 projects are taken and drawn four to a row, and not read yet is its own state, never a failure", () => {
  const page = fromTheApi();
  const twelve = { ...page, projects: Array.from({ length: 12 }, () => page.projects[0]) };
  assert.equal(most.projects, 12);
  assert.ok(isProjectsPage(twelve));
  assert.ok(!isProjectsPage({ ...page, projects: Array.from({ length: 13 }, () => page.projects[0]) }));
  assert.deepEqual([projectsView(twelve, now).many, projectsView(page, now).many, projectsView({ ...page, projects: twelve.projects.slice(0, 6) }, now).many], [true, false, false]);
  const reading = { ...page, source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, projects: [{ ...page.projects[0], state: "reading", lastAt: null, lastMessage: null, days: null, monthCommits: null, todos: null, actions: null, tests: null }] };
  assert.ok(isProjectsPage(reading));
  const view = projectsView(reading, now);
  assert.deepEqual([view.problem, view.cards[0].stale, view.cards[0].last], ["", false, "Not read from GitHub yet"]);
  assert.equal(projectsView({ ...reading, projects: [] }, now).emptyText, "Reading your projects from GitHub for the first time");
  assert.match(projectsView({ ...page, projects: [], source: { state: "failed", why: "x" } }, now).emptyText, /PROJECTS_GITHUB_TOKEN/);
  assert.ok(!isProjectsPage({ ...page, source: { state: "maybe", why: null } }));
  assert.ok(!isProjectsPage({ ...page, projects: [{ ...page.projects[0], state: "off" }] }));
});

test("the many-cards look is in wall.css with the other pj- cards, and wall.js sets it and the empty words from the view", () => {
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const wall = readFileSync(`${hubFolder}/wall.js`, "utf8");
  assert.match(css, /\.pj-cards\.pj-many \{\n  grid-template-columns: repeat\(4, minmax\(0, 1fr\)\);/);
  assert.match(wall, /cards\.classList\.toggle\("pj-many", view\.many\);/);
  assert.match(wall, /line\("pj-empty", view\.emptyText\)/);
});
