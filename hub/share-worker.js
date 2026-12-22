// @ts-check

export const sharePath = "/share.html";
export const shareCache = "hub-shared-file";
export const shareKey = "/shared-file";
export const shareMostBytes = 100 * 1024 * 1024;
export const shareWordsMost = 4000;
export const shareNameHeader = "x-file-name";
export const shareAtHeader = "x-shared-at";
export const shareKeepMs = 15 * 60 * 1000;
export const shareFields = Object.freeze(["title", "text", "url", "files"]);
export const shareFileTypes = Object.freeze(["model/3mf", "model/stl", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", "application/vnd.ms-3mfdocument", "application/sla", "application/vnd.ms-pki.stl", "application/octet-stream", ".3mf", ".stl"]);

/**
 * @param {{ method: string, url: string, mode?: string }} request
 * @param {string} origin
 * @returns {boolean}
 */
export function isShare(request, origin) {
  if (request.method !== "POST") return false;
  if (request.mode !== undefined && request.mode !== "navigate") return false;
  const url = new URL(request.url);
  return url.origin === origin && url.pathname === sharePath;
}

/**
 * @param {string} name
 * @returns {"3mf" | "stl" | null}
 */
export function sharedKind(name) {
  const lower = name.toLowerCase();
  return lower.endsWith(".3mf") ? "3mf" : lower.endsWith(".stl") ? "stl" : null;
}

/**
 * @param {{ referrer?: string }} request
 * @param {string} origin
 * @returns {boolean}
 */
export function fromAnotherSite(request, origin) {
  const from = request.referrer;
  if (typeof from !== "string" || from === "" || from === "about:client") return false;
  try {
    const url = new URL(from);
    return (url.protocol === "http:" || url.protocol === "https:") && url.origin !== origin;
  } catch {
    return true;
  }
}

/**
 * @param {any} scope
 * @param {Request} request
 * @param {string} origin
 * @param {number} [now]
 * @returns {Promise<Response>}
 */
export async function takeShare(scope, request, origin, now = Date.now()) {
  /** @type {Record<string, string>} */
  const words = {};
  let kept = "none";
  if (fromAnotherSite(request, origin)) {
    const refused = new URL(sharePath, origin);
    refused.searchParams.set("file", "refused");
    return Response.redirect(refused.href, 303);
  }
  try {
    const form = await request.formData();
    const odd = [...form.keys()].some((name) => !shareFields.includes(name));
    for (const name of ["title", "text", "url"]) {
      const value = form.get(name);
      if (typeof value === "string" && value !== "") words[name] = value.slice(0, shareWordsMost);
    }
    const file = /** @type {File | undefined} */ (form.getAll("files").find((one) => typeof one !== "string"));
    await scope.caches.delete(shareCache);
    if (odd) kept = "refused";
    else if (file !== undefined) {
      if (file.size > shareMostBytes) kept = "big";
      else if (file.size === 0) kept = "failed";
      else if (sharedKind(String(file.name)) === null) kept = "other";
      else {
        await (await scope.caches.open(shareCache)).put(shareKey, new Response(file, { headers: { "content-type": "application/octet-stream", [shareNameHeader]: encodeURIComponent(String(file.name).slice(-200)), [shareAtHeader]: String(now) } }));
        kept = "file";
      }
    }
  } catch {
    kept = "failed";
  }
  const to = new URL(sharePath, origin);
  if (kept !== "refused") for (const [name, value] of Object.entries(words)) to.searchParams.set(name, value);
  if (kept !== "none") to.searchParams.set("file", kept);
  return Response.redirect(to.href, 303);
}
