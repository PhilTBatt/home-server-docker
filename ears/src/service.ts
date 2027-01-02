import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createChanges, type Changes } from "./changes.js";
import { isNight, type Config } from "./config.js";
import { createEars, slowAgain, slowTextMs, type Ears, type VoiceGate } from "./ears.js";
import { createLoudness } from "./loudness.js";
import { createBeepLabeller, createSounds, hearsIn, soundsFor } from "./sounds.js";
import { createListener, wakeHost, wakeOff, wakePort, type Listener, type ListenerDeps } from "./listener.js";
import { applyMicSettings, cardRecorder, channelText, findMicCard, type MicCard } from "./mic-card.js";
import { switchEveryMs, switchFile, watchSwitch } from "./mute.js";
import { startRecording, type Recorder } from "./recorder.js";
import { createDetector, loadSilero, type SileroStep } from "./silero.js";
import { earsPort, startEarsServer, wakeOffError, type WakeApi } from "./server.js";
import { loadVoiceId, type VoiceCheck } from "./voice-id.js";
import type { ToText } from "./whisper.js";
import { connectWyoming } from "./wyoming-client.js";

export const pretendMic: Recorder = { command: process.execPath, args: [join(dirname(fileURLToPath(import.meta.url)), "pretend-mic-run.js")] };

export type ServiceOptions = {
  config: Config;
  log: (line: string) => void;
  switchAt?: string;
  everyMs?: number;
  port?: number;
  host?: string;
  recorder?: Recorder;
  limitMs?: number;
  toText?: ToText;
  findCard?: () => Promise<MicCard>;
  setLevel?: (card: number, control: string, level: number) => Promise<void>;
  setBoost?: (card: number, control: string, steps: number) => Promise<void>;
  loadSilero?: () => Promise<SileroStep>;
  loadVoice?: () => Promise<VoiceCheck | null>;
  clock?: () => Date;
  wake?: Partial<Pick<ListenerDeps, "connect" | "presenceMs" | "holdMs" | "gapMs" | "retryMs" | "settleMs" | "startWithinMs" | "quietForMs">> & { claimMs?: number; waitMs?: number; slowTextMs?: number };
};

export type Service = { ears: Ears; server: Server; microphone: string; wake: WakeApi; close(): Promise<void> };

export async function chooseRecorder(options: ServiceOptions): Promise<{ recorder: Recorder; microphone: string }> {
  const { config } = options;
  if (config.microphone === null) return { recorder: options.recorder ?? pretendMic, microphone: "no microphone set" };
  if (config.microphone === "pretend") return { recorder: options.recorder ?? pretendMic, microphone: "the pretend microphone" };
  const card = await (options.findCard ?? (() => findMicCard()))();
  const level = await applyMicSettings(card.number, config, { setLevel: options.setLevel, setBoost: options.setBoost });
  return { recorder: options.recorder ?? cardRecorder(card, config.micChannel ?? null), microphone: `sound card ${card.number}'s microphone (${level}${channelText(config.micChannel ?? null)})` };
}

export const notYoursSoFar = "the voice so far hasn't counted as any voiceprint's";

export function gatedWords(check: VoiceCheck, toText: ToText, guests: () => boolean = () => false): ToText {
  return async (sound, signal) => {
    if (!guests() && (await check(sound)).verdict !== "match") throw new Error(notYoursSoFar);
    return toText(sound, signal);
  };
}

export const notOwnersSoFar = "it's night, and the voice so far hasn't counted as the owner's";

export function nightWords(check: VoiceCheck, toText: ToText, night: () => boolean, guests: () => boolean = () => false): ToText {
  return async (sound, signal) => {
    if (night() && !guests()) {
      const result = await check(sound);
      if (result.verdict !== "match" || result.owner !== true) throw new Error(notOwnersSoFar);
    }
    return toText(sound, signal);
  };
}

