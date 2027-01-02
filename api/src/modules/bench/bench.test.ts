import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Frame } from "../circuits/live.js";
import type { Circuit } from "../circuits/model.js";
import { createWalk } from "../guides/walk.js";
import type { LibraryModel } from "../modellibrary/library.js";
import { createModelViews } from "../modellibrary/view.js";
import { nullFacts, type Build } from "../pc/model.js";
import { createBench, heardFrom, type BenchDeps } from "./bench.js";
import { bedFacts, onTheBed } from "../modellibrary/bed.js";
import { fromModel, modelTooBig, plainPiece, stlBytesMost } from "./from-model.js";
import { valueMost } from "./types.js";
import { boxMesh, stlOf } from "./test-shapes.js";

const circuit: Circuit = { v: 1, board: "half", parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }, { id: "r1", kind: "resistor", at: ["a5", "a9"], value: 330 }], wires: [{ id: "w1", from: "tp5", to: "b5", colour: "red" }], code: "secret = 1" };
const build: Build = { v: 1, parts: [{ id: "case1", kind: "case", name: "Example case", ref: null, guess: false, have: "need", paid: null, at: null, facts: nullFacts("case") }, { id: "board1", kind: "board", name: "Example board", ref: null, guess: false, have: "need", paid: null, at: "tray", facts: nullFacts("board") }], plugs: [], standoffs: true, budget: null };

async function rig(more: { circuitAt?: string; pcAt?: string; frame?: Frame | null; heard?: (id: string) => string | null | undefined; bytes?: number; colours?: Map<string, string> } = {}) {
  let at = Date.parse("2026-12-20T18:00:00Z");
  let changes = 0;
  const saved = { id: "0123abcd", name: "Example lamp", rev: 1, changed: more.circuitAt ?? "2026-12-20T10:00:00.000Z", circuit };
  const pc = { id: "4567abcd", name: "Example desk PC", rev: 1, changed: more.pcAt ?? "2026-12-19T10:00:00.000Z", build };
  const dir = await mkdtemp(join(tmpdir(), "bench-"));
  const path = join(dir, "00000001-1.stl");
  await writeFile(path, stlOf([...boxMesh([0, 0, 0], [10, 10, 10]), ...boxMesh([20, 0, 0], [5, 5, 5])]));
  const file = { name: "00000001-1.stl", as: "hook.stl", kind: "stl" as const, bytes: more.bytes ?? 2000, sha256: "0".repeat(64), sliced: false, plates: [] };
  const model: LibraryModel = { id: "00000001", title: "Example hook", author: null, licence: "Your own", source: null, ref: null, origin: "own", added: "2026-12-20T09:00:00.000Z", remixOf: null, files: [file], picture: null } as unknown as LibraryModel;
  const walk = createWalk({ now: () => at, changed: () => void (changes += 1) });
  const reads = { path: 0 };
  let desk: ReturnType<typeof createBench> | null = null;
  const views = createModelViews((id) => desk?.picked("model", id));
  const gone = { circuit: false, pc: false, picture: false };
  const pictures = [{ id: "0000beef", model: model.id, title: "Example hook", kind: "turn" as const, made: "2026-12-20T18:24:00.000Z", seconds: 540 }, { id: "0000cafe", model: model.id, title: "Example hook", kind: "still" as const, made: "2026-07-01T22:30:00.000Z", seconds: 42 }];
  const deps: BenchDeps = {
    walk,
    circuits: { opened: async () => (gone.circuit ? null : saved), get: async (id) => (id === saved.id && !gone.circuit ? saved : null) },
    live: { get: () => more.frame ?? null, age: () => 8_000 },
    pcs: { opened: async () => (gone.pc ? null : pc), get: async (id) => (id === pc.id && !gone.pc ? pc : null) },
    library: { list: async () => [model], get: async (id) => (id === model.id ? model : null), find: async () => null, mesh: async () => null, path: async () => ((reads.path += 1), { path, file }) },
    views,
    pictures: { get: async (id) => (gone.picture ? null : (pictures.find((one) => one.id === id) ?? null)), newest: async () => (gone.picture ? null : (pictures[0] ?? null)) },
    ...(more.colours === undefined ? {} : { colours: async () => more.colours as Map<string, string> }),
    ...(more.heard === undefined ? {} : { heard: more.heard }),
    changed: () => void (changes += 1),
  };
  const bench = createBench(deps);
  desk = bench;
  return { bench, walk, views, gone, reads, changes: () => changes, tick: (ms: number) => void (at += ms) };
}

