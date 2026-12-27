import assert from "node:assert/strict";
import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readConfig } from "../../config.js";
import { createPrintCosts } from "../printer/cost.js";
import type { PrintRecord } from "../printer/history.js";
import { boxBoard, climateStep, dampForMs, hourMs, outLimitHours, outLimitsHours } from "./climate.js";
import { createFilamentParts } from "./setup.js";
import { defaultDryHumidity, defaultLowGrams, filamentForms, readFilamentSettings } from "./settings.js";
import { createStock, mostSpools, penceFor, readEdit, readFields, readStock, shares, stockFileName, type Spool, type SpoolFields } from "./stock.js";
import { activePosition, filamentView, positionsOf } from "./view.js";
import type { PrinterView } from "../printer/state.js";
import { createBoards, type BoardRole } from "../sensors/boards.js";
import { createSensors } from "../sensors/sensors.js";

const start = Date.parse("2026-12-30T10:00:00.000Z");
const fewest = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };
const white: SpoolFields = { type: "PLA", colour: { name: "White", hex: "#FFFFFF" }, brand: "Bambu Basic", pricePence: 1800, bought: "2026-12-28", shop: "3DJake", gramsNew: 1000, gramsLeft: 1000 };
const black: SpoolFields = { ...white, colour: { name: "Black", hex: "#161616" }, pricePence: null, bought: null, shop: null };

async function stockIn(clock = { now: start }) {
  const dir = await mkdtemp(join(tmpdir(), "filament-"));
  let next = 0;
  const during: { print: { id: string; percent: number | null } | null } = { print: null };
  const stock = createStock({ file: join(dir, stockFileName), now: () => clock.now, newId: () => (++next).toString(16).padStart(8, "0"), printing: () => during.print });
  await stock.load();
  return { stock, dir, clock, during, file: join(dir, stockFileName) };
}

function spoolOf(more: Partial<Spool> = {}): Spool {
  return { id: "00000001", ...white, boxed: false, since: new Date(start).toISOString(), on: "external", toldOut: false, added: new Date(start).toISOString(), uses: [], ...more };
}

function printerWith(more: Partial<PrinterView>): PrinterView {
  return { state: "idle", word: "Idle", stage: null, percent: null, layer: null, layers: null, minutesLeft: null, doneAt: null, doneClock: null, nozzle: { now: null, target: null }, bed: { now: null, target: null }, heating: false, name: null, file: null, external: null, ams: [], light: null, speed: null, wifi: null, nozzleDiameter: null, firmware: null, errors: [], reports: 1, full: true, lastReportAt: null, updating: null, ...more };
}

test("a spool's fields are read strictly: grams default to a kilo, left never over new, a colour needs a name and a hex, and hidden characters are taken out", () => {
  assert.deepEqual(readFields({ type: "PETG", colour: { name: "Sky\u200b blue", hex: "#3a7bd5" } }), { type: "PETG", colour: { name: "Sky blue", hex: "#3A7BD5" }, brand: null, pricePence: null, bought: null, shop: null, gramsNew: 1000, gramsLeft: 1000 });
  assert.deepEqual(readFields(white), white);
  for (const bad of [{ ...white, gramsLeft: 1001 }, { ...white, type: "" }, { ...white, type: "PLA<script>" }, { ...white, colour: { name: "White", hex: "white" } }, { ...white, colour: { name: "White" } }, { ...white, pricePence: 18.5 }, { ...white, pricePence: -1 }, { ...white, bought: "28/12/2026" }, { ...white, bought: "2026-02-31" }, { ...white, gramsNew: 0 }, { ...white, gramsNew: 10_001 }, { ...white, extra: 1 }, { ...white, brand: "x".repeat(41) }, null, [], "PLA"]) assert.equal(readFields(bad), null, JSON.stringify(bad));
});

