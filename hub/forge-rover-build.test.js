// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { body, builtWith, design, engine, motors, part, partOf, placed, rad, rover, shared, wheel, wheelParts } from "./forge-rover-rig.js";

const { join, cyl } = wheel;
const { deckAt, low, split, archTop, roofAt, sunk } = body;
const lean = rad(body.front.lean);
const tilt = rad(body.sensor.tilt);
const ways = /** @type {const} */ (["left", "right", "back"]);

/** @typedef {{ grips: string, through: string[], long: number, hole?: number, at: number[], turn: number[], frame?: { at: number[], turn: number[] } }} Screw */

/** @param {number[][]} spots @param {number} z @param {Omit<Screw, "at" | "turn">} more @param {1 | -1} [way] */
const upright = (spots, z, more, way = 1) => spots.map(([x, y]) => ({ ...more, at: [x, y, z], turn: way === 1 ? [0, 0, 0] : [180, 0, 0] }));

/** @type {Record<string, Screw[]>} */
const screws = {
  deck: body.pillars.flatMap((/** @type {number[]} */ spot) => upright([spot], deckAt + 3 - (spot[0] > 0 ? sunk.head : 0), { grips: "body", through: ["deck"], long: 10 })),
  top: upright(body.hullBolts, split + 3, { grips: "body", through: ["top"], long: 10 }),
  "phone holder": body.holderBolts.map(([y, z]) => ({ grips: "top", through: ["phone-holder"], long: 10, hole: 1.35, at: [y, (z - archTop - 2.4) / Math.cos(lean) - 4, 1.8], turn: [0, 0, 0], frame: body.leaning })),
  hood: upright(body.hoodBolts, archTop + 2.4, { grips: "top", through: ["hood"], long: 8 }),
  roof: upright(body.roofBolts, roofAt + 2.4, { grips: "top", through: ["roof"], long: 8 }),
  "battery door": upright(body.doorBolts, low - 2.4, { grips: "body", through: ["battery-door"], long: 8 }, -1),
  "side panels": [120, -120].flatMap((turn) => body.panelBolts.map(([x, y]) => ({ grips: "top", through: [turn > 0 ? "side-left" : "side-right"], long: 8, hole: 1.35, at: [x, y, 2.4], turn: [0, 0, 0], frame: body.onSlope(turn, body.lobe.foot, 48, body.lobeLean) }))),
};

/** @param {Screw} screw @param {any} shape */
const set = (screw, shape) => (screw.frame === undefined ? part("one", shape, screw.at, screw.turn) : part("one", placed(shape, screw.at, screw.turn), screw.frame.at, screw.frame.turn));
/** @param {any} one */
const solid = (one) => engine.build(design([one])).parts[0];

/** @param {Screw} screw @param {any[]} all @param {string} name */
function holds(screw, all, name) {
  const shank = solid(set(screw, cyl(1.5, screw.long, [0, 0, -screw.long])));
  const head = solid(set(screw, cyl(3, 3, [0, 0, 0.02])));
  for (const other of all) {
    if (other.id !== screw.grips) assert.ok(shared(shank, other) < 0.01, `${name}: the screw at ${screw.at} runs into ${other.id}`);
    assert.ok(shared(head, other) < 0.01, `${name}: the head at ${screw.at} is in ${other.id}`);
  }
  for (const id of screw.through) assert.ok(shank.world.minGap(all.find((one) => one.id === id).world, 1) < 0.25, `${name}: it goes through ${id}`);
  assert.ok(shared(solid(set(screw, cyl(1.2, screw.long, [0, 0, -screw.long]))), all.find((one) => one.id === screw.grips)) < 0.01, `${name}: there's a hole for all of the screw at ${screw.at}`);
  const deep = shared(solid(set(screw, cyl(1.6, screw.long, [0, 0, -screw.long]))), all.find((one) => one.id === screw.grips)) / (Math.PI * (1.6 ** 2 - (screw.hole ?? wheel.bite) ** 2));
  assert.ok(deep > 3.2 && deep < screw.long, `${name}: the screw at ${screw.at} has ${deep} mm of plastic to bite`);
}

