import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { githubVersion } from "../catchup/github.js";
import { createProjects, keptProjects, lastFile, lastReadFile, monthOf, monthStartOf, projectsWhys, rawType, readCommitList, readIssues, readRepoFacts, readRepoList, readTests, readTodoFile, type ProjectsFacts } from "./read.js";
import { readProjects } from "./settings.js";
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
    collab: (_request, response) => json(response, 200, [{ login: "example-user" }]),
    runs: (_request, response, url) => (url.pathname.includes("/beta/") ? json(response, 200, { total_count: 0, workflow_runs: [] }) : json(response, 200, { total_count: 3, workflow_runs: [{ name: "tests", status: "completed", conclusion: "failure", updated_at: "2026-11-29T10:10:00Z" }] })),
    ...overrides,
  };
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    asked.push(`${url.pathname}${url.search}`);
    headers.push(request.headers);
    const path = url.pathname;
    const kind = path === "/user/repos" ? "list" : path.endsWith("/collaborators") ? "collab" : /^\/repos\/[^/]+\/[^/]+$/.test(path) ? "repo" : path.endsWith("/commits") ? "commits" : path.endsWith("/contents/TODO.md") ? "todo" : path.endsWith("/issues") ? "issues" : path.endsWith("/actions/runs") ? "runs" : "";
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
    assert.deepEqual(reader.read().source, { state: "reading", why: projectsWhys.notYet }, "not read yet is its own state, not a failure");
    assert.deepEqual(reader.read().projects.map((project) => project.source.state), ["reading", "reading"]);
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

