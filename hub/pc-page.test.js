// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("./pc.html", import.meta.url), "utf8");
const sheetNames = ["pc.css", "pc-sheets.css"];
const sheets = new Map(sheetNames.map((name) => [name, readFileSync(new URL(`./${name}`, import.meta.url), "utf8")]));
const hubCss = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const entry = readFileSync(new URL("./src/pc.tsx", import.meta.url), "utf8");
const own = ["api.ts", "layout.ts", "owned.ts", "picker.ts", "starters.ts", "store.ts", "ui/bench-view.tsx", "ui/builds-sheet.tsx", "ui/checks-sheet.tsx", "ui/icons.tsx", "ui/inspector.tsx", "ui/picker-sheet.tsx", "ui/sheet.tsx", "ui/studio.tsx", "ui/top-bar.tsx", "ui/tray.tsx"];
/** @type {Map<string, string>} */
const sources = new Map([["src/pc.tsx", entry]]);
for (const name of own) sources.set(`src/pc/${name}`, readFileSync(new URL(`./src/pc/${name}`, import.meta.url), "utf8"));
/** @param {string} text */
const rulesOf = (text) => [...text.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
const allRules = [...sheets.values()].flatMap(rulesOf);
/** @param {string} selector */
const body = (selector) => allRules.find((rule) => rule.selectors.includes(selector))?.body ?? "";

test("the page has no inline script or style, loads only the hub's own files in order, and has what the script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, inner]) => [attributes.trim(), inner.trim()]), [['type="module" src="dist/pc.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  const links = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name);
  assert.deepEqual(links.slice(0, 3), ["style.css", "pc.css", "pc-sheets.css"]);
  for (const name of links) assert.ok(name === "style.css" || /^pc(-[a-z0-9]+)?\.css$/.test(name), name);
  for (const name of ["pc-boot.css", "pc-costs.css", "pc-lessons.css", "pc-3d.css", "pc-photo.css"]) assert.ok(links.includes(name), `${name} is linked for its tab`);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<body class="pc-page">/);
  assert.match(html, /<p id="pc-waiting"[^>]*>If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#workshop">Back to the app<\/a><\/p>/, "a way back to the Workshop, where its tile is, even before the studio is built");
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["pc-app", "pc-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /waiting\.hidden = true/);
});

test("every class in the bench's stylesheets starts pc-, a class that sets display has a [hidden] rule, and only the hub's variables are used", () => {
  for (const selector of new Set(allRules.flatMap((rule) => rule.selectors))) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^pc-/, selector);
  const hidden = new Set(allRules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of allRules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(pc-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]"`);
    }
  }
  assert.ok(checked > 20);
  assert.ok(hidden.has(".pc-waiting[hidden]"));
  for (const [name, text] of sheets) {
    for (const [, variable] of text.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`), `${name}: ${variable}`);
    assert.doesNotMatch(text, /url\(|@import|expression\(/, name);
  }
  const others = ["style.css", ...readdirSync(new URL(".", import.meta.url)).filter((name) => /^(wall|circuits).*\.css$/.test(name))];
  for (const name of others) assert.doesNotMatch(readFileSync(new URL(`./${name}`, import.meta.url), "utf8"), /\.pc-/, `${name} has no pc- class to clash with`);
});

test("everything tapped is at least 44 px, the bench takes touches itself in one transformed layer, and the page fills the screen", () => {
  for (const selector of [".pc-round", ".pc-chip", ".pc-pill", ".pc-unit", ".pc-action", ".pc-tab", ".pc-pick", ".pc-chip-checks", ".pc-menu-item", ".pc-welcome-item", ".pc-welcome-empty", ".pc-saved-card-open", ".pc-starter", ".pc-number"]) {
    const least = /min-height: (\d+)px;/.exec(body(selector));
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is at least 44 px tall`);
  }
  for (const selector of [".pc-round", ".pc-chip", ".pc-pill", ".pc-unit", ".pc-action", ".pc-pick"]) assert.match(body(selector), /user-select: none;/, selector);
  assert.match(body(".pc-bench"), /touch-action: none;/);
  assert.match(body(".pc-pan"), /will-change: transform;/);
  assert.equal(allRules.filter((rule) => /will-change/.test(rule.body)).length, 1, "one will-change layer");
  assert.match(body(".pc-studio"), /height: 100dvh;/);
  assert.match(body(".pc-studio"), /env\(safe-area-inset-top, 0px\)/);
  const css = sheets.get("pc.css") ?? "";
  const landscape = /@media \(orientation: landscape\) and \(max-height: 540px\) \{([^@]*)\}\s*@media/.exec(css);
  assert.ok(landscape !== null, "sideways has its own layout");
  assert.match(landscape[1], /grid-template-areas: "top tabs tray" "top stage tray";/, "sideways the bench gets everything between the two rails");
});

