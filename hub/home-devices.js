// @ts-check

import { deviceKinds, kindWords } from "./wall-devices.js";

export const mostNameLength = 32;
export const kindChoices = deviceKinds.map((kind) => ({ value: kind, label: kindWords[/** @type {keyof typeof kindWords} */ (kind)] }));

/**
 * @param {import("./wall-devices.js").DevicesPage} page
 * @returns {{ text: string, look: boolean }}
 */
export function houseLine(page) {
  const { known, online, newToday } = page.counts;
  if (known === 0) return { text: "No devices found yet", look: false };
  if (page.scout.state !== "ok") return { text: `${known} ${known === 1 ? "device" : "devices"} known \u00b7 here now not known`, look: false };
  return { text: `${online} ${online === 1 ? "device" : "devices"} here${newToday > 0 ? ` \u00b7 ${newToday} new today` : ""}`, look: false };
}

/**
 * @param {string} name
 * @param {string} kind
 * @returns {{ name: string, kind: string } | null}
 */
export function nameBody(name, kind) {
  const trimmed = name.trim();
  if ([...trimmed].length > mostNameLength || !deviceKinds.includes(kind)) return null;
  return { name: trimmed, kind };
}
