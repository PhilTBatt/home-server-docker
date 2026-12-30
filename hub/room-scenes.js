// @ts-check
import { within } from "./kept.js";
import { clearActed, clearLoad, sayActed, sayLoad } from "./load-line.js";
import { isLightsReply, lightColours, lightTitle, loadLights } from "./room-lights.js";

export const damagedWords = "The file your scenes are in is damaged, so only the built-in ones show and none can be saved. It's been left as it is: to start again, forget Your room scenes under What the hub knows about me.";
export const scenesGuestSays = "Scenes are hidden while the hub's in guest mode.";
export const scenesLockedSays = "Scenes wait while the hub's locked down. The lights still work.";
export const scenesMost = 20;
export const sceneAskMs = 15_000;
export const sceneSetMs = 30_000;
export const nameSays = "Give it a name of one to three words, letters and numbers only.";
export const unsavedSays = "What you'd put in is still here. It isn't saved yet.";
export const sinceSays = "That's saved. What you've changed since isn't yet.";
export const openAgainSays = "What you'd put in is still here: open it again to save it.";
export const noLightsSays = "Couldn't read the lights just now. Close this and open it again to try: what you've put in is kept.";

/**
 * @typedef {{ target: string, on: boolean, brightness?: number, warmth?: number, colour?: string }} SceneLight
 * @typedef {{ id: string, on: boolean }} SceneTv
 * @typedef {{ play: string | null, device: string | null, volume: number | null }} SceneMusic
 * @typedef {{ id: string, name: string, builtIn: boolean, changed: boolean, lights: SceneLight[], tv: SceneTv | null, music: SceneMusic | null }} Scene
 * @typedef {{ name: string, lights: SceneLight[], tv: string, music: string, link: string, device: string, volume: string }} SceneForm
 * @typedef {{ scenes: Scene[], most: number, tvs: { id: string, name: string }[], parts: { lights: boolean, tv: boolean, music: boolean }, guest?: boolean, damaged?: true }} ScenesReply
 * @typedef {import("./room-lights.js").Light} Light
 * @typedef {ReturnType<typeof import("./sheets.js").createSheets>} Sheets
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
 * @param {number} least
 * @param {number} most
 * @returns {boolean}
 */
function wholeIn(value, least, most) {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+){0,3}$/;
const namePattern = /^[a-z0-9]+(?: [a-z0-9]+){0,3}$/;
const targetPattern = /^[a-z0-9]+(?:[ -][a-z0-9]+){0,2}$/;

/**
 * @param {unknown} value
 * @returns {value is SceneLight}
 */
export function isSceneLight(value) {
  if (!isObject(value) || typeof value.target !== "string" || !targetPattern.test(value.target) || typeof value.on !== "boolean") return false;
  if (value.brightness !== undefined && !wholeIn(value.brightness, 1, 100)) return false;
  if (value.warmth !== undefined && !wholeIn(value.warmth, 0, 100)) return false;
  return value.colour === undefined || (typeof value.colour === "string" && lightColours.includes(value.colour));
}

/**
 * @param {unknown} value
 * @returns {value is Scene}
 */
export function isScene(value) {
  if (!isObject(value) || typeof value.id !== "string" || !idPattern.test(value.id) || typeof value.name !== "string" || !namePattern.test(value.name) || value.name.length > 24) return false;
  if (typeof value.builtIn !== "boolean" || typeof value.changed !== "boolean" || !Array.isArray(value.lights) || value.lights.length > 20 || !value.lights.every(isSceneLight)) return false;
  if (value.tv !== null && !(isObject(value.tv) && typeof value.tv.id === "string" && idPattern.test(value.tv.id) && typeof value.tv.on === "boolean")) return false;
  if (value.music === null) return true;
  const music = value.music;
  if (!isObject(music)) return false;
  if (music.play !== null && !(typeof music.play === "string" && /^spotify:(?:playlist|album):[A-Za-z0-9]{22}$/.test(music.play))) return false;
  if (music.device !== null && !(typeof music.device === "string" && music.device.length <= 40)) return false;
  return music.volume === null || wholeIn(music.volume, 0, 100);
}

