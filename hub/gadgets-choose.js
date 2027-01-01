// @ts-check
import { isTag } from "./gadgets-shapes.js";

export const nothingSays = "Does nothing";
export const goneSays = "Something that's no longer on the list";
export const groupNames = /** @type {Record<string, string>} */ ({ tv: "On the wall", wall: "Pages and tabs", house: "Rooms and music", jarvis: "Jarvis" });
export const stepsBack = ["close", "home"];
export const goneFromWall = "not on the wall now";
export const takesLabels = /** @type {Record<string, string>} */ ({ page: "Which page", scene: "Which scene", playlist: "Which playlist", minutes: "How many minutes (1 to 180)", percent: "What percent (0 to 100)" });
export const turnNames = /** @type {Record<string, string>} */ ({ "lights-dim": "Dim the lights", "music-volume": "Music volume", louder: "Jarvis's volume", quieter: "Jarvis's volume, the other way round" });
export const goneFromSpotify = "a playlist that's gone (not in your Spotify now)";
export const noNameSays = "a playlist with no name";
export const playlistsWaitSays = "Asking Spotify for your playlists";
export const noPlaylistsSays = "You have no playlists on Spotify to pick from yet";
export const spotifyOffSays = "Spotify is switched off, so there are no playlists to pick from";
const playlistsEveryMs = 60_000;
export const playlistsEach = 50;
export const playlistsMost = 500;

const hidden = /[\u0000-\u001f\u007f-\u009f\u00a0\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
export const moveShape = /^[a-z0-9-]{1,32}$/;
export const kindShape = /^[a-z]{1,20}$/;
const pageShape = /^[a-z]{1,20}$/;
const sceneShape = /^[a-z0-9]+(?:-[a-z0-9]+){0,2}$/;
const playlistShape = /^spotify:playlist:[A-Za-z0-9]{22}$/;
const suits = ["press", "hold", "dial"];

/**
 * @typedef {{ move: string, with?: string | number }} Ref
 * @typedef {{ id: string, name: string, suits: string[], takes?: string, group: string, there: boolean, notFor?: string[] }} Move
 * @typedef {{ moves: Move[], never: string[] }} MovesReply
 * @typedef {{ id: string, name: string }} Choice
 * @typedef {{ pages: Choice[], scenes: Choice[], playlists?: Choice[] | null }} Choices
 * @typedef {{ withs: HTMLElement, label: HTMLElement, choice: HTMLSelectElement, numberLabel: HTMLElement, number: HTMLInputElement }} WithParts
 */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
export function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {value is string}
 */
export function isWords(value, most) {
  return typeof value === "string" && value !== "" && [...value].length <= most && !hidden.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is Ref}
 */
export function isRef(value) {
  if (!isObject(value) || Object.keys(value).some((key) => key !== "move" && key !== "with")) return false;
  if (typeof value.move !== "string" || !moveShape.test(value.move)) return false;
  return value.with === undefined || (typeof value.with === "string" && value.with.length <= 64 && !hidden.test(value.with)) || (typeof value.with === "number" && Number.isInteger(value.with));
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
export function errorText(reply, status) {
  return isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${status}`;
}

/** @type {{ pages: Choice[], scenes: Choice[], playlists: Choice[] | null }} */
export const choices = { pages: [], scenes: [], playlists: null };
const playlistsRead = { says: "", at: Number.NEGATIVE_INFINITY };

export const playlistsDue = () => Date.now() - playlistsRead.at >= playlistsEveryMs;

export function tryPlaylistsAgain() {
  if (choices.playlists !== null) return;
  playlistsRead.says = "";
  playlistsRead.at = Number.NEGATIVE_INFINITY;
}

/**
 * @param {string} words
 * @param {string} value
 * @returns {HTMLOptionElement}
 */
function optionOf(words, value) {
  const one = document.createElement("option");
  one.textContent = words;
  one.value = value;
  return one;
}

/**
 * @param {HTMLSelectElement} box
 * @param {Move[]} list
 * @param {{ none: string, now?: Ref, words?: (move: Move) => string, kept?: (ref: Ref) => string }} says
 */
export function fillMoves(box, list, { none, now, words = (move) => move.name, kept = () => goneSays }) {
  box.replaceChildren(optionOf(none, ""), ...underHeadings(list).map(([heading, under]) => {
    const set = document.createElement("optgroup");
    set.label = heading;
    set.append(...under.map((move) => optionOf(move.there ? words(move) : `${words(move)} (isn't here yet)`, move.id)));
    return set;
  }));
  if (now !== undefined && !list.some((move) => move.id === now.move)) box.append(optionOf(kept(now), now.move));
  box.value = now?.move ?? "";
}

/**
 * @param {string} id
 * @returns {WithParts}
 */
export function withParts(id) {
  const of = (/** @type {string} */ end) => /** @type {any} */ (document.getElementById(`${id}-${end}`));
  return { withs: of("with"), label: of("choice-label"), choice: of("choice"), numberLabel: of("number-label"), number: of("number") };
}

/**
 * @param {WithParts} parts
 * @param {string | undefined} takes
 * @param {string | number | undefined} [value]
 */
export function showTakes({ withs, label, choice, numberLabel, number }, takes, value) {
  const picks = takes === "page" || takes === "scene" || takes === "playlist";
  const counts = takes === "minutes" || takes === "percent";
  withs.hidden = !picks && !counts;
  label.hidden = !picks;
  choice.hidden = !picks;
  numberLabel.hidden = !counts;
  number.hidden = !counts;
  if (picks) {
    const list = takes === "page" ? choices.pages : takes === "scene" ? choices.scenes : (choices.playlists ?? []);
    const none = takes === "page" ? "The wall has no pages to pick from right now" : takes === "scene" ? "There are no scenes to pick from: make one on House" : playlistsRead.says || playlistsWaitSays;
    label.textContent = list.length === 0 ? none : takesLabels[takes];
    const known = typeof value === "string" && !list.some((one) => one.id === value) ? [{ id: value, name: takes === "page" ? pageWords(value, list) : takes === "scene" ? value : choices.playlists === null ? "the playlist it has now" : playlistWords(value, list) }] : [];
    choice.replaceChildren(...[...known, ...list].map((one) => optionOf(one.name, one.id)));
    if (typeof value === "string") choice.value = value;
  }
  if (counts) {
    numberLabel.textContent = takesLabels[takes];
    number.value = typeof value === "number" ? String(value) : takes === "minutes" ? "10" : "50";
  }
}

/**
 * @param {string[]} [paths]
 */
export async function loadChoices(paths = ["/api/wall/pages", "/api/scenes"]) {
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

export async function loadPlaylists() {
  /** @type {Choice[]} */
  const found = [];
  playlistsRead.at = Date.now();
  try {
    for (let offset = 0; offset < playlistsMost; offset += playlistsEach) {
      const response = await fetch(`/api/spotify/playlists?limit=${playlistsEach}&offset=${offset}`);
      /** @type {unknown} */
      const reply = await response.json().catch(() => null);
      if (response.status === 404) return void (playlistsRead.says = spotifyOffSays);
      if (!response.ok) return void (playlistsRead.says = errorText(reply, response.status));
      const read = playlistsFrom(reply);
      if (read === null) return void (playlistsRead.says = "Couldn't read the API's reply");
      found.push(...read.playlists.filter((one) => !found.some((kept) => kept.id === one.id)));
      if (!read.more) break;
    }
    choices.playlists = found;
    playlistsRead.says = found.length === 0 ? noPlaylistsSays : "";
  } catch {
    playlistsRead.says = "Couldn't reach the API";
  }
}
