// @ts-check
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { captionRoom, captionedLook, cardView, chartView, fitFor, frameMostHeight, guestDrops, newCardState, shrunkUnderCaption, tapTargets, textWidth, valueSize, valueSizes, wallSizes } from "./canvas-card.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const wall = read("wall.js");
const html = read("wall.html");
const css = read("wall-canvas.css");

test("the card page is a full-wall page of its own, with its stylesheet, shown only while the hub has it open", () => {
  assert.match(html, /<link rel="stylesheet" href="wall-canvas\.css">/);
  assert.match(html, /<section id="canvas" class="cv-page" aria-label="A card from Claude" hidden>\n {8}<div id="cv-box" class="cv-holder"><\/div>\n {6}<\/section>/);
  assert.match(wall, /fullPages\.push\("cv-shown"\);/);
  assert.match(wall, /const canvasShown = showCanvas\(open, now\);\n {2}if \(setsShown \|\| trainsShown \|\| memoryShown \|\| notebookShown \|\| partyShown \|\| canvasShown \|\|/);
  assert.match(wall, /if \(open === null \|\| open\.page\.id !== "canvas"\) \{\n {4}Object\.assign\(canvasNow, \{ opened: null, card: null, cardState: null, got: "waiting" \}\);\n {4}stage\.classList\.remove\("cv-shown"\);\n {4}box\.hidden = true;/);
  assert.match(wall, /fetch\("\/api\/wall\/canvas", \{ cache: "no-store"/, "the card is read with the wall's own read, GET /wall/canvas");
  assert.match(wall, /fetch\("\/api\/canvas\/answer", \{ method: "POST", headers: \{ "content-type": "application\/json" \}, body: JSON\.stringify\(answer\)/);
  assert.match(wall, /const views = preactPages\.viewsFor\("wall-canvas-view"\);/);
  assert.match(wall, /if \(drawer === null\) return true;\n  const key = JSON\.stringify\(view\);/, "kept undrawn until the file is there, so it's drawn as soon as it is");
});

test("the remote's pointer reaches the card's buttons only while the page shows, and Enter taps the one it's on", () => {
  assert.match(wall, /kind: "item" \| "card" \| "fit" \| "firefly" \| "canvas"/);
  assert.match(wall, /list\.push\(\.\.\.tapTargets\(stage\.classList\.contains\("cv-shown"\) && !byId\("canvas"\)\.hidden, /);
  assert.match(wall, /if \(reached\?\.kind === "canvas"\) tapCanvasKey\(reached\.key\);/);
  assert.match(wall, /element instanceof HTMLElement && element\.dataset\.cvTap === key\);\n {2}if \(found instanceof HTMLElement\) found\.click\(\);/, "the tap goes through the button's own click, the same as a finger");
  const targets = wall.slice(wall.indexOf("function targets() {"), wall.indexOf("return lockedTargets(list, state.picture);"));
  assert.ok(targets.includes("tapTargets("), "inside targets(), so lockdown's empty list still wins");
});

test("every class is the page's own cv- class, and none is used by the wall's other pages", () => {
  const classes = new Set([...css.matchAll(/\.(-?[a-z][a-z0-9-]*)/g)].map((match) => match[1] ?? ""));
  const outside = ["stage", "system", "jarvis", "top", "clock", "middle", "morning", "quiet", "captioned"];
  for (const name of classes) assert.ok(name.startsWith("cv-") || outside.includes(name), name);
  const others = readdirSync(new URL(".", import.meta.url)).filter((file) => /^wall.*\.css$/.test(file) && file !== "wall-canvas.css").map(read).join("\n");
  assert.doesNotMatch(others, /\.cv-[a-z]/, "no other wall page uses cv-");
  assert.doesNotMatch(read("index.html"), /wall-canvas\.css/);
  assert.doesNotMatch(html, /style\.css/, "the phone's own cv- rules in style.css never reach the wall");
  const drawn = [...read("src/wall-canvas-view.tsx").matchAll(/class=\{?["`]([^"`]+)["`]/g)].map((match) => match[1] ?? "");
  assert.ok(drawn.length > 40);
  for (const word of drawn.flatMap((name) => name.split(/\s+/)).filter((one) => one !== "" && !one.includes("$"))) assert.ok(word.startsWith("cv-"), word);
});

test("the card keeps clear of Jarvis's caption: under it the frame shrinks from its top so it ends above the caption", () => {
  const caption = read("wall.css").match(/\.caption \{[^}]*top: (\d+)px;/);
  const holder = css.match(/\.cv-holder \{[^}]*top: (\d+)px;[^}]*height: (\d+)px;/);
  assert.ok(caption !== null && holder !== null);
  const [top, height] = [Number(holder[1]), Number(holder[2])];
  assert.ok(top + height * captionedLook.scale < Number(caption[1]), `${top + height * captionedLook.scale} ends above ${caption[1]}`);
  assert.ok(top + height <= 720 - 60, "and leaves the bottom of the stage alone otherwise");
  assert.match(css, new RegExp(`body\\.captioned \\.cv-frame \\{\\n  transform: scale\\(${captionedLook.scale}\\);`));
  assert.match(css, /\.cv-frame \{[^}]*width: 1200px;[^}]*transform-origin: 600px 0;/);
  assert.equal(captionedLook.x, 40 + 600, "the pointer's boxes shrink round the same point the frame does");
  assert.equal(captionedLook.y, top);
  assert.match(css, /\.cv-card \{[^}]*width: 1200px;/, "the card's box is 1200 wide");
});

test("buttons on the card take taps from a real finger or mouse too, and nothing else on the page does", () => {
  assert.match(css, /\.cv-page \{\n {2}position: absolute;\n {2}inset: 0;\n {2}pointer-events: none;/);
  assert.match(css, /\.cv-check,\n\.cv-option,\n\.cv-action \{\n {2}pointer-events: auto;/);
});

test("under the caption a card that fits at full size shrinks above it, and one that needed a smaller step is refitted, unshrunk, to the room above the caption", () => {
  const caption = Number(read("wall.css").match(/\.caption \{[^}]*top: (\d+)px;/)?.[1]);
  const holder = css.match(/\.cv-holder \{[^}]*top: (\d+)px;[^}]*height: (\d+)px;/);
  assert.ok(holder !== null);
  assert.equal(frameMostHeight, Number(holder[2]), "the whole frame, title included, fits the holder");
  assert.ok(Number(holder[1]) + captionRoom < caption, "an unshrunk frame in the caption's room ends above it");
  /** @type {Record<string, number>} */
  const tall = { "": 700, "cv-fit-1": 600, "cv-fit-2": 520, "cv-fit-3": 480 };
  const overflows = (/** @type {string} */ fit, /** @type {boolean} */ under) => (tall[fit] ?? 0) > (under ? captionRoom : frameMostHeight);
  assert.equal(fitFor(overflows), "cv-fit-1");
  assert.equal(fitFor(overflows, true), "cv-fit-3", "with Jarvis speaking it goes down to the step that clears his caption");
  assert.equal(fitFor((fit, under) => fit === "" && !under ? false : true, true), "", "a card that fits at full size keeps it, and the 0.82 shrink takes it above the caption");
  assert.match(wall, /return card instanceof HTMLElement && frame instanceof HTMLElement && \(underCaption \? frame\.offsetHeight > captionRoom : card\.offsetHeight > cardMostHeight \|\| frame\.offsetHeight > frameMostHeight\);\n {2}\}, captioned\);/);
  assert.match(wall, /document\.body\.classList\.toggle\("captioned", words !== null\);\n {2}if \(canvasNow\.card !== null && !byId\("canvas"\)\.hidden && canvasNow\.fittedCaptioned !== \(words !== null\)\) fitCanvas\(byId\("cv-box"\), words !== null\);/, "refitted the moment the caption comes or goes");
  assert.match(wall, /byId\("cv-box"\)\.addEventListener\("load", \(\) => \{\n {2}if \(canvasNow\.card !== null\) fitCanvas\(byId\("cv-box"\), document\.body\.classList\.contains\("captioned"\)\);\n\}, true\);/, "and again when a picture arrives, since it has no height until it loads");
  assert.match(css, /\.cv-title \{[^}]*font-size: calc\(var\(--cv-body\) \* 1\.5\);/, "the title steps down with the fit too");
});

test("the remote's pointer targets shrink with the card only when the card does: never on a fitted card under the caption", () => {
  const found = [{ key: "item:keys", box: { left: 100, top: 200, width: 300, height: 31 } }];
  assert.equal(shrunkUnderCaption(true, ""), true);
  assert.equal(shrunkUnderCaption(false, ""), false);
  for (const fit of ["cv-fit-1", "cv-fit-2", "cv-fit-3"]) {
    assert.equal(shrunkUnderCaption(true, fit), false, fit);
    assert.deepEqual(tapTargets(true, shrunkUnderCaption(true, fit), found)[0]?.box, found[0]?.box, `${fit}: the frame isn't shrunk, so neither are its targets`);
  }
  assert.notDeepEqual(tapTargets(true, shrunkUnderCaption(true, ""), found)[0]?.box, found[0]?.box);
  assert.match(wall, /list\.push\(\.\.\.tapTargets\(stage\.classList\.contains\("cv-shown"\) && !byId\("canvas"\)\.hidden, shrunkUnderCaption\(document\.body\.classList\.contains\("captioned"\), fitClasses\.find\(\(fit\) => byId\("cv-box"\)\.classList\.contains\(fit\)\) \?\? ""\), /);
});

test("a number's value never wraps: a long one is drawn smaller to fit its column, never under 18px", () => {
  assert.deepEqual(["3,166", "1,234,567", "−12,345,678.9", "−123,456,789,012", "−999,999,999,999.25", "−999,999,999,999,999.9"].map(valueSize), ["", "", "cv-value-1", "cv-value-2", "cv-value-3", "cv-value-3"]);
  assert.deepEqual(valueSizes, [9, 13, 18]);
  assert.match(css, /\.cv-value \{[^}]*white-space: nowrap;/);
  assert.doesNotMatch(css.match(/\.cv-value \{[^}]*\}/)?.[0] ?? "", /overflow-wrap/);
  const size = (/** @type {string} */ rule) => Number(css.match(new RegExp(`${rule.replace(/[.]/g, "\\.")} \\{\\n  font-size: calc\\(var\\(--cv-body\\) \\* ([0-9.]+)\\);`))?.[1] ?? 2.33);
  const widest = [...valueSizes, 25];
  for (const [column, width, rules] of /** @type {const} */ ([["beside", wallSizes.beside, [".cv-beside .cv-value", ".cv-beside .cv-value-1", ".cv-beside .cv-value-2", ".cv-beside .cv-value-3"]], ["main", wallSizes.main, [".cv-value", ".cv-value", ".cv-value", ".cv-two .cv-main .cv-value-3"]]])) {
    for (const [at, rule] of rules.entries()) {
      const times = size(rule);
      assert.ok((widest[at] ?? 0) * 0.65 * times * 24 <= width, `${column}: ${widest[at]} characters at ${times} times the body fit ${width}px`);
      assert.ok(times * 18 >= 18 && times * 24 * captionedLook.scale >= 18, `${rule} stays 18px or more`);
    }
  }
  assert.match(wall, /const size = valueSize\(value\.textContent \?\? ""\);\n {4}if \(size !== ""\) value\.classList\.add\(size\);/);
});

test("the hub counts wide letters as the format does, so a chart's labels keep room beside the plot, and its unit sits above the top line", () => {
  assert.deepEqual(["a", "W", "M", "\u4e2d", "\u{1F4C8}", "Wide"].map(textWidth), [1, 1.5, 1.5, 2, 2, 4.5]);
  for (const chart of /** @type {const} */ (["bar", "line"])) {
    const labels = ["MMMMMMMMMMMMMMMM", "b", "c", "WWWWWWWWWWWWWWWW"];
    const view = chartView({ chart, labels, unit: "kWh", series: [{ name: "x", values: [1, 2, 3, 4] }] }, wallSizes.beside, wallSizes);
    for (const label of view.xLabels) {
      const half = (textWidth(label.text) * view.font * 0.6) / 2;
      assert.ok(label.x - half >= 0 && label.x + half <= view.width, `${chart}: ${label.text} at ${label.x} stays inside ${view.width}`);
    }
    assert.ok(view.plot.top >= view.font * 1.5, `${chart}: the unit has its own row above the plot`);
    assert.equal(chartView({ chart, labels, series: [{ name: "x", values: [1, 2, 3, 4] }] }, wallSizes.beside, wallSizes).plot.top, Math.round(view.font * 0.8), "no unit, no row");
  }
});

test("a private card the wall holds is dropped the moment its picture says guest mode, and a read that comes back private in guest mode is shown as gone", () => {
  const card = { from: /** @type {const} */ ("jarvis"), id: "mine", title: "Mine", private: true, seconds: 120, ageMs: 0, body: { parts: [{ type: "text", text: "x" }] } };
  assert.equal(guestDrops(card, "guest"), true);
  assert.equal(guestDrops(card, "normal"), false);
  assert.equal(guestDrops({ ...card, private: false }, "guest"), false);
  assert.equal(guestDrops(null, "guest"), false);
  assert.equal(cardView(card, newCardState(card), { startedAt: 0, now: 0 }, wallSizes).title, "Mine");
  assert.match(wall, /Object\.assign\(detail, guestUnseen\(detail, picture\.mode\)\);\n {6}if \(guestDrops\(canvasNow\.card, picture\.mode\)\) dropCanvasCard\(\);/, "beside the other pages' guest drop");
  assert.match(wall, /const card = isShownCard\(body\?\.details\) && !guestDrops\(body\.details, state\.picture\?\.mode\) \? body\.details : null;/);
  assert.match(wall, /function dropCanvasCard\(\) \{\n {2}const opened = canvasNow\.opened;\n {2}Object\.assign\(canvasNow, \{ card: null, cardState: null, got: "waiting", fetchedAt: -Infinity \}\);\n {2}if \(opened !== null && !canvasNow\.asking\) void readCanvas\(opened\);/);
});

test("the sizes the format's count assumes are the sizes the wall draws", () => {
  for (const rule of [".cv-heading", ".cv-step-heading", ".cv-done .cv-clock"]) assert.match(css, new RegExp(`${rule.replace(/[.]/g, "\\.")} \\{[^}]*font-size: calc\\(var\\(--cv-body\\) \\* 1\\.25\\);`), `${rule} is heading-sized, so it wraps at four fifths of the characters`);
  assert.match(css, /\.cv-done \.cv-clock \{[^}]*overflow-wrap: anywhere;/, "long done words wrap rather than run off the card");
  assert.match(css, /\.cv-table \{\n  width: 100%;\n  table-layout: fixed;/, "every column gets an even share, as the count gives each cell");
  const padding = css.match(/\.cv-card \{[^}]*width: (\d+)px;\n  padding: 18px (\d+)px;\n  border: (\d+)px solid/);
  assert.ok(padding !== null);
  assert.equal(Number(padding[1]) - 2 * Number(padding[2]) - 2 * Number(padding[3]), wallSizes.full, "the columns are exactly as wide as the charts drawn in them");
});
