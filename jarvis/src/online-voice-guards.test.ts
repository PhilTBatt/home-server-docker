import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AgentSession } from "./agent.js";
import { runChat, type ChatDeps } from "./chat.js";
import { createElevenLabs, ElevenProblem, elevenModels, type ElevenLabs } from "./elevenlabs.js";
import { startStandInEleven, standInMadeVoice, standInSound, type StandInEleven } from "./elevenlabs-stand-in.js";
import type { LineStore } from "./line-cache.js";
import { createOnlineVoice, noOnlineVoice, type OnlineVoiceDeps, type OnlineVoiceKept } from "./online-voice-book.js";
import type { PhoneDesk, PhoneEvent, PhoneRequest } from "./phone.js";
import { soundFor, type SpeechEngine } from "./speech.js";
import { homeFirst, homeUnsaidSay } from "./voice.js";

const servers: StandInEleven[] = [];
after(() => Promise.all(servers.map((server) => server.close())));

const never = () => new AbortController().signal;
const pick = { id: standInMadeVoice, name: "The house voice", steady: 50 };
const working = "2026-12-15T09:00:00.000Z";
const december: OnlineVoiceKept = { ...noOnlineVoice(), pick, month: "2026-12", worked: working };
const kokoroSaid = (text: string) => standInSound(text, "kokoro");
const same = (one: Uint8Array, two: Uint8Array) => Buffer.compare(one, two) === 0;
const onlineSaid = (text: string) => standInSound(text, standInMadeVoice);

function shelf(): LineStore & { sounds: Map<string, Uint8Array> } {
  const sounds = new Map<string, Uint8Array>();
  return { sounds, get: async (key) => sounds.get(key) ?? null, put: async (key, sound) => void sounds.set(key, sound) };
}

function asEleven(sound: ElevenLabs["sound"]): ElevenLabs {
  return { model: () => elevenModels.first, moved: () => null, sound, voices: async () => [{ id: pick.id, name: pick.name, about: null, made: true }] };
}

function bookWith(eleven: ElevenLabs, options: Partial<OnlineVoiceDeps> = {}) {
  const clock = { at: Date.parse("2026-12-15T12:00:00Z") };
  const saved: OnlineVoiceKept[] = [];
  const spoken: string[] = [];
  const spare: SpeechEngine = {
    name: "Kokoro",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) {
        spoken.push(piece);
        yield kokoroSaid(piece);
      }
    },
    async check() {},
  };
  const store = shelf();
  const book = createOnlineVoice({ eleven, spare, most: 140_000, kept: december, save: async (kept) => void saved.push(kept), record: async () => {}, shut: () => false, quiet: () => false, note: () => {}, store, now: () => new Date(clock.at), headStartMs: 10_000, ...options });
  after(() => book.close());
  return { book, clock, saved, spoken, store, say: (text: string) => soundFor(book.engine, text, never()) };
}

test("characters taken in one month and refused, or charged for, in the next leave the new month's own count as it is", async () => {
  for (const how of ["refused", "charged"] as const) {
    let arrived = () => {};
    let answer = () => {};
    const there = new Promise<void>((resolve) => (arrived = resolve));
    const held = new Promise<void>((resolve) => (answer = resolve));
    const old = "The last of the old year is a long one.";
    const next = "And the first of the new.";
    const { book, clock, say } = bookWith(
      asEleven(async (text, _voice, _signal, _started, _limits, charged) => {
        if (text === old) {
          arrived();
          await held;
          if (how === "refused") throw new ElevenProblem("away", true);
          charged?.(old.length * 3);
        }
        return onlineSaid(text);
      }),
    );
    clock.at = Date.parse("2026-12-31T23:59:59Z");
    const late = say(old);
    await there;
    clock.at = Date.parse("2027-01-01T00:00:01Z");
    await say(next);
    answer();
    await late;
    assert.deepEqual([book.control.usage().month, book.control.usage().characters], ["2027-01", next.length], how);
  }
});

test("a month that's already used up shows as its limit the moment he starts, before he's said a word", () => {
  const eleven = asEleven(async () => assert.fail("nothing may be sent"));
  assert.equal(bookWith(eleven, { most: 5_000, kept: { ...december, characters: 5_000 } }).book.control.trouble(), "limit");
  assert.equal(bookWith(eleven, { most: 5_000, kept: { ...december, characters: 4_999 } }).book.control.trouble(), null);
});

test("each sentence's characters are being saved before it's sent, so a crash or a power cut can't lose them", async () => {
  const lines = ["One for the book.", "Another for the book.", "And a third."];
  const savedAsSent: number[] = [];
  const { saved, say } = bookWith(asEleven(async (text) => (savedAsSent.push(saved.at(-1)?.characters ?? 0), onlineSaid(text))));
  for (const line of lines) await say(line);
  assert.deepEqual(savedAsSent, lines.map((_, at) => lines.slice(0, at + 1).join("").length));
});

