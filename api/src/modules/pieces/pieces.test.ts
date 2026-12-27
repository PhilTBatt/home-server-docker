import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { bambuParts, bambuRoot, makeZip, modelXml, rootName, tetra } from "../modellibrary/fixtures.js";
import { ModelRefused } from "../modellibrary/threemf.js";
import { assembled3mf, block, boxLaidOut, boxTogether, insideOut, platesOf3mf, rod, shifted, standPieces, stlOf, turnedFlat, wordStlOf, type Named } from "./fixtures.js";
import { distinct, mostPieces, nameFrom, placesOf, stlApart, threeMfApart, tooDetailed, notReadable } from "./pieces.js";
import { pauseEvery, readStl, shellsOf, trueSize, type Vec } from "./shells.js";

const quick = async () => undefined;

async function apartOf(bytes: Buffer, name = "A model", limits?: Parameters<typeof threeMfApart>[3]) {
  const file = join(await mkdtemp(join(tmpdir(), "apart-")), "one.3mf");
  await writeFile(file, bytes);
  return threeMfApart(file, name, quick, limits);
}

async function refusal(work: () => Promise<unknown>): Promise<[string, string]> {
  try {
    await work();
  } catch (error) {
    assert.ok(error instanceof ModelRefused, String(error));
    return [error.why, error.message];
  }
  return ["taken", ""];
}

test("a 3MF laid out for printing comes apart into its own named pieces, each with its true size however it lies on the bed", async () => {
  const { apart, mesh } = await apartOf(platesOf3mf(boxLaidOut));
  assert.deepEqual(apart.pieces.map((piece) => [piece.id, piece.name, piece.size, piece.plate]), [["p1", "Box v2", [60, 40, 25], 1], ["p2", "Lid v2", [60, 40, 3], 1], ["p3", "hinge pin", [56, 3, 3], 1]]);
  assert.deepEqual([apart.places, apart.joined, apart.tooMany], ["rough", false, null], "laid out on a plate says nothing about where a piece goes");
  assert.deepEqual(mesh.parts.map((part) => part.count), [28 * 3, 12 * 3, 12 * 3]);
  assert.equal(mesh.parts.reduce((at, part) => (assert.equal(part.first, at), at + part.count), 0), mesh.indices.length);
});

test("an assembled 3MF gives each part's real place, and one lying flat and touching is still real only when it's one thing", async () => {
  const together = await apartOf(assembled3mf(boxTogether));
  assert.deepEqual([together.apart.places, together.apart.pieces.map((piece) => [piece.name, piece.min[2], piece.max[2]])], ["real", [["Box", 0, 25], ["Lid", 25, 28], ["Hinge pin", 22, 25]]]);
  const halves: Named[] = [{ name: "Left", solid: block([20, 30, 10]) }, { name: "Right", solid: block([20, 30, 10], [20, 0, 0]) }];
  assert.equal((await apartOf(assembled3mf(halves))).apart.places, "real");
  assert.equal((await apartOf(platesOf3mf(halves))).apart.places, "rough", "two things on a plate that touch are only close together");
  const spread: Named[] = [halves[0], { name: "Right", solid: block([20, 30, 10], [40, 0, 0]) }];
  assert.equal((await apartOf(assembled3mf(spread))).apart.places, "rough", "one object laid out flat is still laid out");
  const box = (min: Vec, max: Vec) => ({ min, max });
  assert.equal(placesOf([box([0, 0, 0], [9, 9, 5]), box([2, 2, 5], [6, 6, 9])], 1, false), "real", "one stands on the other, and nothing does that on a print bed");
  assert.equal(placesOf([box([0, 0, 0], [9, 9, 5]), box([2, 2, 5], [6, 6, 9])], 2, true), "rough", "two plates have nothing to do with each other");
});

