import { emptyDesign, envOf, evalNum, type Colour, type Design, type Num, type Part, type Shape, type Size, type Vec } from "./model.js";
import { multiply, placed, type Mat } from "./pose.js";
import { caseSources, type Source } from "./screws.js";

export type Measure = { size: string; what: string; guess: number; least: number; most: number };
export type Case = { id: string; name: string; about: string; first: string; simplified: string; print: readonly string[]; fit: readonly string[]; measure: readonly Measure[]; sources: readonly Source[]; make: () => Design; together: (design: Design) => Record<string, Mat> };

export const untried = "Never printed, and its sizes are guesses until you measure them";

const box = (size: Vec, at: Vec = [0, 0, 0]): Shape => ({ kind: "box", size, at });
const join = (...of: Shape[]): Shape => ({ kind: "join", of });
const cut = (...of: Shape[]): Shape => ({ kind: "cut", of });
const less = (sum: string): string => `-(${sum})`;

function p(id: string, name: string, colour: Colour, at: Vec, shape: Shape, does: string): Part {
  return { id, name, colour, at, turn: [0, 0, 0], shape, does };
}

const clipOnMeasure: readonly Measure[] = [
  { size: "body_thick", what: "The controller from its face to its back, 35 mm in from the top edge and 2 cm to one side of its USB-C socket. Cut a slot in stiff card, widen it until it just slips on, then measure the slot.", guess: 40, least: 25, most: 60 },
  { size: "clip_wide", what: "The clear strip on the top edge between the pairing button and the bumper beside it. A clip has to fit in it.", guess: 7, least: 5, most: 14 },
  { size: "front_reach", what: "How far a clip can come down the face from the top edge, beside the Xbox button, before it's near another button.", guess: 14, least: 6, most: 22 },
  { size: "back_reach", what: "How far a clip can reach in along the back from the top edge before your fingers would meet it.", guess: 35, least: 20, most: 45 },
  { size: "pad_thick", what: "The soft tape you'll line the clips with, squashed between two fingers: one layer.", guess: 1.5, least: 0.5, most: 4 },
  { size: "jumper_depth", what: "With the jumper wires plugged on and bent over: from the underside of the Pico's board down to the lowest bit of wire.", guess: 22, least: 14, most: 35 },
  { size: "socket_up", what: "From the top of the Pico's board up to the middle of its USB socket.", guess: 1.4, least: 0.8, most: 2.5 },
  { size: "plug_wide", what: "The plastic body of the micro-USB plug, across its wide side. Two plugs go in, so measure the bigger.", guess: 12, least: 8, most: 16 },
  { size: "plug_tall", what: "The same plug's body, across its thin side.", guess: 8, least: 5, most: 12 },
  { size: "screen_long", what: "The little screen's whole board, side to side, with its row of pins at the top.", guess: 27.5, least: 24, most: 34 },
  { size: "screen_deep", what: "The same board, top to bottom.", guess: 27.5, least: 24, most: 30 },
  { size: "screen_thick", what: "From the front of the screen's glass to the back of its board, with anything soldered on the back but not the pins.", guess: 4, least: 2.5, most: 8 },
  { size: "window_long", what: "The part of the screen that lights up, side to side, plus a millimetre.", guess: 23, least: 18, most: 26 },
  { size: "window_deep", what: "The part that lights up, top to bottom, plus a millimetre.", guess: 12, least: 9, most: 17 },
  { size: "window_up", what: "How far the middle of the lit part is above the middle of the board. Below the middle is a minus number.", guess: 0, least: -4, most: 4 },
];

const known: readonly Size[] = [
  { name: "pico_long", value: 51 },
  { name: "pico_wide", value: 21 },
  { name: "board", value: 1 },
];

const chosen: readonly Size[] = [
  { name: "tilt_degrees", value: 20 },
  { name: "wire_room", value: 12 },
  { name: "spare_room", value: 5 },
  { name: "pico_room", value: 0.25 },
  { name: "wall", value: 2 },
  { name: "floor", value: 2.4 },
  { name: "lid", value: 2 },
  { name: "lip", value: 1.6 },
  { name: "lip_tall", value: 5 },
  { name: "snap", value: 0.4 },
  { name: "fence", value: 1.2 },
  { name: "flange", value: 3 },
  { name: "clip_thick", value: 5 },
];

const inLong = "pico_long+2*pico_room";
const inDeep = "2*pico_wide+4*pico_room+wire_room";
const outLong = "pico_long+2*(pico_room+wall)";
const outDeep = "2*(pico_wide+2*pico_room+wall)+wire_room";
const rowDeep = "pico_wide+2*pico_room";
const rowMiddle = "(wire_room+pico_wide)/2+pico_room";
const boardTop = "floor+jumper_depth+board";
const tall = "floor+jumper_depth+board+screen_thick+spare_room";
const screenMiddle = "screen_deep/2+0.5-wire_room/2";
const mouth = "body_thick+2*pad_thick";
const channel = "2*(pico_wide+2*pico_room+wall+flange+gap)+wire_room";
const deepCut = 80;

