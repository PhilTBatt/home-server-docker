// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const least = 44;
const twoRows = ".tabs:has(:is(.projects-tab-button, .nb-tab-button):not([hidden]) ~ :is(.nb-tab-button, #tab-button-deck):not([hidden]))";

/**
 * @param {string} selector
 * @returns {string}
 */
function ruleOf(selector) {
  const start = style.indexOf(`\n${selector} {\n`);
  assert.notEqual(start, -1, `no rule for ${selector}`);
  assert.equal(style.indexOf(`\n${selector} {\n`, start + 1), -1, `two rules for ${selector}`);
  const from = start + selector.length + 4;
  return style.slice(from, style.indexOf("\n}", from));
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
  const side = /^\d+px (\d+)px /.exec(valueOf(ruleOf(".bottom"), "padding"));
  assert.ok(side, "the bottom bar's side padding");
  assert.equal(valueOf(ruleOf(".tabs"), "border"), "1px solid var(--line)");
  return screen - 2 * Number(side[1]) - 2;
}

/**
 * @param {string} value
 * @param {number} inside
 * @returns {number}
 */
function clamped(value, inside) {
  const found = /^clamp\((-?\d+)px, calc\((\(?)100% - (\d+)px\)?(?: \/ (\d+))?\), (-?\d+)px\)$/.exec(value);
  assert.ok(found, `not a clamp this test can work out: ${value}`);
  const middle = (inside - Number(found[3])) / Number(found[4] ?? 1);
  return Math.min(Math.max(Number(found[1]), middle), Number(found[5]));
}

test("the lab notebook's filter chips and its kind and brain choices are at least 44px tall, and a chip at least 44px wide", () => {
  const chip = ruleOf(".nb-chip");
  assert.ok(pxOf(chip, "min-height") >= least);
  assert.ok(pxOf(chip, "min-width") >= least);
  assert.ok(pxOf(ruleOf(".nb-kind-choice,\n.nb-check"), "min-height") >= least);
  assert.equal(html.match(/<label class="nb-kind-choice"><input type="radio" name="notebook-kind"/g)?.length, 4);
  assert.match(html, /<label id="notebook-brain-row" class="nb-check" hidden>/);
  assert.match(readFileSync(new URL("./notebook-tab.js", import.meta.url), "utf8"), /make\("button", "nb-chip", words\)/);
});

