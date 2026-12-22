// @ts-check
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pageReplies } from "./page-replies.js";
import { isPastReply, isPrinterReply, pastRow } from "./printer-card.js";
import { costFacts, energyWords, filamentUnknown, isCost, isPower, moneyWords, offAsks, powerView } from "./printer-power.js";

const good = pageReplies()["/api/printer"];
const past = pageReplies()["/api/printer/prints"];
const power = good.power;
const idle = { ...power, off: { allowed: true, why: null, confirm: null } };
const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const script = readFileSync(new URL("./printer-power.js", import.meta.url), "utf8");
const card = readFileSync(new URL("./printer-card.js", import.meta.url), "utf8");

test("the card takes the plug only in the hub's own shape, and a printer with no plug is still a good reply", () => {
  assert.equal(isPrinterReply(good), true);
  assert.equal(isPrinterReply({ ...good, power: null }), true);
  const { power: _none, ...older } = good;
  assert.equal(isPrinterReply(older), true);
  for (const bad of [{ on: "yes" }, { watts: -1 }, { watts: 99_999 }, { auto: 1 }, { keepOnce: null }, { coolBelow: 300 }, { coolBelow: 44.5 }, { problem: "a\u200bb" }, { line: "x".repeat(241) }, { last: 4 }, { waiting: ["API_TOKEN"] }, { waiting: "PRINTER_PLUG_HOST" }, { off: null }, { off: { allowed: "no", why: null, confirm: null } }, { off: { allowed: true, why: null, confirm: "sure" } }, { off: { allowed: true, why: "a\u202eb", confirm: null } }]) {
    assert.equal(isPower({ ...power, ...bad }), false, JSON.stringify(bad));
    assert.equal(isPrinterReply({ ...good, power: { ...power, ...bad } }), false, JSON.stringify(bad));
  }
  assert.equal(isPower([]), false);
  assert.equal(isPower("on"), false);
});

test("power shows on with the watts now, off, or why it isn't known, and the buttons that make sense", () => {
  const mid = powerView(good);
  assert.deepEqual([mid.shown, mid.now, mid.on.off, mid.off.off, mid.why, mid.auto, mid.keep, mid.ticks], [true, "On · 87 W now", true, true, power.off.why, true, false, true], "mid-print Off is greyed, with the reason beside it");
  const rest = powerView({ power: { ...idle, watts: 6.24 } });
  assert.deepEqual([rest.now, rest.on.off, rest.off.off, rest.off.ask, rest.why], ["On · 6.2 W now", true, false, null, ""]);
  const off = powerView({ power: { ...idle, on: false, watts: 0, last: "Turned off by the hub at 14:52, once the print had cooled" } });
  assert.deepEqual([off.now, off.on.off, off.off.off, off.line], ["Off", false, true, "Turned off by the hub at 14:52, once the print had cooled"]);
  const hot = powerView({ power: { ...idle, off: { allowed: true, why: "The printer is still hot (over 45°) or a heater is on. Cutting the power also stops the fan that cools the nozzle", confirm: "hot" } } });
  assert.deepEqual([hot.off.off, hot.off.confirm, hot.off.ask?.title, hot.off.ask?.button, hot.why], [false, "hot", offAsks.hot.title, offAsks.hot.button, ""]);
  assert.match(hot.off.ask?.words ?? "", /stops the fan that cools the nozzle\.$/);
  assert.equal(powerView({ power: { ...idle, off: { allowed: true, why: "The hub can't see the printer just now, so it can't tell whether it's printing or hot", confirm: "unseen" } } }).off.ask?.title, offAsks.unseen.title);
  const cooling = powerView({ power: { ...idle, line: "A print finished. Turning off once the nozzle and bed are both under 45°", last: "old" } });
  assert.equal(cooling.line, "A print finished. Turning off once the nozzle and bed are both under 45°");
  const waiting = powerView({ power: { ...idle, on: null, watts: null, waiting: ["PRINTER_PLUG_HOST"], problem: "Waiting for PRINTER_PLUG_HOST in api/.env" } });
  assert.deepEqual([waiting.shown, waiting.now, waiting.line, waiting.on.off, waiting.off.off, waiting.ticks], [true, "Not known", "Waiting for PRINTER_PLUG_HOST in api/.env", true, true, false]);
  const quiet = powerView({ power: { ...idle, on: null, watts: null, problem: "The plug isn't answering" } });
  assert.deepEqual([quiet.now, quiet.line, quiet.on.off, quiet.off.off, quiet.ticks], ["Not known", "The plug isn't answering", true, true, true], "with the plug out of reach neither button is offered");
  assert.deepEqual([powerView({ power: { ...idle, on: null, watts: null } }).now, powerView({ power: null }).shown, powerView({}).shown, powerView({ guest: true, power }).shown], ["Reading the plug…", false, false, false]);
});

