import assert from "node:assert/strict";
import { test } from "node:test";
import { verificationFailed, type Fault } from "./errors.js";
import type { LinkView } from "./link.js";
import { badAccessCode } from "./mode.js";
import { rigCode, rigHost, rigSerial, liveRig, printerRig } from "./test-rig.js";
import { certificateChanged, notReached, notThePrinter, notTrustedYet, pinUnreadable } from "./tls.js";
import { lines, notLive, nothingKnown, printerCard, printerWallPage, shownFaults, stoppedWord, toneOf, trustOf, wallFaultsMost, wallTemps, wordOf } from "./view.js";

const fault = (over: Partial<Fault>): Fault => ({ kind: "hms", code: "0300-1A00-0002-0002", text: "The nozzle looks clogged.", known: true, level: "serious", link: null, ...over });
const resting: LinkView = { phase: "waiting", live: false, problem: null, trust: null, printer: null, mode: nothingKnown() };

test("not connected always says why, and names the settings it's waiting for and never their values", () => {
  assert.deepEqual(notLive({ waiting: ["PRINTER_SERIAL", "PRINTER_HOST"], link: null, plate: null }), { kind: "settings", line: "Waiting for PRINTER_HOST, PRINTER_SERIAL in api/.env", settings: ["PRINTER_HOST", "PRINTER_SERIAL"] });
  assert.deepEqual(notLive({ waiting: ["NOT_A_SETTING"], link: null, plate: null }), { kind: "connecting", line: lines.connecting, settings: [] }, "only the printer's own three names are ever said");
  const refusedMode = { ...nothingKnown(), watch: { state: "refused" as const, why: badAccessCode } };
  assert.deepEqual(notLive({ waiting: [], link: { ...resting, problem: "the printer refused the access code", mode: refusedMode }, plate: null }), { kind: "access code", line: lines.accessCode, settings: ["PRINTER_ACCESS_CODE"] });
  assert.equal(notLive({ waiting: [], link: { ...resting, problem: certificateChanged }, plate: null })?.kind, "certificate");
  assert.equal(notLive({ waiting: [], link: { ...resting, problem: pinUnreadable }, plate: null })?.kind, "note");
  assert.deepEqual(notLive({ waiting: [], link: { ...resting, problem: notReached }, plate: null }), { kind: "unreachable", line: lines.unreachable, settings: ["PRINTER_HOST"] });
  assert.equal(notLive({ waiting: [], link: { ...resting, phase: "shut" }, plate: null })?.kind, "locked");
  assert.equal(notLive({ waiting: [], link: resting, plate: null })?.kind, "connecting");
  assert.equal(notLive({ waiting: [], link: { ...resting, phase: "live", live: true }, plate: null }), null);
  assert.deepEqual(notLive({ waiting: [], link: { ...resting, problem: notTrustedYet }, plate: null }), { kind: "first", line: lines.first, settings: [] });
  assert.deepEqual(notLive({ waiting: [], link: { ...resting, problem: notThePrinter }, plate: null }), { kind: "not the printer", line: lines.notThePrinter, settings: ["PRINTER_HOST", "PRINTER_SERIAL"] });
  assert.deepEqual([trustOf({ ...resting, problem: notTrustedYet }), trustOf({ ...resting, problem: notThePrinter })], ["first", "none"], "only a certificate with the printer's name is offered to trust");
  assert.deepEqual([trustOf(null), trustOf(resting), trustOf({ ...resting, trust: { first: true, named: true } }), trustOf({ ...resting, trust: { first: false, named: false } }), trustOf({ ...resting, problem: certificateChanged }), trustOf({ ...resting, problem: pinUnreadable })], ["none", "none", "new", "kept", "changed", "unreadable"]);
});

