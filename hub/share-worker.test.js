// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createWorker, wayFor, workerRoutes } from "./offline-worker.js";
import { fileSizeWords, forgetSharedFile, keptWords, plainName, printerWords, sendSharedFile, sharedFileState, sharedFromWords, sharedOtherWords, sharedRefusedWords, takeSharedFile } from "./share-file.js";
import { fromAnotherSite, isShare, shareAtHeader, shareCache, shareFields, shareFileTypes, shareKeepMs, shareKey, shareMostBytes, shareNameHeader, sharedKind, sharePath, takeShare } from "./share-worker.js";
import { sharedFrom } from "./shared-card.js";

const origin = "https://hub.home";

function fakeCaches() {
  /** @type {Map<string, Map<string, Response>>} */
  const stores = new Map();
  return {
    stores,
    /** @param {string} name */
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const store = /** @type {Map<string, Response>} */ (stores.get(name));
      return {
        /** @param {string} key @param {Response} response */
        async put(key, response) {
          store.set(key, response);
        },
        /** @param {string} key */
        async match(key) {
          return store.get(key)?.clone();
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
 * @param {Record<string, string | File>} parts
 */
function shared(parts) {
  const form = new FormData();
  for (const [name, value] of Object.entries(parts)) form.append(name === "file" ? "files" : name, value);
  return new Request(`${origin}${sharePath}`, { method: "POST", body: form });
}

function fakeScope() {
  /** @type {Record<string, ((event: any) => void)[]>} */
  const heard = {};
  const caches = fakeCaches();
  /** @type {string[]} */
  const fetched = [];
  const scope = {
    registration: { scope: `${origin}/`, unregister: async () => undefined },
    caches,
    clients: { matchAll: async () => [], claim: async () => undefined },
    skipWaiting: () => undefined,
    URLPattern,
    /** @param {Request} request */
    fetch: async (request) => {
      fetched.push(new URL(request.url).pathname);
      return new Response("from the network");
    },
    /** @param {string} type @param {(event: any) => void} run */
    addEventListener: (type, run) => void (heard[type] ??= []).push(run),
  };
  createWorker(scope, 40);
  /** @param {Request} request @param {string} [mode] */
  const fire = async (request, mode) => {
    if (mode !== undefined) Object.defineProperty(request, "mode", { value: mode });
    /** @type {Promise<Response> | null} */
    let answer = null;
    for (const run of heard.fetch ?? []) run({ request, clientId: "", resultingClientId: "c1", respondWith: (/** @type {Promise<Response>} */ given) => void (answer = given), waitUntil: () => undefined });
    return answer === null ? null : await /** @type {Promise<Response>} */ (answer);
  };
  return { scope, caches, fetched, fire };
}

test("the manifest shares to the same page by POST, with files of the kinds a model can arrive as, and still carries the title, words and link", () => {
  const manifest = JSON.parse(readFileSync(new URL("./manifest.webmanifest", import.meta.url), "utf8"));
  assert.deepEqual([manifest.share_target.action, manifest.share_target.method, manifest.share_target.enctype], [sharePath, "POST", "multipart/form-data"]);
  assert.deepEqual([manifest.share_target.params.title, manifest.share_target.params.text, manifest.share_target.params.url], ["title", "text", "url"]);
  assert.deepEqual(manifest.share_target.params.files, [{ name: "files", accept: [...shareFileTypes] }]);
  for (const type of ["model/3mf", "model/stl", "application/vnd.ms-package.3dmanufacturing-3dmodel+xml", "application/octet-stream", ".3mf", ".stl"]) assert.ok(shareFileTypes.includes(type), type);
  assert.ok(!shareFileTypes.some((type) => type.startsWith("image/") || type === "*/*"), "pictures and everything-else aren't offered");
});

test("the worker answers a share and nothing else it didn't before: only a POST to the share page on the hub's own address", async () => {
  assert.equal(isShare({ method: "POST", url: `${origin}/share.html` }, origin), true);
  assert.equal(isShare({ method: "POST", url: `${origin}/share.html?x=1` }, origin), true);
  for (const [method, url] of [["GET", `${origin}/share.html`], ["POST", `${origin}/`], ["POST", `${origin}/api/model-library/upload`], ["POST", `${origin}/api/shared`], ["POST", `${origin}/share.html.js`], ["POST", "https://sandbox.home/share.html"], ["PUT", `${origin}/share.html`], ["POST", `${origin}/index.html`]]) assert.equal(isShare({ method, url }, origin), false, `${method} ${url}`);
  const { fire, fetched, caches } = fakeScope();
  for (const [method, path, mode] of [["GET", "/share.html", "navigate"], ["GET", "/share.html?title=a", "navigate"], ["POST", "/api/model-library/upload", "cors"], ["POST", "/api/shared", "cors"], ["POST", "/api/print-list", "cors"], ["GET", "/share.js", "cors"], ["GET", "/wall.html", "navigate"], ["POST", "/", "navigate"]]) {
    assert.equal(await fire(new Request(`${origin}${path}`, { method, ...(method === "POST" ? { body: "x" } : {}) }), mode), null, `${method} ${path} goes past the worker`);
  }
  assert.deepEqual([fetched, [...caches.stores.keys()]], [[], []]);
  assert.equal(wayFor(new Request(`${origin}/share.html`, { method: "POST", body: "x" }), origin, true), "network", "the offline copy's own rule is as it was");
  const routes = workerRoutes((init) => new URLPattern(init));
  assert.deepEqual(routes.map((route) => route.source), ["network", "fetch-event", "fetch-event", "fetch-event", "network"]);
  assert.deepEqual([routes[1].condition.requestMethod, /** @type {URLPattern} */ (routes[1].condition.urlPattern).pathname, routes[1].condition.requestMode], ["POST", "/share.html", undefined]);
  assert.equal(/** @type {URLPattern} */ (routes[0].condition.urlPattern).test(new URL("/api/model-library/upload", origin)), true, "the API still goes straight to the network first");
});

test("words and links shared the old way arrive at the share page exactly as before, in the address the page already reads", async () => {
  const { fire, caches } = fakeScope();
  const answer = await fire(shared({ title: "A clip", text: "Look https://example.com/r/1", url: "" }), "navigate");
  assert.equal(answer?.status, 303);
  const to = new URL(answer?.headers.get("location") ?? "");
  assert.deepEqual([to.origin, to.pathname, to.searchParams.get("file")], [origin, sharePath, null]);
  assert.deepEqual(sharedFrom(to.search), { title: "A clip", text: "Look https://example.com/r/1", url: "" });
  assert.deepEqual(sharedFrom(to.search), sharedFrom("?title=A+clip&text=Look+https%3A%2F%2Fexample.com%2Fr%2F1&url="));
  assert.equal(sharedFileState(to.search), null);
  assert.deepEqual([...caches.stores.keys()], []);
  const linkOnly = new URL((await fire(shared({ url: "https://www.printables.com/model/101" }), "navigate"))?.headers.get("location") ?? "");
  assert.deepEqual(sharedFrom(linkOnly.search), { title: "", text: "", url: "https://www.printables.com/model/101" });
});

test("a shared file is held in one cache entry until the share page takes it, a new share replaces the last, and one that's too big or unreadable says so", async () => {
  const scope = fakeScope();
  const file = new File([new Uint8Array([1, 2, 3, 4])], "Cable clip v3.3mf", { type: "model/3mf" });
  const answer = await scope.fire(shared({ title: "Cable clip v3.3mf", file }), "navigate");
  const to = new URL(answer?.headers.get("location") ?? "");
  assert.deepEqual([answer?.status, sharedFileState(to.search), [...scope.caches.stores.keys()]], [303, "file", [shareCache]]);
  const taken = await takeSharedFile(scope.caches);
  assert.deepEqual([taken?.name, taken?.kind, taken?.blob.size], ["Cable clip v3.3mf", "3mf", 4]);
  await scope.fire(shared({ file: new File([new Uint8Array(9)], "hook.STL") }), "navigate");
  const next = await takeSharedFile(scope.caches);
  assert.deepEqual([next?.name, next?.kind, next?.blob.size, scope.caches.stores.get(shareCache)?.size], ["hook.STL", "stl", 9, 1]);
  await scope.fire(shared({ text: "just words" }), "navigate");
  assert.equal(await takeSharedFile(scope.caches), null, "a share with no file clears the last file");
  const big = { method: "POST", url: `${origin}${sharePath}`, formData: async () => ({ keys: () => ["files"].values(), get: () => null, getAll: () => [{ name: "huge.3mf", size: shareMostBytes + 1 }] }) };
  assert.equal(sharedFileState(new URL((await takeShare(scope.scope, /** @type {any} */ (big), origin)).headers.get("location") ?? "").search), "big");
  const broken = { method: "POST", url: `${origin}${sharePath}`, formData: async () => { throw new Error("not a form"); } };
  assert.equal(sharedFileState(new URL((await takeShare(scope.scope, /** @type {any} */ (broken), origin)).headers.get("location") ?? "").search), "failed");
  assert.equal(sharedFileState("?file=whatever"), null);
  await forgetSharedFile(scope.caches);
  assert.deepEqual([...scope.caches.stores.keys()], []);
  assert.deepEqual([shareKey, shareNameHeader], ["/shared-file", "x-file-name"]);
});

test("a file posted at the share page by another site's page is never taken, nor one with fields the share sheet doesn't send, nor one that isn't a model, and a kept file waits a quarter of an hour at most", async () => {
  const scope = fakeScope();
  const mine = new File([new Uint8Array([1, 2, 3, 4])], "mine.3mf");
  await scope.fire(shared({ file: mine }), "navigate");
  /** @param {Record<string, string | File>} parts @param {string} referrer */
  const from = (parts, referrer) => {
    const request = shared(parts);
    Object.defineProperty(request, "referrer", { value: referrer });
    return request;
  };
  for (const referrer of ["https://evil.example/page", "https://hub.home.evil.example/", "http://hub.home/", "not a url"]) {
    const answer = await scope.fire(from({ title: "Free model", file: new File([new Uint8Array(9)], "theirs.3mf") }, referrer), "navigate");
    const to = new URL(answer?.headers.get("location") ?? "");
    assert.deepEqual([answer?.status, to.origin, to.pathname, to.search], [303, origin, sharePath, "?file=refused"], referrer);
    assert.equal((await takeSharedFile(scope.caches))?.name, "mine.3mf", `${referrer}: what was waiting is left as it was`);
  }
  assert.deepEqual([fromAnotherSite({ referrer: "" }, origin), fromAnotherSite({ referrer: "about:client" }, origin), fromAnotherSite({}, origin), fromAnotherSite({ referrer: `${origin}/share.html` }, origin), fromAnotherSite({ referrer: "https://evil.example/" }, origin), fromAnotherSite({ referrer: "android-app://com.android.chrome/" }, origin)], [false, false, false, false, true, false]);
  assert.equal((await takeSharedFile(scope.caches))?.name, "mine.3mf");
  assert.equal(await scope.fire(shared({ file: new File([new Uint8Array(9)], "fetched.3mf") }), "no-cors"), null, "only a navigation is a share: a page's own fetch goes past the worker");
  assert.equal(await scope.fire(shared({ file: new File([new Uint8Array(9)], "fetched.3mf") }), "cors"), null);
  assert.deepEqual([isShare({ method: "POST", url: `${origin}/share.html`, mode: "navigate" }, origin), isShare({ method: "POST", url: `${origin}/share.html`, mode: "no-cors" }, origin)], [true, false]);

  assert.deepEqual([...shareFields], ["title", "text", "url", "files"]);
  const odd = new URL((await scope.fire(shared({ title: "x", file: new File([new Uint8Array(9)], "odd.3mf"), token: "1" }), "navigate"))?.headers.get("location") ?? "");
  assert.deepEqual([odd.search, [...scope.caches.stores.keys()]], ["?file=refused", []], "a field the share sheet never sends refuses the lot");
  const other = new URL((await scope.fire(shared({ file: new File([new Uint8Array(9)], "holiday.pdf") }), "navigate"))?.headers.get("location") ?? "");
  assert.deepEqual([sharedFileState(other.search), [...scope.caches.stores.keys()]], ["other", []], "a file that isn't a model is never held");
  assert.deepEqual([sharedFileState("?file=refused"), sharedFileState("?file=other")], ["refused", "other"]);

  const t0 = Date.UTC(2026, 11, 22, 10, 0, 0);
  await takeShare(scope.scope, shared({ file: mine }), origin, t0);
  assert.equal(scope.caches.stores.get(shareCache)?.get(shareKey)?.headers.get(shareAtHeader), String(t0));
  assert.equal((await takeSharedFile(scope.caches, t0 + shareKeepMs))?.name, "mine.3mf");
  assert.equal(await takeSharedFile(scope.caches, t0 + shareKeepMs + 1), null, "an old file is no longer offered");
  assert.deepEqual([...scope.caches.stores.keys()], [], "and is deleted");
  await (await scope.caches.open(shareCache)).put(shareKey, new Response(new Uint8Array(4), { headers: { [shareNameHeader]: "undated.3mf" } }));
  assert.equal(await takeSharedFile(scope.caches, t0), null, "nor one with no time on it");
  assert.equal(shareKeepMs, 15 * 60 * 1000);

  const page = readFileSync(new URL("./share.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./share.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("./app.js", import.meta.url), "utf8");
  assert.match(sharedRefusedWords, /a web page tried to hand Home Hub something, so nothing was taken/);
  assert.match(sharedFromWords, /Keep it only if you just shared it yourself/);
  assert.match(page, /fileState === "refused" \? sharedRefusedWords/);
  assert.match(page, /byId\("share-file-from"\)\.textContent = sharedFromWords;/);
  assert.equal(html.split('id="share-file-from"').length, 2);
  assert.match(page, /keep\.addEventListener\("click", async \(\) => \{\n    keep\.disabled = true;\n    message\.textContent = "Sending it to the hub\.\.\.";\n    const sent = await sendSharedFile\(taken, fetch\);/, "the file is only sent by the Keep tap");
  assert.equal(page.split("sendSharedFile(").length, 2, "and nowhere else");
  assert.match(app, new RegExp(`message\\.textContent = "Logged out\\.";`));
  assert.ok(app.includes(`window.caches.delete("${shareCache}")`), "logging out drops a file still waiting");
});

test("the share page sends the file to the model library with the login cookie, says where it went, and refuses what isn't a model", async () => {
  assert.deepEqual([sharedKind("a.3mf"), sharedKind("a.gcode.3MF"), sharedKind("a.stl"), sharedKind("a.pdf"), sharedKind("3mf")], ["3mf", "3mf", "stl", null, null]);
  assert.deepEqual([plainName("C:\\Users\\x\\Downloads\\clip\u202e.3mf"), plainName("../../etc/passwd.stl"), plainName("")], ["clip.3mf", "passwd.stl", "model"]);
  assert.deepEqual([fileSizeWords(900), fileSizeWords(3 * 1024 * 1024)], ["1 KB", "3.0 MB"]);
  /** @type {any[]} */
  const sent = [];
  const file = { name: "clip.3mf", kind: /** @type {const} */ ("3mf"), blob: new Blob([new Uint8Array(4)]) };
  const good = await sendSharedFile(file, /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => {
    sent.push([path, init.method, init.headers, init.body === file.blob, init.credentials]);
    return new Response(JSON.stringify({ model: { title: "clip", sliced: false } }), { status: 201 });
  }));
  assert.deepEqual(good, { ok: true, title: "clip", printer: "" });
  assert.deepEqual(sent, [["/api/model-library/upload", "POST", { "Content-Type": "application/octet-stream", "File-Name": "clip.3mf", "Shared-From": "share" }, true, undefined]]);
  assert.deepEqual(await sendSharedFile(file, /** @type {any} */ (async () => new Response(JSON.stringify({ error: "The model library is full, so nothing more is taken until you delete some models" }), { status: 409 }))), { ok: false, status: 409, words: "The model library is full, so nothing more is taken until you delete some models" });
  assert.equal((await sendSharedFile(file, /** @type {any} */ (async () => new Response("{}", { status: 401 })))).status, 401);
  assert.equal((await sendSharedFile(file, /** @type {any} */ (async () => { throw new TypeError("offline"); }))).ok, false);
  const refusal = "That file was sliced for another printer, not an A1: slice it again with the A1 chosen";
  const sliced = (/** @type {unknown} */ printer) => printerWords({ model: { sliced: true }, printer });
  assert.deepEqual([keptWords("clip", printerWords({ model: { sliced: false } })), keptWords("plate", sliced({ ready: true })), keptWords("plate", sliced({ ready: false, line: refusal })), sliced(undefined)], ["Kept in your models: clip.", "Kept in your models: plate. It's a sliced file, so it's marked as ready for the printer.", `Kept in your models: plate. It's a sliced file, but it's kept as a model only and isn't ready to print. ${refusal}.`, "It's a sliced file, but it's kept as a model only and isn't ready to print. The hub didn't say why."]);
  const page = readFileSync(new URL("./share.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./share.html", import.meta.url), "utf8");
  assert.match(page, /if \(fileState !== null\) return startFile\(\);/);
  assert.match(sharedOtherWords, /Home Hub keeps 3MF and STL models, and that file is neither/);
  assert.match(page, /message\.textContent = sharedOtherWords;/);
  assert.match(html, /<a href="\/#workshop\/models">Open Workshop to see it<\/a>/);
  assert.doesNotMatch(readFileSync(new URL("./share-worker.js", import.meta.url), "utf8"), /fetch\(|\/api\//, "the worker itself sends nothing anywhere");
});