const ridge = (y: Num, z: Num, long: number): Shape => ({ kind: "extrude", h: long, outline: [["gap+snap", 0], [0, "gap+snap"], ["-(gap+snap)", 0], [0, "-(gap+snap)"]], at: [-long / 2, y, z], turn: [0, 90, 0] });

function clipOnBox(): Shape {
  const rows = [less(rowMiddle), rowMiddle];
  const ends = ["pico_long/2+pico_room-1.25", less("pico_long/2+pico_room-1.25")];
  const opening = (x: string, y: string): Shape => box(["wall+1.1", "plug_wide", deepCut], [x, y, `${boardTop}+socket_up-plug_tall/2`]);
  const beyond = "pico_long/2+pico_room+(wall+0.9)/2";
  return cut(
    join(
      cut(
        join(box([outLong, outDeep, tall]), box([outLong, `${outDeep}+2*flange`, "floor"])),
        ...rows.map((y) => box([inLong, rowDeep, deepCut], [0, y, "floor"])),
        box([`${inLong}-6`, "wire_room+0.2", deepCut], [0, 0, "floor"]),
        box([`${inLong}-3`, "wire_room+0.2", deepCut], [1.5, 0, `${boardTop}+1.5`]),
      ),
      ...rows.flatMap((y) => ends.map((x) => box([3.5, "pico_wide-9", "jumper_depth+0.5"], [x, y, "floor-0.5"]))),
    ),
    opening(beyond, less(rowMiddle)),
    opening(less(beyond), rowMiddle),
    ridge(less(`(${inDeep})/2`), `${tall}-lip_tall/2`, 16),
    ridge(`(${inDeep})/2`, `${tall}-lip_tall/2`, 16),
  );
}

function clipOnLid(): Shape {
  const footY = `${rowMiddle}-6.2`;
  const footX = "pico_long/2+pico_room-gap-1.7";
  const lipX = "pico_long/2+pico_room-gap-lip/2";
  const letters = (text: string, size: number, x: Num, y: Num): Shape => ({ kind: "text", text, size, h: 0.8, at: [x, y, 0.6], turn: [180, 0, 0] });
  return join(
    cut(
      join(
        box([outLong, outDeep, "lid"]),
        cut(box([`${inLong}-2*gap`, `${inDeep}-2*gap`, "lid+lip_tall"]), box([`${inLong}-2*(gap+lip)`, `${inDeep}-2*(gap+lip)`, deepCut])),
        box(["screen_long+2*(gap+fence)", "screen_deep+2*(gap+fence)", "lid+screen_thick"], [0, screenMiddle, 0]),
      ),
      box(["screen_long+2*gap", "screen_deep+2*gap", deepCut], [0, screenMiddle, "lid"]),
      box(["screen_long-10", "screen_deep+2*(gap+fence)+0.2", deepCut], [0, screenMiddle, "lid"]),
      box(["screen_long+2*(gap+fence)+0.2", "screen_deep-10", deepCut], [0, screenMiddle, "lid"]),
      box(["window_long", "window_deep", "lid+2"], [0, `${screenMiddle}-window_up`, -1]),
      box(["lip+gap+2", "plug_wide+1", deepCut], [lipX, rowMiddle, "lid"]),
      box(["lip+gap+2", "plug_wide+1", deepCut], [less(lipX), less(rowMiddle), "lid"]),
      box(["lip+gap+2", "wire_room+1", deepCut], [less(lipX), 0, "lid"]),
      letters("POWER", 5, -13, less(rowMiddle)),
      letters("PAD", 4, 20.5, rowMiddle),
    ),
    ...[footX, less(footX)].flatMap((x) => [footY, less(footY)].map((y) => box([3, 3, "screen_thick+spare_room-0.5"], [x, y, "lid-0.5"]))),
    ridge(`(${inDeep})/2-gap`, "lid+lip_tall/2", 14),
    ridge(less(`(${inDeep})/2-gap`), "lid+lip_tall/2", 14),
  );
}

function clipOnClip(): Shape {
  const top = "floor+gap+2.5";
  const under = "floor+gap";
  const jaws: Shape = {
    kind: "extrude",
    h: "clip_wide",
    round: 1.5,
    outline: [["-back_reach", less(`${mouth}+clip_thick`)], ["clip_thick", less(`${mouth}+clip_thick`)], ["clip_thick", "clip_thick"], ["-front_reach", "clip_thick"], ["-front_reach", 0], [0, 0], [0, less(mouth)], ["-back_reach", less(mouth)]],
  };
  const rail: Shape = {
    kind: "extrude",
    h: "clip_wide",
    outline: [[0, "-clip_thick"], [`${channel}+6`, "-clip_thick"], [`${channel}+6`, top], [`${channel}+0.6`, top], [`${channel}+0.6`, under], [`${channel}+3`, under], [`${channel}+3`, 0], [3, 0], [3, under], [5.4, under], [5.4, top], [0, top]],
  };
  const brace: Shape = { kind: "extrude", h: "clip_wide", outline: [[-10, -20], [22, -1], [-10, -1]] };
  return cut(join(jaws, { kind: "join", of: [rail, brace], at: ["clip_thick/2", "clip_thick/2", 0], turn: [0, 0, "tilt_degrees"] }), box([200, mouth, "clip_wide+2"], [-100, less(`(${mouth})/2`), -1]));
}

