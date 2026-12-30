import { mainPath, mainSolid } from "./handles.js";
import { envOf, evalNum, freeId, freeName, type Axis, type Colour, type Design, type Ends, type Gear, type Joint, type Link, type Num, type Op, type Part, type Phase, type Rack, type Shape } from "./model.js";
import { backlashOf } from "./outlines.js";
import type { V3 } from "./pose.js";
import type { Box3 } from "./snap.js";

export type Assembly = { parts: Part[]; joints: Joint[]; links: Link[]; drive: Phase[]; back: boolean; ends?: "stops"; say: string };
export type MachineId = "gears" | "rack" | "hinge" | "slider" | "crank" | "cam" | "ratchet";
export type Machine = { id: MachineId; name: string; about: string; make: () => Assembly };

function p(id: string, name: string, colour: Colour, at: [Num, Num, Num], shape: Shape, does = ""): Part {
  return { id, name, colour, at, turn: [0, 0, 0], shape, does };
}

function j(id: string, part: string, on: string | null, kind: Joint["kind"], at: V3, axis: Axis, more: Partial<Joint> = {}): Joint {
  return { id, part, on, kind, at, axis, min: null, max: null, spring: "none", free: false, ...more };
}

const alongY = (shape: Shape): Shape => ({ ...shape, turn: [-90, 0, 0] });

export function gearPair(): Assembly {
  const teethA = 16;
  const teethB = 32;
  const m = 1.5;
  const apart = (m * (teethA + teethB)) / 2;
  return {
    parts: [p("gear-a", "Small gear", "orange", [0, 0, 0], { kind: "gear", teeth: teethA, module: m, h: 6, bore: 2.6 }, "The driver: the motor turns this one."), { ...p("gear-b", "Big gear", "blue", [apart, 0, 0], { kind: "gear", teeth: teethB, module: m, h: 6, bore: 2.6 }, "Twice the teeth, so it turns half as fast with twice the push."), turn: [0, 0, 180 / teethB] }],
    joints: [j("gear-a-turn", "gear-a", null, "turn", [0, 0, 0], "z"), j("gear-b-turn", "gear-b", null, "turn", [apart, 0, 0], "z")],
    links: [{ kind: "ratio", from: "gear-a-turn", to: "gear-b-turn", ratio: -teethA / teethB, frame: null }],
    drive: [{ joint: "gear-a-turn", by: "motor", from: 0, to: 720, rpm: 30 }],
    back: false,
    say: "A pair of gears, 16 teeth driving 32. Press Run.",
  };
}

export function gearAndRack(): Assembly {
  const teeth = 16;
  const m = 1.5;
  const r = (m * teeth) / 2;
  const pitch = Math.PI * m;
  return {
    parts: [p("rack", "Rack", "blue", [0, 0, 0], { kind: "rack", teeth: 16, module: m, h: 6, back: 4 }, "A gear unrolled flat: turning the gear slides it along."), { ...p("pinion", "Pinion", "orange", [0, r, 0], { kind: "gear", teeth, module: m, h: 6, bore: 2.6 }, "The driver."), turn: [0, 0, -90 - ((((8 * pitch) % pitch) / r) * 180) / Math.PI] }],
    joints: [j("pinion-turn", "pinion", null, "turn", [0, r, 0], "z"), j("rack-slide", "rack", null, "slide", [0, 0, 0], "x", { min: -22, max: 22 })],
    links: [{ kind: "ratio", from: "pinion-turn", to: "rack-slide", ratio: (Math.PI * m * teeth) / 360, frame: null }],
    drive: [{ joint: "pinion-turn", by: "hand", from: -90, to: 90, rpm: 20 }],
    back: true,
    say: "A gear on a rack: turn the gear and the rack slides. Press Run.",
  };
}

