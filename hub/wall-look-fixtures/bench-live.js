// @ts-check

/** @typedef {import("../src/bench/build.js").Build} Build */

const pico = { id: "pico1", kind: "pico", at: [...Array.from({ length: 20 }, (_, i) => `c${i + 1}`), ...Array.from({ length: 20 }, (_, i) => `h${20 - i}`)] };
export const lampBoard = {
  v: 1,
  board: "half",
  parts: [{ id: "bat1", kind: "battery", at: ["tp1", "tn1"], value: 9 }, { id: "r1", kind: "resistor", at: ["b5", "b9"], value: 330 }, { id: "led1", kind: "led", at: ["e12", "e13"], colour: "red" }],
  wires: [{ id: "w1", from: "tp3", to: "a5", colour: "red" }, { id: "w2", from: "c9", to: "c12", colour: "blue" }, { id: "w3", from: "a13", to: "tn20", colour: "black" }, { id: "w4", from: "j3", to: "a22", colour: "white" }],
  code: "",
};
export const roomBoard = {
  v: 1,
  board: "full",
  parts: [pico, { id: "sht1", kind: "sht", at: ["a30", "a31", "a32", "a33", "a34"], value: 21, set: 0.45 }, { id: "pir1", kind: "pir", at: ["a46", "a47", "a48"], set: 0 }],
  wires: [{ id: "w1", from: "j5", to: "bp5", colour: "red" }, { id: "w2", from: "j3", to: "bn3", colour: "black" }, { id: "w3", from: "b7", to: "b33", colour: "yellow" }, { id: "w4", from: "b2", to: "b60", colour: "white" }],
  code: "",
};
export const padBoard = {
  v: 1,
  board: "full",
  parts: [pico, { id: "kp1", kind: "keypad", at: ["b1", "b2", "b4", "b5", "b6", "b7", "b9", "b10"] }],
  wires: [],
  code: "",
};
const names = ["The parts", "Battery", "Red: plus", "Resistor", "Red LED", "Blue: LED", "Black: back", "White: spare", "Meter check", "Look it over", "Plug it in"];
/** @type {Record<string, string>} */
const called = { bat1: "Battery", r1: "Resistor", led1: "Red LED", pico1: "Pico", sht1: "Temperature sensor", pir1: "Motion sensor", kp1: "Keypad" };
const level = { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } };
export const halfLive = { board: /** @type {const} */ ("half"), rails: level, at: 1_766_640_000_000 };
export const fullLive = { board: /** @type {const} */ ("full"), rails: level, at: 1_766_640_000_000 };

/** @param {{ at: number, big: string, sub: string, done?: string, over?: string, circuit?: any, lit?: { parts: string[], joins: string[] }, placed?: { parts: string[], joins: string[] }, ends?: [string, string] | null, build: Partial<Build>, tone?: string, guest?: boolean, more?: Record<string, unknown> }} step */
export function step({ at, big, sub, done = "It’s in, and sits flat.", over, circuit = lampBoard, lit = { parts: [], joins: [] }, placed, ends = null, build, tone = "jarvis", guest = false, more = {} }) {
  const draw = {
    thing: "circuit",
    id: "walk circuit-7",
    key: at + 1,
    circuit,
    frame: null,
    stale: false,
    apart: false,
    lit,
    placed: placed ?? { parts: circuit.parts.map((/** @type {{ id: string }} */ one) => one.id), joins: circuit.wires.map((/** @type {{ id: string }} */ one) => one.id) },
    names: Object.fromEntries(lit.parts.map((id) => [id, called[id] ?? id])),
    ends,
    foot: [...(over === undefined ? [] : [over]), `Done when: ${done}`],
    listening: false,
    heard: null,
    steps: names,
    at,
    build: { kind: "words", need: null, mark: null, live: null, note: null, saw: null, ...build },
    ...more,
  };
  const body = { kick: `Step ${at} of ${names.length - 1}`, big, sub, rows: [["Next", names[at + 1] ?? "That’s it"]], state: "ok", tone, draw };
  return { kind: "look", id: "bench", title: "The workbench", under: "Building the lamp.", bar: "steps", at: "2026-12-25T10:00:00.000Z", opens: "bench", guest, tabs: names.map((name, i) => ({ id: i === at ? "bench" : `stepa${"abcdefghijklm"[i]}`, name, chip: i === 0 ? "•" : String(i), body: i === at ? body : null })) };
}

