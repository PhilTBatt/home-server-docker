// @ts-check
import { chromeSays, createPut, saveText, usbSays } from "./gadgets-put.js";
import { halfTypedWords } from "./half-typed.js";
import { sensorWhen } from "./room-sensors.js";
import { dropWifi, keepWifi, keptWifi } from "./wifi-kept.js";

export const setupName = "gadget-setup.py";
export const notSetUpSays = "Not set up yet.";
export const notHeardSays = "Set up, but not heard from since the hub last started.";
export const offSays = "Switched off, so the hub takes nothing from it.";
export const onForMs = 90_000;
export const onSays = "On.";
export const asleepSays = "Off or asleep.";
export const readingsOffSays = "Its readings are switched off: set SENSORS to on in api/.env on the server, then in ~/docker run docker compose up -d --wait api.";
export const lampOffSays = "Its lamp is switched off: set LIGHTS to on in api/.env on the server, then in ~/docker run docker compose up -d --wait api.";
export const stuckOneSays = "The others still work. Press it a few times to free it. If it stays stuck, unplug the pad and check that key's two wires.";
export const stuckWireSays = "That many at once is more likely a wire than the keys: unplug the pad and look for one that's touching another, or a ground pin.";
export const forgetsSays = "These go onto the Pico. The hub never keeps them, and this page forgets them unless you tick Remember.";
export const unsavedSays = "The file was closed without being saved, so its token is lost.";
export const lookAgainSays = "Still missing. Run the command, then tap Look again.";
export const takenSoon = ["buzz", "rowslow"];
export const followPart = "follow";
export const phoneKind = "oldphone";
export const phonePart = "page";
export const codeEndedSays = "That code has run out. Tap New code.";
export const phoneJoinedSays = "It's joined. You can shut this.";
export const soonSays = "It picks that up within a minute.";
export const restartSays = "Switch it off and on again, or unplug it and plug it back in, and it picks that up.";
export const mostWifiBytes = 32;
export const mostPasswordBytes = 63;
export const buildLessons = /** @type {Record<string, { id: string, number: number, title: string }>} */ ({
  controller: { id: "controller", number: 20, title: "Build the controller" },
  shortcuts: { id: "shortcut-pad", number: 19, title: "Build the shortcut pad" },
  roombox: { id: "room-box", number: 21, title: "Build the room box" },
  filamentbox: { id: "filament-sensor", number: 15, title: "Build the filament box board" },
  doorboard: { id: "door-sensor", number: 16, title: "Build the door board" },
  windowboard: { id: "window-sensor", number: 17, title: "Build the window board, and break it" },
});

export const ownFiles = /** @type {Record<string, { makes: string, holds: string, where: string, steps: string[], more: string }>} */ ({
  camera: {
    makes: "This makes one file, camera_key.h, which goes beside the camera's program on your laptop. Open this page in the laptop's browser and the file lands where you need it.",
    holds: "The file's ready. It holds your Wi-Fi's password and this camera's key, and it's gone from here once you close this.",
    where: "Then, on the laptop",
    steps: [
      "Move camera_key.h into the esp32 folder, beside esp32.ino and eye.h. If there's one there already, replace it.",
      "Plug the camera board in by the USB socket on its base. Open esp32.ino in the Arduino IDE, choose AI Thinker ESP32-CAM as the board, and pick its port.",
      "Press Upload. When it says Hard resetting, the board starts by itself.",
      "Its small red light winks every three seconds once it's ready, and stays on the whole time it's sending. An even blink means it can't reach your Wi-Fi or the hub yet.",
      "Delete camera_key.h from the laptop, and the Arduino IDE's own copy of it (the long version says where). Both have your Wi-Fi's password in them.",
    ],
    more: "The long version, with what to install first and which buttons to press, is docs/drive-cameras.md in the hub's repo.",
  },
  handheld: {
    makes: "This makes one file, home-hub-drive.json, for the console's SD card. The console joins your Wi-Fi by its own settings, so all it needs from here is where the server is.",
    holds: "The file's ready. It holds this console's key, and it's gone from here once you close this.",
    where: "Then, on the SD card",
    steps: [
      "With the console off, put its SD card in a computer. Copy home-hub-drive.json into the card's 3ds/home-hub-drive folder, beside the app. If there's one there already, replace it.",
      "Put the card back in the console, open the Homebrew Launcher and pick Home Hub drive.",
      "Delete home-hub-drive.json from the laptop, and from your phone if you saved it there. Whoever has it can drive the robot and see through its cameras.",
    ],
    more: "The long version, with putting the app on the first time, is docs/drive-3ds.md in the hub's repo.",
  },
});

const onlyAddress = ["handheld"];
const screenGoesOn = ["controller"];
const notHomeSays = "The server's address is four numbers with dots between, and at home it starts 192.168, 10 or 172.";
const stamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const wordShape = /^[a-z]{1,20}$/;
const idShape = /^[a-z0-9-]{1,24}$/;
const versionShape = /^[0-9a-f]{12}$/;
const fileShape = /^(?:[a-z-]{1,40}\.py|camera_key\.h|home-hub-drive\.json)$/;
const codeShape = /^\d{8}$/;
const hostShape = /^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/i;
const mostFile = 200_000;
const panes = ["gadgets-form", "gadgets-add-form", "gadgets-setup-form", "gadgets-put", "gadgets-file", "gadgets-fitted-form", "gadgets-token", "gadgets-phone"];

