import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, readlink, stat, symlink, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createFileStore, fileNamePattern, FileRefused, isFileName, savingLeftMs, savingPattern } from "./files.js";

async function room(): Promise<{ root: string; dir: string }> {
  const root = await mkdtemp(join(tmpdir(), "file-store-"));
  return { root, dir: join(root, "files") };
}

const limits = { mostBytes: 1000, mostFiles: 5, mostFileBytes: 400 };

async function refusal(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    assert.ok(error instanceof FileRefused, String(error));
    return error.why;
  }
  return "taken";
}

async function* pieces(count: number, size: number, seen?: { sent: number }): AsyncGenerator<Buffer> {
  for (let i = 0; i < count; i += 1) {
    if (seen !== undefined) seen.sent += 1;
    yield Buffer.alloc(size, 97 + (i % 26));
  }
}

test("a file is saved whole under its name, private to the hub, in a folder only the hub can open, and read back, streamed, listed and removed", async () => {
  const { dir } = await room();
  const store = createFileStore({ dir, ...limits });
  assert.deepEqual(await store.list(), [], "no folder yet is an empty store");
  assert.equal(await store.read("a.bin"), null);
  assert.equal(await store.stream("a.bin"), null);
  assert.equal(await store.has("a.bin"), false);
  assert.equal(await store.remove("a.bin"), false);
  assert.equal(await store.bytes(), 0);
  assert.deepEqual(await store.trim(), []);
  const saved = await store.put("a.bin", Buffer.from([0, 1, 2, 255]));
  assert.deepEqual([saved.name, saved.bytes], ["a.bin", 4]);
  assert.match(saved.at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  assert.equal((await stat(dir)).mode & 0o777, 0o700);
  assert.equal((await stat(join(dir, "a.bin"))).mode & 0o777, 0o600);
  assert.deepEqual([...((await store.read("a.bin")) ?? [])], [0, 1, 2, 255]);
  const streamed = await store.put("b_2.gcode.3mf", pieces(3, 100));
  assert.equal(streamed.bytes, 300);
  assert.equal(((await store.read("b_2.gcode.3mf")) ?? Buffer.alloc(0)).toString("latin1"), "a".repeat(100) + "b".repeat(100) + "c".repeat(100));
  const out = await store.stream("b_2.gcode.3mf");
  assert.ok(out !== null);
  const got: Buffer[] = [];
  for await (const piece of out.stream) got.push(piece as Buffer);
  assert.deepEqual([out.bytes, Buffer.concat(got).length], [300, 300]);
  assert.deepEqual((await store.list()).map((file) => [file.name, file.bytes]).sort(), [["a.bin", 4], ["b_2.gcode.3mf", 300]]);
  assert.equal(await store.bytes(), 304);
  assert.equal(await store.has("a.bin"), true);
  await store.put("a.bin", Buffer.from("new"));
  assert.equal(String(await store.read("a.bin")), "new", "a second put replaces the first");
  assert.deepEqual((await readdir(dir)).sort(), ["a.bin", "b_2.gcode.3mf"], "nothing half-written is left behind");
  assert.equal(await store.remove("a.bin"), true);
  assert.equal(await store.read("a.bin"), null);
  const empty = await store.put("empty", Buffer.alloc(0));
  assert.equal(empty.bytes, 0);
  const none = await store.stream("empty");
  const nothing: Buffer[] = [];
  for await (const piece of none?.stream ?? []) nothing.push(piece as Buffer);
  assert.equal(Buffer.concat(nothing).length, 0);
});

test("a name that could leave the folder, or isn't plain lowercase, is refused by every call and nothing is written anywhere", async () => {
  const { root, dir } = await room();
  const store = createFileStore({ dir, ...limits });
  await store.put("ok", Buffer.from("x"));
  await writeFile(join(root, "outside"), "secret");
  const bad = ["", ".", "..", "../outside", "..\\outside", "a/b", "/etc/passwd", "a/../../outside", ".hidden", "-dash", "_under", "UPPER", "a b", "a\0b", "a\n", "caf\u00e9", "x".repeat(82), "%2e%2e", "a..b", "ok/", "./ok", "c:ok", 5, null, undefined, ["ok"]];
  for (const name of bad) {
    assert.equal(isFileName(name), false, JSON.stringify(name));
    const given = name as string;
    for (const work of [() => store.put(given, Buffer.from("y")), () => store.read(given), () => store.stream(given), () => store.has(given), () => store.remove(given)]) assert.equal(await refusal(work()), "name", JSON.stringify(name));
  }
  for (const good of ["a", "0", "plate_1.gcode.3mf", "frame-0001.jpg", "x".repeat(81)]) assert.equal(isFileName(good), true, good);
  assert.equal(fileNamePattern.test("a".repeat(81)), true);
  assert.deepEqual(await readdir(dir), ["ok"]);
  assert.deepEqual((await readdir(root)).sort(), ["files", "outside"]);
  assert.equal(await readFile(join(root, "outside"), "utf8"), "secret");
});

test("a link planted in the folder is never followed: not read, not streamed, not listed, not counted, not written through and not removed", async () => {
  const { root, dir } = await room();
  const store = createFileStore({ dir, ...limits });
  await store.put("real", Buffer.from("mine"));
  await writeFile(join(root, "secret"), "the secret");
  await symlink(join(root, "secret"), join(dir, "planted"));
  await symlink(join(root, "nowhere"), join(dir, "dangling"));
  await mkdir(join(dir, "folder"));
  assert.equal(await refusal(store.read("planted")), "link");
  assert.equal(await refusal(store.stream("planted")), "link");
  assert.equal(await store.has("planted"), false);
  assert.equal(await refusal(store.put("planted", Buffer.from("over"))), "link");
  assert.equal(await refusal(store.put("dangling", Buffer.from("over"))), "link");
  assert.equal(await refusal(store.remove("planted")), "link");
  assert.equal(await refusal(store.read("folder")), "link");
  assert.equal(await refusal(store.put("folder", Buffer.from("over"))), "link");
  assert.equal(await refusal(store.remove("folder")), "link");
  assert.equal(await store.has("folder"), false);
  assert.deepEqual((await store.list()).map((file) => file.name), ["real"]);
  assert.equal(await store.bytes(), 4);
  assert.deepEqual(await store.trim(), []);
  assert.equal(await readFile(join(root, "secret"), "utf8"), "the secret", "the file the link points at is untouched");
  assert.equal(await readlink(join(dir, "planted")), join(root, "secret"));
  assert.ok((await lstat(join(dir, "dangling"))).isSymbolicLink());
  await assert.rejects(stat(join(root, "nowhere")), "nothing was made where the dangling link points");
  assert.deepEqual((await readdir(dir)).sort(), ["dangling", "folder", "planted", "real"], "no half-written file is left");
  try {
    execFileSync("mkfifo", [join(dir, "pipe")]);
    assert.equal(await refusal(store.read("pipe")), "link", "a pipe is refused at once, never waited on");
    assert.equal(await store.has("pipe"), false);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const elsewhere = join(root, "elsewhere");
  await mkdir(elsewhere);
  await writeFile(join(elsewhere, "real"), "theirs");
  await symlink(elsewhere, join(root, "linked"));
  const through = createFileStore({ dir: join(root, "linked"), ...limits });
  for (const work of [() => through.read("real"), () => through.put("new", Buffer.from("x")), () => through.list(), () => through.trim(), () => through.stream("real"), () => through.bytes()]) assert.equal(await refusal(work()), "folder", "a store whose own folder is a link does nothing");
  assert.equal(await through.has("real"), false);
  assert.equal(await refusal(through.remove("real")), "folder");
  assert.deepEqual(await readdir(elsewhere), ["real"]);
});

test("a stream is cut off the moment it passes the most one file may be, the source isn't read further, and nothing of it is kept", async () => {
  const { dir } = await room();
  const store = createFileStore({ dir, ...limits });
  await store.put("kept", Buffer.from("old"));
  const seen = { sent: 0 };
  assert.equal(await refusal(store.put("kept", pieces(1000, 100, seen))), "big");
  assert.equal(seen.sent, 5, "it stops asking for more at the first piece past the limit");
  assert.equal(String(await store.read("kept")), "old", "the file it would have replaced is as it was");
  assert.deepEqual(await readdir(dir), ["kept"]);
  assert.equal(await refusal(store.put("whole", Buffer.alloc(401))), "big");
  assert.equal((await store.put("whole", Buffer.alloc(400))).bytes, 400, "exactly the most is fine");
  assert.equal((await store.put("stream", pieces(4, 100))).bytes, 400);
  const failing = (async function* (): AsyncGenerator<Buffer> {
    yield Buffer.from("half");
    throw new Error("the sender went away");
  })();
  await assert.rejects(store.put("broken", failing), /went away/);
  assert.equal(await store.has("broken"), false, "a stream that fails leaves no file");
  assert.ok(!(await readdir(dir)).some((name) => savingPattern.test(name)));
  await writeFile(join(dir, "grown"), Buffer.alloc(401));
  assert.equal(await refusal(store.read("grown")), "big", "a file over the limit that got there another way isn't read into memory");
});

test("trim deletes the oldest first until the store is under its bytes and its count, never a kept name, and put trims by itself keeping what it just saved", async () => {
  const { dir } = await room();
  const store = createFileStore({ dir, mostBytes: 1000, mostFiles: 4, mostFileBytes: 400 });
  await mkdir(dir, { mode: 0o700 });
  const aged = async (name: string, bytes: number, day: number): Promise<void> => {
    await writeFile(join(dir, name), Buffer.alloc(bytes));
    await utimes(join(dir, name), new Date(Date.UTC(2026, 0, day)), new Date(Date.UTC(2026, 0, day)));
  };
  await aged("c", 300, 3);
  await aged("a", 300, 1);
  await aged("e", 300, 5);
  await aged("b", 300, 2);
  await aged("d", 300, 4);
  assert.deepEqual((await store.list()).map((file) => file.name), ["a", "b", "c", "d", "e"], "the list is oldest first");
  assert.deepEqual(await store.trim(new Set(["a"])), ["b", "c"], "the oldest go first, the kept one stays, and it stops once 900 bytes are left");
  assert.deepEqual((await store.list()).map((file) => file.name), ["a", "d", "e"]);
  assert.deepEqual(await store.trim(), [], "under both limits, nothing goes");
  for (const [name, day] of [["f", 6], ["g", 7], ["h", 8]] as const) await aged(name, 10, day);
  assert.deepEqual(await store.trim(), ["a", "d"], "six small files are over the count of four, so the two oldest go");
  await aged("same1", 1, 9);
  await aged("same0", 1, 9);
  assert.deepEqual(await store.trim(), ["e", "f"]);
  assert.deepEqual((await store.list()).map((file) => file.name), ["g", "h", "same0", "same1"], "files of the same age are in name order");
  assert.deepEqual(await store.trim(new Set(["g", "h", "same0", "same1", "zz"])), []);
  await aged("i", 1, 10);
  assert.deepEqual(await store.trim(new Set(["g", "h", "same0", "same1", "i"])), [], "when everything is kept nothing goes, even over the limit");
  const put = await store.put("newest", Buffer.alloc(5), new Set(["g"]));
  assert.equal(put.name, "newest");
  assert.deepEqual((await store.list()).map((file) => file.name).sort(), ["g", "i", "newest", "same1"], "put trimmed the oldest that weren't kept: h and same0");
  const tight = createFileStore({ dir: join(dir, "..", "tight"), mostBytes: 500, mostFiles: 10, mostFileBytes: 400 });
  await tight.put("one", Buffer.alloc(400));
  await tight.put("two", Buffer.alloc(400));
  assert.deepEqual((await tight.list()).map((file) => file.name), ["two"], "a new file pushes the old one out rather than being refused");
});

test("a half-written file left by a crash is cleared after an hour by trim, and never listed, counted or readable meanwhile", async () => {
  const { dir } = await room();
  let now = new Date("2026-03-01T12:00:00Z");
  const store = createFileStore({ dir, ...limits, now: () => now });
  await store.put("real", Buffer.from("x"));
  const left = ".0123456789abcdef.saving";
  await writeFile(join(dir, left), Buffer.alloc(900));
  await utimes(join(dir, left), now, now);
  await writeFile(join(dir, ".other"), "not ours");
  assert.deepEqual((await store.list()).map((file) => file.name), ["real"]);
  assert.equal(await store.bytes(), 1);
  assert.equal(await refusal(store.read(left)), "name");
  await store.trim();
  assert.ok((await readdir(dir)).includes(left), "a write may still be going, so it's left for an hour");
  now = new Date(now.getTime() + savingLeftMs);
  await store.trim();
  assert.deepEqual((await readdir(dir)).sort(), [".other", "real"], "after an hour it goes, and a file that isn't the store's is never touched");
});

test("puts at the same moment take turns, and limits that aren't whole numbers of at least 1 are refused when the store is made", async () => {
  const { dir } = await room();
  const store = createFileStore({ dir, mostBytes: 1000, mostFiles: 3, mostFileBytes: 400 });
  await Promise.all(Array.from({ length: 8 }, (_, i) => store.put(`f${i}`, pieces(2, 50))));
  const left = await store.list();
  assert.equal(left.length, 3);
  assert.ok(left.every((file) => file.bytes === 100));
  for (const bad of [0, -1, 1.5, Number.NaN, Infinity]) {
    assert.throws(() => createFileStore({ dir, ...limits, mostBytes: bad }));
    assert.throws(() => createFileStore({ dir, ...limits, mostFiles: bad }));
    assert.throws(() => createFileStore({ dir, ...limits, mostFileBytes: bad }));
  }
});

test("a file still arriving holds nothing else up: another is removed, listed and saved while it streams, and it lands whole when it ends", async () => {
  const { dir } = await room();
  const store = createFileStore({ dir, ...limits });
  await store.put("old", Buffer.from("old"));
  let release = () => undefined as void;
  const gate = new Promise<void>((resolve) => (release = resolve));
  const slow = store.put("slow", (async function* () {
    yield Buffer.from("first ");
    await gate;
    yield Buffer.from("second");
  })());
  await new Promise((resolve) => setTimeout(resolve, 30));
  const quick = Promise.all([store.remove("old"), store.put("other", Buffer.from("other")), store.trim()]);
  const done = await Promise.race([quick.then(() => "done"), new Promise((resolve) => setTimeout(() => resolve("stuck"), 1000))]);
  assert.equal(done, "done");
  assert.deepEqual((await store.list()).map((file) => file.name), ["other"], "the half-arrived file isn't listed");
  release();
  assert.equal((await slow).bytes, 12);
  assert.equal((await store.read("slow"))?.toString(), "first second");
  assert.equal((await readdir(dir)).filter((name) => savingPattern.test(name)).length, 0);
  assert.equal(await refusal(store.put("../out", Buffer.from("x"))), "name");
  assert.equal((await readdir(dir)).filter((name) => savingPattern.test(name)).length, 0, "a refused name writes nothing");
});
