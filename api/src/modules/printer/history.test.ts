import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, stat, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { cameraPicture, fullReport, printScript } from "./fixtures.js";
import { createLastFrames, framesFolder } from "./frames.js";
import { createPrintHistory, historyName, mostPrints, printedMinutes, renameMs, readHistory, readRecord, type PrintRecord, type Prints } from "./history.js";
import { printNotification, tookWords } from "./ping.js";
import { pastPrintsStore } from "./privacy.js";
import { pastPrints } from "./routes.js";
import { heldLog } from "./setup.js";
import { createPrinterState, type PrinterView } from "./state.js";
import { slicedOf } from "./test-files.js";
import { liveRig, printerRig, settled, type PrinterRig } from "./test-rig.js";
import { printerCard, printerWallPage } from "./view.js";

type Bench = { prints: Prints; dir: string; clock: { now: number }; say(report: Record<string, unknown>): PrinterView; step(report: Record<string, unknown>, ms?: number, frame?: Buffer | null): Promise<void>; started: PrintRecord[]; layers: number[]; ended: PrintRecord[]; logs: string[]; again(): Promise<Bench> };

async function bench(dir?: string, most?: number, sliced?: Parameters<typeof createPrintHistory>[0]["sliced"]): Promise<Bench> {
  const folder = dir ?? (await mkdtemp(join(tmpdir(), "print-history-")));
  const clock = { now: Date.parse("2026-12-30T10:00:00.000Z") };
  const state = createPrinterState();
  state.take({ print: { ...fullReport, command: "push_status" } }, clock.now);
  let ids = 0;
  const logs: string[] = [];
  const frames = createLastFrames({ dir: folder });
  const prints = createPrintHistory({ dir: folder, frames, now: () => clock.now, newId: () => (++ids).toString(16).padStart(12, dir === undefined ? "a" : "b"), most, sliced, log: (event) => void logs.push(event) });
  await prints.load();
  const made: Bench = {
    prints,
    dir: folder,
    clock,
    started: [],
    layers: [],
    ended: [],
    logs,
    say(report) {
      state.take({ print: { ...report, command: "push_status" } }, clock.now);
      return state.view(clock.now);
    },
    async step(report, ms = 60_000, frame = null) {
      clock.now += ms;
      prints.watch(made.say(report), () => frame);
      await prints.settled();
    },
    again: () => bench(folder, most, sliced),
  };
  prints.onStart((record) => void made.started.push(record));
  prints.onLayer((_record, layer) => void made.layers.push(layer));
  prints.onEnd((record) => void made.ended.push(record));
  return made;
}

async function run(on: Bench, name: string, kind: "finish" | "fail" = "finish", layers = 3, frame: Buffer | null = cameraPicture(0)): Promise<void> {
  for (const report of printScript(kind, name, layers)) await on.step(report, 60_000, frame);
}

test("a print is opened when it starts and closed when it finishes, with its time, layers and last picture, and the listeners hear each step", async () => {
  const on = await bench();
  on.prints.watch(on.say({}));
  assert.deepEqual([on.prints.current(), await on.prints.list()], [null, []], "an idle printer opens nothing");
  const script = printScript("finish", "hallway-hook", 3);
  await on.step(script[0]);
  const open = on.prints.current();
  assert.deepEqual([open?.name, open?.result, open?.endedAt, open?.layers, open?.startedAt, open?.loaded], ["hallway-hook", "running", null, 3, "2026-12-30T10:01:00.000Z", null]);
  assert.deepEqual(on.started.map((one) => one.id), [open?.id]);
  for (const report of script.slice(1)) await on.step(report, 60_000, cameraPicture(1));
  assert.equal(on.prints.current(), null);
  assert.deepEqual(on.layers, [1, 2, 3]);
  const [record] = await on.prints.list();
  assert.deepEqual([record.result, record.minutes, record.layer, record.layers, record.percent, record.errors, record.frame, record.endedAt, record.hot], ["finished", script.length - 1, 3, 3, 100, [], true, new Date(on.clock.now).toISOString(), false]);
  assert.deepEqual(on.ended.map((one) => [one.id, one.result, one.frame]), [[record.id, "finished", true]], "the end is told once, after the picture is kept");
  assert.deepEqual(await readdir(join(on.dir, framesFolder)), [`${record.id}.jpg`]);
  assert.ok((await readFile(join(on.dir, framesFolder, `${record.id}.jpg`))).equals(cameraPicture(1)));
  assert.equal((await stat(join(on.dir, historyName))).mode & 0o777, 0o600);
  assert.deepEqual(readHistory(await readFile(join(on.dir, historyName), "utf8"))?.prints.map((one) => one.id), [record.id]);
  assert.equal(on.prints.hours(), Math.round(((script.length - 1) / 60) * 10) / 10);
  assert.deepEqual(on.prints.last()?.id, record.id);
  await on.step({});
  await on.step({ gcode_state: "IDLE" });
  assert.equal((await on.prints.list()).length, 1, "a finished printer sitting there opens nothing new");
});

