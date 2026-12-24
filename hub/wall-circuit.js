// @ts-check

export const circuitEveryMs = 1_500;
export const staleAfterMs = 5_000;
export const heldAfterQuietMs = 120_000;
export const faultsShownMost = 3;
export const partStates = /** @type {const} */ (["ok", "off", "lit", "burnt", "smoking", "pressed", "spinning", "sounding"]);
export const faultKinds = /** @type {const} */ (["led-burnt", "resistor-hot", "short", "pin-over", "supply-limited", "reversed-cap", "transistor-over", "wired-wrong"]);
/** @type {Record<FaultKind, (part: string) => string>} */
export const faultWords = {
  "led-burnt": (part) => `${part} burnt out: too much current went through it`,
  "resistor-hot": (part) => `${part} is smoking: more power than it's rated for`,
  short: (part) => `Short circuit through ${part}`,
  "pin-over": (part) => `A pin on ${part} is giving more current than it safely can`,
  "supply-limited": (part) => `${part} can't give that much current`,
  "reversed-cap": (part) => `${part} is in backwards`,
  "transistor-over": (part) => `${part} is carrying more than it's rated for`,
  "wired-wrong": (part) => `${part} is wired in a way that won't work`,
};
export const guestLine = "Your circuit is private while guests are here.";
export const nothingOpenLine = "Open a circuit in the studio on your phone.";
export const badCircuitLine = "That circuit can't be drawn here.";
export const heading = "Your circuit";

/**
 * @typedef {typeof partStates[number]} PartState
 * @typedef {typeof faultKinds[number]} FaultKind
 * @typedef {{ id: string, volts: number, amps: number, watts: number, state: PartState, light?: number, rgb?: number[] }} FramePart
 * @typedef {{ id: string, rev: number, running: boolean, speed: number | null, parts: FramePart[], wires: { id: string, amps: number }[], faults: { part: string, kind: FaultKind }[], pins: { gpio: number, mode: "in" | "out", level: number }[] }} CircuitFrame
 * @typedef {{ v: 1, board: "half" | "full", parts: { id: string }[], wires: { id: string }[], code: "" }} WallCircuit
 * @typedef {{ step: number, of: number, short?: string, say: string, done: string, show: "board" | "diagram" | "words", flash: { what: "wire" | "part", id: string } | null, key: number }} GuideStep
 * @typedef {{ kind: "circuit", guest: boolean, name: string | null, circuit: WallCircuit | null, frame: CircuitFrame | null, running: boolean, heard: number | null, guide?: GuideStep }} CircuitPage
 * @typedef {{ state: "guest" | "none" | "shown", title: string, line: string, note: string, faults: string[], circuit: WallCircuit | null, frame: CircuitFrame | null, running: boolean, moving: boolean, guide?: GuideStep }} CircuitView
 */

const partId = /^[a-z]{1,4}[1-9][0-9]{0,2}$/;
const wireId = /^w[1-9][0-9]{0,2}$/;

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {Record<string, unknown>} value
 * @returns {string}
 */
function keysOf(value) {
  return Object.keys(value).sort().join(",");
}

/**
 * @param {unknown} value
 * @param {number} least
 * @param {number} most
 * @returns {value is number}
 */