export const needs = {
  resistor: { kind: "resistor", name: "330 ohm resistor", look: "A small bead with a wire at each end. Its bands are orange, orange, brown, gold, or orange, orange, black, black, brown if it has five.", value: 330, bands: ["orange", "orange", "brown", "gold"], bands5: ["orange", "orange", "black", "black", "brown"] },
  led: { kind: "led", name: "red LED", look: "A small red or clear dome on two legs. The long leg is plus, and the rim is flat beside the short one.", colour: "red" },
  blue: { kind: "wire", name: "blue wire", look: "A jumper wire with a pin at each end, 5 centimetres or longer.", colour: "blue" },
  white: { kind: "wire", name: "white wire", look: "A jumper wire with a pin at each end, 9 centimetres or longer.", colour: "white" },
  black: { kind: "wire", name: "black wire", look: "A jumper wire with a pin at each end, 5 centimetres or longer.", colour: "black" },
  meter: { kind: "meter", name: "meter", look: "Your multimeter, on continuity: the setting that beeps when the two probes touch." },
  pico: { kind: "pico", name: "Pico", look: "The green Raspberry Pi board with a USB socket at one end and 20 pins down each side." },
  keypad: { kind: "keypad", name: "keypad", look: "Sixteen keys in four rows, with eight leads on one ribbon. It sits beside the board." },
  sensor: { kind: "sht", name: "temperature sensor", look: "A small board with five pins, their names printed beside them from VIN to SDA.", value: 21 },
  longest: { kind: "bme", name: "temperature, humidity and pressure sensor on a purple board", look: "A small purple board with six pins along one edge, their names printed beside them from VCC at one end to CS at the other, and a tiny silver can in its middle.", value: 21 },
};

