// @ts-check

import { handPixels } from "./hands-crop.js";
import { packHandFrame, readHandFrame, unpackHandFrame } from "./hands-format.js";

/**
 * @typedef {import("./hands-format.js").HandFrame} HandFrame
 * @typedef {import("./hands-format.js").Refused} Refused
 * @typedef {{ frame: HandFrame } | { refused: string } | { dropped: true }} Taken
 * @typedef {{ taken: number, refused: number, dropped: number, row: number, first: string }} GateCounts
 * @typedef {"connecting" | "waiting" | "live" | "retrying" | "unreadable"} DoorPhase
 * @typedef {{ phase: DoorPhase, retryMs?: number, reason?: string }} DoorState
 * @typedef {{ id: string, label: string }} Choice
 * @typedef {{ frames: HandFrame[], aspect: number }} Recording
 * @typedef {{ gapMs?: number, emptyEveryMs?: number, perSecond?: number, behindMostMs?: number }} ReplayOptions
 */

export const doorHost = "127.0.0.1";
export const doorPort = 8787;
export const doorAddress = "ws://127.0.0.1:8787";
export const messageMost = 8_192;
export const framesMost = 120;
export const refusedMany = 30;
export const retryFirstMs = 500;
export const retryMostMs = 5_000;
export const lateShownWithinMs = 10_000;
export const sensorChoice = "door:sensor";
export const recordingChoice = "door:recording";
export const sensorLabel = "Sensor on this laptop";
export const recordingLabel = "A recording";
export const usualCameraLabel = "This device's usual camera";
export const recordingSource = "recording";
export const recordingAspect = 16 / 9;
export const recordingMostBytes = 2_000_000;
export const recordingMostFrames = 20_000;
export const recordingName = "hands-recording.txt";
export const saveMostFrames = 3_600;
export const loopGapMs = 1_500;
export const emptyEveryMs = 100;
export const behindMostMs = 1_000;
export const rateSlackShare = 0.25;
export const statusSensor = "The camera is off. A sensor program on this laptop is sending hands: they stay on this laptop, and only your moves go to the hub.";
export const statusRecording = "The camera is off. This is a recording being replayed, not a live hand.";
export const recordingMark = "A recording, not live";
export const chooseFileWords = "Choose a recording file first, then press Start.";
export const sensorBlockedWords = "The hub says hand control is on, but this page isn't allowed to reach the sensor program: restart Caddy so it picks up HANDS=on (docker compose up -d).";
export const unreadableWords = "The sensor is sending something this page can't read";
export const recordingTooBig = `That file is too big to be a hand recording (${recordingMostBytes / 1_000_000} MB at most).`;

/**
 * @param {string} value
 * @returns {boolean}
 */
export function isDoor(value) {
  return value === sensorChoice || value === recordingChoice;
}

/**
 * @param {Choice[]} cameras
 * @returns {Choice[]}
 */
export function sourceChoices(cameras) {
  return [...(cameras.length > 0 ? cameras : [{ id: "", label: usualCameraLabel }]), { id: sensorChoice, label: sensorLabel }, { id: recordingChoice, label: recordingLabel }];
}

/**
 * @param {unknown} data
 * @returns {HandFrame | Refused}
 */
export function readMessage(data) {
  if (typeof data !== "string") return { refused: "The sensor must send text: one hand frame as JSON in each message" };
  if (data.length > messageMost) return { refused: `A hand frame is under 3 KB, and this message is over ${messageMost / 1024} KB` };
  /** @type {unknown} */
  let value = null;
  try {
    value = JSON.parse(data);
  } catch {
    return { refused: "That message isn't JSON" };
  }
  return readHandFrame(value);
}

/**
 * @param {number} [perSecond]
 * @param {number} [many]
 * @returns {{ take: (data: unknown, now: number) => Taken, counts: () => GateCounts, unreadable: () => boolean, reset: () => void }}
 */
export function createGate(perSecond = framesMost, many = refusedMany) {
  /** @type {number[]} */
  let times = [];
  let taken = 0;
  let refused = 0;
  let dropped = 0;
  let row = 0;
  let first = "";
  return {
    take(data, now) {
      times = times.filter((one) => now - one < 1000);
      if (times.length >= perSecond) {
        dropped += 1;
        return { dropped: true };
      }
      times.push(now);
      const read = readMessage(data);
      if ("refused" in read) {
        refused += 1;
        if (row === 0) first = read.refused;
        row += 1;
        return read;
      }
      taken += 1;
      row = 0;
      first = "";
      return { frame: read };
    },
    counts: () => ({ taken, refused, dropped, row, first }),
    unreadable: () => row >= many,
    reset() {
      times = [];
      taken = 0;
      refused = 0;
      dropped = 0;
      row = 0;
      first = "";
    },
  };
}

/**
 * @param {number} failures
 * @returns {number}
 */
export function retryMs(failures) {
  const tries = Math.max(1, Math.floor(failures));
  return Math.min(retryMostMs, retryFirstMs * 2 ** Math.min(tries - 1, 10));
}

/**
 * @param {number} t
 * @param {number} clock
 * @returns {number | null}
 */
export function latenessOf(t, clock) {
  if (!Number.isFinite(t) || !Number.isFinite(clock) || Math.abs(clock - t) > lateShownWithinMs) return null;
  return Math.max(0, clock - t);
}

/**
 * @param {DoorState} state
 * @returns {string}
 */