test("a print plate is never taken for the finished model, though a piece is sunk into the bed, held up off it or nested in another's corner", async () => {
  const foot = block([30, 30, 10]);
  for (const [why, height] of [["sunk 2 mm into the bed", -2], ["held up 3 mm", 3]] as const) {
    const loose: Named[] = [{ name: "Arm", solid: block([60, 10, 8], [0, 50, height]) }, { name: "Foot", solid: foot }, { name: "Cap", solid: block([10, 10, 4], [50, 0, 0]) }];
    assert.equal((await apartOf(platesOf3mf(loose))).apart.places, "rough", why);
    assert.equal((await apartOf(assembled3mf(loose))).apart.places, "rough", `${why}, as one thing's parts`);
    assert.equal((await stlApart(stlOf(loose.map((one) => one.solid)), "Arm", quick)).apart.places, "rough", `${why}, in an STL`);
  }
  const box = (min: Vec, max: Vec) => ({ min, max });
  const nested = [box([0, 0, 0], [40, 40, 5]), box([10, 10, 0], [50, 50, 5])];
  assert.equal(placesOf([...nested, box([80, 0, -2], [90, 10, 3])], 1, false), "rough", "two brackets nested on the plate and a third piece sunk");
  assert.equal(placesOf([...nested, box([45, 0, 0], [60, 9, 5])], 1, false), "rough");
  assert.equal(placesOf([box([0, 0, 0], [40, 40, 5]), box([5, 5, 5], [35, 35, 9]), box([80, 0, 0], [90, 10, 5])], 1, false), "rough", "two put together with a third lying loose: the third's place isn't known");
  assert.equal(placesOf([box([0, 0, -2], [40, 40, 3]), box([40.2, 0, 0], [80, 40, 5]), box([80.2, 0, 3], [99, 40, 8])], 1, false), "rough", "side by side on the bed is close together, not one on the other");
  assert.equal(placesOf([box([0, 0, 0], [40, 40, 5])], 1, true), "rough");
});

test("a Bambu project's pieces are the things on its plates, and one thing in several colours is one piece", async () => {
  const clip = await apartOf(makeZip(bambuParts()));
  assert.deepEqual([clip.apart.pieces.map((piece) => [piece.name, piece.plate]), clip.apart.places], [[["Cable clip", 1], ["Hook & plate", 2]], "rough"]);
  const oneItem = (settings: string) => {
    const inside = `<resources><object id="1" type="model">${tetra(10)}</object><object id="2" type="model">${tetra(8, [0, 0, 20])}</object><object id="9" type="model"><components><component objectid="1"/><component objectid="2"/></components></object></resources><build><item objectid="9"/></build>`;
    return makeZip([{ name: rootName, data: modelXml(inside) }, { name: "Metadata/model_settings.config", data: settings }]);
  };
  const settings = (second: number) => `<config><object id="9"><metadata key="name" value="Sign"/><part id="1" subtype="normal_part"><metadata key="name" value="back"/><metadata key="extruder" value="1"/></part><part id="2" subtype="normal_part"><metadata key="name" value="letters"/><metadata key="extruder" value="${second}"/></part></object><plate><metadata key="plater_id" value="1"/><model_instance><metadata key="object_id" value="9"/><metadata key="instance_id" value="0"/></model_instance></plate></config>`;
  const project = { name: "Metadata/project_settings.config", data: JSON.stringify({ filament_colour: ["#ff0000", "#00ff00"] }) };
  const withColours = (second: number) => {
    const inside = `<resources><object id="1" type="model">${tetra(10)}</object><object id="2" type="model">${tetra(8, [0, 0, 20])}</object><object id="9" type="model"><components><component objectid="1"/><component objectid="2"/></components></object></resources><build><item objectid="9"/></build>`;
    return makeZip([{ name: rootName, data: modelXml(inside) }, { name: "Metadata/model_settings.config", data: settings(second) }, project]);
  };
  const colours = await apartOf(withColours(2));
  assert.deepEqual([colours.apart.pieces.length, colours.apart.pieces[0].name, colours.apart.joined], [1, "Sign", false]);
  const plain = await apartOf(withColours(1));
  assert.deepEqual([plain.apart.pieces.map((piece) => piece.name), plain.apart.joined], [["back", "letters"], true], "the same colour throughout may come off the printer joined, so it says so");
  assert.equal((await apartOf(oneItem(settings(1)))).apart.pieces.length, 2);
  assert.ok(bambuRoot.includes("component"));
});