const loop = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d) => [x, y, x + w, y, x + w, y + d, x, y + d];
const hole = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d) => [x, y, x, y + d, x + w, y + d, x + w, y];
const round = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, points = 20) => Array.from({ length: points }, (_, i) => [x + r * Math.cos((i * 2 * Math.PI) / points), y + r * Math.sin((i * 2 * Math.PI) / points)]).flat().map((one) => Math.round(one * 10) / 10);
const turned = (/** @type {number[]} */ points, /** @type {number} */ degrees) => points.map((_, i) => {
  const [c, s] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
  const [x, y] = [points[i - (i % 2)] ?? 0, points[i - (i % 2) + 1] ?? 0];
  return Math.round((i % 2 === 0 ? 170 + (x - 170) * c - (y - 100) * s : 100 + (x - 170) * s + (y - 100) * c) * 10) / 10;
});
/** @param {string} id @param {string} name @param {number} high @param {number} layers @param {(z: number) => number[][]} loops */
const printed = (id, name, high, layers, loops) => ({ id, name, colour: "#8c97a3", boxes: [], layers: Array.from({ length: layers }, (_, i) => ({ z: Math.round(((i + 1) * high * 10) / layers) / 10, loops: loops(((i + 0.5) * high) / layers) })), high });
export const tidy = {
  size: [215, 140, 40],
  bed: 256,
  pieces: [
    printed("p1", "Box", 40, 10, (z) => (z < 4 ? [loop(0, 0, 90, 60)] : [loop(0, 0, 90, 60), hole(3, 3, 84, 54)])),
    printed("p2", "Drawer", 15, 8, (z) => (z < 2 ? [loop(100, 0, 76, 50)] : [loop(100, 0, 76, 50), hole(102, 2, 72, 46)])),
    printed("p3", "Lid", 6, 6, (z) => (z < 3 ? [loop(0, 70, 90, 60)] : [loop(4, 74, 82, 52)])),
    printed("p4", "Knob", 12, 8, (z) => [round(200, 20, z < 6 ? 5 : 9)]),
    printed("p5", "Handle", 6, 5, () => [turned(loop(145, 95, 50, 10), 30)]),
    printed("p6", "Foot", 8, 6, () => [round(200, 60, 10)]),
  ],
};
const tidySteps = [
  { pieces: ["p1"], on: null, where: "start", way: "as-printed" },
  { pieces: ["p2"], on: "p1", where: "inside", way: "as-printed" },
  { pieces: ["p3"], on: "p1", where: "above", way: "upside-down" },
  { pieces: ["p4"], on: "p3", where: "above", way: "as-printed" },
  { pieces: ["p5"], on: "p1", where: "front", way: "on-its-side" },
  { pieces: ["p6"], on: "p1", where: "below", way: "as-printed" },
  { pieces: [], on: null, where: "above", way: "as-printed" },
];
const tidyWords = [["Box", "Stand the box on the desk, open side up."], ["Drawer", "Drop the drawer into the box. It’s a loose fit."], ["Lid", "Turn the lid over and press it onto the box until it clicks."], ["Knob", "Push the knob into the middle of the lid."], ["Handle", "Glue the handle along the front of the box, on its side."], ["Foot", "Glue the foot under the middle of the box."], ["Let it dry", "Leave it for an hour before you put anything in it."]];
const tidySizes = ["90 by 60 mm, 40 mm tall as printed", "76 by 50 mm, 15 mm tall as printed", "90 by 60 mm, 6 mm tall as printed", "18 by 18 mm, 12 mm tall as printed", "50 by 10 mm, 6 mm tall as printed", "20 by 20 mm, 8 mm tall as printed"];

/** @param {number} at @param {any} [goes] @param {any} [outline] */
export function putting(at, goes = { places: "rough", steps: tidySteps }, outline = tidy) {
  const [big, sub] = tidyWords[at - 1] ?? ["6 pieces", "Box, drawer, lid, knob, handle and foot. Say “next step” to start."];
  const lit = tidySteps[at - 1]?.pieces ?? [];
  const placed = at === 0 ? outline.pieces.map((/** @type {any} */ piece) => piece.id) : tidySteps.slice(0, at).flatMap((one) => one.pieces);
  const page = step({ at, big, sub, done: "It doesn’t rattle.", tone: "media", lit: { parts: lit, joins: [] }, placed: { parts: placed, joins: [] }, build: { kind: "piece", need: lit.length === 0 ? null : { kind: "piece", name: big, look: tidySizes[at - 1] ?? "" }, .../** @type {any} */ (goes === null ? {} : { goes }) }, more: { thing: "outline", id: "walk model-0a1b2c3d", circuit: undefined, outline, apart: at === 0, names: Object.fromEntries((at === 0 ? outline.pieces.map((/** @type {any} */ piece) => piece.id) : lit).map((/** @type {string} */ id) => [id, outline.pieces.find((/** @type {any} */ piece) => piece.id === id)?.name])), steps: ["The parts", ...tidyWords.map(([name]) => name)] } });
  return { ...page, under: "Putting the desk tidy together.", tabs: ["The parts", ...tidyWords.map(([name]) => name)].map((name, i) => ({ id: i === at ? "bench" : `stepa${"abcdefghijklm"[i]}`, name, chip: i === 0 ? "•" : String(i), body: i === at ? /** @type {any} */ ({ ...page.tabs.find((tab) => tab.id === "bench")?.body, kick: at === 0 ? "Desk tidy" : `Step ${at} of ${tidyWords.length}` }) : null })) };
}

