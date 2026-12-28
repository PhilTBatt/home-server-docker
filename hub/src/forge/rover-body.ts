import type { Num, Shape, Vec } from "./model.js";
import { seat } from "./rover-motors.js";
import { box, cut, cyl, join, prism } from "./rover-wheel.js";

export const middle = 80;
export const facing = { left: 60, right: -60, back: 180 } as const;
export const low = 12.6;
export const floor = 2.4;
export const wall = 2.4;
export const split = 45;
export const deckAt = 45.2;
export const roofAt = 88;
export const archTop = 68;
export const front = { x: 46, z: 67, lean: 15 } as const;
export const lobe = { foot: 84, top: 62 } as const;
export const waist = { foot: 64, top: 52, back: 62 } as const;
export const sensor = { x: 64, reach: 15, z: 51, tilt: 10, under: 44.6 } as const;
export const battery = { long: 64, wide: 59.5, x: -2 } as const;
export const sunk = { boss: 2.6, head: 3.2 } as const;
export const shelved = { breadboard: -32.9, cells: 19.4 } as const;

export type Spot = [number, number];
const rad = (degrees: number): number => (degrees * Math.PI) / 180;
export const two = (value: number): number => Math.round(value * 100) / 100;
export const out = (turn: number, far: number, side = 0): Spot => [two(far * Math.cos(rad(turn)) - side * Math.sin(rad(turn))), two(far * Math.sin(rad(turn)) + side * Math.cos(rad(turn)))];
export const bothSides = (outline: Spot[]): Spot[] => [...outline, ...[...outline].reverse().map(([x, y]) => [x, -y] as Spot)];
export const acrossY = (outline: [Num, Num][], wide: number, middleAt = 0): Shape => prism(outline, wide, [0, middleAt + wide / 2, 0], [90, 0, 0]);
export const acrossX = (outline: [Num, Num][], from: number, long: number): Shape => prism(outline, long, [from, 0, 0], [90, 0, 90]);
export const turned = (turn: number, ...of: Shape[]): Shape => ({ ...join(...of), turn: [0, 0, turn] });
const meet = (...of: Shape[]): Shape => ({ kind: "meet", of });
export const block = (x: Spot, y: Spot, z: Spot): Shape => box([two(x[1] - x[0]), two(y[1] - y[0]), two(z[1] - z[0])], [two((x[0] + x[1]) / 2), two((y[0] + y[1]) / 2), z[0]]);
const either = (s: 1 | -1, a: number, b: number): Spot => (s === 1 ? [a, b] : [-b, -a]);
const signs = [1, -1] as const;
const lobes = [120, -120] as const;
const wheels = [60, -60, 180] as const;
const everyWheel = (of: Shape): Shape => ({ kind: "ring", of, count: 3, around: "z", turn: [0, 0, 60] });

export const pillars: readonly Spot[] = [out(120, 52.5), out(-120, 52.5), [40, 26], [40, -26]];
const under = pillars.filter(([x]) => x > 0);
export const pegs: { foot: number; at: readonly Spot[] } = { foot: 30.2, at: bothSides([[18, 18], [-22, 18]]) };
export const doorBolts: readonly Spot[] = [[40, 26], [40, -26], [-39, 25], [-39, -25]];
export const hullBolts: readonly Spot[] = [out(120, 88, 22), out(120, 88, -22), out(-120, 88, 22), out(-120, 88, -22), out(60, 75, -40.5), out(-60, 75, 40.5)];
export const roofBolts: readonly Spot[] = [out(120, 54.6, 18), out(120, 54.6, -18), out(-120, 54.6, 18), out(-120, 54.6, -18)];
export const hoodBolts: readonly Spot[] = [out(60, 70, -4), out(60, 84, 6), out(-60, 70, 4), out(-60, 84, -6)];
export const panelBolts: readonly Spot[] = [[22, 9], [-22, 9], [22, 33], [-22, 33]];
export const holderBolts: readonly Spot[] = [[-30, 83], [30, 83]];

export function plan(shrink = 0): Spot[] {
  const edge = 94 - shrink;
  const s = two(shrink * 0.5);
  return bothSides([[97 - shrink, 24 - s], out(60, edge, s - 34), out(60, edge, 34 - s), out(120, 92 - shrink, s - 28), out(120, 92 - shrink, 28 - s), [-edge, 34 - s]]);
}

