import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildApp } from "../../app.js";
import { readConfig, switchKeys, type Config } from "../../config.js";
import type { CatchUp, RepoReport } from "../catchup/catchup.js";
import { cardOf, createTeach, lastPatchOf, mostRecordChars, patchNumberOf, readPatchRecord, recordsIn, recordText, withTeachCard, type TeachCard } from "./teach.js";
import { teachOff } from "./routes.js";

const repo = "alpha/home-hub";
const now = new Date("2026-11-29T20:00:00.000Z");
const hours = (count: number) => new Date(now.getTime() - count * 3_600_000).toISOString();

function report(commits: { sha: string; at: string; message: string }[], name = repo): RepoReport {
  return { repo: name, count: commits.length, more: false, latestAt: commits[0]?.at ?? null, days: [{ day: "2026-11-29", commits }] };
}

const commits = [
  { sha: "ccccccc", at: hours(1), message: "Merge branch 'done79' into x69" },
  { sha: "bbbbbbb", at: hours(2), message: "79 fixes: the card waits for the picture" },
  { sha: "aaaaaaa", at: hours(3), message: "79 teach me the last patch: one idea and three questions (record 0123)" },
  { sha: "9999999", at: hours(30), message: "78: Jarvis times each answer (records 0121 and 0122)" },
];

async function recordsDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "hub-teach-"));
  await writeFile(join(dir, "0123-teach-me-the-last-patch.md"), "# 0123. Teach me the last patch\n\n- Date: 2026-11-29\n- Status: proposed\n\n## Context\nWhy\u200b it\u0007 exists.\r\n");
  await writeFile(join(dir, "0122-other.md"), "# 0122. Other\n");
  await writeFile(join(dir, "README.md"), "not a record");
  return dir;
}

test("a patch number is the number a commit message starts with, fixes too, and never a merge or a bare word", () => {
  assert.equal(patchNumberOf("79 teach me"), "79");
  assert.equal(patchNumberOf("79: teach me"), "79");
  assert.equal(patchNumberOf("079 fixes: card"), "79");
  assert.equal(patchNumberOf("79"), "79");
  assert.equal(patchNumberOf("Merge branch 'done79'"), null);
  assert.equal(patchNumberOf("79th time lucky"), null);
  assert.equal(patchNumberOf("12345 too long"), null);
  assert.equal(patchNumberOf("fix 79"), null);
});

test("records are the four-digit numbers after record or records, in the order they're cited", () => {
  assert.deepEqual(recordsIn("69: spend (record 0114)"), ["0114"]);
  assert.deepEqual(recordsIn("events (records 0093 and 0108)"), ["0093", "0108"]);
  assert.deepEqual(recordsIn("records 0001, 0002 and 0003"), ["0001", "0002", "0003"]);
  assert.deepEqual(recordsIn("nothing 0114 here"), []);
});

test("the last patch is the newest numbered commit's, with every commit of that number, oldest last, and the records they cite", () => {
  assert.deepEqual(lastPatchOf(report(commits)), {
    number: "79",
    repo,
    at: hours(2),
    commits: [commits[1], commits[2]],
    records: ["0123"],
  });
  assert.equal(lastPatchOf(report([commits[0]])), null, "a merge alone is no patch");
  assert.equal(lastPatchOf({ repo, failed: "GitHub said no" }), null);
});

test("a long first line's record comes from the commit's records, read before GitHub's message was cut", () => {
  const cut = { sha: "ddddddd", at: hours(1), message: `80 ${"a diary for the brain ".repeat(6)}`.slice(0, 120), records: ["0124"] };
  assert.deepEqual(lastPatchOf(report([cut, ...commits]))?.records, ["0124"]);
  assert.equal(lastPatchOf(report([cut, ...commits]))?.number, "80");
});

test("a commit that only starts with a number, like 3 typos fixed, isn't a patch, but a later fix of a real patch still joins it", () => {
  const typos = { sha: "eeeeeee", at: hours(0.5), message: "3 typos fixed" };
  assert.equal(lastPatchOf(report([typos, ...commits]))?.number, "79");
  assert.equal(lastPatchOf(report([typos])), null);
  const review = { sha: "fffffff", at: hours(0.5), message: "79 review fixes" };
  assert.deepEqual(lastPatchOf(report([review, ...commits]))?.commits.map((commit) => commit.sha), ["fffffff", "bbbbbbb", "aaaaaaa"]);
});

