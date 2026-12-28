// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { builtWith, body, checking, design, engine, exporting, model, motors, part, partOf, placed, python, rad, rover, running, shared, shelf, together, wasm, wheel, wheelParts } from "./forge-rover-rig.js";

const { join, ring, cyl, at } = wheel;

/** @param {any} solid @param {number} degrees */
function edgeAt(solid, degrees) {
  const [dx, dy] = [Math.cos(rad(degrees)), Math.sin(rad(degrees))];
  let most = 0;
  for (const loop of solid.toPolygons()) {
    loop.forEach((/** @type {[number, number]} */ a, /** @type {number} */ k) => {
      const b = loop[(k + 1) % loop.length];
      const [ex, ey] = [b[0] - a[0], b[1] - a[1]];
      const across = dy * ex - dx * ey;
      if (Math.abs(across) < 1e-12) return;
      const along = (a[1] * ex - a[0] * ey) / across;
      const share = Math.abs(ex) > Math.abs(ey) ? (along * dx - a[0]) / ex : (along * dy - a[1]) / ey;
      if (share >= -1e-9 && share <= 1 + 1e-9) most = Math.max(most, along);
    });
  }
  return most;
}

test("the wheel's edge is round all the way: one row or the other is at 30 mm at every angle, and neither row could do it alone", () => {
  const { "row-out": outer, "row-in": inner, "half-out": frame } = wheelParts();
  const built = engine.build(design([part("outer", outer), part("inner", inner), part("frame", frame)]));
  const flats = built.parts.map((/** @type {any} */ one) => one.world.project());
  const angles = Array.from({ length: 720 }, (_, k) => k / 2);
  const edges = angles.map((angle) => [edgeAt(flats[0], angle), edgeAt(flats[1], angle)]);
  const both = edges.map((one) => Math.max(...one));
  assert.ok(Math.max(...both) <= 30.001 && Math.min(...both) > 29.95, `from ${Math.min(...both)} to ${Math.max(...both)} mm`);
  for (const row of [0, 1]) assert.ok(edges.some((one) => one[row] < 25), "a row by itself has gaps");
  const lap = angles.filter((_, k) => edges[k].every((/** @type {number} */ one) => one > 29.9)).length / 2;
  assert.ok(lap > 12, `both rows touch for ${lap} degrees of the turn, so there's no step from one to the other`);
  assert.ok(Math.max(...angles.map((angle) => edgeAt(flats[2], angle))) <= 28.3, "the posts stay off the floor");
  for (const one of flats) one.delete();
  built.free();
});

test("every roller has the gap all round its pin and beside its posts, the gap is one setting, and the pins lie in grooves that fit them", () => {
  for (const gap of [0.2, rover.roverGap, 0.35]) {
    const parts = Object.entries(wheelParts()).map(([id, shape]) => part(id, shape));
    const built = engine.build(design(parts, {}, gap));
    assert.deepEqual(built.problems, []);
    for (const row of ["row-out", "row-in"]) {
      for (const id of ["half-out", "half-in", "wheel-cap", "motor-cap", "pins"]) {
        const free = partOf(built, row).world.minGap(partOf(built, id).world, 2);
        assert.ok(free >= gap - 0.02, `${row} is ${free} mm from ${id} with a gap of ${gap}`);
      }
      const pin = partOf(built, row).world.minGap(partOf(built, "pins").world, 2);
      assert.ok(pin < gap + 0.02, `and no more than the gap from its pins: ${pin}`);
    }
    for (const id of ["half-out", "half-in", "wheel-cap", "motor-cap"]) assert.ok(partOf(built, "pins").world.minGap(partOf(built, id).world, 1) <= 0.06, `the pins lie in ${id}`);
    built.free();
  }
});

test("the four parts of a wheel only screw together with one row in the other's gaps", () => {
  const holes = (/** @type {any} */ shape) => {
    const built = engine.build(design([part("one", shape)]));
    const found = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => k * 15).filter((angle) => built.parts[0].world.windingNumber([[wheel.wheel.bolts * Math.cos(rad(angle)), wheel.wheel.bolts * Math.sin(rad(angle)), (built.parts[0].min[2] + built.parts[0].max[2]) / 2]])[0] === 0);
    built.free();
    return found;
  };
  const parts = wheelParts();
  const lined = holes(parts["half-out"]);
  assert.deepEqual(lined, [15]);
  for (const id of ["half-in", "wheel-cap", "motor-cap"]) assert.deepEqual(holes(parts[id]), lined, id);
  assert.deepEqual(holes(placed(wheel.half(), [0, 0, 0], [180, 0, 0])), [105], "half in, turned the wrong way round, has no hole to go through");
});

