import type { Circuit } from "../circuits/model.js";
import { bed, emptyDesign, type Colour, type Design, type Part, type Shape } from "../forge/model.js";
import { boards, caseRules, standing, type Case } from "./case.js";
import { sizeOf, type Gadget, type Problem } from "./format.js";
import { picoSize } from "./shapes.js";

type Vec = [number, number, number];
export type RobotBody = {
  low: number;
  axle: { y: number; z: number };
  wheel: { d: number; tread: number };
  motors: { side: "left" | "right"; at: Vec; size: Vec; wheelAt: Vec; lead: Vec }[];
  packs: { id: "motor" | "pico"; at: Vec; size: Vec; lead: Vec }[];
  skid: { at: Vec; r: number };
  phone: { at: Vec; size: Vec; turn: Vec } | null;
  stop: Vec;
  tippy: boolean;
};

export const robotRules = {
  apart: 150,
  usbRoom: 30,
  servo: { ear: 2.5, nose: 4.4, gear: 4.3, gearR: 5.9, shaft: 3, shaftR: 2.25, slack: 0.6, screw: 0.75 },
  boss: 3,
  flat: 2,
  rib: 1.6,
  ribTall: 6,
  tie: [4.5, 1.8],
  skid: { r: 8, dome: 3, bay: 12, screws: 4.5, pad: 2, least: 9 },
  screw: { bite: 1.45, clear: 1.7 },
  holder: { wide: 96, base: 4, tab: 9, front: 3, back: 4, lip: 36, lipTall: 16, low: 14, post: 12, postTall: 45, slack: 0.8, bolt: 42, inset: 3 },
  overWheel: 3,
  hand: [40, 18],
  lead: { deep: 2, tall: 5, clear: 0.5 },
  loop: { wide: 6, apart: 14, tall: 7, out: 3 },
  strap: { at: 12, wide: 6, thick: 2.5 },
  tips: 0.55,
  grams: { cell: 27, box: 15, board: 60, pico: 6, motor: 9, wheel: 10, phone: 180, plastic: 0.00112 },
} as const;

const near = (value: number): number => Math.round(value * 1000) / 1000;
const vec = (x: number, y: number, z: number): Vec => [near(x), near(y), near(z)];
const box = (size: Vec, at: Vec, round?: number): Shape => ({ kind: "box", size: vec(...size), at: vec(...at), ...(round === undefined ? {} : { round }) });
const tall = (r: number, h: number, at: Vec, turn?: Vec): Shape => ({ kind: "cylinder", r: near(r), h: near(h), at: vec(...at), ...(turn === undefined ? {} : { turn }) });
const cut = (from: Shape, ...away: Shape[]): Shape => ({ kind: "cut", of: [from, ...away] });
const join = (...of: Shape[]): Shape => ({ kind: "join", of });
const span = (x: [number, number], y: [number, number], z: [number, number]): Shape => box([x[1] - x[0], y[1] - y[0], z[1] - z[0]], [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, z[0]]);
const part = (id: string, name: string, colour: Colour, at: Vec, shape: Shape, does: string, turn: Vec = [0, 0, 0]): Part => ({ id, name, colour, at: vec(...at), turn, shape, does });
const ridge = (y: number, z: number, long: number, big: number): Shape => ({ kind: "extrude", h: long, outline: [[big, 0], [0, big], [-big, 0], [0, -big]], at: vec(-long / 2, y, z), turn: [0, 90, 0] });

function peaked(half: number, rise: number): [number, number][] {
  const flat = Math.min(half, robotRules.flat / 2);
  return [[-half, 0], [half, 0], [half, rise], [flat, rise + half - flat], [-flat, rise + half - flat], [-half, rise]].map(([u, v]): [number, number] => [near(u as number), near(v as number)]);
}

function motorWay(half: number, thick: number): [number, number][] {
  const { deep, tall: most, clear } = robotRules.lead;
  const up = Math.min(most, near(thick / 2 + 0.25 - robotRules.servo.screw - clear));
  return [[-half - deep, 0], [half + deep, 0], [half + deep, near(up - deep)], [half, up], ...peaked(half, thick + 0.5).slice(2, 6), [-half, up], [-half - deep, near(up - deep)]];
}

