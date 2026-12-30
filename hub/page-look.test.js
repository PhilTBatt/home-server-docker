// @ts-check
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { colours } from "./place-map.js";

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), "utf8");
const app = read("./app-look.css");
const look = read("./page-look.css");

/**
 * @param {string} css
 * @param {string} selector
 * @returns {string}
 */
function bodyOf(css, selector) {
  const start = css.indexOf(`\n${selector} {\n`);
  assert.notEqual(start, -1, `no rule for ${selector}`);
  return css.slice(start + selector.length + 4, css.indexOf("\n}", start));
}

const namesOf = (/** @type {string} */ css) => new Map([...bodyOf(css, ":root").matchAll(/ {2}(--[a-z-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));

/**
 * @param {string} hex
 * @returns {number}
 */
function lightOf(hex) {
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map((one) => (one <= 0.03928 ? one / 12.92 : ((one + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("Settings, Switches and the page Spotify comes back to have the app's look after the shared styles, and no other page does", () => {
  const linked = readdirSync(new URL(".", import.meta.url)).filter((name) => name.endsWith(".html") && read(`./${name}`).includes("page-look.css"));
  assert.deepEqual(linked.sort(), ["settings.html", "spotify.html", "switches.html"]);
  for (const name of linked) {
    assert.deepEqual([...read(`./${name}`).matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(([, sheet]) => sheet), ["style.css", "page-look.css"], name);
    if (name !== "spotify.html") assert.match(read(`./${name}`), /<header class="page-top"><a class="page-back" href="\/#settings" aria-label="Back to the hub"><svg [^>]*aria-hidden="true">.*<\/svg><\/a><h1>/, name);
  }
});

test("its colours, fonts, background and heading are the app's own, with the Settings place's colour", () => {
  const theirs = namesOf(app);
  const ours = namesOf(look);
  theirs.delete("--row-high");
  theirs.set("--tone", colours.settings.toLowerCase());
  assert.deepEqual([...ours], [...theirs]);
  const faces = (/** @type {string} */ css) => css.match(/@font-face \{[^}]*\}/g);
  assert.deepEqual(faces(look), faces(app));
  for (const rule of ["body", ".page-top h1", ".page-back"]) assert.equal(bodyOf(look, rule), bodyOf(app, rule), rule);
});

test("nothing in it can show what's hidden or make a button too small to tap", () => {
  assert.doesNotMatch(look, /\n {2}(?:display|visibility|height|max-height|min-height|width|min-width|max-width): (?!2px;)/);
});

test("its words read at 4.5:1 on every ground they're on, a filled button's too, and none are faded", () => {
  const all = namesOf(look);
  const hex = (/** @type {string} */ name) => all.get(name) ?? "";
  const ratio = (/** @type {string} */ one, /** @type {string} */ two) => {
    const [high, low] = [lightOf(one), lightOf(two)].sort((a, b) => b - a);
    return (high + 0.05) / (low + 0.05);
  };
  const waiting = /background: color-mix\(in srgb, var\(--tone\) (\d+)%, transparent\);/.exec(bodyOf(look, ".switches-row.is-waiting"));
  assert.ok(waiting && Number(waiting[1]) <= 14);
  const marked = "#2b2b2f";
  for (const ground of [hex("--ground"), hex("--raised"), "#10131e", marked]) for (const word of ["--text", "--muted", "--tone"]) assert.ok(ratio(hex(word), ground) >= 4.5, `${word} on ${ground}`);
  assert.ok(ratio(hex("--on-tone"), hex("--tone")) >= 4.5);
  assert.deepEqual([...new Set([...look.matchAll(/opacity: ([^;]+);/g)].map(([, value]) => value))], ["1"]);
});