/**
 * @typedef {{ id: string, name: string, parts: string[], says?: string }} Kind
 * @typedef {{ id: string, name: string, kinds: string[], reads?: boolean }} Part
 * @typedef {{ id: string, name: string, part: string, start: boolean }} Option
 * @typedef {{ id: string, name: string, kind: string | null, says: string }} OldBoard
 * @typedef {{ kinds: Kind[], parts: Part[], options: Option[], rootThere: boolean, sensors?: boolean, lights?: boolean, boards?: OldBoard[] }} PicoReply
 * @typedef {{ what: "done" | "back", version: string, at: string }} Last
 * @typedef {{ runs: string | null, heardAt: string | null, ready: boolean, allowed: number, last: Last | null, board: string | null }} Update
 * @typedef {{ parts?: string[], version?: string, options?: Record<string, boolean>, labels?: Record<string, string>, update?: Update, addedAt?: string, tokenAt?: string }} PicoSide
 * @typedef {{ id: string, name: string, kind: string, heardAt?: string | null } & PicoSide} PicoGadget
 * @typedef {{ change: (method: string, path: string, status: HTMLElement, failed: string, body?: object) => Promise<unknown>, open: (from: HTMLElement | null) => void, close: () => void, reload: (fresh?: boolean) => Promise<unknown>, look: () => Promise<PicoReply | null>, find: (id: string) => PicoGadget | null }} Hands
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
 * @returns {value is string[]}
 */
function isIds(value) {
  return Array.isArray(value) && value.length <= 40 && value.every((one) => typeof one === "string" && wordShape.test(one));
}

/**
 * @param {unknown} value
 * @returns {value is OldBoard}
 */
function isOldBoard(value) {
  return isObject(value) && typeof value.id === "string" && idShape.test(value.id) && isWords(value.name, 40) && isWords(value.says, 200) && (value.kind === null || (typeof value.kind === "string" && wordShape.test(value.kind)));
}

/**
 * @param {unknown} reply
 * @returns {reply is PicoReply}
 */
export function isPicoReply(reply) {
  if (!isObject(reply) || typeof reply.rootThere !== "boolean") return false;
  const { kinds, parts, options } = reply;
  if (!Array.isArray(kinds) || !Array.isArray(parts) || !Array.isArray(options) || [kinds, parts, options].some((list) => list.length > 40)) return false;
  const named = (/** @type {unknown} */ one, /** @type {number} */ most) => isObject(one) && typeof one.id === "string" && wordShape.test(one.id) && isWords(one.name, most);
  const { sensors, lights, boards } = reply;
  if ([sensors, lights].some((one) => one !== undefined && typeof one !== "boolean")) return false;
  if (boards !== undefined && !(Array.isArray(boards) && boards.length <= 40 && boards.every(isOldBoard))) return false;
  return kinds.every((one) => named(one, 40) && isIds(one.parts) && (one.says === undefined || isWords(one.says, 120))) && parts.every((one) => named(one, 40) && isIds(one.kinds) && (one.reads === undefined || typeof one.reads === "boolean")) && options.every((one) => named(one, 120) && typeof one.part === "string" && wordShape.test(one.part) && typeof one.start === "boolean");
}

/**
 * @param {unknown} value
 * @returns {value is Update}
 */
export function isUpdate(value) {
  if (!isObject(value) || typeof value.ready !== "boolean" || typeof value.allowed !== "number" || !Number.isFinite(value.allowed) || value.allowed < 0) return false;
  if (!(value.runs === null || (typeof value.runs === "string" && versionShape.test(value.runs))) || !(value.heardAt === null || isStamp(value.heardAt)) || !(value.board === null || isWords(value.board, 80))) return false;
  const { last } = value;
  return last === null || (isObject(last) && (last.what === "done" || last.what === "back") && typeof last.version === "string" && versionShape.test(last.version) && isStamp(last.at));
}

/**
 * @param {Record<string, unknown>} value
 * @returns {boolean}
 */
export function isPicoSide(value) {
  const { parts, version, options, labels, update, addedAt, tokenAt } = value;
  if (parts !== undefined && !isIds(parts)) return false;
  if (version !== undefined && !(typeof version === "string" && versionShape.test(version))) return false;
  if (options !== undefined && !(isObject(options) && Object.entries(options).length <= 40 && Object.entries(options).every(([id, on]) => wordShape.test(id) && typeof on === "boolean"))) return false;
  if (labels !== undefined && !(isObject(labels) && Object.entries(labels).length <= 256 && Object.values(labels).every((label) => isWords(label, 24)))) return false;
  if (update !== undefined && !isUpdate(update)) return false;
  return [addedAt, tokenAt].every((at) => at === undefined || isStamp(at));
}

/**
 * @param {PicoReply | null} reply
 * @param {string} kind
 * @param {string[]} fitted
 * @returns {boolean}
 */
export function onlyOneFits(reply, kind, fitted) {
  const fits = (reply?.parts ?? []).filter((one) => one.kinds.includes(kind));
  return fits.length === 1 && fitted.length === 1 && fitted[0] === fits[0].id;
}

/**
 * @param {PicoReply | null} reply
 * @param {PicoSide} gadget
 * @returns {boolean}
 */
export function sendsReadings(reply, gadget) {
  return (gadget.parts ?? []).some((id) => reply?.parts.some((one) => one.id === id && (one.reads ?? one.id === "sensors")));
}

/**
 * @param {PicoSide} gadget
 * @returns {boolean}
 */
export function isSetUp(gadget) {
  return gadget.tokenAt === undefined || gadget.tokenAt !== gadget.addedAt;
}

/**
 * @param {PicoGadget} gadget
 * @returns {string | null}
 */
export function lastHeard(gadget) {
  const both = [gadget.heardAt ?? null, gadget.update?.heardAt ?? null].filter((at) => at !== null).sort();
  return both.at(-1) ?? null;
}

