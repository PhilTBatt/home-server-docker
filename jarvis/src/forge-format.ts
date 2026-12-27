export const forgeColours = ["grey", "white", "black", "red", "orange", "yellow", "green", "blue", "purple", "brass", "steel"];
export const forgeOps = ["size", "unsize", "gap", "add", "remove", "move", "turn", "shape", "set", "rename", "colour", "does", "merge", "joint", "unjoint", "link", "unlink", "drive", "ends", "note"];
export const mostForgeOps = 12;

export const forgeExampleHook = {
  v: 1,
  sizes: [
    { name: "reach", value: 30 },
    { name: "thick", value: 5 },
    { name: "width", value: 18 },
  ],
  gap: 0.3,
  parts: [
    {
      id: "hook",
      name: "Hook",
      colour: "blue",
      at: [0, 0, 0],
      turn: [0, 0, 0],
      shape: {
        kind: "cut",
        of: [
          { kind: "extrude", outline: [[0, 0], ["reach+thick", 0], ["reach+thick", 15], ["reach", 15], ["reach", "thick"], ["thick", "thick"], ["thick", 70], [0, 70]], h: "width", round: 1 },
          { kind: "cylinder", r: 1.7, h: "thick+2", at: [-1, 55, "width/2"], turn: [0, 90, 0] },
        ],
      },
      does: "Screws to the wall through the hole and holds a coat on the upturned end.",
    },
  ],
  joints: [],
  links: [],
  drive: [],
  back: false,
  ends: "runs",
  note: "",
  sure: "mine",
};

