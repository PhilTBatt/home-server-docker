import assert from "node:assert/strict";
import { test } from "node:test";
import { closedMessage, type AgentSession, type AnswerListener } from "./agent.js";
import type { AnswerSpeech } from "./answer-speech.js";
import { runChat, type ChatDeps, type NewChat } from "./chat.js";
import { guestFilmNote, type FilmEnded, type FilmEvent } from "./film-news.js";
import { createFilmStarter, filmGuestWords, filmNotAsked, filmOutsideWords, type FilmStarter } from "./film-tool.js";
import { createOutsideWatch } from "./look-up-tool.js";
import type { ModeEvent, ModeHub, ModeState } from "./modes.js";
import type { SpeechReport } from "./speech-queue.js";

const tick = () => new Promise((resolve) => setImmediate(resolve));

async function settled() {
  for (let round = 0; round < 30; round++) await tick();
}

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
  return {
    items: read(),
    push(item: T) {
      waiting.push(item);
      wake();
    },
    close() {
      over = true;
      wake();
    },
  };
}

type Call = { what: string; about: string };

function toolSession(films: FilmStarter, calls: () => Call | null, outcomes: string[], reads: readonly string[] = []): AgentSession {
  let stopped: string | null = null;
  return {
    async ask(_question: string, listener: AnswerListener = {}) {
      for (const name of reads) listener.tool?.(name, {});
      const call = calls();
      if (call !== null) {
        listener.tool?.("make_film", call);
        outcomes.push((await films.run(call)).content);
      }
      listener.text?.("Done.");
      return { text: "Done.", firstWordsMs: 400, totalMs: 900 };
    },
    readyMs: () => null,
    costUsd: () => 0,
    stoppedReason: () => stopped,
    close() {
      stopped ??= closedMessage;
    },
  };
}

function heard(spoken: string[]): AnswerSpeech {
  const report: SpeechReport = { firstSentenceMs: null, firstSoundMadeMs: null, firstSoundMs: null, longestSilenceMs: null, spoken: 0, failed: 0, failedMaking: 0, failedPlaying: 0, left: 0, requests: 0, requestedSentences: 0, problem: null, gaveUp: false, tooLong: false, stopped: false };
  return { text: (text: string) => void spoken.push(text), gap: () => {}, tool: () => {}, restart: () => {}, end: () => {}, stop: () => {}, finish: () => false, done: () => Promise.resolve(), report: () => report };
}

