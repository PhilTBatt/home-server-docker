import RAPIER from "@dimforge/rapier3d-compat";
import { uprightAbove, type Scene, type Sim, type SimState } from "../robots/goals.js";
import { axleOf, gramsOf, groupsOf, index, isRound, omniJoints, outOf, yawOf, type Axis, type Joint, type Part, type Robot } from "../robots/model.js";
import { gravity, grip, motors, sensorReach, type MotorId } from "../robots/parts.js";
import { commandAt, createRolling, hearAngles, hearSeconds, heftOf, levelMm, pushesOf, rollsOnly, softOf, spinShare, type Heft, type Motor, type Turner } from "./rolling.js";

export const stepsASecond = 120;
export const tuning = { substeps: 1, passes: 50, stiffness: 1e6, damping: 1e3 };
export const lengthUnit = 0.1;
export const servoShare = 0.7;
export const stallBand = (3 * Math.PI) / 180;
export const idleShare = 0.15;
export const robotGroup = 0x00010006;
export const groundGroup = 0x00020005;
export const looseGroup = 0x00040007;
export const sensorSees = 0x00010006;
export const version = "0.21.0";
export const omniLift = 0.004;
export const nearMm = 10;

type Quat = { x: number; y: number; z: number; w: number };
type V = { x: number; y: number; z: number };
type Driven = { joint: RAPIER.RevoluteImpulseJoint; a: RAPIER.RigidBody; b: RAPIER.RigidBody; axis: V; servo: boolean; torque: number; speed: number; min: number; max: number; target: number; way: number };
type Omni = { at: number; body: RAPIER.RigidBody; local: V; out: V; motor: Motor; heft: Heft; turn: number };
type Sensor = { kind: "tilt" | "distance" | "touch"; body: RAPIER.RigidBody; collider: RAPIER.Collider; local: V };

let loaded: Promise<void> | null = null;

export function ready(): Promise<void> {
  loaded ??= RAPIER.init().catch((error: unknown) => {
    loaded = null;
    throw error;
  });
  return loaded;
}

const mm = (value: number): number => value / 1000;
const unit = (axis: Axis): V => vec(axleOf(axis));
const vec = ([x, y, z]: readonly [number, number, number]): V => ({ x, y, z });

function turned(q: Quat, v: V): V {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return { x: v.x + q.w * tx + (q.y * tz - q.z * ty), y: v.y + q.w * ty + (q.z * tx - q.x * tz), z: v.z + q.w * tz + (q.x * ty - q.y * tx) };
}

function twist(a: Quat, b: Quat, axis: V): number {
  const x = a.w * b.x - a.x * b.w - a.y * b.z + a.z * b.y;
  const y = a.w * b.y + a.x * b.z - a.y * b.w - a.z * b.x;
  const z = a.w * b.z - a.x * b.y + a.y * b.x - a.z * b.w;
  const w = a.w * b.w + a.x * b.x + a.y * b.y + a.z * b.z;
  const along = x * axis.x + y * axis.y + z * axis.z;
  return 2 * Math.atan2(along, w);
}

function times(a: Quat, b: Quat): Quat {
  return { x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z };
}