for (const [at0, name] of motors.motors.entries()) {
  test(`with the ${name}, nothing overlaps once it's all together, and all three wheels turn right round without touching`, () => {
    const built = builtWith(at0 + 1);
    assert.equal(built.parts.length, 16 + 3 * 9);
    for (let i = 0; i < built.parts.length; i += 1) for (let k = i + 1; k < built.parts.length; k += 1) assert.ok(shared(built.parts[i], built.parts[k]) < 0.01, `${built.parts[i].id} and ${built.parts[k].id} overlap by ${shared(built.parts[i], built.parts[k])} mm³`);
    const goesRound = (/** @type {any} */ one) => /^(half|wheel-cap|motor-cap|row|pins)/.test(one.id);
    for (const which of ["left", "right", "back"]) {
      const turning = built.parts.filter((/** @type {any} */ one) => goesRound(one) && one.id.endsWith(which));
      assert.equal(turning.length, 7);
      const still = built.parts.filter((/** @type {any} */ one) => !turning.includes(one));
      const { place, turn } = rover.sideOf(which, body.middle);
      const all = turning.slice(1).reduce((/** @type {any} */ sum, /** @type {any} */ one) => sum.add(one.world), turning[0].world);
      const sweep = engine.build(design([part("swept", join(cyl(30, wheel.wheelWide, [0, 0, -wheel.wheelWide / 2])), place, turn)])).parts[0];
      const inside = all.subtract(sweep.world);
      const over = inside.isEmpty() ? 0 : inside.trimByPlane([Math.cos(rad(turn[2])), Math.sin(rad(turn[2])), 0], body.middle - wheel.wheelWide / 2).volume();
      assert.ok(over < 1, "all of the wheel but the end on the motor's shaft is inside a plain disc 60 mm across");
      for (const one of still) {
        if (one.id === `motor-${which}`) continue;
        const free = sweep.world.minGap(one.world, 4);
        assert.ok(free >= (one.id === "top" ? 2.4 : 1), `${one.id} is ${free} mm from the disc the ${which} wheel turns in`);
      }
      const nose = partOf(built, `motor-cap-${which}`);
      assert.ok(nose.world.minGap(partOf(built, `plate-${which}`).world, 2) > 0.6, "the motor cap's nose clears the hole it pokes through");
    }
  });
}

test("a number that isn't a motor gives no part at all, so it can't be printed blank by mistake", () => {
  for (const motor of [0, 1.5, 5]) {
    const built = engine.build(design([part("plate", motors.motorPlate()), part("cap", motors.motorCap())], { motor }));
    assert.deepEqual(built.problems.map((/** @type {any} */ one) => one.id), ["plate", "cap"], `motor ${motor}`);
    built.free();
  }
  const sizes = [1, 2, 3, 4].map((motor) => {
    const built = engine.build(design([part("plate", motors.motorPlate()), part("cap", motors.motorCap())], { motor }));
    const volumes = built.parts.map((/** @type {any} */ one) => Math.round(one.volume));
    built.free();
    return volumes;
  });
  for (const k of [0, 1]) assert.equal(new Set(sizes.map((one) => one[k])).size, 4, "each motor has its own");
});

test("the sensor's head turns as far as the robot's program sends it without touching anything, plugs and all", () => {
  const stops = /^STOPS = \(([^)]+)\)$/m.exec(python("part_sweep.py"))?.[1]?.split(",").map(Number) ?? [];
  assert.deepEqual([Math.min(...stops), Math.max(...stops)], [-45, 45]);
  const built = builtWith(1);
  const plugs = engine.build(design([part("plugs", placed({ kind: "box", size: [2.6, 10.2, 14], at: [-2.9, 0, -24.4] }, [body.sensor.reach, 0, body.sensor.z - body.sensor.under], [0, -body.sensor.tilt, 0]), [body.sensor.x, 0, body.sensor.under])])).parts[0];
  assert.ok(shared(plugs, partOf(built, "sensor-head")) < 0.01 && shared(plugs, partOf(built, "sensor")) < 0.01, "four plugs hang under the sensor, through its head");
  for (const degrees of stops) {
    for (const [id, moving] of [["sensor-head", partOf(built, "sensor-head")], ["sensor", partOf(built, "sensor")], ["its plugs", plugs]]) {
      const [c, s, x] = [Math.cos(rad(degrees)), Math.sin(rad(degrees)), body.sensor.x];
      const turned = moving.world.transform([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, x - c * x, -s * x, 0, 1]);
      for (const one of built.parts) if (!/^sensor/.test(one.id)) assert.ok(turned.minGap(one.world, 2) > 0.9, `${id} at ${degrees} is ${turned.minGap(one.world, 2)} mm from ${one.id}`);
      turned.delete();
    }
  }
});