export async function startService(options: ServiceOptions): Promise<Service> {
  const { recorder, microphone } = await chooseRecorder(options);
  let step: SileroStep | null = null;
  const sileroEnd = options.config.wake && options.config.wakeEnd === "silero";
  const noiseCheck = options.config.wake && options.config.noiseCheck === true;
  if (sileroEnd || noiseCheck) {
    try {
      step = await (options.loadSilero ?? (() => loadSilero()))();
    } catch (error) {
      throw new Error(`the speech detector couldn't load: ${error instanceof Error ? error.message : String(error)}. ${sileroEnd ? "Set EARS_WAKE_END=loudness to go back to the loudness check" : "Set EARS_NOISE_CHECK=off to go without the check"}`);
    }
  }
  const silero = step;
  const voiceId = options.config.voiceId;
  let check: VoiceCheck | null = null;
  if (voiceId.mode !== "off") {
    try {
      check = await (options.loadVoice ?? (() => loadVoiceId(voiceId)))();
    } catch (error) {
      throw new Error(`voice ID couldn't start: ${error instanceof Error ? error.message : String(error)}. Set EARS_VOICE_ID=off to go without it`);
    }
  }
  const nightHours = options.config.nightVoice;
  const night = nightHours === undefined ? undefined : () => isNight(nightHours, (options.clock ?? (() => new Date()))());
  const voice: VoiceGate | undefined = check === null || voiceId.mode === "off" ? undefined : { check, mode: voiceId.mode, threshold: voiceId.threshold, ...(voiceId.quietLog === true ? { quietLog: true } : {}), ...(night === undefined ? {} : { night }) };
  const heard = options.toText;
  const usualWords = !options.config.turnWords || heard === undefined ? undefined : voice === undefined || voice.mode !== "require" ? heard : gatedWords(voice.check, heard, () => ears.guestsOn());
  const words = usualWords === undefined || voice === undefined || night === undefined ? usualWords : nightWords(voice.check, usualWords, night, () => ears.guestsOn());
  const tuning = options.wake ?? {};
  let changes: Changes | null = null;
  let listener: Listener | null = null;
  const ears = createEars({
    microphone: options.config.microphone,
    record: (by) => (listener === null ? startRecording({ recorder, limitMs: options.limitMs }) : listener.tap(by)),
    log: options.log,
    toText: options.toText,
    voice,
    onlySounds: options.config.noiseCheck === true,
    claimMs: tuning.claimMs,
    slowTextMs: tuning.slowTextMs,
    checked: () => listener?.checked() ?? null,
    idsAfter: Date.now(),
    changed: () => {
      listener?.update();
      changes?.check();
    },
  });
  const run = randomUUID().replaceAll("-", "").slice(0, 16);
  const asked = () => {
    const asking = listener?.asking() ?? null;
    const current = ears.current();
    const early = listener?.early() ?? null;
    return current === null ? {} : { ...(asking === null ? {} : { asking: { id: current.id, ...asking } }), ...(early === null ? {} : { early: { id: current.id, ...early } }) };
  };
  const wakeView = () => {
    const view = listener?.view() ?? wakeOff;
    const slow = listener === null ? null : ears.trouble();
    return { ...view, problem: view.problem ?? (silero === null ? slow : null), ...(slow === null || silero === null ? {} : { slow: slowAgain(tuning.slowTextMs ?? slowTextMs) }), guests: ears.guestsOn() };
  };
  const full = () => ({ ...ears.view(), lastId: ears.lastId(), current: ears.current(), wake: wakeView(), ...asked() });
  changes = createChanges(full);
  const seen = changes;
  const meter = options.config.loudness === true ? createLoudness() : undefined;
  const sounds = options.config.sounds === "beeps" ? createSounds(createBeepLabeller(), undefined, options.log) : undefined;
  if (options.config.wake) {
    listener = createListener({
      ...tuning,
      quietForMs: tuning.quietForMs ?? options.config.wakePauseMs,
      ears: () => ({ state: () => ears.view().state, start: (by, over) => ears.start(by, over), fail: (why) => ears.fail(why) }),
      stream: (onSound) => startRecording({ recorder, limitMs: null, keep: false, onSound }),
      connect: tuning.connect ?? ((signal) => connectWyoming({ host: wakeHost, port: wakePort, signal })),
      detector: silero === null || !sileroEnd ? undefined : () => createDetector(silero),
      check: silero === null || !noiseCheck ? undefined : () => createDetector(silero),
      secondCheck: silero === null ? undefined : () => createDetector(silero),
      checkRunMs: options.config.noiseRunMs,
      interruptCheck: options.config.interruptCheck === true,
      micReopen: options.config.micReopen === true,
      words,
      interrupt: options.config.interrupt,
      loudness: meter,
      sounds,
      log: options.log,
      changed: () => seen.check(),
      limitMs: options.limitMs,
    });
  }
  const hearing = listener;
  const wake: WakeApi = {
    full: () => ({ ...full(), version: seen.version(), run }),
    async wait(after, from, signal, judge = false) {
      const done = hearing?.waiting(judge);
      try {
        if (from === null || from === run) await seen.wait(after, signal, tuning.waitMs);
      } finally {
        done?.();
      }
      return { ...full(), version: seen.version(), run };
    },
    hold(by) {
      hearing?.hold(by);
      return hearing !== null;
    },
    release(by) {
      hearing?.release(by);
      return hearing !== null;
    },
    follow: (withinMs) => (hearing === null ? { ok: false, error: wakeOffError } : hearing.follow(withinMs, () => ears.start("follow"))),
    press: () => (hearing === null ? { ok: false, error: wakeOffError } : hearing.press(() => ears.start("button"))),
    turn: (id, n, verdict) => hearing !== null && ears.current()?.id === id && hearing.judge(n, verdict),
    guests(on) {
      ears.guests(on);
      return hearing !== null;
    },
    facts: (id) => ears.wakeFacts(id),
    markFalse: (id) => ears.markFalse(id),
    ...(meter === undefined ? {} : { loudness: () => (ears.view().state !== "idle" || hearing === null ? null : meter.read()) }),
    ...(sounds === undefined ? {} : { sounds: (after: number) => soundsFor(sounds, hearing !== null && hearsIn(ears.view().state), after) }),
  };
  const watch = await watchSwitch({ read: () => readFile(options.switchAt ?? switchFile, "utf8"), everyMs: options.everyMs ?? switchEveryMs, onMute: () => {
      sounds?.forget();
      void ears.mute(null);
    }, onUnmute: () => void ears.unmute() });
  let server: Server;
  try {
    server = await startEarsServer(ears, options.config.token, options.port ?? earsPort, options.host, wake);
  } catch (error) {
    watch.stop();
    await hearing?.close();
    throw error;
  }
  let closing: Promise<void> | null = null;
  return {
    ears,
    server,
    microphone,
    wake,
    close() {
      closing ??= (async () => {
        watch.stop();
        await ears.mute("ears is shutting down");
        await hearing?.close();
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeAllConnections();
        });
      })();
      return closing;
    },
  };
}