function skidShape(low: number): Shape {
  const { r, dome, screws } = robotRules.skid;
  const ball = (r * r + dome * dome) / (2 * dome);
  const deep = Math.min(low - 2, 10);
  const whole: Shape = { kind: "meet", of: [tall(r, low, [0, 0, 0]), join(tall(r, low - dome, [0, 0, 0]), { kind: "sphere", r: near(ball), at: vec(0, 0, low - ball) })] };
  return cut(whole, ...[-1, 1].map((side) => tall(robotRules.screw.bite, deep + 1, [side * screws, 0, -1])));
}

function holderShape(thick: number, lift: number): { shape: Shape; deep: number; phoneY: number } {
  const { wide, base, tab, front, back, lip, lipTall, low, post, postTall, slack, bolt } = robotRules.holder;
  const { strap } = robotRules;
  const slot = thick + slack;
  const deep = 2 * tab + front + slot + back;
  const from = -deep / 2;
  const slotAt = from + tab + front;
  const behind = slotAt + slot;
  const shape = cut(
    join(
      span([-wide / 2, wide / 2], [from, from + deep], [0, base]),
      span([-wide / 2, wide / 2], [from + tab, behind + back], [0, lift]),
      span([-lip / 2, lip / 2], [from + tab, slotAt], [0, lift + lipTall]),
      span([-wide / 2, wide / 2], [behind, behind + back], [0, lift + low]),
      ...[-1, 1].map((side) => box([post, back, lift + postTall], [side * (wide / 2 - post / 2), behind + back / 2, 0])),
    ),
    ...[-1, 1].flatMap((x) => [-1, 1].map((y) => tall(robotRules.screw.clear, base + 2, [x * bolt, y * (deep / 2 - tab / 2), -1]))),
    ...[-1, 1].flatMap((side): Shape[] => {
      const run = deep - 2 * tab + 2 * strap.thick;
      const half = strap.wide / 2;
      return [
        ...[from + tab - strap.thick / 2, behind + back + strap.thick / 2].map((y) => box([strap.wide, strap.thick, base + 2], [side * strap.at, y, -1])),
        { kind: "extrude", h: near(run), outline: [[-half, -0.01], [half, -0.01], [0, half]], at: vec(side * strap.at, run / 2, 0), turn: [90, 0, 0] },
      ];
    }),
  );
  return { shape, deep, phoneY: slotAt + slot / 2 };
}

