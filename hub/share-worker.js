// @ts-check

export const sharePath = "/share.html";
export const shareCache = "hub-shared-file";
export const shareKey = "/shared-file";
export const shareMostBytes = 100 * 1024 * 1024;
export const shareWordsMost = 4000;
export const shareNameHeader = "x-file-name";
export const shareFileTypes = Object.freeze(["model/3mf", "model/stl", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", "application/vnd.ms-3mfdocument", "application/sla", "application/vnd.ms-pki.stl", "application/octet-stream", ".3mf", ".stl"]);

/**
 * @param {{ method: string, url: string }} request
 * @param {string} origin
 * @returns {boolean}
 */
export function isShare(request, origin) {
  if (request.method !== "POST") return false;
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
 * @param {any} scope
 * @param {Request} request
 * @param {string} origin
 * @returns {Promise<Response>}
 */
export async function takeShare(scope, request, origin) {
  /** @type {Record<string, string>} */
  const words = {};
  let kept = "none";
  try {
    const form = await request.formData();
    for (const name of ["title", "text", "url"]) {
      const value = form.get(name);
      if (typeof value === "string" && value !== "") words[name] = value.slice(0, shareWordsMost);
    }
    const file = /** @type {File | undefined} */ (form.getAll("files").find((one) => typeof one !== "string"));
    await scope.caches.delete(shareCache);
    if (file !== undefined) {
      if (file.size > shareMostBytes) kept = "big";
      else if (file.size === 0) kept = "failed";
      else {
        await (await scope.caches.open(shareCache)).put(shareKey, new Response(file, { headers: { "content-type": "application/octet-stream", [shareNameHeader]: encodeURIComponent(String(file.name).slice(-200)) } }));
        kept = "file";
      }
    }
  } catch {
    kept = "failed";
  }
  const to = new URL(sharePath, origin);
  for (const [name, value] of Object.entries(words)) to.searchParams.set(name, value);
  if (kept !== "none") to.searchParams.set("file", kept);
  return Response.redirect(to.href, 303);
}
