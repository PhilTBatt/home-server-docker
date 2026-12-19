// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { copyTiming, createWorker, isApi, keptCache, nowCache, phonePaths, shellPrefix, wayFor, workerMarker, workerPath, workerRoutes } from "./offline-worker.js";
import { pageReplies } from "./page-replies.js";

const origin = "https://hub.home";

/**
 * @param {string} path
 * @param {{ mode?: string, method?: string, range?: boolean, from?: string }} [how]
 */
function asked(path, how = {}) {
  const request = new Request(new URL(path, how.from ?? origin), { method: how.method ?? "GET", headers: how.range === true ? { range: "bytes=0-9" } : {} });
  if (how.mode !== undefined) Object.defineProperty(request, "mode", { value: how.mode });
  return request;
}

/** @type {{ broken: string | null }} */
const saving = { broken: null };

function fakeCaches() {
  /** @type {Map<string, Map<string, { body: string, status: number }>>} */
  const stores = new Map();
  /** @param {string | Request} key */
  const urlOf = (key) => (typeof key === "string" ? new URL(key, origin).href : key.url);
  return {
    stores,
    /** @param {string} name */
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = /** @type {Map<string, { body: string, status: number }>} */ (stores.get(name));
      return {
        /** @param {string | Request} key @param {Response} response */
        async put(key, response) {
          if (saving.broken !== null && urlOf(key).endsWith(saving.broken)) throw new Error("the disk is full");
          store.set(urlOf(key), { body: await response.text(), status: response.status });
        },
        /** @param {string | Request} key */
        async match(key) {
          const one = store.get(urlOf(key));
          return one === undefined ? undefined : new Response(one.body, { status: one.status });
        },
      };
    },
    /** @param {string} name */
    async delete(name) {
      return stores.delete(name);
    },
    async keys() {
      return [...stores.keys()];
    },
  };
}

/**
 * @param {Record<string, string>} files
 */
function fakeWorker(files) {
  /** @type {Record<string, ((event: any) => void)[]>} */
  const heard = {};
  const caches = fakeCaches();
  const state = { files, offline: false, hang: false, unregistered: false, live: /** @type {string[]} */ ([]), fetched: /** @type {{ path: string, cache: string, asks: boolean }[]} */ ([]), answered: /** @type {(string | null)[]} */ ([]), timing: /** @type {(string | null)[]} */ ([]) };
  const scope = {
    registration: { scope: `${origin}/`, unregister: async () => void (state.unregistered = true) },
    caches,
    clients: { matchAll: async () => state.live.map((id) => ({ id })), claim: async () => undefined },
    skipWaiting: () => undefined,
    URLPattern,
    /** @param {Request} request */
    fetch: async (request) => {
      const path = new URL(request.url).pathname;
      state.fetched.push({ path, cache: request.cache, asks: request.headers.has("if-none-match") || request.headers.has("if-modified-since") });
      if (state.offline) throw new TypeError("fetch failed");
      if (state.hang) return new Promise((_, fail) => request.signal.addEventListener("abort", () => fail(new Error("aborted"))));
      const body = state.files[path];
      const response = new Response(body ?? "not here", { status: body === undefined ? 404 : 200 });
      Object.defineProperty(response, "type", { value: "basic" });
      return response;
    },
    /** @param {string} type @param {(event: any) => void} run */
    addEventListener: (type, run) => void (heard[type] ??= []).push(run),
  };
  createWorker(scope, 40);

  /**
   * @param {string} type
   * @param {Record<string, unknown>} fields
   */
  const fire = async (type, fields) => {
    /** @type {Promise<unknown>[]} */
    const waits = [];
    /** @type {Promise<Response> | null} */
    let answer = null;
    const event = { ...fields, respondWith: (/** @type {Promise<Response>} */ given) => void (answer = given), waitUntil: (/** @type {Promise<unknown>} */ given) => void waits.push(given) };
    for (const run of heard[type] ?? []) run(event);
    const response = answer === null ? null : await /** @type {Promise<Response>} */ (answer).catch(() => "failed");
    if (response instanceof Response && response.type !== "error") state.answered.push(response.headers.get("cache-control"));
    if (response instanceof Response && response.type !== "error") state.timing.push(response.headers.get("server-timing"));
    for (let done = 0; done < waits.length; done++) await waits[done];
    return response;
  };

  return {
    state,
    caches,
    fire,
    /** @param {string} path @param {string} client */
    open: async (path, client) => {
      state.live.push(client);
      return fire("fetch", { request: asked(path, { mode: "navigate" }), clientId: "", resultingClientId: client });
    },
    /** @param {string} path @param {string} client @param {Record<string, string>} [headers] */
    load: (path, client, headers = {}) => fire("fetch", { request: new Request(new URL(path, origin), { headers }), clientId: client }),
    /** @param {string} client */
    whole: (client) => fire("message", { data: "whole", source: { id: client } }),
  };
}

