// @ts-check
import { toPcm16 } from "./talk-voice.js";

export const talkRate = 16_000;
export const talkMostMs = 30_000;
export const talkLeastMs = 400;
export const holdWords = {
  insecure: "Talking needs the secure address: open https://hub.home on this phone.",
  asleep: "Jarvis isn't running on the server right now, so there's no one to hear it.",
  opening: "Getting the microphone...",
  short: "Hold the button while you talk, then let go.",
  ready: "The microphone's ready: hold the button while you talk, then let go.",
  listening: "Listening: let go to send.",
  refused: "The microphone isn't allowed: allow it for hub.home in the browser's site settings.",
  silent: "Nothing was recorded: the browser hadn't let the page use sound yet. Hold the button again.",
  sending: "Sending...",
  unreachable: "Couldn't reach the API.",
  loggedOut: "Your login ran out, so that wasn't sent. Hold the button and say it again.",
};

/**
 * @typedef {{ rate: number, stop: () => void, tracks: MediaStreamTrack[] }} OpenMicrophone
 * @typedef {{ headers: Record<string, string>, sent?: () => void } | { why: string }} Extra
 * @typedef {{
 *   context: () => AudioContext,
 *   asleep: () => boolean,
 *   lookAgain: () => void,
 *   open: (words: string) => void,
 *   say: (words: string) => void,
 *   recording: (on: boolean) => void,
 *   extra: (pointing: string | null) => Promise<Extra>,
 *   sent: (id: string) => void,
 *   unsent: (status: number) => void,
 * }} HoldParts
 */

/** @type {WeakSet<AudioContext>} */
const readied = new WeakSet();

export function canHold() {
  return window.isSecureContext && navigator.mediaDevices?.getUserMedia !== undefined && typeof AudioWorkletNode !== "undefined";
}

/**
 * @param {AudioContext} context
 */
export async function readyWorklet(context) {
  if (readied.has(context)) return;
  await context.audioWorklet.addModule("talk-worklet.js");
  readied.add(context);
}

/**
 * @returns {Promise<MediaStream>}
 */
export function askMicrophone() {
  return navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
}

/**
 * @param {unknown} error
 * @returns {string}
 */
export function microphoneWords(error) {
  return error instanceof Error && error.name === "NotAllowedError" ? holdWords.refused : `Couldn't start the microphone: ${error instanceof Error ? error.message : String(error)}.`;
}

/**
 * @param {AudioContext} context
 * @param {MediaStream} stream
 * @param {(sound: Float32Array) => void} onSound
 * @returns {OpenMicrophone}
 */
export function listenTo(context, stream, onSound) {
  const source = context.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(context, "talk-recorder");
  const mute = context.createGain();
  mute.gain.value = 0;
  node.port.onmessage = (event) => onSound(event.data);
  source.connect(node);
  node.connect(mute);
  mute.connect(context.destination);
  const tracks = stream.getTracks();
  return {
    rate: context.sampleRate,
    tracks,
    stop() {
      node.port.onmessage = null;
      node.port.postMessage("stop");
      source.disconnect();
      node.disconnect();
      mute.disconnect();
      for (const track of tracks) track.stop();
    },
  };
}

/**
 * @param {HoldParts} parts
 */
export function createHoldTalk(parts) {
  let holding = false;
  let attempt = 0;
  /** @type {string | null} */
  let pointing = null;
  /** @type {OpenMicrophone | null} */
  let microphone = null;
  /** @type {Float32Array[]} */
  let chunks = [];
  let startedAt = 0;
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let stopTimer;

  function release() {
    microphone?.stop();
    microphone = null;
    parts.recording(false);
  }

  async function finish() {
    if (!holding) return;
    holding = false;
    clearTimeout(stopTimer);
    if (microphone === null) return;
    const sound = chunks;
    const rate = microphone.rate;
    chunks = [];
    const heldMs = performance.now() - startedAt;
    release();
    if (heldMs < talkLeastMs) return parts.say(holdWords.short);
    if (sound.length === 0) return parts.say(holdWords.silent);
    const pcm = toPcm16(sound, rate, talkRate);
    parts.say(holdWords.sending);
    try {
      const extra = await parts.extra(pointing);
      if ("why" in extra) return parts.say(extra.why);
      const response = await fetch("/api/talk", { method: "POST", headers: { "Content-Type": "application/octet-stream", ...extra.headers }, body: pcm.buffer });
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      const told = typeof reply === "object" && reply !== null ? /** @type {Record<string, unknown>} */ (reply) : {};
      if (response.status !== 202 || typeof told.id !== "string") {
        parts.say(response.status === 401 ? holdWords.loggedOut : `Couldn't send it: ${typeof told.error === "string" ? told.error : `the API replied ${response.status}`}.`);
        parts.unsent(response.status);
        return;
      }
      extra.sent?.();
      parts.sent(told.id);
    } catch {
      parts.say(holdWords.unreachable);
    }
  }

  return {
    holding: () => holding,
    /**
     * @param {string | null} [at]
     */
    async start(at = null) {
      if (holding) return;
      holding = true;
      pointing = at;
      attempt += 1;
      const mine = attempt;
      const current = () => attempt === mine && holding;
      if (!canHold()) {
        holding = false;
        return parts.open(holdWords.insecure);
      }
      if (parts.asleep()) {
        holding = false;
        parts.open(holdWords.asleep);
        return parts.lookAgain();
      }
      parts.open(holdWords.opening);
      /** @type {MediaStream | null} */
      let stream = null;
      try {
        const context = parts.context();
        await readyWorklet(context);
        if (!current()) {
          if (attempt === mine) parts.say(holdWords.short);
          return;
        }
        stream = await askMicrophone();
        if (!current()) {
          for (const track of stream.getTracks()) track.stop();
          if (attempt === mine) parts.say(holdWords.ready);
          return;
        }
        chunks = [];
        const opened = listenTo(context, stream, (sound) => {
          if (microphone === opened) chunks.push(sound);
        });
        microphone = opened;
        startedAt = performance.now();
        stopTimer = setTimeout(() => {
          if (attempt === mine) void finish();
        }, talkMostMs - 250);
        parts.recording(true);
        navigator.vibrate?.(15);
        parts.say(holdWords.listening);
      } catch (error) {
        for (const track of stream?.getTracks() ?? []) track.stop();
        if (attempt !== mine) return;
        holding = false;
        release();
        parts.say(microphoneWords(error));
      }
    },
    finish,
    drop() {
      holding = false;
      attempt += 1;
      clearTimeout(stopTimer);
      chunks = [];
      if (microphone !== null) release();
    },
  };
}