test("the stock is kept strictly on disk, mode 600: add, edit, by-hand grams, remove, full at the cap, and a damaged file refuses every change rather than being written over", async () => {
  const { stock, file, clock } = await stockIn();
  const added = await stock.add(white);
  assert.ok(added.ok);
  assert.deepEqual([added.value.id, added.value.boxed, added.value.on, added.value.gramsLeft, added.value.uses], ["00000001", true, null, 1000, []]);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  clock.now += 60_000;
  const edited = await stock.edit("00000001", { ...white, gramsLeft: 640.5, brand: "Bambu Matte" });
  assert.ok(edited.ok);
  assert.deepEqual([edited.value.gramsLeft, edited.value.brand, edited.value.uses], [640.5, "Bambu Matte", [{ at: new Date(clock.now).toISOString(), print: null, grams: null, left: 640.5, pence: null, why: "by hand" }]]);
  assert.deepEqual(await stock.edit("0000000f", white), { ok: false, why: "none" });
  assert.deepEqual(readStock(await readFile(file, "utf8"))?.spools.length, 1);
  assert.deepEqual(await stock.remove("00000001"), { ok: true, value: true });
  assert.deepEqual(stock.spools(), []);
  for (let index = 0; index < mostSpools; index++) assert.ok((await stock.add(white)).ok);
  assert.deepEqual(await stock.add(white), { ok: false, why: "full" });

  await writeFile(file, JSON.stringify({ v: 1, spools: [{ id: "00000001", surprise: true }], box: { wetSince: null, told: false }, runs: [] }));
  const again = createStock({ file });
  await again.load();
  assert.deepEqual([again.damaged(), again.spools(), await again.add(white)], [true, [], { ok: false, why: "damaged" }]);
  assert.match(await readFile(file, "utf8"), /surprise/);
  await again.forget();
  assert.deepEqual([again.damaged(), (await again.add(white)).ok], [false, true]);
});

test("a file with two spools on one position, a spool both boxed and on the printer, an unknown key or too many uses is refused whole", () => {
  const good = { v: 1, spools: [spoolOf()], box: { wetSince: null, told: false }, runs: [{ print: "0123456789ab", at: "external", legs: [{ spool: "00000001", at: "external", from: 0 }] }], uncounted: [] };
  assert.notEqual(readStock(JSON.stringify(good)), null);
  for (const bad of [{ ...good, spools: [spoolOf(), spoolOf({ id: "00000002" })] }, { ...good, spools: [spoolOf({ boxed: true })] }, { ...good, extra: 1 }, { ...good, spools: [{ ...spoolOf(), note: "x" }] }, { ...good, spools: [spoolOf(), spoolOf()] }, { ...good, runs: [{ print: "nope", at: null, legs: [] }] }, { ...good, runs: [{ print: "0123456789ab", at: null, legs: [{ spool: "00000001", at: "external", from: 101 }] }] }, { ...good, uncounted: [{ print: "0123456789ab", at: new Date(start).toISOString(), grams: 5, why: "by hand" }] }, { ...good, box: { wetSince: "yesterday", told: false } }, { ...good, v: 2 }]) assert.equal(readStock(JSON.stringify(bad)), null, JSON.stringify(bad).slice(0, 80));
  assert.equal(readStock("{"), null);
});

test("on the printer now: the spool comes out of the box, takes the place of whatever was there, and going back in the box takes it off", async () => {
  const { stock, clock } = await stockIn();
  await stock.add(white);
  await stock.add(black);
  clock.now += hourMs;
  const on = await stock.putOn("00000001", "external");
  assert.ok(on.ok);
  assert.deepEqual([on.value.on, on.value.boxed, on.value.since], ["external", false, new Date(clock.now).toISOString()]);
  clock.now += hourMs;
  await stock.putOn("00000002", "external");
  assert.deepEqual(stock.spools().map((one) => [one.id, one.on, one.boxed]), [["00000002", "external", false], ["00000001", null, false]]);
  assert.deepEqual(await stock.putOn("00000002", "ams-9-9"), { ok: false, why: "none" });
  const back = await stock.boxed("00000002", true);
  assert.ok(back.ok);
  assert.deepEqual([back.value.on, back.value.boxed], [null, true]);
  await stock.putOn("00000002", "external");
  const off = await stock.boxed("00000002", false);
  assert.ok(off.ok);
  assert.deepEqual([off.value.on, off.value.boxed], [null, false], "taking it off the printer and leaving it out");
});

