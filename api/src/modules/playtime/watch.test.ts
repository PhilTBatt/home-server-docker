import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtemp, readFile, stat, truncate, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { steamOf, xboxOf } from "../games/stand-in.js";
import { createPlayTime, mostFileBytes, sessionsFile, type PlayTimeFacts } from "./watch.js";

test("each tick notes what's playing into a file only the API's user can read, and a new watcher picks the log up again", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "pt104-")), "playtime");
  let clock = Date.parse("2026-12-02T19:00:00.000Z");
  const logs: PlayTimeFacts[] = [];
  const readers = { steam: () => steamOf({ appid: 440, name: "Secret Game Name", since: "2026-12-02T18:55:00.000Z" }, [], [{ appid: 440, name: "Secret Game Name", minutes2Weeks: 30 }]), xbox: () => xboxOf(null) };
  const watcher = createPlayTime({ readers, folder, now: () => clock, log: (facts) => logs.push(facts) });
  await watcher.tick();
  clock += 5 * 60_000;
  await watcher.tick();
  const kept = JSON.parse(await readFile(join(folder, sessionsFile), "utf8"));
  assert.deepEqual(kept.sessions, [{ platform: "steam", id: "440", name: "Secret Game Name", start: "2026-12-02T18:55:00.000Z", end: "2026-12-02T19:05:00.000Z" }]);
  assert.equal((await stat(join(folder, sessionsFile))).mode & 0o777, 0o600);
  assert.equal((await stat(folder)).mode & 0o777, 0o700);
  assert.deepEqual(logs, [{ playing: 1, sessions: 1, saved: 1 }, { playing: 1, sessions: 1, saved: 1 }], "counts only, never a game's name");
  assert.ok(!JSON.stringify(logs).includes("Secret"));
  const view = watcher.view();
  assert.equal(view.week.minutes, 10);
  assert.deepEqual(view.check, [{ id: "440", name: "Secret Game Name", ours: 10, steam: 30 }]);
  assert.equal(view.playing?.name, "Secret Game Name");
  const again = createPlayTime({ readers: {}, folder, now: () => clock });
  await again.load();
  assert.equal(again.view().week.minutes, 10, "the log outlives a restart");
  await again.tick();
  assert.equal(again.view().week.minutes, 10, "nothing playing adds nothing");
});

test("a save that fails is counted, and a reader that throws is nothing playing", async () => {
  const folder = await mkdtemp(join(tmpdir(), "pt104-"));
  const logs: PlayTimeFacts[] = [];
  const watcher = createPlayTime({ readers: { steam: () => { throw new Error("broken"); }, xbox: () => xboxOf({ id: "1111111111", name: "Test Racer", since: null }) }, folder, now: () => Date.parse("2026-12-02T19:00:00.000Z"), log: (facts) => logs.push(facts), save: async () => { throw new Error("disk full"); } });
  await watcher.tick();
  assert.deepEqual(logs, [{ playing: 1, sessions: 1, saved: -1 }]);
  assert.equal(watcher.view().playing?.name, "Test Racer");
  assert.deepEqual(watcher.view().check, []);
  const none = createPlayTime({ readers: {}, folder: null });
  await none.tick();
  assert.equal(none.view().kept.sessions, 0);
});

test("after a kept file that's there but can't be read (broken, not a log, or too big) the watcher never saves over it, so a year isn't lost; a missing file is a fresh start", async () => {
  const readers = { xbox: () => xboxOf({ id: "1111111111", name: "Test Racer", since: null }) };
  const clock = () => Date.parse("2026-12-02T19:00:00.000Z");
  const big = await mkdtemp(join(tmpdir(), "pt104-"));
  await writeFile(join(big, sessionsFile), "");
  await truncate(join(big, sessionsFile), mostFileBytes + 1);
  for (const [text, folder] of [["{not json", await mkdtemp(join(tmpdir(), "pt104-"))], ['{"other":1}', await mkdtemp(join(tmpdir(), "pt104-"))], ["[]", await mkdtemp(join(tmpdir(), "pt104-"))], [null, big]] as const) {
    if (text !== null) await writeFile(join(folder, sessionsFile), text);
    const before = await readFile(join(folder, sessionsFile));
    const saves: string[] = [];
    const logs: PlayTimeFacts[] = [];
    const watcher = createPlayTime({ readers, folder, now: clock, log: (facts) => logs.push(facts), save: async (file) => void saves.push(file) });
    await watcher.tick();
    assert.deepEqual(saves, [], String(text));
    assert.deepEqual(logs, [{ playing: 1, sessions: 1, saved: -2 }], "the log says it was refused");
    assert.ok((await readFile(join(folder, sessionsFile))).equals(before));
    assert.equal(watcher.view().kept.sessions, 1, "it still counts in memory");
  }
  const fresh = await mkdtemp(join(tmpdir(), "pt104-"));
  const saves: string[] = [];
  await createPlayTime({ readers, folder: fresh, now: clock, save: async (file) => void saves.push(file) }).tick();
  assert.equal(saves.length, 1, "no file yet is fine");
});

test("forgetting play time removes its file and every session, and the next tick starts a fresh log", async () => {
  const folder = join(await mkdtemp(join(tmpdir(), "pt129-")), "playtime");
  let clock = Date.parse("2026-12-02T19:00:00.000Z");
  const readers = { steam: () => steamOf({ appid: 440, name: "Made-up Game", since: "2026-12-02T18:55:00.000Z" }), xbox: () => xboxOf(null) };
  const watcher = createPlayTime({ readers, folder, now: () => clock });
  await watcher.tick();
  assert.equal(watcher.view().kept.sessions, 1);
  await watcher.forget?.();
  await assert.rejects(stat(join(folder, sessionsFile)), /ENOENT/);
  assert.deepEqual(watcher.view().kept, { sessions: 0, from: null });
  const again = createPlayTime({ readers, folder, now: () => clock });
  await again.load();
  assert.equal(again.view().kept.sessions, 0, "a restart doesn't bring it back");
  clock += 5 * 60_000;
  await watcher.tick();
  assert.equal(watcher.view().kept.sessions, 1, "a game still being played is noted again, from when Steam says it started");
  assert.equal(watcher.view().kept.from, "2026-12-02T18:55:00.000Z");
});
