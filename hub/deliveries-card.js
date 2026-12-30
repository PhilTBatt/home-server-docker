// @ts-check
import { hiddenWords } from "./email-view.js";
import { createSeeAll } from "./see-all.js";
import { tileRead } from "./tile-reads.js";

/**
 * @typedef {"dispatched" | "dated" | "out" | "delivered"} DeliveryStatus
 * @typedef {{ id: string, shop: string | null, ref: string | null, item: string | null, status: DeliveryStatus, day: string | null, lastDay: string | null, at: string, today: boolean, said: string }} DeliveryShown
 * @typedef {{ source: { state: "ok" | "failed", why: string | null }, at: string | null, guest: boolean, locked?: boolean, today: string, count: number, todayCount: number, deliveries: DeliveryShown[] }} DeliveriesReply
 * @typedef {{ title: string, detail: string, today: boolean, delivered: boolean }} DeliveryLine
 */

export const deliveriesEveryMs = 120_000;
export const deliveriesStatuses = ["dispatched", "dated", "out", "delivered"];
export const deliveriesMost = 40;
const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const clockWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const dayWords = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric", month: "short" });
const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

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
function isWords(value, most) {
  return value === null || (typeof value === "string" && value.length > 0 && [...value].length <= most && !/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/.test(value));
}

/**
 * @param {unknown} value
 * @returns {boolean}
 */
function isDay(value) {
  return value === null || (typeof value === "string" && dayPattern.test(value));
}

/**
 * @param {unknown} value
 * @returns {value is DeliveryShown}
 */
export function isDelivery(value) {
  if (!isObject(value)) return false;
  return (
    typeof value.id === "string" &&
    /^[0-9a-f]{8}$/.test(value.id) &&
    isWords(value.shop, 30) &&
    (value.ref === null || (typeof value.ref === "string" && /^[A-Z0-9]{4}$/.test(value.ref))) &&
    isWords(value.item, 61) &&
    deliveriesStatuses.includes(/** @type {string} */ (value.status)) &&
    isDay(value.day) &&
    isDay(value.lastDay) &&
    typeof value.at === "string" &&
    value.at.length <= 40 &&
    typeof value.today === "boolean" &&
    typeof value.said === "string" &&
    value.said.length <= 120
  );
}

/**
 * @param {unknown} value
 * @returns {value is DeliveriesReply}
 */
export function isDeliveriesReply(value) {
  if (!isObject(value) || !isObject(value.source) || typeof value.guest !== "boolean" || typeof value.today !== "string" || !Array.isArray(value.deliveries)) return false;
  if (value.source.state !== "ok" && value.source.state !== "failed") return false;
  if (value.source.why !== null && typeof value.source.why !== "string") return false;
  return value.deliveries.length <= deliveriesMost && value.deliveries.every(isDelivery);
}

/**
 * @param {DeliveryShown} one
 * @returns {DeliveryLine}
 */
export function deliveryLine(one) {
  const title = one.shop ?? one.item ?? "A parcel";
  const said = one.said.charAt(0).toUpperCase() + one.said.slice(1);
  const parts = [said, one.shop !== null && one.item !== null ? one.item : null, one.ref === null ? null : `order\u00a0\u2026\u2060${one.ref}`].filter((part) => part !== null);
  return { title, detail: parts.join(" \u00b7 "), today: one.today, delivered: one.status === "delivered" };
}

/**
 * @param {DeliveriesReply} reply
 * @returns {string}
 */
function knownAt(reply) {
  if (reply.at === null || !Number.isFinite(Date.parse(reply.at))) return "When the email was last read";
  const at = new Date(reply.at);
  return dayKey.format(at) === reply.today ? `At ${clockWords.format(at)}` : `On ${dayWords.format(at)} at ${clockWords.format(at)}`;
}

/**
 * @param {DeliveriesReply} reply
 * @returns {{ summary: string, lines: DeliveryLine[], note: string }}
 */
