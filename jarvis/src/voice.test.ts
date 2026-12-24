import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { kokoroName, kokoroRate } from "./kokoro.js";
import { piperName } from "./piper.js";
import type { Player } from "./player.js";
import { MicrophonePassedIn, type SoundCard } from "./sound-card.js";
import type { OnlinePick, OnlineTrouble } from "./online-voice.js";
import { soundFor, wakePhraseSaid, type SpeechEngine } from "./speech.js";
import { homeFirst, homeUnsaidSay, lostVoice, noVoiceText, noVoiceTitle, noVoiceToldNote, onlineVoiceLine, readySentence, startVoice, tellNoVoice, voiceFor, voiceOffLine, voiceOnLine, voiceParts, voiceSayMs, voiceStartHint, type Voice, type VoiceParts } from "./voice.js";

const card: SoundCard = { number: 1, device: "plughw:1,0", speakers: "pcmC1D0p", mixer: "controlC1" };

type Seen = { steps: string[]; texts: string[]; players: { device: string; rate: number }[]; written: number[][]; checkSignals: AbortSignal[]; speakSignals: AbortSignal[] };

type Options = {
  findCard?: () => Promise<SoundCard>;
  setVolume?: () => Promise<void>;
  check?: () => Promise<void>;
  speak?: () => Promise<void>;
  finish?: () => Promise<void>;
  volume?: number;
  voice?: string;
  signal?: AbortSignal;
  sayMs?: number;
};

function setUp(options: Options = {}) {
  const seen: Seen = { steps: [], texts: [], players: [], written: [], checkSignals: [], speakSignals: [] };
  const engine: SpeechEngine = {
    name: "Kokoro",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text, signal) {
      seen.speakSignals.push(signal);
      for await (const piece of text) {
        seen.steps.push("speak");
        seen.texts.push(piece);
        await options.speak?.();
        yield Uint8Array.of(1, 2, 3, 4);
      }
    },
    check: async (signal) => {
      seen.checkSignals.push(signal);
      seen.steps.push("check");
      await options.check?.();
    },
  };
  const player: Player = {
    write: async (sound) => {
      seen.steps.push("write");
      seen.written.push([...sound]);
    },
    finish: async () => {
      seen.steps.push("finish");
      await options.finish?.();
    },
    stop: () => {
      seen.steps.push("stop");
    },
  };
  return {
    seen,
    parts: {
      engine,
      voice: options.voice ?? "bm_george",
      volume: options.volume ?? 80,
      findCard: async () => {
        seen.steps.push("find");
        return options.findCard ? options.findCard() : card;
      },
      setVolume: async (number: number, volume: number) => {
        seen.steps.push(`volume ${number} ${volume}`);
        await options.setVolume?.();
      },
      startPlayer: (given: { device: string; rate: number }) => {
        seen.steps.push("start");
        seen.players.push(given);
        return player;
      },
      signal: options.signal ?? new AbortController().signal,
      sayMs: options.sayMs,
    },
  };
}

const folders: string[] = [];
after(async () => {
  await Promise.all(folders.map((folder) => rm(folder, { recursive: true, force: true })));
});

function orStillWaiting<T>(work: Promise<T>, ms: number): Promise<T | "still waiting"> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<"still waiting">((resolve) => {
    timer = setTimeout(() => resolve("still waiting"), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function scratch(): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), "jarvis-voice-test-"));
  folders.push(folder);
  return folder;
}

test("Jarvis has one fixed sentence to say when his voice starts, and tells you how to start him with sound", () => {
  assert.equal(readySentence, "Ready when you are.");
  assert.equal(voiceStartHint, "Start Jarvis with bash host/jarvis.sh, which passes them in");
});

test("the voice line names the engine, its voice, the card and the level it set", () => {
  assert.equal(voiceOnLine("Kokoro", "bm_george", card, 80), "Voice: Kokoro, voice bm_george, on sound card 1 (Master set to 80%)");
  assert.equal(voiceOnLine("Kokoro", "bm_fable(2)+bm_george(1)", { ...card, number: 0 }, 35), "Voice: Kokoro, voice bm_fable(2)+bm_george(1), on sound card 0 (Master set to 35%)");
  assert.equal(voiceOnLine("Kokoro", "bm_george", card, 0), "Voice: Kokoro, voice bm_george, on sound card 1 (Master set to 0% and muted)");
});

