import assert from "node:assert/strict";
import { mkdir, mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import Fastify from "fastify";
import { brainCaps, brainKeptMs, brainWords, createBrainSearch, searchBrain, type BrainFind } from "./brain.js";
import { brainFailed, brainGuest, brainOff, projectBrain } from "./brain-routes.js";
import { notListed, projectsOff } from "./routes.js";
import type { ProjectRead, Projects, ProjectsRead } from "./types.js";

async function brain(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "projects107-brain-"));
  await mkdir(join(root, "areas"));
  await mkdir(join(root, "inbox"));
  await mkdir(join(root, ".git"));
  await writeFile(join(root, "areas", "card-game.md"), "# The card game\n\nA deckbuilder in C#.\nThe Card Game needs a discard pile.\n");
  await writeFile(join(root, "inbox", "2026-11-28-idea.md"), "Idea for example-user/card-game\n\nCards that burn.\n");
  await writeFile(join(root, "index.md"), "- [[card game]]\n- something else\n");
  await writeFile(join(root, ".git", "card-game"), "card-game in git");
  await writeFile(join(root, "picture.png"), Buffer.from([0x89, 0x50, 0, 0, 0x63, 0x61, 0x72, 0x64]));
  return root;
}

test("the words come from the repo's name: as it is, with spaces, and run together", () => {
  assert.deepEqual(brainWords("Card-Game"), ["card-game", "card game", "cardgame"]);
  assert.deepEqual(brainWords("alpha"), ["alpha"]);
  assert.deepEqual(brainWords("my_small.net"), ["my_small.net", "my small net", "mysmallnet"]);
  assert.deepEqual(brainWords("AI"), ["ai"], "a short name is searched as it is");
  assert.deepEqual(brainWords("a-b"), ["a-b", "a b"], "only the name as it is may be short");
  assert.deepEqual(brainWords(""), []);
});

test("a short name matches only as a whole word, in lines and paths", async () => {
  const root = await brain();
  await writeFile(join(root, "areas", "ai.md"), "Notes.\n");
  await writeFile(join(root, "said.md"), "She said again: the AI page, (ai) and ai-tools.\nPaint it again.\n");
  const found = await searchBrain(root, brainWords("ai"));
  assert.deepEqual(found.files, [
    { path: "said.md", lines: [{ line: 1, text: "She said again: the AI page, (ai) and ai-tools." }], more: false },
    { path: "areas/ai.md", lines: [], more: false },
  ]);
});

test("the brain is searched like Jarvis's search_files: any capitals, each file's first 50 KB, never .git or a file that isn't text", async () => {
  const root = await brain();
  const found = await searchBrain(root, brainWords("card-game"));
  assert.equal(found.state, "ok");
  assert.deepEqual(found.files, [
    { path: "index.md", lines: [{ line: 1, text: "- [[card game]]" }], more: false },
    { path: "areas/card-game.md", lines: [{ line: 1, text: "# The card game" }, { line: 4, text: "The Card Game needs a discard pile." }], more: false },
    { path: "inbox/2026-11-28-idea.md", lines: [{ line: 1, text: "Idea for example-user/card-game" }], more: false },
  ]);
  assert.deepEqual([found.more, found.stopped], [false, false]);
});

test("a file named for the project is listed even when no line names it", async () => {
  const root = await brain();
  await mkdir(join(root, "projects"));
  await writeFile(join(root, "projects", "small-net.md"), "Train on the bigger set.\n");
  const found = await searchBrain(root, brainWords("small-net"));
  assert.deepEqual(found.files, [{ path: "projects/small-net.md", lines: [], more: false }]);
});

test("each file gives 3 lines at most, 8 files at most, each line tidied and cut to 200 characters", async () => {
  const root = await mkdtemp(join(tmpdir(), "projects107-many-"));
  for (let n = 0; n < 10; n++) await writeFile(join(root, `note-${n}.md`), `alpha one\nalpha\u0007 two\nalpha three\nalpha four ${"x".repeat(300)}\n`);
  const found = await searchBrain(root, ["alpha"]);
  assert.equal(found.files.length, brainCaps.shownFiles);
  assert.equal(found.more, true);
  assert.deepEqual(found.files[0].lines.map((one) => one.text), ["alpha one", "alpha two", "alpha three"]);
  assert.equal(found.files[0].more, true);
  await writeFile(join(root, "long.md"), `alpha ${"y".repeat(400)}\n`);
  const long = await searchBrain(join(root), ["yyyy"]);
  assert.ok(long.files.every((file) => file.lines.every((line) => [...line.text].length <= brainCaps.line)));
});

