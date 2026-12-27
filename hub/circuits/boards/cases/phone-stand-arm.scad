phone_length = 168;
phone_width = 84;
lens_from_top = 25;
lens_from_middle = 8;
buttons_from_top = 30;
buttons_length = 66;
cable_gap = 24;
lip_height = 9;
room = 2;
lip = 2.4;
cradle_floor = 4;
fit = 0.2;
post_behind = 130;
post_size = 28;
peg_size = 18;
peg_height = 28;
peg_taper = 0.4;
arm_width = 28;
arm_height = 16;
window_length = 56;
window_edge = 5;
side_edge = 6;
bridge = 12;
corner = 6;

room_length = phone_length + room;
room_width = phone_width + room;
left = -lens_from_top - room / 2 - lip;
cradle_length = room_length + 2 * lip;
cradle_width = room_width + 2 * lip;
front = -lens_from_middle - cradle_width / 2;
back = front + cradle_width;
hole = peg_size + 2 * fit;
socket_height = peg_height + 2;
second_window = window_edge + window_length + bridge;

module rounded(width, depth, height, radius) {
  linear_extrude(height = height) {
    translate([radius, 0]) square([width - 2 * radius, depth]);
    translate([0, radius]) square([width, depth - 2 * radius]);
    for (i = [radius, width - radius]) for (j = [radius, depth - radius]) translate([i, j]) circle(r = radius, $fn = 48);
  }
}

module cradle() {
  translate([left, front, 0]) difference() {
    rounded(cradle_length, cradle_width, cradle_floor + lip_height, corner);
    translate([lip, lip, cradle_floor]) rounded(room_length, room_width, lip_height + 1, corner - lip);
    translate([lip + window_edge, lip + side_edge, -1]) rounded(window_length, room_width - 2 * side_edge, cradle_floor + 2, corner);
    translate([lip + second_window, lip + side_edge, -1]) rounded(room_length - second_window - side_edge, room_width - 2 * side_edge, cradle_floor + 2, corner);
    translate([cradle_length - lip - 1, cradle_width / 2 - cable_gap / 2, cradle_floor]) cube([lip + 2, cable_gap, lip_height + 1]);
    for (side = [0, 1]) translate([lip + room / 2 + buttons_from_top, side * (cradle_width - lip) - 1, cradle_floor + 1]) cube([buttons_length, lip + 2, lip_height]);
  }
}

module arm() {
  difference() {
    union() {
      cradle();
      translate([-arm_width / 2, back - lip / 2, 0]) cube([arm_width, post_behind - back + lip / 2, arm_height]);
      translate([-post_size / 2, post_behind - post_size / 2, 0]) cube([post_size, post_size, socket_height]);
    }
    translate([0, post_behind, -0.01]) linear_extrude(height = socket_height + 0.02, scale = (hole - peg_taper) / hole) square(hole, center = true);
  }
}

arm();
