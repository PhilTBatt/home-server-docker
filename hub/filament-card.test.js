// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { boxWords, damagedWords, emptyWords, fieldsOf, filamentEveryMs, filamentView, gramsWords, isFilamentReply, lowWords, outWords, spoolRow, suggestion, useWords, whereChoices, whereOf } from "./filament-card.js";
import { pageReplies } from "./page-replies.js";
import { cardRules, guestCards, pages, sheets } from "./sections.js";

const good = pageReplies()["/api/filament"];
const [white, petg, red] = good.spools;
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("./filament-card.js", import.meta.url), "utf8");
const typed = { type: "PLA", name: "White", hex: "#ffffff", brand: "Bambu Basic", price: "18", bought: "2026-12-28", shop: "3DJake", gramsNew: "1000", gramsLeft: "640.5" };

test("the Filament card is on the Workshop page's Filament tab with Upkeep under it, only with the printer on, hidden from guests, with a sheet of its own, and reads once a minute", () => {
  const page = pages.find((one) => one.id === "workshop");
  assert.deepEqual(page?.views.find((view) => view.id === "filament")?.cards, ["filament-card", "upkeep-card"]);
  assert.deepEqual([cardRules["filament-card"]({ printer: true }), cardRules["filament-card"]({}), guestCards.includes("filament-card"), sheets.includes("filament-sheet"), filamentEveryMs], [true, false, true, true, 60_000]);
  assert.deepEqual(wiringProblems("filament-card", "printer", "loadFilament"), []);
  const section = /<section id="filament-card"[\s\S]*?\n        <\/section>\n/.exec(html)?.[0] ?? "";
  for (const id of ["filament-count", "filament-guest", "filament-damaged", "filament-box", "filament-suggest", "filament-suggest-words", "filament-suggest-yes", "filament-empty", "filament-rows", "filament-low", "filament-add", "filament-status", "filament-sheet", "filament-sheet-title", "filament-form", "filament-type", "filament-brand", "filament-colour-name", "filament-colour-hex", "filament-grams-new", "filament-grams-left", "filament-own", "filament-price", "filament-bought", "filament-shop", "filament-where", "filament-limit", "filament-sheet-status", "filament-save", "filament-remove", "filament-uses-head", "filament-uses"]) assert.equal(section.split(`id="${id}"`).length, 2, id);
  assert.ok(html.indexOf('id="view-workshop-filament"') < html.indexOf('id="filament-card"') && html.indexOf('id="filament-card"') < html.indexOf('id="upkeep-card"') && html.indexOf('id="upkeep-card"') < html.indexOf('id="view-workshop-log"'));
});

test("the card takes only the hub's own reply: ids, plain words, hex colours and known places", () => {
  assert.equal(isFilamentReply(good), true);
  assert.equal(isFilamentReply({ ...good, guest: true, spools: [], positions: [], box: null, types: [] }), true);
  for (const bad of [null, [], { ...good, damaged: "no" }, { ...good, guest: false }, { ...good, spools: "none" }, { ...good, lowGrams: -1 }, { ...good, box: { ...good.box, state: "wet" } }, { ...good, positions: [{ ...good.positions[0], at: "tray" }] }, { ...good, types: [{ ...good.types[0], type: "<b>" }] }]) assert.equal(isFilamentReply(bad), false, JSON.stringify(bad).slice(0, 80));
  for (const bad of [{ id: "../x" }, { type: "PLA\u200b" }, { colour: { name: "White", hex: "white" } }, { colour: { name: "<i>", hex: "#FFFFFF" } }, { brand: "a\u202eb" }, { gramsLeft: -1 }, { on: "printer" }, { boxed: "yes" }, { printerPercent: 140 }, { uses: [{ ...white.uses[0], why: "magic" }] }, { since: "a while" }]) assert.equal(isFilamentReply({ ...good, spools: [{ ...white, ...bad }] }), false, JSON.stringify(bad));
});