test("the left side panel is a hatch: on one bolt in either top corner it swings right up without touching anything, and the Pico's plug fits behind it", () => {
  const built = builtWith(1);
  const heads = body.roofBolts.map(([x, y], k) => part(`bolt-${k}`, cyl(2.9, 3.2, [x, y, body.roofAt + 2.4])));
  const place = body.onSlope(120, body.lobe.foot, 48, body.lobeLean);
  const tops = body.panelBolts.filter(([, y]) => y > 20);
  assert.equal(tops.length, 2);
  for (const [x, y] of tops) {
    for (let up = 0; up <= 150; up += 10) {
      const swung = { ...join({ ...join(body.sidePanel()), at: [-x, -y, 0] }), at: [x, y, 0.05], turn: [0, 0, x > 0 ? -up : up] };
      const [panel, ...bolts] = engine.build(design([part("hatch", placed(swung, place.at, place.turn)), ...heads])).parts;
      for (const other of [...built.parts.filter((/** @type {any} */ one) => one.id !== "side-left"), ...bolts]) assert.ok(shared(panel, other) < 0.01, `swung ${up} degrees on the bolt at ${x}, it meets ${other.id}`);
    }
  }
  const pico = (/** @type {number} */ rows) => 41.3 - 1.8 + 1.3 - rows * 2.54;
  const plug = (/** @type {number} */ rows) => engine.build(design([part("plug", join({ kind: "box", size: [11, 28, 7.5], at: [0, 14, 0] }, { kind: "box", size: [5, 9, 5], at: [0, 32, 1.2] }), [body.shelved.breadboard, pico(rows), 58.75])])).parts[0];
  const met = (/** @type {number} */ rows) => built.parts.filter((/** @type {any} */ one) => shared(plug(rows), one) > 0.01).map((/** @type {any} */ one) => one.id);
  assert.deepEqual(met(5), [], "five rows in, as the guide says");
  assert.deepEqual(met(0), ["side-left"], "right at the end there isn't room for one 28 mm long and its lead");
});

test("its wheels are the robot program's: 60 mm across, 80 mm from the middle, and at the angles it mixes for", () => {
  const says = (/** @type {string} */ name) => Number(new RegExp(`^${name} = (\\d+)$`, "m").exec(python("part_wheels.py"))?.[1]);
  assert.deepEqual([wheel.wheel.r * 2, body.middle], [says("WHEEL_MM"), says("MIDDLE_MM")]);
  const angles = /^AT = \(([^)]+)\)$/m.exec(python("drive_mix.py"))?.[1]?.split(",").map(Number) ?? [];
  assert.deepEqual([-body.facing.left, -body.facing.right, body.facing.back], angles, "its angles go clockwise from the front and the design's go the other way");
  const built = builtWith(1);
  const rollers = ["left", "right", "back"].flatMap((which) => [partOf(built, `row-out-${which}`), partOf(built, `row-in-${which}`)]);
  for (const which of ["left", "right", "back"]) assert.ok(Math.abs(Math.min(...rollers.filter((one) => one.id.endsWith(which)).map((one) => one.min[2]))) < 0.05, `the ${which} wheel stands on the floor`);
  const lowest = Math.min(...built.parts.filter((/** @type {any} */ one) => !rollers.includes(one)).map((/** @type {any} */ one) => one.min[2]));
  assert.ok(lowest > 1.7 && partOf(built, "battery-door").min[2] > 10, "nothing but rollers touches it");
  const corners = built.parts.map((/** @type {any} */ one) => (/^(phone|row|half|wheel|motor|pins)/.test(one.id) ? 0 : Math.max(...one.world.project().toPolygons().flat().map((/** @type {[number, number]} */ p) => Math.hypot(...p)))));
  assert.ok(Math.max(...corners) > 95 && Math.max(...corners) < 101, `about 20 cm across: ${Math.max(...corners)}`);
});

