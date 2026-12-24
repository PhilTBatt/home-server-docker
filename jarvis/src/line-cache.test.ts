import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { speakerParts, type Speaker } from "./answer-speech.js";
import { readConfig } from "./config.js";
import { instantEngine, instantLineList, instantLinesDir, isInstantLine, lineKey, lineStore, sentencesOf, withInstantLines, type LineStore } from "./line-cache.js";
import type { Player } from "./player.js";
import { saidWith, sayingProperly } from "./said-properly.js";
import type { SaidWord } from "./said-words.js";
import { neverSayingWakePhrase, say, soundFor, type SpeechEngine } from "./speech.js";
import { speakingOnWall } from "./wall-voice.js";

const modeOf = async (path: string) => (await stat(path)).mode & 0o777;
const base = { ANTHROPIC_API_KEY: "sk-ant-test-key", JARVIS_LOG: "off" };

type FakeEngine = SpeechEngine & { asked: string[] };

function fakeEngine(byte: number, name = "Kokoro", rate = 24_000): FakeEngine {
  const asked: string[] = [];
  return {
    name,
    sampleRate: rate,
    splitsSentences: false,
    asked,
    async *speak(text) {
      for await (const piece of text) {
        const words = piece.trim();
        if (words === "") continue;
        asked.push(words);
        yield new Uint8Array(words.length * 2).fill(byte);
      }
    },
    async check() {},
  };
}

async function inTemp(job: (dir: string) => Promise<void>): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "lines-"));
  try {
    await job(join(root, "data", "instant-lines"));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

const said = (engine: SpeechEngine, text: string) => soundFor(engine, text, new AbortController().signal);
const kept = async (dir: string) => (await readdir(dir).catch(() => [] as string[])).filter((name) => name.endsWith(".pcm"));

test("a fixed line is made once through his voice, kept, and played from the store after that", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(7);
    const engine = withInstantLines(voice, { voice: "bm_george", speed: 1, store });
    const first = await said(engine, "Done.");
    await store.get("0".repeat(64));
    const second = await said(engine, "Done.");
    assert.deepEqual(voice.asked, ["Done."]);
    assert.deepEqual(second, first);
    assert.equal((await kept(dir)).length, 1);
  });
});

test("a voice that can change while he runs keeps each line under the voice it has then, and nothing made as it changed", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(7);
    let picked = "one";
    const engine = withInstantLines(voice, { voice: () => picked, speed: 1, store });
    await said(engine, "Done.");
    picked = "two";
    await said(engine, "Done.");
    await store.get("0".repeat(64));
    assert.equal((await kept(dir)).length, 2);
    picked = "one";
    await said(engine, "Done.");
    assert.equal(voice.asked.length, 2);
    const turning = withInstantLines({ ...voice, async *speak(text, signal) { picked = "four"; yield* voice.speak(text, signal); } }, { voice: () => picked, speed: 1, store });
    picked = "three";
    await said(turning, "Done.");
    await store.get("0".repeat(64));
    assert.equal((await kept(dir)).length, 2);
  });
});

test("a line with changing words is made live every time and never kept, even when it starts with a fixed line", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(3);
    const engine = withInstantLines(voice, { voice: "bm_george", speed: 1, store });
    for (const line of ["Timer set: 10 minutes.", "Timer set: 10 minutes.", "Done. Timer set for 10 minutes.", "Reminder: feed the made-up cat."]) await said(engine, line);
    await store.get("0".repeat(64));
    assert.equal(voice.asked.length, 4);
    assert.deepEqual(await kept(dir), []);
  });
});

test("only exact fixed lines count: no part of a line, other case or text from outside", () => {
  assert.equal(isInstantLine("Done."), true);
  for (const line of ["Done", "done.", "Done. ", "Done. And more.", "Reminder: Done.", "", "Looking that up. The weather in Testville."]) assert.equal(isInstantLine(line), false, line);
});

