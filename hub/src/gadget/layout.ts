import { gadgetProgramWith } from "../circuits/board-files.js";
import { columnsOf, footprint, picoPins, readCircuit, type Board, type Circuit, type Hole, type Kind, type Part, type Wire, type WireColour } from "../circuits/model.js";
import type { Gadget, PartId, Problem } from "./format.js";

export type Laid = { circuit: Circuit; ids: Readonly<Partial<Record<PartId, string>>> };
type Joins = Readonly<Record<string, "plus" | "minus" | "scl" | "sda" | number | null>>;
type Seat = { kind: Kind; id: string; fields: Partial<Part>; legs: readonly string[]; order: readonly string[]; joins: Joins };

export const programParts: Readonly<Record<PartId, string | null>> = { keypad: "keypad", oled: "oled", dial: "dial", dialtwo: "dialtwo", air: "sensors", light: "sensors", door: "door", wheels: "wheels", phone: null };
export const partKinds: Readonly<Record<PartId, Kind | null>> = { keypad: "keypad", oled: "oled", dial: "dial", dialtwo: "dial", air: "bme", light: "veml", door: "reed", wheels: "servo", phone: null };
export const keypadColumn = 23;
const firstFree = 22;
const colours = { plus: "red", minus: "black", scl: "yellow", sda: "blue" } as const;
const keypadPins = [6, 7, 8, 9, 10, 11, 12, 13] as const;
const doorPin = 14;
const bus = { scl: 5, sda: 4 } as const;
export const motorIds = { left: "srv1", right: "srv2" } as const;
export const motorPins = { left: 0, right: 1 } as const;
export const motorVolts = 6;
const power = { plus: "3V3(OUT)", minus: "GND" } as const;

export function programsFor(parts: readonly PartId[]): string[] {
  return [...new Set(parts.map((id) => programParts[id]).filter((one) => one !== null))];
}

function seatOf(id: PartId, gadget: Pick<Gadget, "first">): Seat {
  const dialJoins: Joins = { gnd: "minus", "3v3": "plus", sda: "sda", scl: "scl" };
  const dialLegs = ["gnd", "3v3", "sda", "scl"];
  if (id === "oled") return { kind: "oled", id: "oled1", fields: { set: 0 }, legs: ["gnd", "vcc", "scl", "sda"], order: gadget.first === "vcc" ? ["vcc", "gnd", "scl", "sda"] : ["gnd", "vcc", "scl", "sda"], joins: { gnd: "minus", vcc: "plus", scl: "scl", sda: "sda" } };
  if (id === "dial") return { kind: "dial", id: "dial1", fields: { value: 48 }, legs: dialLegs, order: dialLegs, joins: dialJoins };
  if (id === "dialtwo") return { kind: "dial", id: "dial2", fields: { value: 49 }, legs: dialLegs, order: dialLegs, joins: dialJoins };
  if (id === "air") return { kind: "bme", id: "bme1", fields: { value: 21, set: 0.45, count: 43 }, legs: ["vcc", "gnd", "sda", "scl", "addr", "cs"], order: ["vcc", "gnd", "sda", "scl", "addr", "cs"], joins: { vcc: "plus", gnd: "minus", sda: "sda", scl: "scl", addr: null, cs: null } };
  if (id === "light") return { kind: "veml", id: "veml1", fields: { set: 0.5 }, legs: ["vin", "3vo", "gnd", "scl", "sda"], order: ["vin", "3vo", "gnd", "scl", "sda"], joins: { vin: "plus", "3vo": null, gnd: "minus", scl: "scl", sda: "sda" } };
  return { kind: "reed", id: "reed1", fields: { set: 1 }, legs: ["a", "b"], order: ["a", "b"], joins: { a: doorPin, b: "minus" } };
}

function robotOn(gadget: Pick<Gadget, "parts">, board: Board): Laid | Problem {
  const pico = footprint("pico", board, "c1", 0) as Hole[];
  const ground = pico[picoPins.findIndex((pin) => pin.role === "gnd")] as Hole;
  const signal = (gpio: number): Hole => `b${(pico[picoPins.findIndex((pin) => pin.gpio === gpio)] as Hole).slice(1)}`;
  const last = columnsOf(board);
  const parts: Part[] = [
    { id: "pico1", kind: "pico", at: pico },
    { id: "bat1", kind: "battery", at: [`bp${last}`, `bn${last}`], value: motorVolts },
    { id: motorIds.left, kind: "servo", at: ["bn8", "bp8", signal(motorPins.left)] },
    { id: motorIds.right, kind: "servo", at: ["bn12", "bp12", signal(motorPins.right)] },
  ];
  const wires: Wire[] = [{ id: "w1", from: `b${ground.slice(1)}`, to: `bn${ground.slice(1)}`, colour: "black" }];
  const read = readCircuit({ v: 1, board, parts, wires, code: gadgetProgramWith(programsFor(gadget.parts)) });
  return "problem" in read ? { problem: read.problem } : { circuit: read.circuit, ids: Object.fromEntries(gadget.parts.filter((id) => id === "wheels").map((id) => [id, motorIds.left])) };
}

