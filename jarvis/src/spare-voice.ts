import { elevenName } from "./elevenlabs.js";
import { OnlineVoiceProblem, type OnlineTrouble } from "./online-voice.js";
import { soundFor, unlessCalledOff, type SpeechEngine } from "./speech.js";

export const headStartMs = 500;
export const lateMs = 500;
export const awayInARow = 2;
export const firstRestMs = 60_000;
export const nextRestMs = 5 * 60_000;
export const longRestMs = 10 * 60_000;
export const awayKnownMs = 5 * 60_000;

export type Rests = { resting(): OnlineTrouble | null; trouble(): OnlineTrouble | null; failed(trouble: OnlineTrouble): void; worked(): void };

export function createRests(now: () => number): Rests {
  let latest: OnlineTrouble | null = null;
  let until = 0;
  let row = 0;
  let known = 0;
  const forget = () => {
    if (latest !== "away" || now() < Math.max(until, known) + awayKnownMs) return;
    latest = null;
    row = 0;
  };
  return {
    resting: () => (latest !== null && now() < until ? latest : null),
    trouble() {
      forget();
      return latest;
    },
    failed(trouble) {
      forget();
      latest = trouble;
      known = now();
      if (trouble !== "away") {
        row = 0;
        until = now() + longRestMs;
        return;
      }
      row++;
      if (row >= awayInARow) until = now() + (row === awayInARow ? firstRestMs : nextRestMs);
    },
    worked() {
      latest = null;
      until = 0;
      row = 0;
    },
  };
}

export class NothingSent extends Error {
  constructor() {
    super("Nothing goes to the online voice while the hub is locked down");
  }
}

export class OnlineResting extends OnlineVoiceProblem {}

export type SpareVoiceDeps = {
  online: (started: () => void, anyway?: boolean) => SpeechEngine;
  spare: SpeechEngine;
  slow?: () => void;
  stepped?: (trouble: OnlineTrouble) => void;
  headStartMs?: number;
  lateMs?: number;
};

type Made = { by: "online" | "spare" } & ({ sound: Uint8Array } | { error: unknown });

function troubleOf(error: unknown): OnlineTrouble | null {
  if (error instanceof NothingSent) return null;
  return error instanceof OnlineVoiceProblem ? error.trouble : "away";
}

export function spareVoice(deps: SpareVoiceDeps): SpeechEngine {
  async function either(words: string, signal: AbortSignal): Promise<Uint8Array> {
    signal.throwIfAborted();
    const off = { online: new AbortController(), spare: new AbortController() };
    const making = (by: Made["by"], engine: SpeechEngine): Promise<Made> => soundFor(engine, words, AbortSignal.any([signal, off[by].signal])).then((sound) => ({ by, sound }), (error: unknown) => ({ by, error }));
    let timer: NodeJS.Timeout | undefined;
    let begins = () => {};
    const slow = new Promise<"slow">((resolve) => {
      const waiting = (ms: number) => {
        clearTimeout(timer);
        timer = setTimeout(() => resolve("slow"), ms);
      };
      begins = () => waiting(deps.lateMs ?? lateMs);
      waiting(deps.headStartMs ?? headStartMs);
    });
    try {
      const online = making("online", deps.online(() => begins()));
      const first = await unlessCalledOff(Promise.race([online, slow]), signal);
      if (first !== "slow" && "sound" in first) return first.sound;
      const spare = making("spare", deps.spare);
      let ready = first === "slow" ? await unlessCalledOff(Promise.race([online, spare]), signal) : first;
      if (ready.by === "spare" && "error" in ready) ready = await unlessCalledOff(online, signal);
      if ("sound" in ready) {
        off[ready.by === "online" ? "spare" : "online"].abort(new Error("The other voice was ready first"));
        if (ready.by === "spare") {
          deps.slow?.();
          deps.stepped?.("away");
        }
        return ready.sound;
      }
      const filled = await unlessCalledOff(spare, signal);
      if ("error" in filled) {
        const anyway = ready.error instanceof OnlineResting && ready.error.trouble === "away" ? await unlessCalledOff(making("online", deps.online(() => {}, true)), signal) : filled;
        if ("sound" in anyway) return anyway.sound;
        throw filled.error;
      }
      const trouble = troubleOf(ready.error);
      if (trouble !== null) deps.stepped?.(trouble);
      return filled.sound;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    name: elevenName,
    sampleRate: deps.spare.sampleRate,
    splitsSentences: false,
    async *speak(text, signal) {
      for await (const piece of text) if (piece.trim() !== "") yield await either(piece, signal);
    },
    check: (signal) => deps.spare.check(signal).catch((why: unknown) => deps.online(() => {}).check(signal).catch(() => Promise.reject(why))),
  };
}