/**
 * @param {Response | string | null} response
 * @returns {Promise<string>}
 */
async function bodyOf(response) {
  if (response === null) return "passed by";
  if (typeof response === "string" || response.type === "error") return "nothing";
  return response.text();
}

/**
 * @param {string} version
 * @param {boolean} [marked]
 */
function build(version, marked = true) {
  return { "/": `<html>${marked ? workerMarker : ""}${version}</html>`, "/index.html": `<html>${marked ? workerMarker : ""}${version}</html>`, "/app.js": `app ${version}`, "/style.css": `style ${version}`, "/kept.js": `kept ${version}`, "/wall.html": `wall ${version}`, "/wall.js": `wall script ${version}`, "/api/trains": `{"to":"${version}"}` };
}

test("the phone page and its own files are the only things the worker serves: every route of the API, every other page and every other page's files go past it", () => {
  const routes = Object.keys(pageReplies());
  assert.ok(routes.length > 50, "the list of the phone's routes is there");
  for (const route of [...routes, "/api", "/api/privacy/phone-inbox/forget"]) {
    assert.equal(isApi(route), true, route);
    for (const from of [true, false]) {
      assert.equal(wayFor(asked(route), origin, from), "network", route);
      assert.equal(wayFor(asked(route, { mode: "navigate" }), origin, from), "network", route);
    }
  }
  const others = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".html") && name !== "index.html");
  assert.ok(others.includes("wall.html") && others.includes("circuits.html") && others.includes("share.html"), others.join(" "));
  for (const name of others) assert.equal(wayFor(asked(`/${name}`, { mode: "navigate" }), origin, true), "network", name);
  for (const path of phonePaths) assert.equal(wayFor(asked(path, { mode: "navigate" }), origin, false), "shell", path);
  assert.equal(wayFor(asked("/app.js"), origin, true), "shell");
  assert.equal(wayFor(asked("/wall.js"), origin, false), "network", "another page's file");
  assert.equal(wayFor(asked("/app.js", { method: "POST" }), origin, true), "network");
  assert.equal(wayFor(asked("/app.js", { from: "https://sandbox.home" }), origin, true), "network");
  assert.equal(wayFor(asked("/map/tiles/uk.pmtiles", { range: true }), origin, true), "network");
  assert.equal(wayFor(asked("/map/tiles/uk.pmtiles"), origin, true), "network");
});

test("Chrome's own router sends the API and every other page straight to the network, before the worker's code runs", () => {
  const routes = workerRoutes((init) => new URLPattern(init));
  /**
   * @param {string} path
   * @param {string} mode
   */
  const source = (path, mode) => routes.find((route) => (route.condition.requestMode === undefined || route.condition.requestMode === mode) && (route.condition.urlPattern === undefined || /** @type {URLPattern} */ (route.condition.urlPattern).test(new URL(path, origin))))?.source ?? "fetch-event";
  assert.equal(source("/api/trains", "cors"), "network");
  assert.equal(source("/api/forecast/here?x=1", "navigate"), "network");
  assert.equal(source("/wall.html", "navigate"), "network");
  assert.equal(source("/circuits.html", "navigate"), "network");
  assert.equal(source("/", "navigate"), "fetch-event");
  assert.equal(source("/index.html", "navigate"), "fetch-event");
  assert.equal(source("/app.js", "cors"), "fetch-event");
});

