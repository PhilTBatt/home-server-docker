import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { githubVersion } from "../catchup/github.js";
import { createProjects, keptProjects, lastFile, lastReadFile, monthOf, monthStartOf, projectsWhys, rawType, readCommitList, readIssues, readRepoFacts, readTests, readTodoFile, type ProjectsFacts } from "./read.js";
import { projectsCaps } from "./types.js";

const token = "github_pat_test_0123456789abcdefghij";
const now = Date.parse("2026-11-29T15:00:00.000Z");

async function scratch(): Promise<string> {
  return join(await mkdtemp(join(tmpdir(), "projects106-")), "projects");
}

type Handler = (request: IncomingMessage, response: ServerResponse, url: URL) => void;

function json(response: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
  response.writeHead(status, { "content-type": "application/json", ...headers });
  response.end(JSON.stringify(body));
}

function sha(n: number): string {
  return n.toString(16).padStart(40, "a");
}

function commit(n: number, at: string, message = `Change ${n}\n\nMore words`) {
  return { sha: sha(n), commit: { message, author: { date: at }, committer: { date: at } } };
}

const monthCommits = [commit(1, "2026-11-29T10:00:00Z"), commit(2, "2026-11-28T23:30:00Z"), commit(3, "2026-11-28T09:00:00Z"), commit(4, "2026-11-02T08:00:00Z")];
const olderCommits = [...monthCommits, commit(5, "2026-10-30T08:00:00Z")];
const todoText = "# To do\n\n- [ ] Draw the **cards** page\n- [x] Make the deck\n- [ ] Read [the rules](https://example.org/)\n```\n- [ ] not this one\n```\n";

function stand(overrides: Partial<Record<string, Handler>> = {}) {
  const asked: string[] = [];
  const headers: IncomingMessage["headers"][] = [];
  const handlers: Record<string, Handler> = {
    repo: (_request, response, url) => {
      const [, , owner, name] = url.pathname.split("/");
      json(response, 200, { name, owner: { login: owner }, private: name === "beta", pushed_at: "2026-11-29T10:05:00Z", default_branch: "main", has_issues: true });
    },
    commits: (_request, response, url) => json(response, 200, url.searchParams.has("since") ? monthCommits : olderCommits),
    todo: (request, response, url) => {
      assert.equal(request.headers.accept, rawType);
      if (url.pathname.includes("/beta/")) return json(response, 404, { message: "Not Found" });
      response.writeHead(200, { "content-type": "text/plain" });
      response.end(todoText);
    },
    issues: (_request, response) => json(response, 200, [{ number: 7, title: "Cards overlap on small screens" }, { number: 8, title: "A pull request", pull_request: {} }]),
    runs: (_request, response, url) => (url.pathname.includes("/beta/") ? json(response, 200, { total_count: 0, workflow_runs: [] }) : json(response, 200, { total_count: 3, workflow_runs: [{ name: "tests", status: "completed", conclusion: "failure", updated_at: "2026-11-29T10:10:00Z" }] })),
    ...overrides,
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    asked.push(`${url.pathname}${url.search}`);
    headers.push(request.headers);
    const path = url.pathname;
    const kind = /^\/repos\/[^/]+\/[^/]+$/.test(path) ? "repo" : path.endsWith("/commits") ? "commits" : path.endsWith("/contents/TODO.md") ? "todo" : path.endsWith("/issues") ? "issues" : path.endsWith("/actions/runs") ? "runs" : "";
    const handler = handlers[kind];
    if (handler === undefined) return json(response, 404, { message: "Not Found" });
    handler(request, response, url);
  });
  const ready = new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)));
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const base = await ready;
    const url = String(input);
    assert.ok(url.startsWith("https://api.github.com/"), url);
    assert.equal(init?.method ?? "GET", "GET");
    return fetch(url.replace("https://api.github.com", base), init);
  }) as typeof fetch;
  return { asked, headers, fetcher, close: () => new Promise<void>((resolve) => server.close(() => resolve())) };
}