test("every sentence of every fixed line counts as it reaches his voice, none has numbers and no line is listed twice", () => {
  const lines = instantLineList();
  assert.ok(lines.length > 0);
  assert.equal(new Set(lines).size, lines.length);
  for (const line of lines) {
    assert.doesNotMatch(line, /\d/, line);
    const pieces = sentencesOf(line);
    assert.ok(pieces.length > 0, line);
    for (const piece of pieces) assert.equal(isInstantLine(piece), true, `${line}: ${piece}`);
  }
  assert.equal(isInstantLine("Ask me again."), true);
});

test("a different voice, speed or engine makes the line again instead of reusing another voice's sound", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const george = fakeEngine(1);
    await said(withInstantLines(george, { voice: "bm_george", speed: 1, store }), "Done.");
    const lewis = fakeEngine(2);
    const lewisSaid = await said(withInstantLines(lewis, { voice: "bm_lewis", speed: 1, store }), "Done.");
    const faster = fakeEngine(3);
    const fasterSaid = await said(withInstantLines(faster, { voice: "bm_george", speed: 1.2, store }), "Done.");
    const piper = fakeEngine(4, "Piper", 22_050);
    const piperSaid = await said(withInstantLines(piper, { voice: "bm_george", speed: 1, store }), "Done.");
    assert.deepEqual([lewis.asked, faster.asked, piper.asked], [["Done."], ["Done."], ["Done."]]);
    assert.deepEqual([lewisSaid[0], fasterSaid[0], piperSaid[0]], [2, 3, 4]);
    await store.get("0".repeat(64));
    assert.equal((await kept(dir)).length, 4);
    const key = (voice: string, speed: number) => lineKey({ engine: "Kokoro", voice, speed, rate: 24_000 }, "Done.");
    assert.equal(new Set([key("bm_george", 1), key("bm_lewis", 1), key("bm_george", 1.5), lineKey({ engine: "Piper", voice: "bm_george", speed: 1, rate: 24_000 }, "Done."), lineKey({ engine: "Kokoro", voice: "bm_george", speed: 1, rate: 22_050 }, "Done.")]).size, 5);
  });
});

test("kept lines are owner-only files in an owner-only folder, even if the folder was open before", async () => {
  await inTemp(async (dir) => {
    await mkdir(dir, { recursive: true, mode: 0o755 });
    await chmod(dir, 0o755);
    const store = lineStore(dir);
    await said(withInstantLines(fakeEngine(5), { voice: "bm_george", speed: 1, store }), "Done.");
    await store.get("0".repeat(64));
    const [file] = await kept(dir);
    assert.equal(await modeOf(join(dir, file)), 0o600);
    assert.equal(await modeOf(dir), 0o700);
  });
});

test("past the cap on count or bytes, the oldest kept lines go first", async () => {
  await inTemp(async (dir) => {
    const byCount = lineStore(dir, 2, 1_000_000);
    const keys = ["a", "b", "c"].map((letter) => letter.repeat(64));
    await byCount.put(keys[0], new Uint8Array(10));
    await byCount.put(keys[1], new Uint8Array(10));
    await utimes(join(dir, `${keys[0]}.pcm`), new Date(1_000_000), new Date(1_000_000));
    await utimes(join(dir, `${keys[1]}.pcm`), new Date(2_000_000), new Date(2_000_000));
    await byCount.put(keys[2], new Uint8Array(10));
    assert.deepEqual((await kept(dir)).sort(), [`${keys[1]}.pcm`, `${keys[2]}.pcm`]);
    const byBytes = lineStore(dir, 100, 25);
    await utimes(join(dir, `${keys[2]}.pcm`), new Date(3_000_000), new Date(3_000_000));
    await byBytes.put(keys[0], new Uint8Array(10));
    assert.deepEqual((await kept(dir)).sort(), [`${keys[0]}.pcm`, `${keys[2]}.pcm`]);
    await byBytes.put("d".repeat(64), new Uint8Array(30));
    assert.equal((await kept(dir)).includes(`${"d".repeat(64)}.pcm`), false);
  });
});

