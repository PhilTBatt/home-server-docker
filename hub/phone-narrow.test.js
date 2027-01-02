// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { phoneLabelRows } from "./house-card.js";
import { fixture, pageReplies } from "./page-replies.js";
import { openPage } from "./page-rig.js";
import { gridHeight, gridWidth } from "./wall-house.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");

/**
 * @param {string} rule
 * @param {string} [inside]
 * @returns {string}
 */
function ruleOf(rule, inside = style) {
  const at = inside.indexOf(`${rule} {`);
  assert.notEqual(at, -1, rule);
  return inside.slice(at, inside.indexOf("}", at));
}

test("on a phone 320 px wide Home's name, the mode and its two buttons fit on one line, and so do four views with long names", () => {
  const narrow = /@media \(max-width: 345px\) \{\n([^]*?)\n\}/.exec(style)?.[1] ?? "";
  assert.ok(style.indexOf("@media (max-width: 345px)") > style.indexOf("\n.mode-pill {") && style.indexOf("@media (max-width: 345px)") > style.indexOf("\n.quick {"), "it comes after what it changes");
  const px = (/** @type {string} */ rule, /** @type {string} */ what) => Number(new RegExp(`${what}: (?:0 )?(\\d+)px`).exec(rule)?.[1]);
  assert.match(ruleOf("  .mode-pill::after", narrow), /display: none;/);
  const longestMode = 58;
  const name = 90;
  const used = name + longestMode + 2 * px(ruleOf("  .mode-pill", narrow), "padding") + 2 + 2 * px(ruleOf("\n.round"), "width") + 2 * px(ruleOf("  .quick", narrow), "gap");
  assert.ok(320 - 2 * 16 - used >= 8, `${320 - 2 * 16 - used} px left between the name and the mode`);
  const segment = ruleOf("  .segments .segment", narrow);
  assert.match(segment, /padding: 0 2px;/);
  const size = Number(/font-size: ([\d.]+)rem;/.exec(segment)?.[1]);
  assert.ok(size * 16 >= 12);
  const listsWordsAtFull = 258;
  assert.ok((listsWordsAtFull * size) / 0.9 + 4 * 4 + 3 * 2 + 2 * 3 + 2 <= 320 - 2 * 16 - 4 * 3, "with 3 px to spare for each: Reminders, Countdowns, Lists and Watching");
});

test("a container's name on Updates is never broken in the middle of a word", () => {
  assert.match(ruleOf(".updates-list li > span"), /overflow-wrap: break-word;/);
});

test("a device near the bottom of the house map has its name over it, where the plan's edge doesn't cut it off", async () => {
  const house = fixture("wall-house", "page")();
  const at = (/** @type {number} */ y) => ({ ...house.placed[0], id: `aaaaaaaaaa${String(y).padStart(2, "0")}`, y });
  const rows = [0, gridHeight - phoneLabelRows - 1, gridHeight - phoneLabelRows, gridHeight - 1];
  const page = await openPage({ features: { devices: true, houseMap: true }, replies: { ...pageReplies(), "/api/house-map": { ...house, placed: rows.map(at) } } });
  await page.open("house/map");
  const labels = page.byId("house-map-plan").querySelectorAll(".hc-label");
  assert.deepEqual(labels.map((/** @type {any} */ one) => one.classList.contains("hc-up")), [false, false, true, true]);
  const below = Number(/top: (\d+)px;/.exec(ruleOf(".hc-label"))?.[1]) + 16;
  const planAt320 = 320 - 2 * 16 - 2 * 15;
  assert.ok((phoneLabelRows + 0.5) * (planAt320 / gridWidth) >= below, "the last row with its name under it has room for it");
  assert.match(ruleOf(".hc-label.hc-up"), /top: auto;\s*bottom: 11px;/);
});

