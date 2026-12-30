// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { againMs, filesOf, leavingMs, refreshed } from "./old-page.js";

const at = "https://hub.home/circuits.html?from=app#x";
const loaded = ["https://hub.home/dist/circuits.js", "https://hub.home/dist/chunk-AAAA1111.js", "https://hub.home/circuits.css", "https://hub.home/dist/circuits.js", "https://hub.home/api/circuits", "https://hub.home/icons/a.png", "https://elsewhere.invalid/a.js"].map((name) => ({ name }));

function phone() {
  /** @type {string[]} */
  const did = [];
  const saved = new Map();
  return {
    did,
    saved,
    sessionStorage: { getItem: (/** @type {string} */ key) => saved.get(key) ?? null, setItem: (/** @type {string} */ key, /** @type {string} */ value) => void saved.set(key, value) },
    performance: { getEntriesByType: () => loaded },
    location: { href: at, reload: () => void did.push("reload") },
    fetch: async (/** @type {string} */ file, /** @type {{ cache: string }} */ how) => {
      did.push(`${how.cache} ${file}`);
      if (file.includes("chunk")) throw new Error("gone");
      return { arrayBuffer: async () => new ArrayBuffer(0) };
    },
  };
}

test("only the page itself and the hub's own scripts and style sheets are got again, once each", () => {
  assert.deepEqual(filesOf(at, loaded), ["https://hub.home/circuits.html?from=app", "https://hub.home/dist/circuits.js", "https://hub.home/dist/chunk-AAAA1111.js", "https://hub.home/circuits.css"]);
});

test("a page from before an update gets every file past the phone's copies, one that's gone included, and only then opens again", async () => {
  const one = phone();
  assert.equal(await refreshed(one), true);
  assert.deepEqual(one.did, ["reload https://hub.home/circuits.html?from=app", "reload https://hub.home/dist/circuits.js", "reload https://hub.home/dist/chunk-AAAA1111.js", "reload https://hub.home/circuits.css", "reload"]);
});

test("a part that's still missing afterwards says so instead of opening the page over and over", async () => {
  const one = phone();
  await refreshed(one);
  one.did.length = 0;
  assert.equal(await refreshed(one), false);
  assert.deepEqual(one.did, []);
  one.saved.set("old-page-refreshed /circuits.html", String(Date.now() - againMs - 1));
  assert.equal(await refreshed(one), true, "a later update can still put it right");
});

test("another page in the same tab gets its own turn straight away", async () => {
  const one = phone();
  await refreshed(one);
  one.location.href = "https://hub.home/pc.html";
  assert.equal(await refreshed(one), true);
});

test("if he stays when the page asks about leaving, the part says it didn't load instead of waiting for ever", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const one = phone();
  const page = /** @type {any} */ (globalThis);
  Object.assign(page, { document: {}, window: one });
  t.after(() => {
    delete page.document;
    delete page.window;
  });
  const again = import(`./old-page.js?${Date.now()}`).then(() => "loaded", (failed) => failed.message);
  while (!one.did.includes("reload")) await new Promise((resolve) => setImmediate(resolve));
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(leavingMs);
  assert.match(await again, /^This part of the page is gone/);
});

test("Caddy answers with this only for a built part that's gone, by a redirect, which a browser doesn't keep", () => {
  const caddy = readFileSync(new URL("../caddy/Caddyfile", import.meta.url), "utf8");
  assert.match(caddy, /\t\t@part_gone \{\n\t\t\tpath_regexp \^\/dist\/chunk-\[A-Z0-9\]\+\\\.js\$\n\t\t\tnot file\n\t\t\}\n\t\tredir @part_gone \/old-page\.js\n/);
});
