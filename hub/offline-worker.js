// @ts-check
import { isShare, sharePath, takeShare } from "./share-worker.js";

export const workerPath = "/app-worker.js";
export const workerMarker = '<meta name="offline-worker" content="app-worker.js">';
export const shellPrefix = "hub-shell-";
export const nowCache = "hub-now";
export const keptCache = "hub-kept";
export const phonePaths = Object.freeze(["/", "/index.html"]);
export const pageWaitMs = 5_000;
export const copyTiming = "hub-copy";
const nowKey = "/hub-now";

/**
 * @typedef {{ method: string, url: string, mode: string, headers: { has(name: string): boolean } }} Asked
 * @typedef {{ cache: string, stamp: number, online: boolean, failed: boolean, pending: Promise<unknown>[] }} Copy
 */

/**
 * @param {string} path
 * @returns {boolean}
 */
export function isApi(path) {
  return path === "/api" || path.startsWith("/api/");
}

/**
 * @param {Asked} request
 * @param {string} origin
 * @param {boolean} fromPhone
 * @returns {"network" | "shell"}
 */
export function wayFor(request, origin, fromPhone) {
  if (request.method !== "GET") return "network";
  const url = new URL(request.url);
  if (url.origin !== origin || isApi(url.pathname)) return "network";
  if (request.mode === "navigate") return phonePaths.includes(url.pathname) ? "shell" : "network";
  if (!fromPhone || request.headers.has("range") || url.pathname.endsWith(".pmtiles")) return "network";
  return "shell";
}

/**
 * @param {string} name
 * @returns {number}
 */
export function stampOf(name) {
  const stamp = Number(name.slice(shellPrefix.length).split("-")[0]);
  return name.startsWith(shellPrefix) && Number.isSafeInteger(stamp) ? stamp : -1;
}

/**
 * @param {(init: { pathname: string }) => unknown} pattern
 */
export function workerRoutes(pattern) {
  return [
    { condition: { urlPattern: pattern({ pathname: "/api/*" }) }, source: "network" },
    { condition: { requestMethod: "POST", urlPattern: pattern({ pathname: sharePath }) }, source: "fetch-event" },
    ...phonePaths.map((pathname) => ({ condition: { requestMode: "navigate", urlPattern: pattern({ pathname }) }, source: "fetch-event" })),
    { condition: { requestMode: "navigate" }, source: "network" },
  ];
}

/**
 * @param {any} scope
 * @param {number} [waitMs]
 */
