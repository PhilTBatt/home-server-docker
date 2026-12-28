import { camFollower, ratchetPawl, type Assembly } from "./machines.js";
import { emptyDesign, type Axis, type Colour, type Design, type Joint, type Num, type Part, type Shape } from "./model.js";
import type { V3 } from "./pose.js";
import { roverThings } from "./rover-shelf.js";

export type Source = { title: string; url: string };
export type Thing = { id: string; name: string; about: string; watch: string; simplified: string; left: string; order: readonly string[]; sources: readonly Source[]; own?: true; make: () => Design };

function p(id: string, name: string, colour: Colour, at: [Num, Num, Num], shape: Shape, does: string, turn: [Num, Num, Num] = [0, 0, 0]): Part {
  return { id, name, colour, at, turn, shape, does };
}

function j(id: string, part: string, on: string | null, kind: Joint["kind"], at: V3, axis: Axis, more: Partial<Joint> = {}): Joint {
  return { id, part, on, kind, at, axis, min: null, max: null, spring: "none", free: false, ...more };
}

function design(made: Pick<Design, "parts" | "joints" | "links" | "drive" | "back"> & { ends?: Design["ends"]; sizes?: Design["sizes"] }, note: string): Design {
  return { ...emptyDesign(), sizes: made.sizes ?? [], parts: made.parts, joints: made.joints, links: made.links, drive: made.drive, back: made.back, ends: made.ends ?? "runs", note, sure: "known" };
}

function renamed(made: Assembly, names: Readonly<Record<string, { name: string; does: string; colour?: Colour; shape?: Shape }>>): Assembly {
  return { ...made, parts: made.parts.map((part) => (names[part.id] === undefined ? part : { ...part, name: names[part.id]?.name ?? part.name, does: names[part.id]?.does ?? part.does, colour: names[part.id]?.colour ?? part.colour, shape: names[part.id]?.shape ?? part.shape })) };
}

export const planetTeeth = { sun: 12, planet: 12, ring: 36 };

export function planetary(): Design {
  const m = 1.5;
  const out = (m * (planetTeeth.sun + planetTeeth.planet)) / 2;
  const angles = [90, 210, 330];
  const spot = (angle: number): [number, number] => [Math.round(out * Math.cos((angle * Math.PI) / 180) * 1000) / 1000, Math.round(out * Math.sin((angle * Math.PI) / 180) * 1000) / 1000];
  const base: Shape = { kind: "join", of: [{ kind: "cylinder", r: 36, h: 3 }, { kind: "cylinder", r: 2.5, h: 8, at: [0, 0, 3] }] };
  const ring: Shape = { kind: "gear", teeth: planetTeeth.ring, module: m, h: 6, bore: 0, inside: true, rim: 5 };
  const sun: Shape = { kind: "gear", teeth: planetTeeth.sun, module: m, h: 6, bore: "2.5+gap" };
  const planet: Shape = { kind: "gear", teeth: planetTeeth.planet, module: m, h: 6, bore: "2.5+gap" };
  const arm = (angle: number): Shape => ({ kind: "join", turn: [0, 0, angle], of: [{ kind: "box", size: [out, 6, 2.5], at: [out / 2, 0, 0] }, { kind: "cylinder", r: 4.5, h: 2.5, at: [out, 0, 0] }, { kind: "cylinder", r: 2.5, h: 8.3, at: [out, 0, -5.8] }] });
  const carrier: Shape = { kind: "cut", of: [{ kind: "join", of: [{ kind: "cylinder", r: 6, h: 2.5 }, ...angles.map(arm)] }, { kind: "cylinder", r: "2.5+gap", h: 6, at: [0, 0, -1] }] };
  const names = ["a", "b", "c"];
  return design(
    {
      parts: [
        p("base", "Base", "grey", [0, 0, 0], base, "Holds the ring gear still and carries the sun gear's axle."),
        p("ring", "Ring gear", "steel", [0, 0, 3], ring, "Teeth on the inside. It's held still, so the planets have to walk round it.", [0, 0, 5]),
        p("sun", "Sun gear", "orange", [0, 0, "3+gap"], sun, "The input: the motor turns this one in the middle."),
        ...angles.map((angle, at) => p(`planet-${names[at]}`, `Planet ${names[at]?.toUpperCase()}`, "blue", [...spot(angle), "3+gap"] as [Num, Num, Num], planet, "Meshes with the sun inside and the ring outside, so it spins and is carried round at once.", [0, 0, 15])),
        p("carrier", "Carrier", "green", [0, 0, "9+2*gap"], carrier, "The output: its three pins sit in the planets, so it turns as they walk round. One turn for every four of the sun."),
      ],
      joints: [
        j("ring-held", "ring", "base", "fixed", [0, 0, 3], "z"),
        j("sun-turn", "sun", "base", "turn", [0, 0, 0], "z"),
        j("carrier-turn", "carrier", "base", "turn", [0, 0, 0], "z"),
        ...angles.map((angle, at) => j(`planet-${names[at]}-turn`, `planet-${names[at]}`, "carrier", "turn", [...spot(angle), 0] as V3, "z")),
      ],
      links: [
        { kind: "ratio", from: "sun-turn", to: "carrier-turn", ratio: planetTeeth.sun / (planetTeeth.sun + planetTeeth.ring), frame: null },
        ...names.map((name) => ({ kind: "ratio" as const, from: "sun-turn", to: `planet-${name}-turn`, ratio: -planetTeeth.sun / planetTeeth.planet, frame: "carrier-turn" })),
      ],
      drive: [{ joint: "sun-turn", by: "motor", from: 0, to: 1440, rpm: 60 }],
      back: false,
    },
    "A planetary gearbox with the ring held still: 12 teeth on the sun, 36 on the ring, so the carrier turns once for every four turns of the sun. Simplified: plain spur teeth, no bearings, no case, one stage.",
  );
}

