import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { testPhone, testSessions } from "../auth/test-phone.js";
import { readConfig } from "../../config.js";
import type { Facts as EventFacts } from "../events/feed.js";
import type { Lockdown } from "../lockdown/lockdown.js";
import { createModes } from "../modes/modes.js";
import type { Notification } from "../notify/notifier.js";
import { createPrintCosts, electricityPence } from "./cost.js";
import { readRecord } from "./history.js";
import { createStandInPlug, type StandInPlug } from "./plug-stand-in.js";
import { defaultCoolBelow, defaultPencePerKwh, type PlugConfig } from "./plug-settings.js";
import { plugOff, powerShape, tickShape } from "./power-routes.js";
import { byHandLines, coolForMs, giveUpMs } from "./power-rule.js";
import { energyBetween, lines, powerFileName, readPowerFile, waitingLines } from "./power.js";
import { printerFromPhone, printerGuest, printerLocked } from "./routes.js";
import { printerFolder } from "./setup.js";
import { slicedOf } from "./test-files.js";
import { liveRig, rigEnv, rigStart, worked, type PrinterRig } from "./test-rig.js";

const fewest = { LOGIN_SESSIONS: "on", API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "on", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "on", WALL_TOKEN: "test-wall-token-0123456789abcdef0123", WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off", JARVIS_API_TOKEN: "test-jarvis-token-0123456789abcdef0123" };
const hub = { authorization: `Bearer ${fewest.API_TOKEN}` };
const jarvis = { authorization: `Bearer ${fewest.JARVIS_API_TOKEN}` };
const phone = testPhone;
const own = { origin: "https://hub.home", "sec-fetch-site": "same-origin" };
const plugEnv = { PRINTER_PLUG: "on", PRINTER_PLUG_HOST: "192.168.47.204" };
const config: PlugConfig = { settings: null, waiting: [], coolBelow: defaultCoolBelow, pencePerKwh: defaultPencePerKwh };
const cold = { nozzle_temper: 31, bed_temper: 29 };

type Bench = { rig: PrinterRig; plug: StandInPlug; dir: string; events: { kind: string; facts: EventFacts | undefined }[]; pings: Notification[]; clock: { now: number } };

async function bench(more: { dir?: string; plugConfig?: PlugConfig; mode?: "developer" | "cloud" } = {}): Promise<Bench> {
  const dir = more.dir ?? (await mkdtemp(join(tmpdir(), "power-app-")));
  const clock = { now: rigStart };
  const plug = createStandInPlug({ now: () => clock.now, idleWatts: 6 });
  const events: Bench["events"] = [];
  const pings: Notification[] = [];
  const rig = await liveRig(more.mode ?? "developer", { dir, clock, plug: plug.plug, plugConfig: more.plugConfig ?? config, events: { post: (kind, facts) => (events.push({ kind, facts }), null) }, send: async (note) => void pings.push(note) });
  return { rig, plug, dir, events, pings, clock };
}

async function wait(on: Bench, ms: number, every = 5000): Promise<void> {
  for (let passed = 0; passed < ms; passed += every) {
    on.rig.standIn.say({ wifi_signal: `-${40 + (Math.floor(passed / every) % 9)}dBm` });
    await on.rig.tick(every);
    await on.rig.parts.prints.settled();
    await on.rig.parts.power?.settled();
    await on.rig.parts.prints.settled();
  }
}

async function waitUntil(met: () => boolean): Promise<void> {
  for (let turns = 0; !met(); turns++) {
    assert.ok(turns < 2000, "it never happened");
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

async function print(on: Bench, name: string, kind: "finish" | "fail" = "finish", watts = 120): Promise<void> {
  on.rig.standIn.startPrint(name, kind, 4);
  await wait(on, 5000);
  on.plug.draw(watts);
  for (let more = true; more; ) {
    more = on.rig.standIn.step();
    await wait(on, 60_000);
  }
  on.plug.draw(6);
  await wait(on, 5000);
}

test("the printer is turned off once a finished print has cooled, never before, and the feed and the card say so", async () => {
  const on = await bench();
  await wait(on, 20_000);
  assert.deepEqual([on.rig.parts.power?.view().on, on.rig.parts.power?.view().watts, on.rig.parts.power?.view().auto], [true, 6, true], "turn off after prints is ticked once the switch is on");
  await print(on, "hook");
  assert.equal(on.rig.parts.watch.facts().link?.printer?.state, "finished");
  await wait(on, 10 * 60_000);
  assert.deepEqual(on.plug.seen.sets, [], "a finished print that's still hot keeps its power");
  assert.equal(on.rig.parts.power?.view().line, waitingLines.hot(defaultCoolBelow));
  on.rig.standIn.say(cold);
  await wait(on, coolForMs - 20_000);
  assert.deepEqual(on.plug.seen.sets, [], "cool, but not for long enough yet");
  assert.equal(on.rig.parts.power?.view().line, waitingLines.cooling(defaultCoolBelow));
  on.rig.standIn.say({ wifi_signal: "-41dBm" });
  await wait(on, 60_000);
  assert.deepEqual(on.plug.seen.sets, [false]);
  assert.deepEqual(on.events.filter((one) => one.kind === "printer.power"), [{ kind: "printer.power", facts: { on: false, by: "hub" } }]);
  const view = on.rig.parts.power?.view();
  assert.deepEqual([view?.on, view?.watts, view?.line], [false, 0, null]);
  assert.match(view?.last ?? "", /^Turned off by the hub at \d\d:\d\d, once the print had cooled$/);
  await wait(on, 10 * 60_000);
  assert.deepEqual(on.plug.seen.sets, [false], "once");
  on.rig.parts.stop();
});

test("it never cuts mid-print, with a heater on, when the link is down, while locked or after a failed print, and a failed print's ping says the power was left on", async () => {
  const busy = await bench();
  busy.rig.standIn.startPrint("hook", "finish", 30);
  for (let steps = 0; steps < 8; steps++) {
    busy.rig.standIn.step();
    await wait(busy, 60_000);
  }
  busy.rig.standIn.say({ ...cold, nozzle_target_temper: 0, bed_target_temper: 0 });
  await wait(busy, 20 * 60_000);
  assert.deepEqual([busy.rig.parts.watch.facts().link?.printer?.state, busy.plug.seen.sets], ["printing", []]);
  busy.rig.parts.stop();

  const heater = await bench();
  await print(heater, "hook");
  heater.rig.standIn.say({ ...cold, bed_target_temper: 60 });
  await wait(heater, 20 * 60_000);
  assert.deepEqual([heater.plug.seen.sets, heater.rig.parts.power?.view().line], [[], waitingLines.heater(defaultCoolBelow)]);
  heater.rig.parts.stop();

  const blind = await bench();
  await print(blind, "hook");
  blind.rig.standIn.say(cold);
  await wait(blind, 10_000);
  blind.rig.facts.fail = "no route";
  blind.rig.standIn.dropAll();
  await wait(blind, 20 * 60_000);
  assert.deepEqual([blind.rig.parts.watch.facts().link?.live, blind.plug.seen.sets, blind.rig.parts.power?.view().line], [false, [], waitingLines.unseen(defaultCoolBelow)]);
  blind.rig.parts.stop();

  const locked = await bench();
  await print(locked, "hook");
  locked.rig.standIn.say(cold);
  await wait(locked, 10_000);
  locked.rig.facts.shut = true;
  const reads = locked.plug.seen.reads;
  await wait(locked, 20 * 60_000);
  assert.deepEqual([locked.plug.seen.sets, locked.plug.seen.reads, locked.rig.parts.power?.view().problem, locked.rig.parts.power?.view().on], [[], reads, lines.locked, null], "locked down, the plug isn't read or switched");
  assert.deepEqual(await locked.rig.parts.power?.turn(false, null), { ok: false, code: 423, line: lines.locked });
  locked.rig.parts.stop();

  const failed = await bench();
  await wait(failed, 20_000);
  await print(failed, "hook", "fail");
  failed.rig.standIn.say(cold);
  await wait(failed, 30 * 60_000);
  assert.deepEqual(failed.plug.seen.sets, []);
  assert.match(failed.rig.parts.power?.view().last ?? "", /^Left on: the print failed/);
  assert.equal(failed.pings.length, 1);
  assert.ok(failed.pings[0].message.endsWith(lines.leftOnAfterFail), failed.pings[0].message);
  failed.rig.parts.stop();

  const late = await bench();
  await print(late, "hook");
  late.rig.facts.fail = "no route";
  late.rig.standIn.dropAll();
  await wait(late, giveUpMs + 60_000, 30_000);
  late.rig.facts.fail = null;
  late.rig.standIn.say(cold);
  await wait(late, 30 * 60_000);
  assert.deepEqual(late.plug.seen.sets, [], "seen cool only hours later, it's left on");
  assert.match(late.rig.parts.power?.view().last ?? "", /^Left on: the hub couldn't see the printer cool down/);
  late.rig.parts.stop();
});

async function cooledJustReconnected(): Promise<Bench> {
  const on = await bench();
  await print(on, "hook");
  assert.equal(await on.rig.parts.power?.setAuto(false), true);
  on.rig.standIn.say(cold);
  await wait(on, giveUpMs + 60_000, 30_000);
  on.rig.standIn.dropAll();
  await wait(on, 20_000);
  assert.deepEqual([on.rig.parts.link?.knowsState(), on.rig.parts.power?.view().off], [true, { allowed: true, why: null, confirm: null }], "the full report came with the reconnect, so it's known to be cool and idle");
  await wait(on, 30_000);
  return on;
}

test("just after a reconnect what the printer said before the drop isn't taken as now: off isn't simply allowed until it has spoken again", async () => {
  for (const [meanwhile, line] of [[{ gcode_state: "RUNNING", nozzle_temper: 219, nozzle_target_temper: 220 }, byHandLines.printing], [{ upgrade_state: { status: "FLASHING", progress: "10" } }, byHandLines.updating]] as const) {
    const on = await cooledJustReconnected();
    on.rig.standIn.dropAll();
    on.rig.standIn.say(meanwhile);
    await wait(on, 20_000);
    assert.deepEqual([on.rig.parts.link?.view().live, on.rig.parts.link?.view().printer?.state, on.rig.parts.link?.view().printer?.updating, on.rig.parts.link?.knowsState()], [true, "finished", false, false], "the line is back with only the old state to show");
    assert.deepEqual(on.rig.parts.power?.view().off, { allowed: true, why: byHandLines.unseen, confirm: "unseen" });
    for (const confirm of [null, "hot"]) assert.deepEqual(await on.rig.parts.power?.turn(false, confirm), { ok: false, code: 409, line: byHandLines.unseen, confirm: "unseen" });
    await wait(on, 5 * 60_000);
    for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(await on.rig.parts.power?.turn(false, confirm), { ok: false, code: 409, line }, "the full report has come");
    assert.deepEqual(on.plug.seen.sets, []);
    on.rig.parts.stop();
  }
  const state = await cooledJustReconnected();
  state.rig.standIn.dropAll();
  state.rig.standIn.say({ upgrade_state: { status: "FLASHING", progress: "10" } });
  await wait(state, 20_000);
  state.rig.standIn.say({ gcode_state: "FINISH" });
  await wait(state, 5_000);
  assert.deepEqual([state.rig.parts.link?.knowsState(), await state.rig.parts.power?.turn(false, null)], [true, { ok: false, code: 409, line: byHandLines.unseen, confirm: "unseen" }], "its state alone doesn't say it isn't updating");
  state.rig.parts.stop();
});

test("a print that was going when the line dropped still counts as going when it comes back, until the printer says otherwise", async () => {
  const on = await cooledJustReconnected();
  on.rig.standIn.startPrint("next", "finish", 30);
  for (let steps = 0; steps < 6; steps++) on.rig.standIn.step();
  await wait(on, 10_000);
  on.rig.standIn.dropAll();
  await wait(on, 20_000);
  assert.equal(on.rig.parts.link?.knowsState(), false);
  for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(await on.rig.parts.power?.turn(false, confirm), { ok: false, code: 409, line: byHandLines.printing });
  on.rig.parts.stop();
});

test("while the next print is being sent from the phone the power stays on, by itself and by hand, however long the file takes", async () => {
  const on = await bench();
  await print(on, "hook");
  on.rig.standIn.say(cold);
  await wait(on, 60_000);
  assert.equal(on.rig.parts.power?.view().line, waitingLines.cooling(defaultCoolBelow));
  const taken = await on.rig.parts.receiveSliced(slicedOf([{ plate: 1 }]), "Next one");
  const starter = on.rig.parts.control.starter;
  assert.ok(taken.ok && starter !== null);
  const send = on.rig.ftps.run;
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  on.rig.ftps.run = async (args, input) => {
    await arrived;
    return send(args, input);
  };
  const asked = await starter.ask("login a", taken.file.id, 1);
  assert.ok(asked.ok);
  const starting = starter.start("login a", asked.challenge);
  await waitUntil(() => starter.sending());
  await wait(on, 5 * 60_000);
  assert.deepEqual([starter.sending(), on.rig.parts.watch.facts().link?.printer?.state, on.plug.seen.sets], [true, "finished", []], "it still says finished and cool all this while");
  assert.deepEqual(on.rig.parts.power?.view().off, { allowed: false, why: byHandLines.sending, confirm: null });
  for (const confirm of [null, "hot", "unseen"]) assert.deepEqual(await on.rig.parts.power?.turn(false, confirm), { ok: false, code: 409, line: byHandLines.sending });
  arrive();
  assert.equal((await worked(on.rig, starting)).ok, true);
  await wait(on, 10_000);
  assert.deepEqual([on.rig.parts.prints.current()?.name, on.plug.seen.sets], ["Next_one", []]);
  on.rig.parts.stop();
});

test("a restart while a finished print cools leaves the power on, and the card says that's why until the plug is switched or the next print starts", async () => {
  const on = await bench();
  await print(on, "hook");
  await wait(on, 60_000);
  assert.equal(on.rig.parts.power?.view().line, waitingLines.hot(defaultCoolBelow));
  on.rig.parts.stop();
  const back = await bench({ dir: on.dir });
  await wait(back, 20 * 60_000);
  assert.deepEqual([back.rig.parts.power?.view().on, back.rig.parts.power?.view().line, back.rig.parts.power?.view().last, back.plug.seen.sets], [true, null, lines.restarted, []]);
  assert.equal(readPowerFile(await readFile(join(on.dir, printerFolder, powerFileName), "utf8"))?.cooling, false);
  assert.deepEqual(await back.rig.parts.power?.turn(false, null), { ok: true });
  assert.equal(back.rig.parts.power?.view().last, null);
  back.rig.parts.stop();
  const done = await bench();
  await print(done, "hook");
  done.rig.standIn.say(cold);
  await wait(done, coolForMs + 60_000);
  assert.deepEqual(done.plug.seen.sets, [false]);
  done.rig.parts.stop();
  const after = await bench({ dir: done.dir });
  await wait(after, 60_000);
  assert.deepEqual([after.rig.parts.power?.view().on, after.rig.parts.power?.view().last], [true, null], "nothing was waiting, so there's nothing to say");
  after.rig.parts.stop();
});

test("a print the hub joined part way has no electricity figure but is still turned off after; one that ended out of sight has none either, and the power is left on with the reason", async () => {
  const joined = await bench();
  await wait(joined, 20_000);
  joined.rig.facts.fail = "no route";
  joined.rig.standIn.dropAll();
  joined.rig.standIn.startPrint("hook", "finish", 6);
  for (let steps = 0; steps < 8; steps++) joined.rig.standIn.step();
  await wait(joined, 6 * 60_000);
  joined.rig.facts.fail = null;
  await wait(joined, 2 * 60_000);
  assert.equal(joined.rig.parts.prints.current()?.joined, true);
  while (joined.rig.standIn.step()) await wait(joined, 60_000);
  joined.rig.standIn.say(cold);
  await wait(joined, coolForMs + 60_000);
  const [first] = await joined.rig.parts.prints.list();
  assert.deepEqual([first.result, first.minutes, first.energyWh, joined.plug.seen.sets], ["finished", null, null, [false]]);
  joined.rig.parts.stop();

  const unseen = await bench();
  await wait(unseen, 20_000);
  unseen.rig.standIn.startPrint("hook", "finish", 4);
  await wait(unseen, 60_000);
  unseen.rig.facts.fail = "no route";
  unseen.rig.standIn.dropAll();
  while (unseen.rig.standIn.step()) continue;
  unseen.rig.standIn.say(cold);
  await wait(unseen, 60 * 60_000, 30_000);
  unseen.rig.facts.fail = null;
  await wait(unseen, 20 * 60_000);
  const [second] = await unseen.rig.parts.prints.list();
  assert.deepEqual([second.result, second.unseenEnd, second.energyWh, unseen.plug.seen.sets, unseen.rig.parts.power?.view().last], ["finished", true, null, [], lines.unseenEnd]);
  unseen.rig.parts.stop();
});

test("unticked it's left on; leave it on this time covers one print only; a plug that won't switch is tried again", async () => {
  const on = await bench();
  assert.equal(await on.rig.parts.power?.setAuto(false), true);
  await print(on, "one");
  on.rig.standIn.say(cold);
  await wait(on, 15 * 60_000);
  assert.deepEqual(on.plug.seen.sets, []);
  assert.equal(await on.rig.parts.power?.setAuto(true), true);
  await wait(on, 15 * 60_000);
  assert.deepEqual(on.plug.seen.sets, [], "ticking it afterwards doesn't reach back to a print that already ended");
  assert.equal(await on.rig.parts.power?.setKeep(true), true);
  assert.deepEqual(readPowerFile(await readFile(join(on.dir, printerFolder, powerFileName), "utf8")), { v: 1, auto: true, keepOnce: true, cooling: false, meter: null });
  await print(on, "two");
  on.rig.standIn.say(cold);
  await wait(on, 15 * 60_000);
  assert.deepEqual([on.plug.seen.sets, on.rig.parts.power?.view().keepOnce, on.rig.parts.power?.view().last], [[], false, "Left on this time, as you asked"]);
  await print(on, "three");
  on.rig.standIn.say(cold);
  await wait(on, 20_000);
  on.plug.break("silent");
  await wait(on, coolForMs + 60_000);
  assert.deepEqual(on.plug.seen.sets, []);
  on.plug.break("none");
  on.rig.standIn.say({ wifi_signal: "-42dBm" });
  await wait(on, coolForMs + 2 * 60_000);
  assert.deepEqual(on.plug.seen.sets, [false], "the third print, with nothing asked, is turned off once the plug answers again");
  on.rig.parts.stop();

  const again = await bench();
  await print(again, "four");
  again.rig.standIn.say(cold);
  await wait(again, 30_000);
  assert.equal(again.rig.parts.power?.view().line, waitingLines.cooling(defaultCoolBelow));
  assert.equal(await again.rig.parts.power?.setKeep(true), true);
  await wait(again, 15 * 60_000);
  assert.deepEqual([again.plug.seen.sets, again.rig.parts.power?.view().keepOnce], [[], false], "asked while it was cooling, it stays on and the ask is used up");
  again.rig.parts.stop();
});

test("each print's electricity is the plug's counter at its end less its start, kept on the print and priced; filament cost isn't known yet", async () => {
  const on = await bench();
  await wait(on, 20_000);
  await print(on, "hook", "finish", 120);
  const [record] = await on.rig.parts.prints.list();
  assert.equal(record.result, "finished");
  const expected = Math.round(((record.minutes ?? 0) / 60) * 120 * 10) / 10;
  assert.ok(record.energyWh !== null && Math.abs(record.energyWh - expected) < 3, `${record.energyWh} is about ${expected}`);
  const cost = on.rig.parts.costs.of(record);
  assert.deepEqual(cost, { energyWh: record.energyWh, pencePerKwh: defaultPencePerKwh, electricityPence: electricityPence(record.energyWh ?? 0, defaultPencePerKwh), filamentPence: null, totalPence: null });
  assert.equal(on.rig.parts.costs.filamentCostFor(record), null);
  const kept = JSON.parse(await readFile(join(on.dir, printerFolder, "prints.json"), "utf8")).prints[0];
  assert.equal(kept.energyWh, record.energyWh);
  assert.deepEqual(readRecord(kept), { ...record, frame: kept.frame });
  const { energyWh: _gone, ...older } = kept;
  assert.equal(readRecord(older)?.energyWh, null, "a record kept before the plug existed still reads");
  assert.equal(readRecord({ ...kept, energyWh: "lots" }), null);
  assert.equal(readRecord({ ...kept, extra: 1 }), null);
  on.rig.parts.stop();

  const blind = await bench();
  blind.plug.break("silent");
  await print(blind, "unread");
  assert.equal((await blind.rig.parts.prints.list())[0].energyWh, null, "a plug that couldn't be read at the start gives no figure, never a guess");
  blind.rig.parts.stop();

  assert.deepEqual([energyBetween(100, 163.44), energyBetween(100, 100), energyBetween(100, 40), energyBetween(Number.NaN, 4)], [63.4, 0, null, null], "a counter that went backwards was reset: no figure");
  assert.deepEqual([electricityPence(1000, 27), electricityPence(210, 27), electricityPence(0, 27)], [27, 5.7, 0]);
  const costs = createPrintCosts({ pencePerKwh: 30 });
  assert.equal(costs.of({ ...record, energyWh: null })?.electricityPence, null);
  costs.useFilament((one) => (one.grams ?? 20) * 1.5);
  assert.deepEqual(costs.of({ ...record, energyWh: 500, grams: 20 }, true), { energyWh: 500, pencePerKwh: 30, electricityPence: 15, filamentPence: 30, totalPence: 45 });
  costs.useFilament(() => Number.NaN);
  assert.equal(costs.of(record, true)?.filamentPence, null);
  costs.useFilament(() => {
    throw new Error("no");
  });
  assert.equal(costs.of(record, true)?.filamentPence, null);
  assert.equal(createPrintCosts({ pencePerKwh: null }).of(record), null, "with no plug and no filament price there's no cost to show");
});

test("the meter reading at a print's start survives a restart, and a damaged file unticks rather than guesses", async () => {
  const on = await bench();
  await wait(on, 20_000);
  on.rig.standIn.startPrint("long", "finish", 6);
  await wait(on, 15_000);
  const file = join(on.dir, printerFolder, powerFileName);
  const kept = readPowerFile(await readFile(file, "utf8"));
  assert.ok(kept?.meter !== null && /^[0-9a-f]{12}$/.test(kept?.meter?.id ?? ""));
  on.rig.parts.stop();
  for (const bad of ["{", "[]", JSON.stringify({ v: 2, auto: true, keepOnce: false, meter: null }), JSON.stringify({ v: 1, auto: "yes", keepOnce: false, meter: null }), JSON.stringify({ v: 1, auto: true, keepOnce: false, meter: null, more: 1 }), JSON.stringify({ v: 1, auto: true, keepOnce: false, meter: { id: "../x", wh: 1 } }), JSON.stringify({ v: 1, auto: true, keepOnce: false, meter: { id: "0123456789ab", wh: -1 } })]) assert.equal(readPowerFile(bad), null, bad);
  const dir = await mkdtemp(join(tmpdir(), "power-bad-"));
  await mkdir(join(dir, printerFolder), { recursive: true });
  await writeFile(join(dir, printerFolder, powerFileName), "{ not json");
  const damaged = await bench({ dir });
  assert.equal(damaged.rig.parts.power?.view().auto, false);
  assert.ok(damaged.rig.logs.some((line) => line.includes("power: unreadable")));
  damaged.rig.parts.stop();
});

async function hubWith(more: { env?: Record<string, string>; lockdown?: Lockdown; plug?: boolean } = {}) {
  const on = more.plug === false ? null : await bench();
  const rig = on?.rig ?? (await liveRig("developer", { dir: await mkdtemp(join(tmpdir(), "power-none-")) }));
  const read = readConfig({ ...fewest, ...rigEnv, ...(more.plug === false ? {} : plugEnv), ...more.env, ...(more.lockdown === undefined ? {} : { LOCKDOWN: "on" }) });
  const modes = createModes({ store: { load: async () => "missing", save: async () => {} }, settings: read.modes, topic: "test-topic", send: async () => {} });
  await modes.load(new Date("2026-12-30T10:00:00.000Z"));
  const app = await buildApp({ logger: false, loginSessions: testSessions(), config: read, modes, printer: rig.parts, ...(more.lockdown === undefined ? {} : { lockdown: more.lockdown }) });
  const tap = async (url: string, payload: unknown = {}) => {
    const reply = app.inject({ method: "POST", url, headers: own, cookies: phone, payload: payload as object });
    for (let turns = 0; turns < 40; turns++) await new Promise((resolve) => setImmediate(resolve));
    return reply;
  };
  return { app, rig, on, tap };
}

test("from the phone: on is always allowed, off is refused mid-print with the reason and asks first when it's hot, and the card carries the plug", async () => {
  const { app, rig, on, tap } = await hubWith();
  assert.ok(on !== null);
  await wait(on, 20_000);
  const card = (await app.inject({ url: "/printer", cookies: phone })).json();
  assert.deepEqual(card.power, { waiting: [], on: true, watts: 6, problem: null, auto: true, keepOnce: false, coolBelow: defaultCoolBelow, line: null, last: null, off: { allowed: true, why: null, confirm: null } });
  assert.deepEqual((await app.inject({ url: "/printer", headers: jarvis })).json().power.watts, 6, "Jarvis reads the power and the watts");
  for (const bad of [{}, { on: "yes" }, { on: false, confirm: "sure" }, { on: true, more: 1 }]) assert.deepEqual((await tap("/printer/power", bad)).json(), powerShape, JSON.stringify(bad));
  for (const url of ["/printer/power/auto", "/printer/power/keep"]) assert.deepEqual((await tap(url, { on: 1 })).json(), tickShape);

  rig.standIn.startPrint("hook", "finish", 30);
  for (let steps = 0; steps < 7; steps++) {
    rig.standIn.step();
    await wait(on, 5000);
  }
  for (const confirm of [undefined, "hot", "unseen"]) {
    const refused = await tap("/printer/power", { on: false, ...(confirm === undefined ? {} : { confirm }) });
    assert.deepEqual([refused.statusCode, refused.json()], [409, { error: byHandLines.printing }], String(confirm));
  }
  assert.deepEqual((await app.inject({ url: "/printer", cookies: phone })).json().power.off, { allowed: false, why: byHandLines.printing, confirm: null });
  assert.deepEqual(on.plug.seen.sets, []);
  const turnedOn = await tap("/printer/power", { on: true });
  assert.deepEqual([turnedOn.statusCode, turnedOn.json().on, on.plug.seen.sets], [200, true, [true]], "on is allowed even mid-print");
  while (rig.standIn.step()) await wait(on, 5000);
  await wait(on, 5000);
  const hot = await tap("/printer/power", { on: false });
  assert.deepEqual([hot.statusCode, hot.json()], [409, { error: byHandLines.hot(defaultCoolBelow), confirm: "hot" }]);
  assert.deepEqual((await tap("/printer/power", { on: false, confirm: "unseen" })).json().confirm, "hot");
  assert.deepEqual(on.plug.seen.sets, [true]);
  const sure = await tap("/printer/power", { on: false, confirm: "hot" });
  assert.deepEqual([sure.statusCode, sure.json().on, sure.json().power.on, on.plug.seen.sets], [200, false, false, [true, false]]);
  assert.deepEqual(on.events.filter((one) => one.kind === "printer.power").map((one) => one.facts), [{ on: true, by: "phone" }, { on: false, by: "phone" }]);
  await tap("/printer/power", { on: true });
  rig.standIn.say(cold);
  await wait(on, 5000);
  const plain = await tap("/printer/power", { on: false });
  assert.deepEqual([plain.statusCode, on.plug.seen.sets.at(-1)], [200, false], "cool and idle, off needs no second yes");
  await wait(on, 20 * 60_000);
  assert.equal(on.plug.seen.sets.filter((one) => !one).length, 2, "the hub's own rule had nothing left to do");

  rig.facts.fail = "no route";
  rig.standIn.dropAll();
  await wait(on, 10_000);
  const unseen = await tap("/printer/power", { on: false });
  assert.deepEqual([unseen.statusCode, unseen.json()], [409, { error: byHandLines.unseen, confirm: "unseen" }]);
  on.plug.break("silent");
  const dead = await tap("/printer/power", { on: true });
  assert.deepEqual([dead.statusCode, dead.json()], [502, { error: lines.notSet }]);
  await app.close();
});

test("the ticks are kept from the phone, and the past prints carry each print's cost", async () => {
  const { app, on, tap } = await hubWith();
  assert.ok(on !== null);
  await wait(on, 20_000);
  assert.equal((await tap("/printer/power/auto", { on: false })).json().power.auto, false);
  assert.equal((await tap("/printer/power/keep", { on: true })).json().power.keepOnce, true);
  assert.equal((await tap("/printer/power/auto", { on: true })).json().power.auto, true);
  await print(on, "hook");
  const past = (await app.inject({ url: "/printer/prints", headers: hub })).json();
  assert.deepEqual(Object.keys(past.prints[0].cost), ["energyWh", "pencePerKwh", "electricityPence", "filamentPence", "totalPence"]);
  assert.ok(past.prints[0].cost.electricityPence > 0 && past.prints[0].cost.filamentPence === null);
  await app.close();
});

test("only the phone's own login switches the plug or its ticks: never Jarvis, Claude Code, the hub's token or the wall; guests and a lockdown change nothing; off means 404", async () => {
  const state = { locked: false };
  const lockdown = { load: async () => {}, locked: () => state.locked, view: () => ({ locked: state.locked }), lock: async () => ({}), undo: async () => ({}) } as unknown as Lockdown;
  const { app, on, tap } = await hubWith({ lockdown });
  assert.ok(on !== null);
  await wait(on, 20_000);
  const routes = [["/printer/power", { on: false, confirm: "hot" }], ["/printer/power", { on: true }], ["/printer/power/auto", { on: false }], ["/printer/power/keep", { on: true }]] as const;
  for (const [url, payload] of routes) {
    for (const headers of [hub, jarvis]) assert.deepEqual([(await app.inject({ method: "POST", url, headers, payload })).statusCode, (await app.inject({ method: "POST", url, headers, payload })).json()], [403, printerFromPhone], url);
    assert.equal((await app.inject({ method: "POST", url, cookies: phone, payload })).statusCode, 403, "the login from another page's origin");
    assert.equal((await app.inject({ method: "POST", url, cookies: { wall_token: fewest.WALL_TOKEN }, payload })).statusCode, 401);
    assert.equal((await app.inject({ method: "POST", url, payload })).statusCode, 401);
  }
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "guest", by: "phone" } })).json().mode, "guest");
  for (const [url, payload] of routes) assert.deepEqual([(await tap(url, payload)).statusCode, (await tap(url, payload)).json()], [409, printerGuest], url);
  assert.equal((await app.inject({ url: "/printer", cookies: phone })).json().power, null, "a guest sees nothing of the plug");
  assert.equal((await app.inject({ method: "POST", url: "/mode", headers: hub, payload: { mode: "normal", by: "phone" } })).json().mode, "normal");
  state.locked = true;
  for (const [url, payload] of routes) assert.deepEqual([(await tap(url, payload)).statusCode, (await tap(url, payload)).json()], [423, printerLocked], url);
  assert.deepEqual([on.plug.seen.sets, on.rig.parts.power?.view().auto, on.rig.parts.power?.view().keepOnce], [[], true, false]);
  await app.close();

  const none = await hubWith({ plug: false });
  for (const [url, payload] of routes) assert.deepEqual([(await none.tap(url, payload)).statusCode, (await none.tap(url, payload)).json()], [404, plugOff], url);
  assert.equal((await none.app.inject({ url: "/printer", cookies: phone })).json().power, null);
  assert.equal((await none.app.inject({ url: "/printer/prints", headers: hub })).statusCode, 200);
  await none.app.close();
});

test("waiting for the plug's address, the card names the setting and nothing is read or switched", async () => {
  const dir = await mkdtemp(join(tmpdir(), "power-wait-"));
  const rig = await liveRig("developer", { dir, plugConfig: { ...config, waiting: ["PRINTER_PLUG_HOST"] } });
  const view = rig.parts.power?.view();
  assert.deepEqual([view?.on, view?.watts, view?.problem], [null, null, lines.waitingFor(["PRINTER_PLUG_HOST"])]);
  assert.deepEqual(await rig.parts.power?.turn(true, null), { ok: false, code: 503, line: lines.waitingFor(["PRINTER_PLUG_HOST"]) });
  rig.parts.stop();
});
