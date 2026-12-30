// @ts-check
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { pagesFound } from "./find-box.js";
import { iconNames } from "./icons.js";
import { featuresOf } from "./page-replies.js";
import { pages } from "./sections.js";

const here = new URL(".", import.meta.url);
const read = (/** @type {string} */ name) => readFileSync(new URL(name, here), "utf8");
const html = read("./explainer.html");
const css = read("./explainer.css");
const shapeCss = read("./studio-shape.css");
const hubCss = read("./style.css");
const entry = read("./src/explainer.tsx");
/** @param {string} dir @returns {string[]} */
const files = (dir) => readdirSync(new URL(dir, here), { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(`${dir}${one.name}/`) : [`${dir}${one.name}`]));
/** @type {Map<string, string>} */
const sources = new Map([["./src/explainer.tsx", entry]]);
for (const name of files("./src/explainer/").filter((one) => /\.tsx?$/.test(one) && !one.endsWith(".d.ts"))) sources.set(name, read(name));
/** @param {string} name */
const source = (name) => sources.get(`./src/explainer/${name}`) ?? "";
const plain = css.replace(/@font-face \{[^}]*\}/g, "").replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
const rules = [...plain.matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
/** @param {string} selector */
const body = (selector) => rules.filter((rule) => rule.selectors.includes(selector)).map((rule) => rule.body).join("\n");
const styled = new Set(rules.flatMap((rule) => rule.selectors).flatMap((selector) => [...selector.matchAll(/\.([a-zA-Z][\w-]*)/g)].map(([, name]) => name)));

test("the page has no inline script or style, loads only the hub's own files in order, and has what the script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, inner]) => [attributes.trim(), inner.trim()]), [['type="module" src="dist/explainer.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name), ["style.css", "explainer.css", "studio-shape.css"]);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<body class="xp-page stu-page">/);
  assert.match(html, /<p id="xp-waiting" class="xp-waiting">If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#studios">Back to the app<\/a><\/p>/, "a way back to the workshop, where its tile is, even before the page is built");
  assert.doesNotMatch(html, /offline-worker/, "the app's offline copy never stands in for this page");
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["xp-app", "xp-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /waiting\.hidden = true/);
  assert.ok(entry.includes('get("open")') && entry.indexOf('get("open")') < entry.indexOf("arrive(window)"), "the film to open is read before the way back tidies the address");
  assert.ok(entry.indexOf("placeAt(tabs, window.location)") > 0 && entry.indexOf("placeAt(tabs, window.location)") < entry.indexOf("arrive(window)"), "and so is whether to start inside");
});

test("every class in the stylesheet starts xp-, a class that sets display has a [hidden] rule, and only the hub's variables are used", () => {
  for (const name of styled) assert.match(name, /^xp-/);
  const hidden = new Set(rules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of rules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(xp-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]"`);
    }
  }
  assert.ok(checked > 20);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`) || shapeCss.includes(`${variable}:`), variable);
  for (const name of readdirSync(here).filter((one) => one.endsWith(".css") && one !== "explainer.css")) assert.doesNotMatch(read(`./${name}`), /\.xp-/, `${name} has no xp- class to clash with`);
});

test("the only files the stylesheet loads are the two Sora fonts that the hub already has", () => {
  const loaded = [...css.matchAll(/url\(([^)]*)\)/g)].map(([, name]) => name);
  assert.deepEqual(loaded, ['"fonts/sora-latin-500-normal.woff2"', '"fonts/sora-latin-600-normal.woff2"']);
  for (const name of loaded) assert.ok(existsSync(new URL(`./${name.slice(1, -1)}`, here)), name);
  assert.equal([...css.matchAll(/@font-face/g)].length, 2);
  assert.doesNotMatch(css, /@import|expression\(/);
  assert.match(entry, /\["500 20px Sora", "600 20px Sora"\]/, "and they're ready before the first label is drawn on the picture");
});

test("every class the page draws has a rule, so nothing is left unstyled by a slip of a name", () => {
  const loose = ["xp-app", "xp-rename", "xp-sheet-full", "xp-editor"];
  for (const name of ["xp-sheet-layer", "xp-sheet-back", "xp-sheet", "xp-sheet-top", "xp-sheet-body", "xp-round", "xp-icon"]) assert.ok(styled.has(name), `${name}, drawn by the shared studio pieces`);
  let drawn = 0;
  for (const [name, text] of sources) {
    for (const [, one] of text.matchAll(/["'` ](xp-[a-z0-9-]*[a-z0-9])(?=["'` ])(?!"\))/g)) {
      if (/id="$|labelledby="$/.test(text.slice(0, text.indexOf(one)))) continue;
      drawn += 1;
      assert.ok(styled.has(one) || loose.includes(one), `${name}: .${one} has no rule`);
    }
  }
  assert.ok(drawn > 60, String(drawn));
  assert.ok(styled.has("xp-under-bad"));
});

