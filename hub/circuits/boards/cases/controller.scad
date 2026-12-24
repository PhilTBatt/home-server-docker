screen_from_end = 14.3;
joystick_from_end = 7;
joystick_hole = 9;
button_from_end = 5.5;
button_pitch = 6;
button_hole = 5;
stack_gap = 11;
front_room = 3.5;
back_room = 5;
usb_slot_width = 12;
usb_slot_height = 7.5;
clearance = 0.25;
board_width = 21;
board_thickness = 1;
screen_board_length = 52;
screen_board_width = 26.5;
screen_board_thickness = 1.6;
screen_window = 23.4;
screen_margin = 0.5;
pico_gap = 0.8;
usb_lift = 1.4;
wall = 1.6;
base_floor = 1.6;
lid = 1.6;
lip = 5;
snap_depth = 0.6;
snap_length = 10;
show = "both";

inner_length = screen_board_length + 2 * clearance;
inner_width = screen_board_width + 2 * clearance;
inner_height = back_room + board_thickness + stack_gap + screen_board_thickness;
outer_length = inner_length + 2 * wall;
outer_width = inner_width + 2 * wall;
outer_height = inner_height + base_floor;
ledge_width = (inner_width - board_width) / 2 - pico_gap;
ledge_height = back_room + board_thickness + stack_gap;
cap_length = outer_length + 2 * clearance + 2 * wall;
cap_width = outer_width + 2 * clearance + 2 * wall;
cap_height = lid + front_room + lip;
edge = 2 * wall + 2 * clearance;

module base() {
  difference() {
    cube([outer_length, outer_width, outer_height]);
    translate([wall, wall, base_floor]) cube([inner_length, inner_width, inner_height + 1]);
    translate([-1, outer_width / 2 - usb_slot_width / 2, base_floor + back_room - usb_lift - usb_slot_height / 2]) cube([wall + 2, usb_slot_width, usb_slot_height]);
    translate([outer_length / 2 - snap_length / 2, -0.01, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
    translate([outer_length / 2 - snap_length / 2, outer_width - snap_depth, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
  }
  for (side = [0, 1]) translate([wall, side == 0 ? wall : outer_width - wall - ledge_width, base_floor]) cube([inner_length, ledge_width, ledge_height]);
}

module top() {
  difference() {
    cube([cap_length, cap_width, cap_height]);
    translate([2 * wall + clearance, 2 * wall + clearance, lid]) cube([inner_length, inner_width, cap_height]);
    translate([wall, wall, lid + front_room]) cube([outer_length + 2 * clearance, outer_width + 2 * clearance, cap_height]);
    translate([edge + screen_from_end - screen_margin, cap_width / 2 - screen_window / 2 - screen_margin, -1]) cube([screen_window + 2 * screen_margin, screen_window + 2 * screen_margin, lid + 2]);
    translate([edge + joystick_from_end, cap_width / 2, -1]) cylinder(d = joystick_hole, h = lid + 2, $fn = 48);
    for (n = [0 : 3]) translate([edge + screen_board_length - button_from_end, cap_width / 2 + (n - 1.5) * button_pitch, -1]) cylinder(d = button_hole, h = lid + 2, $fn = 32);
  }
  translate([cap_length / 2 - snap_length / 2 + clearance, wall - 0.1, lid + front_room + lip / 2 - snap_depth / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
  translate([cap_length / 2 - snap_length / 2 + clearance, cap_width - wall - snap_depth + 0.1, lid + front_room + lip / 2 - snap_depth / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
}

if (show == "base" || show == "both") base();
if (show == "lid" || show == "both") translate([0, outer_width + 6, 0]) top();
