// @ts-check
import { castAsked, castOn } from "./wall-cast.js";
import { lookAgainMs, toPcm16, voicePieces, voiceUrl } from "./talk-voice.js";

/**
 * @typedef {import("./wall-logic.js").JarvisView} JarvisView
 * @typedef {{ x: number, y: number }} Point
 * @typedef {"arming" | "opening" | "recording"} Hold
 * @typedef {"idle" | "sending" | "waiting" | "answered" | "failed"} Asking
 * @typedef {{ hold: Hold | null, asking: Asking, heard: string | null, heardAt: number, said: string | null, saidAt: number, speaking: boolean, question: { id: string, asks: number, can: boolean } | null }} TalkShown
 * @typedef {{ stop(): Int16Array<ArrayBuffer> | null, drop(): void }} Recording
 * @typedef {{ wake(): Promise<void>, record(): Promise<Recording>, play(wav: ArrayBuffer): Promise<void>, hush(): void }} TalkSound
 * @typedef {{ id: string, state: "waiting" | "taken" | "heard" | "asking" | "answered" | "failed", heard: string | null, text: string | null, question: string | null, asks: number, button?: boolean, voiceComing: boolean, voice: boolean, voices?: number }} TalkView
 * @typedef {{ offered: () => boolean, on: () => boolean, sound: TalkSound, ask: (address: string, init?: RequestInit) => Promise<Response>, later: (run: () => void, ms: number) => () => void, now: () => number, changed: () => void, buzz?: () => void, button?: () => boolean }} TalkDeps
 * @typedef {{ shown(): TalkShown, wake(): void, down(point: Point): void, hold(): boolean, move(point: Point): void, up(): void, cancel(): void, quiet(): void, answer(yes: boolean): Promise<{ status: number, body: unknown }> }} CastTalk
 */

export const talkRate = 16_000;
export const holdArmMs = 600;
export const holdSlidePx = 48;
export const talkLeastMs = 400;
export const talkMostMs = 30_000;
export const talkMarginMs = 250;
export const talkPollMs = 700;
export const talkGiveUpMs = 7 * 60_000;
export const talkLookMs = 10_000;
export const talkKeptMs = 12_000;
export const talkReadMs = 4_000;
export const talkAddress = "/api/talk";
export const talkStep = "Hold a finger anywhere on the wall to talk to Jarvis, and let go to send it.";
export const micRefused = "The microphone isn't allowed: allow it for hub.home in the browser's site settings.";
export const micFailed = "Couldn't start the microphone.";
export const notReached = "Couldn't reach the API.";
export const notChecked = "Couldn't check on Jarvis.";
export const noAnswer = "Jarvis couldn't answer.";
export const gaveUp = "Stopped waiting: Jarvis took longer than 7 minutes.";
export const notAsking = "Jarvis isn't asking that any more";
export const cantAnswerHere = "That needs a yes or no, which the wall can't give while it's cast: ask from the hub app.";

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {string} search
 * @param {unknown} picture
 * @returns {boolean}
 */
export function talkOffered(search, picture) {
  return castAsked(search) && castOn(picture) && isObject(picture) && picture.castTalk === true;
}

/**
 * @param {string} error
 * @returns {string}
 */
export function notSent(error) {
  return `Couldn't send it: ${error}.`;
}

/**
 * @param {unknown} reply
 * @returns {TalkView | null}
 */
export function readTalkView(reply) {
  const text = (/** @type {unknown} */ value) => value === null || typeof value === "string";
  if (!isObject(reply) || typeof reply.id !== "string" || !["waiting", "taken", "heard", "asking", "answered", "failed"].includes(String(reply.state))) return null;
  if (!text(reply.heard) || !text(reply.text) || !text(reply.question) || typeof reply.asks !== "number" || typeof reply.voiceComing !== "boolean" || typeof reply.voice !== "boolean") return null;
  if (reply.voices !== undefined && (typeof reply.voices !== "number" || !Number.isInteger(reply.voices) || reply.voices < 0)) return null;
  return /** @type {TalkView} */ (/** @type {unknown} */ (reply));
}

/**
 * @param {string} text
 * @returns {string[]}
 */
export function sentencesOf(text) {
  return text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+/).filter((sentence) => sentence !== "");
}

