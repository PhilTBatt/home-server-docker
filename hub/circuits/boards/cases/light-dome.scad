base_hole_diameter = 40;
dome_height = 60;
wall = 0.8;
plug_depth = 8;
rim_width = 4;
plug_clearance = 0.2;

plug_radius = base_hole_diameter / 2 - plug_clearance;
outer_radius = base_hole_diameter / 2 + rim_width;
shoulder = plug_depth + rim_width;
rise = dome_height - rim_width;

module dome() {
  rotate_extrude($fn = 96) polygon(concat(
    [[plug_radius - wall, 0], [plug_radius, 0], [plug_radius, plug_depth]],
    [for (a = [0 : 3 : 90]) [outer_radius * cos(a), shoulder + rise * sin(a)]],
    [for (a = [90 : -3 : 0]) [(outer_radius - wall) * cos(a), shoulder + wall / 2 + (rise - 1.5 * wall) * sin(a)]],
    [[plug_radius - wall, plug_depth + wall / 2]]
  ));
}

dome();
