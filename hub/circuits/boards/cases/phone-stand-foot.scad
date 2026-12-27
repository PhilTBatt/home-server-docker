foot_width = 220;
foot_shift = 26;
foot_ahead = 78;
foot_behind = 34;
foot_thickness = 6;
tray_width = 60;
tray_gap = 1.5;
ridge_height = 2.4;
weight_box_height = 10;
rail_width = 28;
wall = 1.6;
corner = 8;
post_behind = 130;
post_size = 28;
peg_size = 18;
peg_height = 28;
peg_taper = 0.4;
ridge = 2.4;

band = tray_width + 2 * tray_gap + 2 * ridge;
back = post_behind + foot_behind;
length = foot_ahead + back;
box_depth = back - (post_behind - post_size / 2) - 2;
left = foot_shift - foot_width / 2;
right = foot_shift + foot_width / 2;

module slab(x, y, width, depth, height, radius) {
  translate([x, y, 0]) linear_extrude(height = height) {
    translate([radius, 0]) square([width - 2 * radius, depth]);
    translate([0, radius]) square([width, depth - 2 * radius]);
    for (i = [radius, width - radius]) for (j = [radius, depth - radius]) translate([i, j]) circle(r = radius, $fn = 48);
  }
}

module peg() {
  linear_extrude(height = peg_height - 1, scale = (peg_size - peg_taper) / peg_size) square(peg_size, center = true);
  translate([0, 0, peg_height - 1.01]) linear_extrude(height = 1.01, scale = (peg_size - peg_taper - 2) / (peg_size - peg_taper)) square(peg_size - peg_taper, center = true);
}

module weight_box(from, to) {
  translate([from, back - box_depth - 1, foot_thickness - 0.01]) difference() {
    cube([to - from, box_depth, weight_box_height]);
    translate([wall, wall, -1]) cube([to - from - 2 * wall, box_depth - 2 * wall, weight_box_height + 2]);
  }
}

module foot() {
  difference() {
    slab(left, -foot_ahead, foot_width, length, foot_thickness, corner);
    translate([0, 0, -1]) slab(left + rail_width, band / 2, foot_width - 2 * rail_width, post_behind - 34 - band / 2, foot_thickness + 2, corner);
    translate([0, 0, -1]) slab(left + rail_width, 20 - foot_ahead, foot_width - 2 * rail_width, foot_ahead - 20 - band / 2, foot_thickness + 2, corner);
  }
  for (side = [-1, 1]) translate([left + 10, side * (tray_width / 2 + tray_gap + ridge / 2) - ridge / 2, foot_thickness - 0.01]) cube([foot_width - 20, ridge, ridge_height]);
  translate([0, post_behind, foot_thickness - 0.01]) peg();
  weight_box(left + 9, -post_size / 2 - 3);
  weight_box(post_size / 2 + 3, right - 9);
}

foot();
