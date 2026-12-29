import { picoPins, stripOf, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { drawnFaults, switched } from "./drawn-faults.js";
import { kitFaults } from "./kit-faults.js";
import { calledIn } from "./looks.js";
import { linked, type Nets } from "./nets.js";
import { pinStates, statesOf, workedOut, type Trouble, type Worked } from "./sums.js";

export type Faults = { stop: Trouble | null; minds: Trouble[] };
export type Guard = { coil: Part; way: "right" | "backwards" };

export const mostMinds = 3;
export const coils: readonly Kind[] = ["motor", "buzzer"];
const runs = 0.5;
const against = -0.7;
const through = 1e-4;
const vsys = picoPins.findIndex((pin) => pin.name === "VSYS");

function inEveryState(circuit: Circuit): Worked[] {
  return [...statesOf(circuit), ...pinStates(circuit)].map((state) => workedOut(circuit, state)).filter((one) => one !== null);
}

function stripeLeg(nets: Nets, diode: Part, coil: Part): 0 | 1 | null {
  const [plain, stripe] = diode.at as [Hole, Hole];
  const [first, second] = coil.at as [Hole, Hole];
  const across = (one: Hole, other: Hole): boolean => (nets.same(stripe, one) && linked(nets, plain, other)) || (nets.same(plain, other) && (linked(nets, stripe, one) || (nets.of(stripe).role === "plus" && linked(nets, stripe, one, ["resistor"]))));
  if (nets.same(plain, stripe) || nets.same(first, second)) return null;
  return across(first, second) ? 0 : across(second, first) ? 1 : null;
}

function plusLeg(nets: Nets, coil: Part, worked: readonly Worked[]): 0 | 1 | null {
  const volts = worked.map((one) => one.volts[coil.id] ?? 0);
  const [forward, back] = [Math.max(0, ...volts) > runs, Math.min(0, ...volts) < -runs];
  if (forward !== back) return forward ? 0 : 1;
  if (forward) return null;
  const [first, second] = coil.at.map((hole) => nets.of(hole).role);
  return first === "plus" || second === "minus" ? 0 : first === "minus" || second === "plus" ? 1 : null;
}

export function guardOf(circuit: Circuit, nets: Nets, diode: Part, worked: readonly Worked[] = inEveryState(circuit)): Guard | null {
  for (const coil of circuit.parts) {
    if (diode.kind !== "diode" || !coils.includes(coil.kind)) continue;
    const striped = stripeLeg(nets, diode, coil);
    if (striped === null) continue;
    const plus = plusLeg(nets, coil, worked);
    return { coil, way: plus === null || plus === striped ? "right" : "backwards" };
  }
  return null;
}

function switchedBy(circuit: Circuit, nets: Nets, coil: Part): string | null {
  const legs = coil.at.flatMap((hole) => nets.of(hole).legs);
  const switcher = legs.find(({ part, leg }) => (part.kind === "npn" && leg !== 1) || (part.kind === "nmos" && leg !== 0));
  if (switcher !== undefined) return calledIn(circuit, switcher.part);
  if (coil.kind === "buzzer") return null;
  if (coil.at.some((hole) => nets.of(hole).role === "pin")) return "the Pico";
  return coil.at.every((hole) => ["plus", "minus"].includes(nets.of(hole).role)) ? null : "whatever switches it";
}

function kicks(circuit: Circuit, nets: Nets): Trouble[] {
  return circuit.parts.flatMap((coil) => {
    if (!coils.includes(coil.kind) || nets.same(coil.at[0] as Hole, coil.at[1] as Hole)) return [];
    if (circuit.parts.some((part) => part.kind === "diode" && stripeLeg(nets, part, coil) !== null)) return [];
    const harmed = switchedBy(circuit, nets, coil);
    const own = calledIn(circuit, coil);
    return harmed === null ? [] : [{ part: coil.id, say: `There's no diode across ${own}. Its coil kicks back a jolt when it stops, which can kill ${harmed}. Add a diode across it in the studio, striped end on its plus side, then start again.` }];
  });
}

function turned(circuit: Circuit, ids: readonly string[]): Circuit {
  return { ...circuit, parts: circuit.parts.map((part) => (ids.includes(part.id) ? { ...part, at: [...part.at].reverse() } : part)) };
}

function everOn(worked: readonly Worked[]): Set<string> {
  return new Set(worked.flatMap((one) => one.on));
}

function fed(circuit: Circuit, worked: readonly Worked[]): boolean {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  return pico !== undefined && worked.some((one) => (one.at[stripOf(pico.at[vsys] as Hole)] ?? 0) > 1);
}

function blocks(part: Part, worked: readonly Worked[]): boolean {
  return worked.every((one) => (one.amps[part.id] ?? 0) < through) && worked.some((one) => (one.volts[part.id] ?? 0) < against);
}

const doing: Readonly<Partial<Record<Kind, string>>> = { led: "lights", buzzer: "sounds", motor: "spins" };

function backwards(circuit: Circuit, nets: Nets, worked: readonly Worked[]): Trouble[] {
  const again = "Turn it round in the studio, then start again.";
  const lamps = circuit.parts.filter((part) => part.kind === "led" && blocks(part, worked));
  const found = lamps.map((part) => ({ part: part.id, say: `By the sums ${calledIn(circuit, part)} is drawn backwards, with its long leg on the minus side, so it never lights. ${again}` }));
  const put = turned(circuit, lamps.map((part) => part.id));
  const now = lamps.length === 0 ? worked : inEveryState(put);
  const on = everOn(now);
  for (const part of circuit.parts) {
    if (part.kind !== "diode" || !blocks(part, now) || guardOf(circuit, nets, part, worked) !== null) continue;
    const other = inEveryState(turned(put, [part.id]));
    const gained = [...everOn(other)].map((id) => circuit.parts.find((one) => one.id === id)).find((one) => one !== undefined && !on.has(one.id));
    if (gained === undefined && !(fed(circuit, other) && !fed(circuit, now))) continue;
    const kept = gained === undefined ? "no power gets to the Pico" : `${calledIn(circuit, gained)} never ${doing[gained.kind] ?? "works"}`;
    found.push({ part: part.id, say: `By the sums ${calledIn(circuit, part)} is drawn backwards, so it blocks the current and ${kept}. ${again}` });
  }
  return found;
}

export function unsettled(circuit: Circuit): boolean {
  return [...statesOf(circuit), ...pinStates(circuit), ...switched(circuit)].some((state) => workedOut(circuit, state) === null);
}

export function faultsIn(circuit: Circuit, nets: Nets): Faults {
  const [kit, drawn] = [kitFaults(circuit, nets), drawnFaults(circuit, nets)];
  const stop = drawn.stops[0] ?? kit.stops[0];
  if (stop !== undefined) return { stop, minds: [] };
  const minds = [...kit.minds, ...drawn.minds];
  if (!circuit.parts.some((part) => part.kind === "led" || part.kind === "diode" || coils.includes(part.kind))) return { stop: null, minds: minds.slice(0, mostMinds) };
  const worked = inEveryState(circuit);
  for (const part of circuit.parts) {
    const guard = guardOf(circuit, nets, part, worked);
    if (guard?.way === "backwards") return { stop: { part: part.id, say: `${calledIn(circuit, part)} is drawn backwards across ${calledIn(circuit, guard.coil)}, so the current goes straight through it instead and something burns out` }, minds: [] };
  }
  return { stop: null, minds: [...kicks(circuit, nets), ...minds, ...backwards(circuit, nets, worked)].slice(0, mostMinds) };
}
