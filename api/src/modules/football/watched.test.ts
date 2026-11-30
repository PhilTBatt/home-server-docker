import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createWatchedStore, readWatchedFile, WatchedFileBad, watchedFile } from "./watched.js";

test("the file is only ids and a time, read strictly", () => {
  assert.equal(watchedFile, "/data/football/watched.json");
  assert.deepEqual(readWatchedFile('{"at":"2026-11-28T19:00:00.000Z","ids":[1,2]}'), { ids: new Set([1, 2]), at: "2026-11-28T19:00:00.000Z" });
  for (const bad of ["", "[]", "{}", '{"at":"soon","ids":[]}', '{"at":"2026-11-28T19:00:00.000Z","ids":["1"]}', '{"at":"2026-11-28T19:00:00.000Z","ids":[0]}', '{"at":"2026-11-28T19:00:00.000Z","ids":[1],"names":["x"]}', `{"at":"2026-11-28T19:00:00.000Z","ids":[${Array.from({ length: 501 }, (_, i) => i + 1).join(",")}]}`]) assert.equal(readWatchedFile(bad), null, bad.slice(0, 60));
});

test("with no file nothing is watched; adding saves the ids and the time, mode 600 in a 700 folder, and keeps the newest 500", async () => {
  const folder = await mkdtemp(join(tmpdir(), "football-"));
  const file = join(folder, "football", "watched.json");
  const store = createWatchedStore({ file });
  assert.deepEqual(await store.load(), { ids: new Set(), at: null });
  const after = await store.add([3, 1], new Date("2026-11-28T19:00:00.000Z"));
  assert.deepEqual(after, { ids: new Set([3, 1]), at: "2026-11-28T19:00:00.000Z" });
  assert.equal(await readFile(file, "utf8"), '{"at":"2026-11-28T19:00:00.000Z","ids":[3,1]}\n');
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal((await stat(join(folder, "football"))).mode & 0o777, 0o700);
  await store.add(Array.from({ length: 600 }, (_, i) => i + 10), new Date("2026-11-29T19:00:00.000Z"));
  const kept = await createWatchedStore({ file }).load();
  assert.deepEqual([kept.ids.size, kept.ids.has(3), kept.ids.has(609), kept.at], [500, false, true, "2026-11-29T19:00:00.000Z"]);
});

test("a bad file keeps everything hidden and is never written over", async () => {
  const folder = await mkdtemp(join(tmpdir(), "football-"));
  const file = join(folder, "watched.json");
  await writeFile(file, "nonsense");
  const notes: unknown[] = [];
  const store = createWatchedStore({ file, note: (facts) => notes.push(facts) });
  assert.deepEqual(await store.load(), { ids: new Set(), at: null });
  await assert.rejects(store.add([1], new Date()), WatchedFileBad);
  assert.equal(await readFile(file, "utf8"), "nonsense");
  assert.deepEqual(notes, [{ event: "bad file" }]);
});