export function ratchetSpanner(): Design {
  const made = renamed(ratchetPawl(), {
    "ratchet-base": { name: "Handle", does: "The part you swing. It carries the pawl's pivot and the drive gear's axle.", shape: { kind: "join", of: [{ kind: "extrude", h: 3, round: 6, outline: [[-24, -22], [34, -22], [44, -8], [120, -7], [120, 9], [44, 12], [34, 26], [-24, 26]] }, { kind: "cylinder", r: 2.5, h: 7, at: [0, 0, 3] }, { kind: "cylinder", r: 2, h: 7, at: [26, 14, 3] }] } },
    wheel: { name: "Drive gear", does: "Sits on the nut. Its teeth slope one way and are steep the other." },
    pawl: { name: "Pawl", does: "A spring presses its tip into the teeth. One way it rides up the slopes and clicks; the other way it jams, and the handle turns the nut." },
  });
  return design({ ...made, ends: "stops" }, "A ratchet as in a socket spanner: the gear clicks round one way and locks against the pawl the other. Simplified: one pawl and one direction; a real spanner has a lever to flip it, a square drive for sockets and a spring you can see here only by what it does.");
}

export function camAndValve(): Design {
  const made = renamed(camFollower(), {
    "cam-base": { name: "Cylinder head", does: "Holds the camshaft and keeps the valve sliding in a straight line." },
    cam: { name: "Cam lobe", does: "Egg shaped. As the camshaft turns, its nose pushes the valve open once a turn." },
    follower: { name: "Valve", does: "Pushed open by the lobe's nose and shut again by its spring as the nose goes past." },
  });
  return design(made, "How a camshaft opens an engine valve: the lobe's nose pushes the valve open and a spring shuts it. Simplified: the lobe pushes the valve directly and lying flat; no tappet, rocker or pushrod, no valve seat, and the spring isn't drawn.");
}

export const lockCuts = [-1.5, -3, -2.2];
export const lockPinsAt = [10, 20, 30];
export const shearY = 4;

