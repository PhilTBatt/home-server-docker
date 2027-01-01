// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("./circuits.html", import.meta.url), "utf8");
const css = readFileSync(new URL("./circuits.css", import.meta.url), "utf8");
const sheetNames = ["circuits.css", "circuits-run.css", "circuits-code.css", "circuits-sheets.css", "circuits-photo.css", "circuits-practice.css", "circuits-shape.css"];
const sheets = new Map(sheetNames.map((name) => [name, readFileSync(new URL(`./${name}`, import.meta.url), "utf8")]));
const hubCss = ["style.css", "studio-shape.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
const entry = readFileSync(new URL("./src/circuits.tsx", import.meta.url), "utf8");
const own = ["api.ts", "geometry.ts", "owned.ts", "starters.ts", "store.ts", "words.ts", "ui/board-view.tsx", "ui/circuits-sheet.tsx", "ui/icons.tsx", "ui/inspector.tsx", "ui/needs-list.tsx", "ui/ready-sheet.tsx", "ui/build-shelf.tsx", "ui/try-shelf.tsx", "ui/real-shelf.tsx", "ui/board-picture.tsx", "part-info.ts", "wire-steps.ts", "ui/part-shapes.tsx", "ui/sheet.tsx", "ui/studio.tsx", "ui/top-bar.tsx", "ui/tray.tsx", "run-loop.ts", "scope.ts", "code-edit.ts", "tilt.ts", "ui/beep.ts", "ui/board3d-lazy.tsx", "ui/code-panel.tsx", "ui/run-bar.tsx", "ui/run-cards.tsx", "ui/run-controller.ts", "ui/run-layer.tsx", "ui/scope-panel.tsx", "ui/tilt-box.tsx", "lesson-run.ts", "ui/lesson-strip.tsx", "ui/pretend.tsx", "real-pico.ts", "ui/real-pico.tsx"];
/** @type {Map<string, string>} */
const sources = new Map([["src/circuits.tsx", entry]]);
for (const folder of ["./src/circuits/", "./src/circuits/ui/"]) {
  for (const name of readdirSync(new URL(folder, import.meta.url))) {
    if (/\.tsx?$/.test(name)) sources.set(`${folder.slice(2)}${name}`, readFileSync(new URL(`${folder}${name}`, import.meta.url), "utf8"));
  }
}
/** @param {string} text */
const rulesOf = (text) => [...text.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));
const allRules = [...sheets.values()].flatMap(rulesOf);
const rules = [...css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "").matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => ({ selectors: selectors.split(",").map((one) => one.trim()), body }));

