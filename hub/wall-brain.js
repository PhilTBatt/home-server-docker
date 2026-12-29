// @ts-check

import { whenWords } from "./wall-code.js";

export const brainCore = { x: 470, y: 370 };
export const clusterSlots = [
  { x: 200, y: 185 },
  { x: 730, y: 330 },
  { x: 210, y: 510 },
  { x: 700, y: 140 },
  { x: 640, y: 535 },
  { x: 440, y: 140 },
  { x: 420, y: 535 },
  { x: 860, y: 510 },
];
export const starsDrawn = 60;
export const biggestCluster = 64;
const folderTones = { me: "purple", projects: "accent", knowledge: "mint", ideas: "warm", work: "yellow" };
const spareTones = ["blue", "soft", "orange"];

/**
 * @typedef {{ name: string, count: number, recent: number, newest: { title: string, changedAt: string } | null }} BrainFolder
 * @typedef {{ title: string, day: string }} BrainInboxNote
 * @typedef {{ title: string, about: string | null, folder: string, changedAt: string }} BrainLatest
 * @typedef {{ kind: "brain", told: boolean, ageMs: number | null, builtAt: string | null, notes: number, lastChange: string | null, folders: BrainFolder[], more: number, links: { a: string, b: string, count: number }[], latest: BrainLatest[], inbox: { count: number, notes: BrainInboxNote[] } }} BrainPage
 * @typedef {{ x: number, y: number, d: number, bright: boolean, twinkle: number, delay: number }} StarView
 * @typedef {{ name: string, label: string, note: string, x: number, y: number, tone: string, radius: number, spin: number, stars: StarView[] }} ClusterView
 * @typedef {{ x: number, y: number, len: number, deg: number, strength: number }} LinkView
 * @typedef {{ label: string, value: string, tone: string }} RowView
 * @typedef {{ clusters: ClusterView[], links: LinkView[], rows: RowView[], inbox: string[], latest: { title: string, about: string, where: string }[], comet: boolean, empty: string, note: string }} BrainView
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
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 10_000_000;
}

/**
 * @param {unknown} value
 * @param {number} most
 * @returns {boolean}
 */
function isText(value, most) {
  return typeof value === "string" && value.length > 0 && value.length <= most;
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isFolderName(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9._-]{0,60}$/.test(value);
}

/**
 * @param {unknown} value
 * @returns {value is BrainPage}
 */
export function isBrainPage(value) {
  if (!isObject(value) || value.kind !== "brain" || typeof value.told !== "boolean") return false;
  if (!(value.ageMs === null || (Number.isSafeInteger(value.ageMs) && Number(value.ageMs) >= 0)) || !(value.builtAt === null || isTime(value.builtAt)) || !isCount(value.notes) || !(value.lastChange === null || isTime(value.lastChange)) || !isCount(value.more)) return false;
  const folders = value.folders;
  if (!Array.isArray(folders) || folders.length > clusterSlots.length) return false;
  const foldersFit = folders.every((folder) => isObject(folder) && isFolderName(folder.name) && isCount(folder.count) && isCount(folder.recent) && (folder.newest === null || (isObject(folder.newest) && isText(folder.newest.title, 80) && isTime(folder.newest.changedAt))));
  const names = folders.map((folder) => (isObject(folder) ? folder.name : null));
  const links = value.links;
  const linksFit = Array.isArray(links) && links.length <= 50 && links.every((link) => isObject(link) && names.includes(link.a) && names.includes(link.b) && link.a !== link.b && isCount(link.count));
  const latest = value.latest;
  const latestFit = Array.isArray(latest) && latest.length <= 6 && latest.every((one) => isObject(one) && isText(one.title, 80) && (one.about === null || isText(one.about, 160)) && isFolderName(one.folder) && isTime(one.changedAt));
  const inbox = value.inbox;
  const inboxFit = isObject(inbox) && isCount(inbox.count) && Array.isArray(inbox.notes) && inbox.notes.length <= 3 && inbox.notes.every((one) => isObject(one) && isText(one.title, 80) && typeof one.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(one.day));
  return foldersFit && linksFit && latestFit && inboxFit;
}

/**
 * @param {number} count
 * @param {string} one
 * @param {string} many
 * @returns {string}
 */