test("on a phone 320 px wide each hour on Weather keeps its time on one line, never 08:0 over 0", () => {
  assert.match(ruleOf(".here-time,\n.here-rain"), /white-space: nowrap;/);
  const hours = ruleOf("\n.here-hours");
  const narrow = style.slice(style.indexOf("\n.here-hours {")).match(/@media \(max-width: 345px\) \{\n  \.here-hours \{\n    gap: (\d+)px;\n  \}\n\}/);
  assert.ok(narrow, "a narrow rule after Weather's own");
  const card = /padding: \d+px (\d+)px;/.exec(ruleOf("\n.card"));
  const least = Number(/repeat\(auto-fit, minmax\(([\d.]+)rem, 1fr\)\)/.exec(hours)?.[1]);
  assert.ok(card && least > 0);
  const insideOf = (/** @type {number} */ wide) => wide - 2 * 16 - 2 * Number(card[1]) - 2;
  const inside = insideOf(320);
  assert.ok(6 * least * 16 + 5 * Number(narrow[1]) <= inside, "all six are on one row at the usual text size");
  for (const wide of [360, 412]) assert.ok(6 * least * 24 + 5 * 6 > insideOf(wide) && least * 24 > 1.5 * 37 - 2, `at 150% they go onto a second row at ${wide} px, never off the side`);
  const timeAtSmall = 37;
  assert.ok((inside - 5 * Number(narrow[1])) / 6 - 2 >= timeAtSmall, "00:00 at 0.8rem fits inside its box");
  assert.ok((inside - 5 * Number(/gap: (\d+)px;/.exec(hours)?.[1])) / 6 - 2 < timeAtSmall, "the usual gap is what broke it");
});

test("the library's line wraps under its own words when Try again joins Scan library, so the words are never squeezed one to a line", () => {
  assert.match(ruleOf("\n.library-foot"), /flex-wrap: wrap;/);
  const basis = /flex: 1 1 (\d+)rem;/.exec(ruleOf(".library-foot > p"));
  assert.ok(basis);
  const scan = 124;
  const again = 130;
  const inside = 320 - 2 * 16;
  assert.ok(Number(basis[1]) * 16 + 12 + scan <= inside, "the count still sits beside Scan library");
  assert.ok(Number(basis[1]) * 16 + 2 * 12 + scan + again > 390 - 2 * 16, "with Try again too, a button goes under it");
  assert.match(readFileSync(new URL("./index.html", import.meta.url), "utf8"), /<section id="library-card" class="library-foot"[^>]*>\n\s*<h2 [^>]*>[^<]*<\/h2>\n\s*<p id="library" class="small">Loading...<\/p>\n\s*<button id="scan-library" type="button">Scan library<\/button>/);
});

test("what an open email's sheet says comes after its bar of buttons, clear of it, so none of it is hidden behind them", () => {
  const under = /margin: 0 -18px calc\(-(\d+)px - env\(safe-area-inset-bottom, 0px\)\);/.exec(ruleOf("\n.email-acts-stay"));
  const clear = /margin-top: calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\);/.exec(ruleOf("\n#email-open:not([hidden]) ~ #email-sheet-status:not(:empty)"));
  assert.equal(clear?.[1], under?.[1]);
});

test("the line under a fold's name takes a second line when it needs one, so Undo's and Spin the orbit's are read whole", () => {
  const line = ruleOf("\n.fold-sub");
  assert.match(line, /-webkit-line-clamp: 2;/);
  assert.doesNotMatch(line, /nowrap/);
  assert.ok(style.indexOf("\n.fold[open] .fold-sub {") > style.indexOf("\n.fold-sub {"), "an open one still hides it");
});