test("with nothing asked for, the bench has whichever of the open circuit and the open PC changed last", async () => {
  const lamp = await rig();
  const up = await lamp.bench.view(false);
  assert.deepEqual([up.what, up.title, up.draw.by === "circuit" ? up.draw.circuit.code : null], ["circuit", "Example lamp", ""]);
  const pc = await rig({ pcAt: "2026-12-20T11:00:00.000Z" });
  assert.deepEqual([(await pc.bench.view(false)).what, (await pc.bench.view(false)).at], ["pc", 0]);
  lamp.gone.circuit = true;
  lamp.gone.pc = true;
  const none = await lamp.bench.view(false);
  assert.deepEqual([none.what, none.id, none.draw, none.steps, none.stops], ["none", null, { by: "words" }, [], []]);
});

test("an open walk-through wins over everything, and showing something else says it's open rather than hiding it", async () => {
  const { bench, walk } = await rig();
  walk.start("door");
  while (walk.open()?.id !== "contact") assert.notEqual(walk.move("next")?.last, true);
  const up = await bench.view(false);
  assert.deepEqual([up.what, up.id, up.at, up.steps.length, up.steps[3]?.short, up.flash, up.can.move], ["walk", "door", 4, 19, "Contact", { what: "part", id: "reed1" }, true]);
  assert.deepEqual([await bench.showOnBench("circuit", null), await bench.showOnBench("pc", null), await bench.showOnBench("model", null)], ["walking", "walking", "walking"]);
  assert.equal((await bench.view(false)).what, "walk");
  walk.close();
  assert.equal(await bench.showOnBench("circuit", null), "shown");
});

test("a PC put on the bench can be walked: it opens taken apart, the steps are its own, and showing something else puts it away without counting it as built", async () => {
  const { bench, walk } = await rig();
  assert.equal(await bench.showOnBench("pc", null), "shown");
  const apart = await bench.view(false);
  assert.deepEqual([apart.what, apart.at, walk.open()?.apart, apart.steps[0]?.short], ["pc", 0, true, "Clear a table"]);
  walk.move("next");
  assert.deepEqual([(await bench.view(false)).at, (await bench.view(false)).steps[0]?.parts], [1, ["board1"]]);
  assert.equal(await bench.showOnBench("circuit", null), "shown");
  assert.deepEqual([(await bench.view(false)).what, walk.open()], ["circuit", null]);
  assert.equal((await bench.start("my pc"))?.view.step, 1);
  assert.equal(await bench.showOnBench("pc", "99999999"), "missing");
});

test("a build that changes under its walk keeps the step it was on, and one that's deleted closes it", async () => {
  const { bench, walk, gone } = await rig();
  await bench.showOnBench("pc", null);
  walk.move("step", 2);
  const on = walk.open()?.id;
  build.parts.push({ id: "psu1", kind: "psu", name: "Example supply", ref: null, guess: false, have: "need", paid: null, at: null, facts: nullFacts("psu") });
  const after = await bench.view(false);
  build.parts.pop();
  assert.deepEqual([after.steps[after.at - 1]?.id, after.steps.some((step) => step.id === "psu")], [on, true]);
  gone.pc = true;
  assert.equal((await bench.view(false)).what, "circuit");
  assert.equal(walk.open(), null);
});

test("something with no steps has stops instead: together, apart and one for each part, moved by the same words, and each move is told to the wall", async () => {
  const { bench, changes } = await rig();
  const up = await bench.view(false);
  assert.deepEqual([up.stops.map((stop) => stop.name), up.at, up.can.move], [["Together", "Apart", "9 V battery", "330 ohm resistor"], 0, true]);
  const before = changes();
  assert.deepEqual(await bench.move({ to: "next" }, false), { say: "Apart.", stop: "Apart" });
  assert.deepEqual([(await bench.view(false)).at, changes() - before], [1, 1]);
  assert.equal((await bench.move({ to: "step", step: 3 }, false))?.stop, "330 ohm resistor");
  assert.equal((await bench.move({ to: "next" }, false))?.stop, "330 ohm resistor", "it stops at the last");
  assert.equal((await bench.move({ to: "step", step: 9 }, false))?.stop, "330 ohm resistor", "and at nothing that isn't there");
  assert.equal(await bench.move({ to: "back" }, true), null, "a guest can't move what a guest can't see");
  const key = (await bench.view(false)).key;
  await bench.move({ to: "back" }, false);
  assert.ok((await bench.view(false)).key > key);
});

