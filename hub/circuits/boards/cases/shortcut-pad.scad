keypad_length = 77;
keypad_width = 69;
keypad_tail_width = 22;
dial_count = 2;
dial_shaft_hole = 8;
dial_body_height = 6.5;
knob_shaft_diameter = 6;
knob_shaft_flat = 4.5;
oled_window_length = 23;
oled_window_width = 12;
buzz_diameter = 10;
inner_height = 32;
keypad_tail_slot = 3.5;
dial_board = 38;
dial_board_thickness = 1.6;
oled_board_length = 27.5;
oled_board_width = 27.5;
oled_window_shift = 0;
buzz_thickness = 2.7;
breadboard_length = 83;
breadboard_width = 55.5;
breadboard_height = 9.5;
breadboard_from_front = 10;
board_length = 51;
board_width = 21;
board_thickness = 1;
header_height = 2.5;
usb_lift = 1.4;
usb_slot_width = 12;
usb_slot_height = 7.5;
knob_diameter = 22;
knob_height = 15;
knob_bore_depth = 10;
knob_fit = 0.2;
gap = 3;
rest_width = 3;
wall = 1.6;
base_floor = 1.6;
lid = 1.6;
clearance = 0.25;
rail_height = 2;
rail_width = 1.2;
fence = 1.2;
fence_leg = 5;
fence_height = 3;
snap_depth = 0.6;
snap_length = 10;
lip = 2.4;
show = "both";

dials = min(2, max(1, round(dial_count)));
tail_from = clearance + wall + 0.5;
keypad_from = tail_from + keypad_tail_slot + 0.5;
inner_length = max(keypad_width + 2 * gap, 2 * dial_board + oled_board_length + 4 * gap, breadboard_length + gap);
inner_width = keypad_from + keypad_length + dial_board + 2 * gap;
outer_length = inner_length + 2 * wall;
outer_width = inner_width + 2 * wall;
outer_height = inner_height + base_floor;
strip_middle = wall + inner_width - gap - dial_board / 2;
rest_height = inner_height - dial_body_height - dial_board_thickness;
usb_middle = base_floor + breadboard_height + header_height + board_thickness + usb_lift;

function dial_middle(n) = n == 0 ? outer_length - wall - gap - dial_board / 2 : wall + gap + dial_board / 2;

module corners(length, width, height) {
  difference() {
    translate([-fence, -fence, 0]) cube([length + 2 * fence, width + 2 * fence, height]);
    translate([0, 0, -1]) cube([length, width, height + 2]);
    translate([fence_leg, -fence - 1, -1]) cube([length - 2 * fence_leg, width + 2 * fence + 2, height + 2]);
    translate([-fence - 1, fence_leg, -1]) cube([length + 2 * fence + 2, width - 2 * fence_leg, height + 2]);
  }
}

module base() {
  difference() {
    cube([outer_length, outer_width, outer_height]);
    translate([wall, wall, base_floor]) cube([inner_length, inner_width, inner_height + 1]);
    translate([-1, wall + breadboard_from_front + breadboard_width / 2 - usb_slot_width / 2, usb_middle - usb_slot_height / 2]) cube([wall + 2, usb_slot_width, usb_slot_height]);
    translate([outer_length / 2 - snap_length / 2, wall - snap_depth, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
    translate([outer_length / 2 - snap_length / 2, outer_width - wall - 0.01, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
  }
  for (side = [0, 1]) translate([wall, wall + breadboard_from_front + (side == 0 ? -clearance - rail_width : breadboard_width + clearance), base_floor]) cube([breadboard_length, rail_width, rail_height]);
  translate([wall + breadboard_length + clearance, wall + breadboard_from_front, base_floor]) cube([rail_width, breadboard_width, rail_height]);
  for (n = [0 : dials - 1]) {
    translate([dial_middle(n) - dial_board / 2, outer_width - wall - gap - rest_width, base_floor]) cube([dial_board, gap + rest_width, rest_height]);
    translate([dial_middle(n) - dial_board / 2, outer_width - wall - gap - dial_board, base_floor]) cube([dial_board, rest_width, rest_height]);
  }
}

module top() {
  translate([0, outer_width, 0]) mirror([0, 1, 0]) difference() {
    union() {
      cube([outer_length, outer_width, lid]);
      translate([wall + clearance, wall + clearance, lid]) difference() {
        cube([inner_length - 2 * clearance, inner_width - 2 * clearance, lip]);
        translate([wall, wall, -1]) cube([inner_length - 2 * clearance - 2 * wall, inner_width - 2 * clearance - 2 * wall, lip + 2]);
      }
      translate([outer_length / 2 - snap_length / 2 + clearance, wall + clearance - snap_depth + 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
      translate([outer_length / 2 - snap_length / 2 + clearance, outer_width - wall - clearance - 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
      for (n = [0 : dials - 1]) translate([dial_middle(n) - dial_board / 2 - clearance, strip_middle - dial_board / 2 - clearance, lid]) corners(dial_board + 2 * clearance, dial_board + 2 * clearance, dial_body_height + dial_board_thickness - 0.5);
      translate([outer_length / 2 - oled_board_length / 2 - clearance, strip_middle - oled_board_width / 2 - clearance, lid]) corners(oled_board_length + 2 * clearance, oled_board_width + 2 * clearance, fence_height);
      translate([outer_length / 2, wall + keypad_from + keypad_length / 2, lid]) difference() {
        cylinder(d = buzz_diameter + 2 * clearance + 2 * fence, h = buzz_thickness, $fn = 48);
        translate([0, 0, -1]) cylinder(d = buzz_diameter + 2 * clearance, h = buzz_thickness + 2, $fn = 48);
      }
    }
    for (n = [0 : dials - 1]) translate([dial_middle(n), strip_middle, -1]) cylinder(d = dial_shaft_hole, h = lid + 2, $fn = 48);
    translate([outer_length / 2 - oled_window_length / 2, strip_middle + oled_window_shift - oled_window_width / 2, -1]) cube([oled_window_length, oled_window_width, lid + 2]);
    translate([outer_length / 2 - keypad_tail_width / 2, wall + tail_from, -1]) cube([keypad_tail_width, keypad_tail_slot, lid + 2]);
  }
}

module knob() {
  difference() {
    cylinder(d = knob_diameter, h = knob_height, $fn = 64);
    translate([0, 0, knob_height - knob_bore_depth]) intersection() {
      cylinder(d = knob_shaft_diameter + knob_fit, h = knob_bore_depth + 1, $fn = 48);
      translate([-knob_shaft_diameter, -knob_shaft_diameter / 2 - knob_fit / 2, 0]) cube([2 * knob_shaft_diameter, knob_shaft_flat + knob_fit, knob_bore_depth + 2]);
    }
  }
}

if (show == "base" || show == "both") base();
if (show == "lid" || show == "both") translate([show == "both" ? outer_length + 6 : 0, 0, 0]) top();
if (show == "knob") knob();
if (show == "both") for (n = [0 : dials - 1]) translate([knob_diameter / 2 + n * (knob_diameter + 6), outer_width + 6 + knob_diameter / 2, 0]) knob();
