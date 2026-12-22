// @ts-check

export const printerEveryMs = 4_000;
export const printerIdleEveryMs = 15_000;
export const wallFaultsMost = 3;
export const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const guestWords = "Hidden while guests are here";
export const notConnectedWord = "Not connected";
export const waitingWord = "Waiting";
const tones = ["ok", "quiet", "amber", "red"];
const keys = "camera,doneClock,endedClock,errors,guest,kind,layer,layers,live,minutesLeft,name,percent,plate,stage,temps,tone,why,word";

/**
 * @typedef {{ what: "Nozzle" | "Bed", now: number, target: number }} Temp
 * @typedef {{ text: string, code: string }} WallFault
 * @typedef {{ live: boolean, line: string | null, last: string | null, lastClock: string | null }} WallCamera
 * @typedef {{ kind: "live", address: string, words: string } | { kind: "last", address: string, words: string } | { kind: "none" }} CameraPlan
 * @typedef {{ kind: "printer", guest: boolean, live: boolean, why: string | null, tone: "ok" | "quiet" | "amber" | "red", word: string, stage: string | null, percent: number | null, layer: number | null, layers: number | null, doneClock: string | null, minutesLeft: number | null, name: string | null, temps: Temp[], errors: WallFault[], plate: string | null, camera: WallCamera | null, endedClock: string | null }} PrinterPage
 * @typedef {{ tone: "ok" | "quiet" | "amber" | "red", word: string, percent: string, done: string, sub: string, layers: string, bar: number | null, name: string, temps: string[], errors: WallFault[], plate: string | null }} PrinterWallView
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
function wordsOrNone(value, most) {
  return value === null || (typeof value === "string" && value !== "" && [...value].length <= most && !hidden.test(value));
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function countOrNone(value, most) {
  return value === null || (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= most);
}

/**
 * @param {unknown} value
 * @returns {value is PrinterPage}
 */
export function isPrinterPage(value) {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== keys || value.kind !== "printer") return false;
  if (typeof value.guest !== "boolean" || typeof value.live !== "boolean" || typeof value.tone !== "string" || !tones.includes(value.tone)) return false;
  if (typeof value.word !== "string" || [...value.word].length > 20 || hidden.test(value.word)) return false;
  if (!wordsOrNone(value.why, 240) || !wordsOrNone(value.stage, 60) || !wordsOrNone(value.name, 80)) return false;
  if (!countOrNone(value.percent, 100) || !countOrNone(value.layer, 100_000) || !countOrNone(value.layers, 100_000) || !countOrNone(value.minutesLeft, 100_000)) return false;
  if (!(value.doneClock === null || (typeof value.doneClock === "string" && /^\d{2}:\d{2}$/.test(value.doneClock)))) return false;
  if (!(value.plate === null || (typeof value.plate === "string" && /^[0-9a-f]{8,64}$/.test(value.plate)))) return false;
  if (!Array.isArray(value.temps) || value.temps.length > 2 || !Array.isArray(value.errors) || value.errors.length > wallFaultsMost) return false;
  if (!value.temps.every((temp) => isObject(temp) && Object.keys(temp).sort().join(",") === "now,target,what" && (temp.what === "Nozzle" || temp.what === "Bed") && countOrNone(temp.now, 600) && temp.now !== null && countOrNone(temp.target, 600) && temp.target !== null)) return false;
  if (!value.errors.every((fault) => isObject(fault) && Object.keys(fault).sort().join(",") === "code,text" && typeof fault.code === "string" && /^[0-9A-F]{4}(-[0-9A-F]{4}){1,3}$/.test(fault.code) && typeof fault.text === "string" && fault.text !== "" && fault.text.length <= 240 && !hidden.test(fault.text))) return false;
  if (!isWallCamera(value.camera) || !(value.endedClock === null || (typeof value.endedClock === "string" && /^\d{2}:\d{2}$/.test(value.endedClock)))) return false;
  return !value.guest || (value.word === "" && value.name === null && value.errors.length === 0 && value.plate === null && value.camera === null);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isWallCamera(value) {
  if (value === null) return true;
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "last,lastClock,line,live" || typeof value.live !== "boolean" || !wordsOrNone(value.line, 160)) return false;
  if (!(value.last === null || (typeof value.last === "string" && /^[0-9a-f]{12}$/.test(value.last)))) return false;
  return value.lastClock === null ? value.last === null : typeof value.lastClock === "string" && /^\d{2}:\d{2}$/.test(value.lastClock) && value.last !== null;
}

