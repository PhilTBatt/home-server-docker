// @ts-check
import assert from "node:assert/strict";
import test from "node:test";
import { inTheWay, onTop, overhead, room, things } from "./drive-pretend-room.js";
import { behind, createDrone, droneRules, droneStart, solids, topUnder, wayOf } from "./drone-pretend.js";

const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ by, /** @type {string} */ words) => assert.ok(Math.abs(a - b) <= by, `${words}: ${a} is not within ${by} of ${b}`);

/** @param {ReturnType<typeof createDrone>} drone @param {string} text @param {number} [most] */
async function did(drone, text, most = 20_000) {
  /** @type {string | null} */
  let reply = null;
  void drone.tell(text).then((said) => void (reply = said));
  for (let ms = 0; ms <= most; ms += 50) {
    await Promise.resolve();
    await Promise.resolve();
    if (reply !== null) return reply;
    drone.step(50);
  }
  return reply;
}

/** @param {ReturnType<typeof createDrone>} drone @param {string} sticks @param {number} ms */
async function held(drone, sticks, ms) {
  for (let at = 0; at < ms; at += 50) {
    await drone.tell(`rc ${sticks}`);
    drone.step(50);
  }
}

async function up() {
  const drone = createDrone();
  assert.equal(await did(drone, "takeoff"), "ok");
  return drone;
}

/** @param {{ x: number, y: number, z: number }} at */
const over = async ({ x, y, z }) => {
  const drone = await up();
  const look = drone.look();
  const climb = Math.round((z - look.z) / 10);
  if (climb >= 20) assert.equal(await did(drone, `up ${climb}`), "ok");
  const across = Math.round((x - look.x) / 10), along = Math.round((y - look.y) / 10);
  if (Math.abs(across) >= 20) assert.equal(await did(drone, `${across > 0 ? "right" : "left"} ${Math.abs(across)}`), "ok");
  if (Math.abs(along) >= 20) assert.equal(await did(drone, `${along > 0 ? "forward" : "back"} ${Math.abs(along)}`), "ok");
  return drone;
};

test("it takes off to 80 cm, holds still there, and lands back where it was", async () => {
  const drone = await up();
  await held(drone, "0 0 0 0", 3000);
  const look = drone.look();
  assert.equal(look.phase, "flying");
  near(look.z, droneRules.hoverAt, 20, "its height");
  near(look.x, droneStart.x, 5, "across");
  near(look.y, droneStart.y, 5, "along");
  assert.equal(await did(drone, "land"), "ok");
  assert.deepEqual([drone.look().phase, drone.look().z, drone.look().above], ["down", 0, 0]);
});

test("each move goes the right way from where it's facing, by about what was asked", async () => {
  for (const [text, x, y, z] of /** @type {[string, number, number, number][]} */ ([["forward 50", 0, 500, 0], ["back 50", 0, -500, 0], ["right 50", 500, 0, 0], ["left 50", -500, 0, 0], ["up 50", 0, 0, 500], ["down 30", 0, 0, -300]])) {
    const drone = await up();
    const was = drone.look();
    assert.equal(await did(drone, text), "ok", text);
    const now = drone.look();
    near(now.x - was.x, x, 30, text);
    near(now.y - was.y, y, 30, text);
    near(now.z - was.z, z, 30, text);
  }
  const drone = await up();
  assert.equal(await did(drone, "cw 90"), "ok");
  near(drone.look().turn, 90, 2, "a quarter turn clockwise");
  const was = drone.look();
  assert.equal(await did(drone, "forward 40"), "ok");
  near(drone.look().x - was.x, 400, 30, "forwards is now to the right");
  assert.equal(await did(drone, "ccw 90"), "ok");
  near(drone.look().turn, 0, 2, "and back");
  const way = wayOf(90, 0, 1);
  near(way.x, 1, 1e-9, "facing right");
  near(way.y, 0, 1e-9, "facing right");
});

