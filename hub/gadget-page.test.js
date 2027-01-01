// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { pagesFound } from "./find-box.js";
import { bundled } from "./forge-rig.js";
import { iconNames } from "./icons.js";
import { featuresOf } from "./page-replies.js";
import { pages } from "./sections.js";

const here = new URL(".", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("./gadget.html");
const css = read("./gadget.css");
const hubCss = read("./style.css");
const shapeCss = read("./studio-shape.css");
const entry = read("./src/gadget.tsx");
/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(new URL(dir, here), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(`${dir}${one.name}/`) : [`${dir}${one.name}`]));
/** @type {Map<string, string>} */
const sources = new Map([["./src/gadget.tsx", entry]]);
for (const name of files("./src/gadget/").filter((one) => /\.tsx?$/.test(one) && !one.endsWith(".d.ts"))) sources.set(name, read(name));
/** @param {string} name */
const source = (name) => sources.get(`./src/gadget/${name}`) ?? "";
const plain = css.replace(/@font-face \{[^}]*\}/g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
const rules = [...plain.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
/** @param {string} selector */
const body = (selector) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join("\n");
const styled = new Set(rules.flatMap((rule) => rule.selectors).flatMap((selector) => [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(([, name]) => name)));

test("the page has no inline script or style, loads only the hub's own files in order, and has what the script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, inner]) => [attributes.trim(), inner.trim()]), [['type="module" src="dist/gadget.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name), ["style.css", "gadget.css", "studio-shape.css"]);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<body class="gt-page stu-page">/);
  assert.match(html, /<p id="gt-waiting" class="gt-waiting">If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#studios">Back to the app<\/a><\/p>/, "a way back to the workshop, where its tile is, even before the page is built");
  assert.doesNotMatch(html, /offline-worker/, "the app's offline copy never stands in for this page");
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["gt-app", "gt-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /waiting\.hidden = true/);
  assert.ok(/studioStart\(window\.location\.search, window\.location\.hash\)/.test(entry) && entry.indexOf("studioStart(window") < entry.indexOf("arrive(window)") && source("ui/studio.tsx").includes('get("open")'), "the gadget to open is read before the way back tidies the address");
});

test("every class in the stylesheet starts gt-, a class that sets display has a [hidden] rule, and only the hub's and the shared shape's variables are used", () => {
  for (const name of styled) assert.match(name, /^gt-/);
  const hidden = new Set(rules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of rules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(gt-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]"`);
    }
  }
  assert.ok(checked > 20);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`) || shapeCss.includes(`${variable}:`), variable);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "gadget.css")) assert.doesNotMatch(read(`./${name}`), /\.gt-/, `${name} has no gt- class to clash with`);
});

test("the stylesheet loads no files of its own, and the two Sora fonts come with the shared shape", () => {
  assert.doesNotMatch(css, /url\(|@font-face/);
  const loaded = [...shapeCss.matchAll(/url\(([^)]*)\)/g)].map(([, name]) => name).filter((name) => name.includes("sora"));
  assert.deepEqual(loaded, ['"fonts/sora-latin-500-normal.woff2"', '"fonts/sora-latin-600-normal.woff2"']);
  for (const name of loaded) assert.ok(existsSync(new URL(`./${name.slice(1, -1)}`, here)), name);
  assert.doesNotMatch(css, /@import|expression\(/);
  assert.match(entry, /\["500 20px Sora", "600 20px Sora"\]/, "and they're ready before the first label is drawn on the picture");
});

test("every class the page draws has a rule, so nothing is left unstyled by a slip of a name", () => {
  const loose = ["gt-app"];
  for (const name of ["gt-sheet-layer", "gt-sheet-back", "gt-sheet", "gt-sheet-top", "gt-sheet-body", "gt-round", "gt-icon"]) assert.ok(styled.has(name), `${name}, drawn by the shared studio pieces`);
  let drawn = 0;
  for (const [name, text] of sources) {
    for (const [, one] of text.matchAll(/["'` ](gt-[a-z0-9-]*[a-z0-9])(?=["'` ])(?!"\))/g)) {
      if (/id="$|labelledby="$/.test(text.slice(0, text.indexOf(one)))) continue;
      drawn += 1;
      assert.ok(styled.has(one) || loose.includes(one), `${name}: .${one} has no rule`);
    }
  }
  assert.ok(drawn > 60, String(drawn));
  for (const tone of ["good", "bad"]) assert.ok(styled.has(`gt-${tone}`), tone);
});

test("everything tapped is at least 44 px, the picture takes touches itself, and the page fills the screen", () => {
  for (const selector of [".gt-round", ".gt-pill", ".gt-row-button", ".gt-tile", ".gt-need", ".gt-step-button", ".gt-input", ".gt-slide", ".gt-note a"]) {
    const least = /(?:min-)?height: (\d+)px;/.exec(body(selector));
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is a thumb's size`);
  }
  for (const rule of rules) for (const [, high] of rule.body.matchAll(/(?:^|\s)min-height: (\d+)px;/g)) if (rule.selectors.some((one) => /gt-(?:round|pill|row-button|tile|need|step-button|input)$/.test(one))) assert.ok(Number(high) >= 44, rule.selectors.join(", "));
  assert.match(body(".gt-canvas"), /touch-action: none;/);
  assert.match(body(".gt-round"), /user-select: none;/);
  assert.match(body(".gt-page"), /position: fixed;\s*inset: 0;/);
  assert.match(body(".gt-app"), /position: absolute;\s*inset: 0;/);
  const shape = (/** @type {string} */ selector) => new RegExp(`\\n\\${selector} \\{([^}]*)\\}`).exec(shapeCss)?.[1] ?? "";
  for (const side of ["top", "right", "bottom", "left"]) assert.ok(shape(".stu-door").includes(`env(safe-area-inset-${side}, 0px)`), side);
  for (const side of ["top", "right", "left"]) assert.ok(shape(".stu-work").includes(`env(safe-area-inset-${side}, 0px)`), side);
  assert.match(shape(".stu-rest"), /env\(safe-area-inset-bottom, 0px\)/);
});

