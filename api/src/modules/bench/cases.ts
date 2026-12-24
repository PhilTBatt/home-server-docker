import type { WalkSource, WalkStep } from "../guides/walk.js";
import type { Adapted } from "./from-walk.js";
import type { Outline, OutlineBox, OutlinePiece } from "./types.js";

export type CaseSizes = {
  board_length: number;
  board_width: number;
  board_thickness: number;
  inner_length: number;
  inner_width: number;
  inner_height: number;
  wall: number;
  base_floor: number;
  lid: number;
  clearance: number;
  usb_slot_width: number;
  usb_slot_height: number;
  usb_slot_lift: number;
  cable_slot_width: number;
  cable_slot_height: number;
  sensor_window_length: number;
  sensor_window_width: number;
  sensor_window_from_end: number;
  second_window_diameter: number;
  rail_height: number;
  rail_width: number;
};
export type BoardCase = { id: string; file: string; title: string; names: readonly string[]; sizes: CaseSizes };

const small: CaseSizes = { board_length: 51, board_width: 21, board_thickness: 1, inner_length: 58, inner_width: 26, inner_height: 16, wall: 1.6, base_floor: 1.6, lid: 1.6, clearance: 0.25, usb_slot_width: 9, usb_slot_height: 4.5, usb_slot_lift: 2.5, cable_slot_width: 6, cable_slot_height: 3, sensor_window_length: 0, sensor_window_width: 0, sensor_window_from_end: 0, second_window_diameter: 0, rail_height: 2, rail_width: 1.2 };

export const cases: readonly BoardCase[] = [
  { id: "room", file: "room.scad", title: "The room board's case", names: ["room board", "room sensor", "room"], sizes: { ...small, inner_length: 86, inner_width: 56, inner_height: 26, sensor_window_length: 14, sensor_window_width: 14, sensor_window_from_end: 18, second_window_diameter: 12 } },
  { id: "filament-box", file: "filament-box.scad", title: "The filament box board's case", names: ["filament box board", "filament box", "filament box sensor", "filament"], sizes: small },
  { id: "door", file: "room-door.scad", title: "The door board's case", names: ["door board", "door sensor", "door", "room door"], sizes: small },
  { id: "window", file: "room-window.scad", title: "The window board's case", names: ["window board", "window sensor", "window", "room window"], sizes: small },
  { id: "doorway", file: "doorway.scad", title: "The doorway board's case", names: ["doorway board", "doorway sensor", "doorway"], sizes: { ...small, inner_length: 62, cable_slot_width: 12 } },
];

export function caseById(id: string): BoardCase | null {
  return cases.find((one) => one.id === id) ?? null;
}

