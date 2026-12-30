// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const here = new URL(".", import.meta.url);
const html = readFileSync(new URL("./forge.html", here), "utf8");
const sheetNames = readdirSync(here).filter((name) => /^forge(-[a-z0-9]+)?\.css$/.test(name)).sort();
const sheets = new Map(sheetNames.map((name) => [name, readFileSync(new URL(`./${name}`, here), "utf8")]));
const hubCss = readFileSync(new URL("./style.css", here), "utf8");
const entry = readFileSync(new URL("./src/forge.tsx", here), "utf8");
/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(new URL(dir, here), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(`${dir}${one.name}/`) : [`${dir}${one.name}`]));
/** @type {Map<string, string>} */
const sources = new Map([["./src/forge.tsx", entry], ["./src/forge-worker.tsx", readFileSync(new URL("./src/forge-worker.tsx", here), "utf8")]]);
for (const name of files("./src/forge/").filter((one) => /\.tsx?$/.test(one) && !one.endsWith(".d.ts"))) sources.set(name, readFileSync(new URL(name, here), "utf8"));
/** @param {string} text */
const rulesOf = (text) => [...text.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
const allRules = [...sheets.values()].flatMap(rulesOf);
/** @param {string} selector */
const body = (selector) => allRules.find((rule) => rule.selectors.includes(selector))?.body ?? "";

test("the page has no inline script or style, loads only the hub's own files in order, and has what the script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, inner]) => [attributes.trim(), inner.trim()]), [['type="module" src="dist/forge.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name);
  assert.equal(links[0], "style.css");
  assert.deepEqual([...links.slice(1)].sort(), sheetNames, "every forge stylesheet is linked, and nothing else");
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<body class="fg-page">/);
  assert.match(html, /<p id="fg-waiting"[^>]*>If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#workshop">Back to the app<\/a><\/p>/, "a way back to the workshop, where its tile is, even before the studio is built");
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["fg-app", "fg-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /waiting\.hidden = true/);
  assert.ok(entry.indexOf('get("open")') < entry.indexOf("arrive(window)"), "the design to open is read before arrive drops the query");
});

test("every class in the studio's stylesheets starts fg-, a class that sets display has a [hidden] rule, and only the hub's variables are used", () => {
  for (const selector of new Set(allRules.flatMap((rule) => rule.selectors))) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^fg-/, selector);
  const hidden = new Set(allRules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of allRules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(fg-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]"`);
    }
  }
  assert.ok(checked > 20);
  for (const [name, text] of sheets) {
    for (const [, variable] of text.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`), `${name}: ${variable}`);
    assert.doesNotMatch(text, /url\(|@import|expression\(/, name);
  }
  const others = readdirSync(here).filter((name) => /\.css$/.test(name) && !sheetNames.includes(name));
  for (const name of others) assert.doesNotMatch(readFileSync(new URL(`./${name}`, here), "utf8"), /\.fg-/, `${name} has no fg- class to clash with`);
});

test("every class the studio draws has a rule, so nothing is left unstyled by a slip of a name", () => {
  const styled = new Set(allRules.flatMap((rule) => rule.selectors).flatMap((selector) => [...selector.matchAll(/\.(fg-[a-z0-9-]+)/g)].map(([, name]) => name)));
  const fromShared = ["fg-sheet-layer", "fg-sheet-back", "fg-sheet", "fg-sheet-full", "fg-sheet-top", "fg-sheet-body", "fg-round", "fg-icon", "fg-rename", "fg-number", "fg-rename-field", "fg-rename-problem", "fg-row", "fg-pill", "fg-main", "fg-rename-save", "fg-bin-ask", "fg-bin-yes"];
  for (const name of fromShared.filter((one) => !["fg-rename-save", "fg-rename-field"].includes(one))) assert.ok(styled.has(name), `${name}, drawn by the shared studio pieces`);
  const loose = new Set(["fg-page", "fg-app", "fg-typing", "fg-rename-save", "fg-rename-field", "fg-unsaved", "fg-num", "fg-status", "fg-dot"]);
  for (const [name, text] of sources) {
    for (const [, classes] of text.matchAll(/class="([^"{]+)"/g)) for (const one of classes.split(/\s+/).filter((word) => word !== "")) assert.ok(styled.has(one) || loose.has(one), `${name}: .${one} has no rule`);
    for (const [, classes] of text.matchAll(/class=\{`([^`]*)`\}/g)) for (const [one] of classes.replace(/\$\{[^}]*\}/g, " ").matchAll(/fg-[a-z0-9-]+(?![a-z0-9-])/g)) if (!one.endsWith("-")) assert.ok(styled.has(one) || loose.has(one), `${name}: .${one} has no rule`);
  }
});

