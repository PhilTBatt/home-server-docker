// @ts-check
import { gapTo, onTop, overhead, room, things } from "./drive-pretend-room.js";
import { clamp } from "./drive-shared.js";

/**
 * @typedef {import("./drive-pretend-room.js").Thing} Thing
 * @typedef {"down" | "rising" | "flying" | "landing" | "falling" | "knocked"} Phase
 * @typedef {"lost" | "flat" | "draught" | "blind"} Fault
 * @typedef {{ phase: Phase, x: number, y: number, z: number, turn: number, lean: { fore: number, side: number }, battery: number, above: number, speed: number, touched: string | null, bumps: number, why: "battery" | "quiet" | "asked" | null }} DroneLook
 * @typedef {{ kind: "up" | "go" | "turn" | "down", done: (reply: string) => void, forMs: number }} Job
 */

export const solids = Object.freeze([...things, ...overhead, ...onTop]);
export const droneRules = Object.freeze({ size: 90, tall: 46, hoverAt: 800, across: 1200, climb: 700, spin: 100, hopMost: 500, riseBy: 500, sinkBy: 400, quietMs: 500, landQuietMs: 3000, flightMs: 13 * 60_000, lowBattery: 10, flatBattery: 8, hardHit: 800, closeEnough: 15, pushedClose: 200, stepMs: 10, mostMs: 2000, slideMm: 2, ledgeMs: 1000, giveUpMs: 16_000, farLeast: 20, farMost: 500, turnMost: 360 });
/** @type {Readonly<{ x: number, y: number, z: number, turn: number }>} */
export const droneStart = Object.freeze({ x: 250, y: 0, z: 0, turn: 0 });
const rules = droneRules;
const chase = Object.freeze({ far: 950, up: 330, steps: 16, spare: 50, climbs: [0, 450, 900] });
const gravity = 9810;
const ways = Object.freeze(/** @type {Record<string, [number, number, number]>} */ ({ forward: [0, 1, 0], back: [0, -1, 0], right: [1, 0, 0], left: [-1, 0, 0], up: [0, 0, 1], down: [0, 0, -1] }));
const inAir = (/** @type {Phase} */ phase) => phase === "rising" || phase === "flying" || phase === "landing";

/** @param {number} turn @param {number} side @param {number} fore @returns {{ x: number, y: number }} */
export function wayOf(turn, side, fore) {
  const angle = (turn * Math.PI) / 180;
  return { x: side * Math.cos(angle) + fore * Math.sin(angle), y: -side * Math.sin(angle) + fore * Math.cos(angle) };
}

/** @param {number} x @param {number} y @param {number} z @returns {number} */
export function topUnder(x, y, z) {
  return solids.reduce((top, one) => (gapTo(one, x, y).gap < 0 && one.z + one.h <= z + 1 ? Math.max(top, one.z + one.h) : top), 0);
}

/** @param {number} x @param {number} y @param {number} z @param {number} spare @returns {boolean} */
function clear(x, y, z, spare) {
  if (x < room.left + spare || x > room.right - spare || y < room.back + spare || y > room.front - spare || z < spare || z > room.high - spare) return false;
  return solids.every((one) => z >= one.z + one.h + spare || z <= one.z - spare || gapTo(one, x, y).gap >= spare);
}

/** @param {{ x: number, y: number, z: number }} at @param {number} turn @returns {{ x: number, y: number, z: number }} */
export function behind(at, turn) {
  const { far, up, steps, spare } = chase;
  const back = wayOf(turn, 0, -1);
  const from = at.z + rules.tall / 2;
  let best = { x: at.x, y: at.y, z: from, far: -1 };
  for (const climb of chase.climbs) {
    let last = { x: at.x, y: at.y, z: from, far: 0 };
    for (let i = 1; i <= steps; i += 1) {
      const share = i / steps;
      const spot = { x: at.x + back.x * far * share, y: at.y + back.y * far * share, z: Math.min(room.high - spare, from + (up + climb) * share), far: share };
      if (share * far > rules.size + spare && !clear(spot.x, spot.y, spot.z, spare)) break;
      last = spot;
    }
    if (last.far > best.far + 0.15) best = last;
  }
  return { x: best.x, y: best.y, z: best.z };
}

/** @param {number} value @param {number} target @param {number} ms @param {number} slow */
const towards = (value, target, ms, slow) => value + (target - value) * (1 - Math.exp(-ms / slow));