export const cameraEveryMs = 1_000;
export const endedWords = ["Finished", "Failed", "Stopped"];
export const busyWords = ["Preparing", "Printing", "Paused"];

/**
 * @param {PrinterPage} page
 * @param {number} now
 * @returns {CameraPlan}
 */
export function cameraPlan(page, now) {
  const camera = page.camera;
  if (page.guest || camera === null) return { kind: "none" };
  if (page.live && busyWords.includes(page.word)) {
    const address = `/api/printer/camera?t=${Math.floor(now / cameraEveryMs)}`;
    return camera.live || camera.line === null ? { kind: "live", address, words: "" } : { kind: "live", address, words: camera.line };
  }
  if (camera.last !== null && camera.lastClock !== null) return { kind: "last", address: `/api/printer/camera/last?v=${camera.last}`, words: `Last picture, ${camera.lastClock}` };
  return { kind: "none" };
}

/**
 * @param {string | null} plate
 * @returns {string | null}
 */
export function platePictureAddress(plate) {
  return plate !== null && /^[0-9a-f]{8,64}$/.test(plate) ? `/api/printer/plate?v=${plate}` : null;
}

/**
 * @param {unknown} details
 * @returns {boolean}
 */
export function printerBusy(details) {
  return isPrinterPage(details) && details.live && (details.doneClock !== null || details.temps.length > 0);
}

/**
 * @param {number} minutes
 * @returns {string}
 */
export function leftWords(minutes) {
  if (minutes < 1) return "under a minute left";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return hours === 0 ? `${rest} min left` : rest === 0 ? `${hours} h left` : `${hours} h ${rest} min left`;
}

/**
 * @param {PrinterPage} page
 * @returns {PrinterWallView}
 */
export function printerWallView(page) {
  /** @type {PrinterWallView} */
  const blank = { tone: "quiet", word: "", percent: "", done: "", sub: "", layers: "", bar: null, name: "", temps: [], errors: [], plate: null };
  if (page.guest) return { ...blank, word: "Printer", sub: guestWords };
  if (page.word === "") return { ...blank, word: page.live ? waitingWord : notConnectedWord, sub: page.why ?? (page.live ? "Waiting for the printer's first report" : "") };
  const layers = page.layer !== null && page.layers !== null && page.layers > 0 ? `Layer ${Math.min(page.layer, page.layers)} of ${page.layers}` : "";
  const stage = page.stage === null ? "" : page.stage.charAt(0).toUpperCase() + page.stage.slice(1);
  return {
    tone: page.tone,
    word: page.word,
    percent: page.percent === null ? "" : `${page.percent}%`,
    done: page.doneClock !== null ? `Done at ${page.doneClock}` : page.endedClock !== null && endedWords.includes(page.word) ? `${page.word} ${page.endedClock}` : "",
    sub: [page.live ? "" : (page.why ?? notConnectedWord), stage, page.doneClock !== null && page.minutesLeft !== null ? leftWords(page.minutesLeft) : ""].filter((one) => one !== "").join(" · "),
    layers,
    bar: layers === "" || page.layer === null || page.layers === null ? null : Math.min(1, Math.max(0, page.layer / page.layers)),
    name: page.name ?? "",
    temps: page.temps.map((temp) => `${temp.what} ${temp.now}° of ${temp.target}°`),
    errors: page.errors,
    plate: page.plate,
  };
}
