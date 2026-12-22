// @ts-check

export const modelsCardsMost = 8;
export const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const sourceNames = /** @type {const} */ ({ printables: "Printables", thingiverse: "Thingiverse", makerworld: "MakerWorld" });

/**
 * @typedef {{ source: keyof typeof sourceNames, title: string, author: string | null, licence: string, likes: number | null, downloads: number | null, minutes: number | null, grams: number | null, picture: string | null }} ModelsCard
 * @typedef {{ kind: "models", guest: boolean, query: string | null, cards: ModelsCard[], more: number, notes: string[] }} ModelsPage
 * @typedef {{ title: string, by: string, licence: string, source: string, facts: string, picture: string | null, letter: string }} ModelsCardView
 * @typedef {{ headline: string, sub: string, tone: "ok" | "quiet", cards: ModelsCardView[], note: string }} ModelsView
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
 * @returns {boolean}
 */
function isWords(value, most) {
  return typeof value === "string" && value.length > 0 && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}

/**
 * @param {unknown} value
 * @returns {value is ModelsCard}
 */
function isCard(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "author,downloads,grams,licence,likes,minutes,picture,source,title") return false;
  if (typeof value.source !== "string" || !Object.hasOwn(sourceNames, value.source)) return false;
  if (!isWords(value.title, 80) || !(value.author === null || isWords(value.author, 40)) || !isWords(value.licence, 40)) return false;
  if (![value.likes, value.downloads, value.minutes, value.grams].every(isCount)) return false;
  return value.picture === null || (typeof value.picture === "string" && /^[0-9a-f]{32}$/.test(value.picture));
}

/**
 * @param {unknown} value
 * @returns {value is ModelsPage}
 */
export function isModelsPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "cards,guest,kind,more,notes,query" || value.kind !== "models" || typeof value.guest !== "boolean") return false;
  if (!(value.query === null || isWords(value.query, 80)) || !Array.isArray(value.cards) || value.cards.length > modelsCardsMost || !value.cards.every(isCard)) return false;
  if (typeof value.more !== "number" || !Number.isInteger(value.more) || value.more < 0 || value.more > 100) return false;
  if (!Array.isArray(value.notes) || value.notes.length > 2 || !value.notes.every((note) => isWords(note, 240))) return false;
  return !(value.query === null && value.cards.length > 0);
}

/**
 * @param {number} count
 * @returns {string}
 */
function short(count) {
  if (count < 1000) return String(count);
  if (count < 1_000_000) return `${(count / 1000).toFixed(count < 10_000 ? 1 : 0).replace(/\.0$/, "")}k`;
  return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
}

/**
 * @param {number} minutes
 * @returns {string}
 */
function time(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min` : rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/**
 * @param {ModelsPage} page
 * @returns {ModelsView}
 */
export function modelsView(page) {
  if (page.guest) return { headline: "Hidden in guest mode", sub: "", tone: "quiet", cards: [], note: "" };
  if (page.query === null) return { headline: "No search yet", sub: "Say find me a model for a cable clip, or search on the phone's Workshop page", tone: "quiet", cards: [], note: "" };
  const cards = page.cards.map((card) => ({
    title: card.title,
    by: card.author === null ? "Author not given" : `By ${card.author}`,
    licence: card.licence,
    source: sourceNames[card.source],
    facts: [card.likes === null ? null : `${short(card.likes)} likes`, card.downloads === null ? null : `${short(card.downloads)} downloads`, card.minutes === null ? null : time(card.minutes), card.grams === null ? null : `${card.grams} g`].filter((one) => one !== null).join(" · "),
    picture: card.picture === null ? null : `/api/models/pictures/${card.picture}`,
    letter: sourceNames[card.source].slice(0, 1),
  }));
  const found = page.cards.length + page.more;
  return { headline: `Models for “${page.query}”`, sub: found === 0 ? "Nothing found" : page.more > 0 ? `${found} found, the first ${page.cards.length} here and the rest on your phone` : `${found} found`, tone: found === 0 ? "quiet" : "ok", cards, note: page.notes.join(". ") };
}
