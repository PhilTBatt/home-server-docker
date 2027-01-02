import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { askSooner, buildSite, isText, neverShown, repo, swapped } from "./build.mjs";
import { mostNews, newestNews, withoutPlaces } from "./jarvis-build.mjs";
import { headersFrom, serveSite } from "./serve.mjs";
import { startInNode } from "./try-node.mjs";

const out = mkdtempSync(join(tmpdir(), "demo-site-"));
let made;
let hub;
const files = () => readdirSync(out, { recursive: true }).filter((name) => statSync(join(out, name)).isFile());

before(async () => {
  made = await buildSite(out, { minify: false });
  hub = await startInNode(join(out, "hub-worker.js"));
});
after(async () => {
  await hub?.stop();
  rmSync(out, { recursive: true, force: true });
});

test("the site has the shell, both screens and the hub itself, and no file too big for a free host", () => {
  for (const name of ["index.html", "phone.html", "wall.html", "hub-worker.js", "app-worker.js", "_headers"]) assert.ok(existsSync(join(out, name)), name);
  for (const name of files()) assert.ok(statSync(join(out, name)).size < 25 * 1024 * 1024, name);
});

test("no real place is named in anything it serves", () => {
  for (const name of files().filter(isText)) {
    const found = neverShown.exec(readFileSync(join(out, name), "utf8").replace(/"[A-Za-z0-9+/;]{400,}"/g, ""));
    if (found !== null && name !== "hands-fixed-set.js") assert.fail(`${name} says ${found[0]}`);
  }
  assert.match("Leeds and Metrolink", neverShown);
  const places = readFileSync(join(repo, "jarvis/src/place-names.ts"), "utf8");
  const listed = [...places.slice(places.indexOf("placeNames"), places.indexOf("});", places.indexOf("placeNames"))).matchAll(/^  (?:"([^"]+)"|([A-Za-z]+)): "/gm)].map((one) => one[1] ?? one[2]);
  assert.ok(listed.length > 20);
  const all = files().filter((name) => name.endsWith(".js")).map((name) => readFileSync(join(out, name), "utf8")).join("\n");
  for (const place of listed) assert.ok(!all.includes(`${place}: "`) && !all.includes(`"${place}": "`), place);
  assert.throws(() => withoutPlaces("const other = 1;"), /has changed/);
  assert.doesNotMatch(swapped("Leeds, Manchester, TfGM and Metrolink"), neverShown);
});

test("the program that is the hub may open no connection at all, and a page may only ask its own site", () => {
  assert.match(made.own["/hub-worker.js"]["Content-Security-Policy"], /^default-src 'none'; script-src 'self' 'unsafe-eval'; connect-src 'none'$/);
  for (const policy of [made.all, ...Object.values(made.own)].map((one) => one["Content-Security-Policy"])) {
    const connect = /connect-src ([^;]*)/.exec(policy)?.[1] ?? "";
    assert.ok(["'self'", "'none'", "'self' ws://127.0.0.1:8787"].includes(connect), policy);
    assert.doesNotMatch(policy, /https?:/);
  }
  const given = readFileSync(join(out, "_headers"), "utf8");
  assert.doesNotMatch(given, /https?:/);
  assert.equal(headersFrom(given)("/hub-worker.js")["content-security-policy"], made.own["/hub-worker.js"]["Content-Security-Policy"]);
});

test("the service worker hands the pages' asks to the front page only, and says which screen asked", async () => {
  const listeners = {};
  const asked = [];
  const client = (path, frameType, id) => ({ id, url: `https://demo.invalid${path}`, frameType, postMessage: ({ demo }, [port]) => {
    asked.push({ to: path, ...demo });
    port.postMessage({ head: { status: 200, headers: [["set-cookie", "a=b"], ["x-own", "1"]] } });
    port.postMessage({ end: true });
  } });
  let clients = [client("/", "top-level", "shell"), client("/phone.html", "top-level", "alone"), client("/wall.html", "nested", "tv"), client("/?phone", "nested", "phone")];
  const self = { location: new URL("https://demo.invalid/"), addEventListener: (name, run) => (listeners[name] = run), skipWaiting() {}, clients: { claim() {}, get: async (id) => clients.find((one) => one.id === id), matchAll: async () => clients } };
  new Function("self", readFileSync(join(out, "app-worker.js"), "utf8"))(self);
  const ask = async (clientId) => {
    let answer;
    listeners.fetch({ request: new Request("https://demo.invalid/api/lights?x=1"), clientId, respondWith: (given) => (answer = given) });
    return await answer;
  };
  const answer = await ask("tv");
  assert.equal(answer.headers.get("x-own"), "1");
  assert.equal(answer.headers.get("set-cookie"), null);
  await ask("phone");
  assert.deepEqual(asked.map(({ to, who, path }) => [to, who, path]), [["/", "wall", "/lights?x=1"], ["/", "phone", "/lights?x=1"]]);
  clients = clients.slice(1);
  assert.equal((await ask("alone")).status, 503);
});

