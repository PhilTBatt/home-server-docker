import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createUpdates, defaultUpdatesPath, keptMs, mostFileBytes, readCount, staleAfterMs, updatesWhys, type UpdatesFacts } from "./read.js";

const dirs: string[] = [];
const at = Date.parse("2026-11-28T12:00:00.000Z");

async function folder(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "updates-"));
  dirs.push(dir);
  return dir;
}

async function countFile(text: string): Promise<string> {
  const path = join(await folder(), "updates.json");
  await writeFile(path, text);
  return path;
}

function written(fields: Record<string, unknown>): string {
  return JSON.stringify({ checkedAt: "2026-11-28T11:30:05Z", total: 12, security: 3, reboot: false, ...fields }) + "\n";
}

after(async () => {
  for (const dir of dirs) await rm(dir, { recursive: true, force: true });
});

test("the count is read from /var/lib/home-hub, which the API already mounts read-only", () => {
  assert.equal(defaultUpdatesPath, "/var/lib/home-hub/updates.json");
});

test("a good file gives the counts, the restart flag and when it was counted", async () => {
  const updates = createUpdates({ path: await countFile(written({})), now: () => at });
  assert.deepEqual(await updates.read(), { source: { state: "ok", why: null }, checkedAt: "2026-11-28T11:30:05.000Z", total: 12, security: 3, reboot: false, stale: false });
});

test("nothing waiting and a restart needed read as they are", () => {
  assert.deepEqual(readCount(written({ total: 0, security: 0, reboot: true }), at), { source: { state: "ok", why: null }, checkedAt: "2026-11-28T11:30:05.000Z", total: 0, security: 0, reboot: true, stale: false });
});

test("a count older than 3 hours is still shown, marked stale", () => {
  assert.equal(readCount(written({ checkedAt: new Date(at - staleAfterMs).toISOString() }), at).stale, false);
  const old = readCount(written({ checkedAt: new Date(at - staleAfterMs - 1000).toISOString() }), at);
  assert.deepEqual([old.source.state, old.stale, old.total], ["ok", true, 12]);
});

test("no file yet says to look at the timer", async () => {
  const updates = createUpdates({ path: join(await folder(), "updates.json"), now: () => at });
  assert.deepEqual(await updates.read(), { source: { state: "failed", why: "The server hasn't counted its updates yet: see home-hub-updates.timer" }, checkedAt: null, total: null, security: null, reboot: null, stale: false });
});

test("a missing folder reads the same as a missing file", async () => {
  const updates = createUpdates({ path: join(tmpdir(), "no-such-updates-folder-here", "updates.json"), now: () => at });
  assert.equal((await updates.read()).source.why, updatesWhys.notYet);
});

test("a file over 4 KB is refused without being parsed", async () => {
  assert.equal(mostFileBytes, 4096);
  const padded = written({}).trimEnd() + " ".repeat(mostFileBytes);
  const read = await createUpdates({ path: await countFile(padded), now: () => at }).read();
  assert.deepEqual([read.source, read.total], [{ state: "failed", why: updatesWhys.tooBig }, null]);
  const exact = written({}).padEnd(mostFileBytes, " ");
  assert.equal((await createUpdates({ path: await countFile(exact), now: () => at }).read()).source.state, "ok");
});

test("a folder or a pipe in its place is refused, never waited on", async () => {
  const dir = await folder();
  await mkdir(join(dir, "updates.json"));
  assert.equal((await createUpdates({ path: join(dir, "updates.json"), now: () => at }).read()).source.why, updatesWhys.notFile);
  const pipe = join(await folder(), "updates.json");
  execFileSync("mkfifo", [pipe]);
  assert.equal((await createUpdates({ path: pipe, now: () => at }).read()).source.why, updatesWhys.notFile);
});