export function hinge(): Assembly {
  const leaf = (side: 1 | -1): Shape => ({ kind: "box", size: [30, 40, 4], at: [side * (4.3 + 15), 0, 0] });
  const web = (side: 1 | -1, y: Num, long: Num): Shape => ({ kind: "box", size: [4.4, long, 4], at: [side * 2.2, y, 0] });
  const barrel = (y: Num, long: Num): Shape => alongY({ kind: "cylinder", r: 4, h: long, at: [0, y, 4] });
  const fixed: Shape = {
    kind: "cut",
    of: [{ kind: "join", of: [leaf(-1), web(-1, -13.5, 13), web(-1, 13.5, 13), barrel(-20, 13), barrel(7, 13)] }, alongY({ kind: "cylinder", r: "1.6+gap", h: 42, at: [0, -21, 4] })],
  };
  const swing: Shape = { kind: "join", of: [leaf(1), web(1, 0, "14-2*gap"), barrel("-7+gap", "14-2*gap"), alongY({ kind: "cylinder", r: 1.6, h: 39, at: [0, -19.5, 4] })] };
  return {
    parts: [p("leaf-a", "Fixed leaf", "blue", [0, 0, 0], fixed, "Stays put. Its two knuckles hold the pin."), p("leaf-b", "Swinging leaf", "orange", [0, 0, 0], swing, "Its knuckle sits between the other two, and its pin runs through them, with the gap all round so it prints in one go and still turns.")],
    joints: [j("leaf-b-turn", "leaf-b", "leaf-a", "turn", [0, 0, 4], "y", { min: -180, max: 0 })],
    links: [],
    drive: [{ joint: "leaf-b-turn", by: "hand", from: 0, to: -180, rpm: 10 }],
    back: true,
    say: "A hinge that prints in one piece: the pin has the gap all round. Press Run to fold it.",
  };
}

export function slider(): Assembly {
  const lip = (side: 1 | -1): Shape => ({ kind: "wedge", size: [3, 90, 3], at: [0, side * 8.5, 11], turn: [180, 0, side * -90] });
  const rail: Shape = { kind: "join", of: [{ kind: "box", size: [90, 26, 3] }, { kind: "box", size: [90, 3, 8], at: [0, 11.5, 3] }, { kind: "box", size: [90, 3, 8], at: [0, -11.5, 3] }, lip(1), lip(-1)] };
  const block: Shape = { kind: "join", of: [{ kind: "box", size: [24, "20-2*gap", "5-2*gap"], at: [0, 0, "3+gap"] }, { kind: "box", size: [16, "14-2*gap", 7], at: [0, 0, "8-gap"] }, { kind: "cylinder", r: 5, h: 3, at: [0, 0, "15-gap"] }] };
  return {
    parts: [p("rail", "Rail", "blue", [0, 0, 0], rail, "Two lips hold the block down while it slides."), p("block", "Sliding block", "orange", [0, 0, 0], block, "Caught under the rail's lips with the gap all round, so it prints in place and still slides.")],
    joints: [j("block-slide", "block", "rail", "slide", [0, 0, 0], "x", { min: -30, max: 30 })],
    links: [],
    drive: [{ joint: "block-slide", by: "hand", from: -30, to: 30, rpm: 20 }],
    back: true,
    say: "A block that slides in a rail, printed in place. Press Run.",
  };
}

export function crankSlider(): Assembly {
  const throwOf = 12;
  const rod = 40;
  const base: Shape = { kind: "join", of: [{ kind: "box", size: [100, 30, 3], at: [22, 0, 0] }, { kind: "cylinder", r: 2.5, h: 4, at: [0, 0, 3] }, { kind: "box", size: [44, 3, 4], at: [47, 7.5, 3] }, { kind: "box", size: [44, 3, 4], at: [47, -7.5, 3] }] };
  const wheel: Shape = { kind: "join", of: [{ kind: "cut", of: [{ kind: "cylinder", r: 16, h: 4 }, { kind: "cylinder", r: "2.5+gap", h: 6, at: [0, 0, -1] }] }, { kind: "cylinder", r: 2, h: 5, at: [throwOf, 0, 4] }] };
  const piston: Shape = { kind: "join", of: [{ kind: "box", size: [16, "12-2*gap", 4] }, { kind: "cylinder", r: 2, h: 5, at: [0, 0, 4] }] };
  const link: Shape = { kind: "cut", of: [{ kind: "extrude", h: 3, round: 3.9, outline: [[-4, -4], [rod + 4, -4], [rod + 4, 4], [-4, 4]] }, { kind: "cylinder", r: "2+gap", h: 5, at: [0, 0, -1] }, { kind: "cylinder", r: "2+gap", h: 5, at: [rod, 0, -1] }] };
  return {
    parts: [p("crank-base", "Base", "grey", [0, 0, 0], base, "Holds the crank's axle and guides the slider in a straight line."), p("crank", "Crank", "orange", [0, 0, "3+gap"], wheel, "Turns round and round. Its pin is off centre, so the pin goes in a circle."), p("piston", "Slider", "blue", [throwOf + rod, 0, "3+gap"], piston, "Can only go back and forth between the guides."), p("rod", "Connecting rod", "yellow", [throwOf, 0, "7+2*gap"], link, "Joins the crank's pin to the slider's, turning round and round into back and forth.")],
    joints: [j("crank-turn", "crank", "crank-base", "turn", [0, 0, 0], "z"), j("piston-slide", "piston", "crank-base", "slide", [0, 0, 0], "x", { min: -30, max: 6 })],
    links: [{ kind: "rod", from: { part: "crank", at: [throwOf, 0, 8] }, to: { part: "piston", at: [throwOf + rod, 0, 8] }, solve: "piston-slide", rod: "rod" }],
    drive: [{ joint: "crank-turn", by: "motor", from: 0, to: 720, rpm: 30 }],
    back: false,
    say: "A crank, a rod and a slider: round and round becomes back and forth. Press Run.",
  };
}

