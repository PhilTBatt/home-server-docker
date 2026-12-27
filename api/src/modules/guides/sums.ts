import { readingsOf } from "../circuits/explain.js";
import { netlistOf, picoPins, stripOf, type Circuit, type Element, type Hole, type Netlist, type Part, type PinDrive } from "../circuits/model.js";
import { ledLimit, ratings } from "../circuits/ratings.js";
import { createSim, voltsAt } from "../circuits/solver.js";
import { calledIn, isElectrolytic } from "./looks.js";

export type State = { pressed?: readonly string[]; set?: Readonly<Record<string, number>>; high?: readonly number[]; low?: readonly number[] };
export type Trouble = { part: string; say: string };
export type Worked = { on: string[]; amps: Readonly<Record<string, number>>; volts: Readonly<Record<string, number>>; at: Readonly<Record<string, number>>; trouble: Trouble | null };

export const mostStates = 60;
export const picoMostVolts = 5.5;
export const backFedAmps = 0.05;
const worstFirst: readonly Part["kind"][] = ["battery", "supply", "pico", "led", "npn", "nmos", "diode", "capacitor", "buzzer", "resistor"];
const flippable: readonly Part["kind"][] = ["switch", "reed", "pir", "beam"];
const turning: readonly Part["kind"][] = ["pot", "ldr"];

function rounded(value: number): string {
  const size = Math.abs(value);
  return size >= 10 ? String(Math.round(size)) : String(Number(size.toPrecision(2)));
}

export function ampsSaid(amps: number): string {
  const size = Math.abs(amps);
  if (size >= 1) return `${rounded(size)} amp${rounded(size) === "1" ? "" : "s"}`;
  if (size >= 0.00095) return `${rounded(size * 1000)} milliamp${rounded(size * 1000) === "1" ? "" : "s"}`;
  return "under a milliamp";
}

function overSaid(amps: number, limit: number, most: string): string {
  const least = Math.round(limit * 1000);
  return Math.round(amps * 1000) <= least ? `a little over ${least} milliamps, ${most}` : `about ${ampsSaid(amps)}, and ${least} is ${most}`;
}

export function ohmsSaid(ohms: number): string {
  return ohms >= 1 ? `${rounded(ohms)} ohm${rounded(ohms) === "1" ? "" : "s"}` : "next to no ohms";
}

export function stateOf(circuit: Circuit, state: State): Circuit {
  const set = state.set;
  return set === undefined ? circuit : { ...circuit, parts: circuit.parts.map((part) => (set[part.id] === undefined ? part : { ...part, set: set[part.id] as number })) };
}

function usedPins(circuit: Circuit): number[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  if (pico === undefined) return [];
  const taken = new Set<string>();
  for (const part of circuit.parts) if (part !== pico) for (const hole of part.at) taken.add(stripOf(hole));
  for (const wire of circuit.wires) for (const hole of [wire.from, wire.to]) taken.add(stripOf(hole));
  return picoPins.flatMap((pin) => (pin.gpio !== null && taken.has(stripOf(pico.at[pin.pin - 1] as Hole)) ? [pin.gpio] : []));
}

export function pinStates(circuit: Circuit): State[] {
  const pins = usedPins(circuit);
  return pins.length === 0 ? [] : [{ low: pins }, ...pins.map((gpio) => ({ high: [gpio], low: pins.filter((one) => one !== gpio) }))];
}

export function statesOf(circuit: Circuit): State[] {
  const buttons = circuit.parts.filter((part) => part.kind === "button").map((part) => part.id);
  const joins = circuit.parts.filter((part) => part.kind === "joystick" || part.kind === "sonar").map((part) => part.id);
  const pins = usedPins(circuit);
  const states: State[] = [{}, ...(pins.length > 1 ? [{ high: pins }] : []), ...buttons.map((id) => ({ pressed: [id] })), ...(buttons.length > 1 ? [{ pressed: buttons }] : []), ...joins.map((id) => ({ pressed: [id] }))];
  for (const part of circuit.parts) {
    if (flippable.includes(part.kind)) states.push({ set: { [part.id]: part.set === 1 ? 0 : 1 } });
    if (turning.includes(part.kind)) states.push({ set: { [part.id]: 0 } }, { set: { [part.id]: 1 } });
  }
  for (const gpio of pins) states.push({ high: [gpio] });
  return states.slice(0, mostStates);
}

