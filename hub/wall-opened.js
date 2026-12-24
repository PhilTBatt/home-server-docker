// @ts-check

export const openedPath = "/api/wall/opened";

/**
 * @param {string} page
 * @param {string} tab
 * @param {{ touching: boolean, send?: (path: string, init: RequestInit) => Promise<unknown> }} deps
 * @returns {boolean}
 */
export function tellTab(page, tab, deps) {
  if (deps.touching) return false;
  const send = deps.send ?? ((path, init) => fetch(path, init));
  void Promise.resolve()
    .then(() => send(openedPath, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page, tab }) }))
    .catch(() => null);
  return true;
}

/**
 * @param {string} id
 * @param {{ touching: boolean, guest: boolean, send?: (path: string, init: RequestInit) => Promise<unknown> }} deps
 * @returns {boolean}
 */
export function tellOpened(id, deps) {
  if (deps.touching || deps.guest) return false;
  const send = deps.send ?? ((path, init) => fetch(path, init));
  void Promise.resolve()
    .then(() => send(openedPath, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ page: id }) }))
    .catch(() => null);
  return true;
}