export const wires = {
  blue: { at: 5, big: "Blue: LED", sub: "Blue wire from c9 to c12, the LED’s long leg.", tone: "field", lit: { parts: [], joins: ["w2"] }, ends: /** @type {[string, string]} */ (["LED", "LED"]), build: { kind: "wire", need: needs.blue, mark: { holes: ["c9", "c12"], wire: { from: "c9", to: "c12", colour: "blue" }, part: null } } },
  white: { at: 7, big: "White: spare", sub: "White wire from j3, across the gap, to a22.", tone: "soft", lit: { parts: [], joins: ["w4"] }, ends: /** @type {[string, string]} */ (["j3", "a22"]), build: { kind: "wire", need: needs.white, mark: { holes: ["j3", "a22"], wire: { from: "j3", to: "a22", colour: "white" }, part: null } } },
  black: { at: 6, big: "Black: back", sub: "Black wire from a13 to the bottom minus rail.", tone: "stone", lit: { parts: [], joins: ["w3"] }, ends: /** @type {[string, string]} */ (["LED", "− rail"]), build: { kind: "wire", need: needs.black, mark: { holes: ["a13", "tn20"], wire: { from: "a13", to: "tn20", colour: "black" }, part: null } } },
};

/** @param {any} one @param {Partial<Build>} more */
const live = (one, more = {}) => step({ ...one, build: { ...one.build, live: one.circuit?.board === "full" ? fullLive : halfLive, ...more } });
const resistor = { at: 3, big: "Resistor", sub: "The 330 ohm resistor goes from b5 to b9, either way round.", lit: { parts: ["r1"], joins: [] }, build: { kind: "part", need: needs.resistor, mark: { holes: ["b5", "b9"], wire: null, part: "r1" } } };
const led = { at: 4, big: "Red LED", sub: "The long leg goes in e12, and the short one in e13.", tone: "bad", lit: { parts: ["led1"], joins: [] }, build: { kind: "part", need: needs.led, mark: { holes: ["e12", "e13"], wire: null, part: "led1" } } };
const seat = { at: 1, big: "Seat the Pico", sub: "Its USB socket hangs off the left end, and pin 1 goes in c1.", circuit: roomBoard, lit: { parts: ["pico1"], joins: [] }, placed: { parts: ["pico1"], joins: [] }, build: { kind: "part", need: needs.pico, mark: { holes: pico.at, wire: null, part: "pico1" } } };
const sensor = { at: 4, big: "Air sensor", sub: "The temperature sensor goes in a30 to a34, VIN in column 30.", circuit: roomBoard, lit: { parts: ["sht1"], joins: [] }, build: { kind: "part", need: needs.sensor, mark: { holes: ["a30", "a31", "a32", "a33", "a34"], wire: null, part: "sht1" } } };
const keypad = { at: 2, big: "Keypad", sub: "Its eight leads go in b1 to b10, the row leads first.", circuit: padBoard, lit: { parts: ["kp1"], joins: [] }, build: { kind: "part", need: needs.keypad, mark: { holes: padBoard.parts[1]?.at ?? [], wire: null, part: "kp1" } } };
const meter = { at: 8, big: "Meter check", sub: "Before any power, put the meter on the two bottom rails. It must not beep.", build: { kind: "check", need: needs.meter, mark: { holes: ["tp10", "tn10"], wire: null, part: null } } };
const over = { at: 9, big: "Look it over", sub: "Hands off for a moment. Hold your board against the drawing, a wire at a time.", done: "Everything matches the drawing.", build: { kind: "look", need: null, mark: null } };
const power = { at: 10, big: "Plug it in", sub: "Clip the battery on. The LED lights straight away.", build: { kind: "power", need: null, mark: null } };

