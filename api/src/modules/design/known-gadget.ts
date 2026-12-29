import type { KnownPart } from "./known.js";

export const gadgetParts: readonly KnownPart[] = [
  {
    id: "spacer",
    title: "Spacer",
    names: ["spacer", "standoff", "stand off"],
    group: "gadget",
    about: "A round tube that holds two things apart with a screw through it.",
    print: "Stands on its end, no supports.",
    scad: `height = 10;
hole = 3.4;
width = 8;

outside = max(width, hole + 2.4);

difference() {
  cylinder(d = outside, h = height, $fn = 48);
  translate([0, 0, -1]) cylinder(d = hole, h = height + 2, $fn = 48);
}
`,
    sizes: [
      { name: "height", label: "Height", value: 10, min: 2, max: 80, step: 0.5, unit: "mm", way: "height", words: ["tall", "high", "height", "long", "length", "deep", "depth", "thick", "thickness"], ask: "How tall should the spacer be?" },
      { name: "hole", label: "Screw hole", value: 3.4, min: 1.6, max: 12, step: 0.1, unit: "mm", way: "hole", words: ["hole", "screw", "bore", "inside"], ask: "What screw goes through it, like M3?", screw: true },
      { name: "width", label: "Width", value: 8, min: 4, max: 40, step: 0.5, unit: "mm", way: "diameter", words: ["wide", "width", "diameter", "across", "outside"], ask: null },
    ],
  },
  {
    id: "knob",
    title: "Knob",
    names: ["knob", "dial knob", "control knob", "potentiometer knob"],
    group: "gadget",
    about: "A grippy knob that pushes onto a round or D-shaped shaft, with a ridge down one side that shows where it points.",
    print: "Prints with its face on the bed and the shaft hole up, no supports.",
    scad: `shaft = 6;
flat = 4.5;
width = 25;
height = 15;
fit = 0.2;

bore = shaft + fit;
across = min(bore, (flat > 0 ? max(flat, shaft * 0.5) : shaft) + fit);
body = max(width, bore + 8);
grips = max(8, round(body * 0.6));

module shaft(d, across) {
  intersection() {
    circle(d = d, $fn = 64);
    translate([-d, -d]) square([2 * d, d / 2 + across]);
  }
}

module grip() {
  difference() {
    circle(d = body, $fn = 96);
    for (i = [1 : grips - 1]) rotate(90 + i * 360 / grips) translate([body / 2 + body * 0.03, 0]) circle(d = body * 0.1, $fn = 20);
  }
  translate([0, body / 2 - 0.6]) polygon([[-1.6, -0.6], [1.6, -0.6], [0, 2]]);
}

difference() {
  linear_extrude(height) grip();
  translate([0, 0, 2.4]) linear_extrude(height) shaft(bore, across);
}
`,
    sizes: [
      { name: "shaft", label: "Shaft", value: 6, min: 2, max: 12, step: 0.1, unit: "mm", way: "diameter", words: ["shaft", "spindle", "stem"], ask: "How thick is the shaft it goes on?", fits: true },
      { name: "flat", label: "Shaft across its flat side, 0 if round", value: 4.5, min: 0, max: 12, step: 0.1, unit: "mm", way: "other", words: ["flat", "flat side", "across the flat"], ask: "How thick is the shaft across its flat side, or 0 if it's round?", fits: true },
      { name: "width", label: "Width", value: 25, min: 10, max: 60, step: 0.5, unit: "mm", way: "diameter", words: ["wide", "width", "diameter", "across", "big"], ask: "How wide should the knob be?" },
      { name: "height", label: "Height", value: 15, min: 8, max: 40, step: 0.5, unit: "mm", way: "height", words: ["tall", "high", "height", "deep", "depth", "long", "length", "thick"], ask: null },
      { name: "fit", label: "Extra room round the shaft", value: 0.2, min: 0, max: 0.8, step: 0.05, unit: "mm", way: "gap", words: ["fit", "loose", "room", "clearance"], ask: null },
    ],
  },
  {
    id: "cable-clip",
    title: "Cable clip",
    names: ["cable clip", "wire clip", "cable clamp", "cable holder"],
    group: "gadget",
    about: "A clip that holds a cable, or a few side by side, flat against something with one screw.",
    print: "Prints on its side, no supports.",
    scad: `cable = 5;
count = 1;
width = 10;
wall = 2.4;
hole = 3.4;

module drop(d, l) {
  rotate([-90, 0, 0]) rotate([0, 0, 180]) linear_extrude(l) union() {
    circle(d = d, $fn = 48);
    intersection() {
      rotate(45) square(d / 2);
      translate([-d, 0]) square([2 * d, d]);
    }
  }
}

inside = cable + 0.4;
row = (count - 1) * cable;
depth = max(width, 2 * hole + 2.4);
tab = 2 * hole + 4;
start = row + inside / 2 + wall;

translate([-(start + tab - inside / 2 - wall) / 2, -inside / 2, 0]) difference() {
  linear_extrude(depth) difference() {
    union() {
      hull() for (x = [0, row]) translate([x, inside / 2]) circle(d = inside + 2 * wall, $fn = 64);
      translate([-inside / 2 - wall, 0]) square([row + inside + 2 * wall, inside / 2]);
      translate([row, 0]) square([inside / 2 + wall + tab, wall]);
    }
    hull() for (x = [0, row]) translate([x, inside / 2]) circle(d = inside, $fn = 64);
    translate([-inside / 2, -inside - wall]) square([row + inside, 1.5 * inside + wall]);
    translate([-inside - 2 * wall, -inside - 2 * wall]) square([row + 2 * inside + 4 * wall + tab, inside + 2 * wall]);
  }
  translate([start + tab / 2, -1, depth / 2]) drop(hole, wall + 2);
}
`,
    sizes: [
      { name: "cable", label: "Cable thickness", value: 5, min: 2, max: 20, step: 0.5, unit: "mm", way: "diameter", words: ["cable", "wire", "thick", "thickness", "diameter"], ask: "How thick is the cable?", fits: true },
      { name: "count", label: "Cables side by side", value: 1, min: 1, max: 6, step: 1, unit: "", way: "count", words: ["cables", "wires", "side by side"], ask: null },
      { name: "width", label: "Width along the cable", value: 10, min: 5, max: 40, step: 0.5, unit: "mm", way: "width", words: ["wide", "width", "long", "length"], ask: null },
      { name: "wall", label: "Wall", value: 2.4, min: 1.6, max: 6, step: 0.2, unit: "mm", way: "thickness", words: ["wall", "walls"], ask: null },
      { name: "hole", label: "Screw hole", value: 3.4, min: 2, max: 8, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: "What screw holds the clip down, like M3?", screw: true },
    ],
  },
  {
    id: "screen-frame",
    title: "Screen frame",
    names: ["screen frame", "panel frame", "display frame", "screen bezel", "bezel", "screen surround"],
    group: "gadget",
    about: "A frame that sits over a small screen or panel, with a pocket behind for its board and a screw hole in each corner.",
    print: "Prints face down, no supports.",
    scad: `width = 28;
height = 22;
depth = 4;
lip = 2.5;
rim = 8;
hole = 3.4;

front = 2;
room = 0.6;
edge = max(rim, hole + 3.2);
cover = min(lip, min(width, height) / 2 - 3);
wide = width + room + 2 * edge;
high = height + room + 2 * edge;

module block(w, h, r) {
  offset(r = r, $fn = 48) square([w - 2 * r, h - 2 * r], center = true);
}

module plate(w, h, r) {
  difference() {
    block(wide, high, 3);
    block(w, h, r);
    for (x = [-1, 1], y = [-1, 1]) translate([x * (wide - edge) / 2, y * (high - edge) / 2]) circle(d = hole, $fn = 48);
  }
}

difference() {
  linear_extrude(front + depth) plate(width - 2 * cover, height - 2 * cover, 0.5);
  translate([0, 0, front]) linear_extrude(depth + 1) square([width + room, height + room], center = true);
}
`,
    sizes: [
      { name: "width", label: "Board width", value: 28, min: 10, max: 180, step: 0.5, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: "How wide is the screen's whole board?", fits: true },
      { name: "height", label: "Board height", value: 22, min: 10, max: 180, step: 0.5, unit: "mm", way: "length", words: ["tall", "high", "height", "long", "length"], ask: "How tall is the screen's whole board?", fits: true },
      { name: "depth", label: "Pocket depth", value: 4, min: 1, max: 30, step: 0.5, unit: "mm", way: "height", words: ["deep", "depth", "thick", "thickness", "pocket"], ask: null },
      { name: "lip", label: "How far it covers the board's edge", value: 2.5, min: 1, max: 20, step: 0.5, unit: "mm", way: "other", words: ["lip", "edge", "overlap", "cover"], ask: null },
      { name: "rim", label: "Rim width", value: 8, min: 2, max: 30, step: 0.5, unit: "mm", way: "thickness", words: ["rim", "border", "frame", "surround"], ask: null },
      { name: "hole", label: "Screw hole", value: 3.4, min: 2, max: 8, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: null, screw: true },
    ],
  },
  {
    id: "box",
    title: "Box",
    names: ["box", "project case", "project box", "box with a lid", "enclosure"],
    group: "gadget",
    about: "A box with rounded corners and a lid that pushes in.",
    print: "Prints as two pieces side by side, no supports.",
    scad: `length = 80;
width = 50;
height = 30;
wall = 2;
fit = 0.2;

long = length + 2 * wall;
wide = width + 2 * wall;
lip = min(5, height / 2);
between = 6;

module block(l, w, r) {
  offset(r = r, $fn = 48) square([l - 2 * r, w - 2 * r], center = true);
}

translate([0, -(wide + between) / 2, 0]) difference() {
  linear_extrude(height + wall) block(long, wide, 2 + wall);
  translate([0, 0, wall]) linear_extrude(height + 1) block(length, width, 2);
}

translate([0, (wide + between) / 2, 0]) {
  linear_extrude(wall) block(long, wide, 2 + wall);
  translate([0, 0, wall - 0.01]) linear_extrude(lip + 0.01) difference() {
    block(length - 2 * fit, width - 2 * fit, 2);
    block(length - 2 * fit - 3.2, width - 2 * fit - 3.2, 1);
  }
}
`,
    sizes: [
      { name: "length", label: "Length inside", value: 80, min: 15, max: 200, step: 1, unit: "mm", way: "length", words: ["long", "length"], ask: "How long should the box be inside?" },
      { name: "width", label: "Width inside", value: 50, min: 15, max: 110, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: "How wide should it be inside?" },
      { name: "height", label: "Height inside", value: 30, min: 8, max: 150, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "deep", "depth"], ask: "How deep should it be inside?" },
      { name: "wall", label: "Wall", value: 2, min: 1.2, max: 4, step: 0.2, unit: "mm", way: "thickness", words: ["wall", "walls", "thick", "thickness"], ask: null },
      { name: "fit", label: "Gap round the lid's lip", value: 0.2, min: 0, max: 0.8, step: 0.05, unit: "mm", way: "gap", words: ["fit", "loose", "gap", "clearance"], ask: null },
    ],
  },
  {
    id: "foot",
    title: "Foot",
    names: ["foot", "corner foot", "box foot", "screw on foot", "rubber foot"],
    group: "gadget",
    about: "A round foot for the corner of a box, with the screw's head sunk inside so it never touches the desk.",
    print: "Prints with its wide side down, no supports.",
    scad: `height = 10;
width = 20;
hole = 3.4;
head = 7;

sunk = max(head, hole + 1.5);
base = max(width, (sunk + 3) / 0.8);
under = min(3, height / 2);

difference() {
  cylinder(d1 = base, d2 = base * 0.8, h = height, $fn = 96);
  translate([0, 0, -1]) cylinder(d = hole, h = height + 2, $fn = 48);
  translate([0, 0, under]) cylinder(d = sunk, h = height, $fn = 48);
}
`,
    sizes: [
      { name: "height", label: "Height", value: 10, min: 5, max: 50, step: 0.5, unit: "mm", way: "height", words: ["tall", "high", "height", "long", "length", "deep", "depth", "thick"], ask: "How tall should the foot be?" },
      { name: "width", label: "Width", value: 20, min: 10, max: 60, step: 0.5, unit: "mm", way: "diameter", words: ["wide", "width", "diameter", "across"], ask: null },
      { name: "hole", label: "Screw hole", value: 3.4, min: 2, max: 8, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: "What screw holds the foot on, like M3?", screw: true },
      { name: "head", label: "Room for the screw's head", value: 7, min: 3, max: 18, step: 0.5, unit: "mm", way: "diameter", words: ["head", "screw head"], ask: null },
    ],
  },
];