function within(value, least, most) {
  return typeof value === "number" && Number.isFinite(value) && value >= least && value <= most;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @param {(one: unknown) => boolean} each
 * @returns {boolean}
 */
function listOf(value, most, each) {
  return Array.isArray(value) && value.length <= most && value.every(each);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFramePart(value) {
  if (!isObject(value) || Object.keys(value).some((key) => !["id", "volts", "amps", "watts", "state", "light", "rgb"].includes(key))) return false;
  if (typeof value.id !== "string" || !partId.test(value.id)) return false;
  if (!within(value.volts, -100, 100) || !within(value.amps, -100, 100) || !within(value.watts, -1000, 1000)) return false;
  if (typeof value.state !== "string" || !(/** @type {readonly string[]} */ (partStates).includes(value.state))) return false;
  if (value.light !== undefined && !within(value.light, 0, 1)) return false;
  return value.rgb === undefined || listOf(value.rgb, 180, (one) => within(one, 0, 255));
}

/**
 * @param {unknown} value
 * @returns {value is CircuitFrame}
 */
export function isCircuitFrame(value) {
  if (!isObject(value) || keysOf(value) !== "faults,id,parts,pins,rev,running,speed,wires") return false;
  if (typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id)) return false;
  if (typeof value.rev !== "number" || !Number.isSafeInteger(value.rev) || value.rev < 1 || typeof value.running !== "boolean") return false;
  if (value.speed !== null && !within(value.speed, 0, 1)) return false;
  return (
    listOf(value.parts, 60, isFramePart) &&
    listOf(value.wires, 160, (one) => isObject(one) && keysOf(one) === "amps,id" && typeof one.id === "string" && wireId.test(one.id) && within(one.amps, -100, 100)) &&
    listOf(value.faults, 20, (one) => isObject(one) && keysOf(one) === "kind,part" && typeof one.part === "string" && partId.test(one.part) && typeof one.kind === "string" && /** @type {readonly string[]} */ (faultKinds).includes(one.kind)) &&
    listOf(value.pins, 30, (one) => isObject(one) && keysOf(one) === "gpio,level,mode" && within(one.gpio, 0, 28) && Number.isInteger(one.gpio) && (one.mode === "in" || one.mode === "out") && within(one.level, 0, 1))
  );
}

/**
 * @param {unknown} value
 * @returns {value is WallCircuit}
 */
function isWallCircuit(value) {
  if (!isObject(value) || keysOf(value) !== "board,code,parts,v,wires") return false;
  if (value.v !== 1 || (value.board !== "half" && value.board !== "full") || value.code !== "") return false;
  return listOf(value.parts, 60, (one) => isObject(one) && typeof one.id === "string" && partId.test(one.id)) && listOf(value.wires, 160, (one) => isObject(one) && typeof one.id === "string" && wireId.test(one.id));
}

/**
 * @param {unknown} value
 * @returns {value is GuideStep}
 */
export function isGuideStep(value) {
  if (!isObject(value) || (keysOf(value) !== "done,flash,key,of,say,show,step" && keysOf(value) !== "done,flash,key,of,say,short,show,step")) return false;
  if (value.short !== undefined && (typeof value.short !== "string" || value.short.length < 1 || value.short.length > 16)) return false;
  if (!within(value.of, 1, 40) || !Number.isInteger(value.of) || !within(value.step, 1, value.of) || !Number.isInteger(value.step)) return false;
  if (typeof value.say !== "string" || value.say.length < 1 || value.say.length > 300 || typeof value.done !== "string" || value.done.length > 160) return false;
  if (value.show !== "board" && value.show !== "diagram" && value.show !== "words") return false;
  if (!within(value.key, 0, 1e9) || !Number.isInteger(value.key)) return false;
  const flash = value.flash;
  if (flash === null) return true;
  if (!isObject(flash) || keysOf(flash) !== "id,what" || typeof flash.id !== "string") return false;
  return value.show !== "words" && ((flash.what === "wire" && wireId.test(flash.id)) || (flash.what === "part" && partId.test(flash.id)));
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function isGuidePage(value) {
  if (value.guest !== false || value.frame !== null || value.running !== false || value.heard !== null || !isGuideStep(value.guide)) return false;
  if (typeof value.name !== "string" || value.name.length < 1 || value.name.length > 40) return false;
  return value.guide.show === "words" ? value.circuit === null : isWallCircuit(value.circuit);
}

/**
 * @param {unknown} value
 * @returns {value is CircuitPage}
 */
export function isCircuitPage(value) {
  if (isObject(value) && keysOf(value) === "circuit,frame,guest,guide,heard,kind,name,running" && value.kind === "circuit") return isGuidePage(value);
  if (!isObject(value) || keysOf(value) !== "circuit,frame,guest,heard,kind,name,running" || value.kind !== "circuit") return false;
  if (typeof value.guest !== "boolean" || typeof value.running !== "boolean") return false;
  if (value.heard !== null && !within(value.heard, 0, 60_000)) return false;
  if (value.circuit === null) return value.name === null && value.frame === null && value.running === false && value.heard === null;
  if (value.guest) return false;
  if (typeof value.name !== "string" || value.name.length < 1 || value.name.length > 40) return false;
  if (!isWallCircuit(value.circuit)) return false;
  if (value.frame === null) return value.running === false && value.heard === null;
  return isCircuitFrame(value.frame) && value.running === value.frame.running;
}

/**
 * @param {unknown} details
 * @returns {boolean}
 */
export function circuitRunning(details) {
  return isCircuitPage(details) && details.running;
}

/**
 * @param {unknown} details
 * @returns {boolean}
 */
export function circuitGuided(details) {
  return isCircuitPage(details) && details.guide !== undefined;
}

/**
 * @param {unknown} details
 * @param {number} readAt
 * @returns {number | null}
 */
export function circuitHeldUntil(details, readAt) {
  if (circuitGuided(details)) return readAt + heldAfterQuietMs;
  return isCircuitPage(details) && details.frame !== null && details.heard !== null ? readAt - details.heard + heldAfterQuietMs : null;
}

/**
 * @param {number} count
 * @param {string} one
 * @returns {string}
 */
function counted(count, one) {
  return `${count} ${one}${count === 1 ? "" : "s"}`;
}

/**
 * @param {CircuitPage} page
 * @param {{ still?: boolean }} [options]
 * @returns {CircuitView}
 */
export function circuitView(page, options = {}) {
  if (page.guide !== undefined && page.name !== null) return { state: "shown", title: page.name, line: `Step ${page.guide.step} of ${page.guide.of}`, note: "", faults: [], circuit: page.circuit, frame: null, running: false, moving: options.still !== true, guide: page.guide };
  if (page.guest) return { state: "guest", title: heading, line: guestLine, note: "", faults: [], circuit: null, frame: null, running: false, moving: false };
  if (page.circuit === null || page.name === null) return { state: "none", title: heading, line: nothingOpenLine, note: "", faults: [], circuit: null, frame: null, running: false, moving: false };
  const frame = page.frame;
  const stale = frame !== null && page.heard !== null && page.heard >= staleAfterMs;
  const parts = counted(page.circuit.parts.length, "part");
  const wires = counted(page.circuit.wires.length, "wire");
  const line = frame === null ? `${parts} · ${wires} · press play in the studio on your phone to run it here` : !frame.running ? `Paused · ${parts} · ${wires}` : stale ? `Running · ${parts} · ${wires}` : `Running · ${parts} · ${wires} · following your phone`;
  const said = frame === null ? [] : frame.faults.map((fault) => faultWords[fault.kind](fault.part)).filter((words, index, all) => all.indexOf(words) === index);
  const faults = said.length > faultsShownMost ? [...said.slice(0, faultsShownMost - 1), `and ${said.length - (faultsShownMost - 1)} more things wrong`] : said;
  return { state: "shown", title: page.name, line, note: stale ? `Last heard from the phone ${Math.round((page.heard ?? 0) / 1000)} s ago` : "", faults, circuit: page.circuit, frame, running: frame !== null && frame.running, moving: frame !== null && frame.running && options.still !== true };
}