test("a line that stays home and breaks off part way has none of its half let out, so his voice never changes mid-sentence", async () => {
  const from = (name: string, how: (text: string) => AsyncGenerator<Uint8Array>): SpeechEngine => ({ name, sampleRate: 24_000, splitsSentences: false, async *speak(text) { for await (const piece of text) yield* how(piece); }, async check() {} });
  const home = from("Kokoro", async function* (text) {
    yield new Uint8Array([1, 1]);
    if (text.includes("quimblefrax")) throw new Error("Kokoro's reply was cut off part-way");
    yield new Uint8Array([2, 2]);
  });
  const sent: string[] = [];
  const online = from("ElevenLabs", async function* (text) {
    sent.push(text);
    yield new Uint8Array([9, 9]);
  });
  assert.deepEqual([...(await soundFor(homeFirst(home, online), "Added quimblefrax to the list.", never()))], [9, 9]);
  assert.deepEqual(sent, [homeUnsaidSay]);
  assert.deepEqual([...(await soundFor(homeFirst(home, online), "Added jam to the list.", never()))], [1, 1, 2, 2]);
});

test("his words count as his for a whole minute, so a line that took most of one to come still stays home", async () => {
  const secret = "quimblefrax";
  const saidAfter = async (seconds: number): Promise<boolean | undefined> => {
    let at = Date.parse("2026-12-05T12:00:00Z");
    let waiting: PhoneRequest | null = { id: "00000000000000c7", audio: new Uint8Array(0), typed: `read me the ${secret} list` };
    let home: boolean | undefined;
    let over = () => {};
    const done = new Promise<void>((resolve) => (over = resolve));
    const session: AgentSession = { ask: async () => assert.fail("his own code answers this"), readyMs: () => null, costUsd: () => 0, stoppedReason: () => null, close() {} };
    const desk: PhoneDesk = { next: async () => assert.fail("unused"), heard: async () => {}, reply: async () => {}, failed: async () => {}, ask: async () => {}, answer: async () => "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
    const lists = { wordIn: () => ({ kind: "read" as const, list: secret }), act: async () => ((at += seconds * 1_000), { say: `I don't have a ${secret} list.` }) } as unknown as ChatDeps["lists"];
    await runChat({
      lines: (async function* (): AsyncGenerator<string> { await done; })(),
      session,
      write: () => {},
      prompt: () => {},
      questionTimeoutMs: 5_000,
      closing: never(),
      clock: () => new Date(at),
      phoneWords: true,
      lists,
      phone: {
        news: { events: (async function* (): AsyncGenerator<PhoneEvent> { yield { kind: "phone" }; await done; })(), take: () => [waiting, (waiting = null)][0] },
        desk,
        hear: async () => assert.fail("unused"),
        voice: async (_text, _signal, _piece, stays) => ((home = stays), over(), 1),
        mode: async () => "normal",
      },
    });
    return home;
  };
  assert.equal(await saidAfter(58), true, "58 seconds after he said it");
  assert.equal(await saidAfter(62), false, "62 seconds after");
});

const long = "The boiler was serviced this morning, the parcel is in the porch, and nobody has rung since lunch, so the afternoon is yours.";

async function cutAt(part: number, line = long) {
  const server = await startStandInEleven();
  servers.push(server);
  const cut: typeof fetch = async (url, init) => {
    const reply = await fetch(url, init);
    if (!String(url).includes("/text-to-speech/")) return reply;
    const whole = new Uint8Array(await reply.arrayBuffer());
    return new Response(whole.slice(0, Math.floor(whole.length * part)), { status: reply.status, headers: { "content-type": "audio/pcm" } });
  };
  return { server, line, ...bookWith(createElevenLabs({ key: server.key, url: server.url, fetcher: cut })) };
}

test("a sentence that comes back cleanly cut at half or less is said whole by Kokoro instead", async () => {
  for (const part of [0.3, 0.5]) {
    const { spoken, line, say } = await cutAt(part);
    assert.ok(same(await say(line), kokoroSaid(line)), `cut at ${part}`);
    assert.deepEqual(spoken, [line]);
  }
  const { spoken, line, say } = await cutAt(1);
  assert.ok(same(await say(line), onlineSaid(line)));
  assert.deepEqual(spoken, []);
});

test("a line that comes back cleanly cut at 60% is never the one that's kept, so the next time he makes it again", async () => {
  const sampled = async (part: number) => {
    const { server, book, store, line } = await cutAt(part);
    const sound = await book.control.sample(pick.id, 50, line, never());
    return { heard: sound.length, whole: onlineSaid(line).length, kept: store.sounds.size, asked: server.seen.length };
  };
  const short = await sampled(0.6);
  assert.ok(short.heard < short.whole);
  assert.deepEqual([short.kept, short.asked], [0, 1]);
  assert.equal((await sampled(1)).kept, 1);
});
