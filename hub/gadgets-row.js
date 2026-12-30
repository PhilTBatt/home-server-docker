// @ts-check
import { isSetUp, lastHeard, onForMs, sendsReadings, updateView } from "./gadgets-pico.js";
import { isFitted } from "./gadgets-shapes.js";

export const justNowMs = 120_000;
const svgSpace = "http://www.w3.org/2000/svg";

/**
 * @typedef {import("./gadgets-card.js").Gadget} Gadget
 * @typedef {import("./gadgets-shapes.js").Drawing} Drawing
 * @typedef {import("./gadgets-pico.js").PicoReply} PicoReply
 * @typedef {{ words: string, on: boolean, look: boolean }} State
 */

/**
 * @param {string} words
 * @param {boolean} [on]
 * @param {boolean} [look]
 * @returns {State}
 */
const state = (words, on = false, look = false) => ({ words, on, look });

/**
 * @param {Gadget} gadget
 * @param {number} now
 * @param {boolean} [off]
 * @returns {State}
 */
export function stateOf(gadget, now, off = false) {
  if (gadget.pads !== undefined && gadget.pads.length > 0) return gadget.told !== true ? state("Not known") : gadget.plugged === 0 ? state("None on") : state(`${gadget.plugged} on`, true);
  if (typeof gadget.told === "boolean") return (gadget.connected ?? gadget.plugged ?? 0) > 0 ? state("On", true) : state("Not on");
  if (off) return state("Switched off");
  const heardAt = lastHeard(gadget);
  if (gadget.parts === undefined) return heardAt !== null && now - Date.parse(heardAt) < justNowMs ? state("Just used", true) : state("Not lately");
  if (!isSetUp(gadget) && heardAt === null) return state("Not set up", false, true);
  const on = heardAt !== null && now - Date.parse(heardAt) < onForMs;
  if ((gadget.stuck ?? []).some((name) => isFitted(gadget, name))) return state("Key stuck", on, true);
  const update = updateView(gadget, now);
  return update !== null ? state(update.title, on, true) : state(on ? "On" : "Not on", on);
}

/**
 * @param {Gadget} gadget
 * @param {PicoReply | null} reply
 * @returns {string}
 */
export function kindLine(gadget, reply) {
  if (gadget.kind === "pad") {
    if (gadget.pad !== undefined) return "Game pad";
    return (gadget.pads ?? []).length > 0 ? "Every controller" : (gadget.from ?? "Joined through the server");
  }
  const kind = reply?.kinds.find((one) => one.id === gadget.kind)?.name;
  const fitted = (gadget.parts ?? []).flatMap((id) => reply?.parts.find((one) => one.id === id)?.name ?? []).join(", ");
  if (kind !== undefined && kind !== gadget.name) return kind;
  return fitted !== "" ? fitted : sendsReadings(reply, gadget) ? "Sensor board" : (kind ?? "A gadget");
}

/** @type {Pick<Drawing, "marks" | "shapes" | "full">} */
const bare = { marks: "", shapes: [], full: false };
/** @type {Drawing} */
const plainBox = { ...bare, viewBox: "0 0 120 90", body: "M22 12h76a10 10 0 0 1 10 10v46a10 10 0 0 1-10 10H22a10 10 0 0 1-10-10V22a10 10 0 0 1 10-10Z", still: [{ tag: "circle", look: "part", at: { cx: 92, cy: 28, r: 5 } }] };
/** @type {Record<string, Drawing>} */
const rowOnly = {
  camera: { ...bare, viewBox: "0 0 120 90", body: "M22 20h18l8-10h24l8 10h18a10 10 0 0 1 10 10v40a10 10 0 0 1-10 10H22a10 10 0 0 1-10-10V30a10 10 0 0 1 10-10Z", still: [{ tag: "circle", look: "part", at: { cx: 60, cy: 48, r: 20 } }, { tag: "circle", look: "part", at: { cx: 60, cy: 48, r: 9 } }] },
  handheld: { ...bare, viewBox: "0 0 120 90", body: "M20 16h80a14 14 0 0 1 14 14v30a14 14 0 0 1-14 14H20A14 14 0 0 1 6 60V30a14 14 0 0 1 14-14Z", still: [{ tag: "rect", look: "part", at: { x: 34, y: 25, width: 52, height: 40, rx: 4 } }, { tag: "circle", look: "part", at: { cx: 20, cy: 45, r: 7 } }, { tag: "circle", look: "part", at: { cx: 100, cy: 45, r: 7 } }] },
};

/**
 * @param {string} kind
 * @returns {Drawing}
 */
export const plainFor = (kind) => (Object.hasOwn(rowOnly, kind) ? rowOnly[kind] : plainBox);

/**
 * @param {Drawing} plan
 * @returns {SVGElement}
 */
export function rowPicture(plan) {
  const drawn = (/** @type {string} */ tag, /** @type {Record<string, string | number>} */ at) => {
    const one = document.createElementNS(svgSpace, tag);
    for (const [key, value] of Object.entries(at)) one.setAttribute(key, String(value));
    return one;
  };
  const svg = drawn("svg", { class: "gg-pic", viewBox: plan.tight ?? plan.viewBox, "aria-hidden": "true" });
  svg.append(drawn("path", { class: "gg-pic-body", d: plan.body }));
  for (const one of plan.still) svg.append(drawn(one.tag, { ...one.at, class: "gg-pic-still" }));
  for (const one of plan.shapes) svg.append(drawn(one.tag, { ...one.at, class: "gg-pic-key" }));
  return svg;
}
