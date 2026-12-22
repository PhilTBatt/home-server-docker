import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import tls from "node:tls";
import { makeCertificate } from "./cert.js";
import { light, pause, projectFile, pushAll, speed, stop, type Command } from "./commands.js";
import { verificationFailed } from "./errors.js";
import { fullReport, recorded, toRecord, verificationHms } from "./fixtures.js";
import { connectPacket, createMqttClient, encodePacket, packetTypes, refusals, text, type MqttClient, type Wire } from "./mqtt.js";
import { allowed, createStandIn, type StandIn, type StandInMode } from "./stand-in.js";
import { createPrinterState } from "./state.js";
import { createPin, openPinned } from "./tls.js";

const serial = "03919ZTESTSERIAL";
const code = "Zx81Qw7k";
const report = `device/${serial}/report`;
const request = `device/${serial}/request`;
const leftOpen: (() => void)[] = [];
after(() => {
  for (const close of leftOpen) close();
});
const settle = () => new Promise((resolve) => setImmediate(resolve));

type Line = { mqtt: MqttClient; events: string[]; messages: Record<string, unknown>[]; ask(command: Command, id?: string): Promise<void> };

async function join_(standIn: StandIn, password = code, topic = report): Promise<Line> {
  const events: string[] = [];
  const messages: Record<string, unknown>[] = [];
  let wire: Wire | undefined;
  const mqtt: MqttClient = createMqttClient({
    wire: { write: (bytes) => wire!.write(bytes), close: () => wire!.close() },
    clientId: "test",
    username: "bblp",
    password,
    connected: () => {
      events.push("connected");
      mqtt.subscribe(topic);
    },
    subscribed: (granted) => events.push(`subscribed ${granted}`),
    message: (from, payload) => {
      assert.equal(from, report);
      messages.push(JSON.parse(payload.toString("utf8")) as Record<string, unknown>);
    },
    closed: (why, refusal) => events.push(`closed ${why} ${refusal}`),
  });
  wire = standIn.connect({ data: (chunk) => mqtt.heard(chunk), closed: () => mqtt.wireClosed() });
  mqtt.start(0);
  await settle();
  return {
    mqtt,
    events,
    messages,
    ask: async (command, id = "5") => {
      mqtt.publish(request, JSON.stringify(command.body(id)));
      await settle();
    },
  };
}

function built(result: ReturnType<typeof speed>): Command {
  assert.equal(result.ok, true);
  return (result as { ok: true; command: Command }).command;
}

test("the right user and access code get in and can subscribe to the printer's own reports only", async () => {
  const standIn = createStandIn({ serial, accessCode: code });
  const line = await join_(standIn);
  assert.deepEqual(line.events, ["connected", "subscribed true"]);
  assert.deepEqual([standIn.seen().connects, standIn.seen().subscribers, standIn.seen().refusedLogins], [1, 1, 0]);
  const other = await join_(standIn, code, "device/SOMEONEELSE00000/report");
  assert.deepEqual(other.events, ["connected", "subscribed false"]);
  standIn.say({ bed_temper: 40 });
  await settle();
  assert.equal(line.messages.length, 1);
  assert.equal(other.messages.length, 0);
});

test("a wrong access code is CONNACK 5 and the line is closed; so is a wrong user, and an older MQTT is CONNACK 1", async () => {
  const standIn = createStandIn({ serial, accessCode: code });
  const wrong = await join_(standIn, "wrong000");
  assert.deepEqual(wrong.events, [`closed ${refusals[5]} 5`]);
  assert.equal(standIn.seen().refusedLogins, 1);
  assert.equal(standIn.seen().connects, 0);
  for (const [bytes, returned] of [
    [connectPacket({ clientId: "x", username: "admin", password: code, keepAliveSeconds: 60 }), 5],
    [encodePacket(packetTypes.connect, 0, Buffer.concat([text("MQTT"), Buffer.from([4, 0x02, 0, 60]), text("x")])), 5],
    [encodePacket(packetTypes.connect, 0, Buffer.concat([text("MQIsdp"), Buffer.from([3, 0xc2, 0, 60]), text("x"), text("bblp"), text(code)])), 1],
    [encodePacket(packetTypes.connect, 0, Buffer.from([0, 9])), 1],
  ] as const) {
    const got: Buffer[] = [];
    let closed = 0;
    standIn.connect({ data: (chunk) => void got.push(chunk), closed: () => void (closed += 1) }).write(bytes);
    await settle();
    assert.equal(Buffer.concat(got).toString("hex"), `200200${returned.toString(16).padStart(2, "0")}`);
    assert.equal(closed, 1);
  }
  const silent: Buffer[] = [];
  let ended = 0;
  standIn.connect({ data: (chunk) => void silent.push(chunk), closed: () => void (ended += 1) }).write(encodePacket(packetTypes.pingreq, 0));
  await settle();
  assert.deepEqual([silent.length, ended], [0, 1]);
});