export function pinLock(cuts: readonly number[] = lockCuts): Design {
  const z = 4.1;
  const top = shearY - 0.15;
  const keyPin = (length: number): Shape => ({ kind: "extrude", h: 3.5, outline: [[0, 0], [2, 1], [2, length], [-2, length], [-2, 1]] });
  const driver: Shape = { kind: "extrude", h: 3.5, outline: [[-1.2, 0], [1.2, 0], [2, 0.8], [2, 7], [-2, 7], [-2, 0.8]] };
  const pocket = (x: number, y: number, w: number, d: number): Shape => ({ kind: "box", size: [w, d, 6], at: [x, y, 1.5] });
  const plug: Shape = {
    kind: "cut",
    of: [{ kind: "box", size: [42, 11.4, 5.5], at: [21, -2, 0] }, pocket(18, -3, 40, 4), ...lockPinsAt.map((x) => pocket(x, 1.7, 4.6, 5.4))],
  };
  const housing: Shape = {
    kind: "join",
    of: [
      { kind: "box", size: [66, 40, 2], at: [24, 2, 0] },
      { kind: "box", size: [60, 6, 6], at: [24, -11, 2] },
      { kind: "cut", of: [{ kind: "box", size: [60, 14, 6], at: [24, 11, 2] }, ...lockPinsAt.map((x) => ({ kind: "box" as const, size: [4.6, 12, 6] as [Num, Num, Num], at: [x, 9.99, 1.8] as [Num, Num, Num] }))] },
    ],
  };
  const key: Shape = {
    kind: "join",
    of: [
      { kind: "extrude", h: 3.5, outline: [[2, -4.7], [2 - ((cuts[2] as number) + 4.7) * 2, cuts[2] as number], [-5.5, cuts[2] as number], [-5.5 - Math.abs((cuts[2] as number) - (cuts[1] as number)) * 2, cuts[1] as number], [-15.5, cuts[1] as number], [-15.5 - Math.abs((cuts[1] as number) - (cuts[0] as number)) * 2, cuts[0] as number], [-25.5, cuts[0] as number], [-25.5 - Math.abs((cuts[0] as number) + 3.5) * 2, -3.5], [-50, -3.5], [-50, -4.7]] },
      { kind: "cylinder", r: 7, h: 3.5, at: [-56, -3.5, 0] },
    ],
  };
  const names = ["one", "two", "three"];
  return design(
    {
      parts: [
        p("housing", "Housing", "grey", [0, 0, 0], housing, "The fixed body. The driver pins live in its three slots, pressed down by springs."),
        p("plug", "Plug", "brass", [0, 0, 2.3], plug, "The part that moves when the lock opens. The key goes in its slot and the key pins ride in its holes."),
        p("key", "Key", "steel", [34, 0, z], key, "Each cut lifts one key pin by exactly the right amount."),
        ...lockPinsAt.map((x, at) => p(`key-pin-${names[at]}`, `Key pin ${at + 1}`, "red", [x, cuts[at] as number, z], keyPin(top - (lockCuts[at] as number)), "Rests on the key. The right key lifts its top exactly to the line where plug and housing meet.")),
        ...lockPinsAt.map((x, at) => p(`driver-${names[at]}`, `Driver pin ${at + 1}`, "blue", [x, top + (cuts[at] as number) - (lockCuts[at] as number), z], driver, "Pressed down by a spring. With no key, or the wrong one, it sits across the line and blocks the plug.")),
      ],
      joints: [
        j("plug-slide", "plug", "housing", "slide", [0, 0, 0], "x", { min: 0, max: 9 }),
        j("key-slide", "key", "plug", "slide", [0, 0, 0], "x", { min: -36, max: 0 }),
        ...names.map((name) => j(`key-pin-${name}-slide`, `key-pin-${name}`, "plug", "slide", [0, 0, 0], "y", { min: -5, max: 4, spring: "less" })),
        ...names.map((name) => j(`driver-${name}-slide`, `driver-${name}`, "housing", "slide", [0, 0, 0], "y", { min: -8, max: 5, spring: "less" })),
      ],
      links: [],
      drive: [
        { joint: "key-slide", by: "hand", from: -36, to: 0, rpm: 10 },
        { joint: "plug-slide", by: "hand", from: 0, to: 8, rpm: 10 },
      ],
      back: false,
    },
    "A pin tumbler lock, unrolled flat so you can see the line the pins have to clear. Simplified: the plug slides where a real one turns, three pins where a real one has five or six, and the springs aren't drawn.",
  );
}