test("the picture never waits for the card: it carries the last card while a fresh one is read in the background", async () => {
  const card: TeachCard = { patch: "79", at: new Date(Date.now() - 3_600_000).toISOString(), what: "words" };
  let answer: (value: TeachCard | null) => void = () => undefined;
  let fail: (error: Error) => void = () => undefined;
  let asked = 0;
  const teach = { latest: async () => ({ patch: null, why: null, checkedAt: "" }), card: () => (asked++, new Promise<TeachCard | null>((resolve, reject) => ((answer = resolve), (fail = reject)))) };
  const picture = withTeachCard(async () => ({ mode: null, x: 1 }), teach);
  const started = Date.now();
  assert.deepEqual(await picture(), { mode: null, x: 1 });
  assert.deepEqual(await picture(), { mode: null, x: 1 });
  assert.equal(asked, 1, "one read at a time");
  assert.ok(Date.now() - started < 1_000);
  answer(card);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await picture(), { mode: null, x: 1, teach: card });
  assert.equal(asked, 2);
  fail(new Error("slow"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await picture(), { mode: null, x: 1, teach: card }, "a failed read keeps the last card");
  answer(null);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(await picture(), { mode: null, x: 1 });
});

test("a record is read by its number from the records folder, its text kept to plain lines and capped", async () => {
  const dir = await recordsDir();
  const record = await readPatchRecord("0123", dir);
  assert.deepEqual(record, { number: "0123", title: "Teach me the last patch", date: "2026-11-29", text: "# 0123. Teach me the last patch\n\n- Date: 2026-11-29\n- Status: proposed\n\n## Context\nWhy  it  exists." });
  assert.equal(await readPatchRecord("0999", dir), null);
  assert.equal(await readPatchRecord("0123", join(dir, "missing")), null);
  assert.equal(recordText("x".repeat(mostRecordChars + 50)).length, mostRecordChars);
});

test("the wall's card is the patch's number, when and its first commit's words without the number, only for a day after it and never in guest mode", () => {
  const patch = lastPatchOf(report(commits));
  const card = cardOf(patch, now, null);
  assert.deepEqual(card, { patch: "79", at: hours(2), what: "teach me the last patch: one idea and three questions (reco\u2026" });
  assert.equal(card?.what.length, 60);
  assert.equal(cardOf(patch, now, "guest"), null);
  assert.equal(cardOf(patch, new Date(now.getTime() + 21 * 3_600_000), "normal")?.patch, "79");
  assert.equal(cardOf(patch, new Date(now.getTime() + 21 * 3_600_000), "bedtime")?.patch, "79");
  assert.equal(cardOf(patch, new Date(now.getTime() + 22.1 * 3_600_000 + 3_600_000), null), null, "gone a day after");
  assert.equal(cardOf(null, now, null), null);
  assert.deepEqual(cardOf({ number: "5", at: hours(1), commits: [{ sha: "a", at: hours(1), message: "5: \u202eodd\u0000 words" }] }, now, null)?.what, "odd words");
});

test("createTeach reads catch-up's 28 days of commits for its repo, says why when there's no patch, and gives the card from the same read", async () => {
  const dir = await recordsDir();
  const asked: number[] = [];
  const teach = createTeach({ repo, dir, commits: async (days) => (asked.push(days), [report([], "beta/other"), report(commits)]) });
  const view = await teach.latest(now);
  assert.equal(view.why, null);
  assert.equal(view.checkedAt, now.toISOString());
  assert.equal(view.patch?.number, "79");
  assert.equal(view.patch?.record?.title, "Teach me the last patch");
  assert.equal((await teach.card(now))?.patch, "79");
  assert.deepEqual(asked, [28, 28]);
  const empty = createTeach({ repo, dir, commits: async () => [report([commits[0]])] });
  assert.deepEqual(await empty.latest(now), { patch: null, why: "no commit starting with a patch number in the last 28 days", checkedAt: now.toISOString() });
  const failed = createTeach({ repo, dir, commits: async () => [{ repo, failed: "GitHub said the repo wasn't found" }] });
  assert.equal((await failed.latest(now)).why, "GitHub said the repo wasn't found");
  assert.equal(await failed.card(now), null);
  const elsewhere = createTeach({ repo, dir, commits: async () => [report(commits, "beta/other")] });
  assert.equal((await elsewhere.latest(now)).why, "TEACH_REPO isn't one of catch-up's repos");
  const slow = createTeach({ repo, dir, waitMs: 20, commits: () => new Promise(() => {}) });
  assert.equal((await slow.latest(now)).why, "GitHub didn't answer within 0.02 seconds");
  assert.equal(await slow.card(now), null);
  const noRecord = createTeach({ repo, dir, commits: async () => [report([commits[3]])] });
  assert.equal((await noRecord.latest(now)).patch?.record, null, "a cited record that isn't in the folder is null");
});

test("withTeachCard adds the card to the picture only when there is one and the mode isn't guest, and leaves the picture alone without teach", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now });
  const card: TeachCard = { patch: "79", at: hours(2), what: "words" };
  const teach = { latest: async () => ({ patch: null, why: null, checkedAt: "" }), card: async () => card };
  assert.deepEqual(await withTeachCard(async () => ({ mode: null, x: 1 }), teach)(), { mode: null, x: 1, teach: card });
  assert.deepEqual(await withTeachCard(async () => ({ mode: "guest" as const, x: 1 }), teach)(), { mode: "guest", x: 1 });
  assert.deepEqual(await withTeachCard(async () => ({ mode: null, x: 1 }), { ...teach, card: async () => null })(), { mode: null, x: 1 });
  assert.deepEqual(await withTeachCard(async () => ({ mode: null, x: 1 }), { ...teach, card: async () => Promise.reject(new Error("no")) })(), { mode: null, x: 1 });
  const stale = { ...card, at: hours(25) };
  assert.deepEqual(await withTeachCard(async () => ({ mode: null, x: 1 }), { ...teach, card: async () => stale })(), { mode: null, x: 1 });
  const make = async () => ({ mode: null });
  assert.equal(withTeachCard(make, undefined), make);
});