export function createDrone() {
  const at = { ...droneStart };
  const speed = { x: 0, y: 0, z: 0, turn: 0 };
  const hold = { ...droneStart };
  const lean = { fore: 0, side: 0 };
  const sticks = { side: 0, fore: 0, up: 0, spin: 0 };
  /** @type {Record<Fault, boolean>} */
  const faults = { lost: false, flat: false, draught: false, blind: false };
  /** @type {Phase} */
  let phase = "down";
  /** @type {Job | null} */
  let job = null;
  /** @type {DroneLook["why"]} */
  let why = null;
  /** @type {string | null} */
  let touched = null;
  let charge = 100, ranMs = 0, heardAt = 0, sticksAt = 0, bumps = 0, touchedAt = -Infinity, fellFrom = 0, ledgeMs = 0;

  const battery = () => (faults.flat ? Math.min(charge, rules.flatBattery) : charge);

  /** @param {string} reply */
  function finish(reply) {
    const was = job;
    job = null;
    if (was === null) return;
    heardAt = ranMs;
    was.done(reply);
  }

  function stay() {
    Object.assign(hold, { x: at.x + speed.x * 0.25, y: at.y + speed.y * 0.25, z: at.z + speed.z * 0.15, turn: at.turn + speed.turn * 0.1 });
  }

  const noSticks = () => void Object.assign(sticks, { side: 0, fore: 0, up: 0, spin: 0 });

  /** @param {DroneLook["why"]} because */
  function land(because) {
    if (!inAir(phase) || phase === "landing") return;
    finish("error landing");
    noSticks();
    stay();
    phase = "landing";
    why = because;
  }

  /** @param {Job["kind"]} kind @returns {Promise<string>} */
  const begin = (kind) => new Promise((done) => void (job = { kind, done, forMs: 0 }));

  /** @param {string} name @param {number} far @returns {Promise<string> | string} */
  function move(name, far) {
    if (phase !== "flying") return "error not flying";
    if (job !== null) return "error busy";
    noSticks();
    stay();
    const way = ways[name];
    if (way === undefined) {
      hold.turn = at.turn + (name === "cw" ? far : -far);
      return begin("turn");
    }
    const across = wayOf(at.turn, way[0] * far * 10, way[1] * far * 10);
    Object.assign(hold, { x: at.x + across.x, y: at.y + across.y, z: at.z + way[2] * far * 10 });
    return begin("go");
  }

  /** @param {number[]} four @returns {string} */
  function steer(four) {
    const [side = 0, fore = 0, up = 0, spin = 0] = four.map((one) => clamp(one, -100, 100) / 100);
    const wanted = side !== 0 || fore !== 0 || up !== 0 || spin !== 0;
    if (phase !== "flying") return "ok";
    if (wanted) {
      finish("error the sticks took over");
      sticksAt = ranMs;
    } else if (sticks.side !== 0 || sticks.fore !== 0 || sticks.up !== 0 || sticks.spin !== 0) stay();
    if (wanted || job === null) Object.assign(sticks, { side, fore, up, spin });
    return "ok";
  }

  /** @param {string} text @returns {Promise<string>} */
  async function tell(text) {
    if (faults.lost) return "error no answer";
    const [name = "", ...rest] = text.trim().split(/\s+/);
    const numbers = rest.map(Number);
    const whole = numbers.every((one) => Number.isSafeInteger(one));
    heardAt = ranMs;
    if (name === "rc") return whole && numbers.length === 4 ? steer(numbers) : "error out of range";
    if (Object.hasOwn(ways, name) || name === "cw" || name === "ccw") {
      const [least, most] = Object.hasOwn(ways, name) ? [rules.farLeast, rules.farMost] : [1, rules.turnMost];
      const [far = NaN] = numbers;
      return whole && numbers.length === 1 && far >= least && far <= most ? move(name, far) : "error out of range";
    }
    if (rest.length > 0) return "error unknown command";
    if (name === "command") return "ok";
    if (name === "battery?") return String(Math.round(battery()));
    if (name === "height?") return String(Math.round((at.z - topUnder(at.x, at.y, at.z)) / 10));
    if (name === "takeoff") {
      if (phase === "knocked" || phase === "falling") return "error knocked down";
      if (phase !== "down") return "error already flying";
      if (battery() <= rules.lowBattery) return "error low battery";
      Object.assign(hold, at, { z: at.z + rules.hoverAt });
      phase = "rising";
      why = null;
      return begin("up");
    }
    if (name === "land") {
      if (!inAir(phase)) return "error not flying";
      if (phase === "landing") return "error landing";
      land("asked");
      return begin("down");
    }
    if (name === "stop") {
      if (!inAir(phase)) return "error not flying";
      if (phase === "landing") return "error landing";
      finish("error stopped");
      noSticks();
      stay();
      phase = "flying";
      return "ok";
    }
    return "error unknown command";
  }

  /** @param {string} id */
  function touch(id) {
    if (touched !== id || ranMs - touchedAt > 600) bumps += 1;
    touched = id;
    touchedAt = ranMs;
  }

  /** @param {number} awayX @param {number} awayY @param {string} id @param {number} soft */
  function hit(awayX, awayY, id, soft) {
    const into = -(speed.x * awayX + speed.y * awayY);
    if (into <= 0) return;
    touch(id);
    speed.x += awayX * into * 1.3;
    speed.y += awayY * into * 1.3;
    if (!inAir(phase)) return;
    if (into > rules.hardHit * (1 + soft)) {
      finish("error knocked down");
      noSticks();
      phase = "falling";
      fellFrom = at.z;
      return;
    }
    Object.assign(hold, { x: at.x, y: at.y });
    if (job?.kind === "go") finish("error bumped into something");
  }

  /** @param {number} wasZ @param {number} ms */
  function meet(wasZ, ms) {
    let onLedge = false;
    for (const one of solids) {
      const top = one.z + one.h;
      if (at.z >= top || at.z + rules.tall <= one.z) continue;
      const { gap, x: awayX, y: awayY } = gapTo(one, at.x, at.y);
      if (gap >= rules.size) continue;
      if (gap < 0 && wasZ >= top - 1) {
        rest(top);
        continue;
      }
      if (wasZ >= top - 1) {
        const by = Math.min(rules.slideMm, rules.size - gap);
        Object.assign(at, { x: at.x + awayX * by, y: at.y + awayY * by, z: top });
        Object.assign(hold, { x: hold.x + awayX * by, y: hold.y + awayY * by });
        speed.z = 0;
        onLedge = true;
        if (ledgeMs >= rules.ledgeMs) rest(top);
        continue;
      }
      if (gap < 0 && wasZ + rules.tall <= one.z + 1) {
        bumpHead(one.z - rules.tall, one.id);
        continue;
      }
      at.x += awayX * (rules.size - gap);
      at.y += awayY * (rules.size - gap);
      hit(awayX, awayY, one.id, one.soft);
    }
    const { size } = rules;
    for (const [edge, x, y] of /** @type {[number, number, number][]} */ ([[room.left + size - at.x, 1, 0], [at.x - room.right + size, -1, 0], [room.back + size - at.y, 0, 1], [at.y - room.front + size, 0, -1]])) {
      if (edge <= 0) continue;
      at.x += x * edge;
      at.y += y * edge;
      hit(x, y, "wall", 0);
    }
    if (at.z + rules.tall > room.high) bumpHead(room.high - rules.tall, "ceiling");
    if (at.z <= 0) rest(0);
    ledgeMs = Math.max(0, onLedge ? ledgeMs + ms : ledgeMs - ms / 2);
  }

  /** @param {number} z @param {string} id */
  function bumpHead(z, id) {
    at.z = z;
    if (speed.z > 0) speed.z = 0;
    if (!inAir(phase)) return;
    touch(id);
    hold.z = Math.min(hold.z, z - 20);
    if (phase === "rising") phase = "flying";
    if (job?.kind === "go" || job?.kind === "up") finish("error bumped into something");
  }

  /** @param {number} z */
  function rest(z) {
    at.z = z;
    if (speed.z < 0) speed.z = 0;
    if (phase === "landing") {
      phase = "down";
      finish("ok");
    } else if (phase === "falling") phase = fellFrom - z > 150 ? "knocked" : "down";
    else if (phase === "flying") {
      hold.z = Math.max(hold.z, z + 20);
      if (job?.kind === "go") finish("error bumped into something");
    }
    if (!inAir(phase)) Object.assign(speed, { x: 0, y: 0, z: 0, turn: 0 });
  }

  /** @param {number} ms */
  function fly(ms) {
    const moving = phase === "flying";
    const across = wayOf(at.turn, sticks.side * rules.across, sticks.fore * rules.across);
    const steered = moving && (sticks.side !== 0 || sticks.fore !== 0);
    const most = rules.hopMost;
    const want = { x: clamp((hold.x - at.x) * 1.8, -most, most), y: clamp((hold.y - at.y) * 1.8, -most, most) };
    if (steered) {
      Object.assign(want, across);
      Object.assign(hold, { x: at.x, y: at.y });
    }
    const t = ranMs / 1000;
    if (faults.blind) {
      hold.x += (Math.sin(t * 0.31) * 120 + Math.sin(t * 0.83 + 1) * 60) * (ms / 1000);
      hold.y += (Math.cos(t * 0.27) * 120 + Math.sin(t * 0.71) * 60) * (ms / 1000);
    }
    const before = { x: speed.x, y: speed.y };
    speed.x = towards(speed.x, want.x, ms, 260);
    speed.y = towards(speed.y, want.y, ms, 260);
    const climbing = moving && sticks.up !== 0;
    if (climbing) hold.z = at.z;
    const up = phase === "landing" ? -rules.sinkBy : climbing ? sticks.up * rules.climb : clamp((hold.z - at.z) * 2.6, -rules.riseBy, rules.riseBy);
    speed.z = towards(speed.z, up, ms, 180);
    const turning = moving && sticks.spin !== 0;
    if (turning) hold.turn = at.turn;
    speed.turn = towards(speed.turn, turning ? sticks.spin * rules.spin : clamp((hold.turn - at.turn) * 3, -rules.spin, rules.spin), ms, 120);
    const gust = faults.draught ? { x: Math.sin(t * 1.3) * 170 + Math.sin(t * 3.1 + 2) * 110, y: Math.cos(t * 1.1) * 150 + Math.sin(t * 2.7) * 120 } : { x: 0, y: 0 };
    at.x += ((speed.x + gust.x) * ms) / 1000;
    at.y += ((speed.y + gust.y) * ms) / 1000;
    at.z += (speed.z * ms) / 1000;
    at.turn += (speed.turn * ms) / 1000;
    const pull = wayOf(-at.turn, (speed.x - before.x) / ms, (speed.y - before.y) / ms);
    const drift = wayOf(-at.turn, speed.x + gust.x * 0.8, speed.y + gust.y * 0.8);
    lean.side = towards(lean.side, clamp(pull.x * 5 + drift.x * 0.007, -25, 25), ms, 70);
    lean.fore = towards(lean.fore, clamp(pull.y * 5 + drift.y * 0.007, -25, 25), ms, 70);
  }

  function reached() {
    if (phase === "rising" && hold.z - at.z < rules.closeEnough) {
      phase = "flying";
      if (job?.kind === "up") finish("ok");
    }
    if (job?.kind === "turn" && Math.abs(hold.turn - at.turn) < 1) finish("ok");
    const slow = Math.hypot(speed.x, speed.y, speed.z) < 60;
    const off = Math.hypot(hold.x - at.x, hold.y - at.y, hold.z - at.z);
    if (job?.kind === "go" && (faults.draught || faults.blind ? off < rules.pushedClose : slow && off < rules.closeEnough)) finish("ok");
    if (job?.kind === "go" && job.forMs > rules.giveUpMs) finish("error didn't get there");
  }

  /** @param {number} ms */
  function tick(ms) {
    ranMs += ms;
    if (job !== null) job.forMs += ms;
    const wasZ = at.z;
    if (phase === "falling") {
      speed.z -= (gravity * ms) / 1000;
      at.x += (speed.x * ms) / 1000;
      at.y += (speed.y * ms) / 1000;
      at.z += (speed.z * ms) / 1000;
      lean.side = towards(lean.side, 60, ms, 200);
      return meet(wasZ, ms);
    }
    if (!inAir(phase)) {
      const flat = phase === "knocked" ? 180 : 0;
      lean.side = towards(lean.side, flat, ms, 120);
      lean.fore = towards(lean.fore, 0, ms, 120);
      return;
    }
    charge = Math.max(0, charge - (100 * ms) / rules.flightMs);
    const steering = sticks.side !== 0 || sticks.fore !== 0 || sticks.up !== 0 || sticks.spin !== 0;
    if (steering && ranMs - sticksAt > rules.quietMs) {
      noSticks();
      stay();
    }
    if (ranMs - heardAt > rules.landQuietMs && job === null) land("quiet");
    if (battery() <= rules.lowBattery) land("battery");
    fly(ms);
    meet(wasZ, ms);
    reached();
  }

  return {
    tell,
    /** @param {number} ms */
    step(ms) {
      for (let left = clamp(ms, 0, rules.mostMs); left > 0; left -= rules.stepMs) tick(Math.min(left, rules.stepMs));
    },
    /** @param {Fault} fault @param {boolean} on */
    fault(fault, on) {
      faults[fault] = on;
      if (fault === "flat" && !on && !inAir(phase) && why === "battery") why = null;
    },
    again() {
      finish("error put back");
      noSticks();
      Object.assign(at, droneStart);
      Object.assign(hold, droneStart);
      Object.assign(speed, { x: 0, y: 0, z: 0, turn: 0 });
      Object.assign(lean, { fore: 0, side: 0 });
      phase = "down";
      why = touched = null;
      charge = 100;
      bumps = 0;
    },
    /** @returns {DroneLook} */
    look() {
      return { phase, ...at, lean: { ...lean }, battery: battery(), above: phase === "down" || phase === "knocked" ? 0 : at.z - topUnder(at.x, at.y, at.z), speed: Math.hypot(speed.x, speed.y), touched: ranMs - touchedAt < 2500 ? touched : null, bumps, why };
    },
  };
}