test("pushall is answered with the whole report under the sequence asked with, and the version with its parts", async () => {
  const standIn = createStandIn({ serial, accessCode: code, pad: 300_000, chunk: 1400 });
  const line = await join_(standIn);
  await line.ask(pushAll(), "812");
  const print = line.messages[0].print as Record<string, unknown>;
  assert.deepEqual([print.command, print.msg, print.sequence_id, print.gcode_state], ["push_status", 0, "812", "IDLE"]);
  assert.equal(JSON.stringify(line.messages[0]).length > 300_000, true);
  for (const key of Object.keys(fullReport)) assert.equal(Object.hasOwn(print, key), true, key);
  const state = createPrinterState();
  assert.equal(state.take(line.messages[0], 0), "report");
  assert.equal(state.view(0).full, true);
  assert.equal(standIn.seen().pushAlls, 1);
  assert.equal(JSON.stringify(standIn.report()).includes(serial), false);
});

test("what each mode lets through: reading always, the light bound to the cloud or in Developer Mode, the rest in Developer Mode only", () => {
  const table: Record<string, Record<StandInMode, boolean>> = {
    pushall: { cloud: true, lan: true, developer: true },
    get_version: { cloud: true, lan: true, developer: true },
    ledctrl: { cloud: true, lan: false, developer: true },
    pause: { cloud: false, lan: false, developer: true },
    resume: { cloud: false, lan: false, developer: true },
    stop: { cloud: false, lan: false, developer: true },
    print_speed: { cloud: false, lan: false, developer: true },
    project_file: { cloud: false, lan: false, developer: true },
    gcode_line: { cloud: false, lan: false, developer: true },
  };
  for (const [command, modes] of Object.entries(table)) for (const mode of ["cloud", "lan", "developer"] as const) assert.equal(allowed(mode, command), modes[mode], `${command} in ${mode}`);
});

test("bound to the cloud, pause is refused: the reply says fail, the verification fault follows, and the printer does nothing", async () => {
  const standIn = createStandIn({ serial, accessCode: code, mode: "cloud" });
  const line = await join_(standIn);
  standIn.startPrint("benchy");
  for (let steps = 0; steps < 6; steps++) standIn.step();
  await settle();
  line.messages.length = 0;
  await line.ask(pause(), "31");
  assert.deepEqual(line.messages[0], { print: { sequence_id: "31", command: "pause", param: "", result: "fail", reason: "mqtt message verify failed" } });
  assert.deepEqual((line.messages[1].print as Record<string, unknown>).hms, [verificationHms]);
  assert.equal(standIn.report().gcode_state, "RUNNING");
  const state = createPrinterState();
  state.take(line.messages[1], 0);
  assert.deepEqual(state.view(0).errors.map((fault) => fault.code), [verificationFailed]);
  await line.ask(light(false), "32");
  assert.deepEqual((line.messages[2].system as Record<string, unknown>).result, "success");
  assert.deepEqual(standIn.report().lights_report, [{ node: "chamber_light", mode: "off" }]);
  assert.deepEqual(standIn.seen().refused, ["pause"]);
});

test("in LAN Only the light is refused too; in Developer Mode everything is taken and acted on", async () => {
  const lan = createStandIn({ serial, accessCode: code, mode: "lan" });
  const first = await join_(lan);
  await first.ask(light(false));
  await first.ask(built(speed("sport")));
  assert.deepEqual(lan.seen().refused, ["ledctrl", "print_speed"]);
  assert.deepEqual(lan.report().lights_report, [{ node: "chamber_light", mode: "on" }]);
  assert.equal(lan.report().spd_lvl, 2);
  const developer = createStandIn({ serial, accessCode: code, mode: "developer" });
  const line = await join_(developer);
  developer.startPrint("benchy");
  for (let steps = 0; steps < 6; steps++) developer.step();
  await line.ask(light(false));
  await line.ask(built(speed("silent")));
  await line.ask(pause());
  assert.deepEqual([developer.report().spd_lvl, developer.report().spd_mag, developer.report().gcode_state, developer.report().stg_cur], [1, 50, "PAUSE", 16]);
  await line.ask({ ...pause(), name: "resume", body: (id) => ({ print: { sequence_id: id, command: "resume", param: "" } }) });
  assert.equal(developer.report().gcode_state, "RUNNING");
  await line.ask(stop());
  assert.deepEqual([developer.report().gcode_state, developer.report().print_error], ["FAILED", 0x0300400c]);
  assert.equal(developer.step(), false);
  assert.deepEqual(developer.seen().refused, []);
});

