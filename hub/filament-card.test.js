// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { wiringProblems } from "./card-wiring.js";
import { boxWords, damagedWords, emptyWords, fieldsOf, filamentEveryMs, filamentView, gramsWords, isFilamentReply, leaveUncounted, lowWords, missedView, outWords, spoolRow, suggestion, useWords, whereChoices, whereOf } from "./filament-card.js";
import { pageEvent } from "./page-dom.js";
import { featuresOf, pageReplies } from "./page-replies.js";
import { offline, openPage, replied } from "./page-rig.js";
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
  for (const id of ["filament-count", "filament-guest", "filament-damaged", "filament-box", "filament-suggest", "filament-suggest-words", "filament-suggest-yes", "filament-missed", "filament-missed-words", "filament-missed-spool", "filament-missed-save", "filament-empty", "filament-rows", "filament-low", "filament-add", "filament-status", "filament-sheet", "filament-sheet-title", "filament-form", "filament-type", "filament-brand", "filament-colour-name", "filament-colour-hex", "filament-grams-new", "filament-grams-left", "filament-own", "filament-price", "filament-bought", "filament-shop", "filament-where", "filament-limit", "filament-sheet-status", "filament-save", "filament-remove", "filament-uses-head", "filament-uses"]) assert.equal(section.split(`id="${id}"`).length, 2, id);
  assert.ok(html.indexOf('id="view-workshop-filament"') < html.indexOf('id="filament-card"') && html.indexOf('id="filament-card"') < html.indexOf('id="upkeep-card"') && html.indexOf('id="upkeep-card"') < html.indexOf('id="view-workshop-log"'));
});

test("the card takes only the hub's own reply: ids, plain words, hex colours and known places", () => {
  assert.equal(isFilamentReply(good), true);
  assert.equal(isFilamentReply({ ...good, guest: true, spools: [], positions: [], box: null, types: [] }), true);
  for (const bad of [null, [], { ...good, damaged: "no" }, { ...good, guest: false }, { ...good, spools: "none" }, { ...good, lowGrams: -1 }, { ...good, box: { ...good.box, state: "wet" } }, { ...good, positions: [{ ...good.positions[0], at: "tray" }] }, { ...good, types: [{ ...good.types[0], type: "<b>" }] }, { ...good, uncounted: undefined }, { ...good, uncounted: [{ print: "../x", at: white.since, grams: 5, why: "print" }] }]) assert.equal(isFilamentReply(bad), false, JSON.stringify(bad).slice(0, 80));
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
  assert.deepEqual(filamentView({ ...good, guest: true, spools: [], positions: [], box: null, types: [] }), { guest: true, count: "", box: "", empty: "", damaged: "", low: [], rows: [], suggest: null, missed: null });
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
  for (const [bad, says] of /** @type {const} */ ([[{ type: "" }, /type/], [{ name: "<b>" }, /colour/], [{ hex: "red" }, /Pick the colour/], [{ brand: "x".repeat(41) }, /brand/], [{ price: "-1" }, /price/], [{ bought: "soon" }, /day you bought/], [{ gramsNew: "0" }, /Grams when new/], [{ gramsNew: "1", gramsLeft: "1" }, /in grams, from 50 to 10000: a 1 kg spool is 1000/], [{ gramsNew: "49", gramsLeft: "" }, /Grams when new/], [{ gramsLeft: "1001" }, /Grams left/]])) {
    const read = fieldsOf({ ...typed, ...bad });
    assert.ok(!read.ok && says.test(read.says), JSON.stringify(bad));
  }
});

test("a print no spool was counted for is said on the card with its spools to pick from, one print at a time, and never to a guest, on a damaged list or with no spools", () => {
  assert.equal(missedView(good), null);
  const at = "2026-12-22T14:05:00.000Z";
  const missed = { ...good, uncounted: [{ print: "0123456789ab", at, grams: 80, why: "print" }] };
  assert.equal(isFilamentReply(missed), true);
  assert.deepEqual(missedView(missed), { print: "0123456789ab", words: "The print that ended on 22 Dec at 14:05 (80 g) went uncounted: the hub couldn't tell which spool it came off.", choices: [{ value: "", label: "Pick the spool" }, { value: "0000000a", label: "White PLA · Bambu Basic, 641 g left" }, { value: "0000000b", label: "Black PETG, 120 g left" }, { value: "0000000c", label: "Red PLA · eSun, 1 kg left" }, { value: leaveUncounted, label: "Leave it uncounted" }] });
  const more = missedView({ ...missed, uncounted: [{ print: "0123456789ac", at, grams: null, why: "not known" }, ...missed.uncounted, ...missed.uncounted] });
  assert.match(more?.words ?? "", /\(grams not known\) went uncounted: .* 2 more are waiting after it\.$/);
  assert.deepEqual([missedView({ ...missed, spools: [] }), missedView({ ...missed, damaged: true }), filamentView({ ...missed, guest: true }).missed], [null, null, null]);
});

/**
 * @param {Record<string, any>} [stock]
 * @param {Record<string, unknown>} [more]
 */
async function filamentPage(stock = good, more = {}) {
  const page = await openPage({ features: { ...featuresOf("few"), printer: true }, replies: { ...pageReplies(), "/api/filament": stock, ...more } });
  await page.open("workshop/filament");
  return page;
}

