// @ts-check
import { within } from "./kept.js";

export const orderPath = "/api/controls/order";
export const againAfterMs = 60_000;
export const putMostMs = 20_000;
export const usualSays = "Back to the usual order, with everything on.";
export const savedSays = "Saved.";
export const outOfReachSays = "Couldn't reach the API.";

export const sectionNames = /** @type {Record<string, string>} */ ({
  favourites: "Favourite pages",
  pages: "Every page",
  music: "Music",
  lights: "Lights",
  scenes: "Room scenes",
  timer: "Timer",
  nunchuk: "Nunchuk",
  jarvis: "Jarvis",
});
export const usualOrder = Object.keys(sectionNames);

/** @typedef {{ order: string[], off: string[] }} Order */

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * @param {unknown} value
 * @returns {value is string[]}
 */
function areSections(value) {
  return Array.isArray(value) && new Set(value).size === value.length && value.every((one) => usualOrder.includes(one));
}

/**
 * @param {unknown} reply
 * @returns {Order | null}
 */
export function orderFrom(reply) {
  if (!isObject(reply) || !areSections(reply.order) || !areSections(reply.off)) return null;
  const { order, off } = reply;
  return { order: [...order, ...usualOrder.filter((one) => !order.includes(one))], off: [...off] };
}

/**
 * @param {Order} now
 * @param {string} id
 * @param {-1 | 1} by
 * @returns {Order}
 */
export function moved(now, id, by) {
  const at = now.order.indexOf(id);
  const to = at + by;
  if (at === -1 || to < 0 || to >= now.order.length) return now;
  const order = [...now.order];
  [order[at], order[to]] = [order[to], order[at]];
  return { ...now, order };
}

/**
 * @param {Order} now
 * @param {string} id
 * @param {boolean} on
 * @returns {Order}
 */
export function switched(now, id, on) {
  const off = now.off.filter((one) => one !== id);
  return { ...now, off: on ? off : [...off, id] };
}

/**
 * @param {Order} now
 * @returns {boolean}
 */
export function isUsual(now) {
  return now.off.length === 0 && now.order.join() === usualOrder.join();
}

/**
 * @param {Order} now
 * @returns {string}
 */
export function shownWords(now) {
  const on = now.order.length - now.off.length;
  return on === 0 ? "None shown" : `${on} shown`;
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

/** @type {Order | null} */
let kept = null;
/** @type {Order | null} */
let now = null;
let readAt = Number.NEGATIVE_INFINITY;
let changes = 0;
let saving = false;
let missing = true;
export const damagedWords = "The order you'd set can't be read, because its file is damaged, so this is the usual one. A change here starts it again, and the damaged file is kept on the server as api/data/wall-menu.json.bad.";

/**
 * @param {"up" | "down"} way
 * @returns {SVGElement}
 */
function arrow(way) {
  const space = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(space, "svg");
  for (const [key, value] of [["class", "gg-arrow"], ["viewBox", "0 0 24 24"], ["aria-hidden", "true"]]) svg.setAttribute(key, value);
  const line = document.createElementNS(space, "path");
  line.setAttribute("d", way === "up" ? "m6 15 6-6 6 6" : "m6 9 6 6 6-6");
  svg.append(line);
  return svg;
}

/**
 * @param {string} id
 * @param {"up" | "down"} way
 * @param {boolean} last
 * @returns {HTMLButtonElement}
 */
function mover(id, way, last) {
  const one = document.createElement("button");
  one.type = "button";
  one.className = "rl-button";
  one.append(arrow(way));
  one.disabled = last;
  one.dataset.moves = `${id} ${way}`;
  one.setAttribute("aria-label", `Move ${sectionNames[id]} ${way}`);
  one.addEventListener("click", () => {
    if (now === null) return;
    change(moved(now, id, way === "up" ? -1 : 1));
    const find = (/** @type {string} */ to) => /** @type {HTMLButtonElement | null} */ (part("gadgets-menu-list").querySelector(`[data-moves="${id} ${to}"]`));
    const same = find(way);
    (same?.disabled === true ? find(way === "up" ? "down" : "up") : same)?.focus();
  });
  return one;
}

function draw() {
  if (now === null) return;
  const { order, off } = now;
  part("gadgets-menu-list").replaceChildren(...order.map((id, at) => {
    const row = document.createElement("li");
    row.className = "gm-row";
    const label = document.createElement("label");
    label.className = "gp-tick";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = !off.includes(id);
    box.addEventListener("change", () => {
      if (now !== null) change(switched(now, id, box.checked), false);
    });
    const name = document.createElement("span");
    name.textContent = sectionNames[id];
    label.append(box, name);
    row.append(label, mover(id, "up", at === 0), mover(id, "down", at === order.length - 1));
    return row;
  }));
  settled();
}

function settled() {
  if (now === null) return;
  part("gadgets-menu-sub").textContent = shownWords(now);
  part("gadgets-menu-usual").hidden = isUsual(now);
  part("gadgets-menu-none").hidden = now.off.length < now.order.length;
}

/**
 * @param {Order} next
 * @param {boolean} [again]
 */
function change(next, again = true) {
  if (next === now) return;
  now = next;
  changes += 1;
  if (again) draw();
  else settled();
  void save();
}

/**
 * @param {Order} order
 * @returns {Promise<Order | string>}
 */
async function put(order) {
  try {
    const response = await fetch(orderPath, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(order), signal: within(putMostMs) });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (response.ok) return orderFrom(reply) ?? order;
    return `Couldn't save it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
  } catch {
    return outOfReachSays;
  }
}

async function save() {
  if (saving || now === null) return;
  saving = true;
  let sent = 0;
  /** @type {Order | string} */
  let got = "";
  while (sent !== changes) {
    sent = changes;
    got = await put(now);
    if (typeof got !== "string") kept = got;
  }
  saving = false;
  const status = part("gadgets-menu-status");
  if (typeof got !== "string") {
    status.textContent = isUsual(got) ? usualSays : savedSays;
    return;
  }
  now = kept;
  draw();
  status.textContent = got;
}

/**
 * @returns {Promise<void>}
 */
export async function loadMenuOrder() {
  if (saving || Date.now() - readAt < againAfterMs) return;
  const before = changes;
  const status = part("gadgets-menu-status");
  const failed = (/** @type {string} */ words) => {
    missing = false;
    if (now !== null) return;
    status.textContent = words;
    part("gadgets-menu-sub").textContent = "Not loaded";
  };
  try {
    const response = await fetch(orderPath);
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (before !== changes) return;
    if (response.status === 404) {
      missing = true;
      readAt = Date.now();
      return;
    }
    if (!response.ok) return failed(`Couldn't load it: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`);
    const read = orderFrom(reply);
    if (read === null) return failed("Couldn't read the API's reply.");
    const same = now !== null && JSON.stringify(read) === JSON.stringify(now);
    if (isObject(reply) && reply.damaged === true) status.textContent = damagedWords;
    else if (now === null || status.textContent === damagedWords) status.textContent = "";
    readAt = Date.now();
    missing = false;
    kept = read;
    now = read;
    if (!same) draw();
  } catch {
    failed(outOfReachSays);
  }
}

/**
 * @param {boolean} on
 */
export function showMenuOrder(on) {
  part("gadgets-menu").hidden = !on || missing;
}

export function wireMenuOrder() {
  part("gadgets-menu-usual").addEventListener("click", () => {
    if (now !== null) change({ order: [...usualOrder], off: [] });
  });
}