const pads = [60, 180, -60].map((turn) => [80 * Math.cos(rad(turn)), 80 * Math.sin(rad(turn))]);
const grams = { "motor-cells": 107, "pico-cells": 89, breadboard: 50, phone: 205, sensor: 10, "small-servo": 11, "motor-left": 9, "motor-right": 9, "motor-back": 9 };

test("it doesn't tip when it stops: by the studio's own balance check standing still, and by its weight at the hardest stop the program makes", () => {
  const built = builtWith(1);
  const up = built.parts.map((/** @type {any} */ one) => one.world.translate([0, 0, 1]));
  const feet = pads.map(([x, y]) => wasm.Manifold.cylinder(1.02, 3, 3, 24).translate([x, y, 0]));
  const lump = wasm.Manifold.union([...up, ...feet]);
  const box = lump.boundingBox();
  const one = { id: "rover", world: lump, local: lump, min: box.min, max: box.max, volume: lump.volume(), area: lump.surfaceArea(), triangles: lump.numTri() };
  const stand = checking.checkDesign(wasm, { parts: [one], problems: [] }, { ...design([part("rover", { kind: "box", size: [1, 1, 1] })]) }).find((/** @type {any} */ check) => check.group === "stand");
  assert.equal(stand.answer, "fine", stand.say);
  assert.match(stand.say, /It stands/);

  let weight = 0;
  const middle = [0, 0, 0];
  /** @type {number[][]} */
  const spread = [];
  for (const each of built.parts) {
    const centre = checking.centroid(each.world.getMesh());
    const g = grams[/** @type {keyof typeof grams} */ (each.id)] ?? (centre.volume / 1000) * 1.24 * 0.86;
    weight += g;
    spread.push([g, ...centre.at]);
    for (let k = 0; k < 3; k += 1) middle[k] += centre.at[k] * g;
  }
  const [x, y, z] = middle.map((value) => value / weight);
  assert.ok(weight > 900 && weight < 1250, `it weighs about ${Math.round(weight)} g with a heavy phone`);
  assert.ok(z < 60, `its weight is ${z} mm up`);
  const turns = Number(/^TURNS = (\d+)$/m.exec(python("part_wheels.py"))?.[1]);
  const down = Number(/down=(\d+)\)/.exec(python("drive_mix.py"))?.[1]) / 1000;
  const faces = /^AT = \(([^)]+)\)$/m.exec(python("drive_mix.py"))?.[1]?.split(",").map(Number) ?? [];
  assert.equal(faces.length, 3);
  const hardest = (/** @type {number} */ degrees) => Math.max(...faces.map((at0) => Math.abs(Math.sin(rad(degrees - at0)))));
  assert.ok(Math.abs(hardest(0) - Math.sqrt(3) / 2) < 1e-9 && Math.abs(hardest(90) - 1) < 1e-9, "going forwards its fastest wheel turns at 0.87 of flat out, so it stops in less time");
  const flatOut = (Math.PI * 0.06 * turns) / 60;
  const least = (/** @type {number} */ faster) => Math.min(...Array.from({ length: 72 }, (_, k) => {
    const pull = (flatOut * faster) / hardest(k * 5) / down / 9.81;
    return checking.insideHull([x + z * pull * Math.cos(rad(k * 5)), y + z * pull * Math.sin(rad(k * 5))], pads);
  }));
  const forwards = flatOut / hardest(0) / down / 9.81;
  assert.ok(Math.abs(forwards - 0.41) < 0.005, `stopping from flat out forwards is ${forwards} g`);
  assert.ok(least(0) > 25, `standing, its weight is ${least(0)} mm inside`);
  assert.ok(least(1) > 6, `at its hardest stop, whichever way it was going, ${least(1)} mm`);
  const fresh = 130 / 110;
  assert.ok(least(fresh) > 1.5, `and on fresh cells ${least(fresh)} mm`);
  const goesOver = Math.min(...Array.from({ length: 72 }, (_, k) => {
    const [ahead, side] = [Math.cos(rad(k * 5)), Math.sin(rad(k * 5))];
    let far = 0;
    while (checking.insideHull([x + ahead * far, y + side * far], pads) > 0) far += 0.25;
    const about = spread.reduce((sum, [g, px, py, pz]) => sum + g * (((px - x) * ahead + (py - y) * side) ** 2 + (pz - z) ** 2), 0) / weight;
    const reach = far ** 2 + z ** 2;
    return Math.sqrt((2 * 9810 * (Math.sqrt(reach) - z) * (about + reach)) / z ** 2) / 1000;
  }));
  if (process.env.SAY === "yes") console.log(JSON.stringify({ weight, x, y, z, forwards, standing: least(0), stop: least(1), fresh: least(fresh), goesOver, fastest: flatOut * fresh }));
  assert.ok(goesOver > flatOut * fresh * 1.3, `stopped dead it goes over from ${goesOver} m/s, and it does ${flatOut * fresh}`);
  for (const each of [...up, ...feet, lump]) each.delete();
});