test("picking the spool sends only that print and that spool, or none to leave it, and a pick half made isn't lost when the card reads again", async () => {
  const missed = { ...good, uncounted: [{ print: "0123456789ab", at: white.since, grams: 80, why: "print" }] };
  const page = await filamentPage(missed, { "POST /api/filament/prints/0123456789ab/spool": { spool: white, filament: good } });
  assert.equal(page.shown("filament-missed"), true);
  await page.click("filament-missed-save");
  const posts = () => page.asks.filter((one) => one.method === "POST" && one.path.startsWith("/api/filament"));
  assert.deepEqual([page.text("filament-status"), posts().length], ["Pick the spool that print came off, or Leave it uncounted.", 0]);
  page.byId("filament-missed-spool").value = "0000000c";
  await page.pass(filamentEveryMs);
  assert.equal(page.byId("filament-missed-spool").value, "0000000c");
  page.replies["/api/filament"] = good;
  await page.click("filament-missed-save");
  assert.deepEqual(posts().map((one) => [one.path, one.body]), [["/api/filament/prints/0123456789ab/spool", { spool: "0000000c" }]]);
  assert.deepEqual([page.shown("filament-missed"), page.text("filament-status")], [false, "Counted: that print is on the spool's history now."]);
});

test("saving a spool's sheet sends its grams only when that box was changed, so a print that finished meanwhile isn't undone", async () => {
  const page = await filamentPage(good, { "PUT /api/filament/spools/0000000a": { spool: white, filament: good } });
  const sent = async () => {
    page.byId("filament-form").dispatchEvent(pageEvent("submit"));
    await page.settle();
    return page.asks.filter((one) => one.method === "PUT").at(-1)?.body;
  };
  await page.click(page.byId("filament-rows").querySelector("button"));
  page.byId("filament-price").value = "15.00";
  const { gramsLeft: _left, ...rest } = /** @type {{ fields: Record<string, unknown> }} */ (fieldsOf({ ...typed, price: "15", gramsLeft: "640.5" })).fields;
  assert.deepEqual(await sent(), rest);
  await page.click(page.byId("filament-rows").querySelector("button"));
  page.byId("filament-grams-left").value = "600";
  assert.equal(/** @type {any} */ (await sent())?.gramsLeft, 600);
});

test("a new spool that's kept is never said not to be, or added twice, when only where it is couldn't be", async () => {
  const added = { ...white, id: "0a0b0c0d", boxed: false, on: null };
  /** @type {() => void} */
  let lose = () => undefined;
  const page = await openPage({ features: featuresOf("all"), replies: { ...pageReplies(), "POST /api/filament/spools": replied(201, { spool: added }), [`POST /api/filament/spools/${added.id}/box`]: () => new Promise((_done, refuse) => (lose = () => refuse(new TypeError("Failed to fetch")))) } });
  await page.open("workshop/filament");
  await page.click("filament-add");
  page.byId("filament-colour-name").value = "Teal";
  page.byId("filament-where").value = "box";
  page.replies["/api/filament"] = offline;
  page.byId("filament-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  await page.back();
  lose();
  await page.settle();
  assert.deepEqual([page.byId("filament-sheet").open, page.text("filament-status")], [false, "Spool added, but where it is may not be saved. Couldn't reach the API. Open the spool to check."]);
  await page.pass(20);
  await page.click("filament-add");
  assert.deepEqual([page.byId("filament-colour-name").value, page.text("filament-sheet-status")], ["", ""], "it isn't half typed any more");
  await page.back();
  page.replies[`PUT /api/filament/spools/${white.id}`] = replied(200, { spool: white });
  page.replies[`POST /api/filament/spools/${white.id}/box`] = page.replies[`POST /api/filament/spools/${white.id}/on`] = offline;
  await page.click(page.byId("filament-rows").querySelector("button"));
  page.byId("filament-where").value = [...page.byId("filament-where").children].map((one) => one.value).find((one) => one !== page.byId("filament-where").value);
  page.byId("filament-form").dispatchEvent(pageEvent("submit"));
  await page.settle();
  assert.deepEqual([page.byId("filament-sheet").open, page.text("filament-sheet-status")], [true, "Couldn't reach the API."], "one that was there already stays up to try again");
});

test("a spool's history says what each print took and what it cost, a by-hand change, and a print whose grams weren't known", () => {
  assert.deepEqual(white.uses.map(useWords), ["22 Dec: a print took 12.3 g (22p), leaving 641 g", "21 Dec: set by hand to 653 g"].map((line, index) => line.replace(/^\d+ \w+/, new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", day: "numeric", month: "short" }).format(new Date(white.uses[index].at)))));
  assert.match(useWords({ ...white.uses[0], why: "not known", grams: null, pence: null }), /a print whose grams the hub didn't know, so the count was left alone$/);
  assert.match(useWords({ ...white.uses[0], why: "part print", grams: 40, pence: 450 }), /part of a print took 40 g \(£4\.50\), leaving 641 g$/);
});

test("the card is drawn with textContent, never works out a percent, and only reads the stock and changes the spool that's open", () => {
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.doesNotMatch(script, /gramsLeft \/ |\/ (spool\.)?gramsNew/);
  assert.deepEqual([...script.matchAll(/(?:fetch|send)\(([`"][^,)]*)/g)].map((one) => one[1]), ['"/api/filament"', "`/api/filament/spools/${id}/box`", "`/api/filament/spools/${id}/on`", '"/api/filament/spools"', "`/api/filament/spools/${id}`", "`/api/filament/spools/${id}`", "`/api/filament/prints/${print}/spool`"]);
  assert.match(script, /const id = editing;\n  if \(id === null \|\| !idPattern\.test\(id\)\) return;/);
});