test("a word it can't do gets a reason, and nothing moves", async () => {
  const drone = createDrone();
  for (const text of ["forward 50", "land", "stop"]) assert.equal(await drone.tell(text), "error not flying", text);
  assert.equal(await did(drone, "takeoff"), "ok");
  assert.equal(await drone.tell("takeoff"), "error already flying");
  const was = drone.look();
  for (const text of ["forward 19", "forward 501", "forward", "forward 30.5", "forward x", "forward 30 30", "cw 0", "cw 361", "rc 1 2 3", "rc 1 2 3 x"]) assert.equal(await drone.tell(text), "error out of range", text);
  for (const text of ["", "flip l", "emergency", "takeoff now", "constructor", "constructor 50", "__proto__ 50"]) assert.equal(await drone.tell(text), "error unknown command", text);
  drone.step(100);
  near(drone.look().x, was.x, 1, "still");
  assert.equal(await drone.tell("command"), "ok");
  assert.match(await drone.tell("battery?"), /^\d+$/);
  assert.match(await drone.tell("height?"), /^(79|80)$/);
});

test("one move at a time, the sticks take over from a move, and stop ends one", async () => {
  const drone = await up();
  const first = drone.tell("forward 100");
  assert.equal(await drone.tell("back 50"), "error busy");
  await drone.tell("rc 0 0 0 0");
  drone.step(200);
  await drone.tell("rc 0 0 0 40");
  assert.equal(await first, "error the sticks took over");
  await held(drone, "0 0 0 0", 1000);
  const second = drone.tell("up 50");
  drone.step(300);
  assert.equal(await drone.tell("stop"), "ok");
  assert.equal(await second, "error stopped");
  const was = drone.look();
  await held(drone, "0 0 0 0", 1500);
  near(drone.look().z, was.z, 90, "it stops about there");
});

test("sticks fly it the way they're pushed, and letting go stops it", async () => {
  const drone = await up();
  await held(drone, "0 50 0 0", 800);
  const going = drone.look();
  assert.ok(going.speed > 400 && going.y > 150 && going.lean.fore > 1, JSON.stringify(going));
  await held(drone, "0 0 0 0", 2500);
  assert.ok(drone.look().speed < 20);
  await held(drone, "0 0 0 100", 1000);
  assert.ok(drone.look().turn > 60, "right on the stick turns it clockwise");
  const turned = drone.look();
  await held(drone, "0 0 100 0", 500);
  assert.ok(drone.look().z > turned.z + 150);
});

test("with no word for half a second it stops where it is, and for three seconds it lands itself", async () => {
  const drone = await up();
  await held(drone, "0 60 0 0", 500);
  drone.step(2000);
  drone.step(400);
  const look = drone.look();
  assert.equal(look.phase, "flying");
  assert.ok(look.speed < 20, `it's still going at ${look.speed}`);
  drone.step(2000);
  drone.step(2000);
  drone.step(2000);
  assert.deepEqual([drone.look().phase, drone.look().why], ["down", "quiet"]);
});

test("a lost signal does the same, and it hears nothing while it's lost", async () => {
  const drone = await up();
  await held(drone, "0 40 0 0", 400);
  drone.fault("lost", true);
  assert.equal(await drone.tell("rc 0 100 0 0"), "error no answer");
  await held(drone, "0 100 0 0", 7000);
  assert.deepEqual([drone.look().phase, drone.look().why], ["down", "quiet"]);
  drone.fault("lost", false);
  assert.equal(await did(drone, "takeoff"), "ok");
});

test("a move it was given is finished even with no more words", async () => {
  const drone = await up();
  assert.equal(await did(drone, "up 120"), "ok");
  near(drone.look().z, 2000, 40, "all the way");
});

test("its battery runs down while it flies, and a flat one lands it and keeps it down", async () => {
  const drone = await up();
  await held(drone, "0 0 0 0", 60_000);
  near(drone.look().battery, 100 - 100 / 13, 1, "a minute of thirteen");
  drone.fault("flat", true);
  await held(drone, "0 0 0 0", 4000);
  assert.deepEqual([drone.look().phase, drone.look().why], ["down", "battery"]);
  assert.equal(await drone.tell("takeoff"), "error low battery");
  drone.fault("flat", false);
  const was = drone.look().battery;
  assert.ok(was > 80, "it only pretended");
  drone.step(2000);
  assert.equal(drone.look().battery, was, "and it uses none on the ground");
});