export function clipOn(): Design {
  const clipY = `${mouth}+clip_thick-95`;
  const clip = "Hooks over the controller's top edge: the short jaw on its face, the long one along its back. The box slides into the rail on the other side.";
  return {
    ...emptyDesign(),
    sizes: [...clipOnMeasure.map((one) => ({ name: one.size, value: one.guess })), ...known, ...chosen],
    parts: [
      p("left-clip", "Left clip", "orange", [`${less(channel)}-12`, clipY, 0], clipOnClip(), `${clip} Print this one first and try it.`),
      p("right-clip", "Right clip", "orange", ["max(back_reach,front_reach)+4", clipY, 0], clipOnClip(), `${clip} The same shape as the left one.`),
      p("box", "Box", "blue", [-36, 60, 0], clipOnBox(), "Holds both Picos by their short ends, with their wires hanging below. One USB socket faces out of each end, so the power lead and the controller's lead can't be mixed up."),
      p("lid", "Lid", "grey", [36, 60, 0], clipOnLid(), "Snaps into the box one way round, with the screen behind its window. Its four feet stop the Picos lifting. It's printed face down."),
    ],
    note: "A box for two Picos and a small screen, held on an Xbox controller's top edge by two clips. Untried: nobody has printed it, and the controller's and the screen's sizes are guesses, so measure first. The box's own weight pulls the clips tight, they slide along it to where there's room on the controller, and one clip is quick to print again if it doesn't fit.",
    sure: "guess",
  };
}

export const clearOfMiddle = 16;

export function clipOnTogether(design: Design): Record<string, Mat> {
  const env = envOf(design);
  const n = (value: Num): number => evalNum(value, env) ?? 0;
  const half = n("clip_thick/2");
  const onController = (x: number): Mat => placed([x, -15, n(`${mouth}+clip_thick`)], [90, 0, 90]);
  const rail = multiply(onController(0), placed([half, half, 0], [0, 0, n("tilt_degrees")]));
  const intoRail: Mat = [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 3 + n(`(${channel})/2`), n("gap/2"), 0, 1];
  const boxAt = multiply(rail, intoRail);
  return { "left-clip": onController(-clearOfMiddle - n("clip_wide")), "right-clip": onController(clearOfMiddle), box: boxAt, lid: multiply(boxAt, placed([0, 0, n(tall) + n("lid")], [180, 0, 0])) };
}

export const cases: readonly Case[] = [
  {
    id: "clip-on",
    name: "Controller clip-on case",
    about: "Holds two Picos and a small screen on an Xbox controller. Never printed: measure first.",
    first: "Nobody has printed this. Measure these before you do: how thick your controller is (body_thick), how deep the plugged-on wires hang (jumper_depth) and the screen's board (screen_long, screen_deep).",
    simplified: "The controller is taken as a flat slab, since nobody has measured one. Soft tape in the clips makes up for its curves.",
    print: ["One clip. Try it on the controller, change its sizes and print it again until it holds.", "The second clip.", "The lid, to try the screen in it.", "The box, last: it's the slowest."],
    fit: [
      "Stick soft tape inside both jaws of each clip.",
      "Plug every jumper wire on first. Hold the box with the tall post inside it on your left.",
      "Lower the Picos in, wires down. The one that takes the power goes at the far side, its socket out of the left end. The controller's one goes at the near side, its socket out of the right end.",
      "Lay the screen face down in the lid with its pins nearest the middle of the lid, and hold it with tape or a dab of glue. Its wires hang down between the Picos.",
      "Press the lid on: it should click, and it only goes one way round.",
      "Slide a clip on from each end of the box, hook both over the controller's top edge, and slide them clear of the pairing button and the bumpers. A bit of tape stops them creeping.",
      "The power lead goes in at POWER. The controller's adapter and lead go in at PAD. Never plug PAD into a computer while its power wire is on.",
    ],
    measure: clipOnMeasure,
    sources: [caseSources.picoW, caseSources.xboxPad, caseSources.smallScreen],
    make: clipOn,
    together: clipOnTogether,
  },
];

const notes = new Map(cases.map((one) => [one.id, one.make().note]));

export function caseFor(design: Pick<Design, "note" | "sure">): Case | null {
  if (design.sure !== "guess" || design.note === "") return null;
  return cases.find((one) => notes.get(one.id) === design.note) ?? null;
}

export function measured(one: Case, design: Pick<Design, "sizes">): (Measure & { now: number | null; guessed: boolean })[] {
  return one.measure.map((each) => {
    const now = design.sizes.find((size) => size.name === each.size)?.value ?? null;
    return { ...each, now, guessed: now === each.guess };
  });
}
