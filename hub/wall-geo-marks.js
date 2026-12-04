// @ts-check
import { cleanLabel, shapeFeature, shapesMost } from "./wall-geo.js";

export const marksOverlay = "marks";
export const marksMost = 20;
export const marksByWords = { jarvis: "Jarvis", claude: "Claude Code" };

/**
 * @typedef {import("./wall-geo.js").MapShape} MapShape
 * @typedef {"jarvis" | "claude"} MarksBy
 * @typedef {{ by: MarksBy, title: string, seq: number, shapes: MapShape[], held: number }} GeoMarks
 * @typedef {{ by: string, title: string, note: string }} MarksHead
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
 * @returns {GeoMarks | null}
 */
export function readGeoMarks(value) {
  if (!isObject(value)) return null;
  const by = value.by === "jarvis" || value.by === "claude" ? value.by : null;
  if (by === null || !Number.isSafeInteger(value.seq) || !Array.isArray(value.shapes)) return null;
  const held = Number.isSafeInteger(value.held) && /** @type {number} */ (value.held) > 0 ? /** @type {number} */ (value.held) : 0;
  const shapes = /** @type {MapShape[]} */ (value.shapes.slice(0, Math.min(marksMost, shapesMost)).filter((shape) => shapeFeature(shape) !== null));
  return { by, title: cleanLabel(value.title), seq: /** @type {number} */ (value.seq), shapes, held };
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function counted(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * @param {GeoMarks | null} marks
 * @returns {MarksHead | null}
 */
export function marksHead(marks) {
  if (marks === null) return null;
  const by = marksByWords[marks.by];
  const shown = marks.shapes.length === 0 ? "Nothing to show" : counted(marks.shapes.length, "mark", "marks");
  const held = marks.held === 0 ? "" : ` · ${counted(marks.held, "mark", "marks")} with your places kept off while guests are here`;
  return { by, title: marks.title === "" ? "The map" : marks.title, note: `${shown} from ${by}${held}` };
}

/**
 * @param {GeoMarks} marks
 * @returns {string}
 */
export function marksKey(marks) {
  return `${marks.seq}/${marks.held}/${marks.shapes.length}`;
}

/**
 * @param {{ show: (overlay: string, shapes: readonly MapShape[]) => number, clear: (overlay: string) => void, fit: (to: "file" | "shapes") => void }} map
 * @param {GeoMarks | null} marks
 * @param {string | null} drawn
 * @returns {string | null}
 */
export function placeMarks(map, marks, drawn) {
  if (marks === null || marks.shapes.length === 0) {
    if (drawn === null) return null;
    map.clear(marksOverlay);
    map.fit("file");
    return null;
  }
  const key = marksKey(marks);
  if (drawn === key) return drawn;
  map.show(marksOverlay, marks.shapes);
  map.fit("shapes");
  return key;
}