export function camFollower(): Assembly {
  const base: Shape = { kind: "join", of: [{ kind: "box", size: [70, 30, 3], at: [18, 0, 0] }, { kind: "cylinder", r: 2.5, h: 7, at: [0, 0, 3] }, { kind: "box", size: [20, 3, 7], at: [36, "4.5+gap", 3] }, { kind: "box", size: [20, 3, 7], at: [36, "-4.5-gap", 3] }] };
  const lobe: Shape = { kind: "cam", r: 9, lift: 8, h: 5, bore: "2.5+gap" };
  const follower: Shape = { kind: "join", of: [{ kind: "box", size: [34, 6, 5], at: [17, 0, 0] }, { kind: "cylinder", r: 3, h: 5, at: [0, 0, 0] }] };
  return {
    parts: [p("cam-base", "Base", "grey", [0, 0, 0], base, "Holds the cam's axle and keeps the follower in line."), p("cam", "Cam", "orange", [0, 0, "3+gap"], lobe, "Egg shaped, so as it turns its edge moves in and out."), p("follower", "Follower", "blue", [12.3, 0, "3+gap"], follower, "A spring holds it against the cam, so it rides in and out as the cam turns.")],
    joints: [j("cam-turn", "cam", "cam-base", "turn", [0, 0, 0], "z"), j("follower-slide", "follower", "cam-base", "slide", [0, 0, 0], "x", { min: -0.2, max: 12, spring: "less" })],
    links: [],
    drive: [{ joint: "cam-turn", by: "motor", from: 0, to: 720, rpm: 20 }],
    back: false,
    say: "A cam and its follower: the egg shape pushes the bar out and a spring brings it back. Press Run.",
  };
}

export function ratchetPawl(): Assembly {
  const wheel: Shape = { kind: "ratchet", teeth: 12, r: 16, depth: 3.5, h: 5, bore: "2.5+gap" };
  const base: Shape = { kind: "join", of: [{ kind: "box", size: [64, 44, 3], at: [6, 4, 0] }, { kind: "cylinder", r: 2.5, h: 7, at: [0, 0, 3] }, { kind: "cylinder", r: 2, h: 7, at: [26, 14, 3] }] };
  const arm: Shape = { kind: "cut", of: [{ kind: "extrude", h: 5, outline: [[-3.5, -3.5], [3.5, -3.5], [3.5, 3], [-13, 3.5], [-17.5, -0.5], [-13.5, -3]] }, { kind: "cylinder", r: "2+gap", h: 7, at: [0, 0, -1] }] };
  return {
    parts: [p("ratchet-base", "Base", "grey", [0, 0, 0], base, "Holds the wheel's axle and the pawl's pivot."), p("wheel", "Ratchet wheel", "orange", [0, 0, "3+gap"], wheel, "Its teeth slope one way and are steep the other."), { ...p("pawl", "Pawl", "blue", [26, 14, "3+gap"], arm, "A spring presses its tip into the teeth. It rides up the slopes, clicks down, and jams against the steep side."), turn: [0, 0, 0] }],
    joints: [j("wheel-turn", "wheel", "ratchet-base", "turn", [0, 0, 0], "z"), j("pawl-turn", "pawl", "ratchet-base", "turn", [26, 14, 0], "z", { min: -25, max: 25, spring: "more" })],
    links: [],
    drive: [
      { joint: "wheel-turn", by: "hand", from: 0, to: 90, rpm: 10 },
      { joint: "wheel-turn", by: "hand", from: 90, to: 60, rpm: 10 },
    ],
    back: false,
    ends: "stops",
    say: "A ratchet: it clicks round one way, and the pawl jams it the other. Press Run and watch it stop.",
  };
}

