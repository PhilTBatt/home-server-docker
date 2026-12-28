import { emptyDesign, type Axis, type Colour, type Design, type Joint, type Part, type Shape, type Vec } from "./model.js";
import type { V3 } from "./pose.js";
import { archTop, batteryDoor, block, deck, deckAt, facing, headDown, holder, hood, leaning, lens, lobe, lobeLean, low, middle, onSlope, phone, roof, sensor, sensorBoard, sensorHead, shell, shelved, sidePanel, split, sweepServo, tub, two } from "./rover-body.js";
import { motorBody, motorCap, motorPlate, seat } from "./rover-motors.js";
import { at, barrel, box, cap, cut, cyl, half, join, pinAt, ring, roller, wheel } from "./rover-wheel.js";

export const roverGap = 0.25;
export const roverSizes = { axle: 1.75, spline: 4.7, motor: 1, phonelong: 150, phonewide: 72, phonethick: 9 } as const;
type SizeName = keyof typeof roverSizes;

const p = (id: string, name: string, colour: Colour, place: Vec, shape: Shape, does: string, turn: Vec = [0, 0, 0]): Part => ({ id, name, colour, at: place, turn, shape, does });
const j = (id: string, part: string, on: string | null, kind: Joint["kind"] = "fixed", place: V3 = [0, 0, 0], axis: Axis = "z", more: Partial<Joint> = {}): Joint => ({ id, part, on, kind, at: place, axis, min: null, max: null, spring: "none", free: false, ...more });
const made = (sizes: readonly SizeName[], parts: Part[], note: string, more: Partial<Pick<Design, "joints" | "links" | "drive" | "back" | "sure">> = {}): Design => ({ ...emptyDesign(), gap: roverGap, sizes: sizes.map((name) => ({ name, value: roverSizes[name] })), parts, note, joints: parts.slice(1).map((part) => j(`${part.id}-held`, part.id, (parts[0] as Part).id)), ...more });
const spun = (turn: number, ...of: Shape[]): Shape => ({ ...join(...of), turn: [0, 0, turn] });
const placedAs = (shape: Shape, place: Vec, turn: Vec): Shape => ({ ...join(shape), at: place, turn });

const motorWords = "motor is 1 for the FS90R, 2 for the yellow TT, 3 for the N20, 4 for the 28BYJ-48.";
const upright: Vec = [-90, 0, 0];
const lying = (turn: number, u: number, shape: Shape = roller(), long: number = wheel.long): Shape => ({ ...join(at(shape, [pinAt, long / 2, u], [90, 0, 0])), turn: [0, 0, turn] });
const others = (turns: readonly number[], u: number): Shape[] => turns.map((turn) => lying(turn, u, cut(barrel(), cyl("axle/2+gap", 20, [0, 0, -10])), 0));