test("every screw goes through its holes, has plastic to bite at the end of them, and room for any head 6 mm across and 3 mm tall", () => {
  const { parts } = builtWith(1);
  assert.deepEqual(Object.fromEntries(Object.entries(screws).map(([name, list]) => [name, list.length])), { deck: 4, top: 6, "phone holder": 2, hood: 4, roof: 4, "battery door": 4, "side panels": 8 });
  for (const [name, list] of Object.entries(screws)) for (const screw of list) holds(screw, parts, name);
});

test("a wheel's three 20 mm screws go through the cap and both halves and bite in the motor's cap, whichever motor it is, and don't come out of it", () => {
  for (let motor = 1; motor <= motors.motors.length; motor += 1) {
    const { "half-out": out, "half-in": inner, "wheel-cap": outer, "motor-cap": near } = wheelParts();
    const all = engine.build(design([part("half-out", out), part("half-in", inner), part("wheel-cap", outer), part("motor-cap", near)], { motor })).parts;
    const { bolts, half, cap } = wheel.wheel;
    for (let k = 0; k < 3; k += 1) {
      const angle = rad(wheel.wheel.boltsFrom + k * 120);
      holds({ grips: "motor-cap", through: ["half-out", "half-in", "wheel-cap"], long: 20, at: [bolts * Math.cos(angle), bolts * Math.sin(angle), half + cap], turn: [0, 0, 0] }, all, motors.motors[motor - 1]);
    }
    assert.ok(all.find((/** @type {any} */ one) => one.id === "motor-cap").min[2] < half + cap - 20, "the tip stops inside");
  }
});

/** @param {any[]} moving @param {any[]} still @param {number[][]} path @param {string} what */
function goes(moving, still, path, what) {
  for (let leg = 1; leg < path.length; leg += 1) {
    const [a, b] = [path[leg - 1], path[leg]];
    const steps = Math.ceil(Math.hypot(...a.map((one, k) => b[k] - one)));
    for (let step = leg === 1 ? 0 : 1; step <= steps; step += 1) {
      const by = a.map((one, k) => one + ((b[k] - one) * step) / steps);
      for (const one of moving) {
        const world = one.world.translate(by);
        const box = world.boundingBox();
        for (const other of still) assert.ok(shared({ world, min: box.min, max: box.max }, other) < 0.01, `${what}: ${one.id} meets ${other.id} when it's ${by.map((n) => n.toFixed(1))} from its place`);
        world.delete();
      }
    }
  }
}

