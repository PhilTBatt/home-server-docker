// @ts-check

export const saidMost = 300;

/**
 * @param {unknown} reply
 * @returns {string}
 */
export function saidFirst(reply) {
  if (typeof reply !== "object" || reply === null) return "";
  const { say, held, open } = /** @type {Record<string, unknown>} */ (reply);
  if (typeof say !== "string" || typeof open !== "object" || open === null) return "";
  const step = /** @type {Record<string, unknown>} */ (open);
  if (held === true) return say.slice(0, saidMost);
  const at = say.indexOf(`Step ${step.step} of ${step.of}.`);
  if (at >= 0) return say.slice(0, at).trim().slice(0, saidMost);
  return typeof step.say === "string" && say.includes(step.say) ? "" : say.slice(0, saidMost);
}