function wheelTurn(axis: Axis): Quat {
  const half = Math.SQRT1_2;
  const yaw = yawOf(axis);
  if (yaw !== 0) return times({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, wheelTurn("x"));
  return axis === "y" ? { x: 0, y: 0, z: 0, w: 1 } : axis === "x" ? { x: 0, y: 0, z: half, w: half } : { x: half, y: 0, z: 0, w: half };
}

function shapeOf(part: Part): RAPIER.ColliderDesc {
  if (isRound(part.kind)) {
    const across = part.size[index(part.axis)];
    const wide = part.size[(index(part.axis) + 1) % 3] as number;
    return RAPIER.ColliderDesc.cylinder(mm(across) / 2, mm(wide) / 2).setRotation(wheelTurn(part.axis));
  }
  if (part.kind === "ball") return RAPIER.ColliderDesc.ball(mm(part.size[0]) / 2);
  return RAPIER.ColliderDesc.cuboid(mm(part.size[0]) / 2, mm(part.size[1]) / 2, mm(part.size[2]) / 2);
}

function gripOf(part: Part): number {
  return part.kind === "foot" ? grip.foot : part.kind === "wheel" ? grip.wheel : part.kind === "omni" ? 0 : grip.plastic;
}

export function lowest(robot: Robot): number {
  let low = Infinity;
  for (const part of robot.parts) low = Math.min(low, part.at[1] - part.size[1] / 2);
  return low;
}

export function createSim(robot: Robot, scene: Scene): Sim {
  if (scene.room !== null && rollsOnly(robot)) return createRolling(robot, scene);
  const omnis = omniJoints(robot);
  const welded: Robot = omnis.length === 0 ? robot : { ...robot, joints: robot.joints.map((joint) => (omnis.includes(joint) ? { ...joint, kind: "fixed" } : joint)) };
  const world = new RAPIER.World({ x: 0, y: -gravity, z: 0 });
  const dt = 1 / stepsASecond;
  world.timestep = dt;
  world.lengthUnit = lengthUnit;
  world.numSolverIterations = tuning.substeps;
  world.numInternalPgsIterations = tuning.passes;
  const grounds: RAPIER.Collider[] = [];
  if (scene.floor === null) grounds.push(world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0).setFriction(1).setCollisionGroups(groundGroup)));
  for (const block of [...(scene.floor ?? []), ...scene.blocks]) {
    grounds.push(world.createCollider(RAPIER.ColliderDesc.cuboid(mm(block.size[0]) / 2, mm(block.size[1]) / 2, mm(block.size[2]) / 2).setTranslation(mm(block.at[0]), mm(block.at[1]), mm(block.at[2])).setFriction(1).setCollisionGroups(groundGroup)));
  }
  const lift = 1 - lowest(robot);
  const byId = new Map<string, Part>();
  for (const part of robot.parts) byId.set(part.id, part);
  const bodyOf = new Map<string, RAPIER.RigidBody>();
  const originOf = new Map<string, Part>();
  const colliderOf = new Map<string, RAPIER.Collider>();
  for (const group of groupsOf(welded)) {
    const first = byId.get(group[0] as string) as Part;
    const loose = first.kind === "ball" || first.kind === "weight";
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(mm(first.at[0]), mm(first.at[1] + lift), mm(first.at[2])).setCanSleep(false));
    for (const id of group) {
      const part = byId.get(id) as Part;
      const desc = shapeOf(part).setTranslation(mm(part.at[0] - first.at[0]), mm(part.at[1] - first.at[1]), mm(part.at[2] - first.at[2])).setMass(gramsOf(part) / 1000).setFriction(gripOf(part)).setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(loose ? looseGroup : robotGroup);
      colliderOf.set(id, world.createCollider(desc, body));
      bodyOf.set(id, body);
      originOf.set(id, first);
    }
  }
  const root = robot.parts[0] as Part;
  const rootBody = bodyOf.get(root.id) as RAPIER.RigidBody;
  const rootMass = (): number => rootBody.mass();
  if (scene.load > 0) world.createCollider(RAPIER.ColliderDesc.ball(0.004).setTranslation(0, mm(root.size[1]) / 2 + 0.01, 0).setMass(scene.load / 1000).setCollisionGroups(0), rootBody);
  const driven: Driven[] = [];
  const rollers: Omni[] = [];
  const order: (Driven | Omni)[] = [];
  for (const joint of robot.joints as Joint[]) {
    const a = bodyOf.get(joint.a) as RAPIER.RigidBody;
    const b = bodyOf.get(joint.b) as RAPIER.RigidBody;
    const fromA = originOf.get(joint.a) as Part;
    const fromB = originOf.get(joint.b) as Part;
    const at1 = { x: mm(joint.at[0] - fromA.at[0]), y: mm(joint.at[1] - fromA.at[1]), z: mm(joint.at[2] - fromA.at[2]) };
    if (joint.motor !== null) world.createCollider(RAPIER.ColliderDesc.ball(0.004).setTranslation(at1.x, at1.y, at1.z).setMass(motors[joint.motor].grams / 1000).setCollisionGroups(0), a);
    if (joint.kind === "fixed" || joint.kind === "rest") continue;
    if (omnis.includes(joint)) {
      const wheel = byId.get(joint.b) as Part;
      const motor = motors[joint.motor as MotorId];
      const roller: Omni = { at: robot.parts.indexOf(wheel), body: b, local: { x: mm(wheel.at[0] - fromB.at[0]), y: mm(wheel.at[1] - fromB.at[1]), z: mm(wheel.at[2] - fromB.at[2]) }, out: vec(outOf(robot, joint)), motor: { torque: motor.torque * spinShare, speed: motor.speed, radius: mm(wheel.size[1]) / 2 }, heft: { mass: 1, x: 0, z: 0, inertia: 1 }, turn: 0 };
      rollers.push(roller);
      order.push(roller);
      continue;
    }
    const at2 = { x: mm(joint.at[0] - fromB.at[0]), y: mm(joint.at[1] - fromB.at[1]), z: mm(joint.at[2] - fromB.at[2]) };
    const axis = unit(joint.axis);
    const made = world.createImpulseJoint(RAPIER.JointData.revolute(at1, at2, axis), a, b, true) as RAPIER.RevoluteImpulseJoint;
    made.setContactsEnabled(false);
    const min = (joint.min * Math.PI) / 180;
    const max = (joint.max * Math.PI) / 180;
    if (joint.kind !== "spin") made.setLimits(min, max);
    if (joint.motor === null) continue;
    const motor = motors[joint.motor];
    made.configureMotorModel(RAPIER.MotorModel.ForceBased);
    const most = motor.torque * (joint.kind === "servo" ? servoShare : spinShare);
    made.setMotorMaxForce(most);
    const one: Driven = { joint: made, a, b, axis, servo: joint.kind === "servo", torque: most, speed: motor.speed, min, max, target: Math.max(min, Math.min(max, 0)), way: joint.kind === "spin" && joint.axis === "z" ? -1 : 1 };
    driven.push(one);
    order.push(one);
  }
  for (const roller of rollers) roller.heft = heftOf(robot, (id) => bodyOf.get(id) === roller.body, roller.body === rootBody ? scene.load : 0);
  const sensors: Sensor[] = [];
  for (const part of robot.parts) {
    if (part.kind !== "tilt" && part.kind !== "distance" && part.kind !== "touch") continue;
    const first = originOf.get(part.id) as Part;
    sensors.push({ kind: part.kind, body: bodyOf.get(part.id) as RAPIER.RigidBody, collider: colliderOf.get(part.id) as RAPIER.Collider, local: { x: mm(part.at[0] - first.at[0]), y: mm(part.at[1] - first.at[1]), z: mm(part.at[2] - first.at[2]) } });
  }
  const reach = Math.max(...robot.parts.map((part) => Math.hypot(part.at[0] - root.at[0], part.at[1] - root.at[1], part.at[2] - root.at[2]) + Math.hypot(...part.size) / 2)) + nearMm;
  const things = scene.room === null ? [] : scene.blocks.map((block, at) => ({ block, collider: grounds[grounds.length - scene.blocks.length + at] as RAPIER.Collider }));
  const solid = robot.parts.map((part) => colliderOf.get(part.id) as RAPIER.Collider);
  const hearEvery = Math.round(hearSeconds / dt);
  const heard: number[] = [];
  let heardAt = -Infinity;
  const spin: Quat = { x: 0, y: 0, z: 0, w: 1 };
  const standable = [...(scene.floor ?? []), ...scene.blocks];
  const under = (x: number, y: number, z: number): number => {
    let top = scene.floor === null ? 0 : -Infinity;
    for (const block of standable) {
      const high = mm(block.at[1] + block.size[1] / 2);
      if (high <= y && Math.abs(x - mm(block.at[0])) <= mm(block.size[0]) / 2 && Math.abs(z - mm(block.at[2])) <= mm(block.size[2]) / 2) top = Math.max(top, high);
    }
    return top;
  };
  const low = lowest(robot);
  const others = robot.parts.filter((part) => part.kind !== "omni" && part.at[1] - part.size[1] / 2 <= low + levelMm).length;
  const held = grip.omni * heftOf(robot, () => true, scene.load).mass * gravity * dt;
  let energy = 0;
  let stalled = 0;
  const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
  const push: number[] = [];
  const roll = (commands: readonly number[]): number => {
    if (rollers.length === 0) return 0;
    const on = rollers.map((one) => {
      const q = one.body.rotation();
      const p = one.body.translation();
      const off = turned(q, one.local);
      const centre = { x: p.x + off.x, y: p.y + off.y, z: p.z + off.z };
      const out = turned(q, one.out);
      const long = Math.hypot(out.x, out.z);
      const down = long > uprightAbove && turned(q, up).y > uprightAbove && centre.y - one.motor.radius * long <= under(centre.x, centre.y, centre.z) + omniLift;
      const [x, z] = [-out.z / (long || 1), out.x / (long || 1)];
      const middle = one.body.worldCom();
      const arm = (centre.z - middle.z) * x - (centre.x - middle.x) * z;
      const v = one.body.linvel();
      const turner: Turner = { x, z, arm, speed: v.x * x + v.z * z + one.body.angvel().y * arm, want: commandAt(commands, order.indexOf(one)) * one.motor.speed * one.motor.radius, soft: softOf(one.motor, dt), mass: one.heft.mass, inertia: one.heft.inertia, body: one.body.handle };
      return { one, down, turner, centre };
    });
    const down = on.filter((one) => one.down);
    pushesOf(down.map((one) => one.turner), held / Math.max(1, down.length + others), push);
    let busy = 0;
    for (const here of on) {
      const { one, turner, centre } = here;
      const given = here.down ? (push[down.indexOf(here)] as number) : 0;
      if (given !== 0) one.body.applyImpulseAtPoint({ x: turner.x * given, y: 0, z: turner.z * given }, { x: centre.x, y: centre.y - one.motor.radius, z: centre.z }, true);
      const rim = turner.want - turner.soft * given;
      one.turn += (rim / one.motor.radius) * dt;
      energy += Math.abs(given * rim);
      if (Math.abs((given / dt) * one.motor.radius) > one.motor.torque * 0.95) busy += 1;
    }
    return busy;
  };
  const listen = (): void => {
    heardAt = steps;
    sensors.forEach((sensor, at) => {
      if (sensor.kind !== "distance") return;
      const q = sensor.body.rotation();
      const p = sensor.body.translation();
      const off = turned(q, sensor.local);
      ray.origin = { x: p.x + off.x, y: p.y + off.y, z: p.z + off.z };
      let near = 1;
      for (const angle of hearAngles) {
        ray.dir = turned(q, { x: Math.cos(angle), y: 0, z: Math.sin(angle) });
        const hit = world.castRay(ray, mm(sensorReach), true, undefined, sensorSees);
        if (hit !== null) near = Math.min(near, hit.timeOfImpact / mm(sensorReach));
      }
      heard[at] = near;
    });
  };
  let steps = 0;
  let nextPush = 0;
  const forward: V = { x: 1, y: 0, z: 0 };
  const right: V = { x: 0, y: 0, z: 1 };
  const up: V = { x: 0, y: 1, z: 0 };
  const leaning = (body: RAPIER.RigidBody): { up: number; pitch: number; roll: number } => {
    const q = body.rotation();
    return { up: turned(q, up).y, pitch: Math.asin(Math.max(-1, Math.min(1, turned(q, forward).y))), roll: Math.asin(Math.max(-1, Math.min(1, turned(q, right).y))) };
  };
  return {
    dt,
    motors: order.length,
    step(commands) {
      const t = steps * dt;
      while (nextPush < scene.pushes.length && (scene.pushes[nextPush] as Scene["pushes"][number]).t <= t) {
        const push = scene.pushes[nextPush] as Scene["pushes"][number];
        const mass = rootMass();
        rootBody.applyImpulse({ x: push.x * mass, y: 0, z: push.z * mass }, true);
        nextPush += 1;
      }
      let busy = roll(commands);
      for (let at = 0; at < driven.length; at += 1) {
        const motor = driven[at] as Driven;
        const command = commandAt(commands, order.indexOf(motor));
        const axis = turned(motor.a.rotation(), motor.axis);
        const va = motor.a.angvel();
        const vb = motor.b.angvel();
        const rate = (vb.x - va.x) * axis.x + (vb.y - va.y) * axis.y + (vb.z - va.z) * axis.z;
        let torque: number;
        if (motor.servo) {
          const want = (motor.min + motor.max) / 2 + (command * (motor.max - motor.min)) / 2;
          const most = motor.speed * dt;
          const gap = want - motor.target;
          motor.target += gap > most ? most : gap < -most ? -most : gap;
          motor.joint.configureMotorPosition(motor.target, tuning.stiffness, tuning.damping);
          const off = Math.abs(motor.target - twist(motor.a.rotation(), motor.b.rotation(), motor.axis));
          torque = motor.torque * Math.min(1, idleShare + off / stallBand);
          if (off > stallBand) busy += 1;
        } else {
          const spin = command * motor.speed * motor.way;
          motor.joint.configureMotorVelocity(spin, motor.torque / motor.speed);
          torque = Math.max(-motor.torque, Math.min(motor.torque, (motor.torque / motor.speed) * (spin - rate)));
        }
        if (!motor.servo && Math.abs(torque) > motor.torque * 0.95) busy += 1;
        energy += Math.abs(torque * rate) * dt;
      }
      if (order.length > 0) stalled += busy / order.length;
      world.step();
      steps += 1;
    },
    senses(out) {
      out.length = 0;
      if (scene.room !== null && steps - heardAt >= hearEvery) listen();
      for (const sensor of sensors) {
        if (sensor.kind === "tilt") {
          const lean = leaning(sensor.body);
          out.push(lean.pitch / (Math.PI / 2), lean.roll / (Math.PI / 2));
        } else if (sensor.kind === "distance") {
          if (scene.room !== null) {
            out.push(heard[sensors.indexOf(sensor)] ?? 1);
            continue;
          }
          const q = sensor.body.rotation();
          const p = sensor.body.translation();
          const off = turned(q, sensor.local);
          ray.origin = { x: p.x + off.x, y: p.y + off.y, z: p.z + off.z };
          ray.dir = turned(q, forward);
          const hit = world.castRay(ray, mm(sensorReach), true, undefined, sensorSees);
          out.push(hit === null ? 1 : Math.min(1, hit.timeOfImpact / mm(sensorReach)));
        } else {
          let touching = 0;
          for (const ground of grounds) {
            world.contactPair(sensor.collider, ground, (manifold) => {
              if (manifold.numContacts() > 0) touching = 1;
            });
          }
          out.push(touching);
        }
      }
    },
    state(): SimState {
      const p = rootBody.translation();
      const lean = leaning(rootBody);
      return { x: p.x, y: p.y, z: p.z, up: lean.up, pitch: lean.pitch, roll: lean.roll, energy, stalled };
    },
    pose(out) {
      for (const part of robot.parts) {
        const body = bodyOf.get(part.id) as RAPIER.RigidBody;
        const first = originOf.get(part.id) as Part;
        const base = body.rotation();
        const roller = rollers.find((one) => robot.parts[one.at] === part);
        if (roller !== undefined) {
          const half = Math.sin(roller.turn / 2);
          [spin.x, spin.y, spin.z, spin.w] = [roller.out.x * half, roller.out.y * half, roller.out.z * half, Math.cos(roller.turn / 2)];
        }
        const q = roller === undefined ? base : times(base, spin);
        const p = body.translation();
        const off = turned(base, { x: mm(part.at[0] - first.at[0]), y: mm(part.at[1] - first.at[1]), z: mm(part.at[2] - first.at[2]) });
        out.push(Math.round((p.x + off.x) * 10000), Math.round((p.y + off.y) * 10000), Math.round((p.z + off.z) * 10000), Math.round(q.x * 10000), Math.round(q.y * 10000), Math.round(q.z * 10000), Math.round(q.w * 10000));
      }
    },
    bumping() {
      if (things.length === 0) return false;
      const p = rootBody.translation();
      let against = false;
      for (const { block, collider } of things) {
        const dx = Math.max(0, Math.abs(p.x * 1000 - block.at[0]) - block.size[0] / 2);
        const dy = Math.max(0, Math.abs(p.y * 1000 - block.at[1]) - block.size[1] / 2);
        const dz = Math.max(0, Math.abs(p.z * 1000 - block.at[2]) - block.size[2] / 2);
        if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
        for (const part of solid) {
          world.contactPair(part, collider, (manifold) => {
            if (manifold.numContacts() > 0) against = true;
          });
          if (against) return true;
        }
      }
      return false;
    },
    free() {
      world.free();
    },
  };
}