test("an STL is split where its shapes don't touch, binary or written out, and one shape is one piece", async () => {
  for (const bytes of [stlOf(standPieces), wordStlOf(standPieces)]) {
    const { apart, mesh } = await stlApart(bytes, "Phone stand", quick);
    assert.deepEqual(apart.pieces.map((piece) => [piece.name, piece.size]), [["Piece 1", [90, 70, 5]], ["Piece 2", [60, 8, 40]], ["Piece 3", [60, 8, 40]], ["Piece 4", [80, 6, 70]], ["Piece 5", apart.pieces[4].size]]);
    assert.ok(Math.abs(apart.pieces[4].size[0] - 8) < 0.1 && apart.pieces[4].size[2] === 60);
    assert.equal(apart.places, "rough");
    assert.ok(mesh.positions.length / 3 < 100, "corners shared by triangles are kept once");
  }
  const one = await stlApart(stlOf([block([10, 20, 30])]), "Hook", quick);
  assert.deepEqual(one.apart.pieces.map((piece) => [piece.id, piece.name, piece.size]), [["p1", "Hook", [20, 10, 30]]]);
  const together = await stlApart(stlOf(boxTogether.map((piece) => piece.solid)), "Box", quick);
  assert.deepEqual([together.apart.pieces.length, together.apart.places], [3, "real"], "a lid in the air is a lid in its place");
});

test("a hollow inside a shape and a speck in it are part of the piece round them, a loose speck is nothing, and a shape drawn inside out is still a piece", async () => {
  const speck = (at: Vec) => block([0.2, 0.2, 0.2], at);
  const hollow = await stlApart(stlOf([block([40, 40, 40]), insideOut(block([20, 20, 20], [10, 10, 10])), block([10, 10, 10], [60, 0, 0]), speck([62, 2, 5]), speck([90, 90, 90]), insideOut(block([15, 5, 5], [0, 60, 0]))]), "Cube", quick);
  assert.deepEqual(hollow.apart.pieces.map((piece) => piece.size), [[40, 40, 40], [10, 10, 10], [15, 5, 5]]);
  assert.deepEqual(hollow.mesh.parts.map((part) => part.count / 3), [24, 24, 12]);
  assert.equal(hollow.apart.places, "rough", "a speck in the air isn't a piece in its place");
});

test("shapes that only touch along an edge or a whole face are still separate, and a badly joined one isn't pulled to bits", async () => {
  const touching = await stlApart(stlOf([block([20, 20, 10]), block([20, 20, 10], [0, 0, 10]), block([20, 20, 10], [20, 0, 0])]), "Bricks", quick);
  assert.deepEqual([touching.apart.pieces.length, touching.apart.places], [3, "real"]);
  const base = block([20, 20, 10]);
  const cracked = { points: [...base.points, [10, 0, 10] as Vec], faces: base.faces.flatMap(([a, b, c]): [number, number, number][] => (a === 0 && b === 5 && c === 4 ? [[0, 5, 8], [0, 8, 4]] : [[a, b, c]])) };
  assert.equal(cracked.faces.length, base.faces.length + 1, "one side is cut where its neighbour isn't");
  const joined = await stlApart(stlOf([cracked, block([5, 5, 5], [40, 0, 0])]), "Cracked", quick);
  assert.deepEqual(joined.apart.pieces.map((piece) => piece.size), [[20, 20, 10], [5, 5, 5]]);
});

