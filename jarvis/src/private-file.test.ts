import assert from "node:assert/strict";
import { access, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { appendPrivate, inTurn, lookUpLogCap, newestWithin } from "./private-file.js";
import { forgetLog } from "./privacy.js";

const modeOf = async (path: string) => (await stat(path)).mode & 0o777;

test("appendPrivate makes the file owner-only, and its folder too when it makes it", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "data", "log.jsonl");
    await appendPrivate(file, "one\n");
    assert.equal(await readFile(file, "utf8"), "one\n");
    assert.equal(await modeOf(file), 0o600);
    assert.equal(await modeOf(join(dir, "data")), 0o700);
    await appendPrivate(file, "two\n");
    assert.equal(await readFile(file, "utf8"), "one\ntwo\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("appendPrivate makes a file that was readable by everyone owner-only on its next line", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    await writeFile(file, "old\n", { mode: 0o644 });
    assert.equal(await modeOf(file), 0o644);
    await appendPrivate(file, "new\n");
    assert.equal(await modeOf(file), 0o600);
    assert.equal(await readFile(file, "utf8"), "old\nnew\n");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("with a cap, a file that would go over it keeps only its newest lines that fit in half the cap, then takes the new line", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    const lines = Array.from({ length: 10 }, (_, n) => `line-${n}`);
    await writeFile(file, `${lines.join("\n")}\n`, { mode: 0o644 });
    await appendPrivate(file, "line-10\n", 75);
    assert.equal(await readFile(file, "utf8"), "line-5\nline-6\nline-7\nline-8\nline-9\nline-10\n");
    assert.equal(await modeOf(file), 0o600);
    await appendPrivate(file, "line-11\n", 75);
    assert.equal(await readFile(file, "utf8"), "line-5\nline-6\nline-7\nline-8\nline-9\nline-10\nline-11\n");
    await assert.rejects(access(`${file}.trim`), { code: "ENOENT" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("a log far over its cap, as one written before the cap was, comes under it in one trim", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    const lines = Array.from({ length: 1000 }, (_, n) => `line-${String(n).padStart(4, "0")}`);
    await writeFile(file, `${lines.join("\n")}\n`);
    await appendPrivate(file, "new\n", 1000);
    const kept = (await readFile(file, "utf8")).split("\n").filter((line) => line !== "");
    assert.deepEqual(kept, [...lines.slice(-50), "new"]);
    assert.ok((await stat(file)).size <= 1000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("newestWithin keeps the newest lines whose bytes, with a newline each, fit, counting bytes not letters", () => {
  assert.deepEqual(newestWithin(["aa", "bb", "cc"], 6), ["bb", "cc"]);
  assert.deepEqual(newestWithin(["aa", "bb", "cc"], 5), ["cc"]);
  assert.deepEqual(newestWithin(["aa", "bb", "cc"], 2), []);
  assert.deepEqual(newestWithin(["aa", "bb", "cc"], 100), ["aa", "bb", "cc"]);
  assert.deepEqual(newestWithin(["a", "\u00e9\u00e9"], 5), ["\u00e9\u00e9"]);
  assert.deepEqual(newestWithin(["xx", "far too long a line", "yy"], 6), ["yy"]);
  assert.deepEqual(newestWithin([], 10), []);
});

test("forgetting the log waits for an append that's trimming it, so the trim can't put back what was forgotten", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    const lines = Array.from({ length: 2000 }, (_, n) => `{"question":"old-${n}"}`);
    await writeFile(file, `${lines.join("\n")}\n`);
    const appended = appendPrivate(file, '{"question":"new"}\n', 20_000);
    const forgot = forgetLog(file);
    await Promise.all([appended, forgot]);
    assert.equal(await readFile(file, "utf8"), "");
    await assert.rejects(access(`${file}.trim`), { code: "ENOENT" });
    await appendPrivate(file, '{"question":"after"}\n', 20_000);
    assert.equal(await readFile(file, "utf8"), '{"question":"after"}\n');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("forgetting also removes a half-log left by a trim that was stopped part-way", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    await writeFile(file, "old\n");
    await writeFile(`${file}.trim`, "half of it\n");
    await forgetLog(file);
    assert.equal(await readFile(file, "utf8"), "");
    await assert.rejects(access(`${file}.trim`), { code: "ENOENT" });
    await forgetLog(join(dir, "never.jsonl"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("jobs on one file run one at a time, in order, even when one fails; other files don't wait", async () => {
  const order: string[] = [];
  let release: () => void = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const first = inTurn("a", async () => {
    order.push("a1 start");
    await held;
    order.push("a1 end");
    throw new Error("first failed");
  });
  const second = inTurn("a", async () => {
    order.push("a2");
    return 2;
  });
  const other = inTurn("b", async () => {
    order.push("b1");
    return 1;
  });
  assert.equal(await other, 1);
  assert.deepEqual(order, ["a1 start", "b1"]);
  release();
  await assert.rejects(first, { message: "first failed" });
  assert.equal(await second, 2);
  assert.deepEqual(order, ["a1 start", "b1", "a1 end", "a2"]);
});

test("without a cap nothing is ever trimmed, and an empty or missing file isn't either", async () => {
  const dir = await mkdtemp(join(tmpdir(), "private-"));
  try {
    const file = join(dir, "log.jsonl");
    const big = "x".repeat(200);
    await appendPrivate(file, `${big}\n`);
    await appendPrivate(file, `${big}\n`);
    assert.equal(await readFile(file, "utf8"), `${big}\n${big}\n`);
    const fresh = join(dir, "fresh.jsonl");
    await appendPrivate(fresh, `${big}\n`, 50);
    assert.equal(await readFile(fresh, "utf8"), `${big}\n`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the look-up log's cap is a million bytes", () => {
  assert.equal(lookUpLogCap, 1_000_000);
});

test("Jarvis writes both logs with it: the look-up log under its cap, the answer log whole", async () => {
  const source = await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  assert.match(source, /append: \(text\) => appendPrivate\(lookUpLogFile, text, lookUpLogCap\)/);
  assert.match(source, /await appendPrivate\(answerLogFile, text\);/);
  assert.doesNotMatch(source, /appendFile\(/);
});
