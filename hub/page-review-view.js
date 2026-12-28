// @ts-check

export const reviewNoteMost = 200;
export const reviewPiles = ["finished", "needs work", "binned"];
export const groupOrder = [null, "needs work", "finished", "binned"];
export const reviewSteps = ["back", "next", "next unsorted"];
export const offWords = "Page review is switched off until the hub has its wall. Set WALL_TOKEN in the hub's settings file on the server, then restart the hub (docker compose up -d api, in ~/docker).";
export const guestWords = "The page review is hidden while the hub's in guest mode.";
export const nothingUpWords = "No page is up yet. Tap Next to start at the first page, or pick one from the lists below.";
export const copiedWords = "Copied the to-do list.";
export const notCopiedWords = "Couldn't copy it for you: the list is selected below, so copy it from there.";
export const nothingToCopyWords = "No page needs work yet, so there's nothing to copy.";

/**
 * @typedef {object} ReviewPage
 * @property {string} id
 * @property {string} title
 * @property {string | null} folder
 * @property {string | null} about
 * @property {string | null} say
 * @property {string | null} pile
 * @property {string | null} note
 * @property {string | null} at
 * @property {boolean} off
 */

/**
 * @typedef {object} ReviewCounts
 * @property {number} all
 * @property {number} unsorted
 * @property {number} finished
 * @property {number} needsWork
 * @property {number} binned
 */

/**
 * @typedef {object} ReviewView
 * @property {ReviewPage[]} pages
 * @property {ReviewCounts} counts
 * @property {{ id: string, position: number } | null} showing
 * @property {number} noteMost
 */

/**
 * @typedef {object} ReviewGroup
 * @property {string} key
 * @property {string} name
 * @property {ReviewPage[]} pages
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
function textOrNull(value, most) {
  return value === null || (typeof value === "string" && value.length <= most);
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isCount(value) {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 500;
}

/**
 * @param {unknown} value
 * @returns {value is ReviewPage}
 */
function isPage(value) {
  return isObject(value) && typeof value.id === "string" && /^[a-z0-9]{1,32}$/.test(value.id) && typeof value.title === "string" && value.title.length > 0 && value.title.length <= 80 && textOrNull(value.folder, 80) && textOrNull(value.about, 400) && textOrNull(value.say, 120) && (value.pile === null || (typeof value.pile === "string" && reviewPiles.includes(value.pile))) && textOrNull(value.note, 800) && textOrNull(value.at, 40) && typeof value.off === "boolean";
}

/**
 * @param {unknown} reply
 * @returns {boolean}
 */
export function isGuestView(reply) {
  return isObject(reply) && reply.guest === true;
}

/**
 * @param {unknown} reply
 * @returns {reply is ReviewView}
 */
export function isReviewView(reply) {
  if (!isObject(reply) || !Array.isArray(reply.pages) || reply.pages.length > 500 || !reply.pages.every(isPage)) return false;
  const counts = reply.counts;
  if (!isObject(counts) || ![counts.all, counts.unsorted, counts.finished, counts.needsWork, counts.binned].every(isCount)) return false;
  const showing = reply.showing;
  if (showing !== null && !(isObject(showing) && typeof showing.id === "string" && isCount(showing.position))) return false;
  return isCount(reply.noteMost);
}

/**
 * @param {ReviewCounts} counts
 * @returns {string}
 */
export function progressWords(counts) {
  const parts = [`${counts.all - counts.unsorted} of ${counts.all} sorted`];
  if (counts.needsWork > 0) parts.push(counts.needsWork === 1 ? "1 needs work" : `${counts.needsWork} need work`);
  if (counts.binned > 0) parts.push(`${counts.binned} binned`);
  return parts.join(", ");
}

/**
 * @param {string | null} pile
 * @returns {string}
 */
export function pileName(pile) {
  if (pile === "finished") return "Finished";
  if (pile === "needs work") return "Needs work";
  if (pile === "binned") return "Binned";
  return "Not reviewed";
}

/**
 * @param {ReviewPage[]} pages
 * @returns {ReviewGroup[]}
 */
export function groupsOf(pages) {
  return groupOrder.map((pile) => ({ key: pile ?? "unsorted", name: pileName(pile), pages: pages.filter((page) => page.pile === pile) }));
}

/**
 * @param {ReviewGroup} group
 * @returns {string}
 */
export function groupWords(group) {
  return `${group.name} (${group.pages.length})`;
}

/**
 * @param {ReviewView} view
 * @param {string | null} picked
 * @returns {ReviewPage | null}
 */
export function pageNow(view, picked) {
  const id = picked ?? view.showing?.id ?? null;
  return view.pages.find((page) => page.id === id) ?? null;
}

/**
 * @param {ReviewView} view
 * @param {ReviewPage} page
 * @returns {string}
 */
export function positionWords(view, page) {
  const at = view.pages.findIndex((one) => one.id === page.id) + 1;
  const where = page.folder === null ? "" : `, in ${page.folder}`;
  return `Page ${at} of ${view.pages.length}${where}${page.off ? ". Switched off, so it can be sorted but not shown" : ""}`;
}

/**
 * @param {ReviewPage} page
 * @returns {string}
 */
export function pileWords(page) {
  if (page.pile === "needs work") return page.note === null ? "Needs work, with no note yet" : `Needs work: ${page.note}`;
  if (page.pile === "binned") return "Binned: not opened on the wall or offered by Jarvis until you move it to another pile";
  return pileName(page.pile);
}

/**
 * @param {ReviewPage[]} pages
 * @returns {string}
 */
export function todoText(pages) {
  return pages
    .filter((page) => page.pile === "needs work")
    .sort((one, other) => ((one.at ?? "") < (other.at ?? "") ? -1 : (one.at ?? "") > (other.at ?? "") ? 1 : 0))
    .map((page) => (page.note === null ? `- ${page.id}` : `- ${page.id}: ${page.note}`))
    .join("\n");
}

/**
 * @param {string} typed
 * @returns {string | null}
 */
export function noteToSend(typed) {
  const tidy = typed.replace(/\s+/g, " ").trim();
  return tidy === "" ? null : tidy;
}

/**
 * @param {string | null} text
 * @returns {Record<string, string>}
 */
export function draftsFrom(text) {
  /** @type {unknown} */
  let kept = null;
  try {
    kept = JSON.parse(text ?? "null");
  } catch {}
  return isObject(kept) ? Object.fromEntries(Object.entries(kept).flatMap(([id, note]) => (typeof note === "string" && note !== "" ? [[id, note.slice(0, reviewNoteMost)]] : []))) : {};
}

/**
 * @param {unknown} reply
 * @param {number} status
 * @returns {string}
 */
export function refusedWords(reply, status) {
  if (status === 401) return "Log in on the hub page first, then come back.";
  if (status === 502 || status === 503 || status === 504) return "The hub isn't answering just now. It may be restarting, so try again in a minute.";
  const said = isObject(reply) && typeof reply.error === "string" ? reply.error.slice(0, 240) : "";
  return said === "" ? `The hub replied ${status}.` : `${said}.`;
}