test("a print whose name arrives a report after it starts is one record under the new name, not a phantom one that ended and another", async () => {
  const asked: (string | null)[] = [];
  const on = await bench(undefined, undefined, async (name) => {
    asked.push(name);
    return name === "new-one" ? { title: "New one", plate: 2, minutes: 30, grams: 4, filaments: [] } : null;
  });
  await run(on, "old-one", "finish", 2);
  await on.step({ gcode_state: "PREPARE", mc_percent: 0, layer_num: 0 }, 5 * 60_000);
  assert.equal(on.prints.current()?.name, "old-one", "the printer still says the last print's name");
  const opened = on.prints.current()?.id;
  await on.step({ stg_cur: 2 }, 60_000);
  await on.step({ subtask_name: "new-one", gcode_file: "new-one.gcode.3mf" }, 60_000);
  await on.prints.settled();
  assert.deepEqual([on.prints.current()?.id, on.prints.current()?.name, on.prints.current()?.title, on.prints.current()?.plate], [opened, "new-one", "New one", 2]);
  assert.deepEqual((await on.prints.list()).map((one) => [one.name, one.result]), [["new-one", "running"], ["old-one", "finished"]]);
  assert.deepEqual([on.started.length, on.ended.length, asked], [2, 1, ["old-one", "old-one", "new-one"]]);
  await on.step({ gcode_state: "RUNNING", stg_cur: 0, layer_num: 1 }, 60_000);
  await on.step({ subtask_name: "third", gcode_file: "third.gcode.3mf" }, 60_000);
  assert.deepEqual((await on.prints.list()).map((one) => [one.name, one.result]), [["third", "running"], ["new-one", "unknown"], ["old-one", "finished"]], "once it's printing, another name is another print");
  assert.ok(renameMs <= 10_000);
});

test("a failed print keeps its faults in plain words; one stopped by hand is stopped, not failed; and each new print is its own record, newest first", async () => {
  const on = await bench();
  await run(on, "first", "fail", 4);
  await run(on, "second", "finish", 2);
  const script = printScript("finish", "third", 6);
  for (const report of script.slice(0, 7)) await on.step(report);
  await on.step({ gcode_state: "FAILED", print_error: 0x0300400c, nozzle_target_temper: 0, bed_target_temper: 0 });
  const list = await on.prints.list();
  assert.deepEqual(list.map((one) => [one.name, one.result]), [["third", "stopped"], ["second", "finished"], ["first", "failed"]]);
  assert.deepEqual(list[2].errors.map((one) => one.code), ["0300-4006", "0300-1A00-0002-0002"]);
  assert.ok(list[2].errors.every((one) => one.text.length > 10));
  assert.deepEqual([list[2].layer, list[2].layers], [2, 4]);
  assert.deepEqual(on.prints.news(0).news.map((one) => [one.kind, one.name]), [["failed", "first"], ["finished", "second"]], "a print he stopped himself isn't news");
  const after = on.prints.news(0).news[0].seq;
  assert.deepEqual(on.prints.news(after).news.map((one) => one.name), ["second"]);
  assert.equal(on.prints.news(on.prints.news(0).seq).news.length, 0);
});

