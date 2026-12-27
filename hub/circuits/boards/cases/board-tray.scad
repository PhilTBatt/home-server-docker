full_size = 0;
half_length = 83;
full_length = 165.5;
board_width = 55;
board_height = 9;
clearance = 0.75;
tray_floor = 2;
wall = 1.6;
side_height = 6;
mark_depth = 8;
usb_lane_width = 11;
usb_lane_depth = 3;
pitch = 2.54;
mark_dot = 4;
mark_light = 8;
mark_ring = 13;
mark_around = 17;
mark_first_column = -6;
mark_last_column_half = 35;
mark_last_column_full = 68;
mark_top_row = 1;
mark_bottom_row = 16;
end_dot_row = 5;
end_dot_row_full = 12;
finger_gap = 26;

board_length = full_size > 0 ? full_length : half_length;
last_mark = full_size > 0 ? mark_last_column_full : mark_last_column_half;
middle_column = (mark_first_column + last_mark) / 2;
middle_row = (mark_top_row + mark_bottom_row) / 2;
pocket_length = board_length + 2 * clearance;
pocket_width = board_width + 2 * clearance;
top = tray_floor + board_height;
deep = min(mark_depth, top - tray_floor);
outer_length = (last_mark - mark_first_column) * pitch + mark_around;
outer_width = max(pocket_width + 2 * wall, (mark_bottom_row - mark_top_row) * pitch + mark_around);

function across(column) = (column - middle_column) * pitch;
function down(row) = (middle_row - row) * pitch;

module well(diameter) {
  translate([0, 0, top - deep]) cylinder(d = diameter, h = deep + 1, $fn = 48);
}

module mark(column, row) {
  translate([across(column), down(row), 0]) {
    difference() {
      well(mark_ring);
      cylinder(d = mark_light, h = top + 2, $fn = 48);
    }
    well(mark_dot);
  }
}

module tray() {
  difference() {
    translate([-outer_length / 2, -outer_width / 2, 0]) cube([outer_length, outer_width, top]);
    translate([-pocket_length / 2, -pocket_width / 2, tray_floor]) cube([pocket_length, pocket_width, board_height + 1]);
    translate([-pocket_length / 2, -outer_width / 2 - 1, side_height]) cube([pocket_length, outer_width + 2, top]);
    translate([-finger_gap / 2, -outer_width / 2 - 1, tray_floor]) cube([finger_gap, outer_width + 2, top]);
    translate([-outer_length / 2 - 1, -usb_lane_width / 2, top - usb_lane_depth]) cube([(outer_length - pocket_length) / 2 + 2, usb_lane_width, usb_lane_depth + 1]);
    for (column = [mark_first_column, last_mark]) for (row = [mark_top_row, mark_bottom_row]) mark(column, row);
    translate([across(mark_first_column), down(end_dot_row), 0]) well(mark_dot);
    if (full_size > 0) translate([across(mark_first_column), down(end_dot_row_full), 0]) well(mark_dot);
  }
}

tray();