function given(solved: { amps: Record<string, number> }, id: string): number {
  return -(solved.amps[id] ?? 0);
}

function shorted(across: number, amps: number): boolean {
  return amps > backFedAmps && across / amps < ratings.shortOhms.value;
}

function troubleOf(circuit: Circuit, netlist: Netlist, solved: Parameters<typeof readingsOf>[2], state: State, on: readonly string[]): Trouble | null {
  const at = (hole: Hole): number => voltsAt(netlist, solved, stripOf(hole)) ?? 0;
  const own = (part: Part): string => calledIn(circuit, part);
  const place = (part: Part): number => (worstFirst.includes(part.kind) ? worstFirst.indexOf(part.kind) : worstFirst.length);
  for (const part of [...circuit.parts].sort((a, b) => place(a) - place(b))) {
    if (part.kind === "battery" || part.kind === "supply") {
      const amps = given(solved, part.id);
      if (shorted(at(part.at[0] as Hole) - at(part.at[1] as Hole), amps)) return { part: part.id, say: `${own(part)}'s plus and minus are joined with next to nothing between them, which is a short` };
      if (part.kind === "supply" && amps >= (part.value ?? 0) * 0.999) return { part: part.id, say: `this asks more of ${own(part)} than the ${ampsSaid(part.value ?? 0)} it can give` };
    }
    if (part.kind === "pico") {
      const ground = at(part.at[2] as Hole);
      const rail = given(solved, `${part.id}.3v3`);
      const usb = given(solved, `${part.id}.vbus`);
      if (shorted(at(part.at[35] as Hole) - ground, rail) || shorted(at(part.at[39] as Hole) - ground, usb)) return { part: part.id, say: "the Pico's power pin is joined to ground with next to nothing between them, which is a short" };
      if (rail > ratings.pico3v3Amps.value * 0.999) return { part: part.id, say: `this asks for ${ampsSaid(rail)} from the Pico's 3V3 pin, and ${ampsSaid(ratings.pico3v3Amps.value)} is all it can spare` };
      if (rail < -backFedAmps || usb < -backFedAmps) return { part: part.id, say: "another supply is pushing power back into the Pico's own power pin" };
      if (at(part.at[38] as Hole) - ground > picoMostVolts) return { part: part.id, say: `the Pico's VSYS pin would get ${rounded(at(part.at[38] as Hole) - ground)} volts, and 5.5 is the most it takes` };
      for (const pin of picoPins) {
        if (pin.gpio === null && pin.role !== "run" && pin.role !== "adcref") continue;
        const volts = at(part.at[pin.pin - 1] as Hole) - ground;
        if (volts > ratings.pinMaxVolts.value) return { part: part.id, say: `the Pico's ${pin.name} pin would get ${rounded(volts)} volts, and a pin is made for 3.3` };
        if (volts < -ratings.pinBelowGroundVolts.value) return { part: part.id, say: `the Pico's ${pin.name} pin would be pulled ${rounded(volts)} volts below ground` };
        const amps = given(solved, `${part.id}.gp${pin.gpio}`);
        if (state.high?.length === 1 && state.high[0] === pin.gpio && on.length > 0 && amps > ratings.pinMaxAmps.value) return { part: part.id, say: `the Pico's ${pin.name} pin would have to give ${overSaid(amps, ratings.pinMaxAmps.value, "the most to ask of one")}` };
      }
    }
    const amps = solved.amps[part.id] ?? 0;
    const watts = Math.abs(solved.watts[part.id] ?? 0);
    if (part.kind === "led" && amps > ledLimit(part.colour).value) return { part: part.id, say: `${own(part)} would get ${overSaid(amps, ledLimit(part.colour).value, "the most it takes")}` };
    if (part.kind === "resistor" && watts > ratings.resistorWatts.value) return { part: part.id, say: `${own(part)} would get hot: it takes a quarter of a watt, and this gives it ${rounded(watts)}` };
    if (part.kind === "npn" && (Math.abs(amps) > ratings.npnMaxAmps.value || watts > ratings.npnMaxWatts.value)) return { part: part.id, say: `${own(part)} would carry ${ampsSaid(amps)}, more than it can take without cooking` };
    if (part.kind === "nmos" && Math.abs(amps) > ratings.nmosMaxAmps.value) return { part: part.id, say: `${own(part)} would carry ${ampsSaid(amps)}, more than it can take` };
    if (part.kind === "diode" && amps > ratings.diodeMaxAmps.value) return { part: part.id, say: `${own(part)} would carry ${overSaid(amps, ratings.diodeMaxAmps.value, "the most it takes")}` };
    if (part.kind === "buzzer" && at(part.at[0] as Hole) - at(part.at[1] as Hole) > ratings.buzzerMaxVolts.value) return { part: part.id, say: `${own(part)} would get ${rounded(at(part.at[0] as Hole) - at(part.at[1] as Hole))} volts, and 7 is the most it takes` };
    if (isElectrolytic(part) && at(part.at[0] as Hole) - at(part.at[1] as Hole) < -ratings.capReverseVolts.value) return { part: part.id, say: `${own(part)} is in backwards, and that kind can pop` };
  }
  return null;
}