test("when the voice can't start, the line says the chat is text only, and why", () => {
  assert.equal(voiceOffLine("Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)"), "Voice: off, so this chat is text only. Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)");
});

test("starting the voice finds the card, sets the level, checks the engine, then says the sentence through that card, in that order", async () => {
  const { seen, parts } = setUp();
  const started = await startVoice(parts);
  assert.ok(started.on);
  assert.deepEqual(started, { on: true, line: "Voice: Kokoro, voice bm_george, on sound card 1 (Master set to 80%)", speaker: { engine: parts.engine, device: "plughw:1,0", startPlayer: parts.startPlayer, lastPlayer: started.speaker.lastPlayer }, card: 1 });
  assert.deepEqual(Object.keys(started.speaker.lastPlayer), ["ended"]);
  assert.equal(await Promise.race([started.speaker.lastPlayer.ended.then(() => "nothing to wait for"), new Promise((resolve) => setImmediate(() => resolve("waiting")))]), "nothing to wait for");
  assert.deepEqual(seen.steps, ["find", "volume 1 80", "check", "speak", "start", "write", "finish"]);
  assert.deepEqual(seen.texts, [readySentence]);
  assert.deepEqual(seen.players, [{ device: "plughw:1,0", rate: 24_000 }]);
  assert.deepEqual(seen.written, [[1, 2, 3, 4]]);
});

test("the engine's check is handed the caller's own signal, and the sentence one that the caller can also call off", async () => {
  const stop = new AbortController();
  const { seen, parts } = setUp({ signal: stop.signal });
  await startVoice(parts);
  assert.deepEqual(seen.checkSignals, [stop.signal]);
  assert.equal(seen.speakSignals.length, 1);
  assert.equal(seen.speakSignals[0].aborted, false);
  stop.abort(new Error("later"));
  assert.equal(seen.speakSignals[0].aborted, true);
});

test("the first sentence has 45 seconds to be made and played, and if it takes longer the player is stopped and the voice is off, saying so", async () => {
  assert.equal(voiceSayMs, 45_000);
  const stuck = setUp({ sayMs: 150, finish: () => new Promise<void>(() => {}) });
  const started = performance.now();
  const voice = await orStillWaiting(startVoice(stuck.parts), 5000);
  assert.deepEqual(voice, { on: false, line: "Voice: off, so this chat is text only. His first sentence wasn't said within 0.15 seconds, so it was stopped" });
  assert.ok(performance.now() - started < 4000);
  assert.equal(stuck.seen.steps.includes("stop"), true);
  const slowEngine = setUp({ sayMs: 150, speak: () => new Promise<void>(() => {}) });
  const second = await orStillWaiting(startVoice(slowEngine.parts), 5000);
  assert.deepEqual(second, { on: false, line: "Voice: off, so this chat is text only. His first sentence wasn't said within 0.15 seconds, so it was stopped" });
  assert.equal(slowEngine.seen.steps.includes("start"), false);
});

test("the limit is for the sentence alone: time spent finding the card, setting the level and checking doesn't use it up", async () => {
  const wait = () => new Promise<void>((resolve) => setTimeout(resolve, 400));
  const { parts } = setUp({ sayMs: 300, setVolume: wait, check: wait });
  assert.equal((await startVoice({ ...parts, findCard: async () => (await wait(), card) })).on, true);
});

test("called off in the same moment the sentence's time runs out, it still comes back as called off, not as a voice-off line", async () => {
  const stop = new AbortController();
  const { parts, seen } = setUp({ signal: stop.signal, sayMs: 100, finish: () => new Promise<void>(() => {}) });
  const startPlayer = (given: { device: string; rate: number }) => {
    const player = parts.startPlayer(given);
    return {
      ...player,
      stop: () => {
        player.stop();
        stop.abort(new Error("Phil pressed Ctrl+C"));
      },
    };
  };
  const outcome = await orStillWaiting(
    startVoice({ ...parts, startPlayer }).then(
      (voice) => voice.line,
      () => "called off",
    ),
    5000,
  );
  assert.equal(outcome, "called off");
  assert.equal(seen.steps.includes("stop"), true);
});

