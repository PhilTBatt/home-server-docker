// @ts-check
import { within } from "./kept.js";
import { clockMinutes, londonMinutes } from "./london.js";

/**
 * @typedef {{ leaves: string, expected: string | null, late: number | null, delayed: boolean, bus: boolean, platform: string | null, getsIn: string | null }} HomeTrain
 * @typedef {{ trains: HomeTrain[], on: string | null }} HomeRide
 */

const route = "/api/trains/home";
const waitMs = 20_000;
const clock = /^\d\d:\d\d$/;

/**
 * @param {unknown} value
 * @returns {boolean}
 */
const wordsOrNull = (value) => value === null || typeof value === "string";

/**
 * @param {unknown} reply
 * @returns {reply is HomeRide}
 */
export function isHomeRide(reply) {
  if (typeof reply !== "object" || reply === null) return false;
  const { trains, on } = /** @type {Record<string, unknown>} */ (reply);
  return wordsOrNull(on) && Array.isArray(trains) && trains.every((one) => typeof one === "object" && one !== null && typeof one.leaves === "string" && clock.test(one.leaves) && wordsOrNull(one.expected) && wordsOrNull(one.platform) && wordsOrNull(one.getsIn));
}

/**
 * @param {HomeTrain} train
 * @param {number} now
 * @returns {boolean}
 */
function hasGone(train, now) {
  return !train.delayed && ((clockMinutes(train.expected ?? train.leaves) - now + 2160) % 1440) - 720 < 0;
}

/**
 * @param {HomeTrain} train
 * @param {number} now
 * @returns {string}
 */
export function homeTrainWords(train, now) {
  const gone = hasGone(train, now);
  const running = train.delayed ? "Delayed" : gone ? "Just left" : train.late === null ? "No live time" : train.late > 0 ? `Expected ${train.expected}` : "On time";
  return [running, train.bus ? "replacement bus" : train.platform === null ? null : `platform ${train.platform}`, train.getsIn === null ? null : `gets in ${train.getsIn}`].filter((part) => part !== null).join(", ");
}

/**
 * @param {{ box: HTMLElement, say: HTMLElement, list: HTMLElement, note: HTMLElement, told?: (leaves: string | null, read: boolean) => void }} parts
 */
export function createHomeTrain({ box, say, list, note, told = () => {} }) {
  let turn = 0;
  let drawn = "";
  let tapping = false;

  /**
   * @param {HomeRide | null} ride
   * @param {boolean} [off]
   */
  function draw(ride, off = false) {
    box.hidden = ride === null || (ride.trains.length === 0 && ride.on === null);
    const now = londonMinutes(Date.now());
    told(ride?.on ?? ride?.trains.find((train) => !hasGone(train, now))?.leaves ?? null, ride !== null || off);
    const rows = (ride?.trains ?? []).map((train) => ({ train, words: homeTrainWords(train, now), on: train.leaves === ride?.on }));
    const next = JSON.stringify([ride?.on ?? null, rows.map(({ train, words }) => [train.leaves, words])]);
    if (next === drawn) return;
    drawn = next;
    say.textContent = ride?.on == null ? "Tap yours to put it on your lock screen." : `You\u2019re on the ${ride.on}. It\u2019s on your lock screen till you get there.`;
    const focused = document.activeElement instanceof HTMLElement && list.contains(document.activeElement) ? document.activeElement.dataset.leaves : undefined;
    list.replaceChildren(...rows.map(rowOf));
    if (focused !== undefined) back(focused);
  }

  /**
   * @param {string} leaves
   */
  function back(leaves) {
    for (const button of list.querySelectorAll("button")) if (/** @type {HTMLButtonElement} */ (button).dataset.leaves === leaves) /** @type {HTMLButtonElement} */ (button).focus({ preventScroll: true });
  }

  /**
   * @param {{ train: HomeTrain, words: string, on: boolean }} one
   * @returns {HTMLElement}
   */
  function rowOf({ train, words, on }) {
    const item = document.createElement("li");
    item.className = "row";
    const time = document.createElement("span");
    time.className = "row-time";
    time.textContent = train.leaves;
    const about = document.createElement("span");
    about.className = "row-words";
    about.textContent = words;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.leaves = train.leaves;
    button.textContent = on ? "Not on it" : "I\u2019m on this";
    button.setAttribute("aria-label", on ? `I\u2019m not on the ${train.leaves}` : `I\u2019m on the ${train.leaves}`);
    button.addEventListener("click", () => void pick(on ? null : train.leaves, train.leaves));
    item.append(time, about, button);
    return item;
  }

  /**
   * @param {string | null} leaves
   * @param {string} pressed
   */
  async function pick(leaves, pressed) {
    turn += 1;
    const mine = turn;
    tapping = true;
    note.textContent = "";
    for (const button of list.querySelectorAll("button")) /** @type {HTMLButtonElement} */ (button).disabled = true;
    const response = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ leaves }), signal: within(waitMs) }).catch(() => null);
    const reply = /** @type {unknown} */ (await response?.json().catch(() => null));
    tapping = false;
    if (mine !== turn) return;
    drawn = "";
    if (response?.ok && isHomeRide(reply)) {
      draw(reply);
      return back(pressed);
    }
    note.textContent = response === null ? "Couldn\u2019t reach the hub, so that isn\u2019t set." : response.status === 409 ? "That train has gone from the board, so that isn\u2019t set." : `Couldn\u2019t set that: the hub replied ${response.status}.`;
    for (const button of list.querySelectorAll("button")) /** @type {HTMLButtonElement} */ (button).disabled = false;
    back(pressed);
    if (response?.status === 409) await load();
  }

  async function load() {
    if (tapping) return;
    turn += 1;
    const mine = turn;
    const response = await fetch(route, { cache: "no-store", signal: within(waitMs) }).catch(() => null);
    const reply = /** @type {unknown} */ (response?.ok ? await response.json().catch(() => null) : null);
    if (mine === turn) draw(isHomeRide(reply) ? reply : null, response?.status === 404);
  }

  return { load, forget: () => (turn += 1, draw(null)) };
}
