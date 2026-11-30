import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { brainWords, searchBrain } from "./brain.js";
import { projectsAnswer } from "./routes.js";
import type { NextSteps, ProjectCommit, ProjectsRead } from "./types.js";

const c = (sha: string, at: string, message: string): ProjectCommit => ({ sha, at, message });
const commits = [c("a1b2c3d", "2026-11-29T10:00:00.000Z", "Draw the cards in a fan"), c("b2c3d4e", "2026-11-29T08:15:00.000Z", "Shuffle with a seed"), c("c3d4e5f", "2026-11-28T21:40:00.000Z", "Start the discard pile"), c("d4e5f60", "2026-11-26T19:05:00.000Z", "")];
const read: ProjectsRead = {
  source: { state: "ok", why: null },
  at: "2026-11-29T12:00:00.000Z",
  projects: [
    { owner: "example-user", name: "card-game", source: { state: "ok", why: null }, at: "2026-11-29T12:00:00.000Z", private: false, pushedAt: "2026-11-29T10:05:00.000Z", defaultBranch: "main", lastCommit: commits[0], commits, month: { month: "2026-11", days: 9, commits: 31, more: false }, todos: { from: "file", count: 2, more: false, items: [{ text: "A discard pile", number: null }, { text: "Card art for the starter deck", number: null }] }, actions: true, tests: { name: "tests", status: "completed", conclusion: "success", updatedAt: "2026-11-29T10:04:00.000Z" } },
    { owner: "example-user", name: "small-net", source: { state: "failed", why: "GitHub refused the read (403): check the token's permissions" }, at: "2026-11-29T12:00:00.000Z", private: true, pushedAt: "2026-11-21T19:31:00.000Z", defaultBranch: "main", lastCommit: c("e5f6071", "2026-11-21T19:30:00.000Z", "Train on the bigger set"), commits: [c("e5f6071", "2026-11-21T19:30:00.000Z", "Train on the bigger set")], month: { month: "2026-11", days: 4, commits: 6, more: false }, todos: { from: "issues", count: 1, more: false, items: [{ text: "Loss goes flat after epoch 3", number: 12 }] }, actions: false, tests: null },
  ],
};
const steps: NextSteps = { state: "ok", steps: { "example-user/card-game": { text: "Make the discard pile work", at: "2026-11-28T20:00:00.000Z" } } };

test("the hub's fixtures in hub/projects.test.js are GET /projects's and the brain search's real output, pasted", async () => {
  assert.equal(JSON.stringify(projectsAnswer(read, steps)), '{"source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","nextState":"ok","projects":[{"owner":"example-user","name":"card-game","source":{"state":"ok","why":null},"at":"2026-11-29T12:00:00.000Z","private":false,"pushedAt":"2026-11-29T10:05:00.000Z","defaultBranch":"main","lastCommit":{"sha":"a1b2c3d","at":"2026-11-29T10:00:00.000Z","message":"Draw the cards in a fan"},"commits":[{"sha":"a1b2c3d","at":"2026-11-29T10:00:00.000Z","message":"Draw the cards in a fan"},{"sha":"b2c3d4e","at":"2026-11-29T08:15:00.000Z","message":"Shuffle with a seed"},{"sha":"c3d4e5f","at":"2026-11-28T21:40:00.000Z","message":"Start the discard pile"},{"sha":"d4e5f60","at":"2026-11-26T19:05:00.000Z","message":""}],"month":{"month":"2026-11","days":9,"commits":31,"more":false},"todos":{"from":"file","count":2,"more":false,"items":[{"text":"A discard pile","number":null},{"text":"Card art for the starter deck","number":null}]},"actions":true,"tests":{"name":"tests","status":"completed","conclusion":"success","updatedAt":"2026-11-29T10:04:00.000Z"},"next":{"text":"Make the discard pile work","at":"2026-11-28T20:00:00.000Z"}},{"owner":"example-user","name":"small-net","source":{"state":"failed","why":"GitHub refused the read (403): check the token\'s permissions"},"at":"2026-11-29T12:00:00.000Z","private":true,"pushedAt":"2026-11-21T19:31:00.000Z","defaultBranch":"main","lastCommit":{"sha":"e5f6071","at":"2026-11-21T19:30:00.000Z","message":"Train on the bigger set"},"commits":[{"sha":"e5f6071","at":"2026-11-21T19:30:00.000Z","message":"Train on the bigger set"}],"month":{"month":"2026-11","days":4,"commits":6,"more":false},"todos":{"from":"issues","count":1,"more":false,"items":[{"text":"Loss goes flat after epoch 3","number":12}]},"actions":false,"tests":null,"next":null}]}');
  const root = await mkdtemp(join(tmpdir(), "projects107-fixture-"));
  await mkdir(join(root, "areas"));
  await mkdir(join(root, "inbox"));
  await writeFile(join(root, "areas", "card-game.md"), "# The card game\n\nA deckbuilder in C#.\nThe Card Game needs a discard pile.\n");
  await writeFile(join(root, "inbox", "2026-11-28-idea.md"), "Idea for example-user/card-game\n\nCards that burn.\n");
  await writeFile(join(root, "index.md"), "- [[card game]]\n- something else\n");
  assert.equal(JSON.stringify(await searchBrain(root, brainWords("card-game"))), '{"state":"ok","words":["card-game","card game","cardgame"],"files":[{"path":"index.md","lines":[{"line":1,"text":"- [[card game]]"}],"more":false},{"path":"areas/card-game.md","lines":[{"line":1,"text":"# The card game"},{"line":4,"text":"The Card Game needs a discard pile."}],"more":false},{"path":"inbox/2026-11-28-idea.md","lines":[{"line":1,"text":"Idea for example-user/card-game"}],"more":false}],"more":false,"stopped":false}');
});

test("the app's keys and types are pinned, as the hub checks them", () => {
  const answer = projectsAnswer(read, steps);
  assert.deepEqual(Object.keys(answer).sort(), ["at", "nextState", "projects", "source"]);
  assert.deepEqual(Object.keys(answer.projects[0]).sort(), ["actions", "at", "commits", "defaultBranch", "lastCommit", "month", "name", "next", "owner", "private", "pushedAt", "source", "tests", "todos"]);
  assert.deepEqual(Object.keys(answer.projects[0].commits[0]).sort(), ["at", "message", "sha"]);
  assert.deepEqual(Object.keys(answer.projects[0].month ?? {}).sort(), ["commits", "days", "month", "more"]);
  assert.deepEqual(Object.keys(answer.projects[0].todos ?? {}).sort(), ["count", "from", "items", "more"]);
  assert.deepEqual(Object.keys(answer.projects[0].todos?.items[0] ?? {}).sort(), ["number", "text"]);
  assert.deepEqual(Object.keys(answer.projects[0].tests ?? {}).sort(), ["conclusion", "name", "status", "updatedAt"]);
  assert.deepEqual(Object.keys(answer.projects[0].next ?? {}).sort(), ["at", "text"]);
});