export function omniWheel(): Design {
  const axle = 33;
  const mid: V3 = [0, 0, axle];
  const seen = (turn: number, u: number): V3 => [two(pinAt * Math.cos((turn * Math.PI) / 180)), u, two(axle - pinAt * Math.sin((turn * Math.PI) / 180))];
  const over: Vec = [90, 0, 0];
  const parts = [
    p("stand", "Stand", "grey", [0, 0, 0], block([-18, 18], [-22, -14], [3, two(axle - seat.tall / 2)]), "Stands in for the rover's body, which holds the motor's plate."),
    p("plate", "Motor plate", "grey", [0, -16, axle], spun(90, motorPlate()), "Holds the motor. On the rover it slides down into the body with the motor on it. Its holes follow the size called motor.", over),
    p("motor", "Motor", "blue", [0, -20, axle], spun(-90, motorBody()), "The one you pick with the size called motor, drawn from its maker's sizes.", upright),
    p("motor-cap", "Motor cap", "white", [0, -wheel.half, axle], spun(90, motorCap()), "Pushes onto the motor's shaft and clamps the pins of the row beside it. The only part of the wheel that changes with the motor.", over),
    p("half-in", "Inner half", "white", mid, spun(-30, half()), "Six posts hold six pins. It's the same print as the outer half, turned over.", over),
    p("half-out", "Outer half", "white", mid, half(), "Back to back with the inner half, its rollers fill that row's gaps. The three screw holes only line up the right way.", upright),
    p("pins", "Pins", "yellow", mid, join(...[0, 1].map((row) => ring(cyl("axle/2", wheel.pin, [pinAt, wheel.pin / 2, row === 0 ? wheel.half : -wheel.half], [90, 0, 0]), wheel.rollers, row * 30))), "Twelve bits of 1.75 mm filament, 22 mm long. The wheel grips them and the rollers turn on them.", upright),
    p("roller-under", "Roller underneath", "black", mid, lying(90, -wheel.half), "The one on the floor. It lets the wheel slide sideways as easily as it rolls forwards.", upright),
    p("roller-over", "Roller on top", "black", mid, lying(270, -wheel.half), "In the inner row, straight above the one on the floor.", upright),
    p("roller-ahead", "Roller in front", "black", mid, lying(0, wheel.half), "In the outer row, which sits in the inner row's gaps, so one row or the other always touches.", upright),
    p("roller-behind", "Roller behind", "black", mid, lying(180, wheel.half), "Fatter in the middle than at its ends: its side is a slice of the wheel's own circle.", upright),
    p("rollers", "The other rollers", "black", mid, join(...others([60, 120, 240, 300], wheel.half), ...others([30, 150, 210, 330], -wheel.half)), "Twelve in all, in two rows of six.", upright),
    p("outer-cap", "Wheel cap", "orange", [0, two(wheel.half + wheel.cap), axle], cap(), "Clamps the outer row's pins. Three M3 screws 20 mm long go through it and both halves into the motor cap.", over),
    p("track", "Track", "grey", [0, 0, 0], box([60, 74, 1]), "Slides the floor sideways under the wheel, so you can see the roller give."),
    p("strip", "Strip of floor", "brass", [23, 0, 1], box([120, 60, 2]), "Forwards, the whole wheel turns on it. Sideways, only the roller that touches it does."),
  ];
  return made(["motor", "axle", "spline"], parts, `An omni wheel: twelve small rollers round its edge, so it drives forwards and slides sideways. 60 mm across, for the Printed rover. ${motorWords} Simplified: only four rollers turn here, and the stand isn't a print.`, {
    sure: "known",
    joints: [
      ...["plate", "motor"].map((id) => j(`${id}-held`, id, "stand")),
      j("wheel-turn", "half-in", "stand", "turn", mid, "y"),
      ...["motor-cap", "half-out", "pins", "rollers", "outer-cap"].map((id) => j(`${id}-held`, id, "half-in")),
      j("under-turn", "roller-under", "half-in", "turn", seen(90, -wheel.half), "x"),
      j("over-turn", "roller-over", "half-in", "turn", seen(270, -wheel.half), "x"),
      j("ahead-turn", "roller-ahead", "half-out", "turn", seen(0, wheel.half), "z"),
      j("behind-turn", "roller-behind", "half-out", "turn", seen(180, wheel.half), "z"),
      j("track-slide", "track", null, "slide", [0, 0, 0], "y", { min: -10, max: 10 }),
      j("strip-slide", "strip", "track", "slide", [0, 0, 0], "x", { min: -50, max: 5 }),
    ],
    links: [
      { kind: "ratio", from: "track-slide", to: "under-turn", ratio: two(180 / (Math.PI * wheel.roller)), frame: null },
      { kind: "ratio", from: "wheel-turn", to: "strip-slide", ratio: Math.round((-Math.PI * wheel.r * 10000) / 180) / 10000, frame: null },
    ],
    drive: [
      { joint: "track-slide", by: "hand", from: 0, to: 8, rpm: 20 },
      { joint: "track-slide", by: "hand", from: 8, to: -8, rpm: 20 },
      { joint: "track-slide", by: "hand", from: -8, to: 0, rpm: 20 },
      { joint: "wheel-turn", by: "motor", from: 0, to: 90, rpm: 15 },
    ],
    back: false,
  });
}

type Side = { place: V3; turn: Vec; spin: number };
export const sideOf = (which: keyof typeof facing, far: number): Side => {
  const turn = facing[which];
  return { place: [two(far * Math.cos((turn * Math.PI) / 180)), two(far * Math.sin((turn * Math.PI) / 180)), seat.axle], turn: [0, 90, turn], spin: which === "right" ? 180 : 0 };
};