test("a finished print's grams come off the spool that was loaded when it started, a stopped one's by its percent, and one with no known grams leaves the spool alone and says so", async () => {
  const { stock } = await stockIn();
  await stock.add(white);
  await stock.putOn("00000001", "external");
  await stock.started("0123456789ab", "external");
  assert.deepEqual(stock.spoolsOf("0123456789ab").map((one) => one.id), ["00000001"]);
  assert.deepEqual(await stock.ended({ id: "0123456789ab", result: "finished", grams: 12.34, percent: 100, filaments: [{ type: "PLA", colour: "#FFFFFF", grams: 12.34 }] }), [{ spool: "00000001", grams: 12.3, why: "print" }]);
  assert.deepEqual([stock.spools()[0].gramsLeft, stock.spools()[0].uses[0].pence, stock.costOf("0123456789ab")], [987.7, 22.1, 22.1]);
  assert.deepEqual(await stock.ended({ id: "0123456789ab", result: "finished", grams: 12.34, percent: 100, filaments: [] }), [], "never taken twice");
  assert.equal(stock.spools()[0].gramsLeft, 987.7);

  await stock.started("0123456789ac", null);
  assert.deepEqual(await stock.ended({ id: "0123456789ac", result: "stopped", grams: 100, percent: 40, filaments: [] }), [{ spool: "00000001", grams: 40, why: "part print" }]);
  await stock.started("0123456789ad", "external");
  assert.deepEqual(await stock.ended({ id: "0123456789ad", result: "finished", grams: null, percent: 100, filaments: [] }), [{ spool: "00000001", grams: null, why: "not known" }]);
  await stock.started("0123456789ae", "external");
  assert.deepEqual(await stock.ended({ id: "0123456789ae", result: "failed", grams: 50, percent: null, filaments: [] }), [{ spool: "00000001", grams: null, why: "not known" }]);
  await stock.started("0123456789af", "external");
  assert.deepEqual(await stock.ended({ id: "0123456789af", result: "unknown", grams: 50, percent: 80, filaments: [] }), [{ spool: "00000001", grams: null, why: "not known" }]);
  assert.deepEqual([stock.spools()[0].gramsLeft, stock.spools()[0].uses.map((use) => use.why), stock.costOf("0123456789ad"), stock.costOf("ffffffffffff")], [947.7, ["not known", "not known", "not known", "part print", "print"], null, null]);
  await stock.putOn("00000001", null);
  assert.deepEqual(await stock.ended({ id: "0123456789b0", result: "finished", grams: 9, percent: 100, filaments: [] }), [], "no spool was loaded, so nothing is guessed");
});

test("a spool put on during a print takes only what was printed from then on: the grams are split by the percent done at the swap, a print that stops early counts only as far as it got, and a swap at a percent nobody knows leaves both alone and says so", async () => {
  const { stock, during } = await stockIn();
  await stock.add({ ...white, gramsLeft: 60 });
  await stock.add({ ...white, brand: "eSun", pricePence: 1000 });
  const [old, fresh, id] = ["00000001", "00000002", "0123456789ab"];
  const swapped = async (print: string, percent: number | null) => {
    during.print = null;
    await stock.putOn(old, "external");
    await stock.started(print, "external");
    during.print = { id: print, percent };
    await stock.putOn(fresh, "external");
  };
  await swapped(id, 25);
  assert.deepEqual(await stock.ended({ id, result: "finished", grams: 200, percent: 100, filaments: [] }), [{ spool: old, grams: 50, why: "print" }, { spool: fresh, grams: 150, why: "print" }]);
  assert.deepEqual([stock.spools().map((one) => [one.id, one.gramsLeft, one.uses.length]), stock.costOf(id)], [[[fresh, 850, 1], [old, 10, 1]], 240]);
  assert.deepEqual(stock.spoolsOf(id).map((one) => one.id), [fresh, old]);

  await swapped("0123456789ac", 25);
  assert.deepEqual(await stock.ended({ id: "0123456789ac", result: "stopped", grams: 100, percent: 30, filaments: [] }), [{ spool: old, grams: 25, why: "part print" }, { spool: fresh, grams: 5, why: "part print" }]);
  await swapped("0123456789ad", null);
  assert.deepEqual(await stock.ended({ id: "0123456789ad", result: "finished", grams: 100, percent: 100, filaments: [] }), [{ spool: old, grams: null, why: "not known" }, { spool: fresh, grams: null, why: "not known" }]);
  assert.equal(stock.costOf("0123456789ad"), null);

  await swapped("0123456789ae", 40);
  during.print = { id: "0123456789ae", percent: 60 };
  await stock.putOn(old, "external");
  await stock.putOn(old, "external");
  assert.deepEqual(await stock.ended({ id: "0123456789ae", result: "finished", grams: 100, percent: 100, filaments: [] }), [{ spool: old, grams: 80, why: "print" }, { spool: fresh, grams: 20, why: "print" }], "the first one put back on");

  during.print = null;
  await stock.putOn(old, "external");
  during.print = { id: "0123456789b0", percent: 10 };
  await stock.putOn(fresh, "external");
  await stock.started("0123456789b0", "external");
  assert.deepEqual(await stock.ended({ id: "0123456789b0", result: "finished", grams: 10, percent: 100, filaments: [] }), [{ spool: old, grams: 1, why: "print" }, { spool: fresh, grams: 9, why: "print" }], "swapped before the hub had finished noting the start");

  await swapped("0123456789af", 40);
  await stock.remove(old);
  assert.deepEqual(await stock.ended({ id: "0123456789af", result: "finished", grams: 100, percent: 100, filaments: [] }), [{ spool: fresh, grams: 60, why: "print" }, { spool: fresh, grams: null, why: "not known" }], "the rest came off a spool that's gone, so the cost isn't known");
  assert.equal(stock.costOf("0123456789af"), null);
});

