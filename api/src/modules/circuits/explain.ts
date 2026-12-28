import type { FastifyInstance } from "fastify";
import type { FaultKind, FrameFault, LiveDesk, PartState } from "./live.js";
import { buzzer, catalogue, netlistOf, picoPins, type Circuit, type Element, type Hole, type Kind, type LedColour, type Netlist, type Wire } from "./model.js";
import { createSim, type Solved } from "./solver.js";
import { circuitsFileBad, type CircuitStore, type Saved } from "./store.js";

export type OpenPin = { pin: number; name: string; at: Hole };
export type OpenPart = { id: string; kind: Kind; name: string; at: Hole[]; value?: number; colour?: LedColour; set?: number; count?: number; pins?: OpenPin[] };
export type OpenCircuit = { id: string; name: string; rev: number; board: Circuit["board"]; parts: OpenPart[]; wires: Wire[]; codeLines: number; code: string };
export type Reading = { id: string; volts: number; amps: number; watts: number; state?: PartState };
export type Numbers = { from: "phone" | "hub"; age?: number; parts: Reading[]; faults: FrameFault[]; note: string };
export type Explained = { open: OpenCircuit | null; numbers: Numbers | null; problem?: string };

export const openReaders = { error: "Only the hub's token, a login or Jarvis may read the open circuit and its numbers" };
export const phoneNote = "These numbers are from the simulator running on Phil's phone, with the buttons and the Pico's pins as they are there.";
export const hubNote = "The phone isn't running this circuit, so the hub worked these numbers out itself for the circuit at rest: every button is up.";
export const hubPicoNote = "The Pico's pins are treated as not driving anything, because its code only runs on the phone; its amps are the most through any one pin.";
export const signNote = "A battery's or supply's amps are what it gives.";
export const cantSolve = "The hub couldn't work this circuit's numbers out.";
export const litFromAmps = 0.0005;
export const ledMostAmps = 0.03;
export const ledMostAmpsWhite = 0.025;
export const resistorMostWatts = 0.25;
export const motorFullRpm = 11500;
export const spinningAbove = 0.1;
const fullSpin = (motorFullRpm * 2 * Math.PI) / 60;

function tidy(value: number): number {
  return Number.isFinite(value) && Math.abs(value) >= 1e-9 ? Number(value.toPrecision(4)) : 0;
}

function ends(element: Element): [number, number] {
  if (element.type === "r" || element.type === "l") return [element.a, element.b];
  if (element.type === "d") return [element.a, element.k];
  if (element.type === "q") return [element.c, element.e];
  if (element.type === "m") return [element.d, element.s];
  return [element.p, element.n];
}

export function openOf(saved: Saved): OpenCircuit {
  const { circuit } = saved;
  return {
    id: saved.id,
    name: saved.name,
    rev: saved.rev,
    board: circuit.board,
    parts: circuit.parts.map((part) => ({ ...part, name: catalogue[part.kind].name, ...(part.kind === "pico" ? { pins: picoPins.map((one) => ({ pin: one.pin, name: one.name, at: part.at[one.pin - 1] ?? "" })) } : {}) })),
    wires: circuit.wires,
    codeLines: circuit.code === "" ? 0 : circuit.code.split("\n").length,
    code: circuit.code,
  };
}

