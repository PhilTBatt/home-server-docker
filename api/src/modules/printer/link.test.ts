import assert from "node:assert/strict";
import { test } from "node:test";
import { light, pause, projectFile, resume, speed, stop, type Command } from "./commands.js";
import { verificationFailed } from "./errors.js";
import { verificationHms } from "./fixtures.js";
import { backoffMostMs, backoffMs, commandMs, createPrinterLink, lines, mostPending, openingMostMs, pushAllEveryMs, quietMs, quietTooLong, refusedWaitMs, reportTopic, requestTopic, trustAgain, type LinkOptions, type OpenedWire, type PrinterLink, type Sent } from "./link.js";
import { badAccessCode, needsDeveloper } from "./mode.js";
import { createFramer, noPing, packetTypes, readText, refusals, type WireEvents } from "./mqtt.js";
import { hidden, readPrinterSettings } from "./settings.js";
import { createStandIn, type StandIn, type StandInMode } from "./stand-in.js";
import { certificateChanged, notReached, tookTooLong, type Pin } from "./tls.js";

const host = "192.168.47.203";
const serial = "03919ZTESTSERIAL";
const code = "Zx81Qw7k";
const start = Date.parse("2026-12-30T10:00:00.000Z");
const settle = async () => {
  for (let turns = 0; turns < 3; turns++) await new Promise((resolve) => setImmediate(resolve));
};

type Rig = {
  link: PrinterLink;
  standIn: StandIn;
  logs: string[];
  asked: { group: string; command: string; id: number }[];
  facts: { on: boolean; shut: boolean; opens: number; fail: string | null; changes: number; closedWires: number };
  tick(ms?: number): Promise<void>;
  run(ms: number, every?: number): Promise<void>;
  now(): number;
};

function rig(mode: StandInMode = "developer", extra: Partial<LinkOptions> & { accessCode?: string; pad?: number; chunk?: number; open?: (events: WireEvents) => Promise<OpenedWire> } = {}): Rig {
  let clock = start;
  const standIn = createStandIn({ serial, accessCode: extra.accessCode ?? code, mode, pad: extra.pad, chunk: extra.chunk });
  const logs: string[] = [];
  const asked: Rig["asked"] = [];
  const facts = { on: true, shut: false, opens: 0, fail: null as string | null, changes: 0, closedWires: 0 };
  const settings = readPrinterSettings({ PRINTER_HOST: host, PRINTER_SERIAL: serial, PRINTER_ACCESS_CODE: code }).settings!;
  const log = (fields: Record<string, unknown>, message: string) => void logs.push(`${JSON.stringify(fields)} ${message}`);
  const link = createPrinterLink({
    settings,
    now: () => clock,
    on: () => facts.on,
    shut: () => facts.shut,
    random: () => 0.5,
    log: { info: log, warn: log },
    changed: () => void (facts.changes += 1),
    clientId: "hub-test",
    probeLight: extra.probeLight,
    open:
      extra.open ??
      (async (events) => {
        facts.opens += 1;
        if (facts.fail !== null) return { ok: false, why: facts.fail };
        const wire = standIn.connect(events);
        const framer = createFramer();
        return {
          ok: true,
          wire: {
            write: (bytes) => {
              for (const packet of framer.push(bytes).packets) {
                if (packet.type !== packetTypes.publish) continue;
                const topic = readText(packet.body, 0)!;
                assert.equal(topic.words, requestTopic(serial));
                const message = JSON.parse(packet.body.subarray(topic.next).toString("utf8")) as Record<string, Record<string, unknown>>;
                const group = Object.keys(message)[0];
                asked.push({ group, command: String(message[group].command), id: Number(message[group].sequence_id) });
              }
              wire.write(bytes);
            },
            close: () => {
              facts.closedWires += 1;
              wire.close();
            },
          },
        };
      }),
  });
  const tick = async (ms = 0) => {
    clock += ms;
    link.tick();
    await settle();
  };
  return {
    link,
    standIn,
    logs,
    asked,
    facts,
    tick,
    now: () => clock,
    run: async (ms, every = 1000) => {
      for (let passed = 0; passed < ms; passed += every) await tick(every);
    },
  };
}