test("the hub restarting in the middle of a print carries on with the same record, and one that ended while it was away is closed without a made-up time", async () => {
  const on = await bench();
  const script = printScript("finish", "long-one", 5);
  for (const report of script.slice(0, 7)) await on.step(report);
  const id = on.prints.current()?.id;
  const back = await on.again();
  assert.equal(back.prints.current()?.id, id);
  for (const report of script.slice(0, 8)) back.say(report);
  await back.step(script[8]);
  assert.deepEqual([(await back.prints.list()).length, back.prints.current()?.id, back.started.length], [1, id, 0]);
  const later = await back.again();
  for (const report of script) later.say(report);
  await later.step({});
  const [record] = await later.prints.list();
  assert.deepEqual([record.id, record.result, record.minutes, record.frame], [id, "finished", null, false]);
  assert.equal(later.prints.news(0).news.length, 0, "old news isn't said");
  const other = await bench();
  for (const report of script.slice(0, 7)) await other.step(report);
  const away = await other.again();
  for (const report of printScript("finish", "another", 5).slice(0, 7)) away.say(report);
  await away.step({});
  assert.deepEqual((await away.prints.list()).map((one) => [one.name, one.result, one.minutes]), [["another", "running", null], ["long-one", "unknown", null]]);
  const idle = await (await (async () => {
    const third = await bench();
    for (const report of script.slice(0, 7)) await third.step(report);
    return third;
  })()).again();
  await idle.step({});
  assert.deepEqual((await idle.prints.list()).map((one) => one.result), ["unknown"]);
});

const hook = async (name: string | null) => (name === "hook" ? { title: "Hallway hook", plate: 2, minutes: 90, grams: 12.3, filaments: [] } : null);

test("a print whose end nobody was watching says so: no time taken, no news, and only the slicer's own time in the print hours, or none", async () => {
  for (const [name, hours] of [["hook", 1.5], ["other", 0]] as const) {
    const on = await bench(undefined, undefined, hook);
    const script = printScript("finish", name, 3);
    for (const report of script.slice(0, -1)) await on.step(report);
    on.clock.now += 9 * 60 * 60_000;
    on.prints.watch(on.say(script[script.length - 1]), () => cameraPicture(1), false);
    await on.prints.settled();
    const [record] = await on.prints.list();
    assert.deepEqual([record.result, record.minutes, record.unseenEnd, record.joined, record.frame, on.ended.length, on.prints.news(0).news, on.prints.hours()], ["finished", null, true, undefined, false, 1, [], hours], name);
    assert.deepEqual(readHistory(await readFile(join(on.dir, historyName), "utf8"))?.prints[0], record);
    const seen = await bench(undefined, undefined, hook);
    await run(seen, name);
    assert.deepEqual([(await seen.prints.list())[0].minutes, "unseenEnd" in (await seen.prints.list())[0]], [script.length - 1, false]);
  }
  assert.deepEqual([{ result: "failed", minutes: null, estimateMinutes: 90, percent: 40 }, { result: "unknown", minutes: null, estimateMinutes: 90, percent: null }, { result: "failed", minutes: null, estimateMinutes: null, percent: 40 }, { result: "stopped", minutes: 7, estimateMinutes: 90, percent: 40 }].map((one) => printedMinutes(one as Parameters<typeof printedMinutes>[0])), [36, 0, 0, 7], "one that didn't finish counts the share it had reached");
});

test("the same file printed again while the hub couldn't see is a second print, not one long one; the same print further on is still one", async () => {
  const script = printScript("finish", "hook", 10);
  const layer = (wanted: number) => script.find((one) => one.layer_num === wanted) as Record<string, unknown>;
  for (const [back, results] of [[2, ["running", "unknown"]], [8, ["running"]]] as const) {
    const on = await bench();
    for (const report of script.slice(0, script.indexOf(layer(5)) + 1)) await on.step(report);
    on.clock.now += 5 * 60 * 60_000;
    const later = createPrinterState();
    later.take({ print: { ...fullReport, ...script[0], ...layer(back), gcode_state: "RUNNING", command: "push_status" } }, on.clock.now);
    on.prints.watch(later.view(on.clock.now), () => cameraPicture(1), false);
    await on.prints.settled();
    const list = await on.prints.list();
    assert.deepEqual(list.map((one) => one.result), results, `back at layer ${back}`);
    assert.equal(list[0].joined, back === 2 ? true : undefined);
    if (back === 2) assert.deepEqual([list[1].unseenEnd, list[1].minutes, list[1].frame, on.prints.news(0).news], [true, null, false, []]);
  }
});