export const forgeExampleGears = {
  v: 1,
  sizes: [],
  gap: 0.3,
  parts: [
    { id: "gear-a", name: "Small gear", colour: "orange", at: [0, 0, 0], turn: [0, 0, 0], shape: { kind: "gear", teeth: 16, module: 1.5, h: 6, bore: 2.6 }, does: "The driver: the motor turns this one." },
    { id: "gear-b", name: "Big gear", colour: "blue", at: [36, 0, 0], turn: [0, 0, 5.625], shape: { kind: "gear", teeth: 32, module: 1.5, h: 6, bore: 2.6 }, does: "Twice the teeth, so it turns half as fast." },
  ],
  joints: [
    { id: "gear-a-turn", part: "gear-a", on: null, kind: "turn", at: [0, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false },
    { id: "gear-b-turn", part: "gear-b", on: null, kind: "turn", at: [36, 0, 0], axis: "z", min: null, max: null, spring: "none", free: false },
  ],
  links: [{ kind: "ratio", from: "gear-a-turn", to: "gear-b-turn", ratio: -0.5, frame: null }],
  drive: [{ joint: "gear-a-turn", by: "motor", from: 0, to: 720, rpm: 30 }],
  back: false,
  ends: "runs",
  note: "",
  sure: "mine",
};

export const forgeFormat = [
  "THE DESIGN FORMAT (version 1). A design is one JSON object with exactly these keys: v (always 1), sizes, gap, parts, joints, links, drive, back, ends, note, sure. Any other key, anywhere, makes the studio throw the whole design away. It is data: there is no code, script, file or link in it, and nothing in it is ever run.",
  "Units are millimetres and degrees. z is up. The printer's bed is 256 x 256 x 256 mm, its middle at x 0, y 0 and its surface at z 0. EVERY solid sits on the middle of its own underside: a box of size [20, 10, 5] spans x -10 to 10, y -5 to 5, z 0 to 5; a cylinder, cone, gear or ball stands on z 0 with its axis up z.",
  'A number is a JSON number or a sum written as a string of at most 60 characters: "wall*2", "box_w - 2*(wall+gap)". A sum may use the names in sizes, gap, pi, min(a,b), max(a,b), + - * / and brackets, nothing else. sizes is a list of up to 60 { name, value }: name is small letters, digits and _, starting with a letter (not gap, min, max or pi); value is a plain number. Give every dimension the owner may want to change a size and use it in sums. gap is the clearance between parts that fit or move, 0.05 to 2, usually 0.3.',
  `parts is a list of 1 to 40 of { id, name, colour, at, turn, shape, does }, all seven keys. id is 1 to 24 small letters, digits or dashes, starting with a letter, unique. name is up to 40 plain characters starting with a letter or digit. colour is one of ${forgeColours.join(", ")}. at is [x, y, z]; turn is [about x, about y, about z] in degrees, applied in that order. does is one plain sentence, up to 200 characters, on what the part is for ("" if nothing to say).`,
  "A shape is one of these, and any shape may also carry its own at and turn inside the part. Solids: { kind: \"box\", size: [x, y, z], round? }; { kind: \"cylinder\", r, h, round? }; { kind: \"sphere\", r }; { kind: \"cone\", r, top, h } (top 0 is a point); { kind: \"wedge\", size: [x, y, z] } (a ramp, tall at -x, zero height at +x); { kind: \"extrude\", outline: [[x, y], ...], h, round? } (3 to 240 points seen from above, in order, not crossing itself, pushed up by h); { kind: \"text\", text, size, h } (capitals, digits, spaces and . : + - / ! ? only, up to 24); { kind: \"gear\", teeth, module, h, bore, inside?, rim? } (involute; pitch radius is module*teeth/2; inside true is a ring gear with rim its wall); { kind: \"rack\", teeth, module, h, back } (along x, teeth pointing +y, pitch line at y 0); { kind: \"ratchet\", teeth, r, depth, h, bore }; { kind: \"cam\", r, lift, h, bore }. Groups: { kind: \"join\", of: [shapes] }; { kind: \"cut\", of: [first, ...taken away from it] }; { kind: \"meet\", of: [shapes] } (only where all overlap); { kind: \"repeat\", of: shape, count, step: [x, y, z] } (a row); { kind: \"ring\", of: shape, count, around: \"x\"|\"y\"|\"z\", sweep? } (copies turned about that axis through the origin). Each solid takes exactly its own keys. Sizes are 0.05 to 1000, coordinates within 2000, at most 300 shapes written down, 8 deep, and the whole design under 96 KB.",
  'Moving parts. joints is a list of { id, part, on, kind, at, axis, min, max, spring, free }, all ten keys: part moves on the part named by on, or on the bed when on is null; kind is "turn" (about axis through the point at), "slide" (along axis) or "fixed"; at is in the bed\'s own coordinates as the design sits at rest; min and max are limits in degrees or mm, or null; spring is "none", "less" or "more" (pushed that way until something is in its way: a pawl, a follower, a lock pin); free true means it only moves when pushed. A part has at most one joint. links is a list of { kind: "ratio", from, to, ratio, frame } (joint to = ratio * joint from; meshing gears have ratio -(teeth of from / teeth of to); frame is a carrier joint to measure from, or null) or { kind: "rod", from: { part, at }, to: { part, at }, solve, rod } (keeps two points a fixed distance apart by solving the joint named solve; rod is a part to draw between them, or null). drive is up to 6 steps of { joint, by: "hand"|"motor", from, to, rpm }. back true plays it there and back. ends is "runs", or "stops" when stopping part way is the point (a ratchet). A design with nothing moving has joints, links and drive as [] and back false.',
  'note is up to 400 plain characters and sure is "mine", "known" or "guess"; what to put in them is said below.',
  "The studio works out motion from the real shapes: parts that overlap at rest, or collide when driven, stop the run. Leave gap between parts that move against each other. Two meshing gears sit module*(teethA+teethB)/2 apart, and the second is turned so its teeth fall in the first one's gaps. Put the second straight along +x from the first and leave the first's turn at 0: then the second's turn about z is 180/teeth degrees if its own number of teeth is even, and 0 if it's odd (an odd gear already has a gap there, and half a tooth would jam it). In any other direction, d degrees round from +x, it is d + 180 - 180/teethB + (d - turnA)*teethA/teethB. There is no gravity, weight or friction: nothing falls.",
  "For printing on a 0.4 mm nozzle in PLA: walls at least 1.2 mm, a flat face on the bed, overhangs of 45 degrees or less where you can, each part within the bed, parts side by side or resting on each other rather than floating.",
  `A complete example, a wall hook with named sizes: ${JSON.stringify(forgeExampleHook)}`,
  `A complete example, two gears that turn: ${JSON.stringify(forgeExampleGears)}`,
].join("\n\n");

export const forgeOpsGuide = [
  `CHANGES are a list of 1 to ${mostForgeOps} ops, done in order, all or none; the studio checks the design after each one and refuses the lot if any is wrong. Each op has exactly its own keys:`,
  '{ op: "size", name, value } sets or adds a named size; { op: "unsize", name } removes one nothing uses; { op: "gap", value };',
  '{ op: "add", part } adds a whole part ({ id, name, colour, at, turn, shape, does }); { op: "remove", id };',
  '{ op: "move", id, at } (that part only; the point its own joint turns about, and any rod\'s end on it, go with it, so don\'t send the joint again: to shift a whole machine, move every part of it by the same amount); { op: "turn", id, turn }; { op: "shape", id, shape } replaces a part\'s whole shape; { op: "set", id, path, key, value } sets one number inside a part\'s shape (path is the list of positions through "of" to the shape, [] for the part\'s own shape; key is like "r", "h", "size.0", "at.2");',
  '{ op: "rename", id, name }; { op: "colour", id, colour }; { op: "does", id, does }; { op: "merge", id, other, how } joins the part named other onto id, or cuts it out of id (how "join" or "cut");',
  '{ op: "joint", joint }; { op: "unjoint", id }; { op: "link", link }; { op: "unlink", at } (its position in links); { op: "drive", drive, back }; { op: "ends", ends }; { op: "note", note, sure }.',
  "Prefer the smallest change: when a named size does it, change that size and nothing else.",
].join("\n");
