// @ts-check
import { stopWords } from "./drive-shared.js";

/** @typedef {import("./drive-shared.js").Stopped} Stopped */
/** @typedef {{ usual: number, worst: number, count: number }} Spread */
/** @typedef {{ heldMs: number, movingMs: number, himselfMs?: number, reportsASecond: number | null, back: Spread | null, gapMs: number, lost: number, picturesASecond: number | null, sight: Spread | null, lateMs: number, nearestMm: number | null, nearStops: number, echoesHeard: number | null, starting: Spread | null, stopping: Spread | null, batteryLeast: number | null }} Measured */
/** @typedef {{ distanceMm: number, topMmS: number | null, meanMmS: number | null, turned: number }} Guessed */
/** @typedef {{ v: 1, id: string, started: string, lengthMs: number, robot: string, pretend: boolean, wheels: "two" | "three", top: number, why: string, measured: Measured, guessed: Guessed, wall: { share: number, runs: number } | null }} Head */
/** @typedef {[t: number, x: number | null, y: number | null, turn: number | null, speed: number | null, drive: number, slide: number, spin: number, stopped: Stopped | null, backMs: number | null, sightMs: number | null]} Row */
/** @typedef {[t: number, x: number, y: number, turn: number, a: number, mm: number | null]} EchoRow */
/** @typedef {{ t: number, kind: string, value: string | number | null }} Happened */
/** @typedef {{ everyMs: number, rows: Row[], echoes: EchoRow[], events: Happened[], eventsLeftOut: number }} Body */
/** @typedef {{ name: string, says: string }} Fact */

export const notKnown = "Not known";
const whyWords = Object.freeze(/** @type {Record<string, string>} */ ({ "asked": "drive mode was turned off", "button": "you left drive mode", "guests": "guests arrived", "locked": "the hub was locked down", "idle": "nobody had driven for ten minutes", "other": "the Robotics studio took over", "closing": "the hub restarted", "robot changed": "another robot took over", "robot restarted": "the robot restarted" }));

