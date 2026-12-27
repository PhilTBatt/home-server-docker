import { kitMost } from "../circuits/kit-types.js";
import { footprint, picoPins, readCircuit, type Circuit, type Hole, type Part, type WireColour } from "../circuits/model.js";
import { motorJoints, type Robot } from "./model.js";
import { listed, pinsOf } from "./pins.js";
import { microPython } from "./real.js";

export type Wired = { circuit: Circuit; left: string[]; notes: string[] } | { problem: string };

export const packVolts = 6;
export const farAway = 100;
const lastColumn = 63;
const firstFree = 23;
const bodyFrom = 34;
const bodyApart = 92;
const holeApart = 20;
const lastTilt = 55;
const picoAt = footprint("pico", "full", "c1", 0) as Hole[];

export function wiredUp(robot: Robot): Wired {
  const plan = pinsOf(robot);
  const parts: Part[] = [{ id: "pico1", kind: "pico", at: [...picoAt] }];
  const wires: Circuit["wires"] = [];
  const used = new Set<Hole>(picoAt);
  const left: string[] = [];
  const notes: string[] = [];
  const put = (part: Part): void => {
    parts.push(part);
    for (const hole of part.at) used.add(hole);
  };
  const wire = (from: Hole, to: Hole, colour: WireColour): void => {
    wires.push({ id: `w${wires.length + 1}`, from, to, colour });
    used.add(from);
    used.add(to);
  };
  const tap = (name: string): Hole => {
    const hole = picoAt[picoPins.findIndex((pin) => pin.name === name)] as Hole;
    const column = hole.slice(1);
    const rows = hole.startsWith("c") ? ["a", "b", "d", "e"] : ["j", "i", "g", "f"];
    return rows.map((row) => `${row}${column}`).find((one) => !used.has(one)) as Hole;
  };
  const servos = plan.motors.filter((one) => one.way !== "driver" && one.pins.length > 0);
  const under = (at: number): number => Math.round((bodyFrom + bodyApart * at) / holeApart);
  const tiltFrom = Math.min(lastTilt, Math.max(firstFree, under(servos.length) + 3));
  servos.forEach((motor, at) => put({ id: `srv${at + 1}`, kind: "servo", at: [`tn${under(at)}`, `tp${under(at) + 1}`, tap(`GP${motor.pins[0]}`)] }));
  if (servos.length > 0) {
    const pack = under(servos.length);
    put({ id: "bat1", kind: "battery", at: pack + 2 <= tiltFrom ? [`tp${pack}`, `tn${pack + 1}`] : [`tp${lastColumn}`, `tn${lastColumn}`], value: packVolts });
    wire("b3", "tn3", "black");
  }
  const busy = { top: new Set<number>(), bottom: new Set<number>() };
  const room = (wide: number, sides: readonly ("top" | "bottom")[]): number | null => {
    const clear = (from: number, looked: readonly ("top" | "bottom")[]): boolean => Array.from({ length: wide }, (_, step) => from + step).every((column) => looked.every((side) => !busy[side].has(column)));
    for (const looked of [["top", "bottom"] as const, sides]) {
      for (let from = firstFree; from + wide - 1 <= lastColumn; from += 1) {
        if (!clear(from, looked)) continue;
        for (let column = from; column <= from + wide; column += 1) for (const side of sides) busy[side].add(column);
        return from;
      }
    }
    return null;
  };
  const minusBy = (column: number): Hole => {
    const holes = Array.from({ length: lastColumn }, (_, at) => at + 1).sort((a, b) => Math.abs(a - column) - Math.abs(b - column));
    return holes.map((one): Hole => `bn${one}`).find((hole) => !used.has(hole)) as Hole;
  };
  let grounded = false;
  const ground = (hole: Hole, column: number): void => {
    if (!grounded) wire("j3", "bn3", "black");
    grounded = true;
    wire(hole, minusBy(column), "black");
  };
  let fiveVolts: Hole = "j1";
  const crowded: string[] = [];
  const spareTilts: string[] = [];
  const spareSonars: string[] = [];
  let tilted = false;
  if (plan.sensors.some((one) => one.kind === "tilt" && one.pins !== null)) for (let column = tiltFrom - 1; column <= tiltFrom + 8; column += 1) busy.top.add(column);
  for (const sensor of plan.sensors) {
    if (sensor.pins === null) continue;
    if (sensor.kind === "tilt") {
      if (tilted) {
        spareTilts.push(sensor.part.id);
        continue;
      }
      const from = tiltFrom;
      tilted = true;
      put({ id: "imu1", kind: "imu", at: Array.from({ length: 8 }, (_, leg) => `a${from + leg}`) });
      wire("j5", "bp5", "red");
      wire(`e${from}`, `bp${from}`, "red");
      ground(`e${from + 1}`, from + 1);
      wire(`c${from + 2}`, tap(`GP${sensor.pins.scl}`), "yellow");
      wire(`d${from + 3}`, tap(`GP${sensor.pins.sda}`), "blue");
    } else if (sensor.kind === "distance") {
      const sonars = parts.filter((one) => one.kind === "sonar").length;
      if (sonars === kitMost.sonars) {
        spareSonars.push(sensor.part.id);
        continue;
      }
      const from = room(7, ["bottom"]);
      if (from === null) {
        crowded.push(sensor.part.id);
        continue;
      }
      const resistors = 2 * sonars;
      put({ id: `dist${sonars + 1}`, kind: "sonar", at: [`j${from}`, `j${from + 1}`, `j${from + 2}`, `j${from + 3}`], value: farAway });
      put({ id: `r${resistors + 1}`, kind: "resistor", at: [`h${from + 2}`, `h${from + 6}`], value: 1000 });
      put({ id: `r${resistors + 2}`, kind: "resistor", at: [`j${from + 6}`, minusBy(from + 6)], value: 2000 });
      wire(fiveVolts, `i${from}`, "red");
      fiveVolts = `h${from}`;
      wire(tap(`GP${sensor.pins.trig}`), `g${from + 1}`, "yellow");
      wire(tap(`GP${sensor.pins.echo}`), `f${from + 6}`, "green");
      ground(`i${from + 3}`, from + 3);
    } else {
      const from = room(3, ["top", "bottom"]);
      if (from === null) {
        crowded.push(sensor.part.id);
        continue;
      }
      const buttons = parts.filter((one) => one.kind === "button").length;
      put({ id: `btn${buttons + 1}`, kind: "button", at: [`e${from}`, `e${from + 2}`, `f${from}`, `f${from + 2}`] });
      wire(tap(`GP${sensor.pins.pin}`), `h${from}`, "orange");
      ground(`j${from + 2}`, from + 2);
    }
  }
  const driven = plan.motors.filter((one) => one.way === "driver" && one.pins.length > 0);
  if (driven.length > 0) left.push(`${listed(driven.map((one) => one.joint.id))}: ${driven.length === 1 ? "a TT motor needs" : "TT motors need"} a driver board, which the studio hasn't got. The code still sends to ${driven.length === 1 ? "its" : "their"} pins (${driven.map((one) => one.pins.map((pin) => `GP${pin}`).join(" and ")).join(", ")}).`);
  if (spareTilts.length > 0) left.push(`${listed(spareTilts)}: the studio holds one tilt sensor, so there the code takes ${spareTilts.length === 1 ? "this one" : "these"} as level.`);
  if (spareSonars.length > 0) left.push(`${listed(spareSonars)}: the studio works ${kitMost.sonars} distance sensors at once, so there the code takes ${spareSonars.length === 1 ? "this one" : "these"} as seeing nothing.`);
  if (crowded.length > 0) left.push(`${listed(crowded)}: there's no room left on the studio's biggest board.`);
  left.push(...plan.short);
  const turning = servos.filter((one) => one.way === "turning");
  if (turning.length > 0) notes.push(`${listed(turning.map((one) => one.joint.id))}: the studio draws a turning servo as an ordinary one. Its horn leans to one side for forwards and the other for backwards, further for faster.${turning.some((one) => one.flip) && turning.some((one) => !one.flip) ? " Wheels on the two sides lean opposite ways when it drives straight, since their motors face opposite ways." : ""}`);
  if (robot.brain.kind === "pattern" && motorJoints(robot).length > 0 && robot.brain.waves.every((wave) => wave.amp === 0)) notes.push("Its brain holds every motor still, so nothing will move yet. Give it a swing in Brain, or evolve one.");
  if (robot.brain.kind === "net" && robot.brain.weights.every((weight) => weight === 0)) notes.push("Its net is empty, so nothing will move yet. Evolve it first.");
  const read = readCircuit({ v: 1, board: "full", parts, wires, code: `${servos.length === 0 ? "" : `# srv1 on: ${servos.map((motor) => motor.joint.id).join(", ")}\n`}${microPython(robot)}` });
  return "problem" in read ? { problem: read.problem } : { circuit: read.circuit, left, notes };
}
