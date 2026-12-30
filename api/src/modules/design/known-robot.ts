import type { KnownPart } from "./known.js";

export const robotParts: readonly KnownPart[] = [
  {
    id: "wheel",
    title: "Wheel",
    names: ["wheel", "robot wheel", "plain wheel"],
    group: "robot",
    about: "A plain spoked wheel that pushes onto a round or D-shaped axle.",
    print: "Prints flat, no supports.",
    scad: `axle = 5;
flat = 0;
diameter = 60;
width = 10;
spokes = 5;
fit = 0.2;

bore = axle + fit;
across = min(bore, (flat > 0 ? max(flat, axle * 0.5) : axle) + fit);
hub = bore + 6;
rim = max(3, diameter * 0.06);
inner = diameter - 2 * rim;
bar = max(2.4, diameter * 0.06);

module shaft(d, across) {
  intersection() {
    circle(d = d, $fn = 64);
    translate([-d, -d]) square([2 * d, d / 2 + across]);
  }
}

linear_extrude(width) difference() {
  circle(d = diameter, $fn = 128);
  if (inner > hub + 6) difference() {
    circle(d = inner, $fn = 128);
    circle(d = hub, $fn = 64);
    for (i = [0 : spokes - 1]) rotate(i * 360 / spokes) translate([0, -bar / 2]) square([inner, bar]);
  }
  shaft(bore, across);
}
`,
    sizes: [
      { name: "axle", label: "Axle", value: 5, min: 1.5, max: 12, step: 0.1, unit: "mm", way: "diameter", words: ["axle", "shaft", "spindle", "hole"], ask: "How thick is the axle?", fits: true },
      { name: "flat", label: "Axle across its flat side, 0 if round", value: 0, min: 0, max: 12, step: 0.1, unit: "mm", way: "other", words: ["flat", "flat side", "across the flat"], ask: "How thick is the axle across its flat side, or 0 if it's round?", fits: true },
      { name: "diameter", label: "Diameter", value: 60, min: 25, max: 200, step: 1, unit: "mm", way: "diameter", words: ["diameter", "across", "tall", "high", "height", "big"], ask: "How big across should the wheel be?" },
      { name: "width", label: "Width", value: 10, min: 4, max: 50, step: 0.5, unit: "mm", way: "width", words: ["wide", "width", "thick", "thickness", "deep", "depth"], ask: null },
      { name: "spokes", label: "Spokes", value: 5, min: 3, max: 12, step: 1, unit: "", way: "count", words: ["spokes", "spoke"], ask: null },
      { name: "fit", label: "Extra room round the axle", value: 0.2, min: 0, max: 0.8, step: 0.05, unit: "mm", way: "gap", words: ["fit", "loose", "room", "clearance"], ask: null },
    ],
  },
  {
    id: "l-bracket",
    title: "L bracket",
    names: ["l bracket", "angle bracket", "corner bracket", "sensor bracket", "sensor holder", "sensor mount", "bracket"],
    group: "robot",
    about: "A small right-angle bracket that holds a sensor upright or joins two flat pieces.",
    print: "Prints on its side, which makes the corner strongest, no supports.",
    scad: `height = 30;
length = 25;
width = 15;
thick = 3;
hole = 3.4;
count = 2;

module drop(d, l) {
  rotate([-90, 0, 0]) rotate([0, 0, 180]) linear_extrude(l) union() {
    circle(d = d, $fn = 48);
    intersection() {
      rotate(45) square(d / 2);
      translate([-d, 0]) square([2 * d, d]);
    }
  }
}

depth = max(width, 1.5 * hole + 2.4);

module holes(side) {
  room = side - thick - 2;
  many = max(1, min(count, floor(room / (hole + 2.4))));
  for (i = [0 : many - 1]) translate([thick + 2 + room * (i + 0.5) / many, -1, depth / 2]) drop(hole, thick + 4);
}

translate([-length / 2, -height / 2, 0]) difference() {
  linear_extrude(depth) offset(r = -2, $fn = 32) offset(r = 2, $fn = 32) {
    square([length, thick]);
    square([thick, height]);
  }
  holes(length);
  mirror([1, -1, 0]) holes(height);
}
`,
    sizes: [
      { name: "height", label: "Height of the upright side", value: 30, min: 18, max: 150, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "up"], ask: "How tall should the upright side be?" },
      { name: "length", label: "Length of the foot", value: 25, min: 18, max: 150, step: 1, unit: "mm", way: "length", words: ["long", "length", "deep", "depth", "foot"], ask: "How long should the foot of it be?" },
      { name: "width", label: "Width", value: 15, min: 6, max: 80, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: null },
      { name: "thick", label: "Thickness", value: 3, min: 2, max: 6, step: 0.5, unit: "mm", way: "thickness", words: ["thick", "thickness", "wall"], ask: null },
      { name: "hole", label: "Screw hole", value: 3.4, min: 2, max: 6, step: 0.1, unit: "mm", way: "hole", words: ["hole", "screw", "screws"], ask: "What screw goes through it, like M3?", screw: true },
      { name: "count", label: "Holes in each side", value: 2, min: 1, max: 6, step: 1, unit: "", way: "count", words: ["holes", "holes each", "holes in each side", "each side"], ask: null },
    ],
  },
  {
    id: "skid",
    title: "Robot foot",
    names: ["robot foot", "skid", "glide", "robot skid"],
    group: "robot",
    about: "A smooth round-ended foot that slides along the floor and holds up the end of a robot with no wheel.",
    print: "Prints with its flat side down, no supports.",
    scad: `height = 25;
width = 14;
hole = 3.4;

base = 3;
ear = 2 * hole + 4;
apart = width + ear;
dome = min(width / 2, height - base);

linear_extrude(base) difference() {
  hull() for (x = [-1, 1]) translate([x * apart / 2, 0]) circle(d = ear, $fn = 48);
  for (x = [-1, 1]) translate([x * apart / 2, 0]) circle(d = hole, $fn = 48);
}
rotate_extrude($fn = 48) polygon(concat([[0, 0], [width / 2, 0]], [for (a = [0 : 10 : 80]) [width / 2 * cos(a), height - dome + dome * sin(a)]], [[0, height]]));
`,
    sizes: [
      { name: "height", label: "Height", value: 25, min: 8, max: 100, step: 0.5, unit: "mm", way: "height", words: ["tall", "high", "height", "long", "length", "deep", "depth"], ask: "How high is the robot's underside off the floor?", fits: true },
      { name: "width", label: "Width of the post", value: 14, min: 8, max: 40, step: 0.5, unit: "mm", way: "diameter", words: ["wide", "width", "diameter", "across", "thick"], ask: null },
      { name: "hole", label: "Screw hole", value: 3.4, min: 2, max: 8, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: "What screw holds the robot foot on, like M3?", screw: true },
    ],
  },
];