test("a round that partly failed is read again at the next start, and a kept failure isn't shown as fine", async () => {
  const github = stand({ todo: (_request, response, url) => (url.pathname.includes("/beta/") ? json(response, 403, { message: "no" }) : (response.writeHead(200), response.end("- [ ] One thing"))) });
  const folder = await scratch();
  try {
    const repos = ["example-user/alpha", "example-user/beta"];
    const read = await createProjects({ repos, token }, { folder, fetcher: github.fetcher, now: () => now }).refresh();
    assert.deepEqual(read.projects.map((one) => one.source.state), ["ok", "failed"]);
    assert.deepEqual(keptProjects(JSON.parse(await readFile(join(folder, lastReadFile), "utf8")))?.projects.map((one) => one.source), read.projects.map((one) => one.source));
    const asked = github.asked.length;
    const again = createProjects({ repos, token }, { folder, fetcher: github.fetcher, now: () => now + 60_000 });
    again.start();
    for (let tries = 0; tries < 200 && github.asked.length === asked; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
    again.stop();
    assert.ok(github.asked.length > asked);
    await again.refresh().catch(() => undefined);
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

function listed(name: string, pushed: string | null, owner = "example-user", hidden = false) {
  return { name, owner: { login: owner }, full_name: `${owner}/${name}`, private: hidden, pushed_at: pushed };
}

test("PROJECTS takes up to 12 repos now, each once", () => {
  const twelve = Array.from({ length: 12 }, (_, i) => `alpha/r${i}`);
  assert.deepEqual(readProjects(twelve.join(",")), twelve);
  assert.equal(readProjects([...twelve, "alpha/r12"].join(",")), null, "13 is too many");
  assert.equal(readProjects("alpha/one,Alpha/One"), null, "the same repo twice");
  assert.deepEqual(readProjects(""), []);
  for (const bad of ["alpha", "alpha/one,", "alpha/one, beta/two", "https://github.com/alpha/one"]) assert.equal(readProjects(bad), null, bad);
});

test("GitHub's list of the token's repos is read newest push first, leaving out anything odd", () => {
  const many = Array.from({ length: 14 }, (_, i) => listed(`repo-${String(i).padStart(2, "0")}`, `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z`, "example-user", i === 3));
  const read = readRepoList([...many, { name: "../x", owner: { login: "example-user" } }, { name: "no-owner" }, listed("repo-13", "2026-11-30T10:00:00Z"), "junk"]);
  assert.deepEqual(read.map((one) => one.repo), many.map((one) => one.full_name).reverse());
  assert.deepEqual(read.filter((one) => one.private).map((one) => one.repo), ["example-user/repo-03"]);
  assert.deepEqual(readRepoList([listed("Zed", null), listed("alpha", null), listed("beta", "2026-11-01T00:00:00Z")]).map((one) => one.repo), ["example-user/beta", "example-user/alpha", "example-user/Zed"]);
  assert.deepEqual(readRepoList([]), []);
  assert.throws(() => readRepoList({ message: "nope" }), { message: projectsWhys.oddList });
});

test("public repos GitHub lists but the token wasn't given are left out: only the 12 newest it was given show, in name order", async () => {
  const given = new Set(["pub-02", "pub-05", "pub-06", "pub-07", "pub-08", "pub-09", "pub-10", "pub-11", "pub-12", "pub-13", "pub-14", "pub-15", "pub-16"]);
  const publics = Array.from({ length: 17 }, (_, i) => listed(`pub-${String(i).padStart(2, "0")}`, `2026-11-${String(i + 1).padStart(2, "0")}T10:00:00Z`));
  const github = stand({
    list: (_request, response) => json(response, 200, [listed("mine-private", "2026-11-30T00:00:00Z", "example-user", true), ...publics, listed("org-repo", "2026-11-29T00:00:00Z", "example-org")]),
    collab: (_request, response, url) => (given.has(url.pathname.split("/")[3]) ? json(response, 200, [{ login: "example-user" }]) : json(response, 403, { message: "Resource not accessible by personal access token" })),
  });
  const facts: ProjectsFacts[] = [];
  try {
    const read = await createProjects({ repos: [], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now, log: (one) => facts.push(one) }).refresh();
    assert.deepEqual(read.projects.map((project) => project.name), ["mine-private", "pub-06", "pub-07", "pub-08", "pub-09", "pub-10", "pub-11", "pub-12", "pub-13", "pub-14", "pub-15", "pub-16"]);
    assert.deepEqual(read.source, { state: "ok", why: null });
    const probed = github.asked.filter((path) => path.endsWith("/collaborators?per_page=1"));
    assert.ok(probed.includes("/repos/example-org/org-repo/collaborators?per_page=1"), "an organisation's public repo is checked too");
    assert.ok(!probed.some((path) => path.includes("mine-private")), "a private repo GitHub lists is always the token's");
    assert.ok(!probed.some((path) => path.includes("pub-05")), "it stops checking once it has 12");
    assert.ok(!JSON.stringify(facts).includes("example-user"));
  } finally {
    await github.close();
  }
});

test("a check that fails for any reason but 403 or 404 keeps the last list rather than dropping repos", async () => {
  let down = false;
  const github = stand({
    list: (_request, response) => json(response, 200, [listed("alpha", "2026-11-29T10:00:00Z")]),
    collab: (_request, response) => (down ? json(response, 403, { message: "slow down" }, { "retry-after": "60" }) : json(response, 200, [])),
  });
  let at = now;
  try {
    const reader = createProjects({ repos: [], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => at });
    assert.deepEqual((await reader.refresh()).projects.map((project) => project.name), ["alpha"]);
    down = true;
    at = now + 61 * 60_000;
    const again = await reader.refresh();
    assert.deepEqual(again.projects.map((project) => project.name), ["alpha"], "GitHub asking the hub to slow down isn't the token losing the repo");
    assert.equal(again.source.state, "failed");
  } finally {
    await github.close();
  }
});

test("with PROJECTS empty the hub asks GitHub which repos the token can read, reads those, and asks again only after an hour", async () => {
  let repos = [listed("alpha", "2026-11-29T10:00:00Z"), listed("beta", "2026-11-28T10:00:00Z")];
  let failList = false;
  const github = stand({ list: (_request, response) => (failList ? json(response, 500, { message: "down" }) : json(response, 200, repos)) });
  const facts: ProjectsFacts[] = [];
  let at = now;
  const folder = await scratch();
  try {
    const reader = createProjects({ repos: [], token }, { folder, fetcher: github.fetcher, now: () => at, log: (one) => facts.push(one) });
    assert.deepEqual(reader.read(), { source: { state: "reading", why: projectsWhys.notYet }, at: null, projects: [] });
    const first = await reader.refresh();
    assert.deepEqual(first.source, { state: "ok", why: null });
    assert.deepEqual(first.projects.map((project) => `${project.owner}/${project.name}`), ["example-user/alpha", "example-user/beta"]);
    assert.equal(github.asked.filter((path) => path === "/user/repos?sort=pushed&per_page=100").length, 1);
    assert.ok(!github.asked.some((path) => path.startsWith("/user/repos") && path !== "/user/repos?sort=pushed&per_page=100"));
    assert.deepEqual(facts[0].listed, 1);
    assert.ok(!JSON.stringify(facts).includes("alpha"));
    repos = [listed("gamma", "2026-11-29T12:00:00Z"), ...repos];
    at = now + 30 * 60_000;
    await reader.refresh();
    assert.equal(github.asked.filter((path) => path.startsWith("/user/repos")).length, 1, "within the hour the list isn't asked for again");
    at = now + 60 * 60_000;
    const third = await reader.refresh();
    assert.equal(github.asked.filter((path) => path.startsWith("/user/repos")).length, 2);
    assert.deepEqual(third.projects.map((project) => project.name), ["alpha", "beta", "gamma"]);
    const kept = JSON.parse(await readFile(join(folder, lastFile), "utf8"));
    assert.deepEqual([kept.repos, kept.listedAt], [["example-user/alpha", "example-user/beta", "example-user/gamma"], new Date(at).toISOString()]);
    failList = true;
    at = now + 121 * 60_000;
    const fourth = await reader.refresh();
    assert.deepEqual(fourth.projects.map((project) => project.name), ["alpha", "beta", "gamma"], "a failed list keeps the last one");
    assert.deepEqual([fourth.source.state, fourth.projects.every((project) => project.source.state === "ok")], ["failed", true]);
    assert.equal(facts.at(-1)?.listed, 0);
    const restarted = createProjects({ repos: [], token }, { folder, fetcher: github.fetcher, now: () => now + 122 * 60_000 });
    restarted.start();
    restarted.stop();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(restarted.read().projects.map((project) => project.name), ["alpha", "beta", "gamma"], "a restart shows the kept list and its last read straight away");
  } finally {
    await github.close();
  }
});

test("a token that can read no repos says so, and PROJECTS set never asks for the list", async () => {
  let repos: unknown[] = [];
  const github = stand({ list: (_request, response) => json(response, 200, repos) });
  try {
    repos = [listed("alpha", null)];
    let at = now;
    const shrinking = createProjects({ repos: [], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => at });
    assert.equal((await shrinking.refresh()).projects.length, 1);
    repos = [];
    at = now + 61 * 60_000;
    const emptied = await shrinking.refresh();
    assert.deepEqual([emptied.projects, emptied.source], [[], { state: "failed", why: projectsWhys.noneListed }], "a repo taken off the token leaves the page");
    const none = await createProjects({ repos: [], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now }).refresh();
    assert.deepEqual(none, { source: { state: "failed", why: projectsWhys.noneListed }, at: null, projects: [] });
    assert.match(projectsWhys.noneListed, /PROJECTS_GITHUB_TOKEN/);
    const asked = github.asked.length;
    await createProjects({ repos: ["example-user/alpha"], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => now }).refresh();
    assert.ok(!github.asked.slice(asked).some((path) => path.startsWith("/user/repos")));
  } finally {
    await github.close();
  }
});

test("a token that can read no repos still says so on the next round, and once it's given one a restart within the hour finds it", async () => {
  let repos: unknown[] = [];
  const github = stand({ list: (_request, response) => json(response, 200, repos) });
  try {
    let at = now;
    const folder = await scratch();
    const none = createProjects({ repos: [], token }, { folder, fetcher: github.fetcher, now: () => at });
    const nothing = { source: { state: "failed", why: projectsWhys.noneListed }, at: null, projects: [] };
    for (const minutes of [0, 30, 60]) {
      at = now + minutes * 60_000;
      assert.deepEqual(await none.refresh(), nothing, `${minutes} minutes in`);
    }
    repos = [listed("alpha", null)];
    at += 5 * 60_000;
    const found = await new Promise<number>((resolve) => {
      const again = createProjects({ repos: [], token }, { folder, fetcher: github.fetcher, now: () => at, log: (facts) => (again.stop(), resolve(Number(facts.projects))) });
      again.start();
    });
    assert.equal(found, 1);
  } finally {
    await github.close();
  }
});

test("the hour is counted from the start of the round that listed, so a slow list doesn't push the next one back half an hour", async () => {
  let at = now;
  const github = stand({ list: (_request, response) => ((at += 5_000), json(response, 200, [listed("alpha", null)])) });
  try {
    const reader = createProjects({ repos: [], token }, { folder: await scratch(), fetcher: github.fetcher, now: () => at });
    await reader.refresh();
    at = now + 60 * 60_000;
    await reader.refresh();
    assert.equal(github.asked.filter((path) => path.startsWith("/user/repos")).length, 2);
  } finally {
    await github.close();
  }
});