const frontPair = (far: number, shape: Shape): Shape => ({ kind: "ring", of: placedAs(shape, [...sideOf("left", far).place.slice(0, 2), 0] as Vec, [0, 90, facing.left]), count: 2, around: "x" });
const frame = (): Shape => ({ kind: "ring", of: cut(cyl(wheel.post, 6.5), ring(box([24, 17.3, 9], [29.2, 0, -1]), 6), cyl(wheel.bore, 9, [0, 0, -1])), count: 2, around: "x", turn: [0, 0, 15] });
const caps = (): Shape => join(cut(cyl(wheel.post, wheel.cap, [0, 0, wheel.half]), ring(box([24, 17.3, 9], [29.2, 0, 5]), 6, 15), cyl(wheel.bore, 9, [0, 0, 5])), ring(cyl(2.75, 2.8, [wheel.bolts, 0, wheel.half + wheel.cap]), 3));
const tyres = (): Shape => ({ kind: "ring", of: ring(at(barrel(), [pinAt, 0, wheel.half], [90, 0, 0]), 6), count: 2, around: "x", turn: [0, 0, 15] });

export function rover(): Design {
  const back = sideOf("back", middle);
  const backSeat = sideOf("back", seat.in);
  const head: V3 = [sensor.x, 0, sensor.under];
  const panel = (turn: number) => onSlope(turn, lobe.foot, 48, lobeLean);
  const lift: Vec = [0, 0, seat.axle];
  const parts = [
    p("body", "Body", "black", [0, 0, 0], tub(false), "The one big print at the bottom. Everything else bolts to it. Three slots hold the motors a third of a turn apart."),
    p("motors", "Motors", "blue", lift, join(frontPair(seat.in, motorBody(false)), placedAs(motorBody(false), [-seat.in, 0, 0], backSeat.turn)), "Three alike, shafts pointing straight out. Pick which with the size called motor. Front left, front right and back, as the robot's program has them."),
    p("plates", "Motor plates", "grey", lift, join(frontPair(seat.out, at(motorPlate(false), [0, 0, 0], [180, 0, 0])), placedAs(at(motorPlate(false), [0, 0, 0], [180, 0, 0]), [-seat.out, 0, 0], backSeat.turn)), "Each motor's on one. They slide down into the body, and the top holds them in. The front right one goes in upside down."),
    p("motor-cells", "Box of four AA cells", "green", [-2, 0, low], box([63, 58, 16]), "Runs the motors and nothing else. It's the heaviest thing in here, so it sits lowest."),
    p("battery-door", "Battery door", "black", [0, 0, 0], batteryDoor(), "Underneath. Four bolts, and the motors' cells come out without taking anything else apart."),
    p("small-servo", "Small servo", "blue", [0, 0, 0], sweepServo(), "The starter kit's. It turns the distance sensor from side to side."),
    p("sensor-head", "Sensor head", "orange", head, sensorHead(), "Holds the distance sensor on the servo's arm, tipped up 10 degrees so it doesn't hear the floor."),
    p("sensor", "Distance sensor", "steel", head, sensorBoard(), "The HC-SR04. The robot stops by itself for what this hears ahead."),
    p("deck", "Deck", "black", [0, 0, 0], deck(false), "A shelf over the motors for the Pico, with notches at its edge for the wires to come up through."),
    p("breadboard", "Breadboard and Pico", "white", [shelved.breadboard, 0, two(deckAt + 3)], join(box([55, 82.6, 9.3]), box([21, 51, 3], [0, 1.3, 17])), "Half-size, across the back, with the Pico's USB socket to the left. No soldering."),
    p("pico-cells", "Box of three AA cells", "green", [shelved.cells, 0, two(deckAt + 3)], box([47, 68, 17]), "Runs the Pico through its USB lead. A thin USB power bank up to 47 by 68 by 17 mm does instead."),
    p("top", "Top", "white", [0, 0, 0], shell(false), "Arches over the wheels and sloping sides, in one print. It covers every wire and holds the motor plates down."),
    p("hood", "Hood", "orange", [0, 0, 0], hood(), "Bolts across the front arches, over the sensor. The hole's for the screwdriver that holds the sensor's arm on."),
    p("phone-holder", "Phone holder", "black", leaning.at, holder(false), "Two bolts behind the phone. The phone slides in from above. Set phonelong, phonewide and phonethick to fit yours.", leaning.turn),
    p("phone", "Your spare phone", "steel", [0, 0, 0], placedAs(join(phone(), lens()), leaning.at, leaning.turn), "On its side with its back to the front, so its best camera looks ahead."),
    p("roof", "Roof", "orange", [0, 0, 0], roof(), "Four bolts, and you can reach the Pico, the wires and the small battery box."),
    p("side-left", "Left side panel", "orange", panel(120).at, sidePanel(), "The hatch. With one bolt in a top corner it swings up, and behind it are the two leads you pull to switch the rover off.", panel(120).turn),
    p("side-right", "Right side panel", "orange", panel(-120).at, sidePanel(), "The same print as the left one. Driver boards for other motors go behind it.", panel(-120).turn),
    p("wheels-front", "Front wheels", "white", lift, frontPair(middle, frame()), "Two omni wheels, 60 degrees either side of straight ahead."),
    p("rollers-front", "Front rollers", "black", lift, frontPair(middle, tyres()), "Rubbery filament (TPU) grips best. Plain PLA works, and slides more."),
    p("caps-front", "Front wheel caps", "orange", lift, join({ ...frontPair(middle, caps()) }), "Three visible bolts hold each wheel together."),
    p("wheel-back", "Back wheel", "white", back.place, frame(), "Straight behind. Going forwards it doesn't turn: it slides along on its rollers.", back.turn),
    p("rollers-back", "Back rollers", "black", back.place, tyres(), "Two rows, so one roller or another always touches the floor.", back.turn),
    p("cap-back", "Back wheel cap", "orange", back.place, caps(), "The same as the front ones.", back.turn),
  ];
  const own: Readonly<Record<string, Joint>> = {
    "sensor-head": j("head-turn", "sensor-head", "small-servo", "turn", head, "z", { min: -45, max: 45 }),
    sensor: j("sensor-held", "sensor", "sensor-head"),
    "wheel-back": j("back-turn", "wheel-back", "body", "turn", back.place, "x"),
    "rollers-back": j("rollers-back-held", "rollers-back", "wheel-back"),
    "cap-back": j("cap-back-held", "cap-back", "wheel-back"),
  };
  return made(["motor", "phonelong", "phonewide", "phonethick", "axle"], parts, `A small rover on three omni wheels, 20 cm across: it can go any way and spin on the spot. Your spare phone is its eyes. ${motorWords} Simplified: wires, bolts and the wheels' insides are only in the prints. Checks minds it as one print, which it isn't: check the print files instead. Nobody has printed one yet.`, {
    joints: parts.slice(1).map((part) => own[part.id] ?? j(`${part.id}-held`, part.id, "body")),
    drive: [
      { joint: "head-turn", by: "motor", from: 0, to: 45, rpm: 20 },
      { joint: "head-turn", by: "motor", from: 45, to: -45, rpm: 20 },
      { joint: "head-turn", by: "motor", from: -45, to: 0, rpm: 20 },
      { joint: "back-turn", by: "motor", from: 0, to: 360, rpm: 60 },
    ],
  });
}