test("another failure isn't blamed on the time limit, even when the limit is short", async () => {
  const { parts } = setUp({
    sayMs: 5000,
    finish: async () => {
      throw new Error("aplay stopped with code 1");
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. aplay stopped with code 1" });
});

test("the level set and the card played on are the ones found and asked for, not fixed ones", async () => {
  const other: SoundCard = { number: 0, device: "plughw:0,0", speakers: "pcmC0D0p", mixer: "controlC0" };
  const { seen, parts } = setUp({ findCard: async () => other, volume: 35, voice: "bm_fable" });
  const started = await startVoice(parts);
  assert.ok(started.on);
  assert.deepEqual(started, { on: true, line: "Voice: Kokoro, voice bm_fable, on sound card 0 (Master set to 35%)", speaker: { engine: parts.engine, device: "plughw:0,0", startPlayer: parts.startPlayer, lastPlayer: started.speaker.lastPlayer }, card: 0 });
  assert.equal(seen.steps[1], "volume 0 35");
  assert.deepEqual(seen.players, [{ device: "plughw:0,0", rate: 24_000 }]);
});

test("with no sound devices, the voice is off with the reason, and nothing else is tried", async () => {
  const { seen, parts } = setUp({
    findCard: async () => {
      throw new Error(`No sound devices were passed in, so there's nothing to play on. ${voiceStartHint}`);
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. No sound devices were passed in, so there's nothing to play on. Start Jarvis with bash host/jarvis.sh, which passes them in" });
  assert.deepEqual(seen.steps, ["find"]);
});

test("if the level can't be set, the voice is off and the engine isn't asked", async () => {
  const { seen, parts } = setUp({
    setVolume: async () => {
      throw new Error("Couldn't set Master on sound card 1: amixer: Unable to find simple control 'Master',0");
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. Couldn't set Master on sound card 1: amixer: Unable to find simple control 'Master',0" });
  assert.deepEqual(seen.steps, ["find", "volume 1 80"]);
});

test("if the engine doesn't answer, Jarvis starts anyway with the voice off, and nothing is said or played", async () => {
  const { seen, parts } = setUp({
    check: async () => {
      throw new Error("Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)");
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)" });
  assert.deepEqual(seen.steps, ["find", "volume 1 80", "check"]);
});

test("if the engine answers but can't make the sentence, the voice is off and the speakers are left alone", async () => {
  const { seen, parts } = setUp({
    speak: async () => {
      throw new Error("Kokoro replied 400: Voice 'bm_nobody' not found. Available voices: af_heart, bm_george");
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. Kokoro replied 400: Voice 'bm_nobody' not found. Available voices: af_heart, bm_george" });
  assert.deepEqual(seen.steps, ["find", "volume 1 80", "check", "speak"]);
});

test("if the sentence can't be played, the player is stopped and the voice is off", async () => {
  const { seen, parts } = setUp({
    finish: async () => {
      throw new Error("aplay stopped with code 1: audio open error: Device or resource busy");
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. aplay stopped with code 1: audio open error: Device or resource busy" });
  assert.deepEqual(seen.steps, ["find", "volume 1 80", "check", "speak", "start", "write", "finish", "stop"]);
});

test("something thrown that isn't an error still gives a voice-off line", async () => {
  const { parts } = setUp({
    check: async () => {
      throw "no answer";
    },
  });
  assert.deepEqual(await startVoice(parts), { on: false, line: "Voice: off, so this chat is text only. no answer" });
});

test("a microphone passed in is never just a voice problem: it stops Jarvis, before the level is touched or anything is said", async () => {
  const microphone = new MicrophonePassedIn("A microphone device was passed in (pcmC1D0c). Jarvis must never have one, so this stops here. Check compose/docker-compose.sound.yaml");
  const { seen, parts } = setUp({
    findCard: async () => {
      throw microphone;
    },
  });
  await assert.rejects(startVoice(parts), (error: unknown) => error === microphone);
  assert.deepEqual(seen.steps, ["find"]);
});

test("if starting is called off, that comes back as it is, not as a voice-off line", async () => {
  const stop = new AbortController();
  const why = new Error("Phil pressed Ctrl+C");
  const during = setUp({
    signal: stop.signal,
    check: async () => {
      stop.abort(why);
      throw new Error("Couldn't reach Kokoro at http://kokoro:8880");
    },
  });
  await assert.rejects(startVoice(during.parts), { message: "Couldn't reach Kokoro at http://kokoro:8880" });
  const speaking = new AbortController();
  const saying = setUp({
    signal: speaking.signal,
    finish: async () => {
      speaking.abort(why);
    },
  });
  await assert.rejects(startVoice(saying.parts), (error: unknown) => error === why);
  assert.equal(saying.seen.steps.includes("stop"), true);
});

test("the chat's own parts are Kokoro at its rate, in the voice and at the level from the settings, with the caller's signal", () => {
  const signal = new AbortController().signal;
  const parts = voiceParts({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, signal);
  assert.deepEqual([parts.engine.name, parts.engine.sampleRate, parts.engine.splitsSentences], [kokoroName, kokoroRate, false]);
  assert.deepEqual([parts.voice, parts.volume], ["bm_fable", 35]);
  assert.equal(parts.signal, signal);
});

test("with JARVIS_VOICE=piper, the chat's own parts are Piper at its voice's rate, in the Piper voice from the settings and at their level, with the caller's signal", () => {
  const signal = new AbortController().signal;
  const parts = voiceParts({ voice: "piper", kokoroVoice: "bm_fable", kokoroSpeed: 0.85, piperVoice: "en_GB-northern_english_male-medium", volume: 35 }, signal);
  assert.deepEqual([parts.engine.name, parts.engine.sampleRate, parts.engine.splitsSentences], [piperName, 22_050, false]);
  assert.deepEqual([parts.voice, parts.volume], ["en_GB-northern_english_male-medium", 35]);
  assert.equal(parts.signal, signal);
  assert.equal(voiceParts({ voice: "piper", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-low", volume: 35 }, signal).engine.sampleRate, 16_000);
});

test("the chat's own parts look for the card in a real folder, refuse a microphone there, and say how to start Jarvis when there's nothing", async () => {
  const signal = new AbortController().signal;
  const folder = await scratch();
  await assert.rejects(voiceParts({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, signal, join(folder, "snd")).findCard(), { message: "No sound devices were passed in, so there's nothing to play on. Start Jarvis with bash host/jarvis.sh, which passes them in" });
  await writeFile(join(folder, "controlC3"), "");
  await writeFile(join(folder, "pcmC3D0p"), "");
  assert.deepEqual(await voiceParts({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, signal, folder).findCard(), { number: 3, device: "plughw:3,0", speakers: "pcmC3D0p", mixer: "controlC3" });
  await writeFile(join(folder, "pcmC3D0c"), "");
  await assert.rejects(voiceParts({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, signal, folder).findCard(), (error: unknown) => error instanceof MicrophonePassedIn);
});

test("with JARVIS_VOICE off, nothing is started, looked for or printed, and the chat counts as having no voice", async () => {
  const written: string[] = [];
  let started = 0;
  const start = async () => {
    started++;
    return { on: false as const, line: "Voice: should never be seen" };
  };
  assert.deepEqual(await voiceFor({ voice: "off", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), start), { mode: "off", speaker: null });
  assert.deepEqual([started, written], [0, []]);
});

test("with JARVIS_VOICE on, the voice is started with the settings' voice, level and folder and the caller's signal, its line is printed once, and the chat counts as having that voice", async () => {
  const written: string[] = [];
  const given: VoiceParts[] = [];
  const signal = new AbortController().signal;
  const folder = await scratch();
  await writeFile(join(folder, "controlC4"), "");
  await writeFile(join(folder, "pcmC4D0p"), "");
  const lastPlayer = { ended: Promise.resolve() };
  const start = async (parts: VoiceParts) => {
    given.push(parts);
    return { on: true as const, line: "Voice: Kokoro, voice bm_fable, on sound card 4 (Master set to 35%)", speaker: { engine: parts.engine, device: "plughw:4,0", startPlayer: parts.startPlayer, lastPlayer }, card: 4 };
  };
  const chatVoice = await voiceFor({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, signal, (line) => written.push(line), start, folder);
  assert.equal(chatVoice.mode, "kokoro");
  assert.deepEqual(chatVoice.speaker, { engine: given[0].engine, device: "plughw:4,0", startPlayer: given[0].startPlayer, lastPlayer });
  assert.equal(chatVoice.card, 4, "the card's number comes through, so the morning can set its level");
  assert.deepEqual(written, ["Voice: Kokoro, voice bm_fable, on sound card 4 (Master set to 35%)"]);
  assert.equal(given.length, 1);
  assert.deepEqual([given[0].engine.name, given[0].voice, given[0].volume], ["Kokoro", "bm_fable", 35]);
  assert.equal(given[0].signal, signal);
  assert.equal((await given[0].findCard()).number, 4);
});

test("with JARVIS_VOICE=piper, the voice is started with Piper and the Piper voice, and the chat counts as having Piper's voice", async () => {
  const written: string[] = [];
  const given: VoiceParts[] = [];
  const start = async (parts: VoiceParts) => {
    given.push(parts);
    return { on: true as const, line: "Voice: Piper, voice en_GB-alan-medium, on sound card 4 (Master set to 35%)", speaker: { engine: parts.engine, device: "plughw:4,0", startPlayer: parts.startPlayer, lastPlayer: { ended: Promise.resolve() } } };
  };
  const chatVoice = await voiceFor({ voice: "piper", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, new AbortController().signal, (line) => written.push(line), start);
  assert.equal(chatVoice.mode, "piper");
  assert.equal(chatVoice.card, undefined, "a voice that doesn't say its card gives none");
  assert.deepEqual([given.length, given[0].engine.name, given[0].voice, given[0].volume], [1, "Piper", "en_GB-alan-medium", 35]);
  assert.deepEqual(written, ["Voice: Piper, voice en_GB-alan-medium, on sound card 4 (Master set to 35%)"]);
});

test("if the voice couldn't start, its reason is still printed once and the chat counts as having no voice", async () => {
  const written: string[] = [];
  const start = async () => ({ on: false as const, line: "Voice: off, so this chat is text only. Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)" });
  assert.deepEqual(await voiceFor({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), start), { mode: "off", speaker: null });
  assert.deepEqual(written, ["Voice: off, so this chat is text only. Couldn't reach Kokoro at http://kokoro:8880 (ENOTFOUND)"]);
});

test("the voice line is printed without control characters, whatever the reason in it holds", async () => {
  const written: string[] = [];
  const start = async () => ({ on: false as const, line: "Voice: off, so this chat is text only. \u001b[31mred\u0007 and\u009b gone" });
  await voiceFor({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), start);
  assert.deepEqual(written, ["Voice: off, so this chat is text only. [31mred and gone"]);
});

test("a microphone, or starting being called off, comes straight through to whoever started the chat, with nothing printed", async () => {
  const written: string[] = [];
  const microphone = new MicrophonePassedIn("A microphone device was passed in (pcmC1D0c)");
  const start = async () => {
    throw microphone;
  };
  await assert.rejects(voiceFor({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), start), (error: unknown) => error === microphone);
  assert.deepEqual(written, []);
});

test("left to itself, the chat's voice starts for real: with no sound devices in the folder it says how to start Jarvis, and the chat has no voice", async () => {
  const written: string[] = [];
  const missing = join(await scratch(), "snd");
  assert.deepEqual(await voiceFor({ voice: "kokoro", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), undefined, missing), { mode: "off", speaker: null });
  assert.deepEqual(written, ["Voice: off, so this chat is text only. No sound devices were passed in, so there's nothing to play on. Start Jarvis with bash host/jarvis.sh, which passes them in"]);
});

test("end to end with the chat's own parts: a pretend amixer and aplay on the path and a stand-in Kokoro get the level, the request with the voice and speed from the settings, and the sound", async (context) => {
  const folder = await scratch();
  const snd = join(folder, "snd");
  const bin = join(folder, "bin");
  await mkdir(snd);
  await mkdir(bin);
  await writeFile(join(snd, "controlC2"), "");
  await writeFile(join(snd, "pcmC2D0p"), "");
  const mixerLog = join(folder, "amixer.log");
  const playerLog = join(folder, "aplay.log");
  const played = join(folder, "aplay.raw");
  await writeFile(join(bin, "amixer"), `#!/bin/sh\necho "$@" > ${JSON.stringify(mixerLog)}\n`);
  await writeFile(join(bin, "aplay"), `#!/bin/sh\necho "$@" > ${JSON.stringify(playerLog)}\ntimeout 5 cat > ${JSON.stringify(played)}\n`);
  await chmod(join(bin, "amixer"), 0o755);
  await chmod(join(bin, "aplay"), 0o755);
  const asked: { url: string; body: unknown }[] = [];
  const speech = Uint8Array.from({ length: 2000 }, (_unused, index) => index % 251);
  context.mock.method(globalThis, "fetch", async (url: string, options: RequestInit = {}) => {
    asked.push({ url, body: typeof options.body === "string" ? JSON.parse(options.body) : null });
    return url.endsWith("/health") ? Response.json({ status: "healthy" }) : new Response(speech, { headers: { "content-type": "audio/pcm" } });
  });
  const path = process.env.PATH;
  process.env.PATH = `${bin}:${path ?? ""}`;
  let voice: Voice;
  try {
    voice = await startVoice(voiceParts({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 0.85, piperVoice: "en_GB-alan-medium", volume: 65 }, new AbortController().signal, snd));
  } finally {
    process.env.PATH = path;
  }
  assert.equal(voice.line, "Voice: Kokoro, voice bm_fable, on sound card 2 (Master set to 65%)");
  assert.equal(voice.on && voice.speaker.device, "plughw:2,0");
  assert.equal(voice.on && voice.speaker.engine.name, "Kokoro");
  assert.equal(await readFile(mixerLog, "utf8"), "-q -c 2 sset Master 65% unmute\n");
  assert.equal(await readFile(playerLog, "utf8"), "-q -t raw -f S16_LE -c 1 -r 24000 -D plughw:2,0\n");
  assert.deepEqual(await readFile(played), Buffer.concat([speech, Buffer.alloc(24_000 * 2 * 0.22)]), "the sound, then the pause after a sentence");
  assert.deepEqual(asked, [
    { url: "http://kokoro:8880/health", body: null },
    { url: "http://kokoro:8880/v1/audio/speech", body: { model: "kokoro", input: readySentence, voice: "bm_fable", speed: 0.85, response_format: "pcm", stream: false } },
  ]);
});

test("the voice his chats use never sends his wake phrase to Kokoro", async (context) => {
  const bodies: string[] = [];
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit = {}) => {
    bodies.push(String(options.body));
    throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNREFUSED" } });
  });
  const signal = new AbortController().signal;
  const parts = voiceParts({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, signal);
  async function* pieces() {
    yield "I listen for Hey Jarvis.";
  }
  await assert.rejects(async () => {
    for await (const sound of parts.engine.speak(pieces(), signal)) assert.ok(sound);
  });
  assert.equal(bodies.length, 1);
  assert.ok(bodies[0].includes(`I listen for ${wakePhraseSaid}.`), bodies[0]);
  assert.ok(!/hey jarvis/i.test(bodies[0]), bodies[0]);
});

test("the voice his chats use says numbers and his own words the way a person would, whichever engine it is, and never a word taught as his wake phrase", async (context) => {
  const inputs: string[] = [];
  context.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit = {}) => {
    inputs.push((JSON.parse(String(options.body)) as { input: string }).input);
    return new Response(new Uint8Array(20_000), { headers: { "content-type": "audio/pcm" } });
  });
  const signal = new AbortController().signal;
  let words = [{ word: "Testham", said: "tessum" }];
  const parts = voiceParts({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, signal, undefined, () => words);
  await soundFor(parts.engine, "The 18:05 to Testham.", signal);
  words = [{ word: "Testham", said: "hey" }];
  await soundFor(parts.engine, "Testham Jarvis.", signal);
  await soundFor(voiceParts({ voice: "kokoro", kokoroVoice: "bm_fable", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 35 }, signal).engine, "The 18:05 to Goosnargh.", signal);
  assert.deepEqual(inputs, ["The eighteen oh five to tessum.", `${wakePhraseSaid}.`, "The eighteen oh five to gooznuh."]);
});

const onlineAt = (more: { picked?: OnlinePick | null; trouble?: OnlineTrouble | null; code?: string } = {}) => ({ picked: () => (more.picked === undefined ? { id: "madeVoice0000000001", name: "The house voice", steady: 50 } : more.picked), trouble: () => more.trouble ?? null, code: () => more.code ?? null, usage: () => ({ month: "2026-12", characters: 12_300, most: 140_000, costEstimateUsd: 0.49 }) });

test("with the online voice the start line says which voice, its spare and how much of the month is used", () => {
  const line = (more: Parameters<typeof onlineAt>[0]) => onlineVoiceLine(onlineAt(more), "bm_george", card, 80);
  assert.equal(line({}), "Voice: ElevenLabs, voice The house voice, on sound card 1 (Master set to 80%), with Kokoro as his spare. 12,300 of this month's 140,000 characters used");
  assert.equal(line({ picked: null, trouble: "no-voice" }), "Voice: Kokoro, voice bm_george, on sound card 1 (Master set to 80%), since no voice is picked yet for ElevenLabs: pick one on the phone, in Settings. 12,300 of this month's 140,000 characters used");
  assert.ok(line({ trouble: "key" }).endsWith(" characters used. ElevenLabs couldn't be used just now, so that was Kokoro"));
  assert.ok(line({ trouble: "away", code: "system_busy" }).endsWith(" ElevenLabs couldn't be used just now (their word for it: system_busy), so that was Kokoro"));
  assert.ok(line({ trouble: "limit" }).endsWith(" characters used. That's the month's limit, so that was Kokoro"));
});

test("the chat's voice is the online one as it's handed over, still never saying his wake phrase, and the line is read after his first sentence", async () => {
  const { parts, seen } = setUp();
  const wired = voiceParts({ voice: "elevenlabs", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, undefined, undefined, { engine: parts.engine, control: onlineAt() });
  await soundFor(wired.engine, "I listen for Hey Jarvis.", new AbortController().signal);
  assert.deepEqual(seen.texts, [`I listen for ${wakePhraseSaid}.`]);
  const started = await startVoice({ ...parts, line: () => `said ${seen.texts.length}` });
  assert.equal(started.line, "said 2");
  const written: string[] = [];
  let given: VoiceParts | null = null;
  await voiceFor({ voice: "elevenlabs", kokoroVoice: "bm_george", kokoroSpeed: 1, piperVoice: "en_GB-alan-medium", volume: 80 }, new AbortController().signal, (line) => written.push(line), async (got) => ((given = got), started), undefined, undefined, { engine: parts.engine, control: onlineAt() });
  assert.match((given as VoiceParts | null)?.line?.(card) ?? "", /^Voice: ElevenLabs, voice The house voice/);
});

test("a line that stays home and can't be made there is owned up to online, once, with none of its words", async () => {
  const sent: string[] = [];
  const engine = (name: string, how: (text: string) => Uint8Array): SpeechEngine => ({ name, sampleRate: 24_000, splitsSentences: false, async *speak(text) { for await (const piece of text) yield how(piece); }, async check() {} });
  const online = engine("ElevenLabs", (text) => (sent.push(text), new Uint8Array([1])));
  const down = engine("Kokoro", () => { throw new Error("Couldn't reach Kokoro"); });
  const all = async (from: SpeechEngine, text: string, signal = new AbortController().signal) => { const got: number[] = []; for await (const piece of from.speak((async function* () { yield text; })(), signal)) got.push(...piece); return got; };
  const speaker = homeFirst(down, online);
  assert.deepEqual(await all(speaker, "Added quimblefrax to the shopping list."), [1]);
  assert.match(homeUnsaidSay, /Ask me on your phone/);
  assert.doesNotMatch(homeUnsaidSay, /screen/i, "some lines are never on one in the room");
  await assert.rejects(all(speaker, "And quimblefrax again."), /reach Kokoro/);
  assert.deepEqual(sent, [homeUnsaidSay]);
  const stopped = new AbortController();
  stopped.abort();
  await assert.rejects(all(homeFirst(down, online), "quimblefrax", stopped.signal));
  assert.deepEqual(sent, [homeUnsaidSay]);
  assert.deepEqual(await all(homeFirst(engine("Kokoro", () => new Uint8Array([2, 3])), online), "quimblefrax"), [2, 3]);
  const order: string[] = [];
  const twice = homeFirst(engine("Kokoro", (text) => (order.push(`made ${text}`), new Uint8Array([4]))), online);
  for await (const _piece of twice.speak((async function* () { yield "one."; yield "two."; })(), new AbortController().signal)) order.push("heard");
  assert.deepEqual(order, ["made one.", "heard", "made two.", "heard"], "the first sentence never waits for the second");
  assert.deepEqual(sent, [homeUnsaidSay]);
});

test("the room, the wall, the phone, the morning, reminders and the chime all use the one speaker the voice started with", async () => {
  const source = await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  for (const needs of [
    "const starts = voiceFor(config, starting.signal, (line) => process.stdout.write(`${line}\\n`), undefined, undefined, saidWords.all, online);",
    "speakingOnWall(speaker, {",
    "speakerParts(from)",
    "phoneVoice((home === true ? homely(speaking) : speaking).engine, text, signal, true, piece, undefined, online === null || home === true ? {} : { last: online.last, lastUnsaid: online.unsaid })",
    "morningWiring({ token: config.hubToken, signal: closing.signal, speaker,",
    "chimeFor(speaking)",
    "doneSoundsFor(speaking)",
    "...(as === \"answer\" && online !== null ? { last: online.last, lastUnsaid: online.unsaid } : {})",
    "const from = as === \"home\" ? homely(speaking) : speaking;",
    "engine: homeFirst(homeEngine, usual.engine)",
    "const homeEngine = online === null ? null : houseVoice(config, saidWords.all);",
    "houseWordsOf(phrases.flatMap((one) => [one.does, one.parts ?? \"\", ...one.says]))",
    "quiet: () => guestNow || morningLoud",
    "shut: () => lockdownWatch?.shut() ?? true",
  ]) assert.ok(source.includes(needs), needs);
  assert.equal(source.split("createKokoro(").length - 1 + (source.split("createPiper(").length - 1), 0, "no second engine is made on the side");
});

test("only a Jarvis who listens for Hey Jarvis, and should have had a voice, has lost one", () => {
  assert.equal(lostVoice({ voice: "kokoro", ears: "wake" }, "off"), true);
  assert.equal(lostVoice({ voice: "piper", ears: "wake" }, "off"), true);
  assert.equal(lostVoice({ voice: "kokoro", ears: "wake" }, "kokoro"), false, "it started");
  assert.equal(lostVoice({ voice: "off", ears: "wake" }, "off"), false, "it was never asked for");
  assert.equal(lostVoice({ voice: "kokoro", ears: "push" }, "off"), false, "someone is sitting at his window");
  assert.equal(lostVoice({ voice: "kokoro", ears: "off" }, "off"), false);
});

test("starting with no voice puts one message in the phone inbox, saying when and what to do, and a hub that won't take it is only noted", async () => {
  const seen: { method?: string; url?: string; token?: string; body: unknown }[] = [];
  let status = 201;
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (piece: Buffer) => (raw += piece.toString()));
    request.on("end", () => {
      seen.push({ method: request.method, url: request.url, token: request.headers.authorization, body: JSON.parse(raw) });
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(status === 201 ? { id: "0123abcd" } : { error: "The phone inbox is switched off" }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const at = new Date("2026-12-18T06:05:00Z");
  const signal = new AbortController().signal;
  assert.equal(await tellNoVoice("token-for-tests", at, signal, url), noVoiceToldNote);
  assert.deepEqual(seen, [{ method: "POST", url: "/inbox", token: "Bearer token-for-tests", body: { title: noVoiceTitle, text: noVoiceText(at) } }]);
  assert.match(noVoiceText(at), /^I started at 06:05 without my voice, .*morning wake-up.*home-hub-jarvis restart/);
  status = 404;
  assert.equal(await tellNoVoice("token-for-tests", at, signal, url), "your phone wasn't told his voice didn't start: The phone inbox is switched off");
  await new Promise<void>((resolve) => server.close(() => resolve()));
  assert.match(await tellNoVoice("token-for-tests", at, signal, url), /^your phone wasn't told his voice didn't start: /);
});

test("the chat sends that message as soon as it knows the voice didn't start", async () => {
  const source = await readFile(new URL("../src/jarvis.ts", import.meta.url), "utf8");
  const told = source.indexOf("if (lostVoice(config, started.mode) && config.hubToken !== null) void tellNoVoice(config.hubToken, new Date(), closing.signal).then(noteLine);");
  assert.ok(told > source.indexOf("const started = await starts;") && told < source.indexOf("await runChat("), "after the voice was tried and before the chat");
});