test("the month starts at midnight London time on the 1st, in winter and in summer", () => {
  assert.equal(monthStartOf(new Date("2026-11-29T15:00:00Z")).toISOString(), "2026-11-01T00:00:00.000Z");
  assert.equal(monthStartOf(new Date("2026-07-15T12:00:00Z")).toISOString(), "2026-06-30T23:00:00.000Z");
  assert.equal(monthStartOf(new Date("2026-07-31T23:30:00Z")).toISOString(), "2026-07-31T23:00:00.000Z", "just after midnight in London on the 1st is the new month");
});

test("days worked this month are London days with a commit, so a late-night commit counts on its London day", () => {
  const commits = readCommitList(monthCommits);
  assert.deepEqual(monthOf(commits, new Date(now), false), { month: "2026-11", days: 3, commits: 4, more: false });
  const summer = readCommitList([commit(1, "2026-07-31T23:30:00Z"), commit(2, "2026-07-31T22:30:00Z")]);
  assert.deepEqual(monthOf(summer, new Date("2026-08-01T10:00:00Z"), true), { month: "2026-08", days: 1, commits: 1, more: true });
});

test("commits keep a short sha, the author's time and the first line, tidied and cut; odd entries are dropped", () => {
  const read = readCommitList([commit(1, "2026-11-29T10:00:00Z", `Fix\u202e the ${"x".repeat(300)}\nsecond line`), { sha: "nope", commit: {} }, null, { sha: sha(2), commit: { message: "No time" } }]);
  assert.equal(read.length, 1);
  assert.equal(read[0].sha, sha(1).slice(0, 7));
  assert.equal(read[0].at, "2026-11-29T10:00:00.000Z");
  assert.ok(read[0].message.length <= projectsCaps.message && read[0].message.startsWith("Fix the x") && !read[0].message.includes("\u202e"));
  assert.throws(() => readCommitList({}), { message: projectsWhys.oddCommits });
});

test("TODO.md gives its open checkboxes, without markup or fenced code; a file with no boxes gives its list items", () => {
  assert.deepEqual(readTodoFile(todoText), { from: "file", count: 2, more: false, items: [{ text: "Draw the cards page", number: null }, { text: "Read the rules", number: null }] });
  assert.deepEqual(readTodoFile("Ideas\n* Try a new theme\n1. Ship it\nplain line\n"), { from: "file", count: 2, more: false, items: [{ text: "Try a new theme", number: null }, { text: "Ship it", number: null }] });
  assert.deepEqual(readTodoFile("- [x] all done\n- loose bullet\n"), { from: "file", count: 0, more: false, items: [] }, "once a file uses boxes, only open boxes count");
  const many = readTodoFile(Array.from({ length: 30 }, (_, n) => `- [ ] thing ${n}`).join("\n"));
  assert.deepEqual([many.count, many.items.length, many.more], [30, projectsCaps.todos, true]);
  assert.ok(readTodoFile(`- [ ] ${"y".repeat(500)}`).items[0].text.length <= projectsCaps.todo);
});

test("issues leave out pull requests and keep numbers and tidied titles", () => {
  assert.deepEqual(readIssues([{ number: 7, title: "One\u0007 two" }, { number: 8, title: "PR", pull_request: {} }, { number: -1, title: "bad" }, { number: 9 }], true), { from: "issues", count: 2, more: true, items: [{ text: "One two", number: 7 }, { text: "(no title)", number: 9 }] });
  assert.throws(() => readIssues({}, false), { message: projectsWhys.oddIssues });
});

test("the repo must be the one asked for; tests are none when the repo runs no Actions", () => {
  assert.deepEqual(readRepoFacts({ name: "One", owner: { login: "Alpha" }, private: true, pushed_at: "2026-11-29T10:00:00Z", default_branch: "main", has_issues: false }, "alpha", "one"), { private: true, pushedAt: "2026-11-29T10:00:00.000Z", defaultBranch: "main", hasIssues: false });
  assert.throws(() => readRepoFacts({ name: "two", owner: { login: "alpha" } }, "alpha", "one"), { message: projectsWhys.oddRepo });
  assert.deepEqual(readTests({ total_count: 0, workflow_runs: [] }), { actions: false, tests: null });
  assert.deepEqual(readTests({ total_count: 1, workflow_runs: [{ name: "ci", status: "in_progress", conclusion: null, updated_at: "2026-11-29T10:00:00Z" }] }), { actions: true, tests: { name: "ci", status: "in_progress", conclusion: null, updatedAt: "2026-11-29T10:00:00.000Z" } });
});

