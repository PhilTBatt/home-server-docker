// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { filesDamagedWords, isPastReply, lastKnownWords, namelessPrint, noAnswerWords, pastDamagedWords, pastRow, pastShownFirst, resultWords, startLostWords, startWaitMs, tapWaitMs, tookWords } from "./printer-card.js";
import { firstTrustAsk, heldWords, lightUnknownWhy, speedIdleWhy, speedUnknownWhy, stillSentWords, trustAskFor, waitingReportWhy } from "./printer-card.js";
import { offline, openPage, replied } from "./page-rig.js";
import { busyWhy, cameraAddress, cameraEveryMs, cameraView, canRows, checkingWords, controlsView, fileBytesMost, filamentRows, isFilesReply, isPrinterReply, isStartAsk, leftWords, notConnectedWhy, notTriedWords, plateWords, printerCardView, printerEveryMs, sizeWords, speeds, startAskView, startButton, startWhy, stopAsk, trustAsk, uploadProblem } from "./printer-card.js";
import { cardRules, guestCards, pages } from "./sections.js";

const good = pageReplies()["/api/printer"];
const unknown = { state: "unknown", why: null };
const noCan = { watch: unknown, light: unknown, control: unknown, speed: unknown, start: unknown };
const waiting = { at: good.at, live: false, why: { kind: "settings", line: "Waiting for PRINTER_HOST, PRINTER_ACCESS_CODE in api/.env", settings: ["PRINTER_HOST", "PRINTER_ACCESS_CODE"] }, trust: "none", named: null, printer: null, can: noCan, plate: null, camera: null, endedClock: null };

test("the card takes only the hub's own reply, and nothing with hidden characters or a link that isn't Bambu's wiki", () => {
  assert.equal(isPrinterReply(good), true);
  assert.equal(isPrinterReply(waiting), true);
  assert.equal(isPrinterReply({ ...waiting, why: null, guest: true }), true);
  const fault = { kind: "hms", code: "0300-1A00-0002-0002", text: "The nozzle looks clogged.", known: true, level: "serious", link: "https://wiki.bambulab.com/en/x1/troubleshooting/hmscode/0300_1A00_0002_0002" };
  assert.equal(isPrinterReply({ ...good, printer: { ...good.printer, errors: [fault, { ...fault, kind: "print", code: "0300-4006", link: null }] } }), true);
  for (const odd of [null, [], { ...good, live: "yes" }, { ...good, trust: "maybe" }, { ...good, can: { ...good.can, light: { state: "on", why: null } } }, { ...good, can: {} }, { ...good, plate: "../../x" }, { ...good, guest: false }, { ...good, why: { kind: "settings", line: "x", settings: ["API_TOKEN"] } }, { ...good, why: { kind: "x", line: "a\u202eb", settings: [] } }]) assert.equal(isPrinterReply(odd), false, JSON.stringify(odd)?.slice(0, 80));
  for (const bad of [{ state: "melting" }, { tone: "green" }, { percent: 140 }, { name: "a\u200bb" }, { doneClock: "soon" }, { nozzle: { now: 9000, target: 0 } }, { external: { ...good.printer.external, colour: "red" } }, { external: { ...good.printer.external, remain: 140 } }, { speed: "warp" }, { light: "dim" }, { errors: [{ ...fault, link: "https://evil.example/x" }] }, { errors: [{ ...fault, link: "javascript:alert(1)" }] }, { errors: [{ ...fault, text: "" }] }, { errors: [{ ...fault, code: "x" }] }, { ams: [{ id: 0, trays: [{ slot: 9 }] }] }]) assert.equal(isPrinterReply({ ...good, printer: { ...good.printer, ...bad } }), false, JSON.stringify(bad).slice(0, 80));
});

test("a print in hand shows the big word and percent, when it's done, layers with a bar, temperatures and the file", () => {
  const view = printerCardView(good);
  assert.deepEqual([view.live, view.not, view.shown, view.tone, view.word, view.percent, view.done, view.file, view.layers, view.bar, view.temps, view.firmware], ["Connected", "", true, "ok", "Printing", "42%", "Done at 09:40 · 1 h 35 min left", "hallway-hook", "Layer 63 of 150", 0.42, ["Nozzle 220° of 220°", "Bed 60° of 60°"], "Firmware 01.09.00.00"]);
  const idle = printerCardView({ ...good, printer: { ...good.printer, state: "idle", word: "Idle", tone: "quiet", percent: null, layer: null, layers: null, minutesLeft: null, doneAt: null, doneClock: null, name: null, file: null, nozzle: { now: 24.5, target: 0 }, bed: { now: 23.1, target: 0 } } });
  assert.deepEqual([idle.word, idle.percent, idle.done, idle.layers, idle.bar, idle.file, idle.temps], ["Idle", "", "", "", null, "", ["Nozzle 25°", "Bed 23°"]]);
  const heating = printerCardView({ ...good, printer: { ...good.printer, state: "preparing", word: "Preparing", stage: "heating the bed" } });
  assert.equal(heating.stage, "Heating the bed");
  assert.deepEqual([leftWords(0), leftWords(59), leftWords(120), leftWords(61)], ["under a minute left", "59 min left", "2 h left", "1 h 1 min left"]);
});

test("filament is the external spool and each AMS lite slot, with what's left only when the printer really knows", () => {
  const printer = { ...good.printer, external: { type: "PLA", colour: "#161616", bambu: false, remain: "unknown", active: false }, ams: [{ id: 0, trays: [{ slot: 0, empty: false, active: true, type: "PLA", colour: "#00AE42", bambu: true, remain: 82 }, { slot: 1, empty: false, active: false, type: "PETG", colour: "#F5F5F5", bambu: false, remain: "unknown" }, { slot: 2, empty: true, active: false, type: null, colour: null, bambu: false, remain: "unknown" }] }] };
  assert.deepEqual(filamentRows(printer), [
    { label: "External spool", colour: "#161616", words: "PLA", active: false },
    { label: "AMS lite slot 1", colour: "#00AE42", words: "PLA · 82% left", active: true },
    { label: "AMS lite slot 2", colour: "#F5F5F5", words: "PETG", active: false },
    { label: "AMS lite slot 3", colour: null, words: "Empty", active: false },
  ]);
  assert.deepEqual(printerCardView({ ...good, printer: { ...good.printer, external: null } }).filament, []);
});