test("with no spool marked at the start the one marked during the print, or on when it ends, takes it all; with none ever marked it's kept as uncounted until a spool is picked for it or it's left", async () => {
  const { stock, during, file, clock } = await stockIn();
  await stock.add(white);
  const id = "00000001";
  await stock.started("0123456789ab", "external");
  during.print = { id: "0123456789ab", percent: 3 };
  await stock.putOn(id, "external");
  assert.deepEqual(await stock.ended({ id: "0123456789ab", result: "finished", grams: 80, percent: 100, filaments: [] }), [{ spool: id, grams: 80, why: "print" }]);
  assert.deepEqual([stock.spools()[0].gramsLeft, stock.costOf("0123456789ab"), stock.uncounted()], [920, 144, []]);

  during.print = null;
  assert.deepEqual(await stock.ended({ id: "0123456789ac", result: "stopped", grams: 40, percent: 50, filaments: [] }), [{ spool: id, grams: 20, why: "part print" }], "never seen starting, but one spool is on when it ends");

  const picked: string[] = [];
  stock.onCounted((print) => void picked.push(print));
  await stock.putOn(id, null);
  await stock.started("0123456789ad", "external");
  assert.deepEqual(await stock.ended({ id: "0123456789ad", result: "failed", grams: 100, percent: 30, filaments: [] }), []);
  await stock.ended({ id: "0123456789ae", result: "finished", grams: null, percent: 100, filaments: [] });
  const missed = [{ print: "0123456789ae", at: new Date(clock.now).toISOString(), grams: null, why: "not known" }, { print: "0123456789ad", at: new Date(clock.now).toISOString(), grams: 30, why: "part print" }];
  assert.deepEqual([stock.uncounted(), readStock(await readFile(file, "utf8"))?.uncounted], [missed, missed]);
  assert.deepEqual(await stock.ended({ id: "0123456789ad", result: "failed", grams: 100, percent: 30, filaments: [] }), []);
  assert.equal(stock.uncounted().length, 2, "listed once");
  assert.deepEqual([await stock.count("ffffffffffff", id), await stock.count("0123456789ad", "0000000f")], [{ ok: false, why: "none" }, { ok: false, why: "none" }]);
  const counted = await stock.count("0123456789ad", id);
  assert.ok(counted.ok);
  assert.deepEqual([counted.value?.gramsLeft, stock.costOf("0123456789ad"), stock.uncounted().map((one) => one.print), picked], [870, 54, ["0123456789ae"], ["0123456789ad"]]);
  assert.deepEqual([await stock.count("0123456789ae", null), stock.uncounted(), picked.length], [{ ok: true, value: null }, [], 1]);
});