const offEnv: Record<string, string> = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", LOGIN_GUARD: "off", ...Object.fromEntries(Object.values(switchKeys).map((name) => [name, "off"])) };

test("TEACH is left out unless on, needs CATCH_UP=on and TEACH_REPO, which must be one of CATCH_UP_REPOS, and isn't read while off", () => {
  assert.equal(readConfig(offEnv).teach, undefined);
  assert.equal(readConfig({ ...offEnv, TEACH: "off", TEACH_REPO: "not a repo" }).teach, undefined);
  const on = { ...offEnv, CATCH_UP: "on", CATCH_UP_REPOS: `beta/other,${repo}`, TEACH: "on", TEACH_REPO: repo };
  assert.deepEqual(readConfig(on).teach, { repo });
  assert.throws(() => readConfig({ ...on, TEACH: "yes" }), { message: "Settings in api/.env with a value that isn't allowed: TEACH (off or on)" });
  assert.throws(() => readConfig({ ...on, TEACH_REPO: "" }), { message: "Missing settings in api/.env: TEACH_REPO" });
  assert.throws(() => readConfig({ ...on, TEACH_REPO: "gamma/three" }), { message: "Settings in api/.env with a value that isn't allowed: TEACH_REPO (the Home Hub repo as owner/repo, written exactly as it is in CATCH_UP_REPOS)" });
  assert.throws(() => readConfig({ ...on, CATCH_UP: "off" }), { message: /TEACH \(on needs CATCH_UP=on too/ });
});

function teachConfig(teach: boolean): Config {
  const env = { ...offEnv, CATCH_UP: "on", CATCH_UP_REPOS: repo, WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", ...(teach ? { TEACH: "on", TEACH_REPO: repo } : {}) };
  return readConfig(env);
}

function fakeCatchUp(): CatchUp {
  return { read: async () => Promise.reject(new Error("not used")), commits: async () => {
    const at = new Date(Date.now() - 3_600_000).toISOString();
    return [report(commits.map((commit) => ({ ...commit, at })))];
  } };
}

const hubToken = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
const wallToken = { authorization: "Bearer test-wall-token-0123456789abcdef0123" };

test("GET /teach/latest needs the hub's token, never the wall's, is a 404 saying how to switch it on while TEACH is off, and the picture has no card then", async () => {
  const off = await buildApp({ logger: false, config: teachConfig(false), catchUp: fakeCatchUp() });
  assert.deepEqual([(await off.inject({ method: "GET", url: "/teach/latest", headers: hubToken })).statusCode, (await off.inject({ method: "GET", url: "/teach/latest", headers: hubToken })).json()], [404, teachOff]);
  assert.equal("teach" in (await off.inject({ method: "GET", url: "/wall", headers: wallToken })).json(), false);
  const on = await buildApp({ logger: false, config: teachConfig(true), catchUp: fakeCatchUp() });
  assert.equal((await on.inject({ method: "GET", url: "/teach/latest" })).statusCode, 401);
  assert.equal((await on.inject({ method: "GET", url: "/teach/latest", headers: wallToken })).statusCode, 401, "the wall's token can't read it");
  const reply = await on.inject({ method: "GET", url: "/teach/latest", headers: hubToken });
  assert.equal(reply.statusCode, 200);
  assert.equal(reply.headers["cache-control"], "no-store");
  assert.deepEqual(Object.keys(reply.json()), ["patch", "why", "checkedAt"]);
  assert.deepEqual(Object.keys(reply.json().patch), ["number", "repo", "at", "commits", "records", "record"]);
  assert.equal(reply.json().patch.number, "79");
});

test("with TEACH on, the wall's picture carries the card's three keys and types, which hub/wall-teach.test.js pastes as its fixture", async () => {
  const on = await buildApp({ logger: false, config: teachConfig(true), catchUp: fakeCatchUp() });
  const picture = (await on.inject({ method: "GET", url: "/wall", headers: wallToken })).json();
  assert.deepEqual(Object.keys(picture.teach), ["patch", "at", "what"]);
  assert.equal(typeof picture.teach.patch, "string");
  assert.ok(/^\d{1,4}$/.test(picture.teach.patch));
  assert.ok(Number.isFinite(Date.parse(picture.teach.at)));
  assert.equal(typeof picture.teach.what, "string");
  assert.ok(picture.teach.what.length <= 60);
  assert.equal(picture.teach.what, "teach me the last patch: one idea and three questions (reco\u2026");
});
