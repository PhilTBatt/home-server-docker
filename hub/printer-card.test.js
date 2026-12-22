// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { pageReplies } from "./page-replies.js";
import { canRows, checkingWords, filamentRows, isPrinterReply, leftWords, notTriedWords, printerCardView, printerEveryMs, trustAsk } from "./printer-card.js";
import { cardRules, guestCards, pages } from "./sections.js";

const good = pageReplies()["/api/printer"];
const unknown = { state: "unknown", why: null };
const noCan = { watch: unknown, light: unknown, control: unknown, speed: unknown, start: unknown };
const waiting = { at: good.at, live: false, why: { kind: "settings", line: "Waiting for PRINTER_HOST, PRINTER_ACCESS_CODE in api/.env", settings: ["PRINTER_HOST", "PRINTER_ACCESS_CODE"] }, trust: "none", named: null, printer: null, can: noCan, plate: null };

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
  assert.deepEqual(page?.views[0].cards, ["printlist-card", "printer-card"]);
  assert.deepEqual([cardRules["printer-card"]({ printer: true }), cardRules["printer-card"]({}), guestCards.includes("printer-card")], [true, false, true]);
  assert.deepEqual(wiringProblems("printer-card", "printer", "loadPrinter"), []);
  assert.equal(printerEveryMs, 5_000);
  const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");
  const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
  assert.doesNotMatch(card, /innerHTML|insertAdjacentHTML|outerHTML/);
  assert.match(card, /link\.rel = "noopener noreferrer";/);
  assert.match(card, /fetch\("\/api\/printer\/trust", \{ method: "POST"/);
  assert.match(card, /part\("printer-trust"\)\.addEventListener\("click", \(\) => askFirst\(sheets, part\("printer-trust"\), trustAsk, trustAgain\)\);/, "trusting again always goes through the sheet first");
  const section = /<section id="printer-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["printer-live", "printer-guest", "printer-not", "printer-not-line", "printer-trust", "printer-now", "printer-word", "printer-percent", "printer-stage", "printer-done", "printer-file", "printer-layers", "printer-bar", "printer-bar-fill", "printer-errors", "printer-temps", "printer-filament", "printer-filament-none", "printer-controls", "printer-can", "printer-firmware", "printer-status", "printer-sheet", "printer-sheet-title", "printer-sheet-words", "printer-sheet-yes"]) assert.ok(section.includes(`id="${id}"`) && card.includes(`"${id}"`) || id === "printer-controls" && section.includes(`id="${id}"`), id);
});