test("the page goes red for a failure or a serious fault, amber for a lesser one, and a print someone stopped is neither", () => {
  assert.equal(toneOf({ state: "printing", errors: [] }), "ok");
  assert.equal(toneOf({ state: "idle", errors: [] }), "quiet");
  assert.equal(toneOf({ state: "printing", errors: [fault({})] }), "red");
  assert.equal(toneOf({ state: "failed", errors: [] }), "red");
  assert.equal(toneOf({ state: "paused", errors: [fault({ level: "common" })] }), "amber");
  assert.equal(toneOf({ state: "paused", errors: [fault({ kind: "print", code: "0300-8004", level: "unknown" })] }), "amber");
  assert.equal(toneOf({ state: "paused", errors: [fault({ kind: "print", code: "0300-8013", level: "unknown" })] }), "ok", "paused by someone isn't a fault");
  assert.equal(toneOf({ state: "printing", errors: [fault({ level: "info" })] }), "ok");
  assert.equal(toneOf({ state: "printing", errors: [fault({ code: verificationFailed, level: "fatal" })] }), "ok", "the printer refusing the hub's own command never colours the page");
  const cancelled = { state: "failed" as const, word: "Failed", errors: [fault({ kind: "print", code: "0300-400C", level: "unknown" })] };
  assert.deepEqual([toneOf(cancelled), wordOf(cancelled)], ["quiet", stoppedWord]);
  assert.deepEqual([toneOf({ ...cancelled, errors: [...cancelled.errors, fault({})] }), wordOf({ ...cancelled, errors: [...cancelled.errors, fault({})] })], ["red", "Failed"]);
  assert.deepEqual(shownFaults([fault({ code: verificationFailed }), fault({})]).map((one) => one.code), ["0300-1A00-0002-0002"]);
});

test("the wall shows temperatures only while heating, or when one is more than ten degrees off in the middle of a print", () => {
  const steady = { nozzle: { now: 220, target: 220 }, bed: { now: 60, target: 60 } };
  assert.deepEqual(wallTemps({ state: "printing", heating: false, ...steady }), []);
  assert.deepEqual(wallTemps({ state: "preparing", heating: true, nozzle: { now: 118.4, target: 220 }, bed: { now: 58.9, target: 60 } }), [{ what: "Nozzle", now: 118, target: 220 }, { what: "Bed", now: 59, target: 60 }]);
  assert.deepEqual(wallTemps({ state: "printing", heating: false, nozzle: { now: 245, target: 220 }, bed: { now: 60, target: 60 } }), [{ what: "Nozzle", now: 245, target: 220 }, { what: "Bed", now: 60, target: 60 }]);
  assert.deepEqual(wallTemps({ state: "printing", heating: false, nozzle: { now: 228, target: 220 }, bed: { now: 60, target: 60 } }), []);
  assert.deepEqual(wallTemps({ state: "idle", heating: true, nozzle: { now: 30, target: 220 }, bed: { now: null, target: 0 } }), []);
  assert.deepEqual(wallTemps({ state: "preparing", heating: true, nozzle: { now: 30, target: 0 }, bed: { now: 30, target: 60 } }), [{ what: "Bed", now: 30, target: 60 }]);
});

