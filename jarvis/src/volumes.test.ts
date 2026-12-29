import assert from "node:assert/strict";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { applyWord, fileVolumes, levelFor, noVolumes, quietLevel, readVolumes, sameVolumes, tellVolumes, volumesBack, volumeWordIn, type Volumes } from "./volumes.js";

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
  assert.deepEqual(applyWord({ ...noVolumes, quiet: true }, { kind: "step", by: 10 }, 80).volumes, { ...noVolumes, answers: 90 }, "a step louder ends quiet mode, from his usual level");
  for (const [from, usual] of [[{ ...noVolumes, answers: 100, quiet: true, low: 15 }, 80], [{ ...noVolumes, quiet: true }, 100]] as [Volumes, number][]) assert.deepEqual(applyWord(from, { kind: "step", by: 10 }, usual), { volumes: { ...noVolumes, answers: 100 }, say: "Louder: 100." }, "a step louder ends quiet mode at the top of the range too");
  assert.deepEqual(applyWord({ ...noVolumes, quiet: true }, { kind: "step", by: -10 }, 80), { volumes: { ...noVolumes, quiet: true, low: 15 }, say: "Quieter: 15." }, "quieter in quiet mode is quieter still, and stays in it");
  assert.equal(applyWord({ ...noVolumes, answers: 10, quiet: true }, { kind: "step", by: -10 }, 80).say, "That's as quiet as I go, short of miming.");
  assert.deepEqual(applyWord(noVolumes, { kind: "set", what: "morning", level: 40 }, 80), { volumes: { ...noVolumes, morning: 40 }, say: "The morning at 40." });
  assert.deepEqual(applyWord(noVolumes, { kind: "set", what: "alerts", level: 5 }, 80), { volumes: noVolumes, say: "Volumes go from 10 to 100." });
  assert.equal(applyWord(noVolumes, { kind: "quiet", on: true }, 80).volumes.quiet, true);
  assert.equal(tellVolumes({ ...noVolumes, morning: 40, quiet: true }, 80), "My voice 25, the morning 40, reminders and alerts 25, and quiet mode is on.");
});

test("quieter in quiet mode lasts until quiet mode ends, and then his voice is back where you had it", () => {
  const said = (from: Volumes, ...words: string[]) => words.reduce((volumes, word) => applyWord(volumes, volumeWordIn(word) as Parameters<typeof applyWord>[1], 80).volumes, from);
  for (const [had, level] of [[noVolumes, 80], [{ ...noVolumes, answers: 60 }, 60]] as const) {
    const night = said(had, "quiet mode on", "quieter");
    assert.deepEqual([levelFor(night, "answers", 80), levelFor(night, "alerts", 80), night.quiet], [15, quietLevel, true]);
    assert.equal(levelFor(said(night, "quiet mode on"), "answers", 80), 15);
    assert.deepEqual(readVolumes(JSON.parse(JSON.stringify(night))), night, "through a restart too");
    assert.deepEqual(said(night, "normal volume"), had);
    assert.equal(levelFor(said(night, "louder"), "answers", 80), level + 10);
    assert.equal(levelFor(said(night, "set your volume to 20"), "answers", 80), 20);
    assert.equal(levelFor(said(night, "quieter", "quieter"), "answers", 80), 10);
  }
});

test("putting back one volume change leaves the ones made since, and one changed again since is left alone", () => {
  const first = { ...noVolumes, answers: 60 };
  const second = { ...first, morning: 40 };
  assert.deepEqual(volumesBack(second, noVolumes, first), { ...noVolumes, morning: 40 });
  assert.deepEqual(volumesBack(second, first, second), first);
  assert.equal(volumesBack({ ...second, answers: 70 }, noVolumes, first), null);
  const night = { ...first, quiet: true, low: 15 };
  assert.deepEqual(volumesBack(night, first, night), first, "quiet mode and how quiet go together");
  assert.ok(sameVolumes(first, { ...first }) && !sameVolumes(first, night));
});

test("a volume set in quiet mode says what it is for now", () => {
  const quiet = { ...noVolumes, quiet: true };
  assert.deepEqual(applyWord(quiet, { kind: "set", what: "answers", level: 60 }, 80), { volumes: { ...quiet, answers: 60 }, say: "My voice at 60 once quiet mode's off. It's 25 for now." });
  assert.equal(applyWord(quiet, { kind: "set", what: "answers", level: 20 }, 80).say, "My voice at 20.");
  assert.equal(applyWord(quiet, { kind: "set", what: "morning", level: 60 }, 80).say, "The morning at 60.");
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