test("it goes together in the guide's order: each part gets to its place from the side the guide says, past what's already there", () => {
  const built = builtWith(1);
  const the = (/** @type {string[]} */ ...ids) => ids.map((id) => partOf(built, id));
  const wheelOf = (/** @type {string} */ way) => built.parts.filter((/** @type {any} */ one) => new RegExp(`^(half|wheel-cap|motor-cap|row|pins).*-${way}$`).test(one.id));
  const above = (/** @type {number} */ far) => [[0, 0, far], [0, 0, 0]];
  const down = [[0, 0, -30], [0, 0, 0]];
  goes(the("battery-door"), the("body"), down, "the battery door");
  goes(the("motor-cells"), the("body", "battery-door"), above(45), "the motors' battery box, lowered in from above");
  const base = low + body.floor;
  const lead = solid(part("lead", join({ kind: "box", size: [4, 4.4, 3.5], at: [body.sensor.x + 8, 0, base + 2] }, { kind: "box", size: [4, 4.4, 3.5], at: [body.sensor.x - 18.8, 0, base + 2] })));
  const plates = ways.map((way) => the(`motor-${way}`, `plate-${way}`)).flat();
  goes(plates, the("body", "motor-cells", "battery-door"), above(45), "the motors on their plates");
  goes([...the("small-servo"), lead], [...the("body", "motor-cells"), ...plates], [[0, 14, 40], [0, 14, 0], [0, 0, 0]], "the small servo, down beside its posts and then in sideways, with a lead at either end");
  const inside = [...the("body", "small-servo", "motor-cells", "battery-door"), ...plates];
  goes(the("deck"), inside, above(45), "the deck");
  goes(the("breadboard"), [...inside, ...the("deck")], above(40), "the breadboard");
  goes(the("pico-cells"), [...inside, ...the("deck", "breadboard")], above(40), "the Pico's battery box");
  goes(the("sensor"), the("sensor-head"), [[-30 * Math.sin(tilt), 0, 30 * Math.cos(tilt)], [0, 0, 0]], "the distance sensor, dropped into its head from above");
  const deck = [...inside, ...the("deck", "breadboard", "pico-cells")];
  goes(the("sensor-head", "sensor"), deck, above(30), "the sensor's head");
  const heads = body.pillars.map((/** @type {number[]} */ [x, y], /** @type {number} */ k) => ({ ...solid(part("head", cyl(3, 3, [x, y, deckAt + 3 - (x > 0 ? sunk.head : 0)]))), id: `deck screw ${k}` }));
  for (const other of the("breadboard", "pico-cells")) for (const head of heads) assert.ok(shared(head, other) < 0.01, `${head.id} holds up ${other.id}`);
  goes(the("top"), [...deck, ...heads, ...the("sensor-head", "sensor")], above(60), "the top");
  const closed = [...deck, ...the("sensor-head", "sensor", "top")];
  goes(the("hood"), closed, above(40), "the hood");
  const away = (/** @type {number} */ far) => [[far * Math.cos(lean), 0, far * Math.sin(lean)], [0, 0, 0]];
  goes(the("phone-holder"), [...closed, ...the("hood")], away(30), "the phone holder");
  for (const way of ways) {
    const { place } = { place: [Math.cos(rad(body.facing[way])) * 30, Math.sin(rad(body.facing[way])) * 30, 0] };
    goes(wheelOf(way), [...closed, ...the("hood", "phone-holder")], [place, [0, 0, 0]], `the ${way} wheel`);
  }
  const whole = [...closed, ...the("hood", "phone-holder"), ...ways.flatMap(wheelOf)];
  goes(the("roof"), whole, above(40), "the roof");
  for (const [id, turn] of /** @type {[string, number][]} */ ([["side-left", 120], ["side-right", -120]])) goes(the(id), [...whole, ...the("roof")], [[Math.cos(rad(turn)) * 30, Math.sin(rad(turn)) * 30, 16], [0, 0, 0]], id);
  goes(the("battery-door"), [...whole.filter((one) => one.id !== "battery-door"), ...the("roof")], down, "the battery door, with everything else on");
  goes(the("motor-cells"), [...whole.filter((one) => !["battery-door", "motor-cells"].includes(one.id)), ...the("roof")], down, "the motors' battery box, out through its door");
  const dropped = the("motor-cells")[0].world.translate([0, 0, 2]);
  const box = dropped.boundingBox();
  assert.ok(shared({ world: dropped, min: box.min, max: box.max }, the("deck")[0]) > 1, "turned over, the deck's pegs stop the motors' battery box falling in");
  goes(the("phone"), [...whole, ...the("roof")], [[-80 * Math.sin(lean), 0, 80 * Math.cos(lean)], [0, 0, 0]], "the phone, slid in from above");
});

test("the motors go in on their plates with any of the four, and its deck still goes on", () => {
  for (let motor = 2; motor <= motors.motors.length; motor += 1) {
    const built = builtWith(motor);
    const the = (/** @type {string[]} */ ...ids) => ids.map((id) => partOf(built, id));
    const plates = ways.map((way) => the(`motor-${way}`, `plate-${way}`)).flat();
    goes(plates, the("body", "small-servo", "motor-cells"), [[0, 0, 45], [0, 0, 0]], motors.motors[motor - 1]);
    goes(the("deck"), [...the("body", "small-servo", "motor-cells"), ...plates], [[0, 0, 30], [0, 0, 0]], `the deck over the ${motors.motors[motor - 1]}`);
  }
});

