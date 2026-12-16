// @ts-check
import { readFileSync } from "node:fs";
import { cardOn } from "./sections.js";

const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");

/**
 * @param {string} card
 * @param {string} flag
 * @param {string} loader
 * @param {string} [needs]
 * @returns {string[]}
 */
export function wiringProblems(card, flag, loader, needs = flag) {
  const row = new RegExp(`^  "${card}": \\{ every: [^\\n]*$`, "m").exec(app)?.[0] ?? "";
  const calls = [...app.matchAll(new RegExp(`^(?!(?:async )?function ).*\\b${loader}\\(`, "gm"))].map((one) => one[0].trim());
  return [
    cardOn(card, { [flag]: true }) ? "" : `${card} doesn't show with ${flag}`,
    cardOn(card, { [flag]: false }) || cardOn(card, {}) ? `${card} shows without ${flag}` : "",
    row.includes(`${loader}(`) ? "" : `${card} isn't what loads ${loader}`,
    row.includes(`knownFeatures?.${needs} === true ? ${loader}() : null`) || needs === flag && !row.includes(`? ${loader}() : null`) ? "" : `${loader} doesn't wait for ${needs}`,
    calls.filter((call) => !call.startsWith(`"${card}"`)).some((call) => /refreshHome|showHome|setInterval/.test(call)) ? `${loader} is also called elsewhere` : "",
  ].filter((problem) => problem !== "");
}
