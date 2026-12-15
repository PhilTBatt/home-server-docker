import { bytesPerSecond, recordingRate } from "./recorder.js";
import { connectWyoming, transcribe, type WyomingConnection } from "./wyoming-client.js";

export const whisperHost = "whisper";
export const whisperPort = 10300;
export const textLimitMs = 60_000;

export type ToText = (sound: Uint8Array, signal: AbortSignal) => Promise<string>;

export type WhisperOptions = { host?: string; port?: number; limitMs?: number };

export function whisperOptions(config: { whisperLimitMs?: number }): WhisperOptions {
  return config.whisperLimitMs === undefined ? {} : { limitMs: config.whisperLimitMs };
}

export function whisperText(options: WhisperOptions = {}): ToText {
  const host = options.host ?? whisperHost;
  const port = options.port ?? whisperPort;
  const limitMs = options.limitMs ?? textLimitMs;
  return async (sound, signal) => {
    const tooLong = AbortSignal.timeout(limitMs);
    const within = AbortSignal.any([signal, tooLong]);
    let connection: WyomingConnection | null = null;
    try {
      connection = await connectWyoming({ host, port, signal: within });
      const text = await transcribe(connection, sound, { rate: recordingRate, width: 2, channels: 1 }, null, within);
      return text.replace(/\s+/g, " ").trim();
    } catch (error) {
      if (tooLong.aborted) throw new Error(`Whisper took longer than ${limitMs / 1000} seconds`);
      throw error;
    } finally {
      connection?.close();
    }
  };
}

export const warmClipBytes = bytesPerSecond;
export const warmCheckMs = 15_000;

export type TimedWhisper = { toText: ToText; warm(signal: AbortSignal): Promise<void>; busy(): boolean; quietMs(): number | null };

function gapText(gapMs: number | null): string {
  return gapMs === null ? "the first since ears started" : `${Math.round(gapMs / 1000)} seconds after the one before ended`;
}

export function timedWhisper(toText: ToText, log: (line: string) => void, now: () => number = () => performance.now()): TimedWhisper {
  let going = 0;
  let endedAt: number | null = null;
  const timed = async (sound: Uint8Array, signal: AbortSignal, line: (made: boolean, ms: number, gap: string) => string): Promise<string> => {
    const began = now();
    const gap = gapText(going > 0 ? 0 : endedAt === null ? null : began - endedAt);
    going++;
    let made = false;
    try {
      const text = await toText(sound, signal);
      made = true;
      return text;
    } finally {
      going--;
      endedAt = now();
      log(line(made, Math.round(endedAt - began), gap));
    }
  };
  return {
    toText: (sound, signal) => timed(sound, signal, (made, ms, gap) => (made ? `Whisper run: text in ${ms} ms, ${gap}.` : `Whisper run: no text after ${ms} ms, ${gap}.`)),
    warm: (signal) =>
      timed(new Uint8Array(warmClipBytes), signal, (made, ms, gap) => (made ? `Whisper kept warm in ${ms} ms, ${gap}.` : `Whisper wasn't kept warm: no answer after ${ms} ms, ${gap}.`)).then(
        () => {},
        () => {},
      ),
    busy: () => going > 0,
    quietMs: () => (going > 0 ? 0 : endedAt === null ? null : now() - endedAt),
  };
}

export type KeepWarm = { stop(): void };

export function keepWarm(whisper: TimedWhisper, options: { everyMs: number; idle: () => boolean; checkMs?: number }): KeepWarm {
  const calledOff = new AbortController();
  const timer = setInterval(() => {
    if (!options.idle() || whisper.busy()) return;
    const quiet = whisper.quietMs();
    if (quiet !== null && quiet < options.everyMs) return;
    void whisper.warm(calledOff.signal);
  }, options.checkMs ?? warmCheckMs);
  timer.unref();
  return {
    stop() {
      clearInterval(timer);
      calledOff.abort(new Error("ears is stopping"));
    },
  };
}