test("a round reads each project with GETs only to api.github.com, the token in the header only, and logs counts", async () => {
  const github = stand();
  const facts: ProjectsFacts[] = [];
  try {
    const reader = createProjects({ repos: ["example-user/alpha", "example-user/beta"], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now, log: (one) => facts.push(one) });
    assert.deepEqual(reader.read().source, { state: "failed", why: projectsWhys.notYet });
    assert.equal(reader.read().projects.length, 2);
    const read = await reader.refresh();
    assert.deepEqual(read.source, { state: "ok", why: null });
    const [alpha, beta] = read.projects;
    assert.deepEqual([alpha.owner, alpha.name, alpha.private, beta.private], ["example-user", "alpha", false, true]);
    assert.deepEqual(alpha.month, { month: "2026-11", days: 3, commits: 4, more: false });
    assert.equal(alpha.commits.length, 5, "with fewer than 30 this month, the timeline reaches back before it");
    assert.deepEqual(alpha.lastCommit, { sha: sha(1).slice(0, 7), at: "2026-11-29T10:00:00.000Z", message: "Change 1" });
    assert.deepEqual(alpha.todos?.items.map((item) => item.text), ["Draw the cards page", "Read the rules"]);
    assert.equal(alpha.todos?.from, "file");
    assert.deepEqual([alpha.actions, alpha.tests?.conclusion], [true, "failure"]);
    assert.deepEqual(beta.todos, { from: "issues", count: 1, more: false, items: [{ text: "Cards overlap on small screens", number: 7 }] }, "with no TODO.md, open issues");
    assert.deepEqual([beta.actions, beta.tests], [false, null]);
    for (const path of ["/repos/example-user/alpha", "/repos/example-user/alpha/commits?since=2026-11-01T00%3A00%3A00.000Z&per_page=100&page=1", "/repos/example-user/alpha/commits?per_page=30", "/repos/example-user/alpha/contents/TODO.md", "/repos/example-user/alpha/actions/runs?per_page=1&branch=main", "/repos/example-user/beta/issues?state=open&per_page=50"]) assert.ok(github.asked.includes(path), path);
    assert.ok(!github.asked.some((path) => path.startsWith("/repos/example-user/alpha/issues")), "a repo with a TODO.md isn't asked for issues");
    for (const one of github.headers) {
      assert.equal(one.authorization, `Bearer ${token}`);
      assert.equal(one["x-github-api-version"], githubVersion);
    }
    assert.equal(facts.length, 1);
    assert.deepEqual(Object.keys(facts[0]), ["projects", "failed", "calls", "failedParts", "ms", "state"]);
    assert.ok(!JSON.stringify(facts).includes("alpha") && !JSON.stringify(facts).includes(token));
  } finally {
    await github.close();
  }
});

test("a part that fails keeps its last value and says why; a repo that can't be read keeps everything; nothing names the token", async () => {
  let failTodo = false;
  let failRepo = false;
  const github = stand({
    todo: (_request, response) => (failTodo ? json(response, 403, { message: `bad ${token}` }) : (response.writeHead(200), response.end("- [ ] One thing"))),
    repo: (_request, response, url) => {
      const [, , owner, name] = url.pathname.split("/");
      if (failRepo) return json(response, 401, { message: "Bad credentials" });
      json(response, 200, { name, owner: { login: owner }, private: false, default_branch: "main" });
    },
  });
  try {
    const reader = createProjects({ repos: ["example-user/alpha"], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now });
    const first = await reader.refresh();
    assert.deepEqual(first.projects[0].todos?.items, [{ text: "One thing", number: null }]);
    failTodo = true;
    const second = await reader.refresh();
    assert.deepEqual(second.projects[0].source, { state: "failed", why: projectsWhys.forbidden });
    assert.deepEqual(second.projects[0].todos?.items, [{ text: "One thing", number: null }]);
    assert.equal(second.projects[0].at, first.projects[0].at);
    failRepo = true;
    const third = await reader.refresh();
    assert.deepEqual(third.source, { state: "failed", why: projectsWhys.tokenRefused });
    assert.match(third.source.why ?? "", /PROJECTS_GITHUB_TOKEN/);
    assert.deepEqual(third.projects[0].lastCommit, first.projects[0].lastCommit);
    assert.ok(!JSON.stringify(third).includes(token));
  } finally {
    await github.close();
  }
});