export function layOut(gadget: Pick<Gadget, "parts" | "first">, board: Board): Laid | Problem {
  const { parts: wanted } = gadget;
  if (wanted.includes("wheels")) return robotOn(gadget, board);
  const pico = footprint("pico", board, "c1", 0) as Hole[];
  const parts: Part[] = [{ id: "pico1", kind: "pico", at: pico }];
  const ids: Partial<Record<PartId, string>> = {};
  const wires: Wire[] = [];
  const used = new Set<Hole>(pico);
  const beside = (row: string, column: number): Hole => {
    const rows = "abcde".includes(row) ? ["b", "c", "d", "a", "e"] : ["i", "h", "g", "j", "f"];
    const free = rows.map((one) => `${one}${column}`).find((hole) => !used.has(hole));
    return free ?? `${row}${column}`;
  };
  const wire = (from: Hole, to: Hole, colour: WireColour): void => {
    used.add(from);
    used.add(to);
    wires.push({ id: `w${wires.length + 1}`, from, to, colour });
  };
  const pinHole = (index: number): Hole => {
    const at = pico[index] as Hole;
    return beside(at.charAt(0), Number(at.slice(1)));
  };
  const railHole = (rail: "bp" | "bn", column: number): Hole => {
    for (let away = 0; away < columnsOf(board); away += 1) for (const at of [column + away, column - away]) if (at >= 1 && at <= columnsOf(board) && !used.has(`${rail}${at}`)) return `${rail}${at}`;
    return `${rail}${column}`;
  };
  const toRail = (from: Hole, which: "plus" | "minus"): void => wire(from, railHole(which === "plus" ? "bp" : "bn", Number(from.slice(1))), colours[which]);
  const pinNamed = (name: string): number => picoPins.map((pin) => pin.name).lastIndexOf(name);
  const gpio = (number: number): number => picoPins.findIndex((pin) => pin.gpio === number);
  if (wanted.length > 0) {
    toRail(pinHole(pinNamed(power.plus)), "plus");
    toRail(pinHole(pinNamed(power.minus)), "minus");
  }
  const at: Record<"front" | "back", number> = { front: firstFree, back: wanted.includes("keypad") ? keypadColumn + keypadPins.length + 1 : firstFree };
  const last: Record<"scl" | "sda", { row: string; column: number } | null> = { scl: null, sda: null };
  for (const id of wanted) {
    if (id === "keypad") continue;
    const seat = seatOf(id, gadget);
    const long = seat.order.length;
    const side = (["front", "back"] as const).find((one) => at[one] + long - 1 <= columnsOf(board));
    if (side === undefined) return { problem: `Those parts need more room than a ${board === "half" ? "half-size" : "full-size"} breadboard has.` };
    const row = side === "front" ? "a" : "j";
    const holes = Object.fromEntries(seat.order.map((leg, index) => [leg, `${row}${at[side] + index}`]));
    const legs = seat.legs.map((leg) => holes[leg] as Hole);
    for (const hole of legs) used.add(hole);
    parts.push({ id: seat.id, kind: seat.kind, at: legs, ...seat.fields });
    ids[id] = seat.id;
    for (const leg of seat.order) {
      const to = seat.joins[leg] ?? null;
      const column = Number((holes[leg] as Hole).slice(1));
      if (to === null) continue;
      if (to === "plus" || to === "minus") {
        toRail(side === "front" ? `e${column}` : `f${column}`, to);
      } else if (typeof to === "number") {
        wire(pinHole(gpio(to)), beside(row, column), "orange");
      } else {
        const before = last[to];
        const from = before === null ? pinHole(gpio(bus[to])) : beside(before.row, before.column);
        wire(from, beside(row, column), colours[to]);
        last[to] = { row, column };
      }
    }
    at[side] += long + 1;
  }
  if (wanted.includes("keypad")) {
    const legs = keypadPins.map((_, index) => `j${keypadColumn + index}`);
    for (const hole of legs) used.add(hole);
    parts.push({ id: "kp1", kind: "keypad", at: legs });
    ids.keypad = "kp1";
    keypadPins.forEach((pin, index) => wire(pinHole(gpio(pin)), beside("j", keypadColumn + index), index < 4 ? "green" : "white"));
  }
  const read = readCircuit({ v: 1, board, parts, wires, code: wanted.length === 0 ? "" : gadgetProgramWith(programsFor(wanted)) });
  return "problem" in read ? { problem: read.problem } : { circuit: read.circuit, ids };
}

export function circuitFor(gadget: Pick<Gadget, "parts" | "first" | "board">): Laid | Problem {
  if (gadget.board !== "auto") return layOut(gadget, gadget.board);
  const half = layOut(gadget, "half");
  return "problem" in half ? layOut(gadget, "full") : half;
}
