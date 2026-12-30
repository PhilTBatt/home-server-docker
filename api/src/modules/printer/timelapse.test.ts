import assert from "node:assert/strict";
import { mkdtemp, readdir, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createLapses, lapseFileOf, lapseFolder, lapseFps, lapseFreshMs, mostLapseBytes, mostLapseFrameBytes, mostLapseFrames, strideFor, strideOf, thinned } from "./timelapse.js";

const first = "aaaaaaaaaaa1";
const second = "aaaaaaaaaaa2";
const third = "aaaaaaaaaaa3";

function jpeg(bytes = 64, fill = 7): Buffer {
  const made = Buffer.alloc(bytes, fill);
  made[0] = 0xff;
  made[1] = 0xd8;
  made[bytes - 2] = 0xff;
  made[bytes - 1] = 0xd9;
  return made;
}

async function made(more: { mostFrames?: number; mostBytes?: number; mostFrameBytes?: number; dir?: string } = {}) {
  const dir = more.dir ?? (await mkdtemp(join(tmpdir(), "lapse-")));
  const clock = { at: Date.parse("2026-12-30T10:00:00.000Z") };
  const lapses = createLapses({ dir, now: () => clock.at, ...more });
  const fresh = (bytes?: number) => ({ jpeg: jpeg(bytes), at: clock.at });
  return { dir, clock, lapses, fresh, files: async () => (await readdir(join(dir, lapseFolder)).catch(() => [])).sort() };
}

test("the limits are the ones the privacy page and README name", () => {
  assert.deepEqual([mostLapseFrames, mostLapseFrameBytes, mostLapseBytes, lapseFps, lapseFreshMs], [240, 512 * 1024, 1024 * 1024 * 1024, 10, 10_000]);
  assert.ok(lapseFps >= 8 && lapseFps <= 12);
});

test("one picture is kept for each layer, under the print's own id, and read back by layer", async () => {
  const { lapses, fresh, files } = await made();
  for (const layer of [1, 2, 3]) assert.equal(await lapses.layer(first, layer, 3, fresh()), "kept");
  assert.deepEqual(await lapses.frames(first), [1, 2, 3]);
  assert.deepEqual(await files(), [1, 2, 3].map((layer) => lapseFileOf(first, layer)));
  assert.ok((await lapses.read(first, 2))?.equals(jpeg()));
  assert.equal(await lapses.read(first, 9), null);
  assert.equal(await lapses.read("../../etc", 1), null);
  assert.equal(await lapses.read(first, -1), null);
  assert.deepEqual(await lapses.frames("nope"), []);
  assert.deepEqual(await lapses.frames(second), []);
});

test("a layer with no picture, a stale one, one from the future, one too big or one that isn't a JPEG is skipped, and so is a layer already passed", async () => {
  const { lapses, fresh, clock, files } = await made({ mostFrameBytes: 100 });
  assert.equal(await lapses.layer(first, 1, 10, null), "no picture");
  assert.equal(await lapses.layer(first, 1, 10, { jpeg: jpeg(), at: clock.at - lapseFreshMs - 1 }), "stale");
  assert.equal(await lapses.layer(first, 1, 10, { jpeg: jpeg(), at: clock.at + 1 }), "stale");
  assert.equal(await lapses.layer(first, 1, 10, fresh(101)), "big");
  assert.equal(await lapses.layer(first, 1, 10, { jpeg: Buffer.from("not a picture at all"), at: clock.at }), "not a picture");
  assert.equal(await lapses.layer("bad id", 1, 10, fresh()), "not kept");
  assert.equal(await lapses.layer(first, 1.5, 10, fresh()), "not kept");
  assert.deepEqual(await files(), []);
  assert.equal(await lapses.layer(first, 4, 10, { jpeg: jpeg(), at: clock.at - lapseFreshMs }), "kept");
  assert.equal(await lapses.layer(first, 4, 10, fresh()), "between");
  assert.equal(await lapses.layer(first, 3, 10, fresh()), "between");
  assert.deepEqual(await lapses.frames(first), [4]);
});

test("a print with more layers than the cap keeps every Nth, so the whole print is covered and the cap is never passed", async () => {
  assert.deepEqual([strideFor(100, 240), strideFor(240, 240), strideFor(241, 240), strideFor(1000, 240), strideFor(null, 240), strideFor(1000, 10)], [1, 1, 2, 5, 1, 100]);
  const { lapses, fresh } = await made({ mostFrames: 10 });
  for (let layer = 1; layer <= 1000; layer++) await lapses.layer(first, layer, 1000, fresh());
  const kept = await lapses.frames(first);
  assert.ok(kept.length <= 10 && kept.length >= 9, String(kept.length));
  assert.deepEqual(kept, [1, 101, 201, 301, 401, 501, 601, 701, 801, 901]);
});

