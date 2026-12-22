board_length = 51;
board_width = 21;
board_thickness = 1;
inner_length = 86;
inner_width = 56;
inner_height = 26;
wall = 1.6;
base_floor = 1.6;
lid = 1.6;
clearance = 0.25;
usb_slot_width = 9;
usb_slot_height = 4.5;
usb_slot_lift = 2.5;
cable_slot_width = 6;
cable_slot_height = 3;
sensor_window_length = 14;
sensor_window_width = 14;
sensor_window_from_end = 18;
second_window_diameter = 12;
rail_height = 2;
rail_width = 1.2;
snap_depth = 0.6;
snap_length = 10;
lip = 2.4;
show = "both";

outer_length = inner_length + 2 * wall;
outer_width = inner_width + 2 * wall;
outer_height = inner_height + base_floor;

module base() {
  difference() {
    cube([outer_length, outer_width, outer_height]);
    translate([wall, wall, base_floor]) cube([inner_length, inner_width, inner_height + 1]);
    translate([-1, outer_width / 2 - usb_slot_width / 2, base_floor + rail_height + board_thickness + usb_slot_lift - usb_slot_height / 2]) cube([wall + 2, usb_slot_width, usb_slot_height]);
    translate([outer_length - wall - 1, outer_width / 2 - cable_slot_width / 2, outer_height - cable_slot_height]) cube([wall + 2, cable_slot_width, cable_slot_height + 1]);
    translate([outer_length / 2 - snap_length / 2, wall - snap_depth, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
    translate([outer_length / 2 - snap_length / 2, outer_width - wall - 0.01, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
  }
  for (side = [-1, 1]) translate([wall, outer_width / 2 + side * (board_width / 2 - rail_width) - rail_width / 2, base_floor]) cube([board_length, rail_width, rail_height]);
  translate([wall + board_length + clearance, outer_width / 2 - board_width / 2, base_floor]) cube([rail_width, board_width, rail_height + board_thickness + 1]);
}

module top() {
  difference() {
    union() {
      cube([outer_length, outer_width, lid]);
      translate([wall + clearance, wall + clearance, lid]) difference() {
        cube([inner_length - 2 * clearance, inner_width - 2 * clearance, lip]);
        translate([wall, wall, -1]) cube([inner_length - 2 * clearance - 2 * wall, inner_width - 2 * clearance - 2 * wall, lip + 2]);
      }
      translate([outer_length / 2 - snap_length / 2 + clearance, wall + clearance - snap_depth + 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
      translate([outer_length / 2 - snap_length / 2 + clearance, outer_width - wall - clearance - 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
    }
    if (sensor_window_length > 0) translate([outer_length - wall - sensor_window_from_end - sensor_window_length / 2, outer_width / 2 - sensor_window_width / 2, -1]) cube([sensor_window_length, sensor_window_width, lid + lip + 2]);
    if (second_window_diameter > 0) translate([outer_length - wall - sensor_window_from_end - sensor_window_length - second_window_diameter, outer_width / 2, -1]) cylinder(d = second_window_diameter, h = lid + lip + 2, $fn = 48);
  }
}

if (show == "base" || show == "both") base();
if (show == "lid" || show == "both") translate([0, outer_width + 6, 0]) top();