export function caseNamed(name: string): BoardCase | null {
  const plain = name.toLowerCase().replace(/[’']s\b/g, "").replace(/[^a-z ]+/g, " ").replace(/ {2,}/g, " ").trim().replace(/^(?:the|my|a) /, "");
  const found = /^(.+?) (?:case|box case)$/.exec(plain)?.[1];
  return found === undefined ? null : (cases.find((one) => one.id === found.replace(/ /g, "-") || one.names.includes(found)) ?? null);
}

export function outerOf(sizes: CaseSizes): [number, number, number] {
  return [sizes.inner_length + 2 * sizes.wall, sizes.inner_width + 2 * sizes.wall, sizes.inner_height + sizes.base_floor + sizes.lid];
}

function box(role: OutlineBox["role"], x: number, y: number, z: number, w: number, d: number, h: number): OutlineBox {
  const near = (value: number) => Math.round(value * 100) / 100;
  return { role, at: [near(x), near(y), near(z)], size: [near(w), near(d), near(h)] };
}

export function caseOutline(sizes: CaseSizes): Outline {
  const s = sizes;
  const [long, wide, high] = outerOf(s);
  const top = high - s.lid;
  const half = wide / 2;
  const slotFrom = s.base_floor + s.rail_height + s.board_thickness + s.usb_slot_lift - s.usb_slot_height / 2;
  const boardZ = s.base_floor + s.rail_height;
  const base: OutlineBox[] = [
    box("floor", 0, 0, 0, long, wide, s.base_floor),
    box("wall", 0, wide - s.wall, s.base_floor, long, s.wall, top - s.base_floor),
    box("wall", long - s.wall, s.wall, s.base_floor, s.wall, wide - 2 * s.wall, top - s.base_floor - s.cable_slot_height),
    box("wall", long - s.wall, s.wall, top - s.cable_slot_height, s.wall, half - s.cable_slot_width / 2 - s.wall, s.cable_slot_height),
    box("wall", long - s.wall, half + s.cable_slot_width / 2, top - s.cable_slot_height, s.wall, half - s.cable_slot_width / 2 - s.wall, s.cable_slot_height),
    box("wall", 0, s.wall, s.base_floor, s.wall, half - s.usb_slot_width / 2 - s.wall, top - s.base_floor),
    box("wall", 0, half + s.usb_slot_width / 2, s.base_floor, s.wall, half - s.usb_slot_width / 2 - s.wall, top - s.base_floor),
    box("wall", 0, half - s.usb_slot_width / 2, s.base_floor, s.wall, s.usb_slot_width, slotFrom - s.base_floor),
    box("wall", 0, half - s.usb_slot_width / 2, slotFrom + s.usb_slot_height, s.wall, s.usb_slot_width, top - slotFrom - s.usb_slot_height),
    box("wall", 0, 0, s.base_floor, long, s.wall, top - s.base_floor),
    ...[-1, 1].map((side) => box("rail", s.wall, half + side * (s.board_width / 2 - s.rail_width) - s.rail_width / 2, s.base_floor, s.board_length, s.rail_width, s.rail_height)),
    box("rail", s.wall + s.board_length + s.clearance, half - s.board_width / 2, s.base_floor, s.rail_width, s.board_width, s.rail_height + s.board_thickness + 1),
  ];
  const pico: OutlineBox[] = [
    box("board", s.wall, half - s.board_width / 2, boardZ, s.board_length, s.board_width, s.board_thickness),
    box("metal", s.wall - 1.3, half - 4, boardZ + s.board_thickness, 5.6, 8, 2.6),
    box("chip", s.wall + 22, half - 3.5, boardZ + s.board_thickness, 7, 7, 1),
    box("metal", s.wall + 36, half - 6, boardZ + s.board_thickness, 10, 12, 2),
  ];
  const windowX = long - s.wall - s.sensor_window_from_end - s.sensor_window_length / 2;
  const secondX = long - s.wall - s.sensor_window_from_end - s.sensor_window_length - 1.5 * s.second_window_diameter;
  const lid: OutlineBox[] = [box("lid", 0, 0, top, long, wide, s.lid)];
  if (s.sensor_window_length > 0) lid.push(box("hole", windowX, half - s.sensor_window_width / 2, high, s.sensor_window_length, s.sensor_window_width, 0));
  if (s.second_window_diameter > 0) lid.push(box("round", secondX, half - s.second_window_diameter / 2, high, s.second_window_diameter, s.second_window_diameter, 0));
  const pieces: OutlinePiece[] = [
    { id: "base", name: "Base", colour: "case", boxes: base, layers: [], high: top },
    { id: "pico", name: "Pico", colour: "board", boxes: pico, layers: [], high: 4 },
  ];
  if (s.sensor_window_length > 0) pieces.push({ id: "sensor", name: "Sensors", colour: "sensor", boxes: [box("sensor", windowX, half - s.sensor_window_width / 2, top - 7, s.sensor_window_length, s.sensor_window_width, 1.6), box("metal", windowX + s.sensor_window_length / 2 - 2, half - 2, top - 5.4, 4, 4, 1.6), ...(s.second_window_diameter > 0 ? [box("sensor", secondX, half - s.second_window_diameter / 2, top - 7, s.second_window_diameter, s.second_window_diameter, 1.6)] : [])], layers: [], high: 7 });
  pieces.push({ id: "lid", name: "Lid", colour: "case", boxes: lid, layers: [], high: s.lid });
  return { size: [long, wide, high], pieces };
}

export function caseSteps(one: BoardCase): WalkStep[] {
  const windows = one.sizes.sensor_window_length > 0;
  return [
    { id: "base", short: "The base", say: "Put the base on the desk, open side up. The wide slot low in one end wall is for the USB lead.", done: "The rails for the Pico are at the slot's end.", parts: ["base"] },
    { id: "pico", short: "Pico on rails", say: "With nothing plugged in, slide the Pico on to the two rails with its USB socket at the slot, until it meets the stop.", done: "It sits flat, and a USB plug goes in through the slot.", parts: ["pico"] },
    windows
      ? { id: "sensor", short: "Sensors under", say: "The sensors go under the lid's two windows: the motion sensor's dome in the round one, the other two under the square one.", done: "Nothing covers a window, and no bare lead touches another.", parts: ["sensor"] }
      : { id: "leads", short: "Leads out", say: "Bring the leads out through the notch at the top of the other end wall. The sensor stays outside the case.", done: "The leads lie in the notch and nothing is pinched.", parts: ["pico"] },
    { id: "lid", short: "Lid on", say: "Turn the lid so its lip faces down and press it on until it clicks, half way along both long sides.", done: "The lid stays on when you lift it.", parts: ["lid"] },
    { id: "power", short: "Plug it in", say: `Plug in the USB lead.${windows ? " Keep it away from the radiator and out of the sun, or it reads too warm." : ""}`, done: "The program starts by itself, as it did on the breadboard.", parts: [] },
  ];
}

export function caseSource(one: BoardCase): WalkSource {
  return { what: "case", id: one.id, title: one.title, steps: caseSteps(one) };
}

export function fromCase(one: BoardCase, at: number): Adapted {
  const outline = caseOutline(one.sizes);
  const steps = caseSteps(one);
  const across = outline.size.map((size) => Math.round(size));
  return {
    what: "case",
    id: one.id,
    title: one.title,
    draw: { by: "outline", outline },
    parts: outline.pieces.map((piece) => ({ id: piece.id, name: piece.name, facts: [] })),
    joins: [],
    steps: steps.map((step, index) => ({ id: step.id, short: step.short, say: step.say, done: step.done, parts: [...(step.parts ?? [])], joins: [], facts: steps[index + 1] === undefined ? [] : [["Next", (steps[index + 1] as WalkStep).short]] })),
    at,
    flash: null,
    notes: [["Case", `${across[0]} × ${across[1]} × ${across[2]} mm`]],
  };
}
