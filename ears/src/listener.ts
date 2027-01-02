import type { EarsState } from "./ears.js";
import { backgroundLevel, createFrames, createQuietEnd, createSpeechEnd, frameMs, quietForMs, softLevel, speakingLevel } from "./levels.js";
import type { Loudness } from "./loudness.js";
import type { Sounds } from "./sounds.js";
import { bytesPerSecond, recordingRate, type Recording } from "./recorder.js";
import { sileroChunk, sileroThreshold, type Detector } from "./silero.js";
import { startTap, type Asking, type By, type Tap } from "./tap.js";
import type { WyomingConnection } from "./wyoming-client.js";

export const wakeWord = "hey_jarvis";
export const wakeHost = "openwakeword";
export const wakePort = 10400;
export const retryMs = 5_000;
export const presenceMs = 5_000;
export const holdMs = 15_000;
export const gapMs = 500;
export const beforeMs = 500;
export const backgroundMs = 3_000;
export const behindBytes = 2 * bytesPerSecond;
export const wholeMsBytes = bytesPerSecond / 1000;
export const longestPieceBytes = bytesPerSecond;
export const lateMs = 2_000;
export const roomFrames = 10;
export const cutInMs = 300;
export const checkMs = 1_500;
export const checkSpeechMs = 300;
export const checkLimitMs = 1_000;
export const checkSpanMs = 1_000;
export const micQuietMs = 5_000;
export const micReopens = 3;
export const howToRestart = "bash host/ears.sh stop, then start, then unmute";

function secondsOf(ms: number): string {
  const value = Math.round(ms / 100) / 10;
  return `${value} second${value === 1 ? "" : "s"}`;
}

export function micQuietProblem(ms: number): string {
  return `the microphone has sent no sound for ${secondsOf(ms)}, so ears can't hear you. If it stays like this, run ${howToRestart}`;
}

export function micReopeningProblem(ms: number, attempt: number): string {
  return `the microphone sent no sound for ${secondsOf(ms)}, so ears is opening it again (try ${attempt} of ${micReopens})`;
}

export const micGaveUpProblem = `the microphone sends no sound, and opening it again ${micReopens} times didn't bring it back, so ears can't hear you. Run ${howToRestart}`;

const format = { rate: recordingRate, width: 2, channels: 1 };

export type Interrupt = "off" | "wake" | "speech";

export type WakeView = { on: boolean; listening: boolean; held: boolean; problem: string | null; late: { count: number; behindMs: number | null }; interrupt?: "wake" | "speech"; noise?: number; noiseRunMs?: number; interruptCheck?: true; micReopen?: true };

export const wakeOff: WakeView = { on: false, listening: false, held: false, problem: null, late: { count: 0, behindMs: null } };

export type ListenerEars = { state(): EarsState; start(by: By, over?: boolean): { ok: true } | { ok: false; error: string }; fail(why: string): void };

export type ListenerDeps = {
  ears: () => ListenerEars;
  stream: (onSound: (sound: Buffer) => void) => Recording;
  connect: (signal: AbortSignal) => Promise<WyomingConnection>;
  log: (line: string) => void;
  changed: () => void;
  now?: () => number;
  word?: string;
  retryMs?: number;
  presenceMs?: number;
  holdMs?: number;
  gapMs?: number;
  beforeMs?: number;
  backgroundMs?: number;
  behindBytes?: number;
  lateMs?: number;
  settleMs?: number;
  startWithinMs?: number;
  quietForMs?: number;
  limitMs?: number;
  detector?: () => Detector;
  check?: () => Detector;
  secondCheck?: () => Detector;
  checkMs?: number;
  checkSpeechMs?: number;
  checkRunMs?: number;
  interruptCheck?: boolean;
  words?: (sound: Uint8Array, signal: AbortSignal) => Promise<string>;
  interrupt?: Interrupt;
  loudness?: Loudness;
  sounds?: Sounds;
  recent?: (keep: number) => Recent;
  micQuietMs?: number;
  micReopen?: boolean;
};

