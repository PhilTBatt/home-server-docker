import { cogRing, joined, placed, pot, raised, toothedRing } from "./files-making-shapes.mjs";

const turn = Math.PI * 2;
const arc = (x, y, r, from, to, count = 12) => Array.from({ length: count + 1 }, (_, k) => {
  const angle = ((from + ((to - from) * k) / count) * Math.PI) / 180;
  return [x + Math.cos(angle) * r, y + Math.sin(angle) * r];
});

const vase = () => pot({ count: 80, high: 130, steps: 28, wall: 1.6, twist: (up) => up * 0.9, far: (angle, up) => 30 + 9 * Math.sin(up * Math.PI * 1.15 + 0.35) + 2.6 * Math.cos(angle * 10) });

export const penPot = (width = 84, height = 96, wall = 2.4) => pot({ count: 6, high: height, steps: 1, wall, floor: 2.4, far: () => width / 2 });

const gearSet = () => {
  const high = 9;
  const planet = cogRing(12, 15.5, 3.4, high);
  const far = 28.6;
  return [
    ...cogRing(12, 15.5, 4.2, high),
    ...[0, 1, 2].flatMap((k) => placed(planet, [Math.cos((k / 3) * turn) * far, Math.sin((k / 3) * turn) * far, 0], turn / 24 + (k / 3) * turn)),
    ...toothedRing(36, 51, 44.9, 2.3, high),
  ];
};

const phoneStand = () => {
  const side = [...arc(6, 6, 6, 180, 270), ...arc(90, 6, 6, 270, 360), ...arc(90, 22, 6, 0, 180), [84, 14], [34, 14], [62, 90], ...arc(56, 92, 5, -20, 160), [16, 14], [0, 14]];
  return placed(raised(side, 64), [-45, -45, 0]).map((face) => face.map(([x, y, z]) => [x, z - 32, y + 45]).reverse());
};

const hook = () => raised([[0, 0], [34, 0], ...arc(34, 8, 8, -90, 0), [42, 26], ...arc(38.5, 26, 3.5, 0, 180), [35, 12], ...arc(31, 12, 4, 0, -90), [10, 8], ...arc(10, 12, 4, -90, -180), [6, 60], ...arc(3, 60, 3, 0, 90), [0, 63]], 22);

const comb = () => {
  const slots = [0, 1, 2, 3, 4].flatMap((k) => {
    const middle = 12 + k * 14;
    return [[middle - 2, 22], [middle - 2, 15], ...arc(middle, 9, 4.2, 130, 410, 14), [middle + 2, 15], [middle + 2, 22]];
  });
  return raised([...slots, [80, 22], ...arc(77, 3, 3, 0, -90, 5), ...arc(3, 3, 3, 270, 180, 5), [0, 22]].reverse(), 12);
};

const loaf = (levels, round) => {
  const rings = levels.map(([z, long, wide]) => round.map(([x, y]) => [x * long, y * wide, z]));
  const point = (z) => round.map(() => [0, 0, z]);
  return joined([point(levels[0][0]), ...rings, point(levels.at(-1)[0])]);
};
const tugboat = () => {
  const hull = Array.from({ length: 48 }, (_, k) => {
    const angle = (k / 48) * turn;
    return [Math.cos(angle) > 0 ? Math.cos(angle) : Math.sign(Math.cos(angle)) * Math.abs(Math.cos(angle)) ** 0.35, Math.sin(angle) * (Math.cos(angle) > 0 ? 1 : Math.abs(Math.sin(angle)) ** -0.5 || 1)];
  }).map(([x, y]) => [x, Math.max(-1, Math.min(1, y))]);
  const square = [...arc(0.8, 0.8, 0.2, 0, 90, 4), ...arc(-0.8, 0.8, 0.2, 90, 180, 4), ...arc(-0.8, -0.8, 0.2, 180, 270, 4), ...arc(0.8, -0.8, 0.2, 270, 360, 4)];
  const round = Array.from({ length: 28 }, (_, k) => [Math.cos((k / 28) * turn), Math.sin((k / 28) * turn)]);
  return [
    ...loaf([[0, 24, 11], [4, 27, 14], [16, 33, 16], [18, 33.5, 16.5], [18, 31, 14], [15, 30.5, 13.5]], hull),
    ...placed(loaf([[14.5, 14, 9], [33, 13, 8.5]], square), [-5, 0, 0]),
    ...placed(loaf([[32.5, 16, 11], [34, 17, 12], [36, 16, 11]], square), [-5, 0, 0]),
    ...placed(loaf([[35.5, 4.4, 4.4], [47, 4, 4], [47, 2.6, 2.6], [43, 2.6, 2.6]], round), [-9, 0, 0]),
  ];
};

export const pots = `width = 84; // Across the corners [50:140]
height = 96; // Height [40:160]
wall = 2.4; // Wall [1.2:0.4:5]
module pot() {
  difference() {
    cylinder(d = width, h = height, $fn = 6);
    translate([0, 0, wall]) cylinder(r = width / 2 - wall, h = height, $fn = 6);
  }
}
pot();
`;
const size = (name, label, value, min, max, step) => ({ name, label, value, min, max, step, unit: "mm" });

export const models = () => [
  { title: "Twisted vase", file: "twisted-vase.stl", faces: vase(), colour: [94, 196, 178], days: 3 },
  { title: "Planetary fidget gears", file: "planetary-fidget.stl", faces: gearSet(), colour: [240, 148, 72], days: 8 },
  { title: "Honeycomb pen pot", file: "honeycomb-pen-pot.stl", faces: penPot(), colour: [236, 196, 84], days: 15, request: "A six-sided pen pot for the desk, big enough for scissors", design: { title: "Honeycomb pen pot", scad: pots, params: [size("width", "Across the corners", 84, 50, 140, 1), size("height", "Height", 96, 40, 160, 1), size("wall", "Wall", 2.4, 1.2, 5, 0.4)] } },
  { title: "Tugboat", file: "tugboat.stl", faces: tugboat(), colour: [240, 138, 60], days: 20 },
  { title: "Phone stand", file: "phone-stand.stl", faces: phoneStand(), colour: [120, 162, 236], days: 22 },
  { title: "Headphone hook", file: "headphone-hook.stl", faces: hook(), colour: [222, 110, 118], days: 31 },
  { title: "Cable comb", file: "cable-comb.stl", faces: comb(), colour: [178, 150, 232], days: 47 },
];