test("an empty repo has no commits; a TODO.md over 64 KB is refused in plain words", async () => {
  const github = stand({
    commits: (_request, response) => json(response, 409, { message: "Git Repository is empty." }),
    todo: (_request, response) => (response.writeHead(200, { "content-length": String(projectsCaps.todoFileBytes + 1) }), response.end("x".repeat(projectsCaps.todoFileBytes + 1))),
  });
  try {
    const read = await createProjects({ repos: ["example-user/alpha"], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now }).refresh();
    assert.deepEqual([read.projects[0].lastCommit, read.projects[0].commits, read.projects[0].month], [null, [], { month: "2026-11", days: 0, commits: 0, more: false }]);
    assert.deepEqual(read.projects[0].source, { state: "failed", why: projectsWhys.tooBigTodo });
  } finally {
    await github.close();
  }
});

test("GitHub's wait is kept, so the next round and a restart inside it ask nothing", async () => {
  const github = stand({ repo: (_request, response) => json(response, 403, { message: "limit" }, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(Math.floor(now / 1000) + 600) }) });
  const folder = await scratch();
  try {
    const reader = createProjects({ repos: ["example-user/alpha"], token }, { folder, fetcher: github.fetcher, now: () => now });
    const read = await reader.refresh();
    assert.equal(read.source.why, projectsWhys.usedUp);
    const asked = github.asked.length;
    await reader.refresh();
    assert.equal(github.asked.length, asked);
    const kept = JSON.parse(await readFile(join(folder, lastFile), "utf8"));
    assert.equal(kept.pausedUntil, new Date(now + 600_000).toISOString());
    assert.equal((await stat(join(folder, lastFile))).mode & 0o777, 0o600);
  } finally {
    await github.close();
  }
});

test("a good read is kept on disk, never the token, and a start within 30 minutes asks GitHub nothing", async () => {
  const github = stand();
  const folder = await scratch();
  try {
    const repos = ["example-user/alpha", "example-user/beta"];
    const first = createProjects({ repos, token }, { folder, fetcher: github.fetcher, now: () => now });
    const read = await first.refresh();
    const saved = await readFile(join(folder, lastReadFile), "utf8");
    assert.ok(!saved.includes(token));
    assert.deepEqual((await readdir(folder)).sort(), [lastFile, lastReadFile].sort());
    assert.equal((await stat(join(folder, lastReadFile))).mode & 0o777, 0o600);
    assert.equal((await stat(folder)).mode & 0o777, 0o700);
    assert.deepEqual(keptProjects(JSON.parse(saved)), read);
    const asked = github.asked.length;
    const again = createProjects({ repos, token }, { folder, fetcher: github.fetcher, now: () => now + 60_000 });
    again.start();
    again.stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(github.asked.length, asked);
    assert.deepEqual(again.read(), read);
    const changed = createProjects({ repos: ["example-user/alpha"], token }, { folder, fetcher: github.fetcher, now: () => now + 60_000 });
    await changed.refresh();
    assert.ok(github.asked.length > asked, "a different list of projects is read again");
    await writeFile(join(folder, lastReadFile), JSON.stringify({ ...JSON.parse(saved), projects: [{ owner: "x" }] }));
    assert.equal(keptProjects(JSON.parse(await readFile(join(folder, lastReadFile), "utf8"))), null, "a bad kept file is ignored");
  } finally {
    await github.close();
  }
});