const fromSide = (d: number): Spot[] => [[-82 + d, 0], [76 - d, 0], [97 - d, 27], [97 - d, 90], [-94 + d, 90], [-94 + d, 28]];
const fromFront = (d: number): Spot[] => [[-78 + d, 0], [78 - d, 0], [100 - d, 34], [100 - d, 90], [-100 + d, 90], [-100 + d, 34]];
const tubHull = (d: number, from: number, to: number): Shape => meet(prism(plan(d), two(to - from), [0, 0, from]), acrossY(fromSide(d), 220), acrossX(fromFront(d), -110, 220));

export function tub(whole = true): Shape {
  const top = low + floor;
  const sides = signs.flatMap((s) => [
    block([59.5, 100], either(s, 34, 34 + wall), [low, split]),
    block([seat.out + 0.2, 66.2], either(s, 31.8, 35), [low, split]),
    block([57.2, seat.in - 0.2], either(s, 23.6, 34), [low, 18]),
  ]);
  const noseSide = signs.map((s) => turned(s * 60, block([57.2, seat.in - 0.2], either(s === 1 ? -1 : 1, 30, 35), [low, split]), block([57.2, 63], either(s === 1 ? -1 : 1, 34, 34 + wall), [low, split])));
  const posts = lobes.map((turn) => turned(turn, ...signs.map((s) => block([80, 91], either(s, 17, 27), [low, split]))));
  const fronts = signs.map((s) => turned(s * 60, block([70, 80], either(s === 1 ? -1 : 1, 36, 45), [low, split])));
  const post = (side: number): Spot[] => [[-side, low], [-2.3, low], [-2.3, top + 6], [4.5, top + 12.8], [4.5, top + 15.6], [-side, top + 15.6]];
  const servo = [acrossX(post(5.6), sensor.x + 6.5, 4.6), acrossX(post(8), sensor.x - 26, 8.7)];
  return cut(
    join(
      cut(tubHull(0, low, split), tubHull(wall, top, split + 1), everyWheel(block([seat.in - 0.2, 130], [-34, 34], [0, 90]))),
      meet(tubHull(0, low, split), join(everyWheel(join(block([seat.in - 0.4, 66.2], [-35, 35], [low, top]), ...sides)), ...(whole ? [...posts, ...fronts, ...noseSide] : []), ...servo)),
      ...pillars.map(([x, y]) => cyl(4, two(deckAt - low - 1 - (x > 0 ? sunk.boss : 0)), [x, y, low + 1])),
      ...doorBolts.slice(2).map(([x, y]) => cyl(4, 4.9, [x, y, low + 1])),
    ),
    box([battery.long, battery.wide, 9], [battery.x, 0, low - 2]),
    ...(whole ? pillars.map(([x, y]) => cyl(1.45, 14, [x, y, two(deckAt - 13)])) : []),
    ...(whole ? [...doorBolts.map(([x, y]) => cyl(1.45, 12, [x, y, low - 1])), ...hullBolts.map(([x, y]) => cyl(1.45, 13, [x, y, split - 12])), ...[8.6, -19.4].map((x) => cyl(0.9, 12, [two(sensor.x + x), 0, 20]))] : []),
    block([80.4, 120], [-90, 90], [32, 60]),
    block([51, 120], [-34.8, 34.8], [32, 60]),
  );
}

export function deck(whole = true): Shape {
  const outline = bothSides([[48.2, 40.6], out(60, 59.4, 37), out(120, 73, -27), out(120, 73, 27), out(180, 60.4, -36)]);
  const rib = (s: 1 | -1): Shape => block([57.4, 59.4], either(s, 26.4, 33.6), [deckAt - 3.6, deckAt + 1]);
  return cut(
    join(prism(outline, 3, [0, 0, deckAt]), turned(60, rib(1)), turned(-60, rib(-1)), turned(180, rib(1), rib(-1)), ...(whole ? [...under.map(([x, y]) => cyl(5.4, sunk.boss + 1, [x, y, two(deckAt - sunk.boss)])), ...pegs.at.map(([x, y]) => cyl(3.5, two(deckAt + 1 - pegs.foot), [x, y, pegs.foot]))] : [])),
    ...signs.map((s) => turned(s * 60, block([54, 70], [-12, 12], [deckAt - 1, deckAt + 9]))),
    ...lobes.map((turn) => turned(turn, block([60, 80], [-8, 8], [deckAt - 1, deckAt + 9]), ...(whole ? [{ kind: "repeat", of: block([64, 70], [-24, -21], [deckAt - 1, deckAt + 9]), count: 2, step: [0, 45, 0] } as Shape] : []))),
    ...(whole ? [...pillars.map(([x, y]) => cyl(1.7, 9, [x, y, deckAt - 4])), ...under.map(([x, y]) => cyl(sunk.head, 9, [x, y, two(deckAt + 3 - sunk.head)]))] : []),
  );
}

