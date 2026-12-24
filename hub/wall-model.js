// @ts-check

export const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const noModelLine = "No model yet. Share a 3MF or STL file to Home Hub, or add one on the phone's Workshop page.";
export const guestLine = "Hidden in guest mode";
export const sayLine = "Say turn it round, tip it up, zoom in or next plate";

/**
 * @typedef {{ id: string, title: string, author: string | null, licence: string, from: string | null, type: "3mf" | "stl", plates: number[], picture: boolean, colour?: string | null }} WallModel
 * @typedef {{ kind: "model", guest: boolean, model: WallModel | null, view: { plate: number | null, yaw: number, pitch: number, zoom: number, rev: number } }} ModelPage
 * @typedef {{ title: string, by: string, licence: string, plateWords: string, line: string, hint: string, model: { id: string, type: "3mf" | "stl", colour: string | null } | null, plate: number | null, orbit: { yaw: number, pitch: number, zoom: number }, key: string, picture: string | null }} ModelWallView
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
 * @returns {value is WallModel}
 */
function isModel(value) {
  if (!isObject(value) || Object.keys(value).filter((key) => key !== "colour").sort().join(",") !== "author,from,id,licence,picture,plates,title,type") return false;
  if (!(value.colour === undefined || value.colour === null || (typeof value.colour === "string" && /^#[0-9a-f]{6}$/.test(value.colour)))) return false;
  if (typeof value.id !== "string" || !/^[0-9a-f]{8}$/.test(value.id) || !isWords(value.title, 80) || !isWords(value.licence, 40)) return false;
  if (!(value.author === null || isWords(value.author, 40)) || !(value.from === null || (typeof value.from === "string" && /^[a-z0-9]([a-z0-9.-]{0,58}[a-z0-9])?$/.test(value.from)))) return false;
  if ((value.type !== "3mf" && value.type !== "stl") || typeof value.picture !== "boolean") return false;
  return Array.isArray(value.plates) && value.plates.length <= 36 && value.plates.every((one) => Number.isInteger(one) && one >= 1 && one <= 999);
}

/**
 * @param {unknown} value
 * @returns {value is ModelPage}
 */
export function isModelPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "guest,kind,model,view" || value.kind !== "model" || typeof value.guest !== "boolean") return false;
  if (!(value.model === null || isModel(value.model)) || (value.guest && value.model !== null)) return false;
  const view = value.view;
  if (!isObject(view) || Object.keys(view).sort().join(",") !== "pitch,plate,rev,yaw,zoom") return false;
  if (!(view.plate === null || (Number.isInteger(view.plate) && Number(view.plate) >= 1 && Number(view.plate) <= 999))) return false;
  if (typeof view.yaw !== "number" || typeof view.pitch !== "number" || typeof view.zoom !== "number" || typeof view.rev !== "number") return false;
  return view.yaw >= 0 && view.yaw < 360 && view.pitch >= -10 && view.pitch <= 85 && view.zoom >= 0.4 && view.zoom <= 4 && Number.isInteger(view.rev) && view.rev >= 0;
}

/**
 * @param {ModelPage} page
 * @returns {ModelWallView}
 */
export function modelView(page) {
  const orbit = { yaw: page.view.yaw, pitch: page.view.pitch, zoom: page.view.zoom };
  const model = page.model;
  if (model === null) return { title: page.guest ? guestLine : "No model yet", by: "", licence: "", plateWords: "", line: page.guest ? guestLine : noModelLine, hint: "", model: null, plate: null, orbit, key: "none", picture: null };
  const plate = model.type === "3mf" && page.view.plate !== null && model.plates.includes(page.view.plate) ? page.view.plate : null;
  const shownPlate = plate ?? model.plates[0] ?? null;
  return {
    title: model.title,
    by: [model.author === null ? "" : `By ${model.author}`, model.from === null ? "" : `from ${model.from}`].filter((one) => one !== "").join(", "),
    licence: model.licence,
    plateWords: model.plates.length > 1 && shownPlate !== null ? `Plate ${model.plates.indexOf(shownPlate) + 1} of ${model.plates.length}` : "",
    line: "",
    hint: sayLine,
    model: { id: model.id, type: model.type, colour: model.colour ?? null },
    plate,
    orbit,
    key: `${model.id}:${plate ?? "first"}${typeof model.colour === "string" ? `:${model.colour}` : ""}`,
    picture: model.picture && shownPlate !== null ? `/api/model-library/${model.id}/plates/${shownPlate}` : null,
  };
}