/**
 * @param {unknown} reply
 * @returns {reply is ScenesReply}
 */
export function isScenesReply(reply) {
  if (!isObject(reply) || !Array.isArray(reply.scenes) || reply.scenes.length > scenesMost || !reply.scenes.every(isScene)) return false;
  if ([reply.guest, reply.damaged].some((one) => one !== undefined && one !== true)) return false;
  if (!wholeIn(reply.most, 1, 50)) return false;
  if (!Array.isArray(reply.tvs) || reply.tvs.length > 6 || !reply.tvs.every((tv) => isObject(tv) && typeof tv.id === "string" && idPattern.test(tv.id) && typeof tv.name === "string" && namePattern.test(tv.name))) return false;
  const parts = reply.parts;
  return isObject(parts) && typeof parts.lights === "boolean" && typeof parts.tv === "boolean" && typeof parts.music === "boolean";
}

/**
 * @param {{ on: boolean, brightness?: number | null, warmth?: number | null, colour?: string | null }} light
 * @returns {string}
 */
export function lookWords(light) {
  if (!light.on) return "Off";
  const look = typeof light.colour === "string" && light.colour !== "other" ? light.colour : typeof light.warmth === "number" ? (light.warmth >= 67 ? "warm" : light.warmth <= 33 ? "cool" : "white") : "";
  return ["On", ...(typeof light.brightness === "number" ? [`${light.brightness}%`] : []), ...(look === "" ? [] : [look])].join(", ");
}

/**
 * @param {Scene} scene
 * @returns {string}
 */
export function sceneLine(scene) {
  const lights = scene.lights.length === 0 ? [] : [scene.lights.length === 1 ? "1 light setting" : `${scene.lights.length} light settings`];
  const tv = scene.tv === null ? [] : [`${scene.tv.id === "projector" ? "the projector" : `the ${scene.tv.id.replace(/-/g, " ")} TV`} ${scene.tv.on ? "on" : "off"}`];
  const music = scene.music === null ? [] : [scene.music.play === null ? "music paused" : "music"];
  return [...lights, ...tv, ...music].join(", ");
}

/**
 * @param {Light} light
 * @returns {SceneLight}
 */
export function capture(light) {
  if (light.on !== true) return { target: light.id, on: false };
  return { target: light.id, on: true, ...(typeof light.brightness === "number" ? { brightness: light.brightness } : {}), ...(typeof light.colour === "string" && lightColours.includes(light.colour) ? { colour: light.colour } : typeof light.warmth === "number" ? { warmth: light.warmth } : {}) };
}

/**
 * @param {SceneForm} form
 * @returns {{ name: string, lights: SceneLight[], tv: SceneTv | null, music: SceneMusic | null } | string}
 */