async function live(mode: StandInMode = "developer", extra: Parameters<typeof rig>[1] = {}): Promise<Rig> {
  const made = rig(mode, extra);
  await made.tick();
  await made.tick(1000);
  assert.equal(made.link.view().phase, "live");
  return made;
}

async function printing(mode: StandInMode = "developer", extra: Parameters<typeof rig>[1] = {}): Promise<Rig> {
  const made = await live(mode, extra);
  made.standIn.startPrint("phone-stand", "finish", 10);
  for (let steps = 0; steps < 6; steps++) made.standIn.step();
  await settle();
  assert.equal(made.link.view().printer!.state, "printing");
  return made;
}

function made(built: ReturnType<typeof speed>): Command {
  assert.equal(built.ok, true);
  return (built as { ok: true; command: Command }).command;
}

async function sent(made: Rig, command: Command): Promise<Sent> {
  const waiting = made.link.send(command);
  await settle();
  return waiting;
}

test("the topics are the printer's own, and the wait before trying again doubles to a minute with half of it left to chance", () => {
  assert.equal(reportTopic("ABC"), "device/ABC/report");
  assert.equal(requestTopic("ABC"), "device/ABC/request");
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 30].map((attempts) => backoffMs(attempts, 1)), [1000, 2000, 4000, 8000, 16_000, 32_000, 60_000, 60_000, 60_000]);
  assert.deepEqual([1, 2, 7].map((attempts) => backoffMs(attempts, 0)), [500, 1000, 30_000]);
  assert.equal(backoffMs(3, 0.5), 3000);
  assert.equal(backoffMs(0, 5), 1000);
  assert.equal(backoffMostMs, 60_000);
});

test("it connects, subscribes to the reports, asks for the version and the whole state once, and the view fills", async () => {
  const made = rig("cloud", { probeLight: false });
  assert.deepEqual([made.link.view().phase, made.link.view().printer], ["off", null]);
  await made.tick();
  assert.equal(made.link.view().phase, "live");
  assert.deepEqual(made.asked.map((one) => `${one.group}.${one.command}`), ["info.get_version", "pushing.pushall"]);
  assert.deepEqual([made.standIn.seen().connects, made.standIn.seen().subscribers, made.standIn.seen().pushAlls, made.facts.opens], [1, 1, 1, 1]);
  const view = made.link.view();
  assert.deepEqual([view.live, view.problem, view.printer!.state, view.printer!.firmware, view.printer!.full, view.printer!.light], [true, null, "idle", "01.09.00.00", true, "on"]);
  assert.deepEqual(view.mode.watch, { state: "works", why: null });
  for (const capability of ["light", "control", "speed", "start"] as const) assert.deepEqual(view.mode[capability], { state: "unknown", why: null });
  assert.equal(made.facts.changes >= 2, true);
  assert.deepEqual(made.link.counts(), { reports: 1, acks: 0, ignored: 0, pushAlls: 1, connects: 1 });
});

test("a whole state of hundreds of kilobytes in small reads still fills the view", async () => {
  const made = await live("cloud", { pad: 400_000, chunk: 1460 });
  assert.equal(made.link.view().printer!.full, true);
  assert.equal(made.link.view().printer!.nozzle.now, 24.5);
});

test("the whole state is asked for once per connection and never more than every five minutes", async () => {
  const made = await live("cloud");
  await made.run(60_000);
  assert.equal(made.standIn.seen().pushAlls, 1);
  made.standIn.dropAll();
  await settle();
  assert.equal(made.link.view().phase, "waiting");
  await made.run(5000);
  assert.equal(made.link.view().phase, "live");
  assert.equal(made.standIn.seen().connects, 2);
  assert.equal(made.standIn.seen().pushAlls, 1);
  assert.notEqual(made.link.view().printer, null);
  await made.run(pushAllEveryMs - 70_000);
  assert.equal(made.standIn.seen().pushAlls, 1);
  await made.run(10_000);
  assert.equal(made.standIn.seen().pushAlls, 2);
  await made.run(30 * 60_000, 20_000);
  assert.equal(made.standIn.seen().pushAlls, 2);
  assert.equal(made.standIn.seen().connects, 2);
  made.standIn.dropAll();
  await settle();
  await made.run(5000);
  assert.equal(made.standIn.seen().pushAlls, 3);
});