test("the phone's card and the wall's page are built from the link's own view: status, percent, layers, done-at, filament, faults and what the printer takes", async () => {
  const rig = await liveRig("developer");
  rig.standIn.startPrint("benchy", "finish", 10);
  for (let steps = 0; steps < 8; steps++) rig.standIn.step();
  await rig.tick(1000);
  const facts = rig.parts.watch.facts();
  const card = printerCard(facts, rig.now(), false);
  assert.deepEqual([card.live, card.why, card.trust, card.named, card.guest, card.plate], [true, null, "kept", true, undefined, null]);
  assert.deepEqual([card.printer?.state, card.printer?.word, card.printer?.tone, card.printer?.percent, card.printer?.layer, card.printer?.layers, card.printer?.name, card.printer?.file], ["printing", "Printing", "ok", 40, 4, 10, "benchy", "benchy.gcode.3mf"]);
  assert.match(card.printer?.doneClock ?? "", /^\d{2}:\d{2}$/);
  assert.deepEqual([card.printer?.external?.type, card.printer?.external?.remain, card.printer?.ams[0]?.trays.length, card.printer?.light, card.printer?.speed, card.printer?.firmware], ["PLA", "unknown", 4, "on", "standard", "01.09.00.00"]);
  assert.deepEqual([card.can.watch.state, card.can.light.state, card.can.control.state, card.can.start.state], ["works", "works", "unknown", "unknown"]);
  const wall = printerWallPage(facts, false);
  assert.deepEqual({ ...wall, doneClock: typeof wall.doneClock }, { kind: "printer", guest: false, live: true, why: null, tone: "ok", word: "Printing", stage: null, percent: 40, layer: 4, layers: 10, doneClock: "string", minutesLeft: 30, name: "benchy", temps: [], errors: [], plate: null, camera: { live: false, line: null, last: null, lastClock: null }, endedClock: null });
  rig.standIn.startPrint("clog", "fail", 4);
  for (let steps = 0; steps < 8; steps++) rig.standIn.step();
  await rig.tick(1000);
  const failed = printerWallPage(rig.parts.watch.facts(), false);
  assert.deepEqual([failed.tone, failed.word, failed.doneClock, failed.errors], ["red", "Failed", null, [{ text: "The print stopped because the nozzle is clogged.", code: "0300-4006" }, { text: "The nozzle looks clogged.", code: "0300-1A00-0002-0002" }]]);
  assert.ok(failed.errors.length <= wallFaultsMost);
  const full = printerCard(rig.parts.watch.facts(), rig.now(), false);
  assert.deepEqual(full.printer?.errors.map((one) => [one.code, one.kind, one.link]), [["0300-4006", "print", null], ["0300-1A00-0002-0002", "hms", "https://wiki.bambulab.com/en/x1/troubleshooting/hmscode/0300_1A00_0002_0002"]]);
});

test("in guest mode the card and the page are blank, and neither they nor any other view ever holds the address, the serial or the access code", async () => {
  const rig = await liveRig("cloud");
  rig.standIn.startPrint(`secret-${rigSerial}`, "finish", 3);
  await rig.tick(1000);
  const facts = rig.parts.watch.facts();
  const guestCard = printerCard(facts, rig.now(), true);
  assert.deepEqual(guestCard, { at: new Date(rig.now()).toISOString(), guest: true, live: false, why: null, trust: "none", named: null, printer: null, can: nothingKnown(), plate: null, camera: null, endedClock: null, endedAt: null, power: null, upkeep: null, quiet: null });
  assert.deepEqual(printerWallPage(facts, true), { kind: "printer", guest: true, live: false, why: null, tone: "quiet", word: "", stage: null, percent: null, layer: null, layers: null, doneClock: null, minutesLeft: null, name: null, temps: [], errors: [], plate: null, camera: null, endedClock: null });
  const failing = printerRig("developer", { accessCode: "Wrong123" });
  await failing.tick();
  await failing.tick(1000);
  const unreachable = printerRig();
  unreachable.facts.fail = `no route to ${rigHost}`;
  await unreachable.tick();
  const everything = JSON.stringify([printerCard(facts, rig.now(), false), printerWallPage(facts, false), printerCard(failing.parts.watch.facts(), failing.now(), false), printerWallPage(failing.parts.watch.facts(), false), printerCard(unreachable.parts.watch.facts(), unreachable.now(), false), rig.logs, failing.logs, unreachable.logs]);
  for (const secret of [rigHost, rigSerial, rigCode, "Wrong123"]) assert.ok(!everything.includes(secret), "a setting's value got out");
  assert.equal(printerCard(failing.parts.watch.facts(), failing.now(), false).why?.kind, "access code");
  assert.equal(printerCard(unreachable.parts.watch.facts(), unreachable.now(), false).why?.kind, "unreachable");
});
