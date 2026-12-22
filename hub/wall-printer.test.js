// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { detailEvery, detailPages } from "./wall-cards.js";
import { cameraEveryMs, cameraPlan, guestWords, hidden, isPrinterPage, leftWords, notConnectedWord, platePictureAddress, printerBusy, printerEveryMs, printerIdleEveryMs, printerWallView, waitingWord, wallFaultsMost } from "./wall-printer.js";

const page = { kind: "printer", guest: false, live: true, why: null, tone: "ok", word: "Printing", stage: null, percent: 42, layer: 63, layers: 150, doneClock: "14:35", minutesLeft: 95, name: "hallway-hook", temps: [], errors: [], plate: null, camera: null, endedClock: null };
const fault = { text: "The print stopped because the nozzle is clogged.", code: "0300-4006" };
const blank = { kind: "printer", guest: false, live: false, why: "Waiting for PRINTER_HOST in api/.env", tone: "quiet", word: "", stage: null, percent: null, layer: null, layers: null, doneClock: null, minutesLeft: null, name: null, temps: [], errors: [], plate: null, camera: null, endedClock: null };

test("the wall takes only a printer page of the hub's own shape, and nothing with hidden characters", () => {
  assert.equal(isPrinterPage(page), true);
  assert.equal(isPrinterPage(blank), true);
  assert.equal(isPrinterPage({ ...blank, why: null, guest: true }), true);
  assert.equal(isPrinterPage({ ...page, tone: "red", word: "Failed", doneClock: null, minutesLeft: null, errors: [fault, { text: "The nozzle looks clogged.", code: "0300-1A00-0002-0002" }], temps: [{ what: "Nozzle", now: 118, target: 220 }, { what: "Bed", now: 59, target: 60 }], plate: "0123abcd" }), true);
  for (const odd of [null, [], { ...page, kind: "shared" }, { ...page, extra: 1 }, { ...page, tone: "green" }, { ...page, percent: 101 }, { ...page, percent: 41.5 }, { ...page, layer: -1 }, { ...page, doneClock: "2pm" }, { ...page, name: "a\u202eb" }, { ...page, name: "" }, { ...page, name: "n".repeat(81) }, { ...page, word: "w".repeat(21) }, { ...page, live: "yes" }, { ...page, plate: "../x" }, { ...page, temps: [{ what: "Chamber", now: 1, target: 2 }] }, { ...page, temps: [{ what: "Bed", now: 1 }] }, { ...page, errors: [{ ...fault, link: "https://example.com" }] }, { ...page, errors: [{ text: "x", code: "nope" }] }, { ...page, errors: Array.from({ length: wallFaultsMost + 1 }, () => fault) }, { ...page, guest: true }]) assert.equal(isPrinterPage(odd), false, JSON.stringify(odd)?.slice(0, 90));
  assert.equal(isPrinterPage({ ...page, name: "<b>benchy</b>" }), true, "angle brackets are only ever drawn as text");
  assert.doesNotMatch(hidden.source, /[<>]/);
});

test("one big word and percent, the time it's done, layers with a bar, and the file's name where the pictures will go", () => {
  assert.deepEqual(printerWallView(/** @type {any} */ (page)), { tone: "ok", word: "Printing", percent: "42%", done: "Done at 14:35", sub: "1 h 35 min left", layers: "Layer 63 of 150", bar: 0.42, name: "hallway-hook", temps: [], errors: [], plate: null });
  const heating = printerWallView(/** @type {any} */ ({ ...page, word: "Preparing", stage: "heating the nozzle", percent: 0, layer: 0, temps: [{ what: "Nozzle", now: 118, target: 220 }, { what: "Bed", now: 59, target: 60 }] }));
  assert.deepEqual([heating.sub, heating.temps, heating.bar, heating.layers], ["Heating the nozzle · 1 h 35 min left", ["Nozzle 118° of 220°", "Bed 59° of 60°"], 0, "Layer 0 of 150"]);
  const idle = printerWallView(/** @type {any} */ ({ ...page, tone: "quiet", word: "Idle", percent: null, layer: null, layers: null, doneClock: null, minutesLeft: null, name: null }));
  assert.deepEqual([idle.word, idle.percent, idle.done, idle.layers, idle.bar, idle.name, idle.sub], ["Idle", "", "", "", null, "", ""]);
  assert.deepEqual([leftWords(0), leftWords(45), leftWords(60), leftWords(125)], ["under a minute left", "45 min left", "1 h left", "2 h 5 min left"]);
  assert.equal(printerWallView(/** @type {any} */ ({ ...page, layer: 151 })).layers, "Layer 150 of 150");
});