test("more pieces than the hub walks through is said out loud, for an STL and a 3MF", async () => {
  const many = Array.from({ length: mostPieces + 1 }, (_, index) => block([5, 5, 5], [index * 8, 0, 0]));
  const beads = (await stlApart(stlOf(many), "Beads", quick)).apart;
  assert.deepEqual([beads.tooMany, beads.pieces.length], [mostPieces + 1, 1]);
  assert.equal((await stlApart(stlOf(many.slice(1)), "Beads", quick)).apart.pieces.length, mostPieces);
  const set = await apartOf(platesOf3mf(many.map((solid, index) => ({ name: `Bead ${index}`, solid }))));
  assert.deepEqual([set.apart.tooMany, set.apart.pieces.length], [mostPieces + 1, 1]);
  const thousands = Array.from({ length: 3000 }, (_, index) => block([2, 2, 2], [(index % 60) * 4, Math.floor(index / 60) * 4, 0]));
  const loose = (await stlApart(stlOf(thousands), "Beads", quick)).apart;
  assert.deepEqual([loose.tooMany, loose.pieces.length], [3000, 1], "never called a single piece");
  assert.equal((await stlApart(stlOf(thousands.map(insideOut)), "Beads", quick)).apart.tooMany, 3000, "drawn inside out or not");
  const bubbles = Array.from({ length: 400 }, (_, index) => insideOut(block([2, 2, 2], [2 + (index % 20) * 4, 2 + Math.floor(index / 20) * 4, 2])));
  const foam = (await stlApart(stlOf([block([90, 90, 6]), ...bubbles, block([10, 10, 10], [120, 0, 0])]), "Foam", quick)).apart;
  assert.deepEqual([foam.tooMany, foam.pieces.map((piece) => piece.size)], [null, [[90, 90, 6], [10, 10, 10]]], "hollows inside a piece aren't pieces, however many");
});

test("a stick printed corner to corner keeps its own length and width", async () => {
  for (const degrees of [0, 12, 30, 43, 45, 77, 90]) {
    const solid = turnedFlat(block([240, 10, 4]), degrees);
    const mesh = await readStl(stlOf([solid]), 1000, quick);
    assert.ok(typeof mesh !== "string");
    const { size, yaw, middle } = await trueSize(mesh, { first: 0, count: mesh.indices.length }, quick);
    assert.ok(Math.abs(size[0] - 240) < 0.4 && Math.abs(size[1] - 10) < 1.2 && size[2] === 4, `${degrees}: ${size.join(" ")}`);
    const turned = (degrees * Math.PI) / 180;
    assert.ok(Math.abs(yaw - degrees) <= 0.5, `${degrees}: lies at ${yaw}`);
    assert.ok(Math.hypot(middle[0] - (120 * Math.cos(turned) - 5 * Math.sin(turned)), middle[1] - (120 * Math.sin(turned) + 5 * Math.cos(turned))) < 1 && middle[2] === 2);
  }
});

test("names lose their file endings and underscores, twins are numbered, and hidden characters never get through", () => {
  assert.deepEqual([nameFrom("hinge_pin_v2.stl"), nameFrom("Lid.STL_1"), nameFrom("\u202e\u200b "), nameFrom(null), nameFrom("x".repeat(90))?.length], ["hinge pin v2", "Lid 1", null, null, 40]);
  assert.deepEqual(distinct(["foot", "Foot", "foot 1", null, "lid"]), ["foot 1", "Foot 2", "foot 1 1", "Piece 4", "lid"]);
  assert.equal(new Set(distinct(Array.from({ length: 40 }, () => "f".repeat(40))).map((name) => name.toLowerCase())).size, 40);
});

