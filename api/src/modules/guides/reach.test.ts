import assert from "node:assert/strict";
import { test } from "node:test";
import { footprint, readCircuit, type Circuit, type Hole, type Part } from "../circuits/model.js";
import { starters } from "../circuits/starters.js";
import lessonFile from "./lesson-circuits.json" with { type: "json" };
import { guides } from "./guides.js";
import { guideFrom } from "./make.js";
import type { Build } from "./builds.js";
import { createGuideDesk } from "./open.js";
import { hiddenIn, reached } from "./reach.js";
import { createWalk } from "./walk.js";

const pico: Part = { id: "pico1", kind: "pico", at: footprint("pico", "full", "c1", 0) as Hole[] };
const wired = (parts: Part[], wires: [Hole, Hole][]): Circuit => {
  const read = readCircuit({ v: 1, board: "full", parts, wires: wires.map(([from, to], index) => ({ id: `w${index + 1}`, from, to, colour: "blue" })), code: "" });
  assert.ok("circuit" in read, JSON.stringify(read));
  return read.circuit;
};
const stepsOf = (circuit: Circuit) => guideFrom(circuit, { id: "circuit-0a1b2c3d", title: "Under" }).steps;

test("no starter, lesson or written guide puts a wire where the Pico covers the hole", () => {
  const lessons = Object.entries(lessonFile as unknown as Record<string, Circuit[]>).flatMap(([id, both]) => both.map((circuit) => [id, circuit] as const));
  for (const [id, circuit] of [...starters.map((one) => [one.id, one.circuit] as const), ...lessons]) {
    const { was, stuck } = reached(circuit);
    assert.deepEqual([[...was.keys()], stuck], [[], []], id);
  }
  for (const guide of guides) for (const step of guide.steps) assert.doesNotMatch(step.say, /\b[d-g](?:[1-9]|1\d|20), (?:the Pico|which is GP|a ground pin)/, `${guide.id} ${step.id}`);
});

test("a wire drawn into a hole under the Pico goes in the nearest one joined to it that he can reach, and the step says why it isn't the studio's", () => {
  const under = wired([pico, { id: "r1", kind: "resistor", at: ["a26", "a30"], value: 330 }, { id: "led1", kind: "led", at: ["b30", "b33"], colour: "red" }], [["d20", "d26"], ["c33", "e18"], ["g5", "bp5"], ["j12", "j40"], ["i12", "i40"], ["f12", "h40"]]);
  const guide = guideFrom(under, { id: "circuit-0a1b2c3d", title: "Under" });
  assert.deepEqual(guide.circuit?.wires.map(({ from, to }) => [from, to]), [["b20", "d26"], ["c33", "b18"], ["i5", "bp5"], ["j12", "j40"], ["i12", "i40"], ["f12", "h40"]]);
  const step = guide.steps.find((one) => one.wire === "w1");
  assert.match(step?.say ?? "", /^Blue wire from b20, in line with GP15, to d26, in line with .*\. The studio has it in d20, under the Pico, where it can't go\./);
  assert.deepEqual(step?.mark?.holes, ["b20", "d26"], "the ring is on the hole he can use");
  assert.deepEqual(guide.steps.filter((one) => one.id.startsWith("mind")).map((one) => one.say), ["One thing before you start. An end of the blue wire goes in f12, under the Pico, and there's no other hole joined to it that you can reach. Make room in the studio, then start again."]);
  assert.deepEqual(reached(guide.circuit as Circuit).was.size, 0, "carrying on another day moves nothing again");
});

test("a leg under the Pico moves too, two ends never land in one hole, and what can't move is said before he starts", () => {
  const legs = reached(wired([pico, { id: "r1", kind: "resistor", at: ["d20", "d24"], value: 330 }, { id: "r2", kind: "resistor", at: ["e20", "e25"], value: 330 }], []));
  assert.deepEqual(legs.circuit.parts.slice(1).map((part) => part.at), [["b20", "d24"], ["a20", "e25"]]);
  assert.match(stepsOf(wired([pico, { id: "r1", kind: "resistor", at: ["d20", "d24"], value: 330 }], [])).find((one) => one.part === "r1")?.say ?? "", /^The 330 ohm resistor goes from b20 to d24, .*The studio has it in d20, under the Pico/);
  assert.equal(stepsOf(wired([pico, { id: "btn1", kind: "button", at: ["e8", "e10", "f8", "f10"] }], []))[0]?.say, "One thing before you start. The button is drawn under the Pico, so it won't go in. Move it along in the studio, then start again.");
  assert.match(stepsOf(wired([pico, { id: "led1", kind: "led", at: ["d20", "d24"], colour: "red" }], [])).find((one) => one.part === "led1")?.say ?? "", /its short leg in d24\. The long leg is plus, and the rim is flat beside the short one\. .*The studio has it in d20/, "which way round comes before why it's moved");
  const clear = wired([{ id: "r1", kind: "resistor", at: ["d20", "d24"], value: 330 }], []);
  assert.equal(reached(clear).circuit, clear, "with no Pico those holes are open");
});

test("a sensor's own board covers holes as well", () => {
  const sensor: Part = { id: "bme1", kind: "bme", at: ["e30", "e31", "e32", "e33", "e34", "e35"], value: 21, set: 0.4, count: 43 };
  const circuit = wired([pico, sensor], [["d32", "b6"]]);
  assert.equal(hiddenIn(circuit).get("d32")?.id, "bme1");
  const { circuit: now, was } = reached(circuit);
  assert.equal(now.wires[0]?.to, "b6");
  assert.notEqual(now.wires[0]?.from, "d32");
  assert.equal(hiddenIn(now).has(now.wires[0]?.from as Hole), false);
  assert.deepEqual(was.get("w1"), [{ hole: "d32", under: "the air sensor" }]);
});

test("a build whose wires were moved isn't told its circuit's been changed since when he carries on another day", async () => {
  const circuit = wired([pico, { id: "r1", kind: "resistor", at: ["a26", "a30"], value: 330 }], [["d20", "d26"], ["b30", "b18"]]);
  const saved = { id: "0a1b2c3d", name: "Lamp", rev: 1, changed: "", circuit };
  let kept: Build[] = [];
  const builds = { list: async () => kept, keep: async (one: Build) => { kept = [JSON.parse(JSON.stringify(one)) as Build]; return true; }, drop: async () => {} };
  const desk = (now: Circuit) => {
    const walk = createWalk();
    return { walk, desk: createGuideDesk({ walk, circuits: { get: async () => ({ ...saved, circuit: now }), opened: async () => null, list: async () => ({ circuits: [] }) } as never, builds: builds as never }) };
  };
  const first = desk(circuit);
  await first.desk.open({ circuit: "0a1b2c3d" }, "phone");
  first.walk.move("next");
  await first.desk.builds();
  assert.equal(kept[0]?.circuit?.wires[0]?.from, "b20");
  const said = async (now: Circuit): Promise<string> => {
    const answer = await desk(now).desk.open({ resume: true }, "phone");
    return "moved" in answer ? answer.moved.say : JSON.stringify(answer);
  };
  assert.match(await said(circuit), /^Carrying on with Lamp\. Step 2 of /);
  assert.match(await said({ ...circuit, wires: circuit.wires.slice(1) }), /changed in the studio since/);
});
