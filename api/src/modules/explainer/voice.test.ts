import assert from "node:assert/strict";
import { mkdir, mkdtemp, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { explainerPersonal } from "./privacy.js";
import { builtInLines } from "./lines.js";
import { createExplanationStore } from "./store.js";
import { example, ids } from "./test-kit.js";
import { madeUpLines, wav } from "./voice-kit.js";
import { clipKey, clipKeyPattern, createFilmVoice, jarvisHereMs, mostClipBytes, soundMs, type FilmVoice } from "./voice.js";

const at = new Date("2026-12-28T12:00:00.000Z");
const one = "Example words one.";
const two = "Example words two.";
const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

async function made(more: { lineMs?: number; mostClips?: number; mostBytes?: number } = {}) {
  const dir = await mkdtemp(join(tmpdir(), "explainer-voice-"));
  const folder = join(dir, "explainer-clips");
  const file = join(dir, "explainer.json");
  const store = createExplanationStore({ file, newId: ids() });
  const voice = createFilmVoice({ store, folder, lines: madeUpLines, ...more });
  const kept = async () => (await readdir(folder).catch(() => [])).sort();
  return { dir, folder, file, store, voice, kept };
}

async function says(voice: FilmVoice, sound = wav()): Promise<string[]> {
  const said: string[] = [];
  for (let line = voice.take(); line !== null; line = voice.take()) {
    said.push(line.text);
    assert.equal(await voice.land(line.id, sound), "kept");
  }
  return said;
}

const files = (...words: string[]) => words.map((each) => `${clipKey(each)}.wav`).sort();

test("a sound is taken only as one plain kind of WAV, with its length worked out from its header", () => {
  assert.deepEqual([wav(200), wav(1000), wav(59_990), wav(500, { rate: 16_000 }), wav(500, { rate: 48_000 })].map((each) => soundMs(each, each.length)), [200, 1000, 59_990, 500, 500]);
  const good = wav();
  const changed = (change: (sound: Buffer) => void) => {
    const sound = Buffer.from(good);
    change(sound);
    return sound;
  };
  const wrong: Record<string, Buffer> = {
    "nothing": Buffer.alloc(0),
    "a header alone": wav(0),
    "too short": wav(199),
    "too long": wav(60_001),
    "two channels": wav(1000, { channels: 2 }),
    "eight bits": wav(1000, { bits: 8 }),
    "not PCM": wav(1000, { format: 3 }),
    "too slow a rate": wav(1000, { rate: 15_999 }),
    "too fast a rate": wav(1000, { rate: 48_001 }),
    "cut short": good.subarray(0, good.length - 2),
    "more on the end": Buffer.concat([good, Buffer.from("more")]),
    "another file's first bytes": changed((sound) => sound.write("RIFX", 0, "latin1")),
    "another kind inside": changed((sound) => sound.write("AVI ", 8, "latin1")),
    "a wrong whole length": changed((sound) => sound.writeUInt32LE(9, 4)),
    "a wrong length of sound": changed((sound) => sound.writeUInt32LE(8, 40)),
    "a wrong byte rate": changed((sound) => sound.writeUInt32LE(1, 28)),
    "a wrong step": changed((sound) => sound.writeUInt16LE(4, 32)),
    "a longer format block": changed((sound) => sound.writeUInt32LE(18, 16)),
    "no data": changed((sound) => sound.write("LIST", 36, "latin1")),
    "a page of words": Buffer.from(`<html>${"x".repeat(400)}</html>`),
  };
  for (const [what, sound] of Object.entries(wrong)) assert.equal(soundMs(sound, sound.length), null, what);
  assert.ok(wav(60_000, { rate: 48_000 }).length < mostClipBytes, "the longest there can be is under the most a clip may weigh");
});

test("each line of a saved film is asked for once, in order, made once, and kept under a name that comes from its words alone", async () => {
  const { voice, store, kept, folder } = await made();
  const saved = await store.add(example("Example film", [one, two, one, ""]), at);
  assert.deepEqual(await voice.view(saved.id, 0), { lines: { m1: null, m2: null, m3: null }, waiting: 0, jarvis: "away" }, "a moment that says nothing isn't in it");
  assert.equal(await voice.ask(saved.id), "asked");
  assert.equal(await voice.ask(saved.id), "asked");
  assert.equal((await voice.view(saved.id, 0))?.waiting, 2, "the same words twice are one line");
  const line = voice.take();
  assert.ok(line !== null && line.text === one && /^[0-9a-f]{16}$/.test(line.id));
  assert.equal(voice.take(), null, "one at a time");
  assert.equal(await voice.ask(saved.id), "asked", "the one in his hand isn't put in the queue again");
  assert.equal((await voice.view(saved.id, 0))?.waiting, 2, "the one being made still counts");
  assert.equal(await voice.land(line.id, wav(1500)), "kept");
  assert.equal(await voice.land(line.id, wav(1500)), "unknown", "only once");
  assert.deepEqual(await voice.view(saved.id, 0), { lines: { m1: { clip: clipKey(one), ms: 1500 }, m2: null, m3: { clip: clipKey(one), ms: 1500 } }, waiting: 1, jarvis: "away" });
  assert.deepEqual(await says(voice), [two]);
  assert.deepEqual(await kept(), files(one, two));
  assert.match(clipKey(one), clipKeyPattern);
  assert.notEqual(clipKey(one), clipKey(`${one} `), "the exact words");
  assert.equal((await stat(join(folder, `${clipKey(one)}.wav`))).mode & 0o777, 0o600);
  assert.equal(await voice.ask(saved.id), "asked");
  assert.equal(voice.take(), null, "nothing's made twice");
  assert.deepEqual(await voice.clip(clipKey(two)), wav());
  await writeFile(join(folder, "notes.wav"), wav());
  for (const key of ["../explainer.json", "notes", "", clipKey("never said"), `${clipKey(one)}.wav`]) assert.equal(await voice.clip(key), null, key);
});

test("the ready-made films' words come from the hub's own list, and nothing else that's sent is a film", async () => {
  const { voice, kept } = await made();
  assert.equal(await voice.ask("demo"), "asked");
  assert.deepEqual(await says(voice), ["Example ready-made one.", "Example ready-made two."]);
  assert.deepEqual(Object.keys((await voice.view("demo", 0))?.lines ?? {}), ["first", "second"]);
  assert.equal((await kept()).length, 2);
  for (const film of ["toString", "__proto__", "constructor", "Example words to say.", "0000000f", "", "demo "]) assert.deepEqual([await voice.ask(film), await voice.view(film, 0)], ["no film", null], film);
  assert.equal(voice.take(), null);
  assert.ok(Object.keys(builtInLines).length > 0);
});

test("after a restart the clips on disk are found again, with their lengths, and a damaged one is made again", async () => {
  const { voice, store, folder, kept } = await made();
  const saved = await store.add(example(), at);
  await voice.ask(saved.id);
  await says(voice, wav(2500));
  const again = createFilmVoice({ store, folder, lines: madeUpLines });
  assert.deepEqual((await again.view(saved.id, 0))?.lines, { m1: { clip: clipKey(one), ms: 2500 }, m2: { clip: clipKey(two), ms: 2500 } });
  await writeFile(join(folder, `${clipKey(one)}.wav`), "not a sound");
  const third = createFilmVoice({ store, folder, lines: madeUpLines });
  assert.equal((await third.view(saved.id, 0))?.lines.m1, null);
  await third.ask(saved.id);
  assert.deepEqual(await says(third), [one]);
  assert.equal((await kept()).length, 2);
});

test("clips no film uses any more go when a film is saved, removed or forgotten, and one another film still says, or a ready-made one's, stays", async () => {
  const { voice, store, file, kept } = await made();
  const saved = await store.add(example(), at);
  const other = await store.add(example("Example two", [two, "Example words three."]), at);
  for (const film of [saved.id, other.id, "demo"]) await voice.ask(film);
  assert.equal((await says(voice)).length, 5);
  const ready = ["Example ready-made one.", "Example ready-made two."];
  assert.deepEqual(await kept(), files(one, two, "Example words three.", ...ready));
  await store.save(saved.id, example("Example film", ["Example words changed.", two]), 1, at);
  assert.deepEqual(await kept(), files(two, "Example words three.", ...ready), "words that changed");
  await store.remove(other.id);
  assert.deepEqual(await kept(), files(two, ...ready), "a film removed");
  const row = explainerPersonal(store, file, voice);
  assert.equal((await row.count(at)).bytes, (await stat(file)).size + wav().length, "his films' clips are counted, the ready-made ones' aren't");
  assert.equal(await row.forget?.(at), "forgot");
  assert.deepEqual(await kept(), files(...ready), "all of them forgotten");
  assert.equal((await row.count(at)).bytes, (await stat(file)).size);
  await assert.rejects(async () => explainerPersonal(store, file, { ...voice, tidy: async () => { throw new Error("EACCES"); } }).forget?.(at), /EACCES/, "a clip that couldn't be removed is never answered as forgotten");
});

test("a line whose film changed before it was made isn't handed out, and one that changed while it was being made isn't kept", async () => {
  const { voice, store, kept } = await made();
  const saved = await store.add(example(), at);
  await voice.ask(saved.id);
  const line = voice.take();
  await store.save(saved.id, example("Example film", ["Example words changed."]), 1, at);
  assert.equal(voice.waiting(), 1, "only the one he has in hand");
  assert.equal(await voice.land(line?.id ?? "", wav()), "not wanted");
  assert.deepEqual([voice.take(), await kept()], [null, []]);
});

test("while the saved films can't be read no clip is thrown away, and a ready-made film's lines are still made", async () => {
  const { voice, store, file, folder, kept } = await made();
  const saved = await store.add(example(), at);
  await voice.ask(saved.id);
  await says(voice);
  await writeFile(file, "{ not json");
  const broken = createExplanationStore({ file });
  const after = createFilmVoice({ store: broken, folder, lines: madeUpLines });
  await assert.rejects(after.tidy());
  await after.ask("demo");
  assert.equal((await says(after)).length, 2);
  assert.equal((await kept()).length, 4);
});

test("a line nobody answers goes back once and is then let go until it's asked for again", async () => {
  const { voice, store } = await made({ lineMs: 20 });
  const saved = await store.add(example("Example film", [one]), at);
  await voice.ask(saved.id);
  const first = voice.take();
  await settle(40);
  assert.equal((await voice.view(saved.id, 0))?.waiting, 1, "back in the queue");
  assert.equal(await voice.land(first?.id ?? "", wav()), "unknown", "too late for the first go");
  const second = voice.take();
  assert.deepEqual([second?.text, second?.id === first?.id], [one, false]);
  await settle(40);
  assert.deepEqual([voice.take(), (await voice.view(saved.id, 0))?.waiting], [null, 0], "then it's let go");
  await voice.ask(saved.id);
  assert.equal(voice.take()?.text, one);
});

test("a line he couldn't make counts as a go, one put off while he's busy or has no voice doesn't, and what isn't a sound is a go too", async () => {
  const { voice, store, kept } = await made();
  const saved = await store.add(example("Example film", [one]), at);
  await voice.ask(saved.id);
  const take = () => voice.take()?.id ?? "";
  for (const why of ["busy", "busy", "no-speech", "busy"] as const) assert.equal(voice.fail(take(), why), true, why);
  assert.equal(voice.fail(take(), "failed"), true);
  const last = take();
  assert.match(last, /^[0-9a-f]{16}$/, "one more go");
  assert.equal(await voice.land(last, Buffer.from("not a sound")), "not a sound");
  assert.deepEqual([voice.take(), voice.fail(last, "failed"), await kept()], [null, false, []]);
});

test("what's put off keeps its place, and a line that failed goes to the back", async () => {
  const { voice, store } = await made();
  const saved = await store.add(example(), at);
  await voice.ask(saved.id);
  voice.fail(voice.take()?.id ?? "", "busy");
  const again = voice.take();
  assert.equal(again?.text, one);
  voice.fail(again?.id ?? "", "failed");
  assert.deepEqual(await says(voice), [two, one]);
});

test("when the folder's full it says so and takes nothing more, and never throws away a clip that's in use to make room", async () => {
  const { voice, store, kept, folder } = await made({ mostClips: 2 });
  const saved = await store.add(example("Example film", [one, two, "Example words three."]), at);
  assert.equal(await voice.ask(saved.id), "asked");
  for (const _ of [one, two]) assert.equal(await voice.land(voice.take()?.id ?? "", wav()), "kept");
  assert.equal(await voice.land(voice.take()?.id ?? "", wav()), "full");
  assert.deepEqual([voice.take(), await voice.ask(saved.id), await kept()], [null, "full", files(one, two)]);
  assert.equal(await voice.ask((await store.add(example("Example two", [one]), at)).id), "asked", "a film with every line made has nothing to ask for");
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, `${"a".repeat(32)}.wav`), wav());
  await store.save(saved.id, example("Example film", [one, "Example words three."]), 1, at);
  await writeFile(join(folder, `${"b".repeat(32)}.wav`), wav());
  assert.equal(await voice.ask(saved.id), "asked", "one no film uses makes way");
  assert.deepEqual([await says(voice), await kept()], [["Example words three."], files(one, "Example words three.")]);
  const heavy = await made({ mostBytes: mostClipBytes + 10 });
  const big = await heavy.store.add(example(), at);
  await heavy.voice.ask(big.id);
  assert.equal(await heavy.voice.land(heavy.voice.take()?.id ?? "", wav()), "kept");
  assert.equal(await heavy.voice.land(heavy.voice.take()?.id ?? "", wav()), "full", "counted by weight as well");
});

