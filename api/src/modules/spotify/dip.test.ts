import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { SpotifyProblem } from "./auth.js";
import type { Device, Playing } from "./client.js";
import { cantTurnMs, createDip, dipFile, dipKeptMs, dipLeaseMs, dipLines, dipLockedCheckMs, dipLockedWriteMs, dipMostMs, dipRetryMs, dippedTo, readDipNote, type After } from "./dip.js";

type Speaker = { volume: number | null; supportsVolume: boolean; restricted: boolean };

function clock() {
  let at = 1_800_000_000_000;
  const timers = new Set<{ due: number; work: () => void }>();
  const after: After = (ms, work) => {
    const one = { due: at + ms, work };
    timers.add(one);
    return () => void timers.delete(one);
  };
  return {
    now: () => at,
    after,
    pass(ms: number) {
      at += ms;
      for (const one of [...timers].sort((a, b) => a.due - b.due)) {
        if (one.due > at || !timers.has(one)) continue;
        timers.delete(one);
        one.work();
      }
    },
    waiting: () => timers.size,
  };
}

function room() {
  const speakers = new Map<string, Speaker>([["kitchen", { volume: 60, supportsVolume: true, restricted: false }]]);
  const state = { active: "kitchen" as string | null, playing: true };
  const calls: string[] = [];
  const fail: { playing?: Error; devices?: Error; volume?: Error } = {};
  const slow: { playing?: Promise<void>; devices?: Promise<void>; volume?: Promise<void> } = {};
  const seenOnDisk: boolean[] = [];
  let dir = "";
  const shape = (id: string, speaker: Speaker): Device => ({ id, name: id, type: "speaker", active: id === state.active, volumePercent: speaker.volume, supportsVolume: speaker.supportsVolume, restricted: speaker.restricted, privateSession: false });
  const client = {
    async playing(): Promise<Playing> {
      calls.push("playing");
      await slow.playing;
      if (fail.playing !== undefined) throw fail.playing;
      const speaker = state.active === null ? undefined : speakers.get(state.active);
      return { active: speaker !== undefined, playing: state.playing, item: null, progressMs: null, device: speaker === undefined || state.active === null ? null : shape(state.active, speaker), shuffle: null, repeat: null, context: null };
    },
    async devices() {
      calls.push("devices");
      await slow.devices;
      if (fail.devices !== undefined) throw fail.devices;
      return { devices: [...speakers].map(([id, speaker]) => shape(id, speaker)) };
    },
    async volume(percent: number, device: string | undefined) {
      calls.push(`volume ${percent} ${device}`);
      seenOnDisk.push(existsSync(join(dir, dipFile)));
      await slow.volume;
      if (fail.volume !== undefined) throw fail.volume;
      const speaker = speakers.get(device ?? state.active ?? "");
      if (speaker !== undefined) speaker.volume = percent;
      return { done: true as const };
    },
  };
  return { speakers, state, calls, fail, slow, seenOnDisk, client, setDir: (to: string) => (dir = to) };
}

async function setUp(options: { dir?: string; existing?: string; locked?: () => boolean } = {}) {
  const dir = options.dir ?? (await mkdtemp(join(tmpdir(), "dip-")));
  if (options.existing !== undefined) await writeFile(join(dir, dipFile), options.existing);
  const time = clock();
  const music = room();
  music.setDir(dir);
  const lines: string[] = [];
  const dip = createDip({ client: music.client, dir, now: time.now, after: time.after, log: (line) => lines.push(line), locked: options.locked });
  return { dir, time, music, dip, lines, file: join(dir, dipFile) };
}

function tick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 20));
}

function gate() {
  let open = () => {};
  const shut = new Promise<void>((resolve) => (open = resolve));
  return { shut, open };
}

test("the dip is a third of the volume, and only when that's a real change", () => {
  assert.equal(dippedTo(60), 18);
  assert.equal(dippedTo(100), 30);
  assert.equal(dippedTo(6), 2);
  assert.equal(dippedTo(5), null);
  assert.equal(dippedTo(0), null);
});

test("busy turns the music down after writing it down, and done puts it back exactly and forgets it", async () => {
  const { dip, music, file } = await setUp();
  dip.busy();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen"]);
  assert.deepEqual(music.seenOnDisk, [true]);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), { device: "kitchen", was: 60, dipped: 18, at: 1_800_000_000_000 });
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(dip.state().dipped, true);
  assert.equal(dip.state().line, dipLines.dipped);
  dip.release();
  await dip.settled();
  assert.deepEqual(music.calls.slice(2), ["devices", "volume 60 kitchen"]);
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  assert.equal(existsSync(file), false);
  assert.deepEqual(dip.state(), { dipped: false, line: dipLines["put back"], at: new Date(1_800_000_000_000).toISOString() });
});