const slope = (d: number, foot: number, top: number, z: number): number => two(foot - d - ((z - 48) * (foot - top)) / 40);
const frontAt = (z: number, d = 0): number => two(front.x - d - (z - front.z) * Math.tan(rad(front.lean)));
function shellHull(d: number): Shape {
  const thick = two(d * 1.1);
  const across: Spot[] = [[-slope(thick, lobe.foot, lobe.top, 40), 40], [waist.foot - thick, 40], [waist.foot - thick, 48], [slope(thick, waist.foot, waist.top, 90), 90], [-slope(thick, lobe.foot, lobe.top, 90), 90]];
  const along: Spot[] = [[-waist.foot + thick, 40], [frontAt(40, thick), 40], [frontAt(90, thick), 90], [-slope(thick, waist.foot, waist.back, 90), 90], [-waist.foot + thick, 48]];
  return meet(acrossY(along, 220), turned(60, acrossY(across, 220)), turned(-60, acrossY(across, 220)));
}

export const lobeLean = two((Math.atan((lobe.foot - lobe.top) / 40) * 180) / Math.PI);
export const onSlope = (turn: number, far: number, z: number, tilt: number): { at: Vec; turn: Vec } => ({ at: [...out(turn, far), z] as Vec, turn: [two(90 - tilt), 0, 90 + turn] });

export function shell(whole = true): Shape {
  const skirt: Spot[] = bothSides([[51, 22], [51, 31], [63.6, 37.4], out(60, 69.5, -46), out(60, 80.5, -46), out(60, 82, -35), out(60, 94, -34.4), out(60, 94, 34.4), out(120, 92, -28), out(120, 92, 28), [-94, 34.4]]);
  const arch = (d: number): Spot[] => [[-34.4 + d, split - 1], [34.4 - d, split - 1], [34.4 - d, split], [two(12.4 - d * 0.1), archTop - d], [two(d * 0.1 - 12.4), archTop - d], [-34.4 + d, split]];
  const ledges = signs.map((s) => acrossY([[42, 89], [32.2, 89], [41.6, 75.6], [44, 75.6]], 10.5, s * 30.75));
  const rims = lobes.map((turn) => turned(turn, acrossY([[60, 89], [49.8, 89], [slope(1, lobe.foot, lobe.top, 63), 63]], 110)));
  const pads = lobes.map((turn) => turned(turn, acrossY([[82, split], [76, split], [slope(7.5, lobe.foot, lobe.top, 84), 84], [slope(1, lobe.foot, lobe.top, 84), 84]], 56)));
  const outside = meet(block([-110, 110], [-110, 110], [split, roofAt]), join(prism(skirt, 3, [0, 0, split]), shellHull(0), everyWheel(acrossX(arch(0), 57.5, 36.5))));
  return cut(
    outside,
    whole ? cut(shellHull(wall), ...ledges, ...rims, ...pads) : shellHull(wall),
    ...(whole ? [acrossY([[frontAt(split - 1, 1.6), split - 1], [30, split - 1], [30, 75.6], [frontAt(75.6, 2.7), 75.6], [frontAt(73.4, 1.6), 73.4]], 71)] : []),
    everyWheel(acrossX(arch(3.4), waist.foot, 60)),
    ...(whole
      ? [
          ...hullBolts.map(([x, y]) => cyl(1.7, 9, [x, y, split - 1])),
          ...hoodBolts.map(([x, y]) => cyl(1.45, 9, [x, y, archTop - 6])),
          ...roofBolts.map(([x, y]) => cyl(1.45, 9, [x, y, roofAt - 8])),
          ...holderBolts.map(([y, z]) => cyl(1.35, 14, [two(frontAt(z) + 2 * Math.cos(rad(front.lean))), y, two(z + 2 * Math.sin(rad(front.lean)))], [0, -90 - front.lean, 0])),
        ]
      : []),
    block([30, 70], [-17, 17], [split - 1, split + 7.4]),
    ...lobes.map((turn) => ({ ...join(prism([[-17, 11], [17, 11], [17, 19], [5, 31], [-5, 31], [-17, 19]], 20, [0, 0, -10]), ...(whole ? panelBolts.map(([x, y]) => cyl(1.35, 12, [x, y, -11])) : [])), ...onSlope(turn, lobe.foot, 48, lobeLean) })),
  );
}