/**
 * @param {string} text
 * @param {number} pieces
 * @returns {string}
 */
export function saidUpTo(text, pieces) {
  return sentencesOf(text).slice(0, Math.max(1, pieces)).join(" ");
}

/**
 * @returns {TalkShown}
 */
export function freshTalk() {
  return { hold: null, asking: "idle", heard: null, heardAt: 0, said: null, saidAt: 0, speaking: false, question: null };
}

/**
 * @param {JarvisView | null} jarvis
 * @param {number} sinceMs
 * @param {TalkShown | null} shown
 * @param {number} now
 * @returns {JarvisView | null}
 */
export function talkOver(jarvis, sinceMs, shown, now) {
  if (jarvis === null || shown === null) return null;
  const listening = shown.hold === "recording";
  const working = shown.asking === "sending" || shown.asking === "waiting";
  const fresh = (shown.heard !== null && now - shown.heardAt < talkKeptMs) || (shown.said !== null && now - shown.saidAt < talkKeptMs);
  if (!listening && !working && !shown.speaking && !fresh) return null;
  if (listening) return { ...jarvis, activity: "listening", heard: null, said: null, saidAgeMs: null };
  const heard = shown.heard !== null ? { text: shown.heard, voice: /** @type {const} */ ("owner"), slot: null, ageMs: now - shown.heardAt } : jarvis.heard === null ? null : { ...jarvis.heard, ageMs: jarvis.heard.ageMs + sinceMs };
  const said = shown.said !== null ? { said: shown.said, saidAgeMs: now - shown.saidAt } : { said: null, saidAgeMs: null };
  const activity = shown.speaking ? "speaking" : working && jarvis.activity === "waiting" ? "thinking" : jarvis.activity;
  return { ...jarvis, activity, heard, ...said };
}

/**
 * @param {unknown} error
 * @returns {string}
 */
export function micWords(error) {
  return error instanceof Error && error.name === "NotAllowedError" ? micRefused : micFailed;
}

/**
 * @param {TalkDeps} deps
 * @returns {CastTalk}
 */
