import type { Block, Scene, Sim } from "../robots/goals.js";
import { gramsOf, omniJoints, outOf, type Part, type Robot } from "../robots/model.js";
import { gravity, grip, motors, sensorReach, type MotorId } from "../robots/parts.js";

export type Turner = { x: number; z: number; arm: number; speed: number; want: number; soft: number; mass: number; inertia: number; body: number };
export type Motor = { torque: number; speed: number; radius: number };
export type Heft = { mass: number; x: number; z: number; inertia: number };

export const passes = 12;
export const rollStepsASecond = 60;
export const hearSeconds = 1 / 15;
export const hearAngles: readonly number[] = [-15, -11.25, -7.5, -3.75, 0, 3.75, 7.5, 11.25, 15].map((one) => (one * Math.PI) / 180);
export const levelMm = 1;
export const touchMm = 2;
export const pushedOut = 0.8;
export const pushPasses = 4;
export const wedgedMm = 2;
export const spinShare = 0.9;

export function commandAt(commands: readonly number[], at: number): number {
  const raw = commands[at] ?? 0;
  return raw > 1 ? 1 : raw < -1 ? -1 : Number.isFinite(raw) ? raw : 0;
}

export function softOf(motor: Motor, dt: number): number {
  return (motor.speed * motor.radius * motor.radius) / (motor.torque * dt);
}

let shares = new Float64Array(16);
let gives = new Float64Array(4);

export function pushesOf(wheels: readonly Turner[], most: number, out: number[]): void {
  out.length = 0;
  const count = wheels.length;
  if (gives.length < count) {
    shares = new Float64Array(count * count);
    gives = new Float64Array(count);
  }
  for (let at = 0; at < count; at += 1) {
    const here = wheels[at] as Turner;
    out.push(0);
    gives[at] = 1 / here.mass + (here.arm * here.arm) / here.inertia + here.soft;
    for (let other = 0; other < count; other += 1) {
      const one = wheels[other] as Turner;
      shares[at * count + other] = (one.x * here.x + one.z * here.z) / here.mass + (one.arm * here.arm) / here.inertia;
    }
  }
  for (let pass = 0; pass < passes; pass += 1) {
    for (let at = 0; at < count; at += 1) {
      const here = wheels[at] as Turner;
      let speed = here.speed;
      for (let other = 0; other < count; other += 1) if ((wheels[other] as Turner).body === here.body) speed += (out[other] as number) * (shares[at * count + other] as number);
      const push = out[at] as number;
      const next = push + (here.want - speed - here.soft * push) / (gives[at] as number);
      out[at] = next > most ? most : next < -most ? -most : next;
    }
  }
}

export function heftOf(robot: Robot, isIn: (id: string) => boolean, load: number): Heft {
  let mass = 0;
  let mx = 0;
  let mz = 0;
  let spread = 0;
  const count = (grams: number, x: number, z: number, wide: number, deep: number): void => {
    const kg = grams / 1000;
    mass += kg;
    mx += (kg * x) / 1000;
    mz += (kg * z) / 1000;
    spread += (kg * (x * x + z * z + (wide * wide + deep * deep) / 12)) / 1e6;
  };
  for (const part of robot.parts) if (isIn(part.id)) count(gramsOf(part), part.at[0], part.at[2], part.size[0], part.size[2]);
  for (const joint of robot.joints) if (joint.motor !== null && isIn(joint.a)) count(motors[joint.motor].grams, joint.at[0], joint.at[2], 0, 0);
  const root = robot.parts[0] as Part;
  if (load > 0 && isIn(root.id)) count(load, root.at[0], root.at[2], 0, 0);
  return { mass, x: mx / mass, z: mz / mass, inertia: spread - (mx * mx + mz * mz) / mass };
}

export function rollsOnly(robot: Robot): boolean {
  const omnis = omniJoints(robot);
  if (omnis.length < 3 || robot.joints.some((joint) => joint.kind !== "fixed" && !omnis.includes(joint))) return false;
  const under = (part: Part): number => part.at[1] - part.size[1] / 2;
  const wheels = robot.parts.filter((part) => part.kind === "omni");
  const lows = wheels.map(under);
  const low = Math.min(...lows);
  if (Math.max(...lows) > low + levelMm || robot.parts.some((part) => part.kind !== "omni" && under(part) <= low + levelMm)) return false;
  const heft = heftOf(robot, () => true, 0);
  const round = hullOf(wheels.map((part) => [part.at[0], part.at[2]]));
  return round.length > 2 && round.every(([x, z], at) => {
    const [nx, nz] = round[(at + 1) % round.length] as [number, number];
    return (nx - x) * (heft.z * 1000 - z) - (nz - z) * (heft.x * 1000 - x) > 0;
  });
}

