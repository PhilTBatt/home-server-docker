import assert from "node:assert/strict";
import { test } from "node:test";
import { pause } from "./commands.js";
import { mqttUser } from "./link.js";
import { blanked, lineOf, listen, listenSettings, minutesOf } from "./listen.js";
import { createMqttClient } from "./mqtt.js";
import { PrinterSettings } from "./settings.js";
import { createStandIn } from "./stand-in.js";
import { certificateChanged, notTrustedYet, type Opened, type Pin } from "./tls.js";

const serial = "01S00C123400001";
const code = "a1b2c3d4";
const host = "192.168.1.23";
const settings = new PrinterSettings(host, serial, code);
const pin: Pin = { read: async () => null, keep: async () => assert.fail("listening never keeps a certificate"), forget: async () => undefined };
const settle = async () => {
  for (let turn = 0; turn < 20; turn++) await new Promise((resolve) => setImmediate(resolve));
};

function rig(minutes = 1) {
  const standIn = createStandIn({ serial, accessCode: code, mode: "cloud" });
  const clock = { now: 1_000_000 };
  const out: string[] = [];
  const told: string[] = [];
  let beat = () => {};
  let ticking = false;
  const ports: number[] = [];
  const over = listen({
    settings,
    pin,
    minutes,
    write: (line) => void out.push(line),
    tell: (line) => void told.push(line),
    now: () => clock.now,
    every(run) {
      beat = run;
      ticking = true;
      return () => {
        ticking = false;
      };
    },
    open: async (port, events): Promise<Opened> => {
      ports.push(port);
      if (port === 6000) return { ok: false, why: certificateChanged };
      if (port === 990) return { ok: true, first: false, named: true, wire: { write: () => assert.fail("nothing is sent to the files port"), close: () => undefined } };
      return { ok: true, first: false, named: true, wire: standIn.connect(events) };
    },
  });
  return { standIn, clock, out, told, ports, over, beat: () => beat(), ticking: () => ticking };
}

test("it listens for the minutes asked, asks the printer two questions and nothing else, and hears the replies to what the phone taps", async () => {
  const r = rig();
  await settle();
  assert.deepEqual(r.ports, [6000, 990, 8883]);
  assert.deepEqual(r.out.slice(0, 2).map((line) => JSON.parse(line)), [{ at: 0, certificates: { camera: certificateChanged, files: "same certificate" } }, { at: 0, named: true }]);
  assert.deepEqual(r.standIn.seen().commands, ["get_version", "pushall"]);
  const phone = createMqttClient({ wire: { write: (bytes) => other.write(bytes), close: () => other.close() }, clientId: "hub", username: mqttUser, password: code, connected: () => undefined, subscribed: () => undefined, message: () => undefined, closed: () => undefined });
  const other = r.standIn.connect({ data: (chunk) => phone.heard(chunk), closed: () => phone.wireClosed() });
  phone.start(0);
  await settle();
  const before = r.out.length;
  r.clock.now += 5_000;
  phone.publish(`device/${serial}/request`, JSON.stringify(pause().body("7")));
  await settle();
  const heard = r.out.slice(before).map((line) => JSON.parse(line));
  assert.ok(heard.some((one) => one.said.print?.command === "pause" && one.said.print.result === "fail" && one.at === 5), JSON.stringify(heard));
  assert.deepEqual(r.standIn.seen().commands.slice(0, 2), ["get_version", "pushall"], "the pause was the phone's");
  r.clock.now += 60_000;
  r.beat();
  assert.equal(await r.over, 0);
  assert.equal(r.ticking(), false);
  assert.match(r.told.at(-1)!, /^Stopped after \d+ messages/);
});

test("the serial, the access code, addresses, names, files and tags never come out, and what the hub needs to learn does", () => {
  const report = { print: { command: "push_status", gcode_state: "RUNNING", subtask_name: "Mum's birthday hook", gcode_file: "/data/private hook.gcode.3mf", project_id: "123456789", subtask_id: 987654321, nozzle_temper: 219.5, wifi_signal: "-45dBm", hms: [{ attr: 83887360, code: 65543 }], net: { info: [{ ip: 386771136, mask: 16777215 }] }, reason: `no ${serial} at ${host}`, upgrade_state: { sn: serial, status: "IDLE" }, vt_tray: { tray_type: "PLA", tray_color: "FF6A13FF", tag_uid: "0000000000000000", tray_uuid: "A1B2C3D4E5F60718293A4B5C6D7E8F90", remain: 0 }, [serial]: code, xcam: { ip: host } } };
  const line = lineOf(settings, 3, Buffer.from(JSON.stringify(report)));
  for (const secret of [serial, code, host, "birthday", "private hook", "123456789", "987654321", "386771136", "A1B2C3D4E5F6"]) assert.equal(line.includes(secret), false, secret);
  const { print } = JSON.parse(line).said;
  assert.deepEqual([print.command, print.gcode_state, print.nozzle_temper, print.wifi_signal, print.hms, print.vt_tray.tray_type, print.vt_tray.tray_color, print.vt_tray.tag_uid, print.vt_tray.tray_uuid], ["push_status", "RUNNING", 219.5, "-45dBm", [{ attr: 83887360, code: 65543 }], "PLA", "FF6A13FF", "<16 zeros>", "<32 characters>"]);
  const version = blanked({ info: { command: "get_version", module: [{ name: "ota", project_name: "N2S", sw_ver: "01.09.00.00", sn: serial }] } });
  assert.deepEqual(version, { info: { command: "get_version", module: [{ name: "ota", project_name: "N2S", sw_ver: "01.09.00.00", sn: "<hidden>" }] } });
  assert.deepEqual(blanked({ user: { name: "Someone", project_name: "Someone's", sequence_id: "10004" } }), { user: { name: "<7 characters>", project_name: "<9 characters>", sequence_id: "10004" } });
  assert.equal(lineOf(settings, 1, Buffer.from(`{${serial}`)), '{"at":1,"unread":16}');
});

test("a printer the phone hasn't trusted is never sent the access code, and the settings and minutes are read strictly", async () => {
  const told: string[] = [];
  assert.equal(await listen({ settings, pin, minutes: 1, write: () => undefined, tell: (line) => void told.push(line), open: async () => ({ ok: false, why: notTrustedYet }) }), 1);
  assert.deepEqual(told, [`Couldn't listen: ${notTrustedYet}`]);
  assert.deepEqual([undefined, "1", "240", "0", "241", "-1", "5m", ""].map(minutesOf), [30, 1, 240, null, null, null, null, null]);
  const ready = { PRINTER: "on", PRINTER_HOST: host, PRINTER_SERIAL: serial, PRINTER_ACCESS_CODE: code };
  assert.ok(listenSettings(ready) instanceof PrinterSettings);
  for (const off of [{ ...ready, PRINTER: "off" }, { ...ready, LAB: "on" }, { ...ready, TRIAL: "on" }, { ...ready, PRINTER_SERIAL: "" }]) assert.equal(listenSettings(off), null);
});