test("everything tapped is at least 44 px, the picture takes touches itself, and the page fills the screen", () => {
  for (const selector of [".xp-round", ".xp-pill", ".xp-menu-item", ".xp-row-button", ".xp-next", ".xp-link", ".xp-step", ".xp-moment-head", ".xp-text", ".xp-input", ".xp-scrub", ".xp-start", ".xp-sources a"]) {
    const least = /(?:min-)?height: (\d+)px;/.exec(body(selector));
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is a thumb's size`);
  }
  for (const rule of rules) for (const [, high] of rule.body.matchAll(/(?:^|\s)min-height: (\d+)px;/g)) if (rule.selectors.some((one) => /xp-(?:round|pill|small|menu-item|row-button|step|moment-head|text|input)$/.test(one))) assert.ok(Number(high) >= 44, rule.selectors.join(", "));
  assert.match(body(".xp-over"), /touch-action: none;/);
  assert.match(body(".xp-round"), /user-select: none;/);
  assert.match(body(".xp-studio"), /height: 100%;/, "as tall as the page it's in, which can start below the phone's clock, not as the whole screen");
  assert.doesNotMatch(body(".xp-studio"), /\d[sld]?vh/);
  const room = (/** @type {string} */ name) => new RegExp(`\\n${name.replace(".", "\\.")} \\{[^}]*\\}`).exec(shapeCss)?.[0] ?? "";
  for (const side of ["top", "right", "bottom", "left"]) for (const part of [body(".xp-wide"), room(".stu-door"), `${room(".stu-work")}${room(".stu-rest")}`]) assert.ok(part.includes(`env(safe-area-inset-${side}, 0px)`), side);
});

test("no words are under 12 px, and nothing moves outside prefers-reduced-motion: no-preference", () => {
  const sizes = [...css.matchAll(/font-size:\s*(?:clamp\()?([\d.]+)(rem|px)/g)];
  assert.ok(sizes.length > 15);
  for (const [whole, size, unit] of sizes) assert.ok(Number(size) * (unit === "rem" ? 16 : 1) >= 12, whole);
  const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})*[^{}]*\}/g, "");
  assert.ok(outside.length < css.length);
  assert.doesNotMatch(outside, /animation:|transition:|@keyframes/);
  assert.match(source("ui/studio.tsx"), /matchMedia\?\.\("\(prefers-reduced-motion: reduce\)"\)/, "and the film itself is told");
});