test("each spool shows grams left, where it is and for how long, with the printer's own percent beside the hub's grams and never one made from the other", () => {
  assert.deepEqual(spoolRow(white, good.positions, 250), { id: "0000000a", hex: "#FFFFFF", title: "White PLA · Bambu Basic", meta: "641 g left of 1 kg · the printer says 63% · on the printer · out for 3 hours", chip: "Loaded", tone: "ok" });
  assert.deepEqual(spoolRow(petg, good.positions, 250), { id: "0000000b", hex: "#161616", title: "Black PETG", meta: "120 g left of 1 kg · out of the box · out for 9 days", chip: "Dry it", tone: "bad" });
  assert.deepEqual(spoolRow(red, good.positions, 250), { id: "0000000c", hex: "#C12E1F", title: "Red PLA · eSun", meta: "1 kg left of 1 kg · in the box", chip: "", tone: "quiet" });
  assert.deepEqual([spoolRow({ ...red, gramsLeft: 100 }, [], 250).chip, spoolRow({ ...red, gramsLeft: 0 }, [], 250).chip, spoolRow({ ...white, on: "ams-0-2" }, [{ ...good.positions[0], at: "ams-0-2", label: "AMS slot 3" }], 250).meta], ["Low", "Empty", "641 g left of 1 kg · the printer says 63% · on the printer (AMS slot 3) · out for 3 hours"]);
  assert.doesNotMatch(spoolRow({ ...white, printerPercent: null }, good.positions, 250).meta, /%/);
  assert.deepEqual([gramsWords(1640.5), gramsWords(999.6), gramsWords(0), outWords(20), outWords(60), outWords(47 * 60), outWords(48 * 60)], ["1.64 kg", "1000 g", "0 g", "out for under an hour", "out for 1 hour", "out for 47 hours", "out for 2 days"]);
});

test("the head counts the spools, the box line gives its humidity and temperature or says there's no sensor, and empty, damaged and guest states each say so", () => {
  const view = filamentView(good);
  assert.deepEqual([view.guest, view.count, view.box, view.empty, view.damaged, view.rows.length, view.suggest], [false, "3 spools · 1.76 kg", "Filament box: 17% humidity, 21.5°C. Dry enough (20% or under).", "", "", 3, null]);
  assert.equal(boxWords({ ...good.box, state: "no sensor", humidity: null, temp: null, line: "No sensor in the filament box yet, so the hub only counts how long each spool has been out" }), "No sensor in the filament box yet, so the hub only counts how long each spool has been out");
  assert.equal(boxWords({ ...good.box, state: "damp", humidity: 44.6, temp: null, line: "Over 20%: time to dry the desiccant or the spools if it stays there" }), "Filament box: 45% humidity. Over 20%: time to dry the desiccant or the spools if it stays there.");
  assert.deepEqual([filamentView({ ...good, spools: [], types: [] }).empty, filamentView({ ...good, spools: [], types: [], damaged: true }).empty, filamentView({ ...good, damaged: true }).damaged], [emptyWords, "", damagedWords]);
  assert.deepEqual(filamentView({ ...good, guest: true, spools: [], positions: [], box: null, types: [] }), { guest: true, count: "", box: "", empty: "", damaged: "", low: [], rows: [], suggest: null });
});

test("running low says how much is left and what the deal watcher is given, or what's missing for it to know what's cheap", () => {
  assert.deepEqual(lowWords(good), ["PETG is running low: 120 g left. Give a PETG spool the price you paid and the deal watcher can look for a cheap one."]);
  assert.deepEqual(lowWords({ ...good, types: [{ ...good.types[1], low: true, grams: 90 }] }), ["PLA is running low: 90 g left. The deal watcher is handed a search for it, with £16.00 a kilo as the guide (what you've paid)."]);
  assert.deepEqual(lowWords({ ...good, deals: false }), ["PETG is running low: 120 g left."]);
});