export function doorWords(state) {
  if (state.phase === "connecting") return "Looking for a sensor program on this laptop...";
  if (state.phase === "waiting") return "Connected to the sensor program. Waiting for its first hand frame...";
  if (state.phase === "unreadable") return `${unreadableWords}: ${state.reason === undefined || state.reason === "" ? "no reason given" : state.reason}.`;
  if (state.phase === "retrying") {
    const seconds = Math.max(1, Math.round((state.retryMs ?? retryFirstMs) / 1000));
    return `No sensor program is answering on this laptop (${doorAddress}). Trying again in ${seconds} ${seconds === 1 ? "second" : "seconds"}.`;
  }
  return "";
}

/**
 * @param {{ rate: number, late: number | null, span: number, refused: number, dropped: number, recording?: boolean }} numbers
 * @returns {string}
 */
export function doorStats(numbers) {
  const rate = Math.round(numbers.rate);
  const parts = [`${rate} ${rate === 1 ? "frame" : "frames"} a second`];
  if (numbers.recording !== true) parts.push(numbers.late === null ? "lateness unknown (the sensor's clock isn't this laptop's)" : `${Math.round(numbers.late)} ms late`);
  parts.push(numbers.span > 0 ? `hand ${Math.round(numbers.span * 100)}% of the picture's height` : "no hand");
  if (numbers.refused > 0) parts.push(`${numbers.refused} refused`);
  if (numbers.dropped > 0) parts.push(`${numbers.dropped} dropped for coming too fast`);
  return parts.join(" · ");
}

/**
 * @param {HandFrame} frame
 * @param {"left" | "right" | null} side
 * @returns {number}
 */
export function handShare(frame, side) {
  const hand = frame.hands.find((one) => one.side === side) ?? frame.hands[0];
  return hand === undefined ? 0 : handPixels(hand.points, { width: frame.aspect, height: 1 });
}

/**
 * @param {HandFrame[]} frames
 * @param {number} [aspect]
 * @returns {string}
 */
export function writeRecording(frames, aspect = frames[0]?.aspect ?? recordingAspect) {
  let last = -Infinity;
  const forwards = frames.filter((frame) => {
    const whole = Math.round(frame.t);
    if (!(whole > last)) return false;
    last = whole;
    return true;
  });
  return [`aspect ${Math.round(aspect * 10_000) / 10_000}`, ...forwards.map((frame) => packHandFrame(frame))].join("\n") + "\n";
}

/**
 * @param {string} text
 * @returns {Recording | Refused}
 */
export function readRecording(text) {
  if (text.length > recordingMostBytes) return { refused: recordingTooBig };
  const lines = text.split(/\r?\n/);
  let aspect = recordingAspect;
  /** @type {HandFrame[]} */
  const frames = [];
  let last = -Infinity;
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at].trim();
    if (line === "") continue;
    const header = /^aspect (\d+(?:\.\d+)?)$/.exec(line);
    if (header !== null && frames.length === 0) {
      aspect = Number(header[1]);
      continue;
    }
    const frame = unpackHandFrame(line, recordingSource, aspect);
    if ("refused" in frame) return { refused: `Line ${at + 1} isn't a hand frame: ${frame.refused}.` };
    if (frame.t <= last) return { refused: `Line ${at + 1}: the times must go forwards.` };
    if (frames.length >= recordingMostFrames) return { refused: `That recording is too long (${recordingMostFrames} frames at most).` };
    last = frame.t;
    frames.push(frame);
  }
  if (frames.length === 0) return { refused: "That file has no hand frames in it." };
  return { frames, aspect };
}

/**
 * @param {HandFrame[]} frames
 * @param {ReplayOptions} [options]
 * @returns {{ due: (now: number) => HandFrame[], lengthMs: number, periodMs: number, reset: () => void }}
 */
export function createReplay(frames, options = {}) {
  const gapMs = options.gapMs ?? loopGapMs;
  const everyMs = options.emptyEveryMs ?? emptyEveryMs;
  const behindMost = options.behindMostMs ?? behindMostMs;
  const leastGapMs = options.perSecond !== undefined && options.perSecond > 0 ? 1000 / options.perSecond : 0;
  const first = frames[0];
  const from = first === undefined ? 0 : first.t;
  const lengthMs = first === undefined ? 0 : frames[frames.length - 1].t - from;
  const empties = Math.max(1, Math.ceil(gapMs / everyMs) - 1);
  const steps = frames.length + empties;
  const periodMs = lengthMs + gapMs;
  let startedAt = Number.NaN;
  let step = 0;
  let next = -Infinity;

  /**
   * @param {number} at
   * @returns {number}
   */
  const offset = (at) => {
    const within = at % steps;
    const loop = Math.floor(at / steps);
    return loop * periodMs + (within < frames.length ? frames[within].t - from : lengthMs + (within - frames.length + 1) * everyMs);
  };

  return {
    lengthMs,
    periodMs,
    due(now) {
      if (first === undefined) return [];
      if (Number.isNaN(startedAt)) startedAt = now;
      if (now - (startedAt + offset(step)) > behindMost) startedAt = now - offset(step);
      /** @type {HandFrame[]} */
      const out = [];
      while (startedAt + offset(step) <= now) {
        const t = startedAt + offset(step);
        const within = step % steps;
        step += 1;
        if (t < next - leastGapMs * rateSlackShare) continue;
        next = t - next > leastGapMs ? t + leastGapMs : next + leastGapMs;
        out.push(within < frames.length ? { ...frames[within], t } : { v: 1, t, source: first.source, aspect: first.aspect, hands: [] });
      }
      return out;
    },
    reset() {
      startedAt = Number.NaN;
      step = 0;
      next = -Infinity;
    },
  };
}