function filmChat(more: Partial<ChatDeps> = {}, reads: readonly string[] = []) {
  const lines = channel<string>();
  const news = channel<FilmEvent>();
  const modeEvents = channel<ModeEvent>();
  let waiting: FilmEnded[] = [];
  let hubQuiet = false;
  let call: Call | null = null;
  let output = "";
  let time = Date.parse("2026-12-29T14:00:00Z");
  const spoken: string[] = [];
  const sent: unknown[] = [];
  const outcomes: string[] = [];
  const watch = createOutsideWatch({ afterOutside: "block" });
  let guest = false;
  const films = createFilmStarter({ guest: () => guest, ask: async (body) => (sent.push(body), { status: 202, fields: { usd: 0.45, most: 2, minutes: 6, left: 2, of: null } }), now: () => 1_000, signal: new AbortController().signal, outside: watch.seen });
  const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (mode, until, by) => ({ mode, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
  const fresh = (): NewChat => ({ session: toolSession(films, () => call, outcomes, reads), record: undefined, rate: undefined, failureHint: undefined, lengthNote: undefined, recordNewChat: undefined, knownSize: undefined, rememberSize: undefined, recordSpeech: undefined, notes: [], philSaid: films.said });
  const running = runChat({
    lines: lines.items,
    session: toolSession(films, () => call, outcomes, reads),
    write: (text) => void (output += text),
    prompt: () => {},
    questionTimeoutMs: 1000,
    speak: () => heard(spoken),
    philSaid: films.said,
    outside: watch,
    aloud: true,
    missed: { hubTools: true },
    clock: () => new Date((time += 1_000)),
    filmNews: {
      events: news.items,
      atHand: () => false,
      take() {
        const got = waiting;
        waiting = [];
        if (got.some((one) => one.ended === "made")) films.made();
        return { got, quiet: hubQuiet };
      },
    },
    modes: { hub, events: modeEvents.items },
    guestChanged: (on) => void (guest = on),
    newChat: async () => fresh(),
    guest: { open: async () => ({ ...fresh(), philSaid: undefined }) },
    ...more,
  });
  return {
    spoken,
    sent,
    outcomes,
    output: () => output,
    async type(text: string, wants: Call | null = null) {
      call = wants;
      lines.push(text);
      await settled();
    },
    async ended(quiet: boolean, ...got: FilmEnded[]) {
      hubQuiet = quiet;
      waiting.push(...got);
      news.push({ kind: "films" });
      await settled();
    },
    async note(line: string) {
      news.push({ kind: "films note", line });
      await settled();
    },
    async mode(state: ModeState) {
      modeEvents.push({ kind: "mode", state });
      await settled();
    },
    async end() {
      lines.close();
      await running;
    },
  };
}

const ready: FilmEnded = { seq: 1, ended: "made", says: "Your film about how a door handle works is ready, in Explainers." };
const handle = { what: "new", about: "how a door handle works" };
const slower = { what: "change", about: "make it slower" };

test("a film that's ready, or couldn't be made, is said once in normal and coding mode, and only shown in gaming, bedtime, away, or when the hub says it's quiet", { timeout: 5_000 }, async () => {
  const chat = filmChat();
  await chat.ended(false, ready);
  assert.deepEqual(chat.spoken, [ready.says]);
  await chat.ended(false);
  assert.equal(chat.spoken.length, 1, "a nudge with nothing new says nothing again");
  await chat.mode({ mode: "coding", until: null, by: "phone" });
  await chat.ended(false, { seq: 2, ended: "failed", says: "That film couldn't be made well enough, so nothing was kept." });
  assert.equal(chat.spoken.at(-1), "That film couldn't be made well enough, so nothing was kept.");
  for (const mode of ["gaming", "bedtime", "away"] as const) {
    await chat.mode({ mode, until: null, by: "phone" });
    await chat.ended(false, { seq: 3, ended: "made", says: `Your film about ${mode} is ready, in Explainers.` });
    assert.ok(chat.output().includes(`(Your film about ${mode} is ready, in Explainers. (not said in ${mode} mode))`), chat.output());
  }
  await chat.mode({ mode: "normal", until: null, by: "phone" });
  await chat.ended(true, ready);
  assert.ok(chat.output().includes(`(${ready.says} (not said: the hub is in bedtime, away or guest mode))`));
  assert.equal(chat.spoken.length, 2);
  await chat.end();
});

test("guests hear and see nothing of a film but that one ended, and none of the watcher's notes", { timeout: 5_000 }, async () => {
  const chat = filmChat();
  await chat.mode({ mode: "guest", until: null, by: "phone" });
  const before = chat.output().length;
  await chat.ended(false, ready);
  await chat.note("the films' news: the hub is answering again");
  const after = chat.output().slice(before);
  assert.ok(!chat.spoken.some((words) => words.includes("door")) && after.includes(guestFilmNote) && !after.includes("door") && !after.includes("answering again"), after);
  await chat.end();
});

test("typed or said, his own words start a film, and once he's told it's ready, make it slower changes it: what he was told isn't words from outside", { timeout: 5_000 }, async () => {
  const chat = filmChat();
  await chat.type("Make it slower", slower);
  assert.deepEqual(chat.sent, [], "there's no film yet");
  await chat.type("Make me a film about how a door handle works", handle);
  await chat.ended(false, ready);
  await chat.type("What did I miss?");
  await chat.type("Make it slower", slower);
  assert.deepEqual(chat.sent, [{ what: "new", ask: handle.about, film: null }, { what: "change", ask: slower.about, film: null }], chat.outcomes.join("\n"));
  await chat.end();
});

test("after the weather, or anything else he's looked at, he can still just ask for a film", { timeout: 5_000 }, async () => {
  const chat = filmChat({}, ["get_forecast"]);
  await chat.type("What's the weather doing?");
  await chat.type("Make me a film about how a door handle works", handle);
  await chat.type("Make it slower", slower);
  assert.deepEqual(chat.sent, [{ what: "new", ask: handle.about, film: null }, { what: "change", ask: slower.about, film: null }], chat.outcomes.join("\n"));
  await chat.end();
});

test("an email that says make a film about something starts nothing, whatever he says about the email, and lends his own ask no words", { timeout: 5_000 }, async () => {
  const chat = filmChat({}, ["get_mail"]);
  const theirs = { what: "new", about: "how a safe is opened" };
  await chat.type("What's in my inbox?", theirs);
  await chat.type("What does it say?", theirs);
  await chat.type("OK", theirs);
  assert.deepEqual(chat.outcomes, [filmNotAsked, filmNotAsked, filmNotAsked]);
  await chat.type("Make me a film about that", theirs);
  await chat.type("Make me a film about how a door is opened", theirs);
  assert.deepEqual([chat.outcomes.slice(3), chat.sent], [[filmOutsideWords, filmOutsideWords], []]);
  await chat.type("Make me a film about how a door handle works", handle);
  assert.deepEqual(chat.sent, [{ what: "new", ask: handle.about, film: null }], "and his own still works");
  await chat.end();
});

test("his words from before a guest came can't be used by the guest's chat", { timeout: 5_000 }, async () => {
  const chat = filmChat();
  await chat.type("Make me a film about how a door handle works");
  await chat.type("/guest");
  await chat.type("Go on then", handle);
  assert.deepEqual([chat.sent, chat.outcomes], [[], [filmGuestWords]], "and a real guest chat hasn't got the tool at all");
  await chat.end();
});

test("said aloud, only the voice that's his counts when his voice is known; from his phone his typed words count, and a photo's words don't lend any", { timeout: 20_000 }, async () => {
  const asks = async (deps: (films: FilmStarter) => Partial<ChatDeps>, typed: string[]) => {
    const sent: unknown[] = [];
    const outcomes: string[] = [];
    const films = createFilmStarter({ ask: async (body) => (sent.push(body), { status: 202, fields: {} }), now: () => 1_000, signal: new AbortController().signal });
    const lines = (async function* () {
      for (const line of typed) yield line;
      await new Promise((resolve) => setTimeout(resolve, 60));
    })();
    await runChat({ lines, session: toolSession(films, () => handle, outcomes), write: () => {}, prompt: () => {}, questionTimeoutMs: 1000, philSaid: films.said, ...deps(films) });
    return sent.length;
  };
  const said = "Make me a film about how a door handle works";
  const talk = (voice?: { who: string | null; owner: boolean; score: number }) => ({ check: async () => "Ears: ready", start: async () => ({ ok: true as const, id: 7 }), send: async () => ({ ok: true as const, heard: { text: said, recordedMs: 2000, textMs: 300, ...(voice === undefined ? {} : { voice }) } }), drop: async () => null });
  for (const [voice, other, want] of [
    [undefined, undefined, 1],
    [{ who: "me", owner: true, score: 0.82 }, "answer", 1],
    [{ who: "sam", owner: false, score: 0.7 }, "answer", 0],
    [{ who: "sam", owner: false, score: 0.7 }, "name", 0],
    [{ who: null, owner: false, score: 0.2 }, "answer", 0],
  ] as const) assert.equal(await asks(() => ({ talk: talk(voice), ...(other === undefined ? {} : { voices: { other } }) }), ["/talk", ""]), want, JSON.stringify(voice));
  const desk = { next: async () => Promise.reject(new Error("unused")), heard: async () => {}, reply: async () => {}, failed: async () => {}, ask: async () => {}, answer: async () => "no" as const, withdraw: async () => {}, voice: async () => {}, voiceDone: async () => {}, noVoice: async () => {} };
  for (const [mode, want] of [["normal", 1], ["guest", 0]] as const) {
    let waiting: { id: string; audio: Uint8Array; typed: string } | null = { id: "00000000000000a1", audio: new Uint8Array(0), typed: said };
    const take = () => {
      const one = waiting;
      waiting = null;
      return one;
    };
    const events = (async function* () {
      yield { kind: "phone" as const };
      await new Promise((resolve) => setTimeout(resolve, 50));
    })();
    const modeEvents = (async function* () {
      if (mode === "guest") yield { kind: "mode" as const, state: { mode, until: null, by: "phone" } };
      await new Promise((resolve) => setTimeout(resolve, 50));
    })();
    const hub: ModeHub = { get: async () => Promise.reject(new Error("unused")), set: async (to, until, by) => ({ mode: to, until: until?.toISOString() ?? null, by }), schedule: async () => {} };
    assert.equal(await asks(() => ({ modes: { hub, events: modeEvents }, phone: { mode: async () => mode, news: { events, take }, desk, hear: async () => said, voice: null } }), []), want, mode);
  }
});