test("a print in two colours takes each colour from the one loaded spool that matches it exactly, and a colour that fits none or two is left alone, always with a line that says so", () => {
  const spools = [spoolOf(), spoolOf({ id: "00000002", colour: { name: "Black", hex: "#161616" }, on: "ams-0-1" }), spoolOf({ id: "00000003", colour: { name: "Red", hex: "#FF0000" }, on: null })];
  const loaded = [{ spool: "00000001", at: "external", from: 0 }, { spool: "00000002", at: "ams-0-1", from: 0 }];
  const print = { id: "0123456789ab", result: "finished", grams: 30, percent: 100, filaments: [{ type: "pla", colour: "#ffffff", grams: 20 }, { type: "PLA", colour: "#161616", grams: 10 }] };
  assert.deepEqual(shares(print, spools, loaded, "external"), [{ spool: "00000001", grams: 20, why: "print" }, { spool: "00000002", grams: 10, why: "print" }]);
  const red = { ...print, filaments: [{ type: "PLA", colour: "#FFFFFF", grams: 20 }, { type: "PLA", colour: "#FF0000", grams: 10 }] };
  assert.deepEqual(shares(red, spools, loaded, "ams-0-1"), [{ spool: "00000001", grams: 20, why: "print" }, { spool: "00000002", grams: null, why: "not known" }]);
  assert.deepEqual(shares(red, spools, loaded, "external"), [{ spool: "00000001", grams: 20, why: "print" }, { spool: "00000001", grams: null, why: "not known" }], "half a print is never the whole cost");
  assert.deepEqual(shares(red, spools, loaded, null), [{ spool: "00000001", grams: 20, why: "print" }, { spool: "00000001", grams: null, why: "not known" }]);
  assert.deepEqual(shares(print, [spoolOf(), spoolOf({ id: "00000002", on: "ams-0-1" })], loaded, "external"), [{ spool: "00000001", grams: null, why: "not known" }], "two spools fit the white and none the black");
  assert.deepEqual(shares(print, spools, [{ spool: "00000001", at: "external", from: 0 }, { spool: "00000002", at: "external", from: 60 }], "external"), [{ spool: "00000001", grams: 20, why: "print" }, { spool: "00000002", grams: 10, why: "print" }], "a colour changed by hand part way");
  assert.deepEqual(shares({ ...print, filaments: [print.filaments[0], { ...print.filaments[0], colour: "#FF0000" }] }, [spools[0], spoolOf({ id: "00000004" }), spoolOf({ id: "00000003", colour: { name: "Red", hex: "#FF0000" } })], [{ spool: "00000001", at: "ams-0-0", from: 0 }, { spool: "00000003", at: "ams-0-1", from: 0 }, { spool: "00000004", at: "ams-0-0", from: 75 }], "ams-0-0"), [{ spool: "00000001", grams: 15, why: "print" }, { spool: "00000004", grams: 5, why: "print" }, { spool: "00000003", grams: 20, why: "print" }], "one colour's spool swapped for another the same");
  assert.equal(penceFor(250, { pricePence: 1800, gramsNew: 1000 }), 450);
  assert.equal(penceFor(250, { pricePence: null, gramsNew: 1000 }), null);
});

test("one mistyped spool never takes the card or the stock away: over £1000 a kilo no price per kilo is given, and a print's cost past anything the stock keeps isn't known", async () => {
  const { stock, file } = await stockIn();
  await stock.add({ ...white, gramsNew: 1, gramsLeft: 1 });
  await stock.putOn("00000001", "external");
  const view = filamentView(start, { spools: stock.spools(), uncounted: [], box: { wetSince: null, told: false }, reading: null, sensors: false, printer: null, damaged: false, dryHumidity: 20, lowGrams: 250, deals: false });
  assert.deepEqual([view.spools[0].perKg, view.types[0].guide], [null, null]);
  await stock.started("0123456789ab", "external");
  await stock.ended({ id: "0123456789ab", result: "finished", grams: 100, percent: 100, filaments: [] });
  assert.equal(stock.costOf("0123456789ab"), null);
  assert.notEqual(readStock(await readFile(file, "utf8")), null, "the file still reads after a restart");
});

test("saving a spool without its grams leaves the count as it is now, and only a sent number is a change by hand", async () => {
  const { stock } = await stockIn();
  await stock.add(white);
  await stock.putOn("00000001", "external");
  await stock.started("0123456789ab", "external");
  await stock.ended({ id: "0123456789ab", result: "finished", grams: 50, percent: 100, filaments: [] });
  const { gramsLeft: _left, ...rest } = white;
  const fields = readEdit({ ...rest, pricePence: 1500 });
  assert.ok(fields !== null && fields.gramsLeft === null);
  const saved = await stock.edit("00000001", fields);
  assert.ok(saved.ok);
  assert.deepEqual([saved.value.gramsLeft, saved.value.pricePence, saved.value.uses.map((use) => use.why)], [950, 1500, ["print"]]);
  assert.equal(readEdit({ ...white, gramsLeft: 0 })?.gramsLeft, 0);
  assert.equal(readEdit({ ...rest, type: "" }), null);
  const smaller = await stock.edit("00000001", { ...fields, gramsNew: 750 });
  assert.ok(smaller.ok);
  assert.deepEqual([smaller.value.gramsLeft, smaller.value.uses[0].why], [750, "by hand"], "never more left than the spool holds");
});