function plural(count, one, many) {
  return `${count.toLocaleString("en-GB")} ${count === 1 ? one : many}`;
}

/**
 * @param {number} count
 * @param {number} recent
 * @returns {{ stars: StarView[], radius: number }}
 */
export function starsFor(count, recent) {
  const drawn = Math.min(count, starsDrawn);
  const spread = Math.min(10, biggestCluster / Math.sqrt(drawn + 1));
  /** @type {StarView[]} */
  const stars = Array.from({ length: drawn }, (_, i) => {
    const angle = i * 2.39996;
    const reach = spread * Math.sqrt(i + 1);
    const bright = i < Math.min(recent, drawn);
    const d = bright ? 6 : i % 3 === 0 ? 4 : 3;
    return { x: Math.round(reach * Math.cos(angle) - d / 2), y: Math.round(reach * Math.sin(angle) * 0.75 - d / 2), d, bright, twinkle: 2 + (i % 5) * 0.7, delay: -(i % 6) * 0.5 };
  });
  return { stars, radius: drawn === 0 ? 0 : Math.round(spread * Math.sqrt(drawn + 1)) };
}

/**
 * @param {BrainPage} page
 * @param {Date} now
 * @returns {BrainView}
 */
export function brainView(page, now) {
  let spare = 0;
  /** @type {ClusterView[]} */
  const clusters = page.folders.map((folder, i) => {
    const slot = clusterSlots[i];
    const tone = folderTones[/** @type {keyof typeof folderTones} */ (folder.name)] ?? spareTones[spare++ % spareTones.length];
    const { stars, radius } = starsFor(folder.count, folder.recent);
    const counted = plural(folder.count, "note", "notes");
    const fresh = folder.recent > 0 ? `, ${folder.recent} this week` : "";
    return { name: folder.name, label: `${folder.name}/`, note: `${counted}${fresh}${folder.newest === null ? "" : ` · newest: ${folder.newest.title}`}`, x: slot.x, y: slot.y, tone, radius, spin: 140 + (i % 5) * 20, stars };
  });
  const at = Object.fromEntries(clusters.map((cluster) => [cluster.name, cluster]));
  /** @type {LinkView[]} */
  const links = page.links.flatMap((link) => {
    const from = at[link.a];
    const to = at[link.b];
    if (from === undefined || to === undefined) return [];
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    return [{ x: from.x, y: from.y, len: Math.round(Math.hypot(dx, dy)), deg: Number(((Math.atan2(dy, dx) * 180) / Math.PI).toFixed(1)), strength: link.count >= 5 ? 3 : link.count >= 2 ? 2 : 1 }];
  });
  const told = page.told;
  /** @type {RowView[]} */
  const rows = told
    ? [
        { label: "Notes", value: page.notes.toLocaleString("en-GB"), tone: "plain" },
        { label: "Last change", value: page.lastChange === null ? "none yet" : whenWords(page.lastChange, now), tone: "plain" },
        { label: "Waiting in the inbox", value: page.inbox.count === 0 ? "none" : plural(page.inbox.count, "note", "notes"), tone: page.inbox.count === 0 ? "good" : "warm" },
        { label: "Summary from", value: page.builtAt === null ? "" : whenWords(page.builtAt, now), tone: "plain" },
      ]
    : [];
  const latest = page.latest.map((one) => ({ title: one.title, about: one.about ?? "", where: `${one.folder}/ · ${whenWords(one.changedAt, now)}` }));
  const extra = page.more > 0 ? ` ${plural(page.more, "smaller folder isn't", "smaller folders aren't")} drawn.` : "";
  const note = told ? `Each folder turns slowly, a star for each note, brighter if it changed this week, joined where notes name each other. Drawn from the summary Jarvis builds when the brain changes; the notes themselves stay with him.${extra}` : "Jarvis gives the hub a summary of the brain while he runs with his login for the hub. Until he has, there's nothing to draw.";
  const empty = told ? (page.notes === 0 ? "The brain has no notes in its folders yet." : "") : "Waiting for Jarvis's summary of the brain.";
  return { clusters, links, rows, inbox: page.inbox.notes.map((one) => one.title), latest, comet: told && page.inbox.count > 0, empty, note };
}