test("when the printer can't be reached it tries again after 0.75 s, 1.5 s, 3 s and so on up to 45 s, and starts over once a connection has lasted", async () => {
  const made = rig("cloud");
  made.facts.fail = notReached;
  const tried: number[] = [];
  let before = 0;
  for (let passed = 0; passed <= 200_000; passed += 250) {
    await made.tick(passed === 0 ? 0 : 250);
    if (made.facts.opens !== before) tried.push(passed);
    before = made.facts.opens;
  }
  assert.deepEqual(tried.slice(0, 9), [0, 750, 2250, 5250, 11_250, 23_250, 47_250, 92_250, 137_250]);
  assert.deepEqual([made.link.view().phase, made.link.view().problem, made.link.view().live], ["waiting", notReached, false]);
  made.facts.fail = null;
  await made.run(46_000);
  assert.equal(made.link.view().phase, "live");
  await made.run(31_000);
  made.standIn.dropAll();
  await settle();
  const opens = made.facts.opens;
  await made.tick(749);
  assert.equal(made.facts.opens, opens);
  await made.tick(1);
  assert.equal(made.facts.opens, opens + 1);
});

test("a refused access code is said plainly, greys out watching, and is only tried again five minutes later", async () => {
  const made = rig("cloud", { accessCode: "different" });
  await made.tick();
  const view = made.link.view();
  assert.deepEqual([view.phase, view.problem], ["waiting", refusals[5]]);
  assert.deepEqual(view.mode.watch, { state: "refused", why: badAccessCode });
  assert.equal(made.standIn.seen().refusedLogins, 1);
  await made.run(refusedWaitMs - 2000, 2000);
  assert.equal(made.facts.opens, 1);
  await made.run(4000);
  assert.equal(made.facts.opens, 2);
  assert.equal(made.standIn.seen().refusedLogins, 2);
});

test("no report for a minute in the middle of a print forces a reconnect; an idle printer may stay quiet", async () => {
  const idle = await live("cloud");
  await idle.run(10 * 60_000, 15_000);
  assert.deepEqual([idle.link.view().phase, idle.standIn.seen().connects], ["live", 1]);
  const busy = await printing("cloud");
  await busy.run(quietMs - 2000);
  assert.equal(busy.standIn.seen().connects, 1);
  busy.standIn.step();
  await settle();
  await busy.run(quietMs - 2000);
  assert.equal(busy.standIn.seen().connects, 1);
  await busy.run(3000);
  assert.equal(busy.logs.some((line) => line.includes('"lost"')), true);
  await busy.run(3000);
  assert.deepEqual([busy.link.view().phase, busy.standIn.seen().connects], ["live", 2]);
  const dropped = await printing("cloud");
  dropped.facts.fail = notReached;
  await dropped.run(quietMs + 1000);
  assert.deepEqual([dropped.link.view().phase, dropped.link.view().problem], ["waiting", notReached]);
  const first = rig("cloud").link;
  assert.equal(quietTooLong.length > 0 && first.view().problem === null, true);
});

test("a printer that stops answering pings is dropped and reconnected", async () => {
  const made = await live("cloud");
  made.standIn.mute(true);
  await made.run(57_000);
  assert.deepEqual([made.link.view().phase, made.logs.some((line) => line.includes('"lost"'))], ["live", false]);
  await made.tick(1000);
  await made.tick(1000);
  assert.deepEqual([made.link.view().phase, made.link.view().problem], ["waiting", noPing]);
  made.standIn.mute(false);
  await made.run(3000);
  assert.deepEqual([made.link.view().phase, made.standIn.seen().connects], ["live", 2]);
});