test("after an update the phone gets the new version online and offline, never the old one and never a mix of the two", async () => {
  const worker = fakeWorker(build("v1"));
  assert.equal(await bodyOf(await worker.open("/", "a")), `<html>${workerMarker}v1</html>`);
  assert.equal(await bodyOf(await worker.load("/app.js", "a")), "app v1");
  assert.equal(await bodyOf(await worker.load("/style.css", "a")), "style v1");
  await worker.whole("a");

  worker.state.files = build("v2");
  worker.state.live = [];
  assert.equal(await bodyOf(await worker.open("/", "b")), `<html>${workerMarker}v2</html>`, "online, the page is the server's");
  assert.equal(await bodyOf(await worker.load("/app.js", "b")), "app v2");
  assert.equal(await bodyOf(await worker.load("/style.css", "b", { "if-none-match": '"v1"' })), "style v2", "the page's own old copy isn't asked about: the whole file comes back for the copy");
  assert.ok(worker.state.fetched.every((one) => one.cache === "no-cache" && !one.asks), "the browser's own copy is checked every time");
  await worker.whole("b");

  worker.state.offline = true;
  worker.state.live = [];
  assert.equal(await bodyOf(await worker.open("/", "c")), `<html>${workerMarker}v2</html>`, "offline, the last whole version");
  assert.equal(await bodyOf(await worker.load("/app.js", "c")), "app v2");
  assert.equal(await bodyOf(await worker.load("/style.css", "c")), "style v2");
  assert.equal(await bodyOf(await worker.load("/kept.js", "c")), "nothing", "a file that version never loaded isn't made up from another");
  assert.equal(await bodyOf(await worker.open("/index.html", "d")), `<html>${workerMarker}v2</html>`);
  assert.ok(worker.state.answered.length > 8 && worker.state.answered.every((one) => one === "no-cache"), "nothing it answers may be used again by the page without asking it, online or offline");
  assert.equal([...worker.caches.stores.keys()].filter((name) => name.startsWith(shellPrefix)).length, 1, "the old version is gone");

  worker.state.offline = false;
  worker.state.files = build("v3");
  assert.equal(await bodyOf(await worker.open("/", "e")), `<html>${workerMarker}v3</html>`);
  assert.equal(await bodyOf(await worker.load("/app.js", "e")), "app v3");
  worker.state.offline = true;
  assert.equal(await bodyOf(await worker.load("/style.css", "e")), "nothing", "a page from the server never gets an old file when the network drops");
  assert.equal(await bodyOf(await worker.open("/", "f")), `<html>${workerMarker}v2</html>`, "a version that never finished loading isn't used");
  assert.equal(await bodyOf(await worker.load("/app.js", "f")), "app v2", "and its page gets its own files");
  assert.equal(await bodyOf(await worker.load("/style.css", "f")), "style v2");
});

test("offline with nothing whole yet, the phone gets the browser's own offline page, not an old copy", async () => {
  const worker = fakeWorker(build("v1"));
  await worker.open("/", "a");
  await worker.load("/app.js", "a");
  worker.state.offline = true;
  assert.equal(await bodyOf(await worker.open("/", "b")), "nothing");
  const fresh = fakeWorker(build("v1"));
  fresh.state.offline = true;
  assert.equal(await bodyOf(await fresh.open("/", "a")), "nothing");
});

test("the wall, every other page and the API are never answered or kept by the worker", async () => {
  const worker = fakeWorker(build("v1"));
  assert.equal(await bodyOf(await worker.open("/wall.html", "wall")), "passed by");
  assert.equal(await bodyOf(await worker.load("/wall.js", "wall")), "passed by");
  assert.equal(await bodyOf(await worker.load("/app.js", "wall")), "passed by", "a file the phone page uses too, asked for by the wall");
  await worker.whole("wall");
  await worker.open("/", "phone");
  assert.equal(await bodyOf(await worker.load("/api/trains", "phone")), "passed by");
  assert.equal(await bodyOf(await worker.fire("fetch", { request: asked("/api/trains", { method: "POST" }), clientId: "phone" })), "passed by");
  await worker.whole("phone");
  const kept = [...worker.caches.stores.values()].flatMap((store) => [...store.keys()]);
  assert.deepEqual(kept.filter((url) => url.includes("/api/") || url.includes("wall")), []);
  assert.deepEqual(worker.state.fetched.map((one) => one.path), ["/"], "it only fetched the phone page itself");
  worker.state.offline = true;
  assert.equal(await bodyOf(await worker.open("/wall.html", "wall-2")), "passed by", "offline, the wall gets the network's answer, as it would with no worker");
});