test("when the hub has the running file, its plate picture sits beside the name", () => {
  const view = printerWallView(/** @type {any} */ ({ ...page, plate: "0a1b2c3d01" }));
  assert.deepEqual([view.plate, view.name], ["0a1b2c3d01", "hallway-hook"]);
});

test("a failure turns the page red or amber with what's wrong in plain words, the code small beside it", () => {
  const failed = printerWallView(/** @type {any} */ ({ ...page, tone: "red", word: "Failed", doneClock: null, minutesLeft: null, errors: [fault] }));
  assert.deepEqual([failed.tone, failed.word, failed.done, failed.errors], ["red", "Failed", "", [fault]]);
  assert.equal(printerWallView(/** @type {any} */ ({ ...page, tone: "amber", word: "Paused" })).tone, "amber");
});

test("not connected, waiting for a first report and guest mode each say so in the big word's place", () => {
  assert.deepEqual([printerWallView(/** @type {any} */ (blank)).word, printerWallView(/** @type {any} */ (blank)).sub, printerWallView(/** @type {any} */ (blank)).tone], [notConnectedWord, "Waiting for PRINTER_HOST in api/.env", "quiet"]);
  assert.deepEqual([printerWallView(/** @type {any} */ ({ ...blank, live: true, why: null })).word, printerWallView(/** @type {any} */ ({ ...blank, live: true, why: null })).sub], [waitingWord, "Waiting for the printer's first report"]);
  const guest = printerWallView(/** @type {any} */ ({ ...blank, why: null, guest: true }));
  assert.deepEqual([guest.word, guest.sub, guest.name], ["Printer", guestWords, ""]);
  const lost = printerWallView(/** @type {any} */ ({ ...page, live: false, why: "The printer isn't answering" }));
  assert.equal(lost.sub, "The printer isn't answering · 1 h 35 min left", "the last it knew stays up, with why it's stale");
});

test("the wall asks again every few seconds while it's printing or heating, and less often while it's idle", () => {
  assert.ok(detailPages.includes("printer"));
  assert.deepEqual([printerBusy(page), printerBusy({ ...page, doneClock: null, minutesLeft: null }), printerBusy({ ...page, live: false }), printerBusy(null)], [true, false, false, false]);
  assert.deepEqual([detailEvery("printer", page), detailEvery("printer", blank), detailEvery("printer", undefined)], [printerEveryMs, printerIdleEveryMs, printerIdleEveryMs]);
  assert.ok(printerEveryMs >= 2_000 && printerEveryMs <= 5_000);
});