test("in Developer Mode each command is answered, its class becomes known to work, and the printer does it", async () => {
  const made = await printing("developer", { probeLight: false });
  assert.deepEqual(await sent(made, light(false)), { ok: true, sure: true });
  assert.equal(made.link.view().printer!.light, "off");
  assert.deepEqual(await sent(made, pause()), { ok: true, sure: true });
  assert.deepEqual([made.link.view().printer!.state, made.link.view().printer!.stage], ["paused", "paused by someone"]);
  assert.deepEqual(await sent(made, resume()), { ok: true, sure: true });
  assert.deepEqual(await sent(made, built(speed("silent"))), { ok: true, sure: true });
  assert.equal(made.link.view().printer!.speed, "silent");
  assert.deepEqual(await sent(made, stop()), { ok: true, sure: true });
  assert.deepEqual([made.link.view().printer!.state, made.link.view().printer!.errors.map((fault) => fault.code)], ["failed", ["0300-400C"]]);
  made.standIn.put("hook.gcode.3mf");
  assert.deepEqual(await sent(made, built(projectFile({ file: "hook.gcode.3mf", plate: 1, md5: "b".repeat(32) }))), { ok: true, sure: true });
  assert.deepEqual([made.link.view().printer!.state, made.link.view().printer!.name], ["preparing", "hook"]);
  const mode = made.link.view().mode;
  for (const capability of ["watch", "light", "control", "speed", "start"] as const) assert.deepEqual(mode[capability], { state: "works", why: null });
  assert.equal(made.link.counts().acks, 6);
});

function built(result: ReturnType<typeof speed>): Command {
  return made(result);
}

test("every message the hub sends carries a new, higher sequence number", async () => {
  const made = await printing("developer");
  for (const command of [light(true), pause(), resume(), light(false), built(speed("sport"))]) await sent(made, command);
  made.standIn.dropAll();
  await settle();
  await made.run(3000);
  await sent(made, light(true));
  const ids = made.asked.map((one) => one.id);
  assert.equal(ids.length >= 10, true);
  for (let at = 1; at < ids.length; at++) assert.equal(ids[at] > ids[at - 1], true, `${ids[at - 1]} then ${ids[at]}`);
  assert.equal(ids.every((id) => Number.isInteger(id) && id > 10_000), true);
});

test("bound to the cloud the light works and is found out by sending its own state again; pause is refused, greyed with the reason, and not sent twice", async () => {
  const made = await printing("cloud");
  assert.deepEqual(made.asked.filter((one) => one.command === "ledctrl").length, 1);
  assert.deepEqual(made.link.view().mode.light, { state: "works", why: null });
  assert.equal(made.link.view().printer!.light, "on");
  assert.deepEqual(made.link.view().mode.control, { state: "unknown", why: null });
  const reports = made.link.counts().reports;
  assert.deepEqual(await sent(made, pause()), { ok: false, why: "refused", line: needsDeveloper });
  const view = made.link.view();
  assert.deepEqual(view.mode.control, { state: "refused", why: needsDeveloper });
  assert.deepEqual([view.mode.speed.state, view.mode.start.state, view.mode.light.state], ["unknown", "unknown", "works"]);
  assert.equal(view.printer!.state, "printing");
  assert.deepEqual(view.printer!.errors.map((fault) => fault.code), [verificationFailed]);
  assert.equal(made.link.counts().reports, reports + 1);
  const before = made.asked.length;
  assert.deepEqual(await sent(made, stop()), { ok: false, why: "refused", line: needsDeveloper });
  assert.equal(made.asked.length, before);
  assert.deepEqual(await sent(made, built(speed("silent"))), { ok: false, why: "refused", line: needsDeveloper });
  assert.equal(made.asked.length, before + 1);
  assert.equal(made.link.view().mode.speed.state, "refused");
  assert.equal(made.asked.some((one) => ["pause", "resume", "stop", "project_file"].includes(one.command) && one.id < made.asked[before - 1].id && one.command !== "pause"), false);
});

test("in LAN Only without Developer Mode the light's own state sent again is refused, so the light is greyed too", async () => {
  const made = await live("lan");
  assert.deepEqual(made.link.view().mode.light, { state: "refused", why: needsDeveloper });
  assert.equal(made.asked.filter((one) => one.command === "ledctrl").length, 1);
  await made.run(60_000, 5000);
  assert.equal(made.asked.filter((one) => one.command === "ledctrl").length, 1);
  assert.deepEqual(await sent(made, light(false)), { ok: false, why: "refused", line: needsDeveloper });
  assert.equal(made.link.view().printer!.light, "on");
});

