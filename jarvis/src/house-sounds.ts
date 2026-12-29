import { earsUrl } from "./ears-client.js";
import { hubApiUrl } from "./hub-tools.js";

export const soundLabels = ["beeping", "doorbell", "knocking", "alarm", "dog"] as const;
export type SoundLabel = (typeof soundLabels)[number];
export const houseSoundsModes = ["off", "on", "say"] as const;
export type HouseSoundsMode = (typeof houseSoundsModes)[number];

export const soundsEveryMs = 2_000;
export const soundsOffWaitMs = 60_000;
export const soundsCallMs = 2_000;
export const soundsNudgeMs = 2_000;
export const soundsStaleMs = 2 * 60_000;
export const soundsWaiting = 5;
export const soundTries = 5;

export type EarsSounds = { last: number; sounds: { n: number; label: SoundLabel }[] };
export type ReadSounds = (after: number, signal: AbortSignal) => Promise<EarsSounds | "off">;
export type SendSound = (label: SoundLabel, signal: AbortSignal) => Promise<{ kept: boolean } | "off">;
export type SoundsRelayDeps = { read: ReadSounds; send: SendSound; kept?: (label: SoundLabel) => void; note?: (line: string) => void; pause?: (ms: number, signal: AbortSignal) => Promise<void>; everyMs?: number; offWaitMs?: number };
export type SoundsRelay = { close(): void; done: Promise<void> };
export type HouseSoundEvent = { kind: "house sounds" } | { kind: "house sounds note"; line: string };
export type HouseSoundNews = { events: AsyncIterable<HouseSoundEvent>; take(): SoundLabel[]; add(label: SoundLabel): void; note(line: string): void };

export const earsSoundsOffNote = "house sounds: ears isn't listening for them, so set EARS_SOUNDS=beeps (with EARS_WAKE=on) in ears/.env and start ears again";
export const hubSoundsOffNote = "house sounds: the hub's are off, so set HOUSE_SOUNDS=on in api/.env and restart the hub";
export const soundLostNote = "house sounds: the hub didn't take one after five tries, so it was left out; the next is still sent";
export const guestSoundsNote = "a house sound was heard; it isn't said in guest mode";

const saying: Record<SoundLabel, string> = {
  beeping: "Something's beeping.",
  doorbell: "I think that was the doorbell.",
  knocking: "I think someone's knocking.",
  alarm: "I can hear an alarm.",
  dog: "I heard a dog.",
};

export function houseSoundSay(labels: readonly SoundLabel[]): string {
  return [...new Set(labels)].map((label) => saying[label]).join(" ");
}

export function readHouseSoundsMode(value: string | undefined, ears: string, hub: boolean): HouseSoundsMode {
  const mode = value?.trim() || "off";
  if (!(houseSoundsModes as readonly string[]).includes(mode)) throw new Error(`JARVIS_HOUSE_SOUNDS must be off, on or say, not "${mode}"`);
  if (mode !== "off" && (ears !== "wake" || !hub)) throw new Error(`JARVIS_HOUSE_SOUNDS is ${mode}, but he passes the labels ears hears while it listens for the wake word on to the hub, so it needs JARVIS_EARS=wake and his login for the hub, API_TOKEN, which bash host/jarvis.sh passes in from api/.env. Set those, or set JARVIS_HOUSE_SOUNDS=off`);
  return mode as HouseSoundsMode;
}

export function earsSoundsOf(body: unknown): EarsSounds | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { last, sounds } = body as Record<string, unknown>;
  if (typeof last !== "number" || !Number.isSafeInteger(last) || last < 0 || !Array.isArray(sounds)) return null;
  const read: EarsSounds["sounds"] = [];
  for (const one of sounds) {
    if (typeof one !== "object" || one === null) return null;
    const { n, label } = one as Record<string, unknown>;
    const known = soundLabels.find((word) => word === label);
    if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 1 || n > last || known === undefined) return null;
    read.push({ n, label: known });
  }
  return { last, sounds: read };
}

