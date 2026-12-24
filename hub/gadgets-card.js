// @ts-check
import { clearLoad, sayLoad } from "./load-line.js";
import { sensorWhen } from "./room-sensors.js";

export const gadgetsMost = 16;
export const noGadgetsSays = "No gadgets yet.";
export const guestSays = "Hidden while the hub's in guest mode.";
export const neverHeardSays = "Not heard from since the hub last started. Press a button on it.";
export const nothingSays = "Does nothing";
export const goneSays = "Something that's no longer on the list";
export const spareSays = "Buttons that do nothing yet";
export const liveGapMs = 150;
export const againEveryMs = 5_000;
export const liveStartMs = 400;
export const litForMs = 1500;
export const backlogMs = 1000;
export const justNowMs = 120_000;
export const joinCommand = "bash host/pad.sh join";
export const kindNames = /** @type {Record<string, string>} */ ({ pad: "a game pad" });
export const groupNames = /** @type {Record<string, string>} */ ({ wall: "The wall", tv: "The menu on the TV", house: "The house", jarvis: "Jarvis" });
export const goneFromWall = "not on the wall now";
export const joinsAgain = ["pad"];
export const takesLabels = /** @type {Record<string, string>} */ ({ page: "Which page", scene: "Which scene", minutes: "How many minutes (1 to 180)", percent: "What percent (0 to 100)" });

const svgSpace = "http://www.w3.org/2000/svg";
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const idShape = /^[a-z0-9-]{1,24}$/;
const buttonShape = /^[a-z0-9-]{1,24}$/;
const moveShape = /^[a-z0-9-]{1,32}$/;
const kindShape = /^[a-z]{1,20}$/;
const askShape = /^[A-Za-z0-9_-]{22}$/;
const tokenShape = /^[A-Za-z0-9_-]{43}$/;
const pageShape = /^[a-z]{1,20}$/;
const sceneShape = /^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/;
const suits = ["press", "hold", "dial"];

/**
 * @typedef {{ move: string, with?: string | number }} Ref
 * @typedef {{ press?: Ref, hold?: Ref }} ButtonSet
 * @typedef {{ id: string, name: string, kind: string, heardAt: string | null, from: string | null, seen: string[], buttons: Record<string, ButtonSet>, changed: string[], defaults: Record<string, ButtonSet>, inMenu: Record<string, ButtonSet>, names: string[] }} Gadget
 * @typedef {{ ask: string, code: string, kind: string, name: string, seconds: number, allowed: boolean }} Asking
 * @typedef {{ gadgets: Gadget[], most: number, asking: Asking | null, guest?: boolean }} GadgetsReply
 * @typedef {{ id: string, name: string, suits: string[], takes?: string, group: string, there: boolean }} Move
 * @typedef {{ moves: Move[], never: string[] }} MovesReply
 * @typedef {{ id: string, name: string }} Choice
 * @typedef {{ pages: Choice[], scenes: Choice[] }} Choices
 * @typedef {{ seq: number, presses: { button: string, action: string }[], heardAt: string | null }} LiveReply
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 * @typedef {{ button: string, tag: string, at: Record<string, string | number>, letter?: [string, number, number] }} Shape
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
function isWords(value, most) {
  return typeof value === "string" && value !== "" && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isStamp(value) {
  return typeof value === "string" && stamp.test(value) && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is Ref}
 */
function isRef(value) {
  if (!isObject(value) || Object.keys(value).some((key) => key !== "move" && key !== "with")) return false;
  if (typeof value.move !== "string" || !moveShape.test(value.move)) return false;
  return value.with === undefined || (typeof value.with === "string" && value.with.length <= 64 && !hidden.test(value.with)) || (typeof value.with === "number" && Number.isInteger(value.with));
}

/**
 * @param {unknown} value
 * @returns {value is ButtonSet}
 */
export function isButtonSet(value) {
  return isObject(value) && Object.entries(value).every(([key, ref]) => (key === "press" || key === "hold") && isRef(ref));
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, ButtonSet>}
 */
function isButtons(value) {
  return isObject(value) && Object.keys(value).length <= 128 && Object.entries(value).every(([button, set]) => buttonShape.test(button) && isButtonSet(set));
}

/**
 * @param {unknown} value
 * @returns {value is string[]}
 */
function isButtonList(value) {
  return Array.isArray(value) && value.length <= 128 && value.every((one) => typeof one === "string" && buttonShape.test(one));
}

/**
 * @param {unknown} value
 * @returns {value is Gadget}
 */
export function isGadget(value) {
  if (!isObject(value) || typeof value.id !== "string" || !idShape.test(value.id) || !isWords(value.name, 40)) return false;
  if (typeof value.kind !== "string" || !kindShape.test(value.kind) || !(value.heardAt === null || isStamp(value.heardAt))) return false;
  if (!(value.from === null || isWords(value.from, 60))) return false;
  return isButtonList(value.seen) && isButtonList(value.changed) && isButtonList(value.names) && isButtons(value.buttons) && isButtons(value.defaults) && isButtons(value.inMenu);
}

/**
 * @param {unknown} value
 * @returns {value is Asking}
 */
