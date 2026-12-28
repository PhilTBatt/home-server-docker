// @ts-check
import { seenFormat } from "./devices-card.js";

/**
 * @typedef {object} ImageRow
 * @property {string} service
 * @property {string} image
 * @property {string | null} running
 * @property {string | null} latest
 * @property {boolean | null} newer
 * @property {boolean} pinned
 * @property {string | null} why
 * @property {string} notes
 */

/**
 * @typedef {object} ImageUpdates
 * @property {{ state: "ok" | "failed" | "never", why: string | null, at: string | null, next: string | null }} check
 * @property {string | null} runningAt
 * @property {string | null} runningWhy
 * @property {number} newer
 * @property {ImageRow[]} images
 */

export const imageServices = ["adguard", "homepage", "jellyfin", "qbittorrent", "prowlarr", "sonarr", "radarr", "byparr", "seerr"];

const shortPattern = /^sha256:[0-9a-f]{12}$/;
const notesPattern = /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9-]+\/releases$/;

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
const isTimeOrNull = (value) => value === null || (typeof value === "string" && Number.isFinite(Date.parse(value)));

/**
 * @param {unknown} value
 * @returns {value is string | null}
 */
const isWhy = (value) => value === null || (typeof value === "string" && value.length > 0 && value.length <= 120 && /^[\x20-\x7E]+$/.test(value));

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * @param {unknown} row
 * @returns {row is ImageRow}
 */
function isRow(row) {
  if (!isObject(row)) return false;
  return typeof row.service === "string" && imageServices.includes(row.service) && typeof row.image === "string" && row.image.length <= 80 && /^[a-z0-9./-]+:latest$/.test(row.image) && (row.running === null || (typeof row.running === "string" && shortPattern.test(row.running))) && (row.latest === null || (typeof row.latest === "string" && shortPattern.test(row.latest))) && (row.newer === null || typeof row.newer === "boolean") && typeof row.pinned === "boolean" && isWhy(row.why) && typeof row.notes === "string" && notesPattern.test(row.notes);
}

/**
 * @param {unknown} reply
 * @returns {ImageUpdates | null}
 */
export function imageUpdatesFrom(reply) {
  if (!isObject(reply) || !isObject(reply.check)) return null;
  const check = reply.check;
  if (check.state !== "ok" && check.state !== "failed" && check.state !== "never") return null;
  if (!isWhy(check.why) || !isTimeOrNull(check.at) || !isTimeOrNull(check.next)) return null;
  if (!isTimeOrNull(reply.runningAt) || !isWhy(reply.runningWhy)) return null;
  if (typeof reply.newer !== "number" || !Number.isInteger(reply.newer) || reply.newer < 0 || reply.newer > imageServices.length) return null;
  if (!Array.isArray(reply.images) || reply.images.length > imageServices.length || !reply.images.every(isRow)) return null;
  const services = reply.images.map((row) => row.service);
  if (new Set(services).size !== services.length) return null;
  return /** @type {ImageUpdates} */ (reply);
}

const notRunning = "Not running";

/**
 * @param {ImageUpdates} updates
 * @returns {number}
 */
function unseen(updates) {
  return updates.images.filter((row) => row.newer === null && row.why !== notRunning).length;
}

/**
 * @param {ImageUpdates} updates
 * @param {(at: string) => string} timeOf
 * @returns {string}
 */
export function updatesSummary(updates, timeOf) {
  const { check } = updates;
  if (check.state === "never") return check.next === null ? "Not checked yet." : `Not checked yet: the first check is at ${timeOf(check.next)}.`;
  const when = check.at === null ? "" : `Checked ${timeOf(check.at)}`;
  const failed = check.state === "failed" ? `The last check failed: ${check.why ?? "no reason given"}. ` : "";
  const blind = unseen(updates);
  const count = updates.newer === 0 ? (blind === 0 ? "nothing newer" : blind === updates.images.length ? "it couldn't tell for any of them" : `nothing newer that it can see, and it couldn't tell for ${blind}`) : updates.newer === 1 ? "1 container has a newer image" : `${updates.newer} containers have a newer image`;
  return `${failed}${when === "" ? "" : `${when}: `}${count}.`;
}