test("a print starts only from a file that was put on it, and plays the scripted print", async () => {
  const standIn = createStandIn({ serial, accessCode: code, mode: "developer" });
  const line = await join_(standIn);
  const start = built(projectFile({ file: "hook.gcode.3mf", plate: 1, md5: "a".repeat(32) }));
  await line.ask(start);
  assert.deepEqual([standIn.report().gcode_state, standIn.report().print_error], ["FAILED", 0x05004003]);
  standIn.put("hook.gcode.3mf");
  await line.ask(start);
  assert.deepEqual([standIn.report().gcode_state, standIn.report().subtask_name], ["PREPARE", "hook"]);
  const state = createPrinterState();
  let steps = 0;
  while (standIn.step()) steps += 1;
  await settle();
  for (const message of line.messages) state.take(message, 0);
  assert.equal(steps, 9);
  assert.deepEqual([state.view(0).word, state.view(0).percent, state.view(0).name], ["Finished", 100, "hook"]);
});

test("switching mode drops every connection and clears the old refusal; muted, it answers nothing", async () => {
  const standIn = createStandIn({ serial, accessCode: code, mode: "cloud" });
  const line = await join_(standIn);
  await line.ask(pause());
  standIn.setMode("developer");
  await settle();
  assert.equal(line.events.at(-1)!.startsWith("closed"), true);
  assert.equal(standIn.mode(), "developer");
  assert.deepEqual(standIn.report().hms, []);
  const again = await join_(standIn);
  standIn.mute(true);
  await again.ask(pushAll());
  again.mqtt.tick(46_000);
  await settle();
  assert.equal(again.messages.length, 0);
  again.mqtt.tick(61_000);
  assert.equal(again.events.at(-1)!.startsWith("closed"), true);
});

test("over real TLS on this machine, with a certificate of its own and the hub's pinned connection", async () => {
  const standIn = createStandIn({ serial, accessCode: code, mode: "developer" });
  const made = makeCertificate(serial);
  const server = tls.createServer({ key: made.key, cert: made.cert }, (socket) => standIn.attach(socket));
  leftOpen.push(() => {
    standIn.dropAll();
    server.close();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const events: string[] = [];
  const messages: Record<string, unknown>[] = [];
  let mqtt: MqttClient | undefined;
  const opened = await openPinned({ host: "127.0.0.1", port: (server.address() as net.AddressInfo).port, pin: createPin(join(await mkdtemp(join(tmpdir(), "printer-standin-")), "pin.json")), expectName: serial, mayPin: () => true, events: { data: (chunk) => mqtt?.heard(chunk), closed: () => mqtt?.wireClosed() } });
  assert.equal(opened.ok, true);
  if (!opened.ok) return;
  assert.deepEqual([opened.first, opened.named], [true, true]);
  mqtt = createMqttClient({
    wire: opened.wire,
    clientId: "test",
    username: "bblp",
    password: code,
    connected: () => void mqtt!.subscribe(report),
    subscribed: (granted) => {
      events.push(`subscribed ${granted}`);
      mqtt!.publish(request, JSON.stringify(pushAll().body("1")));
    },
    message: (_topic, payload) => void messages.push(JSON.parse(payload.toString("utf8")) as Record<string, unknown>),
    closed: (why) => events.push(`closed ${why}`),
  });
  mqtt.start(0);
  for (let tries = 0; tries < 300 && messages.length === 0; tries++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(events, ["subscribed true"]);
  assert.equal((messages[0].print as Record<string, unknown>).command, "push_status");
  mqtt.stop();
  await new Promise((resolve) => server.close(resolve));
});

test("the made-up messages say they aren't recorded yet, and list what to record from the real printer", () => {
  assert.equal(recorded, false);
  assert.equal(toRecord.length >= 12, true);
  for (const line of toRecord) assert.match(line, /^[A-Z][ -~]{20,220}$/);
  assert.equal(JSON.stringify(fullReport).includes(serial), false);
});
