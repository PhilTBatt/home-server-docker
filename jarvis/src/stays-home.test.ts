import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AgentSession, AnswerListener } from "./agent.js";
import { speakerParts, startAnswerSpeech } from "./answer-speech.js";
import type { CantDo } from "./cant-do.js";
import { runChat, type ChatDeps } from "./chat.js";
import type { CodeWordReply } from "./code-words.js";
import { createElevenLabs } from "./elevenlabs.js";
import { startStandInEleven, standInMadeVoice, standInSound } from "./elevenlabs-stand-in.js";
import { createOnlineVoice, noOnlineVoice } from "./online-voice-book.js";
import { phoneVoice, type PhoneDesk, type PhoneEvent, type PhoneRequest } from "./phone.js";
import { phrases } from "./phrases.js";
import type { SaidWords } from "./said-words.js";
import type { SpeechEngine } from "./speech.js";
import { atHome, houseWordsOf, naming, quotedMs, quotesHim, staysHome } from "./stays-home.js";
import type { Talk } from "./talk.js";

const secret = "quimblefrax";
const houseWords = houseWordsOf(phrases.flatMap((one) => [one.does, one.parts ?? "", ...one.says]));
const closers: (() => Promise<void>)[] = [];
after(() => Promise.all(closers.map((close) => close())));

