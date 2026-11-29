import assert from "node:assert/strict";
import { test } from "node:test";
import { githubPage } from "./github.js";
import type { GithubDetail, GithubRead, GithubRepo } from "../github/types.js";

const detail = (more: Partial<GithubDetail> = {}): GithubDetail => ({
  languages: [{ name: "TypeScript", pct: 80 }, { name: "Shell", pct: 20 }],
  pulls: { count: 2, more: false, items: [{ number: 7, title: "Bump a thing", draft: false, byBot: true }, { number: 6, title: "Try a page", draft: true, byBot: false }] },
  run: { name: "tests", status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:00:00.000Z" },
  runKnown: true,
  weeks: null,
  ...more,
});

const repo = (name: string, more: Partial<GithubRepo> = {}): GithubRepo => ({ owner: "example-user", name, private: false, fork: false, archived: false, language: "TypeScript", pushedAt: "2026-11-28T08:00:00.000Z", stars: 2, openIssues: 3, defaultBranch: "main", description: `The ${name} repo`, detail: detail(), ...more });

const year = { weeks: [{ start: "2025-12-07", total: 3, days: [1, 1, 1, 0, 0, 0, 0] }], total: 3, longestRunDays: 3, repos: 2, notReady: 0 };

const read: GithubRead = {
  source: { state: "ok", why: null },
  at: "2026-11-28T10:00:00.000Z",
  login: "example-user",
  repos: [repo("alpha", { private: true, description: "Private words", detail: detail({ pulls: { count: 2, more: false, items: [{ number: 7, title: "Bump a thing", draft: false, byBot: true }, { number: 6, title: "A secret plan", draft: true, byBot: false }] }, run: { name: "secret-run", status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:00:00.000Z" } }) }), repo("beta", { detail: detail({ run: { name: "build", status: "completed", conclusion: "failure", updatedAt: null } }) }), repo("gamma", { fork: true, detail: null })],
  more: false,
  languages: [{ name: "TypeScript", pct: 80 }, { name: "Shell", pct: 20 }],
  year,
};

test("the page shows every repo with its counts, languages, pull requests and checks, and the year", () => {
  const page = githubPage(read, false);
  assert.equal(page.kind, "github", "the page says what kind it is, like the network and media pages");
  assert.deepEqual([page.repoCount, page.privateCount, page.openPulls, page.botPulls, page.failing, page.login, page.guest], [3, 1, 4, 2, 1, "example-user", false]);
  assert.deepEqual(page.repos.map((one) => [one.name, one.private, one.fork, one.detailed]), [["alpha", true, false, true], ["beta", false, false, true], ["gamma", false, true, false]]);
  assert.deepEqual(page.repos[0].pulls?.items.map((pull) => pull.title), ["Bump a thing", "A secret plan"]);
  assert.deepEqual(page.latest, { repo: "alpha", run: { name: "secret-run", status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:00:00.000Z" } });
  assert.deepEqual([page.year, page.languages, page.source, page.at], [year, read.languages, read.source, read.at]);
  assert.equal(page.repos[2].pulls, null);
  assert.ok(!JSON.stringify(page).includes("defaultBranch") && !JSON.stringify(page).includes("\"owner\""));
});

test("in guest mode a private repo stays as a nameless repo: no name, description, PR titles or run name, and no login", () => {
  const page = githubPage(read, true);
  const hidden = page.repos[0];
  assert.deepEqual([hidden.name, hidden.description, hidden.private, hidden.stars, hidden.languages, hidden.pulls?.count], [null, null, true, 2, read.languages, 2]);
  assert.deepEqual(hidden.pulls?.items.map((pull) => [pull.number, pull.title, pull.draft, pull.byBot]), [[7, null, false, true], [6, null, true, false]]);
  assert.deepEqual(hidden.run, { name: null, status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:00:00.000Z" });
  assert.deepEqual(page.latest, { repo: null, run: hidden.run });
  assert.equal(page.login, null);
  assert.equal(page.guest, true);
  assert.deepEqual([page.year, page.openPulls, page.failing, page.repoCount, page.privateCount], [year, 4, 1, 3, 1]);
  assert.deepEqual([page.repos[1].name, page.repos[1].description, page.repos[1].pulls?.items[0].title, page.repos[1].run?.name], ["beta", "The beta repo", "Bump a thing", "build"]);
  const text = JSON.stringify(page);
  for (const secret of ["alpha", "Private words", "A secret plan", "secret-run", "example-user"]) assert.ok(!text.includes(secret), secret);
});

test("a read that hasn't happened, or failed with nothing kept, is an empty page with the why", () => {
  const page = githubPage({ source: { state: "failed", why: "couldn't reach GitHub" }, at: null, login: null, repos: [], more: false, languages: [], year: null }, false);
  assert.deepEqual(page, { kind: "github", source: { state: "failed", why: "couldn't reach GitHub" }, at: null, guest: false, login: null, repoCount: 0, more: false, privateCount: 0, repos: [], languages: [], openPulls: 0, botPulls: 0, failing: 0, latest: null, year: null });
});

test("failing counts only finished runs, as the hub's isFailing does", () => {
  const running = repo("delta", { detail: detail({ run: { name: "build", status: "in_progress", conclusion: "failure", updatedAt: null } }) });
  const done = repo("epsilon", { detail: detail({ run: { name: "build", status: "completed", conclusion: "timed_out", updatedAt: null } }) });
  assert.equal(githubPage({ ...read, repos: [running, done] }, false).failing, 1);
});

type Shape = "text" | "instant" | "date" | "boolean" | "pct" | readonly string[] | { readonly [key: string]: Shape } | { readonly list: Shape; readonly most: number } | { readonly orNull: Shape } | { readonly text: number } | { readonly whole: number };

const run = { name: { orNull: { text: 60 } }, status: ["queued", "in_progress", "completed", "waiting", "requested", "pending", "other"], conclusion: { orNull: ["success", "failure", "cancelled", "skipped", "timed_out", "action_required", "neutral", "stale", "startup_failure", "other"] }, updatedAt: { orNull: "instant" } } as const;
const languages = { list: { name: { text: 40 }, pct: "pct" }, most: 4 } as const;
const week = { start: "date", total: { whole: 1e6 }, days: { list: { whole: 1e6 }, most: 7 } } as const;
const hubShape: Shape = {
  kind: ["github"],
  source: { state: ["ok", "off", "failed"], why: { orNull: { text: 80 } } },
  at: { orNull: "instant" },
  guest: "boolean",
  login: { orNull: { text: 39 } },
  repoCount: { whole: 100_000 },
  more: "boolean",
  privateCount: { whole: 100_000 },
  repos: {
    list: {
      name: { orNull: { text: 100 } },
      private: "boolean",
      fork: "boolean",
      archived: "boolean",
      language: { orNull: { text: 40 } },
      pushedAt: { orNull: "instant" },
      stars: { whole: 1e9 },
      openIssues: { whole: 1e9 },
      description: { orNull: { text: 100 } },
      languages: { orNull: languages },
      pulls: { orNull: { count: { whole: 100_000 }, more: "boolean", items: { list: { number: { whole: 1e9 }, title: { orNull: { text: 80 } }, draft: "boolean", byBot: "boolean" }, most: 20 } } },
      run: { orNull: run },
      detailed: "boolean",
    },
    most: 50,
  },
  languages,
  openPulls: { whole: 1e6 },
  botPulls: { whole: 1e6 },
  failing: { whole: 50 },
  latest: { orNull: { repo: { orNull: { text: 100 } }, run: { orNull: run } } },
  year: { orNull: { weeks: { list: week, most: 52 }, total: { whole: 1e8 }, longestRunDays: { whole: 366 }, repos: { whole: 50 }, notReady: { whole: 50 } } },
};

function fits(value: unknown, shape: Shape, where: string): void {
  if (Array.isArray(shape)) return assert.ok(shape.includes(value as string), `${where}: ${String(value)}`);
  if (typeof shape === "string") {
    const ok = {
      text: typeof value === "string" && value.length > 0,
      instant: typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)),
      date: typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value),
      boolean: typeof value === "boolean",
      pct: typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100,
    }[shape];
    return assert.ok(ok, `${where}: ${JSON.stringify(value)} is not ${shape}`);
  }
  const record = shape as Record<string, Shape>;
  const keys = Object.keys(record);
  if (keys.length === 1 && keys[0] === "orNull") return value === null ? undefined : fits(value, record.orNull, where);
  if (keys.length === 1 && keys[0] === "text") return assert.ok(typeof value === "string" && value.length > 0 && value.length <= (record.text as unknown as number), `${where}: ${JSON.stringify(value)}`);
  if (keys.length === 1 && keys[0] === "whole") return assert.ok(typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= (record.whole as unknown as number), `${where}: ${JSON.stringify(value)} is not a whole number up to ${String(record.whole)}`);
  if (keys.length === 2 && "list" in record && "most" in record) {
    assert.ok(Array.isArray(value) && value.length <= (record.most as unknown as number), `${where} is a list of at most ${String(record.most)}`);
    return (value as unknown[]).forEach((one, i) => fits(one, record.list, `${where}[${i}]`));
  }
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value), `${where} is an object`);
  assert.deepEqual(Object.keys(value), keys, `${where} has exactly the keys the hub takes, in its order`);
  for (const key of keys) fits((value as Record<string, unknown>)[key], record[key], `${where}.${key}`);
}

test("every GitHub page has exactly the keys and types of the fixture in hub/wall-github.test.js, so the wall takes it, even with counts past the hub's limits", () => {
  const huge = { weeks: [{ start: "2025-12-07", total: 9e6, days: [2e6, 2e6, 2e6, 2e6, 1e6, 0, 0] }], total: 5e8, longestRunDays: 5, repos: 12, notReady: 0 };
  const big = repo("delta", { stars: 5e12, openIssues: 7e12 });
  const pages = [
    githubPage(read, false),
    githubPage(read, true),
    githubPage({ source: { state: "failed", why: "couldn't reach GitHub" }, at: null, login: null, repos: [], more: false, languages: [], year: null }, false),
    githubPage({ ...read, source: { state: "failed", why: "GitHub replied 500" }, repos: [...read.repos, big], year: huge }, false),
    githubPage({ ...read, year: huge }, true),
  ];
  for (const [i, page] of pages.entries()) fits(page, hubShape, `page ${i}`);
  assert.deepEqual([pages[3].year?.total, pages[3].year?.weeks[0].total, pages[3].year?.weeks[0].days[0], pages[3].repos[3].stars], [1e8, 1e6, 1e6, 1e9]);
});