export const machines: readonly Machine[] = [
  { id: "gears", name: "Pair of gears", about: "16 teeth driving 32: half the speed, twice the push.", make: gearPair },
  { id: "rack", name: "Gear and rack", about: "Turning becomes sliding.", make: gearAndRack },
  { id: "hinge", name: "Hinge", about: "Prints in one piece and still folds.", make: hinge },
  { id: "slider", name: "Slider", about: "A block caught in a rail.", make: slider },
  { id: "crank", name: "Crank and slider", about: "Round and round becomes back and forth.", make: crankSlider },
  { id: "cam", name: "Cam and follower", about: "An egg shape pushes a sprung bar in and out.", make: camFollower },
  { id: "ratchet", name: "Ratchet and pawl", about: "Clicks one way, jams the other.", make: ratchetPawl },
];

export function assemblyDesign(base: Design, made: Assembly): Design {
  return { ...base, parts: made.parts, joints: made.joints, links: made.links, drive: made.drive, back: made.back, ends: made.ends ?? "runs" };
}

export function endsOps(design: Design, ends: Ends = "runs"): Op[] {
  return design.drive.length > 0 || design.ends === ends ? [] : [{ op: "ends", ends }];
}

export function assemblyOps(design: Design, made: Assembly, shift: V3): Op[] {
  const renamed = new Map<string, string>();
  let scratch = design;
  const fresh = (id: string): string => {
    const next = freeId(scratch, id);
    scratch = { ...scratch, parts: [...scratch.parts, { id: next, name: next, colour: "grey", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "sphere", r: 1 }, does: "" }] };
    renamed.set(id, next);
    return next;
  };
  const ops: Op[] = [];
  const moved = (at: readonly Num[]): [Num, Num, Num] => at.map((one, k) => ((shift[k] as number) === 0 ? one : typeof one === "number" ? one + (shift[k] as number) : `${one}+${shift[k] as number}`)) as [Num, Num, Num];
  let named = design;
  for (const part of made.parts) {
    const id = fresh(part.id);
    const name = freeName(named, part.name);
    named = { ...named, parts: [...named.parts, { ...part, id, name }] };
    ops.push({ op: "add", part: { ...part, id, name, at: moved(part.at) } });
  }
  for (const joint of made.joints) {
    const id = fresh(joint.id);
    ops.push({ op: "joint", joint: { ...joint, id, part: renamed.get(joint.part) ?? joint.part, on: joint.on === null ? null : (renamed.get(joint.on) ?? joint.on), at: moved(joint.at) } });
  }
  for (const link of made.links) {
    if (link.kind === "ratio") ops.push({ op: "link", link: { ...link, from: renamed.get(link.from) ?? link.from, to: renamed.get(link.to) ?? link.to, frame: link.frame === null ? null : (renamed.get(link.frame) ?? link.frame) } });
    else ops.push({ op: "link", link: { kind: "rod", from: { part: renamed.get(link.from.part) ?? link.from.part, at: moved(link.from.at) }, to: { part: renamed.get(link.to.part) ?? link.to.part, at: moved(link.to.at) }, solve: renamed.get(link.solve) ?? link.solve, rod: link.rod === null ? null : (renamed.get(link.rod) ?? link.rod) } });
  }
  if (design.drive.length === 0 && made.drive.length > 0) ops.push(...endsOps(design, made.ends), { op: "drive", drive: made.drive.map((phase) => ({ ...phase, joint: renamed.get(phase.joint) ?? phase.joint })), back: made.back });
  return ops;
}

