import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { needsDeveloper } from "./mode.js";
import { tooHot, type Plate } from "./sliced.js";
import { askMs, canStartNow, filamentPlan, lines, notYourUpload, optionsLine, question, type Asked, type Refusal } from "./start.js";
import { slicedOf } from "./test-files.js";
import { liveRig, rigCode, rigHost, rigSerial, worked, type PrinterRig } from "./test-rig.js";
import type { StandInMode } from "./stand-in.js";
import { nothingKnown } from "./view.js";

async function rigWith(mode: StandInMode = "developer"): Promise<{ rig: PrinterRig; id: string }> {
  const rig = await liveRig(mode, { dir: await mkdtemp(join(tmpdir(), "start-")) });
  const taken = await rig.parts.receiveSliced(slicedOf([{ plate: 1 }, { plate: 2, picture: null }]), "Hallway hook");
  assert.ok(taken.ok);
  return { rig, id: taken.file.id };
}

function starterOf(rig: PrinterRig) {
  const starter = rig.parts.control.starter;
  assert.ok(starter !== null);
  return starter;
}

async function finish<T>(rig: PrinterRig, work: Promise<T>): Promise<T> {
  return worked(rig, work);
}

test("starting takes two steps: asking gives a question and a one-use yes for that login, and only that yes sends the file and starts the plate", async () => {
  const { rig, id } = await rigWith();
  const starter = starterOf(rig);
  const asked = (await starter.ask("login a", id, 1)) as Asked;
  assert.deepEqual({ ...asked, challenge: asked.challenge.length, until: Date.parse(asked.until) - rig.now() }, { ok: true, challenge: 32, until: askMs, question, file: "Hallway hook", plate: 1, minutes: 91, grams: 12.3, filament: "PLA from AMS slot 1", options: optionsLine, check: notYourUpload });
  assert.equal(question, "Is the plate clear?");
  assert.deepEqual([rig.ftps.calls.length, rig.standIn.seen().commands.includes("project_file")], [0, false], "asking sends nothing");
  const started = await finish(rig, starter.start("login a", asked.challenge));
  assert.deepEqual(started, { ok: true, file: "Hallway hook", plate: 1 });
  assert.deepEqual([rig.ftps.calls.length, rig.standIn.holds("Hallway_hook.gcode.3mf"), rig.standIn.seen().commands.filter((one) => one === "project_file").length], [1, true, 1]);
  await rig.tick(1000);
  const view = rig.parts.watch.facts();
  assert.deepEqual([view.link?.printer?.state, view.link?.printer?.name, view.link?.mode.start.state, view.plate], ["preparing", "Hallway_hook", "works", `${id}01`]);
  assert.deepEqual((await rig.parts.files.running())?.plate, 1);
  assert.ok((await rig.parts.watch.plate())?.png.length ?? 0 > 0);
  const again = await starter.start("login a", asked.challenge);
  assert.deepEqual(again, { ok: false, code: 403, line: lines.wrongYes }, "a yes is used once");
  assert.equal(rig.ftps.calls.length, 1);
  for (const secret of [rigHost, rigSerial, rigCode]) assert.ok(!rig.logs.join("\n").includes(secret));
});

test("a yes from another login, a made-up one, a stale one and one for a plate that was replaced by a newer ask are all refused, and nothing is sent", async () => {
  const { rig, id } = await rigWith();
  const starter = starterOf(rig);
  const asked = (await starter.ask("login a", id, 1)) as Asked;
  for (const [who, yes] of [["login b", asked.challenge], ["login a", "0".repeat(32)], ["login a", asked.challenge.toUpperCase()], ["login a", ""], ["login a", null], ["login a", 7]] as const) assert.deepEqual(await starter.start(who, yes), { ok: false, code: 403, line: lines.wrongYes }, `${who} ${String(yes).slice(0, 6)}`);
  const second = (await starter.ask("login a", id, 2)) as Asked;
  assert.deepEqual(await starter.start("login a", asked.challenge), { ok: false, code: 403, line: lines.wrongYes }, "asking again replaces the first yes");
  await rig.tick(askMs);
  assert.deepEqual(await starter.start("login a", second.challenge), { ok: false, code: 403, line: lines.wrongYes }, "two minutes and it's gone");
  assert.deepEqual([rig.ftps.calls.length, rig.standIn.seen().commands.includes("project_file")], [0, false]);
});