/** @param {number} ms */
export function clockWords(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** @param {number} ms */
export function lengthWords(ms) {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`;
}

/** @param {number} mm */
export const farWords = (mm) => (mm < 1000 ? `${Math.round(mm / 10)} cm` : `${(mm / 1000).toFixed(1)} m`);

/** @param {number | null} mmS */
export const speedWords = (mmS) => (mmS === null ? notKnown : `${Math.round(mmS / 10)} cm a second`);

/** @param {Spread | null} spread */
export const spreadWords = (spread) => (spread === null ? notKnown : spread.worst === spread.usual ? `${spread.usual} ms` : spread.count < 20 ? `${spread.usual} ms, and ${spread.worst} ms at worst` : `${spread.usual} ms, and 1 in 20 over ${spread.worst} ms`);

/** @param {string} started */
export function whenWords(started) {
  const at = new Date(started);
  return `${at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}, ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

/** @param {number} bytes */
export const sizeWords = (bytes) => (bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** @param {Head} head */
export const hisMs = ({ measured }) => measured.himselfMs ?? 0;

/** @param {Head} head */
export const hisWords = (head) => (hisMs(head) === 0 ? "" : hisMs(head) >= head.measured.movingMs ? "Jarvis drove" : "Jarvis drove some of it");

/** @param {Head} head @param {readonly Happened[]} events @param {number} t */
export const hisAt = (head, events, t) => hisMs(head) > 0 && events.findLast((one) => one.kind === "driver" && one.t <= t)?.value === "Jarvis";

/** @param {Head} head */
export const leadWords = (head) => `${head.robot}, ${head.wheels} wheels, starting at top speed ${head.top}%. ${hisMs(head) === 0 ? "" : `${hisWords(head)}. `}It ended because ${whyWords[head.why] ?? "it was stopped"}.`;

/** @param {Head} head @param {boolean} [his] @returns {Fact[]} */
export function measuredFacts(head, his = hisMs(head) > 0) {
  const { measured } = head;
  const { heldMs, movingMs, reportsASecond, back, gapMs, lost, picturesASecond, sight, lateMs, nearestMm, nearStops, echoesHeard, starting, stopping, batteryLeast } = measured;
  return [
    { name: "Time you were holding to drive", says: lengthWords(heldMs) },
    { name: "Time it was told to move", says: lengthWords(movingMs) },
    ...(his ? [{ name: "Time Jarvis was driving", says: lengthWords(hisMs(head)) }] : []),
    { name: "Hub to robot and back", says: spreadWords(back) },
    { name: "Messages from the robot", says: reportsASecond === null ? notKnown : `${reportsASecond} a second` },
    { name: "Longest it went quiet", says: `${gapMs} ms` },
    { name: "Times it lost the signal", says: String(lost) },
    { name: "How old the picture was", says: spreadWords(sight) },
    { name: "Time the picture was late", says: lengthWords(lateMs) },
    { name: "Pictures reaching the hub", says: picturesASecond === null ? notKnown : `${picturesASecond} a second` },
    { name: "Order to wheels starting", says: spreadWords(starting) },
    { name: "Order to wheels stopping", says: spreadWords(stopping) },
    { name: "Nearest thing in front", says: nearestMm === null ? notKnown : farWords(nearestMm) },
    { name: "Times something was in the way", says: String(nearStops) },
    { name: "Sensor pings that came back", says: echoesHeard === null ? notKnown : `${Math.round(echoesHeard * 100)}%` },
    ...(batteryLeast === null ? [] : [{ name: "Lowest battery", says: `${batteryLeast.toFixed(1)} volts` }]),
  ];
}

/** @param {Head} head @returns {Fact[]} */
export function guessedFacts({ guessed, wall }) {
  return [
    { name: "Distance", says: `About ${farWords(guessed.distanceMm)}` },
    { name: "Fastest", says: guessed.topMmS === null ? notKnown : `About ${speedWords(guessed.topMmS)}` },
    { name: "Average while moving", says: guessed.meanMmS === null ? notKnown : `About ${speedWords(guessed.meanMmS)}` },
    { name: "Turning, all added up", says: guessed.turned < 720 ? `About ${Math.round(guessed.turned)} degrees` : `About ${Math.round(guessed.turned / 360)} full turns` },
    { name: "Checked against a wall", says: wall === null ? "Not yet: drive a metre or more straight at a bare wall, twice" : `Really goes ${Math.round(wall.share * 100)} cm for each metre it counts (${wall.runs} runs)` },
  ];
}

/** @param {Happened} one @param {boolean} [his] */
export function eventWords({ kind, value }, his = false) {
  if (kind === "go") return "Set off";
  if (kind === "stop") return value === "let-go" ? (his ? "Stopped" : "Let go") : (stopWords[/** @type {Stopped} */ (value)] ?? "Stopped");
  if (kind === "top") return `Top speed ${value}%`;
  if (kind === "wheels") return `Changed to ${value} wheels`;
  if (kind === "view") return value === null ? "No camera" : `Looking through ${value}`;
  if (kind === "driver") return value === null ? "Somebody took the controls" : `${value} took the controls`;
  if (kind === "pause") return `Stood still for ${lengthWords(Number(value))}`;
  if (kind === "late") return `The picture fell ${value} ms behind`;
  if (kind === "clear") return "The picture caught up";
  return "Something else";
}

/** @param {readonly (readonly [number, ...unknown[]])[]} rows @param {number} t @returns {number} */
export function indexAt(rows, t) {
  let low = 0;
  let high = rows.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (rows[middle][0] <= t) low = middle;
    else high = middle - 1;
  }
  return low;
}

/** @param {EchoRow} echo @returns {{ x: number, y: number } | null} */
export function heardAt([, x, y, turn, a, mm]) {
  if (mm === null) return null;
  const angle = ((turn + a) * Math.PI) / 180;
  return { x: x + mm * Math.sin(angle), y: y + mm * Math.cos(angle) };
}

/** @param {{ x: number, y: number }[]} spots @param {number} wide @param {number} high @param {number} edge */
export function fitted(spots, wide, high, edge) {
  const xs = spots.map((spot) => spot.x);
  const ys = spots.map((spot) => spot.y);
  const [left, right] = [xs.reduce((a, b) => Math.min(a, b), 0), xs.reduce((a, b) => Math.max(a, b), 0)];
  const [low, top] = [ys.reduce((a, b) => Math.min(a, b), 0), ys.reduce((a, b) => Math.max(a, b), 0)];
  const scale = Math.min((wide - edge * 2) / Math.max(right - left, 500), (high - edge * 2) / Math.max(top - low, 500));
  const put = (/** @type {number} */ x, /** @type {number} */ y) => /** @type {[number, number]} */ ([wide / 2 + (x - (left + right) / 2) * scale, high / 2 - (y - (low + top) / 2) * scale]);
  return { scale, put };
}

/** @param {Row | undefined} row @param {boolean} [his] */
export function nowWords(row, his = false) {
  if (row === undefined) return "";
  const [t, , , , speed, , , , stopped, backMs, sightMs] = row;
  const doing = stopped === null ? (speed === null ? "Moving" : `About ${speedWords(speed)}`) : stopped === "let-go" ? (his ? "Standing still" : "Not held") : stopWords[stopped];
  return [clockWords(t), ...(his && stopped === null ? ["Jarvis driving"] : []), doing, ...(backMs === null ? [] : [`robot ${backMs} ms`]), ...(sightMs === null ? [] : [`picture ${sightMs} ms`])].join(" · ");
}
