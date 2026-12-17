// @ts-check

/**
 * @typedef {[number, number, number]} HandPoint
 * @typedef {"left" | "right"} HandSide
 * @typedef {{ side: HandSide, sure: number, points: HandPoint[] }} Hand
 * @typedef {{ v: 1, t: number, source: string, aspect: number, hands: Hand[] }} HandFrame
 * @typedef {{ refused: string }} Refused
 */

export const formatVersion = 1;
export const pointCount = 21;
export const handsMost = 2;
export const aspectLeast = 0.2;
export const aspectMost = 5;
export const pointLeast = -0.5;
export const pointMost = 1.5;
export const sourcePattern = /^[a-z0-9-]{1,32}$/;

export const WRIST = 0;
export const THUMB_BASE = 1;
export const THUMB_KNUCKLE = 2;
export const THUMB_JOINT = 3;
export const THUMB_TIP = 4;
export const INDEX_KNUCKLE = 5;
export const INDEX_MIDDLE = 6;
export const INDEX_END = 7;
export const INDEX_TIP = 8;
export const MIDDLE_KNUCKLE = 9;
export const MIDDLE_MIDDLE = 10;
export const MIDDLE_END = 11;
export const MIDDLE_TIP = 12;
export const RING_KNUCKLE = 13;
export const RING_MIDDLE = 14;
export const RING_END = 15;
export const RING_TIP = 16;
export const LITTLE_KNUCKLE = 17;
export const LITTLE_MIDDLE = 18;
export const LITTLE_END = 19;
export const LITTLE_TIP = 20;

export const fingerTips = Object.freeze([THUMB_TIP, INDEX_TIP, MIDDLE_TIP, RING_TIP, LITTLE_TIP]);
export const fingerKnuckles = Object.freeze([THUMB_KNUCKLE, INDEX_KNUCKLE, MIDDLE_KNUCKLE, RING_KNUCKLE, LITTLE_KNUCKLE]);
export const palmPoints = Object.freeze([WRIST, INDEX_KNUCKLE, MIDDLE_KNUCKLE, RING_KNUCKLE, LITTLE_KNUCKLE]);

const frameKeys = ["aspect", "hands", "source", "t", "v"];
const handKeys = ["points", "side", "sure"];

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isPlain(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @param {string[]} keys
 * @returns {boolean}
 */
function hasExactly(value, keys) {
  const own = Object.keys(value);
  if (own.length !== keys.length) return false;
  own.sort();
  return own.every((key, at) => key === keys[at]);
}

/**
 * @param {unknown} value
 * @returns {value is number}
 */
function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * @param {unknown} value
 * @param {number} at
 * @returns {Hand | Refused}
 */
function readHand(value, at) {
  const which = at === 0 ? "The first hand" : "The second hand";
  if (!isPlain(value) || !hasExactly(value, handKeys)) return { refused: `${which} needs exactly side, sure and points` };
  const { side, sure, points } = value;
  if (side !== "left" && side !== "right") return { refused: `${which}'s side must be left or right` };
  if (!isNumber(sure) || sure < 0 || sure > 1) return { refused: `${which}'s sure must be a number from 0 to 1` };
  if (!Array.isArray(points) || points.length !== pointCount) return { refused: `${which} needs exactly ${pointCount} points` };
  /** @type {HandPoint[]} */
  const read = [];
  for (const point of points) {
    if (!Array.isArray(point) || point.length !== 3) return { refused: `${which}'s points must each be three numbers` };
    const [x, y, z] = point;
    if (!isNumber(x) || !isNumber(y) || !isNumber(z)) return { refused: `${which}'s points must each be three numbers` };
    if (x < pointLeast || x > pointMost || y < pointLeast || y > pointMost) return { refused: `${which} has a point too far outside the picture` };
    read.push([x, y, z]);
  }
  return { side, sure, points: read };
}

/**
 * @param {unknown} value
 * @returns {HandFrame | Refused}
 */
export function readHandFrame(value) {
  if (!isPlain(value) || !hasExactly(value, frameKeys)) return { refused: "A hand frame needs exactly v, t, source, aspect and hands" };
  const { v, t, source, aspect, hands } = value;
  if (v !== formatVersion) return { refused: `This reads hand frames of version ${formatVersion} only` };
  if (!isNumber(t)) return { refused: "The time must be a number" };
  if (typeof source !== "string" || !sourcePattern.test(source)) return { refused: "The source must be 1 to 32 small letters, digits or dashes" };
  if (!isNumber(aspect) || aspect < aspectLeast || aspect > aspectMost) return { refused: `The aspect must be a number from ${aspectLeast} to ${aspectMost}` };
  if (!Array.isArray(hands) || hands.length > handsMost) return { refused: `The hands must be a list of at most ${handsMost}` };
  /** @type {Hand[]} */
  const read = [];
  for (let at = 0; at < hands.length; at += 1) {
    const hand = readHand(hands[at], at);
    if ("refused" in hand) return hand;
    read.push(hand);
  }
  return { v: formatVersion, t, source, aspect, hands: read };
}

export const packScale = 2000;
export const packDigits = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export const packedHandLength = 3 + pointCount * 6;

/**
 * @param {number} value
 * @returns {string}
 */
function packNumber(value) {
  const whole = Math.min(4095, Math.max(0, Math.round(value)));
  return packDigits[whole >> 6] + packDigits[whole & 63];
}

/**
 * @param {string} text
 * @param {number} at
 * @returns {number}
 */
function unpackNumber(text, at) {
  return packDigits.indexOf(text[at]) * 64 + packDigits.indexOf(text[at + 1]);
}

/**
 * @param {HandFrame} frame
 * @returns {string}
 */
export function packHandFrame(frame) {
  const parts = [String(Math.round(frame.t))];
  for (const hand of frame.hands) {
    let text = (hand.side === "left" ? "l" : "r") + packNumber(hand.sure * 1000);
    for (const point of hand.points) text += packNumber((point[0] - pointLeast) * packScale) + packNumber((point[1] - pointLeast) * packScale) + packNumber(point[2] * packScale + 2048);
    parts.push(text);
  }
  return parts.join(";");
}

/**
 * @param {string} text
 * @param {string} source
 * @param {number} aspect
 * @returns {HandFrame | Refused}
 */
export function unpackHandFrame(text, source, aspect) {
  const parts = text.split(";");
  const t = Number(parts[0]);
  if (parts[0] === "" || !Number.isFinite(t)) return { refused: "A packed hand frame starts with its time" };
  /** @type {Hand[]} */
  const hands = [];
  for (const part of parts.slice(1)) {
    if (part.length !== packedHandLength || (part[0] !== "l" && part[0] !== "r")) return { refused: "A packed hand is l or r, then its sure, then 21 points" };
    for (let at = 1; at < part.length; at += 1) if (!packDigits.includes(part[at])) return { refused: "A packed hand has a letter that isn't a packing digit" };
    /** @type {HandPoint[]} */
    const points = [];
    for (let at = 0; at < pointCount; at += 1) {
      const from = 3 + at * 6;
      points.push([unpackNumber(part, from) / packScale + pointLeast, unpackNumber(part, from + 2) / packScale + pointLeast, (unpackNumber(part, from + 4) - 2048) / packScale]);
    }
    hands.push({ side: part[0] === "l" ? "left" : "right", sure: Math.min(1, unpackNumber(part, 1) / 1000), points });
  }
  return readHandFrame({ v: formatVersion, t, source, aspect, hands });
}