test("the mode is never remembered across a reconnect: switching it drops the line, everything is unknown again, and it is found out afresh", async () => {
  const made = await printing("cloud");
  await sent(made, pause());
  assert.equal(made.link.view().mode.control.state, "refused");
  made.standIn.setMode("developer");
  await settle();
  assert.equal(made.link.view().phase, "waiting");
  assert.equal(made.link.view().mode.control.state, "refused");
  await made.tick(1000);
  assert.deepEqual(made.link.view().mode.control, { state: "unknown", why: null });
  await made.tick(1000);
  assert.equal(made.link.view().mode.light.state, "works");
  assert.deepEqual(await sent(made, pause()), { ok: true, sure: true });
  assert.equal(made.link.view().mode.control.state, "works");
});

test("the only commands the hub sends by itself are reads and the light's own state: never pause, resume, stop, a speed or a start", async () => {
  for (const mode of ["cloud", "lan", "developer"] as const) {
    const made = await printing(mode);
    await made.run(10 * 60_000, 10_000);
    made.standIn.dropAll();
    await settle();
    await made.run(20_000);
    assert.deepEqual([...new Set(made.asked.map((one) => one.command))].sort(), ["get_version", "ledctrl", "pushall"], mode);
  }
});

test("speed is only checked when asked, with the speed it's already at, and only during a print", async () => {
  const idle = await live("cloud");
  assert.deepEqual(await idle.link.probe("speed"), { ok: false, why: "nothing to send", line: lines["nothing to send"] });
  const made = await printing("cloud");
  const waiting = made.link.probe("speed");
  await settle();
  assert.deepEqual(await waiting, { ok: false, why: "refused", line: needsDeveloper });
  assert.deepEqual(made.asked.at(-1)!.command, "print_speed");
  assert.equal(made.standIn.report().spd_lvl, 2);
  const free = await printing("developer");
  const asking = free.link.probe("speed");
  await settle();
  assert.deepEqual(await asking, { ok: true, sure: true });
  assert.equal(free.standIn.report().spd_lvl, 2);
  const none = rig("cloud");
  assert.deepEqual(await none.link.probe("light"), { ok: false, why: "nothing to send", line: lines["nothing to send"] });
});

test("the verification fault appearing with one command waiting refuses it, even with no reply; with two waiting it settles neither", async () => {
  const made = await printing("cloud", { probeLight: false });
  made.standIn.mute(true);
  const waiting = made.link.send(pause());
  await settle();
  made.standIn.mute(false);
  made.standIn.say({ hms: [verificationHms] });
  await settle();
  assert.deepEqual(await waiting, { ok: false, why: "refused", line: needsDeveloper });
  assert.equal(made.link.view().mode.control.state, "refused");
  const two = await printing("cloud", { probeLight: false });
  two.standIn.mute(true);
  const first = two.link.send(pause());
  const second = two.link.send(light(false));
  await settle();
  two.standIn.mute(false);
  two.standIn.say({ hms: [verificationHms] });
  await settle();
  await two.tick(commandMs);
  assert.deepEqual([(await first).ok, (await second).ok], [false, false]);
  assert.deepEqual([(await first as { why: string }).why, (await second as { why: string }).why], ["unanswered", "unanswered"]);
  assert.deepEqual([two.link.view().mode.control.state, two.link.view().mode.light.state], ["unknown", "unknown"]);
  const old = await printing("cloud", { probeLight: false });
  old.standIn.say({ hms: [verificationHms] });
  await settle();
  old.standIn.mute(true);
  const later = old.link.send(light(false));
  await settle();
  old.standIn.mute(false);
  old.standIn.say({ hms: [verificationHms], bed_temper: 61 });
  await settle();
  await old.tick(commandMs);
  assert.equal((await later as { why: string }).why, "unanswered");
});

test("a command the printer never answers gives up after ten seconds and decides nothing", async () => {
  const made = await printing("developer", { probeLight: false });
  made.standIn.mute(true);
  const waiting = made.link.send(pause());
  await made.tick(commandMs - 1);
  let done = false;
  void waiting.then(() => void (done = true));
  await settle();
  assert.equal(done, false);
  await made.tick(1);
  assert.deepEqual(await waiting, { ok: false, why: "unanswered", line: lines.unanswered });
  assert.deepEqual(made.link.view().mode.control, { state: "unknown", why: null });
});