export function roof(): Shape {
  const outline: Spot[] = bothSides([[36, 30], [30, 42], out(120, 60.5, -27), out(120, 60.5, 34.9)]);
  return cut(
    prism(outline, 2.4, [0, 0, roofAt]),
    { kind: "repeat", of: prism([[-12, -1.4], [12, -1.4], [14.8, 1.4], [-9.2, 1.4]], 9, [-8, -12, roofAt - 1]), count: 5, step: [0, 6, 0] },
    ...roofBolts.map(([x, y]) => cyl(1.7, 9, [x, y, roofAt - 1])),
    block([17, 18.2], [-70, 70], [roofAt + 1.6, 99]),
    block([-37, -35.8], [-70, 70], [roofAt + 1.6, 99]),
  );
}

export function hood(): Shape {
  const outline = bothSides([[94, 13], [87, 27], out(60, 94, -13), out(60, 94, 11), out(60, 88, 13), out(60, 65, 13), out(60, 65, -2), [46.8, 40]]);
  return cut(
    prism(outline, 2.4, [0, 0, archTop]),
    ...hoodBolts.map(([x, y]) => cyl(1.7, 9, [x, y, archTop - 1])),
    cyl(4, 9, [sensor.x, 0, archTop - 1]),
    block([76, 77.2], [-60, 60], [archTop + 1.6, 99]),
    ...signs.map((s) => block([62, 76], either(s, 24, 25.2), [archTop + 1.6, 99])),
  );
}

export function sidePanel(): Shape {
  return cut(prism([[-22, 3], [22, 3], [28, 9], [28, 33], [22, 39], [-22, 39], [-28, 33], [-28, 9]], 2.4), ...panelBolts.map(([x, y]) => cyl(1.7, 9, [x, y, -1])), { kind: "repeat", of: prism([[-14, 14], [-12, 14], [-5, 28], [-7, 28]], 9, [0, 0, 1.6]), count: 4, step: [6, 0, 0] });
}

export function batteryDoor(): Shape {
  const outline: Spot[] = [[46, 24], [38, 32], [-39, 32], [-45, 26]];
  return cut(prism(bothSides(outline), 2.4, [0, 0, two(low - 2.4)]), ...doorBolts.map(([x, y]) => cyl(1.7, 9, [x, y, low - 4])), { kind: "repeat", of: block([-20, 16], [-12.8, -11.2], [low - 9, low - 1.6]), count: 3, step: [0, 12, 0] });
}

export const back = 5;
const deep = `phonethick+${back + 0.6}`;
const half = "phonelong/2+0.5";

export function holder(whole = true): Shape {
  const lip = (long: Num, place: Vec, turn: number): Shape => ({ kind: "wedge", size: [3, long, 3], at: place, turn: [180, 0, turn] });
  return cut(
    join(
      box(["phonelong+9", 38, back], [0, 15, 0]),
      box(["phonelong+9", 4, `${deep}+3`], [0, -2, 0]),
      box([4, 38, `${deep}+3`], [`${half}+2`, 15, 0]),
      box([4, 38, `${deep}+3`], [`0-(${half})-2`, 15, 0]),
      lip("phonelong+2", [0, 1.5, `${deep}+3`], 90),
      lip(34, [`${half}-1.5`, 17, `${deep}+3`], 180),
      lip(34, [`1.5-(${half})`, 17, `${deep}+3`], 0),
    ),
    prism([[-52, 40], [-42, 22], [42, 22], [52, 40]], 9, [0, 0, -1]),
    ...(whole ? holderBolts.map(([y, z]) => join(cyl(1.7, 9, [y, up(z), -1]), cyl(3.2, 9, [y, up(z), 1.8]))) : []),
    box(["phonelong/3", 9, 9], [0, 4.5, `${deep}+0.2`]),
  );
}