export function readingsOf(circuit: Circuit, netlist: Netlist, solved: Solved): { parts: Reading[]; faults: FrameFault[] } {
  const byPart = new Map<string, Element[]>();
  for (const element of netlist.elements) {
    const dot = element.id.indexOf(".");
    const owner = dot < 0 ? element.id : element.id.slice(0, dot);
    byPart.set(owner, [...(byPart.get(owner) ?? []), element]);
  }
  const across = (element: Element): number => {
    const [first, second] = ends(element);
    return (solved.volts[first] ?? 0) - (solved.volts[second] ?? 0);
  };
  const parts: Reading[] = [];
  const faults: FrameFault[] = [];
  const fault = (part: string, kind: FaultKind) => void faults.push({ part, kind });
  for (const part of circuit.parts) {
    const elements = byPart.get(part.id) ?? [];
    const main = elements.find((element) => element.id === part.id);
    let volts = 0;
    let amps = 0;
    let watts = 0;
    if (main !== undefined) {
      volts = across(main);
      amps = solved.amps[main.id] ?? 0;
      watts = solved.watts[main.id] ?? 0;
    } else {
      for (const element of elements) {
        const through = solved.amps[element.id] ?? 0;
        watts += solved.watts[element.id] ?? 0;
        if (Math.abs(through) > Math.abs(amps)) {
          amps = through;
          volts = across(element);
        }
      }
    }
    if (part.kind === "battery" || part.kind === "supply") {
      amps = -amps;
      watts = Math.abs(watts);
    }
    if (part.kind === "pico") amps = Math.abs(amps);
    const reading: Reading = { id: part.id, volts: tidy(volts), amps: tidy(amps), watts: tidy(watts) };
    if (part.kind === "led") {
      reading.state = amps > litFromAmps ? "lit" : "off";
      if (amps > (part.colour === "white" ? ledMostAmpsWhite : ledMostAmps)) fault(part.id, "led-burnt");
    }
    if (part.kind === "buzzer") reading.state = volts >= buzzer.soundsAbove ? "sounding" : "off";
    if (part.kind === "motor") reading.state = Math.abs(solved.speeds[part.id] ?? 0) / fullSpin > spinningAbove ? "spinning" : "off";
    if (part.kind === "resistor" && watts > resistorMostWatts) fault(part.id, "resistor-hot");
    if (part.kind === "supply" && solved.note === "limited" && main !== undefined && main.type === "v" && main.limit !== undefined && amps >= main.limit * 0.98) fault(part.id, "supply-limited");
    parts.push(reading);
  }
  return { parts, faults };
}

export function hubNumbers(circuit: Circuit): { numbers: Numbers } | { problem: string } {
  let netlist: Netlist;
  let solved: ReturnType<ReturnType<typeof createSim>["dc"]>;
  try {
    netlist = netlistOf(circuit);
    solved = createSim(netlist).dc();
  } catch {
    return { problem: cantSolve };
  }
  if (!solved.ok) return { problem: solved.words };
  const note = [hubNote, ...(circuit.parts.some((part) => part.kind === "pico") ? [hubPicoNote] : []), signNote].join(" ");
  return { numbers: { from: "hub", ...readingsOf(circuit, netlist, solved), note } };
}

export function explainRoutes(app: FastifyInstance, store: CircuitStore, live: LiveDesk, solve: (circuit: Circuit) => { numbers: Numbers } | { problem: string } = hubNumbers): void {
  let last: { id: string; rev: number; worked: { numbers: Numbers } | { problem: string } } | null = null;
  app.get("/open", { logLevel: "warn" }, async (request, reply) => {
    const caller = request.caller;
    if (caller !== "login" && caller !== "hub" && caller !== "jarvis") return reply.code(403).send(openReaders);
    if (await store.damaged()) return reply.code(409).send(circuitsFileBad);
    const saved = await store.opened();
    if (saved === null) {
      const none: Explained = { open: null, numbers: null };
      return reply.send(none);
    }
    const open = openOf(saved);
    const frame = live.get();
    const age = live.age();
    if (frame !== null && age !== null && frame.id === saved.id && frame.rev === saved.rev && frame.running) {
      const numbers: Numbers = { from: "phone", age: Math.max(0, Math.round(age / 1000)), parts: frame.parts.map((part) => ({ id: part.id, volts: part.volts, amps: part.amps, watts: part.watts, state: part.state })), faults: frame.faults, note: phoneNote };
      const answer: Explained = { open, numbers };
      return reply.send(answer);
    }
    if (last === null || last.id !== saved.id || last.rev !== saved.rev) last = { id: saved.id, rev: saved.rev, worked: solve(saved.circuit) };
    const answer: Explained = "problem" in last.worked ? { open, numbers: null, problem: last.worked.problem } : { open, numbers: last.worked.numbers };
    return reply.send(answer);
  });
}