export function isAsking(value) {
  if (!isObject(value) || typeof value.ask !== "string" || !askShape.test(value.ask) || typeof value.code !== "string" || !/^\d{4}$/.test(value.code)) return false;
  return typeof value.kind === "string" && kindShape.test(value.kind) && isWords(value.name, 40) && typeof value.seconds === "number" && typeof value.allowed === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {reply is GadgetsReply}
 */
export function isGadgetsReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.gadgets) || reply.gadgets.length > gadgetsMost || !reply.gadgets.every(isGadget)) return false;
  if (new Set(reply.gadgets.map((one) => one.id)).size !== reply.gadgets.length || typeof reply.most !== "number") return false;
  if (!(reply.asking === null || isAsking(reply.asking))) return false;
  return reply.guest === undefined || reply.guest === true;
}

/**
 * @param {unknown} reply
 * @returns {reply is MovesReply}
 */
export function isMovesReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.moves) || reply.moves.length > 200 || !Array.isArray(reply.never)) return false;
  if (!reply.never.every((word) => typeof word === "string" && /^[a-z]{1,20}$/.test(word))) return false;
  return reply.moves.every((move) => {
    if (!isObject(move) || typeof move.id !== "string" || !moveShape.test(move.id) || !isWords(move.name, 80)) return false;
    if (!Array.isArray(move.suits) || !move.suits.every((one) => suits.includes(one)) || typeof move.group !== "string" || typeof move.there !== "boolean") return false;
    return move.takes === undefined || typeof move.takes === "string";
  });
}

/**
 * @param {unknown} reply
 * @returns {reply is LiveReply}
 */
export function isLiveReply(reply) {
  if (!isObject(reply) || typeof reply.seq !== "number" || !Number.isInteger(reply.seq) || reply.seq < 0 || !Array.isArray(reply.presses) || reply.presses.length > 64) return false;
  if (!(reply.heardAt === null || isStamp(reply.heardAt))) return false;
  return reply.presses.every((one) => isObject(one) && typeof one.button === "string" && buttonShape.test(one.button) && typeof one.action === "string");
}

const sides = /** @type {const} */ ([["up", "up"], ["down", "down"], ["left", "left"], ["right", "right"]]);
const padNames = /** @type {Record<string, string>} */ ({
  a: "A", b: "B", x: "X", y: "Y",
  lb: "Left bumper", rb: "Right bumper", lt: "Left trigger", rt: "Right trigger",
  view: "View button (two squares)", menu: "Menu button (three lines)", xbox: "Middle button", share: "Share button",
  ls: "Left stick, pressed in", rs: "Right stick, pressed in",
  ...Object.fromEntries(sides.flatMap(([id, word]) => [[`dpad-${id}`, `D-pad ${word}`], [`stick-${id}`, `Left stick ${word}`], [`rstick-${id}`, `Right stick ${word}`]])),
});

/**
 * @param {string} kind
 * @param {string} button
 * @returns {string}
 */
export function buttonName(kind, button) {
  return (kind === "pad" ? padNames[button] : undefined) ?? `Button ${button}`;
}

/**
 * @param {string} button
 * @param {number} cx
 * @param {number} cy
 * @returns {Shape[]}
 */
function stick(button, cx, cy) {
  const prefix = button === "ls" ? "stick" : "rstick";
  return [
    { button: `${prefix}-up`, tag: "path", at: { d: `M${cx - 12} ${cy - 17}L${cx} ${cy - 33}L${cx + 12} ${cy - 17}Z` } },
    { button: `${prefix}-down`, tag: "path", at: { d: `M${cx - 12} ${cy + 17}L${cx} ${cy + 33}L${cx + 12} ${cy + 17}Z` } },
    { button: `${prefix}-left`, tag: "path", at: { d: `M${cx - 17} ${cy - 12}L${cx - 33} ${cy}L${cx - 17} ${cy + 12}Z` } },
    { button: `${prefix}-right`, tag: "path", at: { d: `M${cx + 17} ${cy - 12}L${cx + 33} ${cy}L${cx + 17} ${cy + 12}Z` } },
    { button, tag: "circle", at: { cx, cy, r: 12 } },
  ];
}

/** @type {Shape[]} */
export const padShapes = [
  { button: "lt", tag: "rect", at: { x: 50, y: 2, width: 56, height: 17, rx: 8 }, letter: ["LT", 78, 16] },
  { button: "rt", tag: "rect", at: { x: 214, y: 2, width: 56, height: 17, rx: 8 }, letter: ["RT", 242, 16] },
  { button: "lb", tag: "rect", at: { x: 34, y: 22, width: 88, height: 17, rx: 8 }, letter: ["LB", 78, 36] },
  { button: "rb", tag: "rect", at: { x: 198, y: 22, width: 88, height: 17, rx: 8 }, letter: ["RB", 242, 36] },
  ...stick("ls", 68, 94),
  ...stick("rs", 204, 160),
  { button: "dpad-up", tag: "rect", at: { x: 105, y: 127, width: 22, height: 22, rx: 4 } },
  { button: "dpad-down", tag: "rect", at: { x: 105, y: 171, width: 22, height: 22, rx: 4 } },
  { button: "dpad-left", tag: "rect", at: { x: 83, y: 149, width: 22, height: 22, rx: 4 } },
  { button: "dpad-right", tag: "rect", at: { x: 127, y: 149, width: 22, height: 22, rx: 4 } },
  { button: "y", tag: "circle", at: { cx: 252, cy: 71, r: 12 }, letter: ["Y", 252, 76] },
  { button: "x", tag: "circle", at: { cx: 229, cy: 94, r: 12 }, letter: ["X", 229, 99] },
  { button: "b", tag: "circle", at: { cx: 275, cy: 94, r: 12 }, letter: ["B", 275, 99] },
  { button: "a", tag: "circle", at: { cx: 252, cy: 117, r: 12 }, letter: ["A", 252, 122] },
  { button: "xbox", tag: "circle", at: { cx: 160, cy: 64, r: 12 } },
  { button: "view", tag: "circle", at: { cx: 134, cy: 94, r: 10 } },
  { button: "menu", tag: "circle", at: { cx: 186, cy: 94, r: 10 } },
  { button: "share", tag: "rect", at: { x: 151, y: 100, width: 18, height: 14, rx: 5 } },
];