test("a match is offered only when the hub suggests one, in words that name the spool, and the choices for where a spool is follow what the printer has", () => {
  assert.equal(suggestion(good), null);
  const offered = { ...good, positions: [{ ...good.positions[0], spool: null, suggest: "0000000c" }] };
  assert.deepEqual(suggestion(offered), { at: "external", spool: "0000000c", words: "The printer says PLA is in the spool holder, and one spool matches its colour: Red PLA. Is that the one?" });
  assert.equal(suggestion({ ...offered, positions: [{ ...offered.positions[0], suggest: "0000000f" }] }), null);
  assert.deepEqual(whereChoices(red, good.positions), [{ value: "box", label: "In the box" }, { value: "out", label: "Out of the box" }, { value: "external", label: "On the printer now" }]);
  assert.deepEqual(whereChoices(null, []).map((one) => one.value), ["box", "out", "external"]);
  assert.deepEqual(whereChoices(red, [good.positions[0], { ...good.positions[0], at: "ams-0-0", label: "AMS slot 1" }]).map((one) => one.label), ["In the box", "Out of the box", "On the printer now: The spool holder", "On the printer now: AMS slot 1"]);
  assert.deepEqual([whereOf(null), whereOf(red), whereOf(petg), whereOf(white)], ["box", "box", "out", "external"]);
});

test("what's typed in the sheet is checked before it's sent, grams default to a kilo and to full, and a price in pounds goes as whole pence", () => {
  assert.deepEqual(fieldsOf(typed), { ok: true, fields: { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: "Bambu Basic", pricePence: 1800, bought: "2026-12-28", shop: "3DJake", gramsNew: 1000, gramsLeft: 640.5 } });
  assert.deepEqual(fieldsOf({ ...typed, brand: " ", price: "", bought: "", shop: "", gramsNew: "", gramsLeft: "" }), { ok: true, fields: { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: null, pricePence: null, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000 } });
  assert.equal(/** @type {{ fields: { pricePence: number } }} */ (fieldsOf({ ...typed, price: "15.30" })).fields.pricePence, 1530);
  for (const [bad, says] of /** @type {const} */ ([[{ type: "" }, /type/], [{ name: "<b>" }, /colour/], [{ hex: "red" }, /Pick the colour/], [{ brand: "x".repeat(41) }, /brand/], [{ price: "-1" }, /price/], [{ bought: "soon" }, /day you bought/], [{ gramsNew: "0" }, /Grams when new/], [{ gramsLeft: "1001" }, /Grams left/]])) {
    const read = fieldsOf({ ...typed, ...bad });
    assert.ok(!read.ok && says.test(read.says), JSON.stringify(bad));
  }
});

test("a spool's history says what each print took and what it cost, a by-hand change, and a print whose grams weren't known", () => {
  assert.deepEqual(white.uses.map(useWords), ["22 Dec: a print took 12.3 g (22p), leaving 641 g", "21 Dec: set by hand to 653 g"].map((line, index) => line.replace(/^\d+ \w+/, new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(white.uses[index].at)))));
  assert.match(useWords({ ...white.uses[0], why: "not known", grams: null, pence: null }), /a print whose grams the hub didn't know, so the count was left alone$/);
  assert.match(useWords({ ...white.uses[0], why: "part print", grams: 40, pence: 450 }), /part of a print took 40 g \(£4\.50\), leaving 641 g$/);
});

test("the card is drawn with textContent, never works out a percent, and only reads the stock and changes the spool that's open", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(script, /gramsLeft \/ |\/ (spool\.)?gramsNew/);
  assert.deepEqual([...script.matchAll(/(?:fetch|send)\(([`"][^,)]*)/g)].map((one) => one[1]), ['"/api/filament"', "`/api/filament/spools/${id}/box`", "`/api/filament/spools/${id}/on`", '"/api/filament/spools"', "`/api/filament/spools/${editing}`", "`/api/filament/spools/${editing}`"]);
  assert.match(script, /if \(editing === null \|\| !idPattern\.test\(editing\)\) return;/);
});
