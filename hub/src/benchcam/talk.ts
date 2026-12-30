import { canHold, createHoldTalk, holdWords } from "../../talk-hold.js";
import { lookAgainMs, onArrival, slotFor, voicePieces, voiceUrl } from "../../talk-voice.js";
import { answerBody, refusedNote } from "../../talk-yes.js";
import { cleaned } from "../circuits/owned.js";

export type TalkState = "waiting" | "taken" | "heard" | "asking" | "answered" | "failed";
export type TalkSeen = { state: TalkState; heard: string | null; text: string | null; question: string | null; asks: number; voiceComing: boolean; voice: boolean; voices?: number };
export type TalkView = { words: string; heard: string; answer: string; question: string; recording: boolean; asleep: boolean; over: boolean };
export type TalkDeps = {
  ask: (method: string, path: string, body?: string) => Promise<{ status: number; json: unknown } | null>;
  sound: (path: string) => Promise<ArrayBuffer | null>;
  context: () => AudioContext;
  later: (work: () => void, ms: number) => () => void;
  now: () => number;
  changed: (view: TalkView) => void;
};

export const pollMs = 700;
export const soundAgainMs = 800;
export const mostSoundTries = 5;
export const giveUpMs = 7 * 60_000;
export const holdHint = "Hold it while you talk, then let go.";
export const stateWords: Readonly<Record<TalkState, string>> = {
  waiting: "Waiting for Jarvis to pick it up...",
  taken: "Jarvis is listening to it...",
  heard: "Jarvis is thinking...",
  asking: "Jarvis needs a yes or no first:",
  answered: "",
  failed: "Jarvis couldn't answer.",
};
export const gaveUpWords = "Stopped waiting for his answer. Hold the button and ask again.";
export const emptyTalk: TalkView = { words: "", heard: "", answer: "", question: "", recording: false, asleep: false, over: true };

const states: readonly string[] = Object.keys(stateWords);

function text(value: unknown, most: number): string | null {
  return typeof value === "string" ? cleaned(value).slice(0, most) : null;
}

export function readTalk(value: unknown): TalkSeen | null {
  if (typeof value !== "object" || value === null) return null;
  const { state, heard, text: said, question, asks, voiceComing, voice, voices } = value as Record<string, unknown>;
  if (typeof state !== "string" || !states.includes(state) || typeof asks !== "number") return null;
  return { state: state as TalkState, heard: text(heard, 400), text: text(said, 1_200), question: text(question, 300), asks, voiceComing: voiceComing === true, voice: voice === true, ...(typeof voices === "number" && Number.isInteger(voices) && voices >= 0 ? { voices: Math.min(voices, 60) } : {}) };
}

export function createBenchTalk(deps: TalkDeps) {
  let view: TalkView = emptyTalk;
  let id: string | null = null;
  let since = 0;
  let misses = 0;
  let stopLooking = (): void => undefined;
  let buffers = 0;
  let wanted = 0;
  let playAt = 0;
  let playing: AudioBufferSourceNode[] = [];
  let fetching = false;
  let asks = 0;

  const show = (next: Partial<TalkView>): void => {
    view = { ...view, ...next };
    deps.changed(view);
  };

  function hush(): void {
    for (const source of playing) {
      try {
        source.stop();
      } catch {
        continue;
      }
    }
    playing = [];
  }

  function clear(): void {
    stopLooking();
    hush();
    id = null;
    misses = 0;
    buffers = 0;
    wanted = 0;
    asks = 0;
    show({ heard: "", answer: "", question: "", over: true });
  }

  async function pieceOf(mine: string): Promise<AudioBuffer | null> {
    try {
      const sound = await deps.sound(voiceUrl(mine, buffers));
      return sound === null || id !== mine ? null : await deps.context().decodeAudioData(sound);
    } catch {
      return null;
    }
  }

  async function fetchVoice(mine: string): Promise<void> {
    if (fetching) return;
    fetching = true;
    let tries = 0;
    try {
      while (id === mine && buffers < wanted) {
        const buffer = await pieceOf(mine);
        if (id !== mine) return;
        if (buffer === null) {
          tries += 1;
          if (tries >= mostSoundTries) return;
          await new Promise<void>((done) => void deps.later(done, soundAgainMs));
          continue;
        }
        tries = 0;
        const context = deps.context();
        if (onArrival(buffers > 0, true) === "start") playAt = context.currentTime;
        buffers += 1;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        const { at, next } = slotFor(context.currentTime, playAt, buffer.duration);
        source.start(at);
        playAt = next;
        playing.push(source);
      }
    } catch {
      return;
    } finally {
      fetching = false;
      if (id !== null && id !== mine && buffers < wanted) void fetchVoice(id);
    }
  }

  function lookSoon(ms: number): void {
    stopLooking = deps.later(() => void look(), ms);
  }

  async function look(): Promise<void> {
    const mine = id;
    if (mine === null) return;
    const reply = await deps.ask("GET", `/api/talk/${encodeURIComponent(mine)}`);
    if (id !== mine) return;
    if (deps.now() - since > giveUpMs) {
      id = null;
      return show({ words: gaveUpWords, question: "", over: true });
    }
    const seen = reply === null || reply.status !== 200 ? null : readTalk(reply.json);
    if (seen === null) {
      if (reply?.status === 404) {
        id = null;
        return show({ words: gaveUpWords, question: "", over: true });
      }
      misses += 1;
      return lookSoon(lookAgainMs(misses, pollMs));
    }
    misses = 0;
    if (seen.state === "asking") asks = seen.asks;
    const over = seen.state === "failed" || (seen.state === "answered" && !seen.voiceComing);
    show({ words: stateWords[seen.state], heard: seen.heard ?? "", answer: seen.text ?? "", question: seen.state === "asking" ? (seen.question ?? "") : "", over });
    wanted = Math.max(wanted, voicePieces(seen));
    if (wanted > buffers) void fetchVoice(mine);
    if (!over) lookSoon(pollMs);
  }

  const hold = createHoldTalk({
    context: deps.context,
    asleep: () => view.asleep,
    lookAgain: () => void status(),
    open: (words) => show({ words }),
    say: (words) => show({ words }),
    recording: (on) => show({ recording: on }),
    extra: async () => ({ headers: {} }),
    sent(sent) {
      id = sent;
      since = deps.now();
      show({ words: stateWords.waiting, asleep: false, over: false });
      lookSoon(pollMs);
    },
    unsent: (code) => show({ asleep: code === 503 || view.asleep }),
  });

  async function status(): Promise<void> {
    const reply = await deps.ask("GET", "/api/talk/status");
    const running = reply !== null && reply.status === 200 && typeof reply.json === "object" && reply.json !== null && (reply.json as Record<string, unknown>).jarvis === true;
    show({ asleep: !running });
  }

  return {
    view: () => view,
    status,
    canHold,
    start(): void {
      if (hold.holding()) return;
      clear();
      void hold.start();
    },
    finish: () => void hold.finish(),
    drop(): void {
      hold.drop();
      clear();
      show({ words: "" });
    },
    async answer(yes: boolean): Promise<void> {
      const mine = id;
      if (mine === null) return;
      const reply = await deps.ask("POST", `/api/talk/${encodeURIComponent(mine)}/answer`, answerBody(yes, asks));
      if (id !== mine) return;
      show(reply === null ? { words: holdWords.unreachable } : reply.status >= 200 && reply.status <= 299 ? { words: yes ? "Told him yes." : "Told him no.", question: "" } : { words: refusedNote(reply.status, reply.json) });
    },
  };
}

export type BenchTalk = ReturnType<typeof createBenchTalk>;