test("a line played from the store counts as used, so it outlives lines kept after it but not played since", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir, 2, 1_000_000);
    const [old, newer, newest] = ["a", "b", "c"].map((letter) => letter.repeat(64));
    await store.put(old, new Uint8Array(4));
    await store.put(newer, new Uint8Array(4));
    await utimes(join(dir, `${old}.pcm`), new Date(1_000_000), new Date(1_000_000));
    await utimes(join(dir, `${newer}.pcm`), new Date(2_000_000), new Date(2_000_000));
    assert.notEqual(await store.get(old), null);
    await store.put(newest, new Uint8Array(4));
    assert.deepEqual((await kept(dir)).sort(), [`${old}.pcm`, `${newest}.pcm`]);
  });
});

test("a kept file that's empty or cut mid-sample is made again, and a store that fails never stops him speaking", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(6);
    const engine = withInstantLines(voice, { voice: "bm_george", speed: 1, store });
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, `${lineKey({ engine: "Kokoro", voice: "bm_george", speed: 1, rate: 24_000 }, "Done.")}.pcm`), new Uint8Array(3));
    await said(engine, "Done.");
    assert.deepEqual(voice.asked, ["Done."]);
    const broken: LineStore = { get: async () => Promise.reject(new Error("disk gone")), put: async () => Promise.reject(new Error("disk gone")) };
    const still = fakeEngine(8);
    assert.equal((await said(withInstantLines(still, { voice: "bm_george", speed: 1, store: broken }), "Done."))[0], 8);
  });
});

test("a sound that isn't long enough to be the whole line is played but not kept, and one kept that way is made again", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(6);
    let least = 1_000;
    const judged: string[] = [];
    const engine = withInstantLines(voice, { voice: "bm_george", speed: 1, store, said: (text) => `${text} aloud`, whole: (text, sound) => (judged.push(text), sound.length >= least) });
    assert.equal((await said(engine, "Done.")).length, 10);
    await said(engine, "Done.");
    await store.get("0".repeat(64));
    assert.deepEqual([voice.asked.length, await kept(dir), judged[0]], [2, [], "Done. aloud"]);
    least = 10;
    await said(engine, "Done.");
    await store.get("0".repeat(64));
    await said(engine, "Done.");
    assert.deepEqual([voice.asked.length, (await kept(dir)).length], [3, 1]);
    least = 1_000;
    await said(engine, "Done.");
    assert.equal(voice.asked.length, 4);
  });
});

test("a line said another way is still known by its own words, but kept under the way it's said, so a changed word is made again", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const voice = fakeEngine(5);
    let words: readonly SaidWord[] = [];
    const asSaid = saidWith(() => words);
    const engine = withInstantLines(sayingProperly(voice, () => words), { voice: "bm_george", speed: 1, store, said: asSaid });
    await said(engine, "Done.");
    await said(engine, "Done.");
    words = [{ word: "done", said: "dunn" }];
    await said(engine, "Done.");
    await said(engine, "Done.");
    assert.deepEqual(voice.asked, ["Done.", "dunn."]);
    await store.get("0".repeat(64));
    const key = (text: string) => `${lineKey({ engine: "Kokoro", voice: "bm_george", speed: 1, rate: 24_000 }, text)}.pcm`;
    assert.deepEqual((await kept(dir)).sort(), [key("Done."), key("dunn.")].sort());
    const others = withInstantLines(sayingProperly(voice, () => words), { voice: "bm_george", speed: 1, store, said: asSaid, lines: (text) => text === "At 18:05." });
    await said(others, "At 18:05.");
    await said(others, "At 18:05.");
    assert.deepEqual(voice.asked.slice(2), ["At six oh five."]);
  });
});