export function toothed(part: Part): { kind: "gear"; solid: Gear } | { kind: "rack"; solid: Rack } | null {
  const solid = mainSolid(part);
  if (solid === null) return null;
  if (solid.kind === "gear" && solid.inside !== true) return { kind: "gear", solid };
  if (solid.kind === "rack") return { kind: "rack", solid };
  return null;
}

function mod(value: number, by: number): number {
  return ((value % by) + by) % by;
}

function apartFrom(one: V3, other: V3): boolean {
  return Math.hypot(one[0] - other[0], one[1] - other[1]) > 0.05;
}

function ratioOps(design: Design, from: string, to: string, ratio: number): Op[] {
  const at = design.links.findIndex((link) => link.kind === "ratio" && ((link.from === from && link.to === to) || (link.from === to && link.to === from)));
  const old = design.links[at];
  if (old === undefined || old.kind !== "ratio") return [{ op: "link", link: { kind: "ratio", from, to, ratio: Number(ratio.toFixed(6)), frame: null } }];
  const link = { ...old, ratio: Number((old.from === from ? ratio : 1 / ratio).toFixed(6)) };
  return evalNum(old.ratio, envOf(design)) === link.ratio ? [] : [{ op: "unlink", at }, { op: "link", link }];
}

function letGoOps(design: Design, mover: Part, other: Part, now: string): { design: Design; ops: Op[] } {
  const joint = design.joints.find((one) => one.part === mover.id);
  const partOf = (id: string) => design.parts.find((part) => part.id === design.joints.find((one) => one.id === id)?.part);
  const left: string[] = [];
  const gone = design.links.flatMap((link, at) => {
    if (link.kind !== "ratio" || joint === undefined || (link.from !== joint.id && link.to !== joint.id)) return [];
    const far = link.from === joint.id ? link.to : link.from;
    const part = partOf(far);
    if (part === undefined || part.id === other.id || toothed(part) === null) return [];
    left.push(far);
    return [at];
  });
  const links = design.links.filter((_link, at) => !gone.includes(at));
  const ops: Op[] = gone.reverse().map((at) => ({ op: "unlink", at }));
  const driven = design.drive.some((phase) => left.includes(phase.joint) && design.joints.find((one) => one.id === phase.joint)?.kind === "turn");
  if (driven && !design.drive.some((phase) => phase.joint === now)) ops.push({ op: "drive", drive: design.drive.map((phase) => (left.includes(phase.joint) ? { ...phase, joint: now } : phase)), back: design.back });
  return { design: { ...design, links }, ops };
}