test("the wall draws the page from its own details, as text only, with no controls, its own prw- names, and low power stilling it", () => {
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  const css = readFileSync(new URL("./wall-printer.css", import.meta.url), "utf8");
  const show = wall.slice(wall.indexOf("function printerFault("), wall.indexOf("function showRoadmap("));
  assert.match(show, /const got = open\?\.page\.id === "printer" \? detailsShown\(detail, "printer", Date\.now\(\)\) : null;/);
  assert.match(show, /if \(open === null \|\| !isPrinterPage\(got\)\) return false;/);
  assert.doesNotMatch(show, /innerHTML|href|<a|button|addEventListener|fetch\(/, "words only: nothing to press and nothing sent");
  assert.match(wall, /\nfullPages\.push\("prw-shown"\);\n/);
  assert.match(wall, /\|\| sharedShown \|\| printerShown \|\|/);
  const section = /<section id="printer" class="prw-page" aria-label="The 3D printer" hidden>[\s\S]*?\n      <\/section>\n/.exec(html)?.[0] ?? "";
  assert.ok(section.length > 0);
  assert.doesNotMatch(section, /<button|<a |<input|<form/);
  for (const name of section.match(/class="([^"]+)"/g) ?? []) for (const one of name.slice(7, -1).split(" ")) assert.match(one, /^prw-/, one);
  for (const id of ["prw-by", "prw-word", "prw-percent", "prw-done", "prw-sub", "prw-layers", "prw-bar", "prw-fill", "prw-temps", "prw-name", "prw-faults", "prw-left"]) assert.ok(section.includes(`id="${id}"`) && show.includes(`byId("${id}")`), id);
  for (const [id, name] of [["prw-plate", "prw-slot"], ["prw-camera", "prw-slot prw-camera"]]) assert.ok(section.includes(`id="${id}" class="${name}" hidden`), `${id} is only there when it has a picture`);
  assert.ok(section.indexOf('id="prw-plate"') < section.indexOf('id="prw-camera"') && section.indexOf('id="prw-camera"') < section.indexOf('id="prw-faults"') && section.indexOf('id="prw-faults"') < section.indexOf('id="prw-name"'), "the plate, the camera, then what's wrong or the name, in one row");
  assert.match(css, /\.prw-faults:not\(:empty\) ~ \.prw-name \{\n {2}display: none;/, "a fault takes the name's place");
  assert.ok(section.includes('<img id="prw-plate-picture" class="prw-picture" alt="">'), "the plate's picture has no address until the hub names one");
  assert.match(show, /const address = platePictureAddress\(view\.plate\);\n  byId\("prw-plate"\)\.hidden = address === null;/);
  assert.deepEqual([platePictureAddress("0a1b2c3d02"), platePictureAddress(null), platePictureAddress("../x"), platePictureAddress("https://evil.example/x.png")], ["/api/printer/plate?v=0a1b2c3d02", null, null, null], "the picture only ever comes from the hub's own route");
  assert.match(html, /<link rel="stylesheet" href="wall-low-power.css">[\s\S]*<link rel="stylesheet" href="wall-printer\.css">/, "after the low-power sheet, whose rules still every animation and transition");
  assert.doesNotMatch(css, /!important|infinite|(^|[\s;{])(filter|backdrop-filter|box-shadow|text-shadow|will-change)\s*:/m);
  for (const rule of css.match(/^[^\s@}][^{]*\{/gm) ?? []) for (const name of rule.match(/\.[a-z][a-z0-9-]*/g) ?? []) assert.match(name, /^\.(prw-|stage$|system$|jarvis$|top$|clock$|middle$|morning$|quiet$)/, `${rule} uses ${name}`);
  assert.match(css, /\.prw-page\[hidden\] \{\n  display: none;\n\}/);
  assert.match(css, /\.prw-page\.prw-red \{[^}]*outline: 6px solid var\(--warm\)/);
  assert.match(css, /\.prw-page\.prw-amber \{[^}]*outline: 6px solid var\(--yellow\)/);
  assert.match(css, /\.prw-fault-text \{[^}]*-webkit-line-clamp: 3;[^}]*overflow: hidden;/, "two long faults take three lines each at most, beside the pictures");
  assert.match(css, /\.prw-fault:first-child:nth-last-child\(3\) \.prw-fault-text,\n\.prw-fault:first-child:nth-last-child\(3\) ~ \.prw-fault \.prw-fault-text \{\n  -webkit-line-clamp: 2;/, "and three take two lines each, so they never grow past the pictures beside them");
  for (const size of css.matchAll(/font-size: (\d+)px/g)) assert.ok(Number(size[1]) >= 14, size[0]);
  const others = ["wall.css", "wall-low-power.css", "wall-shared.css", "wall-pc.css"].map((name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8")).join("\n");
  assert.doesNotMatch(others, /\.prw-|prw-shown/);
});

test("everything the wall and the phone refuse as hidden is something the hub has already stripped from a print's name, so an odd file name can't blank the page", () => {
  const unseen = readFileSync(new URL("../api/src/unseen.ts", import.meta.url), "utf8");
  const state = readFileSync(new URL("../api/src/modules/printer/state.ts", import.meta.url), "utf8");
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  assert.match(state, /value\.replace\(lineBreaks, " "\)\.replace\(unseenCharacters, ""\)/);
  const source = /export const unseenCharacters = \/(.+)\/gu;/.exec(unseen)?.[1] ?? "";
  assert.ok(source.length > 0);
  const stripped = new RegExp(source, "gu");
  let refused = 0;
  for (let code = 0; code <= 0xffff; code++) {
    if (code >= 0xd800 && code <= 0xdfff) continue;
    const character = String.fromCharCode(code);
    if (!hidden.test(character)) continue;
    refused += 1;
    assert.equal(character.replace(stripped, ""), "", `U+${code.toString(16)} is refused by the wall but kept by the hub`);
  }
  assert.ok(refused > 60);
  assert.ok(card.includes(`const hiddenCharacters = /${hidden.source}/;`), "the phone's card refuses the same ones");
});

test("the camera sits beside the plate picture: asked for about once a second while a print is on, the kept last picture with its time afterwards, and nothing while idle or with guests", () => {
  const camera = { live: true, line: null, last: null, lastClock: null };
  assert.equal(isPrinterPage({ ...page, camera }), true);
  assert.equal(isPrinterPage({ ...page, camera: { live: false, line: "Camera is off on the printer: turn on Video in the camera options on its screen", last: "0123456789ab", lastClock: "14:35" } }), true);
  for (const odd of [{ live: "yes", line: null, last: null, lastClock: null }, { ...camera, extra: 1 }, { ...camera, last: "../x", lastClock: "14:35" }, { ...camera, last: "0123456789ab" }, { ...camera, lastClock: "14:35" }, { ...camera, line: "a\u202eb" }, { ...camera, last: "0123456789ab", lastClock: "2pm" }]) assert.equal(isPrinterPage({ ...page, camera: odd }), false, JSON.stringify(odd));
  assert.equal(isPrinterPage({ ...blank, why: null, guest: true, camera }), false, "a guest's page carries no camera");
  assert.equal(cameraEveryMs, 1000);
  const live = cameraPlan(/** @type {any} */ ({ ...page, camera }), 1_800_000_000_500);
  assert.deepEqual(live, { kind: "live", address: "/api/printer/camera?t=1800000000", words: "" });
  assert.notEqual(cameraPlan(/** @type {any} */ ({ ...page, camera }), 1_800_000_001_500).kind === "live" && /** @type {any} */ (cameraPlan(/** @type {any} */ ({ ...page, camera }), 1_800_000_001_500)).address, /** @type {any} */ (live).address, "a new address each second, so the picture is fetched again");
  assert.match(/** @type {any} */ (live).address, /^\/api\/printer\/camera\?t=\d+$/, "the hub's own address only: the page's rules allow no other picture");
  const off = cameraPlan(/** @type {any} */ ({ ...page, camera: { live: false, line: "Camera is off on the printer: turn on Video in the camera options on its screen", last: null, lastClock: null } }), 5000);
  assert.deepEqual([off.kind, /** @type {any} */ (off).words], ["live", "Camera is off on the printer: turn on Video in the camera options on its screen"]);
  const done = { ...page, word: "Finished", doneClock: null, minutesLeft: null, camera: { live: false, line: null, last: "0123456789ab", lastClock: "14:35" } };
  assert.deepEqual(cameraPlan(/** @type {any} */ (done), 5000), { kind: "last", address: "/api/printer/camera/last?v=0123456789ab", words: "Last picture, 14:35" });
  assert.deepEqual(cameraPlan(/** @type {any} */ ({ ...done, word: "Failed", tone: "red" }), 5000).kind, "last");
  assert.deepEqual(cameraPlan(/** @type {any} */ ({ ...page, word: "Idle", tone: "quiet", camera }), 5000), { kind: "none" }, "an idle printer isn't watched from the wall");
  assert.deepEqual(cameraPlan(/** @type {any} */ ({ ...page, live: false, camera }), 5000), { kind: "none" });
  assert.deepEqual(cameraPlan(/** @type {any} */ ({ ...page, camera: null }), 5000), { kind: "none" });
  assert.deepEqual(cameraPlan(/** @type {any} */ ({ ...blank, why: null, guest: true }), 5000), { kind: "none" });
  const wall = readFileSync(new URL("./wall.js", import.meta.url), "utf8");
  const show = wall.slice(wall.indexOf("function showPrinterCamera("), wall.indexOf("function showRoadmap("));
  assert.match(show, /const next = document\.createElement\("img"\);/);
  assert.match(show, /showPrinterCamera\(cameraPlan\(got, Date\.now\(\)\), /);
  assert.match(show, /if \(!shown && printerCameraAsked !== ""\) showPrinterCamera\(\{ kind: "none" \}, false\);/, "leaving the page stops the asking");
  assert.doesNotMatch(show, /innerHTML|fetch\(/);
  const html = readFileSync(new URL("./wall.html", import.meta.url), "utf8");
  assert.ok(html.includes('<span id="prw-camera-picture" class="prw-camera-picture"></span><span id="prw-camera-words" class="prw-camera-words"></span>'));
});

test("after a print the page says how it ended and when: Finished 14:35, with the kept picture beside it", () => {
  const done = { ...page, word: "Finished", percent: 100, doneClock: null, minutesLeft: null, endedClock: "14:35" };
  assert.equal(isPrinterPage(done), true);
  assert.equal(printerWallView(/** @type {any} */ (done)).done, "Finished 14:35");
  assert.equal(printerWallView(/** @type {any} */ ({ ...done, word: "Failed", tone: "red" })).done, "Failed 14:35");
  assert.equal(printerWallView(/** @type {any} */ ({ ...done, word: "Stopped", tone: "quiet" })).done, "Stopped 14:35");
  assert.equal(printerWallView(/** @type {any} */ ({ ...page, endedClock: "14:35" })).done, "Done at 14:35", "a running print still says when it'll be done");
  assert.equal(printerWallView(/** @type {any} */ ({ ...done, word: "Idle", endedClock: "14:35" })).done, "");
  assert.equal(printerWallView(/** @type {any} */ ({ ...done, endedClock: null })).done, "");
  for (const odd of ["2pm", 1435, "14:35:00", undefined]) assert.equal(isPrinterPage({ ...done, endedClock: odd }), false, String(odd));
});