test("renewals keep it down without asking Spotify again, and nothing goes back while they come", async () => {
  const { dip, music, time } = await setUp();
  dip.busy();
  await dip.settled();
  for (let i = 0; i < 6; i++) {
    time.pass(dipLeaseMs - 1_000);
    dip.busy();
    await dip.settled();
  }
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen"]);
  assert.equal(music.speakers.get("kitchen")?.volume, 18);
});

test("Jarvis dying mid-dip: once his lease runs out, the hub puts the music back by itself", async () => {
  const { dip, music, time, file } = await setUp();
  dip.busy();
  await dip.settled();
  time.pass(dipLeaseMs - 1);
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 18);
  time.pass(1);
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  assert.equal(existsSync(file), false);
});

test("the API restarting mid-dip: the next start finds the note and puts the music back without being asked", async () => {
  const first = await setUp();
  first.dip.busy();
  await first.dip.settled();
  first.dip.close();
  assert.equal(first.music.speakers.get("kitchen")?.volume, 18);
  const second = await setUp({ dir: first.dir });
  second.music.speakers.set("kitchen", { volume: 18, supportsVolume: true, restricted: false });
  await second.dip.settled();
  assert.deepEqual(second.music.calls, ["devices", "volume 60 kitchen"]);
  assert.equal(existsSync(second.file), false);
});

test("a note older than an hour isn't put back, and a damaged one is moved aside, both without asking Spotify", async () => {
  const old = await setUp({ existing: JSON.stringify({ device: "kitchen", was: 60, dipped: 18, at: 1_800_000_000_000 - dipKeptMs - 1 }) });
  await old.dip.settled();
  assert.deepEqual(old.music.calls, []);
  assert.equal(existsSync(old.file), false);
  assert.equal(old.dip.state().line, dipLines["gave up"]);
  for (const bad of ["{", JSON.stringify({ device: "kitchen", was: 18, dipped: 60, at: 1 }), JSON.stringify({ device: "kitchen", was: 60, dipped: 18, at: 1, extra: true }), JSON.stringify({ device: "a b", was: 60, dipped: 18, at: 1 })]) {
    const damaged = await setUp({ existing: bad });
    await damaged.dip.settled();
    assert.deepEqual(damaged.music.calls, [], bad);
    assert.equal(existsSync(damaged.file), false, bad);
    assert.equal(await readFile(`${damaged.file}.bad`, "utf8"), bad);
    damaged.dip.busy();
    await damaged.dip.settled();
    assert.deepEqual(damaged.music.calls, ["playing", "volume 18 kitchen"], bad);
  }
  assert.equal(readDipNote(JSON.stringify({ device: "kitchen", was: 60, dipped: 18, at: 5 }))?.was, 60);
});

test("Phil turning it up or down on the speaker while it's dipped: his wins, nothing is put back over it", async () => {
  const { dip, music, file } = await setUp();
  dip.busy();
  await dip.settled();
  music.speakers.get("kitchen")!.volume = 45;
  dip.release();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen", "devices"]);
  assert.equal(music.speakers.get("kitchen")?.volume, 45);
  assert.equal(existsSync(file), false);
  assert.equal(dip.state().line, dipLines.yours);
});

test("a speaker that rounds the volume a little still counts as dipped and goes back", async () => {
  const { dip, music } = await setUp();
  dip.busy();
  await dip.settled();
  music.speakers.get("kitchen")!.volume = 20;
  dip.release();
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
});