test("a link is refused rather than followed, as the script never writes one", async () => {
  const target = await countFile(written({}));
  const link = join(await folder(), "updates.json");
  await symlink(target, link);
  const read = await createUpdates({ path: link, now: () => at }).read();
  assert.equal(read.source.state, "failed");
  assert.equal(read.total, null);
});

test("text that isn't JSON fails with a fixed why", () => {
  for (const text of ["", "{", "checkedAt=now", "{\"total\":1,}"]) assert.deepEqual(readCount(text, at).source, { state: "failed", why: updatesWhys.notJson });
});

test("anything out of shape or range fails as odd, never with the file's words", () => {
  const bad: Record<string, unknown>[] = [
    { total: -1 },
    { total: 100_001 },
    { total: 1.5 },
    { total: "12" },
    { total: null },
    { security: -1 },
    { security: 13 },
    { security: 2.5 },
    { reboot: "no" },
    { reboot: 0 },
    { checkedAt: "yesterday" },
    { checkedAt: "2026-11-28 11:30:05" },
    { checkedAt: "2026-13-45T99:99:99Z" },
    { checkedAt: 1764329405 },
  ];
  for (const fields of bad) assert.deepEqual(readCount(written(fields), at).source, { state: "failed", why: updatesWhys.odd }, JSON.stringify(fields));
  for (const text of ["[]", "null", "12", "\"ok\"", "{}"]) assert.deepEqual(readCount(text, at).source, { state: "failed", why: updatesWhys.odd }, text);
});

test("the top of the range and extra fields are fine", () => {
  const read = readCount(written({ total: 100_000, security: 100_000, extra: "ignored" }), at);
  assert.deepEqual([read.source.state, read.total, read.security, Object.keys(read)], ["ok", 100_000, 100_000, ["source", "checkedAt", "total", "security", "reboot", "stale"]]);
});

test("a time well ahead of the hub's clock fails, a little ahead is fine", () => {
  assert.equal(readCount(written({ checkedAt: new Date(at + 4 * 60_000).toISOString() }), at).source.state, "ok");
  assert.deepEqual(readCount(written({ checkedAt: new Date(at + 6 * 60_000).toISOString() }), at).source, { state: "failed", why: updatesWhys.ahead });
});

test("every why is fixed wording of at most 80 plain characters", () => {
  for (const why of Object.values(updatesWhys)) {
    assert.ok(why.length <= 80, why);
    assert.match(why, /^[\x20-\x7e]+$/);
  }
});

test("reads are kept 30 seconds and callers share one read", async () => {
  const path = await countFile(written({}));
  let clock = at;
  const logs: UpdatesFacts[] = [];
  const updates = createUpdates({ path, now: () => clock, log: (facts) => logs.push(facts) });
  const [one, two] = await Promise.all([updates.read(), updates.read()]);
  assert.equal(one, two);
  await writeFile(path, written({ total: 20 }));
  clock += keptMs - 1;
  assert.equal((await updates.read()).total, 12);
  clock += 1;
  assert.equal((await updates.read()).total, 20);
  assert.equal(logs.length, 2);
  clock -= 10_000;
  assert.equal((await updates.read()).total, 20);
  assert.equal(logs.length, 3);
});

test("each real read logs counts, milliseconds and the state only", async () => {
  const logs: UpdatesFacts[] = [];
  await createUpdates({ path: await countFile(written({ reboot: true })), now: () => at, log: (facts) => logs.push(facts) }).read();
  await createUpdates({ path: await countFile("{"), now: () => at, log: (facts) => logs.push(facts) }).read();
  assert.deepEqual(logs, [
    { total: 12, security: 3, reboot: 1, stale: 0, ms: 0, state: "ok" },
    { ms: 0, state: "failed" },
  ]);
});

test("a log that throws doesn't break the read", async () => {
  const updates = createUpdates({ path: await countFile(written({})), now: () => at, log: () => { throw new Error("log down"); } });
  assert.equal((await updates.read()).total, 12);
});
