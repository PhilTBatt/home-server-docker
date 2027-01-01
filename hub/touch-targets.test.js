// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pages, tabIds } from "./sections.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const look = readFileSync(new URL("./app-look.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const least = 44;

/**
 * @param {string} selector
 * @param {string} [sheet]
 * @returns {string}
 */
function ruleOf(selector, sheet = style) {
  const start = sheet.indexOf(`\n${selector} {\n`);
  assert.notEqual(start, -1, `no rule for ${selector}`);
  assert.equal(sheet.indexOf(`\n${selector} {\n`, start + 1), -1, `two rules for ${selector}`);
  const from = start + selector.length + 4;
  return sheet.slice(from, sheet.indexOf("\n}", from));
}

/**
 * @param {string} rule
 * @param {string} name
 * @returns {string}
 */
function valueOf(rule, name) {
  const found = new RegExp(`(?:^|\\n)  ${name}: ([^;]+);`).exec(rule);
  assert.ok(found, `no ${name} in:\n${rule}`);
  return found[1];
}

/**
 * @param {string} rule
 * @param {string} name
 * @returns {number}
 */
function pxOf(rule, name) {
  const value = valueOf(rule, name);
  assert.match(value, /^-?\d+(\.\d+)?px$/, `${name} is ${value}`);
  return Number.parseFloat(value);
}

/**
 * @param {number} screen
 * @returns {number}
 */
function barInside(screen) {
  const side = /^\d+px (\d+)px /.exec(valueOf(ruleOf(".tabs", look), "padding"));
  assert.ok(side, "the bar's side padding");
  return screen - 2 * Number(side[1]);
}