export type Listener = {
  view(): WakeView;
  tap(by: By): Tap;
  update(): void;
  waiting(judge?: boolean): () => void;
  asking(): Asking | null;
  early(): Asking | null;
  judge(n: number, verdict: "done" | "more"): boolean;
  hold(by: string): void;
  release(by: string): void;
  follow<T>(withinMs: number, start: () => T): T | { ok: false; error: string };
  press<T extends { ok: boolean; error?: string }>(start: () => T): T | { ok: false; error: string };
  close(): Promise<void>;
  checked(): { speechMs: number; runMs: number; cutIn?: true } | null;
};

export const notListening = "Heard the wake word while it wasn't being listened for, so it was ignored.";
export const stillSpeaking = "a Jarvis chat is still speaking, so ears can't listen for a follow-up yet";
export const noRoomYet = "ears hasn't heard the room yet, so it couldn't tell speech from it";
export const noChatWaiting = "no Jarvis chat is waiting with JARVIS_EARS=wake, so nothing would take what you say";
export const stillSpeakingPress = "Jarvis is still speaking, so ears can't listen yet. Press again when he's finished";

function reasonOf(error: unknown): string {
  const text = (error instanceof Error ? error.message : String(error)).replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/ {2,}/g, " ").trim();
  return text.length > 200 ? `${text.slice(0, 199)}…` : text;
}

export function soundBytes(ms: number): number {
  return Math.round(((ms / 1000) * bytesPerSecond) / 2) * 2;
}

function joined(pieces: readonly Uint8Array[]): Uint8Array {
  const whole = new Uint8Array(pieces.reduce((sum, piece) => sum + piece.length, 0));
  let at = 0;
  for (const piece of pieces) {
    whole.set(piece, at);
    at += piece.length;
  }
  return whole;
}

export type Recent = { push(piece: Uint8Array): void; clear(): void; all(): Uint8Array; bytes(): number };

export function createRecent(keep: number): Recent {
  let pieces: Uint8Array[] = [];
  let bytes = 0;
  return {
    push(piece) {
      pieces.push(piece);
      bytes += piece.length;
      while (pieces.length > 1 && bytes - pieces[0].length >= keep) bytes -= (pieces.shift() as Uint8Array).length;
    },
    clear() {
      pieces = [];
      bytes = 0;
    },
    all: () => joined(pieces),
    bytes: () => bytes,
  };
}

export function soundAround(kept: Uint8Array, endsAt: number, woke: number, before: number): { before: Uint8Array; since: Uint8Array } {
  const place = (bytes: number) => {
    const from = Math.min(kept.length, Math.max(0, bytes - (endsAt - kept.length)));
    return from - (from % 2);
  };
  const own = Number.isFinite(woke) ? woke : endsAt;
  const judged = place(Math.max(own, endsAt - before));
  return { before: kept.slice(place(Math.min(own, endsAt - before)), judged), since: kept.slice(judged) };
}

