import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyWord, fileVolumes, levelFor, noVolumes, quietLevel, readVolumes, tellVolumes, volumeWordIn } from "./volumes.js";

test("his own volume words, apart from the music's", () => {
  for (const said of ["Hey Jarvis, quieter", "You're too loud.", "Turn yourself down"]) assert.deepEqual(volumeWordIn(said), { kind: "step", by: -10 }, said);
  for (const said of ["Louder", "Speak up.", "I can't hear you"]) assert.deepEqual(volumeWordIn(said), { kind: "step", by: 10 }, said);
  assert.deepEqual(volumeWordIn("Quiet mode on"), { kind: "quiet", on: true });
  assert.deepEqual(volumeWordIn("Quiet mode off."), { kind: "quiet", on: false });
  assert.deepEqual(volumeWordIn("What's your volume?"), { kind: "tell" });
  assert.deepEqual(volumeWordIn("Set the alarm volume to 40"), { kind: "set", what: "morning", level: 40 });
  assert.deepEqual(volumeWordIn("morning volume 55 percent"), { kind: "set", what: "morning", level: 55 });
  assert.deepEqual(volumeWordIn("Set your volume to 60"), { kind: "set", what: "answers", level: 60 });
  assert.deepEqual(volumeWordIn("reminder volume 70"), { kind: "set", what: "alerts", level: 70 });
  for (const said of ["Set the music volume to 40", "volume 40", "stop", "be quiet", "quiet", "what's the weather"]) assert.equal(volumeWordIn(said), null, said);
});

test("each kind's level: the usual unless set, the morning 30 under it, and quiet mode caps all but the morning", () => {
  assert.equal(levelFor(noVolumes, "answers", 80), 80);
  assert.equal(levelFor(noVolumes, "alerts", 80), 80);
  assert.equal(levelFor(noVolumes, "morning", 80), 50);
  assert.equal(levelFor(noVolumes, "morning", 30), 10);
  const quiet = { ...noVolumes, quiet: true, morning: 70 };
  assert.equal(levelFor(quiet, "answers", 80), quietLevel);
  assert.equal(levelFor(quiet, "alerts", 80), quietLevel);
  assert.equal(levelFor(quiet, "morning", 80), 70, "the morning keeps its own");
  assert.equal(levelFor({ ...noVolumes, quiet: true, answers: 15 }, "answers", 80), 15, "never louder for quiet mode");
});

test("words change the levels, within 10 to 100, and say what they did", () => {
  assert.deepEqual(applyWord(noVolumes, { kind: "step", by: -10 }, 80), { volumes: { ...noVolumes, answers: 70 }, say: "Quieter: 70." });
  assert.deepEqual(applyWord({ ...noVolumes, answers: 100 }, { kind: "step", by: 10 }, 80), { volumes: { ...noVolumes, answers: 100 }, say: "That's as loud as I go, short of shouting." });
  assert.deepEqual(applyWord({ ...noVolumes, answers: 10 }, { kind: "step", by: -10 }, 80).say, "That's as quiet as I go, short of miming.");
  assert.deepEqual(applyWord({ ...noVolumes, quiet: true }, { kind: "step", by: 10 }, 80).volumes, { ...noVolumes, answers: 90 }, "a step ends quiet mode, from his usual level");
  assert.deepEqual(applyWord(noVolumes, { kind: "set", what: "morning", level: 40 }, 80), { volumes: { ...noVolumes, morning: 40 }, say: "The morning at 40." });
  assert.deepEqual(applyWord(noVolumes, { kind: "set", what: "alerts", level: 5 }, 80), { volumes: noVolumes, say: "Volumes go from 10 to 100." });
  assert.equal(applyWord(noVolumes, { kind: "quiet", on: true }, 80).volumes.quiet, true);
  assert.equal(tellVolumes({ ...noVolumes, morning: 40, quiet: true }, 80), "My voice 25, the morning 40, reminders and alerts 25, and quiet mode is on.");
});

test("a saved file is read back, and anything odd in it is ignored", async () => {
  assert.deepEqual(readVolumes({ answers: 70, morning: 5, alerts: "60", quiet: "yes" }), { answers: 70, morning: null, alerts: null, quiet: false });
  assert.deepEqual(readVolumes(null), noVolumes);
  const dir = await mkdtemp(join(tmpdir(), "volumes-"));
  const store = fileVolumes(join(dir, "volumes.json"));
  assert.deepEqual(await store.load(), noVolumes, "no file yet");
  await store.save({ answers: 60, morning: 40, alerts: null, quiet: true });
  assert.deepEqual(await store.load(), { answers: 60, morning: 40, alerts: null, quiet: true });
  assert.equal((await stat(join(dir, "volumes.json"))).mode & 0o777, 0o600);
  assert.ok((await readFile(join(dir, "volumes.json"), "utf8")).endsWith("\n"));
});