export function meshOps(design: Design, moverId: string, otherId: string): { ops: Op[]; say: string } | { problem: string } {
  const env = envOf(design);
  const n = (value: Num) => evalNum(value, env) ?? 0;
  const mover = design.parts.find((one) => one.id === moverId);
  const other = design.parts.find((one) => one.id === otherId);
  if (mover === undefined || other === undefined || mover === other) return { problem: "Tap a different gear to mesh it with." };
  const a = toothed(mover);
  const b = toothed(other);
  if (a === null || a.kind !== "gear") return { problem: `${mover.name} isn't a gear, so it can't be meshed. Pick a gear, then tap the gear or rack it should turn.` };
  if (b === null) return { problem: `${other.name} isn't a gear or a rack.` };
  for (const part of [mover, other]) if (Math.abs(n(part.turn[0])) > 1e-9 || Math.abs(n(part.turn[1])) > 1e-9) return { problem: `${part.name} is tipped over: gears mesh lying flat, so set its turn about x and y to 0 first.` };
  if (typeof mover.at[0] === "string" || typeof mover.at[1] === "string") return { problem: `${mover.name}'s place is worked out from sizes, so it can't be moved into mesh: type its place instead.` };
  const mA = n(a.solid.module);
  const mB = n(b.solid.module);
  if (Math.abs(mA - mB) > 1e-6) return { problem: `Their teeth are different sizes (module ${mA} and ${mB}), so they can't mesh: make the two modules the same.` };
  const zA = a.solid.teeth;
  const centreA: V3 = [n(mover.at[0]), n(mover.at[1]), n(mover.at[2])];
  const centreB: V3 = [n(other.at[0]), n(other.at[1]), n(other.at[2])];
  const ops: Op[] = [];
  const jointOf = (part: Part) => design.joints.find((one) => one.part === part.id);
  const freeJoint = (stem: string, taken: string[]): string => {
    let id = freeId({ ...design, joints: [...design.joints, ...taken.map((one) => ({ id: one }) as Joint)] }, `${stem}-turn`);
    while (taken.includes(id)) id = `${id}x`;
    taken.push(id);
    return id;
  };
  const taken: string[] = [];
  if (b.kind === "gear") {
    const zB = b.solid.teeth;
    const apart = (mA * (zA + zB)) / 2;
    let way = Math.atan2(centreA[1] - centreB[1], centreA[0] - centreB[0]);
    if (Math.hypot(centreA[0] - centreB[0], centreA[1] - centreB[1]) < 1e-6) way = 0;
    const phi = (way * 180) / Math.PI;
    const at: V3 = [Number((centreB[0] + apart * Math.cos(way)).toFixed(3)), Number((centreB[1] + apart * Math.sin(way)).toFixed(3)), centreB[2]];
    const delta = mod(phi - n(other.turn[2]), 360 / zB);
    const turnA = Number(mod(phi + 180 - 180 / zA + (delta * zB) / zA, 360 / zA).toFixed(4));
    ops.push({ op: "move", id: mover.id, at: [at[0], at[1], typeof mover.at[2] === "string" ? mover.at[2] : at[2]] });
    ops.push({ op: "turn", id: mover.id, turn: [0, 0, turnA] });
    let jointA = jointOf(mover);
    let jointB = jointOf(other);
    if (jointB === undefined) {
      jointB = j(freeJoint(other.id, taken), other.id, null, "turn", centreB, "z");
      ops.push({ op: "joint", joint: jointB });
    }
    if (jointA === undefined || jointA.kind !== "turn") {
      jointA = j(jointA?.id ?? freeJoint(mover.id, taken), mover.id, jointB.on, "turn", at, "z");
      ops.push({ op: "joint", joint: jointA });
    } else ops.push({ op: "joint", joint: { ...jointA, at } });
    if (jointB.kind !== "turn" || jointB.axis !== "z" || jointA.axis !== "z") return { problem: "One of them already moves another way: take that joint away first, then mesh them." };
    const free = apartFrom(at, centreA) ? letGoOps(design, mover, other, jointB.id) : { design, ops: [] };
    ops.push(...free.ops, ...ratioOps(free.design, jointB.id, jointA.id, -zB / zA));
    if (design.drive.length === 0) ops.push(...endsOps(design), { op: "drive", drive: [{ joint: jointB.id, by: "motor", from: 0, to: 720, rpm: 30 }], back: false });
    const times = zB / zA;
    return { ops, say: `Meshed: ${apart} mm between centres. For each turn of ${other.name}, ${mover.name} turns ${times === 1 ? "once" : times === 2 ? "twice" : `${Number(times.toFixed(2))} times`} the other way. Press Run.` };
  }
  const psi = n(other.turn[2]);
  const quarter = mod(Math.round(psi / 90), 4);
  if (Math.abs(mod(psi, 90)) > 1e-6 && Math.abs(mod(psi, 90) - 90) > 1e-6) return { problem: `${other.name} has to lie along the bed's x or y to slide: set its turn about z to 0 or 90.` };
  const ux: V3 = [[1, 0, 0], [0, 1, 0], [-1, 0, 0], [0, -1, 0]][quarter] as V3;
  const uy: V3 = [-ux[1], ux[0], 0];
  const r = (mA * zA) / 2;
  const pitch = Math.PI * mB;
  const rel: V3 = [centreA[0] - centreB[0], centreA[1] - centreB[1], 0];
  const s = rel[0] * ux[0] + rel[1] * ux[1];
  const at: V3 = [Number((centreB[0] + ux[0] * s + uy[0] * r).toFixed(3)), Number((centreB[1] + ux[1] * s + uy[1] * r).toFixed(3)), centreB[2]];
  const left = (-b.solid.teeth * pitch) / 2;
  const e = mod(s - left, pitch);
  const turnA = Number(mod(quarter * 90 - 90 - ((e / r) * 180) / Math.PI, 360 / zA).toFixed(4));
  ops.push({ op: "move", id: mover.id, at: [at[0], at[1], typeof mover.at[2] === "string" ? mover.at[2] : at[2]] });
  ops.push({ op: "turn", id: mover.id, turn: [0, 0, turnA] });
  let jointA = jointOf(mover);
  let jointB = jointOf(other);
  const axis: Axis = quarter % 2 === 0 ? "x" : "y";
  if (jointB === undefined) {
    const half = Math.max(2, (b.solid.teeth * pitch) / 2 - r);
    jointB = j(freeJoint(other.id, taken).replace(/-turn/, "-slide"), other.id, null, "slide", centreB, axis, { min: -Number(half.toFixed(1)), max: Number(half.toFixed(1)) });
    ops.push({ op: "joint", joint: jointB });
  }
  if (jointA === undefined || jointA.kind !== "turn") {
    jointA = j(jointA?.id ?? freeJoint(mover.id, taken), mover.id, null, "turn", at, "z");
    ops.push({ op: "joint", joint: jointA });
  } else ops.push({ op: "joint", joint: { ...jointA, at } });
  if (jointB.kind !== "slide" || jointB.axis !== axis) return { problem: `${other.name} already moves another way: take that joint away first.` };
  if (jointA.axis !== "z") return { problem: `${mover.name} already moves another way: take that joint away first.` };
  const sign = quarter === 0 || quarter === 1 ? 1 : -1;
  const free = apartFrom(at, centreA) ? letGoOps(design, mover, other, jointA.id) : { design, ops: [] };
  ops.push(...free.ops, ...ratioOps(free.design, jointA.id, jointB.id, (sign * Math.PI * mA * zA) / 360));
  const turnFor = (limit: Num | null, open: number) => (limit === null ? open : (sign * n(limit) * 360) / (Math.PI * mA * zA));
  const ends = [turnFor(jointB.min, -sign * Infinity), turnFor(jointB.max, sign * Infinity)];
  const from = Math.max(-90, Math.ceil(Math.min(...ends)));
  const to = Math.min(90, Math.floor(Math.max(...ends)));
  if (design.drive.length === 0) ops.push(...endsOps(design), { op: "drive", drive: [{ joint: jointA.id, by: "hand", from, to, rpm: 20 }], back: true });
  return { ops, say: `Meshed: each turn of ${mover.name} slides ${other.name} ${Number((Math.PI * mA * zA).toFixed(1))} mm. Press Run.` };
}