test("a model goes up as its own pieces, cut once however often the wall reads it; one too big says so", async () => {
  const { bench, reads } = await rig();
  assert.equal(await bench.showOnBench("model", "00000001"), "shown");
  const up = await bench.view(false);
  assert.equal(up.draw.by, "outline");
  if (up.draw.by !== "outline") return;
  assert.deepEqual([up.title, up.draw.outline.size, up.draw.outline.pieces.map((piece) => piece.name), up.stops.map((stop) => stop.name)], ["Example hook", [25, 10, 10], ["Piece 1", "Piece 2"], ["Together", "Apart", "Piece 1", "Piece 2"]]);
  assert.deepEqual(up.notes[0], ["Size", "25 × 10 × 10 mm"]);
  await bench.view(false);
  assert.equal(reads.path, 1);
  const big = await rig({ bytes: stlBytesMost + 1 });
  await big.bench.showOnBench("model", null);
  const refused = await big.bench.view(false);
  assert.deepEqual([refused.what, refused.draw, refused.problem, big.reads.path], ["model", { by: "words" }, modelTooBig, 0]);
  assert.equal(await bench.showOnBench("model", "99999999"), "missing");
});

test("a model on the bench is its filament's colour when one of its prints says so and plain when none does, on the printer's bed at its real size, and says when it won't fit", async () => {
  const drawn = async (colours?: Map<string, string>) => {
    const { bench } = await rig(colours === undefined ? {} : { colours });
    await bench.showOnBench("model", "00000001");
    const up = await bench.view(false);
    return up.draw.by === "outline" ? { bed: up.draw.outline.bed, colours: up.draw.outline.pieces.map((piece) => piece.colour), notes: up.notes.map(([name]) => name) } : null;
  };
  assert.deepEqual(await drawn(), { bed: 256, colours: [plainPiece, plainPiece], notes: ["Size", "Licence"] });
  assert.deepEqual((await drawn(new Map([["00000001", "#e2572b"]])))?.colours, ["#e2572b", "#e2572b"]);
  assert.deepEqual((await drawn(new Map([["00000002", "#e2572b"]])))?.colours, [plainPiece, plainPiece]);
  const model = { id: "00000001", title: "Example shelf", author: null, licence: "Your own" } as unknown as LibraryModel;
  const outline = (size: [number, number, number], colours: string[]) => ({ outline: { size, pieces: colours.map((colour, index) => ({ id: `p${index + 1}`, name: `Piece ${index + 1}`, colour, boxes: [], layers: [], high: 1 })) }, plate: null, plates: [], whole: false });
  const two = fromModel(model, outline([20, 20, 20], ["#112233", "#445566"]), "#e2572b");
  assert.deepEqual(two.draw.by === "outline" ? two.draw.outline.pieces.map((piece) => piece.colour) : null, ["#112233", "#445566"], "a model with colours of its own keeps them");
  for (const [size, says] of [[[256, 256, 256], undefined], [[300, 24, 80], "Fits corner to corner only"], [[24, 80, 300], "Won’t fit unless on its side"], [[300, 280, 40], "Won’t fit the printer"]] as [[number, number, number], string | undefined][]) {
    assert.equal(fromModel(model, outline(size, [plainPiece])).notes.find(([name]) => name === onTheBed)?.[1], says, size.join("×"));
  }
  for (const says of Object.values(bedFacts)) assert.ok(says === null || says.length <= valueMost, String(says));
});

test("a model picked by voice or made by Claude is what's on the bench next", async () => {
  const { bench, views } = await rig();
  views.show("00000001");
  assert.equal((await bench.view(false)).what, "model");
});

