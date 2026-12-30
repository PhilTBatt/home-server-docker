// @ts-check
import { within } from "./kept.js";
import { clearLoad, clockAt, sayLoad } from "./load-line.js";
import { loadMenuOrder, showMenuOrder, wireMenuOrder } from "./gadgets-menu.js";
import { emptyBluetooth, readBluetooth, stopBluetooth, wireBluetooth } from "./gadgets-bluetooth.js";
import { addAgain, boardLine, forgetPico, isPicoReply, isPicoSide, isSetUp, lampLines, lastHeard, notHeardSays, notSetUpSays, offSays, onLine, onlyOneFits, optionRows, ownFiles, phoneJoined, phoneKind, picoActs, picoNow, programLine, readingsLine, sendsReadings, showPane, stuckBox, updateBox, wirePico } from "./gadgets-pico.js";
import { capOf, cellName, cellsOf, cellSays, wayOf } from "./gadgets-groups.js";
import { justNowMs, kindLine, plainFor, rowPicture, stateOf } from "./gadgets-row.js";
import { isDial, isFitted, isTag, picoButtonName, picoDrawing } from "./gadgets-shapes.js";
import { damagedWords as boardsDamaged, emptyBoards, leaveOut, readSensors, sensorWhen, wireBoards } from "./room-sensors.js";

export const gadgetsMost = 16;
export const noGadgetsSays = "No gadgets yet.";
export const damagedWords = "The hub's file of your gadgets is damaged, so none show, none of them work and none can be added. It's been left as it is until api/data/gadgets.json is put right or back from a backup, and the hub's restarted.";
export const guestSays = "Hidden while the hub's in guest mode.";
export const neverHeardSays = "Not heard from since the hub last started. Press a button on it.";
export const nothingSays = "Does nothing";
export const goneSays = "Something that's no longer on the list";
export const spareInPlace = 2;
export const spareSays = "Buttons that do nothing yet";
export const liveGapMs = 150;
export const againEveryMs = 5_000;
export const kindsEveryMs = 60_000;
export const namesEveryMs = 300_000;
export const saidForMs = 12_000;
export const changeMostMs = 20_000;
export const tooSlowSays = "The hub took too long to answer. Look at what it says here before you try again.";
export const liveStartMs = 400;
export const litForMs = 1500;
export const litLeastMs = 300;
export const backlogMs = 1000;
export const joinCommand = "bash host/pad.sh join";
export const kindNames = /** @type {Record<string, string>} */ ({ pad: "a game pad" });
export const groupNames = /** @type {Record<string, string>} */ ({ tv: "On the wall", wall: "Pages and tabs", house: "Rooms and music", jarvis: "Jarvis" });
export const stepsBack = ["close", "home"];
export const everyButton = "what-buttons-do";
export const goneFromWall = "not on the wall now";
export const joinsAgain = ["pad"];
export const takesLabels = /** @type {Record<string, string>} */ ({ page: "Which page", scene: "Which scene", playlist: "Which playlist", minutes: "How many minutes (1 to 180)", percent: "What percent (0 to 100)" });
export const turnNames = /** @type {Record<string, string>} */ ({ "lights-dim": "Dim the lights", "music-volume": "Music volume", louder: "Jarvis's volume", quieter: "Jarvis's volume, the other way round" });
export const tapOneSays = "Tap a button to change it.";
export const lightsSays = "Press a button on it and it lights up here.";
export const nothingFittedSays = "Nothing's fitted to it.";
export const noTagsSays = "Tap a tag or the fob on the reader and it shows up here.";
export const goneFromSpotify = "a playlist that's gone (not in your Spotify now)";
export const noNameSays = "a playlist with no name";
export const eachItsOwnSays = "Each controller below has its own buttons. Two of the same name share theirs.";
export const quietSays = "The pad service on the server has gone quiet, so nothing counts as connected. On the server, bash host/pad.sh status says what's wrong.";
export const notToldSays = "The server hasn't said what's plugged in yet. If this stays for more than a minute, the pad service needs putting in again. On the server, in ~/docker: sudo install host/pad.py /usr/local/bin/home-hub-pad, then sudo systemctl restart home-hub-pad@$USER.service.";
export const padsFullSays = "That's as many controllers as the hub keeps. Forget one to give a new one its own buttons.";
export const plainSays = "One that gives no name, or that there's no room for, uses these buttons, and so does a new one to begin with.";
export const notPressedSays = "Nothing pressed on it since the hub last started.";
export const padsMost = 32;
export const playlistsWaitSays = "Asking Spotify for your playlists";
export const noPlaylistsSays = "You have no playlists on Spotify to pick from yet";
export const spotifyOffSays = "Spotify is switched off, so there are no playlists to pick from";
export const playlistsEach = 50;
export const playlistsMost = 500;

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
const playlistShape = /^spotify:playlist:[A-Za-z0-9]{22}$/;
const padIdShape = /^[0-9a-f]{8}$/;
const suits = ["press", "hold", "dial"];

/**
 * @typedef {import("./gadgets-groups.js").Cell} Cell
 * @typedef {{ move: string, choice: string, number: string }} Picked
 * @typedef {{ press: Picked, hold: Picked, turn: string }} Draft
 * @typedef {{ gadget: Gadget, button: string, ways: string[], drafts: Map<string, Draft>, saved: Map<string, ButtonSet>, busy: boolean }} Editing
 * @typedef {{ move: string, with?: string | number }} Ref
 * @typedef {{ press?: Ref, hold?: Ref, turn?: Ref }} ButtonSet
 * @typedef {"press" | "hold" | "turn"} How
 * @typedef {{ id: string, name: string, connected: number, heardAt: string | null, seen: string[], changed: string[], buttons: Record<string, ButtonSet> }} Pad
 * @typedef {{ pads?: Pad[], told?: boolean | null, plugged?: number, plain?: boolean, padsFull?: boolean, pad?: string, connected?: number }} PadSide
 * @typedef {{ id: string, name: string, kind: string, heardAt: string | null, from: string | null, seen: string[], stuck?: string[], buttons: Record<string, ButtonSet>, changed: string[], defaults: Record<string, ButtonSet>, inMenu: Record<string, ButtonSet>, names: string[] } & PadSide & import("./gadgets-pico.js").PicoSide} Gadget
 * @typedef {{ ask: string, code: string, kind: string, name: string, seconds: number, allowed: boolean }} Asking
 * @typedef {{ gadgets: Gadget[], most: number, asking: Asking | null, guest?: boolean, damaged?: boolean }} GadgetsReply
 * @typedef {{ id: string, name: string, suits: string[], takes?: string, group: string, there: boolean, notFor?: string[] }} Move
 * @typedef {{ moves: Move[], never: string[] }} MovesReply
 * @typedef {{ id: string, name: string }} Choice
 * @typedef {{ pages: Choice[], scenes: Choice[], playlists?: Choice[] | null }} Choices
 * @typedef {{ seq: number, presses: { button: string, action: string, pad?: string }[], heardAt: string | null }} LiveReply
 * @typedef {{ open: (sheet: HTMLDialogElement, from?: HTMLElement | null) => void }} Sheets
 * @typedef {import("./gadgets-shapes.js").Shape} Shape
 * @typedef {import("./gadgets-shapes.js").Drawing} Drawing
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
  return isObject(value) && Object.entries(value).every(([key, ref]) => (key === "press" || key === "hold" || key === "turn") && isRef(ref));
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
 * @returns {value is number}
 */
const isCount = (value) => typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 64;

/**
 * @param {unknown} value
 * @returns {value is Pad}
 */