/**
 * @param {ImageUpdates} updates
 * @returns {{ newer: ImageRow[], current: string[], unknown: string[] }}
 */
export function updatesGroups(updates) {
  return {
    newer: updates.images.filter((row) => row.newer === true),
    current: updates.images.filter((row) => row.newer === false).map((row) => row.service),
    unknown: updates.images.filter((row) => row.newer === null).map((row) => (row.why === null ? row.service : `${row.service} (${row.why})`)),
  };
}

/**
 * @param {string} service
 * @returns {string}
 */
export function updateQuestion(service) {
  return `Update ${service} now? The server pulls its newest image and restarts the container, so ${service} stops for a minute or so.`;
}

export const pinnedAction = "Pinned to this version, so it's only updated by hand.";

/**
 * @param {ImageUpdates} updates
 * @returns {string}
 */
export function pinnedSteps(updates) {
  const row = updates.images.find((one) => one.newer === true && one.pinned);
  return row === undefined ? "" : `To update a pinned one, on the server in ~/docker, like ${row.service}: docker pull ${row.image} prints the new digest, put that after @ on its image line in the compose files, then docker compose up -d ${row.service}.`;
}

export const updatePollMs = 3_000;
export const updateMostMs = 22 * 60_000;
const goneMost = 5;

export const askedSays = "Asked. It downloads first, so it can take a few minutes. This line says how it went.";

/**
 * @param {string} service
 * @param {unknown} result
 * @returns {string | null}
 */
export function updateEnd(service, result) {
  if (!isObject(result)) return null;
  if (result.state === "dropped") return `The server's runner didn't pick it up, so ${service} wasn't touched. Try again in a few minutes.`;
  if (result.state === "refused") return `${service} wasn't updated: ${isWhy(result.why) && result.why !== null ? result.why : "the server's runner turned it down"}.`;
  if (result.state !== "done") return null;
  if (result.exit === 0) return `${service} is updated and running again.`;
  if (result.exit === 73) return `The download failed, so ${service} wasn't touched.`;
  return `${service} was asked to update but didn't finish. On the server, docker compose ps ${service} says whether it's running.`;
}

/**
 * @param {number} status
 * @param {unknown} body
 * @returns {string}
 */
export function updateAnswer(status, body) {
  if (status === 200 && isObject(body) && typeof body.id === "string" && /^[0-9a-f]{16}$/.test(body.id)) return askedSays;
  const error = isObject(body) && typeof body.error === "string" && isWhy(body.error) ? body.error : `the API replied ${status}`;
  return `Couldn't update it: ${error}.`;
}

/**
 * @param {typeof fetch} ask
 * @param {string} id
 * @param {string} service
 * @param {(ms: number) => Promise<unknown>} wait
 * @returns {Promise<string>}
 */
async function followUpdate(ask, id, service, wait) {
  let gone = 0;
  for (let waited = 0; waited < updateMostMs && gone < goneMost; waited += updatePollMs) {
    await wait(updatePollMs);
    const reply = await ask(`/api/chores/${id}`).catch(() => null);
    if (reply === null) continue;
    if (reply.status === 401) break;
    gone = reply.status === 404 ? gone + 1 : 0;
    const said = reply.ok ? updateEnd(service, await reply.json().catch(() => null)) : null;
    if (said !== null) return said;
  }
  return `Couldn't tell how updating ${service} went. The list above says what's running now.`;
}

/**
 * @param {HTMLElement} section
 * @param {boolean} on
 * @param {{ fetch?: typeof fetch, confirm?: (text: string) => boolean, timeOf?: (at: string) => string, wait?: (ms: number) => Promise<unknown> }} [given]
 * @returns {Promise<ImageUpdates | null | false>}
 */