test("its guards bounce it off a wall when it's slow, and a fast hit knocks it down", async () => {
  const slow = await over({ x: 250, y: 0, z: 1900 });
  await held(slow, "-30 0 0 0", 9000);
  assert.equal(slow.look().phase, "flying");
  assert.equal(slow.look().touched, "wall");
  assert.ok(slow.look().x >= room.left + droneRules.size - 1);
  const fast = await over({ x: 250, y: 0, z: 1900 });
  await held(fast, "-100 0 0 0", 4000);
  assert.equal(fast.look().phase, "knocked");
  assert.equal(await fast.tell("takeoff"), "error knocked down");
  fast.again();
  assert.deepEqual([fast.look().phase, fast.look().x, fast.look().battery, fast.look().bumps], ["down", droneStart.x, 100, 0]);
  assert.equal(await did(fast, "takeoff"), "ok");
});

test("a move that meets something says so and holds there", async () => {
  const drone = await up();
  assert.equal(await did(drone, "right 500"), "error bumped into something");
  await held(drone, "0 0 0 0", 1000);
  assert.equal(drone.look().phase, "flying");
  assert.ok(drone.look().speed < 30);
  assert.equal(await did(await up(), "up 300"), "error bumped into something", "the ceiling too");
});

test("it can't go through anything, whichever way it comes", async () => {
  for (const sticks of ["100 0 0 0", "-100 0 0 0", "0 100 0 0", "0 -100 0 0", "70 70 30 20", "-70 70 -30 50", "60 -60 50 0", "-50 -80 0 90"]) {
    const drone = await up();
    for (let i = 0; i < 160; i += 1) {
      await drone.tell(`rc ${sticks}`);
      drone.step(50);
      const { x, y, z } = drone.look();
      assert.ok(x >= room.left && x <= room.right && y >= room.back && y <= room.front && z >= 0 && z + droneRules.tall <= room.high + 1, `${sticks} left the room`);
      for (const one of solids) {
        if (z >= one.z + one.h - 1 || z + droneRules.tall <= one.z + 1) continue;
        const angle = (one.turn * Math.PI) / 180;
        const [dx, dy] = [x - one.x, y - one.y];
        const within = Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) < one.w / 2 - 20 && Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) < one.d / 2 - 20;
        assert.ok(!within || one.w < 60 || one.d < 60, `${sticks} went into the ${one.id}`);
      }
    }
  }
});

test("it lands on top of the bed, and slides off an edge it's only half over", async () => {
  const bed = await over({ x: -1030, y: 1000, z: 1100 });
  assert.equal(await did(bed, "land"), "ok");
  near(bed.look().z, 500, 1, "the top of the covers");
  assert.equal(bed.look().above, 0);
  assert.equal(await did(bed, "takeoff"), "ok");
  near(bed.look().z, 1300, 25, "80 cm above the bed");
  const edge = await over({ x: 100, y: 560, z: 800 });
  const books = things.find((one) => one.id === "books");
  assert.ok(books !== undefined);
  const side = await over({ x: books.x + 170, y: 560, z: 800 });
  for (const drone of [edge, side]) {
    assert.equal(await did(drone, "land"), "ok");
    assert.equal(drone.look().z, 0);
  }
});

test("a draught pushes it about but it holds on, and a floor it can't see lets it wander off", async () => {
  const windy = await up();
  windy.fault("draught", true);
  let most = 0;
  for (let i = 0; i < 200; i += 1) {
    await held(windy, "0 0 0 0", 50);
    most = Math.max(most, Math.hypot(windy.look().x - droneStart.x, windy.look().y - droneStart.y));
  }
  assert.ok(most > 25 && most < 300, `it was pushed ${most} mm`);
  const blind = await over({ x: 250, y: 0, z: 1900 });
  blind.fault("blind", true);
  const was = blind.look();
  await held(blind, "0 0 0 0", 5000);
  assert.ok(Math.hypot(blind.look().x - was.x, blind.look().y - was.y) > 250, "it wandered");
});

