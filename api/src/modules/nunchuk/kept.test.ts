import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createKeptChoice, createKeptExtras } from "./kept.js";
import { nextPin, noExtras, readChoice, readPut, usualChoice } from "./sets.js";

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

test("what the extra buttons do is in a file of its own, so a hub from before them still reads the first one", async () => {
  const dir = await mkdtemp(join(tmpdir(), "nunchuk-"));
  const file = join(dir, "nunchuk.json");
  await createKeptChoice({ file }).set({ pin: "music", steer: "stick" });
  const first = createKeptExtras({ file });
  await first.load();
  assert.deepEqual(first.now(), noExtras);
  assert.equal(await first.set(["stop", "none", "next-set", "none"]), "saved");
  assert.deepEqual([await readFile(file, "utf8"), await readFile(join(dir, "nunchuk-extras.json"), "utf8")], ['{"pin":"music","steer":"stick"}\n', '["stop","none","next-set","none"]\n']);
  const lines: string[] = [];
  const again = createKeptExtras({ file, note: (line) => lines.push(line) });
  await again.load();
  assert.deepEqual([again.now(), lines], [["stop", "none", "next-set", "none"], []]);
  await writeFile(join(dir, "nunchuk-extras.json"), '["stop"]');
  const damaged = createKeptExtras({ file, note: (line) => lines.push(line) });
  await damaged.load();
  assert.deepEqual([damaged.now(), lines.length], [noExtras, 1]);
});

test("the phone sends the pin and the steering, or the four extras, and nothing between", () => {
  assert.deepEqual(readPut({ pin: "auto", steer: "stick" }), { choice: { pin: "auto", steer: "stick" } });
  assert.deepEqual(readPut({ extras: ["stop", "none", "none", "home"] }), { extras: ["stop", "none", "none", "home"] });
  for (const bad of [null, [], {}, { extras: [] }, { extras: ["stop"] }, { extras: ["stop", "none", "none", "yes"] }, { extras: ["stop", "none", "none", "none", "none"] }, { extras: "stop" }, { pin: "auto", steer: "tilt", extras: noExtras }]) assert.equal(readPut(bad), null, JSON.stringify(bad));
});

test("changing set goes round the ones that are there and back to following the screen", () => {
  const round = (has: Parameters<typeof nextPin>[1]) => {
    const seen = [nextPin("auto", has)];
    while (seen.at(-1) !== "auto") seen.push(nextPin(seen.at(-1) ?? "auto", has));
    return seen;
  };
  assert.deepEqual(round({ music: true, lights: true, pointer: true }), ["menus", "music", "lights", "pointer", "auto"]);
  assert.deepEqual(round({ music: false, lights: false, pointer: false }), ["menus", "auto"]);
  assert.equal(nextPin("lights", { music: true, lights: false, pointer: true }), "auto", "a pin on something that's gone");
});

test("a choice has an exact shape", () => {
  assert.deepEqual(readChoice({ pin: "auto", steer: "stick" }), { pin: "auto", steer: "stick" });
  for (const bad of [null, [], {}, { pin: "auto" }, { pin: "robot", steer: "tilt" }, { pin: "auto", steer: "both" }, { pin: "auto", steer: "tilt", more: 1 }]) assert.equal(readChoice(bad), null, JSON.stringify(bad));
});