test("every fault is listed in plain words with its code small and Bambu's page for it, and the card takes the page's colour", () => {
  const fault = { kind: "hms", code: "0300-1A00-0002-0002", text: "The nozzle looks clogged.", known: true, level: "serious", link: "https://wiki.bambulab.com/en/x1/troubleshooting/hmscode/0300_1A00_0002_0002" };
  const view = printerCardView({ ...good, printer: { ...good.printer, state: "failed", word: "Failed", tone: "red", errors: [{ ...fault, kind: "print", code: "0300-4006", text: "The print stopped because the nozzle is clogged.", level: "unknown", link: null }, fault, { ...fault, code: "0500-0100-0003-0004", text: "The microSD card is nearly full.", level: "info" }] } });
  assert.deepEqual([view.tone, view.word, view.percent, view.done], ["red", "Failed", "42%", ""]);
  assert.deepEqual(view.errors, [
    { text: "The print stopped because the nozzle is clogged.", code: "0300-4006", link: null, bad: true },
    { text: "The nozzle looks clogged.", code: "0300-1A00-0002-0002", link: fault.link, bad: true },
    { text: "The microSD card is nearly full.", code: "0500-0100-0003-0004", link: fault.link, bad: false },
  ]);
});

test("not connected always says why: the settings it's waiting for by name, a wrong code, the printer off, or a changed certificate with a way to trust it again", () => {
  const view = printerCardView(waiting);
  assert.deepEqual([view.live, view.not, view.shown, view.trust, view.can], ["Not connected", "Waiting for PRINTER_HOST, PRINTER_ACCESS_CODE in api/.env", false, false, []]);
  const changed = printerCardView({ ...waiting, trust: "changed", why: { kind: "certificate", line: "The printer's certificate has changed since the hub first saw it.", settings: [] } });
  assert.deepEqual([changed.trust, changed.not], [true, "The printer's certificate has changed since the hub first saw it."]);
  assert.equal(printerCardView({ ...waiting, trust: "unreadable", why: { kind: "note", line: "The hub's note can't be read", settings: [] } }).trust, true);
  const stale = printerCardView({ ...good, live: false, why: { kind: "unreachable", line: "The printer isn't answering", settings: ["PRINTER_HOST"] } });
  assert.deepEqual([stale.live, stale.not, stale.shown, stale.can], ["Not connected · last known", "The printer isn't answering", true, []]);
  assert.equal(printerCardView({ ...waiting, why: null }).not, "Not connected");
  assert.deepEqual([trustAsk.button, /reset or updated/.test(trustAsk.words)], ["Trust it again", true]);
  const first = { ...waiting, trust: "first", why: { kind: "first", line: "The hub hasn't trusted this printer yet, so it has sent it nothing.", settings: [] } };
  assert.equal(isPrinterReply(first), true);
  assert.deepEqual([printerCardView(first).trust, printerCardView(first).trustWords, changed.trustWords, trustAskFor(first), trustAskFor(null)], [true, "Trust this printer", "Trust it again", firstTrustAsk, trustAsk]);
  assert.equal(printerCardView({ ...waiting, why: { kind: "not the printer", line: "What answered at the printer's address isn't this printer", settings: ["PRINTER_HOST", "PRINTER_SERIAL"] } }).trust, false, "something that isn't the printer is never offered to trust");
  for (const ask of [trustAsk, firstTrustAsk]) assert.match(ask.words, /someone on your Wi-Fi who answers for the printer right now could get its access code/);
  assert.match(firstTrustAsk.words, /just set the printer up or changed its firmware/);
});

test("the button that trusts a changed certificate has its words when the card still shows what the printer last said", () => {
  const changed = { ...good, live: false, trust: "changed", why: { kind: "certificate", line: "The printer's certificate has changed", settings: [] } };
  assert.deepEqual([printerCardView(changed).shown, printerCardView(changed).trust, printerCardView(changed).trustWords], [true, true, trustAsk.button]);
});

test("what the printer takes is one line each: works, refused with its reason, or not known yet", () => {
  assert.deepEqual(canRows(good), [
    { label: "The light", words: "works", state: "works" },
    { label: "Pause, resume and stop", words: "The printer only takes this in LAN Only with Developer Mode", state: "refused" },
    { label: "Speed", words: notTriedWords, state: "unknown" },
    { label: "Starting a print", words: notTriedWords, state: "unknown" },
  ]);
  assert.equal(canRows({ ...good, can: noCan })[0].words, checkingWords);
});

test("in guest mode the card says it's hidden and shows nothing else", () => {
  const view = printerCardView({ ...waiting, why: null, guest: true });
  assert.deepEqual([view.guest, view.shown, view.live, view.not, view.filament, view.errors], [true, false, "", "", [], []]);
});

test("the card is on the Workshop page only while the printer's switch is on, read every few seconds while it's open, hidden from guests, and drawn as text", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views.find((view) => view.id === "print")?.cards, ["printlist-card", "printer-card"]);
  assert.deepEqual([cardRules["printer-card"]({ printer: true }), cardRules["printer-card"]({}), guestCards.includes("printer-card")], [true, false, true]);
  assert.deepEqual(wiringProblems("printer-card", "printer", "loadPrinter"), []);
  assert.equal(printerEveryMs, 5_000);
  assert.match(readFileSync(new URL("./printer-card.js", import.meta.url), "utf8"), /const lists = Promise\.all\(\[read\("\/api\/printer\/files"\), read\("\/api\/printer\/prints"\), fetch\("\/api\/printer\/watch"\)\.catch\(\(\) => null\)\]\);\n  const got = await read\("\/api\/printer"\);/, "everything is asked for at once, and the printer is drawn from its own answer without waiting for the lists");
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(card, /link\.rel = "noopener noreferrer";/);
  assert.match(card, /fetch\("\/api\/printer\/trust", \{ method: "POST"/);
  assert.match(card, /part\("printer-trust"\)\.addEventListener\("click", \(\) => askFirst\(sheets, part\("printer-trust"\), trustAskFor\(shownReply\), trustAgain\)\);/, "trusting, the first time or again, always goes through the sheet first");
  const section = /<section id="printer-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["printer-live", "printer-guest", "printer-not", "printer-not-line", "printer-trust", "printer-now", "printer-word", "printer-percent", "printer-stage", "printer-done", "printer-name", "printer-plate", "printer-layers", "printer-bar", "printer-bar-fill", "printer-errors", "printer-temps", "printer-filament", "printer-filament-none", "printer-controls", "printer-can", "printer-firmware", "printer-status", "printer-sheet", "printer-sheet-title", "printer-sheet-words", "printer-sheet-yes"]) assert.ok(section.includes(`id="${id}"`) && card.includes(`"${id}"`) || id === "printer-controls" && section.includes(`id="${id}"`), id);
});

const developer = { ...good, can: { watch: { state: "works", why: null }, light: { state: "works", why: null }, control: { state: "works", why: null }, speed: { state: "unknown", why: null }, start: { state: "unknown", why: null } } };
const filesGood = pageReplies()["/api/printer/files"];

