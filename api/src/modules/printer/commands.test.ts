import assert from "node:assert/strict";
import { test } from "node:test";
import { capabilities, getVersion, light, mostFileName, mostPlate, pause, projectFile, pushAll, resume, slicedFileName, speed, stop, type Built, type Command } from "./commands.js";

const md5 = "0123456789abcdef0123456789ABCDEF";

function made(built: Built): Command {
  assert.equal(built.ok, true);
  return (built as { ok: true; command: Command }).command;
}

function why(built: Built): string {
  assert.equal(built.ok, false);
  return (built as { ok: false; why: string }).why;
}

test("pushall and get_version are the documented shapes, with the sequence the link gives them", () => {
  assert.deepEqual(pushAll().body("41"), { pushing: { sequence_id: "41", command: "pushall", version: 1, push_target: 1 } });
  assert.deepEqual(getVersion().body("42"), { info: { sequence_id: "42", command: "get_version" } });
  assert.equal(pushAll().capability, "watch");
  assert.equal(getVersion().capability, "watch");
});

test("the light is ledctrl on the chamber light, on or off", () => {
  assert.deepEqual(light(true).body("7"), { system: { sequence_id: "7", command: "ledctrl", led_node: "chamber_light", led_mode: "on", led_on_time: 500, led_off_time: 500, loop_times: 0, interval_time: 0 } });
  assert.equal((light(false).body("8").system as Record<string, unknown>).led_mode, "off");
  assert.equal(light(true).capability, "light");
});

test("pause, resume and stop are print commands with an empty param, all one class", () => {
  assert.deepEqual(pause().body("1"), { print: { sequence_id: "1", command: "pause", param: "" } });
  assert.deepEqual(resume().body("2"), { print: { sequence_id: "2", command: "resume", param: "" } });
  assert.deepEqual(stop().body("3"), { print: { sequence_id: "3", command: "stop", param: "" } });
  for (const command of [pause(), resume(), stop()]) assert.equal(command.capability, "control");
});

test("speed is print_speed with the level as text, and only the four names", () => {
  for (const [name, level] of [["silent", "1"], ["standard", "2"], ["sport", "3"], ["ludicrous", "4"]] as const) {
    assert.deepEqual(made(speed(name)).body("9"), { print: { sequence_id: "9", command: "print_speed", param: level } });
  }
  assert.equal(made(speed("sport")).capability, "speed");
  for (const bad of ["fast", "", "Silent", 2, null, undefined, "toString", "__proto__"]) assert.match(why(speed(bad)), /silent, standard, sport or ludicrous/);
});

test("project_file is the documented shape: the plate's G-code, three slashes, zero ids and an automatic bed", () => {
  const command = made(projectFile({ file: "phone-stand_v2.gcode.3mf", plate: 3, md5, useAms: true, amsMapping: [1, -1, 0], bedLevelling: true, flowCali: true, timelapse: true }));
  assert.deepEqual(command.body("77"), {
    print: {
      sequence_id: "77",
      command: "project_file",
      param: "Metadata/plate_3.gcode",
      project_id: "0",
      profile_id: "0",
      task_id: "0",
      subtask_id: "0",
      subtask_name: "phone-stand_v2",
      file: "",
      url: "ftp:///phone-stand_v2.gcode.3mf",
      md5: "0123456789ABCDEF0123456789ABCDEF",
      timelapse: true,
      bed_type: "auto",
      bed_levelling: true,
      flow_cali: true,
      vibration_cali: false,
      layer_inspect: false,
      ams_mapping: [1, -1, 0],
      use_ams: true,
    },
  });
  assert.equal(command.capability, "start");
  const plain = made(projectFile({ file: "a.gcode.3mf", plate: 1, md5 })).body("1").print as Record<string, unknown>;
  assert.deepEqual([plain.use_ams, plain.ams_mapping, plain.bed_levelling, plain.flow_cali, plain.timelapse], [false, [], true, false, false]);
  assert.deepEqual((made(projectFile({ file: "a.gcode.3mf", plate: mostPlate, md5, useAms: true })).body("1").print as Record<string, unknown>).ams_mapping, [0]);
});

test("a file name is letters, numbers, dots, dashes and underscores ending .gcode.3mf, and nothing else gets in", () => {
  for (const good of ["a.gcode.3mf", "Benchy_0.2mm-PLA.gcode.3mf", `${"a".repeat(mostFileName - 10)}.gcode.3mf`]) assert.equal(slicedFileName(good), good);
  for (const bad of ["", ".gcode.3mf", "a.3mf", "a.gcode", "a b.gcode.3mf", "../a.gcode.3mf", "a/b.gcode.3mf", "a\\b.gcode.3mf", "cache/a.gcode.3mf", "a..b.gcode.3mf", ".hidden.gcode.3mf", "a\n.gcode.3mf", "a.gcode.3mf\n", "a%2f.gcode.3mf", "é.gcode.3mf", "a;rm.gcode.3mf", "a?.gcode.3mf", "a#.gcode.3mf", "a.gcode.3mf ", `${"a".repeat(mostFileName)}.gcode.3mf`, 7, null, undefined, ["a.gcode.3mf"]]) {
    assert.equal(slicedFileName(bad), null, JSON.stringify(bad));
    assert.match(why(projectFile({ file: bad, plate: 1, md5 })), /file's name/);
  }
});

test("the plate is 1 to 36, the checksum 32 hex characters, the choices true or false and the trays whole numbers", () => {
  for (const plate of [0, -1, 37, 1.5, "1", null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.match(why(projectFile({ file: "a.gcode.3mf", plate, md5 })), /plate is a whole number from 1 to 36/);
  for (const sum of ["", "abc", `${md5}0`, md5.replace("0", "g"), 5, null, undefined]) assert.match(why(projectFile({ file: "a.gcode.3mf", plate: 1, md5: sum })), /checksum/);
  for (const key of ["useAms", "bedLevelling", "flowCali", "timelapse"] as const) {
    for (const bad of ["true", 1, 0, null, {}]) assert.match(why(projectFile({ file: "a.gcode.3mf", plate: 1, md5, [key]: bad })), /true or false/);
  }
  for (const mapping of [[16], [-2], [0.5], ["0"], "0", { 0: 0 }, Array.from({ length: 17 }, () => 0), [null]]) assert.match(why(projectFile({ file: "a.gcode.3mf", plate: 1, md5, useAms: true, amsMapping: mapping })), /tray for each filament/);
  assert.match(why(projectFile({ file: "a.gcode.3mf", plate: 1, md5, useAms: true, amsMapping: [] })), /names a tray/);
});

test("every command belongs to one of the five classes, and a builder's list can't be changed through what it returned", () => {
  const mapping = [0, 1];
  const command = made(projectFile({ file: "a.gcode.3mf", plate: 1, md5, useAms: true, amsMapping: mapping }));
  mapping.push(9);
  assert.deepEqual((command.body("1").print as Record<string, unknown>).ams_mapping, [0, 1]);
  for (const one of [pushAll(), getVersion(), light(true), pause(), resume(), stop(), made(speed("silent")), command]) assert.equal(capabilities.includes(one.capability), true);
  assert.deepEqual([...capabilities], ["watch", "light", "control", "speed", "start"]);
});
