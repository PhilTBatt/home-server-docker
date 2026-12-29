import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createDrill, defaultDrillPath, drillProblems, drillWhys, keptMs, mostFileBytes, readResult, staleAfterMs, stepWords, type DrillFacts } from "./read.js";
import { drillSteps } from "./types.js";

const dirs: string[] = [];
const at = Date.parse("2026-12-01T06:00:00.000Z");

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "drill-"));
  dirs.push(dir);
  return dir;
}

async function resultFile(text: string): Promise<string> {
  const path = join(await folder(), "backup-drill.json");
  await writeFile(path, text);
  return path;
}

function written(fields: Record<string, unknown>): string {
  return JSON.stringify({ checkedAt: "2026-12-01T05:00:12Z", result: "pass", bytes: 4096, step: null, ...fields }) + "\n";
}

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

test("the result is read from /var/lib/home-hub, which the API already mounts read-only", () => {
  assert.equal(defaultDrillPath, "/var/lib/home-hub/backup-drill.json");
});

test("a pass gives the bytes compared and when, with no step", async () => {
  const drill = createDrill({ path: await resultFile(written({})), now: () => at });
  assert.deepEqual(await drill.read(), { source: { state: "ok", why: null }, checkedAt: "2026-12-01T05:00:12.000Z", result: "pass", bytes: 4096, step: null, stale: false });
});

test("a fail gives the step it failed at, with or without bytes", () => {
  assert.deepEqual(readResult(written({ result: "fail", bytes: 12, step: "compare" }), at), { source: { state: "ok", why: null }, checkedAt: "2026-12-01T05:00:12.000Z", result: "fail", bytes: 12, step: "compare", stale: false });
  assert.deepEqual(readResult(written({ result: "fail", bytes: null, step: "restore" }), at).step, "restore");
  for (const step of drillSteps) assert.equal(readResult(written({ result: "fail", bytes: null, step }), at).step, step);
});

test("a result older than 35 days is still shown, marked stale", () => {
  assert.equal(readResult(written({ checkedAt: new Date(at - staleAfterMs).toISOString() }), at).stale, false);
  const old = readResult(written({ checkedAt: new Date(at - staleAfterMs - 1000).toISOString() }), at);
  assert.deepEqual([old.source.state, old.stale, old.result], ["ok", true, "pass"]);
});

test("no file yet says to look at the timer", async () => {
  const drill = createDrill({ path: join(await folder(), "backup-drill.json"), now: () => at });
  assert.deepEqual(await drill.read(), { source: { state: "failed", why: "The restore drill hasn't run yet: see home-hub-backup-drill.timer" }, checkedAt: null, result: null, bytes: null, step: null, stale: false });
});

test("a file over 4 KB is refused without being parsed", async () => {
  const padded = written({}).trimEnd() + " ".repeat(mostFileBytes);
  assert.equal((await createDrill({ path: await resultFile(padded), now: () => at }).read()).source.why, drillWhys.tooBig);
  assert.equal((await createDrill({ path: await resultFile(written({}).padEnd(mostFileBytes, " ")), now: () => at }).read()).source.state, "ok");
});

test("a folder, a pipe or a link in its place is refused, never waited on or followed", async () => {
  const dir = await folder();
  await mkdir(join(dir, "backup-drill.json"));
  assert.equal((await createDrill({ path: join(dir, "backup-drill.json"), now: () => at }).read()).source.why, drillWhys.notFile);
  const pipe = join(await folder(), "backup-drill.json");
  execFileSync("mkfifo", [pipe]);
  assert.equal((await createDrill({ path: pipe, now: () => at }).read()).source.why, drillWhys.notFile);
  const link = join(await folder(), "backup-drill.json");
  await symlink(await resultFile(written({})), link);
  const read = await createDrill({ path: link, now: () => at }).read();
  assert.deepEqual([read.source.state, read.result], ["failed", null]);
});

test("text that isn't JSON fails with a fixed why", () => {
  for (const text of ["", "{", "result=pass"]) assert.deepEqual(readResult(text, at).source, { state: "failed", why: drillWhys.notJson });
});

test("anything out of shape fails as odd, never with the file's words", () => {
  const bad: Record<string, unknown>[] = [
    { result: "ok" },
    { result: "PASS" },
    { result: null },
    { bytes: 0 },
    { bytes: -1 },
    { bytes: 1.5 },
    { bytes: "12" },
    { bytes: null },
    { bytes: 1024 ** 4 + 1 },
    { step: "compare" },
    { result: "fail", step: null },
    { result: "fail", step: "/home/hub/docker/api/.env" },
    { result: "fail", step: "Compare" },
    { result: "fail", bytes: -1, step: "compare" },
    { checkedAt: "yesterday" },
    { checkedAt: "2026-12-01 05:00:12" },
    { checkedAt: "2026-13-45T99:99:99Z" },
    { checkedAt: 1764565212 },
  ];
  for (const fields of bad) assert.deepEqual(readResult(written(fields), at).source, { state: "failed", why: drillWhys.odd }, JSON.stringify(fields));
  for (const text of ["[]", "null", "12", "\"pass\"", "{}"]) assert.deepEqual(readResult(text, at).source, { state: "failed", why: drillWhys.odd }, text);
});

