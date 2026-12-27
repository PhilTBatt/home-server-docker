post_length = 154;
fit = 0.2;
edge = 2;

module block() {
  linear_extrude(height = post_length) polygon([[edge - half, -half], [half - edge, -half], [half, edge - half], [half, half - edge], [half - edge, half], [edge - half, half], [-half, half - edge], [-half, edge - half]]);
}

post_size = 28;
peg_size = 18;
peg_height = 28;
peg_taper = 0.4;
half = post_size / 2;
hole = peg_size + 2 * fit;
hole_top = hole - peg_taper;
hole_deep = peg_height + 0.6;

module peg() {
  linear_extrude(height = peg_height - 1, scale = (peg_size - peg_taper) / peg_size) square(peg_size, center = true);
  translate([0, 0, peg_height - 1.01]) linear_extrude(height = 1.01, scale = (peg_size - peg_taper - 2) / (peg_size - peg_taper)) square(peg_size - peg_taper, center = true);
}

module socket() {
  translate([0, 0, -0.01]) linear_extrude(height = hole_deep + 0.01, scale = hole_top / hole) square(hole, center = true);
  translate([0, 0, hole_deep - 0.01]) linear_extrude(height = hole_top / 2 - 0.5, scale = 1 / hole_top) square(hole_top, center = true);
}

module post() {
  difference() {
    block();
    socket();
  }
  translate([0, 0, post_length - 0.01]) peg();
}

post();
