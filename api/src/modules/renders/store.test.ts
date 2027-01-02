import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { byteRange } from "./range.js";
import { createRenderStore, mostRenders, mostRendersBytes, readRenders, RendersBroken, type RenderRecord } from "./store.js";

const folder = () => mkdtemp(join(tmpdir(), "renders-"));
const about = (model = "0000000a", kind: "still" | "turn" = "still") => ({ model, title: "Example hook", kind, seconds: 42 });
const ids = () => {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
};
const files = async (dir: string) => (await readdir(join(dir, "models", "renders"))).sort();

test("a picture and a film are kept as a file each beside one list, newest first, and are still there after a restart", async () => {
  const dir = await folder();
  const store = createRenderStore({ dir, makeId: ids(), now: () => new Date("2027-01-01T12:00:00.000Z") });
  assert.deepEqual(await store.list(), []);
  await store.add(about(), Buffer.from("picture"));
  await store.add(about("0000000b", "turn"), Buffer.from("a film"));
  const first: RenderRecord = { id: "00000001", model: "0000000a", title: "Example hook", kind: "still", made: "2027-01-01T12:00:00.000Z", seconds: 42, bytes: 7 };
  const again = createRenderStore({ dir });
  assert.deepEqual(await again.list(), [{ ...first, id: "00000002", model: "0000000b", kind: "turn", bytes: 6 }, first]);
  assert.deepEqual(await files(dir), ["00000001.jpg", "00000002.mp4"]);
  assert.equal((await stat(join(dir, "models", "renders.json"))).mode & 0o777, 0o600);
  const read = async (part?: { start: number; end: number }) => Buffer.concat(await ((await again.open(first, part)) as NonNullable<Awaited<ReturnType<typeof again.open>>>).toArray()).toString();
  assert.deepEqual([await read(), await read({ start: 2, end: 4 })], ["picture", "ctu"]);
  await writeFile(join(dir, "models", "renders", "00000001.jpg"), "cut");
  assert.equal(await again.open(first), null, "a file that isn't the size it was is never given");
});

test("the oldest go past 60 pictures or 300 MB, and their files with them", async () => {
  assert.deepEqual([mostRenders, mostRendersBytes], [60, 300 * 1024 * 1024]);
  const dir = await folder();
  const store = createRenderStore({ dir, makeId: ids(), most: 3, mostBytes: 25 });
  for (let n = 0; n < 4; n += 1) await store.add(about(), Buffer.alloc(5, 1));
  assert.deepEqual((await store.list()).map((one) => one.id), ["00000004", "00000003", "00000002"]);
  await store.add(about(), Buffer.alloc(20, 1));
  assert.deepEqual([(await store.list()).map((one) => one.id), await files(dir)], [["00000005", "00000004"], ["00000004.jpg", "00000005.jpg"]]);
  const full = createRenderStore({ dir: await folder(), makeId: ids() });
  for (let n = 0; n < mostRenders + 1; n += 1) await full.add(about(), Buffer.from("x"));
  assert.deepEqual([(await full.list()).length, (await full.get("00000001"))], [mostRenders, null]);
});

test("one nobody wants by the time it's saved leaves nothing behind, and a file the list doesn't know is swept away", async () => {
  const dir = await folder();
  const store = createRenderStore({ dir, makeId: ids() });
  let asked = 0;
  assert.equal(await store.add(about(), Buffer.from("x"), () => ++asked < 2), null);
  assert.deepEqual([await store.list(), await files(dir)], [[], []]);
  await writeFile(join(dir, "models", "renders", "0000ffff.jpg"), "left over");
  await store.add(about(), Buffer.from("x"));
  assert.deepEqual(await files(dir), ["00000002.jpg"]);
});

test("deleting one, a model's, or all of them takes the files too", async () => {
  const dir = await folder();
  const store = createRenderStore({ dir, makeId: ids() });
  for (const model of ["0000000a", "0000000a", "0000000b", "0000000c"]) await store.add(about(model), Buffer.from("x"));
  assert.deepEqual([await store.remove("00000001"), await store.remove("00000001")], [true, false]);
  await store.gone("0000000a");
  assert.deepEqual(await files(dir), ["00000003.jpg", "00000004.jpg"]);
  assert.deepEqual(await store.kept(), { items: 2, bytes: 2, oldest: (await store.get("00000003"))?.made });
  await store.gone(null);
  assert.deepEqual([await store.list(), await files(dir)], [[], []]);
});

test("a damaged list is never taken for an empty one or written over, and Forget starts it again", async () => {
  const good = { id: "00000001", model: "0000000a", title: "Example hook", kind: "still", made: "2027-01-01T12:00:00.000Z", seconds: 42, bytes: 7 };
  assert.equal(readRenders(JSON.stringify({ renders: [good] }))?.length, 1);
  for (const bad of ["{", "[]", "{}", '{"renders":{}}', ...[{ ...good, id: "../../x" }, { ...good, more: 1 }, { ...good, kind: "gif" }, { ...good, title: "a\u202eb" }, { ...good, made: "soon" }, { ...good, bytes: 0 }, { ...good, seconds: 1.5 }].map((one) => JSON.stringify({ renders: [one] })), JSON.stringify({ renders: [good, good] })]) {
    assert.equal(readRenders(bad), null, bad);
  }
  const dir = await folder();
  await mkdir(join(dir, "models"), { recursive: true });
  const file = join(dir, "models", "renders.json");
  await writeFile(file, "{ half a file");
  const store = createRenderStore({ dir });
  await assert.rejects(store.list(), RendersBroken);
  await assert.rejects(store.add(about(), Buffer.from("x")), RendersBroken);
  assert.equal(await readFile(file, "utf8"), "{ half a file");
  await store.forget();
  assert.deepEqual(await store.list(), []);
});

test("a byte range is read as a phone sends it: from a start, the last so many, or a piece, held to the file's end", () => {
  const all: [unknown, ReturnType<typeof byteRange>][] = [[undefined, null], ["bytes=0-", { start: 0, end: 99 }], ["bytes=0-1", { start: 0, end: 1 }], ["bytes=10-500", { start: 10, end: 99 }], ["bytes=-5", { start: 95, end: 99 }], ["bytes=-500", { start: 0, end: 99 }], ["bytes=100-", "outside"], ["bytes=-0", "outside"], ["bytes=9-3", null], ["bytes=-", null], ["bytes=0-1,5-6", null], ["items=0-1", null]];
  for (const [header, part] of all) assert.deepEqual(byteRange(header, 100), part, String(header));
});