test("every file to print is closed, sits flat on an A1's bed, has no thin wall, and says in its name how many to print", () => {
  let wheels = 0;
  for (const print of rover.prints) {
    const thing = shelf.things.find((/** @type {any} */ one) => one.id === `rover-${print.id}`);
    const read = model.readDesign(JSON.parse(JSON.stringify(thing.make())));
    assert.equal(read.problem, undefined, print.id);
    assert.equal(model.readName(thing.name), thing.name, "a name the studio takes, so it's the file's name too");
    assert.equal(Number(/, print (\d)$/.exec(thing.name)?.[1]), print.times);
    assert.match(read.design.note, print.times === 1 ? /^Print this once/ : /^Print this three times/);
    assert.match(read.design.note, /Nobody has printed it yet\.$/);
    assert.deepEqual(read.design.drive, []);
    for (const motor of print.sizes.includes("motor") ? [1, 2, 3, 4] : [1]) {
      const sized = { ...read.design, sizes: read.design.sizes.map((/** @type {any} */ size) => (size.name === "motor" ? { ...size, value: motor } : size)) };
      const built = engine.build(sized);
      assert.deepEqual(built.problems, []);
      const checks = checking.checkDesign(wasm, built, sized);
      const wrong = checks.filter((/** @type {any} */ check) => check.answer === "problem" && !check.id.startsWith("overhang"));
      assert.deepEqual(wrong.map((/** @type {any} */ check) => check.say), [], `${print.name}, motor ${motor}`);
      for (const one of built.parts) {
        const { positions, indices } = engine.lump(one, one.id);
        const spots = new Map();
        const spot = (/** @type {number} */ v) => {
          const key = [0, 1, 2].map((k) => Math.round(positions[v * 3 + k] * 1e4)).join(",");
          if (!spots.has(key)) spots.set(key, spots.size);
          return spots.get(key);
        };
        const edges = new Map();
        for (let t = 0; t < indices.length; t += 3) {
          const [a, b, c] = [spot(indices[t]), spot(indices[t + 1]), spot(indices[t + 2])];
          for (const [from, to] of [[a, b], [b, c], [c, a]]) edges.set(`${from}>${to}`, (edges.get(`${from}>${to}`) ?? 0) + 1);
        }
        for (const [key, count] of edges) assert.equal(edges.get(key.split(">").reverse().join(">")), count, `${print.name}: ${one.id} is closed`);
      }
      built.free();
    }
    if (print.times === 3) wheels += 1;
  }
  assert.equal(wheels, 3, "rollers, hub and cap, once for each wheel");
});

/** @param {any} one @param {string} name */
function startsOnSomething(one, name) {
  let below = one.world.slice(one.min[2] + 0.1);
  for (let z = one.min[2] + 0.3; z < one.max[2]; z += 0.2) {
    const layer = one.world.slice(z);
    for (const island of layer.decompose()) {
      const held = island.intersect(below);
      assert.ok(held.area() > 0.01 || island.area() < 0.01, `${name}: ${one.id} starts ${Math.round(island.area() * 100) / 100} mm² in mid air at ${z.toFixed(1)} mm`);
      held.delete();
      island.delete();
    }
    below.delete();
    below = layer;
  }
  below.delete();
}

