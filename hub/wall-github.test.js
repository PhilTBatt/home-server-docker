// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { detailPages } from "./wall-cards.js";
import { pageGroups } from "./wall-pages.js";
import { caps, githubView, isGithubPage, isGithubRepo, isLanguages, isRun, isWeek, isYear, languageViews, levelOf, orbit, orbitMost, orbitSpot, pushedWords, readGithubPage, repoName, repoNote, runWords, yearView } from "./wall-github.js";

const hubFolder = existsSync("hub/wall.js") ? "hub" : ".";
const now = Date.parse("2026-11-28T12:00:00Z");

/** @type {import("./wall-github.js").GithubPage} */
const fromTheApi = {
  kind: "github",
  source: { state: "ok", why: null },
  at: "2026-11-28T10:00:00.000Z",
  guest: false,
  login: "example-user",
  repoCount: 5,
  more: false,
  privateCount: 2,
  repos: [
    { name: "alpha", private: true, fork: false, archived: false, language: "TypeScript", pushedAt: "2026-11-28T09:10:02.000Z", stars: 1, openIssues: 4, description: "The home server: API, wall and Jarvis", languages: [{ name: "TypeScript", pct: 71 }, { name: "Shell", pct: 18 }, { name: "CSS", pct: 9 }, { name: "Dockerfile", pct: 2 }], pulls: { count: 2, more: false, items: [{ number: 412, title: "Bump fastify from 5.1.0 to 5.2.1", draft: false, byBot: true }, { number: 409, title: "Try a GitHub page on the wall", draft: true, byBot: false }] }, run: { name: "tests", status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:12:44.000Z" }, detailed: true },
    { name: "beta", private: false, fork: false, archived: false, language: "Python", pushedAt: "2026-11-27T21:40:00.000Z", stars: 12, openIssues: 1, description: "A small tool for tidying photos", languages: [{ name: "Python", pct: 96 }, { name: "Shell", pct: 4 }], pulls: { count: 1, more: false, items: [{ number: 31, title: "Bump pillow from 11.0.0 to 11.1.0", draft: false, byBot: true }] }, run: { name: "lint and test", status: "completed", conclusion: "failure", updatedAt: "2026-11-27T21:44:10.000Z" }, detailed: true },
    { name: "gamma", private: true, fork: false, archived: false, language: "Go", pushedAt: "2026-11-20T08:00:00.000Z", stars: 0, openIssues: 0, description: "Notes to self", languages: [{ name: "Go", pct: 100 }], pulls: { count: 0, more: false, items: [] }, run: { name: "build", status: "in_progress", conclusion: null, updatedAt: "2026-11-20T08:01:00.000Z" }, detailed: true },
    { name: "delta", private: false, fork: true, archived: false, language: "JavaScript", pushedAt: "2026-10-02T12:00:00.000Z", stars: 0, openIssues: 0, description: "A fork to try a fix", languages: [], pulls: { count: 0, more: false, items: [] }, run: null, detailed: true },
    { name: "epsilon", private: false, fork: false, archived: true, language: null, pushedAt: "2025-03-14T10:00:00.000Z", stars: 3, openIssues: 0, description: null, languages: null, pulls: null, run: null, detailed: false },
  ],
  languages: [{ name: "TypeScript", pct: 58 }, { name: "Python", pct: 22 }, { name: "Go", pct: 12 }, { name: "Shell", pct: 8 }],
  openPulls: 3,
  botPulls: 2,
  failing: 1,
  latest: { repo: "alpha", run: { name: "tests", status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:12:44.000Z" } },
  year: {
    weeks: [
      { start: "2025-12-07", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2025-12-14", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2025-12-21", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2025-12-28", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-01-04", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-01-11", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-01-18", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-01-25", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-02-01", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-02-08", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-02-15", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-02-22", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
      { start: "2026-03-01", total: 27, days: [9, 0, 3, 6, 9, 0, 0] },
      { start: "2026-03-08", total: 27, days: [0, 3, 6, 9, 0, 3, 6] },
      { start: "2026-03-15", total: 27, days: [3, 6, 0, 0, 3, 6, 9] },
      { start: "2026-03-22", total: 18, days: [0, 9, 0, 3, 6, 0, 0] },
      { start: "2026-03-29", total: 24, days: [9, 0, 3, 0, 9, 0, 3] },
      { start: "2026-04-05", total: 18, days: [0, 0, 6, 9, 0, 3, 0] },
      { start: "2026-04-12", total: 33, days: [3, 6, 9, 0, 0, 6, 9] },
      { start: "2026-04-19", total: 33, days: [6, 9, 0, 3, 6, 9, 0] },
      { start: "2026-04-26", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2026-05-03", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2026-05-10", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2026-05-17", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-05-24", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-05-31", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-06-07", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-06-14", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-06-21", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-06-28", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-07-05", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-07-12", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
      { start: "2026-07-19", total: 27, days: [9, 0, 3, 6, 9, 0, 0] },
      { start: "2026-07-26", total: 27, days: [0, 3, 6, 9, 0, 3, 6] },
      { start: "2026-08-02", total: 27, days: [3, 6, 0, 0, 3, 6, 9] },
      { start: "2026-08-09", total: 18, days: [0, 9, 0, 3, 6, 0, 0] },
      { start: "2026-08-16", total: 24, days: [9, 0, 3, 0, 9, 0, 3] },
      { start: "2026-08-23", total: 18, days: [0, 0, 6, 9, 0, 3, 0] },
      { start: "2026-08-30", total: 33, days: [3, 6, 9, 0, 0, 6, 9] },
      { start: "2026-09-06", total: 33, days: [6, 9, 0, 3, 6, 9, 0] },
      { start: "2026-09-13", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2026-09-20", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2026-09-27", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2026-10-04", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-10-11", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-10-18", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-10-25", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-11-01", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-11-08", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-11-15", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-11-22", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-11-29", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
    ],
    total: 1305,
    longestRunDays: 4,
    repos: 3,
    notReady: 1,
  },
};

/** @type {import("./wall-github.js").GithubPage} */
const fromTheApiGuest = {
  kind: "github",
  source: { state: "ok", why: null },
  at: "2026-11-28T10:00:00.000Z",
  guest: true,
  login: null,
  repoCount: 5,
  more: false,
  privateCount: 2,
  repos: [
    { name: null, private: true, fork: false, archived: false, language: "TypeScript", pushedAt: "2026-11-28T09:10:02.000Z", stars: 1, openIssues: 4, description: null, languages: [{ name: "TypeScript", pct: 71 }, { name: "Shell", pct: 18 }, { name: "CSS", pct: 9 }, { name: "Dockerfile", pct: 2 }], pulls: { count: 2, more: false, items: [{ number: 412, title: null, draft: false, byBot: true }, { number: 409, title: null, draft: true, byBot: false }] }, run: { name: null, status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:12:44.000Z" }, detailed: true },
    { name: "beta", private: false, fork: false, archived: false, language: "Python", pushedAt: "2026-11-27T21:40:00.000Z", stars: 12, openIssues: 1, description: "A small tool for tidying photos", languages: [{ name: "Python", pct: 96 }, { name: "Shell", pct: 4 }], pulls: { count: 1, more: false, items: [{ number: 31, title: "Bump pillow from 11.0.0 to 11.1.0", draft: false, byBot: true }] }, run: { name: "lint and test", status: "completed", conclusion: "failure", updatedAt: "2026-11-27T21:44:10.000Z" }, detailed: true },
    { name: null, private: true, fork: false, archived: false, language: "Go", pushedAt: "2026-11-20T08:00:00.000Z", stars: 0, openIssues: 0, description: null, languages: [{ name: "Go", pct: 100 }], pulls: { count: 0, more: false, items: [] }, run: { name: null, status: "in_progress", conclusion: null, updatedAt: "2026-11-20T08:01:00.000Z" }, detailed: true },
    { name: "delta", private: false, fork: true, archived: false, language: "JavaScript", pushedAt: "2026-10-02T12:00:00.000Z", stars: 0, openIssues: 0, description: "A fork to try a fix", languages: [], pulls: { count: 0, more: false, items: [] }, run: null, detailed: true },
    { name: "epsilon", private: false, fork: false, archived: true, language: null, pushedAt: "2025-03-14T10:00:00.000Z", stars: 3, openIssues: 0, description: null, languages: null, pulls: null, run: null, detailed: false },
  ],
  languages: [{ name: "TypeScript", pct: 58 }, { name: "Python", pct: 22 }, { name: "Go", pct: 12 }, { name: "Shell", pct: 8 }],
  openPulls: 3,
  botPulls: 2,
  failing: 1,
  latest: { repo: null, run: { name: null, status: "completed", conclusion: "success", updatedAt: "2026-11-28T09:12:44.000Z" } },
  year: {
    weeks: [
      { start: "2025-12-07", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2025-12-14", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2025-12-21", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2025-12-28", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-01-04", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-01-11", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-01-18", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-01-25", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-02-01", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-02-08", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-02-15", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-02-22", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
      { start: "2026-03-01", total: 27, days: [9, 0, 3, 6, 9, 0, 0] },
      { start: "2026-03-08", total: 27, days: [0, 3, 6, 9, 0, 3, 6] },
      { start: "2026-03-15", total: 27, days: [3, 6, 0, 0, 3, 6, 9] },
      { start: "2026-03-22", total: 18, days: [0, 9, 0, 3, 6, 0, 0] },
      { start: "2026-03-29", total: 24, days: [9, 0, 3, 0, 9, 0, 3] },
      { start: "2026-04-05", total: 18, days: [0, 0, 6, 9, 0, 3, 0] },
      { start: "2026-04-12", total: 33, days: [3, 6, 9, 0, 0, 6, 9] },
      { start: "2026-04-19", total: 33, days: [6, 9, 0, 3, 6, 9, 0] },
      { start: "2026-04-26", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2026-05-03", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2026-05-10", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2026-05-17", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-05-24", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-05-31", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-06-07", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-06-14", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-06-21", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-06-28", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-07-05", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-07-12", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
      { start: "2026-07-19", total: 27, days: [9, 0, 3, 6, 9, 0, 0] },
      { start: "2026-07-26", total: 27, days: [0, 3, 6, 9, 0, 3, 6] },
      { start: "2026-08-02", total: 27, days: [3, 6, 0, 0, 3, 6, 9] },
      { start: "2026-08-09", total: 18, days: [0, 9, 0, 3, 6, 0, 0] },
      { start: "2026-08-16", total: 24, days: [9, 0, 3, 0, 9, 0, 3] },
      { start: "2026-08-23", total: 18, days: [0, 0, 6, 9, 0, 3, 0] },
      { start: "2026-08-30", total: 33, days: [3, 6, 9, 0, 0, 6, 9] },
      { start: "2026-09-06", total: 33, days: [6, 9, 0, 3, 6, 9, 0] },
      { start: "2026-09-13", total: 21, days: [0, 0, 3, 6, 9, 0, 3] },
      { start: "2026-09-20", total: 18, days: [0, 3, 6, 0, 0, 3, 6] },
      { start: "2026-09-27", total: 21, days: [3, 0, 9, 0, 3, 6, 0] },
      { start: "2026-10-04", total: 27, days: [6, 9, 0, 3, 0, 9, 0] },
      { start: "2026-10-11", total: 27, days: [9, 0, 0, 6, 9, 0, 3] },
      { start: "2026-10-18", total: 24, days: [0, 3, 6, 9, 0, 0, 6] },
      { start: "2026-10-25", total: 36, days: [3, 6, 9, 0, 3, 6, 9] },
      { start: "2026-11-01", total: 24, days: [6, 0, 0, 3, 6, 9, 0] },
      { start: "2026-11-08", total: 21, days: [9, 0, 3, 6, 0, 0, 3] },
      { start: "2026-11-15", total: 21, days: [0, 3, 0, 9, 0, 3, 6] },
      { start: "2026-11-22", total: 27, days: [0, 6, 9, 0, 3, 0, 9] },
      { start: "2026-11-29", total: 30, days: [6, 9, 0, 0, 6, 9, 0] },
    ],
    total: 1305,
    longestRunDays: 4,
    repos: 3,
    notReady: 1,
  },
};

/**
 * @param {number} i
 * @param {Partial<import("./wall-github.js").GithubRepo>} [extra]
 * @returns {import("./wall-github.js").GithubRepo}
 */
function repo(i, extra = {}) {
  const names = ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta", "iota", "kappa"];
  return {
    name: names[i % names.length],
    private: i % 3 === 1,
    fork: false,
    archived: false,
    language: "TypeScript",
    pushedAt: new Date(now - i * 86_400_000).toISOString(),
    stars: i,
    openIssues: 0,
    description: `A test repo number ${i}`,
    languages: i < 12 ? [{ name: "TypeScript", pct: 70 }, { name: "Shell", pct: 30 }] : null,
    pulls: i < 12 ? { count: i % 2, more: false, items: i % 2 === 1 ? [{ number: 7, title: "Bump a package", draft: false, byBot: true }] : [] } : null,
    run: i < 12 ? { name: "CI", status: "completed", conclusion: "success", updatedAt: "2026-11-28T11:00:00Z" } : null,
    detailed: i < 12,
    ...extra,
  };
}

/**
 * @param {number} count
 * @returns {import("./wall-github.js").Week[]}
 */
function weeks(count) {
  const last = Date.parse("2026-11-22T00:00:00Z");
  return Array.from({ length: count }, (_, w) => ({ start: new Date(last - (count - 1 - w) * 7 * 86_400_000).toISOString().slice(0, 10), total: 7 * (w % 5), days: Array.from({ length: 7 }, () => w % 5) }));
}

/**
 * @param {Partial<import("./wall-github.js").GithubPage>} [extra]
 * @returns {import("./wall-github.js").GithubPage}
 */
function page(extra = {}) {
  return {
    kind: "github",
    source: { state: "ok", why: null },
    at: "2026-11-28T11:30:00.000Z",
    guest: false,
    login: "example-user",
    repoCount: 14,
    more: false,
    privateCount: 5,
    repos: Array.from({ length: 14 }, (_, i) => repo(i)),
    languages: [{ name: "TypeScript", pct: 58 }, { name: "Shell", pct: 17 }, { name: "JavaScript", pct: 15 }, { name: "Python", pct: 6 }],
    openPulls: 3,
    botPulls: 2,
    failing: 0,
    latest: { repo: "alpha", run: { name: "CI", status: "completed", conclusion: "success", updatedAt: "2026-11-28T11:00:00Z" } },
    year: { weeks: weeks(52), total: 612, longestRunDays: 19, repos: 12, notReady: 0 },
    ...extra,
  };
}

test("a good page is read whole, and a page without the kind word or of another kind is refused", () => {
  const read = readGithubPage(page());
  assert.equal(read?.dropped, 0);
  assert.equal(read?.page.repos.length, 14);
  assert.equal(read?.page.kind, "github");
  const { kind, ...kindless } = page();
  assert.equal(kind, "github");
  assert.ok(!isGithubPage(kindless));
  assert.ok(!isGithubPage({ ...page(), kind: "network" }));
  assert.ok(!isGithubPage(null));
  assert.ok(!isGithubPage([]));
});

test("every top-level field is checked, and a bad one refuses the page", () => {
  const bad = [
    { source: { state: "fine", why: null } },
    { source: { state: "failed", why: "x".repeat(81) } },
    { source: { state: "failed", why: "line\u202eflip" } },
    { at: "yesterday" },
    { guest: "no" },
    { login: "x".repeat(caps.login + 1) },
    { guest: true, login: "example-user" },
    { repoCount: -1 },
    { repoCount: 1.5 },
    { more: 1 },
    { privateCount: null },
    { repos: Array.from({ length: caps.repos + 1 }, (_, i) => repo(i)) },
    { languages: [{ name: "TypeScript", pct: 101 }] },
    { languages: Array.from({ length: 5 }, () => ({ name: "Go", pct: 10 })) },
    { languages: [{ name: "TypeScript", pct: 60 }, { name: "Go", pct: 42 }] },
    { openPulls: 1, botPulls: 2 },
    { failing: caps.repos + 1 },
    { latest: { repo: "x".repeat(caps.name + 1), run: null } },
    { latest: { repo: "alpha", run: { name: "CI", status: "done", conclusion: null, updatedAt: null } } },
    { year: { weeks: weeks(53), total: 1, longestRunDays: 1, repos: 1, notReady: 0 } },
    { year: { weeks: weeks(2), total: 1, longestRunDays: 367, repos: 1, notReady: 0 } },
  ];
  for (const extra of bad) assert.equal(readGithubPage({ ...page(), ...extra }), null, JSON.stringify(extra).slice(0, 80));
});

test("a bad repo is dropped and counted, never the page", () => {
  const odd = [
    repo(0, { name: "x".repeat(caps.name + 1) }),
    repo(0, { name: null, private: false }),
    repo(0, { description: "x".repeat(caps.description + 1) }),
    repo(0, { description: "zero\u200bwidth" }),
    repo(0, { language: "x".repeat(caps.language + 1) }),
    repo(0, { pushedAt: "soon" }),
    repo(0, { stars: -1 }),
    repo(0, { pulls: { count: 1, more: false, items: [{ number: 1, title: "x".repeat(caps.title + 1), draft: false, byBot: false }] } }),
    repo(0, { pulls: { count: 0, more: false, items: [{ number: 1, title: "One", draft: false, byBot: false }] } }),
    repo(0, { pulls: { count: 30, more: true, items: Array.from({ length: caps.pulls + 1 }, (_, n) => ({ number: n + 1, title: "One", draft: false, byBot: false })) } }),
    repo(0, { run: { name: "x".repeat(caps.run + 1), status: "completed", conclusion: "success", updatedAt: null } }),
    repo(0, { run: { name: "CI", status: "completed", conclusion: "won", updatedAt: null } }),
  ];
  for (const one of odd) assert.ok(!isGithubRepo(one), JSON.stringify(one).slice(0, 80));
  const read = readGithubPage(page({ repos: [repo(0), ...odd, repo(1)] }));
  assert.equal(read?.dropped, odd.length);
  assert.deepEqual(read?.page.repos.map((one) => one.name), ["alpha", "beta"]);
  assert.equal(githubView(page(), { now, dropped: 2 }).guest, "2 repos couldn't be shown.");
});

test("the small checks accept the page's own shapes at their limits", () => {
  assert.ok(isLanguages([]));
  assert.ok(isLanguages([{ name: "Go", pct: 34 }, { name: "Rust", pct: 34 }, { name: "C", pct: 33 }]), "three rounded shares can add to 101");
  assert.deepEqual(languageViews([{ name: "Go", pct: 34 }, { name: "Rust", pct: 34 }, { name: "C", pct: 33 }]).map((one) => one.name), ["Go", "Rust", "C"]);
  assert.ok(isLanguages([{ name: "x".repeat(caps.language), pct: 100 }]));
  assert.ok(isRun({ name: null, status: "in_progress", conclusion: null, updatedAt: null }));
  assert.ok(isWeek({ start: "2026-11-22", total: 0, days: [0, 0, 0, 0, 0, 0, 0] }));
  assert.ok(!isWeek({ start: "2026-11-22", total: 0, days: [0, 0, 0] }));
  assert.ok(isYear({ weeks: [], total: 0, longestRunDays: 0, repos: 0, notReady: 12 }));
  assert.ok(isGithubRepo(repo(1, { name: null, private: true, description: null, pulls: { count: 1, more: false, items: [{ number: 3, title: null, draft: true, byBot: false }] }, run: { name: null, status: "completed", conclusion: "failure", updatedAt: null } })));
});

test("the orbit holds the newest repos, biggest first, each on the ellipse, with only the newest glowing when pushed today", () => {
  const view = githubView(page(), { now });
  assert.equal(view.repos.length, orbitMost);
  assert.deepEqual(view.repos.map((one) => one.name), ["alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta", "theta"]);
  assert.equal(view.repos[0].d, 88);
  assert.equal(view.repos[orbitMost - 1].d, 40);
  assert.ok(view.repos.every((one, i) => i === 0 || one.d < view.repos[i - 1].d));
  assert.deepEqual(view.repos.map((one) => one.live), [true, false, false, false, false, false, false, false]);
  for (const one of view.repos) {
    const t = ((one.x - orbit.x) / orbit.rx) ** 2 + ((one.y - orbit.y) / orbit.ry) ** 2;
    assert.ok(Math.abs(t - 1) < 0.03, `${one.name} on the ellipse`);
    assert.ok(one.x - 75 >= 0 && one.x + 75 <= 790, `${one.name}'s words stay left of the panel`);
    assert.ok(one.y - one.d / 2 >= 40 && one.y + one.d / 2 + 34 <= 452, `${one.name} stays above the year`);
  }
  const boxes = view.repos.flatMap((one) => [
    { who: `${one.name} world`, left: one.x - one.d / 2, top: one.y - one.d / 2, right: one.x + one.d / 2, bottom: one.y + one.d / 2 },
    { who: `${one.name} words`, left: one.x - 75, top: one.y + one.d / 2 + 6, right: one.x + 75, bottom: one.y + one.d / 2 + 36 },
  ]);
  for (const a of boxes) for (const b of boxes) if (a !== b && a.who.split(" ")[0] !== b.who.split(" ")[0]) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `${a.who} clear of ${b.who}`);
  assert.deepEqual(orbitSpot(1, 0), { x: Math.round(orbit.x + orbit.rx * Math.cos((200 * Math.PI) / 180)), y: Math.round(orbit.y + orbit.ry * Math.sin((200 * Math.PI) / 180)) });
  assert.equal(githubView(page({ repos: [repo(3)] }), { now }).repos[0].live, false);
  assert.deepEqual(githubView(page({ repos: [] }), { now }).repos, []);
});

test("each repo says what it is, then failing checks, its pull requests or when it was pushed", () => {
  assert.equal(repoNote(repo(0), now), "public \u00b7 pushed today");
  assert.equal(repoNote(repo(1), now), "private \u00b7 1 pull request");
  assert.equal(repoNote(repo(2, { fork: true }), now), "fork \u00b7 pushed 2 days ago");
  assert.equal(repoNote(repo(2, { archived: true, fork: true }), now), "archived \u00b7 pushed 2 days ago");
  assert.equal(repoNote(repo(0, { run: { name: "CI", status: "completed", conclusion: "failure", updatedAt: null } }), now), "public \u00b7 checks failing");
  const tones = githubView(page({ repos: [repo(0, { run: { name: "CI", status: "completed", conclusion: "timed_out", updatedAt: null } }), repo(1), repo(2, { fork: true }), repo(3, { archived: true }), repo(5)] }), { now }).repos.map((one) => one.tone);
  assert.deepEqual(tones, ["failing", "private", "fork", "archived", "public"]);
});

test("pushes are worded by London day", () => {
  assert.equal(pushedWords(null, now), "never pushed");
  assert.equal(pushedWords("2026-11-28T00:30:00Z", now), "pushed today");
  assert.equal(pushedWords("2026-11-27T23:30:00Z", now), "pushed yesterday");
  assert.equal(pushedWords("2026-11-20T12:00:00Z", now), "pushed 8 days ago");
  assert.equal(pushedWords("2026-11-01T12:00:00Z", now), "pushed 3 weeks ago");
  assert.equal(pushedWords("2025-06-01T12:00:00Z", now), "pushed Jun 2025");
});

test("guest mode names no private repo, even when the page came before guest mode did", () => {
  const guestPage = page({ guest: true, login: null, repos: [repo(0), repo(1, { name: null, description: null })], latest: { repo: null, run: { name: null, status: "completed", conclusion: "success", updatedAt: null } } });
  const view = githubView(guestPage, { now });
  assert.deepEqual(view.repos.map((one) => one.name), ["alpha", "A private repo"]);
  assert.equal(view.guest, "Guest mode: private repos are shown without their names.");
  assert.equal(view.stats[2].sub, "a private repo");
  assert.equal(githubView(page({ guest: true, login: null }), { now }).stats[2].sub, "alpha \u00b7 CI");
  const late = githubView(page({ repos: [repo(0), repo(1)] }), { now, guestNow: true });
  assert.deepEqual(late.repos.map((one) => one.name), ["alpha", "A private repo"]);
  assert.equal(late.stats[2].sub, "");
  assert.ok(!JSON.stringify(late).includes("beta"));
  assert.ok(!JSON.stringify(late).includes("example-user"));
  assert.equal(repoName(repo(1), false), "beta");
  assert.equal(githubView(page(), { now }).guest, "");
});

test("at a glance: commits, pull requests with bots, the last push's checks, failing repos and the longest run", () => {
  const view = githubView(page(), { now });
  assert.deepEqual(
    view.stats.map((one) => [one.label, one.value, one.tone]),
    [
      ["Commits this year", "612", "plain"],
      ["Open pull requests", "3, 2 from bots", "warn"],
      ["Checks on the last push", "Passing", "good"],
      ["Repos with failing checks", "None", "good"],
      ["Longest run of days", "19 days", "plain"],
    ],
  );
  assert.equal(view.stats[0].sub, "in 12 repos");
  assert.equal(view.stats[2].sub, "alpha \u00b7 CI");
  const failing = githubView(page({ failing: 2, openPulls: 0, botPulls: 0, latest: { repo: "beta", run: { name: "Tests", status: "completed", conclusion: "failure", updatedAt: null } } }), { now });
  assert.deepEqual(failing.stats.slice(1, 4).map((one) => [one.value, one.tone]), [["None", "quiet"], ["Failing", "bad"], ["2", "bad"]]);
  assert.equal(githubView(page({ openPulls: 2, botPulls: 2 }), { now }).stats[1].value, "2 from bots");
  assert.equal(githubView(page({ latest: null }), { now }).stats[2].value, "No checks");
  assert.equal(githubView(page({ repoCount: 50, more: true }), { now }).centre.count, "50+");
  assert.deepEqual(githubView(page({ privateCount: 0, repoCount: 1 }), { now }).centre, { count: "1", label: "repo", sub: "" });
});

test("runs are worded by status, then conclusion", () => {
  /** @param {string} status @param {string | null} conclusion */
  const word = (status, conclusion) => runWords({ name: "CI", status, conclusion, updatedAt: null }).value;
  assert.equal(word("in_progress", null), "Running");
  assert.equal(word("queued", null), "Running");
  assert.equal(word("completed", "success"), "Passing");
  assert.equal(word("completed", "failure"), "Failing");
  assert.equal(word("completed", "startup_failure"), "Failing");
  assert.equal(word("completed", "action_required"), "Waiting for you");
  assert.equal(word("completed", "cancelled"), "Cancelled");
  assert.equal(word("completed", "skipped"), "Done");
});

test("languages fill the bar to 100 with Other", () => {
  assert.deepEqual(languageViews([{ name: "TypeScript", pct: 58.4 }, { name: "Shell", pct: 17 }]), [
    { name: "TypeScript", pct: 58, tone: "accent" },
    { name: "Shell", pct: 17, tone: "mint" },
    { name: "Other", pct: 25, tone: "grey" },
  ]);
  assert.deepEqual(languageViews([{ name: "Go", pct: 100 }]), [{ name: "Go", pct: 100, tone: "accent" }]);
  assert.deepEqual(languageViews([]), []);
});

test("the year is 52 columns of 7 days, levelled against the busiest day, with today marked and month names spaced", () => {
  const view = yearView(page().year, now);
  assert.equal(view.cells.length, 52 * 7);
  assert.ok(view.ready);
  assert.equal(view.empty, "");
  assert.equal(view.sub, "612 commits in your 12 most recently pushed repos, not every commit");
  assert.deepEqual(view.cells.filter((one) => one.today).length, 1);
  assert.equal(view.cells.findIndex((one) => one.today), 51 * 7 + 6);
  assert.ok(view.cells.every((one) => one.x >= 0 && one.x + 18 <= 1216 - 8 && one.y + 18 <= 196 - 8));
  assert.ok(view.months.length >= 10 && view.months.length <= 13);
  assert.ok(view.months.every((one, i) => i === 0 || one.x - view.months[i - 1].x >= 60));
  assert.equal(levelOf(0, 4), 0);
  assert.equal(levelOf(1, 4), 1);
  assert.equal(levelOf(4, 4), 4);
  assert.equal(levelOf(3, 0), 0);
  const short = yearView({ weeks: weeks(3), total: 1, longestRunDays: 1, repos: 1, notReady: 2 }, now);
  assert.equal(short.cells.length, 52 * 7);
  assert.ok(short.cells.slice(0, 49 * 7).every((one) => one.level === 0));
  assert.equal(short.sub, "1 commit in your 1 most recently pushed repo, not every commit \u00b7 2 still being counted by GitHub");
});

test("a year GitHub hasn't counted yet keeps the grid empty and says so", () => {
  const view = githubView(page({ year: null }), { now });
  assert.equal(view.year.ready, false);
  assert.match(view.year.empty, /^GitHub is still counting your year/);
  assert.ok(view.year.cells.every((one) => one.level === 0 && !one.today));
  assert.equal(view.stats[0].value, "Still counting");
  assert.equal(view.stats[4].value, "Still counting");
});

test("a failed read keeps the last good page and says why with the time it was read", () => {
  const view = githubView(page({ source: { state: "failed", why: "GitHub refused the token" } }), { now });
  assert.equal(view.problem, "GitHub couldn't be read: GitHub refused the token. Last read at 11:30");
  assert.equal(githubView(page({ source: { state: "failed", why: null }, at: null, repos: [], year: null }), { now }).problem, "GitHub couldn't be read");
  assert.equal(githubView(page(), { now }).problem, "");
  assert.match(githubView(page(), { now }).note, /every 30 minutes with a read-only token, last at 11:30\. The year counts commits in the most recently pushed repos only\.$/);
});

test("the page is wired into the wall: details read, on the map of maps by the code page, its own stage word, out of the pointer's reach, gh- classes only", () => {
  assert.ok(detailPages.includes("github"));
  const serverIds = pageGroups.find((group) => group.name === "The server")?.ids ?? [];
  assert.equal(serverIds.indexOf("github"), serverIds.indexOf("code") + 1, "right after the code page");
  const js = readFileSync(`${hubFolder}/wall.js`, "utf8");
  const css = readFileSync(`${hubFolder}/wall.css`, "utf8");
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  assert.match(js, /"gh-shown", "networked", "watching-media", "weathered"\];/);
  assert.match(js, /stage\.classList\.toggle\("gh-shown", shown\)/);
  const section = html.slice(html.indexOf('<section id="github"'), html.indexOf('<section id="pages"'));
  assert.ok(section.includes('id="gh-cells"'));
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^gh-/, one);
  const shown = js.slice(js.indexOf("function showGithub"), js.indexOf("function posterTile"));
  const classes = [...shown.matchAll(/(?:made\("[a-z]+", |line\()[`"]([^`"$]*)/g)].flatMap((one) => one[1].split(" ").filter((word) => word !== ""));
  assert.ok(classes.length > 20);
  for (const one of classes) assert.match(one, /^gh-/, one);
  assert.doesNotMatch(shown, /innerHTML|srcdoc|https?:/);
  const ghCss = css.slice(css.indexOf(".gh-page {"));
  const before = css.slice(0, css.indexOf(".gh-page {"));
  assert.doesNotMatch(before, /\.gh-|gh-shown|@keyframes gh-/, "nothing else in wall.css uses the gh- prefix");
  assert.equal((css.match(/\.gh-shown\b/g) ?? []).length, (css.match(/\.stage\.gh-shown\b/g) ?? []).length, "the stage word is used only on the stage");
  for (const block of ghCss.split("}").filter((one) => /animation:\s*gh-/.test(one) && !one.includes("prefers-reduced-motion"))) assert.match(block, /animation-play-state: paused/, block);
  assert.match(ghCss, /\.stage\.gh-shown \.gh-orbit,\n\.stage\.gh-shown \.gh-world,\n\.stage\.gh-shown \.gh-repo-words,\n\.stage\.gh-shown \.gh-cell\.gh-today \{\n  animation-play-state: running;/);
  assert.match(ghCss, /@media \(prefers-reduced-motion: reduce\)/);
});

test("wall.html's sections, divs and paragraphs all close, so no page is swallowed by another's hidden section", () => {
  const html = readFileSync(`${hubFolder}/wall.html`, "utf8");
  for (const tag of ["section", "div", "p", "ul", "ol", "figure"]) {
    const opened = html.match(new RegExp(`<${tag}[\\s>]`, "g"))?.length ?? 0;
    const closed = html.match(new RegExp(`</${tag}>`, "g"))?.length ?? 0;
    assert.equal(opened, closed, tag);
  }
  const depth = [];
  for (const match of html.matchAll(/<(\/?)section\b[^>]*?(?:id="([^"]+)")?[^>]*>/g)) {
    if (match[1] === "") depth.push(match[2] ?? "");
    else depth.pop();
    if (match[2] === "github" || match[2] === "weather" || match[2] === "pages") assert.equal(depth.length, 1, `${match[2]} sits at the top of the stage, inside no other section`);
  }
});

test("the API's real GitHub page, pasted from githubPage(), is taken whole, in guest mode too", () => {
  for (const real of [fromTheApi, fromTheApiGuest]) {
    const read = readGithubPage(real);
    assert.ok(read !== null);
    assert.equal(read.dropped, 0);
    assert.deepEqual(read.page, real);
  }
  assert.deepEqual(Object.keys(fromTheApi), ["kind", "source", "at", "guest", "login", "repoCount", "more", "privateCount", "repos", "languages", "openPulls", "botPulls", "failing", "latest", "year"]);
  assert.deepEqual(Object.keys(fromTheApi.repos[0]), ["name", "private", "fork", "archived", "language", "pushedAt", "stars", "openIssues", "description", "languages", "pulls", "run", "detailed"]);
  assert.deepEqual(fromTheApiGuest.repos.filter((one) => one.private).map((one) => [one.name, one.description, one.run?.name ?? null]), [[null, null, null], [null, null, null]]);
  const view = githubView(fromTheApiGuest, { now, guest: true });
  assert.deepEqual(view.stats.slice(1, 4).map((one) => one.value), ["3, 2 from bots", "Passing", "1"]);
  assert.ok(!JSON.stringify(view).includes("alpha") && !JSON.stringify(view).includes("gamma"));
});

test("the counts the API caps at are taken, and one past them is refused", () => {
  const year = /** @type {import("./wall-github.js").Year} */ (fromTheApi.year);
  const full = { ...year, weeks: year.weeks.map((week) => ({ ...week, total: 1e6, days: [1e6, 0, 0, 0, 0, 0, 0] })), total: 1e8 };
  assert.equal(isYear(full), true);
  assert.equal(isYear({ ...full, total: 1e8 + 1 }), false);
  assert.equal(isWeek({ ...full.weeks[0], total: 1e6 + 1 }), false);
  assert.equal(isWeek({ ...full.weeks[0], days: [1e6 + 1, 0, 0, 0, 0, 0, 0] }), false);
  assert.equal(isGithubRepo({ ...fromTheApi.repos[1], stars: 1e9, openIssues: 1e9 }), true);
  assert.equal(isGithubRepo({ ...fromTheApi.repos[1], stars: 1e9 + 1 }), false);
});

test("open pull requests say + when a repo has more than the 20 the hub was given", () => {
  const capped = Array.from({ length: 20 }, (_, i) => ({ number: i + 1, title: "Bump a package", draft: false, byBot: true }));
  const busy = repo(0, { pulls: { count: 20, more: true, items: capped } });
  assert.equal(githubView(page({ repos: [busy], openPulls: 20, botPulls: 20 }), { now }).stats[1].value, "20+, 20 from bots");
  assert.equal(githubView(page({ repos: [{ ...busy, pulls: { count: 20, more: true, items: capped.map((one) => ({ ...one, byBot: false })) } }], openPulls: 20, botPulls: 0 }), { now }).stats[1].value, "20+");
  assert.equal(githubView(page({ repos: [{ ...busy, pulls: { count: 20, more: false, items: capped } }], openPulls: 20, botPulls: 20 }), { now }).stats[1].value, "20 from bots");
});

test("no day is marked as today while the year stops before it", () => {
  const year = page().year;
  assert.equal(yearView(year, Date.parse("2026-11-29T12:00:00Z")).cells.some((one) => one.today), false, "Saturday isn't today on Sunday");
  assert.equal(yearView(year, now - 86_400_000).cells.findIndex((one) => one.today), 51 * 7 + 5);
});
