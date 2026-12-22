// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailEvery, detailPages } from "./wall-cards.js";
import { guestWords, isLapsePage, lapseEveryMs, lapseWallView, noneSub, noneWords } from "./wall-lapse.js";

const page = { kind: "timelapse", guest: false, id: "0123456789ab", frames: [1, 2, 3, 5, 8], fps: 10, name: "hallway-hook", word: "Finished", endedClock: "14:35" };
const none = { kind: "timelapse", guest: false, id: null, frames: [], fps: 10, name: null, word: "", endedClock: null };

test("the wall takes only a timelapse page of the hub's own shape", () => {
  assert.equal(isLapsePage(page), true);
  assert.equal(isLapsePage(none), true);
  assert.equal(isLapsePage({ ...none, guest: true }), true);
  assert.equal(isLapsePage({ ...page, name: "<b>benchy</b>" }), true, "angle brackets are only ever drawn as text");
  for (const odd of [null, [], { ...page, kind: "printer" }, { ...page, extra: 1 }, { ...page, id: "../x" }, { ...page, frames: [1] }, { ...page, frames: [3, 2] }, { ...page, fps: 60 }, { ...page, name: "a\u202eb" }, { ...page, name: "n".repeat(81) }, { ...page, word: "Melted" }, { ...page, endedClock: "2pm" }, { ...page, guest: true }, { ...none, frames: [1, 2] }, { ...none, name: "x" }]) assert.equal(isLapsePage(odd), false, JSON.stringify(odd)?.slice(0, 90));
});

test("it shows the print's name, how it ended and when, and says so plainly when there's none or guests are here", () => {
  assert.deepEqual(lapseWallView(/** @type {any} */ (page)), { title: "hallway-hook", sub: "Finished 14:35 · 5 pictures", play: { id: page.id, frames: page.frames, fps: 10 } });
  assert.deepEqual(lapseWallView(/** @type {any} */ ({ ...page, name: null, endedClock: null })).title, "The last print");
  assert.deepEqual(lapseWallView(/** @type {any} */ (none)), { title: noneWords, sub: noneSub, play: null });
  assert.deepEqual(lapseWallView(/** @type {any} */ ({ ...none, guest: true })), { title: "Timelapse", sub: guestWords, play: null });
});

test("the wall draws it from its own details as a looped flipbook of single pictures, with no controls, its own lps- names and a slower pace in low power", () => {
  assert.ok(detailPages.includes("timelapse"));
  assert.equal(detailEvery("timelapse", page), lapseEveryMs);
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-lapse.css", import.meta.url), "utf8");
  const show = wall.slice(wall.indexOf("const wallLapse = "), wall.indexOf("function printerFault("));
  assert.match(show, /const got = open\?\.page\.id === "timelapse" \? detailsShown\(detail, "timelapse", Date\.now\(\)\) : null;/);
  assert.match(show, /if \(open === null \|\| !isLapsePage\(got\)\) \{/);
  assert.match(show, /everyMs: \(\) => flipEveryMs\(play\.fps, document\.body\.classList\.contains\("low-power"\)\)/);
  assert.match(show, /loop: true/);
  assert.doesNotMatch(show, /innerHTML|href|<a|button|addEventListener|blob:|data:|createObjectURL/);
  assert.equal(show.match(/fetch\(/g)?.length, 1);
  assert.match(show, /fetch\("\/api\/printer\/lapse", \{ cache: "no-store" \}\)/);
  assert.match(show, /isLapse\(lapse\) && lapse\.id === last/);
  assert.match(wall, /\nfullPages\.push\("lps-shown"\);\n/);
  assert.match(wall, /\|\| printerShown \|\| lapseShown \|\|/);
  assert.match(wall, /followPrinterLapse\(open !== null && isPrinterPage\(got\) && cameraPlan\(got, Date\.now\(\)\)\.kind === "last" \? \(got\.camera\?\.last \?\? null\) : null\);/, "the printer page plays it only once the print has ended");
  const section = /<section id="timelapse" class="lps-page" aria-label="The last print's timelapse" hidden>[\s\S]*?\n      <\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  assert.doesNotMatch(section, /<button|<a |<input|<form|<video/);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^lps-/, one);
  for (const id of ["lps-by", "lps-picture", "lps-name", "lps-sub", "lps-left"]) assert.ok(section.includes(`id="${id}"`) && show.includes(`byId("${id}")`), id);
  assert.match(html, /<link rel="stylesheet" href="wall-low-power.css">[\s\S]*<link rel="stylesheet" href="wall-lapse\.css">/);
  assert.doesNotMatch(css, /!important|infinite|(^|[\s;{])(filter|backdrop-filter|box-shadow|text-shadow|will-change)\s*:/m);
  for (const rule of css.match(/^[^\s@}][^{]*\{/gm) ?? []) for (const name of rule.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.match(name, /^\.(lps-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$)/, `${rule} uses ${name}`);
  assert.match(css, /\.lps-page\[hidden\] \{\n  display: none;\n\}/);
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
});
