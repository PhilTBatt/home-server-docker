// @ts-check

import { agoWords, deviceKinds, kindWords } from "./wall-devices.js";

export const mostNameLength = 32;
export const kindChoices = deviceKinds.map((kind) => ({ value: kind, label: kindWords[/** @type {keyof typeof kindWords} */ (kind)] }));

/**
 * @param {import("./wall-devices.js").Device} device
 * @param {number} now
 * @returns {string}
 */
export function deviceLine(device, now) {
  const parts = [device.online === true ? "Here now" : device.online === false ? (device.lastSeen === null ? "Away" : `Away, last seen ${agoWords(now - Date.parse(device.lastSeen))}`) : "Not known right now"];
  if (device.ip !== null) parts.push(device.ip);
  if (device.mac !== null) parts.push(device.random ? `${device.mac} (made-up MAC)` : device.mac);
  if (device.firstSeen !== null) parts.push(`first seen ${agoWords(now - Date.parse(device.firstSeen))}`);
  return parts.join(" · ");
}

/**
 * @param {import("./wall-devices.js").DevicesPage} page
 * @param {number} now
 * @returns {string}
 */
export function devicesSummary(page, now) {
  const scout = page.scout.state === "failed" ? page.scout.why ?? "The scout couldn't look." : page.scout.state === "stale" ? page.scout.why ?? "The scout hasn't looked for a while." : `${page.counts.online} here now, ${page.counts.known} known${page.counts.newToday > 0 ? `, ${page.counts.newToday} new today` : ""}. Looked ${page.scout.at === null ? "" : agoWords(now - Date.parse(page.scout.at))}.`;
  const ping = page.scout.ping === "off" ? " Ping sweep off, so quiet devices show as away." : page.scout.ping === "failed" ? ` ${page.scout.pingWhy ?? "The ping sweep failed"}.` : "";
  return `${scout}${ping}${page.guest ? " Guest mode: no addresses." : ""}`;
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