const padBody = "M66 42H254Q292 42 300 96L310 172Q314 212 286 212Q262 212 250 200H70Q58 212 34 212Q6 212 10 172L20 96Q28 42 66 42Z";
const padMarks = "M130 92h8v5h-8zM182 91h8M182 94h8M182 97h8M116 149v22M105 160h22";

/** @type {Record<string, Shape[]>} */
export const drawings = { pad: padShapes };

/**
 * @param {Move[]} moves
 * @param {string[]} never
 * @param {"press" | "hold"} how
 * @returns {Move[]}
 */
export function offered(moves, never, how) {
  const refused = new RegExp(`(^|-)(${never.length === 0 ? "\\b\\B" : never.join("|")})(-|$)`);
  return moves.filter((move) => move.suits.includes(how) && !refused.test(move.id) && (move.takes === undefined || move.takes in takesLabels));
}

/**
 * @param {Ref} ref
 * @param {Move[]} moves
 * @param {Choices} choices
 * @returns {string}
 */
export function refWords(ref, moves, choices) {
  const move = moves.find((one) => one.id === ref.move);
  if (move === undefined) return goneSays;
  if (move.takes === undefined || ref.with === undefined) return move.name;
  if (move.takes === "page") return `${move.name}: ${pageWords(String(ref.with), choices.pages)}`;
  if (move.takes === "scene") return `${move.name}: ${choices.scenes.find((one) => one.id === ref.with)?.name ?? String(ref.with)}`;
  if (move.takes === "minutes") return `${move.name}: ${ref.with} ${ref.with === 1 ? "minute" : "minutes"}`;
  if (move.takes === "percent") return `${move.name} ${ref.with}%`;
  return move.name;
}

/**
 * @param {ButtonSet | undefined} set
 * @param {Move[]} moves
 * @param {Choices} choices
 * @returns {string}
 */
export function setWords(set, moves, choices) {
  const press = set?.press === undefined ? null : refWords(set.press, moves, choices);
  const hold = set?.hold === undefined ? null : refWords(set.hold, moves, choices);
  if (press === null && hold === null) return nothingSays;
  if (press === hold || hold === null) return /** @type {string} */ (press);
  return press === null ? `Hold: ${hold}` : `Press: ${press} \u00b7 Hold: ${hold}`;
}

/**
 * @param {ButtonSet | undefined} one
 * @param {ButtonSet | undefined} other
 * @returns {boolean}
 */