test("the log's filter chips and Log something's kind and brain choices are at least 44px tall, and a chip at least 44px wide", () => {
  const chip = ruleOf(".nb-chip");
  assert.ok(pxOf(chip, "min-height") >= least);
  assert.ok(pxOf(chip, "min-width") >= least);
  assert.ok(pxOf(ruleOf(".nb-kind-choice,\n.nb-check"), "min-height") >= least);
  assert.equal(html.match(/<label class="nb-kind-choice"><input type="radio" name="notebook-kind"/g)?.length, 4);
  assert.match(html, /<label id="notebook-brain-row" class="nb-check" hidden>/);
  assert.match(readFileSync(new URL("./worklog-card.js", import.meta.url), "utf8"), /made\("button", "nb-chip", /);
});

test("the Open the room in 3D link's box is at least 44px tall and takes no more room on the page than its words did", () => {
  assert.match(html, /<section id="room-twin-card"[^>]*>(?:\n(?!\s*<\/section>).*)*\n\s*<p><a href="room\.html">Open the room in 3D<\/a><\/p>\n\s*<\/section>/);
  const rule = ruleOf("#room-twin-card a");
  assert.equal(valueOf(rule, "display"), "inline-block");
  const padding = /^(\d+)px 0$/.exec(valueOf(rule, "padding"));
  assert.ok(padding);
  assert.ok(2 * Number(padding[1]) + 20 >= least);
  assert.equal(valueOf(rule, "margin"), `-${padding[1]}px 0`);
});

test("the bar is Home, Inbox, the talk button and Menu, in one row, and only the talk button comes and goes", () => {
  const nav = /<nav class="tabs"[^>]*>([^]*?)<\/nav>/.exec(html)?.[1] ?? "";
  const buttons = [...nav.matchAll(/<button id="([a-z-]+)"((?: [a-z-]+(?:="[^"]*")?)*)>([^]*?)<\/button>/g)].map((one) => ({ id: one[1], rest: one[2], words: one[3].replace(/<[^>]*>/g, "") }));
  assert.deepEqual(buttons.map((one) => [one.id, one.words]), [["bar-home", "Home"], ["bar-inbox", "Inbox"], ["talk", "Jarvis"], ["bar-menu", "Menu"]]);
  assert.deepEqual(buttons.filter((one) => / hidden$/.test(one.rest)).map((one) => one.id), ["talk"]);
});

test("the row along the top has the nine places in the map's order, each at least 44px tall", () => {
  const nav = /<nav id="places"[^>]*>([^]*?)<\/nav>/.exec(html)?.[1] ?? "";
  assert.deepEqual([...nav.matchAll(/data-tab="([a-z]+)"[^>]*>([^<]+)</g)].map((one) => [one[1], one[2]]), tabIds.map((id) => [id, pages.find((page) => page.id === id)?.name]));
  assert.ok(pxOf(ruleOf(".place", look), "height") >= least);
});

test("every button on the bar is at least 44px each way at 320px wide, with the talk button and without it", () => {
  const inside = barInside(320);
  assert.equal(valueOf(ruleOf(".tabs", look), "grid-template-columns"), "repeat(3, minmax(0, 1fr))");
  assert.equal(valueOf(ruleOf(".tabs:has(.talk:not([hidden]))", look), "grid-template-columns"), "repeat(4, minmax(0, 1fr))");
  assert.ok(inside / 4 >= least);
  assert.ok(pxOf(ruleOf(".tabs button", look), "height") >= least);
  assert.ok(pxOf(ruleOf(".tabs .talk", look), "height") >= least);
});

test("everything new to press on the phone is at least 44px each way", () => {
  for (const name of [".menu-more", ".now-play"]) assert.ok(pxOf(ruleOf(name, look), "width") >= least && pxOf(ruleOf(name, look), "height") >= least, name);
  for (const name of [".menu-back", ".menu-chip", ".for-you", ".need-act", ".talk-hold", ".home-chip"]) assert.ok(pxOf(ruleOf(name, look), "min-height") >= least, name);
  assert.ok(pxOf(ruleOf(".top-train", look), "width") >= least && pxOf(ruleOf(".top-train", look), "height") >= least);
});

test("a page ends above the bar, and above what's playing while that shows", () => {
  const bar = /^calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf(".tabs", look), "height"));
  assert.ok(bar);
  const usual = /^\d+px \d+px calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf(".tab", look), "padding"));
  const playing = /^calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf("#dashboard:has(.now-playing:not([hidden])) .tab"), "padding-bottom"));
  assert.ok(usual && playing);
  assert.ok(Number(usual[1]) >= Number(bar[1]) + 20, "with a gap under the last thing");
  assert.ok(Number(playing[1]) >= Number(usual[1]) + 62);
  const end = (/** @type {string} */ rule) => Number(/^calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf(rule, look), "padding-bottom"))?.[1]);
  assert.ok(end("\n#page-home") >= Number(bar[1]) + 6, "Home ends closer to the bar, still clear of it");
  assert.ok(end("\n#dashboard:has(.now-playing:not([hidden])):not(:has(.robot-sign:not([hidden]))) #page-home") >= end("\n#page-home") + 70);
});

test("a section's back button and its tile are at least 44px each way", () => {
  const back = ruleOf(".page-back");
  assert.ok(pxOf(back, "width") >= least && pxOf(back, "height") >= least);
  assert.ok(pxOf(ruleOf(".section-tile"), "min-height") >= least);
});