export function startCastTalk(deps) {
  let shown = freshTalk();
  let attempt = 0;
  let asked = 0;
  let startedAt = 0;
  /** @type {Point | null} */
  let origin = null;
  /** @type {Recording | null} */
  let recording = null;
  let stopTimer = () => {};
  let byButton = false;
  /**
   * @param {Partial<TalkShown>} change
   */
  const set = (change) => {
    shown = { ...shown, ...change };
    deps.changed();
  };
  /**
   * @param {number} ms
   * @returns {Promise<void>}
   */
  const wait = (ms) => new Promise((resolve) => void deps.later(resolve, ms));
  /**
   * @template T
   * @param {(signal: AbortSignal) => Promise<T>} look
   * @returns {Promise<T>}
   */
  const inTime = (look) => new Promise((resolve, reject) => {
    const stop = new AbortController();
    const done = deps.later(() => {
      stop.abort();
      reject(new Error("the look took too long"));
    }, talkLookMs);
    look(stop.signal).then(resolve, reject).finally(done);
  });
  const endHold = () => {
    stopTimer();
    stopTimer = () => {};
    origin = null;
    const one = recording;
    recording = null;
    return one;
  };
  const cancel = () => {
    if (shown.hold === null) return;
    attempt++;
    endHold()?.drop();
    set({ hold: null });
  };
  /**
   * @param {string} words
   */
  const fail = (words) => set({ asking: "failed", said: words, saidAt: deps.now(), speaking: false, question: null });

  /**
   * @param {number} ask
   * @param {string} id
   */
  const follow = async (ask, id) => {
    const since = deps.now();
    /** @type {Promise<ArrayBuffer | null>[]} */
    const pieces = [];
    let next = 0;
    let talking = false;
    let over = false;
    let asks = 0;
    let text = "";
    let misses = 0;
    const settle = () => {
      if (over && next >= pieces.length) set({ speaking: false, said: text, saidAt: deps.now() });
      else set({ speaking: false });
    };
    const speak = async () => {
      talking = true;
      while (asked === ask && next < pieces.length) {
        const wav = await pieces[next];
        if (asked !== ask) return;
        if (wav !== null) {
          set({ speaking: true, said: saidUpTo(text, next + 1), saidAt: deps.now() });
          await deps.sound.play(wav).catch(() => {});
        }
        next++;
      }
      talking = false;
      if (asked === ask) settle();
    };
    const read = async () => {
      const count = sentencesOf(text).length;
      for (let upTo = 1; upTo <= count && asked === ask; upTo++) {
        set({ said: saidUpTo(text, upTo), saidAt: deps.now() });
        if (upTo < count) await wait(talkReadMs);
      }
    };
    /**
     * @param {number} count
     */
    const want = (count) => {
      while (pieces.length < count) pieces.push(deps.ask(voiceUrl(id, pieces.length), { cache: "no-store" }).then((response) => (response.ok ? response.arrayBuffer() : null)).catch(() => null));
      if (!talking && next < pieces.length) void speak();
    };
    while (asked === ask) {
      /** @type {TalkView | null} */
      let view = null;
      let gone = false;
      try {
        const looked = await inTime(async (signal) => {
          const response = await deps.ask(`${talkAddress}/${encodeURIComponent(id)}`, { cache: "no-store", signal });
          return { gone: response.status === 404, view: response.ok ? readTalkView(await response.json()) : null };
        });
        gone = looked.gone;
        view = looked.view;
      } catch {}
      if (asked !== ask) return;
      if (view === null) {
        misses++;
        if (gone) return fail(notChecked);
        if (deps.now() - since > talkGiveUpMs) return fail(gaveUp);
        await wait(lookAgainMs(misses, talkPollMs));
        continue;
      }
      misses = 0;
      if (view.heard !== null && shown.heard === null) set({ heard: view.heard, heardAt: deps.now() });
      if (view.state === "asking" && view.asks !== asks) {
        asks = view.asks;
        const can = view.button === true;
        const here = deps.button?.() === true;
        set({ said: here && can ? (view.question ?? "") : `${view.question ?? ""} ${cantAnswerHere}`.trim(), saidAt: deps.now(), question: { id, asks, can } });
      }
      if (view.state !== "asking" && shown.question !== null) set({ question: null });
      if (view.state === "failed") return fail(view.text ?? noAnswer);
      if (view.state === "answered") {
        const first = shown.asking !== "answered";
        text = view.text ?? "";
        over = !view.voiceComing;
        if (first) set({ asking: "answered", said: saidUpTo(text, 1), saidAt: deps.now() });
        want(voicePieces(view));
        if (over) {
          if (pieces.length === 0) void read();
          else if (!talking) settle();
          return;
        }
      }
      if (deps.now() - since > talkGiveUpMs) return fail(gaveUp);
      await wait(talkPollMs);
    }
  };

  /**
   * @param {number} mine
   */
  const finish = async (mine) => {
    if (attempt !== mine || shown.hold !== "recording") return;
    attempt++;
    const heldMs = deps.now() - startedAt;
    const pcm = endHold()?.stop() ?? null;
    if (heldMs < talkLeastMs || pcm === null || pcm.length === 0) return set({ hold: null });
    const ask = ++asked;
    set({ hold: null, asking: "sending" });
    try {
      const response = await deps.ask(talkAddress, { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: pcm.buffer });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (asked !== ask) return;
      if (response.status !== 202 || !isObject(reply) || typeof reply.id !== "string") return fail(notSent(isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`));
      set({ asking: "waiting" });
      void follow(ask, reply.id);
    } catch {
      if (asked === ask) fail(notReached);
    }
  };

  /**
   * @param {number} mine
   */
  const arm = async (mine) => {
    if (attempt !== mine || shown.hold !== "arming") return;
    set({ hold: "opening" });
    /** @type {Recording} */
    let one;
    try {
      one = await deps.sound.record();
    } catch (error) {
      if (attempt !== mine) return;
      attempt++;
      endHold();
      shown = { ...shown, hold: null };
      return fail(micWords(error));
    }
    if (attempt !== mine) return one.drop();
    asked++;
    deps.sound.hush();
    recording = one;
    startedAt = deps.now();
    stopTimer = deps.later(() => void finish(mine), talkMostMs - talkMarginMs);
    if (!byButton) deps.buzz?.();
    set({ hold: "recording", asking: "idle", heard: null, said: null, speaking: false, question: null });
  };

  return {
    shown: () => shown,
    wake() {
      if (deps.offered()) void deps.sound.wake().catch(() => {});
    },
    down(point) {
      if (shown.hold !== null) return cancel();
      if (!deps.on()) return;
      const mine = ++attempt;
      byButton = false;
      origin = point;
      stopTimer = deps.later(() => void arm(mine), holdArmMs);
      shown = { ...shown, hold: "arming" };
    },
    hold() {
      if (shown.hold !== null || !deps.on()) return false;
      const mine = ++attempt;
      byButton = true;
      origin = null;
      shown = { ...shown, hold: "arming" };
      void arm(mine);
      return true;
    },
    move(point) {
      if (shown.hold !== null && origin !== null && Math.hypot(point.x - origin.x, point.y - origin.y) > holdSlidePx) cancel();
    },
    up() {
      if (shown.hold === "recording") void finish(attempt);
      else cancel();
    },
    cancel,
    async answer(yes) {
      const question = shown.question;
      if (question === null || (yes && !question.can)) return { status: 409, body: { error: notAsking } };
      const response = await deps.ask(`${talkAddress}/${encodeURIComponent(question.id)}/answer`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ yes, asks: question.asks }) });
      const body = await response.json().catch(() => null);
      if (response.ok && shown.question === question) set({ question: null });
      return { status: response.status, body };
    },
    quiet() {
      asked++;
      deps.sound.hush();
      if (shown.asking !== "idle" || shown.speaking) set({ asking: "idle", speaking: false, question: null });
    },
  };
}

/**
 * @returns {boolean}
 */
export function talkSupported() {
  return typeof window !== "undefined" && window.isSecureContext && navigator.mediaDevices?.getUserMedia !== undefined && typeof AudioWorkletNode !== "undefined" && typeof AudioContext !== "undefined";
}

/**
 * @returns {TalkSound}
 */
export function browserTalkSound() {
  /** @type {AudioContext | null} */
  let context = null;
  let worklet = false;
  let allowed = false;
  /** @type {AudioBufferSourceNode[]} */
  let playing = [];
  let hushes = 0;
  const ready = async () => {
    context ??= new AudioContext();
    await context.resume().catch(() => {});
    if (!worklet) {
      await context.audioWorklet.addModule("talk-worklet.js");
      worklet = true;
    }
    return context;
  };
  const open = () => navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return {
    async wake() {
      await ready();
      if (allowed) return;
      const stream = await open();
      allowed = true;
      for (const track of stream.getTracks()) track.stop();
    },
    async record() {
      const sound = await ready();
      const stream = await open();
      allowed = true;
      try {
        const source = sound.createMediaStreamSource(stream);
        const node = new AudioWorkletNode(sound, "talk-recorder");
        const mute = sound.createGain();
        mute.gain.value = 0;
        /** @type {Float32Array[]} */
        const chunks = [];
        node.port.onmessage = (event) => void chunks.push(event.data);
        source.connect(node);
        node.connect(mute);
        mute.connect(sound.destination);
        const close = () => {
          node.port.onmessage = null;
          node.port.postMessage("stop");
          source.disconnect();
          node.disconnect();
          mute.disconnect();
          for (const track of stream.getTracks()) track.stop();
        };
        return {
          stop() {
            close();
            return chunks.length === 0 ? null : toPcm16(chunks, sound.sampleRate, talkRate);
          },
          drop: close,
        };
      } catch (error) {
        for (const track of stream.getTracks()) track.stop();
        throw error;
      }
    },
    async play(wav) {
      const mine = hushes;
      const sound = await ready();
      const buffer = await sound.decodeAudioData(wav);
      if (hushes !== mine) return;
      await new Promise((resolve) => {
        const source = sound.createBufferSource();
        source.buffer = buffer;
        source.connect(sound.destination);
        source.addEventListener("ended", () => {
          playing = playing.filter((one) => one !== source);
          resolve(undefined);
        });
        playing.push(source);
        source.start();
      });
    },
    hush() {
      hushes++;
      for (const source of playing) {
        try {
          source.stop();
        } catch {}
      }
      playing = [];
    },
  };
}