const up = (z: number): number => two((z - archTop - 2.4) / Math.cos(rad(front.lean)) - 4);
export const leaning: { at: Vec; turn: Vec } = { at: [two(frontAt(archTop + 2.4) - 4 * Math.sin(rad(front.lean)) + 0.2), 0, two(archTop + 2.4 + 4 * Math.cos(rad(front.lean)))], turn: [90 - front.lean, 0, 90] };

export function phone(): Shape {
  return join({ kind: "extrude", h: "phonethick", round: 8, outline: [["0-phonelong/2", 0], ["phonelong/2", 0], ["phonelong/2", "phonewide"], ["0-phonelong/2", "phonewide"]], at: [0, 0, back + 0.3] });
}

export function lens(): Shape {
  return join({ kind: "extrude", h: 1.4, round: 5, outline: [["phonelong/2-31", "phonewide-30"], ["phonelong/2-7", "phonewide-30"], ["phonelong/2-7", "phonewide-6"], ["phonelong/2-31", "phonewide-6"]], at: [0, 0, `phonethick+${back + 0.3}`] }, cyl(4.5, 1, ["phonelong/2-24", "phonewide-13", `phonethick+${back + 1.7}`]), cyl(4.5, 1, ["phonelong/2-14", "phonewide-23", `phonethick+${back + 1.7}`]));
}

export const eyes = { board: [46.5, 21], apart: 26, can: 16.6, tall: 24, wide: 51.3 } as const;

const slot = (y: number): Shape => ({ kind: "extrude", h: 9, round: eyes.can / 2 - 0.05, outline: [[y - eyes.can / 2, -eyes.can / 2], [y + eyes.can / 2, -eyes.can / 2], [y + eyes.can / 2, 24], [y - eyes.can / 2, 24]], at: [-4, 0, 0], turn: [90, 0, 90] });

export function sensorHead(): Shape {
  const [long, high] = eyes.board;
  const face = cut(
    box([6.8, eyes.wide, eyes.tall], [-1, 0, -eyes.tall / 2]),
    prism(bothSides([[0, long / 2], [-1.9, long / 2], [-4.6, long / 2 - 2.7], [-9, long / 2 - 2.7]]), high + 9, [0, 0, -high / 2]),
    ...signs.map((s) => slot((s * eyes.apart) / 2)),
    box([12, 14, 40], [0, 0, -10.5]),
    box([12, 14, 20], [-6, 0, -26]),
  );
  const arm: Spot[] = bothSides([[12.9, 22], [12.9, eyes.wide / 2], [10, eyes.wide / 2], [1.5, 17], [-6, 9]]);
  return cut(
    join({ ...join(face), at: [sensor.reach, 0, two(sensor.z - sensor.under)], turn: [0, -sensor.tilt, 0] }, cut(prism(arm, 3.6), prism([[14, -23], [5.4, -14.4], [5.4, 14.4], [14, 23]], 9, [0, 0, -1]))),
    cyl(3.8, 9, [0, 0, -1]),
    block([-3.1, 3.1], [-19, 19], [-1, 1.6]),
  );
}

export const headDown: { at: Vec; turn: Vec } = { at: [0, 0, two((sensor.reach * Math.cos(rad(sensor.tilt))) + (sensor.z - sensor.under) * Math.sin(rad(sensor.tilt)) + 2.4)], turn: [0, 90 + sensor.tilt, 0] };

export function sensorBoard(): Shape {
  return { ...join(box([1.6, 45, 20], [-0.8, 0, -10]), box([3.5, 11, 4.5], [1.75, 0, 4.5]), box([1.2, 10.2, 2.5], [0.6, 0, -10]), cyl(8, 12, [0, eyes.apart / 2, 0], [0, 90, 0]), cyl(8, 12, [0, -eyes.apart / 2, 0], [0, 90, 0])), at: [sensor.reach, 0, sensor.z - sensor.under], turn: [0, -sensor.tilt, 0] };
}

export function sweepServo(): Shape {
  const base = low + floor;
  const from = (a: number, b: number): Spot => [sensor.x + a, sensor.x + b];
  return join(block(from(-16.8, 6), [-6.2, 6.2], [base, base + 22.5]), block(from(-21.4, 10.6), [-6, 6], [base + 15.6, base + 18.1]), cyl(5.9, 4, [sensor.x, 0, base + 22.5]), cyl(2.4, 3, [sensor.x, 0, base + 26.5]));
}