test("the shared parts are big enough to tap: a view's segment even with five at 320px wide, a dropdown and its options, See all, a folded section, a sheet's close button and the main button", () => {
  const box = ruleOf(".segments");
  const inside = 320 - 2 * 16 - 2 * pxOf(box, "padding") - 2 - 4 * pxOf(box, "gap");
  assert.ok(Math.max(...pages.map((page) => page.views.length)) <= 5, "with six or more the page needs rows instead");
  assert.ok(inside / 5 >= least);
  assert.match(box, /flex-wrap: wrap;/, "bigger text goes onto a second line, never over the name beside it");
  const letters = pages.filter((page) => page.views.length === 5).map((page) => page.views.map((view) => view.name).join("").length);
  assert.ok(letters.every((count) => count <= 26), "five names any longer than the Workshop's don't fit at 320px wide, which was measured in Chrome");
  assert.ok(pxOf(ruleOf(".segment"), "height") >= least);
  for (const name of [".pick", ".option", ".see-all", ".fold > summary", ".primary"]) assert.ok(pxOf(ruleOf(name), "min-height") >= least, name);
  assert.equal(valueOf(ruleOf(".sheet-close"), "flex"), "0 0 44px");
  for (const tag of html.match(/<button class="sheet-close[^>]*>/g) ?? []) assert.match(tag, /class="sheet-close round" type="button" aria-label="Close"/);
  assert.equal(html.match(/<dialog [^>]*class="sheet[" ]/g)?.length, html.match(/class="sheet-close /g)?.length);
});

test("a tick box beside Tomorrow is 20px and level with its word, and a search box is no taller than its button", () => {
  for (const name of [".txc-check", ".jny-check", ".lpl-check"]) {
    assert.equal(valueOf(ruleOf(name), "align-items"), "center");
    assert.ok(pxOf(ruleOf(name), "min-height") >= least, name);
    const box = ruleOf(`${name} input`);
    assert.deepEqual([valueOf(box, "flex"), valueOf(box, "width"), valueOf(box, "height"), valueOf(box, "margin")], ["none", "20px", "20px", "0"], name);
  }
  assert.equal(valueOf(ruleOf(".lib-search input"), "margin"), "0");
});

test("Worth's price history folds like every other fold, with an arrow", () => {
  assert.match(html, /<details class="fold">\s*<summary>Normal price history<\/summary>/);
  assert.match(style, /\n\.fold > summary::after \{\n  content: "";/);
});

test("every dropdown on a form is at least 44px tall, whatever its padding and font make it, like the routine's Starts itself", () => {
  assert.ok(pxOf(ruleOf("select"), "min-height") >= least);
  for (const tag of html.match(/<select [^>]*>/g) ?? []) assert.doesNotMatch(tag, /class=/, `${tag} keeps the shared rule`);
  assert.match(html, /<select id="routines-days">/);
});

test("no text on the phone's pages is under 12px, and your things' small buttons are at least 44px tall", () => {
  for (const name of ["style.css", "board-card.css", "app-look.css", "gadgets-page.css", "page-look.css", "workshop-page.css", "studio-shape.css"]) {
    const css = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?([\d.]+)(px|rem)\b/g)].map((one) => Number(one[1]) * (one[2] === "rem" ? 16 : 1));
    assert.ok(sizes.every((size) => size >= 12), `${name}: ${Math.min(...sizes)}px`);
  }
  for (const name of [".projects-wall", ".deckbuilder-edit-button"]) assert.ok(pxOf(ruleOf(name), "min-height") >= least, name);
});

/**
 * @param {string} name
 * @returns {number[]}
 */
function colourOf(name) {
  const hex = new RegExp(`--${name}: #([0-9a-f]{6});`).exec(style)?.[1];
  assert.ok(hex, name);
  return [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
}

/**
 * @param {number[]} top
 * @param {number} alpha
 * @param {number[]} under
 * @returns {number[]}
 */
const over = (top, alpha, under) => top.map((value, at) => value * alpha + under[at] * (1 - alpha));

/**
 * @param {number[]} one
 * @param {number[]} two
 * @returns {number}
 */
function contrast(one, two) {
  const light = (/** @type {number[]} */ rgb) => {
    const [r, g, b] = rgb.map((value) => (value / 255 <= 0.03928 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [high, low] = [light(one), light(two)].sort((a, b) => b - a);
  return (high + 0.05) / (low + 0.05);
}

test("an event that's already been today is dimmer than the rest but its time, place and calendar still read at 4.5:1", () => {
  const dim = Number(valueOf(ruleOf(".calendar-past"), "opacity"));
  const panel = colourOf("panel");
  const tint = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(valueOf(ruleOf(".plain-pill"), "background"));
  assert.ok(tint);
  assert.equal(valueOf(ruleOf(".plain-pill"), "color"), "var(--accent)");
  const pill = over(tint.slice(1, 4).map(Number), Number(tint[4]), panel);
  assert.ok(dim < 1);
  assert.ok(contrast(over(colourOf("muted"), dim, panel), panel) >= 4.5, "until and where");
  assert.ok(contrast(over(colourOf("accent"), dim, panel), over(pill, dim, panel)) >= 4.5, "the calendar's name");
  assert.ok(contrast(over(colourOf("text"), dim, panel), panel) >= 4.5, "the time and the title");
  assert.match(readFileSync(new URL("./app.js", import.meta.url), "utf8"), /event\.past \? "row calendar-past" : "row"/);
});

/**
 * @param {string} rule
 * @returns {{ rgb: number[], alpha: number }}
 */
function tintOf(rule) {
  const found = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(valueOf(ruleOf(rule), "background"));
  assert.ok(found, rule);
  return { rgb: found.slice(1, 4).map(Number), alpha: Number(found[4]) };
}

test("whatever else is shown dimmer because it's over, gone, delivered or off still reads at 4.5:1, and its big numbers at 3:1", () => {
  const panel = colourOf("panel");
  const today = tintOf(".deliveries-today");
  const raised = colourOf("raised");
  assert.equal(valueOf(ruleOf(".jny-option"), "background"), "var(--raised)");
  const dimmed = [
    { rule: ".deliveries-done", under: [panel, over(today.rgb, today.alpha, panel)], words: ["text", "muted"], big: [] },
    { rule: ".wrapped-tile.wrapped-off", under: [panel], words: ["muted"], big: ["accent", "blue", "mint"] },
    { rule: ".txc-past", under: [panel], words: ["text", "muted", "warm"], big: [] },
    { rule: ".jny-gone", under: [raised], words: ["text", "muted", "yellow", "mint", "warm"], big: [] },
  ];
  for (const { rule, under, words, big } of dimmed) {
    const dim = Number(valueOf(ruleOf(rule), "opacity"));
    assert.ok(dim < 1, rule);
    for (const ground of under) {
      for (const [names, need] of /** @type {[string[], number][]} */ ([[words, 4.5], [big, 3]])) {
        for (const name of names) assert.ok(contrast(over(colourOf(name), dim, panel), over(ground, dim, panel)) >= need, `${rule}: ${name} at ${dim}`);
      }
    }
  }
  assert.match(valueOf(ruleOf(".wrapped-value"), "font-size"), /^1\.6rem$/);
  assert.match(style, /\n\.jny-sub,\n\.jny-tags \{\n  margin: 2px 0;\n  font-size: 0\.85rem;\n  color: var\(--muted\);\n\}\n\n\.jny-tags \{\n  color: var\(--yellow\);\n\}/);
  for (const [rule, colour] of [[".jny-train", "muted"], [".jny-ok", "mint"], [".jny-tight", "yellow"], [".jny-short", "warm"], [".txc-platform", "muted"], [".txc-cancelled .txc-name,\n.txc-cancelled .txc-booked", "warm"], [".wrapped-unit", "muted"]]) assert.equal(valueOf(ruleOf(rule), "color"), `var(--${colour})`, rule);
});

test("nothing on the page moves for someone who's asked their phone for less motion", () => {
  const moving = /(?:^|[;{\s])(?:animation|transition)(?:-[a-z]+)?\s*:/;
  for (const name of ["style.css", "board-card.css", "app-look.css", "gadgets-page.css", "page-look.css", "workshop-page.css", "studio-shape.css"]) {
    const css = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const still = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[^]*?\n\}\n/g, "");
    assert.doesNotMatch(still, moving, name);
  }
  assert.match(style, moving);
});