test("the controls follow the print: pause while it prints, resume while it's paused, stop either way, the light's other state, and the speed it's at", () => {
  const printing = controlsView(developer);
  assert.deepEqual(printing, { shown: true, pause: { shown: true, off: false }, resume: { shown: false, off: true }, stop: { off: false }, light: { label: "Light off", turnOn: false, off: false }, speed: { value: "standard", off: false }, why: [], again: false });
  const paused = controlsView({ ...developer, printer: { ...developer.printer, state: "paused", word: "Paused", light: "off", speed: "silent" } });
  assert.deepEqual([paused.pause, paused.resume, paused.stop, paused.light, paused.speed], [{ shown: false, off: true }, { shown: true, off: false }, { off: false }, { label: "Light on", turnOn: true, off: false }, { value: "silent", off: false }]);
  const idle = controlsView({ ...developer, printer: { ...developer.printer, state: "idle", word: "Idle" } });
  assert.deepEqual([idle.pause.off, idle.resume.shown, idle.stop.off, idle.light.off, idle.speed.off], [true, false, true, false, true], "an idle printer still has its light");
  assert.deepEqual(speeds, ["silent", "standard", "sport", "ludicrous"]);
  assert.deepEqual(idle.why, [speedIdleWhy], "a greyed speed says why");
  const silentOn = controlsView({ ...developer, printer: { ...developer.printer, speed: null, light: null } });
  assert.deepEqual([silentOn.speed.off, silentOn.light.off, silentOn.why], [true, true, [lightUnknownWhy, speedUnknownWhy]], "and so does a light or a speed the printer hasn't told the hub about");
});

