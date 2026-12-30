import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createPrintFiles, fileNameOf, filesDamaged, filesFolder, manifestName, notKept, readManifest, sendNameOf, titleOf, unlistedLeftMs } from "./prints.js";
import { printFilesStore } from "./privacy.js";
import { lines } from "./sliced.js";
import { slicedOf } from "./test-files.js";
import { slicedFileName } from "./commands.js";

async function made(more: { mostFiles?: number; mostBytes?: number } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "prints-"));
  let clock = Date.parse("2026-12-30T10:00:00.000Z");
  let ids = 0;
  const files = createPrintFiles({ dir, now: () => new Date((clock += 1000)), newId: () => (++ids).toString(16).padStart(8, "0"), ...more });
  return { dir, files };
}

test("a sliced file handed to the hub is kept under the hub's own name, with its title cleaned and a plain name to send it under", async () => {
  const { dir, files } = await made();
  const taken = await files.receive(slicedOf([{ plate: 1 }, { plate: 2 }]), "Hallway hook (v2)\u202e.gcode.3mf");
  assert.ok(taken.ok);
  assert.deepEqual([taken.file.id, taken.file.title, taken.file.sendAs, taken.file.plates.map((one) => one.plate)], ["00000001", "Hallway hook (v2)", "Hallway_hook_v2.gcode.3mf", [1, 2]]);
  assert.deepEqual(await readdir(join(dir, filesFolder)), ["00000001.gcode.3mf"]);
  assert.equal((await stat(join(dir, manifestName))).mode & 0o777, 0o600);
  assert.deepEqual((await files.list()).map((one) => one.id), ["00000001"]);
  assert.equal(files.path("00000001"), join(dir, filesFolder, "00000001.gcode.3mf"));
  assert.ok((await files.picture("00000001", 1)) !== null);
  assert.deepEqual([await files.picture("00000001", 3), await files.picture("nope", 1), await files.check("00000001", 3), await files.get("../x")], [null, null, null, null]);
  assert.match((await files.check("00000001", 2))?.md5 ?? "", /^[0-9A-F]{32}$/);
  for (const [title, name] of [["", "Untitled_print.gcode.3mf"], ["../../etc/passwd", "etc_passwd.gcode.3mf"], ["a".repeat(200), `${"a".repeat(40)}.gcode.3mf`], ["日本語", "print.gcode.3mf"], ['x"; rm -rf /', "x_rm_-rf.gcode.3mf"]] as const) {
    assert.equal(sendNameOf(titleOf(title)), name);
    assert.equal(slicedFileName(sendNameOf(titleOf(title))), name, "always a name the printer's command takes");
  }
  assert.deepEqual([titleOf(null), titleOf("Benchy.3mf"), titleOf("  two\nlines  ")], ["Untitled print", "Benchy", "two lines"]);
});

test("a file that can't be printed is said why and not kept", async () => {
  const { dir, files } = await made();
  assert.deepEqual(await files.receive(Buffer.from("not a zip"), "x"), { ok: false, line: lines["not a zip"] });
  assert.deepEqual(await files.receive(slicedOf([{ plate: 1, model: "C11" }]), "x"), { ok: false, line: lines["other printer"] });
  assert.deepEqual(await readdir(join(dir, filesFolder)), []);
  assert.deepEqual(await files.list(), []);
  assert.deepEqual(await files.taken({ name: "Odd Name.bin", bytes: 1, at: new Date().toISOString() }, "x"), { ok: false, line: notKept });
});

test("the oldest files go first when there are too many, but never the one that's printing; a file dropped from the folder drops from the list", async () => {
  const { dir, files } = await made({ mostFiles: 3 });
  for (const title of ["one", "two", "three"]) assert.ok((await files.receive(slicedOf(), title)).ok);
  await files.setRunning({ id: "00000001", plate: 1, sendAs: "one.gcode.3mf", at: new Date().toISOString(), picture: true });
  assert.deepEqual([...files.keep()], [fileNameOf("00000001")]);
  assert.ok((await files.receive(slicedOf(), "four")).ok);
  assert.deepEqual((await files.list()).map((one) => one.title), ["four", "three", "one"], "two went, not the one that's printing");
  assert.deepEqual(files.lastRunning()?.id, "00000001");
  assert.equal(await files.remove("00000001"), true);
  assert.deepEqual([files.lastRunning(), [...files.keep()], await files.running(), await files.remove("00000001")], [null, [], null, false]);
  const stray = join(dir, filesFolder, "stray.gcode.3mf");
  await writeFile(stray, "left by something else");
  const old = new Date(Date.parse("2026-12-30T10:00:00.000Z") - unlistedLeftMs);
  await utimes(stray, old, old);
  assert.deepEqual((await files.list()).length, 2);
  assert.deepEqual((await readdir(join(dir, filesFolder))).sort(), ["00000003.gcode.3mf", "00000004.gcode.3mf"], "a file the list doesn't know is cleared away");
});