test("an answer without a result is taken as answered but proves nothing about the mode", async () => {
  const made = await printing("developer", { probeLight: false });
  made.standIn.mute(true);
  const waiting = made.link.send(pause());
  await settle();
  made.standIn.raw({ print: { sequence_id: String(made.asked.at(-1)!.id), command: "pause", param: "" } });
  await settle();
  assert.deepEqual(await waiting, { ok: true, sure: false });
  assert.equal(made.link.view().mode.control.state, "unknown");
});

test("replies and anything that isn't a status report never reach the printer's state", async () => {
  const made = await printing("developer", { probeLight: false });
  const before = JSON.stringify(made.link.view().printer);
  const counts = made.link.counts();
  made.standIn.raw({ print: { sequence_id: "999999", command: "pause", result: "success", gcode_state: "PAUSE", mc_percent: 99, nozzle_temper: 5 } });
  made.standIn.raw({ print: { sequence_id: "1", command: "gcode_line", result: "success", bed_temper: 150 } });
  made.standIn.raw({ system: { sequence_id: "2", command: "ledctrl", led_mode: "off", lights_report: [{ node: "chamber_light", mode: "off" }] } });
  made.standIn.raw({ print: { gcode_state: "FAILED" } });
  made.standIn.raw("not json at all {");
  made.standIn.raw("[1,2,3]");
  made.standIn.raw('"push_status"');
  made.standIn.raw({ print: { command: "push_status", gcode_state: "FAILED" } }, "device/SOMEONEELSE00000/report");
  made.standIn.raw({ print: { command: "push_status", bed_temper: 150 } }, requestTopic(serial));
  await settle();
  assert.equal(JSON.stringify(made.link.view().printer), before);
  assert.deepEqual(made.link.counts(), { ...counts, ignored: counts.ignored + 9 });
  assert.equal(made.link.view().phase, "live");
  const waiting = made.link.send(pause());
  await settle();
  await waiting;
  made.standIn.raw({ print: { sequence_id: String(made.asked.at(-1)!.id), command: "resume", result: "fail" } });
  await settle();
  assert.equal(made.link.view().mode.control.state, "works");
});

test("while the hub is locked or shut the line is closed and stays closed, nothing is sent, and it comes back after", async () => {
  const made = await printing("developer", { probeLight: false });
  made.standIn.mute(true);
  const waiting = made.link.send(pause());
  made.standIn.mute(false);
  made.facts.shut = true;
  await made.tick(1000);
  assert.deepEqual(await waiting, { ok: false, why: "offline", line: lines.offline });
  assert.deepEqual([made.link.view().phase, made.link.view().live, made.link.view().problem], ["shut", false, null]);
  assert.equal(made.facts.closedWires, 1);
  const opens = made.facts.opens;
  const asked = made.asked.length;
  await made.run(30 * 60_000, 30_000);
  assert.deepEqual([made.facts.opens, made.asked.length, made.link.view().phase], [opens, asked, "shut"]);
  assert.deepEqual(await made.link.send(light(true)), { ok: false, why: "shut", line: lines.shut });
  assert.deepEqual(await made.link.probe("light"), { ok: false, why: "shut", line: lines.shut });
  assert.equal(made.asked.length, asked);
  assert.equal(made.standIn.report().gcode_state, "RUNNING");
  made.facts.shut = false;
  await made.tick(1000);
  assert.equal(made.link.view().phase, "live");
  assert.equal(made.facts.opens, opens + 1);
});

test("switched off it never connects; switched off while live it closes; stopped, it stays stopped", async () => {
  const off = rig("cloud");
  off.facts.on = false;
  await off.run(60_000, 5000);
  assert.deepEqual([off.facts.opens, off.link.view().phase], [0, "off"]);
  assert.deepEqual(await off.link.send(light(true)), { ok: false, why: "off", line: lines.off });
  const made = await live("cloud");
  made.facts.on = false;
  await made.tick(1000);
  assert.deepEqual([made.link.view().phase, made.facts.closedWires], ["off", 1]);
  made.facts.on = true;
  await made.tick(1000);
  assert.equal(made.link.view().phase, "live");
  made.link.stop();
  await settle();
  assert.equal(made.link.view().phase, "off");
  const opens = made.facts.opens;
  await made.run(10 * 60_000, 10_000);
  assert.deepEqual([made.facts.opens, made.link.view().phase], [opens, "off"]);
  assert.deepEqual(await made.link.send(light(true)), { ok: false, why: "off", line: lines.off });
});

