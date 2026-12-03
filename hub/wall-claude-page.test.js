// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { isClaudePageDrawer } from "./wall-preact.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const wall = read("wall.js");
const html = read("wall.html");
const css = read("wall-claude-page.css");
const view = read("src/wall-claude-page-view.tsx");

test("a page from Claude is a full-wall page of its own, with its stylesheet, its frame drawn by Preact and the box kept apart from it", () => {
  assert.match(html, /<link rel="stylesheet" href="wall-claude-page\.css">/);
  assert.match(html, /<section id="claudepage" class="cp-page" aria-label="A page from Claude" hidden>\n {8}<div id="cp-view" class="cp-holder"><\/div>\n {8}<div id="cp-box" class="cp-box"><\/div>\n {6}<\/section>/);
  assert.match(wall, /fullPages\.push\("cp-shown"\);/);
  assert.match(wall, /const claudePageShown = showClaudePage\(open, now\);/);
  assert.match(wall, /notebookShown \|\| partyShown \|\| canvasShown \|\| claudePageShown \|\|/);
  assert.match(wall, /fetch\("\/api\/wall\/claudepage", \{ cache: "no-store"/, "read with the wall's own read");
  assert.match(wall, /const views = preactPages\.viewsFor\(state\.picture, "wall-claude-page-view"\);/);
  assert.match(wall, /drawer\.drawClaudePage\(byId\("cp-view"\), view, actOnClaudePage\);/);
  assert.match(wall, /holder: byId\("cp-box"\),/, "the frame lives in its own box, never inside what Preact draws");
  assert.match(wall, /if \(open === null \|\| open\.page\.id !== "claudepage"\) \{\n {4}pageFrame\?\.close\(\);/, "closed means removed, not hidden");
});

test("the wall makes its page frame only when a page first shows, so with pages off it adds no listener, and it takes the keyboard back there", () => {
  const made = wall.slice(wall.indexOf("function frameHere() {"), wall.indexOf("async function readClaudePage("));
  assert.match(made, /^function frameHere\(\) \{\n {2}if \(pageFrame !== null\) return pageFrame;\n {2}pageFrame = createPageFrame\(\{/);
  assert.match(made, /\n {4}focusBack: true,\n/, "on the wall the remote's Back must always work");
  assert.equal(wall.split("createPageFrame(").length, 2, "made in that one place");
  assert.match(wall, /^let pageFrame = null;$/m);
  const show = wall.slice(wall.indexOf("function showClaudePage(open, now) {"), wall.indexOf("export const canvasRetryMs"));
  assert.equal(show.split("frameHere()").length, 2, "and only once a page is ready to go in it");
  assert.equal([...wall.matchAll(/frameHere\(\)/g)].length, 2, "never anywhere else, such as at load");
  assert.ok(show.indexOf("frameHere()") > show.lastIndexOf("pageFrame?.close();"));
});

test("the wall sends nothing into the page, checks every message with canvas-messages.js, and posts good ones to the page's sender", () => {
  assert.doesNotMatch(wall, /\.postMessage\(/);
  assert.doesNotMatch(read("claude-page.js"), /\.postMessage\(/);
  assert.match(read("claude-page.js"), /import \{ checkPageMessage, newRateState, shouldClose \} from "\.\/canvas-messages\.js";/);
  assert.match(wall, /fetch\("\/api\/canvas\/answer", \{ method: "POST", headers: \{ "content-type": "application\/json" \}, body: JSON\.stringify\(answerFor\(page, message\)\)/);
  assert.match(wall, /fetch\("\/api\/canvas\/pages\/keep", \{ method: "POST", headers: \{ "content-type": "application\/json" \}, body: "\{\}"/, "the wall keeps only the page it shows");
});

test("under any name but hub.home the wall makes no frame and says why in plain words, until the page's time is up", () => {
  const show = wall.slice(wall.indexOf("function showClaudePage(open, now) {"), wall.indexOf("export const canvasRetryMs"));
  assert.match(show, /\n {2}if \(!framesHere\(location\.origin\)\) \{\n {4}pageFrame\?\.close\(\);\n {4}claudePageWords\(notHereWords\);\n {4}return true;\n {2}\}\n/);
  assert.ok(show.indexOf("framesHere(location.origin)") < show.indexOf("frameHere()"), "checked before the frame is made");
  assert.ok(show.indexOf("hiddenFromGuests(") < show.indexOf("framesHere(location.origin)"), "a private page in guest mode still says it's private");
});

test("a private page goes the moment the wall's picture says guest, and the frame goes with it", () => {
  const show = wall.slice(wall.indexOf("function showClaudePage(open, now) {"), wall.indexOf("export const canvasRetryMs"));
  assert.match(show, /if \(hiddenFromGuests\(page, state\.picture\?\.mode\)\) \{\n {4}pageFrame\?\.close\(\);\n {4}Object\.assign\(claudeNow, \{ page: null, got: "none" \}\);\n {4}pages\.opened = null;/);
  assert.ok(show.indexOf("hiddenFromGuests(") < show.indexOf("frame.open("), "checked before the frame is made");
});

test("the remote's pointer reaches Keep and Back only while the page shows, inside targets(), and Enter taps them", () => {
  assert.match(wall, /kind: "item" \| "card" \| "fit" \| "firefly" \| "canvas" \| "claudepage"/);
  const targets = wall.slice(wall.indexOf("function targets() {"), wall.indexOf("return lockedTargets(list, state.picture);"));
  assert.ok(targets.includes("list.push(...claudePageTargets());"), "inside targets(), so lockdown's empty list still wins");
  assert.match(wall, /if \(!stage\.classList\.contains\("cp-shown"\) \|\| byId\("claudepage"\)\.hidden\) return \[\];/);
  assert.match(wall, /element\.dataset\.cpTap === "keep" \|\| element\.dataset\.cpTap === "back"/);
  assert.match(wall, /if \(reached\?\.kind === "claudepage"\) tapClaudePageKey\(reached\.key\);/);
  assert.match(view, /data-cp-tap="keep"/);
  assert.match(view, /data-cp-tap="back"/);
});

test("the frame's words go in as text, at 20px or more, and nothing of the wall's own moves on the page", () => {
  assert.doesNotMatch(view, /dangerouslySetInnerHTML|innerHTML/);
  const sizes = [...css.matchAll(/font-size: (\d+)px/g)].map((match) => Number(match[1]));
  assert.ok(sizes.length > 0 && sizes.every((size) => size >= 20), String(sizes));
  assert.doesNotMatch(css, /animation|transition/);
  assert.match(css, /\.cp-page \{[^}]*--cp-scale: 1;/);
  assert.match(css, /\.cp-box \{[^}]*width: 1200px;[^}]*height: 540px;/s, "the box at its full 1200 by 540, so a page's 18px text stays 18px on the wall");
  assert.match(css, /\.cp-summary \{[^}]*white-space: nowrap;[^}]*text-overflow: ellipsis;/s, "one line of summary, so the box fits under it");
  assert.match(css, /\.cp-frame \{[^}]*pointer-events: auto;/s, "the remote's clicks reach the page as a normal element");
  assert.match(css, /\n\.cp-box:empty \{\n {2}display: none;\n\}\n/, "with no frame in it the black box isn't drawn, so it never covers the words said instead");
  assert.match(css, /\.cp-empty \{[^}]*left: 40px;[^}]*width: 1200px;/s, "and those words wrap inside the box's width, never past the screen's edge");
  const classes = new Set([...css.matchAll(/\.(-?[a-z][a-z0-9-]*)/g)].map((match) => match[1] ?? ""));
  const outside = ["stage", "system", "jarvis", "top", "clock", "middle", "morning", "quiet"];
  for (const name of classes) assert.ok(name.startsWith("cp-") || outside.includes(name), name);
  const others = readdirSync(new URL(".", import.meta.url)).filter((file) => /^wall.*\.css$/.test(file) && file !== "wall-claude-page.css").map(read).join("\n");
  assert.doesNotMatch(others, /\.cp-[a-z]/, "no other wall page uses cp-");
});

test("the page's views file is used only with both of its drawing functions", () => {
  assert.equal(isClaudePageDrawer({ drawClaudePage: () => {}, forgetClaudePage: () => {} }), true);
  assert.equal(isClaudePageDrawer({ drawClaudePage: () => {} }), false);
  assert.equal(isClaudePageDrawer(null), false);
  assert.match(view, /export function drawClaudePage\(box: HTMLElement, view: PageFrameView, act: Act\): void/);
  assert.match(view, /export function forgetClaudePage\(box: HTMLElement\): void/);
});