test("a clip that can't be written is a go, and nothing half-written counts as made", async () => {
  const { voice, store, folder } = await made();
  await writeFile(folder, "a file where the folder should be");
  const saved = await store.add(example("Example film", [one]), at);
  await assert.rejects(voice.ask(saved.id));
  const { voice: other, store: kept, folder: dir } = await made();
  const film = await kept.add(example("Example film", [one]), at);
  await other.ask(film.id);
  await writeFile(dir, "a file where the folder should be");
  assert.equal(await other.land(other.take()?.id ?? "", wav()), "not saved");
  assert.equal(other.waiting(), 1);
  assert.equal(await readFile(dir, "utf8"), "a file where the folder should be");
});

test("it says whether he's asked for work lately, and whether he has a voice", async () => {
  const { voice } = await made();
  const now = async (ms: number) => (await voice.view("demo", ms))?.jarvis;
  assert.equal(await now(0), "away");
  voice.seen(1_000);
  assert.deepEqual([await now(1_000), await now(1_000 + jarvisHereMs - 1), await now(1_000 + jarvisHereMs)], ["ready", "ready", "away"]);
  voice.told(false);
  assert.deepEqual([await now(1_000), await now(1_000 + jarvisHereMs)], ["voiceless", "away"]);
  voice.polling(true);
  assert.equal(await now(1_000 + jarvisHereMs * 5), "ready", "waiting on the hub counts, however long ago he started");
  voice.polling(false);
  await voice.ask("demo");
  voice.fail(voice.take()?.id ?? "", "no-speech");
  assert.equal(await now(1_000), "voiceless");
});

test("a lockdown empties the queue, so a line in hand is no longer wanted", async () => {
  const { voice, kept } = await made();
  await voice.ask("demo");
  const line = voice.take();
  voice.empty();
  assert.deepEqual([voice.waiting(), voice.take(), await voice.land(line?.id ?? "", wav()), await kept()], [0, null, "unknown", []]);
});

test("waiting for work ends when a line's asked for, when the time's up and when he goes", async () => {
  const { voice } = await made();
  const gone = new AbortController();
  const asked = voice.waitForWork(60_000, gone.signal);
  await voice.ask("demo");
  await asked;
  await voice.waitForWork(5, gone.signal);
  const left = voice.waitForWork(60_000, gone.signal);
  gone.abort();
  await left;
  await voice.waitForWork(60_000, gone.signal);
});