export function hullOf(points: readonly (readonly [number, number])[]): [number, number][] {
  const list = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (from: readonly (readonly [number, number])[]): [number, number][] => {
    const out: [number, number][] = [];
    for (const [x, z] of from) {
      for (;;) {
        const b = out[out.length - 1];
        const a = out[out.length - 2];
        if (a === undefined || b === undefined || (b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0) break;
        out.pop();
      }
      out.push([x, z]);
    }
    out.pop();
    return out;
  };
  return [...half(list), ...half([...list].reverse())];
}

export function footprintOf(part: Part, angle: number): [number, number][] {
  const [x, z] = [part.size[0] / 2, part.size[2] / 2];
  return [[-x, -z], [x, -z], [x, z], [-x, z]].map(([a, b]) => [part.at[0] + (a as number) * Math.cos(angle) + (b as number) * Math.sin(angle), part.at[2] - (a as number) * Math.sin(angle) + (b as number) * Math.cos(angle)]);
}

type Hit = { deep: number; nx: number; nz: number; x: number; z: number };

export function hitOf(shape: readonly (readonly [number, number])[], block: Block): Hit | null {
  const wide = block.size[0] / 2;
  const deep = block.size[2] / 2;
  const bx = block.at[0];
  const bz = block.at[2];
  let best: Hit | null = null;
  const look = (nx: number, nz: number, own: boolean): boolean => {
    let low = Infinity;
    let high = -Infinity;
    for (let at = 0; at < shape.length; at += 1) {
      const point = shape[at] as readonly [number, number];
      const far = (point[0] - bx) * nx + (point[1] - bz) * nz;
      if (far < low) low = far;
      if (far > high) high = far;
    }
    const half = wide * Math.abs(nx) + deep * Math.abs(nz);
    if (low >= half || high <= -half) return false;
    const near = half - low;
    const back = high + half;
    const sign = near <= back ? 1 : -1;
    const much = Math.min(near, back);
    if (best !== null && much >= best.deep) return true;
    best = { deep: much, nx: nx * sign, nz: nz * sign, x: own ? 1 : 0, z: 0 };
    return true;
  };
  if (!look(1, 0, false) || !look(0, 1, false)) return null;
  for (let at = 0; at < shape.length; at += 1) {
    const from = shape[at] as readonly [number, number];
    const to = shape[at + 1 === shape.length ? 0 : at + 1] as readonly [number, number];
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    if (!look((to[1] - from[1]) / long, (from[0] - to[0]) / long, true)) return null;
  }
  const hit = best as Hit | null;
  if (hit === null) return null;
  const points: readonly (readonly [number, number])[] = hit.x === 1 ? [[block.at[0] - wide, block.at[2] - deep], [block.at[0] + wide, block.at[2] - deep], [block.at[0] + wide, block.at[2] + deep], [block.at[0] - wide, block.at[2] + deep]] : shape;
  const way = hit.x === 1 ? 1 : -1;
  let most = -Infinity;
  for (let at = 0; at < points.length; at += 1) {
    const point = points[at] as readonly [number, number];
    most = Math.max(most, way * (point[0] * hit.nx + point[1] * hit.nz));
  }
  let count = 0;
  let sx = 0;
  let sz = 0;
  for (let at = 0; at < points.length; at += 1) {
    const point = points[at] as readonly [number, number];
    if (way * (point[0] * hit.nx + point[1] * hit.nz) < most - 0.5) continue;
    count += 1;
    sx += point[0];
    sz += point[1];
  }
  return { deep: hit.deep, nx: hit.nx, nz: hit.nz, x: sx / count, z: sz / count };
}

export function farTo(block: Block, x: number, y: number, z: number, dx: number, dz: number): number {
  if (Math.abs(y - block.at[1]) > block.size[1] / 2) return Infinity;
  let enter = 0;
  let leave = Infinity;
  for (let k = 0; k < 3; k += 2) {
    const from = k === 0 ? x : z;
    const way = k === 0 ? dx : dz;
    const middle = block.at[k] as number;
    const half = (block.size[k] as number) / 2;
    if (Math.abs(way) < 1e-9) {
      if (Math.abs(from - middle) > half) return Infinity;
      continue;
    }
    const a = (middle - half - from) / way;
    const b = (middle + half - from) / way;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter > leave ? Infinity : enter;
}

export function createRolling(robot: Robot, scene: Scene): Sim {
  const dt = 1 / rollStepsASecond;
  const low = Math.min(...robot.parts.map((part) => part.at[1] - part.size[1] / 2));
  const lift = 1 - low;
  const top = Math.max(...robot.parts.map((part) => part.at[1] + part.size[1] / 2)) + lift;
  const blocks = scene.blocks.filter((block) => block.at[1] - block.size[1] / 2 < top);
  const { mass, x: cx, z: cz, inertia } = heftOf(robot, () => true, scene.load);
  const shapes = robot.parts.map((part) => footprintOf(part, part.axis === "l" ? Math.PI / 3 : part.axis === "r" ? -Math.PI / 3 : 0));
  const shape = hullOf(shapes.flat());
  const reach = Math.max(...shape.map(([x, z]) => Math.hypot(x - cx * 1000, z - cz * 1000)));
  const wheels = omniJoints(robot).map((joint) => {
    const part = robot.parts.find((one) => one.id === joint.b) as Part;
    const [ox, , oz] = outOf(robot, joint);
    const sheet = motors[joint.motor as MotorId];
    const motor: Motor = { torque: sheet.torque * spinShare, speed: sheet.speed, radius: part.size[1] / 2000 };
    const turner: Turner = { x: 0, z: 0, arm: (part.at[2] / 1000 - cz) * -oz - (part.at[0] / 1000 - cx) * ox, speed: 0, want: 0, soft: softOf(motor, dt), mass, inertia, body: 0 };
    return { part, motor, turner, out: [ox, oz] as const, turn: 0 };
  });
  const turners = wheels.map((one) => one.turner);
  const most = (grip.omni * mass * gravity * dt) / wheels.length;
  const sensors = robot.parts.filter((part) => part.kind === "tilt" || part.kind === "distance" || part.kind === "touch");
  const heard = new Map<string, number>();
  const hearEvery = Math.round(hearSeconds * rollStepsASecond);
  const push: number[] = [];
  let [x, z, angle] = [cx, cz, 0];
  let [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  let [vx, vz, w] = [0, 0, 0];
  let steps = 0;
  let heardAt = -Infinity;
  let energy = 0;
  let stalled = 0;
  let against = false;
  const placed = (px: number, pz: number): [number, number] => {
    const a = px - cx * 1000;
    const b = pz - cz * 1000;
    return [x * 1000 + a * cos + b * sin, z * 1000 - a * sin + b * cos];
  };
  const outline = shape.map((): [number, number] => [0, 0]);
  const here = (): readonly (readonly [number, number])[] => {
    for (let at = 0; at < shape.length; at += 1) {
      const point = shape[at] as [number, number];
      const into = outline[at] as [number, number];
      const a = point[0] - cx * 1000;
      const b = point[1] - cz * 1000;
      into[0] = x * 1000 + a * cos + b * sin;
      into[1] = z * 1000 - a * sin + b * cos;
    }
    return outline;
  };
  const nearby = (block: Block): boolean => {
    const dx = Math.max(0, Math.abs(x * 1000 - block.at[0]) - block.size[0] / 2);
    const dz = Math.max(0, Math.abs(z * 1000 - block.at[2]) - block.size[2] / 2);
    return dx * dx + dz * dz < reach * reach;
  };
  const listen = (): void => {
    heardAt = steps;
    for (const sensor of sensors) {
      if (sensor.kind !== "distance") continue;
      const [px, pz] = placed(sensor.at[0], sensor.at[2]);
      let far = sensorReach;
      for (const one of hearAngles) {
        const [dx, dz] = [Math.cos(angle - one), -Math.sin(angle - one)];
        for (const block of blocks) far = Math.min(far, farTo(block, px, sensor.at[1] + lift, pz, dx, dz));
      }
      heard.set(sensor.id, far / sensorReach);
    }
  };
  const overlap = (): number => blocks.reduce((most, block) => Math.max(most, nearby(block) ? (hitOf(here(), block)?.deep ?? 0) : 0), 0);
  const collide = (): boolean => {
    let any = false;
    for (const block of blocks) {
      if (!nearby(block)) continue;
      const hit = hitOf(here(), block);
      if (hit === null) continue;
      any = true;
      const [rx, rz] = [hit.x / 1000 - x, hit.z / 1000 - z];
      const arm = rz * hit.nx - rx * hit.nz;
      const into = vx * hit.nx + vz * hit.nz + w * arm;
      if (into < 0) {
        const j = -into / (1 / mass + (arm * arm) / inertia);
        const [tx, tz] = [-hit.nz, hit.nx];
        const side = rz * tx - rx * tz;
        vx += (j * hit.nx) / mass;
        vz += (j * hit.nz) / mass;
        w += (j * arm) / inertia;
        const drag = Math.max(-grip.plastic * j, Math.min(grip.plastic * j, -(vx * tx + vz * tz + w * side) / (1 / mass + (side * side) / inertia)));
        vx += (drag * tx) / mass;
        vz += (drag * tz) / mass;
        w += (drag * side) / inertia;
      }
      x += (hit.nx * hit.deep * pushedOut) / 1000;
      z += (hit.nz * hit.deep * pushedOut) / 1000;
    }
    return any;
  };
  return {
    dt,
    motors: wheels.length,
    step(commands) {
      wheels.forEach((wheel, at) => {
        const [ox, oz] = wheel.out;
        const turner = wheel.turner;
        turner.x = -oz * cos + ox * sin;
        turner.z = oz * sin + ox * cos;
        turner.speed = vx * turner.x + vz * turner.z + w * turner.arm;
        turner.want = commandAt(commands, at) * wheel.motor.speed * wheel.motor.radius;
      });
      pushesOf(turners, most, push);
      let busy = 0;
      wheels.forEach((wheel, at) => {
        const { turner, motor } = wheel;
        const given = push[at] as number;
        vx += (given * turner.x) / mass;
        vz += (given * turner.z) / mass;
        w += (given * turner.arm) / inertia;
        const rim = turner.want - turner.soft * given;
        wheel.turn += (rim / motor.radius) * dt;
        energy += Math.abs(given * rim);
        if (Math.abs((given / dt) * motor.radius) > motor.torque * 0.95) busy += 1;
      });
      stalled += busy / wheels.length;
      const before = [x, z, angle, cos, sin] as const;
      x += vx * dt;
      z += vz * dt;
      angle += w * dt;
      cos = Math.cos(angle);
      sin = Math.sin(angle);
      against = collide();
      for (let pass = 1; against && pass < pushPasses && overlap() > wedgedMm; pass += 1) collide();
      if (against && overlap() > wedgedMm) {
        [x, z, angle, cos, sin] = before;
        [vx, vz, w] = [0, 0, 0];
      }
      steps += 1;
    },
    senses(out) {
      out.length = 0;
      if (steps - heardAt >= hearEvery) listen();
      for (const sensor of sensors) {
        if (sensor.kind === "tilt") out.push(0, 0);
        else if (sensor.kind === "distance") out.push(heard.get(sensor.id) ?? 1);
        else {
          const wide: Part = { ...sensor, size: [sensor.size[0] + touchMm * 2, sensor.size[1], sensor.size[2] + touchMm * 2] };
          out.push(against && blocks.some((block) => hitOf(footprintOf(wide, 0).map(([px, pz]) => placed(px, pz)), block) !== null) ? 1 : 0);
        }
      }
    },
    state() {
      const root = robot.parts[0] as Part;
      const [px, pz] = placed(root.at[0], root.at[2]);
      return { x: px / 1000, y: (root.at[1] + lift) / 1000, z: pz / 1000, up: 1, pitch: 0, roll: 0, energy, stalled };
    },
    pose(out) {
      const [qy, qw] = [Math.sin(angle / 2), Math.cos(angle / 2)];
      for (const part of robot.parts) {
        const [px, pz] = placed(part.at[0], part.at[2]);
        const wheel = wheels.find((one) => one.part === part);
        const half = (wheel?.turn ?? 0) / 2;
        const [sx, sz, sw] = [Math.sin(half) * (wheel?.out[0] ?? 0), Math.sin(half) * (wheel?.out[1] ?? 0), Math.cos(half)];
        out.push(Math.round(px * 10), Math.round((part.at[1] + lift) * 10), Math.round(pz * 10), Math.round((qw * sx + qy * sz) * 10000), Math.round(qy * sw * 10000), Math.round((qw * sz - qy * sx) * 10000), Math.round(qw * sw * 10000));
      }
    },
    bumping: () => against,
    free: () => undefined,
  };
}
