// @ts-check
const mark = "old-page-refreshed ";
export const againMs = 60_000;
export const leavingMs = 10_000;

/**
 * @param {string} here
 * @param {{ name: string }[]} loaded
 * @returns {string[]}
 */
export function filesOf(here, loaded) {
  const page = new URL(here);
  page.hash = "";
  const files = loaded.map((one) => new URL(one.name, page)).filter((one) => one.origin === page.origin && /\.(js|mjs|css)$/.test(one.pathname));
  return [...new Set([page.href, ...files.map((one) => one.href)])];
}

/**
 * @param {any} scope
 * @returns {Promise<boolean>}
 */
export async function refreshed(scope) {
  const key = `${mark}${new URL(scope.location.href).pathname}`;
  const last = Number(scope.sessionStorage.getItem(key) ?? 0);
  if (Math.abs(Date.now() - last) < againMs) return false;
  scope.sessionStorage.setItem(key, String(Date.now()));
  const files = filesOf(scope.location.href, scope.performance.getEntriesByType("resource"));
  await Promise.all(files.map((file) => scope.fetch(file, { cache: "reload" }).then((/** @type {Response} */ answer) => answer.arrayBuffer(), () => null)));
  scope.location.reload();
  return true;
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (await refreshed(window)) await new Promise((resolve) => setTimeout(resolve, leavingMs));
  throw new Error("This part of the page is gone from the hub, and getting the page again didn't bring it back.");
}
