// @ts-check

/**
 * @typedef {object} DipState
 * @property {boolean} dipped
 * @property {string} line
 * @property {string | null} at
 */

/**
 * @param {unknown} body
 * @param {(at: Date) => string} [when]
 * @returns {string | null}
 */
export function dipShown(body, when = (at) => at.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })) {
  if (typeof body !== "object" || body === null) return null;
  const state = /** @type {Partial<DipState>} */ (body);
  if (typeof state.line !== "string" || state.line === "" || state.line.length > 300) return null;
  const at = typeof state.at === "string" ? new Date(state.at) : null;
  return at === null || Number.isNaN(at.getTime()) ? state.line : `${state.line} (${when(at)})`;
}

/**
 * @param {{ textContent: string | null, hidden: boolean }} element
 * @param {(url: string) => Promise<{ ok: boolean, json(): Promise<unknown> }>} ask
 */
export async function showDip(element, ask) {
  const response = await ask("/api/spotify/dip").catch(() => null);
  const shown = response?.ok === true ? dipShown(await response.json().catch(() => null)) : null;
  element.textContent = shown ?? "";
  element.hidden = shown === null;
}