test("a print the hub joined part way says so and gives no time taken; one it meets at the start doesn't", async () => {
  const script = printScript("finish", "hook", 6);
  const middle = script.findIndex((one) => one.layer_num === 3);
  const on = await bench(undefined, undefined, hook);
  for (const report of script.slice(0, middle)) on.say(report);
  for (const report of script.slice(middle)) await on.step(report);
  const [record] = await on.prints.list();
  assert.deepEqual([record.joined, record.unseenEnd, record.result, record.minutes, on.prints.hours(), on.prints.news(0).news.map((one) => [one.kind, one.minutes])], [true, undefined, "finished", null, 1.5, [["finished", null]]]);
  assert.equal(readHistory(await readFile(join(on.dir, historyName), "utf8"))?.prints[0].joined, true);
  for (const odd of [{ ...record, joined: false }, { ...record, unseenEnd: "yes" }, { ...record, joined: null }]) assert.equal(readRecord(odd), null);
  const first = await bench();
  const layer = script.findIndex((one) => one.layer_num === 1);
  for (const report of script.slice(0, layer)) first.say(report);
  await first.step({ ...script[layer], mc_percent: 1 });
  assert.deepEqual([first.prints.current()?.layer, "joined" in (first.prints.current() ?? {})], [1, false]);
});

async function lostAt(more: { shut?: boolean; forMs: number; endAt?: number }) {
  const sent: Notification[] = [];
  const rig = await liveRig("cloud", { dir: await mkdtemp(join(tmpdir(), "print-lost-")), send: async (note) => void sent.push(note) });
  rig.standIn.startPrint("hallway-hook", "finish", 4);
  for (let steps = 0; steps < 8; steps++) {
    rig.standIn.step();
    await rig.tick(20_000);
  }
  assert.equal(rig.parts.prints.current()?.result, "running");
  if (more.shut === true) rig.facts.shut = true;
  else {
    rig.facts.fail = "no route";
    rig.standIn.dropAll();
  }
  await rig.tick(1000);
  if (more.endAt === undefined) while (rig.standIn.step()) continue;
  await rig.run(more.forMs, 10_000);
  rig.facts.shut = false;
  rig.facts.fail = null;
  for (let passed = 0; passed < 6 * 60_000; passed += 5000) {
    if (passed === more.endAt) while (rig.standIn.step()) continue;
    rig.standIn.say({ wifi_signal: `-${40 + ((passed / 5000) % 9)}dBm` });
    await rig.tick(5000);
  }
  await rig.parts.prints.settled();
  const [record] = await rig.parts.prints.list();
  return { rig, sent, record };
}

test("a print that ended while the line was down, or in a lockdown, isn't given the time the hub came back: no time taken, a ping that only says it finished, and no Finished at on the card", async () => {
  for (const shut of [false, true]) {
    const { rig, sent, record } = await lostAt({ shut, forMs: 9 * 60 * 60_000 });
    assert.deepEqual([record.result, record.minutes, record.unseenEnd, sent.map((note) => note.message), rig.parts.prints.news(0).news, rig.parts.prints.hours()], ["finished", null, true, ["hallway-hook has finished."], [], 0], shut ? "locked down" : "line down");
    assert.deepEqual([printerCard(rig.parts.watch.facts(), rig.now(), false).endedClock, printerWallPage(rig.parts.watch.facts(), false).endedClock, pastPrints([record], 0, rig.now()).prints[0].endedClock], [null, null, null]);
    rig.parts.stop();
  }
});

test("a short drop, or an end the hub sees for itself just after a longer one, still gives the time", async () => {
  const short = await lostAt({ forMs: 40_000 });
  assert.deepEqual([short.record.result, short.record.unseenEnd, typeof short.record.minutes, short.sent.length], ["finished", undefined, "number", 1]);
  short.rig.parts.stop();
  const after = await lostAt({ forMs: 30 * 60_000, endAt: 4 * 60_000 });
  assert.deepEqual([after.record.result, after.record.unseenEnd, typeof after.record.minutes], ["finished", undefined, "number"]);
  after.rig.parts.stop();
});