test("the printer's own percent is shown only for a tagged spool, never worked out, and a match is suggested only when exactly one spool fits the type and colour it reports", () => {
  const spools = [spoolOf({ on: null }), spoolOf({ id: "00000002", colour: { name: "Black", hex: "#161616" }, on: null })];
  const tagged = printerWith({ external: { type: "PLA", colour: "#FFFFFF", bambu: true, remain: 63, active: true } });
  assert.deepEqual(positionsOf(tagged, spools), [{ at: "external", label: "The spool holder", type: "PLA", colour: "#FFFFFF", printerPercent: 63, active: true, spool: null, suggest: "00000001" }]);
  assert.equal(activePosition(tagged), "external");
  const plain = printerWith({ external: { type: "PLA", colour: "#FFFFFF", bambu: false, remain: "unknown", active: false }, ams: [{ id: 0, trays: [{ slot: 2, empty: false, active: true, type: "PLA", colour: "#FFFFFF", bambu: true, remain: 40 }, { slot: 3, empty: true, active: false, type: null, colour: null, bambu: false, remain: "unknown" }] }] });
  assert.deepEqual(positionsOf(plain, [...spools, spoolOf({ id: "00000003", on: null })]).map((one) => [one.at, one.label, one.printerPercent, one.suggest]), [["external", "The spool holder", null, null], ["ams-0-2", "AMS slot 3", 40, null], ["ams-0-3", "AMS slot 4", null, null]]);
  assert.equal(activePosition(plain), "ams-0-2");
  assert.deepEqual(positionsOf(null, [spoolOf()]), [{ at: "external", label: "The spool holder", type: null, colour: null, printerPercent: null, active: false, spool: "00000001", suggest: null }]);
  const view = filamentView(start + 90 * 60_000, { spools: [spoolOf()], uncounted: [], box: { wetSince: null, told: false }, reading: null, sensors: false, printer: tagged, damaged: false, dryHumidity: 20, lowGrams: 250, deals: false });
  assert.deepEqual([view.spools[0].outMinutes, view.spools[0].printerPercent, view.spools[0].perKg, view.spools[0].gramsLeft, view.box?.state, "toldOut" in view.spools[0]], [90, 63, 18, 1000, "no sensor", false]);
  assert.doesNotMatch(JSON.stringify(view), /percentLeft|"percent":/);
});

test("the out-of-the-box limits are a small table for the types that soak up water, with none for PLA", () => {
  assert.deepEqual(["PLA", "PLA-CF", "PETG", "petg hf", "TPU 95A", "PA-CF", "Nylon", "PVA", "PC", "ABS", "PCTG"].map(outLimitHours), [null, null, 168, 168, 72, 24, 24, 24, 72, null, 168]);
  assert.ok(outLimitsHours.every((one) => one.hours >= 24));
});

test("drying pings come once per condition: a spool past its limit until it's back in the box, the box over the threshold for two hours until it drops, never from a stale reading or an empty box", () => {
  const petg = spoolOf({ type: "PETG", on: null });
  const boxedOne = spoolOf({ id: "00000002", boxed: true, on: null });
  const none = { wetSince: null, told: false };
  const reading = (at: number, humidity: number | null) => ({ at: new Date(at).toISOString(), humidity, temp: 21 });
  assert.deepEqual(climateStep(start + 167 * hourMs, [petg], none, null, 20).out, []);
  assert.deepEqual(climateStep(start + 168 * hourMs, [petg], none, null, 20).out.map((one) => one.id), ["00000001"]);
  assert.deepEqual(climateStep(start + 200 * hourMs, [{ ...petg, toldOut: true }], none, null, 20).out, []);
  assert.deepEqual(climateStep(start + 900 * hourMs, [spoolOf()], none, null, 20).out, [], "PLA has no limit");

  const wet = climateStep(start, [boxedOne], none, reading(start, 31), 20);
  assert.deepEqual([wet.box, wet.boxChanged, wet.damp], [{ wetSince: new Date(start).toISOString(), told: false }, true, false]);
  const still = climateStep(start + dampForMs - 1, [boxedOne], wet.box, reading(start + dampForMs - 1, 31), 20);
  assert.deepEqual([still.boxChanged, still.damp], [false, false]);
  const due = climateStep(start + dampForMs, [boxedOne], wet.box, reading(start + dampForMs, 25), 20);
  assert.deepEqual([due.box.told, due.boxChanged, due.damp], [true, true, true]);
  assert.deepEqual(climateStep(start + 2 * dampForMs, [boxedOne], due.box, reading(start + 2 * dampForMs, 60), 20).damp, false, "one ping until it clears");
  const dry = climateStep(start + 3 * dampForMs, [boxedOne], due.box, reading(start + 3 * dampForMs, 20), 20);
  assert.deepEqual([dry.box, dry.boxChanged], [none, true]);
  assert.deepEqual(climateStep(start + dampForMs, [boxedOne], wet.box, reading(start, 31), 20), { box: wet.box, boxChanged: false, damp: false, out: [] }, "a stale reading decides nothing");
  assert.deepEqual(climateStep(start + dampForMs, [boxedOne], wet.box, reading(start + dampForMs, null), 20).damp, false);
  assert.equal(climateStep(start + dampForMs, [spoolOf()], wet.box, reading(start + dampForMs, 31), 20).damp, false, "nothing is in the box");
});