test("no words are under 12 px, and nothing moves outside prefers-reduced-motion: no-preference", () => {
  const sizes = [...css.matchAll(/font-size:\s*(?:clamp\()?([\d.]+)(rem|px)/g)];
  assert.ok(sizes.length > 15);
  for (const [whole, size, unit] of sizes) assert.ok(Number(size) * (unit === "rem" ? 16 : 1) >= 12, whole);
  const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})*[^{}]*\}/g, "");
  assert.doesNotMatch(outside, /animation:|transition:|@keyframes/);
  assert.match(source("lid.ts"), /matchMedia\?\.\("\(prefers-reduced-motion: reduce\)"\)/, "and pulling it open jumps instead");
});

test("the page's own code never writes HTML, never runs words as code, keeps nothing on the device, has no comments and only fetches the hub", () => {
  for (const [name, text] of sources) {
    const never = (/** @type {RegExp} */ what, /** @type {string} */ words) => assert.ok(!what.test(text), `${name} ${words}: ${what.exec(text)?.[0].trim()}`);
    never(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|\beval\(|new Function|<style|\sstyle=\{?"|confirm\(|alert\(|localStorage|sessionStorage|indexedDB|document\.cookie|serviceWorker/, "does something a page here never does");
    never(/(^|[^:"'`\\])\/\/(?!\/).*|\/\*.*/m, "has a comment");
    if (!name.endsWith("/shapes.ts")) never(/["'`](?:https?:)?\/\/[a-z].*/, "names an outside address");
    for (const [, path] of text.matchAll(/["`](\/api\/[a-z][^"`$?]*)/g)) assert.match(path, /^\/api\/gadget-studio\/?$/, `${name}: ${path}`);
  }
  const api = source("api.ts");
  assert.match(api, /credentials: "same-origin", cache: "no-store"/);
});

test("every button is a real button with a type, icon-only ones are named, and the page keeps to the shared pieces", () => {
  for (const [name, text] of sources) {
    if (!name.includes("/ui/")) continue;
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b((?:[^>]|=>)*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
    assert.doesNotMatch(text, /role="dialog"/, `${name}: every window is the shared sheet`);
  }
  const top = source("ui/studio.tsx");
  assert.match(top, /<a class="stu-back" href="\/#studios" aria-label="Back to the hub" onClick=\{goBack\}>/);
  for (const piece of ["FrontDoor", "TitleMenu", "StudioTabs", "StudioStrip", "Shelf"]) assert.ok(top.includes(`<${piece}`), piece);
  assert.match(top, /import \{ goBack, useBack \} from "\.\.\/\.\.\/studio\/back\.js";/);
  assert.match(source("ui/sheets.tsx"), /<SharedSheet prefix="gt" focusBack="\.stu-back"/);
});


test("the page reads what the hub's routes really answer, and a new gadget is sent with a key of its own", () => {
  const routes = read("../api/src/modules/gadgetstudio/routes.ts");
  assert.equal(routes.match(/send\(summaryOf\(saved\)\)/g)?.length, 2);
  assert.match(read("../api/src/modules/gadgetstudio/store.ts"), /return \{ id: saved\.id, name: saved\.name, rev: saved\.rev, changed: saved\.changed, parts: /);
  assert.match(routes, /saveIdOf\(request, 8\)/);
});

test("the tile has a picture of its own to show, and searching for what it makes finds it", () => {
  const tile = pages.find((page) => page.id === "gadgetstudio");
  assert.ok(tile !== undefined && iconNames.includes(tile.icon));
  const all = /** @type {import("./sections.js").Flags} */ (featuresOf("all"));
  for (const word of ["gadget", "case", "keypad", "shortcut pad"]) assert.ok(pagesFound(word, all).some((one) => one.name === tile.name), word);
});

test("a save is sent with its key and finishes even if the page is closed, and reading sends neither", async () => {
  /** @type {any[]} */
  const sent = [];
  const before = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (/** @type {string} */ path, /** @type {any} */ init) => (sent.push({ path, ...init }), { status: 200, json: async () => ({ guest: false, gadgets: [], most: 30 }) }));
  try {
    const { createHub } = await bundled("./src/gadget/api.ts");
    const hub = createHub();
    await hub.add({ v: 1 }, "0123456789abcdef");
    await hub.list();
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual([sent[0].method, sent[0].keepalive, sent[0].headers["save-key"], sent[0].headers["content-type"]], ["POST", true, "0123456789abcdef", "application/json"]);
  assert.deepEqual([sent[1].method, sent[1].keepalive, sent[1].headers], ["GET", undefined, {}]);
});

test("a part's tile is never too narrow for its name, so with big text there are fewer in a row", () => {
  assert.match(body(".gt-parts"), /grid-template-columns: repeat\(auto-fill, minmax\(4\.8rem, 1fr\)\);/);
});