test("the hub's file facts reach a print even when the printer reports it before answering the start", async () => {
  const rig = printerRig("developer", { dir: await mkdtemp(join(tmpdir(), "print-early-")) });
  await rig.parts.ready();
  for (let turns = 0; turns < 3; turns++) await rig.tick(1000);
  const taken = await rig.parts.receiveSliced(slicedOf([{ plate: 1 }]), "Early bird");
  const starter = rig.parts.control.starter;
  assert.ok(taken.ok && starter !== null);
  const asked = await starter.ask("login a", taken.file.id, 1);
  assert.ok(asked.ok);
  rig.standIn.mute(true);
  const starting = starter.start("login a", asked.challenge);
  for (let turns = 0; !rig.standIn.seen().commands.includes("project_file"); turns++) {
    assert.ok(turns < 2000, "the start was never sent");
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  rig.standIn.mute(false);
  rig.standIn.say({ ...printScript("finish", "Early_bird", 3)[0] });
  await rig.tick(1000);
  await rig.tick(1000);
  await rig.parts.prints.settled();
  const record = rig.parts.prints.current();
  assert.deepEqual([record?.name, record?.title, record?.plate, record?.estimateMinutes, record?.grams], ["Early_bird", "Early bird", 1, 91, 12.3]);
  for (let id = 10_000; id < 10_050; id++) rig.standIn.raw({ print: { command: "project_file", sequence_id: String(id), result: "success" } });
  assert.equal((await starting).ok, true);
  await settled();
  assert.equal((await rig.parts.files.running())?.id, taken.file.id);
  rig.parts.stop();
});

test("when the hub holds the sliced file, the record takes its title, plate, estimate and filament; the printer's own loaded spool is kept either way", async () => {
  const asked: (string | null)[] = [];
  const on = await bench(undefined, undefined, async (name) => {
    asked.push(name);
    return name === "hook" ? { title: "Hallway hook", plate: 2, minutes: 91, grams: 12.3, filaments: [{ type: "PLA", colour: "#161616", grams: 12.3 }] } : null;
  });
  on.say({ ams: { tray_now: "254" } });
  await run(on, "hook");
  await run(on, "other");
  const [other, hook] = await on.prints.list();
  assert.deepEqual([hook.title, hook.plate, hook.estimateMinutes, hook.grams, hook.filaments, hook.loaded], ["Hallway hook", 2, 91, 12.3, [{ type: "PLA", colour: "#161616", grams: 12.3 }], { type: "PLA", colour: "#161616" }]);
  assert.deepEqual([other.title, other.plate, other.estimateMinutes, other.filaments], [null, null, null, []]);
  assert.deepEqual(asked, ["hook", "other"]);
  assert.equal(on.started[0].title, "Hallway hook", "listeners are told once the file's facts are in");
});

test("the list is read strictly: a file with anything odd in it is not used, and the count is capped with the oldest and its picture dropped", async () => {
  const on = await bench(undefined, 2);
  await run(on, "one");
  await run(on, "two");
  const text = await readFile(join(on.dir, historyName), "utf8");
  const good = JSON.parse(text) as { v: number; minutes: number; prints: Record<string, unknown>[] };
  assert.equal(readHistory(text)?.prints.length, 2);
  const record = good.prints[0];
  for (const odd of [{ ...record, extra: 1 }, { ...record, id: "../../etc" }, { ...record, name: "a\u202eb" }, { ...record, name: "n".repeat(81) }, { ...record, result: "great" }, { ...record, result: "running" }, { ...record, minutes: -1 }, { ...record, startedAt: "yesterday" }, { ...record, errors: [{ code: "x", text: "y" }] }, { ...record, filaments: [{ type: "PLA", colour: "red", grams: 1 }] }, { ...record, frame: "yes" }, { ...record, plate: 0 }, (({ hot: _hot, ...rest }) => rest)(record as { hot: unknown })]) assert.equal(readRecord(odd), null, JSON.stringify(odd).slice(0, 80));
  assert.notEqual(readRecord(record), null);
  for (const bad of ["{", "[]", JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, more: 1 }), JSON.stringify({ ...good, prints: [record, record] }), JSON.stringify({ ...good, prints: Array.from({ length: mostPrints + 1 }, () => record) })]) assert.equal(readHistory(bad), null, bad.slice(0, 40));
  await run(on, "three");
  assert.deepEqual((await on.prints.list()).map((one) => one.name), ["three", "two"]);
  assert.equal((await readdir(join(on.dir, framesFolder))).length, 2, "the dropped print's picture went with it");
  const broken = await mkdtemp(join(tmpdir(), "print-history-bad-"));
  await mkdir(broken, { recursive: true });
  await writeFile(join(broken, historyName), JSON.stringify({ ...good, prints: [{ ...record, name: "<script>\u0000" }] }));
  const from = await bench(broken);
  assert.deepEqual([await from.prints.list(), from.logs], [[], ["unreadable"]]);
});