test("a question Jarvis needs a yes to is there to read, with its Yes and No, on a small phone: the sheet has the room, and the buttons that start something else wait", () => {
  assert.match(ruleOf("\n.talk-sheet"), /max-height: 64vh;/);
  assert.equal(style.split("max-height: 64vh;").length, 2);
  assert.match(ruleOf("\n.talk-asked"), /overflow-wrap: anywhere;/, "a long address in what he asked stays in the box");
  assert.match(ruleOf(".talk-sheet:has(#talk-asking:not([hidden]), #talk-taps:not([hidden])) :is(#talk-think, #talk-photo, #talk-not-me)"), /display: none;/);
  assert.ok(style.includes(".talk-sheet:has(#talk-asking:not([hidden]), #talk-taps:not([hidden])) #talk-wrong,\n.talk-sheet:has(#talk-asking"));
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["talk-asking", "talk-taps", "talk-think", "talk-photo", "talk-not-me"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("with the phone's text at 150%, Home's note button is never off the side, the train's time and a tile's name stay inside their tile, and no service's name is broken on More", () => {
  assert.match(ruleOf("\n.home-top"), /flex-wrap: wrap;/, "the mode and the two buttons go under the name when they don't fit beside it");
  assert.match(ruleOf("\n.home-top"), /\n  gap: 8px;/, "and never touch it");
  assert.match(ruleOf("\n.quick"), /margin-left: auto;/);
  const big = /font-size: min\(([\d.]+)rem, ([\d.]+)vw\);/;
  for (const [rule, wide] of /** @type {[string, number][]} */ ([["\n.tile-tall .tile-big", 2.81], ["\n.tile-name", 9.3]])) {
    const found = big.exec(ruleOf(rule));
    assert.ok(found, rule);
    const [rem, vw] = found.slice(1).map(Number);
    for (const screen of [320, 360, 412]) {
      const inside = (screen - 2 * 16 - 10) / 2 - 2 * 12;
      assert.ok(Math.min(rem * 24, (vw * screen) / 100) * wide <= inside, `${rule} at ${screen}`);
      assert.equal(Math.min(rem * 16, (vw * screen) / 100), rem * 16, `${rule} is the size it was with ordinary text at ${screen}`);
    }
  }
  assert.match(ruleOf("\n.health-services"), /grid-template-columns: repeat\(auto-fill, minmax\(max\(4\.9rem, calc\(\(100% - 21px\) \/ 3\)\), 1fr\)\);/, "three across, and fewer when the words need it");
});

test("the talk box is never taller than the screen has room for: sideways or with the keyboard up it's all on the screen, with the music's bar out of its way", () => {
  const bottom = ruleOf("\n.bottom");
  assert.match(bottom, /max-height: 100vh;\n  max-height: 100dvh;/);
  assert.match(ruleOf("\n.bottom > :not(.talk-sheet)"), /flex: none;/, "only the talk box gives way");
  assert.match(ruleOf("\n.talk-sheet"), /overflow-y: auto;/);
  const short = /@media \(max-height: 500px\) \{\n([^]*?)\n\}/.exec(style)?.[1] ?? "";
  assert.match(ruleOf("  .talk-sheet", short), /max-height: none;/);
  assert.match(ruleOf("  .bottom:has(.talk-sheet:not([hidden])) > .now-playing", short), /display: none;/);
  assert.ok(style.indexOf("@media (max-height: 500px)") > style.indexOf("\n.talk-sheet {"), "it comes after what it changes");
  const shorter = /@media \(max-height: 420px\) \{\n([^]*?)\n\}/.exec(style)?.[1] ?? "";
  assert.match(ruleOf("  .talk-foot", shorter), /position: static;/, "with that little room the buttons would cover the words");
  assert.match(ruleOf("\n.talk-sheet"), /scroll-padding: 72px 0 150px;/, "a box he types in comes up clear of the name at the top and the buttons at the bottom, which both stay");
  assert.match(ruleOf("\n#talk-taps"), /flex-wrap: wrap;/, "a third answer goes under the others, never off the side");
});

test("two boxes side by side in a form go one under the other once the text's too big for both, so a date is never cut short", () => {
  assert.match(ruleOf(".parts-pair"), /grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, max\(8\.25rem, 50% - 4px\)\), 1fr\)\);/, "never three across, and two at 320px wide, which was measured in Chrome");
  assert.match(ruleOf(".parts-pair"), /gap: 8px;/);
});

