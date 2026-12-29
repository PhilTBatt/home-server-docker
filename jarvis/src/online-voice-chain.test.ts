import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { after, test } from "node:test";
import { speakerParts, startAnswerSpeech } from "./answer-speech.js";
import { createElevenLabs } from "./elevenlabs.js";
import { elevenFaults, startStandInEleven, standInMadeVoice, standInSound, type ElevenFault, type StandInPace } from "./elevenlabs-stand-in.js";
import { createKokoro } from "./kokoro.js";
import { createOnlineVoice, noOnlineVoice, spareLines, spareOverLine } from "./online-voice-book.js";
import type { OnlineTrouble } from "./online-voice.js";
import { phoneVoice } from "./phone.js";
import type { Player } from "./player.js";
import { neverSayingWakePhrase, soundFor } from "./speech.js";
import { speakingOnWall } from "./wall-voice.js";

const closers: (() => Promise<void> | void)[] = [];
after(async () => {
  for (const close of closers) await close();
});

const never = () => new AbortController().signal;
const kokoroMs = (sound: Uint8Array) => 300 + (0.37 * sound.length * 1000) / 48_000;

async function startKokoro(slow = false) {
  const asked: string[] = [];
  const server = createServer((request, response) => {
    let body = "";
    request.on("data", (piece: Buffer) => (body += piece.toString("utf8")));
    request.on("end", () => {
      const { input } = JSON.parse(body) as { input: string };
      asked.push(input);
      const sound = standInSound(input, "kokoro");
      setTimeout(() => response.writeHead(200, { "content-type": "audio/pcm" }).end(sound), slow ? kokoroMs(sound) : 1);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(() => new Promise<void>((resolve) => {
    server.close(() => resolve());
    server.closeAllConnections();
  }));
  return { asked, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

async function setUp(options: { pace?: StandInPace; slowMs?: number; headStartMs?: number; slowKokoro?: boolean } = {}) {
  const eleven = await startStandInEleven({ pace: options.pace, slowMs: options.slowMs ?? 5_000 });
  closers.push(() => eleven.close());
  const kokoro = await startKokoro(options.slowKokoro);
  const sounds = new Map<string, Uint8Array>();
  const notes: string[] = [];
  const made = createOnlineVoice({
    eleven: createElevenLabs({ key: eleven.key, url: eleven.url, ...(options.pace === undefined && options.slowMs === undefined ? { speak: { startMs: 3_000, gapMs: 250, wholeMs: 6_000 } } : {}) }),
    spare: createKokoro({ voice: "bm_george", url: kokoro.url }),
    most: 1_000_000,
    kept: { ...noOnlineVoice(), pick: { id: standInMadeVoice, name: "The house voice", steady: 50 } },
    save: async () => {},
    record: async () => {},
    shut: () => false,
    quiet: () => false,
    note: (line) => void notes.push(line),
    store: { get: async (key) => sounds.get(key) ?? null, put: async (key, sound) => void sounds.set(key, sound) },
    headStartMs: options.headStartMs ?? 500,
    lateMs: 400,
  });
  const played: Uint8Array[] = [];
  const startPlayer = (): Player => {
    const pieces: Uint8Array[] = [];
    return { write: async (sound) => void pieces.push(sound), finish: async () => void played.push(new Uint8Array(Buffer.concat(pieces))), stop: () => {} };
  };
  const speaker = { engine: neverSayingWakePhrase(made.engine), device: "plughw:0,0", startPlayer, lastPlayer: { ended: Promise.resolve() } };
  const answer = async (sentences: readonly string[], end = true) => {
    const pieces: (string | undefined)[] = [];
    const parts = speakerParts(speaker);
    const speech = startAnswerSpeech({ ...parts, play: (sound, signal, text) => (pieces.push(text), parts.play(sound, signal, text)), now: () => performance.now(), start: "sentence", skipCode: true, bundle: true, last: made.last, lastUnsaid: made.unsaid });
    speech.text(sentences.join(" "));
    if (end) speech.end();
    if (end) await speech.done();
    return { speech, pieces };
  };
  return { eleven, kokoro, made, notes, played, speaker, answer };
}

type Heard = { text: string; voice: "online" | "spare" };

function heardIn(played: readonly Uint8Array[], pieces: readonly (string | undefined)[], extra: readonly string[]): Heard[] {
  return played.map((sound, at) => {
    const texts = pieces[at] === undefined ? extra : [pieces[at] as string];
    for (const text of texts)
      for (const voice of ["online", "spare"] as const) if (Buffer.compare(sound, standInSound(text, voice === "online" ? standInMadeVoice : "kokoro")) === 0) return { text, voice };
    return assert.fail(`sound ${at} isn't one whole sentence in one voice`);
  });
}

const sentences = ["The first sentence is about the weather.", "The second sentence is about the trains, and runs on a little.", "The third sentence is about supper.", "And the last one says good night."];
const lines = [...Object.values(spareLines), spareOverLine];

const troubleOf: Record<ElevenFault, Exclude<OnlineTrouble, "no-voice" | "limit"> | null> = {
  "slow start": "away",
  stalls: "away",
  drips: "away",
  dropped: "away",
  "ends early": "away",
  "bad key": "key",
  "bad key, old shape": "key",
  "no permission": "key",
  "no permission, old shape": "key",
  "no credits": "plan",
  "no credits, old shape": "plan",
  "too many at once": "away",
  "too many at once, old shape": "away",
  "too many a minute": "away",
  busy: "away",
  "no such voice": "voice-gone",
  "no such model": null,
  "model can't speak": null,
  "bad fields": null,
  broken: "away",
  redirect: "away",
  json: "away",
  mp3: "away",
  "phone sound": "away",
};

async function fourAtOnce<T>(all: readonly T[], work: (one: T) => Promise<void>): Promise<void> {
  const left = [...all];
  const next = async () => {
    for (let one = left.shift(); one !== undefined; one = left.shift()) await work(one);
  };
  await Promise.all([next(), next(), next(), next()]);
}

test("for every way it can fail, each sentence is heard once, whole, in one voice and in order, and he says why once", async () => {
  await fourAtOnce(elevenFaults, async (fault) => {
    const trouble = troubleOf[fault];
    const { eleven, played, answer, notes, kokoro } = await setUp();
    eleven.next(null, fault);
    const { pieces, speech } = await answer(sentences);
    const heard = heardIn(played, pieces, lines);
    const said = heard.filter((one) => !lines.includes(one.text));
    assert.equal(said.map((one) => one.text).join(" "), sentences.join(" "), fault);
    assert.equal(said[0].voice, "online", fault);
    assert.deepEqual([speech.report().spoken, speech.report().failed, speech.report().stopped], [sentences.length, 0, false], fault);
    const told = heard.filter((one) => lines.includes(one.text));
    if (trouble === null) {
      assert.deepEqual([told, kokoro.asked.length, said.every((one) => one.voice === "online")], [[], 0, true], fault);
      return;
    }
    assert.equal(said[1].voice, "spare", fault);
    assert.equal(told.length, 1, fault);
    assert.equal(heard.at(-1), told[0], fault);
    assert.equal(told[0].text, trouble === "away" && said.at(-1)?.voice === "online" ? spareOverLine : spareLines[trouble], fault);
    assert.equal(notes.length, 1, fault);
    assert.ok(!notes[0].includes(eleven.key), fault);
  });
});

const alwaysTrouble = { ...troubleOf, "bad fields": "away" as const };

test("and when it goes on failing he goes on in Kokoro's voice, stops sending, and doesn't say why again", async () => {
  await fourAtOnce(elevenFaults.filter((one) => alwaysTrouble[one] !== null), async (fault) => {
    const { eleven, played, answer } = await setUp();
    eleven.always(fault);
    const first = await answer(sentences);
    const second = await answer(sentences);
    const heard = heardIn(played, [...first.pieces, ...second.pieces], lines);
    assert.ok(heard.every((one) => one.voice === "spare"), fault);
    assert.deepEqual(heard.filter((one) => lines.includes(one.text)).map((one) => one.text), [spareLines[alwaysTrouble[fault] as OnlineTrouble & "away"]], fault);
    assert.equal(heard.filter((one) => !lines.includes(one.text)).map((one) => one.text).join(" "), [...sentences, ...sentences].join(" "), fault);
    assert.equal(eleven.seen.length, fault === "bad fields" ? 3 : alwaysTrouble[fault] === "away" ? 2 : 1, fault);
  });
});

test("nothing wrong means one voice, Kokoro never asked and nothing added", async () => {
  const { eleven, kokoro, played, answer } = await setUp({ headStartMs: 2_000 });
  const { pieces } = await answer(sentences);
  assert.ok(heardIn(played, pieces, []).every((one) => one.voice === "online"));
  assert.deepEqual([kokoro.asked, eleven.seen.length > 0], [[], true]);
});

test("cutting him off while the online voice is making a sentence says nothing more, in either voice", async () => {
  const { eleven, kokoro, played, answer, made } = await setUp({ headStartMs: 5_000 });
  eleven.next("stalls");
  const { speech } = await answer(sentences, false);
  for (let tries = 0; eleven.seen.length === 0 && tries < 200; tries++) await new Promise((resolve) => setTimeout(resolve, 5));
  speech.stop();
  await speech.done();
  await new Promise((resolve) => setTimeout(resolve, 200));
  assert.deepEqual([played.length, kokoro.asked, eleven.seen.length, eleven.seen[0].closed, made.control.trouble(), made.last()], [0, [], 1, true, null, null]);
});

test("the phone gets the same voice a sentence at a time, and the same one line at the end when the spare stepped in", async () => {
  const { eleven, made, speaker } = await setUp();
  const wavs: Uint8Array[] = [];
  const speak = () => phoneVoice(speaker.engine, sentences.join(" "), never(), true, async (wav) => void wavs.push(wav.subarray(44)), undefined, { last: made.last, lastUnsaid: made.unsaid });
  eleven.next("bad key");
  assert.equal(await speak(), sentences.length + 1);
  assert.deepEqual(heardIn(wavs, [...sentences, undefined], lines), [...sentences, spareLines.key].map((text) => ({ text, voice: "spare" })));
  wavs.length = 0;
  assert.equal(await speak(), sentences.length);
});

test("the wall's speaker plays what the same voice made", async () => {
  const { played, speaker, eleven } = await setUp();
  const clips: Uint8Array[] = [];
  const onWall = speakingOnWall(speaker, { where: "wall", send: async (wav) => (clips.push(wav.subarray(44)), "sent"), guest: () => false, wait: async () => {} });
  const speech = startAnswerSpeech({ ...speakerParts(onWall), now: () => performance.now(), start: "sentence" });
  speech.text(sentences[0]);
  speech.end();
  await speech.done();
  assert.deepEqual([clips.length, played.length, eleven.seen.length], [1, 0, 1]);
  assert.deepEqual(new Uint8Array(clips[0]), standInSound(sentences[0], standInMadeVoice));
});

test("how soon he'd start: their published speed and a home connection, beside Kokoro's own time", async (t) => {
  const asked = { short: "Good evening, sir.", middling: "The next train to town is running four minutes late today.", long: "It should stay dry until about seven, when a band of rain comes in from the west, so if you're walking the dog tonight I'd go before supper and not after." };
  const pace = { firstMs: 140, timesSpeaking: 20 };
  const rows: string[] = [];
  for (const [name, text] of Object.entries(asked)) {
    const { speaker, eleven } = await setUp({ pace, slowKokoro: true, headStartMs: 500 });
    const since = performance.now();
    const sound = await soundFor(speaker.engine, text, never());
    const online = performance.now() - since;
    assert.deepEqual(sound, standInSound(text, standInMadeVoice));
    assert.ok(online < kokoroMs(sound), `${name}: ${online}`);
    assert.equal(eleven.seen.length, 1);
    rows.push(`${name}, ${(sound.length / 48_000).toFixed(1)} s of speech: online ${Math.round(online)} ms, Kokoro alone ${Math.round(kokoroMs(sound))} ms`);
  }
  const slow = await setUp({ slowMs: 3_000, slowKokoro: true, headStartMs: 500 });
  slow.eleven.always("slow start");
  const since = performance.now();
  const sound = await soundFor(slow.speaker.engine, asked.short, never());
  rows.push(`a slow start, ${(sound.length / 48_000).toFixed(1)} s of speech: Kokoro is heard after ${Math.round(performance.now() - since)} ms, ${Math.round(kokoroMs(sound))} ms if he'd been asked first`);
  assert.deepEqual(sound, standInSound(asked.short, "kokoro"));
  for (const row of rows) t.diagnostic(row);
});
