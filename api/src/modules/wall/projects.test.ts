import assert from "node:assert/strict";
import { test } from "node:test";
import type { NextSteps, ProjectsRead } from "../projects/types.js";
import { projectsPage, testsState } from "./projects.js";

const read: ProjectsRead = {"source":{"state":"failed","why":"GitHub refused the read (403): check the token's permissions"},"at":"2026-11-29T12:00:00.000Z","projects":[{"source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","defaultBranch":"main","pushedAt":"2026-11-29T10:05:00.000Z","owner":"example-user","name":"card-game","private":false,"lastCommit":{"sha":"a1b2c3d","at":"2026-11-29T10:00:00.000Z","message":"Draw the cards in a fan"},"commits":[],"month":{"month":"2026-11","days":9,"commits":31,"more":false},"todos":{"from":"file","count":4,"more":false,"items":[{"text":"Shuffle with a seed","number":null},{"text":"A discard pile","number":null},{"text":"Card art for the starter deck","number":null},{"text":"Sounds","number":null}]},"actions":true,"tests":{"name":"tests","status":"completed","conclusion":"success","updatedAt":"2026-11-29T10:04:00.000Z"}},{"source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","defaultBranch":"main","pushedAt":"2026-11-29T10:05:00.000Z","owner":"example-user","name":"small-net","private":true,"lastCommit":{"sha":"b2c3d4e","at":"2026-11-21T19:30:00.000Z","message":"Train on the bigger set"},"commits":[],"month":{"month":"2026-11","days":4,"commits":6,"more":false},"todos":{"from":"issues","count":2,"more":false,"items":[{"text":"Loss goes flat after epoch 3","number":12},{"text":"Save checkpoints","number":9}]},"actions":false,"tests":null},{"source":{"state":"failed","why":"GitHub refused the read (403): check the token's permissions"},"at":"2026-11-29T12:00:00.000Z","defaultBranch":"main","pushedAt":"2026-11-29T10:05:00.000Z","owner":"example-user","name":"house-app","private":false,"lastCommit":{"sha":"c3d4e5f","at":"2026-11-29T11:40:00.000Z","message":"Projects on the wall"},"commits":[],"month":{"month":"2026-11","days":27,"commits":212,"more":true},"todos":null,"actions":true,"tests":{"name":"safety","status":"in_progress","conclusion":null,"updatedAt":"2026-11-29T11:41:00.000Z"}}]};
const now = new Date("2026-11-29T12:00:00.000Z");
const steps: NextSteps = { state: "ok", steps: { "example-user/card-game": { text: "Make the discard pile work", at: "2026-11-28T20:00:00.000Z" }, "example-user/small-net": { text: "Try a smaller learning rate", at: "2026-11-27T20:00:00.000Z" } } };

test("the hub's fixtures in hub/wall-projects.test.js are this code's real output, pasted", () => {
  assert.equal(JSON.stringify(projectsPage(read, steps, false, now)), '{"kind":"projects","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","guest":false,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-29T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile","Card art for the starter deck"]},"actions":true,"tests":{"state":"passing","at":"2026-11-29T10:04:00.000Z"},"next":"Make the discard pile work"},{"name":"small-net","private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":"Train on the bigger set","days":4,"monthCommits":6,"todos":{"from":"issues","count":2,"more":false,"items":["Loss goes flat after epoch 3","Save checkpoints"]},"actions":false,"tests":null,"next":"Try a smaller learning rate"},{"name":"house-app","private":false,"state":"failed","lastAt":"2026-11-29T11:40:00.000Z","lastMessage":"Projects on the wall","days":27,"monthCommits":212,"todos":null,"actions":true,"tests":{"state":"running","at":"2026-11-29T11:41:00.000Z"},"next":null}]}');
  assert.equal(JSON.stringify(projectsPage(read, steps, true, now)), '{"kind":"projects","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","guest":true,"projects":[{"name":"card-game","private":false,"state":"ok","lastAt":"2026-11-29T10:00:00.000Z","lastMessage":"Draw the cards in a fan","days":9,"monthCommits":31,"todos":{"from":"file","count":4,"more":false,"items":["Shuffle with a seed","A discard pile","Card art for the starter deck"]},"actions":true,"tests":{"state":"passing","at":"2026-11-29T10:04:00.000Z"},"next":null},{"name":null,"private":true,"state":"ok","lastAt":"2026-11-21T19:30:00.000Z","lastMessage":null,"days":4,"monthCommits":6,"todos":{"from":"issues","count":2,"more":false,"items":[]},"actions":false,"tests":null,"next":null},{"name":"house-app","private":false,"state":"failed","lastAt":"2026-11-29T11:40:00.000Z","lastMessage":"Projects on the wall","days":27,"monthCommits":212,"todos":null,"actions":true,"tests":{"state":"running","at":"2026-11-29T11:41:00.000Z"},"next":null}]}');
});