test("a line stopped part-way is not kept", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    const stop = new AbortController();
    const slow: SpeechEngine = {
      ...fakeEngine(1),
      async *speak() {
        yield new Uint8Array(4);
        stop.abort();
        yield new Uint8Array(4);
      },
    };
    const engine = withInstantLines(slow, { voice: "bm_george", speed: 1, store });
    const pieces: Uint8Array[] = [];
    try {
      for await (const piece of engine.speak((async function* () { yield "Done."; })(), stop.signal)) pieces.push(piece);
    } catch {}
    await store.get("0".repeat(64));
    assert.deepEqual(await kept(dir), []);
  });
});

test("with his voice off nothing is kept; with a voice on, it keeps lines per voice", async () => {
  const voice = fakeEngine(1);
  assert.equal(instantEngine(readConfig(base), voice, () => assert.fail("no store with his voice off")), voice);
  const on = readConfig({ ...base, JARVIS_VOICE: "piper" });
  await inTemp(async (dir) => {
    const engine = instantEngine(on, voice, () => lineStore(dir));
    assert.notEqual(engine, voice);
    await said(engine, "Done.");
    await said(engine, "Done.");
    assert.deepEqual(voice.asked, ["Done."]);
  });
  assert.match(instantLinesDir, /[\\/]data[\\/]instant-lines$/);
});

test("the wake phrase is still never said around the store, and the ready line at start is always made live", async () => {
  await inTemp(async (dir) => {
    const voice = fakeEngine(1);
    const engine = neverSayingWakePhrase(withInstantLines(voice, { voice: "bm_george", speed: 1, store: lineStore(dir) }));
    await said(engine, "Say hey Jarvis to start.");
    await said(engine, "Jarvis is ready when you are.");
    await said(engine, "Jarvis is ready when you are.");
    assert.deepEqual(voice.asked, ["Say my wake word to start.", "Jarvis is ready when you are.", "Jarvis is ready when you are."]);
  });
});

function playerLog(log: string[], tag: string): Player {
  return { write: async (sound) => void log.push(`${tag} ${sound.length}`), finish: async () => void log.push(`${tag} done`), stop: () => void log.push(`${tag} stop`), ended: Promise.resolve() };
}

test("a kept line goes the same way a live one would: to the wall with JARVIS_SPEAKS_ON=wall, and to the server's speaker otherwise", async () => {
  await inTemp(async (dir) => {
    const log: string[] = [];
    const voice = fakeEngine(9);
    const store = lineStore(dir);
    const speaker: Speaker = { engine: withInstantLines(voice, { voice: "bm_george", speed: 1, store }), device: "plughw:9,0", startPlayer: () => playerLog(log, "server"), lastPlayer: { ended: Promise.resolve() } };
    const sent: number[] = [];
    const wall = speakingOnWall(speaker, { where: "wall", send: async (wav) => (sent.push(wav.length), "sent"), guest: () => false, wait: async () => {} });
    const parts = speakerParts(wall);
    const signal = new AbortController().signal;
    await parts.play(await parts.make("Done.", signal), signal);
    await parts.play(await parts.make("Done.", signal), signal);
    assert.deepEqual(voice.asked, ["Done."]);
    assert.equal(sent.length, 2);
    assert.equal(sent[0], sent[1]);
    assert.deepEqual(log, []);
    await say(speaker.engine, "Done.", speaker.device, speaker.startPlayer, signal);
    assert.deepEqual(log, ["server 10", "server done"]);
    assert.deepEqual(voice.asked, ["Done."]);
  });
});

test("kept lines are named by their key alone, so the store holds no words", async () => {
  await inTemp(async (dir) => {
    const store = lineStore(dir);
    await said(withInstantLines(fakeEngine(0x41), { voice: "bm_george", speed: 1, store }), "Looking that up.");
    await store.get("0".repeat(64));
    const [file] = await kept(dir);
    assert.match(file, /^[0-9a-f]{64}\.pcm$/);
  });
});
