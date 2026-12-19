// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pages, tabIds } from "./sections.js";

const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const least = 44;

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
  const side = /^0 (\d+)px /.exec(valueOf(ruleOf(".tabs"), "padding"));
  assert.ok(side, "the bar's side padding");
  return screen - 2 * Number(side[1]);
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

test("the Tags card's Write a tag summary is at least 44px tall", () => {
  for (const name of ["nfc-more"]) {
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

test("the bar is Home, Media, the talk button, Wall and More, in one row, and only the talk button comes and goes", () => {
  const nav = /<nav class="tabs"[^>]*>([^]*?)<\/nav>/.exec(html)?.[1] ?? "";
  const buttons = [...nav.matchAll(/<button id="([a-z-]+)"((?: [a-z-]+(?:="[^"]*")?)*)>[^]*?<\/button>/g)].map((one) => ({ id: one[1], rest: one[2], words: one[0].replace(/<[^>]*>/g, "") }));
  assert.deepEqual(buttons.map((one) => one.id), ["tab-button-home", "tab-button-media", "talk", "tab-button-wall", "tab-button-more"]);
  assert.deepEqual(buttons.map((one) => one.words), ["Home", "Media", "", "Wall", "More"]);
  assert.deepEqual(buttons.filter((one) => / hidden$/.test(one.rest)).map((one) => one.id), ["talk"]);
  assert.deepEqual(buttons.filter((one) => one.id !== "talk").map((one) => /data-tab="([a-z]+)"/.exec(one.rest)?.[1]), tabIds);
});

test("every tab button is at least 44px each way at 360px wide, with the talk button and without it", () => {
  const inside = barInside(360);
  assert.equal(valueOf(ruleOf(".tabs"), "grid-template-columns"), "repeat(4, minmax(0, 1fr))");
  const withTalk = /^repeat\(2, minmax\(0, 1fr\)\) (\d+)px repeat\(2, minmax\(0, 1fr\)\)$/.exec(valueOf(ruleOf(".tabs:has(.talk:not([hidden]))"), "grid-template-columns"));
  assert.ok(withTalk);
  assert.ok(Number(withTalk[1]) >= pxOf(ruleOf(".tabs .talk"), "width"));
  assert.ok(inside / 4 >= least);
  assert.ok((inside - Number(withTalk[1])) / 4 >= least);
  assert.ok(pxOf(ruleOf(".tabs button"), "height") >= least);
  assert.ok(pxOf(ruleOf(".tabs .talk"), "height") >= least);
});

test("a page ends above the bar, and above what's playing while that shows", () => {
  const bar = /^calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf(".tabs"), "height"));
  assert.ok(bar);
  const usual = /^\d+px \d+px calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf(".tab"), "padding"));
  const playing = /^calc\((\d+)px \+ env\(safe-area-inset-bottom, 0px\)\)$/.exec(valueOf(ruleOf("#dashboard:has(.now-playing:not([hidden])) .tab"), "padding-bottom"));
  assert.ok(usual && playing);
  assert.ok(Number(usual[1]) >= Number(bar[1]) + 20, "the talk button stands 20px above the bar");
  assert.ok(Number(playing[1]) >= Number(usual[1]) + 62);
});

test("a section's back button and its tile are at least 44px each way", () => {
  const back = ruleOf(".page-back");
  assert.ok(pxOf(back, "width") >= least && pxOf(back, "height") >= least);
  assert.ok(pxOf(ruleOf(".section-tile"), "min-height") >= least);
});

test("the shared parts are big enough to tap: a view's segment even with four at 360px wide, a dropdown and its options, See all, a folded section, a sheet's close button and the main button", () => {
  const box = ruleOf(".segments");
  const inside = 360 - 2 * 16 - 2 * pxOf(box, "padding") - 2 - 3 * pxOf(box, "gap");
  assert.ok(Math.max(...pages.map((page) => page.views.length)) <= 4, "with five or more the page needs rows instead");
  assert.ok(inside / 4 >= least);
  assert.ok(pxOf(ruleOf(".segment"), "height") >= least);
  for (const name of [".pick", ".option", ".see-all", ".fold > summary", ".primary"]) assert.ok(pxOf(ruleOf(name), "min-height") >= least, name);
  assert.equal(valueOf(ruleOf(".sheet-close"), "flex"), "0 0 44px");
  for (const tag of html.match(/<button class="sheet-close[^>]*>/g) ?? []) assert.match(tag, /class="sheet-close round" type="button" aria-label="Close"/);
  assert.equal(html.match(/<dialog [^>]*class="sheet"/g)?.length, html.match(/class="sheet-close /g)?.length);
});

test("every dropdown on a form is at least 44px tall, whatever its padding and font make it, like the routine's Starts itself", () => {
  assert.ok(pxOf(ruleOf("select"), "min-height") >= least);
  for (const tag of html.match(/<select [^>]*>/g) ?? []) assert.doesNotMatch(tag, /class=/, `${tag} keeps the shared rule`);
  assert.match(html, /<select id="routines-days">/);
});

test("no text on the phone's pages is under 12px, and your things' small buttons are at least 44px tall", () => {
  for (const name of ["style.css", "board-card.css"]) {
    const css = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const sizes = [...css.matchAll(/font(?:-size)?:[^;]*?([\d.]+)(px|rem)\b/g)].map((one) => Number(one[1]) * (one[2] === "rem" ? 16 : 1));
    assert.ok(sizes.every((size) => size >= 12), `${name}: ${Math.min(...sizes)}px`);
  }
  for (const name of [".projects-wall", ".deckbuilder-edit-button", ".nb-send,\n.nb-remove"]) assert.ok(pxOf(ruleOf(name), "min-height") >= least, name);
});

test("nothing on the page moves for someone who's asked their phone for less motion", () => {
  const moving = /(?:^|[;{\s])(?:animation|transition)(?:-[a-z]+)?\s*:/;
  for (const name of ["style.css", "board-card.css"]) {
    const css = readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
    const still = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{\n[^]*?\n\}\n/g, "");
    assert.doesNotMatch(still, moving, name);
  }
  assert.match(style, moving);
});