export function createWorker(scope, waitMs = pageWaitMs) {
  /** @type {Map<string, Copy>} */
  const phone = new Map();
  const origin = new URL(scope.registration.scope).origin;
  const pageKey = `${origin}/`;
  let made = 0;
  let retired = false;

  /** @param {Request} request */
  const fresh = (request) => {
    const headers = new Headers(request.headers);
    for (const name of ["if-none-match", "if-modified-since"]) headers.delete(name);
    return new Request(request, { cache: "no-cache", headers });
  };

  /**
   * @param {Response} response
   * @param {boolean} [copied]
   */
  const unkept = (response, copied = false) => {
    if (response.status < 200 || response.status > 599) return response;
    const headers = new Headers(response.headers);
    headers.set("cache-control", "no-cache");
    if (copied) headers.set("server-timing", copyTiming);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };

  /** @returns {Promise<string | null>} */
  const current = async () => {
    const found = await (await scope.caches.open(nowCache)).match(nowKey);
    return found === undefined ? null : await found.text();
  };

  const retire = async () => {
    retired = true;
    for (const key of await scope.caches.keys()) if (key.startsWith("hub-")) await scope.caches.delete(key);
    await scope.registration.unregister();
  };

  /**
   * @param {string} cache
   * @param {string} key
   * @param {Response} response
   */
  const put = async (cache, key, response) => {
    if (retired) return false;
    try {
      await (await scope.caches.open(cache)).put(key, response);
      return true;
    } catch {
      return false;
    }
  };

  /**
   * @param {Copy} copy
   * @param {string} key
   * @param {Response} response
   */
  const save = (copy, key, response) => {
    const saving = put(copy.cache, key, response).then((saved) => {
      if (!saved) copy.failed = true;
    });
    copy.pending.push(saving);
    return saving;
  };

  /**
   * @param {Copy} copy
   * @param {Response} response
   */
  const keepPage = async (copy, response) => {
    const text = await response.clone().text().catch(() => null);
    if (text !== null && !text.includes(workerMarker)) return retire();
    if (text === null) copy.failed = true;
    else await save(copy, pageKey, response);
  };

  /**
   * @param {Copy} copy
   */
  const whole = async (copy) => {
    for (let done = 0; done < copy.pending.length; done++) await copy.pending[done];
    const cache = copy.cache;
    const was = await current();
    if (copy.failed || retired || (was !== null && stampOf(was) > stampOf(cache))) return;
    await put(nowCache, nowKey, new Response(cache));
    const live = new Set();
    for (const client of await scope.clients.matchAll({ type: "window" })) live.add(phone.get(client.id)?.cache);
    for (const key of await scope.caches.keys()) if (key.startsWith(shellPrefix) && key !== cache && !live.has(key)) await scope.caches.delete(key);
  };

  /**
   * @param {any} event
   * @returns {Promise<Response>}
   */
  const navigate = async (event) => {
    made += 1;
    const stamp = Date.now();
    const cache = `${shellPrefix}${stamp}-${made}`;
    /** @type {Response} */
    let response;
    const control = new AbortController();
    const timer = setTimeout(() => control.abort(), waitMs);
    try {
      response = await scope.fetch(new Request(fresh(event.request), { signal: control.signal }));
    } catch {
      const kept = await current();
      const page = kept === null ? undefined : await (await scope.caches.open(kept)).match(pageKey, { ignoreVary: true });
      if (kept === null || page === undefined) return Response.error();
      phone.set(event.resultingClientId, { cache: kept, stamp: stampOf(kept), online: false, failed: false, pending: [] });
      return unkept(page, true);
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 200 && response.type === "basic") {
      /** @type {Copy} */
      const copy = { cache, stamp, online: true, failed: false, pending: [] };
      phone.set(event.resultingClientId, copy);
      event.waitUntil(keepPage(copy, response.clone()));
    }
    return unkept(response);
  };

  /**
   * @param {any} event
   * @param {Copy} copy
   * @returns {Promise<Response>}
   */
  const shell = async (event, copy) => {
    if (!copy.online) {
      const found = await (await scope.caches.open(copy.cache)).match(event.request.url, { ignoreVary: true });
      return found === undefined ? Response.error() : unkept(found);
    }
    /** @type {Response} */
    let response;
    try {
      response = await scope.fetch(fresh(event.request));
    } catch (error) {
      copy.failed = true;
      throw error;
    }
    if (response.status === 200 && response.type === "basic") event.waitUntil(save(copy, event.request.url, response.clone()));
    return unkept(response);
  };

  scope.addEventListener("install", (/** @type {any} */ event) => {
    scope.skipWaiting();
    if (typeof event.addRoutes !== "function" || typeof scope.URLPattern !== "function") return;
    try {
      event.waitUntil(Promise.resolve(event.addRoutes(workerRoutes((init) => new scope.URLPattern(init)))).catch(() => undefined));
    } catch {
      return;
    }
  });

  scope.addEventListener("activate", (/** @type {any} */ event) => {
    event.waitUntil(scope.clients.claim());
  });

  scope.addEventListener("fetch", (/** @type {any} */ event) => {
    const request = event.request;
    if (retired) return;
    if (isShare(request, origin)) {
      event.respondWith(takeShare(scope, request, origin));
      return;
    }
    if (request.mode === "navigate") {
      if (wayFor(request, origin, false) === "shell") event.respondWith(navigate(event));
      return;
    }
    const copy = phone.get(event.clientId);
    if (copy === undefined || wayFor(request, origin, true) !== "shell") return;
    event.respondWith(shell(event, copy));
  });

  scope.addEventListener("message", (/** @type {any} */ event) => {
    const copy = phone.get(event.source?.id);
    if (event.data !== "whole" || copy === undefined || !copy.online) return;
    event.waitUntil(whole(copy));
  });
}