test("a link out of the brain is never followed, and a missing brain is a failure, not an empty answer", async () => {
  const root = await brain();
  const outside = await mkdtemp(join(tmpdir(), "projects107-outside-"));
  await writeFile(join(outside, "secret.md"), "card-game secret\n");
  await symlink(join(outside, "secret.md"), join(root, "linked.md"));
  await symlink(outside, join(root, "linked-folder"));
  const found = await searchBrain(root, ["secret"]);
  assert.deepEqual(found.files, []);
  assert.equal((await searchBrain(join(root, "missing"), ["card"])).state, "failed");
});

test("each project's search is kept a minute, and a failed one is asked again", async () => {
  let now = 0;
  let asked = 0;
  let state: BrainFind["state"] = "ok";
  const search = createBrainSearch({ root: "/nowhere", now: () => now, search: async (_root, words) => (asked++, { state, words: [...words], files: [], more: false, stopped: false }) });
  await search.find("alpha");
  await search.find("Alpha");
  assert.equal(asked, 1);
  now = brainKeptMs;
  await search.find("alpha");
  assert.equal(asked, 2);
  state = "failed";
  now = brainKeptMs * 3;
  await search.find("alpha");
  await search.find("alpha");
  assert.equal(asked, 4);
});

const project: ProjectRead = { owner: "example-user", name: "card-game", source: { state: "ok", why: null }, at: "2026-11-29T12:00:00.000Z", private: false, pushedAt: null, defaultBranch: "main", lastCommit: null, commits: [], month: null, todos: null, actions: null, tests: null };
const shown: ProjectsRead = { source: { state: "ok", why: null }, at: "2026-11-29T12:00:00.000Z", projects: [project] };
const reader: Projects = { read: () => shown, refresh: async () => shown, start: () => undefined, stop: () => undefined };

async function route(options: { brain?: string | null; guest?: boolean; projects?: Projects | null } = {}) {
  const lines: Record<string, number | string>[] = [];
  const server = Fastify();
  const root = options.brain === undefined ? await brain() : options.brain;
  server.register(projectBrain, { prefix: "/projects", projects: options.projects === null ? undefined : (options.projects ?? reader), brain: root === null ? undefined : createBrainSearch({ root }), guestNow: () => options.guest === true, log: (facts) => lines.push(facts) });
  return { server, lines };
}

test("GET /projects/<owner>/<repo>/brain gives what the brain has on a listed project, logged as counts only", async () => {
  const { server, lines } = await route();
  const reply = await server.inject({ method: "GET", url: "/projects/Example-User/Card-Game/brain" });
  assert.deepEqual([reply.statusCode, reply.headers["cache-control"]], [200, "no-store"]);
  const body = reply.json();
  assert.deepEqual(Object.keys(body).sort(), ["files", "more", "state", "stopped", "words"]);
  assert.deepEqual(body.words, ["card-game", "card game", "cardgame"]);
  assert.equal(body.files.length, 3);
  assert.deepEqual(lines.map((one) => [one.state, one.files, typeof one.ms]), [["ok", 3, "number"]]);
  assert.ok(!JSON.stringify(lines).includes("card"));
});

test("the brain route is a 404 while off or not listed, a 403 in guest mode and a 503 when the brain can't be read", async () => {
  assert.deepEqual((await (await route({ projects: null })).server.inject({ method: "GET", url: "/projects/example-user/card-game/brain" })).json(), projectsOff);
  const off = await (await route({ brain: null })).server.inject({ method: "GET", url: "/projects/example-user/card-game/brain" });
  assert.deepEqual([off.statusCode, off.json()], [404, brainOff]);
  const other = await (await route()).server.inject({ method: "GET", url: "/projects/example-user/other/brain" });
  assert.deepEqual([other.statusCode, other.json()], [404, notListed]);
  const guest = await (await route({ guest: true })).server.inject({ method: "GET", url: "/projects/example-user/card-game/brain" });
  assert.deepEqual([guest.statusCode, guest.json()], [403, brainGuest]);
  const broken = await (await route({ brain: "/nowhere/at/all" })).server.inject({ method: "GET", url: "/projects/example-user/card-game/brain" });
  assert.deepEqual([broken.statusCode, broken.json()], [503, brainFailed]);
});
