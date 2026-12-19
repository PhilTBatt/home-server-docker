// @ts-check

export const firstPaths = ["/api/health", "/api/system/features"];

/** @type {Map<string, Promise<Response | null>>} */
const early = new Map();

/**
 * @param {string[]} paths
 */
export function readEarly(paths) {
  for (const path of paths) if (!early.has(path)) early.set(path, fetch(path).catch(() => null));
}

/**
 * @param {string} path
 * @returns {Promise<Response | null> | null}
 */
export function takeEarly(path) {
  const kept = early.get(path) ?? null;
  early.delete(path);
  return kept;
}

export function dropEarly() {
  early.clear();
}

readEarly(firstPaths);