test("the two things on the deck have room to be a millimetre out, wires have somewhere to go up, and with only the roof off the Pico's battery box lifts out past the wires", () => {
  const built = builtWith(1);
  const the = (/** @type {string} */ id) => partOf(built, id).world;
  const [behind, between, ahead] = [the("breadboard").minGap(the("top"), 9), the("breadboard").minGap(the("pico-cells"), 9), the("pico-cells").minGap(the("top"), 9)];
  assert.ok(behind > 0.4 && between + ahead > 2.5, `front to back there's ${behind}, ${between} and ${ahead} mm to spare`);
  const wire = (/** @type {number} */ turn, /** @type {number} */ far, /** @type {number} */ wide) => solid(part("wires", cyl(wide / 2, 12, [...body.out(turn, far), deckAt - 2])));
  for (const [turn, far, wide] of [[60, 56.4, 4.5], [-60, 56.4, 4.5], [120, 65, 9], [-120, 65, 9]]) for (const id of ["deck", "breadboard", "pico-cells", "top"]) assert.ok(shared(wire(turn, far, wide), partOf(built, id)) < 0.01, `wires at ${turn} degrees meet ${id}`);
  const [middle, over] = [body.shelved.breadboard, deckAt + 3 + 9.3];
  const upTo = (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ tall) => solid(part("wires", { kind: "box", size: [to - from, 76, tall], at: [(from + to) / 2, 0, over] }));
  const standing = [upTo(middle - 26.5, middle - 18.5, 15), upTo(middle - 18, middle + 15.8, 15)].map((one, k) => ({ ...one, id: `wires ${k}` }));
  for (const wires of standing) assert.ok(shared(wires, partOf(built, "top")) < 0.01, "wires 15 mm tall stand up in the back rails and beside the Pico, under the top");
  const tips = screws["phone holder"].map((screw, k) => ({ ...solid(set(screw, cyl(1.5, screw.long, [0, 0, -screw.long]))), id: `phone holder screw ${k}` }));
  goes([partOf(built, "pico-cells")], [...["top", "breadboard", "phone-holder", "phone"].map((id) => partOf(built, id)), ...standing, ...tips], [[-11.6, 0, 50], [-11.6, 0, 9.5], [-1.2, 0, 9.5], [-1.2, 0, 7], [0, 0, 4], [0, 0, 0]], "the Pico's battery box");
});