test("extra fields are ignored and never passed on", () => {
  const read = readResult(written({ path: "/home/hub/docker/api/.env" }), at);
  assert.deepEqual(Object.keys(read), ["source", "checkedAt", "result", "bytes", "step", "stale"]);
  assert.ok(!JSON.stringify(read).includes(".env"));
});

test("a time well ahead of the hub's clock fails, a little ahead is fine", () => {
  assert.equal(readResult(written({ checkedAt: new Date(at + 4 * 60_000).toISOString() }), at).source.state, "ok");
  assert.deepEqual(readResult(written({ checkedAt: new Date(at + 6 * 60_000).toISOString() }), at).source, { state: "failed", why: drillWhys.ahead });
});

test("every why and step's words are fixed wording of at most 80 plain characters", () => {
  for (const words of [...Object.values(drillWhys), ...Object.values(stepWords)]) {
    assert.ok(words.length <= 80, words);
    assert.match(words, /^[\x20-\x7e]+$/);
  }
  assert.deepEqual(Object.keys(stepWords), [...drillSteps]);
});

test("a failed drill, one that's late and one nobody can read are each a problem in their own words", () => {
  assert.deepEqual(drillProblems(readResult(written({ result: "fail", bytes: 12, step: "compare" }), at)), [{ code: "backup-drill-failed", message: "The last backup restore drill failed: the restored copy didn't match the original." }]);
  assert.deepEqual(drillProblems(readResult(written({}), at)), []);
  assert.deepEqual(drillProblems(readResult(written({ checkedAt: new Date(at - staleAfterMs - 1000).toISOString() }), at)).map((one) => one.code), ["backup-drill-stale"]);
  assert.deepEqual(drillProblems({ source: { state: "failed", why: drillWhys.odd }, checkedAt: null, result: null, bytes: null, step: null, stale: false }), [{ code: "backup-drill-unread", message: `${drillWhys.odd}, so nothing says whether a backup can be put back.` }]);
  assert.deepEqual(drillProblems({ source: { state: "failed", why: drillWhys.notYet }, checkedAt: null, result: null, bytes: null, step: null, stale: false }), []);
  assert.deepEqual(drillProblems(null), []);
});

test("problems() answers at once from the last read and starts a new one when it's due", async () => {
  const path = await resultFile(written({ result: "fail", bytes: null, step: "restore" }));
  let clock = at;
  const logs: DrillFacts[] = [];
  const drill = createDrill({ path, now: () => clock, log: (facts) => logs.push(facts) });
  assert.deepEqual(drill.problems(), []);
  await drill.read();
  assert.deepEqual(drill.problems().map((problem) => problem.code), ["backup-drill-failed"]);
  assert.equal(logs.length, 1);
  await writeFile(path, written({}));
  clock += keptMs;
  assert.equal(drill.problems().length, 1);
  await drill.read();
  assert.deepEqual(drill.problems(), []);
  assert.equal(logs.length, 2);
});

test("reads are kept a minute and callers share one read", async () => {
  const path = await resultFile(written({}));
  let clock = at;
  const logs: DrillFacts[] = [];
  const drill = createDrill({ path, now: () => clock, log: (facts) => logs.push(facts) });
  const [one, two] = await Promise.all([drill.read(), drill.read()]);
  assert.equal(one, two);
  await writeFile(path, written({ bytes: 8 }));
  clock += keptMs - 1;
  assert.equal((await drill.read()).bytes, 4096);
  clock += 1;
  assert.equal((await drill.read()).bytes, 8);
  assert.equal(logs.length, 2);
});

test("each real read logs numbers and the state only", async () => {
  const logs: DrillFacts[] = [];
  await createDrill({ path: await resultFile(written({})), now: () => at, log: (facts) => logs.push(facts) }).read();
  await createDrill({ path: await resultFile(written({ result: "fail", bytes: null, step: "pick" })), now: () => at, log: (facts) => logs.push(facts) }).read();
  await createDrill({ path: await resultFile("{"), now: () => at, log: (facts) => logs.push(facts) }).read();
  assert.deepEqual(logs, [
    { pass: 1, bytes: 4096, stale: 0, ms: 0, state: "ok" },
    { pass: 0, bytes: 0, stale: 0, ms: 0, state: "ok" },
    { ms: 0, state: "failed" },
  ]);
});

test("a log that throws doesn't break the read", async () => {
  const drill = createDrill({ path: await resultFile(written({})), now: () => at, log: () => { throw new Error("log down"); } });
  assert.equal((await drill.read()).bytes, 4096);
});