export async function showImageUpdates(section, on, given = {}) {
  if (!on) {
    section.hidden = true;
    return null;
  }
  const ask = given.fetch ?? ((input, init) => fetch(input, init));
  const confirmIt = given.confirm ?? ((text) => window.confirm(text));
  const timeOf = given.timeOf ?? ((at) => new Date(at).toLocaleString(undefined, seenFormat(at, Date.now())));
  const wait = given.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  const summary = section.querySelector(".updates-summary");
  const list = section.querySelector(".updates-list");
  const rest = section.querySelector(".updates-rest");
  const status = section.querySelector(".updates-status");
  if (summary === null || list === null || rest === null || status === null) return null;
  /** @type {Response} */
  let response;
  try {
    response = await ask("/api/image-updates");
  } catch {
    summary.textContent = "Couldn't reach the API.";
    return false;
  }
  if (response.status === 404) {
    section.hidden = true;
    return null;
  }
  const updates = response.ok ? imageUpdatesFrom(await response.json().catch(() => null)) : null;
  section.hidden = false;
  if (updates === null) {
    summary.textContent = response.ok ? "Couldn't read the API's reply." : `Couldn't load the update watch: the API replied ${response.status}.`;
    list.replaceChildren();
    rest.textContent = "";
    return false;
  }
  summary.textContent = updatesSummary(updates, timeOf);
  const groups = updatesGroups(updates);
  list.replaceChildren(
    ...groups.newer.map((row) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      name.textContent = row.service;
      const notes = document.createElement("a");
      notes.href = row.notes;
      notes.target = "_blank";
      notes.rel = "noopener noreferrer";
      notes.textContent = "Release notes";
      if (row.pinned) {
        const held = document.createElement("span");
        held.className = "small";
        held.textContent = pinnedAction;
        item.className = "updates-held";
        item.append(name, notes, held);
        return item;
      }
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Update";
      button.addEventListener("click", async () => {
        if (!confirmIt(updateQuestion(row.service))) return;
        button.disabled = true;
        status.textContent = "";
        /** @type {unknown} */
        let body = null;
        try {
          const reply = await ask(`/api/image-updates/${encodeURIComponent(row.service)}/update`, { method: "POST" });
          body = await reply.json().catch(() => null);
          status.textContent = updateAnswer(reply.status, body);
        } catch {
          status.textContent = "Couldn't reach the API, so it may not have been asked. Try again in a moment.";
        }
        if (status.textContent === askedSays && isObject(body)) {
          const said = await followUpdate(ask, String(body.id), row.service, wait);
          await showImageUpdates(section, true, given);
          status.textContent = said;
        }
        button.disabled = false;
      });
      item.append(name, notes, button);
      return item;
    }),
  );
  const lines = [];
  if (groups.current.length > 0) lines.push(`Up to date: ${groups.current.join(", ")}.`);
  if (groups.unknown.length > 0) lines.push(`Can't tell: ${groups.unknown.join(", ")}.`);
  const steps = pinnedSteps(updates);
  if (steps !== "") lines.push(steps);
  if (groups.unknown.length > 0 && updates.runningWhy !== null) lines.push(/[.?!]$/.test(updates.runningWhy) ? updates.runningWhy : `${updates.runningWhy}.`);
  rest.textContent = lines.join(" ");
  return updates;
}

/**
 * @param {ImageUpdates} updates
 * @returns {{ text: string, look: boolean }}
 */
export function updatesLine(updates) {
  if (updates.check.state === "never") return { text: "Not checked yet", look: false };
  const blind = unseen(updates);
  if (updates.newer === 0 && updates.check.state === "failed") return { text: "The last check failed", look: true };
  if (updates.newer === 0) return blind === 0 ? { text: "Nothing newer", look: false } : updates.images.some((row) => row.newer === false) ? { text: `Nothing newer \u00b7 can't tell for ${blind}`, look: false } : { text: "Couldn't tell for any of them", look: true };
  return { text: `${updates.newer} ${updates.newer === 1 ? "container" : "containers"} waiting`, look: true };
}