test("a project not read yet is reading on the page, not failed", () => {
  const first: ProjectsRead = { source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, projects: [{ ...read.projects[0], source: { state: "reading", why: "The hub is reading the projects for the first time" }, at: null, lastCommit: null, month: null, todos: null, actions: null, tests: null, private: null }] };
  const page = projectsPage(first, steps, false, now);
  assert.deepEqual([page.source.state, page.projects[0].state, page.projects[0].private], ["reading", "reading", true]);
});

test("the page's keys and types are pinned, as the hub checks them", () => {
  const page = projectsPage(read, steps, false, now);
  assert.deepEqual(Object.keys(page).sort(), ["at", "guest", "kind", "projects", "source"]);
  assert.deepEqual(Object.keys(page.projects[0]).sort(), ["actions", "days", "lastAt", "lastMessage", "monthCommits", "name", "next", "private", "state", "tests", "todos"]);
  assert.deepEqual(Object.keys(page.projects[0].todos ?? {}).sort(), ["count", "from", "items", "more"]);
  assert.deepEqual(Object.keys(page.projects[0].tests ?? {}).sort(), ["at", "state"]);
  for (const one of page.projects) {
    assert.ok(one.name === null || typeof one.name === "string");
    assert.ok(one.todos === null || one.todos.items.length <= 3);
    assert.ok(one.lastMessage === null || one.lastMessage.length <= 80);
  }
});

test("guest mode hides a private project's name, messages and to-dos, and every next step", () => {
  const page = projectsPage(read, steps, true, now);
  assert.deepEqual(page.projects.map((one) => one.name), ["card-game", null, "house-app"]);
  assert.deepEqual(page.projects.map((one) => one.next), [null, null, null]);
  assert.deepEqual(page.projects[1].todos?.items, []);
  assert.equal(page.projects[1].lastMessage, null);
  const unknown = projectsPage({ ...read, projects: [{ ...read.projects[0], private: null }] }, steps, true, now);
  assert.equal(unknown.projects[0].name, null, "a project not read yet counts as private");
});

test("tests read as passing, failing, running or other", () => {
  const run = { name: "t", status: "completed" as const, conclusion: "success" as const, updatedAt: null };
  assert.equal(testsState(run), "passing");
  assert.equal(testsState({ ...run, conclusion: "timed_out" }), "failing");
  assert.equal(testsState({ ...run, conclusion: "cancelled" }), "other");
  assert.equal(testsState({ ...run, status: "queued", conclusion: null }), "running");
});

test("on the first of the month the days and commits are the new month's, and unknown while GitHub can't be read", () => {
  const commit = (sha: string, at: string) => ({ sha, at, message: "x" });
  const old = { ...read.projects[0], month: { month: "2026-12", days: 20, commits: 60, more: false }, commits: [commit("a1b2c3d", "2027-01-01T00:02:00.000Z"), commit("b2c3d4e", "2026-12-31T23:50:00.000Z")] };
  const days = (project: typeof old, at: string) => projectsPage({ ...read, projects: [project] }, steps, false, new Date(at)).projects.map((one) => [one.days, one.monthCommits])[0];
  assert.deepEqual(days(old, "2026-12-31T23:58:00.000Z"), [20, 60]);
  assert.deepEqual(days(old, "2027-01-01T00:05:00.000Z"), [1, 1]);
  assert.deepEqual(days({ ...old, source: { state: "failed", why: "GitHub replied 503" } }, "2027-01-01T00:05:00.000Z"), [null, null]);
});

test("two projects with one name are told apart by whose they are", () => {
  const twins = { ...read, projects: [read.projects[0], { ...read.projects[0], owner: "someone-else", name: "Card-Game" }, read.projects[2], { ...read.projects[0], owner: "o".repeat(39), name: "n".repeat(100) }, { ...read.projects[0], name: "n".repeat(100) }] };
  const names = projectsPage(twins, steps, false, now).projects.map((one) => one.name);
  assert.deepEqual(names.slice(0, 3), ["example-user/card-game", "someone-else/Card-Game", "house-app"]);
  assert.ok(names.every((name) => name !== null && name.length <= 100), "never longer than the wall takes");
});
