inner_length = 108;
inner_width = 62;
inner_height = 36;
pocket_length = 22;
light_window = 8;
motion_hole = 12.2;
cable_slot_width = 6;
cable_slot_height = 4;
vent_width = 2;
vent_count = 5;
tag_board_length = 60;
tag_board_width = 40;
light_board_length = 16.6;
light_board_width = 16.5;
light_from_end = 22;
driver_length = 25.4;
driver_width = 17.7;
air_board_length = 27;
air_board_width = 20;
breadboard_length = 83;
breadboard_width = 55.5;
breadboard_height = 9.5;
board_length = 51;
board_width = 21;
board_thickness = 1;
header_height = 2.5;
usb_lift = 1.4;
usb_slot_width = 12;
usb_slot_height = 7.5;
gap = 3;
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

whole_length = inner_length + wall + pocket_length;
outer_length = whole_length + 2 * wall;
outer_width = inner_width + 2 * wall;
outer_height = inner_height + base_floor;
pocket_from = wall + inner_length + wall;
pocket_middle = pocket_from + pocket_length / 2;
usb_middle = base_floor + breadboard_height + header_height + board_thickness + usb_lift;
driver_from = wall + inner_length - gap - driver_width;
cable_middle = driver_from + driver_width / 2;
tag_from = wall + inner_length - gap - tag_board_length;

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
    translate([wall, wall, base_floor]) cube([whole_length, inner_width, inner_height + 1]);
    translate([-1, outer_width / 2 - usb_slot_width / 2, usb_middle - usb_slot_height / 2]) cube([wall + 2, usb_slot_width, usb_slot_height]);
    translate([cable_middle - cable_slot_width / 2, outer_width - wall - 1, outer_height - cable_slot_height]) cube([cable_slot_width, wall + 2, cable_slot_height + 1]);
    for (n = [0 : vent_count - 1]) translate([outer_length - wall - 1, outer_width / 2 + (n - (vent_count - 1) / 2) * 3 * vent_width - vent_width / 2, base_floor + inner_height / 3]) cube([wall + 2, vent_width, inner_height]);
    translate([outer_length / 2 - snap_length / 2, wall - snap_depth, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
    translate([outer_length / 2 - snap_length / 2, outer_width - wall - 0.01, outer_height - lip / 2 - snap_depth]) cube([snap_length, snap_depth + 0.01, 2 * snap_depth]);
  }
  translate([wall + inner_length, wall, base_floor]) cube([wall, inner_width, inner_height - lip - 2 * clearance]);
  translate([wall + breadboard_length + clearance, outer_width / 2 - breadboard_width / 2, base_floor]) cube([rail_width, breadboard_width, rail_height]);
  translate([driver_from - clearance, outer_width - wall - gap - driver_length - clearance, base_floor]) corners(driver_width + 2 * clearance, driver_length + 2 * clearance, rail_height);
  translate([pocket_middle - air_board_width / 2 - clearance, wall + gap, base_floor]) corners(air_board_width + 2 * clearance, air_board_length + 2 * clearance, rail_height);
}

module top() {
  translate([0, outer_width, 0]) mirror([0, 1, 0]) difference() {
    union() {
      cube([outer_length, outer_width, lid]);
      translate([wall + clearance, wall + clearance, lid]) difference() {
        cube([whole_length - 2 * clearance, inner_width - 2 * clearance, lip]);
        translate([wall, wall, -1]) cube([whole_length - 2 * clearance - 2 * wall, inner_width - 2 * clearance - 2 * wall, lip + 2]);
      }
      translate([outer_length / 2 - snap_length / 2 + clearance, wall + clearance - snap_depth + 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
      translate([outer_length / 2 - snap_length / 2 + clearance, outer_width - wall - clearance - 0.1, lid + lip / 2]) cube([snap_length - 2 * clearance, snap_depth, snap_depth]);
      translate([wall + light_from_end - light_board_length / 2 - clearance, outer_width / 2 - light_board_width / 2 - clearance, lid]) corners(light_board_length + 2 * clearance, light_board_width + 2 * clearance, fence_height);
      translate([tag_from - clearance, outer_width / 2 - tag_board_width / 2 - clearance, lid]) corners(tag_board_length + 2 * clearance, tag_board_width + 2 * clearance, fence_height);
    }
    translate([wall + light_from_end - light_window / 2, outer_width / 2 - light_window / 2, -1]) cube([light_window, light_window, lid + 2]);
    translate([pocket_middle, wall + inner_width * 0.72, -1]) cylinder(d = motion_hole, h = lid + 2, $fn = 48);
    for (n = [0 : 2]) translate([pocket_middle + (n - 1) * 3 * vent_width - vent_width / 2, wall + gap, -1]) cube([vent_width, inner_width * 0.45 - gap, lid + 2]);
    translate([cable_middle - cable_slot_width / 2 - clearance, outer_width - wall - clearance - wall - 1, lid]) cube([cable_slot_width + 2 * clearance, wall + 2, lip + 1]);
  }
}

if (show == "base" || show == "both") base();
if (show == "lid" || show == "both") translate([0, outer_width + 6, 0]) top();