test("asking is refused in plain words when the file or plate isn't there, the printer's busy, or the hub isn't connected", async () => {
  const { rig, id } = await rigWith();
  const starter = starterOf(rig);
  assert.deepEqual(await starter.ask("login a", "ffffffff", 1), { ok: false, code: 404, line: lines.noFile });
  assert.deepEqual(await starter.ask("login a", id, 3), { ok: false, code: 404, line: lines.noPlate });
  for (const [file, plate] of [[7, 1], [id, "1"], [id, 1.5], [null, null]] as const) assert.deepEqual(await starter.ask("login a", file, plate), { ok: false, code: 400, line: lines.shape });
  rig.standIn.startPrint("other", "finish", 5);
  await rig.tick(1000);
  assert.deepEqual(await starter.ask("login a", id, 1), { ok: false, code: 409, line: lines.busy });
  const idle = await rigWith();
  const asked = (await starterOf(idle.rig).ask("login a", idle.id, 1)) as Asked;
  idle.rig.standIn.startPrint("other", "finish", 5);
  await idle.rig.tick(1000);
  assert.deepEqual(await starterOf(idle.rig).start("login a", asked.challenge), { ok: false, code: 409, line: lines.busy }, "it's checked again at the yes");
  idle.rig.facts.fail = "gone";
  idle.rig.standIn.dropAll();
  await idle.rig.tick(1000);
  assert.deepEqual(await starterOf(idle.rig).ask("login a", idle.id, 1), { ok: false, code: 503, line: lines.notLive });
  assert.deepEqual(canStartNow({ phase: "live", live: true, problem: null, trust: null, printer: null, mode: nothingKnown() }, true), { ok: false, code: 503, line: lines.notLive });
});

test("bound to the cloud the printer refuses the file's login: that alone says starting isn't possible, greys it out, and nothing is started", async () => {
  const { rig, id } = await rigWith("cloud");
  const starter = starterOf(rig);
  const asked = (await starter.ask("login a", id, 1)) as Asked;
  const refused = (await finish(rig, starter.start("login a", asked.challenge))) as Refusal;
  assert.deepEqual(refused, { ok: false, code: 409, line: lines.loginRefused });
  assert.ok(refused.line.includes(needsDeveloper));
  assert.deepEqual([rig.ftps.calls.length, rig.standIn.seen().commands.includes("project_file"), rig.parts.watch.facts().link?.mode.start], [1, false, { state: "refused", why: needsDeveloper }]);
  assert.deepEqual(await starter.ask("login a", id, 1), { ok: false, code: 409, line: lines.refused }, "once refused it isn't tried again on this connection");
  rig.standIn.setMode("developer");
  await rig.run(4000);
  assert.equal(rig.parts.watch.facts().link?.mode.start.state, "unknown", "a reconnect forgets it");
  assert.deepEqual(await starter.ask("login a", id, 1), { ok: false, code: 503, line: lines.notHeard }, "what it said before the drop isn't taken as what it's doing now");
  rig.standIn.say({ gcode_state: "IDLE" });
  await rig.tick(1000);
  assert.equal(((await starter.ask("login a", id, 1)) as Asked).ok, true);
});

test("a start the printer refuses or never answers takes the file off the printer again; only a refusal says Developer Mode is needed, and no answer decides nothing", async () => {
  const { rig, id } = await rigWith();
  const starter = starterOf(rig);
  const first = (await starter.ask("login a", id, 1)) as Asked;
  rig.standIn.mute(true);
  const unanswered = (await finish(rig, starter.start("login a", first.challenge))) as Refusal;
  assert.deepEqual(unanswered, { ok: false, code: 504, line: lines.unanswered });
  assert.deepEqual([rig.ftps.calls.length, /^quote = "DELE Hallway_hook\.gcode\.3mf"$/m.test(rig.ftps.calls[1].input), rig.standIn.holds("Hallway_hook.gcode.3mf")], [2, true, false]);
  assert.deepEqual(rig.parts.watch.facts().link?.mode.start, { state: "unknown", why: null });
  assert.doesNotMatch(lines.unanswered, /Developer/);
  assert.equal((await rig.parts.files.running())?.plate, 1, "it may still start, so what was sent is kept");
  rig.standIn.mute(false);
  await rig.parts.files.setRunning({ id, plate: 2, sendAs: "Hallway_hook.gcode.3mf", at: new Date(rig.now()).toISOString(), picture: false });
  const again = (await starter.ask("login a", id, 1)) as Asked;
  rig.standIn.mute(true);
  await finish(rig, starter.start("login a", again.challenge));
  assert.equal((await rig.parts.files.running())?.plate, 1, "a start with no answer is what the printer may be on now");
  const cloud = await rigWith("cloud");
  cloud.rig.ftps.answer = 0;
  const asked = (await starterOf(cloud.rig).ask("login a", cloud.id, 1)) as Asked;
  const refused = (await finish(cloud.rig, starterOf(cloud.rig).start("login a", asked.challenge))) as Refusal;
  assert.deepEqual(refused, { ok: false, code: 409, line: lines.startRefused });
  assert.equal(await cloud.rig.parts.files.running(), null, "a refused one isn't marked as printing");
  assert.deepEqual([cloud.rig.ftps.calls.length, /^quote = "DELE Hallway_hook\.gcode\.3mf"$/m.test(cloud.rig.ftps.calls[1].input), cloud.rig.standIn.seen().refused.includes("project_file")], [2, true, true]);
  assert.deepEqual(cloud.rig.parts.watch.facts().link?.mode.start, { state: "refused", why: needsDeveloper });
});

