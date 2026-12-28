import type { Num, Shape, Vec } from "./model.js";
import { at, bite, box, cut, cyl, grooves, join, prism, ring, star, wheel } from "./rover-wheel.js";

export const motors = ["FS90R turning servo", "yellow TT gear motor", "N20 gear motor", "28BYJ-48 stepper"] as const;

export const seat = { in: 60, thick: 4, out: 64, axle: 30, wide: 67.2, tall: 29.8 } as const;
export const strip = 200;

export const film = (motor: number, ...shapes: Shape[]): Shape => at(join(...shapes), [`${strip}*(motor-${motor})`, 0, 0]);
export const chosen = (window: Vec, place: Vec, ...films: Shape[]): Shape => ({ kind: "meet", of: [box(window, place), join(...films)] });

export const each = (blank: Shape): Shape => ({ kind: "repeat", of: blank, count: motors.length, step: [-strip, 0, 0], at: [`${strip}*(motor-1)`, 0, 0] });

const doubleD = (r: Num, across: Num, h: Num, z: Num): Shape => ({ kind: "meet", of: [cyl(r, h), box([across, 12, h])], at: [0, 0, z] });
const oneD = (r: number, flat: number, h: Num, z: Num): Shape => ({ kind: "meet", of: [cyl(r, h), box([12, 12, h], [flat - r - 6, 0, 0])], at: [0, 0, z] });

export function motorBody(whole = true): Shape {
  const when = (...of: Shape[]): Shape[] => (whole ? of : []);
  return chosen(
    [32, 72, 42],
    [0, 20, -27.5],
    film(1, box([12.5, 23.2, 23.4], [0, 5.5, -19]), box([12.5, 32.6, 2.5], [0, 5.3, -2.5]), ...when(cyl(5.9, 4.3, [0, 0, 4.4])), cyl(2.25, 7.3, [0, 0, 4.4])),
    film(2, box([22.4, 37, 18.6], [0, 7.3, -18.6]), box([20, 28.2, 15.4], [0, 39.9, -17]), ...when(box([5, 4.8, 2.8], [0, -13.6, -10.7])), whole ? doubleD(2.7, 3.7, 9.3, 0) : cyl(2.7, 9.3)),
    film(3, box([10, 12, 24.9], [0, 0, -22.9]), whole ? oneD(1.5, 2.5, 10, 2) : cyl(1.5, 10, [0, 0, 2])),
    film(4, cyl(14, 19, [0, 8, -19]), box([7, 42, 1], [0, 8, -1]), ...when(box([14.6, 17, 16], [0, 16.5, -16]), cyl(4.5, 1.5), cyl(2.5, 4)), whole ? doubleD(2.5, 3, 10, 0) : cyl(2.5, 10)),
  );
}

export function motorPlate(whole = true): Shape {
  const blank = box([seat.tall, seat.wide, seat.thick]);
  const when = (...of: Shape[]): Shape[] => (whole ? of : []);
  return cut(
    whole ? chosen([seat.tall, seat.wide, `${seat.thick}+20*max(0, 1-max(motor-3, 3-motor))`], [0, 0, 0], each(blank), film(3, box([15.1, 17.1, 20], [0, 0, 4]))) : blank,
    film(1, box([13, 23.8, 6], [0, -5.5, -1]), ...when(cyl(0.75, 6, [0, 8.7, -1]), cyl(0.75, 6, [0, -19, -1]))),
    film(2, cyl(7.3, 6, [0, 0, -1]), ...when(box([3.4, 4.4, 6], [8.8, -20.2, -1]), box([3.4, 4.4, 6], [-8.8, -20.2, -1]))),
    film(3, box([10.3, 12.3, 30], [0, 0, 2]), cyl(4.5, 6, [0, 0, -1]), ...when(box([30, 2, 30], [0, 0, 7]), cut(box([18, 20, 4], [0, 0, 14]), box([12.7, 14.7, 6], [0, 0, 13])))),
    film(4, cyl(6.2, 6, [0, 0, -1]), ...when(cyl(1.45, 6, [0, 9.5, -1]), cyl(1.45, 6, [0, -25.5, -1]))),
  );
}

export const hub = { r: 15.5, thick: 4.6 } as const;

export function motorCap(): Shape {
  return cut(
    chosen([60, 60, 20], [0, 0, 0], each(join(cyl(wheel.post, wheel.cap), cyl(hub.r, hub.thick))), film(2, cyl(6.5, 12.7)), film(3, cyl(3.8, 10.2)), film(4, cyl(5.5, 11.2))),
    ...star(20, 1, bite),
    grooves(0),
    film(1, cyl(1.2, 9, [0, 0, -1]), cyl("spline/2", 9, [0, 0, 1.8]), cyl(6.6, 9, [0, 0, 4.4])),
    film(2, cyl(1.2, 9, [0, 0, -1]), cyl(2.6, 3.7, [0, 0, -1]), doubleD(2.8, 3.85, 20, 4.2)),
    film(3, oneD(1.55, 2.6, 20, 1.5)),
    film(4, doubleD(2.58, 3.12, 20, 3.5), cyl(2.62, 20, [0, 0, 9.5])),
  );
}
