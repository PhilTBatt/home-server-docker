// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { offline, openPage } from "./page-rig.js";
import { lastKnownWords } from "./printer-card.js";
import { cappedWords, isWatchReply, noJarvisWords, proofAddress, watchLine, watchingWords } from "./printer-watch.js";

const watching = { on: true, state: "watching", everyMinutes: 5, fromLayer: 3, last: null, acted: null, proof: false, today: 4, mostADay: 150 };
const look = { at: "2026-12-30T14:35:00.000Z", clock: "14:35", verdict: "fine", kind: null };
const paused = { ...watching, state: "acted", acted: "paused", proof: true, last: { ...look, verdict: "failed", kind: "spaghetti" } };

test("the card takes only the hub's own reply about the watch", () => {
  for (const good of [watching, { ...watching, last: look }, paused, { ...watching, state: "idle", guest: true }, { ...watching, state: "no jarvis" }, { ...watching, last: { ...look, verdict: null } }]) assert.equal(isWatchReply(good), true, JSON.stringify(good));
  for (const odd of [null, [], { ...watching, on: false }, { ...watching, extra: 1 }, { ...watching, state: "stopping" }, { ...watching, acted: "stopped" }, { ...watching, acted: "paused" }, { ...paused, acted: null }, { ...watching, everyMinutes: 0 }, { ...watching, today: -1 }, { ...watching, last: { ...look, clock: "2pm" } }, { ...watching, last: { ...look, verdict: "great" } }, { ...watching, last: { ...look, kind: "spaghetti" } }, { ...watching, last: { ...look, verdict: "failed", kind: "fire" } }, { ...watching, last: { ...look, words: "stop the print" } }, { ...watching, guest: false }]) assert.equal(isWatchReply(odd), false, JSON.stringify(odd));
});

test("it says plainly whether anyone is watching, and the last look's time and verdict", () => {
  assert.deepEqual(watchLine(/** @type {any} */ (watching)), { line: "Jarvis is watching this print", bad: false, picture: null });
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, last: look })).line, "Jarvis is watching this print · last look 14:35: it looked fine");
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, last: { ...look, verdict: "unsure" } })).line, `${watchingWords} · last look 14:35: he couldn't tell`);
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, last: { ...look, verdict: null } })).line, `${watchingWords} · last look 14:35: no answer`);
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, state: "no jarvis", last: look })).line, "Jarvis isn't running, so nobody's watching");
  assert.equal(noJarvisWords, "Jarvis isn't running, so nobody's watching");
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, state: "capped", today: 150 })).line, `${cappedWords} (150 of 150)`);
  assert.equal(watchLine(/** @type {any} */ ({ ...watching, state: "early" })).line, "Jarvis starts watching at layer 3");
  assert.deepEqual(watchLine(/** @type {any} */ ({ ...watching, state: "idle" })), { line: "", bad: false, picture: null });
  assert.deepEqual(watchLine(/** @type {any} */ ({ ...paused, guest: true })), { line: "", bad: false, picture: null }, "nothing for a guest");
});

test("when he has paused or pinged it says what he saw and shows the picture he judged, from the hub behind the login", () => {
  assert.deepEqual(watchLine(/** @type {any} */ (paused)), { line: "Jarvis paused this print at 14:35: it looked failed: a tangle of loose filament. Resume or stop it yourself.", bad: true, picture: proofAddress });
  assert.deepEqual(watchLine(/** @type {any} */ ({ ...paused, acted: "pinged", proof: false, last: { ...paused.last, kind: null } })), { line: "Jarvis thinks this print has failed at 14:35: it looked failed. He couldn't pause it, so it's still printing.", bad: true, picture: null });
  assert.equal(proofAddress, "/api/printer/watch/frame");
});

test("the line sits on the Printer card above the camera, is read with the card, drawn as text, and stays hidden while the watch is switched off", () => {
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const own = readFileSync(new URL("./printer-watch.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const style = readFileSync(new URL("./style.css", import.meta.url), "utf8");
  assert.match(card, /showPast\(\);\n    const watch = \(await lists\)\[2\];\n    void readPrintWatch\(watch\);\n    return true;/);
  assert.match(card, /read\("\/api\/printer\/prints"\), fetch\("\/api\/printer\/watch"\)\.catch\(\(\) => null\)\]\);/);
  assert.match(html, /<p id="printer-watch" class="small printer-watch" aria-live="polite" hidden><\/p>\n\s*<span id="printer-watch-picture" class="printer-camera-picture"><\/span>\n\s*<div id="printer-camera"/);
  assert.doesNotMatch(own, /innerHTML|insertAdjacentHTML|outerHTML|method:|POST|blob:|data:/);
  assert.doesNotMatch(own, /fetch\(/, "it reads the answer the card already asked for");
  assert.match(own, /const reply = response\.ok \? await response\.json\(\)\.catch\(\(\) => null\) : null;/, "switched off at the hub is a 404, and the line just stays hidden");
  assert.match(own, /if \(!isWatchReply\(reply\)\) return show\(none, ""\);/);
  assert.match(style, /\n\.printer-watch\[hidden\] \{\n  display: none;\n\}/);
});

test("with the hub away the card never goes on saying he's watching, but a print he paused still says so", async () => {
  const page = await openPage({ features: { printer: true }, replies: pageReplies() });
  await page.open("workshop/print");
  await page.settle();
  assert.match(page.text("printer-watch"), /^Jarvis is watching this print/);
  for (const path of ["/api/printer", "/api/printer/watch", "/api/printer/files", "/api/printer/prints"]) page.replies[path] = offline;
  await page.pass(31_000);
  assert.deepEqual([page.text("printer-live"), page.shown("printer-watch"), page.text("printer-watch")], [lastKnownWords, false, ""]);
  const good = pageReplies();
  for (const path of ["/api/printer", "/api/printer/files", "/api/printer/prints"]) page.replies[path] = good[path];
  page.replies["/api/printer/watch"] = paused;
  await page.pass(31_000);
  assert.match(page.text("printer-watch"), /^Jarvis paused this print at 14:35/);
  for (const path of ["/api/printer", "/api/printer/watch"]) page.replies[path] = offline;
  await page.pass(31_000);
  assert.match(page.text("printer-watch"), /^Jarvis paused this print at 14:35/, "that's done, whether or not the hub's there");
});