function isPad(value) {
  if (!isObject(value) || typeof value.id !== "string" || !padIdShape.test(value.id) || !isWords(value.name, 60) || !isCount(value.connected)) return false;
  return (value.heardAt === null || isStamp(value.heardAt)) && isButtonList(value.seen) && isButtonList(value.changed) && isButtons(value.buttons);
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
function isPadSide(value) {
  if (value.pads === undefined) return true;
  if (!Array.isArray(value.pads) || value.pads.length > padsMost || !value.pads.every(isPad) || new Set(value.pads.map((one) => one.id)).size !== value.pads.length) return false;
  return (value.told === null || typeof value.told === "boolean") && isCount(value.plugged) && typeof value.plain === "boolean" && typeof value.padsFull === "boolean";
}

/**
 * @param {unknown} value
 * @returns {value is Gadget}
 */
export function isGadget(value) {
  if (!isObject(value) || typeof value.id !== "string" || !idShape.test(value.id) || !isWords(value.name, 40)) return false;
  if (typeof value.kind !== "string" || !kindShape.test(value.kind) || !(value.heardAt === null || isStamp(value.heardAt))) return false;
  if (!(value.from === null || isWords(value.from, 60)) || !isPicoSide(value) || !isPadSide(value)) return false;
  return isButtonList(value.seen) && (value.stuck === undefined || isButtonList(value.stuck)) && isButtonList(value.changed) && isButtonList(value.names) && isButtons(value.buttons) && isButtons(value.defaults) && isButtons(value.inMenu);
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
  return [reply.guest, reply.damaged].every((one) => one === undefined || one === true);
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
    if (move.notFor !== undefined && !(Array.isArray(move.notFor) && move.notFor.every((kind) => typeof kind === "string" && kindShape.test(kind)))) return false;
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
  return reply.presses.every((one) => isObject(one) && typeof one.button === "string" && buttonShape.test(one.button) && typeof one.action === "string" && (one.pad === undefined || (typeof one.pad === "string" && padIdShape.test(one.pad))));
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
 * @param {Record<string, string>} [labels]
 * @returns {string}
 */
export function buttonName(kind, button, labels) {
  return (kind === "pad" || kind === "clipon" ? padNames[button] : picoButtonName(kind, button, labels)) ?? `Button ${button}`;
}

/**
 * @param {Gadget} gadget
 * @param {string} button
 * @returns {string}
 */
const nameOn = (gadget, button) => buttonName(gadget.kind, button, gadget.labels);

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
/** @type {Drawing} */
const padDrawing = { viewBox: "0 0 320 216", body: padBody, marks: padMarks, shapes: padShapes, still: [], full: false };
/** @type {Drawing} */
export const clipDrawing = { ...padDrawing, shapes: padShapes.filter((shape) => !/^r?stick-/.test(shape.button)) };

/**
 * @param {Gadget} gadget
 * @param {boolean} [off]
 * @returns {Drawing | null}
 */
function drawingOf(gadget, off = false) {
  if (gadget.kind === "pad") return padDrawing;
  if (gadget.kind === "clipon" && (gadget.parts === undefined || gadget.parts.includes("wire"))) return clipDrawing;
  if (Object.hasOwn(ownFiles, gadget.kind)) return null;
  return gadget.parts === undefined && !off ? null : picoDrawing(gadget, partName);
}

const partName = (/** @type {string} */ id) => picoRead?.reply?.parts.find((one) => one.id === id)?.name ?? id;

/**
 * @param {Move[]} moves
 * @param {string[]} never
 * @param {"press" | "hold" | "dial"} how
 * @param {string} [kind]
 * @param {string} [button]
 * @returns {Move[]}
 */
export function offered(moves, never, how, kind = "", button = "") {
  const refused = new RegExp(`(^|-)(${never.length === 0 ? "\\b\\B" : never.join("|")})(-|$)`);
  return moves.filter((move) => move.suits.includes(how) && !refused.test(move.id) && move.notFor?.includes(kind) !== true && !(isTag(button) && move.notFor?.includes("tag") === true) && (move.takes === undefined || move.takes in takesLabels));
}

/**
 * @param {Move[]} list
 * @returns {[string, Move[]][]}
 */
export function underHeadings(list) {
  const headingOf = (/** @type {Move} */ move) => (stepsBack.includes(move.id) ? groupNames.tv : (groupNames[move.group] ?? move.group));
  const headings = [...new Set([...Object.values(groupNames), ...list.map(headingOf)])];
  return headings.map((heading) => /** @type {[string, Move[]]} */ ([heading, list.filter((move) => headingOf(move) === heading)])).filter(([, under]) => under.length > 0);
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
  if (move.takes === "playlist") return choices.playlists == null ? move.name : `${move.name}: ${playlistWords(String(ref.with), choices.playlists)}`;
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
  if (set?.turn !== undefined) return [`Turn: ${turnWords(set.turn, moves)}`, ...(press === null ? [] : [`Press: ${press}`]), ...(hold === null ? [] : [`Hold: ${hold}`])].join(" \u00b7 ");
  if (press === null && hold === null) return nothingSays;
  if (press === hold || hold === null) return /** @type {string} */ (press);
  return press === null ? `Hold: ${hold}` : `Press: ${press} \u00b7 Hold: ${hold}`;
}

/**
 * @param {Ref} ref
 * @param {Move[]} moves
 * @returns {string}
 */
export function turnWords(ref, moves) {
  const move = moves.find((one) => one.id === ref.move);
  return move === undefined ? goneSays : (turnNames[move.id] ?? move.name);
}

/**
 * @param {string} uri
 * @param {Choice[]} playlists
 * @returns {string}
 */
function playlistWords(uri, playlists) {
  return playlists.find((one) => one.id === uri)?.name ?? (playlists.length >= playlistsMost ? "a playlist" : goneFromSpotify);
}

/**
 * @param {ButtonSet | undefined} one
 * @param {ButtonSet | undefined} other
 * @returns {boolean}
 */
export function sameSet(one, other) {
  const flat = (/** @type {ButtonSet | undefined} */ set) => JSON.stringify([set?.press?.move ?? null, set?.press?.with ?? null, set?.hold?.move ?? null, set?.hold?.with ?? null, set?.turn?.move ?? null]);
  return flat(one) === flat(other);
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
function knownButtons(gadget) {
  const used = [...gadget.changed, ...gadget.seen];
  return [...gadget.names, ...Object.keys(gadget.buttons), ...used].filter((button, at, all) => all.indexOf(button) === at && !isTag(button) && (isFitted(gadget, button) || used.includes(button)));
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
export function listedButtons(gadget) {
  const drawn = new Set((drawingOf(gadget)?.shapes ?? []).map((shape) => shape.button));
  const does = (/** @type {string} */ button) => [gadget.buttons[button]?.press, gadget.buttons[button]?.hold, gadget.buttons[button]?.turn].some((ref) => ref !== undefined);
  return knownButtons(gadget).filter((button) => !drawn.has(button) || does(button) || gadget.changed.includes(button));
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
export function spareButtons(gadget) {
  const listed = listedButtons(gadget);
  return knownButtons(gadget).filter((button) => gadget.names.includes(button) && !listed.includes(button));
}

/**
 * @param {Gadget} gadget
 * @returns {string[]}
 */
export function tagsOf(gadget) {
  return [...gadget.changed, ...gadget.seen].filter((button, at, all) => isTag(button) && all.indexOf(button) === at);
}

/**
 * @param {Gadget} gadget
 * @returns {Gadget[]}
 */
export function controllersOf(gadget) {
  const { pads = [], ...rest } = gadget;
  return pads.map((one) => ({ ...rest, ...one, id: gadget.id, pad: one.id, from: null }));
}

/**
 * @param {Gadget} gadget
 * @returns {Gadget[]}
 */
const cardsOf = (gadget) => [gadget, ...controllersOf(gadget)];

/**
 * @param {Gadget} gadget
 * @returns {string}
 */
const cardId = (gadget) => (gadget.pad === undefined ? gadget.id : `${gadget.id}.${gadget.pad}`);

/**
 * @param {Gadget} gadget
 * @param {string} [name]
 * @returns {string}
 */
const buttonsAt = (gadget, name) => `/api/gadgets/${gadget.id}/buttons${name === undefined ? "" : `/${name}`}${gadget.pad === undefined ? "" : `?pad=${gadget.pad}`}`;

/**
 * @param {Gadget} gadget
 * @returns {string}
 */
function pluggedLine(gadget) {
  if (gadget.told === true) return gadget.plugged === 0 ? "No controller is connected now." : `${gadget.plugged} ${gadget.plugged === 1 ? "controller" : "controllers"} connected now.`;
  return gadget.told === false ? quietSays : notToldSays;
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @param {boolean} [off]
 * @returns {string}
 */
export function heardLine(gadget, now, off = false) {
  if (gadget.pads !== undefined && gadget.pads.length > 0) return pluggedLine(gadget);
  if (typeof gadget.told === "boolean") {
    const many = gadget.connected ?? gadget.plugged ?? 0;
    const plugged = many === 0 ? "Not connected." : many === 1 ? "Connected." : `Connected, ${many} of them.`;
    return `${plugged} ${gadget.heardAt === null ? notPressedSays : `${heardWords({ ...gadget, from: null }, now, false)}.`}`;
  }
  return heardWords(gadget, now, off);
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @param {boolean} off
 * @returns {string}
 */
function heardWords(gadget, now, off) {
  if (off) return offSays;
  const heardAt = lastHeard(gadget);
  if (heardAt === null) return gadget.parts === undefined ? neverHeardSays : isSetUp(gadget) ? notHeardSays : notSetUpSays;
  if (gadget.parts !== undefined) return onLine(heardAt, now);
  const named = gadget.from === null ? "" : `, as ${gadget.from}`;
  return now - Date.parse(heardAt) < justNowMs ? `Heard just now${named}` : `Last heard ${sensorWhen(heardAt, now)}${named}`;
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
  if (move.takes === "playlist") return playlistShape.test(choice) ? { move: move.id, with: choice } : "Pick which playlist.";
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

/**
 * @param {unknown} reply
 * @returns {{ playlists: Choice[], more: boolean } | null}
 */
export function playlistsFrom(reply) {
  if (!isObject(reply) || !Array.isArray(reply.playlists)) return null;
  const playlists = reply.playlists.flatMap((one) => (isObject(one) && typeof one.uri === "string" && playlistShape.test(one.uri) && typeof one.name === "string" ? [{ id: one.uri, name: isWords(one.name, 200) ? one.name : noNameSays }] : []));
  return { playlists, more: reply.more === true };
}

export const tokenNote = "The token is shown this once: the hub keeps only a fingerprint of it. Put it where this gadget keeps its token.";
export const fileTokenNote = "The token is shown this once: the hub keeps only a fingerprint of it. Set it up again is easier: it makes a new token and the file that holds it.";
export const picoTokenNote = "The token is shown this once: the hub keeps only a fingerprint of it. On the Pico it's the TOKEN line in secrets.py. Set it up again is easier: it makes a new token and the file that puts it on.";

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
const choices = { pages: [], scenes: [], playlists: null };
let playlistsSay = "";
let playlistsAt = Number.NEGATIVE_INFINITY;
/** @type {{ at: number, off: boolean, reply: import("./gadgets-pico.js").PicoReply | null } | null} */
let picoRead = null;
/** @type {Map<string, { text: string, since: number }>} */
const said = new Map();
let boardsOn = false;
/** @type {GadgetsReply | null} */
let lastReply = null;
let boardsAt = Number.NEGATIVE_INFINITY;
/** @type {Gadget[]} */
let gadgets = [];
let drawnKey = "";
const namesAskedAt = { page: Number.NEGATIVE_INFINITY, scene: Number.NEGATIVE_INFINITY, playlist: Number.NEGATIVE_INFINITY };
/** @type {Asking | null} */
let askingNow = null;
/** @type {() => unknown} */
let again = () => undefined;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let soon;
/** @type {Editing | null} */
let editing = null;
/** @type {Map<string, { seq: number | null, timer: ReturnType<typeof setTimeout> | null, stop: AbortController | null }>} */
const watching = new Map();
/**
 * @typedef {{ keys: Map<string, Element[]>, heard: HTMLElement }} Inside
 * @typedef {{ row: HTMLElement, top: HTMLButtonElement, state: HTMLElement, detail: HTMLElement, more: HTMLElement | null, dots: HTMLButtonElement | null }} Outside
 */
/** @type {Map<string, Inside & Outside>} */
const shown = new Map();
/** @type {string | null} */
let openAt = null;
/** @type {string | null} */
let moreAt = null;
/** @type {Set<string> | null} */
let met = null;
/** @type {Map<string, { off: ReturnType<typeof setTimeout>, since: number }>} */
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
  const was = lit.get(key);
  if (was !== undefined) clearTimeout(was.off);
  lit.delete(key);
  if (on) lit.set(key, { since: Date.now(), off: setTimeout(() => light(id, name, false), litForMs) });
  const keys = shown.get(id)?.keys;
  const stays = (/** @type {Element} */ one) => [...(keys ?? [])].some(([other, all]) => lit.has(`${id} ${other}`) && all.includes(one));
  for (const one of keys?.get(name) ?? []) one.classList.toggle("gp-lit", stays(one));
}

/**
 * @param {string} id
 * @param {string} name
 */
function letGo(id, name) {
  const was = lit.get(`${id} ${name}`);
  if (was === undefined || isTag(name) || isDial(name)) return;
  const left = litLeastMs - (Date.now() - was.since);
  if (left <= 0) {
    light(id, name, false);
    return;
  }
  clearTimeout(was.off);
  was.off = setTimeout(() => light(id, name, false), left);
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 */
function sayHeard(gadget, now) {
  for (const card of cardsOf(gadget)) {
    const parts = shown.get(cardId(card));
    if (parts === undefined) continue;
    parts.heard.textContent = heardLine(card, now, isOff(card));
    sayState(parts, stateOf(card, now, isOff(card)));
  }
}

/**
 * @param {Outside} parts
 * @param {import("./gadgets-row.js").State} state
 */
function sayState(parts, state) {
  parts.row.classList.toggle("is-on", state.on);
  parts.state.classList.toggle("is-look", state.look);
  if (parts.state.textContent !== state.words) parts.state.textContent = state.words;
}

const isWide = () => typeof matchMedia === "function" && matchMedia("(min-width: 1000px)").matches;

function arrange() {
  if (openAt !== null && !shown.has(openAt)) openAt = null;
  const wide = isWide();
  if (wide && openAt === null) openAt = ([...shown].find(([, parts]) => parts.dots !== null) ?? [...shown][0])?.[0] ?? null;
  for (const [id, parts] of shown) {
    const open = id === openAt;
    const home = open && wide ? part("gadgets-side") : parts.row;
    if (parts.detail.parentElement !== home) home.append(parts.detail);
    parts.detail.hidden = !open;
    parts.row.classList.toggle("is-open", open);
    parts.top.setAttribute("aria-expanded", String(open));
    if (parts.more === null || parts.dots === null) continue;
    parts.more.hidden = id !== moreAt;
    parts.dots.setAttribute("aria-expanded", String(id === moreAt));
  }
}

/**
 * @param {string} id
 */
function tapRow(id) {
  if (openAt === id && isWide()) return;
  closeButton();
  openAt = openAt === id ? null : id;
  moreAt = null;
  arrange();
  if (openAt === id) shown.get(id)?.row.scrollIntoView({ block: "nearest" });
}

/**
 * @param {string} id
 */
function tapDots(id) {
  moreAt = moreAt === id ? null : id;
  arrange();
  if (moreAt === id) shown.get(id)?.more?.scrollIntoView({ block: "nearest" });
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
    for (const one of gadget.pads ?? []) if (!old && reply.presses.some((press) => press.pad === one.id)) one.heardAt = reply.heardAt;
    sayHeard(gadget, Date.now());
  }
  let fresh = false;
  for (const press of reply.presses) {
    const card = press.pad === undefined ? id : `${id}.${press.pad}`;
    if (shown.get(card)?.keys.has(press.button) !== true) fresh = true;
    if (old) continue;
    if (press.action === "up") letGo(card, press.button);
    else light(card, press.button, true);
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
  closeButton();
  stopWatching();
}

function stopWatching() {
  clearTimeout(soon);
  stopBluetooth();
  for (const id of [...watching.keys()]) stopOne(id);
}

export const gadgetsWatched = () => [...watching.keys()];

const suitOf = (/** @type {How} */ how) => (how === "turn" ? "dial" : how);

/**
 * @param {HTMLSelectElement} box
 * @param {How} how
 * @param {Ref | undefined} now
 */
function fillMoves(box, how, now) {
  const none = made("option", "", how === "hold" ? "Nothing more" : nothingSays);
  none.value = "";
  const list = offered(moves, never, suitOf(how), editing?.gadget.kind, editing?.button);
  const words = (/** @type {Move} */ move) => (how === "turn" ? turnWords({ move: move.id }, moves) : move.name);
  box.replaceChildren(none, ...underHeadings(list).map(([heading, under]) => {
    const set = document.createElement("optgroup");
    set.label = heading;
    set.append(...under.map((move) => {
      const option = made("option", "", move.there ? words(move) : `${words(move)} (isn't here yet)`);
      option.value = move.id;
      return option;
    }));
    return set;
  }));
  if (now !== undefined && !list.some((move) => move.id === now.move)) {
    const kept = made("option", "", how === "turn" ? turnWords(now, moves) : refWords(now, moves, choices));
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
  const picks = takes === "page" || takes === "scene" || takes === "playlist";
  const counts = takes === "minutes" || takes === "percent";
  part(`gadgets-${how}-with`).hidden = !picks && !counts;
  part(`gadgets-${how}-choice-label`).hidden = !picks;
  choice.hidden = !picks;
  part(`gadgets-${how}-number-label`).hidden = !counts;
  number.hidden = !counts;
  if (picks) {
    const list = takes === "page" ? choices.pages : takes === "scene" ? choices.scenes : (choices.playlists ?? []);
    const none = takes === "page" ? "The wall has no pages to pick from right now" : takes === "scene" ? "There are no scenes to pick from: make one on House" : playlistsSay || playlistsWaitSays;
    part(`gadgets-${how}-choice-label`).textContent = list.length === 0 ? none : takesLabels[takes];
    const known = typeof value === "string" && !list.some((one) => one.id === value) ? [{ id: value, name: takes === "page" ? pageWords(value, list) : takes === "scene" ? value : choices.playlists === null ? "the playlist it has now" : playlistWords(value, list) }] : [];
    choice.replaceChildren(...[...known, ...list].map((one) => {
      const option = made("option", "", one.name);
      option.value = one.id;
      return option;
    }));
    if (typeof value === "string") choice.value = value;
  }
  if (how === "hold") part("gadgets-hold-note").hidden = move === undefined;
  if (takes === "playlist" && Date.now() - playlistsAt >= kindsEveryMs) void askPlaylists();
  if (counts) {
    part(`gadgets-${how}-number-label`).textContent = takesLabels[takes];
    number.value = typeof value === "number" ? String(value) : takes === "minutes" ? "10" : "50";
  }
}

/**
 * @param {Gadget} gadget
 * @param {string} name
 * @returns {Element | undefined}
 */
const cellOf = (gadget, name) => shown.get(cardId(gadget))?.keys.get(name)?.find((one) => one.classList.contains("gg-cell"));

/**
 * @param {boolean} on
 */
function mark(on) {
  if (editing === null) return;
  for (const one of shown.get(cardId(editing.gadget))?.keys.get(editing.button) ?? []) one.classList.toggle("gg-picked", on);
  cellOf(editing.gadget, editing.button)?.setAttribute("aria-expanded", String(on));
}

/**
 * @param {boolean} [back]
 */
function closeButton(back = false) {
  if (editing === null) return;
  mark(false);
  const cell = /** @type {HTMLElement | undefined} */ (cellOf(editing.gadget, editing.button));
  editing = null;
  const form = part("gadgets-form");
  form.hidden = true;
  part("gadgets-card").append(form);
  if (back) cell?.focus({ preventScroll: true });
  if (lastReply !== null) showGadgets(lastReply, Date.now());
}

const savedSet = (/** @type {Editing} */ mine, /** @type {string} */ name) => mine.saved.get(name) ?? mine.gadget.buttons[name] ?? {};
const usualSet = (/** @type {Editing} */ mine, /** @type {string} */ name) => mine.gadget.defaults[name];
const field = (/** @type {string} */ id) => /** @type {HTMLSelectElement | HTMLInputElement} */ (part(id));

/** @returns {Draft} */
function picked() {
  const of = (/** @type {"press" | "hold"} */ how) => ({ move: field(`gadgets-${how}`).value, choice: field(`gadgets-${how}-choice`).value, number: field(`gadgets-${how}-number`).value });
  return { press: of("press"), hold: of("hold"), turn: field("gadgets-turn").value };
}

/**
 * @param {Draft} draft
 * @param {ButtonSet} set
 * @returns {boolean}
 */
function differs(draft, set) {
  if (draft.turn !== (set.turn?.move ?? "")) return true;
  return /** @type {const} */ (["press", "hold"]).some((how) => {
    const [now, was] = [draft[how], set[how]];
    if (now.move !== (was?.move ?? "")) return true;
    return typeof was?.with === "string" ? now.choice !== was.with : typeof was?.with === "number" && now.number.trim() !== String(was.with);
  });
}

/**
 * @param {Editing} mine
 */
function keepDraft(mine) {
  const now = picked();
  if (differs(now, savedSet(mine, mine.button))) mine.drafts.set(mine.button, now);
  else mine.drafts.delete(mine.button);
}

function sayDrafts() {
  if (editing === null) return;
  keepDraft(editing);
  for (const one of part("gadgets-ways").children) {
    const way = /** @type {HTMLElement} */ (one).dataset.way ?? "";
    const waits = editing.drafts.has(way);
    one.classList.toggle("gg-unsaved", waits);
    one.setAttribute("aria-label", `${nameOn(editing.gadget, way)}${waits ? ", not saved yet" : ""}`);
  }
}

/**
 * @param {Editing} mine
 */
function fillForm(mine) {
  const { gadget, button: name } = mine;
  const set = savedSet(mine, name);
  const usual = usualSet(mine, name);
  const draft = mine.drafts.get(name);
  const menu = gadget.inMenu[name];
  const changed = mine.saved.has(name) ? !sameSet(set, usual) : gadget.changed.includes(name);
  part("gadgets-form-title").textContent = nameOn(gadget, name);
  part("gadgets-turn-row").hidden = !isDial(name) && set.turn === undefined;
  part("gadgets-hold-row").hidden = isTag(name);
  part("gadgets-press-label").textContent = isTag(name) ? "Tapped" : "Pressed";
  fillMoves(/** @type {HTMLSelectElement} */ (part("gadgets-turn")), "turn", set.turn);
  if (draft !== undefined) field("gadgets-turn").value = draft.turn;
  part("gadgets-form-status").textContent = "";
  part("gadgets-usual").textContent = `${changed ? "You've changed this one. Its default" : "Default"}: ${setWords(usual, moves, choices)}.${menu === undefined ? "" : ` While the menu is up on the TV: ${setWords(menu, moves, choices)}.`}`;
  part("gadgets-one-default").hidden = !changed;
  for (const how of /** @type {const} */ (["press", "hold"])) {
    fillMoves(/** @type {HTMLSelectElement} */ (part(`gadgets-${how}`)), how, set[how]);
    if (draft === undefined) showWith(how, set[how]?.with);
    else {
      field(`gadgets-${how}`).value = draft[how].move;
      showWith(how, draft[how].choice === "" ? undefined : draft[how].choice);
      if (draft[how].number !== "") field(`gadgets-${how}-number`).value = draft[how].number;
    }
  }
  fillWays(mine);
  sayDrafts();
}

/**
 * @param {Editing} mine
 * @param {string} name
 */
function switchWay(mine, name) {
  keepDraft(mine);
  mark(false);
  mine.button = name;
  fillForm(mine);
  placeForm(mine.gadget, name);
}

const sayBusy = (/** @type {boolean} */ busy) => {
  for (const one of [part("gadgets-save"), part("gadgets-one-default")]) /** @type {HTMLButtonElement} */ (one).disabled = busy;
};

/**
 * @param {Gadget} gadget
 * @param {string} name
 */
async function openButton(gadget, name) {
  if (editing !== null && cardId(editing.gadget) === cardId(gadget) && editing.ways.includes(name)) {
    if (editing.button === name) closeButton(true);
    else switchWay(editing, name);
    return;
  }
  closeButton();
  gadget = gadgets.flatMap(cardsOf).find((one) => cardId(one) === cardId(gadget)) ?? gadget;
  const ways = cellsOf([...listedButtons(gadget), ...spareButtons(gadget)]).find((cell) => cell.buttons.includes(name))?.buttons ?? [name];
  /** @type {Editing} */
  const mine = { gadget, button: name, ways, drafts: new Map(), saved: new Map(), busy: false };
  editing = mine;
  if (choices.playlists === null) {
    playlistsSay = "";
    playlistsAt = Number.NEGATIVE_INFINITY;
  }
  sayBusy(false);
  fillForm(mine);
  placeForm(gadget, name);
  await loadChoices();
  if (editing === mine) listCame(["page", "scene"]);
}

/**
 * @param {Gadget} gadget
 * @param {string} name
 */
function placeForm(gadget, name) {
  const form = part("gadgets-form");
  const cell = cellOf(gadget, name);
  const fold = cell?.closest("details") ?? null;
  if (fold !== null) fold.open = true;
  if (cell === undefined) shown.get(cardId(gadget))?.detail.append(form);
  else cell.after(form);
  form.hidden = false;
  openAt = cardId(gadget);
  arrange();
  mark(true);
  part(part("gadgets-turn-row").hidden ? "gadgets-press" : "gadgets-turn").focus({ preventScroll: true });
  form.scrollIntoView({ block: "nearest" });
}

/**
 * @param {string[]} takes
 */
function listCame(takes) {
  if (editing === null) return;
  const set = savedSet(editing, editing.button);
  for (const how of /** @type {const} */ (["press", "hold"])) {
    const move = moves.find((one) => one.id === /** @type {HTMLSelectElement} */ (part(`gadgets-${how}`)).value);
    if (move?.takes === undefined || !takes.includes(move.takes)) continue;
    const held = /** @type {HTMLSelectElement} */ (part(`gadgets-${how}-choice`)).value;
    showWith(how, held !== "" ? held : set[how]?.move === move.id ? set[how]?.with : undefined);
  }
  sayDrafts();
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

async function loadPlaylists() {
  /** @type {Choice[]} */
  const found = [];
  playlistsAt = Date.now();
  try {
    for (let offset = 0; offset < playlistsMost; offset += playlistsEach) {
      const response = await fetch(`/api/spotify/playlists?limit=${playlistsEach}&offset=${offset}`);
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (response.status === 404) return void (playlistsSay = spotifyOffSays);
      if (!response.ok) return void (playlistsSay = errorText(reply, response.status));
      const read = playlistsFrom(reply);
      if (read === null) return void (playlistsSay = "Couldn't read the API's reply");
      found.push(...read.playlists.filter((one) => !found.some((kept) => kept.id === one.id)));
      if (!read.more) break;
    }
    choices.playlists = found;
    playlistsSay = found.length === 0 ? noPlaylistsSays : "";
  } catch {
    playlistsSay = "Couldn't reach the API";
  }
}

async function askPlaylists() {
  const mine = editing;
  await loadPlaylists();
  if (mine !== null && editing === mine) listCame(["playlist"]);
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
  const signal = within(changeMostMs);
  try {
    const response = await fetch(path, { method, ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `${failed}: ${errorText(reply, response.status)}.`;
      return null;
    }
    status.textContent = "";
    return reply ?? {};
  } catch {
    status.textContent = signal.aborted ? tooSlowSays : "Couldn't reach the API.";
    return null;
  }
}

/**
 * @param {Parameters<typeof change>} asked
 */
async function act(...asked) {
  const mine = editing;
  const done = await change(...asked);
  if (done !== null && mine !== null && editing === mine) closeButton();
  return done;
}

/**
 * @param {Editing} mine
 * @param {string} name
 * @param {Draft} draft
 * @returns {ButtonSet | string}
 */
function setFrom(mine, name, draft) {
  /** @type {ButtonSet} */
  const set = {};
  for (const how of /** @type {const} */ (["press", "hold"])) {
    const ref = refFrom(draft[how].move, draft[how].choice, draft[how].number, offered(moves, never, how, mine.gadget.kind, name));
    if (typeof ref === "string") return ref;
    if (ref !== null) set[how] = ref;
  }
  const turn = refFrom(draft.turn, "", "", offered(moves, never, "dial", mine.gadget.kind).map((move) => ({ ...move, takes: undefined })));
  if (typeof turn === "string") return turn;
  return turn === null ? set : { ...set, turn };
}

/**
 * @param {Editing} mine
 * @param {{ name: string, set: ButtonSet, draft?: Draft }[]} list
 * @param {string} failed
 * @returns {Promise<{ done: string[], late: string[] }>}
 */
async function sendButtons(mine, list, failed) {
  const { gadget } = mine;
  mine.busy = true;
  sayBusy(true);
  /** @type {string[]} */
  const done = [];
  /** @type {{ name: string, text: string }[]} */
  const refused = [];
  for (const { name, set, draft } of list) {
    const line = made("p", "");
    const usual = sameSet(set, usualSet(mine, name));
    const reply = await change(usual ? "DELETE" : "PUT", buttonsAt(gadget, name), line, failed, usual ? undefined : set);
    if (reply === null) {
      refused.push({ name, text: line.textContent ?? "" });
      continue;
    }
    done.push(name);
    if (editing === mine) keepDraft(mine);
    const kept = mine.drafts.get(name);
    mine.saved.set(name, set);
    if (draft === undefined || kept === undefined || JSON.stringify(kept) === JSON.stringify(draft)) mine.drafts.delete(name);
  }
  mine.busy = false;
  if (editing === null || editing === mine) sayBusy(false);
  if (editing !== mine) return { done, late: refused.map(({ name, text }) => `${nameOn(gadget, name)} on ${gadget.name}: ${text}`) };
  if (refused.length === 0 && mine.drafts.size === 0) {
    closeButton(true);
    return { done, late: [] };
  }
  if (!mine.drafts.has(mine.button)) fillForm(mine);
  sayDrafts();
  part("gadgets-form-status").textContent = list.length === 1 ? (refused[0]?.text ?? "") : [...(done.length > 0 ? [`Saved: ${done.map((name) => nameOn(gadget, name)).join(", ")}.`] : []), ...refused.map(({ name, text }) => `${nameOn(gadget, name)}: ${text}`)].join(" ");
  return { done, late: [] };
}

/**
 * @param {{ done: string[], late: string[] }} got
 * @param {(name: string) => string} words
 */
async function sayDone({ done, late }, words) {
  const text = [...done.map(words), ...late].join(" ");
  if (text !== "") part("gadgets-status").textContent = text;
  if (done.length > 0) await loadGadgets();
}

/**
 * @param {SubmitEvent} event
 */
async function saveButton(event) {
  event.preventDefault();
  if (editing === null || editing.busy) return;
  const mine = editing;
  keepDraft(mine);
  const waiting = mine.ways.filter((name) => mine.drafts.has(name));
  /** @type {{ name: string, set: ButtonSet, draft: Draft }[]} */
  const list = [];
  for (const name of waiting.length > 0 ? waiting : [mine.button]) {
    const draft = mine.drafts.get(name) ?? picked();
    const set = setFrom(mine, name, draft);
    if (typeof set === "string") {
      if (name !== mine.button) switchWay(mine, name);
      part("gadgets-form-status").textContent = set;
      return;
    }
    list.push({ name, set, draft });
  }
  const { gadget } = mine;
  await sayDone(await sendButtons(mine, list, "Couldn't save it"), (name) => `${nameOn(gadget, name)} on ${gadget.name}: ${setWords(list.find((one) => one.name === name)?.set, moves, choices)}.`);
}

async function oneToDefault() {
  if (editing === null || editing.busy) return;
  const mine = editing;
  const { gadget, button: name } = mine;
  await sayDone(await sendButtons(mine, [{ name, set: usualSet(mine, name) ?? {} }], "Couldn't put it back"), () => `${nameOn(gadget, name)} on ${gadget.name} is back to its default: ${setWords(gadget.defaults[name], moves, choices)}.`);
}

/**
 * @param {Gadget} gadget
 */
async function allToDefault(gadget) {
  const count = gadget.changed.length;
  const fresh = (gadget.pads ?? []).length > 0 && gadget.plain !== true;
  if (fresh ? !window.confirm("Start new controllers from the default buttons? The ones already here keep theirs.") : !window.confirm(`Put every button on ${gadget.name} back to its default? ${count === 1 ? "The one you changed is" : `The ${count} you changed are`} forgotten.`)) return;
  const done = await act("DELETE", buttonsAt(gadget), part("gadgets-status"), "Couldn't put them back");
  if (done !== null) part("gadgets-status").textContent = fresh ? "New controllers start from the default buttons now." : `Every button on ${gadget.name} is back to its default.`;
  await loadGadgets();
}

/**
 * @param {Gadget} gadget
 * @param {HTMLElement} from
 */
async function newToken(gadget, from) {
  if (!window.confirm(`Give ${gadget.name} a new token? Its old one stops working at once, so its buttons do nothing until the new one is in.`)) return;
  const status = part("gadgets-status");
  const reply = await act("POST", `/api/gadgets/${gadget.id}/token`, status, "Couldn't do that");
  if (reply === null) return;
  if (!isObject(reply) || typeof reply.token !== "string" || !tokenShape.test(reply.token)) {
    status.textContent = "Couldn't do that: the hub's reply wasn't a token.";
    return;
  }
  closeButton();
  showPane("gadgets-token", `${gadget.name}'s token`);
  /** @type {HTMLTextAreaElement} */ (part("gadgets-lines")).value = reply.token;
  part("gadgets-copied").textContent = "";
  part("gadgets-where").textContent = Object.hasOwn(ownFiles, gadget.kind) ? fileTokenNote : gadget.parts === undefined ? tokenNote : picoTokenNote;
  const sheet = /** @type {HTMLDialogElement} */ (part("gadgets-sheet"));
  if (!sheet.open) sheets?.open(sheet, from);
}

function forgetToken() {
  /** @type {HTMLTextAreaElement} */ (part("gadgets-lines")).value = "";
  part("gadgets-copied").textContent = "";
  forgetPico();
  showPane("", "Add a gadget");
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
  const readings = sendsReadings(picoRead?.reply ?? null, gadget) ? " So are its readings." : "";
  if (!window.confirm(`Remove ${gadget.name}? Its token stops working at once and ${(gadget.pads ?? []).length > 0 ? "every controller's" : "its"} button changes are forgotten.${readings}`)) return;
  const done = await act("DELETE", `/api/gadgets/${gadget.id}`, part("gadgets-status"), "Couldn't remove it");
  if (done !== null) part("gadgets-status").textContent = `Removed ${gadget.name}.`;
  readAllAgain();
  await loadGadgets();
}

/**
 * @param {Gadget} gadget
 */
async function forgetPad(gadget) {
  if (!window.confirm(`Forget ${gadget.name}? Its button changes go, and it starts afresh if it's plugged in again.`)) return;
  const done = await act("DELETE", `/api/gadgets/${gadget.id}/pads/${gadget.pad}`, part("gadgets-status"), "Couldn't forget it");
  if (done !== null) part("gadgets-status").textContent = `Forgot ${gadget.name}.`;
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
 * @param {[string, number, number]} letter
 * @param {string} className
 * @returns {SVGElement}
 */
function lettered(letter, className) {
  const text = drawn("text", { class: className, x: letter[1], y: letter[2] });
  text.textContent = letter[0];
  return text;
}

export const nearTapPx = 22;

/**
 * @param {{ left: number, right: number, top: number, bottom: number }[]} boxes
 * @param {number} x
 * @param {number} y
 * @returns {number}
 */
export function nearestTo(boxes, x, y) {
  const away = boxes.map((box) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)));
  const least = Math.min(...away);
  return least <= nearTapPx ? away.indexOf(least) : -1;
}

/**
 * @param {Gadget} gadget
 * @param {Drawing} plan
 * @param {Map<string, Element[]>} keys
 * @returns {SVGElement}
 */
function drawing(gadget, plan, keys) {
  const taps = plan.shapes.length > 0;
  const svg = drawn("svg", { class: "gp-pad", viewBox: plan.viewBox, role: taps ? "group" : "img", "aria-label": taps ? `${gadget.name}'s buttons` : `A drawing of ${gadget.name}${(gadget.parts ?? []).length === 0 ? "" : `, with ${gadget.parts?.map(partName).join(", ")} fitted`}` });
  svg.append(drawn("path", { class: "gp-body", d: plan.body }));
  for (const still of plan.still) {
    const one = drawn(still.tag, { ...still.at, class: `gp-${still.look}` });
    svg.append(one);
    if (still.letter !== undefined) svg.append(lettered(still.letter, "gp-letter"));
    if (still.tags === true) for (const tag of tagsOf(gadget)) keys.set(tag, [one]);
  }
  for (const shape of plan.shapes) {
    const key = drawn(shape.tag, { ...shape.at, class: gadget.changed.includes(shape.button) ? "gp-key gp-changed" : "gp-key", role: "button", tabindex: 0, "aria-label": `${nameOn(gadget, shape.button)}: ${setWords(gadget.buttons[shape.button], moves, choices)}` });
    key.addEventListener("click", () => void openButton(gadget, shape.button));
    key.addEventListener("keydown", (event) => {
      const pressed = /** @type {KeyboardEvent} */ (event).key;
      if (pressed !== "Enter" && pressed !== " ") return;
      event.preventDefault();
      void openButton(gadget, shape.button);
    });
    keys.set(shape.button, [key]);
    svg.append(key);
    if (shape.letter !== undefined) svg.append(lettered(shape.letter, shape.big === true ? "gp-letter gp-big" : "gp-letter"));
  }
  svg.append(drawn("path", { class: "gp-marks", d: plan.marks }));
  svg.addEventListener("click", (event) => {
    const { clientX, clientY, target } = /** @type {MouseEvent} */ (event);
    if (!taps || (target instanceof Element && target.closest(".gp-key") !== null)) return;
    const near = plan.shapes[nearestTo(plan.shapes.map((shape) => /** @type {Element[]} */ (keys.get(shape.button))[0].getBoundingClientRect()), clientX, clientY)];
    if (near !== undefined) void openButton(gadget, near.button);
  });
  return svg;
}

/**
 * @param {string} name
 * @param {string} sub
 * @param {HTMLElement} inside
 * @returns {HTMLDetailsElement}
 */
function folded(name, sub, inside) {
  const fold = made("details", "gg-spare");
  const top = made("summary", "");
  top.append(made("span", "gg-spare-name", name), made("span", "gg-spare-sub", sub), icon(chevron, "gg-chev"));
  fold.append(top, inside);
  return fold;
}

const chevron = "m6 9 6 6 6-6";
const dots = "M5 12h.01M12 12h.01M19 12h.01";

/**
 * @param {string} path
 * @param {string} look
 * @returns {SVGElement}
 */
function icon(path, look) {
  const svg = drawn("svg", { class: look, viewBox: "0 0 24 24", "aria-hidden": "true" });
  svg.append(drawn("path", { d: path }));
  return svg;
}

/**
 * @param {Gadget} gadget
 * @returns {HTMLElement[]}
 */
function readsLines(gadget) {
  const reply = picoRead?.reply ?? null;
  return [...(sendsReadings(reply, gadget) ? [readingsLine(reply?.sensors ?? boardsOn)] : []), ...lampLines(reply, gadget)];
}

/**
 * @param {Gadget} gadget
 * @returns {string}
 */
export function helpLine(gadget) {
  if (gadget.kind !== "pad" || gadget.pad !== undefined) return "";
  const pads = gadget.pads ?? [];
  const here = pads.filter((one) => one.connected > 0);
  const cards = [...(pads.length === 0 || gadget.plain === true ? [gadget] : []), ...(here.length > 0 ? here : pads)];
  const found = Object.keys(cards[0].buttons).find((button) => cards.every((card) => card.buttons[button]?.press?.move === everyButton));
  if (found === undefined) return "";
  const name = nameOn(gadget, found);
  return `Press ${name.length === 1 ? name : `the ${name}`} on the pad and the wall shows what every button does.`;
}

/**
 * @param {Gadget} gadget
 * @returns {HTMLElement[]}
 */
function padsNotes(gadget) {
  const help = helpLine(gadget);
  const own = gadget.pads === undefined || gadget.pads.length === 0 ? [] : [eachItsOwnSays, ...(gadget.padsFull === true ? [padsFullSays] : []), ...(gadget.plain === true ? [plainSays] : [])];
  return [...(help === "" ? [] : [help]), ...own].map((text) => made("p", "small", text));
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @param {Drawing | null} plan
 * @param {Inside & { detail: HTMLElement, more?: HTMLElement | null, dots?: HTMLButtonElement | null }} inside
 * @returns {HTMLElement}
 */
function rowOf(gadget, now, plan, { keys, heard, detail, more = null, dots = null }) {
  const id = cardId(gadget);
  const kind = kindLine(gadget, picoRead?.reply ?? null);
  const row = made("li", "gg-one");
  const top = made("button", "gg-row");
  top.type = "button";
  const words = made("span", "gg-words");
  const state = made("span", "gg-state");
  const head = made("div", "gg-detail-top");
  head.append(made("h3", "gg-detail-name", gadget.name), made("p", "small", kind));
  detail.id = `gadgets-open-${id}`;
  detail.prepend(head);
  top.setAttribute("aria-controls", detail.id);
  words.append(made("span", "gg-name", gadget.name), made("span", "gg-kind", kind));
  const picture = made("span", "gg-mini");
  picture.append(rowPicture(plan ?? plainFor(gadget.kind)));
  top.append(picture, words, state, icon(chevron, "gg-chev"));
  top.addEventListener("click", () => tapRow(id));
  row.append(top, detail);
  keys.set("", [top, ...(dots === null ? [] : [dots])]);
  dots?.addEventListener("click", () => tapDots(id));
  const parts = { keys, heard, row, top, state, detail, more, dots };
  sayState(parts, stateOf(gadget, now, isOff(gadget)));
  shown.set(id, parts);
  return row;
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @returns {HTMLElement}
 */
function padsRow(gadget, now) {
  const detail = made("div", "gg-detail");
  const heard = made("p", "small gg-heard", heardLine(gadget, now));
  const count = gadget.changed.length;
  detail.append(heard, ...padsNotes(gadget));
  const acts = made("div", "gp-acts gg-acts");
  if (count > 0) {
    detail.append(made("p", "small", `A new one starts with the ${count === 1 ? "button" : `${count} buttons`} you changed before each had its own.`));
    acts.append(button("Start new ones from default", "Start new controllers from the default buttons", () => void allToDefault(gadget)));
  }
  acts.append(button("Remove", `Remove ${gadget.name}`, () => void removeGadget(gadget)));
  detail.append(acts);
  return rowOf(gadget, now, padDrawing, { keys: new Map(), heard, detail });
}

const wayShapes = /** @type {Record<string, string>} */ ({ Up: "M12 2l4 5H8Z", Down: "M12 22l4-5H8Z", Left: "M2 12l5-4v8Z", Right: "M22 12l-5-4v8Z", "Press in": "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6Z" });
const dpadShapes = /** @type {Record<string, string>} */ ({ Up: "M9 3h6v6H9Z", Down: "M9 15h6v6H9Z", Left: "M3 9h6v6H3Z", Right: "M15 9h6v6h-6Z" });
const middleMarks = /** @type {Record<string, string>} */ ({ xbox: "", view: "M8 9.5h8v5H8Z", menu: "M8 9h8M8 12h8M8 15h8", share: "" });

/**
 * @param {Gadget} gadget
 * @param {Cell} cell
 * @returns {Element | null}
 */
function keyCap(gadget, cell) {
  const text = capOf(cell.id);
  if (text !== "") {
    const cap = made("span", /^[abxy]$/.test(cell.id) ? "gg-cap gg-round" : "gg-cap", text);
    cap.setAttribute("aria-hidden", "true");
    return cap;
  }
  const many = cell.buttons.length > 1;
  if (!many && !Object.hasOwn(middleMarks, cell.id)) return null;
  const svg = drawn("svg", { class: "gg-cap-drawn", viewBox: "0 0 24 24", "aria-hidden": "true" });
  if (many) for (const one of cell.buttons) svg.append(drawn("path", { d: (cell.id === "dpad" ? dpadShapes : wayShapes)[wayOf(one)], ...(setWords(gadget.buttons[one], moves, choices) === nothingSays ? { class: "gg-way-idle" } : {}) }));
  else svg.append(drawn(cell.id === "share" ? "rect" : "circle", cell.id === "share" ? { x: 4, y: 6, width: 16, height: 12, rx: 4 } : { cx: 12, cy: 12, r: 9 }), drawn("path", { d: middleMarks[cell.id] }));
  return svg;
}

/**
 * @param {Gadget} gadget
 * @param {Cell[]} list
 * @param {Map<string, Element[]>} keys
 * @returns {HTMLElement}
 */
function cells(gadget, list, keys) {
  const box = made("div", "gg-list");
  let line = 0;
  list.forEach((cell, at) => {
    if (at > 0 && list[at - 1].group !== cell.group) line = at + (at % 2);
    const does = cellSays(cell, gadget.buttons, (set) => setWords(set, moves, choices), (ref) => refWords(ref, moves, choices));
    const changed = cell.buttons.some((name) => gadget.changed.includes(name)) ? " \u00b7 changed" : "";
    const name = cellName(cell, nameOn(gadget, cell.buttons[0]));
    const idle = does[0] === nothingSays && changed === "";
    const one = made("button", `gg-cell${idle ? " gg-idle" : ""}${line > 0 && (at === line || at === line + 1) ? " gg-first" : ""}${at % 2 === 0 && at === list.length - 1 ? " gg-alone" : ""}`);
    one.type = "button";
    one.setAttribute("aria-expanded", "false");
    one.setAttribute("aria-label", `${cell.buttons.length > 1 ? name : nameOn(gadget, cell.buttons[0])}: ${does.join(". ")}${changed}`);
    const cap = keyCap(gadget, cell);
    const words = made("span", "gg-cell-words");
    words.append(made("span", capOf(cell.id) === "" ? "gg-cell-name" : "gg-cell-name gg-unseen", name), made("span", "gg-cell-does", `${does[0]}${changed}`), ...does.slice(1).map((text) => made("span", "gg-cell-held", text)));
    one.append(...(cap === null ? [] : [cap]), words);
    one.addEventListener("click", () => void openCell(gadget, cell));
    for (const button of cell.buttons) keys.set(button, [...(keys.get(button) ?? []), one]);
    box.append(one);
  });
  return box;
}

/**
 * @param {Gadget} gadget
 * @param {Cell} cell
 */
async function openCell(gadget, cell) {
  const open = editing !== null && cardId(editing.gadget) === cardId(gadget) && cell.buttons.includes(editing.button) ? editing.button : null;
  await openButton(gadget, open ?? cell.buttons[0]);
}

/**
 * @param {Editing} mine
 */
function fillWays(mine) {
  const { gadget, button: name, ways } = mine;
  const box = part("gadgets-ways");
  const many = ways.length > 1;
  box.hidden = !many;
  box.replaceChildren(...(many ? ways : []).map((button) => {
    const one = made("button", setWords(savedSet(mine, button), moves, choices) === nothingSays ? "gg-way gg-idle" : "gg-way", wayOf(button));
    one.type = "button";
    one.dataset.way = button;
    one.setAttribute("aria-pressed", String(button === name));
    one.addEventListener("click", () => {
      if (mine.button === button) return;
      switchWay(mine, button);
      /** @type {HTMLElement | undefined} */ ([...box.children].find((other) => other.getAttribute("aria-pressed") === "true"))?.focus({ preventScroll: true });
    });
    return one;
  }));
}

/**
 * @param {Gadget} gadget
 * @param {boolean} off
 * @returns {HTMLButtonElement[]}
 */
function actsOf(gadget, off) {
  const pico = gadget.parts !== undefined;
  const acts = pico && !off ? picoActs(gadget) : [];
  if (gadget.changed.length > 0) acts.push(button("All buttons back to default", `Put every button on ${gadget.name} back to its default`, () => void allToDefault(gadget)));
  const fresh = button("New token", `Give ${gadget.name} a new token`, () => void newToken(gadget, fresh));
  if (!joinsAgain.includes(gadget.kind) && gadget.kind !== phoneKind && !off && (!pico || isSetUp(gadget))) acts.push(fresh);
  if (gadget.pad === undefined) acts.push(button("Remove", `Remove ${gadget.name}`, () => void removeGadget(gadget)));
  else if (gadget.connected === 0) acts.push(button("Forget", `Forget ${gadget.name}`, () => void forgetPad(gadget)));
  return acts;
}

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @returns {HTMLElement}
 */
function gadgetRow(gadget, now) {
  if (gadget.pads !== undefined && gadget.pads.length > 0 && gadget.plain !== true) return padsRow(gadget, now);
  const pico = gadget.parts !== undefined;
  const off = isOff(gadget);
  const waits = pico && !off && !isSetUp(gadget);
  const small = (/** @type {string} */ text) => made("p", "small", text);
  const detail = made("div", "gg-detail");
  const more = made("div", "gg-more");
  /** @type {Map<string, Element[]>} */
  const keys = new Map();
  const plan = drawingOf(gadget, off);
  const taps = plan !== null && plan.shapes.length > 0;
  const heard = made("p", "small gg-heard", heardLine(gadget, now, off));
  const acts = actsOf(gadget, off);
  if (pico && !off) {
    const box = updateBox(gadget, now);
    detail.append(...stuckBox((gadget.stuck ?? []).filter((name) => isFitted(gadget, name)).map((name) => nameOn(gadget, name))), ...(box === null ? [] : [box]));
  }
  if (plan !== null) {
    const frame = made("div", taps ? "gg-draw" : "gg-draw gg-still");
    frame.append(drawing(gadget, plan, keys));
    detail.append(frame);
  }
  const listed = listedButtons(gadget);
  const spare = spareButtons(gadget);
  const says = made("div", "gg-says");
  says.append(heard, ...(listed.length + spare.length > 0 ? [small(tapOneSays)] : []));
  const open = made("button", "gg-dots");
  open.type = "button";
  open.setAttribute("aria-label", `More for ${gadget.name}`);
  open.append(icon(dots, "gg-dots-in"));
  const strip = made("div", "gg-strip");
  strip.append(says, ...(acts.length > 0 ? [open] : []));
  detail.append(strip);
  if (waits) detail.append(...acts.splice(0, 1));
  if (gadget.parts?.length === 0 && plan !== null) detail.append(small(nothingFittedSays));
  if (acts.length > 0) detail.append(more);
  const every = cellsOf([...listed, ...spare]);
  const idle = every.filter((cell) => !cell.buttons.some((name) => listed.includes(name)));
  const folding = idle.length > spareInPlace;
  const seen = folding ? every.filter((cell) => !idle.includes(cell)) : every;
  if (seen.length > 0) detail.append(cells(gadget, seen, keys));
  const tags = tagsOf(gadget);
  if (tags.length > 0 || gadget.parts?.includes("tags")) detail.append(made("h4", "quiet-label", "Its tags"), tags.length > 0 ? cells(gadget, cellsOf(tags), keys) : small(noTagsSays));
  if (folding) {
    const fold = folded(spareSays, String(idle.length), cells(gadget, idle, keys));
    fold.addEventListener("toggle", () => {
      if (!fold.open && fold.contains(part("gadgets-form"))) closeButton();
    });
    detail.append(fold);
    folds.set(`${cardId(gadget)} spare`, fold);
  }
  const box = made("div", "gp-acts gg-acts");
  box.append(...acts);
  if (!off) detail.append(...readsLines(gadget));
  more.append(...(off ? [] : optionRows(gadget)), box, ...padsNotes(gadget));
  if (taps && !off && !waits) (acts.length > 0 ? more : says).append(small(lightsSays));
  if (gadget.parts !== undefined && gadget.parts.length > 0 && taps && !onlyOneFits(picoRead?.reply ?? null, gadget.kind, gadget.parts)) more.append(small(`Fitted: ${gadget.parts.map(partName).join(", ")}.`));
  const about = pico && !off ? [programLine(gadget, now), boardLine(gadget)].filter((line) => line !== "").join(" ") : "";
  if (about !== "") more.append(small(about));
  return rowOf(gadget, now, plan, { keys, heard, detail, ...(acts.length > 0 ? { more, dots: open } : {}) });
}

/**
 * @param {Gadget} gadget
 * @returns {object}
 */
function steady(gadget) {
  const { update, pads } = gadget;
  return { ...gadget, heardAt: null, ...(pads === undefined ? {} : { pads: pads.map((one) => ({ ...one, heardAt: null })) }), ...(update === undefined ? {} : { update: { ...update, heardAt: null, allowed: Math.ceil(update.allowed / 60) } }) };
}

const isOff = (/** @type {Gadget} */ gadget) => picoRead?.off === true && !joinsAgain.includes(gadget.kind);

function shutSheet() {
  const sheet = /** @type {HTMLDialogElement} */ (part("gadgets-sheet"));
  if (sheet.open) sheet.close();
}

/**
 * @param {GadgetsReply} reply
 * @param {number} now
 */
function showGadgets(reply, now) {
  const guest = reply.guest === true;
  const asking = guest ? null : reply.asking;
  askingNow = asking;
  if (guest) {
    closeButton();
    shutSheet();
    emptyBoards();
    boardsAt = Number.NEGATIVE_INFINITY;
  }
  const on = !guest && picoRead?.reply != null;
  part("gadgets-guest").hidden = !guest;
  part("gadgets-head").hidden = guest;
  part("gadgets-count").textContent = reply.gadgets.length === 0 ? "" : String(reply.gadgets.flatMap(cardsOf).length);
  part("gadgets-empty-pico").hidden = !on;
  part("gadgets-add").hidden = !on || reply.damaged === true || reply.gadgets.length >= reply.most;
  part("gadgets-full").hidden = !on || reply.gadgets.length < reply.most;
  part("gadgets-pico-off").hidden = guest || picoRead?.off !== true;
  part("gadgets-empty").hidden = guest || reply.damaged === true || reply.gadgets.length > 0;
  part("gadgets-asking").hidden = asking === null;
  if (asking !== null) {
    part("gadgets-asking-name").textContent = `${asking.name}, ${kindNames[asking.kind] ?? "a gadget"}, is asking to join.`;
    part("gadgets-code").textContent = asking.code;
    part("gadgets-asking-how").textContent = asking.allowed ? "Allowed. The terminal on the server says Joined in a moment." : "Check this is the code in the terminal on the server. If it is, tap Allow. If you didn't just run the join command, leave it: it goes by itself in two minutes.";
    part("gadgets-allow").hidden = asking.allowed;
  }
  const key = JSON.stringify([reply.gadgets.map(steady), moves, choices, picoRead?.off ?? null, picoRead?.reply?.options ?? null, picoRead?.reply?.parts ?? null, picoRead?.reply?.kinds ?? null, picoRead?.reply?.sensors ?? null, picoRead?.reply?.lights ?? null, boardsOn]);
  gadgets = reply.gadgets;
  phoneJoined();
  leaveOut(gadgets.map((gadget) => gadget.id), on ? (picoRead?.reply?.boards ?? []) : [], on);
  const ids = gadgets.flatMap(cardsOf).map(cardId);
  if (editing !== null && !ids.includes(cardId(editing.gadget))) return closeButton();
  const fresh = met === null ? undefined : ids.find((id) => met?.has(id) !== true);
  if (guest) met = null;
  else if (editing === null) met = new Set(ids);
  if (fresh !== undefined && editing === null) openAt = fresh;
  if (key !== drawnKey && editing === null) {
    drawnKey = key;
    const open = [...folds].filter(([, fold]) => fold.open).map(([id]) => id);
    const held = focused();
    shown.clear();
    folds.clear();
    part("gadgets-side").replaceChildren();
    part("gadgets-list").replaceChildren(...reply.gadgets.flatMap(cardsOf).map((gadget) => gadgetRow(gadget, now)));
    for (const id of open) {
      const fold = folds.get(id);
      if (fold !== undefined) fold.open = true;
    }
    arrange();
    if (held !== null) /** @type {HTMLElement | undefined} */ (shown.get(held.id)?.keys.get(held.name)?.[held.at])?.focus();
    for (const held of lit.keys()) {
      const [id, name] = held.split(" ");
      for (const one of shown.get(id)?.keys.get(name) ?? []) one.classList.add("gp-lit");
    }
  } else {
    for (const gadget of reply.gadgets) sayHeard(gadget, now);
  }
  watchAll();
}

/**
 * @param {string} path
 * @returns {Promise<{ reply: unknown } | { said: string, status: number }>}
 */
async function read(path) {
  try {
    const response = await fetch(path);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return response.ok ? { reply } : { said: `Couldn't load the gadgets: ${errorText(reply, response.status)}.`, status: response.status };
  } catch {
    return { said: "Couldn't reach the API.", status: 0 };
  }
}

/**
 * @param {boolean} [fresh]
 * @returns {Promise<string | null>}
 */
async function readKinds(fresh = false) {
  if (!fresh && picoRead !== null && Date.now() - picoRead.at < kindsEveryMs) return null;
  const got = await read("/api/gadgets/pico");
  if ("said" in got) {
    if (got.status !== 404) return got.said;
    picoRead = { at: Date.now(), off: true, reply: null };
    picoNow(null);
    return null;
  }
  if (!isPicoReply(got.reply)) return "Couldn't read the API's reply.";
  picoRead = { at: Date.now(), off: false, reply: got.reply };
  picoNow(got.reply);
  return null;
}

function readAllAgain() {
  if (picoRead !== null) picoRead = { ...picoRead, at: Number.NEGATIVE_INFINITY };
  boardsAt = Number.NEGATIVE_INFINITY;
}

/**
 * @returns {Promise<string | null>}
 */
async function readBoards() {
  if (!boardsOn || Date.now() - boardsAt < kindsEveryMs) return null;
  const said = await readSensors();
  boardsAt = said === null ? Date.now() : Number.NEGATIVE_INFINITY;
  return said;
}

function readSoon() {
  clearTimeout(soon);
  if (!away()) soon = setTimeout(() => (away() ? undefined : void again()), againEveryMs);
}

function clearSaid() {
  for (const id of ["gadgets-status", "sensors-status"]) {
    const line = part(id);
    const text = line.textContent ?? "";
    const was = said.get(id);
    if (text === "") said.delete(id);
    else if (was === undefined || was.text !== text) said.set(id, { text, since: Date.now() });
    else if (Date.now() - was.since >= saidForMs) line.textContent = "";
  }
}

export async function loadGadgets() {
  clearSaid();
  const [read] = await Promise.all([readGadgets(), loadMenuOrder()]);
  showMenuOrder(lastReply !== null && lastReply.guest !== true);
  readSoon();
  return read;
}

let readAt = 0;

/**
 * @param {string} words
 */
function notRead(words) {
  for (const gadget of gadgets) sayHeard(gadget, Date.now());
  sayLoad(part("gadgets-load"), gadgets.length === 0 ? words : `${words} This is how they were at ${clockAt(readAt)}.`);
  return false;
}

async function readGadgets() {
  const status = part("gadgets-load");
  const [list, table, kinds, boards, bluetooth] = await Promise.all([read("/api/gadgets"), read("/api/gadgets/moves"), readKinds(), readBoards(), readBluetooth()]);
  const failed = "said" in list ? list.said : "said" in table ? table.said : null;
  if (failed !== null) {
    if ("said" in list && list.status === 423) emptied();
    return notRead(failed);
  }
  if (!("reply" in list) || !("reply" in table) || !isGadgetsReply(list.reply) || !isMovesReply(table.reply)) return notRead("Couldn't read the API's reply.");
  readAt = Date.now();
  const lesser = kinds ?? boards ?? bluetooth;
  if (list.reply.damaged === true) sayLoad(status, damagedWords);
  else if (lesser === null) clearLoad(status);
  else sayLoad(status, lesser);
  moves = table.reply.moves;
  never = table.reply.never;
  lastReply = list.reply;
  showGadgets(lastReply, Date.now());
  void nameChoices(lastReply);
  return lesser === null || lesser === boardsDamaged;
}

/**
 * @param {GadgetsReply} reply
 */
async function nameChoices(reply) {
  const due = (/** @type {keyof typeof namesAskedAt} */ takes, /** @type {Choice[]} */ list) => {
    const unnamed = reply.gadgets.flatMap(cardsOf).some((gadget) => Object.values(gadget.buttons).some((set) => [set.press, set.hold].some((ref) => ref !== undefined && moves.some((move) => move.id === ref.move && move.takes === takes) && !list.some((one) => one.id === ref.with))));
    if (!unnamed || Date.now() - namesAskedAt[takes] < (list.length === 0 ? kindsEveryMs : namesEveryMs)) return false;
    namesAskedAt[takes] = Date.now();
    return true;
  };
  const named = async (/** @type {() => Promise<void>} */ load) => {
    await load();
    if (lastReply !== null) showGadgets(lastReply, Date.now());
  };
  const reads = [];
  if (due("page", choices.pages)) reads.push(named(() => loadChoices(["/api/wall/pages"])));
  if (due("scene", choices.scenes)) reads.push(named(() => loadChoices(["/api/scenes"])));
  if (due("playlist", choices.playlists ?? [])) reads.push(named(loadPlaylists));
  await Promise.all(reads);
}

function emptied() {
  lastReply = null;
  closeButton();
  shutSheet();
  gadgets = [];
  met = null;
  openAt = null;
  drawnKey = "";
  shown.clear();
  folds.clear();
  part("gadgets-side").replaceChildren();
  part("gadgets-list").replaceChildren();
  for (const id of ["gadgets-head", "gadgets-asking", "gadgets-empty", "gadgets-guest", "gadgets-add", "gadgets-full", "gadgets-pico-off"]) part(id).hidden = true;
  emptyBoards();
  emptyBluetooth();
  boardsAt = Number.NEGATIVE_INFINITY;
  picoRead = null;
  picoNow(null);
  watchAll();
}

let wired = false;

/**
 * @param {Sheets} opener
 * @param {() => unknown} readAgain
 * @param {boolean} [sensors]
 */
export function showGadgetsCard(opener, readAgain, sensors = false) {
  part("gadgets-card").hidden = false;
  boardsOn = sensors;
  if (!sensors) emptyBoards();
  if (wired) return;
  wired = true;
  sheets = opener;
  again = readAgain;
  wireMenuOrder();
  wireBluetooth(away);
  wireBoards(opener, () => void (boardsAt = Date.now()), (id, from) => void addAgain(id, from));
  wirePico({
    change: act,
    open: (from) => {
      const sheet = /** @type {HTMLDialogElement} */ (part("gadgets-sheet"));
      if (!sheet.open) opener.open(sheet, from);
    },
    close: shutSheet,
    reload: (fresh = false) => {
      if (fresh) readAllAgain();
      return loadGadgets();
    },
    look: async () => ((await readKinds(true)) === null ? (picoRead?.reply ?? null) : null),
    find: (id) => gadgets.find((gadget) => gadget.id === id) ?? null,
  });
  part("gadgets-form").addEventListener("submit", (event) => void saveButton(/** @type {SubmitEvent} */ (event)));
  for (const type of ["change", "input"]) part("gadgets-form").addEventListener(type, sayDrafts);
  part("gadgets-form-shut").addEventListener("click", () => closeButton(true));
  const sets = ["gadgets-bluetooth", "gadgets-menu"].map((id) => /** @type {HTMLDetailsElement} */ (part(id)));
  for (const set of sets) set.addEventListener("toggle", () => {
    if (set.open) for (const other of sets) if (other !== set) other.open = false;
  });
  window.addEventListener("resize", arrange);
  part("gadgets-one-default").addEventListener("click", () => void oneToDefault());
  part("gadgets-copy").addEventListener("click", () => void copyToken());
  part("gadgets-allow").addEventListener("click", () => {
    if (askingNow !== null) void allow(askingNow);
  });
  part("gadgets-sheet").addEventListener("close", forgetToken);
  for (const how of /** @type {const} */ (["press", "hold"])) part(`gadgets-${how}`).addEventListener("change", () => showWith(how));
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stopWatching();
    else if (!away()) {
      watchAll();
      readSoon();
    }
  });
}