test("what hangs over is only what a printer can bridge: the tops of the three arches, no wider than 25 mm, and nothing else as big as a stamp, with any motor", () => {
  for (const print of rover.prints) {
    for (const motor of print.sizes.includes("motor") ? [1, 2, 3, 4] : [1]) {
      const drawn = rover.printDesign(print);
      const built = engine.build({ ...drawn, sizes: drawn.sizes.map((/** @type {any} */ size) => (size.name === "motor" ? { ...size, value: motor } : size)) });
      for (const one of built.parts) {
        startsOnSomething(one, `${print.name}, motor ${motor}`);
        const hangs = checking.overhangsOf(one.world.getMesh());
        const roof = body.archTop - 3.4 - body.split;
        const arches = hangs.filter((/** @type {any} */ hang) => print.id === "top" && Math.abs(hang.box.min[2] - roof) < 0.1 && hang.box.max[2] - hang.box.min[2] < 0.1);
        const area = (/** @type {any[]} */ of) => of.reduce((sum, hang) => sum + hang.area, 0);
        const other = area(hangs.filter((/** @type {any} */ hang) => !arches.includes(hang)));
        assert.ok(other < 400, `${print.name}, motor ${motor}: ${one.id} has ${Math.round(other)} mm² hanging over`);
        if (print.id !== "top") continue;
        assert.ok(area(arches) > 1000, "the three arch tops");
        const back = arches.filter((/** @type {any} */ hang) => hang.box.max[0] < -50);
        const wide = Math.max(...back.map((/** @type {any} */ hang) => hang.box.max[1])) - Math.min(...back.map((/** @type {any} */ hang) => hang.box.min[1]));
        assert.ok(wide > 20 && wide < 25, `the back arch's flat top is ${wide} mm across`);
      }
      built.free();
    }
  }
});

/** @param {any} tape @param {any} design0 */
function slides(tape, design0) {
  const column = (/** @type {string} */ id) => tape.frames.map((/** @type {number[]} */ frame) => frame[tape.joints.indexOf(id)]);
  const [track, under, turn, strip] = ["track-slide", "under-turn", "wheel-turn", "strip-slide"].map(column);
  const off = track.findLastIndex((/** @type {number} */ value) => Math.abs(value) > 0.01) + 1;
  assert.ok(off > 10 && off < tape.frames.length - 10 && design0.drive.length === 4);
  const around = 180 / (Math.PI * wheel.wheel.roller);
  for (let k = 0; k < off; k += 1) assert.ok(Math.abs(turn[k]) < 0.01 && Math.abs(under[k] - track[k] * around) < 0.2, `pushed ${track[k]} mm sideways only the roller turns, and by as much as the floor moved`);
  for (let k = off; k < tape.frames.length; k += 1) assert.ok(Math.abs(under[k]) < 0.2 && Math.abs(strip[k] + (turn[k] * Math.PI * wheel.wheel.r) / 180) < 0.05, "going forwards the whole wheel turns, and its roller doesn't");
  assert.ok(Math.max(...track) > 7.9 && Math.min(...track) < -7.9 && Math.abs(turn.at(-1) - 90) < 0.1);
}

test("the rover and the wheel run in the studio to the end with nothing hit, and the phone's sizes move its holder", () => {
  for (const id of ["omni-wheel", "rover"]) {
    const thing = shelf.things.find((/** @type {any} */ one) => one.id === id);
    const read = model.readDesign(JSON.parse(JSON.stringify(thing.make())));
    assert.equal(read.problem, undefined);
    const built = engine.build(read.design);
    assert.deepEqual(built.problems, []);
    const tape = running.runDesign(built, read.design);
    assert.equal(tape.stop, null, tape.stop?.say);
    built.free();
    if (id === "omni-wheel") slides(tape, read.design);
  }
  const wide = (/** @type {Record<string, number>} */ sizes) => {
    const print = rover.prints.find((/** @type {any} */ one) => one.id === "phone-holder");
    const made0 = rover.printDesign(print);
    const built = engine.build({ ...made0, sizes: made0.sizes.map((/** @type {any} */ size) => ({ ...size, value: sizes[size.name] ?? size.value })) });
    const [one] = built.parts;
    const out = [one.max[0] - one.min[0], one.max[2] - one.min[2]].map((value) => Number(value.toFixed(2)));
    built.free();
    return out;
  };
  assert.deepEqual(wide({}), [159, 17.6]);
  assert.deepEqual(wide({ phonelong: 168, phonethick: 9.5 }), [177, 18.1]);
  const big = builtWith(1, { phonelong: 168, phonewide: 78, phonethick: 9.5 });
  for (const one of big.parts) if (one.id !== "phone") assert.ok(shared(partOf(big, "phone"), one) < 0.01, `a big phone and ${one.id}`);
  for (const one of big.parts) if (one.id !== "phone-holder") assert.ok(shared(partOf(big, "phone-holder"), one) < 0.01, `its holder and ${one.id}`);
  assert.ok(exporting.stlOf([engine.lump(partOf(big, "phone-holder"), "Phone holder")]).length > 5000);
});