test("a past print's entry carries its electricity, says filament cost isn't known yet, and adds them up once both are", () => {
  assert.equal(isPastReply(past), true);
  assert.deepEqual(costFacts(past.prints[0].cost), ["Electricity: 5.7p (212 Wh at 27p a kWh)", filamentUnknown]);
  assert.ok(pastRow(past.prints[0]).facts.includes("Electricity: 5.7p (212 Wh at 27p a kWh)") && pastRow(past.prints[0]).facts.includes(filamentUnknown));
  assert.deepEqual(costFacts({ energyWh: null, pencePerKwh: 27, electricityPence: null, filamentPence: null, totalPence: null }), ["Electricity: not measured", filamentUnknown]);
  assert.deepEqual(costFacts({ energyWh: 1500, pencePerKwh: 24.5, electricityPence: 36.8, filamentPence: 92, totalPence: 128.8 }), ["Electricity: 37p (1.5 kWh at 24.5p a kWh)", "Filament: 92p", "Cost in all: £1.29"]);
  assert.deepEqual(costFacts({ energyWh: null, pencePerKwh: null, electricityPence: null, filamentPence: 40, totalPence: null }), ["Filament: 40p"], "with no plug there's no electricity line");
  assert.deepEqual([costFacts(null), costFacts(undefined)], [[], []]);
  const { cost: _none, ...older } = past.prints[0];
  assert.equal(isPastReply({ ...past, prints: [older] }), true);
  assert.deepEqual(pastRow(/** @type {typeof past.prints[0]} */ (older)).facts.filter((one) => /Electricity|Filament cost/.test(one)), []);
  for (const bad of [{ energyWh: -1 }, { electricityPence: "5p" }, { filamentPence: Number.NaN }, { pencePerKwh: 9999 }]) assert.equal(isPastReply({ ...past, prints: [{ ...past.prints[0], cost: { ...past.prints[0].cost, ...bad } }] }), false, JSON.stringify(bad));
  assert.equal(isCost("free"), false);
  assert.deepEqual([moneyWords(0), moneyWords(0.4), moneyWords(5.74), moneyWords(36.8), moneyWords(99.6), moneyWords(100), moneyWords(1234)], ["under 0.1p", "0.4p", "5.7p", "37p", "100p", "£1.00", "£12.34"]);
  assert.deepEqual([energyWords(0), energyWords(212.4), energyWords(999.6), energyWords(1500)], ["0 Wh", "212 Wh", "1000 Wh", "1.5 kWh"]);
});

test("the power block is in the Printer card with its two buttons and two ticks, drawn with textContent, and only ever posts to the plug's three routes", () => {
  for (const id of ["printer-power", "printer-power-now", "printer-power-line", "printer-power-on", "printer-power-off", "printer-power-why", "printer-power-ticks", "printer-power-auto", "printer-power-keep"]) assert.equal(html.split(`id="${id}"`).length, 2, id);
  const section = html.slice(html.indexOf('id="printer-card"'), html.indexOf('id="page-health"'));
  assert.ok(section.includes('id="printer-power"'));
  assert.match(html, /<button id="printer-power-on" type="button">On<\/button>\s*<button id="printer-power-off" type="button" aria-haspopup="dialog">Off<\/button>/);
  assert.match(html, /<input id="printer-power-auto" type="checkbox"> Turn off after prints<\/label>/);
  assert.match(html, /<input id="printer-power-keep" type="checkbox"> Leave it on this time<\/label>/);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML|document\.write/);
  assert.deepEqual([...new Set([...script.matchAll(/"(\/api\/[^"]*)"/g)].map((one) => one[1]))].sort(), ["/api/printer/power", "/api/printer/power/auto", "/api/printer/power/keep"]);
  assert.match(script, /\{ on: false, confirm \}/, "the yes for a hot printer is sent only from inside the sheet");
  assert.match(card, /showPower\(reply\);/);
  assert.match(card, /wirePower\(\{ send,/);
});
