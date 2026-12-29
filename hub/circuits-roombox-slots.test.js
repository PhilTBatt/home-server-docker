// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { bench, engine, files, near, notes, onDisk, slotFiles, slotProgram, starter } from "./circuits-roombox-bench.js";

for (const [what, id, keys] of /** @type {const} */ ([["filament-box-board", "filament-box", ["humidity", "temp"]], ["room-box-board", "filamentbox-1", ["humidity", "pressure", "temp"]]])) {
  test(`the filament box as a gadget on the ${what}'s sensor: its own program runs as a part out of a slot, past old files beside main.py, and posts ${keys.join(", ")} as ${id}${keys.length === 3 ? ", once a minute" : ""}`, () => {
    const run = bench(starter(what), { code: slotProgram("filament", id), files: slotFiles() });
    assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 20), true, run.state.text);
    assert.equal(run.state.error, null, run.state.text);
    assert.ok(run.lines().includes(`I am ${id} with 1 parts`) && run.lines().includes("filament box sensor: air"), run.state.text);
    const post = run.posts()[0];
    assert.deepEqual([post.status, post.body.board, Object.keys(post.body.readings).sort()], [204, id, [...keys]]);
    near(post.body.readings.temp, 21, 0.1, "temperature");
    assert.equal(run.state.text.includes("an old file"), false);
    if (keys.length === 2) return;
    run.go(57);
    assert.equal(run.posts().length, 1, "nothing in between");
    assert.equal(run.until(() => run.posts().length === 2, 5), true, run.state.text);
    assert.equal(run.state.running, true, "the watchdog was fed all the while");
  });
}

for (const [what, part, id] of [["door-board", "door", "doorboard-1"], ["window-board", "window", "windowboard-1"]]) {
  test(`the ${part} board as a gadget: its own program runs as a part out of a slot, and a change is posted at once, never twice in 5 s`, () => {
    const run = bench(starter(what), { code: slotProgram(part, id), files: slotFiles() });
    assert.equal(run.until(() => run.posts().some((/** @type {any} */ post) => post.status !== null), 20), true, run.state.text);
    assert.equal(run.state.error, null, run.state.text);
    assert.ok(run.lines().includes(`${part}: shut`), run.state.text);
    run.swap((circuit) => ({ ...circuit, code: "" }));
    assert.deepEqual([run.posts()[0].body.board, run.posts()[0].body.readings], [id, { open: false }]);
    run.go(6);
    assert.equal(run.posts().length, 1);
    run.set("reed1", { set: 0 });
    run.go(1);
    assert.deepEqual(run.posts().slice(1).map((/** @type {any} */ post) => post.body.readings), [{ open: true }], "posted at once");
    run.set("reed1", { set: 1 });
    run.go(2);
    assert.equal(run.posts().length, 2, "nothing more inside the 5 s");
    run.go(4);
    assert.deepEqual(run.posts()[2]?.body.readings, { open: false });
    assert.equal(run.state.running, true);
    assert.equal(run.state.text.includes("an old file"), false);
  });
}

test("a filament box gadget with its sensor unplugged says so and keeps trying, and takes the sensor when it's back", () => {
  const box15 = starter("filament-box-board");
  const run = bench({ ...box15, parts: box15.parts.filter((/** @type {any} */ part) => part.kind === "pico"), wires: [] }, { code: slotProgram("filament", "filamentbox-1"), files: slotFiles() });
  run.go(16);
  assert.equal(run.posts().length, 0, run.state.text);
  assert.ok(run.lines().includes("filament box sensor: nothing answers") && run.lines().includes("no sensor answers yet"), run.state.text);
  assert.equal(run.lines().some((/** @type {string} */ line) => line.startsWith("part ")), false, "the part isn't dropped");
  run.swap(() => ({ ...box15, code: "" }));
  assert.equal(run.until(() => run.posts().length > 0, 25), true, run.state.text);
  assert.deepEqual(Object.keys(run.posts()[0].body.readings).sort(), ["humidity", "temp"]);
});

test("each sensor board's program is written once: it runs by itself as main.py, and as a part it's imported, never copied", () => {
  for (const [part, name, board] of [["filament", "filament_box.py", "filament-box"], ["door", "door.py", "room-door"], ["window", "window.py", "room-window"]]) {
    const program = onDisk(name);
    const wrapped = onDisk(`part_${part}.py`);
    assert.ok(program.endsWith(`if __name__ == "__main__":\n    gadget_link.run("${board}", ${part === "filament" ? "sensors.read" : "read, is_open"})\n`), name);
    assert.equal(program.split("gadget_link.run(").length, 2, `${name} starts its own loop only when it's the program`);
    assert.ok(wrapped.startsWith(`import ${name.slice(0, -3)}\nimport part_sensors\n`) && wrapped.includes("part_sensors.begin(link, mine, ") && wrapped.includes("part_sensors.step(now)"), wrapped);
    assert.equal(/Pin\(|I2C\(|readings\(|ticks/.test(wrapped), false, `part_${part}.py has no pins, no reading and no timing of its own`);
    assert.equal(files.boardPrograms[board], files.boardShared[name], "and the studio's lesson runs the same text");
    assert.equal(files.boardShared[name], program);
    assert.equal(files.boardShared[`part_${part}.py`], wrapped);
    assert.ok(notes.includes(`\`part_${part}.py\``), `docs/circuits.md names part_${part}.py`);
    const given = Object.keys(files.boardFilesFor(files.gadgetProgramWith([part])));
    assert.deepEqual(given.slice(6), files.partFiles[part]);
    assert.ok(given.length <= engine.fileRules.most);
  }
  assert.equal(/gadget_link\.run|part_/.test(onDisk("doorway.py")), false, "the doorway board isn't a gadget");
});
