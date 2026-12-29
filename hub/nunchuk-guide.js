// @ts-check

/**
 * @typedef {"robot" | "menus" | "music" | "lights" | "game" | "turn" | "pointer" | "app"} HandSet
 * @typedef {"auto" | "menus" | "music" | "lights" | "pointer"} Pin
 * @typedef {"tilt" | "stick"} Steer
 * @typedef {"none" | "next-set" | "stop" | "home" | "menu" | "play-pause" | "lights"} ExtraDo
 * @typedef {{ gpio: number, does: ExtraDo, pressedMs: number | null }} ExtraSeen
 * @typedef {{ pin: Pin, steer: Steer, set: HandSet, driving: boolean, heardMs: number | null, usedMs: number | null, does: { on: string, does: string }[], music: boolean, lights?: boolean, pointer: boolean, said: { text: string, ok: boolean } | null, sightMs: number | null, extras?: ExtraSeen[] }} HandNow
 */

export const handPath = "/api/drive/hand";
export const heardLatelyMs = 2000;
export const setNames = /** @type {const} */ ({ robot: "The robot", menus: "The wall's menus", music: "Music", lights: "The lights", game: "The game", turn: "Turn it", pointer: "The wall's pointer", app: "The hub app" });
export const pinNames = /** @type {const} */ ({ auto: "Follow the screen", menus: "Menus", music: "Music", lights: "Lights", pointer: "Pointer" });
export const extraNames = /** @type {const} */ ({ none: "Nothing yet", "next-set": "Change control set", stop: "Stop everything", home: "Go home", menu: "The menu", "play-pause": "Play or pause", lights: "Lights on or off" });
export const boardPins = /** @type {Readonly<Record<number, number>>} */ ({ 9: 12, 10: 14, 13: 17, 14: 19 });

/** @param {unknown} value @returns {value is Record<string, unknown>} */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);
/** @param {unknown} value @returns {boolean} */
const msOrNone = (value) => value === null || typeof value === "number";

/** @param {unknown} value @returns {value is HandNow} */
export function isHandNow(value) {
  if (!isObject(value) || typeof value.pin !== "string" || typeof value.set !== "string" || !Object.hasOwn(pinNames, value.pin) || !Object.hasOwn(setNames, value.set)) return false;
  if (value.steer !== "tilt" && value.steer !== "stick") return false;
  if (!msOrNone(value.heardMs) || !msOrNone(value.usedMs) || !msOrNone(value.sightMs) || typeof value.driving !== "boolean" || typeof value.music !== "boolean" || typeof value.pointer !== "boolean") return false;
  if (value.said !== null && !(isObject(value.said) && typeof value.said.text === "string" && typeof value.said.ok === "boolean")) return false;
  if (value.extras !== undefined && !(Array.isArray(value.extras) && value.extras.every((one) => isObject(one) && typeof one.gpio === "number" && typeof one.does === "string" && Object.hasOwn(extraNames, one.does) && msOrNone(one.pressedMs)))) return false;
  return Array.isArray(value.does) && value.does.every((one) => isObject(one) && typeof one.on === "string" && typeof one.does === "string");
}

/** @param {HandNow | null} now @returns {boolean} */
export const heardLately = (now) => now !== null && now.heardMs !== null && now.heardMs < heardLatelyMs;

/** @param {HandNow | null} now @returns {boolean} */
export const usedLately = (now) => now !== null && now.usedMs !== null && now.usedMs < heardLatelyMs;

/** @param {Pick<HandNow, "music" | "lights" | "pointer">} now @returns {Pin[]} */
export function pinsFor({ music, lights, pointer }) {
  return ["auto", "menus", .../** @type {Pin[]} */ (music ? ["music"] : []), .../** @type {Pin[]} */ (lights === true ? ["lights"] : []), .../** @type {Pin[]} */ (pointer ? ["pointer"] : [])];
}

/** @param {HTMLElement} list @param {HandNow["does"]} does */
export function drawGuide(list, does) {
  const key = JSON.stringify(does);
  if (list.dataset.key === key) return;
  list.dataset.key = key;
  list.replaceChildren(...does.flatMap((one) => {
    const name = document.createElement("dt");
    const says = document.createElement("dd");
    name.textContent = one.on;
    says.textContent = one.does;
    return [name, says];
  }));
}