/**
 * @param {string} heardAt
 * @param {number} now
 * @returns {string}
 */
export function onLine(heardAt, now) {
  return now - Date.parse(heardAt) < onForMs ? `${onSays} Heard just now` : `${asleepSays} Last heard ${sensorWhen(heardAt, now)}`;
}

/**
 * @param {string[]} names
 * @returns {{ title: string, words: string } | null}
 */
export function stuckView(names) {
  if (names.length === 0) return null;
  if (names.length === 1) return { title: `${names[0]} is stuck down`, words: stuckOneSays };
  return { title: `${names.slice(0, -1).join(", ")} and ${names.at(-1)} are stuck down`, words: names.length > 3 ? stuckWireSays : stuckOneSays };
}

/**
 * @param {string[]} names
 * @returns {HTMLElement[]}
 */
export function stuckBox(names) {
  const view = stuckView(names);
  if (view === null) return [];
  const box = made("div", "gp-update");
  box.append(made("h4", "gp-update-title", view.title), made("p", "small", view.words));
  return [box];
}

/**
 * @param {PicoSide} gadget
 * @param {number} now
 * @returns {string}
 */
export function programLine(gadget, now) {
  const { version, update } = gadget;
  if (version === undefined || !isSetUp(gadget)) return "";
  if (update === undefined || update.runs === null) return `Its newest program is version ${version}.${update?.heardAt == null ? "" : " It hasn't said which one it runs."}`;
  const done = !update.ready && update.last?.what === "done" ? ` Updated ${sensorWhen(update.last.at, now)}.` : "";
  return `Runs version ${update.runs}${update.ready ? "" : ", the newest"}.${done}`;
}

/**
 * @param {PicoSide} gadget
 * @returns {string}
 */
export function boardLine(gadget) {
  const board = gadget.update?.board ?? null;
  return board === null ? "" : `It says it's a ${board.replace(/[.;,\s]+$/, "")}.`;
}

/**
 * @param {PicoSide} gadget
 * @param {number} now
 * @returns {{ title: string, words: string, go: boolean } | null}
 */
export function updateView(gadget, now) {
  const { update } = gadget;
  if (update === undefined || !update.ready) return null;
  if (update.allowed > 0) {
    const minutes = Math.max(1, Math.ceil(update.allowed / 60));
    return { title: "Updating", words: `Waiting for it to fetch the new program, check it and restart. It asks about twice a minute, so if it's asleep, press a button on it. It has ${minutes} ${minutes === 1 ? "minute" : "minutes"} left to start.`, go: false };
  }
  if (update.last?.what === "back") return { title: "Update ready", words: `The last try didn't start, so it went back to the old one by itself (${sensorWhen(update.last.at, now)}). It still works. You can try again.`, go: true };
  return { title: "Update ready", words: "It fetches the new program over Wi-Fi, checks it and restarts, which takes a minute or so. Nothing starts until you tap.", go: true };
}

/**
 * @param {string} text
 * @returns {number}
 */
const bytes = (text) => new TextEncoder().encode(text).length;

/**
 * @param {string} text
 * @returns {boolean}
 */
export function isHomeAddress(text) {
  const parts = text.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) <= 255)) return false;
  const [first, second] = parts.map(Number);
  return first === 10 || (first === 172 && second >= 16 && second <= 31) || (first === 192 && second === 168);
}

/**
 * @param {string} name
 * @param {string} password
 * @param {string} address
 * @param {string} [otherName]
 * @param {string} [otherPassword]
 * @returns {{ wifiName: string, wifiPassword: string, address: string, otherWifiName?: string, otherWifiPassword?: string } | string}
 */
export function setupAsk(name, password, address, otherName = "", otherPassword = "") {
  if (name.trim() === "") return "Type your Wi-Fi's name, exactly as your phone shows it.";
  if (bytes(name) > mostWifiBytes || hidden.test(name)) return "A Wi-Fi's name is up to 32 characters, with nothing hidden in it.";
  if (bytes(password) > mostPasswordBytes || hidden.test(password)) return "A Wi-Fi's password is up to 63 characters, with nothing hidden in it.";
  if (password !== "" && bytes(password) < 8) return "A Wi-Fi's password is at least 8 characters.";
  if (!isHomeAddress(address.trim())) return notHomeSays;
  const home = { wifiName: name, wifiPassword: password, address: address.trim() };
  if (otherName.trim() === "") return otherPassword === "" ? home : "Type the hotspot's name too, or clear its password.";
  if (otherName === name) return "The hotspot has the same name as your Wi-Fi at home. Give one of them another name, or leave the hotspot out.";
  if (bytes(otherName) > mostWifiBytes || hidden.test(otherName)) return "A hotspot's name is up to 32 characters, with nothing hidden in it.";
  if (bytes(otherPassword) > mostPasswordBytes || hidden.test(otherPassword)) return "A hotspot's password is up to 63 characters, with nothing hidden in it.";
  if (otherPassword !== "" && bytes(otherPassword) < 8) return "A hotspot's password is at least 8 characters.";
  return { ...home, otherWifiName: otherName, otherWifiPassword: otherPassword };
}

/**
 * @param {string} address
 * @returns {{ address: string } | string}
 */
export function addressAsk(address) {
  return isHomeAddress(address.trim()) ? { address: address.trim() } : notHomeSays;
}

/**
 * @param {string} kind
 * @returns {string}
 */
export function guideLine(kind) {
  const lesson = buildLessons[kind];
  return lesson === undefined ? "" : `The long version, with the wiring, is the build guide of lesson ${lesson.number} in the circuit studio, ${lesson.title}.`;
}