test("a list that can't be read never stops prints being recorded, even when saying so fails; what's said before the log is ready is held and said once it is", async () => {
  const broken = await mkdtemp(join(tmpdir(), "print-history-throws-"));
  await writeFile(join(broken, historyName), "{}");
  const state = createPrinterState();
  const at = Date.parse("2026-12-30T10:00:00.000Z");
  const prints = createPrintHistory({
    dir: broken,
    frames: createLastFrames({ dir: broken }),
    now: () => at,
    log: () => {
      throw new ReferenceError("Cannot access 'app' before initialization");
    },
  });
  await prints.load().catch(() => undefined);
  state.take({ print: { ...fullReport, command: "push_status" } }, at);
  for (const report of printScript("finish", "after-a-bad-list", 3).slice(0, 2)) {
    state.take({ print: { ...report, command: "push_status" } }, at);
    prints.watch(state.view(at));
  }
  assert.equal(prints.current()?.name, "after-a-bad-list");
  const log = heldLog(2);
  const said: string[] = [];
  log.warn?.({ a: 1 }, "first");
  log.info?.({ a: 2 }, "second");
  log.warn?.({ a: 3 }, "dropped");
  assert.equal(said.length, 0);
  log.to({ info: (fields, message) => void said.push(`info ${message} ${JSON.stringify(fields)}`), warn: (fields, message) => void said.push(`warn ${message} ${JSON.stringify(fields)}`) });
  log.warn?.({ a: 4 }, "now");
  assert.deepEqual(said, ['warn first {"a":1}', 'info second {"a":2}', 'warn now {"a":4}']);
  log.to({
    warn: () => {
      throw new Error("no");
    },
  });
  assert.doesNotThrow(() => log.warn?.({}, "safe"));
});

test("forgetting past prints drops every record, picture and the hours, but never the print that's running; a forgotten picture just isn't offered", async () => {
  const on = await bench();
  await run(on, "one");
  await run(on, "two");
  const frames = createLastFrames({ dir: on.dir });
  await frames.forget();
  assert.deepEqual((await on.prints.list()).map((one) => one.frame), [false, false]);
  for (const report of printScript("finish", "now", 5).slice(0, 7)) await on.step(report);
  const store = pastPrintsStore(on.prints, join(on.dir, historyName));
  assert.deepEqual([(await store.count(new Date())).items, (await store.count(new Date())).unit, store.id], [3, "prints", "past-prints"]);
  assert.equal(await store.forget?.(new Date()), "forgot");
  assert.deepEqual([(await on.prints.list()).map((one) => one.name), on.prints.hours(), on.prints.news(0).news], [["now"], 0, []]);
  const idle = await bench();
  await run(idle, "one");
  await pastPrintsStore(idle.prints, join(idle.dir, historyName)).forget?.(new Date());
  assert.deepEqual([await idle.prints.list(), await readdir(idle.dir).then((names) => names.includes(historyName)), await readdir(join(idle.dir, framesFolder))], [[], false, []]);
});