function channel<T>() {
  const waiting: T[] = [];
  let over = false;
  let wake = () => {};
  async function* read(): AsyncGenerator<T> {
    for (;;) {
      while (waiting.length === 0 && !over) await new Promise<void>((resolve) => (wake = resolve));
      const next = waiting.shift();
      if (next === undefined) return;
      yield next;
    }
  }
  return { items: read(), push: (item: T) => (waiting.push(item), wake()), close: () => ((over = true), wake()) };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(done: () => boolean, what: string) {
  for (let tries = 0; !done(); tries++) {
    if (tries > 1_500) throw new Error(`waited too long for ${what}`);
    await pause(2);
  }
}

async function setUp(given: Partial<ChatDeps> = {}, question?: string) {
  const eleven = await startStandInEleven();
  closers.push(() => eleven.close());
  const house: string[] = [];
  const kokoro: SpeechEngine = {
    name: "Kokoro",
    sampleRate: 24_000,
    splitsSentences: false,
    async *speak(text) {
      for await (const piece of text) {
        house.push(piece);
        yield standInSound(piece, "kokoro");
      }
    },
    async check() {},
  };
  const online = createOnlineVoice({ eleven: createElevenLabs({ key: eleven.key, url: eleven.url }), spare: kokoro, most: 1_000_000, kept: { ...noOnlineVoice(), pick: { id: standInMadeVoice, name: "The house voice", steady: 50 } }, save: async () => {}, record: async () => {}, shut: () => false, quiet: () => false, note: () => {}, store: { get: async () => null, put: async () => {} }, headStartMs: 5_000, lateMs: 5_000 });
  const speaker = (engine: SpeechEngine) => ({ engine, device: "plughw:0,0", startPlayer: () => ({ write: async () => {}, finish: async () => {}, stop: () => {} }), lastPlayer: { ended: Promise.resolve() } });
  const lines = channel<string>();
  const phoneEvents = channel<PhoneEvent>();
  let waiting: PhoneRequest | null = null;
  let heard = "";
  let output = "";
  let prompts = 0;
  let voiced = 0;
  let speaking: Promise<void> = Promise.resolve();
  const session: AgentSession = {
    async ask(_question: string, listener: AnswerListener = {}) {
      if (question !== undefined) await listener.confirm?.("set_reminder", {});
      listener.text?.("Very good, sir.");
      return { text: "Very good, sir.", firstWordsMs: 1, totalMs: 2 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => null,
    close() {},
  };
  const talk: Talk = { check: async () => "Ears: ready", start: async () => ({ ok: true, id: 20 }), send: async () => ({ ok: true, heard: { text: heard, recordedMs: 1500, textMs: 500 } }), drop: async () => null };
  const desk: PhoneDesk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async () => {}, failed: async () => {}, ask: async () => {}, answer: async () => "yes", withdraw: async () => {}, voice: async () => {}, voiceDone: async () => void voiced++, noVoice: async () => void voiced++ };
  const running = runChat({
    lines: lines.items,
    session,
    write: (text) => void (output += text),
    prompt: () => void prompts++,
    questionTimeoutMs: 5_000,
    talk,
    closing: new AbortController().signal,
    houseWords,
    phoneWords: true,
    clock: () => new Date("2026-12-05T12:00:00Z"),
    speak: (after, _caption, as) => {
      const speech = startAnswerSpeech({ ...speakerParts(speaker(as === "home" ? kokoro : online.engine)), now: () => performance.now(), start: "sentence", after });
      speaking = speech.done();
      return speech;
    },
    ...(question === undefined ? {} : { describe: async () => question, confirm: (_prompt, signal) => new Promise<null>((resolve) => signal.addEventListener("abort", () => resolve(null), { once: true })), spokenYes: { listen: async () => ({ kind: "heard", text: "no", problem: null }), busy: () => false, gapMs: 0, checkMs: 1 } }),
    phone: {
      news: { events: phoneEvents.items, take: () => [waiting, (waiting = null)][0] },
      desk,
      hear: async () => "unused",
      voice: (text, signal, piece, home) => phoneVoice(home === true ? kokoro : online.engine, text, signal, true, piece),
      mode: async () => "normal",
      askPollMs: 1,
      askMs: 300,
      wait: async () => void (await pause(0)),
    },
    ...given,
  });
  return {
    house,
    output: () => output,
    sent: () => eleven.seen.map((one) => String(one.fields.text)),
    async say(text: string) {
      heard = text;
      const count = (words: string) => output.split(words).length;
      const [listening, saying] = [count("(listening for up to"), count("You said: ")];
      lines.push("/talk");
      await until(() => count("(listening for up to") > listening, "listening");
      const before = prompts;
      lines.push("");
      await until(() => count("You said: ") > saying && prompts > before, `an answer to ${text}`).catch((error: Error) => { throw new Error(`${error.message}: ${output}`); });
      await pause(5);
      await speaking;
    },
    async phone(text: string) {
      const before = voiced;
      waiting = { id: "00000000000000c7", audio: new Uint8Array(0), typed: text };
      phoneEvents.push({ kind: "phone" });
      await until(() => voiced > before, `the phone's answer to ${text}`);
    },
    async end() {
      lines.close();
      phoneEvents.close();
      await running;
      await online.close();
    },
  };
}

type Case = { name: string; deps?: Partial<ChatDeps>; before?: string[]; say: string; phone?: false; question?: string };

const replying = (reply: CodeWordReply) => async () => reply;
const saidWords: SaidWords = { all: () => [], own: () => [], add: async (word, said) => ({ added: { word, said } }), remove: async () => true, changed: () => () => {} };
const couldnt: CantDo = { at: "2026-12-05T10:00:00.000Z", kind: "cant", asked: `make me a ${secret}`, said: `I can't make a ${secret}.` } as CantDo;
const listAdd = { lists: { wordIn: (said: string) => (/shopping/.test(said) ? { kind: "add" as const, list: "shopping", items: [secret] } : null), act: replying({ say: `Added ${secret} to the shopping list.`, did: { what: `added ${secret} to the shopping list`, undo: { kind: "none", why: `${secret} is gone` } } }) } } as unknown as Partial<ChatDeps>;

const cases: Case[] = [
  { name: "a list", deps: listAdd, say: `add ${secret} to the shopping list` },
  { name: "the build list", deps: { buildList: replying({ say: `On the build list: ${secret}.` }) }, say: `add ${secret} to the build list` },
  { name: "taking it off the build list", deps: { buildList: replying({ say: `Off the build list: ${secret}.` }) }, say: "take the last one off the build list" },
  { name: "the print list", deps: { printList: replying({ say: `${secret} is on the print list.` }) }, say: `add ${secret} to the print list` },
  { name: "a model", deps: { modelPage: replying({ say: `The model for ${secret} is on the wall.` }) }, say: `show me the model for ${secret}` },
  { name: "a word he's taught", deps: { saidWords }, say: `${secret} is pronounced like quimblefracks` },
  { name: "what he heard", deps: { wakeWhy: { facts: async () => null, mark: async () => "gone" as never } }, before: [`the word is ${secret}`], say: "what did you hear", phone: false },
  { name: "what he couldn't do", deps: { cantDo: { add: async () => {}, all: async () => [couldnt], clear: async () => {} } }, say: "what couldn't you do" },
  { name: "what he just did", deps: { ...listAdd, journal: true }, before: [`add ${secret} to the shopping list`], say: "what did you just do" },
  { name: "undoing it", deps: { ...listAdd, journal: true }, before: [`add ${secret} to the shopping list`], say: "undo that" },
  { name: "saying it again", deps: { ...listAdd, sayAgain: true }, before: [`add ${secret} to the shopping list`], say: "say that again", phone: false },
  { name: "a light he doesn't know", deps: { lights: replying({ say: `I don't know a light called ${secret}.` }) }, say: `turn the ${secret} light on` },
  { name: "a line nobody marked", deps: { lists: { wordIn: () => ({ kind: "read" as const, list: secret }), act: replying({ say: `I don't have a ${secret} list.` }) } } as unknown as Partial<ChatDeps>, say: `read me the ${secret} list` },
  { name: "the question before an action", question: `Jarvis wants to set a reminder that will reach your phone as "${secret}". Type yes to let him, or anything else to stop it`, say: `remind me about ${secret}`, phone: false },
];

test("a secret word he says never reaches the online voice in a line of his own code's, in the room or on the phone, though Kokoro says it", async () => {
  for (const one of cases) {
    for (const where of one.phone === false ? (["room"] as const) : (["room", "phone"] as const)) {
      const chat = await setUp(one.deps, one.question);
      for (const line of one.before ?? []) await chat.say(line);
      const already = chat.house.length;
      if (where === "room") await chat.say(one.say);
      else await chat.phone(one.say);
      await chat.end();
      const what = `${one.name}, ${where}: ${chat.output()}`;
      assert.ok(chat.house.slice(already).some((line) => line.includes(secret)), `Kokoro never said it: ${what}`);
      assert.ok(!chat.sent().some((line) => line.includes(secret)), `it was sent: ${what}`);
    }
  }
});

test("an ordinary answer, and a fixed line with none of his own words in it, still come in the online voice", async () => {
  const chat = await setUp({ lights: replying({ say: "The desk lamp is on." }) });
  await chat.say("what do you make of the weather");
  await chat.say("what time is it");
  await chat.say("turn the desk lamp on");
  await chat.phone("what time is it");
  await chat.end();
  assert.deepEqual(chat.house, []);
  assert.ok(chat.sent().includes("Very good, sir."));
  assert.ok(chat.sent().includes("The desk lamp is on."), "a light the hub knows by that name isn't his own words");
});

test("words he used a while ago don't change which voice a line comes in", async () => {
  let at = Date.parse("2026-12-05T12:00:00Z");
  const chat = await setUp({ clock: () => new Date(at), lights: replying({ say: `The desk lamp is on, near the ${secret}.` }) });
  await chat.say(`what do you make of the ${secret}`);
  at += quotedMs + 1_000;
  await chat.phone("turn the desk lamp on");
  await chat.end();
  assert.ok(chat.sent().some((line) => line.includes(secret)));
});

test("a line is his if it repeats a word he used that isn't one of the house's own", () => {
  const house = houseWordsOf(["turn the light on", "Show me the trains"]);
  assert.equal(quotesHim("The light's on.", "Turn the light on", house), false);
  assert.equal(quotesHim("Added Mum's jam.", "add mum's jam", house), true);
  assert.equal(quotesHim("Added MUM\u2019S jam.", "it's for Mum", house), true);
  assert.equal(quotesHim("It is so.", "so it is", house), false, "words under three letters say nothing");
  assert.equal(quotesHim("The code is 4821.", "4821", house), true);
  assert.equal(quotesHim("Anything.", null), false);
  assert.equal(quotesHim("The desk lamp is on.", "turn the desk lamp on", house, "desk lamp"), false);
  assert.equal(quotesHim("The trains", "the trains"), true, "with no house words given it fails closed");
});

test("a mark decides before the words do, and only a name the hub knew is let through", () => {
  assert.equal(staysHome(atHome({ say: "Done." }), null), true);
  assert.equal(staysHome({ say: "Jam it is.", home: false }, "jam"), false);
  assert.equal(staysHome({ say: "Jam it is." }, "jam"), true);
  assert.deepEqual(naming({ say: "The desk lamp is on." }, "desk lamp"), { say: "The desk lamp is on.", names: "desk lamp" });
  for (const say of ["I don't know a light called fred.", "I couldn't set the fred light. The hub didn't answer."]) assert.deepEqual(naming({ say }, "fred"), { say, home: true });
});