test("no words are under 12 px, and everything that moves waits for no-preference on reduced motion", () => {
  const small = allRules.flatMap(({ selectors, body: text }) => {
    const [, size, unit] = /font-size: ([\d.]+)(rem|px)/.exec(text) ?? [];
    return size !== undefined && Number(size) * (unit === "rem" ? 16 : 1) < 12 ? [`${selectors.join(", ")}: ${size}${unit}`] : [];
  });
  assert.deepEqual(small, []);
  for (const [name, text] of sheets) {
    const outside = text.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    assert.doesNotMatch(outside, /animation:|transition:/, `${name}: motion only inside prefers-reduced-motion: no-preference`);
  }
  const bench = sources.get("src/pc/ui/bench-view.tsx") ?? "";
  assert.match(bench, /prefers-reduced-motion: reduce/, "the glide is skipped when less motion is asked for");
  assert.match(bench, /const size = 12\.5 \/ k;/, "words on the drawing are 12.5 px at the zoom they're drawn for");
});

test("the studio's own code never writes HTML, has no comments and only fetches the hub", () => {
  for (const [name, text] of sources) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|\beval\(|new Function|<style|\sstyle=\{?"|confirm\(|alert\(/, name);
    assert.doesNotMatch(text, /(^|[^:"'`\\])\/\/(?!\/)|\/\*/m, `${name} has a comment`);
    for (const [, url] of text.matchAll(/["'`](https?:\/\/[^"'`]+)/g)) assert.fail(`${name} names an outside address: ${url}`);
  }
  const api = sources.get("src/pc/api.ts") ?? "";
  assert.match(api, /credentials: "same-origin"/);
  assert.match(api, /cache: "no-store"/);
  for (const [, path] of api.matchAll(/["`](\/[a-z][^"`$]*)/g)) assert.match(path, /^\/api\/(pc|parts)/, path);
  assert.match(api, /catalogueUrl\(kind\)/, "the parts lists come from the catalogue's own address");
});

test("what's wrong has a row of its own above Turn it on, Costs and 3D, never over the top of them", () => {
  const css = sheets.get("pc.css") ?? "";
  assert.match(css, /\n\.pc-stage:has\(> \.pc-view\):has\(\.pc-line-bad\) \{\n {2}display: flex;\n {2}flex-direction: column;/);
  assert.match(css, /\n\.pc-stage:has\(\.pc-line-bad\) > \.pc-view \{\n {2}position: relative;\n {2}flex: 1 1 0;\n {2}min-height: 0;/, "and they scroll in what's left");
  assert.match(css, /\n\.pc-stage:has\(> \.pc-view\):has\(\.pc-line-bad\) > \.pc-lines \{\n {2}position: static;\n {2}order: -1;/);
});

test("every button is a real button with a type, icon-only ones are named, and the studio has its extension points", () => {
  for (const name of own.filter((one) => one.startsWith("ui/"))) {
    const text = sources.get(`src/pc/${name}`) ?? "";
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b([^>]*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
  }
  const studio = sources.get("src/pc/ui/studio.tsx") ?? "";
  assert.match(studio, /export type PcView = \{ id: string; name: string; fills\?: boolean; shown\?: \(build: Build\) => boolean; render: \(props: PcViewProps\) => ComponentChildren \};/);
  assert.match(studio, /export type PcSheet = /);
  assert.match(studio, /export const views: PcView\[\] = \[/);
  for (const id of ["bench", "boot", "cost"]) assert.match(studio, new RegExp(`id: "${id}"`), id);
  assert.match(studio, /show: \(ids: readonly string\[\]\) => void/);
  const bench = sources.get("src/pc/ui/bench-view.tsx") ?? "";
  assert.match(bench, /overlay\?: \(context: OverlayContext\) => ComponentChildren/);
  assert.match(bench, /role="application"/);
});