export const escapeTeeth = 15;

export function escapement(): Design {
  const pivot: [number, number] = [0, 34];
  const rad = (degrees: number) => (degrees * Math.PI) / 180;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  const finger = (angle: number): Shape[] => {
    const base: [number, number] = [23.3 * Math.cos(rad(angle)), 23.3 * Math.sin(rad(angle))];
    const length = Math.hypot(base[0] - pivot[0], base[1] - pivot[1]);
    const lean = (Math.atan2(base[1] - pivot[1], base[0] - pivot[0]) * 180) / Math.PI;
    return [
      { kind: "box", size: [round(length), 3, 5], at: [round((base[0] + pivot[0]) / 2 - pivot[0]), round((base[1] + pivot[1]) / 2 - pivot[1]), 0], turn: [0, 0, round(lean)] },
      { kind: "box", size: [5, 2.5, 5], at: [round(22.8 * Math.cos(rad(angle)) - pivot[0]), round(22.8 * Math.sin(rad(angle)) - pivot[1]), 0], turn: [0, 0, angle] },
    ];
  };
  const anchor: Shape = { kind: "cut", of: [{ kind: "join", of: [{ kind: "cylinder", r: 5, h: 5 }, { kind: "box", size: [3, 30, 5], at: [0, 18, 0] }, { kind: "cylinder", r: 6, h: 5, at: [0, 36, 0] }, ...finger(132), ...finger(48)] }, { kind: "cylinder", r: "2+gap", h: 7, at: [0, 0, -1] }] };
  const base: Shape = { kind: "join", of: [{ kind: "box", size: [60, 104, 3], at: [0, 26, 0] }, { kind: "cylinder", r: 2.5, h: 7, at: [0, 0, 3] }, { kind: "cylinder", r: 2, h: 7, at: [pivot[0], pivot[1], 3] }] };
  const swing = 4;
  return design(
    {
      parts: [
        p("clock-base", "Plate", "grey", [0, 0, 0], base, "Holds the escape wheel's axle and the anchor's pivot."),
        p("escape-wheel", "Escape wheel", "brass", [0, 0, "3+gap"], { kind: "ratchet", teeth: escapeTeeth, r: 20, depth: 5, h: 5, bore: "2.5+gap" }, "The clock's weight or spring is always trying to turn it. It can only move when the anchor lets a tooth go."),
        p("anchor", "Anchor", "blue", [pivot[0], pivot[1], "3+gap"], anchor, "Rocks with the pendulum. Its two pallets take turns catching a tooth, so the wheel moves one tooth for each full swing."),
      ],
      joints: [
        j("anchor-turn", "anchor", "clock-base", "turn", [pivot[0], pivot[1], 0], "z", { min: -8, max: 8 }),
        j("wheel-turn", "escape-wheel", "clock-base", "turn", [0, 0, 0], "z", { spring: "less" }),
      ],
      links: [],
      drive: [0, 1, 2, 3, 4, 5].map((at) => ({ joint: "anchor-turn", by: "hand" as const, from: at % 2 === 0 ? swing : -swing, to: at % 2 === 0 ? -swing : swing, rpm: 10 })),
      back: false,
    },
    "An anchor escapement: the anchor rocks and lets the escape wheel through one tooth for each full swing, which is the tick and the tock. Simplified: you rock the anchor by hand where a pendulum would, and the wheel's push back on the pendulum isn't shown.",
  );
}

