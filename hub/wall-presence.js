// @ts-check

export const mostMoves = 1e9;
export const emptyRestMs = 60_000;

/**
 * @param {unknown} view
 * @returns {{ moved: number, empty: boolean } | {}}
 */
export function presenceSigns(view) {
  if (typeof view !== "object" || view === null || !("presence" in view)) return {};
  const presence = view.presence;
  if (typeof presence !== "object" || presence === null || Array.isArray(presence) || Object.keys(presence).sort().join(",") !== "empty,moved") return {};
  const { moved, empty } = /** @type {{ moved: unknown, empty: unknown }} */ (presence);
  if (typeof moved !== "number" || !Number.isSafeInteger(moved) || moved < 0 || moved > mostMoves || typeof empty !== "boolean") return {};
  return { moved, empty };
}
