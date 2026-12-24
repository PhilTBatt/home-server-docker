// @ts-check

export const notebookKinds = /** @type {const} */ (["board", "print", "simulation", "experiment"]);
export const mostTitle = 80;
export const mostNotes = 4000;
export const mostPhotos = 6;
export const photoLongSide = 1600;
export const photoQuality = 0.85;

/**
 * @typedef {typeof notebookKinds[number]} NotebookKind
 * @typedef {{ id: string, kind: NotebookKind, title: string, notes: string, at: string, photos: string[], sentAt: string | null }} NotebookEntry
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
 * @returns {value is NotebookKind}
 */
export function isKind(value) {
  return typeof value === "string" && /** @type {readonly string[]} */ (notebookKinds).includes(value);
}

/**
 * @param {unknown} value
 * @returns {NotebookEntry | null}
 */
export function entryFrom(value) {
  if (!isObject(value)) return null;
  const { id, kind, title, notes, at, photos, sentAt } = value;
  if (typeof id !== "string" || !/^[0-9a-f]{12}$/.test(id) || !isKind(kind) || typeof title !== "string" || title.length > mostTitle || typeof notes !== "string" || notes.length > mostNotes) return null;
  if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) return null;
  if (!Array.isArray(photos) || photos.length > mostPhotos || !photos.every((one) => typeof one === "string" && /^[0-9a-f]{16}$/.test(one))) return null;
  if (sentAt !== null && (typeof sentAt !== "string" || !Number.isFinite(Date.parse(sentAt)))) return null;
  return { id, kind, title, notes, at, photos: [...photos], sentAt };
}

/**
 * @param {unknown} kind
 * @param {string} title
 * @param {string} notes
 * @returns {{ body: { kind: NotebookKind, title: string, notes: string } } | { problem: string }}
 */
export function draftFrom(kind, title, notes) {
  if (!isKind(kind)) return { problem: "Pick what it is: a board, a print, a simulation or an experiment." };
  const cleanTitle = title.trim();
  if (cleanTitle === "") return { problem: "Give it a title." };
  if (cleanTitle.length > mostTitle) return { problem: `Keep the title to ${mostTitle} characters.` };
  const cleanNotes = notes.replace(/\r\n?/g, "\n").trim();
  if (cleanNotes.length > mostNotes) return { problem: `Keep the notes to ${mostNotes} characters.` };
  return { body: { kind, title: cleanTitle, notes: cleanNotes } };
}

/**
 * @param {number} width
 * @param {number} height
 * @param {number} [most]
 * @returns {{ width: number, height: number }}
 */
export function photoSize(width, height, most = photoLongSide) {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, most / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