test("each way the file can fail to arrive has its own line, and none of them starts anything", async () => {
  for (const [code, line, status] of [[90, lines.wrongKey, 502], [7, lines.unreachable, 502], [28, lines.timedOut, 504], [1, lines.failed, 502]] as const) {
    const { rig, id } = await rigWith();
    rig.ftps.answer = code;
    const asked = (await starterOf(rig).ask("login a", id, 1)) as Asked;
    assert.deepEqual(await finish(rig, starterOf(rig).start("login a", asked.challenge)), { ok: false, code: status, line }, String(code));
    assert.deepEqual([rig.standIn.seen().commands.includes("project_file"), rig.parts.watch.facts().link?.mode.start.state], [false, "unknown"], "a failure that isn't a refusal decides nothing about the mode");
  }
  const { rig, id } = await rigWith();
  rig.facts.key = null;
  const asked = (await starterOf(rig).ask("login a", id, 1)) as Asked;
  assert.deepEqual(await finish(rig, starterOf(rig).start("login a", asked.challenge)), { ok: false, code: 409, line: lines.noKey });
  assert.equal(rig.ftps.calls.length, 0, "without the printer's key kept, curl is never run");
});

test("filament: with an AMS each of the plate's filaments goes to the slot holding that type, nearest in colour; with none, or nothing to match one filament but the outside spool, it's the external spool", () => {
  const plate: Plate = { plate: 1, minutes: 1, grams: 1, picture: false, filaments: [{ id: 1, type: "PLA", colour: "#00AA44", grams: 1 }, { id: 3, type: "PETG", colour: null, grams: 1 }] };
  const tray = (slot: number, type: string | null, colour: string | null) => ({ slot, empty: type === null, active: false, type, colour, bambu: false, remain: "unknown" as const });
  const ams = [{ id: 0, trays: [tray(0, "PLA", "#FFFFFF"), tray(1, "PETG", "#F5F5F5"), tray(2, null, null), tray(3, "PLA", "#00AE42")] }];
  const external = { type: "PLA", colour: "#161616", bambu: false, remain: "unknown" as const, active: false };
  assert.deepEqual(filamentPlan(plate, { ams, external }), { useAms: true, mapping: [3, -1, 1], words: "PLA from AMS slot 4, PETG from AMS slot 2" });
  assert.deepEqual(filamentPlan(plate, { ams: [], external }), { useAms: false, mapping: [], words: "the external spool" });
  assert.deepEqual(filamentPlan({ ...plate, filaments: [{ id: 1, type: "ABS", colour: null, grams: 1 }] }, { ams, external }), { line: lines.noSpool("ABS") });
  assert.deepEqual(filamentPlan({ ...plate, filaments: [{ id: 1, type: "PLA", colour: null, grams: 1 }] }, { ams: [{ id: 0, trays: [tray(0, "PETG", null)] }], external }), { useAms: false, mapping: [], words: "the external spool" });
  assert.deepEqual(filamentPlan({ ...plate, filaments: [] }, { ams, external }), { useAms: false, mapping: [], words: "the external spool" });
});

test("a plate hotter than the A1 allows is refused before the question is ever asked, and a file that isn't the one the yes was for is never sent", async () => {
  const { rig, id } = await rigWith();
  const starter = starterOf(rig);
  const hot = await rig.parts.receiveSliced(slicedOf([{ plate: 1, gcode: "G28\nM104 S220\nM109 S360\n" }, { plate: 2 }]), "Too hot");
  assert.ok(hot.ok);
  assert.deepEqual(await starter.ask("login a", hot.file.id, 1), { ok: false, code: 409, line: tooHot("nozzle", 360) });
  assert.equal(((await starter.ask("login a", hot.file.id, 2)) as Asked).ok, true, "only the plate being printed is judged");
  const asked = (await starter.ask("login a", id, 1)) as Asked;
  await writeFile(rig.parts.files.path(id), slicedOf([{ plate: 1, gcode: "G28\nM104 S210\n" }, { plate: 2, picture: null }]));
  assert.deepEqual(await finish(rig, starter.start("login a", asked.challenge)), { ok: false, code: 409, line: lines.changed });
  const fresh = (await starter.ask("login a", id, 1)) as Asked;
  await writeFile(rig.parts.files.path(id), slicedOf([{ plate: 1, gcode: "G28\nM190 S120\n" }, { plate: 2, picture: null }]));
  assert.deepEqual(await finish(rig, starter.start("login a", fresh.challenge)), { ok: false, code: 409, line: tooHot("bed", 120) }, "the temperatures are read again at the yes");
  assert.deepEqual([rig.ftps.calls.length, rig.standIn.seen().commands.includes("project_file")], [0, false]);
});
