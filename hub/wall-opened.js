// @ts-check

export const openedPath = "/api/wall/opened";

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