export function createListener(deps: ListenerDeps): Listener {
  const now = deps.now ?? (() => performance.now());
  const word = deps.word ?? wakeWord;
  const keepBefore = soundBytes(deps.beforeMs ?? beforeMs);
  const lateLimit = deps.lateMs ?? lateMs;
  const checkBytes = soundBytes(deps.checkMs ?? checkMs);
  const chunkMs = (sileroChunk / recordingRate) * 1000;
  const keepLevels = Math.max(1, Math.round((deps.backgroundMs ?? backgroundMs) / frameMs));
  const interrupt = deps.interrupt ?? "off";
  const spanPieces = Math.max(1, Math.round(checkSpanMs / chunkMs));
  const checkRun = deps.check === undefined ? undefined : deps.checkRunMs;
  const interruptCheck = deps.check !== undefined && deps.interruptCheck === true;
  const secondCheck = deps.check ?? deps.secondCheck;
  const keepLately = Math.max(keepBefore, secondCheck === undefined ? 0 : checkBytes) + soundBytes(lateLimit);
  const cutInFrames = Math.max(1, Math.round(cutInMs / frameMs));
  const frames = createFrames();
  let stream: Recording | null = null;
  let tap: Tap | null = null;
  let detector: WyomingConnection | null = null;
  let connecting: AbortController | null = null;
  let retryAt = -Infinity;
  let problem: string | null = null;
  let feeding = false;
  let waits = 0;
  let lastWaitEnd = -Infinity;
  let judges = 0;
  let lastJudgeEnd = -Infinity;
  const holds = new Map<string, number>();
  let gapUntil = -Infinity;
  let closing: Promise<void> | null = null;
  let sentBytes = 0;
  let carry: number | null = null;
  let unsent = new Uint8Array(0);
  let ignored: WakeView["late"] = { count: 0, behindMs: null };
  let noise = 0;
  const lately = (deps.recent ?? createRecent)(keepLately);
  let heardBytes = 0;
  let cleanFrom = 0;
  let cutInAt: number | null = null;
  const quietLimit = deps.micQuietMs ?? micQuietMs;
  const reopening = deps.micReopen === true;
  let soundAt = -Infinity;
  let quietSince: number | null = null;
  let micProblem: string | null = null;
  let reopens = 0;
  let checking = false;
  let wakeCheck: { speechMs: number; runMs: number; cutIn?: true } | null = null;
  let voiceAt = -Infinity;
  let levels: number[] = [];
  let pendingWake: { before: Uint8Array; since: Uint8Array; background: number } | null = null;
  let pendingFollow: { withinMs: number; background: number } | null = null;
  let pendingPress: { background: number } | null = null;
  let loudFrames = 0;
  let lastBackground: number | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let closed = false;

  const present = (at = now()) => waits > 0 || at < lastWaitEnd + (deps.presenceMs ?? presenceMs);
  const judging = () => judges > 0 || now() < lastJudgeEnd + (deps.presenceMs ?? presenceMs);
  const heldUntil = () => {
    const at = now();
    for (const [by, until] of holds) if (until <= at) holds.delete(by);
    return holds.size === 0 ? -Infinity : Math.max(...holds.values());
  };
  const held = () => now() < heldUntil();
  const live = (state: EarsState) => state === "idle" || state === "recording" || state === "working";
  const deaf = () => interrupt === "off" && held();
  const hisVoice = () => (interrupt === "wake" ? held() || now() < gapUntil : interrupt === "off" && held());
  const hears = (state: EarsState) => state === "idle" || (state === "working" && secondCheck !== undefined);
  const canFeed = () => !closed && tap === null && stream !== null && detector !== null && present() && !deaf() && (interrupt !== "off" || now() >= gapUntil) && hears(deps.ears().state());
  const room = () => (levels.length >= roomFrames ? backgroundLevel(levels) : (lastBackground ?? (levels.length === 0 ? null : backgroundLevel(levels))));

  const setProblem = (text: string) => {
    if (text === problem) return;
    problem = text;
    deps.log(`The wake word isn't working: ${text}.`);
  };
  const micForget = () => {
    quietSince = null;
    micProblem = null;
    reopens = 0;
  };
  const micHeard = () => {
    soundAt = now();
    if (quietSince === null) return;
    deps.log(`The microphone is sending sound again, after ${secondsOf(soundAt - quietSince)} of none.`);
    micForget();
    schedule();
    deps.changed();
  };
  const forget = () => {
    loudFrames = 0;
    if (levels.length >= roomFrames) lastBackground = backgroundLevel(levels);
    unsent = new Uint8Array(0);
    frames.clear();
    lately.clear();
    levels = [];
    deps.loudness?.clear();
    deps.sounds?.clear();
  };
  const send = (connection: WyomingConnection, type: string, payload: Uint8Array | null = null) => {
    connection.send({ type, data: type === "audio-stop" ? {} : { ...format }, payload }).catch((error: unknown) => lost(connection, reasonOf(error)));
  };
  const startFeeding = (connection: WyomingConnection) => {
    feeding = true;
    sentBytes = 0;
    forget();
    send(connection, "audio-start");
    deps.changed();
  };
  const stopFeeding = () => {
    if (!feeding) return;
    feeding = false;
    forget();
    if (detector !== null) send(detector, "audio-stop");
    deps.changed();
  };
  const lost = (connection: WyomingConnection, why: string) => {
    if (detector !== connection) return;
    detector = null;
    feeding = false;
    forget();
    connection.close();
    setProblem(`the wake-word server stopped answering (${why})`);
    retryAt = now() + (deps.retryMs ?? retryMs);
    update();
  };
  const dropDetector = () => {
    const connection = detector;
    detector = null;
    feeding = false;
    forget();
    connection?.close();
  };
  const keptFrom = (woke: number) => {
    const kept = lately.all();
    return soundAround(kept.subarray(Math.min(kept.length, Math.max(0, cleanFrom - (heardBytes - kept.length)))), heardBytes, woke, keepBefore);
  };
  const takeWake = (cutIn: boolean, woke: number, late: number, check: { speechMs: number; runMs: number; cutIn?: true } | null = null) => {
    wakeCheck = check;
    const background = room() ?? backgroundLevel(levels);
    const sound = cutIn ? { before: new Uint8Array(0), since: new Uint8Array(0) } : keptFrom(woke);
    deps.log(`The wake word reached ears ${Math.round(late)} ms after its own time.`);
    deps.log(`Heard the wake word. The room's background is ${background}, so speech is anything above ${speakingLevel(background)}.`);
    if (cutIn) deps.log("It came while Jarvis was speaking, so it cuts in.");
    cutInAt = cutIn ? now() : null;
    lastBackground = background;
    pendingWake = { ...sound, background };
    const started = deps.ears().start("wake", check !== null);
    pendingWake = null;
    if (started.ok) return;
    cutInAt = null;
    deps.log(`Couldn't record after the wake word: ${started.error}.`);
  };
  const checkWake = async (sound: Uint8Array, make: () => Detector): Promise<{ speechMs: number; runMs: number } | null> => {
    let stop: ReturnType<typeof setTimeout> | null = null;
    try {
      const chances = await Promise.race([make().frame(sound), new Promise<never>((_, reject) => (stop = setTimeout(() => reject(new Error("it took over a second")), checkLimitMs)))]);
      let run = 0;
      let longest = 0;
      for (const chance of chances.slice(-spanPieces)) {
        run = chance >= sileroThreshold ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      return { speechMs: chances.filter((chance) => chance >= sileroThreshold).length * chunkMs, runMs: longest * chunkMs };
    } catch (error) {
      deps.log(`Couldn't check the wake word for speech (${reasonOf(error)}), so it was ${deps.ears().state() === "working" ? "ignored" : "taken"}.`);
      return null;
    } finally {
      if (stop !== null) clearTimeout(stop);
    }
  };
  const onDetection = (timestamp: unknown) => {
    if (!feeding) {
      deps.log(notListening);
      return;
    }
    const late = (sentBytes / bytesPerSecond) * 1000 - (typeof timestamp === "number" && Number.isFinite(timestamp) ? timestamp : Number.NaN);
    if (!(late >= 0 && late <= lateLimit)) {
      deps.log(`Heard the wake word, but too late to trust (${Number.isNaN(late) ? "no time given" : late < 0 ? `its time is ${Math.round(-late)} ms ahead of the sound sent` : `${Math.round(late)} ms behind`}), so it was ignored.${held() ? " It came while Jarvis was speaking, so a cut-in was lost." : ""}`);
      ignored = { count: ignored.count + 1, behindMs: late >= 0 ? Math.round(late) : null };
      deps.changed();
      return;
    }
    const cutIn = held();
    const second = deps.ears().state() === "working";
    const make = second ? secondCheck : deps.check;
    const woke = heardBytes - soundBytes(late);
    const his = cutIn || hisVoice() || now() - voiceAt < (deps.checkMs ?? checkMs) + late;
    if (second && his && !interruptCheck) {
      deps.log(notListening);
      return;
    }
    if (make === undefined || (his && !interruptCheck)) {
      takeWake(cutIn, woke, late);
      return;
    }
    if (checking) {
      deps.log("Heard the wake word again while the last one was being checked, so it was ignored.");
      return;
    }
    checking = true;
    const kept = lately.all();
    const end = Math.max(0, kept.length - soundBytes(late));
    const sound = kept.subarray(Math.max(0, end - checkBytes), end);
    void checkWake(sound, make).then((heard) => {
      checking = false;
      if (closed) return;
      const need = deps.checkSpeechMs ?? checkSpeechMs;
      const within = ((deps.checkMs ?? checkMs) / 1000).toFixed(1);
      const aNoise = heard !== null && (checkRun === undefined ? heard.speechMs < need : heard.runMs < checkRun);
      if (heard !== null) deps.log(`Checked the ${cutIn ? "cut-in" : "wake word"}: ${Math.round(heard.speechMs)} ms of speech in the ${within} seconds before it, ${Math.round(heard.runMs)} ms in one run in its last second, so it counts as ${aNoise ? "a noise" : "spoken"}.`);
      if (heard !== null && aNoise) {
        deps.log(checkRun === undefined ? `Heard the wake word, but the speech detector heard only ${Math.round(heard.speechMs)} ms of speech in the ${within} seconds before it, under the ${need} ms a spoken wake word has, so it was taken as a noise, like a cough, and ignored.` : `Heard the wake word, but the speech detector heard only ${Math.round(heard.runMs)} ms of speech in one run in the second before it, under the ${checkRun} ms it was set to need, so it was taken as a noise, like a cough, and ignored.`);
        if (cutIn) deps.log("It came while Jarvis was speaking, so he wasn't interrupted.");
        noise++;
        deps.changed();
        return;
      }
      if (heard === null && deps.ears().state() === "working") return;
      if (!feeding) {
        deps.log("Heard the wake word, but listening had paused while it was checked, so it was ignored.");
        return;
      }
      takeWake(held(), woke, late, heard === null ? null : cutIn ? { ...heard, cutIn: true } : heard);
    });
  };
  const onSpeech = (background: number) => {
    deps.log(`Heard speech while Jarvis was speaking. The room's background is ${background}, so speech is anything above ${speakingLevel(background)}.`);
    lastBackground = background;
    wakeCheck = null;
    pendingWake = { ...keptFrom(heardBytes), background };
    const started = deps.ears().start("wake");
    pendingWake = null;
    if (!started.ok) deps.log(`Couldn't record after hearing speech: ${started.error}.`);
  };
  const readDetections = async (connection: WyomingConnection) => {
    try {
      for (;;) {
        const event = await connection.next();
        if (event === null) {
          lost(connection, "it closed the connection");
          return;
        }
        if (event.type === "detection" && detector === connection) onDetection(event.data.timestamp);
      }
    } catch (error) {
      lost(connection, reasonOf(error));
    }
  };
  const connectDetector = async () => {
    const calledOff = new AbortController();
    connecting = calledOff;
    try {
      const connection = await deps.connect(calledOff.signal);
      if (calledOff.signal.aborted || closed) {
        connection.close();
        return;
      }
      await connection.send({ type: "detect", data: { names: [word] }, payload: null });
      if (calledOff.signal.aborted || closed) {
        connection.close();
        return;
      }
      detector = connection;
      if (problem !== null) {
        problem = null;
        deps.log("The wake word is working again.");
      }
      void readDetections(connection);
    } catch (error) {
      if (calledOff.signal.aborted) return;
      setProblem(`the wake-word server can't be reached (${reasonOf(error)})`);
      retryAt = now() + (deps.retryMs ?? retryMs);
    } finally {
      if (connecting === calledOff) connecting = null;
      update();
    }
  };
  const onSound = (chunk: Buffer) => {
    let sound: Uint8Array = chunk;
    if (carry !== null) {
      sound = new Uint8Array(chunk.length + 1);
      sound[0] = carry;
      sound.set(chunk, 1);
      carry = null;
    }
    if (sound.length % 2 === 1) {
      carry = sound[sound.length - 1];
      sound = sound.subarray(0, sound.length - 1);
    }
    if (sound.length === 0) return;
    if (tap !== null) {
      tap.push(hisVoice() ? new Uint8Array(sound.length) : sound);
      return;
    }
    const connection = detector;
    if (connection === null || !canFeed()) {
      stopFeeding();
      return;
    }
    if (!feeding) startFeeding(connection);
    const copy = new Uint8Array(sound);
    const waiting = new Uint8Array(unsent.length + copy.length);
    waiting.set(unsent);
    waiting.set(copy, unsent.length);
    const whole = waiting.length - (waiting.length % wholeMsBytes);
    for (let at = 0; at < whole; at += longestPieceBytes) send(connection, "audio-chunk", waiting.slice(at, Math.min(whole, at + longestPieceBytes)));
    unsent = waiting.slice(whole);
    sentBytes += whole;
    heardBytes += copy.length;
    if (interrupt === "wake" && hisVoice()) {
      cleanFrom = heardBytes;
      if (interruptCheck) lately.push(copy);
      else lately.clear();
      voiceAt = now();
    } else {
      lately.push(copy);
    }
    const heard = frames.push(copy);
    if (connection.buffered() > (deps.behindBytes ?? behindBytes)) {
      lost(connection, "it stopped taking the sound it was sent");
      return;
    }
    if (!held()) {
      loudFrames = 0;
      levels.push(...heard);
      deps.loudness?.push(heard);
      deps.sounds?.push(copy);
      if (levels.length > keepLevels) levels = levels.slice(-keepLevels);
      return;
    }
    const background = interrupt === "speech" && deps.ears().state() === "idle" ? room() : null;
    if (background === null) return;
    for (const level of heard) {
      loudFrames = level > speakingLevel(background) ? loudFrames + 1 : 0;
      if (loudFrames < cutInFrames) continue;
      loudFrames = 0;
      onSpeech(background);
      return;
    }
  };
  const openStream = () => {
    carry = null;
    const opened = deps.stream((chunk) => {
      if (stream !== opened) return;
      micHeard();
      onSound(chunk);
    });
    stream = opened;
    soundAt = now();
    deps.log("The microphone is open.");
    void opened.ended.then((end) => {
      if (stream !== opened) return;
      stream = null;
      micForget();
      stopFeeding();
      const why = `the microphone stopped (${end.reason})`;
      deps.log(`The microphone is closed: ${why}.`);
      const failing = tap;
      tap = null;
      if (failing !== null) failing.fail(why);
      else deps.ears().fail(why);
      update();
    });
  };
  const closeStream = (why: string, again = false) => {
    const open = stream;
    if (open === null) return closing ?? Promise.resolve();
    stream = null;
    if (!again) micForget();
    stopFeeding();
    deps.log(`The microphone is closed: ${why}.`);
    const done = open.stop(why).then(
      () => {},
      () => {},
    );
    closing = done;
    void done.then(() => {
      if (closing !== done) return;
      closing = null;
      update();
    });
    return done;
  };
  const micQuiet = () => {
    if (quietSince === null) {
      quietSince = soundAt;
      deps.log(`The microphone has gone quiet: no sound for ${secondsOf(quietLimit)} while it's open.`);
    }
    if (reopening && reopens < micReopens) {
      reopens++;
      micProblem = micReopeningProblem(quietLimit, reopens);
      deps.log(`Opening the microphone again (try ${reopens} of ${micReopens}).`);
      void closeStream(`it sent no sound for ${secondsOf(quietLimit)}, so ears is opening it again`, true);
      return;
    }
    const text = reopening ? micGaveUpProblem : micQuietProblem(quietLimit);
    if (micProblem === text) return;
    micProblem = text;
    if (reopening) deps.log(`Opening the microphone again ${micReopens} times didn't bring the sound back, so ears has stopped trying.`);
  };
  const schedule = (at = now()) => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (closed) return;
    const times = [stream !== null ? soundAt + quietLimit : -Infinity, heldUntil(), gapUntil, waits === 0 ? lastWaitEnd + (deps.presenceMs ?? presenceMs) : -Infinity, detector === null && connecting === null ? retryAt : -Infinity].filter((time) => time > at && Number.isFinite(time));
    if (times.length === 0) return;
    timer = setTimeout(update, Math.max(1, Math.ceil(Math.min(...times) - at)));
  };
  function update() {
    if (closed) return;
    const at = now();
    const state = deps.ears().state();
    const here = present(at);
    const wanted = here && live(state);
    if (!wanted) {
      connecting?.abort();
      connecting = null;
      dropDetector();
      if (tap === null) micForget();
    }
    const hearing = wanted && detector !== null;
    if ((tap !== null || hearing) && stream === null && closing === null) openStream();
    if (tap === null && !hearing && stream !== null) void closeStream(!live(state) ? `ears is ${state}` : !here ? "no Jarvis chat is listening for the wake word" : "the wake-word server can't be used");
    if (stream !== null && closing === null && at - soundAt >= quietLimit) micQuiet();
    if (wanted && detector === null && connecting === null && now() >= retryAt) void connectDetector();
    if (feeding && !canFeed()) stopFeeding();
    schedule(at);
    deps.changed();
  }

  return {
    view: () => ({ on: true, listening: feeding, held: held(), problem: micProblem ?? problem, late: ignored, ...(interrupt === "off" ? {} : { interrupt }), ...(deps.check === undefined ? {} : { noise }), ...(checkRun === undefined ? {} : { noiseRunMs: checkRun }), ...(interruptCheck ? { interruptCheck: true as const } : {}), ...(reopening ? { micReopen: true as const } : {}) }),
    tap(by) {
      const follow = by === "follow" ? pendingFollow : null;
      const pressed = by === "button" ? pendingPress : null;
      const wake = by === "wake" ? pendingWake : pressed !== null ? { before: undefined, background: pressed.background } : follow === null ? null : { before: undefined, background: follow.background };
      const timings = follow === null ? { settleMs: deps.settleMs, startWithinMs: deps.startWithinMs, quietForMs: deps.quietForMs } : { settleMs: 0, startWithinMs: follow.withinMs, quietForMs: deps.quietForMs };
      const detector = deps.detector;
      const started = startTap({
        by,
        before: wake?.before,
        quiet: wake === null || detector !== undefined ? null : createQuietEnd({ speakingAbove: speakingLevel(wake.background), ...timings }),
        judged:
          wake === null || detector === undefined
            ? null
            : {
                detector: detector(),
                end: createSpeechEnd({ by: "silero", ...timings }),
                fallback: (level) => level > speakingLevel(wake.background),
                failed: (why) => deps.log(`The speech detector failed (${why}), so this recording ends on loudness instead.`),
              },
        ender: wake === null ? undefined : detector === undefined ? "loudness" : "silero",
        pauseMs: wake === null ? undefined : (deps.quietForMs ?? quietForMs),
        limitMs: deps.limitMs,
        now,
        words: wake === null || deps.words === undefined ? null : { toText: deps.words, usualMs: deps.quietForMs ?? quietForMs, softAbove: softLevel(wake.background), judging, changed: deps.changed },
      });
      tap = started;
      void started.ended.then(() => {
        if (tap === started) tap = null;
        update();
      });
      if (by === "wake" && pendingWake !== null && pendingWake.since.length > 0) started.push(pendingWake.since);
      update();
      return started;
    },
    update,
    waiting(judge = false) {
      waits++;
      if (judge) judges++;
      update();
      let done = false;
      return () => {
        if (done) return;
        done = true;
        waits--;
        lastWaitEnd = now();
        if (judge) {
          judges--;
          lastJudgeEnd = lastWaitEnd;
        }
        update();
      };
    },
    asking: () => tap?.asking() ?? null,
    early: () => tap?.early() ?? null,
    judge: (n, verdict) => tap?.judge(n, verdict) ?? false,
    hold(by) {
      holds.set(by, now() + (deps.holdMs ?? holdMs));
      update();
    },
    release(by) {
      const was = held();
      holds.delete(by);
      if (was && !held()) {
        gapUntil = now() + (deps.gapMs ?? gapMs);
        if (cutInAt !== null && now() - cutInAt <= (deps.holdMs ?? holdMs)) deps.log(`Jarvis stopped speaking ${Math.round(now() - cutInAt)} ms after the cut-in.`);
        cutInAt = null;
      }
      update();
    },
    follow(withinMs, start) {
      if (deps.ears().state() !== "idle") return start();
      if (held()) return { ok: false, error: stillSpeaking };
      const background = room();
      if (background === null) return { ok: false, error: noRoomYet };
      pendingFollow = { withinMs, background };
      try {
        return start();
      } finally {
        pendingFollow = null;
      }
    },
    press(start) {
      if (deps.ears().state() !== "idle") return start();
      if (!present()) return { ok: false, error: noChatWaiting };
      if (deaf()) return { ok: false, error: stillSpeakingPress };
      const background = room();
      if (background === null) return { ok: false, error: noRoomYet };
      deps.log(`The talk button was pressed. The room's background is ${background}, so speech is anything above ${speakingLevel(background)}.`);
      lastBackground = background;
      pendingPress = { background };
      try {
        const started = start();
        if (!started.ok) deps.log(`Couldn't record after the talk button: ${started.error ?? "no reason given"}.`);
        return started;
      } finally {
        pendingPress = null;
      }
    },
    checked: () => (wakeCheck === null ? null : { ...wakeCheck }),
    async close() {
      closed = true;
      if (timer !== null) clearTimeout(timer);
      connecting?.abort();
      dropDetector();
      await closeStream("ears is shutting down");
    },
  };
}
