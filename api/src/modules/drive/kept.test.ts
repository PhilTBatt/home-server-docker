import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createKeptSetup, readSetupFile } from "./kept.js";
import { usualSetup, type Setup } from "./shared.js";

const three: Setup = { wheels: "three", top: 80, trim: [4, -12, 0], flip: [false, true, false] };
const place = async () => join(await mkdtemp(join(tmpdir(), "drive-kept-")), "drive.json");

test("the set-up is kept in one small file only the hub can read, and read back after a restart", async () => {
  const file = await place();
  assert.deepEqual(await createKeptSetup({ file }).load(), usualSetup);
  await createKeptSetup({ file }).save(three);
  assert.deepEqual([await createKeptSetup({ file }).load(), JSON.parse(await readFile(file, "utf8")), (await stat(file)).mode & 0o777], [three, three, 0o600]);
});

test("a file that can't be read is put aside, said once, and changes are kept from then on", async () => {
  const file = await place();
  await writeFile(file, '{"wheels":"nine"}');
  const notes: string[] = [];
  const kept = createKeptSetup({ file, note: (line) => void notes.push(line) });
  assert.deepEqual(await kept.load(), usualSetup);
  assert.equal(await readFile(`${file}.bad`, "utf8"), '{"wheels":"nine"}');
  assert.equal(notes.length, 1);
  await kept.save(three);
  assert.deepEqual(await createKeptSetup({ file }).load(), three);
});

test("one that can't be put aside either is never written over", async () => {
  const file = await place();
  await mkdir(file);
  await mkdir(`${file}.bad`);
  await writeFile(join(`${file}.bad`, "kept"), "x");
  await writeFile(join(file, "inside"), "x");
  let wrote = false;
  const kept = createKeptSetup({ file, save: async () => void (wrote = true) });
  assert.deepEqual(await kept.load(), usualSetup);
  await assert.rejects(kept.save(three));
  assert.equal(wrote, false);
  assert.deepEqual(await readdir(file), ["inside"]);
  await chmod(file, 0o700);
});

test("changes are saved in the order they were made, and one that fails doesn't stop the next", async () => {
  const saved: string[] = [];
  let first = true;
  const kept = createKeptSetup({ file: "nowhere", save: async (_file, text) => {
    if (first) {
      first = false;
      throw new Error("full");
    }
    saved.push(text);
  } });
  const [one, two, last] = [kept.save(usualSetup), kept.save(three), kept.save({ ...three, top: 20 })];
  await assert.rejects(one);
  await Promise.all([two, last]);
  assert.deepEqual(saved.map((text) => readSetupFile(text)?.top), [80, 20]);
});

test("a file that's too long is refused before it's read as JSON", () => {
  assert.equal(readSetupFile(`${JSON.stringify(usualSetup)}${" ".repeat(2000)}`), null);
  assert.deepEqual(readSetupFile(JSON.stringify(usualSetup)), usualSetup);
});