/**
 * @param {string} kind
 * @returns {(Node | string)[]}
 */
function guideBits(kind) {
  if (Object.hasOwn(ownFiles, kind)) return [ownFiles[kind].more];
  const line = guideLine(kind);
  if (line === "") return [];
  const at = line.indexOf("the build guide of");
  const link = made("a", "", line.slice(at, -1));
  link.href = `circuits.html#guide/${buildLessons[kind].id}`;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return [line.slice(0, at), link, "."];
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

/** @type {Hands | null} */
let hands = null;
/** @type {PicoReply | null} */
let now = null;
/** @type {Map<string, HTMLInputElement>} */
let ticks = new Map();
/** @type {PicoGadget | null} */
let working = null;
/** @type {{ text: string, name: string, saved: boolean, gadget: PicoGadget } | null} */
let file = null;
/** @type {{ gadget: PicoGadget, before: string | undefined, timer: ReturnType<typeof setTimeout> | null } | null} */
let joining = null;
let named = "";
const put = createPut();
/** @type {{ words: string[], steps: Element[] } | null} */
let usual = null;
/** @type {import("./wifi-kept.js").HomeWifi | null} */
let kept = null;

/**
 * @param {import("./wifi-kept.js").HomeWifi | null} wifi
 */
function showKept(wifi) {
  kept = wifi;
  part("gadgets-wifi-kept").hidden = wifi === null;
  part("gadgets-wifi-kept-name").textContent = wifi === null ? "" : `Using the Wi-Fi saved on this phone: ${wifi.wifiName}, with the server at ${wifi.address}.`;
  part("gadgets-wifi-typed").hidden = wifi !== null;
  part("gadgets-address-typed").hidden = wifi !== null;
  part("gadgets-setup-forgets").hidden = wifi !== null;
}

function forgetKept() {
  const status = part("gadgets-setup-status");
  if (!dropWifi()) {
    status.textContent = "This browser wouldn't let go of them. Clear the hub's site data in Chrome's settings.";
    return;
  }
  showKept(null);
  part("gadgets-wifi-remember").hidden = false;
  status.textContent = "Forgotten on this phone. Picos already set up still have them.";
}

/**
 * @param {string} kind
 */
function sayFile(kind) {
  const steps = /** @type {HTMLElement} */ (part("gadgets-file").querySelector(".gp-steps"));
  const lines = [part("gadgets-setup-form").querySelector("p"), part("gadgets-file").querySelector("p"), part("gadgets-file").querySelector("h3"), part("gadgets-setup-forgets")];
  usual ??= { words: lines.map((line) => line?.textContent ?? ""), steps: [...steps.children] };
  const own = Object.hasOwn(ownFiles, kind) ? ownFiles[kind] : null;
  const byPhone = own === null && put.here();
  const words = own === null ? [...usual.words] : [own.makes, own.holds, own.where, usual.words[3]];
  if (byPhone) [words[0], words[3]] = [usbSays, forgetsSays];
  part("gadgets-new-phone").hidden = !byPhone;
  part("gadgets-new-laptop").textContent = byPhone ? "Or do it on a laptop:" : own === null && put.chromeCould() ? chromeSays : "Once for each Pico, on the laptop. Skip this if it has been a gadget before.";
  showKept(byPhone ? keptWifi(setupAsk) : null);
  part("gadgets-wifi-remember").hidden = !byPhone || kept !== null;
  part("gadgets-put-go").hidden = !byPhone;
  part("gadgets-setup-go").className = byPhone ? "rl-button gp-back" : "primary gp-go";
  part("gadgets-setup-go").textContent = byPhone ? "Make a file for a laptop instead" : "Make the file";
  lines.forEach((line, at) => line?.replaceChildren(words[at]));
  steps.replaceChildren(...usual.steps);
  for (const id of ["gadgets-file-bare", "gadgets-file-fit"]) part(id).hidden = !screenGoesOn.includes(kind);
  for (const id of ["gadgets-new-pico", "gadgets-file-trouble"]) part(id).hidden = own !== null;
  if (own !== null) steps.replaceChildren(...own.steps.map((step) => made("li", "", step)));
}

/**
 * @param {string} id
 * @param {string} title
 */
export function showPane(id, title) {
  for (const pane of panes) part(pane).hidden = pane !== id;
  part("gadgets-sheet-title").textContent = title;
  part("gadgets-sheet").scrollTop = 0;
}

/**
 * @param {HTMLElement} box
 * @param {string} kind
 * @param {string[]} fitted
 */
function fillTicks(box, kind, fitted) {
  ticks = new Map();
  box.replaceChildren(...(now?.parts ?? []).filter((one) => one.kinds.includes(kind)).map((one) => {
    const row = made("label", "gp-tick");
    const tick = made("input", "");
    tick.type = "checkbox";
    tick.checked = fitted.includes(one.id);
    ticks.set(one.id, tick);
    row.append(tick, made("span", "", one.name));
    return row;
  }));
}

const ticked = () => [...ticks].filter(([, tick]) => tick.checked).map(([id]) => id);

function kindPicked() {
  const kind = /** @type {HTMLSelectElement} */ (part("gadgets-add-kind")).value;
  const one = now?.kinds.find((each) => each.id === kind);
  const name = /** @type {HTMLInputElement} */ (part("gadgets-add-name"));
  if (name.value === "" || name.value === named) name.value = one?.name ?? "";
  named = one?.name ?? "";
  part("gadgets-add-about").textContent = one?.says ?? "";
  fillTicks(part("gadgets-add-parts"), kind, one?.parts ?? []);
  part("gadgets-add-fitted").hidden = Object.hasOwn(ownFiles, kind) || onlyOneFits(now, kind, one?.parts ?? []);
}

/**
 * @param {HTMLElement | null} from
 */
function showAdd(from) {
  if (now === null) return;
  const box = /** @type {HTMLSelectElement} */ (part("gadgets-add-kind"));
  const name = /** @type {HTMLInputElement} */ (part("gadgets-add-name"));
  const left = name.value.trim() === "" || name.value === named ? null : { kind: box.value, name: name.value };
  box.replaceChildren(...now.kinds.map((kind) => {
    const option = made("option", "", kind.name);
    option.value = kind.id;
    return option;
  }));
  box.value = (now.kinds.find((kind) => kind.id === left?.kind) ?? now.kinds[0])?.id ?? "";
  name.value = left?.name ?? "";
  named = "";
  kindPicked();
  part("gadgets-add-status").textContent = left === null ? "" : halfTypedWords;
  /** @type {HTMLButtonElement} */ (part("gadgets-add-go")).disabled = false;
  showPane("gadgets-add-form", "Add a gadget");
  hands?.open(from);
}

/**
 * @param {SubmitEvent} event
 */
async function addGadget(event) {
  event.preventDefault();
  if (hands === null) return;
  const status = part("gadgets-add-status");
  const kind = /** @type {HTMLSelectElement} */ (part("gadgets-add-kind")).value;
  const name = /** @type {HTMLInputElement} */ (part("gadgets-add-name")).value.replace(/\s+/g, " ").trim();
  if (!isWords(name, 40)) {
    status.textContent = "Give it a name of up to 40 characters.";
    return;
  }
  const go = /** @type {HTMLButtonElement} */ (part("gadgets-add-go"));
  go.disabled = true;
  const reply = await hands.change("POST", "/api/gadgets/pico", status, "Couldn't add it", { kind, name, parts: ticked() });
  if (reply === null) {
    go.disabled = false;
    return;
  }
  status.textContent = "Added. Getting its set-up ready.";
  const added = addedFrom(reply);
  named = /** @type {HTMLInputElement} */ (part("gadgets-add-name")).value;
  await hands.reload(true);
  go.disabled = false;
  if (added === null || !/** @type {HTMLDialogElement} */ (part("gadgets-sheet")).open || part("gadgets-add-form").hidden) return;
  part("gadgets-status").textContent = `Added ${name}.`;
  showSetup(added, null);
}

/**
 * @param {unknown} reply
 * @returns {PicoGadget | null}
 */
function addedFrom(reply) {
  if (!isObject(reply) || !isObject(reply.gadget)) return null;
  const { id, name, kind } = reply.gadget;
  if (typeof id !== "string" || !idShape.test(id) || !isWords(name, 40) || typeof kind !== "string" || !wordShape.test(kind)) return null;
  return { id, name, kind, addedAt: "", tokenAt: "" };
}

/**
 * @param {string} id
 * @param {HTMLButtonElement} from
 */
export async function addAgain(id, from) {
  if (hands === null) return;
  from.disabled = true;
  const reply = await hands.change("POST", "/api/gadgets/pico", part("sensors-status"), "Couldn't add it", { board: id });
  if (reply === null) {
    from.disabled = false;
    return;
  }
  const added = addedFrom(reply);
  await hands.reload(true);
  if (added !== null) showSetup(added, null);
}

const wifiBoxes = ["gadgets-wifi-name", "gadgets-wifi-password", "gadgets-address", "gadgets-other-name", "gadgets-other-password"];

function forgetWifi() {
  for (const id of wifiBoxes) /** @type {HTMLInputElement} */ (part(id)).value = "";
  /** @type {HTMLDetailsElement} */ (part("gadgets-other")).open = false;
  /** @type {HTMLInputElement} */ (part("gadgets-wifi-tick")).checked = false;
  hidePassword(true);
}

function addOtherWifi() {
  const box = made("details", "fold");
  box.id = "gadgets-other";
  const field = (/** @type {string} */ id, /** @type {string} */ words, /** @type {number} */ most) => {
    const label = made("label", "", words);
    label.htmlFor = id;
    const input = made("input", "");
    input.id = id;
    input.type = "text";
    input.maxLength = most;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("autocorrect", "off");
    return [label, input];
  };
  const inside = made("div", "");
  inside.append(
    ...field("gadgets-other-name", "Your hotspot's name", mostWifiBytes),
    ...field("gadgets-other-password", "Your hotspot's password", mostPasswordBytes),
    made("p", "small gp-under", "Your phone's or your laptop's hotspot, on 2.4 GHz. The gadget tries your Wi-Fi at home first, then this one, and goes back home by itself. Leave both empty if it never leaves the house."),
  );
  box.append(made("summary", "", "A second Wi-Fi, for away from home"), inside);
  part("gadgets-wifi-typed").after(box);
}

/**
 * @param {string} says
 */
function dropCode(says) {
  if (joining !== null && joining.timer !== null) clearTimeout(joining.timer);
  joining = null;
  part("gadgets-phone-number").textContent = "";
  part("gadgets-phone-code").hidden = true;
  part("gadgets-phone-status").textContent = says;
}

/**
 * @param {number} seconds
 * @returns {string}
 */
export function codeLasts(seconds) {
  const minutes = Math.max(1, Math.floor(seconds / 60));
  return `It works once, and only for the next ${minutes === 1 ? "minute" : `${minutes} minutes`}.`;
}

/**
 * @param {unknown} reply
 * @returns {reply is { code: string, seconds: number, server?: string }}
 */
export function isPhoneCode(reply) {
  if (!isObject(reply) || typeof reply.code !== "string" || !codeShape.test(reply.code)) return false;
  return typeof reply.seconds === "number" && Number.isFinite(reply.seconds) && reply.seconds > 0 && reply.seconds <= 3600 && (reply.server === undefined || (typeof reply.server === "string" && hostShape.test(reply.server)));
}

/**
 * @param {PicoGadget} gadget
 */
async function newCode(gadget) {
  if (hands === null) return;
  dropCode("Asking for a code.");
  const again = /** @type {HTMLButtonElement} */ (part("gadgets-phone-again"));
  again.hidden = true;
  const mine = { gadget, before: (hands.find(gadget.id) ?? gadget).tokenAt, timer: /** @type {ReturnType<typeof setTimeout> | null} */ (null) };
  joining = mine;
  const reply = await hands.change("POST", `/api/gadgets/${gadget.id}/code`, part("gadgets-phone-status"), "Couldn't get a code");
  if (joining !== mine) return;
  again.hidden = false;
  if (reply === null) {
    joining = null;
    return;
  }
  if (!isPhoneCode(reply)) {
    dropCode("Couldn't get a code: the hub's reply wasn't one.");
    return;
  }
  part("gadgets-phone-number").textContent = `${reply.code.slice(0, 4)} ${reply.code.slice(4)}`;
  part("gadgets-phone-lasts").textContent = codeLasts(reply.seconds);
  part("gadgets-phone-server").textContent = reply.server === undefined ? "https://, then the server's own name, then /old.html" : `https://${reply.server}/old.html`;
  part("gadgets-phone-code").hidden = false;
  mine.timer = setTimeout(() => dropCode(codeEndedSays), reply.seconds * 1000);
}

/**
 * @param {PicoGadget} gadget
 * @param {HTMLElement | null} from
 */
function showPhone(gadget, from) {
  working = gadget;
  part("gadgets-phone-old").hidden = !isSetUp(gadget);
  showPane("gadgets-phone", `Set up ${gadget.name}`);
  hands?.open(from);
  void newCode(gadget);
}

export function phoneJoined() {
  if (joining === null || joining.timer === null) return;
  const found = hands?.find(joining.gadget.id) ?? null;
  if (found === null || found.tokenAt === undefined || found.tokenAt === joining.before) return;
  if (!joining.before) {
    joining.before = found.tokenAt;
    return;
  }
  dropCode(phoneJoinedSays);
  part("gadgets-phone-again").hidden = true;
}

const canMask = () => globalThis.CSS?.supports?.("-webkit-text-security", "disc") === true;

/**
 * @param {boolean} masked
 */
function hidePassword(masked) {
  for (const id of ["gadgets-wifi-password", "gadgets-other-password"]) {
    const box = /** @type {HTMLInputElement} */ (part(id));
    box.classList.toggle("gp-masked", masked);
    box.type = masked && !canMask() ? "password" : "text";
  }
  const show = part("gadgets-wifi-show");
  show.textContent = masked ? "Show the password" : "Hide the password";
  show.setAttribute("aria-pressed", String(!masked));
}

/**
 * @param {boolean} there
 */
function showRoot(there) {
  part("gadgets-setup-noroot").hidden = there;
  part("gadgets-setup-fields").hidden = !there;
}

/**
 * @param {PicoGadget} gadget
 * @param {HTMLElement | null} from
 */
export function showSetup(gadget, from) {
  if (gadget.kind === phoneKind) {
    showPhone(gadget, from);
    return;
  }
  working = gadget;
  file = null;
  forgetWifi();
  part("gadgets-setup-status").textContent = "";
  part("gadgets-setup-again").hidden = !isSetUp(gadget);
  sayFile(gadget.kind);
  /** @type {HTMLDetailsElement} */ (part("gadgets-new-pico")).open = false;
  part("gadgets-setup-wifi").hidden = onlyAddress.includes(gadget.kind);
  part("gadgets-other").hidden = now?.kinds.find((kind) => kind.id === gadget.kind)?.parts.length === 0;
  showRoot(now?.rootThere === true);
  showPane("gadgets-setup-form", `Set up ${gadget.name}`);
  hands?.open(from);
}

async function lookAgain() {
  const status = part("gadgets-setup-status");
  const look = /** @type {HTMLButtonElement} */ (part("gadgets-root-again"));
  look.disabled = true;
  const found = await hands?.look();
  look.disabled = false;
  if (found == null) {
    status.textContent = "Couldn't reach the API.";
    return;
  }
  showRoot(found.rootThere);
  status.textContent = found.rootThere ? "" : lookAgainSays;
}

/**
 * @param {PicoGadget} gadget
 */
function askNow(gadget) {
  const value = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (part(id)).value;
  const ask = onlyAddress.includes(gadget.kind) ? addressAsk(value("gadgets-address")) : setupAsk(kept?.wifiName ?? value("gadgets-wifi-name"), kept?.wifiPassword ?? value("gadgets-wifi-password"), kept?.address ?? value("gadgets-address"), value("gadgets-other-name"), value("gadgets-other-password"));
  if (typeof ask === "string") {
    part("gadgets-setup-status").textContent = ask;
    return null;
  }
  if ("wifiPassword" in ask && ask.wifiPassword === "" && !window.confirm("No password? Leave it empty only if your Wi-Fi really has none.")) return null;
  if ("otherWifiPassword" in ask && ask.otherWifiPassword === "" && !window.confirm("No password for the hotspot? Leave it empty only if it really has none.")) return null;
  return ask;
}

/**
 * @param {SubmitEvent} event
 */
function setUp(event) {
  event.preventDefault();
  if (hands === null || working === null || part("gadgets-setup-fields").hidden) return;
  const ask = askNow(working);
  if (ask === null) return;
  if (part("gadgets-put-go").hidden || event.submitter?.id === "gadgets-setup-go") void makeFile(working, ask);
  else putFile(working, ask);
}

/**
 * @param {unknown} reply
 * @returns {reply is { name: string, text: string }}
 */
function isFile(reply) {
  return isObject(reply) && typeof reply.name === "string" && fileShape.test(reply.name) && typeof reply.text === "string" && reply.text !== "" && reply.text.length <= mostFile;
}

const notFile = "Couldn't make the file: the hub's reply wasn't one.";

/**
 * @param {PicoGadget} gadget
 * @param {{ address: string, wifiName?: string, wifiPassword?: string }} ask
 */
function putFile(gadget, ask) {
  const given = hands;
  if (given === null) return;
  const keep = kept === null && /** @type {HTMLInputElement} */ (part("gadgets-wifi-tick")).checked;
  forgetWifi();
  part("gadgets-setup-status").textContent = "";
  showPane("gadgets-put", `Set up ${gadget.name}`);
  void put.start({
    mint: async () => {
      const status = part("gadgets-setup-status");
      const reply = await given.change("POST", `/api/gadgets/${gadget.id}/setup`, status, "Couldn't make its program", ask);
      if (reply === null) return status.textContent ?? "";
      if (!isFile(reply)) return notFile;
      if (working !== gadget) {
        sayLost(gadget);
        return "";
      }
      file = { name: reply.name, text: reply.text, saved: false, gadget };
      await given.reload();
      return file;
    },
    put: () => {
      if (file !== null) file.saved = true;
      part("gadgets-status").textContent = "";
    },
    joined: () => {
      if (keep && ask.wifiName !== undefined && ask.wifiPassword !== undefined) keepWifi({ wifiName: ask.wifiName, wifiPassword: ask.wifiPassword, address: ask.address });
    },
    find: () => given.find(gadget.id),
    heard: lastHeard,
    reload: () => given.reload(),
  });
}

/**
 * @param {PicoGadget} gadget
 * @param {object} ask
 */
async function makeFile(gadget, ask) {
  if (hands === null) return;
  const status = part("gadgets-setup-status");
  const go = /** @type {HTMLButtonElement} */ (part("gadgets-setup-go"));
  go.disabled = true;
  const reply = await hands.change("POST", `/api/gadgets/${gadget.id}/setup`, status, "Couldn't make the file", ask);
  go.disabled = false;
  if (working !== gadget || part("gadgets-setup-form").hidden) {
    if (reply !== null) sayLost(gadget);
    return;
  }
  if (reply === null) {
    const found = await hands.look();
    if (found !== null && working === gadget) showRoot(found.rootThere);
    return;
  }
  forgetWifi();
  if (!isFile(reply)) {
    status.textContent = notFile;
    return;
  }
  file = { name: reply.name, text: reply.text, saved: false, gadget };
  part("gadgets-file-saved").textContent = "";
  part("gadgets-file-guide").replaceChildren(...guideBits(gadget.kind));
  part("gadgets-file-save").textContent = `Save ${file.name}`;
  showPane("gadgets-file", `${gadget.name}'s file`);
  await hands.reload();
}

/**
 * @param {PicoGadget} gadget
 */
function sayLost(gadget) {
  part("gadgets-status").textContent = `${unsavedSays} Tap Set it up again on ${gadget.name}.`;
}

function saveFile() {
  if (file === null) return;
  saveText(file.text, file.name);
  file.saved = true;
  part("gadgets-status").textContent = "";
  part("gadgets-file-saved").textContent = `Saved ${file.name} where this browser keeps its downloads.`;
}

/**
 * @param {PicoGadget} gadget
 * @param {HTMLElement | null} from
 */
function showFitted(gadget, from) {
  working = gadget;
  fillTicks(part("gadgets-fitted-parts"), gadget.kind, gadget.parts ?? []);
  part("gadgets-fitted-status").textContent = "";
  showPane("gadgets-fitted-form", `What's fitted on ${gadget.name}`);
  hands?.open(from);
}

/**
 * @param {SubmitEvent} event
 */
async function saveFitted(event) {
  event.preventDefault();
  if (hands === null || working === null) return;
  const gadget = working;
  const parts = ticked();
  const same = parts.length === (gadget.parts ?? []).length && parts.every((one) => gadget.parts?.includes(one));
  if (!same) {
    const go = /** @type {HTMLButtonElement} */ (part("gadgets-fitted-go"));
    go.disabled = true;
    const done = await hands.change("PUT", `/api/gadgets/${gadget.id}/parts`, part("gadgets-fitted-status"), "Couldn't save it", { parts });
    go.disabled = false;
    if (done === null) return;
    part("gadgets-status").textContent = isSetUp(gadget) ? `Saved what's fitted on ${gadget.name}. Its program changes with it, so an update follows: tap Update now when it says Update ready.` : `Saved what's fitted on ${gadget.name}.`;
  }
  if (working === gadget && !part("gadgets-fitted-form").hidden) hands.close();
  await hands.reload();
}

/**
 * @param {PicoGadget} gadget
 * @param {HTMLButtonElement} from
 */
async function startUpdate(gadget, from) {
  if (hands === null) return;
  from.disabled = true;
  const done = await hands.change("POST", `/api/gadgets/${gadget.id}/update`, part("gadgets-status"), "Couldn't start it");
  from.disabled = false;
  if (done !== null) part("gadgets-status").textContent = `${gadget.name} may update now.`;
  await hands.reload();
}

/**
 * @param {PicoGadget} gadget
 * @param {number} at
 * @returns {HTMLElement | null}
 */
export function updateBox(gadget, at) {
  const view = updateView(gadget, at);
  if (view === null) return null;
  const box = made("div", "gp-update");
  box.append(made("h4", "gp-update-title", view.title), made("p", "small", view.words));
  if (view.go) {
    const go = made("button", "primary", "Update now");
    go.type = "button";
    go.setAttribute("aria-label", `Update ${gadget.name} now`);
    go.addEventListener("click", () => void startUpdate(gadget, go));
    box.append(go);
  }
  return box;
}

/**
 * @param {boolean} on
 * @returns {HTMLElement}
 */
export function readingsLine(on) {
  if (!on) return made("p", "small", readingsOffSays);
  const line = made("p", "small");
  const link = made("a", "", "House, under Sensors");
  link.href = "#room/sensors";
  line.append("What it reads is on ", link, ".");
  return line;
}

/**
 * @param {PicoReply | null} reply
 * @param {PicoSide} gadget
 * @returns {HTMLElement[]}
 */
export function lampLines(reply, gadget) {
  if (reply?.lights === undefined || !gadget.parts?.includes("light")) return [];
  if (!reply.lights) return [made("p", "small", lampOffSays)];
  const line = made("p", "small");
  const link = made("a", "", "House, under Lights");
  link.href = "#room/lights";
  line.append("Its lamp is one of the lights in ", link, ".");
  return [line];
}

/**
 * @param {PicoGadget} gadget
 * @returns {HTMLElement[]}
 */
export function optionRows(gadget) {
  const has = (now?.options ?? []).filter((option) => gadget.options !== undefined && Object.hasOwn(gadget.options, option.id) && (gadget.parts === undefined || gadget.parts.includes(option.part)));
  if (has.length === 0) return [];
  return [made("h4", "quiet-label", "Options"), ...has.map((option) => {
    const row = made("label", "gp-tick");
    const tick = made("input", "");
    tick.type = "checkbox";
    tick.checked = gadget.options?.[option.id] === true;
    tick.addEventListener("change", () => void setOption(gadget, option, tick));
    row.append(tick, made("span", "", option.name));
    return row;
  })];
}

/**
 * @param {PicoGadget} gadget
 * @param {Option} option
 * @param {HTMLInputElement} tick
 */
async function setOption(gadget, option, tick) {
  if (hands === null) return;
  const on = tick.checked;
  tick.disabled = true;
  const done = await hands.change("PUT", `/api/gadgets/${gadget.id}/options`, part("gadgets-status"), "Couldn't change it", { [option.id]: on });
  tick.disabled = false;
  if (done === null) tick.checked = !on;
  else part("gadgets-status").textContent = `Saved for ${gadget.name}. ${takenSoon.includes(option.id) || option.part === followPart || option.part === phonePart ? soonSays : restartSays}`;
  await hands.reload();
}

/**
 * @param {PicoGadget} gadget
 * @returns {HTMLButtonElement[]}
 */
export function picoActs(gadget) {
  const act = (/** @type {string} */ text, /** @type {string} */ label, /** @type {(from: HTMLElement) => void} */ tapped) => {
    const one = made("button", "rl-button", text);
    one.type = "button";
    one.setAttribute("aria-label", label);
    one.setAttribute("aria-haspopup", "dialog");
    one.addEventListener("click", () => tapped(one));
    return one;
  };
  const setup = act(isSetUp(gadget) ? "Set it up again" : "Set it up", `Set up ${gadget.name}`, (from) => showSetup(gadget, from));
  if (!isSetUp(gadget)) setup.className = "primary gp-setup";
  if (Object.hasOwn(ownFiles, gadget.kind)) return [setup];
  const fitted = act("What's fitted", `Change what's fitted on ${gadget.name}`, (from) => showFitted(gadget, from));
  const single = onlyOneFits(now, gadget.kind, gadget.parts ?? []);
  return single ? [setup] : [setup, fitted];
}

/**
 * @param {PicoReply | null} reply
 */
export function picoNow(reply) {
  now = reply;
}

export function forgetPico() {
  const lost = file !== null && !file.saved ? file.gadget : null;
  file = null;
  working = null;
  put.stop();
  dropCode("");
  forgetWifi();
  part("gadgets-file-saved").textContent = "";
  part("gadgets-setup-status").textContent = "";
  if (lost !== null) sayLost(lost);
}

/**
 * @param {Hands} given
 */
export function wirePico(given) {
  hands = given;
  addOtherWifi();
  put.wire();
  part("gadgets-wifi-forget").addEventListener("click", forgetKept);
  part("gadgets-add").addEventListener("click", () => showAdd(part("gadgets-add")));
  part("gadgets-add-kind").addEventListener("change", kindPicked);
  part("gadgets-add-form").addEventListener("submit", (event) => void addGadget(/** @type {SubmitEvent} */ (event)));
  part("gadgets-setup-form").addEventListener("submit", (event) => setUp(/** @type {SubmitEvent} */ (event)));
  part("gadgets-wifi-show").addEventListener("click", () => hidePassword(!part("gadgets-wifi-password").classList.contains("gp-masked")));
  part("gadgets-root-again").addEventListener("click", () => void lookAgain());
  part("gadgets-file-save").addEventListener("click", saveFile);
  part("gadgets-phone-again").addEventListener("click", () => {
    if (working !== null) void newCode(working);
  });
  part("gadgets-fitted-form").addEventListener("submit", (event) => void saveFitted(/** @type {SubmitEvent} */ (event)));
}