test("the two numbers have defaults and are refused in words that never hold the value", () => {
  assert.deepEqual(readFilamentSettings({}), { settings: { dryHumidity: defaultDryHumidity, lowGrams: defaultLowGrams }, set: false, notAllowed: [] });
  assert.deepEqual([readConfig({ ...fewest }).filament, readConfig({ ...fewest, FILAMENT_LOW_GRAMS: "400" }).filament], [undefined, { dryHumidity: defaultDryHumidity, lowGrams: 400 }]);
  assert.throws(() => readConfig({ ...fewest, FILAMENT_DRY_HUMIDITY: "damp" }), /FILAMENT_DRY_HUMIDITY \(a whole number of percent/);
  assert.deepEqual(readFilamentSettings({ FILAMENT_DRY_HUMIDITY: "35", FILAMENT_LOW_GRAMS: "400" }).settings, { dryHumidity: 35, lowGrams: 400 });
  const bad = readFilamentSettings({ FILAMENT_DRY_HUMIDITY: "97", FILAMENT_LOW_GRAMS: "lots" });
  assert.deepEqual(bad.notAllowed, [filamentForms.FILAMENT_DRY_HUMIDITY, filamentForms.FILAMENT_LOW_GRAMS]);
  assert.doesNotMatch(bad.notAllowed.join(" "), /97|lots/);
});

test("the slot the printer drew from decides: with no spool marked on it the print is asked about, and a slot first seen part way counts", async () => {
  const { stock } = await stockIn();
  await stock.add(white);
  await stock.add(black);
  const [second, first] = stock.spools().map((one) => one.id);
  await stock.putOn(first, "ams-0-0");
  await stock.started("0123456789ab", "ams-0-1");
  assert.deepEqual(await stock.ended({ id: "0123456789ab", result: "finished", grams: 100, percent: 100, filaments: [] }, null), []);
  assert.deepEqual([stock.uncounted().map((one) => [one.print, one.grams]), stock.spools().every((one) => one.uses.length === 0)], [[["0123456789ab", 100]], true]);
  await stock.putOn(second, "ams-0-1");
  await stock.started("0123456789ac", null);
  await stock.seen("0123456789ac", "nowhere");
  await stock.seen("0123456789ac", "ams-0-1");
  await stock.seen("0123456789ac", "ams-0-0");
  assert.deepEqual(await stock.ended({ id: "0123456789ac", result: "finished", grams: 100, percent: 100, filaments: [] }, null), [{ spool: second, grams: 100, why: "print" }]);
  await stock.started("0123456789ad", null);
  assert.deepEqual(await stock.ended({ id: "0123456789ad", result: "finished", grams: 50, percent: 100, filaments: [] }, null), [], "two marked and no slot ever seen: asked, not guessed");
  assert.equal(stock.uncounted()[0].print, "0123456789ad");
});

test("the filament box is read by what the board is for, whatever its id: a gadget set up on the phone, the old board, or the old id added as something else", async () => {
  for (const [id, role, humidity] of [["filamentbox-1", "filament", 31], ["filament-box", "filament", 32], ["filament-box", "other", 33], ["room-window", "window", null]] as [string, BoardRole, number | null][]) {
    const dir = await mkdtemp(join(tmpdir(), "filament-box-"));
    const boards = createBoards({ file: join(dir, "sensor-boards.json") });
    await boards.load();
    await boards.add({ id, name: "Box", role }, new Date(start));
    const sensors = createSensors({ boards, file: null });
    assert.equal(sensors.take({ board: id, uptime: 1, readings: { temp: 21, humidity: humidity ?? 34 } }, new Date(start)), "taken");
    const parts = createFilamentParts({ settings: { dryHumidity: 20, lowGrams: 250 }, printer: { costs: createPrintCosts({ pencePerKwh: 27 }), link: null, prints: { current: () => null, onStart: () => undefined, onLayer: () => () => undefined, onEnd: () => undefined } as never }, sensors: { sensors }, shut: () => false, dir, dealsDir: null, now: () => start });
    await parts.ready();
    assert.deepEqual([parts.view().box?.humidity, parts.view().box?.state], humidity === null ? [null, "no sensor"] : [humidity, "damp"], `${id} as ${role}`);
  }
});

test("wired to the printer: the loaded spool is noted at a print's start, its grams taken at the end, the print's filament cost reaches the printer's own cost sum, and the box and out-timer ping once each", async () => {
  const dir = await mkdtemp(join(tmpdir(), "filament-parts-"));
  const clock = { now: start };
  const starts: ((record: PrintRecord) => void)[] = [];
  const ends: ((record: PrintRecord) => void)[] = [];
  const costs = createPrintCosts({ pencePerKwh: 27 });
  const pings: string[] = [];
  const facts = { shut: false, humidity: 45 as number | null, silent: false };
  const parts = createFilamentParts({
    settings: { dryHumidity: 20, lowGrams: 250 },
    printer: { costs, link: { view: () => ({ printer: printerWith({ external: { type: "PETG", colour: "#FFFFFF", bambu: false, remain: "unknown", active: true } }) }) } as never, prints: { current: () => null, onStart: (listener: (record: PrintRecord) => void) => void starts.push(listener), onLayer: () => () => undefined, onEnd: (listener: (record: PrintRecord) => void) => void ends.push(listener) } as never },
    sensors: { sensors: { first: () => null, latest: (board: string) => (board !== boxBoard || facts.humidity === null ? null : { board, at: new Date(clock.now).toISOString(), temp: 21.5, humidity: facts.humidity, light: null, motion: null, open: null }) } as never },
    shut: () => facts.shut,
    dir,
    dealsDir: null,
    now: () => clock.now,
    newId: () => "0000000a",
    send: async (note) => {
      if (facts.silent) throw new Error("ntfy didn't answer");
      pings.push(note.title);
    },
  });
  await parts.ready();
  await parts.stock.add({ ...white, type: "PETG" });
  await parts.stock.add(black);
  await parts.stock.boxed("0000000a", true);
  const petg = parts.stock.spools().find((one) => one.type === "PETG") as Spool;
  await parts.stock.putOn(petg.id, "external");
  const record = { id: "0123456789ab", result: "finished", grams: 100, percent: 100, filaments: [], energyWh: 1000 } as unknown as PrintRecord;
  starts[0](record);
  await parts.stock.settled();
  assert.equal(costs.of(record)?.filamentPence, null);
  ends[0](record);
  await parts.stock.settled();
  assert.deepEqual(costs.of(record, true), { energyWh: 1000, pencePerKwh: 27, electricityPence: 27, filamentPence: 180, totalPence: 207 });
  assert.equal(costs.of(record)?.filamentPence, null, "an ended print shows only the figure it kept, never one worked out again from the spools left");
  assert.deepEqual(costs.of({ ...record, pencePerKwh: 30, filamentPence: 12 }), { energyWh: 1000, pencePerKwh: 30, electricityPence: 30, filamentPence: 12, totalPence: 42 }, "what was kept when it ended comes first");
  assert.deepEqual([parts.view().spools.find((one) => one.id === petg.id)?.gramsLeft, parts.view().box?.state, parts.view().box?.humidity, parts.view().box?.temp], [900, "damp", 45, 21.5]);

  await parts.tick();
  clock.now += dampForMs;
  facts.shut = true;
  await parts.tick();
  assert.deepEqual(pings, [], "nothing while the hub is locked down");
  facts.shut = false;
  facts.silent = true;
  await parts.tick();
  assert.deepEqual([pings, parts.stock.box().told], [[], false], "a ping that couldn't be sent isn't counted as sent");
  facts.silent = false;
  await parts.tick();
  await parts.tick();
  assert.deepEqual(pings, ["Filament box is damp"]);
  clock.now += 168 * hourMs;
  facts.silent = true;
  await parts.tick();
  assert.equal(pings.length, 1);
  facts.silent = false;
  await parts.tick();
  await parts.tick();
  assert.deepEqual(pings, ["Filament box is damp", "Time to dry a spool"]);
  facts.humidity = null;
  clock.now += hourMs;
  await parts.tick();
  assert.equal(parts.view().box?.state, "no sensor");
  await parts.stock.boxed(petg.id, true);
  await parts.stock.boxed(petg.id, false);
  clock.now += 168 * hourMs;
  await parts.tick();
  assert.deepEqual(pings.slice(2), ["Time to dry a spool"], "out again and past its limit again is a new condition");
});