const known = new WeakMap<Circuit, Map<string, Worked | null>>();

export function workedOut(circuit: Circuit, state: State = {}): Worked | null {
  const own = known.get(circuit) ?? new Map<string, Worked | null>();
  const key = JSON.stringify([state.pressed ?? [], state.set ?? {}, state.high ?? [], state.low ?? []]);
  const before = own.get(key);
  if (before !== undefined) return before;
  const worked = solvedIn(circuit, state);
  known.set(circuit, own.set(key, worked));
  return worked;
}

function solvedIn(circuit: Circuit, state: State): Worked | null {
  const now = stateOf(circuit, state);
  try {
    const driven = (gpios: readonly number[] | undefined, level: number): [number, PinDrive][] => (gpios ?? []).map((gpio) => [gpio, { mode: "out", level }]);
    const pins: Record<number, PinDrive> = Object.fromEntries([...driven(state.low, 0), ...driven(state.high, 1)]);
    const netlist = netlistOf(now, { pressed: state.pressed ?? [], pins });
    const solved = createSim(netlist).dc();
    if (!solved.ok) return null;
    const { parts } = readingsOf(now, netlist, solved);
    const on = parts.filter((one) => one.state === "lit" || one.state === "sounding" || one.state === "spinning").map((one) => one.id);
    return {
      on,
      amps: Object.fromEntries(parts.map((one) => [one.id, one.amps])),
      volts: Object.fromEntries(parts.map((one) => [one.id, one.volts])),
      at: Object.fromEntries(Object.keys(netlist.nodeOf).map((strip) => [strip, voltsAt(netlist, solved, strip) ?? 0])),
      trouble: troubleOf(now, netlist, solved, state, on),
    };
  } catch {
    return null;
  }
}

export function troubleIn(circuit: Circuit): Trouble | null {
  for (const state of statesOf(circuit)) {
    const worked = workedOut(circuit, state);
    if (worked !== null && worked.trouble !== null) return worked.trouble;
  }
  return null;
}

export function ohmsAcross(circuit: Circuit, plus: Hole, minus: Hole): number | null {
  try {
    const netlist = netlistOf(circuit);
    const p = netlist.nodeOf[stripOf(plus)];
    const n = netlist.nodeOf[stripOf(minus)];
    if (p === undefined || n === undefined) return null;
    if (p === n) return 0;
    const probe: Element = { type: "v", id: "probe", p, n, volts: 0.2, ohms: 1 };
    const still = netlist.elements.flatMap((element): Element[] => (element.type === "v" ? [] : [element.type === "motor" ? { type: "r", id: element.id, a: element.p, b: element.n, ohms: element.model.ohms } : element]));
    const solved = createSim({ ...netlist, elements: [...still, probe] }).dc();
    if (!solved.ok) return null;
    const amps = -(solved.amps.probe ?? 0);
    return amps <= 1e-9 ? Number.POSITIVE_INFINITY : Math.max(0, 0.2 / amps - 1);
  } catch {
    return null;
  }
}