test("the football table's, the games list's and the Tags card's Write a tag summaries are at least 44px tall", () => {
  for (const name of ["football-more", "party-more", "nfc-more"]) {
    const rule = ruleOf(`.${name} summary`);
    assert.ok(pxOf(rule, "min-height") >= least, name);
    assert.match(valueOf(rule, "padding"), /^\d+px 0$/, name);
    assert.match(html, new RegExp(`<details class="${name}">\\n\\s*<summary>`), name);
  }
  assert.equal(html.match(/<summary>Write a tag<\/summary>/g)?.length, 1);
  assert.match(html, /<details class="nfc-more">\n\s*<summary>Write a tag<\/summary>/);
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

test("the tabs that come and go are Projects, Lab and Deck in that order, which is what the two-row rule counts", () => {
  const nav = /<nav class="tabs"[^>]*>([^]*?)<\/nav>/.exec(html)?.[1] ?? "";
  const buttons = [...nav.matchAll(/<button id="([a-z-]+)"((?: [a-z-]+(?:="[^"]*")?)*)>/g)].map((one) => ({ id: one[1], rest: one[2] }));
  assert.deepEqual(buttons.map((one) => one.id), ["tab-button-home", "tab-button-media", "tab-button-projects", "tab-button-notebook", "talk", "tab-button-deals", "tab-button-server", "tab-button-wand", "tab-button-deck"]);
  assert.deepEqual(buttons.filter((one) => / hidden$/.test(one.rest)).map((one) => one.id), ["tab-button-projects", "tab-button-notebook", "talk", "tab-button-deck"]);
  assert.match(nav, /<button id="tab-button-projects" class="projects-tab-button" /);
  assert.match(nav, /<button id="tab-button-notebook" class="nb-tab-button" /);
  assert.match(nav, /<button id="talk" class="talk" /);
});

test("with seven or eight tabs the bar has two rows of four, the microphone between them, and every tab is at least 44px each way at 360px wide", () => {
  const bar = ruleOf(twoRows);
  assert.equal(valueOf(bar, "display"), "grid");
  assert.equal(valueOf(bar, "grid-template-columns"), "repeat(4, minmax(0, 1fr))");
  assert.equal(valueOf(bar, "height"), "auto");
  const row = pxOf(bar, "grid-auto-rows");
  assert.ok(row >= least);
  assert.equal(pxOf(ruleOf(`${twoRows} > button[data-tab]`), "height"), row);
  const withTalk = /^repeat\(2, minmax\(0, 1fr\)\) (\d+)px repeat\(2, minmax\(0, 1fr\)\)$/.exec(valueOf(ruleOf(`${twoRows}:has(.talk:not([hidden]))`), "grid-template-columns"));
  assert.ok(withTalk);
  const talk = ruleOf(`${twoRows} > .talk`);
  assert.equal(valueOf(talk, "grid-column"), "3");
  assert.equal(valueOf(talk, "grid-row"), "1 / span 2");
  assert.equal(valueOf(talk, "align-self"), "center");
  assert.equal(valueOf(talk, "margin"), "0");
  assert.ok(Number(withTalk[1]) >= pxOf(ruleOf(".tabs .talk"), "width"));
  const inside = barInside(360);
  assert.equal(inside, 326);
  assert.ok(inside / 4 >= least);
  assert.ok((inside - Number(withTalk[1])) / 4 >= least);
});

test("under the two-row bar each tab's page ends as far above the bar as it does under the one-row bar", () => {
  const oneRow = pxOf(ruleOf(".tabs"), "height");
  const taller = 2 * pxOf(ruleOf(twoRows), "grid-auto-rows") + 2 - oneRow;
  assert.ok(taller > 0);
  const usual = /^\d+px \d+px (\d+)px$/.exec(valueOf(ruleOf(".tab"), "padding"));
  assert.ok(usual);
  const page = ruleOf("#dashboard:has(:is(.projects-tab-button, .nb-tab-button):not([hidden]) ~ :is(.nb-tab-button, #tab-button-deck):not([hidden])) .tab");
  assert.equal(pxOf(page, "padding-bottom"), Number(usual[1]) + taller);
});

test("six tabs and the microphone are 44px wide each at 360px, and as they were at 390px", () => {
  const narrow = barInside(360);
  const wide = barInside(390);
  /** @type {[string, RegExp, number][]} */
  const grids = [
    [".tabs:has(#tab-button-deck:not([hidden])):has(.talk:not([hidden]))", /^repeat\(2, minmax\(0, 1fr\)\) (clamp\(.*\)) repeat\(4, minmax\(0, 1fr\)\)$/, 72],
    [".tabs:has(.projects-tab-button:not([hidden])):has(.talk:not([hidden]))", /^repeat\(3, minmax\(0, 1fr\)\) (clamp\(.*\)) repeat\(3, minmax\(0, 1fr\)\)$/, 68],
  ];
  for (const [selector, shape, before] of grids) {
    const middle = shape.exec(valueOf(ruleOf(selector), "grid-template-columns"))?.[1] ?? "";
    assert.ok((narrow - clamped(middle, narrow)) / 6 >= least, selector);
    assert.equal(clamped(middle, wide), before, selector);
  }
  const talk = ruleOf(".tabs:has(.nb-tab-button:not([hidden])) > .talk");
  const basis = /^0 0 (\d+)px$/.exec(valueOf(talk, "flex"));
  assert.ok(basis);
  assert.equal(valueOf(talk, "margin-left"), valueOf(talk, "margin-right"));
  assert.ok((narrow - Number(basis[1]) - 2 * clamped(valueOf(talk, "margin-left"), narrow)) / 6 >= least);
  assert.equal(clamped(valueOf(talk, "margin-left"), wide), 0);
});