test("the page's own code never writes HTML, never runs words as code, keeps nothing on the device but how a film's parts move, has no comments and only fetches the hub", () => {
  for (const [name, text] of sources) {
    const never = (/** @type {RegExp} */ what, /** @type {string} */ words) => assert.ok(!what.test(text), `${name} ${words}: ${what.exec(text)?.[0].trim()}`);
    never(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML|\beval\(|new Function|<style|\sstyle=\{?"|confirm\(|alert\(|localStorage|sessionStorage|indexedDB|document\.cookie|serviceWorker/, "does something a page here never does");
    if (name !== "./src/explainer/moves-kept.ts") never(/\bcaches\b|CacheStorage/, "keeps something on the device");
    never(/(^|[^:"'`\\])\/\/(?!\/).*|\/\*.*/m, "has a comment");
    never(/["'`](?:https?:)?\/\/[a-z].*/, "names an outside address");
    for (const [, path] of text.matchAll(/["`](\/api\/[a-z][^"`$?]*)/g)) assert.match(path, /^\/api\/(explainer(\/(voice|clips|films)\/?)?|model-library)\/?$/, `${name}: ${path}`);
  }
  const api = source("api.ts");
  assert.match(api, /credentials: "same-origin", cache: "no-store"/);
  assert.match(source("films.ts"), /cache: "no-cache"/, "a film the hub has a newer copy of is never played from the old one");
});

test("what he asked for is never cut short while it's being made, and what's said about Jarvis's checker is the hub's own sentence", () => {
  assert.match(body(".xp-ask-doing b"), /overflow-wrap: anywhere;/);
  for (const selector of [".xp-ask-doing b", ".xp-ask-doing", ".xp-ask-row", ".xp-ask"]) assert.doesNotMatch(body(selector), /clamp|overflow: hidden|ellipsis|nowrap|max-height/, selector);
  const words = /export const notAbleWords = "([^"]+)\.";/.exec(source("ui/ask.tsx"))?.[1] ?? "none";
  assert.ok(read("../api/src/modules/explainer/films-routes.ts").includes(`export const notAble = { error: "${words}" };`), words);
});

test("the page reads what the hub's routes really answer: a save gives the film's id, name and rev, and a new one is sent with a key of its own", () => {
  const routes = read("../api/src/modules/explainer/routes.ts");
  assert.equal(routes.match(/send\((?:summaryOf\(saved\)|marked\(summaryOf\(saved\), await marks\(\)\))\)/g)?.length, 3);
  assert.match(routes, /\{ \.\.\.summary, by: "jarvis" as const, opened: /, "a film he made has the same, and two more");
  assert.match(read("../api/src/modules/explainer/store.ts"), /return \{ id: saved\.id, name: saved\.name, rev: saved\.rev, changed: saved\.changed, moments: /);
  assert.match(routes, /saveIdOf\(request, 8\)/);
  assert.match(routes, /error instanceof Stale\) return reply\.code\(409\)\.send\(\{ error: staleExplanation, current: \{ rev: /);
  assert.match(source("api.ts"), /\[saveKeyHeader\]: saveKey/);
  assert.match(source("ui/video-sheet.tsx"), /const done = await shoot\([^\n]+\n    onShot\(\);/, "and the player gets its size back after the last frame of a video, not only as the window shuts");
  assert.match(source("api.ts"), /keepalive: sent !== undefined && fitsLeaving\(sent\)/, "a save sent as the page goes outlives it");
  const voice = read("../api/src/modules/explainer/voice.ts");
  assert.match(voice, /export type JarvisNow = "ready" \| "away" \| "voiceless";/);
  assert.match(voice, /return \{ lines, waiting: toMake\.size, jarvis: /);
});

test("every button is a real button with a type, icon-only ones are named, and the page keeps to the shared pieces", () => {
  for (const [name, text] of sources) {
    if (!name.includes("/ui/")) continue;
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b((?:[^>]|=>)*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
    assert.doesNotMatch(text, /role="dialog"/, `${name}: every window is the shared sheet`);
  }
  const top = source("ui/top-bar.tsx");
  assert.match(top, /<a class="stu-back" href="\/#studios" aria-label="Back to the hub" onClick=\{goBack\}>/);
  assert.match(top, /import \{ goBack \} from "\.\.\/\.\.\/studio\/back\.js";/);
  assert.match(source("ui/sheets.tsx"), /<Shared prefix="xp" focusBack="\.stu-title-button"/);
});

test("each film on the shelf has its file, its worked-out moves and its picture in the hub, under the name the film gives itself", () => {
  const ids = [...source("films.ts").matchAll(/\{ id: "([a-z]+)", name: "/g)].map(([, id]) => id);
  assert.ok(ids.includes("lock"));
  for (const id of ids) {
    const film = JSON.parse(read(`./explainer/${id}.json`));
    assert.ok(source("films.ts").includes(`{ id: "${id}", name: "${film.name}", `), `${id}: the shelf says what the film says`);
    for (const kind of ["jpg", "kept.json"]) assert.ok(existsSync(new URL(`./explainer/${id}.${kind}`, here)), `${id}.${kind}`);
  }
});

test("the tile has a picture of its own to show, and searching for what the films are about finds it", () => {
  const tile = pages.find((page) => page.id === "explainer");
  assert.ok(tile !== undefined && iconNames.includes(tile.icon), "a tile whose icon isn't drawn shows an empty space");
  const all = /** @type {import("./sections.js").Flags} */ (featuresOf("all"));
  for (const word of ["film", "explain", "animation", "lock"]) assert.ok(pagesFound(word, all).some((one) => one.name === tile.name), word);
});