test("once the phone page no longer names the worker (a batch undone), the worker takes itself and every copy away", async () => {
  const worker = fakeWorker(build("v1"));
  await worker.open("/", "a");
  await worker.load("/app.js", "a");
  await worker.whole("a");
  await (await worker.caches.open(keptCache)).put("/api/trains", new Response("{}"));
  worker.state.files = build("v0", false);
  assert.equal(await bodyOf(await worker.open("/", "b")), "<html>v0</html>", "the page itself still comes from the server");
  assert.equal(worker.state.unregistered, true);
  assert.equal(await bodyOf(await worker.load("/app.js", "b")), "passed by", "and answers nothing more, so no copy comes back");
  assert.deepEqual([...worker.caches.stores.keys()].filter((name) => name.startsWith("hub-")), []);
  assert.equal(nowCache.startsWith("hub-") && keptCache.startsWith("hub-") && shellPrefix.startsWith("hub-"), true);
});

test("the worker file is one line that starts the tested worker, and the phone page names it", () => {
  const entry = readFileSync(new URL("./app-worker.js", import.meta.url), "utf8");
  assert.equal(entry, '// @ts-check\nimport { createWorker } from "./offline-worker.js";\n\ncreateWorker(self);\n');
  assert.equal(workerPath, "/app-worker.js");
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.equal(page.split(workerMarker).length, 2, "index.html names the worker once");
  for (const other of readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".html") && name !== "index.html")) assert.equal(readFileSync(new URL(`./${other}`, import.meta.url), "utf8").includes(workerMarker), false, other);
  for (const other of readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".js") && !name.endsWith(".test.js") && !["kept.js", "offline-worker.js", "app-worker.js"].includes(name))) assert.equal(readFileSync(new URL(`./${other}`, import.meta.url), "utf8").includes("serviceWorker"), false, `${other} registers no worker`);
});

test("a connection that hangs gets the last whole copy after a few seconds, marked so the page knows, and a page from the server is never marked", async () => {
  const worker = fakeWorker(build("v1"));
  await worker.open("/", "a");
  await worker.load("/app.js", "a");
  await worker.whole("a");
  assert.deepEqual(worker.state.timing, [null, null]);
  worker.state.hang = true;
  const started = Date.now();
  assert.equal(await bodyOf(await worker.open("/", "b")), `<html>${workerMarker}v1</html>`);
  assert.ok(Date.now() - started < 2_000);
  assert.equal(worker.state.timing.at(-1), copyTiming);
  assert.equal(await bodyOf(await worker.load("/app.js", "b")), "app v1", "and its files come from the same copy, without waiting");
});

test("a version with a file that couldn't be saved never becomes the offline copy, and the last whole one stays", async () => {
  const worker = fakeWorker(build("v1"));
  await worker.open("/", "a");
  await worker.load("/app.js", "a");
  await worker.whole("a");
  worker.state.files = build("v2");
  saving.broken = "/app.js";
  try {
    assert.equal(await bodyOf(await worker.open("/", "b")), `<html>${workerMarker}v2</html>`);
    assert.equal(await bodyOf(await worker.load("/app.js", "b")), "app v2", "the page itself still gets it");
    await worker.whole("b");
  } finally {
    saving.broken = null;
  }
  worker.state.offline = true;
  assert.equal(await bodyOf(await worker.open("/", "c")), `<html>${workerMarker}v1</html>`);
  assert.equal(await bodyOf(await worker.load("/app.js", "c")), "app v1");
});