test("a file that has just landed isn't cleared away by a read that comes before it's listed; one nobody lists is cleared once it's a minute old", async () => {
  const { dir, files } = await made();
  const stored = await files.store.put(files.newName(), slicedOf(), files.keep());
  const path = join(dir, filesFolder, stored.name);
  const landed = new Date("2026-12-30T10:00:05.000Z");
  await utimes(path, landed, landed);
  assert.deepEqual([await files.list(), await files.picture("00000001", 1), await files.running()], [[], null, null], "the phone's reads in the gap");
  assert.deepEqual(await readdir(join(dir, filesFolder)), [stored.name]);
  const taken = await files.taken({ ...stored, at: landed.toISOString() }, "Raced");
  assert.deepEqual([taken.ok, (await files.list()).map((one) => one.title)], [true, ["Raced"]]);
  const stray = join(dir, filesFolder, "0000beef.gcode.3mf");
  await writeFile(stray, "left by something else");
  const fresh = new Date("2026-12-30T10:10:00.000Z");
  await utimes(stray, fresh, fresh);
  await files.list();
  assert.equal((await readdir(join(dir, filesFolder))).length, 2);
  const old = new Date(Date.parse("2026-12-30T10:00:00.000Z") - unlistedLeftMs);
  await utimes(stray, old, old);
  await files.list();
  assert.deepEqual(await readdir(join(dir, filesFolder)), [stored.name]);
});

test("a damaged list is read as empty rather than trusted, and the privacy page counts the files and forgets them all", async () => {
  const { dir, files } = await made();
  assert.ok((await files.receive(slicedOf(), "one")).ok);
  const text = await readFile(join(dir, manifestName), "utf8");
  assert.ok(readManifest(text) !== null);
  for (const bad of ["", "[]", "{}", text.replace('"v":1', '"v":2'), text.replace('"plates":[', '"plates":[{"plate":99},'), text.replace('"sendAs":"one.gcode.3mf"', '"sendAs":"../../x"'), text.replace('"running":null', '"running":{"id":"../x","plate":1,"sendAs":"a","at":"x"}')]) assert.equal(readManifest(bad), null, bad.slice(0, 60));
  const store = printFilesStore(files, join(dir, manifestName));
  for (const words of [store.title, store.holds, store.kept]) assert.ok(words.length >= 1 && words.length <= 240 && /^[\x20-\x7e]+$/.test(words), words);
  const count = await store.count(new Date());
  assert.deepEqual([count.items, count.unit, (count.bytes ?? 0) > 500, typeof count.oldest], [1, "files", true, "string"]);
  assert.equal(await store.forget?.(new Date()), "forgot");
  assert.deepEqual([await readdir(join(dir, filesFolder)), await files.list(), (await store.count(new Date())).items], [[], [], 0]);
});

test("a list that can't be read never costs a file: nothing's cleared away, trimmed, added or written over until it's put right or forgotten", async () => {
  const { dir, files } = await made({ mostFiles: 2 });
  for (const title of ["one", "two"]) assert.ok((await files.receive(slicedOf(), title)).ok);
  const good = await readFile(join(dir, manifestName), "utf8");
  await writeFile(join(dir, manifestName), "{ broken");
  const long = new Date(Date.parse("2026-12-30T10:00:00.000Z") - unlistedLeftMs);
  const there = await readdir(join(dir, filesFolder));
  for (const name of there) await utimes(join(dir, filesFolder, name), long, long);
  assert.deepEqual([await files.list(), await files.damaged(), await files.get("00000001"), await files.running(), await files.remove("00000001")], [[], true, null, null, false]);
  assert.deepEqual(await files.receive(slicedOf(), "three"), { ok: false, line: filesDamaged });
  await files.setRunning({ id: "00000001", plate: 1, sendAs: "one.gcode.3mf", at: new Date().toISOString(), picture: true });
  assert.deepEqual([(await readdir(join(dir, filesFolder))).sort(), await readFile(join(dir, manifestName), "utf8"), (await files.kept()).items], [there.sort(), "{ broken", 2]);
  await writeFile(join(dir, manifestName), good);
  assert.deepEqual([(await files.list()).map((one) => one.title), await files.damaged()], [["two", "one"], false], "put right, it's all there again");
  await writeFile(join(dir, manifestName), "{ broken");
  await files.forget();
  assert.deepEqual([await files.damaged(), (await files.receive(slicedOf(), "afresh")).ok], [false, true]);
  const stored = await files.store.put(files.newName(), slicedOf(), files.keep());
  await writeFile(join(dir, manifestName), "{ broken");
  assert.deepEqual(await files.taken(stored, "sent as it broke"), { ok: false, line: filesDamaged });
  assert.equal((await readdir(join(dir, filesFolder))).includes(stored.name), false, "one that can't be listed isn't left behind");
  await rm(join(dir, manifestName));
  await mkdir(join(dir, manifestName));
  assert.deepEqual([await files.list(), await files.damaged()], [[], true], "a list the hub isn't let open is no more an empty one than a broken one");
});