function waitFor(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    }
    signal.addEventListener("abort", done, { once: true });
  });
}

export function relaySounds(deps: SoundsRelayDeps): SoundsRelay {
  const stopping = new AbortController();
  const signal = stopping.signal;
  const pause = deps.pause ?? waitFor;
  let told: string | null = null;
  const note = (line: string | null) => {
    if (line !== null && line !== told) deps.note?.(line);
    told = line;
  };
  const run = async () => {
    let after: number | null = null;
    let missed = 0;
    while (!signal.aborted) {
      let gap = deps.everyMs ?? soundsEveryMs;
      try {
        const read = await deps.read(after ?? 0, signal);
        if (read === "off") {
          note(earsSoundsOffNote);
          after = null;
          gap = deps.offWaitMs ?? soundsOffWaitMs;
        } else {
          const from: number | null = after === null || read.last < after ? null : after;
          const fresh: EarsSounds["sounds"] = from === null ? [] : read.sounds.filter((one) => one.n > from);
          if (from === null) after = read.last;
          let hubOff = false;
          for (const one of fresh) {
            const answer: { kept: boolean } | "off" | null = await deps.send(one.label, signal).catch((error: unknown) => {
              if (signal.aborted || ++missed >= soundTries) return null;
              throw error;
            });
            if (signal.aborted) return;
            if (answer === "off") {
              hubOff = true;
              break;
            }
            after = one.n;
            if (answer === null) note(soundLostNote);
            missed = 0;
            if (answer?.kept === true) deps.kept?.(one.label);
          }
          after = read.last;
          note(hubOff ? hubSoundsOffNote : null);
          if (hubOff) gap = deps.offWaitMs ?? soundsOffWaitMs;
        }
      } catch {
        if (signal.aborted) return;
      }
      await pause(gap, signal);
    }
  };
  return { close: () => stopping.abort(), done: run() };
}

export function houseSoundNews(signal: AbortSignal, now: () => number = () => Date.now(), wait: (ms: number, signal: AbortSignal) => Promise<void> = waitFor, nudgeMs = soundsNudgeMs): HouseSoundNews {
  let waiting: { label: SoundLabel; at: number }[] = [];
  let notes: string[] = [];
  async function* events(): AsyncGenerator<HouseSoundEvent> {
    while (!signal.aborted) {
      await wait(nudgeMs, signal);
      if (signal.aborted) return;
      const lines = notes;
      notes = [];
      for (const line of lines) yield { kind: "house sounds note", line };
      if (waiting.length > 0) yield { kind: "house sounds" };
    }
  }
  return {
    events: events(),
    take() {
      const fresh = waiting.filter((one) => one.at > now() - soundsStaleMs).map((one) => one.label);
      waiting = [];
      return fresh;
    },
    add(label) {
      waiting = [...waiting, { label, at: now() }].slice(-soundsWaiting);
    },
    note(line) {
      notes.push(line);
    },
  };
}

export function earsSounds(token: string, url = earsUrl): ReadSounds {
  return async (after, signal) => {
    const response = await fetch(`${url}/sounds?after=${after}`, { headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(soundsCallMs)]) });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return "off";
    }
    if (response.status !== 200) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`ears answered ${response.status}`);
    }
    const read = earsSoundsOf(await response.json());
    if (read === null) throw new Error("ears answered without sounds");
    return read;
  };
}

export function soundToHub(token: string, url = hubApiUrl): SendSound {
  return async (label, signal) => {
    const response = await fetch(`${url}/sounds`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ label }), redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(soundsCallMs)]) });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return "off";
    }
    if (response.status !== 200 && response.status !== 201) {
      await response.body?.cancel().catch(() => {});
      throw new Error(`the hub answered ${response.status}`);
    }
    const body: unknown = await response.json();
    return { kept: typeof body === "object" && body !== null && (body as { kept?: unknown }).kept === true };
  };
}