test("what the printer refused is greyed out with one line saying why, and what's still being found out says checking", () => {
  const cloud = controlsView(good);
  assert.deepEqual([cloud.pause.off, cloud.stop.off, cloud.light.off, cloud.speed.off, cloud.why], [false, false, false, false, [`Pause, resume and stop: The printer only takes this in LAN Only with Developer Mode. ${stillSentWords}`]], "a refused mode never greys Pause or Stop");
  assert.equal(controlsView({ ...good, printer: { ...good.printer, state: "paused" } }).resume.off, true, "Resume waits for Try again");
  const unsure = controlsView({ ...developer, printer: { ...developer.printer, state: "unknown", word: "Unknown" } });
  assert.deepEqual([unsure.pause.off, unsure.stop.off, unsure.resume.shown], [false, false, false], "not knowing what it's doing never takes Stop away");
  const lan = controlsView({ ...good, can: { ...good.can, light: { state: "refused", why: "The printer only takes this in LAN Only with Developer Mode" }, speed: { state: "refused", why: null } } });
  assert.deepEqual([lan.light.off, lan.speed.off, lan.why.length], [true, true, 3]);
  assert.deepEqual([cloud.again, lan.again, controlsView(developer).again, controlsView({ ...good, live: false }).again], [true, true, false, false], "Try again is offered exactly when something here was refused");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  assert.match(html, /<p id="printer-control-why" class="small" hidden><\/p>\n\s+<button id="printer-again" class="plain" type="button" hidden>Try again<\/button>/);
  assert.match(html, /<p id="printer-start-why" class="small" hidden><\/p>\n\s+<button id="printer-start-again" class="plain" type="button" hidden>Try again<\/button>/);
  assert.match(card, /for \(const id of \["printer-again", "printer-start-again"\]\) part\(id\)\.addEventListener\("click", \(\) => void send\("\/api\/printer\/again", \{\}/);
  assert.equal(card.match(/"\/api\/printer\/again"/g)?.length, 1);
  assert.deepEqual(controlsView({ ...developer, can: { ...developer.can, light: { state: "unknown", why: null } } }).why, [`The light: ${checkingWords}`]);
  for (const hidden of [{ ...good, live: false }, { ...good, printer: null }, { ...waiting, why: null, guest: true }]) assert.deepEqual([controlsView(hidden).shown, controlsView(hidden).stop.off, controlsView(hidden).light.off], [false, true, true]);
});

test("a plate can be printed only while the hub is connected, the printer is idle and it hasn't refused: otherwise the buttons are greyed with the reason", () => {
  assert.equal(startWhy({ ...developer, printer: { ...developer.printer, state: "idle" } }), "");
  assert.equal(startWhy({ ...developer, printer: { ...developer.printer, state: "finished" } }), "");
  assert.equal(startWhy(developer), busyWhy);
  assert.equal(startWhy({ ...developer, live: false }), notConnectedWhy);
  assert.equal(startWhy(waiting), notConnectedWhy);
  assert.equal(startWhy({ ...developer, printer: null }), waitingReportWhy, "connected with nothing heard yet isn't called not connected");
  assert.equal(startWhy({ ...developer, printer: { ...developer.printer, state: "idle" }, can: { ...developer.can, start: { state: "refused", why: "The printer only takes this in LAN Only with Developer Mode" } } }), "The printer only takes this in LAN Only with Developer Mode");
  assert.equal(startWhy({ ...waiting, why: null, guest: true }), "");
});

test("the list of sliced files is taken only in the hub's own shape, each plate with its time and grams in plain words", () => {
  assert.equal(isFilesReply(filesGood), true);
  assert.equal(isFilesReply({ files: [], guest: true }), true);
  const file = filesGood.files[0];
  for (const odd of [null, {}, { files: "none" }, { files: [{ ...file, id: "../x" }] }, { files: [{ ...file, title: "a\u202eb" }] }, { files: [{ ...file, title: "" }] }, { files: [{ ...file, plates: [] }] }, { files: [{ ...file, plates: [{ ...file.plates[0], plate: 99 }] }] }, { files: [{ ...file, plates: [{ ...file.plates[0], picture: "yes" }] }] }, { files: Array.from({ length: 21 }, () => file) }, { files: [], guest: false }]) assert.equal(isFilesReply(odd), false, JSON.stringify(odd)?.slice(0, 80));
  assert.deepEqual([plateWords({ minutes: 91, grams: 12.3 }), plateWords({ minutes: 45, grams: null }), plateWords({ minutes: 120, grams: 6 }), plateWords({ minutes: null, grams: null })], ["1 h 31 min · 12.3 g", "45 min", "2 h · 6 g", ""]);
  assert.deepEqual([sizeWords(2_400_000), sizeWords(900), sizeWords(52_428_800)], ["2.3 MB", "1 KB", "50 MB"]);
  assert.deepEqual([uploadProblem({ name: "hook.gcode.3mf", size: 1000 }), uploadProblem({ name: "hook.stl", size: 1000 }) !== "", uploadProblem({ name: "hook.gcode.3mf", size: fileBytesMost + 1 }) !== "", uploadProblem({ name: "hook.3mf", size: 0 }) !== ""], ["", true, true, true]);
});

test("the question before a print is the hub's own: Is the plate clear?, with the file, plate, time, filament and what's switched on", () => {
  const ask = { challenge: "a".repeat(32), until: "2026-12-30T10:02:00.000Z", question: "Is the plate clear?", file: "Hallway hook", plate: 2, minutes: 91, grams: 12.3, filament: "PLA from AMS slot 1", options: "Bed levelling on, flow calibration off, timelapse off", check: null };
  assert.equal(isStartAsk(ask), true);
  for (const odd of [null, { ...ask, challenge: "short" }, { ...ask, question: "" }, { ...ask, file: "a\u202eb" }, { ...ask, plate: "2" }, { ...ask, minutes: -1 }, { ...ask, check: 5 }, { ...ask, check: undefined }]) assert.equal(isStartAsk(odd), false);
  const notHis = { ...ask, check: "This file didn't come from your own upload, so check it's one you sliced." };
  assert.deepEqual([isStartAsk(notHis), startAskView(notHis).words], [true, `${notHis.check} ${startAskView(ask).words}`], "a file from the models library or a share says so before the yes");
  assert.deepEqual(startAskView(ask), { title: "Is the plate clear?", words: "Hallway hook, plate 2 · 1 h 31 min · 12.3 g. Filament: PLA from AMS slot 1. Bed levelling on, flow calibration off, timelapse off.", button: startButton });
  assert.deepEqual(stopAsk, { title: "Stop the print?", words: "It can't be resumed.", button: "Stop the print" });
});

test("stopping and starting always ask first: stop behind its sheet, and a print only from the yes on the plate-clear sheet, which carries the hub's one-use challenge", () => {
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.match(card, /for \(const id of \["printer-stop", "printer-held-stop"\]\) button\(id\)\.addEventListener\("click", \(\) => askFirst\(sheets, button\(id\), stopAsk, async \(close\) => \{\n    await send\("\/api\/printer\/stop"/);
  assert.equal(card.match(/"\/api\/printer\/stop"/g)?.length, 1, "nothing else sends a stop");
  assert.equal(card.match(/"\/api\/printer\/start"/g)?.length, 1);
  const asking = card.slice(card.indexOf("async function askToStart("), card.indexOf("/** @type {Yes | null} */"));
  assert.ok(asking.length > 100 && card.includes("/** @type {Yes | null} */"), "only the asking is looked at");
  assert.match(asking, /fetch\("\/api\/printer\/start\/ask", \{ method: "POST"/);
  assert.match(asking, /askFirst\(cardSheets, button, startAskView\(reply\), async \(close\) => \{[\s\S]*send\("\/api\/printer\/start", \{ challenge: reply\.challenge \}/, "the start is only ever inside the sheet's yes");
  assert.match(card, /headers: \{ "Content-Type": "application\/octet-stream", "X-File-Name": encodeURIComponent\(file\.name\)\.slice\(0, 600\) \}, body: file \}/);
  const section = /<section id="printer-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["printer-pause", "printer-resume", "printer-stop", "printer-light", "printer-speed", "printer-control-why", "printer-start", "printer-start-why", "printer-file", "printer-files", "printer-files-none"]) assert.ok(section.includes(`id="${id}"`) && card.includes(`"${id}"`), id);
  assert.match(section, /<input id="printer-file" type="file" accept="\.3mf">/);
  assert.match(section, /<button id="printer-stop" type="button" aria-haspopup="dialog">Stop<\/button>/);
});

test("the camera sits under the status: live while the card is looked at, with the printer's own switch named when it's off, and the last picture of a print with its time", () => {
  const waitingCamera = good.camera;
  assert.deepEqual(waitingCamera, { state: "waiting", line: "Waiting for the camera's first picture", at: null, last: null });
  assert.deepEqual(cameraView(good), { shown: true, watch: true, words: "Waiting for the camera's first picture", last: null, lastWords: "" });
  assert.deepEqual(cameraView({ ...good, camera: { state: "live", line: null, at: good.at, last: null } }), { shown: true, watch: true, words: "", last: null, lastWords: "" });
  const off = cameraView({ ...good, camera: { state: "off", line: "Camera is off on the printer: turn on Video in the camera options on its screen", at: null, last: null } });
  assert.match(off.words, /^Camera is off on the printer/);
  assert.equal(cameraView({ ...good, camera: { state: "quiet", line: "The printer's camera is not answering", at: null, last: null } }).words, "The printer's camera is not answering");
  const last = cameraView({ ...good, camera: { state: "waiting", line: "Waiting for the camera's first picture", at: null, last: { id: "0123456789ab", at: good.at, clock: "14:35" } } });
  assert.deepEqual([last.last, last.lastWords], ["/api/printer/camera/last?v=0123456789ab", "Last picture of the print, 14:35"]);
  assert.deepEqual(cameraView({ ...good, live: false }), { shown: true, watch: false, words: "", last: null, lastWords: "" }, "a printer that isn't connected isn't asked for pictures");
  assert.deepEqual(cameraView({ ...waiting, why: null, guest: true }), { shown: false, watch: false, words: "", last: null, lastWords: "" });
  assert.equal(cameraView({ ...good, camera: null }).shown, false);
  assert.equal(cameraEveryMs, 1000);
  assert.deepEqual([cameraAddress(1_800_000_000_999), cameraAddress(1_800_000_001_000)], ["/api/printer/camera?t=1800000000", "/api/printer/camera?t=1800000001"]);
  for (const odd of [{ state: "recording", line: null, at: null, last: null }, { state: "live", line: "a\u202eb", at: null, last: null }, { state: "live", line: null, at: "soon", last: null }, { state: "live", line: null, at: null, last: { id: "../x", at: good.at, clock: "14:35" } }, { state: "live", line: null, at: null, last: { id: "0123456789ab", at: good.at, clock: "2pm" } }, undefined]) assert.equal(isPrinterReply({ ...good, camera: odd }), false, JSON.stringify(odd));
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const watch = card.slice(card.indexOf("function watchCamera()"), card.indexOf("function showFiles()"));
  assert.match(watch, /if \(document\.hidden \|\| card\.hidden \|\| card\.offsetParent === null \|\| shownReply === null \|\| !cameraView\(shownReply\)\.watch\) return;/, "nothing is asked for while the card isn't on screen");
  assert.match(card, /setInterval\(watchCamera, cameraEveryMs\);/);
  assert.doesNotMatch(card.slice(card.indexOf("function showCamera()"), card.indexOf("function showFiles()")), /innerHTML|blob:|fetch\(/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.ok(html.indexOf('id="printer-camera"') > html.indexOf('id="printer-bar"') && html.indexOf('id="printer-camera"') < html.indexOf('id="printer-errors"'), "under the status, above what's wrong");
});

test("past prints: a list with each one's picture, how it ended and when, and a sheet with the rest; the card takes only the hub's own shape", () => {
  const reply = pageReplies()["/api/printer/prints"];
  assert.equal(isPastReply(reply), true);
  assert.equal(isPastReply({ guest: true, hours: 0, prints: [] }), true);
  const print = reply.prints[0];
  for (const odd of [{ id: "../x" }, { name: "a\u202eb" }, { result: "great" }, { minutes: -1 }, { frame: "yes" }, { endedClock: "2pm" }, { errors: [{ code: "x", text: "y" }] }, { filaments: [{ type: "PLA", colour: "red", grams: 1 }] }, { startedAt: "soon" }]) assert.equal(isPastReply({ ...reply, prints: [{ ...print, ...odd }] }), false, JSON.stringify(odd));
  assert.equal(isPastReply({ ...reply, hours: -1 }), false);
  const row = pastRow(print);
  assert.deepEqual([row.name, row.result, row.bad, row.picture], ["hallway-hook", "Finished", false, "/api/printer/prints/0123456789ab/frame"]);
  assert.match(row.when, /^\d{1,2} [A-Z][a-z]{2}, 09:00 · 2 h$/);
  assert.deepEqual(row.facts.slice(1), ["Started at 07:00 and took 2 h", "The slicer said 1 h 55 min", "Layer 150 of 150", "From Hallway hook, plate 1", "Filament: PLA #161616 12.3 g (12.3 g in all)", "Electricity: 5.7p (212 Wh at 27p a kWh)", "Filament cost: not known yet"]);
  assert.match(row.facts[0], /^Finished at 09:00 on \d{1,2} [A-Z][a-z]{2}$/);
  const failed = pastRow({ ...print, result: "failed", cost: null, frame: false, name: null, title: null, plate: null, filaments: [], estimateMinutes: null, grams: null, layer: 12, errors: [{ code: "0300-4006", text: "The print stopped because the nozzle is clogged." }] });
  assert.deepEqual([failed.name, failed.result, failed.bad, failed.picture, failed.facts.at(-1), failed.facts.at(-2)], [namelessPrint, "Failed", true, null, "The print stopped because the nozzle is clogged. (0300-4006)", "Filament: PLA #161616"]);
  assert.deepEqual([resultWords.stopped, resultWords.running, tookWords(0), pastShownFirst], ["Stopped", "Printing now", "under a minute", 5]);
  const ended = printerCardView({ ...good, endedClock: "14:35", printer: { ...good.printer, state: "finished", word: "Finished", doneClock: null, minutesLeft: null } });
  assert.equal(ended.done, "Finished at 14:35");
  const lastWeek = (/** @type {string} */ endedAt) => printerCardView({ ...good, at: "2026-12-14T08:05:00.000Z", endedClock: "14:35", endedAt, printer: { ...good.printer, state: "finished", word: "Finished", doneClock: null, minutesLeft: null } }).done;
  assert.deepEqual([lastWeek("2026-12-14T07:35:00.000Z"), lastWeek("2026-12-11T14:35:00.000Z")], ["Finished at 07:35", "Finished at 14:35 on 11 Dec"], "a print that ended another day says which");
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const past = card.slice(card.indexOf("function showPast()"), card.indexOf("function showFiles()"));
  assert.doesNotMatch(past, /innerHTML/);
  assert.match(past, /cardSheets\?\.open\(\/\*\* @type \{HTMLDialogElement\} \*\/ \(part\("printer-past-sheet"\)\), from\);/);
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  for (const id of ["printer-past-box", "printer-past", "printer-past-none", "printer-past-more", "printer-past-hours", "printer-past-sheet", "printer-past-title", "printer-past-picture", "printer-past-facts"]) assert.ok(html.includes(`id="${id}"`), id);
});

test("no id on the phone's page is used twice, so every button and box the scripts look up is the one they mean", () => {
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((one) => one[1]);
  assert.ok(ids.length > 300);
  assert.deepEqual(ids.filter((id, index) => ids.indexOf(id) !== index), []);
});

test("picking a sliced file on the Printer card sends it to the hub; a list that hasn't changed isn't redrawn under his finger; Try again asks the hub to forget the refusal", async () => {
  const replies = pageReplies();
  const page = await openPage({ features: { printer: true }, replies });
  await page.open("workshop/print");
  const input = page.byId("printer-file");
  assert.equal(input.tagName, "INPUT");
  assert.equal(page.text("printer-name"), "hallway-hook");
  const file = { name: "Hallway hook.gcode.3mf", size: 2048 };
  input.files = [file];
  page.replies["POST /api/printer/files"] = { file: replies["/api/printer/files"].files[0] };
  input.dispatchEvent(pageEvent("change"));
  await page.settle();
  const sent = page.asks.filter((ask) => ask.method === "POST" && ask.path === "/api/printer/files");
  assert.deepEqual([sent.length, sent[0]?.body], [1, file]);
  assert.equal(page.text("printer-status"), "On the hub. Pick a plate to print.");
  const row = page.byId("printer-files").children[0];
  const past = page.byId("printer-past").children[0];
  const readBefore = page.asked("/api/printer/files");
  await page.pass(61_000);
  assert.ok(page.asked("/api/printer/files") >= readBefore + 2);
  assert.ok(page.byId("printer-files").children[0] === row && page.byId("printer-past").children[0] === past, "the same rows, not new ones at every read");
  page.replies["/api/printer/files"] = { ...replies["/api/printer/files"], files: [{ ...replies["/api/printer/files"].files[0], title: "Renamed" }] };
  await page.pass(31_000);
  assert.ok(page.byId("printer-files").children[0] !== row, "a list that did change is drawn again");
  assert.deepEqual([page.shown("printer-again"), page.shown("printer-control-why")], [true, true]);
  page.replies["POST /api/printer/again"] = { card: replies["/api/printer"] };
  page.replies["/api/printer"] = { ...replies["/api/printer"], can: { ...replies["/api/printer"].can, control: { state: "unknown", why: null } } };
  await page.click("printer-again");
  assert.equal(page.asks.filter((ask) => ask.method === "POST" && ask.path === "/api/printer/again").length, 1);
  assert.deepEqual([page.shown("printer-again"), page.byId("printer-stop").disabled], [false, false]);
});

test("the cross on a sliced file asks first, says what's lost, and a no leaves it on the hub", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "DELETE /api/printer/files/0a1b2c3d": () => replied(200, { removed: true }) } });
  await page.open("workshop/print");
  const cross = () => page.byId("printer-files").querySelector(".printer-file-remove");
  const sent = () => page.asks.filter((one) => one.method === "DELETE").map((one) => one.path);
  page.view.confirms = false;
  cross().click();
  await page.settle();
  assert.deepEqual(page.view.confirmed, ["Remove Hallway hook? The hub's copy goes for good, so you'd have to send it from Bambu Studio again to print it from here."]);
  assert.deepEqual([sent(), cross().disabled], [[], false]);
  page.view.confirms = true;
  cross().click();
  await page.settle();
  assert.deepEqual([sent(), page.text("printer-status")], [["/api/printer/files/0a1b2c3d"], "Removed from the hub."]);
});

test("the picture of what's printing is beside its name, small and from the hub itself, only while the hub has one, and it isn't fetched again at every read", async () => {
  assert.deepEqual([printerCardView(good).plate, printerCardView({ ...good, plate: "0a1b2c3d01" }).plate, printerCardView({ ...waiting, why: null, guest: true }).plate], ["", "/api/printer/plate?v=0a1b2c3d01", ""]);
  const replies = pageReplies();
  const page = await openPage({ features: { printer: true }, replies });
  await page.open("workshop/print");
  const holder = page.byId("printer-plate");
  assert.deepEqual([page.shown("printer-plate"), holder.children.length], [false, 0]);
  page.replies["/api/printer"] = { ...replies["/api/printer"], plate: "0a1b2c3d01" };
  await page.pass(31_000);
  const picture = holder.children[0];
  assert.deepEqual([page.shown("printer-plate"), holder.children.length, picture.tagName, picture.src, picture.className], [true, 1, "IMG", "/api/printer/plate?v=0a1b2c3d01", "printer-plate-picture"]);
  assert.equal(holder.parentElement, page.byId("printer-name").parentElement, "beside the file's name");
  await page.pass(31_000);
  assert.ok(holder.children[0] === picture, "the same picture, not a new one at every read");
  page.replies["/api/printer"] = { ...replies["/api/printer"], plate: "0a1b2c3d02" };
  await page.pass(31_000);
  assert.equal(holder.children[0].src, "/api/printer/plate?v=0a1b2c3d02");
  holder.children[0].dispatchEvent(pageEvent("error"));
  assert.deepEqual([page.shown("printer-plate"), holder.children.length], [false, 0], "a picture that didn't come leaves no broken one");
  page.replies["/api/printer"] = { ...replies["/api/printer"], plate: null };
  await page.pass(31_000);
  assert.deepEqual([page.shown("printer-plate"), holder.children.length], [false, 0]);
});

test("a list that can't be read says so beside itself and never takes the status, Pause or Stop with it; when the printer itself can't be read, Pause and Stop are still there", async () => {
  for (const [path, line, other] of [["/api/printer/files", "printer-files-failed", "printer-past-failed"], ["/api/printer/prints", "printer-past-failed", "printer-files-failed"]]) {
    for (const [how, words] of /** @type {[any, RegExp][]} */ ([[() => replied(500, { error: "the disk is full" }), /: the disk is full\.$/], [{ odd: true }, /^Couldn't read the API's reply/], [offline, /^Couldn't reach the API\.$/]])) {
      const page = await openPage({ features: { printer: true }, replies: { ...pageReplies(), [path]: how } });
      await page.open("workshop/print");
      assert.deepEqual([page.shown("printer-now"), page.text("printer-word"), page.shown("printer-controls"), page.byId("printer-stop").disabled, page.byId("printer-pause").disabled, page.shown("printer-held")], [true, "Printing", true, false, false, false], path);
      assert.deepEqual([page.shown(line), page.shown(other)], [true, false], path);
      assert.match(page.text(line), words);
      assert.ok(page.byId("printer-card").querySelector(".try-again") !== null);
      page.replies[path] = pageReplies()[path];
      await page.pass(31_000);
      assert.deepEqual([page.shown(line), page.byId("printer-files").children.length, page.byId("printer-past").children.length, page.byId("printer-card").querySelector(".try-again")], [false, 1, 1, null], path);
      page.replies[path] = how;
      await page.pass(31_000);
      assert.deepEqual([page.shown(line), page.byId("printer-files").children.length, page.byId("printer-past").children.length], [true, 1, 1], "what it had read stays, with the line beside it");
    }
  }
  for (const seenBefore of [false, true]) {
    const page = await openPage({ features: { printer: true }, replies: { ...pageReplies(), ...(seenBefore ? {} : { "/api/printer": () => replied(500, { error: "starting" }) }) } });
    await page.open("workshop/print");
    page.replies["/api/printer"] = () => replied(500, { error: "starting" });
    page.replies["POST /api/printer/stop"] = { sent: true, sure: true, card: null };
    page.replies["POST /api/printer/pause"] = { sent: true, sure: true, card: null };
    await page.pass(31_000);
    assert.deepEqual([page.shown("printer-held"), page.shown("printer-controls"), page.text("printer-guest"), page.text("printer-live")], [true, false, `Couldn't load the printer: starting. ${heldWords.unread}`, seenBefore ? lastKnownWords : ""]);
    page.forget();
    await page.click("printer-held-pause");
    assert.deepEqual([page.asked("/api/printer/pause", "POST"), page.text("printer-status")], [1, "Paused."]);
    await page.click("printer-held-stop");
    await page.click("printer-sheet-yes");
    assert.deepEqual([page.asked("/api/printer/stop", "POST"), page.text("printer-status")], [1, "Stopped."]);
    page.replies["/api/printer"] = pageReplies()["/api/printer"];
    await page.pass(31_000);
    assert.deepEqual([page.shown("printer-held"), page.shown("printer-guest"), page.shown("printer-controls"), page.text("printer-live")], [false, false, true, "Connected"]);
  }
});

test("a past print the hub didn't see all of says so instead of a time it doesn't know", () => {
  const reply = pageReplies()["/api/printer/prints"];
  const print = { ...reply.prints[0], endedAt: "2026-12-30T09:00:00.000Z", startedAt: "2026-12-29T23:00:00.000Z", startedClock: "23:00", minutes: null };
  const unseen = { ...print, unseenEnd: true, endedClock: null, cost: { energyWh: null, pencePerKwh: 27, electricityPence: null, filamentPence: null, totalPence: null } };
  assert.equal(isPastReply({ ...reply, prints: [unseen, { ...print, id: "ba9876543210", joined: true }] }), true);
  for (const odd of [{ unseenEnd: false }, { joined: "yes" }, { joined: null }]) assert.equal(isPastReply({ ...reply, prints: [{ ...print, ...odd }] }), false);
  const row = pastRow(unseen);
  assert.deepEqual([row.when, row.facts[0], row.facts[1]], ["30 Dec, end not seen", "Finished: it ended while the hub couldn't see it, some time before 09:00 on 30 Dec", "Started at 23:00"]);
  assert.ok(row.facts.includes("Electricity: not measured"));
  assert.equal(pastRow({ ...unseen, result: "unknown" }).facts[0], "It ended while the hub couldn't see it, some time before 09:00 on 30 Dec");
  const joined = pastRow({ ...print, joined: true, endedClock: "09:00" });
  assert.deepEqual([joined.when, joined.facts[0], joined.facts[1]], ["30 Dec, 09:00", "Finished at 09:00 on 30 Dec", "Already printing when the hub first saw it, at 23:00"]);
});

test("in guest mode and in a lockdown the card shows Pause and Stop and nothing else, both still reach the hub, Stop asks first, and it all comes back after", async () => {
  const good = pageReplies();
  const guest = { at: good["/api/printer"].at, guest: true, live: false, why: null, trust: "none", named: null, printer: null, can: good["/api/printer"].can, plate: null, camera: null, endedClock: null, power: null, upkeep: null, quiet: null };
  const locked = () => replied(423, { error: "The hub's locked down, so the printer isn't read or touched until that's undone" });
  /** @type {["guest" | "locked", Record<string, any>][]} */
  const ways = [["guest", { "/api/printer": guest, "/api/printer/files": { ...good["/api/printer/files"], files: [], guest: true }, "/api/printer/prints": { at: good["/api/printer"].at, guest: true, hours: 0, prints: [] } }], ["locked", Object.fromEntries(["/api/printer", "/api/printer/files", "/api/printer/prints", "/api/printer/watch"].map((path) => [path, locked]))]];
  for (const [how, hidden] of ways) {
    const page = await openPage({ features: { printer: true }, replies: pageReplies() });
    await page.open("workshop/print");
    assert.deepEqual([page.shown("printer-now"), page.shown("printer-held"), page.shown("printer-guest")], [true, false, false]);
    await page.click(page.byId("printer-past").querySelector("button"));
    assert.equal(page.byId("printer-past-sheet").open, true);
    Object.assign(page.replies, hidden, { "POST /api/printer/pause": { sent: true, sure: true, card: null }, "POST /api/printer/stop": { sent: true, sure: true, card: null } });
    await page.pass(31_000);
    assert.deepEqual(["printer-now", "printer-controls", "printer-camera", "printer-start", "printer-past-box", "printer-power", "printer-not", "printer-watch"].filter((id) => page.shown(id)), [], how);
    assert.deepEqual([page.text("printer-guest"), page.text("printer-live"), page.text("printer-status"), page.byId("printer-card").querySelector(".try-again")], [heldWords[how], "", "", null], how);
    assert.deepEqual(["printer-past", "printer-files"].map((id) => page.byId(id).children.length), [0, 0], "what it showed before isn't still behind it");
    assert.deepEqual([page.text("printer-name"), page.byId("printer-past-sheet").open], ["", false], how);
    assert.deepEqual(["printer-held-pause", "printer-held-stop"].map((id) => [page.shown(id), page.byId(id).disabled, page.text(id)]), [[true, false, "Pause"], [true, false, "Stop"]]);
    page.forget();
    await page.click("printer-held-pause");
    assert.deepEqual([page.asked("/api/printer/pause", "POST"), page.text("printer-status"), page.byId("printer-held-pause").disabled], [1, "Paused.", false], how);
    await page.click("printer-held-stop");
    assert.deepEqual([page.asked("/api/printer/stop", "POST"), page.text("printer-sheet-title")], [0, stopAsk.title], how);
    await page.click("printer-sheet-yes");
    assert.deepEqual([page.asked("/api/printer/stop", "POST"), page.text("printer-status")], [1, "Stopped."], how);
    page.replies["POST /api/printer/pause"] = () => replied(503, { error: "The hub isn't connected to the printer", why: "offline" });
    await page.click("printer-held-pause");
    assert.equal(page.text("printer-status"), "Couldn't pause it: The hub isn't connected to the printer.");
    Object.assign(page.replies, pageReplies());
    await page.pass(31_000);
    assert.deepEqual([page.shown("printer-now"), page.shown("printer-start"), page.shown("printer-held"), page.shown("printer-guest")], [true, true, false, false], how);
  }
});

test("a Pause that couldn't reach the hub can be tapped again at once", async () => {
  const page = await openPage({ features: { printer: true }, replies: pageReplies() });
  await page.open("workshop/print");
  for (const path of ["POST /api/printer/pause", "/api/printer", "/api/printer/files", "/api/printer/prints", "/api/printer/watch"]) page.replies[path] = offline;
  await page.click("printer-pause");
  assert.deepEqual([page.text("printer-status"), page.byId("printer-pause").disabled], ["Couldn't reach the API.", false]);
});

test("damaged lists of sliced files and past prints are said as that, never as none yet, and no file can be sent to a list that can't take it", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer/files": { files: [], damaged: true }, "/api/printer/prints": { hours: 0, prints: [], damaged: true } } });
  await page.open("workshop/print");
  assert.deepEqual([page.text("printer-files-failed"), page.shown("printer-files-none"), page.byId("printer-file").disabled], [filesDamagedWords, false, true]);
  assert.deepEqual([page.text("printer-past-failed"), page.shown("printer-past-none"), page.shown("printer-past-hours")], [pastDamagedWords, false, false]);
  assert.deepEqual([isFilesReply({ files: [], damaged: "yes" }), isPastReply({ hours: 0, prints: [], damaged: "yes" })], [false, false]);
  page.replies["/api/printer/prints"] = { hours: 3, prints: [], damaged: true };
  await page.pass(31_000);
  assert.equal(page.shown("printer-past-hours"), false, "hours counted from a list that can't be read aren't all of them");
  page.replies["/api/printer/files"] = { files: [] };
  page.replies["/api/printer/prints"] = { hours: 0, prints: [] };
  await page.pass(31_000);
  assert.deepEqual([page.shown("printer-files-failed"), page.shown("printer-files-none"), page.byId("printer-file").disabled, page.shown("printer-past-none")], [false, true, false, true]);
  /** @type {(reply: Response) => void} */
  let answer = () => {};
  page.replies["POST /api/printer/files"] = () => new Promise((done) => (answer = done));
  const input = page.byId("printer-file");
  input.files = [new File(["x"], "hook.gcode.3mf")];
  input.dispatchEvent(pageEvent("change"));
  await page.pass(31_000);
  assert.equal(input.disabled, true, "still on its way, however often the list's read");
  answer(replied(409, { error: "no room" }));
  await page.settle();
  assert.equal(input.disabled, false);
});

test("a reading that isn't live never says when the print will be done: it says when the printer, or the hub, was last heard from", async () => {
  const off = { ...good, at: "2026-12-14T11:30:00.000Z", live: false, why: { kind: "unreachable", line: "The printer isn't answering", settings: [] } };
  const printing = { ...good.printer, state: "printing", lastReportAt: "2026-12-14T08:05:00.000Z" };
  assert.equal(printerCardView({ ...off, printer: printing }).done, "Last heard from it at 08:05");
  assert.equal(printerCardView({ ...off, printer: { ...printing, lastReportAt: "2026-12-13T21:10:00.000Z" } }).done, "Last heard from it at 21:10 on 13 Dec");
  assert.equal(printerCardView({ ...off, printer: { ...printing, state: "finished", word: "Finished" }, endedClock: "08:01" }).done, "Finished at 08:01");
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("workshop/print");
  assert.match(page.text("printer-done"), /^Done at /);
  page.replies["/api/printer"] = offline;
  await page.pass(31_000);
  assert.match(page.text("printer-done"), /^As it was at \d\d:\d\d( on \d+ [A-Z][a-z]+)?$/);
  assert.doesNotMatch(page.text("printer-power-now"), /now$/);
  page.replies["/api/printer"] = pageReplies()["/api/printer"];
  await page.pass(31_000);
  assert.match(page.text("printer-done"), /^Done at /);
});

test("a tap the hub never answers is given up on and says to look at the printer, and a start whose answer was lost is never said not to have started", async () => {
  const hangs = (/** @type {any} */ _ask, /** @type {AbortSignal} */ signal) => new Promise((_done, refuse) => signal.addEventListener("abort", () => refuse(signal.reason)));
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/printer/pause": hangs } });
  await page.open("workshop/print");
  await page.click("printer-pause");
  assert.equal(page.byId("printer-pause").disabled, true);
  await page.pass(tapWaitMs + 100);
  assert.deepEqual([page.text("printer-status"), page.byId("printer-pause").disabled], [noAnswerWords, false]);
  const idle = { ...good, printer: { ...good.printer, state: "idle", word: "Idle" } };
  const ready = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": idle, "/api/printer/timing": replied(404, {}), "POST /api/printer/start/ask": { challenge: "0123456789abcdef0123456789abcdef", question: "Is the plate clear?", file: "Hallway hook", plate: 1, minutes: 91, grams: 12.3, filament: "PLA", options: "Bed levelling on", check: null }, "POST /api/printer/start": offline } });
  await ready.open("workshop/print");
  await ready.click(ready.byId("printer-files").querySelector(".printer-plate-print"));
  await ready.click("printer-sheet-yes");
  assert.equal(ready.text("printer-status"), startLostWords);
});

test("a print that's finished keeps when it ended while the hub's away, one the printer's never spoken of says nothing, and a start is left as long as it takes", async () => {
  const off = { ...good, at: "2026-12-14T11:30:00.000Z", live: false, why: { kind: "unreachable", line: "The printer isn't answering", settings: [] } };
  assert.equal(printerCardView({ ...off, printer: { ...good.printer, state: "printing", lastReportAt: null } }).done, "");
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": { ...good, printer: { ...good.printer, state: "finished", word: "Finished" }, endedClock: "08:01" } } });
  await page.open("workshop/print");
  assert.equal(page.text("printer-done"), "Finished at 08:01");
  page.replies["/api/printer"] = offline;
  await page.pass(31_000);
  assert.match(page.text("printer-done"), /^Finished at 08:01 · as it was at \d\d:\d\d/);
  assert.equal(page.text("printer-live"), lastKnownWords);
  const never = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": offline } });
  await never.open("workshop/print");
  assert.deepEqual([never.text("printer-live"), never.shown("printer-done") && never.text("printer-done") !== ""], ["", false], "never read, so nothing's last known");
  const idle = { ...good, printer: { ...good.printer, state: "idle", word: "Idle" } };
  const hangs = (/** @type {any} */ _ask, /** @type {AbortSignal | null | undefined} */ signal) => new Promise((_done, refuse) => signal?.addEventListener("abort", () => refuse(signal.reason)));
  const ready = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": idle, "/api/printer/timing": replied(404, {}), "POST /api/printer/start/ask": { challenge: "0123456789abcdef0123456789abcdef", question: "Is the plate clear?", file: "Hallway hook", plate: 1, minutes: 91, grams: 12.3, filament: "PLA", options: "Bed levelling on", check: null }, "POST /api/printer/start": hangs } });
  await ready.open("workshop/print");
  await ready.click(ready.byId("printer-files").querySelector(".printer-plate-print"));
  await ready.click("printer-sheet-yes");
  const sending = ready.text("printer-status");
  await ready.pass(startWaitMs - 1_000, 10_000);
  assert.deepEqual([ready.text("printer-status"), ready.byId("printer-sheet").open], [sending, true], "a big file takes as long as it takes");
  await ready.pass(2_000);
  assert.equal(ready.text("printer-status"), startLostWords, "but not for ever");
  const quiet = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": { ...idle, endedClock: null } } });
  await quiet.open("workshop/print");
  assert.equal(quiet.shown("printer-done"), false);
  quiet.replies["/api/printer"] = offline;
  await quiet.pass(31_000);
  assert.deepEqual([quiet.shown("printer-done"), /^As it was at/.test(quiet.text("printer-done"))], [true, true], "one that wasn't printing says how old it is too");
});

test("a print that's slow to start never shuts or deadens the question he opens after it", async () => {
  const idle = { ...good, printer: { ...good.printer, state: "idle", word: "Idle" } };
  /** @type {((reply: unknown) => void) | null} */
  let started = null;
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "/api/printer": idle, "/api/printer/timing": replied(404, {}), "POST /api/printer/stop": { sent: true, sure: true, card: null }, "POST /api/printer/start/ask": { challenge: "0123456789abcdef0123456789abcdef", question: "Is the plate clear?", file: "Hallway hook", plate: 1, minutes: 91, grams: 12.3, filament: "PLA", options: "Bed levelling on", check: null }, "POST /api/printer/start": () => new Promise((done) => (started = done)) } });
  await page.open("workshop/print");
  await page.click(page.byId("printer-files").querySelector(".printer-plate-print"));
  await page.click("printer-sheet-yes");
  assert.equal(page.byId("printer-sheet-yes").disabled, true, "one tap, one start");
  page.byId("printer-sheet").close();
  await page.settle();
  await page.click("printer-held-stop");
  assert.deepEqual([page.text("printer-sheet-title"), page.byId("printer-sheet-yes").disabled], [stopAsk.title, false]);
  /** @type {any} */ (started)({ sent: true, sure: true, card: null });
  await page.settle();
  assert.deepEqual([page.byId("printer-sheet").open, page.text("printer-sheet-title")], [true, stopAsk.title]);
  await page.click("printer-sheet-yes");
  assert.deepEqual([page.asked("/api/printer/stop", "POST"), page.byId("printer-sheet").open], [1, false]);
});

test("a past print's picture or a plate's that can't be got leaves no broken one, in the list or in its sheet", async () => {
  const page = await openPage({ features: featuresOf("all"), replies: pageReplies() });
  await page.open("workshop/print");
  const fail = (/** @type {string} */ id) => {
    const pictures = page.byId(id).querySelectorAll("img");
    assert.ok(pictures.length > 0, id);
    for (const one of pictures) one.dispatchEvent(pageEvent("error"));
    assert.equal(page.byId(id).querySelectorAll("img").length, 0, id);
  };
  fail("printer-past");
  fail("printer-files");
  await page.click(page.byId("printer-past").querySelectorAll("button")[0]);
  fail("printer-past-picture");
});