test("Phil setting the volume through the hub while it's dipped: his level is what it goes back to, or stays if his came last", async () => {
  const landedFirst = await setUp();
  landedFirst.dip.busy();
  await landedFirst.dip.settled();
  landedFirst.dip.changed(35, "kitchen");
  landedFirst.dip.release();
  await landedFirst.dip.settled();
  assert.equal(landedFirst.music.speakers.get("kitchen")?.volume, 35);

  const landedLast = await setUp();
  landedLast.dip.busy();
  await landedLast.dip.settled();
  landedLast.dip.changed(35, "kitchen");
  landedLast.music.speakers.get("kitchen")!.volume = 35;
  landedLast.dip.release();
  await landedLast.dip.settled();
  assert.deepEqual(landedLast.music.calls, ["playing", "volume 18 kitchen", "devices"]);
  assert.equal(landedLast.music.speakers.get("kitchen")?.volume, 35);
  assert.equal(landedLast.dip.state().line, dipLines.yours);

  const unnamed = await setUp();
  unnamed.dip.busy();
  await unnamed.dip.settled();
  unnamed.dip.changed(35, undefined);
  unnamed.music.speakers.get("kitchen")!.volume = 35;
  unnamed.dip.release();
  await unnamed.dip.settled();
  assert.equal(unnamed.music.speakers.get("kitchen")?.volume, 35);
  assert.equal(JSON.stringify(unnamed.music.calls), JSON.stringify(["playing", "volume 18 kitchen", "devices"]));

  const lower = await setUp();
  lower.dip.busy();
  await lower.dip.settled();
  lower.dip.changed(10, "kitchen");
  lower.music.speakers.get("kitchen")!.volume = 10;
  await lower.dip.settled();
  assert.equal(existsSync(lower.file), false);
  assert.equal(lower.dip.state().line, dipLines.yours);
  lower.dip.release();
  await lower.dip.settled();
  assert.deepEqual(lower.music.calls, ["playing", "volume 18 kitchen"]);
  assert.equal(lower.music.speakers.get("kitchen")?.volume, 10);

  const elsewhere = await setUp();
  elsewhere.dip.busy();
  await elsewhere.dip.settled();
  elsewhere.dip.changed(35, "phone");
  elsewhere.dip.release();
  await elsewhere.dip.settled();
  assert.equal(elsewhere.music.speakers.get("kitchen")?.volume, 60);
});

test("Phil setting the volume through the hub without naming a speaker is about the one that's dipped", async () => {
  const { dip, music } = await setUp();
  dip.busy();
  await dip.settled();
  dip.changed(35, undefined);
  dip.release();
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 35);
});

test("Phil setting the volume through the hub before the dip lands: the dip doesn't happen", async () => {
  const { dip, music } = await setUp();
  const hold = gate();
  music.slow.playing = hold.shut;
  dip.busy();
  await tick();
  assert.deepEqual(music.calls, ["playing"]);
  dip.changed(40, undefined);
  hold.open();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing"]);
});

test("a speaker that can't be turned down from here is left alone, and one that refuses isn't asked again for an hour", async () => {
  const fixed = await setUp();
  fixed.music.speakers.get("kitchen")!.supportsVolume = false;
  fixed.dip.busy();
  await fixed.dip.settled();
  fixed.dip.release();
  await fixed.dip.settled();
  assert.deepEqual(fixed.music.calls, ["playing"]);
  assert.equal(fixed.dip.state().line, dipLines["can't turn"]);
  assert.equal(existsSync(fixed.file), false);

  for (const shape of [{ restricted: true }, { volume: null }]) {
    const other = await setUp();
    Object.assign(other.music.speakers.get("kitchen")!, shape);
    other.dip.busy();
    await other.dip.settled();
    assert.deepEqual(other.music.calls, ["playing"], JSON.stringify(shape));
  }

  const refuses = await setUp();
  refuses.music.fail.volume = new SpotifyProblem(403, "Spotify refused it: that device's volume can't be set");
  refuses.dip.busy();
  await refuses.dip.settled();
  assert.equal(existsSync(refuses.file), false);
  assert.equal(refuses.dip.state().dipped, false);
  refuses.dip.release();
  await refuses.dip.settled();
  refuses.dip.busy();
  await refuses.dip.settled();
  refuses.dip.release();
  await refuses.dip.settled();
  assert.deepEqual(refuses.music.calls, ["playing", "volume 18 kitchen", "playing"]);
  refuses.time.pass(cantTurnMs + 1);
  refuses.dip.busy();
  await refuses.dip.settled();
  assert.deepEqual(refuses.music.calls.slice(3), ["playing", "volume 18 kitchen"]);
});

test("nothing playing, nothing signed in or no device: nothing is turned down", async () => {
  const paused = await setUp();
  paused.music.state.playing = false;
  paused.dip.busy();
  await paused.dip.settled();
  assert.deepEqual(paused.music.calls, ["playing"]);
  assert.equal(paused.dip.state().line, dipLines.none);

  const signedOut = await setUp();
  signedOut.music.fail.playing = new SpotifyProblem(409, "Spotify isn't signed in");
  signedOut.dip.busy();
  await signedOut.dip.settled();
  assert.deepEqual(signedOut.music.calls, ["playing"]);
  assert.equal(signedOut.dip.state().line, dipLines.none);

  const idle = await setUp();
  idle.music.state.active = null;
  idle.dip.busy();
  await idle.dip.settled();
  assert.deepEqual(idle.music.calls, ["playing"]);
});