test("a page still opens where the host moves it to an address with no .html, and keeps its own policy", async () => {
  const listeners = {};
  const self = { location: new URL("https://demo.invalid/"), addEventListener: (name, run) => (listeners[name] = run), skipWaiting() {}, clients: {} };
  const moves = async (asked) => {
    if (typeof asked !== "string") return { type: "opaqueredirect", status: 0, headers: new Headers() };
    const given = new Response(`page ${asked}`);
    Object.defineProperty(given, "redirected", { value: true });
    return given;
  };
  new Function("self", "fetch", readFileSync(join(out, "app-worker.js"), "utf8"))(self, moves);
  for (const [asked, file] of [["/wall.html", "/wall.html"], ["/?phone", "/phone.html"]]) {
    let answer;
    listeners.fetch({ request: { url: `https://demo.invalid${asked}`, mode: "navigate", destination: "iframe", method: "GET" }, respondWith: (given) => (answer = given) });
    const page = await answer;
    assert.equal(await page.text(), `page ${file}`);
    assert.equal(page.redirected, false);
    assert.equal(page.headers.get("content-security-policy"), (made.own[file] ?? made.all)["Content-Security-Policy"]);
  }
});

test("try.home on the server answers with the policies the site was made with", () => {
  const caddy = readFileSync(join(repo, "caddy/Caddyfile"), "utf8");
  const [page, kept] = [...caddy.slice(caddy.indexOf("\nhttps://try.home {")).matchAll(/Content-Security-Policy "([^"]+)"/g)].map((one) => one[1]);
  const given = headersFrom(readFileSync(join(out, "_headers"), "utf8"));
  assert.equal(page, given("/")["content-security-policy"]);
  const own = readdirSync(join(out, "p"));
  assert.ok(own.length > 0);
  for (const name of own) assert.equal(kept, given(`/p/${name}`)["content-security-policy"]);
});

test("its own small server gives each file its headers, and nothing outside the folder", async () => {
  const site = await serveSite(out);
  try {
    const home = await fetch(`${site.origin}/`);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-security-policy"), /frame-src 'self'/);
    assert.equal((await fetch(`${site.origin}/tiny/page.js`)).headers.get("access-control-allow-origin"), "*");
    assert.equal((await fetch(`${site.origin}/..%2f..%2fetc%2fpasswd`)).status, 404);
    const moved = await fetch(`${site.origin}/wall.html`, { redirect: "manual" });
    assert.deepEqual([moved.status, moved.headers.get("location")], [308, "/wall"]);
    assert.match(await (await fetch(`${site.origin}/wall`)).text(), /<html/);
    assert.equal((await fetch(`${site.origin}/index.html`, { redirect: "manual" })).headers.get("location"), "/");
    const missing = await fetch(`${site.origin}/map/tiles/uk.pmtiles`);
    assert.equal(missing.status, 404);
    assert.match(await missing.text(), /nothing at this address/);
  } finally {
    await site.close();
  }
});

test("the real API answers in it, from the phone and from the wall", async () => {
  for (const path of ["/health", "/lights", "/trams", "/bins", "/forge/ideas", "/wall/places", "/connections", "/circuits"]) {
    const { status } = await hub.ask("GET", path);
    assert.ok(status === 200 || (status === 404 && path === "/wall/places"), `${path} said ${status}`);
  }
  assert.equal((await hub.ask("GET", "/wall", undefined, "wall")).status, 200);
  assert.ok((await hub.ask("GET", "/trams")).body.out.trams.length > 0);
});

test("a lamp switched on stays on", async () => {
  const lamp = async () => (await hub.ask("GET", "/lights")).body.lights.find((one) => one.id === "desk-lamp");
  assert.equal((await lamp()).on, false);
  const { status } = await hub.ask("POST", "/lights/set", { target: "desk-lamp", on: true });
  assert.ok(status < 300, String(status));
  assert.equal((await lamp()).on, true);
});

test("the TV has the wall's own rights and no more, and logging out on the phone logs straight back in", async () => {
  assert.equal((await hub.ask("GET", "/notebook", undefined, "wall")).status, 401);
  assert.equal((await hub.ask("GET", "/notebook")).status, 200);
  assert.ok((await hub.ask("POST", "/auth/logout", {})).status < 300);
  await new Promise((done) => setTimeout(done, 100));
  assert.equal((await hub.ask("GET", "/notebook")).status, 200);
});

test("every page the TV has opens on it", async () => {
  const { wallPages } = await import("../../api/dist/modules/wall/pages.js");
  for (const { id } of wallPages.filter((one) => !["canvas", "claudepage"].includes(one.id))) {
    const { status, text } = await hub.ask("POST", "/wall/page", { page: id, by: "words" });
    assert.ok(status < 300, `${id} said ${status} ${text}`);
    assert.ok((await hub.ask("GET", `/wall/look/${id}`, undefined, "wall")).status < 500, id);
  }
  await new Promise((done) => setTimeout(done, 1_500));
});

test("everything the hub asks the outside for has a made-up answer, and nothing in it broke", async () => {
  const { missed, errors } = await hub.seen();
  assert.deepEqual(missed, {});
  assert.deepEqual(errors, []);
});

test("the wall asks often enough to follow the phone, and a change to how it asks stops the build", () => {
  assert.match(readFileSync(join(out, "wall-look-feed.js"), "utf8"), /pageEveryMs = 2000;/);
  assert.throws(() => askSooner("export const pageEveryMs = 9;"), /has changed/);
});

test("his news is only the newest few lines", () => {
  const lines = Array.from({ length: 30 }, (_, at) => `- 2030-01-01: Thing ${at}`);
  const kept = newestNews(["# New", "", ...lines, "## Already told", "- 2029-01-01: Old"].join("\n"));
  assert.equal(kept.match(/^- /gm).length, mostNews);
  assert.match(kept, /Thing 29/);
  assert.doesNotMatch(kept, /Old|Thing 1$/m);
  assert.throws(() => newestNews("# New"), /no news/);
});