test("guests see a walk-through and a case whole, a PC as shapes, and never his circuit, his models or a name", async () => {
  const hidden = await rig();
  const none = await hidden.bench.view(true);
  assert.deepEqual([none.what, none.guest, JSON.stringify(none).includes("Example")], ["none", true, false]);
  await hidden.bench.showOnBench("model", "00000001");
  assert.equal((await hidden.bench.view(true)).what, "none");
  await hidden.bench.showOnBench("pc", null);
  const shapes = await hidden.bench.view(true);
  assert.deepEqual([shapes.what, shapes.title, JSON.stringify(shapes).includes("Example")], ["pc", "A PC build", false]);
  const { bench, walk } = await rig();
  walk.start("room");
  assert.deepEqual([(await bench.view(true)).what, (await bench.view(true)).title], ["walk", "The room board"]);
  assert.equal(await bench.showOnBench("case", "room"), "shown");
  assert.deepEqual([(await bench.view(true)).title, (await bench.view(true)).at], ["The room board's case", 1]);
});

test("on the last two steps it listens for the board that was built: only a reading since the step opened counts, and with no board added it doesn't claim to listen", async () => {
  let heard: string | null | undefined = "2026-12-20T17:59:00.000Z";
  const { bench, walk, tick } = await rig({ heard: (id) => (id === "door" ? heard : undefined) });
  walk.start("door");
  assert.equal((await bench.view(false)).can.listening, false, "not on the first step");
  tick(60_000);
  while (walk.open()?.id !== "try") assert.notEqual(walk.move("next")?.last, true);
  assert.deepEqual((await bench.view(false)).can, { move: true, listening: true, heardAt: null }, "an old reading isn't this board starting up");
  heard = "2026-12-20T18:24:00.000Z";
  assert.equal((await bench.view(false)).can.heardAt, "2026-12-20T18:24:00.000Z");
  heard = undefined;
  assert.deepEqual((await bench.view(false)).can, { move: true, listening: false, heardAt: null });
});

test("a board is heard by its own role, and the doorway by the hub asking it", () => {
  const from = heardFrom({ sensors: () => [{ role: "door", heardAt: "2026-12-20T18:24:00.000Z" }, { role: "door", heardAt: null }, { role: "window", heardAt: null }], door: () => "2026-12-20T18:25:00.000Z" });
  assert.deepEqual([from("door"), from("window"), from("room"), from("doorway"), from("strips")], ["2026-12-20T18:24:00.000Z", null, undefined, "2026-12-20T18:25:00.000Z", undefined]);
  assert.equal(heardFrom({})("doorway"), undefined);
});

test("a Blender picture goes up whole with its model's title and nothing to step through, guests never see it, and one that's deleted comes down", async () => {
  const { bench, walk, gone, changes } = await rig();
  const before = changes();
  assert.equal(await bench.showOnBench("picture", "0000cafe"), "shown");
  assert.equal(changes(), before + 1, "the wall is told");
  const up = await bench.view(false);
  assert.deepEqual([up.what, up.id, up.title, up.draw, up.stops, up.parts, up.can.move], ["picture", "0000cafe", "Example hook", { by: "picture", id: "0000cafe", film: false }, [], [], false]);
  assert.deepEqual(up.notes, [["Made", "1 July, 23:30"], ["Took", "42 s"]]);
  assert.equal(await bench.modelUp(), "00000001", "and the model is the one it's a picture of");
  assert.equal(await bench.move({ to: "next" }, false), null);
  assert.equal((await bench.view(true)).what, "none");
  assert.equal(await bench.showOnBench("picture", null), "shown");
  assert.deepEqual((await bench.view(false)).draw, { by: "picture", id: "0000beef", film: true }, "the newest when none is named");
  assert.deepEqual((await bench.view(false)).notes, [["Made", "20 December, 18:24"], ["Took", "9 min"]]);
  assert.equal(await bench.showOnBench("picture", "0000dead"), "missing");
  walk.start("door");
  assert.equal(await bench.showOnBench("picture", "0000cafe"), "walking");
  walk.close();
  gone.picture = true;
  assert.equal((await bench.view(false)).what, "circuit");
  assert.equal(await bench.showOnBench("picture", null), "missing");
});

test("the model that's up is the one on the bench, then the last one shown, and none when none has been", async () => {
  const { bench, views } = await rig();
  assert.equal(await bench.modelUp(), null);
  await bench.showOnBench("model", "00000001");
  assert.equal(await bench.modelUp(), "00000001");
  await bench.showOnBench("circuit", null);
  assert.deepEqual([await bench.modelUp(), views.view().id], ["00000001", "00000001"]);
});