test("past prints that couldn't be forgotten say so: none is dropped when the list can't be saved under a running print, and a picture that won't delete is tried again next time", async () => {
  const dir = await mkdtemp(join(tmpdir(), "print-forget-"));
  const clock = { now: Date.parse("2026-12-30T10:00:00.000Z") };
  const state = createPrinterState();
  state.take({ print: { ...fullReport, command: "push_status" } }, clock.now);
  let full = false;
  let ids = 0;
  const frames = createLastFrames({ dir });
  const saved = (file: string, text: string) => (full ? Promise.reject(Object.assign(new Error("no room"), { code: "ENOSPC" })) : writeFile(file, text));
  const prints = createPrintHistory({ dir, frames, now: () => clock.now, newId: () => (++ids).toString(16).padStart(12, "a"), save: saved });
  await prints.load();
  const printed = async (name: string, steps?: number) => {
    for (const report of printScript("finish", name, 5).slice(0, steps)) {
      clock.now += 60_000;
      state.take({ print: { ...report, command: "push_status" } }, clock.now);
      prints.watch(state.view(clock.now), () => cameraPicture(0));
      await prints.settled();
    }
  };
  await printed("one");
  await printed("two", 7);
  const store = pastPrintsStore(prints, join(dir, historyName));
  const hours = prints.hours();
  assert.ok(hours > 0);
  full = true;
  await assert.rejects(async () => store.forget?.(new Date()), /no room/);
  assert.deepEqual([(await prints.list()).map((one) => [one.name, one.frame]), prints.hours(), readHistory(await readFile(join(dir, historyName), "utf8"))?.prints.length], [[["two", false], ["one", true]], hours, 2]);
  full = false;
  const { remove } = frames.store;
  frames.store.remove = () => Promise.reject(Object.assign(new Error("not allowed"), { code: "EACCES" }));
  for (const time of ["first", "again"]) await assert.rejects(async () => store.forget?.(new Date()), /pictures couldn't be deleted/, time);
  frames.store.remove = remove;
  assert.equal(await store.forget?.(new Date()), "forgot");
  assert.deepEqual([await readdir(join(dir, framesFolder)), readHistory(await readFile(join(dir, historyName), "utf8"))?.prints.map((one) => one.name)], [[], ["two"]]);
});

test("the ping: finished is an ordinary one that bedtime holds, failed is louder and only urgent while a heater is still on, a stop by hand sends nothing, and none carries a picture", () => {
  const base = { name: "hallway-hook", minutes: 95, layer: 12, layers: 40, errors: [{ code: "0300-4006", text: "The print stopped because the nozzle is clogged." }], hot: false };
  assert.deepEqual(printNotification({ ...base, result: "finished" }), { title: "Print finished", message: "hallway-hook finished after 1 h 35 min.", tags: "white_check_mark", click: appLinks.printer, unbatched: true });
  assert.deepEqual(printNotification({ ...base, result: "failed" }), { title: "Print failed", message: "hallway-hook failed at layer 12 of 40: The print stopped because the nozzle is clogged.", tags: "warning", click: appLinks.printer, priority: 4, unbatched: true });
  assert.deepEqual(printNotification({ ...base, result: "failed", hot: true, errors: [] }), { title: "Print failed", message: "hallway-hook failed at layer 12 of 40. It's still heating.", tags: "warning", click: appLinks.printer, priority: 4, unbatched: true, urgent: true });
  assert.deepEqual([printNotification({ ...base, result: "stopped" }), printNotification({ ...base, result: "unknown" }), printNotification({ ...base, result: "running" })], [null, null, null]);
  assert.equal(printNotification({ ...base, name: null, minutes: null, result: "finished" })?.message, "The print has finished.");
  assert.deepEqual([tookWords(0), tookWords(45), tookWords(120), tookWords(125)], ["under a minute", "45 min", "2 h", "2 h 5 min"]);
  assert.equal(appLinks.printer, "https://hub.home/#workshop/print");
  for (const note of [printNotification({ ...base, result: "finished" }), printNotification({ ...base, result: "failed", hot: true })]) assert.deepEqual(Object.keys(note ?? {}).filter((key) => !["title", "message", "tags", "click", "priority", "unbatched", "urgent"].includes(key)), []);
});

async function printOn(rig: PrinterRig, name: string, kind: "finish" | "fail"): Promise<void> {
  rig.standIn.startPrint(name, kind, 3);
  do {
    rig.standIn.cameraFrame();
    await rig.tick(1000);
  } while (rig.standIn.step());
  rig.standIn.cameraFrame();
  await rig.tick(1000);
  await rig.tick(1000);
  await rig.parts.prints.settled();
  await rig.tick(1000);
}

test("wired up: a print the stand-in runs posts started and finished or failed to the feed as counts only, pings the phone once without the picture, and keeps the camera's last frame with the record", async () => {
  const posted: { kind: string; facts: unknown }[] = [];
  const sent: Notification[] = [];
  const rig = await liveRig("cloud", { dir: await mkdtemp(join(tmpdir(), "print-wired-")), events: { post: (kind, facts) => (posted.push({ kind, facts }), null) }, send: async (note) => void sent.push(note) });
  await printOn(rig, "secret-file-name", "finish");
  await printOn(rig, "second-one", "fail");
  assert.deepEqual(posted, [{ kind: "print.started", facts: {} }, { kind: "print.finished", facts: { minutes: 0 } }, { kind: "print.started", facts: {} }, { kind: "print.failed", facts: {} }]);
  assert.ok(!JSON.stringify(posted).includes("secret"), "no file name reaches the feed");
  assert.deepEqual(sent.map((note) => [note.title, note.click, note.urgent]), [["Print finished", appLinks.printer, undefined], ["Print failed", appLinks.printer, undefined]]);
  assert.ok(sent.every((note) => !/\/9j\/|jpeg|base64|camera/i.test(JSON.stringify(note))));
  const list = await rig.parts.prints.list();
  assert.deepEqual(list.map((one) => [one.name, one.result, one.frame]), [["second-one", "failed", true], ["secret-file-name", "finished", true]]);
  const facts = rig.parts.watch.facts();
  assert.deepEqual([facts.ended?.result, facts.camera?.last?.id], ["failed", list[0].id]);
  const hot: Notification[] = [];
  const heated = await liveRig("cloud", { send: async (note) => void hot.push(note) });
  heated.standIn.startPrint("hot-one", "finish", 5);
  for (let steps = 0; steps < 7; steps++) {
    heated.standIn.step();
    await heated.tick(1000);
  }
  heated.standIn.say({ gcode_state: "FAILED", print_error: 0x03004006 });
  await heated.tick(1000);
  await heated.tick(1000);
  await heated.parts.prints.settled();
  assert.deepEqual(hot.map((note) => [note.title, note.urgent, note.priority]), [["Print failed", true, 4]], "failed with the nozzle still told to heat is urgent");
});

test("a list that can't be read is never written over by the next print, which is still followed; putting it right or forgetting it starts the keeping again", async () => {
  const on = await bench();
  await run(on, "one");
  const text = await readFile(join(on.dir, historyName), "utf8");
  await writeFile(join(on.dir, historyName), "{ broken");
  const after = await bench(on.dir);
  assert.equal(after.prints.damaged(), true);
  await run(after, "two");
  assert.deepEqual([(await after.prints.list()).map((one) => one.name), await readFile(join(on.dir, historyName), "utf8")], [["two"], "{ broken"]);
  assert.equal((await readdir(join(on.dir, framesFolder))).length, 2, "the older print's picture is left alone");
  await writeFile(join(on.dir, historyName), text);
  const right = await bench(on.dir);
  assert.deepEqual([right.prints.damaged(), (await right.prints.list()).map((one) => one.name)], [false, ["one"]]);
  await writeFile(join(on.dir, historyName), "{ broken");
  const gone = await bench(on.dir);
  await gone.prints.forget();
  assert.equal(gone.prints.damaged(), false);
  await run(gone, "three");
  assert.equal(readHistory(await readFile(join(on.dir, historyName), "utf8"))?.prints[0].name, "three");
  const shut = await mkdtemp(join(tmpdir(), "print-history-shut-"));
  await mkdir(join(shut, historyName));
  assert.equal((await bench(shut)).prints.damaged(), true, "a file the hub isn't let open is no more an empty list than a broken one");
});

test("a print that turns out to have another name drops the title, grams and estimate looked up for the old one", async () => {
  const on = await bench(undefined, undefined, async (name) => (name === "old-one" ? { title: "Old one", plate: 1, minutes: 30, grams: 40, filaments: [{ type: "PLA", colour: null, grams: 40 }] } : null));
  await run(on, "old-one", "finish", 2);
  await on.step({ gcode_state: "PREPARE", mc_percent: 0, layer_num: 0 }, 5 * 60_000);
  await on.step({ subtask_name: "from-a-card", gcode_file: "from-a-card.gcode.3mf" }, 60_000);
  await on.prints.settled();
  const now = on.prints.current();
  assert.deepEqual([now?.name, now?.title, now?.plate, now?.estimateMinutes, now?.grams, now?.filaments], ["from-a-card", null, null, null, null, []]);
});