export const things: readonly Thing[] = [
  {
    id: "lock",
    name: "Pin tumbler lock",
    about: "Why only the right key opens a door lock.",
    watch: "The key lifts each red pin until its top meets the line; then the brass plug is free to move.",
    simplified: "Unrolled flat: the plug slides where a real one turns. Three pins.",
    left: "The springs, the cam on the back of the plug that draws the bolt, and the fourth to sixth pins.",
    order: ["housing", "plug", "key-pin-one", "key-pin-two", "key-pin-three", "driver-one", "driver-two", "driver-three", "key"],
    sources: [
      { title: "Pin tumbler lock (Wikipedia, at its Yale lock address)", url: "https://wikipedia.com/wiki/Yale_lock" },
      { title: "The shear line, in a patent's own words (US 8,082,766)", url: "https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8082766" },
    ],
    make: () => pinLock(),
  },
  {
    id: "escapement",
    name: "Clock escapement",
    about: "What makes a clock tick: one tooth let through for each swing.",
    watch: "Each time the blue anchor rocks over and back, the wheel moves on by exactly one tooth.",
    simplified: "The anchor is rocked by the drive, standing in for a pendulum.",
    left: "The pendulum, the push the wheel gives it to keep it swinging, and the gear train and weight behind the wheel.",
    order: ["clock-base", "escape-wheel", "anchor"],
    sources: [
      { title: "Anchor escapement (Wikipedia)", url: "https://en.wikipedia.org/wiki/Anchor_escapement" },
      { title: "Escapement (Wikipedia)", url: "https://www.wikipedia.org/wiki/Escapement" },
    ],
    make: escapement,
  },
  {
    id: "planetary",
    name: "Planetary gearbox",
    about: "A lot of gearing down in a small ring: the sun turns four times for one turn out.",
    watch: "Watch the green carrier: it creeps round while the orange sun spins.",
    simplified: "Plain straight teeth and one stage, with the ring held still.",
    left: "Bearings, the case, lubrication, and the second and third stages a drill's gearbox stacks up.",
    order: ["base", "ring", "sun", "planet-a", "planet-b", "planet-c", "carrier"],
    sources: [
      { title: "Epicyclic gearing (Wikipedia)", url: "https://en.wikipedia.org/wiki/Epicyclic_gearing" },
      { title: "Ratio with the ring fixed: ring teeth over sun teeth, plus one (Princeton)", url: "https://www.princeton.edu/~maelabs/hpt/pro/human_18.htm" },
    ],
    make: planetary,
  },
  {
    id: "spanner",
    name: "Ratchet spanner",
    about: "Clicks freely one way, grips the other, so you never lift it off the nut.",
    watch: "It clicks round a quarter turn, then stops dead when it's turned back.",
    simplified: "One pawl, one direction.",
    left: "The reversing lever, the second pawl face, the square drive and its ball, and the spring itself.",
    order: ["ratchet-base", "wheel", "pawl"],
    sources: [{ title: "Ratchet (device) (Wikipedia)", url: "https://www.wikipedia.org/wiki/Ratchet_(device)" }],
    make: ratchetSpanner,
  },
  {
    id: "valve",
    name: "Camshaft and valve",
    about: "How an engine opens a valve at the right moment, every turn.",
    watch: "The blue valve is pushed out by the lobe's nose and springs back.",
    simplified: "The lobe pushes the valve directly, laid flat.",
    left: "The tappet, pushrod or rocker between them, the valve seat, and the spring itself.",
    order: ["cam-base", "cam", "follower"],
    sources: [
      { title: "Camshaft (Wikipedia)", url: "https://www.wikipedia.org/wiki/Camshaft" },
      { title: "The engine: how the valves open and close (How a Car Works)", url: "https://www.howacarworks.com/basics/the-engine-how-the-valves-open-and-close" },
    ],
    make: camAndValve,
  },
  ...roverThings,
];

export const notMade: readonly { name: string; why: string }[] = [
  { name: "Differential", why: "needs bevel gears, which the studio has no solid for yet" },
  { name: "Ballpoint click and retractable pencil", why: "need a cam cut round a cylinder, which the studio can't make yet" },
  { name: "Zip", why: "is a flexible tape, and nothing in the studio bends" },
];

export function thingFor(design: Pick<Design, "note" | "sure">): Thing | null {
  if (design.sure === "guess" || design.note === "") return null;
  return things.find((thing) => notes.get(thing.id) === design.note && design.sure === (thing.own === true ? "mine" : "known")) ?? null;
}

const notes = new Map(things.map((thing) => [thing.id, thing.make().note]));