test("Spotify answering slowly: a dip that's still asking when Jarvis is done never turns anything down", async () => {
  const { dip, music, file } = await setUp();
  const hold = gate();
  music.slow.playing = hold.shut;
  dip.busy();
  await tick();
  assert.deepEqual(music.calls, ["playing"]);
  dip.release();
  hold.open();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing"]);
  assert.equal(existsSync(file), false);
});

test("a slow turn-down that lands after Jarvis is done is still put back", async () => {
  const { dip, music, file } = await setUp();
  const hold = gate();
  music.slow.volume = hold.shut;
  dip.busy();
  await tick();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen"]);
  dip.release();
  music.slow.volume = undefined;
  hold.open();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen", "devices", "volume 60 kitchen"]);
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  assert.equal(existsSync(file), false);
});

test("a turn-down Spotify never answered is checked, and put back only if it landed", async () => {
  const { dip, music } = await setUp();
  music.fail.volume = new SpotifyProblem(502, "Spotify had a problem (502)");
  dip.busy();
  await dip.settled();
  assert.equal(dip.state().line, dipLines.unreached);
  music.fail.volume = undefined;
  dip.release();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen", "devices"]);
  assert.equal(dip.state().line, dipLines["already back"]);
});

test("putting it back when Spotify doesn't answer: kept written down and tried again until it works", async () => {
  const { dip, music, time, file } = await setUp();
  dip.busy();
  await dip.settled();
  music.fail.devices = new SpotifyProblem(502, "Spotify had a problem (502)");
  dip.release();
  await dip.settled();
  assert.equal(dip.state().line, dipLines["trying again"]);
  assert.equal(existsSync(file), true);
  time.pass(dipRetryMs);
  await dip.settled();
  music.fail.devices = undefined;
  music.fail.volume = new SpotifyProblem(429, "Spotify asked the hub to wait", 120);
  time.pass(dipRetryMs);
  await dip.settled();
  music.fail.volume = undefined;
  time.pass(dipRetryMs);
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 18);
  time.pass(120_000 - dipRetryMs);
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  assert.equal(existsSync(file), false);
  assert.equal(time.waiting(), 0);
});

test("two dips overlapping never stack: a new one waits for the last to be put back, and none starts over one still written down", async () => {
  const slowBack = await setUp();
  slowBack.dip.busy();
  await slowBack.dip.settled();
  const hold = gate();
  slowBack.music.slow.devices = hold.shut;
  slowBack.dip.release();
  slowBack.dip.busy();
  hold.open();
  await slowBack.dip.settled();
  assert.deepEqual(slowBack.music.calls, ["playing", "volume 18 kitchen", "devices", "volume 60 kitchen", "playing", "volume 18 kitchen"]);
  slowBack.dip.release();
  await slowBack.dip.settled();
  assert.equal(slowBack.music.speakers.get("kitchen")?.volume, 60);

  const stuck = await setUp();
  stuck.dip.busy();
  await stuck.dip.settled();
  stuck.music.fail.devices = new Error("socket hang up");
  stuck.dip.release();
  await stuck.dip.settled();
  stuck.dip.busy();
  await stuck.dip.settled();
  assert.deepEqual(stuck.music.calls, ["playing", "volume 18 kitchen", "devices"]);
  stuck.music.fail.devices = undefined;
  stuck.dip.release();
  await stuck.dip.settled();
  assert.equal(stuck.music.speakers.get("kitchen")?.volume, 60);
});

test("the device changing mid-dip: the speaker that was turned down goes back up, the new one is left alone", async () => {
  const { dip, music } = await setUp();
  music.speakers.set("phone", { volume: 80, supportsVolume: true, restricted: false });
  dip.busy();
  await dip.settled();
  music.state.active = "phone";
  dip.release();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen", "devices", "volume 60 kitchen"]);
  assert.equal(music.speakers.get("phone")?.volume, 80);
});