export function jointOps(design: Design, partId: string, kind: "turn" | "slide", axis: Axis, on: string | null, box: Box3): { ops: Op[]; say: string } | { problem: string } {
  const part = design.parts.find((one) => one.id === partId);
  if (part === undefined) return { problem: "That part isn't there." };
  if (on === partId) return { problem: "A part can't be jointed to itself: tap a different part, or the bed." };
  const old = design.joints.find((one) => one.part === partId);
  const centre: V3 = [Number((((box.min[0] as number) + (box.max[0] as number)) / 2).toFixed(2)), Number((((box.min[1] as number) + (box.max[1] as number)) / 2).toFixed(2)), Number((((box.min[2] as number) + (box.max[2] as number)) / 2).toFixed(2))];
  const id = old?.id ?? freeId(design, `${part.id}-${kind}`);
  const joint = j(id, partId, on, kind, centre, axis, kind === "slide" ? { min: -20, max: 20 } : {});
  const other = old !== undefined && old.kind !== kind;
  const ops: Op[] = [...(other ? [{ op: "unjoint", id } as const] : []), { op: "joint", joint }];
  if (design.drive.every((phase) => other && phase.joint === id)) ops.push(...endsOps({ ...design, drive: [] }), { op: "drive", drive: [{ joint: id, by: "hand", from: kind === "slide" ? -20 : 0, to: kind === "slide" ? 20 : 360, rpm: 20 }], back: kind === "slide" });
  const onName = on === null ? "the bed" : (design.parts.find((one) => one.id === on)?.name ?? on);
  return { ops, say: `${part.name} now ${kind === "turn" ? `turns about ${axis}` : `slides along ${axis}`} on ${onName}. Press Run.` };
}

export function hasMachine(design: Design): boolean {
  return design.drive.length > 0;
}

export { backlashOf, mainPath };