export function sameSet(one, other) {
  const flat = (/** @type {ButtonSet | undefined} */ set) => JSON.stringify([set?.press?.move ?? null, set?.press?.with ?? null, set?.hold?.move ?? null, set?.hold?.with ?? null]);
  return flat(one) === flat(other);
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
export function listedButtons(gadget) {
  const drawn = new Set((drawings[gadget.kind] ?? []).map((shape) => shape.button));
  const known = [...gadget.names, ...Object.keys(gadget.buttons), ...gadget.changed, ...gadget.seen].filter((button, at, all) => all.indexOf(button) === at);
  const does = (/** @type {string} */ button) => gadget.buttons[button]?.press !== undefined || gadget.buttons[button]?.hold !== undefined;
  return known.filter((button) => !drawn.has(button) || does(button) || gadget.changed.includes(button));
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
export function spareButtons(gadget) {
  const listed = listedButtons(gadget);
  return gadget.names.filter((button, at, all) => all.indexOf(button) === at && !listed.includes(button));
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @returns {string}
 */
export function heardLine(gadget, now) {
  if (gadget.heardAt === null) return neverHeardSays;
  const named = gadget.from === null ? "" : `, as ${gadget.from}`;
  return now - Date.parse(gadget.heardAt) < justNowMs ? `Heard just now${named}` : `Last heard ${sensorWhen(gadget.heardAt, now)}${named}`;
}

/**
 * @param {string} moveId
 * @param {string} choice
 * @param {string} number
 * @param {Move[]} moves
 * @returns {Ref | null | string}
 */
export function refFrom(moveId, choice, number, moves) {
  if (moveId === "") return null;
  const move = moves.find((one) => one.id === moveId);
  if (move === undefined) return "Pick something from the list.";
  if (move.takes === undefined) return { move: move.id };
  if (move.takes === "page") return pageShape.test(choice) ? { move: move.id, with: choice } : "Pick which page.";
  if (move.takes === "scene") return sceneShape.test(choice) ? { move: move.id, with: choice } : "Pick which scene.";
  const amount = /^\d{1,3}$/.test(number.trim()) ? Number(number.trim()) : null;
  if (move.takes === "minutes") return amount !== null && amount >= 1 && amount <= 180 ? { move: move.id, with: amount } : "Minutes are a whole number from 1 to 180.";
  if (move.takes === "percent") return amount !== null && amount <= 100 ? { move: move.id, with: amount } : "A percent is a whole number from 0 to 100.";
  return "Pick something from the list.";
}

/**
 * @param {unknown} reply
 * @returns {Choice[]}
 */
export function pagesFrom(reply) {
  if (!isObject(reply) || !Array.isArray(reply.pages)) return [];
  return reply.pages.flatMap((page) => (isObject(page) && typeof page.id === "string" && pageShape.test(page.id) && isWords(page.title, 60) && page.listed !== false ? [{ id: page.id, name: page.title }] : [])).slice(0, 120);
}

/**
 * @param {unknown} reply
 * @returns {Choice[]}
 */
export function scenesFrom(reply) {
  if (!isObject(reply) || !Array.isArray(reply.scenes)) return [];
  return reply.scenes.flatMap((scene) => (isObject(scene) && typeof scene.id === "string" && scene.id.length <= 26 && sceneShape.test(scene.id) && isWords(scene.name, 40) ? [{ id: scene.id, name: scene.name }] : [])).slice(0, 40);
}

export const tokenNote = "The token is shown this once: the hub keeps only a fingerprint of it. Put it where this gadget keeps its token.";

/**
 * @param {string} id
 * @param {Choice[]} pages
 * @returns {string}
 */
export function pageWords(id, pages) {
  return pages.find((one) => one.id === id)?.name ?? (pages.length === 0 ? id : `${id} (${goneFromWall})`);
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function part(id) {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`missing #${id}`);
  return found;
}

/**
 * @template {keyof HTMLElementTagNameMap} K
 * @param {K} tag
 * @param {string} className
 * @param {string} [text]
 * @returns {HTMLElementTagNameMap[K]}
 */
function made(tag, className, text) {
  const one = document.createElement(tag);
  if (className !== "") one.className = className;
  if (text !== undefined) one.textContent = text;
  return one;
}

/**
 * @param {string} text
 * @param {string} label
 * @param {() => void} tapped
 * @returns {HTMLButtonElement}
 */
function button(text, label, tapped) {
  const one = made("button", "rl-button", text);
  one.type = "button";
  one.setAttribute("aria-label", label);
  one.addEventListener("click", tapped);
  return one;
}

/**
 * @param {string} tag
 * @param {Record<string, string | number>} at
 * @returns {SVGElement}
 */
function drawn(tag, at) {
  const one = document.createElementNS(svgSpace, tag);
  for (const [key, value] of Object.entries(at)) one.setAttribute(key, String(value));
  return one;
}

/** @type {Sheets | null} */
let sheets = null;
/** @type {Move[]} */
let moves = [];
/** @type {string[]} */
let never = [];
/** @type {Choices} */
const choices = { pages: [], scenes: [] };
/** @type {Gadget[]} */
let gadgets = [];
let drawnKey = "";
let pagesAsked = false;
/** @type {Asking | null} */
let askingNow = null;
/** @type {() => unknown} */
let again = () => undefined;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let soon;
/** @type {{ gadget: Gadget, button: string } | null} */
let editing = null;
/** @type {Map<string, { seq: number | null, timer: ReturnType<typeof setTimeout> | null, stop: AbortController | null }>} */
const watching = new Map();
/** @type {Map<string, { keys: Map<string, Element[]>, heard: HTMLElement }>} */
const shown = new Map();
/** @type {Map<string, ReturnType<typeof setTimeout>>} */
const lit = new Map();

/** @type {Map<string, HTMLDetailsElement>} */
const folds = new Map();

/**
 * @returns {{ id: string, name: string, at: number } | null}
 */
function focused() {
  const on = document.activeElement;
  if (on === null) return null;
  for (const [id, parts] of shown) {
    for (const [name, keys] of parts.keys) {
      const at = keys.indexOf(on);
      if (at !== -1) return { id, name, at };
    }
  }
  return null;
}

const away = () => document.hidden === true || part("gadgets-card").closest("[hidden]") !== null;

/**
 * @param {string} id
 * @param {string} name
 * @param {boolean} on
 */
function light(id, name, on) {
  const key = `${id} ${name}`;
  clearTimeout(lit.get(key));
  lit.delete(key);
  for (const one of shown.get(id)?.keys.get(name) ?? []) one.classList.toggle("gp-lit", on);
  if (on) lit.set(key, setTimeout(() => light(id, name, false), litForMs));
}

/**
 * @param {string} id
 * @param {LiveReply} reply
 * @param {boolean} old
 */
function heardLive(id, reply, old) {
  const gadget = gadgets.find((one) => one.id === id);
  const parts = shown.get(id);
  if (gadget === undefined || parts === undefined) return;
  if (reply.heardAt !== null) {
    gadget.heardAt = reply.heardAt;
    parts.heard.textContent = heardLine(gadget, Date.now());
  }
  let fresh = false;
  for (const press of reply.presses) {
    if (!parts.keys.has(press.button)) fresh = true;
    if (!old) light(id, press.button, press.action !== "up");
  }
  if (fresh) void loadGadgets();
}

/**
 * @param {string} id
 */
async function listen(id) {
  const mine = watching.get(id);
  if (mine === undefined) return;
  mine.timer = null;
  if (away()) {
    watching.delete(id);
    return;
  }
  mine.stop = new AbortController();
  const began = Date.now();
  try {
    const response = await fetch(`/api/gadgets/${id}/live${mine.seq === null ? "" : `?after=${mine.seq}`}`, { signal: mine.stop.signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (watching.get(id) !== mine) return;
    if (!response.ok || !isLiveReply(reply)) {
      watching.delete(id);
      return;
    }
    const old = mine.seq === null && Date.now() - began < backlogMs;
    mine.seq = reply.seq;
    heardLive(id, reply, old);
    mine.timer = setTimeout(() => void listen(id), liveGapMs);
  } catch {
    if (watching.get(id) === mine) watching.delete(id);
  }
}

function watchAll() {
  for (const id of [...watching.keys()]) if (!gadgets.some((one) => one.id === id)) stopOne(id);
  if (away()) return;
  for (const gadget of gadgets) {
    if (watching.has(gadget.id)) continue;
    watching.set(gadget.id, { seq: null, stop: null, timer: setTimeout(() => void listen(gadget.id), liveStartMs) });
  }
}

/**
 * @param {string} id
 */
function stopOne(id) {
  const one = watching.get(id);
  if (one === undefined) return;
  watching.delete(id);
  if (one.timer !== null) clearTimeout(one.timer);
  one.stop?.abort();
}

export function stopGadgets() {
  clearTimeout(soon);
  for (const id of [...watching.keys()]) stopOne(id);
}

export const gadgetsWatched = () => [...watching.keys()];

/**
 * @param {HTMLSelectElement} box
 * @param {"press" | "hold"} how
 * @param {Ref | undefined} now
 */
function fillMoves(box, how, now) {
  const none = made("option", "", how === "press" ? nothingSays : "Nothing more");
  none.value = "";
  const list = offered(moves, never, how);
  const groups = list.map((move) => move.group).filter((group, at, all) => all.indexOf(group) === at);
  box.replaceChildren(none, ...groups.map((group) => {
    const set = document.createElement("optgroup");
    set.label = groupNames[group] ?? group;
    set.append(...list.filter((move) => move.group === group).map((move) => {
      const option = made("option", "", move.there ? move.name : `${move.name} (isn't here yet)`);
      option.value = move.id;
      return option;
    }));
    return set;
  }));
  if (now !== undefined && !list.some((move) => move.id === now.move)) {
    const kept = made("option", "", refWords(now, moves, choices));
    kept.value = now.move;
    box.append(kept);
  }
  box.value = now?.move ?? "";
}

/**
 * @param {"press" | "hold"} how
 * @param {string | number | undefined} [value]
 */
function showWith(how, value) {
  const move = moves.find((one) => one.id === /** @type {HTMLSelectElement} */ (part(`gadgets-${how}`)).value);
  const takes = move?.takes;
  const choice = /** @type {HTMLSelectElement} */ (part(`gadgets-${how}-choice`));
  const number = /** @type {HTMLInputElement} */ (part(`gadgets-${how}-number`));
  const picks = takes === "page" || takes === "scene";
  const counts = takes === "minutes" || takes === "percent";
  part(`gadgets-${how}-with`).hidden = !picks && !counts;
  part(`gadgets-${how}-choice-label`).hidden = !picks;
  choice.hidden = !picks;
  part(`gadgets-${how}-number-label`).hidden = !counts;
  number.hidden = !counts;
  if (picks) {
    const list = takes === "page" ? choices.pages : choices.scenes;
    part(`gadgets-${how}-choice-label`).textContent = list.length === 0 ? (takes === "page" ? "The wall has no pages to pick from right now" : "There are no scenes to pick from: make one on My room") : takesLabels[takes];
    const known = typeof value === "string" && !list.some((one) => one.id === value) ? [{ id: value, name: takes === "page" ? pageWords(value, list) : value }] : [];
    choice.replaceChildren(...[...known, ...list].map((one) => {
      const option = made("option", "", one.name);
      option.value = one.id;
      return option;
    }));
    if (typeof value === "string") choice.value = value;
  }
  if (counts) {
    part(`gadgets-${how}-number-label`).textContent = takesLabels[takes];
    number.value = typeof value === "number" ? String(value) : takes === "minutes" ? "10" : "50";
  }
}

/**
 * @param {Gadget} gadget
 * @param {string} name
 * @param {HTMLElement | null} from
 */
async function openButton(gadget, name, from) {
  editing = { gadget, button: name };
  const set = gadget.buttons[name];
  const usual = gadget.defaults[name];
  const menu = gadget.inMenu[name];
  part("gadgets-token").hidden = true;
  part("gadgets-form").hidden = false;
  part("gadgets-sheet-title").textContent = buttonName(gadget.kind, name);
  part("gadgets-form-status").textContent = "";
  part("gadgets-usual").textContent = `${gadget.changed.includes(name) ? "You've changed this one. Its default" : "Default"}: ${setWords(usual, moves, choices)}.${menu === undefined ? "" : ` While the menu is up on the TV: ${setWords(menu, moves, choices)}.`}`;
  part("gadgets-one-default").hidden = !gadget.changed.includes(name);
  for (const how of /** @type {const} */ (["press", "hold"])) {
    fillMoves(/** @type {HTMLSelectElement} */ (part(`gadgets-${how}`)), how, set?.[how]);
    showWith(how, set?.[how]?.with);
  }
  const sheet = /** @type {HTMLDialogElement} */ (part("gadgets-sheet"));
  if (!sheet.open) sheets?.open(sheet, from);
  await loadChoices();
  if (editing?.gadget.id !== gadget.id || editing.button !== name) return;
  for (const how of /** @type {const} */ (["press", "hold"])) {
    const box = /** @type {HTMLSelectElement} */ (part(`gadgets-${how}`));
    if (box.value === (set?.[how]?.move ?? "")) showWith(how, set?.[how]?.with);
  }
}

/**
 * @param {string[]} [paths]
 */
async function loadChoices(paths = ["/api/wall/pages", "/api/scenes"]) {
  const ask = async (/** @type {string} */ path) => {
    try {
      const response = await fetch(path);
      return response.ok ? await response.json().catch(() => null) : null;
    } catch {
      return null;
    }
  };
  const [pages, scenes] = await Promise.all(["/api/wall/pages", "/api/scenes"].map((path) => (paths.includes(path) ? ask(path) : null)));
  if (pages !== null) choices.pages = pagesFrom(pages);
  if (scenes !== null) choices.scenes = scenesFrom(scenes);
}

/**
 * @param {string} method
 * @param {string} path
 * @param {HTMLElement} status
 * @param {string} failed
 * @param {object} [body]
 * @returns {Promise<unknown>}
 */
async function change(method, path, status, failed, body) {
  try {
    const response = await fetch(path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `${failed}: ${errorText(reply, response.status)}.`;
      return null;
    }
    status.textContent = "";
    return reply ?? {};
  } catch {
    status.textContent = "Couldn't reach the API.";
    return null;
  }
}

/**
 * @param {SubmitEvent} event
 */
async function saveButton(event) {
  event.preventDefault();
  if (editing === null) return;
  const { gadget, button: name } = editing;
  const status = part("gadgets-form-status");
  /** @type {ButtonSet} */
  const set = {};
  for (const how of /** @type {const} */ (["press", "hold"])) {
    const ref = refFrom(/** @type {HTMLSelectElement} */ (part(`gadgets-${how}`)).value, /** @type {HTMLSelectElement} */ (part(`gadgets-${how}-choice`)).value, /** @type {HTMLInputElement} */ (part(`gadgets-${how}-number`)).value, offered(moves, never, how));
    if (typeof ref === "string") {
      status.textContent = ref;
      return;
    }
    if (ref !== null) set[how] = ref;
  }
  const go = /** @type {HTMLButtonElement} */ (part("gadgets-save"));
  go.disabled = true;
  const path = `/api/gadgets/${gadget.id}/buttons/${name}`;
  const done = sameSet(set, gadget.defaults[name]) ? await change("DELETE", path, status, "Couldn't save it") : await change("PUT", path, status, "Couldn't save it", set);
  go.disabled = false;
  if (done === null) return;
  /** @type {HTMLDialogElement} */ (part("gadgets-sheet")).close();
  part("gadgets-status").textContent = `${buttonName(gadget.kind, name)} on ${gadget.name}: ${setWords(set, moves, choices)}.`;
  await loadGadgets();
}

async function oneToDefault() {
  if (editing === null) return;
  const { gadget, button: name } = editing;
  const done = await change("DELETE", `/api/gadgets/${gadget.id}/buttons/${name}`, part("gadgets-form-status"), "Couldn't put it back");
  if (done === null) return;
  /** @type {HTMLDialogElement} */ (part("gadgets-sheet")).close();
  part("gadgets-status").textContent = `${buttonName(gadget.kind, name)} on ${gadget.name} is back to its default: ${setWords(gadget.defaults[name], moves, choices)}.`;
  await loadGadgets();
}

/**
 * @param {Gadget} gadget
 */
async function allToDefault(gadget) {
  const count = gadget.changed.length;
  if (!window.confirm(`Put every button on ${gadget.name} back to its default? ${count === 1 ? "The one you changed is" : `The ${count} you changed are`} forgotten.`)) return;
  const done = await change("DELETE", `/api/gadgets/${gadget.id}/buttons`, part("gadgets-status"), "Couldn't put them back");
  if (done !== null) part("gadgets-status").textContent = `Every button on ${gadget.name} is back to its default.`;
  await loadGadgets();
}

/**
 * @param {Gadget} gadget
 * @param {HTMLElement} from
 */
async function newToken(gadget, from) {
  if (!window.confirm(`Give ${gadget.name} a new token? Its old one stops working at once, so its buttons do nothing until the new one is in.`)) return;
  const status = part("gadgets-status");
  const reply = await change("POST", `/api/gadgets/${gadget.id}/token`, status, "Couldn't do that");
  if (reply === null) return;
  if (!isObject(reply) || typeof reply.token !== "string" || !tokenShape.test(reply.token)) {
    status.textContent = "Couldn't do that: the hub's reply wasn't a token.";
    return;
  }
  editing = null;
  part("gadgets-form").hidden = true;
  part("gadgets-token").hidden = false;
  part("gadgets-sheet-title").textContent = `${gadget.name}'s token`;
  /** @type {HTMLTextAreaElement} */ (part("gadgets-lines")).value = reply.token;
  part("gadgets-copied").textContent = "";
  part("gadgets-where").textContent = tokenNote;
  const sheet = /** @type {HTMLDialogElement} */ (part("gadgets-sheet"));
  if (!sheet.open) sheets?.open(sheet, from);
}

function forgetToken() {
  /** @type {HTMLTextAreaElement} */ (part("gadgets-lines")).value = "";
  part("gadgets-copied").textContent = "";
  part("gadgets-token").hidden = true;
  part("gadgets-form").hidden = false;
  editing = null;
}

async function copyToken() {
  const box = /** @type {HTMLTextAreaElement} */ (part("gadgets-lines"));
  const said = part("gadgets-copied");
  try {
    await navigator.clipboard.writeText(box.value);
    said.textContent = "Copied.";
  } catch {
    box.focus();
    if (typeof box.select === "function") box.select();
    said.textContent = "Couldn't copy by itself: the token is selected, so copy it by hand.";
  }
}

/**
 * @param {Gadget} gadget
 */
async function removeGadget(gadget) {
  if (!window.confirm(`Remove ${gadget.name}? Its token stops working at once and its button changes are forgotten.`)) return;
  const done = await change("DELETE", `/api/gadgets/${gadget.id}`, part("gadgets-status"), "Couldn't remove it");
  if (done !== null) part("gadgets-status").textContent = `Removed ${gadget.name}.`;
  await loadGadgets();
}

/**
 * @param {Asking} asking
 */
async function allow(asking) {
  const go = /** @type {HTMLButtonElement} */ (part("gadgets-allow"));
  go.disabled = true;
  const done = await change("POST", "/api/gadgets/pair/allow", part("gadgets-status"), "Couldn't allow it", { ask: asking.ask, code: asking.code, kind: asking.kind, name: asking.name });
  go.disabled = false;
  if (done !== null) part("gadgets-status").textContent = `Allowed. The terminal says Joined in a moment, and ${asking.name} shows up here.`;
  await loadGadgets();
}

/**
 * @param {Gadget} gadget
 * @param {Map<string, Element[]>} keys
 * @returns {SVGElement | null}
 */
function drawing(gadget, keys) {
  const shapes = drawings[gadget.kind];
  if (shapes === undefined) return null;
  const svg = drawn("svg", { class: "gp-pad", viewBox: "0 0 320 216", role: "group", "aria-label": `${gadget.name}'s buttons` });
  svg.append(drawn("path", { class: "gp-body", d: padBody }));
  for (const shape of shapes) {
    const key = drawn(shape.tag, { ...shape.at, class: gadget.changed.includes(shape.button) ? "gp-key gp-changed" : "gp-key", role: "button", tabindex: 0, "aria-label": `${buttonName(gadget.kind, shape.button)}: ${setWords(gadget.buttons[shape.button], moves, choices)}` });
    const from = /** @type {HTMLElement} */ (/** @type {unknown} */ (key));
    key.addEventListener("click", () => void openButton(gadget, shape.button, from));
    key.addEventListener("keydown", (event) => {
      const pressed = /** @type {KeyboardEvent} */ (event).key;
      if (pressed !== "Enter" && pressed !== " ") return;
      event.preventDefault();
      void openButton(gadget, shape.button, from);
    });
    keys.set(shape.button, [key]);
    svg.append(key);
    if (shape.letter !== undefined) {
      const letter = drawn("text", { class: "gp-letter", x: shape.letter[1], y: shape.letter[2] });
      letter.textContent = shape.letter[0];
      svg.append(letter);
    }
  }
  svg.append(drawn("path", { class: "gp-marks", d: padMarks }));
  return svg;
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @returns {HTMLElement}
 */
function gadgetRow(gadget, now) {
  const row = made("li", "rl-light");
  const head = made("div", "rl-head");
  const words = made("div", "");
  const heard = made("p", "small rl-line", heardLine(gadget, now));
  words.append(made("h3", "rl-name", gadget.name), heard);
  head.append(words);
  row.append(head);
  /** @type {Map<string, Element[]>} */
  const keys = new Map();
  const picture = drawing(gadget, keys);
  if (picture !== null) row.append(picture, made("p", "small", "Press a button on it and it lights up here. Tap one to choose what it does."));
  const rows = (/** @type {string[]} */ buttons) => {
    const list = made("div", "options gp-list");
    for (const name of buttons) {
      const one = made("button", "option");
      one.type = "button";
      one.setAttribute("aria-haspopup", "dialog");
      const note = `${setWords(gadget.buttons[name], moves, choices)}${gadget.changed.includes(name) ? " \u00b7 changed" : ""}`;
      one.append(made("span", "option-name", buttonName(gadget.kind, name)), made("span", "option-note gp-does", note));
      one.addEventListener("click", () => void openButton(gadget, name, one));
      keys.set(name, [...(keys.get(name) ?? []), one]);
      list.append(one);
    }
    return list;
  };
  const listed = listedButtons(gadget);
  if (listed.length > 0) row.append(made("h4", "quiet-label", "What its buttons do"), rows(listed));
  const spare = spareButtons(gadget);
  if (spare.length > 0) {
    const fold = made("details", "fold gp-spare");
    const top = made("summary", "");
    const words = made("span", "fold-words");
    words.append(made("span", "fold-name", spareSays), made("span", "fold-sub", `${spare.length} to give a job to`));
    top.append(words);
    fold.append(top, rows(spare));
    row.append(fold);
    folds.set(gadget.id, /** @type {HTMLDetailsElement} */ (fold));
  }
  const acts = made("div", "rl-looks gp-acts");
  if (gadget.changed.length > 0) acts.append(button("All buttons back to default", `Put every button on ${gadget.name} back to its default`, () => void allToDefault(gadget)));
  const fresh = button("New token", `Give ${gadget.name} a new token`, () => void newToken(gadget, fresh));
  if (!joinsAgain.includes(gadget.kind)) acts.append(fresh);
  acts.append(button("Remove", `Remove ${gadget.name}`, () => void removeGadget(gadget)));
  row.append(acts);
  shown.set(gadget.id, { keys, heard });
  return row;
}

/**
 * @param {GadgetsReply} reply
 * @param {number} now
 */
function showGadgets(reply, now) {
  const guest = reply.guest === true;
  const asking = guest ? null : reply.asking;
  askingNow = asking;
  part("gadgets-guest").hidden = !guest;
  part("gadgets-empty").hidden = guest || reply.gadgets.length > 0;
  part("gadgets-asking").hidden = asking === null;
  if (asking !== null) {
    part("gadgets-asking-name").textContent = `${asking.name}, ${kindNames[asking.kind] ?? "a gadget"}, is asking to join.`;
    part("gadgets-code").textContent = asking.code;
    part("gadgets-asking-how").textContent = asking.allowed ? "Allowed. The terminal on the server says Joined in a moment." : "Check this is the code in the terminal on the server. If it is, tap Allow. If you didn't just run the join command, leave it: it goes by itself in two minutes.";
    part("gadgets-allow").hidden = asking.allowed;
  }
  const key = JSON.stringify([reply.gadgets.map((one) => ({ ...one, heardAt: null })), moves, choices]);
  gadgets = reply.gadgets;
  if (key !== drawnKey) {
    drawnKey = key;
    const open = [...folds].filter(([, fold]) => fold.open).map(([id]) => id);
    const held = focused();
    shown.clear();
    folds.clear();
    part("gadgets-list").replaceChildren(...reply.gadgets.map((gadget) => gadgetRow(gadget, now)));
    for (const id of open) {
      const fold = folds.get(id);
      if (fold !== undefined) fold.open = true;
    }
    if (held !== null) /** @type {HTMLElement | undefined} */ (shown.get(held.id)?.keys.get(held.name)?.[held.at])?.focus();
    for (const held of lit.keys()) {
      const [id, name] = held.split(" ");
      for (const one of shown.get(id)?.keys.get(name) ?? []) one.classList.add("gp-lit");
    }
  } else {
    for (const gadget of reply.gadgets) {
      const parts = shown.get(gadget.id);
      if (parts !== undefined) parts.heard.textContent = heardLine(gadget, now);
    }
  }
  watchAll();
}

/**
 * @param {string} path
 * @returns {Promise<{ reply: unknown } | { said: string }>}
 */
async function read(path) {
  try {
    const response = await fetch(path);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? { reply } : { said: `Couldn't load the gadgets: ${errorText(reply, response.status)}.` };
  } catch {
    return { said: "Couldn't reach the API." };
  }
}

function readSoon() {
  clearTimeout(soon);
  if (!away()) soon = setTimeout(() => (away() ? undefined : void again()), againEveryMs);
}

export async function loadGadgets() {
  const read = await readGadgets();
  readSoon();
  return read;
}

async function readGadgets() {
  const status = part("gadgets-load");
  const [list, table] = await Promise.all([read("/api/gadgets"), read("/api/gadgets/moves")]);
  const failed = "said" in list ? list.said : "said" in table ? table.said : null;
  if (failed !== null) {
    sayLoad(status, failed);
    return false;
  }
  if (!("reply" in list) || !("reply" in table) || !isGadgetsReply(list.reply) || !isMovesReply(table.reply)) {
    sayLoad(status, "Couldn't read the API's reply.");
    return false;
  }
  clearLoad(status);
  moves = table.reply.moves;
  never = table.reply.never;
  const paged = moves.filter((move) => move.takes === "page").map((move) => move.id);
  if (!pagesAsked && list.reply.gadgets.some((gadget) => Object.values(gadget.buttons).some((set) => [set.press, set.hold].some((ref) => ref !== undefined && paged.includes(ref.move))))) {
    pagesAsked = true;
    await loadChoices(["/api/wall/pages"]);
  }
  showGadgets(list.reply, Date.now());
  return true;
}

let wired = false;

/**
 * @param {Sheets} opener
 * @param {() => unknown} readAgain
 */
export function showGadgetsCard(opener, readAgain) {
  part("gadgets-card").hidden = false;
  if (wired) return;
  wired = true;
  sheets = opener;
  again = readAgain;
  part("gadgets-form").addEventListener("submit", (event) => void saveButton(/** @type {SubmitEvent} */ (event)));
  part("gadgets-one-default").addEventListener("click", () => void oneToDefault());
  part("gadgets-copy").addEventListener("click", () => void copyToken());
  part("gadgets-allow").addEventListener("click", () => {
    if (askingNow !== null) void allow(askingNow);
  });
  part("gadgets-sheet").addEventListener("close", forgetToken);
  for (const how of /** @type {const} */ (["press", "hold"])) part(`gadgets-${how}`).addEventListener("change", () => showWith(how));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopGadgets();
    else if (!away()) {
      watchAll();
      readSoon();
    }
  });
}
