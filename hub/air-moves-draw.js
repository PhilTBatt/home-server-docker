// @ts-check
import { isObject, isRef, isWords } from "./gadgets-choose.js";

/**
 * @typedef {[number, number, number][]} Felt
 * @typedef {{ id: string, name: string, does: import("./gadgets-choose.js").Ref | null, words: string, takes: Record<string, number>, ready: boolean, shape: Felt | null }} AirMove
 * @typedef {{ id: string, taken: number, needs: number, endsInMs: number, said: string }} Lesson
 * @typedef {{ agoMs: number, did: string, ok: boolean, said: string, move: string | null, felt: Felt }} Drawn
 * @typedef {{ moves: AirMove[], needs: number, mostTakes: number, mostMoves: number, lesson: Lesson | null, alike: [string, string][], last: Drawn | null, damaged?: boolean }} AirView
 */

export const names = ["Circle", "Slash", "Zig-zag", "Flick up", "Hammer"];
export const wide = 72;
export const high = 34;
const svgSpace = "http://www.w3.org/2000/svg";
const lines = ["air-side", "air-ahead", "air-up"];
const mostFelt = 200;

/** @param {unknown} value @returns {value is number} */
const isCount = (value) => typeof value === "number" && Number.isInteger(value) && value >= 0;
/** @param {unknown} value @returns {value is Felt} */
const isFelt = (value) => Array.isArray(value) && value.length <= mostFelt && value.every((one) => Array.isArray(one) && one.length === 3 && one.every((/** @type {unknown} */ each) => Number.isFinite(each)));
/** @param {unknown} value @returns {value is AirMove} */
const isMove = (value) => isObject(value) && isWords(value.id, 40) && isWords(value.name, 60) && (value.does === null || isRef(value.does)) && typeof value.words === "string" && isObject(value.takes) && Object.values(value.takes).every(isCount) && typeof value.ready === "boolean" && (value.shape === null || isFelt(value.shape));
/** @param {unknown} value @returns {value is Lesson} */
const isLesson = (value) => isObject(value) && typeof value.id === "string" && isCount(value.taken) && isCount(value.needs) && typeof value.endsInMs === "number" && typeof value.said === "string";
/** @param {unknown} value @returns {value is Drawn} */
const isDrawn = (value) => isObject(value) && typeof value.agoMs === "number" && typeof value.did === "string" && typeof value.ok === "boolean" && typeof value.said === "string" && (value.move === null || typeof value.move === "string") && isFelt(value.felt);

/** @param {unknown} value @returns {value is AirView} */
export function isAirView(value) {
  if (!isObject(value) || !Array.isArray(value.moves) || !value.moves.every(isMove) || new Set(value.moves.map((one) => one.id)).size !== value.moves.length) return false;
  if (!isCount(value.needs) || !isCount(value.mostTakes) || !isCount(value.mostMoves)) return false;
  if (!Array.isArray(value.alike) || !value.alike.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every((id) => typeof id === "string"))) return false;
  return (value.lesson === null || isLesson(value.lesson)) && (value.last === null || isDrawn(value.last));
}

/** @param {Felt} felt @returns {string[]} */
export function wiggles(felt) {
  const most = Math.max(...felt.flat().map(Math.abs), Number.EPSILON);
  const middle = high / 2;
  const short = (/** @type {number} */ value) => String(Math.round(value * 10) / 10);
  return [0, 1, 2].map((way) => felt.map((one, at) => `${at === 0 ? "M" : "L"}${short(2 + (at * (wide - 4)) / Math.max(1, felt.length - 1))} ${short(middle - (one[way] / most) * (middle - 2))}`).join(""));
}

/** @param {HTMLElement} box @param {Felt | null} felt */
export function drawWiggle(box, felt) {
  const key = JSON.stringify(felt);
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (felt === null || felt.length < 2) return box.replaceChildren();
  const svg = document.createElementNS(svgSpace, "svg");
  for (const [name, value] of [["viewBox", `0 0 ${wide} ${high}`], ["preserveAspectRatio", "none"], ["aria-hidden", "true"]]) svg.setAttribute(name, value);
  svg.append(...wiggles(felt).map((d, way) => {
    const line = document.createElementNS(svgSpace, "path");
    line.setAttribute("class", lines[way]);
    line.setAttribute("d", d);
    return line;
  }));
  box.replaceChildren(svg);
}

/** @param {AirMove} move @param {number} needs @returns {number} */
export const leftFor = (move, needs) => (move.ready ? 0 : Math.max(1, needs - Math.max(0, ...Object.values(move.takes))));

/** @param {AirMove} move @returns {number} */
export const takesOf = (move) => Object.values(move.takes).reduce((all, one) => all + one, 0);

/** @param {AirMove} move @param {AirView} view @returns {string} */
export function alikeWords(move, view) {
  const others = view.alike.filter((pair) => pair.includes(move.id)).flatMap((pair) => view.moves.find((one) => one.id !== move.id && pair.includes(one.id))?.name ?? []);
  return others.length === 0 ? "" : `Too like ${others.join(" and ")}. Draw one differently.`;
}

/** @param {AirView} view @returns {string} */
export function countWords(view) {
  if (view.moves.length === 0) return "Draw a shape with it and the hub does something";
  const left = view.moves.filter((one) => !one.ready).length;
  const ready = view.moves.length - left;
  return [ready > 0 ? `${ready} ready` : "", left > 0 ? `${left} still to teach` : "", view.alike.length > 0 ? "two are too alike" : ""].filter((one) => one !== "").join(", ");
}