test("a speaker that left Spotify is put back if it comes back within the hour, and given up on after", async () => {
  const back = await setUp();
  back.dip.busy();
  await back.dip.settled();
  const kitchen = back.music.speakers.get("kitchen")!;
  back.music.speakers.delete("kitchen");
  back.dip.release();
  await back.dip.settled();
  assert.equal(back.dip.state().line, dipLines.away);
  back.music.speakers.set("kitchen", kitchen);
  back.time.pass(dipRetryMs);
  await back.dip.settled();
  assert.equal(kitchen.volume, 60);

  const gone = await setUp();
  gone.dip.busy();
  await gone.dip.settled();
  gone.music.speakers.delete("kitchen");
  gone.dip.release();
  await gone.dip.settled();
  for (let i = 0; i <= dipKeptMs / dipRetryMs; i++) {
    gone.time.pass(dipRetryMs);
    await gone.dip.settled();
  }
  assert.equal(gone.dip.state().line, dipLines["gave up"]);
  assert.equal(existsSync(gone.file), false);
  assert.equal(gone.time.waiting(), 0);

  const refused = await setUp();
  refused.dip.busy();
  await refused.dip.settled();
  refused.music.fail.volume = new SpotifyProblem(404, "Spotify couldn't find that");
  refused.dip.release();
  await refused.dip.settled();
  assert.equal(refused.dip.state().line, dipLines.gone);
  assert.equal(existsSync(refused.file), false);
});

test("a dip held for ten minutes goes back even while he says he's busy, and waits for a quiet moment before the next", async () => {
  const { dip, music, time } = await setUp();
  dip.busy();
  await dip.settled();
  for (let at = 0; at < dipMostMs; at += 10_000) {
    time.pass(10_000);
    dip.busy();
    await dip.settled();
  }
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  time.pass(10_000);
  dip.busy();
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 60);
  dip.release();
  dip.busy();
  await dip.settled();
  assert.equal(music.speakers.get("kitchen")?.volume, 18);
});

test("a note that can't be written means the music isn't turned down", async () => {
  const dir = await mkdtemp(join(tmpdir(), "dip-"));
  await rm(dir, { recursive: true });
  const { dip, music } = await setUp({ dir });
  dip.busy();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing"]);
  assert.equal(dip.state().line, dipLines["not written"]);
});

test("its log lines are fixed words, never a device's id or name", async () => {
  const { dip, lines } = await setUp();
  dip.busy();
  await dip.settled();
  dip.release();
  await dip.settled();
  assert.ok(lines.length >= 2);
  for (const line of lines) assert.doesNotMatch(line, /kitchen/);
});

test("a lockdown holds the put-back without asking Spotify or counting the hour, and the music goes back once it's undone", async () => {
  const quiet = await setUp({ locked: () => true });
  quiet.dip.busy();
  await quiet.dip.settled();
  quiet.dip.release();
  await quiet.dip.settled();
  assert.deepEqual(quiet.music.calls, []);

  let shut = false;
  const { dip, music, time, file, dir } = await setUp({ locked: () => shut });
  dip.busy();
  await dip.settled();
  shut = true;
  dip.release();
  await dip.settled();
  assert.equal(dip.state().line, dipLines.locked);
  for (let at = 0; at < dipKeptMs * 3; at += dipLockedCheckMs) {
    time.pass(dipLockedCheckMs);
    await dip.settled();
  }
  dip.busy();
  await dip.settled();
  dip.release();
  await dip.settled();
  assert.deepEqual(music.calls, ["playing", "volume 18 kitchen"]);
  assert.equal(existsSync(file), true);
  const written = JSON.parse(await readFile(file, "utf8")) as { at: number };
  assert.ok(time.now() - written.at <= dipLockedWriteMs + dipLockedCheckMs);
  assert.equal(dip.state().line, dipLines.locked);
  shut = false;
  time.pass(dipLockedCheckMs);
  await dip.settled();
  assert.deepEqual(music.calls.slice(2), ["devices", "volume 60 kitchen"]);
  assert.equal(existsSync(file), false);
  dip.close();

  const restarted = await setUp({ dir, locked: () => true });
  await writeFile(join(dir, dipFile), JSON.stringify({ device: "kitchen", was: 60, dipped: 18, at: restarted.time.now() - dipKeptMs * 2 }));
  const again = createDip({ client: restarted.music.client, dir, now: restarted.time.now, after: restarted.time.after, locked: () => shut });
  shut = true;
  await again.settled();
  restarted.music.speakers.get("kitchen")!.volume = 18;
  shut = false;
  restarted.time.pass(dipLockedCheckMs);
  await again.settled();
  assert.equal(restarted.music.speakers.get("kitchen")?.volume, 60);
});
