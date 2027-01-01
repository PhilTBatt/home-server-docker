// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const html = read("./robots.html");
const css = read("./robots.css");
const hubCss = read("./style.css");
const shapeCss = read("./studio-shape.css");
const entry = read("./src/robots.tsx");
const ui = readdirSync(new URL("./src/robots/ui/", import.meta.url)).filter((name) => name.endsWith(".tsx"));
const sources = new Map(ui.map((name) => [name, read(`./src/robots/ui/${name}`)]));
const shared = ["sheet.tsx", "saved.tsx", "icons.tsx"].map((name) => read(`./src/studio/${name}`)).join("\n");
/** @param {string} text */
const rulesOf = (text) => [...text.replace(/@media[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g, "$1").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
const rules = rulesOf(css);

test("the page has no inline script or style, loads only the hub's own files, and has what its script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, inner]) => [attributes.trim(), inner.trim()]), [['type="module" src="dist/robots.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.deepEqual([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, name]) => name), ["style.css", "robots.css", "studio-shape.css"]);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<body class="rb-page stu-page">/);
  assert.match(html, /<p id="rb-waiting"[^>]*>If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh\. <a href="\/#studios">Back to the app<\/a><\/p>/);
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["rb-app", "rb-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /const open = new URLSearchParams\(location\.search\)\.get\("open"\);\narrive\(window\);/, "the robot to open is read before the way back tidies the address");
});

test("every class in the stylesheet starts rb-, one that sets display has a [hidden] rule, and only the hub's variables are used", () => {
  for (const selector of new Set(rules.flatMap((rule) => rule.selectors))) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^rb-/, selector);
  const hidden = new Set(rules.filter((rule) => /^\s*display:\s*none;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of rules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(rb-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]"`);
    }
  }
  assert.ok(checked > 20);
  for (const [, variable] of css.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`) || shapeCss.includes(`${variable}:`), variable);
  assert.doesNotMatch(css, /url\(|@import|expression\(/);
  const others = ["style.css", ...readdirSync(new URL(".", import.meta.url)).filter((name) => /^(wall|circuits|pc).*\.css$/.test(name))];
  for (const name of others) assert.doesNotMatch(read(`./${name}`), /\.rb-/, `${name} has no rb- class to clash with`);
});

test("every class the studio draws has a rule, every button is 44 px or more and no words are under 12 px", () => {
  const drawn = new Set();
  for (const text of [...sources.values()]) for (const [, names] of text.matchAll(/class=(?:"([^"]+)"|\{`([^`]+)`\})/g).map((found) => [found[0], found[1] ?? found[2]])) for (const name of String(names).replace(/\$\{[^}]*\}/g, " ").split(/\s+/)) if (/^rb-[a-z0-9-]+[a-z0-9]$/.test(name)) drawn.add(name);
  for (const [, name] of shared.matchAll(/\$\{prefix\}-([a-z-]+[a-z])/g)) drawn.add(`rb-${name}`);
  const styled = new Set(css.match(/\.rb-[a-z0-9-]+/g) ?? []);
  const unstyled = [...drawn].filter((name) => !styled.has(`.${name}`) && !["rb-status-saved", "rb-status-saving", "rb-status-waiting", "rb-status-new", "rb-rename-field", "rb-rename-save", "rb-sheet-full", "rb-muted"].includes(name));
  assert.deepEqual(unstyled, []);
  for (const name of ["rb-round", "rb-pill", "rb-tile", "rb-pick", "rb-line", "rb-fold-name", "rb-number", "rb-range"]) {
    const body = rules.find((rule) => rule.selectors.includes(`.${name}`))?.body ?? "";
    assert.match(body, /(?:min-)?height:\s*(4[4-9]|[5-9]\d)px/, `${name} is a thumb's size`);
  }
  assert.match(rules.find((rule) => rule.selectors.includes(".rb-list a::after"))?.body ?? "", /position:\s*absolute;\s*inset:\s*-7px -9px;/, "a link in small print is a thumb's size without being drawn any bigger");
  assert.match(rules.find((rule) => rule.selectors.includes(".rb-watch-name"))?.body ?? "", /min-width:\s*0;/, "what's being watched gives way on a narrow phone, so Back to my robot is never off its side");
  assert.match(rules.find((rule) => rule.selectors.includes(".rb-views"))?.body ?? "", /repeat\(auto-fit, minmax\([\d.]+rem, 1fr\)\)/, "Brain, Evolve and Challenges go under each other in big text, never over each other");
  assert.match(rules.find((rule) => rule.selectors.includes(".rb-part"))?.body ?? "", /flex-wrap:\s*wrap/, "and Take off goes below a part's name");
  for (const [, size, unit] of css.matchAll(/font-size:\s*([\d.]+)(rem|px)/g)) assert.ok(Number(size) * (unit === "rem" ? 16 : 1) >= 12, `font-size ${size}${unit}`);
});

test("the studio keeps to the shared pieces: every window is the shared sheet, the way back is in its own top bar, and Rapier is loaded only on first play", () => {
  for (const [name, text] of sources) {
    if (name !== "sheet.tsx") assert.doesNotMatch(text, /role="dialog"/, name);
    assert.doesNotMatch(text, /localStorage|document\.cookie|innerHTML|dangerouslySetInnerHTML|eval\(|new Function/, name);
    assert.doesNotMatch(text, /@dimforge/, `${name} never imports the physics engine itself`);
  }
  assert.match(sources.get("top-bar.tsx") ?? "", /<a class="stu-back" href="\/#studios" aria-label="Back to the hub" onClick=\{goBack\}>/);
  assert.match(sources.get("sheet.tsx") ?? "", /<Shared prefix="rb" focusBack="\.stu-title-button"/);
  assert.match(sources.get("stage.tsx") ?? "", /import\("\.\.\/\.\.\/physics\/world\.js"\)/);
  assert.doesNotMatch(sources.get("stage.tsx") ?? "", /^import [^;]*physics\/world/m, "a plain import would load the physics with the page");
  assert.match(sources.get("evolve-tab.tsx") ?? "", /new Worker\("dist\/robots-worker\.js", \{ type: "module" \}\)/);
  assert.match(sources.get("stage.tsx") ?? "", /"touchend", onTouchEnd, \{ passive: false \}/, "a tap on the canvas can't fall through into the sheet it opens");
});