test("a long gap between pictures is flown in small steps, and no more than two seconds of it", async () => {
  const drone = await up();
  await drone.tell("rc 0 100 0 0");
  drone.step(60_000);
  assert.equal(drone.look().phase, "flying");
  assert.ok(drone.look().y < room.front);
  const was = drone.look().battery;
  drone.step(-50);
  drone.step(NaN);
  assert.equal(drone.look().battery, was);
});

test("the room's one map holds everything it can meet, and the robot underneath isn't changed by it", () => {
  assert.equal(solids.length, things.length + overhead.length + onTop.length);
  assert.equal(new Set(solids.map((one) => one.id)).size, solids.length);
  for (const one of [...overhead, ...onTop]) assert.ok(!inTheWay.includes(one), one.id);
  assert.equal(topUnder(1390, 1550, 2000), 750, "the desk");
  assert.equal(topUnder(1390, 1550, 300), 0, "under the desk");
  assert.equal(topUnder(250, 0, 800), 0);
});

test("the camera behind it stays in the room, out of the furniture, and far enough off to see it", () => {
  for (let x = -1300; x <= 1500; x += 200) {
    for (let y = -1100; y <= 2100; y += 200) {
      for (const z of [0, 800, 1700]) {
        for (let turn = 0; turn < 360; turn += 45) {
          if (solids.some((one) => z < one.z + one.h && z + droneRules.tall > one.z && Math.hypot(x - one.x, y - one.y) < Math.hypot(one.w, one.d) / 2 + droneRules.size)) continue;
          const eye = behind({ x, y, z }, turn);
          const words = JSON.stringify({ x, y, z, turn, eye });
          assert.ok(eye.x > room.left && eye.x < room.right && eye.y > room.back && eye.y < room.front && eye.z > 0 && eye.z < room.high, words);
          assert.ok(Math.hypot(eye.x - x, eye.y - y, eye.z - z) > 130 && eye.z > z, words);
        }
      }
    }
  }
  const open = behind({ x: 250, y: 0, z: 1500 }, 0);
  near(open.y, -950, 1, "all the way back where there's room");
  near(open.x, 250, 1, "straight behind");
});

test("a landing always ends, even on a ledge it can't slide off", async () => {
  const drone = await up();
  for (const text of ["up 60", "right 30", "back 125"]) await did(drone, text);
  assert.equal(await did(drone, "land"), "ok");
  assert.deepEqual([drone.look().phase, drone.look().above], ["down", 0]);
  let seed = 7;
  const pick = (/** @type {number} */ most) => (seed = (seed * 48271) % 2147483647) % most;
  for (let i = 0; i < 300; i += 1) {
    const one = await up();
    /** @type {string[]} */
    const said = [];
    for (let k = 0; k < 4; k += 1) {
      const text = `${["forward", "back", "left", "right", "up", "down"][pick(6)]} ${20 + pick(180)}`;
      said.push(text);
      await did(one, text);
    }
    assert.equal(await did(one, "land"), "ok", said.join(", "));
  }
});

test("while it's landing a stop or another land says so, and never that it's done", async () => {
  const drone = await up();
  const landed = drone.tell("land");
  drone.step(200);
  assert.equal(await drone.tell("stop"), "error landing");
  assert.equal(await drone.tell("land"), "error landing");
  drone.step(2000);
  drone.step(2000);
  assert.equal(await landed, "ok");
});

test("a move still arrives in a draught or over a plain floor", async () => {
  for (const fault of /** @type {const} */ (["draught", "blind"])) {
    for (const text of ["up 50", "forward 40", "left 40", "right 60", "cw 90"]) {
      const drone = await up();
      drone.fault(fault, true);
      assert.equal(await did(drone, text), "ok", `${fault}: ${text}`);
    }
  }
});

test("putting the battery right on the ground takes the battery's warning away", async () => {
  const drone = await up();
  drone.fault("flat", true);
  await held(drone, "0 0 0 0", 5000);
  assert.equal(drone.look().why, "battery");
  drone.fault("flat", false);
  assert.equal(drone.look().why, null);
});
