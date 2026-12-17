// @ts-check
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const here = dirname(fileURLToPath(import.meta.url));
const lookUp = /\b(byId|part|getElementById)\(\s*"([^"]+)"\s*\)/g;

/**
 * @param {string} entry
 * @returns {Map<string, string>}
 */
function scriptsFrom(entry) {
  /** @type {Map<string, string>} */
  const seen = new Map();
  /** @param {string} file */
  const walk = (file) => {
    const path = normalize(file);
    if (seen.has(path) || !existsSync(path)) return;
    const text = readFileSync(path, "utf8");
    seen.set(path, text);
    for (const [, from] of text.matchAll(/(?:from|import)\s*\(?\s*"(\.[^"]+)"/g)) walk(join(dirname(path), from));
  };
  walk(join(here, entry));
  return seen;
}

/**
 * @param {string} text
 * @returns {string[]}
 */
function idsLookedUp(text) {
  const partIsAnElement = /function part\(id\) \{\n\s+const found = document\.getElementById\(id\);/.test(text);
  return [...text.matchAll(lookUp)].filter(([, how]) => how !== "part" || partIsAnElement).map(([, , id]) => id);
}

/** @type {((name: string) => string)[]} */
const waysToMakeAnId = [
  (name) => `\\.id\\s*=\\s*"${name}"`,
  (name) => `setAttribute\\(\\s*"id",\\s*"${name}"\\s*\\)`,
  (name) => `\\bid=\\\\?"${name}\\\\?"`,
  (name) => `\\bmadeWithId\\([^()]*,\\s*"${name}"\\s*\\)`,
  (name) => `\\bfield\\(\\s*"[^"]*",\\s*"${name}"`,
];

/**
 * @param {string} all
 * @param {string} id
 * @returns {boolean}
 */
function madeByAScript(all, id) {
  const name = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return waysToMakeAnId.some((way) => new RegExp(way(name)).test(all));
}

/**
 * @param {string} html
 * @param {Map<string, string>} scripts
 * @returns {string[]}
 */
function missingFrom(html, scripts) {
  const inPage = new Set([...readFileSync(join(here, html), "utf8").matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id));
  const all = [...scripts.values()].join("\n");
  /** @type {Set<string>} */
  const missing = new Set();
  for (const text of scripts.values()) {
    for (const id of idsLookedUp(text)) {
      if (inPage.has(id)) continue;
      if (!madeByAScript(all, id)) missing.add(id);
    }
  }
  return [...missing].sort();
}

test("every element the phone page's scripts look up by id is in index.html or made by a script, since one missing id stops the whole page", () => {
  const scripts = scriptsFrom("app.js");
  assert.ok(scripts.size > 50, `${scripts.size} scripts`);
  assert.deepEqual(missingFrom("index.html", scripts), []);
});

test("the same for the wall", () => {
  const scripts = scriptsFrom("wall.js");
  assert.ok(scripts.size > 80, `${scripts.size} scripts`);
  assert.deepEqual(missingFrom("wall.html", scripts), []);
});

test("and for the small pages, by their own script", () => {
  for (const name of ["google", "spotify", "share", "switches", "settings", "page-review", "hands"]) {
    const own = new Map([[name, readFileSync(join(here, `${name}.js`), "utf8")]]);
    assert.deepEqual(missingFrom(`${name}.html`, own), [], name);
  }
});

test("the check catches an id that isn't there, and lets through one a script makes", () => {
  const page = new Map([["a", 'function byId(id) {}\nbyId("message");\nbyId("not-in-the-page");\nbyId("made-here");\nrow.id = "made-here";\n']]);
  assert.deepEqual(missingFrom("google.html", new Map([["a", 'byId("google-message");']])), []);
  assert.deepEqual(missingFrom("google.html", page), ["message", "not-in-the-page"]);
  const named = new Map([["a", 'function byId(id) {}\nbyId("shared");\nconst pages = ["shared"];\nshow("shared");\nrow.className = "shared";\n']]);
  assert.deepEqual(missingFrom("google.html", named), ["shared"], "an id that's also a page's name or a class elsewhere in the scripts is still missed when no script makes it");
  assert.deepEqual(missingFrom("google.html", new Map([["a", 'byId("shared");\nconst pages = [{ id: "shared", title: "Shared things" }];\n']])), ["shared"], "an entry in a list that happens to have that id isn't an element");
  for (const made of ['row.id = "shared";', 'row.setAttribute("id", "shared");', 'box.innerHTML = `<p id="shared"></p>`;', 'main.append(madeWithId("span", "kicker", "shared"));', 'field("Cost", "shared", "1")']) assert.deepEqual(missingFrom("google.html", new Map([["a", `byId("shared");\n${made}\n`]])), [], made);
  assert.deepEqual(idsLookedUp('const part = (type) => parts.find((one) => one.type === type);\npart("hour");'), [], "a part() that isn't an element look-up isn't counted");
});