test("a long button on a gadget wraps inside its card with big text, and whatever's scrolled into view stops clear of the bar at the bottom", () => {
  assert.match(ruleOf("\n.rl-button"), /max-width: 100%;/);
  const least = (/** @type {string} */ rule, /** @type {string} */ what) => Number(new RegExp(`${what}: calc\\((\\d+)px`).exec(rule)?.[1]);
  const tab = /padding: 18px 16px calc\((\d+)px/.exec(ruleOf("\n.tab"));
  assert.ok(least(ruleOf("\nhtml"), "scroll-padding-bottom") >= Number(tab?.[1]));
  assert.ok(least(ruleOf("\nhtml:has(.now-playing:not([hidden]))"), "scroll-padding-bottom") >= least(ruleOf("\n#dashboard:has(.now-playing:not([hidden])) .tab"), "padding-bottom"));
});

const look = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");

test("a tablet or a laptop gets the whole width, and a phone either way up keeps its one column", () => {
  const block = (/** @type {string} */ query) => {
    const at = look.indexOf(`@media ${query} {\n`);
    assert.notEqual(at, -1, query);
    return look.slice(at, look.indexOf("\n}", at));
  };
  assert.match(ruleOf(":root"), /--app-wide: 30rem;/);
  for (const rule of ["\n#dashboard:not([hidden])", "\n.bottom"]) assert.match(ruleOf(rule), /max-width: var\(--app-wide\);/);
  assert.match(ruleOf("\n.tab.is-beside", look), /left: max\(0px, calc\(50vw - var\(--app-wide\) \/ 2\)\);\n  width: min\(100vw, var\(--app-wide\)\);/, "the page that slides in lines up with the one there");
  assert.match(ruleOf(":root", block("(min-width: 1000px), (min-width: 760px) and (min-height: 700px)")), /--app-wide: 50rem;/);
  const across = block("(min-width: 1000px)");
  assert.match(ruleOf(":root", across), /--app-wide: 80rem;/);
  assert.match(ruleOf("  .tab:not([hidden])", across), /grid-template-columns: minmax\(0, 1\.55fr\) minmax\(0, 1fr\);/);
  assert.match(ruleOf("  .tab > .view:not([hidden]) ~ .pic-tiles", across), /grid-column: 2;/);
  assert.match(ruleOf("  #page-home > #home-tiles", across), /grid-column: 2;/);
});

test("every part of Home has its own row on a wide screen, so nothing lands on top of anything else", () => {
  const page = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const from = page.indexOf('<div id="page-home"');
  const home = page.slice(from, page.indexOf('<div id="page-media"', from));
  const parts = [...home.matchAll(/^ {8}<\w+ ([^>]*)>/gm)].map(([, said]) => ({ id: /id="([^"]+)"/.exec(said)?.[1], names: /class="([^"]+)"/.exec(said)?.[1].split(" ") ?? [] }));
  assert.equal(parts.length, 11);
  const rows = [...look.matchAll(/#page-home > ([.#][\w-]+) \{\n(?: {4}grid-column: 2;\n)? {4}grid-row: (\d+)/g)].map(([, name, row]) => ({ name, row: Number(row) }));
  const rowOf = (/** @type {typeof parts[number]} */ part) => rows.find(({ name }) => name === `#${part.id}` || part.names.some((one) => name === `.${one}`))?.row;
  assert.deepEqual(parts.map(rowOf), [1, 2, 3, 4, 5, 6, 7, 8, 9, 5, 10]);
  assert.match(look, /#page-home:not\(\[hidden\]\) \{\n {4}row-gap: 0;\n {4}grid-template-rows: repeat\(9, auto\) 1fr;/, "a long right column leaves its spare height at the end, not between the parts on the left");
});

test("on a wide screen the house map, the day's map and Jarvis's sheet are never bigger than there's room for", () => {
  const across = look.slice(look.indexOf("@media (min-width: 1000px) {"));
  assert.match(ruleOf("  #house-map-plan", across), /max-width: calc\(\(100dvh - 330px\) \* 16 \/ 9\);/);
  assert.match(ruleOf("  .daymap-map", across), /max-height: calc\(100dvh - 330px\);/);
  assert.match(ruleOf("  .bottom > #talk-sheet", across), /max-width: 40rem;/);
});

test("an empty status line in a card takes no room and stays there for a screen reader", () => {
  assert.match(ruleOf("\n.card"), /gap: 4px;/);
  assert.match(ruleOf(".card > .small:empty"), /margin: 0 0 -4px;/);
  assert.doesNotMatch(ruleOf(".card > .small:empty"), /display|visibility/);
});

test("the wand's line sits just over Open with room for two lines, so nothing jumps", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(html, /id="wand-pointing"[^\n]*\n\s*<p id="wand-status"[^\n]*\n\s*<button id="wand-open"/);
  assert.match(ruleOf("#wand-status"), /min-height: 3em;/);
});

test("a card that repeats its page's name says it to a screen reader only", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["gadgets-heading", "privacy-heading"]) assert.match(html, new RegExp(`id="${id}" class="lib-hidden-label"`));
});

test("the parts drawer's gaps are even, the log's Show lines up, and the wake-up light's state stands apart", () => {
  assert.match(ruleOf("\n.parts-find"), /margin-bottom: 8px;/);
  assert.match(ruleOf(".parts-form > .small:not(:empty)"), /margin: 0 0 12px;/);
  assert.match(ruleOf(".parts-form > .small:empty"), /margin: 0;/);
  assert.match(ruleOf(".worklog-tools > select"), /margin: 0;/);
  assert.match(ruleOf("#wake-state:not(:empty)::before"), /content: "\\00b7 ";/);
});

test("with bigger text a countdown's name keeps its words whole, and the lessons button grows instead of cutting its own", () => {
  assert.match(ruleOf("#countdowns-list > .row"), /flex-wrap: wrap;/);
  assert.match(ruleOf("#countdowns-list .row-words"), /flex-basis: 8rem;/);
  const shape = readFileSync(new URL("./studio-shape.css", import.meta.url), "utf8");
  assert.match(ruleOf("\n.stu-card", shape), /min-height: 44px;/);
  assert.doesNotMatch(ruleOf("\n.stu-card", shape), /(?:^|\s)(?:max-)?height: /, "Lessons is a card on the front door");
});