test("what holds things without a bolt really holds them: flats turn the wheels, ribs keep the plates up, lips keep the phone in, and the servos' own screws bite", () => {
  const spun = (/** @type {any} */ one, /** @type {number} */ degrees) => ({ ...one, world: one.world.translate([0, 0, -30]).rotate([degrees, 0, 0]).translate([0, 0, 30]) });
  for (const motor of [2, 3, 4]) {
    const built = builtWith(motor);
    const [body0, cap] = ["motor-back", "motor-cap-back"].map((id) => partOf(built, id));
    for (const degrees of [20, -20]) assert.ok(shared({ ...spun(body0, degrees), min: [-90, -60, 0], max: [-30, 60, 60] }, cap) > 0.5, `the ${motors.motors[motor - 1]}'s shaft can't turn in its cap`);
  }
  const built = builtWith(1);
  const the = (/** @type {string} */ id) => partOf(built, id);
  const teeth = solid(part("teeth", cyl(2.45, 7.3, [0, 0, 4.4]), rover.sideOf("back", motors.seat.in).place, rover.sideOf("back", 0).turn));
  assert.ok(shared(teeth, the("motor-cap-back")) / (Math.PI * (2.45 ** 2 - 2.35 ** 2)) > 2.4, "an FS90R's teeth have 2.4 mm to bite");
  const bites = (/** @type {number} */ r, /** @type {number} */ hole, /** @type {any} */ one, /** @type {any} */ into) => shared(one(r), into) / (Math.PI * (r ** 2 - hole ** 2));
  for (const along of [8.6, -19.4]) {
    const ear = (/** @type {number} */ r) => solid(part("ear", cyl(r, 8, [body.sensor.x + along, 0, low + body.floor + 7.6])));
    assert.ok(shared(ear(0.85), the("body")) < 0.01 && bites(1.1, 0.9, ear, the("body")) > 5, `the small servo's screw at ${along}`);
  }
  for (const side of [-8.7, 19]) {
    const ear = (/** @type {number} */ r) => solid(part("ear", placed(cyl(r, 4, [0, side, -4]), [0, 0, 0], [0, 0, 0]), rover.sideOf("back", motors.seat.out).place, rover.sideOf("back", 0).turn));
    assert.ok(shared(ear(0.7), the("plate-back")) < 0.01 && bites(1, 0.75, ear, the("plate-back")) > 3.5, `an FS90R's own screw at ${side}`);
  }
  const spare = (/** @type {any} */ world) => ({ world, min: [-200, -200, 0], max: [200, 200, 300] });
  for (const way of ways) {
    const turn = body.facing[way];
    const level = the(`plate-${way}`).world.rotate([0, 0, -turn]);
    assert.ok(level.boundingBox().min[0] > 59.9, "square on");
    const leaned = level.translate([-motors.seat.in, 0, -15.1]).rotate([0, -3, 0]).translate([motors.seat.in, 0, 15.1]).rotate([0, 0, turn]);
    assert.ok(shared(spare(leaned), the("deck")) > 0.3, `the deck's ribs stop the ${way} plate leaning in`);
    assert.ok(shared(spare(the(`plate-${way}`).world.translate([0, 0, 0.3])), the("top")) > 5, `the top holds the ${way} plate down`);
  }
  const board = the("sensor").world.translate([-body.sensor.x, 0, -body.sensor.under]).rotate([0, body.sensor.tilt, 0]);
  const low0 = board.boundingBox().min;
  for (const degrees of [-6, 6]) {
    const tipped = board.translate([-low0[0], 0, -low0[2]]).rotate([0, degrees, 0]).translate([low0[0], 0, low0[2]]).rotate([0, -body.sensor.tilt, 0]).translate([body.sensor.x, 0, body.sensor.under]);
    assert.ok(shared(spare(tipped), the("sensor-head")) > 0.3, `the sensor can't lean ${degrees} degrees in its head`);
  }
  const thick = (/** @type {any} */ shape, /** @type {string} */ id, /** @type {string} */ what) => {
    const one = solid(part("inside", shape));
    assert.ok(shared(one, the(id)) > one.volume * 0.99, what);
  };
  for (const [x, y] of body.pegs.at) thick(cyl(3.3, deckAt - body.pegs.foot - 0.4, [x, y, body.pegs.foot + 0.2]), "deck", "a peg is as thick as a pencil");
  for (const [x, wide, y] of [[8.8, 4.4, -3.95], [-21.65, 8.5, -5.15]]) thick({ kind: "box", size: [wide, y === -3.95 ? 3.2 : 5.6, 14], at: [body.sensor.x + x, y, low + body.floor + 1] }, "body", "the small servo's posts are thick all the way down");
  const arm = solid(part("arm", { kind: "box", size: [5.8, 36, 2.4], at: [body.sensor.x, 0, body.sensor.under - 1] }));
  assert.ok(shared(arm, the("sensor-head")) < 0.01, "the servo's own arm lies in a groove under the head");
  const drive = solid(part("screw", cyl(1, 40, [body.middle - 20, 0, 30], [0, 90, 0])));
  assert.ok(ways.length === 3 && shared({ ...spare(drive.world.rotate([0, 0, 180])) }, the("motor-cap-back")) < 0.01, "the shaft's screw goes through the middle of the wheel");
  const phone = the("phone");
  const pushed = (/** @type {number[]} */ by) => shared({ world: phone.world.translate(by), min: [-200, -200, 0], max: [200, 200, 300] }, the("phone-holder"));
  const side = (/** @type {number} */ way) => the("phone-holder").world.trimByPlane([0, way, 0], 74.7);
  for (const way of [1, -1]) assert.ok(shared(spare(phone.world.translate([4 * Math.cos(lean), 0, 4 * Math.sin(lean)])), spare(side(way))) > 1, "a lip at each side as well as along the bottom");
  for (const by of [[4 * Math.cos(lean), 0, 4 * Math.sin(lean)], [-2 * Math.cos(lean), 0, -2 * Math.sin(lean)], [0, 3, 0], [0, -3, 0], [2 * Math.sin(lean), 0, -2 * Math.cos(lean)]]) assert.ok(pushed(by) > 1, `the phone stays when it's pushed ${by.map((n) => n.toFixed(1))}`);
});