export const wireLive = live(wires.blue);
export const whiteLive = live(wires.white);
export const blackLive = live(wires.black);
export const resistorLive = live(resistor);
export const ledLive = live(led);
export const picoLive = live(seat);
export const sensorLive = live(sensor);
export const keypadLive = live(keypad);
export const farLive = live({ at: 7, big: "White: across", sub: "White wire from b2 to b60, right along the board.", circuit: roomBoard, lit: { parts: [], joins: ["w4"] }, ends: ["Pin 2", "b60"], build: { ...wires.white.build, mark: { holes: ["b2", "b60"], wire: { from: "b2", to: "b60", colour: "white" }, part: null } } });
export const railLive = live({ at: 2, big: "Red: power", sub: "Red wire from j5, the Pico’s 3V3 pin, to bp5 on the top plus rail.", tone: "bad", circuit: roomBoard, lit: { parts: [], joins: ["w1"] }, ends: ["Pin 36", "+ rail"], build: { kind: "wire", need: { ...needs.blue, name: "red wire", colour: "red" }, mark: { holes: ["j5", "bp5"], wire: { from: "j5", to: "bp5", colour: "red" }, part: null } } });
export const meterLive = live(meter);
export const lookLive = live(over);
export const lookFullLive = live({ ...over, circuit: roomBoard });
export const powerLive = live(power);
export const longLive = live({ ...sensor, big: "Air sensor", sub: "The sensor goes in a30 to a34 with its names facing you, so that VIN is in column 30 and SDA is in column 34, one leg in each column and none of them bent.", over: "If it won’t sit flat, take it out and look for a bent pin, then straighten that with your nail and try again. It’s stiff the first time, so press on both ends at once and not on the silver can.", done: "Five pins are in five columns with VIN first, and the board sits level.", build: { ...sensor.build, need: needs.longest } });
export const tickedLive = live({ ...wires.black, build: { ...wires.black.build } }, { saw: { kind: "ticked", say: "That’s it. Black wire: a13 to the bottom minus rail.", hole: null, want: null } });
export const wrongLive = live(wires.blue, { saw: { kind: "wrong", say: "That looks like it’s in c13, and it wants c12. Check it.", hole: "c13", want: "c12" } });
export const wrongLong = live(wires.black, { saw: { kind: "wrong", say: "The black wire from a13 to the bottom minus rail looks like it’s in the bottom plus rail, and it wants the bottom minus rail, one up from there. Check it.", hole: "tp20", want: "tn20" } });
export const stopLive = live(over, { saw: { kind: "stop", say: "Stop, take the power off. Something’s joining plus straight to minus.", hole: null, want: null } });
export const hiddenRail = live(wires.black, { live: { ...halfLive, rails: { top: level.top, bottom: null } } });
export const listeningLive = live({ ...power, more: { listening: true } });
export const heardDrawn = step({ ...power, more: { listening: true, heard: "18:22" } });
export const wireDrawn = step(wires.blue);
export const resistorDrawn = step(resistor);
export const ledDrawn = step(led);
export const lostDrawn = step({ ...resistor, build: { ...resistor.build, note: "lost" } });
export const findingDrawn = step({ ...sensor, build: { ...sensor.build, note: "finding" } });
export const stoppedDrawn = step({ ...wires.white, build: { ...wires.white.build, note: "stopped" } });
export const tickedDrawn = step({ ...led, build: { ...led.build, saw: { kind: "ticked", say: "That’s it.", hole: null, want: null } } });
export const picoDrawn = step(seat);
export const keypadDrawn = step(keypad);
export const meterDrawn = step(meter);
export const lookDrawn = step(over);
export const powerDrawn = step(power);
export const wordsDrawn = step({ at: 9, big: "Fix it up", sub: "Fix the box to the wall.", build: {} });
export const pieceParts = putting(0);
export const pieceFirst = putting(1);
export const pieceInside = putting(2);
export const pieceAbove = putting(3);
export const pieceOnTop = putting(4);
export const pieceFront = putting(5);
export const pieceBelow = putting(6);
export const pieceGlue = putting(7);
export const pieceOnPlate = putting(3, null);
export const guestLive = live({ ...resistor, guest: true });