test("the page has no inline script or style, loads only the hub's own files, and has what the script looks up", () => {
  assert.doesNotMatch(html, /<style|\sstyle=|\son[a-z]+=|javascript:/i);
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map(([, attributes, body]) => [attributes.trim(), body.trim()]), [['type="module" src="dist/circuits.js"', ""]]);
  for (const [, url] of html.matchAll(/(?:src|href)="([^"]+)"/g)) assert.doesNotMatch(url, /^(?:[a-z]+:)?\/\//i, url);
  assert.match(html, /<link rel="stylesheet" href="style\.css">\s*<link rel="stylesheet" href="circuits\.css">/);
  assert.match(html, /<link rel="stylesheet" href="circuits-diagram\.css">\s*<link rel="stylesheet" href="circuits-3d\.css">/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<p id="cs-waiting"[^>]*>If this stays, the hub's pages need building: on the server, run bash host\/hub-build\.sh<\/p>/);
  const ids = [...entry.matchAll(/getElementById\("([^"]+)"\)/g)].map(([, id]) => id);
  assert.deepEqual(ids.sort(), ["cs-app", "cs-waiting"]);
  for (const id of ids) assert.ok(html.includes(`id="${id}"`), id);
  assert.match(entry, /waiting\.hidden = true/);
});

test("every class in the studio's stylesheets starts cs-, and one that sets display has a [hidden] rule", () => {
  for (const name of sheetNames) assert.ok(html.includes(`<link rel="stylesheet" href="${name}">`), `${name} is linked`);
  const selectors = new Set(allRules.flatMap((rule) => rule.selectors));
  for (const selector of selectors) for (const [, name] of selector.matchAll(/\.([a-zA-Z][\w-]*)/g)) assert.match(name, /^cs-/, selector);
  const hiddenRule = rules.find((rule) => rule.selectors.includes(".cs-waiting[hidden]"));
  assert.match(hiddenRule?.body ?? "", /^\s*display:\s*none;\s*$/);
  const hidden = new Set(allRules.filter((rule) => /^\s*display:\s*none(?:\s*!important)?;\s*$/.test(rule.body)).flatMap((rule) => rule.selectors));
  let checked = 0;
  for (const rule of allRules) {
    if (!/(?:^|;|\s)display:\s*(?!none)[a-z-]+/.test(rule.body)) continue;
    for (const selector of rule.selectors) {
      const simple = /^\.(cs-[a-z0-9-]+)$/.exec(selector);
      if (simple === null) continue;
      checked += 1;
      assert.ok(hidden.has(`.${simple[1]}[hidden]`), `.${simple[1]} sets display, so it needs ".${simple[1]}[hidden]" in a hidden rule`);
    }
  }
  assert.ok(checked > 20);
  for (const [name, text] of sheets) {
    for (const [, variable] of text.matchAll(/var\((--[a-z-]+)/g)) assert.ok(hubCss.includes(`${variable}:`), `${name}: ${variable} is one of the hub's variables`);
    assert.doesNotMatch(text, /url\(|@import|expression\(/, name);
  }
});

test("the board takes touches itself, controls can't be selected, and the page fills the screen with safe-area insets", () => {
  /** @param {string} selector */
  const body = (selector) => rules.find((rule) => rule.selectors.includes(selector))?.body ?? "";
  assert.match(body(".cs-board"), /touch-action: none;/);
  assert.match(body(".cs-board"), /user-select: none;/);
  assert.match(body(".cs-studio"), /height: 100%;/, "as tall as the page it's in, which can start below the phone's clock, not as the whole screen");
  assert.doesNotMatch(body(".cs-studio"), /\d[sld]?vh/);
  assert.match(body(".cs-sheet-full"), /height: 100%;/, "and so is a sheet that fills it");
  assert.doesNotMatch(body(".cs-sheet-full"), /\d[sld]?vh/);
  const shape = readFileSync(new URL("./studio-shape.css", import.meta.url), "utf8");
  for (const [name, sides] of /** @type {const} */ ([["stu-work", ["top", "right", "left"]], ["stu-door", ["top", "right", "bottom", "left"]]])) for (const side of sides) assert.match(new RegExp(`^\\.${name} \\{([^}]*)\\}`, "m").exec(shape)?.[1] ?? "", new RegExp(`env\\(safe-area-inset-${side}, 0px\\)`), `${name} ${side}`);
  for (const selector of [".cs-round", ".cs-chip", ".cs-pill", ".cs-unit", ".cs-action", ".cs-swatch"]) {
    assert.match(body(selector), /user-select: none;/, selector);
    const least = /min-height: (\d+)px;/.exec(body(selector));
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is at least 44 px tall`);
  }
  assert.match(readFileSync(new URL("./circuits-code.css", import.meta.url), "utf8"), /@media \(orientation: landscape\) and \(pointer: coarse\) and \(min-width: 900px\) \{\s*\.cs-keys \{\s*grid-template-columns: repeat\(14, minmax\(0, 1fr\)\);/, "a tablet on its side has the code's keys in one row");
  assert.match(css, /@media \(orientation: landscape\) and \(max-height: 540px\)/);
  assert.match(body(".cs-wide .cs-unit"), /white-space: normal;/, "VCC GND SCL SDA is wider than half a small phone, so it takes two lines there and never runs under the button beside it");
  assert.match(readFileSync(new URL("./src/circuits/ui/gadget-controls.tsx", import.meta.url), "utf8"), /class="cs-units cs-wide" role="group" aria-label="The order of its four pins"/);
});

test("the studio's own code never writes HTML, makes no style elements, uses no eval, has no comments and only fetches the hub", () => {
  for (const name of own) assert.ok(sources.has(`src/circuits/${name}`), `src/circuits/${name} is there`);
  for (const [name, text] of sources) {
    assert.doesNotMatch(text, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|dangerouslySetInnerHTML/, name);
  }
  for (const name of ["src/circuits.tsx", ...own.map((one) => `src/circuits/${one}`)]) {
    const text = sources.get(name) ?? "";
    assert.doesNotMatch(text, /\beval\(|new Function|createElement\("style"\)|<style|\sstyle=\{?"|WebAssembly|confirm\(|alert\(/, name);
    assert.doesNotMatch(text, /(^|[^:"'`\\])\/\/(?!\/)|\/\*/m, `${name} has a comment`);
    for (const [, url] of text.matchAll(/["'`](https?:\/\/[^"'`]+)/g)) assert.fail(`${name} names an outside address: ${url}`);
  }
  const api = sources.get("src/circuits/api.ts") ?? "";
  assert.match(api, /credentials: "same-origin"/);
  assert.match(api, /cache: "no-store"/);
  for (const [, path] of api.matchAll(/["`](\/[a-z][^"`$]*)/g)) assert.match(path, /^\/api\/(circuits|parts)/, path);
});

test("every button in the studio's components is a real button with a type, and icon-only ones are named", () => {
  for (const name of own.filter((one) => one.startsWith("ui/"))) {
    const text = sources.get(`src/circuits/${name}`) ?? "";
    for (const [tag] of text.matchAll(/<button\b[^>]*>/g)) assert.match(tag, /type="(button|submit)"/, `${name}: ${tag}`);
    for (const [, attributes, inner] of text.matchAll(/<button\b([^>]*)>\s*<([A-Z][A-Za-z]*Icon)\b[^>]*\/>\s*<\/button>/g)) assert.match(attributes, /aria-label=/, `${name}: an icon-only button (${inner}) needs an aria-label`);
  }
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  for (const name of ["views", "bottomBar", "overlay", "decorate", "readOnly"]) assert.match(studio, new RegExp(`\\b${name}\\b`), `the ${name} extension point`);
  for (const selector of [".cs-does", ".cs-go", ".cs-wire-show", ".cs-step-tick", ".cs-joined", ".cs-run-main", ".cs-key", ".cs-probe"]) {
    const least = /min-height: (\d+)px;/.exec(allRules.find((rule) => rule.selectors.includes(selector) && /min-height/.test(rule.body))?.body ?? "");
    assert.ok(least !== null && Number(least[1]) >= 44, `${selector} is at least 44 px tall`);
  }
  const cards = sources.get("src/circuits/ui/run-cards.tsx") ?? "";
  assert.match(cards, /target="_blank" rel="noopener noreferrer"/);
  const code = sources.get("src/circuits/ui/code-panel.tsx") ?? "";
  assert.match(code, /autocapitalize="off"/);
  assert.match(code, /autocorrect="off"/);
  assert.match(code, /spellcheck=\{false\}/);
  assert.match(studio, /import\("\.\/board3d-panel\.js"\)|Board3dLazy/);
  assert.doesNotMatch(studio, /from "\.\/board3d-panel\.js"|from "\.\.\/board3d/);
  const board = sources.get("src/circuits/ui/board-view.tsx") ?? "";
  assert.match(board, /readOnly\?: boolean;/);
  assert.match(board, /overlay\?: \(context: OverlayContext\) => ComponentChildren;/);
  assert.match(board, /decorate\?: \(part: Part\) => Decoration \| null \| undefined;/);
});

test("a build guide opens from the lesson list or its address, never by starting or finishing the lesson, and shuts back to where it was opened", () => {
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  assert.match(studio, /onGuide=\{\(one\) => openGuide\(one, "lessons"\)\}/);
  assert.match(studio, /const openGuide = \(one: Lesson, back: "lessons" \| null\) => \{\s*setGuide\(\{ lesson: one\.id, back \}\);\s*setSheet\("guide"\);\s*\};/, "opening one touches nothing else");
  assert.match(studio, /\{sheet === "guide" && guided !== undefined \? <GuideSheet guide=\{guided\} onClose=\{\(\) => setSheet\(guide\?\.back \?\? null\)\} \/> : null\}/);
  assert.match(studio, /const guided = guide === null \? undefined : lessonById\(guide\.lesson\)\?\.guide;/, "whichever lesson is open, and however far it's got");
  assert.match(studio, /askedPlace\(location\.hash\)/);
});

test("the Code tab never cuts a program short: one that's too long puts back what was there and says why, in the card an error uses", () => {
  const code = sources.get("src/circuits/ui/code-panel.tsx") ?? "";
  assert.doesNotMatch(code, /codeChars|\.slice\(0, limits/);
  assert.match(code, /const no = codeRefused\(latest\.current, next, element\?\.selectionEnd\);\s*setRefused\(no\?\.words \?\? null\);\s*if \(no !== null\) \{\s*if \(element === null \|\| element\.value === latest\.current\) return;\s*element\.value = latest\.current;\s*element\.setSelectionRange\(no\.at, no\.at\);\s*return;\s*\}/);
  assert.match(code, /const told = refused === null && hushed !== errorKey && !typingHere \? talk : null;/, "it comes before an error that's still up");
  assert.match(code, /\{refused !== null \|\| told !== null \? \(\s*<div class="cs-code-fault" role="alert">\s*\{told === null \? \([^]*?\{refused\}[^]*?aria-label="Hide this" onClick=\{\(\) => setRefused\(null\)\}/, "in the one box there is for it");
  assert.equal([...code.matchAll(/setHushed\(null\);\s*setRefused\(null\);/g)].length, [...code.matchAll(/setHushed\(null\);/g)].length, "Play, Restart, Run on my Pico and going to a line bring back the error's card");
});

test("a step asked for by its address opens on its own board as the page opens or while it's open, leaves the address, keeps where he'd got to if he's there already, and never counts the lesson as done", () => {
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  assert.match(studio, /const first = askedStep\(location\.hash\);\s*if \(first !== null\) void openStep\(first\);/);
  assert.match(studio, /const step = askedStep\(location\.hash\);\s*if \(step !== null\) void openStep\(step\);/);
  assert.match(studio, /history\.replaceState\(history\.state, "", `\$\{location\.pathname\}\$\{location\.search\}`\);/);
  assert.match(studio, /if \(keptLesson\(id\)\?\.reached === reached\) return enterLesson\(next, false\);/);
  assert.match(studio, /import\("\.\.\/lesson-boards\.js"\)/);
  assert.doesNotMatch(studio, /from "\.\.\/lesson-boards\.js"/, "the boards load only when they're asked for");
  assert.match(studio, /if \(!finished \|\| jumped \|\| lessonId === null/);
});

test("a step that couldn't be opened is said once and goes by itself, never left up like a hub that can't be read", () => {
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  assert.match(studio, /if \(board === null\) setState\(\(state\) => \(\{ \.\.\.state, say: "Couldn't open that step, so this is where you'd got to in the lesson\." \}\)\);/);
});

test("the Code tab says the Pico restarted, or stopped answering, in place of saying the program finished", () => {
  assert.match(sources.get("src/circuits/ui/code-panel.tsx") ?? "", /snap\.pico\.ranCode !== null\s*\? \(snap\.pico\.note \?\? \(snap\.running \? "The program finished\. The circuit runs on\." : "The program finished\."\)\)/);
});

test("a second tap in the same place on a button that has just come up there is dropped, and quick taps on the step size still count", () => {
  assert.match(entry, /import \{ dropSecondTaps \} from "\.\.\/second-tap\.js";/);
  assert.match(entry, /\ndropSecondTaps\(document\);\n[^]*render\(/);
  assert.match(sources.get("src/circuits/ui/run-bar.tsx") ?? "", /<button type="button" id="cs-step-size" [^>]*aria-label=\{`Each step is/, "its name changes with every tap, so it's known by its id");
});

test("the menu under the circuit's name has Add to a project for his own circuit, saved or not, and never for a lesson's", () => {
  const bar = sources.get("src/circuits/ui/top-bar.tsx") ?? "";
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  assert.match(bar, /\{props\.onProject !== undefined \? \(\s*<button type="button" class="cs-menu-item" onClick=\{props\.onProject\}>\s*<ProjectIcon \/>\s*<span>Add to a project<\/span>/);
  assert.match(studio, /onProject=\{project !== undefined && lesson === null && guests === "none" \? open\("project"\) : undefined\}/);
  assert.match(studio, /\{sheet === "project" && project !== undefined \? \(\s*<Sheet title="Add to a project" onClose=\{\(\) => setSheet\(null\)\}>\s*\{project\(state\.doc\)\}\s*<\/Sheet>/);
  assert.match(entry, /<Studio start=\{start\} open=\{wanted\} project=\{\(doc\) => <AddToProject thing=\{doc\.id === null \? null : \{ kind: "circuit", id: doc\.id, name: doc\.name \}\} \/>\} \/>/);
});

test("no words on the studio's page are under 12px, drawings aside, and its menu opens over everything on the board", () => {
  const drawn = /^\.cs-(?:dg|sch|d3|board)/;
  const small = allRules.flatMap(({ selectors, body }) => {
    const [, size, unit] = /font-size: ([\d.]+)(rem|px)/.exec(body) ?? [];
    return size !== undefined && Number(size) * (unit === "rem" ? 16 : 1) < 12 && !selectors.every((one) => drawn.test(one)) ? [`${selectors.join(", ")}: ${size}${unit}`] : [];
  });
  assert.deepEqual(small, []);
  const of = (/** @type {string} */ name) => rules.find(({ selectors }) => selectors.includes(name))?.body ?? "";
  assert.match(of(".cs-stage"), /isolation: isolate;/);
  assert.match(of(".cs-top"), /z-index: 3;/);
});

test("the run bar's clock has room beside the buttons at any width of the bar, or a line of its own over them", () => {
  const of = (/** @type {string} */ name) => rules.find(({ selectors }) => selectors.includes(name))?.body ?? "";
  const px = (/** @type {string} */ name, /** @type {string} */ what) => Number(new RegExp(`(?:^|\\s)${what}: (?:\\d+px )*(\\d+)px;`).exec(of(name))?.[1]);
  const longestClock = 86;
  const own = /@container cs-run \(max-width: (\d+)px\) \{\s*\.cs-run \{[^}]*\}\s*\.cs-run:not\(\.cs-run-brief\) \.cs-run-time \{([^}]*)\}/.exec(css);
  const shape = sheets.get("circuits-shape.css") ?? "";
  assert.match(shape, /^\.cs-lead \.cs-run \{\s*padding: 0;/m);
  assert.ok(own !== null);
  const buttons = px(".cs-run-main", "min-width") + 3 * px(".cs-round", "width") + px(".cs-run-size", "min-width") + 5 * px(".cs-run", "gap");
  assert.equal(buttons, 284);
  assert.ok(Number(own[1]) + 1 - buttons >= longestClock, "just above where it moves to a line of its own");
  assert.match(own[2], /order: -1;\s*flex: 0 0 100%;/);
  assert.match(of(".cs-run-hold"), /container: cs-run \/ inline-size;/);
  assert.match(of(".cs-run"), /flex-wrap: wrap;/);
  assert.match(of(".cs-run-time"), /flex: 1 1 0;[^]*min-width: 0;[^]*overflow: hidden;/, "whatever it says, it's cut short rather than laid over Reset");
  const studio = sources.get("src/circuits/ui/studio.tsx") ?? "";
  assert.match(studio, /<div class="cs-run-hold">\s*<RunBar/);
});

test("on a landscape phone each probe has a row of its own in the scope, so tap a point and the point's name stay on one line, not a letter a line", () => {
  const run = sheets.get("circuits-run.css") ?? "";
  const landscape = /@media \(orientation: landscape\) and \(max-height: 540px\) \{([^]*?)\n\}/.exec(run)?.[1] ?? "";
  assert.match(landscape, /\.cs-scope-top \{[^}]*flex-wrap: wrap;/);
  assert.match(landscape, /\.cs-probe \{[^}]*flex-basis: 100%;/);
  assert.match(run, /^\.cs-probe-where \{[^}]*white-space: normal;[^}]*\}/m, "a long point name still wraps, by words, in its own row");
  assert.match(landscape, /\.cs-scope \{\s*container: cs-scope \/ inline-size;/);
  assert.match(sources.get("src/circuits/ui/scope-panel.tsx") ?? "", /context\.fillText\(axisWords\(volts, scale\.step\), left - 5, y\(volts\)\);/, "and the volts up its side are the short ones that fit there");
  assert.match(landscape, /@container cs-scope \(width >= 340px\) \{\s*\.cs-scope-top \{\s*flex-wrap: nowrap;\s*\}\s*\.cs-probe \{\s*flex-basis: 0;/, "but with room for both on one row they share it, or the board he has to tap is squeezed to three rows of holes");
});