test("a print that never says how many layers it has is thinned as it grows: every other picture goes and the gap doubles, start to end still covered", async () => {
  assert.deepEqual(thinned([1, 2, 3, 4, 5]), { keep: [1, 3, 5], drop: [2, 4] });
  assert.deepEqual([strideOf([]), strideOf([5]), strideOf([1, 3, 5]), strideOf([1, 5, 7])], [1, 1, 2, 2]);
  const { lapses, fresh, files } = await made({ mostFrames: 8 });
  for (let layer = 1; layer <= 100; layer++) {
    await lapses.layer(first, layer, null, fresh());
    assert.ok((await lapses.frames(first)).length <= 8, `layer ${layer}`);
  }
  const kept = await lapses.frames(first);
  assert.ok(kept.length >= 4 && kept[0] === 1 && (kept.at(-1) ?? 0) > 80, JSON.stringify(kept));
  const gaps = kept.slice(1).map((layer, index) => layer - kept[index]);
  assert.ok(Math.max(...gaps) <= 2 * Math.min(...gaps), JSON.stringify(kept));
  assert.equal((await files()).length, kept.length, "the dropped pictures left the disk too");
});

test("old timelapses are trimmed by total size, the oldest print's first and whole, and never the print that's running", async () => {
  const { lapses, fresh, files } = await made({ mostBytes: 1000 });
  for (const layer of [1, 2, 3]) await lapses.layer(first, layer, 3, fresh(200));
  await new Promise((resolve) => setTimeout(resolve, 15));
  for (const layer of [1, 2]) await lapses.layer(second, layer, 3, fresh(200));
  assert.deepEqual([await lapses.frames(first), await lapses.frames(second)], [[1, 2, 3], [1, 2]]);
  await new Promise((resolve) => setTimeout(resolve, 15));
  await lapses.layer(third, 1, 3, fresh(200));
  assert.deepEqual([await lapses.frames(first), await lapses.frames(second), await lapses.frames(third)], [[], [1, 2], [1]], "the oldest went whole, not picture by picture");
  for (const layer of [2, 3, 4, 5, 6, 7]) assert.equal(await lapses.layer(third, layer, 7, fresh(200)), "kept");
  assert.deepEqual([await lapses.frames(second), await lapses.frames(third)], [[], [1, 2, 3, 4, 5, 6, 7]], "the running print is kept even when it alone is over the limit");
  assert.equal((await files()).length, 7);
});

test("after a restart the same print carries on from the pictures on disk, at the gap it had reached", async () => {
  const before = await made({ mostFrames: 4 });
  for (let layer = 1; layer <= 9; layer++) await before.lapses.layer(first, layer, null, before.fresh());
  const kept = await before.lapses.frames(first);
  const after = await made({ mostFrames: 4, dir: before.dir });
  assert.deepEqual(await after.lapses.frames(first), kept);
  const stride = strideOf(kept);
  assert.ok(stride >= 2);
  const last = kept.at(-1) ?? 0;
  assert.equal(await after.lapses.layer(first, last + 1, null, after.fresh()), stride > 1 ? "between" : "kept");
  assert.equal(await after.lapses.layer(first, last + stride, null, after.fresh()), "kept");
});

test("the print's last picture closes its timelapse, only when there is one to close", async () => {
  const { lapses, fresh } = await made();
  assert.equal(await lapses.close(first, jpeg()), "between");
  await lapses.layer(first, 5, 9, fresh());
  assert.equal(await lapses.close(first, null), "no picture");
  assert.equal(await lapses.close(first, jpeg()), "kept");
  assert.deepEqual(await lapses.frames(first), [5, 6]);
});

test("tidying drops the timelapse of any print the hub no longer has, forgetting drops them all, and the count is of what's really on disk", async () => {
  const { lapses, fresh, files, dir } = await made();
  for (const id of [first, second, third]) for (const layer of [1, 2]) await lapses.layer(id, layer, 2, fresh(100));
  assert.deepEqual(await lapses.kept().then((held) => [held.items, held.frames, held.bytes, typeof held.oldest]), [3, 6, 600, "string"]);
  assert.deepEqual(await lapses.tidy(new Set([second])), [first, third]);
  assert.deepEqual(await files(), [lapseFileOf(second, 1), lapseFileOf(second, 2)]);
  await writeFile(join(dir, lapseFolder, "stray.txt"), "x");
  await symlink("/etc/hostname", join(dir, lapseFolder, lapseFileOf(third, 1)));
  assert.equal(await lapses.read(third, 1), null, "a planted link is never followed");
  assert.deepEqual(await lapses.kept().then((held) => [held.items, held.frames]), [1, 2]);
  await lapses.forget();
  assert.deepEqual([await lapses.frames(second), (await lapses.kept()).items], [[], 0]);
  assert.equal(await lapses.layer(second, 3, 3, fresh()), "kept", "a print that's still running starts keeping again");
});

test("a timelapse picture that won't delete is said, never counted as gone, and goes when it's tidied again", async () => {
  const { lapses, fresh, files } = await made();
  for (const id of [first, second]) for (const layer of [1, 2]) await lapses.layer(id, layer, 2, fresh(100));
  const { remove } = lapses.store;
  lapses.store.remove = (name) => (name === lapseFileOf(first, 1) ? Promise.reject(Object.assign(new Error("not allowed"), { code: "EACCES" })) : remove(name));
  await assert.rejects(lapses.tidy(new Set()), /couldn't be deleted/);
  assert.deepEqual([await files(), await lapses.frames(first), await lapses.frames(second)], [[lapseFileOf(first, 1)], [1], []]);
  lapses.store.remove = remove;
  assert.deepEqual([await lapses.tidy(new Set()), await files()], [[first], []]);
});