export function robotCase(gadget: Pick<Gadget, "parts" | "sizes">, circuit: Circuit): Case | Problem {
  const { wall, floor, lid, gap, spare, fit, lip, lipThick, snap, corner, plug, bend, usb, stop: edge, stopTall } = caseRules;
  const { servo, boss, rib, ribTall, tie, skid, screw, holder, loop, grams } = robotRules;
  const by = (size: string): number => sizeOf(gadget, "wheels", size);
  if (circuit.board !== "half") return { problem: "The robot's body is made for a half-size breadboard. Pick that one and it fits." };
  const under = boards.half;
  const [wheel, tread, motorLong, motorThick, ears, behind] = ["wheel", "tread", "motor_long", "motor_thick", "ears", "behind"].map(by) as [number, number, number, number, number, number];
  const pack: Vec = [by("pack_long"), by("pack_wide"), by("pack_tall")];
  const cells: Vec = [by("cells_long"), by("cells_wide"), by("cells_tall")];
  if (ears < motorLong + 4) return { problem: "The motor's ears have to stick out at least 2 mm past each end of its body, or there's nothing to screw it on by. Check those two sizes." };

  const reach = servo.ear + servo.nose + servo.gear;
  const inX = Math.max(under[0] + 2 * spare + robotRules.usbRoom, robotRules.apart - 2 * (reach + tread / 2) - 2 * wall);
  const across = inX + 2 * wall;
  const between = inX - 2 * Math.max(behind - wall, boss) - 2;
  const motorBay = ears + 4;
  const beside = pack[0] + 2 * spare + 2 * rib <= between;
  let down = beside ? 0 : motorBay + rib;
  const packFrom = down + spare;
  const packRib = packFrom + pack[1] + spare;
  down = Math.max(packRib + rib, motorBay) + 1;
  const boardFrom = down + edge + spare;
  down = boardFrom + under[1] + spare + edge;
  const cellsFrom = down + spare;
  const cellsRib = cellsFrom + cells[1] + spare;
  const inY = cellsRib + rib + skid.bay;
  const long = inY + 2 * wall;
  if (across > bed.x || long > bed.y) return { problem: `The robot's body would be ${Math.round(across)} by ${Math.round(long)} mm, and the printer's bed is ${bed.x} by ${bed.y}. A smaller battery box would fit.` };

  const axleZ = floor + 1 + motorThick / 2;
  const low = near(wheel / 2 - axleZ);
  if (low < skid.least) return { problem: `Wheels ${wheel} mm across would leave the body ${Math.max(0, Math.round(low))} mm off the floor, and it needs ${skid.least}. Check the wheel's size, or use bigger ones.` };
  const front = -inY / 2;
  const motorY = front + 2 + ears / 2;
  const axleY = motorY - (motorLong / 2 - motorThick * 0.488);
  const inZ = Math.max(under[2] + plug + bend, pack[2] + 10, cells[2] + gap, motorThick + (motorLong + servo.slack - robotRules.flat) / 2 + lip + 4);
  const topAt = floor + inZ;
  const outside: [number, number, number] = [near(across), near(long), near(topAt + lid)];
  const snapAt = topAt - lip / 2;

  const boardX = inX / 2 - spare - under[0] / 2;
  const boardY = front + boardFrom + under[1] / 2;
  const packY = front + packFrom + pack[1] / 2;
  const cellsY = front + cellsFrom + cells[1] / 2;
  const skidY = inY / 2 - skid.bay / 2;
  const usbUp = floor + under[2] + standing.header + picoSize[2] + standing.usbUp;
  const signs = [1, -1] as const;
  const z0 = floor - 0.5;

  const pen = (size: Vec, y: number, frontRib: boolean): Shape[] => {
    const half = size[0] / 2 + spare;
    const [a, b] = [y - size[1] / 2 - spare, y + size[1] / 2 + spare];
    const leg = 12;
    const top = floor + ribTall;
    return [
      ...signs.flatMap((s) => {
        const xs: [number, number] = s === 1 ? [half, half + rib] : [-half - rib, -half];
        return [span(xs, [frontRib ? a - rib : front - 0.5, a + leg], [z0, top]), span(xs, [b - leg, b + rib], [z0, top])];
      }),
      ...signs.flatMap((s) => {
        const xs: [number, number] = s === 1 ? [half - leg, half + rib] : [-half - rib, -half + leg];
        return [span(xs, [b, b + rib], [z0, top]), ...(frontRib ? [span(xs, [a - rib, a], [z0, top])] : [])];
      }),
    ];
  };
  const bosses = signs.map((s) => {
    const xs: [number, number] = s === 1 ? [inX / 2 - boss, inX / 2 + 0.5] : [-inX / 2 - 0.5, -inX / 2 + boss];
    return span(xs, [front - 0.5, motorY + ears / 2 + 2], [z0, axleZ + motorThick / 2 + 1]);
  });
  const wayIn = (x: number): Shape => {
    return { kind: "extrude", h: wall + boss + 4, outline: motorWay(near((motorLong + servo.slack) / 2), motorThick), at: vec(x - (wall + boss + 4) / 2, motorY, axleZ - motorThick / 2 - 0.25), turn: [90, 0, 90] };
  };
  const motorHoles = signs.flatMap((s) => [
    wayIn(s * (across / 2 - (wall + boss) / 2)),
    ...signs.map((end) => tall(servo.screw, wall + boss + 2, [s === 1 ? across / 2 - wall - boss - 1 : -across / 2 - 1, motorY + (end * (motorLong + ears)) / 4, axleZ], [0, 90, 0])),
    ...signs.map((end) => box([tie[0], tie[1], floor + 2], [s * (inX / 2 - boss - 0.5 - tie[0] / 2), motorY + end * (motorLong / 2 + 1.4 + tie[1] / 2), -1])),
  ]);
  const shell = cut(
    join(
      cut(
        box([across, long, topAt], [0, 0, 0], corner),
        box([inX, inY, inZ + 1], [0, 0, floor]),
        { kind: "extrude", h: wall + 4, outline: peaked(usb[0] / 2, usb[1]), at: vec(-across / 2 - wall / 2 - 2, boardY, usbUp - usb[1] / 2), turn: [90, 0, 90] },
        box([wall + 2, 14, 3], [across / 2, 0, topAt - 1.2]),
        box([wall + 4, loop.wide, topAt], [-across / 2, boardY, usbUp]),
        box([wall + 4, loop.wide, topAt], [-across / 2, boardY + loop.apart, topAt - lip - loop.tall]),
        ridge(front, snapAt, 16, fit + snap),
        ridge(-front, snapAt, 16, fit + snap),
      ),
      ...bosses,
    ),
    ...motorHoles,
    ...signs.map((s) => tall(screw.clear, floor + 2, [s * skid.screws, skidY, -1])),
  );
  const pad = cut(box([2 * skid.r + 6, skid.bay - 2, skid.pad + 0.5], [0, skidY, z0]), ...signs.map((s) => tall(screw.clear, skid.pad + 3, [s * skid.screws, skidY, floor - 1])));
  const base = join(
    shell,
    pad,
    ...pen(pack, packY, !beside),
    ...pen(cells, cellsY, true),
    ...signs.map((s) => box([under[0] - 10, edge, stopTall + 0.5], [boardX, boardY + s * (under[1] / 2 + spare + edge / 2), z0])),
    box([edge, 12, stopTall + 0.5], [boardX - under[0] / 2 - spare - edge / 2, boardY + under[1] / 2 - 8, z0]),
    box([edge, 12, stopTall + 0.5], [boardX - under[0] / 2 - spare - edge / 2, boardY - under[1] / 2 + 8, z0]),
  );

  const phoneSize: Vec = gadget.parts.includes("phone") ? [sizeOf(gadget, "phone", "long"), sizeOf(gadget, "phone", "thick"), sizeOf(gadget, "phone", "wide")] : [0, 0, 0];
  const hasPhone = gadget.parts.includes("phone");
  const lift = Math.max(holder.base, axleZ + wheel / 2 + robotRules.overWheel - outside[2]);
  const held = hasPhone ? holderShape(phoneSize[1], lift) : null;
  const holderY = held === null ? 0 : -long / 2 + holder.inset + held.deep / 2;
  const handFrom = held === null ? packY - robotRules.hand[1] / 2 : Math.max(holderY + held.deep / 2 + 2, packY + pack[1] / 2 - robotRules.hand[1]);
  const lidBolts = held === null ? [] : signs.flatMap((x) => signs.map((y): [number, number] => [x * holder.bolt, holderY + y * (held.deep / 2 - holder.tab / 2)]));
  const lipRing = cut(box([inX - 2 * fit, inY - 2 * fit, lip + 0.5], [0, 0, -lip]), box([inX - 2 * fit - 2 * lipThick, inY - 2 * fit - 2 * lipThick, lip + 1], [0, 0, -lip - 1]));
  const top = join(
    cut(
      join(box([across, long, lid], [0, 0, 0], corner), lipRing, ...lidBolts.map(([x, y]) => tall(3.6, lip + 0.5, [x, y, -lip]))),
      ...lidBolts.map(([x, y]) => tall(screw.bite, lid + lip + 2, [x, y, -lip - 1])),
      box([robotRules.hand[0], robotRules.hand[1], lid + 2], [0, handFrom + robotRules.hand[1] / 2, -1]),
    ),
    ridge(front + fit, -lip / 2, 14, fit + snap),
    ridge(-front - fit, -lip / 2, 14, fit + snap),
  );

  const motorWide = behind + servo.ear + servo.nose;
  const motors = signs.map((s): RobotBody["motors"][number] => ({
    side: s === 1 ? "left" : "right",
    at: vec(s * (across / 2 - behind + motorWide / 2), motorY, axleZ - motorThick / 2),
    size: vec(motorWide, motorLong, motorThick),
    wheelAt: vec(s * (across / 2 + reach + tread / 2), axleY, axleZ),
    lead: vec(s * (across / 2 - behind), motorY - motorLong / 2 + 3, axleZ),
  }));
  const packs: RobotBody["packs"] = [
    { id: "motor", at: vec(0, packY, floor), size: pack, lead: vec(-pack[0] / 2 + 6, packY + pack[1] / 2, floor + pack[2] / 2) },
    { id: "pico", at: vec(0, cellsY, floor), size: cells, lead: vec(-cells[0] / 2, cellsY - cells[1] / 2 + 6, floor + cells[2] / 2) },
  ];
  const phone: RobotBody["phone"] = held === null ? null : { at: vec(0, holderY + held.phoneY, outside[2] + lift), size: phoneSize, turn: [0, 0, 0] };
  const wallRun = 2 * (across + long) * wall * topAt;
  const plate = across * long;
  const weights: [number, number, number][] = [
    [grams.plastic * plate * floor, 0, floor / 2],
    [grams.plastic * wallRun, 0, topAt / 2],
    [grams.plastic * (plate * lid + 2 * (inX + inY) * lipThick * lip), 0, topAt],
    [grams.board + grams.pico, boardY, floor + under[2]],
    [2 * grams.motor, motorY, axleZ],
    [2 * grams.wheel, axleY, axleZ],
    [4 * grams.cell + grams.box, packY, floor + pack[2] / 2],
    [3 * grams.cell + grams.box, cellsY, floor + cells[2] / 2],
    ...(held === null ? [] : ([
      [grams.phone, holderY + held.phoneY, outside[2] + lift + phoneSize[2] / 2],
      [grams.plastic * holder.wide * held.deep * lift * 1.4, holderY, outside[2] + lift],
    ] as [number, number, number][])),
  ];
  const tips = weights.reduce((sum, [one, y]) => sum + one * (y - axleY), 0) / weights.reduce((sum, [one, , z]) => sum + one * (z + low), 0);
  const tippy = tips < robotRules.tips;
  const stop = vec(-across / 2 - loop.out, boardY + loop.apart / 2, topAt - lip - loop.tall / 2);
  const robot: RobotBody = { low, axle: { y: near(axleY), z: near(axleZ) }, wheel: { d: wheel, tread }, motors, packs, skid: { at: vec(0, skidY, -low), r: skid.r }, phone, stop, tippy };

  const words = {
    base: "The robot's body: motors, both battery boxes and the breadboard all sit in it.",
    lid: "Clicks on, and carries the phone. Its hole looks down on the motors' battery box.",
    skid: "A smooth round foot that slides along behind.",
    holder: "Holds the phone sideways, its back camera facing the way it drives.",
  } as const;
  const skidMade = skidShape(low);
  const baseAt = (at: Vec): Part => part("base", "Body", "grey", at, base, words.base);
  const lidDown = (at: Vec): Part => part("lid", "Lid", "orange", at, top, words.lid, [180, 0, 0]);
  const skidUp = (at: Vec): Part => part("skid", "Skid", "black", at, skidMade, words.skid);
  const holderUp = (at: Vec): Part[] => (held === null ? [] : [part("holder", "Phone holder", "orange", at, held.shape, words.holder)]);
  const flat = (parts: Part[]): Design => ({ ...emptyDesign(), note: "Made by the Gadget studio. Nothing here has been printed yet.", sure: "guess", parts });
  const wideOf = 2 * across + 6 <= bed.x;
  const extraFor = (deep: number): boolean => long + 6 + deep <= bed.y;
  const withHolder = held !== null && extraFor(Math.max(held.deep, 2 * skid.r));
  const withSkid = extraFor(2 * skid.r);
  const extra = Math.max(withHolder && held !== null ? held.deep : 0, withSkid ? 2 * skid.r : 0);
  const total = extra === 0 ? long : long + 6 + extra;
  const rowY = -total / 2 + long / 2;
  const behindRow = total / 2 - extra / 2;
  const leftX = wideOf ? -across / 2 - 3 : 0;
  const design = flat([
    baseAt([leftX, rowY, 0]),
    ...(wideOf ? [lidDown([across / 2 + 3, rowY, lid])] : []),
    ...(withHolder ? holderUp([leftX, behindRow, 0]) : []),
    ...(withSkid && (wideOf || !withHolder) ? [skidUp([wideOf ? across / 2 + 3 : 0, behindRow, 0])] : []),
  ]);
  const second = long + 6 + 2 * skid.r <= bed.y ? [lidDown([0, -skid.r - 3, lid]), skidUp([0, long / 2 + 3, 0])] : [lidDown([-skid.r - 3, 0, lid]), skidUp([across / 2 + 3, 0, 0])];
  const plates = [flat([baseAt([0, 0, 0])]), flat(second), ...(held === null ? [] : [flat(holderUp([0, 0, 0]))])];

  const servoShape = (s: 1 | -1): Shape => {
    const out = (from: number, wide: number): number => s * (from + wide / 2 - motorWide / 2);
    const nose = s === 1 ? motorWide / 2 : -motorWide / 2;
    const shaftY = axleY - motorY;
    const turn: Vec = [0, s * 90, 0];
    return join(
      box([motorWide, motorLong, motorThick], [0, 0, 0]),
      cut(box([servo.ear, ears, motorThick], [out(behind, servo.ear), 0, 0]), ...signs.map((end) => tall(1.1, 8, [out(behind, servo.ear) - 4, (end * (motorLong + ears)) / 4, motorThick / 2], [0, 90, 0]))),
      tall(Math.min(servo.gearR, motorThick / 2), servo.gear, [nose, shaftY, motorThick / 2], turn),
      tall(servo.shaftR, servo.gear + servo.shaft, [nose, shaftY, motorThick / 2], turn),
    );
  };
  const wheelShape = (s: 1 | -1): Shape => cut(tall(wheel / 2, tread, [s === 1 ? -tread / 2 : tread / 2, 0, 0], [0, s * 90, 0]), tall(servo.shaftR + 0.1, tread + 2, [-tread / 2 - 1, 0, 0], [0, 90, 0]));
  const inside: Part[] = [
    part("board", "Breadboard", "white", [boardX, boardY, floor], box([...under], [0, 0, 0]), "Joins the wires, with nothing soldered."),
    part("pico", "Pico", "green", [boardX - under[0] / 2 + picoSize[0] / 2, boardY, floor + under[2] + standing.header], box([...picoSize], [0, 0, 0]), "Hears the hub over Wi-Fi and tells each motor how fast to turn."),
    ...motors.flatMap((one, index): Part[] => {
      const s = signs[index] as 1 | -1;
      return [
        part(`motor-${one.side}`, `${s === 1 ? "Left" : "Right"} motor`, "blue", one.at, servoShape(s), `Turns the ${one.side} wheel, faster or slower, either way.`),
        part(`wheel-${one.side}`, `${s === 1 ? "Left" : "Right"} wheel`, "black", one.wheelAt, wheelShape(s), "Pulls the robot along. Turning one faster than the other steers it."),
      ];
    }),
    part("pack-motor", "Motors' batteries", "black", (packs[0] as RobotBody["packs"][number]).at, box(pack, [0, 0, 0]), "Four AA cells, for the motors and nothing else."),
    part("pack-pico", "Pico's batteries", "purple", (packs[1] as RobotBody["packs"][number]).at, box(cells, [0, 0, 0]), "Three AA cells for the Pico, through its USB socket."),
    ...(phone === null ? [] : [part("phone", "Phone", "black", phone.at, box(phoneSize, [0, 0, 0]), "Its back camera is the robot's eyes.")]),
  ];
  const look = flat([baseAt([0, 0, 0]), part("lid", "Lid", "orange", [0, 0, topAt], top, words.lid), part("skid", "Skid", "black", [0, skidY, 0], skidMade, words.skid, [180, 0, 0]), ...holderUp([0, holderY, outside[2]]), ...inside]);
  return { design, plates, plateNames: ["body", "lid and skid", ...(held === null ? [] : ["phone holder"])], look, face: [], inside: { board: [boardX, boardY], top: topAt, wall: inX / 2 }, outside, robot };
}