test("everything tapped is at least 44 px, the 3D view takes touches itself, and the page fills the screen", () => {
  for (const selector of [".fg-round", ".fg-chip", ".fg-pill", ".fg-action", ".fg-chip-checks", ".fg-menu-item", ".fg-saved-card-open", ".fg-number", ".fg-numrow", ".fg-part-name"]) {
    const least = /min-height: (\d+)px;/.exec(body(selector));
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is at least 44 px tall`);
  }
  assert.match(body(".fg-swatch"), /width: 44px;\s*height: 44px;/);
  for (const selector of [".fg-round", ".fg-chip", ".fg-pill", ".fg-action"]) assert.match(body(selector), /user-select: none;/, selector);
  assert.match(body(".fg-canvas"), /touch-action: none;/);
  assert.match(body(".fg-sketch"), /touch-action: none;/);
  assert.match(body(".fg-studio"), /height: 100dvh;/);
  assert.match(body(".fg-studio"), /env\(safe-area-inset-top, 0px\)/);
  const stage = sources.get("./src/forge/ui/stage.tsx") ?? "";
  assert.match(stage, /export const handleReach = 22;/, "a handle is caught within 22 px, a 44 px target");
  assert.match(stage, /export const tapSlop = 7;/);
});

test("no words are under 12 px, and nothing moves outside prefers-reduced-motion: no-preference", () => {
  const small = allRules.flatMap(({ selectors, body: text }) => {
    const [, size, unit] = /font-size: ([\d.]+)(rem|px)/.exec(text) ?? [];
    return size !== undefined && Number(size) * (unit === "rem" ? 16 : 1) < 12 ? [`${selectors.join(", ")}: ${size}${unit}`] : [];
  });
  assert.deepEqual(small, []);
  for (const [name, text] of sheets) {
    const outside = text.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    assert.doesNotMatch(outside, /animation:|transition:/, `${name}: motion only inside prefers-reduced-motion: no-preference`);
  }
});

test("the studio's own code never writes HTML, never runs words as code, has no comments and only fetches the hub", () => {
  for (const [name, text] of sources) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|\beval\(|new Function|<style|\sstyle=\{?"|confirm\(|alert\(|localStorage|document\.cookie/, name);
    assert.doesNotMatch(text, /(^|[^:"'`\\])\/\/(?!\/)|\/\*/m, `${name} has a comment`);
    for (const [, url] of text.matchAll(/["'`](https?:\/\/[^"'`]+)/g)) assert.ok(name.endsWith("shelf.ts") || name.endsWith("screws.ts") || (name.endsWith("export.ts") && /^http:\/\/schemas\.(microsoft|openxmlformats)\.(com|org)\//.test(url)), `${name} names an outside address: ${url}`);
  }
  const api = sources.get("./src/forge/api.ts") ?? "";
  assert.match(api, /credentials: "same-origin"/);
  assert.match(api, /cache: "no-store"/);
  for (const [name, text] of sources) for (const [, path] of text.matchAll(/["`](\/api\/[a-z][^"`$?]*)/g)) assert.match(path, /^\/api\/(forge|bench|model-library|print-list|mode|system\/features)(\/|$)/, `${name}: ${path}`);
});

test("what's wrong and the bars under it are one stack over the bed, never on top of each other or the Fit button, and the bed can be turned through the gaps", () => {
  assert.match(body(".fg-over-told"), /right: 68px;[^]*display: flex;\s*flex-direction: column;[^]*pointer-events: none;/);
  assert.deepEqual([body(".fg-over-told .fg-lines"), body(".fg-over-told .fg-bars")].map((one) => one.trim()), ["position: static;", "position: static;"]);
  assert.match(body(".fg-over"), /display: contents;/, "with nothing wrong they're where they always were");
  const over = (/** @type {string} */ name) => Number(/z-index: (\d+);/.exec(body(name))?.[1] ?? 0);
  assert.ok(over(".fg-lines") > over(".fg-bars"), "and the words still go over the bars, which come after them now");
});

test("every button is a real button with a type, icon-only ones are named, and the studio has its extension points", () => {
  for (const [name, text] of sources) {
    if (!name.includes("/ui/")) continue;
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b([^>]*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
  }
  const studio = sources.get("./src/forge/ui/studio.tsx") ?? "";
  assert.match(studio, /export type FgSheet = \{ id: string; name: string;/);
  assert.match(studio, /export type FgPanel = \{ id: string;/);
  assert.match(studio, /export const sheets: FgSheet\[\] = /);
  assert.match(studio, /export const panels: FgPanel\[\] = /);
  const top = sources.get("./src/forge/ui/top-bar.tsx") ?? "";
  assert.match(top, /<a class="fg-round fg-back" href="\/#workshop" aria-label="Back to the hub" onClick=\{goBack\}>/);
  assert.match(sources.get("./src/forge/ui/sheet.tsx") ?? "", /<Shared prefix="fg" focusBack="\.fg-name"/);
});

test("words that were cut wrap instead: a mechanism's line, what a number is for, a size's name beside its Remove, and a shape's name sideways", () => {
  const css = sheets.get("forge.css") ?? "";
  for (const name of [".fg-starter-about", ".fg-numrow-label", ".fg-numrow-sum"]) {
    assert.notEqual(body(name), "", name);
    assert.doesNotMatch(body(name), /line-clamp|overflow: hidden|ellipsis|nowrap/, name);
  }
  assert.match(css, /\.fg-size-row:has\(\.fg-pill\),\n\.fg-numrows > \.fg-muted \{\n {2}grid-column: 1 \/ -1;/, "a size with a Remove has the whole row, so its name isn't squeezed to nothing");
  assert.match(body(".fg-part-name"), /min-width: 44px;/);
  assert.match(css.slice(css.indexOf("@media (orientation: landscape) and (max-height: 540px)")), /\.fg-chip-name \{[^}]*white-space: normal;/);
  assert.match(css, /\.fg-top \.fg-name-wide \{\n {4}order: 1;\n {4}flex: 1 0 100%;/);
  assert.match(css, /@media \(min-width: 600px\) \{\n {2}\.fg-chip-checks \{\n {4}max-width: 15rem;/);
  assert.match(body(".fg-size-row .fg-numrow"), /min-width: 0;/);
  const phone = /@media \(max-width: 599px\) \{\n([^]*?)\n\}\n/.exec(css)?.[1] ?? "";
  for (const [name, needs] of Object.entries({ "fg-top .fg-name-text": "white-space: normal;", "fg-name-long .fg-name-text": "font-size: 0.8rem;", "fg-top .fg-name-only": "overflow-wrap: anywhere;[^}]*-webkit-line-clamp: 3;", "fg-top .fg-status": "white-space: normal;" })) assert.match(phone, new RegExp(`\\.${name.replace(".", "\\.")} \\{[^}]*${needs}`), name);
  const small = /@media \(max-width: 360px\) and \(orientation: portrait\) \{\n([^]*?)\n\}\n/.exec(css)?.[1] ?? "";
  assert.match(small, /\.fg-top \.fg-name-only \{[^}]*display: block;[^}]*white-space: nowrap;/, "on the smallest phones the name is one line, not a letter a line");
  assert.match(small, /\.fg-top \.fg-chip-short \{[^}]*display: none;/);
  assert.match(css, /@media \(max-width: 599px\) and \(orientation: portrait\) \{\n {2}\.fg-top:has\(\.fg-name-wide\) \{\n {4}flex-wrap: wrap;/, "which the bar has to make room for");
  assert.match(css, /\.fg-top:has\(\.fg-name-wide\) \.fg-back \{\n {4}margin-right: auto;/, "with Back still on the left of the row it leaves");
  assert.match(css, /@media \(max-width: 480px\) and \(orientation: portrait\) \{\n {2}\.fg-top \.fg-name-icon \{\n {4}display: none;/, "the picture makes way for the name on a phone as wide as his, not only a narrow one");
});
