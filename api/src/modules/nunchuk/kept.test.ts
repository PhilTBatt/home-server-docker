import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createKeptChoice } from "./kept.js";
import { readChoice, usualChoice } from "./sets.js";

test("what he picked is there after a restart, one that couldn't be saved changes nothing, and a file that can't be read starts as usual and says so", async () => {
  const file = join(await mkdtemp(join(tmpdir(), "nunchuk-")), "nunchuk.json");
  const first = createKeptChoice({ file });
  await first.load();
  assert.deepEqual(first.now(), usualChoice);
  assert.equal(await first.set({ pin: "music", steer: "stick" }), "saved");
  assert.equal(await readFile(file, "utf8"), '{"pin":"music","steer":"stick"}\n');
  const again = createKeptChoice({ file, save: async () => Promise.reject(new Error("full")) });
  await again.load();
  assert.deepEqual(again.now(), { pin: "music", steer: "stick" });
  assert.equal(await again.set({ ...usualChoice }), "not saved");
  assert.deepEqual(again.now(), { pin: "music", steer: "stick" });
  for (const text of ["{ broken", '{"pin":"robot","steer":"tilt"}', `{"pin":"auto","steer":"tilt"${" ".repeat(300)}}`]) {
    await writeFile(file, text);
    const lines: string[] = [];
    const damaged = createKeptChoice({ file, note: (line) => lines.push(line) });
    await damaged.load();
    assert.deepEqual([damaged.now(), lines.length], [usualChoice, 1], text);
  }
});

test("a choice has an exact shape", () => {
  assert.deepEqual(readChoice({ pin: "auto", steer: "stick" }), { pin: "auto", steer: "stick" });
  for (const bad of [null, [], {}, { pin: "auto" }, { pin: "robot", steer: "tilt" }, { pin: "auto", steer: "both" }, { pin: "auto", steer: "tilt", more: 1 }]) assert.equal(readChoice(bad), null, JSON.stringify(bad));
});