test("a model too detailed or too broken to take apart is one plain line", async () => {
  assert.deepEqual(await refusal(() => apartOf(platesOf3mf(boxLaidOut), "Box", { vertices: 20, triangles: 20, xmlBytes: 1e6, unpackedBytes: 1e6, instances: 100, depth: 5, files: 5 })), ["too big", tooDetailed]);
  assert.equal(await readStl(stlOf(standPieces), 10, quick), "too big");
  assert.equal(await readStl(wordStlOf(standPieces), 10, quick), "too big");
  assert.deepEqual(await refusal(() => stlApart(Buffer.from("solid nothing\nendsolid\n"), "Nothing", quick)), ["broken", notReadable]);
  assert.equal(await readStl(Buffer.from("solid x\nvertex 1 2 oops\nendsolid\n"), 10, quick), "broken");
  assert.deepEqual(await refusal(() => apartOf(Buffer.from("not a zip"))), ["broken", notReadable]);
});

test("taking a big model apart lets the hub breathe all the way through", async () => {
  const triangles = 200_000;
  const positions = new Float32Array(triangles * 9);
  for (let t = 0; t < triangles; t++) {
    const [x, y] = [(t >> 1) % 500, Math.floor(t / 1000)];
    positions.set(t % 2 === 0 ? [x, y, 0, x + 1, y, 0, x, y + 1, 0] : [x + 1, y, 0, x + 1, y + 1, 0, x, y + 1, 0], t * 9);
  }
  const indices = Uint32Array.from({ length: triangles * 3 }, (_, index) => index);
  let breaths = 0;
  let longest = 0;
  let last = performance.now();
  const pause = async () => {
    breaths += 1;
    longest = Math.max(longest, performance.now() - last);
    await new Promise((done) => setImmediate(done));
    last = performance.now();
  };
  const split = await shellsOf({ positions, indices }, mostPieces, pause);
  await trueSize(split.mesh, split.shells[0], pause);
  assert.ok(breaths >= Math.floor((triangles * 3) / pauseEvery) + Math.floor((triangles * 3) / 12_000), `${breaths} breaths`);
  assert.ok(longest < 1500, `${longest} ms without one`);
});

test("a file made to be slow, with every corner or every edge in the same place in the hub's table, is left as one piece at once", async () => {
  const far = 65.536;
  const corners = Array.from({ length: 21_000 }, (_, at): Vec => [(at % 28) * far, (Math.floor(at / 28) % 28) * far, Math.floor(at / 784) * far]);
  const indices = Uint32Array.from(corners, (_, at) => at);
  const piled = { positions: Float32Array.from(corners.flat()), indices };
  const left = await shellsOf(piled, mostPieces, quick);
  assert.deepEqual([left.count, left.shells, left.mesh === piled], [1, [{ first: 0, count: 21_000 }], true], "every corner lands on the first place");
  const apart = { positions: piled.positions.map((value) => value * 1.013), indices };
  assert.notEqual((await shellsOf(apart, mostPieces, quick)).mesh, apart, "the same shapes a little further apart are read as they always were");

  const points = 3_000;
  const size = 2 ** 15;
  const hostile: number[] = [];
  for (let low = 0; low < points && hostile.length < points * 3; low++) for (let high = low + 1; high < points; high++) if (((Math.imul(low, 73_856_093) ^ Math.imul(high, 19_349_663)) & (size - 1)) < 64) hostile.push(low, high, (high + 7) % points);
  const edges = { positions: Float32Array.from({ length: points * 3 }, (_, at) => (at % 3 === 0 ? at / 3 : 0)), indices: Uint32Array.from(hostile.slice(0, points * 3)) };
  assert.equal((await shellsOf(edges, mostPieces, quick)).mesh, edges, "and every edge the same");
});

test("shapes given in one file keep their order, and each keeps every triangle it had", async () => {
  const solids = [rod(5, 20), shifted(block([10, 10, 10]), [30, 0, 0])];
  const { mesh } = await stlApart(stlOf(solids), "Two", quick);
  assert.deepEqual(mesh.parts.map((part) => part.count / 3), solids.map((solid) => solid.faces.length));
});