export function deliveriesView(reply) {
  if (reply.guest || reply.locked === true) return { summary: hiddenWords[reply.locked === true ? "locked" : "guest"], lines: [], note: "" };
  const lines = reply.deliveries.map(deliveryLine);
  const coming = reply.deliveries.filter((one) => one.status !== "delivered").length;
  const failed = reply.source.state === "failed";
  const known = reply.todayCount > 0 ? `${reply.todayCount} coming today, ${coming} on the way in all.` : coming > 0 ? `${coming} on the way.` : reply.deliveries.length === 1 ? "The one that was coming has come." : `All ${reply.deliveries.length} that were coming have come.`;
  const nothing = failed ? "The hub can't say what's on its way." : "Nothing on its way that your email mentions.";
  const summary = reply.deliveries.length === 0 ? nothing : failed ? `${knownAt(reply)}: ${known.charAt(0).toLowerCase()}${known.slice(1)}` : known;
  const note = failed ? `The email couldn't be read just now: ${(reply.source.why ?? "no reason given").replace(/: open google\.html on the hub$/, "")}.${reply.deliveries.length === 0 ? "" : " Showing what the hub already knew."}` : "From your unread email. Delivered ones go after a day.";
  return { summary, lines, note };
}

const deliverySteps = { dispatched: 1, dated: 1, out: 2, delivered: 3 };

/**
 * @param {DeliveriesReply} reply
 * @returns {import("./home-tiles.js").Part[]}
 */
export function deliveriesTile(reply) {
  if (reply.guest || reply.locked === true) return [{ is: "line", text: hiddenWords[reply.locked === true ? "locked" : "guest"] }];
  const coming = reply.deliveries.filter((one) => one.status !== "delivered");
  const out = coming.filter((one) => one.status === "out");
  const due = coming.filter((one) => one.today);
  const first = out[0] ?? due[0] ?? coming[0] ?? reply.deliveries[0];
  if (first === undefined) return reply.source.state === "failed" ? [{ is: "look", text: "The email couldn't be read" }] : [{ is: "quiet", text: "Nothing on its way.", chip: "No parcels" }];
  const title = out.length > 0 ? `${out.length} out today` : due.length > 0 ? `${due.length} due today` : coming.length > 0 ? `${coming.length} on the way` : `${reply.deliveries.length} delivered`;
  const more = (coming.length === 0 ? reply.deliveries : coming).length - 1;
  return [
    { is: "title", text: title },
    { is: "picture", picture: { draw: "steps", step: deliverySteps[first.status] } },
    { is: "line", text: `${first.item ?? first.shop ?? "A parcel"}${more === 0 ? "" : ` \u00b7 ${more} more${coming.length === 0 ? "" : " coming"}`}` },
  ];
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

export const deliveriesFirst = 6;
/** @type {ReturnType<typeof createSeeAll> | null} */
let seeAll = null;
/** @type {DeliveriesReply | null} */
let last = null;

/**
 * @param {DeliveriesReply} reply
 */
function draw(reply) {
  const view = deliveriesView(reply);
  last = reply;
  seeAll ??= createSeeAll(part("deliveries-all"), { most: deliveriesFirst, all: (total) => `See all ${total}`, redraw: () => (last === null ? undefined : draw(last)) });
  part("deliveries-summary").textContent = view.summary;
  part("deliveries-note").textContent = view.note;
  const shown = seeAll.shown(view.lines).length;
  part("deliveries-list").replaceChildren(
    ...view.lines.filter((line, index) => index < shown || line.today).map((line) => {
      const item = document.createElement("li");
      item.className = `deliveries-item${line.today ? " deliveries-today" : ""}${line.delivered ? " deliveries-done" : ""}`;
      const title = document.createElement("span");
      title.className = "deliveries-title";
      title.textContent = line.title;
      const detail = document.createElement("span");
      detail.className = "deliveries-detail";
      detail.textContent = line.detail;
      item.append(title, detail);
      return item;
    }),
  );
}

export async function loadDeliveries() {
  const summary = part("deliveries-summary");
  try {
    const response = await fetch("/api/deliveries", { cache: "no-store" });
    /** @type {unknown} */
    const reply = await response.json().catch(() => null);
    if (!response.ok) {
      summary.textContent = `Couldn't load the deliveries: ${isObject(reply) && typeof reply.error === "string" ? reply.error : `the API replied ${response.status}`}.`;
      return false;
    }
    if (!isDeliveriesReply(reply)) {
      summary.textContent = "Couldn't read the API's reply.";
      return false;
    }
    draw(reply);
    tileRead("deliveries-card", reply);
  } catch {
    summary.textContent = "Couldn't reach the API.";
    return false;
  }
}

/**
 * @param {boolean} on
 */
export function showDeliveries(on) {
  part("deliveries-card").hidden = !on;
}