test("a connection that finishes opening after the hub was shut is closed at once and never used", async () => {
  let finish: (opened: OpenedWire) => void = () => undefined;
  let closed = 0;
  let written = 0;
  const made = rig("cloud", { open: () => new Promise((resolve) => void (finish = resolve)) });
  await made.tick();
  assert.equal(made.link.view().phase, "opening");
  made.facts.shut = true;
  await made.tick(1000);
  finish({ ok: true, wire: { write: () => void (written += 1), close: () => void (closed += 1) } });
  await settle();
  assert.deepEqual([made.link.view().phase, closed, written], ["shut", 1, 0]);
  const hung = rig("cloud", { open: () => new Promise(() => undefined) });
  await hung.tick();
  await hung.run(openingMostMs - 1000);
  assert.equal(hung.link.view().phase, "opening");
  await hung.tick(1000);
  assert.deepEqual([hung.link.view().phase, hung.link.view().problem], ["waiting", tookTooLong]);
  const thrown = rig("cloud", { open: () => Promise.reject(new Error(`connect ECONNREFUSED ${host}:8883`)) });
  await thrown.tick();
  assert.deepEqual([thrown.link.view().phase, thrown.link.view().problem], ["waiting", notReached]);
});

test("a changed certificate is said plainly and waits five minutes, until trusting again forgets the note and tries at once", async () => {
  const made = rig("cloud");
  made.facts.fail = certificateChanged;
  await made.tick();
  assert.deepEqual([made.link.view().phase, made.link.view().problem], ["waiting", "the printer's certificate changed"]);
  await made.run(60_000, 5000);
  assert.equal(made.facts.opens, 1);
  let forgotten = 0;
  const pin: Pin = { read: async () => null, keep: async () => undefined, forget: async () => void (forgotten += 1) };
  made.facts.fail = null;
  await trustAgain(pin, made.link);
  await made.tick(1);
  assert.deepEqual([forgotten, made.facts.opens, made.link.view().phase], [1, 2, "live"]);
});

test("no more than eight commands wait at once", async () => {
  const made = await printing("developer", { probeLight: false });
  made.standIn.mute(true);
  const waiting = Array.from({ length: mostPending }, () => made.link.send(light(true)));
  assert.deepEqual(await made.link.send(light(true)), { ok: false, why: "busy", line: lines.busy });
  await made.tick(commandMs);
  for (const one of await Promise.all(waiting)) assert.equal(one.ok, false);
});

test("the address, the serial and the access code are in no log line, view, answer or problem, whatever happens", async () => {
  const made = await printing("cloud");
  made.standIn.say({ subtask_name: `stand for ${serial} at ${host}`, gcode_file: `${code}.gcode.3mf` });
  await settle();
  const said: unknown[] = [made.link.view()];
  said.push(await sent(made, pause()), await sent(made, light(false)), await made.link.probe("speed"));
  made.standIn.dropAll();
  await settle();
  said.push(made.link.view());
  made.facts.fail = `connect ECONNREFUSED ${host}:8883 for ${serial} with ${code}`;
  await made.run(5000);
  said.push(made.link.view());
  assert.equal(made.link.view().problem, `connect ECONNREFUSED ${hidden}:8883 for ${hidden} with ${hidden}`);
  made.facts.fail = "x".repeat(5000);
  await made.run(5000);
  assert.equal(made.link.view().problem!.length, 120);
  made.facts.fail = null;
  await made.run(60_000);
  made.facts.shut = true;
  await made.tick(1000);
  said.push(made.link.view(), made.link.counts());
  const wrong = rig("cloud", { accessCode: "different" });
  await wrong.tick();
  said.push(wrong.link.view());
  const everything = `${JSON.stringify(said)}\n${made.logs.join("\n")}\n${wrong.logs.join("\n")}`;
  assert.equal(made.logs.length >= 4, true);
  for (const secret of [host, serial, code]) assert.equal(everything.includes(secret), false);
  assert.equal(everything.includes("stand for [hidden] at [hidden]"), true);
});
