import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { createStarBook, mostStars, readStars, starsFile, writeStars } from "./stars.js";

const made: string[] = [];
after(async () => {
  for (const dir of made) await rm(dir, { recursive: true, force: true });
});

async function place(): Promise<{ dir: string; file: string }> {
  const dir = await mkdtemp(join(tmpdir(), "deal-stars-"));
  made.push(dir);
  return { dir, file: join(dir, starsFile) };
}

test("a star is kept, newest first, through a restart, in a file only the API can read, and there's no file until the first one", async () => {
  const { dir, file } = await place();
  const book = createStarBook(file);
  assert.deepEqual(await book.read(), { starred: [], damaged: false });
  assert.deepEqual(await readdir(dir), []);
  assert.deepEqual(await Promise.all([book.set("nema17", true), book.set("webcams", true), book.set("nema17", true)]), ["saved", "saved", "saved"]);
  assert.deepEqual(await createStarBook(file).read(), { starred: ["nema17", "webcams"], damaged: false });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(await readdir(dir), [starsFile]);
  await book.set("nema17", false);
  assert.deepEqual((await createStarBook(file).read()).starred, ["webcams"]);
});

test("a damaged file is never written over: nothing's starred, a star is refused, and it's read again once it's mended", async () => {
  const { file } = await place();
  for (const bad of ["", "{", "[]", '{"version":2,"starred":[]}', '{"version":1,"starred":{}}', '{"version":1,"starred":["A b"]}', '{"version":1,"starred":[7]}', JSON.stringify({ version: 1, starred: Array(mostStars + 1).fill("a") })]) {
    await writeFile(file, bad);
    const said: string[] = [];
    const book = createStarBook(file, ({ event }) => said.push(event));
    assert.deepEqual(await book.read(), { starred: [], damaged: true }, bad);
    assert.equal(await book.set("nema17", true), "damaged");
    assert.equal(await readFile(file, "utf8"), bad);
    assert.deepEqual(said, ["unreadable"], "said once");
    await writeFile(file, writeStars(["webcams"]));
    assert.deepEqual(await book.read(), { starred: ["webcams"], damaged: false });
  }
});

test("a star that can't be saved isn't shown as saved, and an idea that's gone from the list keeps its star on disk", async () => {
  const { dir, file } = await place();
  const book = createStarBook(join(dir, "nowhere", starsFile));
  assert.equal(await book.set("nema17", true), "unsaved");
  assert.deepEqual((await book.read()).starred, []);
  await writeFile(file, writeStars(["an-old-idea"]));
  await createStarBook(file).set("nema17", true);
  assert.deepEqual(readStars(await readFile(file, "utf8")), ["nema17", "an-old-idea"]);
});
