// @ts-check
import { buildLessons, notHeardSays, notSetUpSays, onLine } from "./gadgets-pico.js";
import { readingsWords } from "./room-gadgets.js";

export const notKnownSays = "How it's doing can't be read just now.";
export const gadgetsPageLink = "/#gadgets";
/** @type {Record<string, { href: string, words: string }>} */
export const gadgetDoors = {
  ...Object.fromEntries(Object.entries(buildLessons).map(([kind, lesson]) => [kind, { href: `circuits.html#guide/${lesson.id}`, words: "Open its wiring" }])),
  robot: { href: "drive.html", words: "Drive it" },
};

/**
 * @param {import("./room-gadgets.js").RoomGadget} gadget
 * @param {number} now
 * @param {boolean} [known]
 * @returns {string[]}
 */
export function gadgetLines(gadget, now, known = true) {
  if (!known) return [notKnownSays];
  const lines = [];
  if (!gadget.setUp) lines.push(notSetUpSays);
  else if (gadget.kind === "pad") lines.push(gadget.on === true ? "Connected." : gadget.on === false ? "Not connected." : "Not heard from since the hub last started.");
  else lines.push(gadget.heardAt === null ? notHeardSays : `${onLine(gadget.heardAt, now)}.`);
  const readings = readingsWords(gadget.readings);
  if (readings !== "") lines.push(`${readings}.`);
  if (gadget.update) lines.push("A newer program is ready for it.");
  return lines;
}
