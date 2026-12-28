// @ts-check
import { isThing, kindLooks } from "./make-card.js";
import { agoText } from "./projects.js";

/**
 * @typedef {import("./make-card.js").ThingKind} ThingKind
 * @typedef {import("./make-card.js").Thing} Thing
 * @typedef {{ kind: ThingKind, id: string, name: string }} Piece
 * @typedef {Piece & { at: string, here: boolean | null, now?: true }} MakingLink
 * @typedef {{ id: string, name: string, next: { text: string, at: string } | null, notes: string, made: string, changed: string, links: MakingLink[] }} Making
 * @typedef {{ guest: boolean, damaged: boolean, projects: Making[] }} MakingReply
 * @typedef {{ ok: boolean, status: number, reply: unknown, words: string }} Answer
 */

export const makingUrl = "/api/projects/making";
export const nothingInWords = "Nothing in it yet";
export const emptyMakingWords = "Nothing yet. Start a project for a thing you're making, and its circuits, models, prints and notes stay together.";
export const damagedMakingWords = "What you're making can't be read, so nothing is saved until its file is put right or forgotten on the privacy page.";
export const oddMakingWords = "the reply wasn't one this page knows";
const makingIdPattern = /^[0-9a-f]{8}$/;

/** @type {Readonly<Record<ThingKind, readonly [string, string]>>} */
const counted = {
  "design": ["design", "designs"],
  "robot": ["robot", "robots"],
  "circuit": ["circuit", "circuits"],
  "pc": ["PC build", "PC builds"],
  "model": ["model", "models"],
  "print": ["print", "prints"],
  "to-print": ["thing to print", "things to print"],
  "log": ["log entry", "log entries"],
  "repo": ["repo", "repos"],
};
export const pieceKinds = /** @type {ThingKind[]} */ (Object.keys(counted));

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string}
 */
function isTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {value is MakingLink}
 */
function isLink(value) {
  return isObject(value) && isThing({ kind: value.kind, id: value.id, name: value.name, changed: value.at, ...(value.now === undefined ? {} : { now: value.now }) }) && (value.here === null || typeof value.here === "boolean");
}

/**
 * @param {unknown} value
 * @returns {value is Making}
 */
export function isMaking(value) {
  return isObject(value) && typeof value.id === "string" && makingIdPattern.test(value.id) && typeof value.name === "string" && value.name.trim() !== "" && [...value.name].length <= 60 && typeof value.notes === "string" && value.notes.length <= 4000 && isTime(value.made) && isTime(value.changed) && (value.next === null || (isObject(value.next) && typeof value.next.text === "string" && value.next.text !== "" && isTime(value.next.at))) && Array.isArray(value.links) && value.links.length <= 200 && value.links.every(isLink);
}

/**
 * @param {unknown} reply
 * @returns {reply is MakingReply}
 */
export function isMakingReply(reply) {
  return isObject(reply) && typeof reply.guest === "boolean" && typeof reply.damaged === "boolean" && Array.isArray(reply.projects) && reply.projects.length <= 60 && (!reply.guest || reply.projects.length === 0) && reply.projects.every(isMaking);
}

/**
 * @param {unknown} reply
 * @param {ThingKind} kind
 * @returns {Thing[] | null}
 */
export function thingsIn(reply, kind) {
  if (!isObject(reply) || reply.kind !== kind || !Array.isArray(reply.things) || reply.things.length > 200) return null;
  const things = reply.things.map((one) => (isObject(one) ? { ...one, kind } : one));
  return things.every(isThing) ? /** @type {Thing[]} */ (things) : null;
}

/**
 * @param {Pick<Making, "links">} project
 * @returns {string}
 */
export function piecesLine(project) {
  const parts = pieceKinds.flatMap((kind) => {
    const many = project.links.filter((link) => link.kind === kind).length;
    return many === 0 ? [] : [`${many} ${counted[kind][many === 1 ? 0 : 1]}`];
  });
  return parts.length === 0 ? nothingInWords : parts.join(" · ");
}

/**
 * @param {Making[] | null} projects
 * @param {Making} project
 * @returns {Making[]}
 */
export function inPlace(projects, project) {
  const now = projects ?? [];
  return now.some((one) => one.id === project.id) ? now.map((one) => (one.id === project.id ? project : one)) : [project, ...now];
}

/**
 * @param {Pick<Making, "links">} project
 * @param {Pick<Piece, "kind" | "id">} piece
 * @returns {boolean}
 */
export function holds(project, piece) {
  return project.links.some((link) => link.kind === piece.kind && link.id === piece.id);
}

/**
 * @param {MakingLink} link
 * @param {number} now
 * @returns {{ icon: string, tone: string, title: string, line: string, gone: boolean }}
 */
export function pieceRow(link, now) {
  const look = kindLooks[link.kind];
  const state = link.here === false ? "not there any more" : link.now === true ? "printing now" : `added ${agoText(link.at, now)}`;
  return { icon: look.icon, tone: look.tone, title: link.name, line: `${look.word}, ${state}`, gone: link.here === false };
}

/**
 * @param {MakingLink[]} links
 * @returns {MakingLink[]}
 */
export function inKinds(links) {
  return pieceKinds.flatMap((kind) => links.filter((link) => link.kind === kind));
}

/**
 * @param {string} path
 * @param {{ method?: string, body?: unknown, signal?: AbortSignal }} [ask]
 * @returns {Promise<Answer>}
 */
export async function askMaking(path, ask = {}) {
  try {
    const response = await fetch(`${makingUrl}${path}`, { method: ask.method ?? "GET", ...(ask.signal === undefined ? {} : { signal: ask.signal }), ...(ask.body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(ask.body) }) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, reply, words: response.ok ? "" : (isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`).replace(/\.$/, "") };
  } catch {
    return { ok: false, status: 0, reply: null, words: "the API couldn't be reached" };
  }
}

/**
 * @param {unknown} reply
 * @returns {Making | null}
 */
export function projectIn(reply) {
  return isObject(reply) && isMaking(reply.project) ? reply.project : null;
}

/**
 * @param {Making} project
 * @param {Piece} piece
 * @returns {Promise<Answer>}
 */
export function putIn(project, piece) {
  return askMaking("/links", { method: "POST", body: { project: project.id, kind: piece.kind, id: piece.id, name: piece.name } });
}

/**
 * @param {Making} project
 * @param {Pick<Piece, "kind" | "id">} piece
 * @returns {Promise<Answer>}
 */
export function takeOut(project, piece) {
  return askMaking("/links/remove", { method: "POST", body: { project: project.id, kind: piece.kind, id: piece.id } });
}

/**
 * @param {string} name
 * @param {Piece | null} piece
 * @param {AbortSignal} [signal]
 * @returns {Promise<Answer>}
 */
export function startProject(name, piece, signal) {
  return askMaking("", { method: "POST", signal, body: { name, ...(piece === null ? {} : { thing: { kind: piece.kind, id: piece.id, name: piece.name } }) } });
}