export type Print = { id: string; name: string; colour: string; times: number; about: string; sizes: readonly SizeName[]; parts: () => Part[]; tip: string };

export const prints: readonly Print[] = [
  {
    id: "wheel-rollers",
    name: "Rover wheel rollers, print 3",
    colour: "black",
    times: 3,
    about: "Twelve rollers, for one wheel. Print these and one hub first, and try them.",
    sizes: ["axle"],
    parts: () => [p("rollers", "Twelve rollers", "black", [-27, -18, 0], { kind: "repeat", of: { kind: "repeat", of: roller(), count: 4, step: [18, 0, 0] }, count: 3, step: [0, 18, 0] }, "Standing on end, so they come out round. Rubbery filament (TPU) grips best, PLA works.")],
    tip: "If they stick on a bit of filament, make the gap 0.05 bigger. If they rattle, make it smaller.",
  },
  {
    id: "wheel-hub",
    name: "Rover wheel hub, print 3",
    colour: "white",
    times: 3,
    about: "Two halves and the cap that fits your motor, for one wheel.",
    sizes: ["motor", "axle", "spline"],
    parts: () => [
      p("half-one", "Wheel half", "white", [-62, 0, 0], half(), "Pins lie in its grooves. Both halves are the same."),
      p("half-two", "Wheel half again", "white", [0, 0, 0], half(), "Goes back to back with the other."),
      p("motor-cap", "Motor cap", "white", [62, 0, 0], motorCap(), "Fits the motor's shaft. Change the size called motor and this is the part that changes."),
    ],
    tip: "The FS90R's teeth bite into a plain round hole. If it won't push on, make spline 0.1 bigger. If it slips, 0.1 smaller.",
  },
  {
    id: "wheel-cap",
    name: "Rover wheel cap, print 3",
    colour: "orange",
    times: 3,
    about: "The outside of one wheel, by itself so it can be another colour.",
    sizes: ["axle"],
    parts: () => [p("wheel-cap", "Wheel cap", "orange", [0, 0, 0], cap(), "Its grooves face up on the printer and inwards on the wheel.")],
    tip: "Three M3 screws 20 mm long go through it.",
  },
  {
    id: "motor-plates",
    name: "Rover motor plates, print 1",
    colour: "black",
    times: 1,
    about: "Three plates that hold your motors and slide into the body.",
    sizes: ["motor"],
    parts: () => [p("motor-plates", "Three motor plates", "black", [-36, 0, 0], { kind: "repeat", of: motorPlate(), count: 3, step: [36, 0, 0] }, "One for each motor. Change the size called motor and the holes change to fit it.")],
    tip: "Set motor to the same number here and in the wheel hub.",
  },
  {
    id: "body",
    name: "Rover body, print 1",
    colour: "black",
    times: 1,
    about: "The big one at the bottom that everything bolts to.",
    sizes: [],
    parts: () => [p("body", "Body", "black", [-1.5, 0, -low], tub(), "Slots for three motors, a hole for the battery box, and posts for every bolt.")],
    tip: "It's the longest print, so do the wheels first.",
  },
  {
    id: "deck",
    name: "Rover deck and battery door, print 1",
    colour: "black",
    times: 1,
    about: "The shelf for the Pico, and the door under the motors' cells.",
    sizes: [],
    parts: () => [
      p("deck", "Deck", "black", [-40, 0, two(deckAt + 3)], deck(), "Printed upside down: its ribs hold the motor plates upright.", [180, 0, 0]),
      p("battery-door", "Battery door", "black", [56, 0, low], batteryDoor(), "Four bolts hold it on underneath.", [180, 0, 90]),
    ],
    tip: "The slots are for cable ties.",
  },
  {
    id: "top",
    name: "Rover top, print 1",
    colour: "white",
    times: 1,
    about: "Wheel arches and sloping sides, in one go.",
    sizes: [],
    parts: () => [p("top", "Top", "white", [-1.5, 0, -split], shell(), "Prints the way up it's used. The arches are at 45 degrees so they hold themselves up, and a short flat bit bridges.")],
    tip: "The slicer may offer supports for the tops of the arches. Say no.",
  },
  {
    id: "trim",
    name: "Rover trim, print 1",
    colour: "orange",
    times: 1,
    about: "Roof, hood, two side panels and the sensor's head, in your brightest colour.",
    sizes: [],
    parts: () => [
      p("roof", "Roof", "orange", [-62, 0, -88], roof(), "Lifts off to reach the Pico."),
      p("hood", "Hood", "orange", [-58, 0, -archTop], hood(), "Goes across the front arches."),
      p("side-one", "Side panel", "orange", [92, -66, 0], sidePanel(), "Covers the way in to the wires.", [0, 0, 90]),
      p("side-two", "Side panel again", "orange", [92, 0, 0], sidePanel(), "The same, for the other side.", [0, 0, 90]),
      p("sensor-head", "Sensor head", "orange", [62, 74, headDown.at[2]], sensorHead(), "Face down, so its front comes out clean. The sensor drops in from the open end.", headDown.turn),
    ],
    tip: "Only the sensor's head does a job the rover can't drive without.",
  },
  {
    id: "phone-holder",
    name: "Rover phone holder, print 1",
    colour: "black",
    times: 1,
    about: "Measure your phone, set its three sizes and print.",
    sizes: ["phonelong", "phonethick"],
    parts: () => [p("phone-holder", "Phone holder", "black", [0, -15, 0], holder(), "On its back. The lips lean in at 45 degrees and hold the phone's edges.")],
    tip: "phonelong is the phone's long side and phonethick is how thick it is, out of its case.",
  },
];

export function printDesign(print: Print): Design {
  const often = print.times === 1 ? "Print this once" : `Print this ${print.times === 3 ? "three" : print.times} times`;
  const picks = print.sizes.includes("motor") ? ` ${motorWords}` : "";
  return made(print.sizes, print.parts(), `${often}, flat as it lies, 0.2 mm layers, three walls, no supports. ${print.tip}${picks} Simplified: nothing, this is the part itself. Nobody has printed it yet.`);
}