export function sceneAsk(form) {
  const name = form.name.replace(/\s+/g, " ").trim().toLowerCase();
  if (!/^[a-z0-9]+(?: [a-z0-9]+){0,2}$/.test(name) || name.length > 24) return nameSays;
  const tv = form.tv === "" ? null : { id: form.tv.replace(/:(?:on|off)$/, ""), on: form.tv.endsWith(":on") };
  /** @type {SceneMusic | null} */
  let music = null;
  if (form.music !== "") {
    const link = form.link.trim();
    if (form.music === "play" && !/^(?:https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(?:playlist|album)\/[A-Za-z0-9]{22}(?:\?\S*)?|spotify:(?:playlist|album):[A-Za-z0-9]{22})$/.test(link)) return "Paste a Spotify playlist or album link: in Spotify, Share, then Copy link.";
    if (form.device.trim() !== "" && !/^[\p{L}\p{N}][\p{L}\p{N} '’_.-]{0,39}$/u.test(form.device.trim())) return "The device's name can only have letters, numbers, spaces and ' _ . - in it. Leave it empty to use the one Spotify is playing on.";
    const volume = form.volume.trim();
    if (volume !== "" && !(/^\d{1,3}$/.test(volume) && Number(volume) <= 100)) return "The volume is a number from 0 to 100, or leave it empty.";
    music = { play: form.music === "play" ? link.replace(/\?\S*$/, "") : null, device: form.device.trim() === "" ? null : form.device.trim(), volume: volume === "" ? null : Number(volume) };
  }
  if (form.lights.length === 0 && tv === null && music === null) return "Pick at least one thing for it to set.";
  return { name, lights: form.lights, tv, music };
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
 * @param {string} id
 * @returns {HTMLInputElement}
 */
function box(id) {
  return /** @type {HTMLInputElement} */ (part(id));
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
 * @param {string | null} play
 * @returns {string | null}
 */
const musicId = (play) => (play === null ? null : (/(playlist|album)[:/]([A-Za-z0-9]{22})/.exec(play)?.slice(1).join(":") ?? play));

/**
 * @param {Scene} scene
 * @param {{ name: string, lights: SceneLight[], tv: SceneTv | null, music: SceneMusic | null }} asked
 * @returns {boolean}
 */
export function isSameScene(scene, asked) {
  const plain = (/** @type {{ name: string, lights: SceneLight[], tv: SceneTv | null, music: SceneMusic | null }} */ one) => JSON.stringify([one.name, one.lights.map((light) => [light.target, light.on, light.brightness ?? null, light.warmth ?? null, light.colour ?? null].join(" ")).sort(), one.tv === null ? null : [one.tv.id, one.tv.on], one.music === null ? null : [musicId(one.music.play), one.music.device, one.music.volume]]);
  return plain(scene) === plain(asked);
}

/** @type {ScenesReply | null} */
let latest = null;
/** @type {Map<string, SceneForm>} */
const drafts = new Map();
let opened = "";
/** @type {string | null} */
let setting = null;
let sets = 0;
/** @type {Scene | null} */
let editing = null;
/** @type {Map<string, SceneLight>} */
let choices = new Map();
/** @type {Sheets | null} */
let sheets = null;

/**
 * @param {string} value
 * @param {string} words
 * @param {boolean} [picked]
 * @returns {HTMLOptionElement}
 */
function option(value, words, picked = false) {
  const made = document.createElement("option");
  made.value = value;
  made.textContent = words;
  made.selected = picked;
  return made;
}

/**
 * @param {Scene} scene
 */
async function setScene(scene) {
  if (setting === scene.id) return;
  const status = part("scenes-status");
  sets += 1;
  const mine = sets;
  setting = scene.id;
  status.textContent = `Setting ${scene.name}...`;
  const say = (/** @type {string} */ words) => {
    if (mine !== sets) return;
    setting = null;
    sayActed(status, latest?.guest === true ? "" : words);
  };
  const signal = within(sceneSetMs);
  try {
    const response = await fetch(`/api/scenes/${encodeURIComponent(scene.id)}/set`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    say(response.ok && isObject(reply) && typeof reply.said === "string" ? reply.said.slice(0, 240) : `Couldn't set it: ${errorText(reply, response.status)}.`);
  } catch {
    say(signal.aborted ? "The hub took too long to answer. Look at the room before you try again." : "Couldn't reach the API.");
  }
  if (latest?.parts.lights === true) await loadLights();
}

/**
 * @param {string} target
 * @param {SceneLight | undefined} saved
 * @param {Light | undefined} now
 * @param {SceneLight | undefined} picked
 * @returns {HTMLElement}
 */
function lightChoice(target, saved, now, picked) {
  const row = document.createElement("label");
  row.className = "rs-choice";
  const words = document.createElement("span");
  words.textContent = lightTitle(target.replace(/-/g, " "));
  const pick = document.createElement("select");
  pick.setAttribute("aria-label", `${lightTitle(target.replace(/-/g, " "))} in this scene`);
  pick.append(option("leave", "Leave alone", picked === undefined));
  if (saved !== undefined) pick.append(option("kept", `As saved: ${lookWords(saved)}`, picked === saved));
  if (picked !== undefined && picked !== saved && picked.on) pick.append(option("picked", `As you picked: ${lookWords(picked)}`, true));
  pick.append(option("off", "Off", picked !== undefined && picked !== saved && !picked.on));
  if (now !== undefined && now.answering) pick.append(option("now", `As it is now: ${lookWords({ on: now.on === true, brightness: now.brightness, warmth: now.warmth, colour: now.colour })}`));
  if (picked !== undefined) choices.set(target, picked);
  pick.addEventListener("change", () => {
    if (pick.value === "leave") choices.delete(target);
    else if (pick.value === "off") choices.set(target, { target, on: false });
    else if (pick.value === "now" && now !== undefined) choices.set(target, capture(now));
    else if (pick.value === "picked" && picked !== undefined) choices.set(target, picked);
    else if (saved !== undefined) choices.set(target, saved);
  });
  row.append(words, pick);
  return row;
}

/** @returns {SceneForm} */
function formNow() {
  return { name: box("scene-name").value, lights: [...choices.values()], tv: /** @type {HTMLSelectElement} */ (part("scene-tv")).value, music: /** @type {HTMLSelectElement} */ (part("scene-music")).value, link: box("scene-link").value, device: box("scene-device").value, volume: box("scene-volume").value };
}

function showMusic() {
  const music = /** @type {HTMLSelectElement} */ (part("scene-music")).value;
  part("scene-play").hidden = music === "";
  part("scene-link-box").hidden = music !== "play";
  part("scene-music-note").hidden = music === "" && latest?.parts.music === true;
}

const draftKey = () => editing?.id ?? "";

/**
 * @param {SceneForm} form
 * @returns {string}
 */
const markOf = (form) => JSON.stringify({ ...form, lights: [...form.lights].sort((one, other) => (one.target < other.target ? -1 : 1)) });

function keepDraft() {
  const form = formNow();
  if (markOf(form) === opened) drafts.delete(draftKey());
  else drafts.set(draftKey(), form);
}

/**
 * @param {Scene | null} scene
 * @param {HTMLElement} from
 */
async function openSheet(scene, from) {
  if (latest === null || sheets === null) return;
  editing = scene;
  choices = new Map();
  part("scene-sheet-title").textContent = scene === null ? "New scene" : `Change ${scene.name}`;
  const name = box("scene-name");
  name.value = scene?.name ?? "";
  name.disabled = scene?.builtIn === true;
  part("scene-form-status").textContent = "";
  part("scene-name-note").textContent = "";
  const remove = part("scene-remove");
  remove.hidden = scene === null || (scene.builtIn && !scene.changed);
  remove.textContent = scene?.builtIn === true ? "Put it back as it came" : "Remove this scene";
  const tv = /** @type {HTMLSelectElement} */ (part("scene-tv"));
  const tvNow = scene?.tv == null ? "" : `${scene.tv.id}:${scene.tv.on ? "on" : "off"}`;
  tv.replaceChildren(option("", "No TV", tvNow === ""), ...latest.tvs.flatMap((one) => [option(`${one.id}:on`, `${lightTitle(one.name)}: switch on`, tvNow === `${one.id}:on`), option(`${one.id}:off`, `${lightTitle(one.name)}: switch off`, tvNow === `${one.id}:off`)]));
  if (tvNow !== "" && tv.value !== tvNow) tv.append(option(tvNow, `${tvNow.replace(/-/g, " ").replace(":", ": switch ")} (not set up now)`, true));
  part("scene-tv-note").textContent = latest.parts.tv ? "The hub can switch a TV on or off, not pick its input or an app." : "The TVs aren't switched on in settings, so a scene skips its TV.";
  const music = /** @type {HTMLSelectElement} */ (part("scene-music"));
  music.value = scene?.music == null ? "" : scene.music.play === null ? "pause" : "play";
  box("scene-link").value = scene?.music?.play ?? "";
  box("scene-device").value = scene?.music?.device ?? "";
  box("scene-volume").value = scene?.music?.volume == null ? "" : String(scene.music.volume);
  part("scene-music-note").textContent = latest.parts.music ? "Leave the device empty to use the one Spotify is playing on." : "Spotify isn't switched on in settings, so a scene skips its music.";
  const list = part("scene-lights");
  const saved = scene?.lights ?? [];
  list.replaceChildren(...saved.map((one) => lightChoice(one.target, one, undefined, one)));
  opened = markOf(formNow());
  const draft = drafts.get(draftKey());
  if (draft !== undefined) {
    if (scene?.builtIn !== true) name.value = draft.name;
    if (draft.tv !== "" && ![...tv.options].some((one) => one.value === draft.tv)) tv.append(option(draft.tv, `${draft.tv.replace(/-/g, " ").replace(":", ": switch ")} (not set up now)`));
    tv.value = draft.tv;
    music.value = draft.music;
    box("scene-link").value = draft.link;
    box("scene-device").value = draft.device;
    box("scene-volume").value = draft.volume;
    choices = new Map(draft.lights.map((one) => [one.target, saved.find((was) => JSON.stringify(was) === JSON.stringify(one)) ?? one]));
    const kept = choices;
    list.replaceChildren(...[...new Set([...saved, ...draft.lights].map((one) => one.target))].map((target) => lightChoice(target, saved.find((one) => one.target === target), undefined, kept.get(target))));
    part("scene-form-status").textContent = unsavedSays;
  }
  showMusic();
  part("scene-lights-note").textContent = latest.parts.lights ? "" : "The lights aren't switched on in settings, so a scene skips its lights.";
  sheets.open(/** @type {HTMLDialogElement} */ (part("scene-sheet")), from);
  if (!latest.parts.lights) return;
  try {
    const response = await fetch("/api/lights", { signal: within(sceneAskMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok || !isLightsReply(reply) || editing !== scene) {
      if (editing === scene) part("scene-lights-note").textContent = noLightsSays;
      return;
    }
    const picked = choices;
    choices = new Map();
    const known = reply.lights.map((light) => light.id);
    list.replaceChildren(...saved.filter((one) => !known.includes(one.target)).map((one) => lightChoice(one.target, one, undefined, picked.get(one.target))), ...reply.lights.map((light) => lightChoice(light.id, saved.find((one) => one.target === light.id), light, picked.get(light.id))));
  } catch {
    if (editing === scene) part("scene-lights-note").textContent = noLightsSays;
  }
}

/**
 * @param {ScenesReply} reply
 */
function showScenes(reply) {
  latest = reply;
  const guest = reply.guest === true;
  if (guest || part("scenes-status").textContent === scenesLockedSays) part("scenes-status").textContent = "";
  else if (setting === null) clearActed(part("scenes-status"));
  part("scenes-guest").hidden = !guest;
  part("scenes-new").hidden = guest;
  part("scenes-list").replaceChildren(...reply.scenes.map((scene) => {
    const row = document.createElement("li");
    row.className = "rs-scene";
    const set = document.createElement("button");
    set.type = "button";
    set.className = "rs-set";
    const name = document.createElement("span");
    name.className = "rs-name";
    name.textContent = lightTitle(scene.name);
    const line = document.createElement("span");
    line.className = "small rs-line";
    line.textContent = sceneLine(scene);
    set.append(name, line);
    set.setAttribute("aria-label", `Set the room for ${scene.name}`);
    set.addEventListener("click", () => void setScene(scene));
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "rl-button";
    edit.textContent = "Change";
    edit.setAttribute("aria-label", `Change the ${scene.name} scene`);
    edit.setAttribute("aria-haspopup", "dialog");
    edit.addEventListener("click", () => void openSheet(scene, edit));
    row.append(set, edit);
    return row;
  }));
}

export async function loadScenes() {
  const status = part("scenes-load");
  try {
    const response = await fetch("/api/scenes");
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.status === 423) {
      clearLoad(status);
      part("scenes-list").replaceChildren();
      part("scenes-new").hidden = true;
      part("scenes-guest").hidden = true;
      part("scenes-status").textContent = scenesLockedSays;
      return true;
    }
    if (!response.ok) {
      sayLoad(status, `Couldn't load the scenes: ${errorText(reply, response.status)}.`);
      return false;
    }
    if (!isScenesReply(reply)) {
      sayLoad(status, "Couldn't read the API's reply.");
      return false;
    }
    if (reply.damaged === true) sayLoad(status, damagedWords);
    else clearLoad(status);
    showScenes(reply);
    return true;
  } catch {
    sayLoad(status, "Couldn't reach the API.");
    return false;
  }
}

/**
 * @param {SubmitEvent} event
 */
async function saveScene(event) {
  event.preventDefault();
  const status = part("scene-form-status");
  const form = formNow();
  const asked = sceneAsk(form);
  part("scene-name-note").textContent = "";
  if (typeof asked === "string") {
    status.textContent = asked === nameSays ? "" : asked;
    if (asked === nameSays) {
      part("scene-name-note").textContent = asked;
      box("scene-name").focus();
      box("scene-name").scrollIntoView?.({ block: "center" });
    }
    return;
  }
  const button = /** @type {HTMLButtonElement} */ (part("scene-save"));
  const scene = editing;
  const sheet = /** @type {HTMLDialogElement} */ (part("scene-sheet"));
  const key = scene?.id ?? "";
  const here = () => sheet.open && editing === scene;
  const saved = () => {
    const kept = drafts.get(key);
    if (kept !== undefined && markOf(kept) === markOf(form)) drafts.delete(key);
    sayActed(part("scenes-status"), "Saved.");
    if (!here()) return;
    opened = markOf(form);
    if (markOf(formNow()) === opened) sheet.close();
    else status.textContent = sinceSays;
  };
  const sayNot = (/** @type {string} */ words) => {
    if (here()) status.textContent = words;
    else if (latest?.guest !== true) sayActed(part("scenes-status"), `${words} ${openAgainSays}`);
  };
  button.disabled = true;
  status.textContent = "Saving...";
  const signal = within(sceneAskMs);
  let doubted = false;
  try {
    const response = await fetch(scene === null ? "/api/scenes" : `/api/scenes/${encodeURIComponent(scene.id)}`, { method: scene === null ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(asked), signal });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok) saved();
    else {
      doubted = response.status === 409 || response.status >= 500;
      sayNot(`Couldn't save it: ${errorText(reply, response.status)}.`);
    }
  } catch {
    doubted = true;
    sayNot(signal.aborted ? "The hub took too long to answer, so it may not be saved." : "Couldn't reach the API, so it may not be saved.");
  } finally {
    button.disabled = false;
  }
  if ((await loadScenes()) && doubted && latest?.scenes.some((one) => isSameScene(one, asked)) === true) saved();
}

async function removeScene() {
  const scene = editing;
  if (scene === null) return;
  if (!window.confirm(scene.builtIn ? `Put ${scene.name} back as it came?` : `Remove the ${scene.name} scene?`)) return;
  const status = part("scene-form-status");
  try {
    const response = await fetch(`/api/scenes/${encodeURIComponent(scene.id)}`, { method: "DELETE", signal: within(sceneAskMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      status.textContent = `Couldn't do that: ${errorText(reply, response.status)}.`;
      return;
    }
    drafts.delete(scene.id);
    sayActed(part("scenes-status"), scene.builtIn ? "Put back." : "Removed.");
    opened = markOf(formNow());
    /** @type {HTMLDialogElement} */ (part("scene-sheet")).close();
  } catch {
    status.textContent = "Couldn't reach the API.";
    return;
  }
  await loadScenes();
}

let wired = false;

/**
 * @param {boolean} on
 * @param {Sheets} opener
 */
export function showScenesCard(on, opener) {
  part("scenes-card").hidden = !on;
  if (!on || wired) return;
  wired = true;
  sheets = opener;
  part("scenes-new").addEventListener("click", () => void openSheet(null, part("scenes-new")));
  part("scene-music").addEventListener("change", showMusic);
  part("scene-sheet").addEventListener("close", keepDraft);
  part("scene-form").addEventListener("submit", (event) => void saveScene(/** @type {SubmitEvent} */ (event)));
  part("scene-remove").addEventListener("click", () => void removeScene());
}
