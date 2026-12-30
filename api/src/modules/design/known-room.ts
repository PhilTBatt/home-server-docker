import type { KnownPart } from "./known.js";

export const roomParts: readonly KnownPart[] = [
  {
    id: "wall-hook",
    title: "Hook",
    names: ["wall hook", "hook", "coat hook", "headphone hook", "key hook"],
    group: "room",
    about: "A hook with a flat back and two screw holes, one above the arm and one below.",
    print: "Prints on its side, which makes the arm strongest, no supports.",
    scad: `reach = 30;
height = 70;
width = 18;
thick = 5;
hole = 4.5;

module drop(d, l) {
  rotate([-90, 0, 0]) rotate([0, 0, 180]) linear_extrude(l) union() {
    circle(d = d, $fn = 48);
    intersection() {
      rotate(45) square(d / 2);
      translate([-d, 0]) square([2 * d, d]);
    }
  }
}

depth = max(width, 2 * hole + 2.4);
edge = hole + 2;
arm = height * 0.42;
lip = min(height * 0.28, max(10, reach * 0.5));
end = thick * 1.5 + reach;

module bar(a, b) {
  hull() {
    translate(a) circle(d = thick, $fn = 40);
    translate(b) circle(d = thick, $fn = 40);
  }
}

module side() {
  offset(r = -4, $fn = 48) offset(r = 4, $fn = 48) {
    square([thick, height]);
    bar([thick / 2, arm], [end, arm]);
    bar([end, arm], [end, arm + lip]);
  }
}

translate([-(end + thick / 2) / 2, -height / 2, 0]) difference() {
  linear_extrude(depth) side();
  for (y = [edge, height - edge]) translate([-1, y, depth / 2]) rotate([0, 0, -90]) drop(hole, thick + 10);
}
`,
    sizes: [
      { name: "reach", label: "Room behind the lip", value: 30, min: 10, max: 80, step: 1, unit: "mm", way: "length", words: ["reach", "long", "length", "deep", "depth", "out", "sticks out"], ask: "How much room does the hook need behind its lip?" },
      { name: "height", label: "Height of the back", value: 70, min: 45, max: 150, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height"], ask: null },
      { name: "width", label: "Width", value: 18, min: 8, max: 60, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: "How wide should the hook be?" },
      { name: "thick", label: "Thickness", value: 5, min: 3, max: 8, step: 0.5, unit: "mm", way: "thickness", words: ["thick", "thickness"], ask: null },
      { name: "hole", label: "Screw hole", value: 4.5, min: 2, max: 6, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: null, screw: true },
    ],
  },
  {
    id: "shelf-bracket",
    title: "Shelf bracket",
    names: ["shelf bracket", "shelf support", "shelf holder"],
    group: "room",
    about: "A triangle that holds a shelf up from the wall, with two screw holes into each.",
    print: "Prints lying on its side, no supports.",
    scad: `length = 120;
height = 100;
width = 24;
thick = 5;
hole = 4.5;

module drop(d, l) {
  rotate([-90, 0, 0]) rotate([0, 0, 180]) linear_extrude(l) union() {
    circle(d = d, $fn = 48);
    intersection() {
      rotate(45) square(d / 2);
      translate([-d, 0]) square([2 * d, d]);
    }
  }
}

depth = max(width, thick + 2 * hole + 2.4);
middle = (depth + thick) / 2;
rib = max(12, 2.4 * thick);

module web() {
  polygon([[0, 0], [length, 0], [length, thick], [thick, height], [0, height]]);
}

translate([-length / 2, -height / 2, 0]) difference() {
  union() {
    linear_extrude(thick) difference() {
      web();
      offset(r = 3, $fn = 32) offset(delta = -rib - 3) web();
    }
    cube([length, thick, depth]);
    cube([thick, height, depth]);
  }
  for (at = [0.38, 0.82]) {
    translate([thick + (length - thick) * at, -1, middle]) drop(hole, thick + 2);
    translate([-1, thick + (height - thick) * at, middle]) rotate([0, 0, -90]) drop(hole, thick + 2);
  }
}
`,
    sizes: [
      { name: "length", label: "Length under the shelf", value: 120, min: 50, max: 220, step: 1, unit: "mm", way: "length", words: ["long", "length", "deep", "depth", "out"], ask: "How far should it reach under the shelf?" },
      { name: "height", label: "Height down the wall", value: 100, min: 50, max: 220, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "down"], ask: "How far should it go down the wall?" },
      { name: "width", label: "Width", value: 24, min: 12, max: 60, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: null },
      { name: "thick", label: "Thickness", value: 5, min: 3, max: 10, step: 0.5, unit: "mm", way: "thickness", words: ["thick", "thickness", "wall"], ask: null },
      { name: "hole", label: "Screw hole", value: 4.5, min: 2, max: 8, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: null, screw: true },
    ],
  },
  {
    id: "cable-tidy",
    title: "Cable tidy",
    names: ["cable tidy", "cable comb", "desk cable tidy", "cable organiser", "cable organizer", "wire tidy"],
    group: "room",
    about: "A flat comb that sticks to the edge of a desk with double-sided tape and keeps each cable in its own slot.",
    print: "Prints flat, no supports.",
    scad: `count = 5;
gap = 6;
back = 25;
thick = 4;

tooth = 4;
room = gap + 0.4;
pitch = room + tooth;
wide = count * pitch + tooth;
front = room * 1.5 + 2;
deep = back + front;

translate([-wide / 2, -deep / 2, 0]) linear_extrude(thick) offset(r = 0.9, $fn = 24) offset(delta = -0.9) difference() {
  square([wide, deep]);
  for (i = [0 : count - 1]) translate([tooth + room / 2 + i * pitch, back + room / 2]) {
    circle(d = room, $fn = 48);
    translate([-room * 0.35, 0]) square([room * 0.7, deep]);
  }
}
`,
    sizes: [
      { name: "count", label: "Slots", value: 5, min: 1, max: 12, step: 1, unit: "", way: "count", words: ["slots", "cables", "wires"], ask: "How many cables should it hold?" },
      { name: "gap", label: "Cable thickness", value: 6, min: 3, max: 14, step: 0.5, unit: "mm", way: "gap", words: ["cable", "wire", "slot", "gap", "wide", "width", "diameter"], ask: "How thick is the thickest cable?" },
      { name: "back", label: "Depth of the part that sticks down", value: 25, min: 10, max: 80, step: 1, unit: "mm", way: "length", words: ["deep", "depth", "back", "long", "length"], ask: null },
      { name: "thick", label: "Thickness", value: 4, min: 2, max: 12, step: 0.5, unit: "mm", way: "thickness", words: ["thick", "thickness", "tall", "high", "height"], ask: null },
    ],
  },
  {
    id: "phone-stand",
    title: "Phone stand",
    names: ["phone stand", "phone holder", "phone dock", "mobile stand"],
    group: "room",
    about: "A stand that leans a phone back on a desk, upright or on its side.",
    print: "Prints on its side, no supports.",
    scad: `phone = 12;
width = 60;
height = 90;
angle = 65;
wall = 4;

room = phone + 1;
up = [-cos(angle), sin(angle)];
out = [sin(angle), cos(angle)];
heel = [0, wall / 2];
toe = heel + out * (room + wall);
tip = toe + up * 12;
top = heel + up * height;
rear = min(top[0], -height * 0.5);

module bar(a, b) {
  hull() {
    translate(a) circle(d = wall, $fn = 40);
    translate(b) circle(d = wall, $fn = 40);
  }
}

translate([-(rear + toe[0]) / 2, -top[1] / 2, 0]) linear_extrude(width) {
  bar([rear, wall / 2], [toe[0], wall / 2]);
  bar([toe[0], wall / 2], toe);
  hull() {
    translate([toe[0], wall / 2]) circle(d = wall, $fn = 40);
    translate(heel) circle(d = wall, $fn = 40);
    translate(toe) circle(d = wall, $fn = 40);
  }
  bar(toe, tip);
  bar(heel, top);
  bar([rear, wall / 2], heel + up * height * 0.65);
}
`,
    sizes: [
      { name: "phone", label: "Phone thickness in its case", value: 12, min: 6, max: 25, step: 0.5, unit: "mm", way: "gap", words: ["phone", "thick", "thickness", "case", "slot"], ask: "How thick is your phone in its case?", fits: true },
      { name: "width", label: "Width", value: 60, min: 30, max: 150, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: null },
      { name: "height", label: "Height of the back rest", value: 90, min: 50, max: 160, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "long", "length"], ask: null },
      { name: "angle", label: "Lean", value: 65, min: 45, max: 80, step: 1, unit: "deg", way: "angle", words: ["angle", "lean", "tilt", "degrees"], ask: null },
      { name: "wall", label: "Wall", value: 4, min: 2.4, max: 8, step: 0.2, unit: "mm", way: "thickness", words: ["wall", "walls"], ask: null },
    ],
  },
  {
    id: "tray",
    title: "Tray",
    names: ["tray", "desk tray", "parts tray", "screw tray", "organiser tray"],
    group: "room",
    about: "An open tray with rounded corners, split into as many sections as you like.",
    print: "Prints flat, no supports.",
    scad: `length = 120;
width = 80;
height = 20;
sections = 1;
wall = 2;

inner = (length - (sections + 1) * wall) / sections;
corner = min(3, inner / 2 - 0.5);

module block(l, w, r) {
  offset(r = r, $fn = 48) square([l - 2 * r, w - 2 * r], center = true);
}

difference() {
  linear_extrude(height) block(length, width, corner + wall);
  for (i = [0 : sections - 1]) translate([-length / 2 + wall + inner / 2 + i * (inner + wall), 0, wall]) linear_extrude(height) block(inner, width - 2 * wall, corner);
}
`,
    sizes: [
      { name: "length", label: "Length outside", value: 120, min: 40, max: 250, step: 1, unit: "mm", way: "length", words: ["long", "length"], ask: "How long should the tray be?" },
      { name: "width", label: "Width outside", value: 80, min: 20, max: 250, step: 1, unit: "mm", way: "width", words: ["wide", "width", "across"], ask: "How wide should the tray be?" },
      { name: "height", label: "Height", value: 20, min: 5, max: 100, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "deep", "depth"], ask: "How deep should the tray be?" },
      { name: "sections", label: "Sections", value: 1, min: 1, max: 6, step: 1, unit: "", way: "count", words: ["sections", "section", "compartments", "parts", "slots", "bits"], ask: null },
      { name: "wall", label: "Wall", value: 2, min: 1.2, max: 4, step: 0.2, unit: "mm", way: "thickness", words: ["wall", "walls", "thick", "thickness"], ask: null },
    ],
  },
  {
    id: "drawer-divider",
    title: "Drawer divider",
    names: ["drawer divider", "divider", "drawer separator"],
    group: "room",
    about: "A wall that stands across a drawer, with a wide foot at each end to keep it upright.",
    print: "Prints standing up, no supports.",
    scad: `length = 200;
height = 50;
thick = 2.4;
foot = 30;

span = length - 0.5;

linear_extrude(height) offset(r = -3, $fn = 32) offset(r = 3, $fn = 32) {
  square([span, thick], center = true);
  for (x = [-1, 1]) translate([x * (span - thick) / 2, 0]) square([thick, foot], center = true);
}
`,
    sizes: [
      { name: "length", label: "Drawer width inside", value: 200, min: 40, max: 250, step: 0.5, unit: "mm", way: "length", words: ["long", "length", "wide", "width", "across", "drawer"], ask: "How wide is the drawer inside, where the divider goes?", fits: true },
      { name: "height", label: "Height", value: 50, min: 15, max: 150, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "deep", "depth"], ask: "How tall should the divider be?" },
      { name: "thick", label: "Thickness", value: 2.4, min: 1.6, max: 6, step: 0.2, unit: "mm", way: "thickness", words: ["thick", "thickness", "wall"], ask: null },
      { name: "foot", label: "Width of each end", value: 30, min: 15, max: 80, step: 1, unit: "mm", way: "other", words: ["foot", "feet", "end", "ends"], ask: null },
    ],
  },
  {
    id: "ring-holder",
    title: "Ring holder",
    names: ["wall ring", "ring holder", "cup holder", "bottle holder", "can holder", "tool ring"],
    group: "room",
    about: "A ring on a flat back that screws to a wall and holds a cup, bottle or tool.",
    print: "Prints flat, no supports.",
    scad: `inside = 40;
height = 15;
wall = 3;
hole = 4.5;

module drop(d, l) {
  rotate([-90, 0, 0]) rotate([0, 0, 180]) linear_extrude(l) union() {
    circle(d = d, $fn = 48);
    intersection() {
      rotate(45) square(d / 2);
      translate([-d, 0]) square([2 * d, d]);
    }
  }
}

room = inside + 1;
tall = max(height, 2 * hole + 2.4);
ear = 2 * hole + 4;
wide = room + 2 * wall + 2 * ear;
out = wall + room / 2;

translate([0, -out, 0]) difference() {
  linear_extrude(tall) difference() {
    union() {
      translate([-wide / 2, 0]) square([wide, wall]);
      translate([0, out]) circle(d = room + 2 * wall, $fn = 96);
    }
    translate([0, out]) circle(d = room, $fn = 96);
  }
  for (x = [-1, 1]) translate([x * (wide - ear) / 2, -1, tall / 2]) drop(hole, wall + 2);
}
`,
    sizes: [
      { name: "inside", label: "Width of what it holds", value: 40, min: 8, max: 110, step: 0.5, unit: "mm", way: "diameter", words: ["inside", "diameter", "wide", "width", "across", "ring", "cup", "bottle", "can"], ask: "How wide is the thing it holds, at the height the ring goes round it?", fits: true },
      { name: "height", label: "Height", value: 15, min: 8, max: 60, step: 1, unit: "mm", way: "height", words: ["tall", "high", "height", "deep", "depth"], ask: "How tall should the ring be?" },
      { name: "wall", label: "Wall", value: 3, min: 2, max: 8, step: 0.2, unit: "mm", way: "thickness", words: ["wall", "walls", "thick", "thickness"], ask: null },
      { name: "hole", label: "Screw hole", value: 4.5, min: 2, max: 6, step: 0.1, unit: "mm", way: "hole", words: ["hole", "holes", "screw", "screws"], ask: null, screw: true },
    ],
  },
];
