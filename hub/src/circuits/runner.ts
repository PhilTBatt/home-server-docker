import { buzzer, catalogue, humidityOf, ldrOhms, luxOf, models, netlistOf, openOhms, picoElectrics, picoPins, stripElectrics, stripOf } from "./model.js";
import type { Circuit, Element, Kind, Live, MotorModel, Netlist, Part, PinDrive } from "./model.js";
import type { PinReport } from "./pico-protocol.js";
import { createKitRun, isKit, kitNouns, kitPlain, kitPress } from "./kit.js";
import type { KitReport, KitShow } from "./kit-types.js";
import { ledLimit, pinLevel, ratings } from "./ratings.js";
import type { RatingId } from "./ratings.js";
import { createSim, solverConstants } from "./solver.js";
import type { Sim, Solved, Unsolved } from "./solver.js";
import { ampsWords, ohmsWords, percentWords, voltsWords, wattsWords } from "./units.js";
import { trimmed } from "./words.js";
import { gadgetLines, gadgetReading, gadgetRules, isGadget, tiltNotes } from "./gadget-parts.js";

export type PartState = "ok" | "off" | "lit" | "burnt" | "smoking" | "pressed" | "spinning" | "sounding";
export type FaultKind = "led-burnt" | "resistor-hot" | "short" | "pin-over" | "supply-limited" | "reversed-cap" | "transistor-over" | "wired-wrong";
export type PartReading = { id: string; volts: number; amps: number; watts: number; state: PartState; light?: number; rgb?: number[]; heat?: number; screen?: string };
export type Fault = { part: string; kind: FaultKind; words: string; why: string; rating: string };
export type PinReading = { gpio: number; volts: number; amps: number; mode: "in" | "out"; level: number };
export type RunFrame = {
  time: number;
  solved: boolean;
  words: string | null;
  parts: PartReading[];
  wires: { id: string; amps: number }[];
  legs: { part: string; leg: string; amps: number }[];
  strips: Record<string, number>;
  kit?: Record<string, KitShow>;
  faults: Fault[];
  pins: PinReading[];
};
export type Runner = {
  frame(): RunFrame;
  tick(seconds: number): RunFrame;
  setCircuit(circuit: Circuit): void;
  press(id: string, down: boolean): void;
  setPins(pins: readonly PinReport[]): void;
  setStrip(id: string, rgb: Uint8Array | null): void;
  setScreen(id: string, path: string | null, level?: number): void;
  setKit(report: KitReport): void;
  mend(id?: string): void;
  reset(): void;
  probe(strip: string): number;
};
export type LiveFrame = {
  id: string;
  rev: number;
  running: boolean;
  speed: number | null;
  parts: { id: string; volts: number; amps: number; watts: number; state: PartState; light?: number; rgb?: number[] }[];
  wires: { id: string; amps: number }[];
  faults: { part: string; kind: FaultKind }[];
  pins: { gpio: number; mode: "in" | "out"; level: number }[];
};

export const runnerRules = {
  litAmps: 0.0005,
  darkAmps: 0.00005,
  lightPower: 0.6,
  ledHeatSeconds: 4,
  resistorHeatSeconds: 3,
  coolBelow: 0.5,
  hottest: 1.5,
  fastEdges: 4,
  splitPins: 3,
  shortFloorAmps: 0.05,
  frozenFarads: 1e-6,
  frozenOhms: 0.01,
  refreshEach: 2,
  startSeconds: 1e-6,
  mostSeconds: 5,
  spinAbove: 0.1,
  onAmps: 0.0001,
  nothingAmps: 1e-7,
  reversedVolts: 0.3,
  mostPieces: 16,
  coilPushOhms: 1e6,
  coilPushVolts: 1e4,
  coilRestOhms: 1e10,
  coilProbeAmps: 1e-6,
  coilLeakShare: 0.1,
  slowestCoil: 1e-6,
  pwmStep: 1 / 60,
  pwmMostSteps: 16,
  pwmMostRounds: 24,
  staleShrink: 0.2,
  coilNoiseVolts: 1e-4,
  coilSteepVolts: 0.01,
  coilSettleVolts: 1e-3,
  coilEdgeWidth: 10,
} as const;

export const approximateWords = "Running approximately: this circuit is changing faster than the simulator can follow at this speed.";

export const picoLedGpio = 25;
export const liveLimits = { parts: 60, wires: 160, faults: 20, pins: 30, rgb: 180, bytes: 24 * 1024, volts: 100, amps: 100, watts: 1000, topGpio: 28, figures: 4 } as const;

const nouns: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "USB supply",
  resistor: "resistor",
  pot: "pot",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "switch",
  diode: "diode",
  npn: "transistor",
  nmos: "MOSFET",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "light sensor",
  pico: "Pico",
  strip: "LED strip",
  imu: "motion sensor",
  sht: "temperature and humidity sensor",
  lux: "light sensor",
  pir: "PIR sensor",
  ...(kitNouns as { joystick: string; keypad: string; lcd: string; servo: string; sonar: string }),
  reed: "door contact",
  beam: "break beam",
  bme: "BME280 sensor",
  veml: "VEML7700 light sensor",
  oled: "OLED screen",
  dial: "dial",
};

function mid(part: Part): string {
  return `${nouns[part.kind]} ${part.id}`;
}

function named(part: Part): string {
  const noun = nouns[part.kind];
  return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} ${part.id}`;
}

type Mix = {
  volts: Float64Array;
  top: Float64Array;
  bottom: Float64Array;
  amps: Record<string, number>;
  watts: Record<string, number>;
  peaks: Record<string, number>;
  speeds: Record<string, number>;
};

function mixOf(list: readonly { weight: number; solved: Solved }[]): Mix {
  const first = (list[0] as { weight: number; solved: Solved }).solved;
  const size = first.volts.length;
  const volts = new Float64Array(size);
  const top = new Float64Array(size).fill(-Infinity);
  const bottom = new Float64Array(size).fill(Infinity);
  const amps: Record<string, number> = {};
  const watts: Record<string, number> = {};
  const peaks: Record<string, number> = {};
  let total = 0;
  for (const one of list) total += one.weight;
  for (const one of list) {
    const share = total > 0 ? one.weight / total : 1 / list.length;
    const solved = one.solved;
    for (let node = 0; node < size; node += 1) {
      const here = solved.volts[node] ?? 0;
      volts[node] = (volts[node] as number) + share * here;
      if (here > (top[node] as number)) top[node] = here;
      if (here < (bottom[node] as number)) bottom[node] = here;
    }
    for (const id in solved.amps) {
      const here = solved.amps[id] as number;
      amps[id] = (amps[id] ?? 0) + share * here;
      const size = Math.abs(here);
      if (size > (peaks[id] ?? 0)) peaks[id] = size;
    }
    for (const id in solved.watts) watts[id] = (watts[id] ?? 0) + share * (solved.watts[id] as number);
  }
  return { volts, top, bottom, amps, watts, peaks, speeds: first.speeds };
}

function isFast(report: PinReport): boolean {
  if (report.mode !== "out") return false;
  if (report.use === "pwm") return true;
  return (report.use === "gpio" || report.use === "none") && report.edges > runnerRules.fastEdges;
}

function clamped(value: number, least: number, most: number): number {
  return Number.isFinite(value) ? Math.min(most, Math.max(least, value)) : least;
}

export function lightOf(amps: number): number {
  if (!(amps >= runnerRules.darkAmps)) return 0;
  return Math.min(1, (amps / ratings.ledWarnAmps.value) ** runnerRules.lightPower);
}

export function stripAmps(count: number, rgb: Uint8Array | null): number {
  let sum = 0;
  if (rgb !== null) for (let index = 0; index < Math.min(rgb.length, count * 3); index += 1) sum += rgb[index] as number;
  const each = (stripElectrics.fullAmpsEach - stripElectrics.idleAmpsEach) / 3;
  return count * stripElectrics.idleAmpsEach + (sum / 255) * each;
}

const fullSpin = (ratings.motorRpm.value * 2 * Math.PI) / 60;

type Frozen = { net: Netlist; held: { store: Store; element: Extract<Element, { type: "v" }> }[] };
type Combo = { mask: number; net: Netlist; sim: Sim | null; solved: Solved | null; key: string | null; frozen: Frozen | null };
type Store = { id: string; kind: "c" | "motor"; at: number; farads: number; model: MotorModel | null; p: number; n: number };
type Mode = "carry" | "static" | "rest";
type Look = { f: Float64Array; list: { weight: number; solved: Solved }[]; blocked: Set<string> };
type Point = { values: Float64Array; look: Look };
type Bracket = { way: number; low: number; high: number; lowOwed: number; highOwed: number; lowReal: number; highReal: number; kept: number };
type Share = { solved: Solved; raw: Float64Array; flow: Float64Array; blocked: string[] };
type Spot = { values: Float64Array; key: string; shares: (Share | undefined)[] };
type Slopes = { key: string; values: Float64Array; masks: Map<number, Float64Array> };

function pushOhms(amps: number): number {
  return Math.min(runnerRules.coilRestOhms, Math.max(runnerRules.coilPushOhms, runnerRules.coilPushVolts / Math.abs(amps)));
}

function storesOf(net: Netlist): Store[] {
  const stores: Store[] = [];
  let at = 0;
  for (const element of net.elements) {
    if (element.type === "c" && element.farads >= runnerRules.frozenFarads) {
      stores.push({ id: element.id, kind: "c", at, farads: element.farads, model: null, p: element.p, n: element.n });
      at += 1;
    } else if (element.type === "motor") {
      stores.push({ id: element.id, kind: "motor", at, farads: 0, model: element.model, p: element.p, n: element.n });
      at += 2;
    }
  }
  return stores;
}

function solveSmall(matrix: Float64Array, vector: Float64Array, size: number): boolean {
  for (let k = 0; k < size; k += 1) {
    let best = k;
    for (let i = k + 1; i < size; i += 1) if (Math.abs(matrix[i * size + k] as number) > Math.abs(matrix[best * size + k] as number)) best = i;
    const pivot = matrix[best * size + k] as number;
    if (!(Math.abs(pivot) > 1e-300) || !Number.isFinite(pivot)) return false;
    if (best !== k) {
      for (let j = 0; j < size; j += 1) {
        const held = matrix[k * size + j] as number;
        matrix[k * size + j] = matrix[best * size + j] as number;
        matrix[best * size + j] = held;
      }
      const held = vector[k] as number;
      vector[k] = vector[best] as number;
      vector[best] = held;
    }
    for (let i = k + 1; i < size; i += 1) {
      const scale = (matrix[i * size + k] as number) / pivot;
      if (scale === 0) continue;
      for (let j = k; j < size; j += 1) matrix[i * size + j] = (matrix[i * size + j] as number) - scale * (matrix[k * size + j] as number);
      vector[i] = (vector[i] as number) - scale * (vector[k] as number);
    }
  }
  for (let i = size - 1; i >= 0; i -= 1) {
    let sum = vector[i] as number;
    for (let j = i + 1; j < size; j += 1) sum -= (matrix[i * size + j] as number) * (vector[j] as number);
    vector[i] = sum / (matrix[i * size + i] as number);
    if (!Number.isFinite(vector[i] as number)) return false;
  }
  return true;
}

export function createRunner(start: Circuit, makeSim: (netlist: Netlist) => Sim = createSim): Runner {
  let circuit = start;
  const pressed = new Set<string>();
  const reports = new Map<number, PinReport>();
  let onBoard: PinReport | undefined;
  const pixels = new Map<string, Uint8Array>();
  const screens = new Map<string, { path: string; level: number }>();
  const kit = createKitRun();
  const heat = new Map<string, number>();
  const burnt = new Map<string, number>();
  const smoking = new Set<string>();
  const levels = new Map<number, 0 | 1>();
  const comboSims: Sim[] = [];
  let time = 0;
  let sim: Sim | null = null;
  let net: Netlist = { nodes: 0, ground: 0, elements: [], nodeOf: {} };
  let netStale = true;
  let shapeStale = true;
  let dynamic = false;
  let main: Solved | Unsolved | null = null;
  let split: number[] = [];
  let combos: Combo[] = [];
  let driveKey = "";
  let mix: Mix | null = null;
  let mixed: Solved | Unsolved | null = null;
  let blended: { weight: number; solved: Solved }[] = [];
  let turn = 0;
  let words: string | null = null;
  let current: RunFrame | null = null;
  let pieces = 1;
  let calm = 0;
  let rushed = false;
  let averaged = false;
  let stores: Store[] = [];
  let storesNet: Netlist | null = null;
  let stored = new Map<string, number[]>();
  let spots: Spot[] = [];
  let lastSlope: Slopes | null = null;
  const holes = new Map<string, number | undefined>();
  let holesNet: Netlist | null = null;
  const pinIds = new Map<string, string[]>();

  function planPins(): void {
    const fast: PinReport[] = [];
    for (const report of reports.values()) if (isFast(report)) fast.push(report);
    fast.sort((left, right) => right.edges - left.edges || left.gpio - right.gpio);
    split = fast.slice(0, runnerRules.splitPins).map((report) => report.gpio).sort((left, right) => left - right);
  }

  function drivesFor(mask: number | null): Record<number, PinDrive> {
    const drives: Record<number, PinDrive> = {};
    for (const report of reports.values()) {
      if (report.mode !== "out" || report.use === "i2c") {
        drives[report.gpio] = { mode: "in", pull: report.pull };
        continue;
      }
      const place = split.indexOf(report.gpio);
      const duty = clamped(report.duty, 0, 1);
      if (place >= 0 && mask !== null) drives[report.gpio] = { mode: "out", level: (mask >> place) & 1 };
      else if (place >= 0 || report.use === "pwm" || report.edges > runnerRules.fastEdges) drives[report.gpio] = { mode: "out", level: duty };
      else drives[report.gpio] = { mode: "out", level: report.level === 1 ? 1 : 0 };
    }
    return drives;
  }

  function patched(mask: number | null): Netlist {
    const live: Live = { pressed: [...pressed], pins: drivesFor(mask) };
    const made = netlistOf(circuit, live);
    const drawn = new Map<string, number>();
    for (const part of circuit.parts) if (part.kind === "strip") drawn.set(part.id, stripAmps(part.count ?? 1, pixels.get(part.id) ?? null));
    for (let index = 0; index < made.elements.length; index += 1) {
      const element = made.elements[index] as Element;
      if (element.type === "d" && burnt.has(element.id)) made.elements[index] = { type: "r", id: element.id, a: element.a, b: element.k, ohms: openOhms };
      else if (element.type === "r" && drawn.has(element.id)) element.ohms = stripElectrics.volts / (drawn.get(element.id) as number);
    }
    return made;
  }

  function loadMain(): void {
    net = patched(null);
    dynamic = net.elements.some((element) => element.type === "c" || element.type === "l" || element.type === "motor");
    if (sim === null) sim = makeSim(net);
    else sim.retarget(net);
    main = null;
    netStale = false;
  }

  function rebuild(): void {
    planPins();
    loadMain();
    combos = [];
    if (split.length > 0) {
      for (let mask = 0; mask < 1 << split.length; mask += 1) combos.push({ mask, net: patched(mask), sim: null, solved: null, key: null, frozen: null });
    }
    shapeStale = false;
  }

  function retune(): void {
    for (const element of net.elements) {
      if (element.type !== "v") continue;
      const gpio = split.find((one) => element.id.endsWith(`.gp${one}`));
      if (gpio !== undefined) element.volts = clamped((reports.get(gpio) as PinReport).duty, 0, 1) * picoElectrics.pinVolts;
    }
    (sim as Sim).retarget(net);
    main = null;
    netStale = false;
  }

  function freshen(): Sim {
    if (netStale && sim !== null) retune();
    else if (netStale) loadMain();
    return sim as Sim;
  }

  function handOver(engine: Sim): void {
    if (!averaged) return;
    const volts: Record<string, number> = {};
    const amps: Record<string, number> = {};
    const speeds: Record<string, number> = {};
    for (const [key, values] of stored) {
      const id = key.slice(key.indexOf(" ") + 1);
      if (key.startsWith("c ")) volts[id] = values[0] as number;
      else {
        amps[id] = values[0] as number;
        speeds[id] = values[1] as number;
      }
    }
    engine.hold?.({ volts, amps, speeds });
    averaged = false;
    stored = new Map();
    forget();
  }

  function solveMain(seconds: number): Solved | Unsolved {
    const engine = freshen();
    handOver(engine);
    if (dynamic) {
      const count = pieces;
      let hurried = false;
      let result: Solved | Unsolved = { ok: false, why: "did-not-settle", words: "" };
      for (let piece = 0; piece < count; piece += 1) {
        result = engine.step(seconds / count);
        if (!result.ok) break;
        if (result.rushed) hurried = true;
      }
      if (hurried) {
        rushed = true;
        calm = 0;
        pieces = Math.min(runnerRules.mostPieces, pieces * 2);
      } else {
        calm += 1;
        if (calm >= 30 && pieces > 1) {
          pieces = Math.floor(pieces / 2);
          calm = 0;
        }
      }
      main = result;
    } else if (main === null) main = engine.dc();
    return main;
  }

  function coil(store: Store): MotorModel {
    return store.model as MotorModel;
  }

  function forget(): void {
    spots = [];
    lastSlope = null;
  }

  function nearby(here: Float64Array, there: Float64Array): boolean {
    if (here.length !== there.length) return false;
    for (const store of stores) {
      const slots = store.kind === "c" ? [store.at] : [store.at, store.at + 1];
      for (const slot of slots) {
        const floor = store.kind === "c" ? 1e-3 : slot === store.at ? 1e-6 : 0.1;
        if (!(Math.abs((here[slot] as number) - (there[slot] as number)) <= floor + 0.01 * Math.abs(there[slot] as number))) return false;
      }
    }
    return true;
  }

  function keyOf(modes: ReadonlyMap<string, Mode>): string {
    let key = "";
    for (const [id, mode] of modes) key += `${id}=${mode};`;
    return key;
  }

  function freeze(combo: Combo, values: Float64Array, modes: ReadonlyMap<string, Mode>): Netlist {
    if (combo.frozen === null) {
      const byId = new Map(stores.map((store) => [store.id, store] as const));
      const held: Frozen["held"] = [];
      const elements = combo.net.elements.map((element): Element => {
        const store = byId.get(element.id);
        if (store === undefined || (element.type !== "c" && element.type !== "motor")) return element;
        const one: Extract<Element, { type: "v" }> = { type: "v", id: element.id, p: element.p, n: element.n, volts: 0, ohms: 1 };
        held.push({ store, element: one });
        return one;
      });
      combo.frozen = { net: { nodes: combo.net.nodes, ground: combo.net.ground, elements, nodeOf: combo.net.nodeOf }, held };
    }
    for (const { store, element } of combo.frozen.held) {
      if (store.kind === "c") {
        element.volts = values[store.at] as number;
        element.ohms = runnerRules.frozenOhms;
        continue;
      }
      const model = coil(store);
      const mode = modes.get(store.id) ?? "rest";
      const emf = model.backEmf * (values[store.at + 1] as number);
      if (mode === "static") {
        element.volts = emf;
        element.ohms = model.ohms;
      } else if (mode === "rest") {
        element.volts = emf;
        element.ohms = runnerRules.coilRestOhms;
      } else {
        const amps = values[store.at] as number;
        const ohms = pushOhms(amps);
        element.volts = -amps * ohms;
        element.ohms = ohms;
      }
    }
    return combo.frozen.net;
  }

  function solveCombo(combo: Combo, values: Float64Array, modes: ReadonlyMap<string, Mode>): Solved | null {
    const target = freeze(combo, values, modes);
    const kept = combo.sim ?? comboSims[combo.mask];
    if (kept === undefined) {
      combo.sim = makeSim(target);
      comboSims[combo.mask] = combo.sim;
    } else {
      kept.retarget(target);
      combo.sim = kept;
    }
    combo.key = null;
    const result = combo.sim.dc();
    combo.solved = result.ok ? result : null;
    return combo.solved;
  }

  function shareOf(combo: Combo, values: Float64Array, modes: ReadonlyMap<string, Mode>): Share | null {
    const solved = solveCombo(combo, values, modes);
    if (solved === null) return null;
    const raw = new Float64Array(values.length);
    const flow = new Float64Array(values.length);
    const blocked: string[] = [];
    const through = new Float64Array(values.length);
    for (const { store, element } of (combo.frozen as Frozen).held) {
      const across = (solved.volts[element.p] ?? 0) - (solved.volts[element.n] ?? 0);
      through[store.at] = -((element.volts - across) * (1 / element.ohms));
    }
    for (const store of stores) {
      if (store.kind === "c") {
        raw[store.at] = through[store.at] as number;
        continue;
      }
      const model = coil(store);
      const mode = modes.get(store.id) ?? "rest";
      const amps = values[store.at] as number;
      const across = (solved.volts[store.p] ?? 0) - (solved.volts[store.n] ?? 0);
      if (mode === "carry" && !(Math.abs(across) <= runnerRules.coilLeakShare * pushOhms(amps) * Math.abs(amps))) blocked.push(store.id);
      raw[store.at] = across - model.ohms * amps - model.backEmf * (values[store.at + 1] as number);
      flow[store.at] = through[store.at] as number;
    }
    return { solved, raw, flow, blocked };
  }

  function spotAt(values: Float64Array, key: string): Spot {
    for (const spot of spots) {
      if (spot.key !== key || spot.values.length !== values.length) continue;
      let same = true;
      for (let slot = 0; slot < values.length && same; slot += 1) same = spot.values[slot] === values[slot];
      if (same) return spot;
    }
    const spot: Spot = { values: values.slice(), key, shares: [] };
    spots.push(spot);
    if (spots.length > 8) spots.shift();
    return spot;
  }

  function lookAt(values: Float64Array, modes: ReadonlyMap<string, Mode>): Look | null {
    const spot = spotAt(values, keyOf(modes));
    const f = new Float64Array(values.length);
    const flowing = new Float64Array(values.length);
    const list: { weight: number; solved: Solved }[] = [];
    const blocked = new Set<string>();
    for (const combo of combos) {
      const weight = weightOf(combo.mask);
      if (weight <= 0) continue;
      let share = spot.shares[combo.mask];
      if (share === undefined) {
        const made = shareOf(combo, values, modes);
        if (made === null) return null;
        share = made;
        spot.shares[combo.mask] = share;
      }
      list.push({ weight, solved: share.solved });
      for (const id of share.blocked) blocked.add(id);
      for (const store of stores) {
        if (store.kind === "c") {
          f[store.at] = (f[store.at] as number) + (weight * (share.raw[store.at] as number)) / store.farads;
          continue;
        }
        const model = coil(store);
        if ((modes.get(store.id) ?? "rest") !== "rest") f[store.at] = (f[store.at] as number) + (weight * (share.raw[store.at] as number)) / Math.max(model.henries, runnerRules.slowestCoil);
        flowing[store.at] = (flowing[store.at] as number) + weight * (share.flow[store.at] as number);
      }
    }
    for (const store of stores) {
      if (store.kind !== "motor") continue;
      const model = coil(store);
      const mean = modes.get(store.id) === "carry" ? (values[store.at] as number) : (flowing[store.at] as number);
      f[store.at + 1] = (model.backEmf * mean - model.friction * (values[store.at + 1] as number)) / model.inertia;
    }
    return { f, list, blocked };
  }

  function modesAt(values: Float64Array): { modes: Map<string, Mode>; start: Float64Array; look: Look } | null {
    const modes = new Map<string, Mode>();
    for (const store of stores) if (store.kind === "motor") modes.set(store.id, values[store.at] === 0 ? "rest" : "carry");
    let look = lookAt(values, modes);
    if (look === null) return null;
    if (look.blocked.size > 0) {
      for (const id of look.blocked) modes.set(id, "static");
      look = lookAt(values, modes);
      if (look === null) return null;
    }
    let start = values;
    for (const store of stores) {
      if (store.kind !== "motor" || values[store.at] !== 0) continue;
      let best: Mode = "rest";
      let from = 0;
      let most = 0;
      let settled: Look | null = null;
      for (const way of [1, -1]) {
        const moved = start.slice();
        moved[store.at] = way * runnerRules.coilProbeAmps;
        const trial = new Map(modes);
        trial.set(store.id, "carry");
        const there = lookAt(moved, trial);
        if (there === null) return null;
        let grow = way * (there.f[store.at] as number);
        let mode: Mode = "carry";
        if (there.blocked.has(store.id)) {
          if (settled === null) {
            const still = new Map(modes);
            still.set(store.id, "static");
            settled = lookAt(start, still);
            if (settled === null) return null;
          }
          grow = way * (settled.f[store.at] as number);
          mode = "static";
        }
        if (grow > most) {
          most = grow;
          best = mode;
          from = mode === "carry" ? way * runnerRules.coilProbeAmps : 0;
        }
      }
      modes.set(store.id, best);
      if (from !== 0) {
        start = start.slice();
        start[store.at] = from;
      }
    }
    look = lookAt(start, modes);
    if (look === null) return null;
    return { modes, start, look };
  }

  function nudgeOf(store: Store, slot: number, value: number): number {
    if (store.kind === "c") return 1e-3 * Math.max(0.1, Math.abs(value));
    if (slot === store.at + 1) return 1e-3 * Math.max(1, Math.abs(value));
    return Math.sign(value) * 1e-2 * Math.max(runnerRules.coilProbeAmps, Math.abs(value));
  }

  function measured(store: Store, slot: number, mode: Mode): boolean {
    if (store.model === null) return true;
    const isSpeed = slot === store.at + 1;
    return isSpeed ? mode !== "carry" : mode === "carry";
  }

  function slopesAt(values: Float64Array, modes: ReadonlyMap<string, Mode>): Slopes | null {
    const size = values.length;
    const key = keyOf(modes);
    const base = spotAt(values, key);
    if (lookAt(values, modes) === null) return null;
    const masks = new Map<number, Float64Array>();
    for (const combo of combos) if (weightOf(combo.mask) > 0) masks.set(combo.mask, new Float64Array(size * size));
    for (const store of stores) {
      const mode = modes.get(store.id) ?? "rest";
      const slots = store.kind === "c" ? [store.at] : [store.at, store.at + 1];
      for (const slot of slots) {
        if (!measured(store, slot, mode)) continue;
        const value = values[slot] as number;
        const nudge = nudgeOf(store, slot, value);
        const moved = values.slice();
        moved[slot] = value + nudge;
        if (lookAt(moved, modes) === null) return null;
        const there = spotAt(moved, key);
        for (const [mask, columns] of masks) {
          const near = there.shares[mask] as Share;
          const here = base.shares[mask] as Share;
          for (const one of stores) {
            const row = one.at;
            if (one.kind === "c") {
              columns[row * size + slot] = ((near.raw[row] as number) - (here.raw[row] as number)) / one.farads / nudge;
              continue;
            }
            const model = coil(one);
            const way = modes.get(one.id) ?? "rest";
            if (way !== "rest") columns[row * size + slot] = ((near.raw[row] as number) - (here.raw[row] as number)) / Math.max(model.henries, runnerRules.slowestCoil) / nudge;
            const meanChange = way === "carry" ? (moved[row] as number) - (values[row] as number) : (near.flow[row] as number) - (here.flow[row] as number);
            columns[(row + 1) * size + slot] = (model.backEmf * meanChange - model.friction * ((moved[row + 1] as number) - (values[row + 1] as number))) / model.inertia / nudge;
          }
        }
      }
    }
    return { key, values: values.slice(), masks };
  }

  function slopeFrom(made: Slopes, values: Float64Array, modes: ReadonlyMap<string, Mode>): Float64Array | null {
    const size = values.length;
    const weights: [number, Float64Array][] = [];
    let total = 0;
    for (const combo of combos) {
      const weight = weightOf(combo.mask);
      if (weight <= 0) continue;
      const columns = made.masks.get(combo.mask);
      if (columns === undefined) return null;
      weights.push([weight, columns]);
      total += weight;
    }
    const slope = new Float64Array(size * size);
    for (const store of stores) {
      const model = store.model;
      const mode = modes.get(store.id) ?? "rest";
      const slots = store.kind === "c" ? [store.at] : [store.at, store.at + 1];
      for (const slot of slots) {
        const isSpeed = store.kind === "motor" && slot === store.at + 1;
        if (model !== null && !isSpeed && mode === "rest") continue;
        if (model !== null && !isSpeed && mode === "static") {
          slope[store.at * size + slot] = (-total * model.ohms) / Math.max(model.henries, runnerRules.slowestCoil);
          continue;
        }
        if (model !== null && isSpeed && mode === "carry") {
          slope[store.at * size + slot] = -model.backEmf / Math.max(model.henries, runnerRules.slowestCoil);
          slope[slot * size + slot] = -model.friction / model.inertia;
          continue;
        }
        for (let row = 0; row < size; row += 1) {
          let sum = 0;
          for (const [weight, columns] of weights) sum += weight * (columns[row * size + slot] as number);
          slope[row * size + slot] = sum;
        }
      }
    }
    return slope;
  }

  function spread(values: Float64Array, change: Float64Array): number {
    let most = 0;
    for (const store of stores) {
      if (store.kind === "c") {
        most = Math.max(most, Math.abs(change[store.at] as number) / (1e-5 * (1 + Math.abs(values[store.at] as number))));
        continue;
      }
      most = Math.max(most, Math.abs(change[store.at] as number) / (1e-7 + 1e-4 * Math.abs(values[store.at] as number)));
      most = Math.max(most, Math.abs(change[store.at + 1] as number) / (1e-3 + 1e-5 * Math.abs(values[store.at + 1] as number)));
    }
    return Number.isFinite(most) ? most : Infinity;
  }

  function secant(slope: Float64Array, values: Float64Array, moved: Float64Array, before: Float64Array, after: Float64Array): void {
    const size = values.length;
    const weight = new Float64Array(size);
    for (const store of stores) {
      if (store.kind === "c") {
        weight[store.at] = 1 / (1e-5 * (1 + Math.abs(values[store.at] as number))) ** 2;
        continue;
      }
      weight[store.at] = 1 / (1e-7 + 1e-4 * Math.abs(values[store.at] as number)) ** 2;
      weight[store.at + 1] = 1 / (1e-3 + 1e-5 * Math.abs(values[store.at + 1] as number)) ** 2;
    }
    let length = 0;
    for (let slot = 0; slot < size; slot += 1) length += (weight[slot] as number) * (moved[slot] as number) ** 2;
    if (!(length > 0) || !Number.isFinite(length)) return;
    for (let row = 0; row < size; row += 1) {
      let missed = (after[row] as number) - (before[row] as number);
      for (let slot = 0; slot < size; slot += 1) missed -= (slope[row * size + slot] as number) * (moved[slot] as number);
      if (!Number.isFinite(missed)) return;
      for (let slot = 0; slot < size; slot += 1) slope[row * size + slot] = (slope[row * size + slot] as number) + (missed * (weight[slot] as number) * (moved[slot] as number)) / length;
    }
  }

  function implicit(base: Float64Array, start: Float64Array, first: Look, modes: ReadonlyMap<string, Mode>, h: number): Point | string | null {
    const size = base.length;
    const key = keyOf(modes);
    const coils = stores.filter((store) => store.kind === "motor" && modes.get(store.id) === "carry");
    const brackets = new Map<string, Bracket>();
    const uneven = new Set<string>();
    for (const store of coils) {
      const way = Math.sign(start[store.at] as number);
      brackets.set(store.id, { way, low: way > 0 ? 0 : -Infinity, high: way > 0 ? Infinity : 0, lowOwed: 0, highOwed: 0, lowReal: NaN, highReal: NaN, kept: 0 });
    }
    const onEdge = (point: Float64Array): Float64Array => {
      let edged: Float64Array | null = null;
      for (const store of coils) {
        const bracket = brackets.get(store.id) as Bracket;
        const amps = point[store.at] as number;
        if (!uneven.has(store.id) || !(bracket.lowReal > runnerRules.coilSettleVolts && bracket.highReal < -runnerRules.coilSettleVolts)) continue;
        if (bracket.high - bracket.low > runnerRules.coilEdgeWidth * (1e-7 + 1e-4 * Math.abs(amps))) continue;
        const end = Math.abs(bracket.lowReal) <= Math.abs(bracket.highReal) ? bracket.low : bracket.high;
        if (end === amps) continue;
        const model = coil(store);
        edged ??= point.slice();
        edged[store.at] = end;
        edged[store.at + 1] = ((base[store.at + 1] as number) + (h * model.backEmf * end) / model.inertia) / (1 + (h * model.friction) / model.inertia);
      }
      return edged ?? point;
    };
    const pointAt = (point: Float64Array): Point | null => {
      const there = lookAt(point, modes);
      return there === null ? null : { values: point, look: there };
    };
    let slope = lastSlope !== null && lastSlope.key === key ? slopeFrom(lastSlope, start, modes) : null;
    let unproven = slope !== null && lastSlope !== null && !nearby(start, lastSlope.values);
    let fresh = false;
    let lastSize = Infinity;
    let values = start;
    let look = first;
    for (let round = 0; round < runnerRules.pwmMostRounds; round += 1) {
      if (slope === null) {
        const made = slopesAt(values, modes);
        if (made === null) return null;
        slope = slopeFrom(made, values, modes);
        if (slope === null) return null;
        lastSlope = made;
        fresh = true;
        unproven = false;
      }
      const matrix = new Float64Array(size * size);
      const change = new Float64Array(size);
      const left = new Float64Array(size);
      for (let row = 0; row < size; row += 1) {
        for (let column = 0; column < size; column += 1) matrix[row * size + column] = (row === column ? 1 : 0) - h * (slope[row * size + column] as number);
        left[row] = (base[row] as number) + h * (look.f[row] as number) - (values[row] as number);
        change[row] = left[row] as number;
      }
      if (!solveSmall(matrix, change, size)) return null;
      const now = spread(values, change);
      if (!fresh && now > (unproven ? runnerRules.staleShrink : 0.5) * lastSize) {
        slope = null;
        lastSize = Infinity;
        continue;
      }
      lastSize = now;
      fresh = false;
      let settled = true;
      const next = values.slice();
      for (let slot = 0; slot < size; slot += 1) next[slot] = (next[slot] as number) + (change[slot] as number);
      for (const store of coils) {
        const model = coil(store);
        const bracket = brackets.get(store.id) as Bracket;
        const way = bracket.way;
        const amps = values[store.at] as number;
        const henries = Math.max(model.henries, runnerRules.slowestCoil);
        const owed = left[store.at] as number;
        const owedVolts = (owed * henries) / h;
        if (round > 0 && owedVolts > runnerRules.coilNoiseVolts && amps > bracket.low) {
          bracket.low = amps;
          bracket.lowOwed = owedVolts;
          bracket.lowReal = owedVolts;
          bracket.highOwed *= bracket.kept === 1 ? 0.5 : 1;
          bracket.kept = 1;
        } else if (round > 0 && owedVolts < -runnerRules.coilNoiseVolts && amps < bracket.high) {
          bracket.high = amps;
          bracket.highOwed = owedVolts;
          bracket.highReal = owedVolts;
          bracket.lowOwed *= bracket.kept === -1 ? 0.5 : 1;
          bracket.kept = -1;
        }
        const plain = owed / (1 + (h * model.ohms) / henries);
        const steep = Math.abs(owedVolts) > runnerRules.coilSteepVolts;
        if (Math.abs(owedVolts) > runnerRules.coilSettleVolts) uneven.add(store.id);
        else uneven.delete(store.id);
        if (Math.abs(owedVolts) > runnerRules.coilSettleVolts && bracket.high - bracket.low > 1e-7 + 1e-4 * Math.abs(amps)) settled = false;
        let wanted = next[store.at] as number;
        if (steep && Math.abs(wanted - amps) < 0.1 * Math.abs(plain)) wanted = amps + plain;
        if (wanted > bracket.low && wanted < bracket.high) {
          next[store.at] = wanted;
          next[store.at + 1] = ((base[store.at + 1] as number) + (h * model.backEmf * wanted) / model.inertia) / (1 + (h * model.friction) / model.inertia);
          continue;
        }
        lastSize = Infinity;
        const inner = way > 0 ? bracket.low : bracket.high;
        const outer = way > 0 ? bracket.high : bracket.low;
        if (inner === 0 && wanted * way <= 0) {
          const edge = values.slice();
          edge[store.at] = way * runnerRules.coilProbeAmps;
          const there = lookAt(edge, modes);
          if (there === null) return null;
          const edgeOwed = (((base[store.at] as number) + h * (there.f[store.at] as number) - (edge[store.at] as number)) * henries) / h;
          if (way * edgeOwed <= 0) return store.id;
          if (way > 0) {
            bracket.low = runnerRules.coilProbeAmps;
            bracket.lowOwed = edgeOwed;
            bracket.lowReal = edgeOwed;
          } else {
            bracket.high = -runnerRules.coilProbeAmps;
            bracket.highOwed = edgeOwed;
            bracket.highReal = edgeOwed;
          }
          wanted = way * Math.sqrt(runnerRules.coilProbeAmps * Math.abs(amps));
        } else if (!Number.isFinite(outer)) wanted = way * Math.max(2 * Math.abs(inner), Math.abs(inner) + Math.abs(plain));
        else if (inner === 0) wanted = way * Math.sqrt(runnerRules.coilProbeAmps * Math.abs(outer));
        else {
          const width = bracket.high - bracket.low;
          const cut = bracket.low + (width * bracket.lowOwed) / (bracket.lowOwed - bracket.highOwed);
          wanted = Number.isFinite(cut) ? Math.min(bracket.high - 0.01 * width, Math.max(bracket.low + 0.01 * width, cut)) : bracket.low + 0.5 * width;
        }
        next[store.at] = wanted;
        next[store.at + 1] = ((base[store.at + 1] as number) + (h * model.backEmf * wanted) / model.inertia) / (1 + (h * model.friction) / model.inertia);
      }
      if (!next.every((value) => Number.isFinite(value))) return null;
      const moved = new Float64Array(size);
      for (let slot = 0; slot < size; slot += 1) moved[slot] = (next[slot] as number) - (values[slot] as number);
      if (settled && spread(values, moved) <= 1 && !(unproven && round === 0)) return pointAt(onEdge(next));
      const there = lookAt(next, modes);
      if (there === null) return null;
      secant(slope, values, moved, look.f, there.f);
      values = next;
      look = there;
    }
    const kept = onEdge(values);
    return kept === values ? { values, look } : pointAt(kept);
  }

  function advance(values: Float64Array, h: number): Point | null {
    const chosen = modesAt(values);
    if (chosen === null) return null;
    const modes = chosen.modes;
    let start = chosen.start;
    let look = chosen.look;
    for (let round = 0; round <= stores.length; round += 1) {
      const base = values.slice();
      for (const store of stores) if (store.kind === "motor" && modes.get(store.id) === "rest") base[store.at] = 0;
      const done = implicit(base, start, look, modes, h);
      if (done === null || typeof done !== "string") return done;
      modes.set(done, "rest");
      start = start.slice();
      for (const store of stores) if (store.id === done) start[store.at] = 0;
      const there = lookAt(start, modes);
      if (there === null) return null;
      look = there;
    }
    return null;
  }

  function solveAveraged(seconds: number): boolean {
    const engine = freshen();
    if (storesNet !== net) {
      stores = storesOf(net);
      storesNet = net;
      for (const combo of combos) combo.frozen = null;
      forget();
    }
    if (!averaged) {
      const held = engine.held?.() ?? {};
      stored = new Map();
      for (const store of stores) {
        if (store.kind === "c") stored.set(`c ${store.id}`, [held.volts?.[store.id] ?? 0]);
        else stored.set(`motor ${store.id}`, [held.amps?.[store.id] ?? 0, held.speeds?.[store.id] ?? 0]);
      }
      averaged = true;
      forget();
    }
    let values: Float64Array = new Float64Array(stores.reduce((sum, store) => sum + (store.kind === "c" ? 1 : 2), 0));
    for (const store of stores) {
      const kept = stored.get(`${store.kind} ${store.id}`) ?? [];
      values[store.at] = kept[0] ?? 0;
      if (store.kind === "motor") values[store.at + 1] = kept[1] ?? 0;
    }
    let look: Look | null = null;
    if (seconds > runnerRules.startSeconds) {
      const count = Math.min(runnerRules.pwmMostSteps, Math.max(1, Math.ceil(seconds / runnerRules.pwmStep - 1e-9)));
      for (let k = 0; k < count; k += 1) {
        const next = advance(values, seconds / count);
        if (next === null) {
          look = null;
          break;
        }
        values = next.values;
        look = next.look;
      }
    } else look = modesAt(values)?.look ?? null;
    if (look === null || look.list.length === 0) {
      forget();
      return false;
    }
    stored = new Map();
    const speeds: Record<string, number> = {};
    for (const store of stores) {
      if (store.kind === "c") stored.set(`c ${store.id}`, [values[store.at] as number]);
      else {
        stored.set(`motor ${store.id}`, [values[store.at] as number, values[store.at + 1] as number]);
        speeds[store.id] = values[store.at + 1] as number;
      }
    }
    mix = mixOf(look.list);
    mix.speeds = speeds;
    return true;
  }

  function weightOf(mask: number): number {
    let weight = 1;
    split.forEach((gpio, place) => {
      const duty = clamped((reports.get(gpio) as PinReport).duty, 0, 1);
      weight *= (mask >> place) & 1 ? duty : 1 - duty;
    });
    return weight;
  }

  function fail(result: Unsolved): void {
    mix = null;
    blended = [];
    words = result.words;
  }

  function solve(seconds: number): void {
    if (shapeStale) rebuild();
    words = null;
    rushed = false;
    if (split.length === 0 || dynamic) blended = [];
    if (split.length === 0) {
      const result = solveMain(seconds);
      if (!result.ok) fail(result);
      else if (result !== mixed || mix === null) mix = mixOf([{ weight: 1, solved: result }]);
      mixed = result;
      if (rushed && mix !== null) words = approximateWords;
      return;
    }
    mixed = null;
    if (dynamic) {
      if (solveAveraged(seconds)) return;
      const result = solveMain(seconds);
      if (result.ok) mix = mixOf([{ weight: 1, solved: result }]);
      else fail(result);
      if (rushed && mix !== null) words = approximateWords;
      return;
    }
    const key = "";
    let budget: number = runnerRules.refreshEach;
    let good = true;
    for (let place = 0; place < combos.length && good; place += 1) {
      const combo = combos[(place + turn) % combos.length] as Combo;
      if (weightOf(combo.mask) <= 0) continue;
      if (combo.sim !== null && combo.solved !== null && (combo.key === key || budget <= 0)) continue;
      if (combo.solved !== null) budget -= 1;
      const target = combo.net;
      const kept = combo.sim ?? comboSims[combo.mask];
      if (kept === undefined) {
        combo.sim = makeSim(target);
        comboSims[combo.mask] = combo.sim;
      } else {
        kept.retarget(target);
        combo.sim = kept;
      }
      combo.key = key;
      const result = combo.sim.dc();
      combo.solved = result.ok ? result : null;
      good = result.ok;
    }
    turn += 1;
    const list: { weight: number; solved: Solved }[] = [];
    for (const combo of combos) {
      const weight = weightOf(combo.mask);
      if (good && weight > 0 && combo.solved !== null) list.push({ weight, solved: combo.solved });
    }
    if (good && list.length > 0) {
      const same = mix !== null && blended.length === list.length && list.every((one, index) => one.solved === blended[index]?.solved && one.weight === blended[index]?.weight);
      if (!same) mix = mixOf(list);
      blended = list;
      return;
    }
    blended = [];
    const result = solveMain(seconds);
    if (result.ok) mix = mixOf([{ weight: 1, solved: result }]);
    else fail(result);
  }

  function warm(seconds: number): void {
    for (const part of circuit.parts) {
      if (part.kind === "led") {
        if (burnt.has(part.id)) continue;
        const limit = ledLimit(part.colour).value;
        const mean = mix === null ? 0 : Math.abs(mix.amps[part.id] ?? 0) / limit;
        const load = mean * mean;
        const now = load + ((heat.get(part.id) ?? 0) - load) * Math.exp(-seconds / runnerRules.ledHeatSeconds);
        heat.set(part.id, Math.min(1, now));
      } else if (part.kind === "resistor") {
        const load = mix === null ? 0 : Math.abs(mix.watts[part.id] ?? 0) / ratings.resistorWatts.value;
        const now = Math.min(runnerRules.hottest, load + ((heat.get(part.id) ?? 0) - load) * Math.exp(-seconds / runnerRules.resistorHeatSeconds));
        heat.set(part.id, now);
        if (now >= 1) smoking.add(part.id);
        else if (now < runnerRules.coolBelow) smoking.delete(part.id);
      }
    }
  }

  function burn(): void {
    for (const part of circuit.parts) {
      if (part.kind !== "led" || burnt.has(part.id) || (heat.get(part.id) ?? 0) < 1) continue;
      burnt.set(part.id, mix === null ? 0 : Math.abs(mix.amps[part.id] ?? 0));
      shapeStale = true;
    }
  }

  function nodeAt(hole: string): number | undefined {
    if (holesNet !== net) {
      holes.clear();
      holesNet = net;
    }
    if (holes.has(hole)) return holes.get(hole);
    const node = net.nodeOf[stripOf(hole)];
    holes.set(hole, node);
    return node;
  }

  function pinIdsOf(id: string): string[] {
    const known = pinIds.get(id);
    if (known !== undefined) return known;
    const made = picoPins.map((pin) => {
      if (pin.gpio !== null) return `${id}.gp${pin.gpio}`;
      const name = pin.role === "gnd" ? (pin.name === "AGND" ? "agnd" : `gnd${pin.pin}`) : pin.name === "VBUS" ? "vbus" : pin.name === "3V3(OUT)" ? "3v3" : pin.name === "RUN" ? "run" : pin.name === "ADC_VREF" ? "vref" : pin.name === "3V3_EN" ? "en" : "vsys";
      return `${id}.${name}`;
    });
    pinIds.set(id, made);
    return made;
  }

  function build(): RunFrame {
    const frame: RunFrame = { time, solved: mix !== null, words, parts: [], wires: [], legs: [], strips: {}, faults: [], pins: [] };
    const blend = mix;
    const voltsOf = (hole: string | undefined): number => {
      if (blend === null || hole === undefined) return 0;
      const node = nodeAt(hole);
      return node === undefined ? 0 : (blend.volts[node] ?? 0);
    };
    const amp = (id: string): number => (blend === null ? 0 : (blend.amps[id] ?? 0));
    const watt = (id: string): number => (blend === null ? 0 : (blend.watts[id] ?? 0));
    const peak = (id: string): number => (blend === null ? 0 : (blend.peaks[id] ?? 0));
    const fault = (part: Part, kind: FaultKind, rating: RatingId, said: string, why: string): void => {
      frame.faults.push({ part: part.id, kind, words: said, why, rating });
    };
    const source = (part: Part, id: string, label: string, limit: number | null, positive: number, negative: number, rating: RatingId, limitedKind: FaultKind): void => {
      const given = -amp(id);
      const across = positive - negative;
      if (given > runnerRules.shortFloorAmps && across / given < ratings.shortOhms.value) {
        fault(
          part,
          "short",
          "shortOhms",
          `${label} is shorted.`,
          `There's a path from its plus to its minus with next to no resistance (${ohmsWords(Math.max(0, across / given))}), so ${ampsWords(given)} is pouring straight through. Find the wire that joins the two and take it out.`,
        );
      } else if (limit !== null && given >= limit * (1 - 1e-6)) {
        fault(
          part,
          limitedKind,
          rating,
          limitedKind === "supply-limited" ? `${label} can't give that much: it's holding back at ${ampsWords(limit)}.` : `${label} is at its limit of ${ampsWords(limit)}.`,
          `The circuit wants more than ${ampsWords(limit)}, so the voltage has sagged to ${voltsWords(across)}. ${ratings[rating].words}`,
        );
      }
    };

    for (const part of circuit.parts) {
      const id = part.id;
      const at = part.at;
      const first = voltsOf(at[0]);
      const second = voltsOf(at[1]);
      const reading: PartReading = { id, volts: first - second, amps: amp(id), watts: watt(id), state: "ok" };
      const legs = catalogue[part.kind].legs;
      const into: number[] = [reading.amps, -reading.amps];
      if (part.kind === "battery" || part.kind === "supply") {
        reading.amps = -amp(id);
        reading.watts = -watt(id);
        if (blend !== null) {
          const label = part.kind === "battery" ? named(part) : `USB supply ${id}`;
          source(part, id, label, part.kind === "supply" ? (part.value ?? 0) : null, first, second, "usbAmps", "supply-limited");
        }
      } else if (part.kind === "resistor") {
        const hot = heat.get(id) ?? 0;
        reading.heat = Math.min(1, hot);
        if (smoking.has(id)) {
          reading.state = "smoking";
          fault(
            part,
            "resistor-hot",
            "resistorWatts",
            `${named(part)} is smoking.`,
            `It's turning ${wattsWords(reading.watts)} into heat and it's a quarter-watt part. A bigger value would let less through; a beefier resistor would cope.`,
          );
        }
      } else if (part.kind === "pot") {
        const upper = amp(`${id}.a`);
        const lower = amp(`${id}.b`);
        reading.volts = first - voltsOf(at[2]);
        reading.amps = Math.abs(upper) >= Math.abs(lower) ? upper : lower;
        reading.watts = watt(`${id}.a`) + watt(`${id}.b`);
        into.splice(0, 2, upper, lower - upper, -lower);
      } else if (part.kind === "led") {
        const gone = burnt.get(id);
        if (gone !== undefined) {
          reading.state = "burnt";
          reading.light = 0;
          reading.heat = 1;
          const limit = ledLimit(part.colour);
          fault(
            part,
            "led-burnt",
            limit.id as RatingId,
            `${named(part)} has burnt out.`,
            `It was getting ${ampsWords(gone)} and ${ampsWords(limit.value)} is the most it's rated for. It wants a resistor in line to hold the current down. Fit a new one.`,
          );
        } else {
          reading.light = lightOf(reading.amps);
          reading.heat = Math.min(1, heat.get(id) ?? 0);
          reading.state = reading.amps > runnerRules.litAmps ? "lit" : "off";
        }
      } else if (part.kind === "capacitor") {
        if (blend !== null && (part.value ?? 0) >= runnerRules.frozenFarads && reading.volts < -ratings.capReverseVolts.value) {
          fault(
            part,
            "reversed-cap",
            "capReverseVolts",
            `${named(part)} is in backwards.`,
            `It's an electrolytic with ${voltsWords(-reading.volts)} the wrong way across it. Real ones bulge, then pop. This one only gets a mark against it. Turn it round.`,
          );
        }
      } else if (part.kind === "button") {
        const link = amp(`${id}.s`);
        const upper = amp(`${id}.a`);
        const lower = amp(`${id}.b`);
        reading.volts = first - second;
        reading.amps = link;
        reading.watts = watt(`${id}.s`);
        reading.state = pressed.has(id) ? "pressed" : "ok";
        into.splice(0, 2, upper + link, lower - link, -upper, -lower);
      } else if (part.kind === "switch") {
        const link = amp(`${id}.s`);
        const joined = part.set === 1 ? 2 : 0;
        reading.volts = second - voltsOf(at[2 - joined]);
        reading.amps = link;
        reading.watts = watt(`${id}.s`);
        into.splice(0, 2, joined === 0 ? -link : 0, link, joined === 2 ? -link : 0);
      } else if (part.kind === "npn") {
        const base = amp(`${id}.b`);
        reading.volts = voltsOf(at[2]) - first;
        reading.state = Math.abs(reading.amps) > runnerRules.onAmps ? "ok" : "off";
        into.splice(0, 2, -(reading.amps + base), base, reading.amps);
        const most = Math.max(peak(id), Math.abs(reading.amps));
        if (most > ratings.npnMaxAmps.value) {
          fault(
            part,
            "transistor-over",
            "npnMaxAmps",
            `${named(part)} is carrying ${ampsWords(most)}.`,
            `${ratings.npnMaxAmps.words} Past that it cooks. A load this size wants a MOSFET.`,
          );
        } else if (reading.watts > ratings.npnMaxWatts.value) {
          fault(
            part,
            "transistor-over",
            "npnMaxWatts",
            `${named(part)} is turning ${wattsWords(reading.watts)} into heat.`,
            `${ratings.npnMaxWatts.words} Past that it cooks.`,
          );
        }
      } else if (part.kind === "nmos") {
        reading.volts = second - voltsOf(at[2]);
        reading.state = Math.abs(reading.amps) > runnerRules.onAmps ? "ok" : "off";
        into.splice(0, 2, 0, reading.amps, -reading.amps);
        const most = Math.max(peak(id), Math.abs(reading.amps));
        if (most > ratings.nmosMaxAmps.value) {
          fault(part, "transistor-over", "nmosMaxAmps", `${named(part)} is carrying ${ampsWords(most)}.`, ratings.nmosMaxAmps.words);
        }
      } else if (part.kind === "motor") {
        const spin = blend === null ? 0 : Math.abs(blend.speeds[id] ?? 0) / fullSpin;
        reading.light = clamped(spin, 0, 1);
        reading.state = reading.light > runnerRules.spinAbove ? "spinning" : "off";
      } else if (part.kind === "buzzer") {
        reading.state = reading.volts >= buzzer.soundsAbove ? "sounding" : "off";
      } else if (isKit(part.kind)) {
        (frame.kit ??= {})[id] = kit.read(circuit, part, reading, { volts: (leg) => voltsOf(at[leg]), amp, watt, solved: blend !== null, pressed, rated: { lcd: "lcdMinVolts", servo: "servoMinVolts", sonar: "sonarMinVolts", adc: "adcPins", pin: "pinMaxVolts", high: "pinHighVolts" }, faults: frame.faults, into });
      } else if (part.kind === "strip") {
        const count = part.count ?? 1;
        const ground = voltsOf(at[2]);
        const data = amp(`${id}.d`);
        const sent = pixels.get(id);
        const powered = first - ground >= ratings.stripMinVolts.value;
        const rgb: number[] = [];
        let sum = 0;
        for (let index = 0; index < count * 3; index += 1) {
          const value = powered && sent !== undefined ? (sent[index] ?? 0) : 0;
          rgb.push(value);
          sum += value;
        }
        reading.volts = first - ground;
        reading.rgb = rgb;
        reading.light = sum / (count * 3 * 255);
        reading.state = sum > 0 ? "lit" : "off";
        into.splice(0, 2, reading.amps, data, -reading.amps - data);
      } else if (part.kind === "imu") {
        const clock = amp(`${id}.scl`);
        const data = amp(`${id}.sda`);
        const others = ["xda", "xcl", "ad0", "int"].map((name) => amp(`${id}.${name}`));
        const load = reading.amps;
        reading.amps = load + clock + data;
        reading.watts = watt(id) + watt(`${id}.scl`) + watt(`${id}.sda`);
        into.splice(0, 2, load + clock + data, -load - others.reduce((sum, one) => sum + one, 0), -clock, -data, ...others);
      } else if (part.kind === "sht" || part.kind === "lux") {
        const regulator = amp(`${id}.3vo`);
        const clock = amp(`${id}.scl`);
        const data = amp(`${id}.sda`);
        const address = part.kind === "lux" ? amp(`${id}.addr`) : 0;
        const load = reading.amps;
        reading.volts = first - voltsOf(at[2]);
        reading.amps = load + regulator + clock + data;
        reading.watts = watt(id) + watt(`${id}.3vo`) + watt(`${id}.scl`) + watt(`${id}.sda`);
        into.splice(0, 2, load + regulator + clock + data, -regulator, -load - address, -clock, -data, ...(part.kind === "lux" ? [address] : []));
      } else if (isGadget(part.kind)) {
        const read = gadgetReading(part, amp, watt, (leg) => voltsOf(at[leg]));
        reading.volts = read.volts;
        reading.amps = read.amps;
        reading.watts = read.watts;
        into.splice(0, 2, ...read.into);
        const shown = part.kind === "oled" && read.volts >= gadgetRules.wakeVolts ? screens.get(id) : undefined;
        if (part.kind === "oled") reading.state = shown !== undefined && shown.path !== "" ? "lit" : "off";
        if (shown !== undefined && shown.path !== "") {
          reading.screen = shown.path;
          reading.light = shown.level;
        }
      } else if (part.kind === "pir") {
        const out = amp(`${id}.out`);
        const load = reading.amps;
        const high = part.set === 1;
        reading.volts = first - voltsOf(at[2]);
        reading.amps = load + (high ? out : 0);
        reading.watts = watt(id) + watt(`${id}.out`);
        into.splice(0, 2, load + (high ? out : 0), -out, -load + (high ? 0 : out));
      } else if (part.kind === "beam") {
        const sent = reading.amps;
        const load = amp(`${id}.load`);
        const stage = amp(`${id}.stage`);
        const drive = amp(`${id}.drive`);
        const sink = amp(`${id}.out`);
        reading.volts = voltsOf(at[2]) - voltsOf(at[4]);
        reading.amps = load + stage;
        reading.watts = watt(id) + watt(`${id}.lamp`) + watt(`${id}.eye`) + watt(`${id}.load`) + watt(`${id}.stage`) + watt(`${id}.drive`) + watt(`${id}.out`);
        reading.state = sent > runnerRules.onAmps ? "lit" : "off";
        into.splice(0, 2, sent, -sent - (stage - drive), load + stage, sink, -load - drive - sink);
      } else if (part.kind === "pico") {
        const ground = voltsOf(at[2]);
        const rail = voltsOf(at[35]);
        const usb = voltsOf(at[39]);
        let pulled = 0;
        let sourced = 0;
        let sunk = 0;
        let given = 0;
        let power = 0;
        into.length = 0;
        const pinIds = pinIdsOf(id);
        for (let index = 0; index < picoPins.length; index += 1) {
          const pin = picoPins[index] as (typeof picoPins)[number];
          const hole = at[pin.pin - 1];
          const here = voltsOf(hole) - ground;
          const pinId = pinIds[index] as string;
          if (pin.gpio === null) {
            into.push(amp(pinId));
            continue;
          }
          const report = reports.get(pin.gpio);
          const out = report !== undefined && report.mode === "out" && report.use !== "i2c";
          const gives = -amp(pinId);
          into.push(-gives);
          if (report !== undefined && !out && report.pull === "up") pulled += gives;
          const level = pinLevel(here, levels.get(pin.gpio) ?? 0);
          levels.set(pin.gpio, level);
          frame.pins.push({ gpio: pin.gpio, volts: here, amps: gives, mode: out ? "out" : "in", level: out ? (isFast(report) ? clamped(report.duty, 0, 1) : report.level === 1 ? 1 : 0) : level });
          if (blend === null) continue;
          if (out) {
            const most = Math.max(peak(pinId), Math.abs(gives));
            if (gives > 0) sourced += gives;
            else sunk -= gives;
            if (gives > 0) {
              given += gives;
              power += gives * here;
            }
            if (most > ratings.pinMaxAmps.value) {
              fault(
                part,
                "pin-over",
                "pinMaxAmps",
                `${pin.name} is being asked ${gives >= 0 ? "for" : "to swallow"} ${ampsWords(most)}.`,
                `${ratings.pinMaxAmps.words} Put a resistor in line, or let a transistor do the lifting.`,
              );
            }
          }
          const node = hole === undefined ? undefined : nodeAt(hole);
          const groundNode = at[2] === undefined ? undefined : nodeAt(at[2]);
          const base = groundNode === undefined ? 0 : (blend.volts[groundNode] ?? 0);
          const highest = node === undefined ? here : Math.max(here, (blend.top[node] ?? here) - base);
          const lowest = node === undefined ? here : Math.min(here, (blend.bottom[node] ?? here) - base);
          if (highest > ratings.pinMaxVolts.value) {
            fault(
              part,
              "pin-over",
              "pinMaxVolts",
              `${pin.name} has ${voltsWords(highest)} on it.`,
              `Pico pins run at 3.3 V and ${voltsWords(ratings.pinMaxVolts.value)} is the chip's absolute maximum. Anything higher pushes current into the chip where it was never meant to go, which can kill the pin or the whole Pico. Bring it down with two resistors as a divider first.`,
            );
          } else if (lowest < -ratings.pinBelowGroundVolts.value) {
            fault(
              part,
              "pin-over",
              "pinBelowGroundVolts",
              `${pin.name} is at ${voltsWords(lowest)}, below ground.`,
              `${ratings.pinBelowGroundVolts.words} Check which way round the supply is.`,
            );
          }
        }
        if (onBoard !== undefined && onBoard.mode === "out" && !frame.pins.some((one) => one.gpio === picoLedGpio)) {
          const level = blend === null ? 0 : isFast(onBoard) ? clamped(onBoard.duty, 0, 1) : onBoard.level === 1 ? 1 : 0;
          frame.pins.push({ gpio: picoLedGpio, volts: level * picoElectrics.pinVolts, amps: 0, mode: "out", level });
        }
        const fromRail = -amp(`${id}.3v3`);
        const fromUsb = -amp(`${id}.vbus`);
        into[35] = (into[35] ?? 0) + pulled;
        reading.volts = rail - ground;
        reading.amps = Math.max(0, fromRail) + Math.max(0, fromUsb) + given;
        reading.watts = Math.max(0, fromRail) * (rail - ground) + Math.max(0, fromUsb) * (usb - ground) + power;
        if (blend !== null) {
          if (sourced > ratings.pinsTotalAmps.value || sunk > ratings.pinsTotalAmps.value) {
            const out = sourced > ratings.pinsTotalAmps.value;
            fault(
              part,
              "pin-over",
              "pinsTotalAmps",
              `The Pico's pins are ${out ? "giving" : "taking"} ${ampsWords(out ? sourced : sunk)} between them.`,
              `${ratings.pinsTotalAmps.words} Share the load out through transistors.`,
            );
          }
          source(part, `${id}.3v3`, "The Pico's 3V3 pin", ratings.pico3v3Amps.value, rail, ground, "pico3v3Amps", "pin-over");
          source(part, `${id}.vbus`, "The Pico's USB power", ratings.usbAmps.value, usb, ground, "usbAmps", "supply-limited");
        }
      }
      if (blend === null) {
        reading.volts = 0;
        reading.amps = 0;
        reading.watts = 0;
        if (reading.state !== "burnt" && reading.state !== "pressed") reading.state = "off";
        if (reading.light !== undefined) reading.light = 0;
      }
      frame.parts.push(reading);
      for (let index = 0; index < legs.length; index += 1) frame.legs.push({ part: id, leg: legs[index] as string, amps: blend === null ? 0 : (into[index] ?? 0) });
    }
    for (const wire of circuit.wires) frame.wires.push({ id: wire.id, amps: amp(wire.id) });
    for (const strip in net.nodeOf) frame.strips[strip] = blend === null ? 0 : (blend.volts[net.nodeOf[strip] as number] ?? 0);
    return frame;
  }

  function changed(shape: boolean): void {
    if (shape) {
      shapeStale = true;
      forget();
    }
    netStale = true;
    current = null;
  }

  function keyOfPins(): string {
    planPins();
    let key = split.join(",");
    const drives = drivesFor(0);
    for (const gpio in drives) {
      const drive = drives[gpio] as PinDrive;
      key += drive.mode === "out" ? `|${gpio}o${drive.level}` : `|${gpio}i${drive.pull}`;
    }
    return key;
  }

  function look(): RunFrame {
    if (current === null) {
      solve(runnerRules.startSeconds);
      current = build();
    }
    return current;
  }

  driveKey = keyOfPins();

  return {
    frame: look,
    tick(seconds: number): RunFrame {
      const step = clamped(seconds, 0, runnerRules.mostSeconds);
      if (!(step > 0)) return look();
      solve(step);
      time += step;
      warm(step);
      kit.step(step, circuit);
      current = build();
      burn();
      return current;
    },
    setCircuit(next: Circuit): void {
      const kinds = new Map(next.parts.map((part) => [part.id, part.kind] as const));
      const before = new Map(circuit.parts.map((part) => [part.id, part.kind] as const));
      for (const store of [heat, burnt, pixels] as Map<string, unknown>[]) for (const id of [...store.keys()]) if (kinds.get(id) !== before.get(id)) store.delete(id);
      for (const id of [...screens.keys()]) if (kinds.get(id) !== before.get(id)) screens.delete(id);
      for (const id of [...smoking, ...pressed]) {
        if (kinds.get(id) === before.get(id)) continue;
        smoking.delete(id);
        pressed.delete(id);
      }
      circuit = next;
      changed(true);
    },
    press(id: string, down: boolean): void {
      if (pressed.has(id) === down || !(circuit.parts.some((part) => part.id === id && part.kind === "button") || kitPress(circuit, id))) return;
      if (down) pressed.add(id);
      else pressed.delete(id);
      changed(true);
    },
    setPins(pins: readonly PinReport[]): void {
      const told = (): string => [...reports.values(), ...(onBoard === undefined ? [] : [onBoard])].map((report) => `${report.gpio} ${report.mode} ${report.duty} ${report.level}`).join("|");
      const before = told();
      reports.clear();
      onBoard = undefined;
      for (const report of pins) {
        if (report === null || typeof report !== "object") continue;
        if (report.gpio === picoLedGpio) onBoard = report;
        else if (picoPins.some((pin) => pin.gpio === report.gpio)) reports.set(report.gpio, report);
      }
      const key = keyOfPins();
      const after = told();
      if (key !== driveKey) changed(true);
      else if (after !== before) changed(false);
      driveKey = key;
    },
    setStrip(id: string, rgb: Uint8Array | null): void {
      const part = circuit.parts.find((one) => one.id === id && one.kind === "strip");
      if (part === undefined) return;
      const held = pixels.get(id);
      if (rgb === null) {
        if (held === undefined) return;
        pixels.delete(id);
      } else {
        const next = rgb.slice(0, (part.count ?? 1) * 3);
        if (held !== undefined && held.length === next.length && held.every((value, index) => value === next[index])) return;
        pixels.set(id, next);
      }
      changed(true);
    },
    setScreen(id: string, path: string | null, level = 1): void {
      const part = circuit.parts.find((one) => one.id === id && one.kind === "oled");
      if (part === undefined) return;
      const held = screens.get(id);
      if (path === null) {
        if (held === undefined) return;
        screens.delete(id);
      } else {
        if (held !== undefined && held.path === path && held.level === level) return;
        screens.set(id, { path, level: clamped(level, 0, 1) });
      }
      changed(false);
    },
    setKit(report: KitReport): void {
      kit.hear(report);
      current = null;
    },
    mend(id?: string): void {
      for (const store of [heat, burnt] as Map<string, unknown>[]) {
        if (id === undefined) store.clear();
        else store.delete(id);
      }
      if (id === undefined) smoking.clear();
      else smoking.delete(id);
      changed(true);
    },
    reset(): void {
      heat.clear();
      burnt.clear();
      smoking.clear();
      levels.clear();
      kit.forget();
      comboSims.length = 0;
      sim = null;
      turn = 0;
      time = 0;
      pieces = 1;
      calm = 0;
      averaged = false;
      stored = new Map();
      forget();
      changed(true);
    },
    probe(strip: string): number {
      return look().strips[strip] ?? 0;
    },
  };
}

function figures(value: number, most: number): number {
  if (!Number.isFinite(value)) return 0;
  const rounded = Number(value.toPrecision(liveLimits.figures));
  return Math.min(most, Math.max(-most, rounded));
}

export function toLiveFrame(circuitId: string, rev: number, running: boolean, speed: number | null, frame: RunFrame): LiveFrame {
  const parts: LiveFrame["parts"] = [];
  const seenParts = new Set<string>();
  for (const part of frame.parts) {
    if (parts.length >= liveLimits.parts || seenParts.has(part.id)) continue;
    seenParts.add(part.id);
    const one: LiveFrame["parts"][number] = { id: part.id, volts: figures(part.volts, liveLimits.volts), amps: figures(part.amps, liveLimits.amps), watts: figures(part.watts, liveLimits.watts), state: part.state };
    if (part.light !== undefined) one.light = clamped(figures(part.light, 1), 0, 1);
    if (part.rgb !== undefined) one.rgb = part.rgb.slice(0, liveLimits.rgb).map((value) => Math.round(clamped(value, 0, 255)));
    parts.push(one);
  }
  const wires: LiveFrame["wires"] = [];
  const seenWires = new Set<string>();
  for (const wire of frame.wires) {
    if (wires.length >= liveLimits.wires || seenWires.has(wire.id)) continue;
    seenWires.add(wire.id);
    wires.push({ id: wire.id, amps: figures(wire.amps, liveLimits.amps) });
  }
  const faults: LiveFrame["faults"] = [];
  const seenFaults = new Set<string>();
  for (const fault of frame.faults) {
    const key = `${fault.part} ${fault.kind}`;
    if (faults.length >= liveLimits.faults || seenFaults.has(key)) continue;
    seenFaults.add(key);
    faults.push({ part: fault.part, kind: fault.kind });
  }
  const pins: LiveFrame["pins"] = [];
  const seenPins = new Set<number>();
  for (const pin of frame.pins) {
    if (pins.length >= liveLimits.pins || seenPins.has(pin.gpio) || !Number.isInteger(pin.gpio) || pin.gpio < 0 || pin.gpio > liveLimits.topGpio) continue;
    seenPins.add(pin.gpio);
    pins.push({ gpio: pin.gpio, mode: pin.mode, level: clamped(figures(pin.level, 1), 0, 1) });
  }
  const live: LiveFrame = {
    id: circuitId,
    rev: Number.isSafeInteger(rev) && rev >= 1 ? rev : 1,
    running,
    speed: speed === null ? null : clamped(figures(speed, 1), 0, 1),
    parts,
    wires,
    faults,
    pins,
  };
  if (JSON.stringify(live).length > liveLimits.bytes) for (const part of live.parts) delete part.rgb;
  return live;
}

function readingOf(frame: RunFrame, id: string): PartReading | undefined {
  return frame.parts.find((part) => part.id === id);
}

function numbersLine(reading: PartReading): string {
  return `${voltsWords(reading.volts)} across it, ${ampsWords(reading.amps)} through it, ${wattsWords(reading.watts)}.`;
}

function columnAt(hole: string | undefined): number {
  return Number(/\d+$/.exec(hole ?? "")?.[0] ?? 0);
}

export function ledNeedsVolts(colour: Part["colour"]): number {
  const model = models.led[colour ?? "red"];
  const amps = runnerRules.litAmps;
  return model.n * solverConstants.thermalVolts * Math.log(amps / model.is + 1) + amps * model.rs;
}

export function plainReading(circuit: Circuit, frame: RunFrame, partId: string): { title: string; lines: string[] } {
  const part = circuit.parts.find((one) => one.id === partId);
  const reading = readingOf(frame, partId);
  if (part === undefined || reading === undefined) return { title: "Nothing there", lines: ["There's no part by that name on the board."] };
  const title = named(part);
  if (!frame.solved) return { title, lines: [frame.words ?? "The circuit isn't giving any readings just now."] };
  const noun = nouns[part.kind];
  const amps = Math.abs(reading.amps);
  const volts = reading.volts;
  const lines: string[] = [];
  let numbers = numbersLine(reading);
  if (part.kind === "led") {
    const limit = ledLimit(part.colour);
    if (reading.state === "burnt") lines.push("This LED has burnt out. Fit a new one.");
    else if (reading.amps > limit.value) lines.push(`This LED is getting ${ampsWords(amps)}, which is too much. It won't last.`);
    else if (reading.amps > ratings.ledWarnAmps.value) lines.push(`This LED is getting ${ampsWords(amps)}, which is fine, though ${ampsWords(ratings.ledWarnAmps.value)} is plenty and ${ampsWords(limit.value)} is its limit.`);
    else if (reading.amps > runnerRules.litAmps) lines.push(`This LED is getting ${ampsWords(amps)}, which is fine.`);
    else if (reading.amps > runnerRules.darkAmps) lines.push(`This LED is getting ${ampsWords(amps)}, which is too little to see.`);
    else if (volts < -runnerRules.reversedVolts) lines.push("This LED is the wrong way round, so nothing gets through it.");
    else lines.push("This LED is getting nothing.");
  } else if (part.kind === "resistor") {
    if (reading.state === "smoking") lines.push(`This resistor is smoking: ${wattsWords(reading.watts)} in a quarter-watt part.`);
    else if (reading.watts > ratings.resistorWatts.value) lines.push(`This resistor is turning ${wattsWords(reading.watts)} into heat, more than its quarter watt. It's warming up.`);
    else if (amps > runnerRules.nothingAmps) lines.push(`This ${ohmsWords(part.value ?? 0)} resistor is carrying ${ampsWords(amps)} and dropping ${voltsWords(Math.abs(volts))}.`);
    else lines.push("Nothing is flowing through this resistor.");
  } else if (part.kind === "battery" || part.kind === "supply") {
    if (reading.amps > runnerRules.nothingAmps) lines.push(`This ${noun} is giving ${ampsWords(reading.amps)} at ${voltsWords(volts)}.`);
    else if (reading.amps < -runnerRules.nothingAmps) lines.push(`This ${noun} is having ${ampsWords(amps)} pushed back into it.`);
    else lines.push(`This ${noun} isn't giving anything: nothing joins its plus to its minus.`);
    if (reading.amps > ratings.breadboardAmps.value) lines.push(`That's a lot to send through a breadboard. ${ratings.breadboardAmps.words}`);
    numbers = `${voltsWords(volts)} at its terminals, ${ampsWords(reading.amps)} out, ${wattsWords(reading.watts)}.`;
  } else if (part.kind === "pot" || part.kind === "ldr") {
    const ohms = part.kind === "ldr" ? ldrOhms(part.set ?? 0) : (part.value ?? 0);
    const told = part.kind === "ldr" ? `This light sensor is at ${ohmsWords(ohms)} in this light` : `This ${ohmsWords(ohms)} pot is turned ${percentWords(part.set ?? 0)} of the way`;
    lines.push(amps > runnerRules.nothingAmps ? `${told} and carrying ${ampsWords(amps)}.` : `${told}. Nothing is flowing through it.`);
  } else if (part.kind === "capacitor") {
    if (amps > 1e-6) lines.push(`This capacitor is holding ${voltsWords(volts)} and ${reading.amps * volts >= 0 ? "filling" : "emptying"} at ${ampsWords(amps)}.`);
    else lines.push(`This capacitor is holding ${voltsWords(volts)} and sitting still.`);
  } else if (part.kind === "button") {
    if (reading.state === "pressed") lines.push(amps > runnerRules.nothingAmps ? `This button is pressed and passing ${ampsWords(amps)}.` : "This button is pressed, but nothing is flowing through it.");
    else lines.push(`This button isn't pressed, so it's a gap. There's ${voltsWords(Math.abs(volts))} waiting across it.`);
  } else if (part.kind === "switch") {
    lines.push(amps > runnerRules.nothingAmps ? `This switch is passing ${ampsWords(amps)} to its ${columnAt(part.at[part.set === 1 ? 2 : 0]) > columnAt(part.at[1]) ? "right" : "left"} leg.` : "Nothing is flowing through this switch.");
  } else if (part.kind === "diode") {
    if (reading.amps > ratings.diodeMaxAmps.value) lines.push(`This diode is carrying ${ampsWords(amps)}. ${ratings.diodeMaxAmps.words}`);
    else if (reading.amps > runnerRules.darkAmps) lines.push(`This diode is passing ${ampsWords(amps)} and keeping ${voltsWords(volts)} for itself.`);
    else if (volts < -runnerRules.reversedVolts) lines.push(`This diode is blocking: ${voltsWords(-volts)} is pushing the wrong way and nothing gets through.`);
    else lines.push("Nothing is flowing through this diode.");
  } else if (part.kind === "npn" || part.kind === "nmos") {
    if (reading.state === "off") lines.push(`This ${noun} is off. Nothing is flowing through it.`);
    else lines.push(`This ${noun} is on and carrying ${ampsWords(amps)}, dropping ${voltsWords(Math.abs(volts))} itself.`);
  } else if (part.kind === "motor") {
    if (reading.state === "spinning") lines.push(`This motor is spinning at about ${percentWords(reading.light ?? 0)} of full speed on ${ampsWords(amps)}.`);
    else if (amps > 0.01) lines.push(`This motor is pulling ${ampsWords(amps)} and hasn't got going yet. ${ratings.motorStallAmps.words}`);
    else lines.push("This motor isn't turning. Nothing much is reaching it.");
  } else if (part.kind === "buzzer") {
    if (volts > ratings.buzzerMaxVolts.value) lines.push(`This buzzer has ${voltsWords(volts)} across it. ${ratings.buzzerMaxVolts.words}`);
    else if (reading.state === "sounding") lines.push(`This buzzer is sounding on ${ampsWords(amps)}. ${ratings.buzzerMaxAmps.words}`);
    else if (volts < -runnerRules.reversedVolts) lines.push("This buzzer is the wrong way round, so it stays quiet.");
    else lines.push(`This buzzer is quiet. It has ${voltsWords(volts)} and wants ${voltsWords(buzzer.soundsAbove)} or more.`);
  } else if (isKit(part.kind)) {
    lines.push(...kitPlain(circuit, frame, part, reading));
    numbers = "";
  } else if (part.kind === "strip") {
    if (volts < ratings.stripMinVolts.value) lines.push(`This strip has ${voltsWords(volts)} on its power wire, which isn't enough. ${ratings.stripMinVolts.words}`);
    else if (reading.state === "lit") lines.push(`This strip is lit and drawing ${ampsWords(amps)}. ${ratings.stripAmpsEach.words}`);
    else lines.push(`This strip has power but no colours yet. It's idling on ${ampsWords(amps)}.`);
    if (amps > ratings.breadboardAmps.value) lines.push(`That's a lot to send through a breadboard. ${ratings.breadboardAmps.words} Feed the strip straight from the supply.`);
  } else if (part.kind === "sht") {
    lines.push(volts > 2 ? `This sensor has ${voltsWords(volts)} and would answer ${trimmed(part.value ?? 0)} °C and ${humidityOf(part.set ?? 0)} % humidity.` : `This sensor has ${voltsWords(volts)}, which isn't enough to wake it.`);
  } else if (part.kind === "lux") {
    lines.push(volts > 2 ? `This light sensor has ${voltsWords(volts)} and would answer ${luxOf(part.set ?? 0)} lux.` : `This light sensor has ${voltsWords(volts)}, which isn't enough to wake it.`);
  } else if (part.kind === "pir") {
    if (volts <= 2) lines.push(`This PIR sensor has ${voltsWords(volts)}, which isn't enough to wake it.`);
    else lines.push(part.set === 1 ? "This PIR sensor sees movement, so its OUT pin is high." : "This PIR sensor sees nothing moving, so its OUT pin is low.");
  } else if (part.kind === "reed") {
    if (part.set === 1) lines.push(amps > runnerRules.nothingAmps ? `This door contact is shut: the magnet joins its two leads and ${ampsWords(amps)} is passing.` : "This door contact is shut: the magnet joins its two leads, but nothing is flowing through it.");
    else lines.push(`This door contact is open: the magnet is away, so it's a gap. There's ${voltsWords(Math.abs(volts))} waiting across it.`);
  } else if (part.kind === "beam") {
    const lit = reading.state === "lit";
    if (volts <= 2) lines.push(`This break beam's receiver has ${voltsWords(volts)}, which isn't enough to wake it, so its white lead is let go and says nothing true.`);
    else if (!lit) lines.push("This break beam's sender is dark, so the receiver sees nothing and pulls its white lead low.");
    else lines.push(part.set === 1 ? "This break beam is clear: the receiver sees the sender's light and lets its white lead go, so a pull-up reads it high." : "This break beam is broken: something is in the way, so the receiver pulls its white lead low.");
  } else if (isGadget(part.kind)) {
    lines.push(...gadgetLines(circuit, part, volts, reading.state === "lit"));
  } else if (part.kind === "imu") {
    lines.push(...tiltNotes(circuit).filter((note) => note.part === partId).map((note) => note.words));
    lines.push(volts > 2 ? `This motion sensor has ${voltsWords(volts)} and is drawing ${ampsWords(amps)}.` : `This motion sensor has ${voltsWords(volts)}, which isn't enough to wake it.`);
  } else {
    lines.push(`The Pico's 3V3 pin is at ${voltsWords(volts)} and the board is giving ${ampsWords(amps)} in all.`);
    for (const pin of frame.pins) {
      if (pin.mode === "out" && Math.abs(pin.amps) > 1e-6) lines.push(`GP${pin.gpio} is at ${voltsWords(pin.volts)}, ${pin.amps >= 0 ? "giving" : "taking"} ${ampsWords(Math.abs(pin.amps))}.`);
    }
    numbers = "";
  }
  if (numbers !== "") lines.push(numbers);
  for (const fault of frame.faults) if (fault.part === partId) lines.push(`${fault.words} ${fault.why}`);
  return { title, lines };
}

function stripWords(strip: string): string {
  const rails: Record<string, string> = { tp: "the bottom + rail", tn: "the bottom − rail", bp: "the top + rail", bn: "the top − rail" };
  const rail = rails[strip];
  if (rail !== undefined) return rail;
  const match = /^(\d+)([tb])$/.exec(strip);
  return match === null ? "this strip" : `column ${match[1]} (${match[2] === "t" ? "a–e" : "f–j"})`;
}

export function plainStrip(frame: RunFrame, strip: string): string {
  const place = stripWords(strip);
  const named = place.charAt(0).toUpperCase() + place.slice(1);
  if (!frame.solved) return `No reading for ${place}: ${frame.words ?? "the circuit isn't solved."}`;
  const volts = frame.strips[strip];
  if (volts === undefined) return `Nothing is plugged into ${place}.`;
  return `${named} is at ${voltsWords(volts)}.`;
}

type Edge = { from: string; to: string; part: string; block: string | null; ohms: number; label: string; gate: string | null; datum: string | null };
type End = { strip: string; label: string; gpio: number | null; input: boolean };
type Reach = { cost: number; via: Edge | null };

function tracesOf(circuit: Circuit, frame: RunFrame, skip: string): { edges: Map<string, Edge[]>; ends: Map<string, End> } {
  const edges = new Map<string, Edge[]>();
  const ends = new Map<string, End>();
  const stripVolts = (hole: string | undefined): number => (hole === undefined ? 0 : (frame.strips[stripOf(hole)] ?? 0));
  const join = (part: Part, from: string | undefined, to: string | undefined, block: string | null, ohms = 0, label = "", gate: string | null = null): void => {
    if (from === undefined || to === undefined || part.id === skip) return;
    const a = stripOf(from);
    const b = stripOf(to);
    if (a === b) return;
    for (const [near, far] of [[a, b], [b, a]] as const) {
      const list = edges.get(near) ?? [];
      list.push({ from: near, to: far, part: part.id, block, ohms, label, gate, datum: gate === null ? null : b });
      edges.set(near, list);
    }
  };
  const end = (hole: string | undefined, label: string, gpio: number | null = null): void => {
    if (hole === undefined || ends.has(stripOf(hole))) return;
    const input = gpio !== null && frame.pins.find((pin) => pin.gpio === gpio)?.mode !== "out";
    ends.set(stripOf(hole), { strip: stripOf(hole), label, gpio, input });
  };
  for (const part of circuit.parts) {
    const at = part.at;
    const reading = readingOf(frame, part.id);
    const name = named(part);
    if (part.kind === "battery" || part.kind === "supply") {
      end(at[0], `the ${nouns[part.kind]}'s plus`);
      end(at[1], `the ${nouns[part.kind]}'s minus`);
    } else if (part.kind === "pico") {
      for (const pin of picoPins) {
        const hole = at[pin.pin - 1];
        if (pin.gpio !== null) end(hole, pin.name, pin.gpio);
        else if (pin.role === "gnd") end(hole, "the Pico's ground");
        else if (pin.name === "3V3(OUT)" || pin.name === "VBUS") end(hole, `the Pico's ${pin.name === "VBUS" ? "VBUS" : "3V3"} pin`);
      }
    } else if (part.kind === "resistor") {
      join(part, at[0], at[1], null, part.value ?? 0, `${name} is ${ohmsWords(part.value ?? 0)}`);
    } else if (part.kind === "pot") {
      const ohms = part.value ?? 0;
      const set = part.set ?? 0;
      join(part, at[0], at[1], null, Math.max(1, ohms * set), `${name} is turned to ${ohmsWords(Math.max(1, ohms * set))}`);
      join(part, at[1], at[2], null, Math.max(1, ohms * (1 - set)), `${name} is turned to ${ohmsWords(Math.max(1, ohms * (1 - set)))}`);
    } else if (part.kind === "ldr") {
      join(part, at[0], at[1], null, ldrOhms(part.set ?? 0), `${name} is at ${ohmsWords(ldrOhms(part.set ?? 0))} in this light`);
    } else if (part.kind === "led" || part.kind === "diode") {
      const reversed = (reading?.volts ?? 0) < -runnerRules.reversedVolts;
      join(part, at[0], at[1], reading?.state === "burnt" ? `${name}, in the same line, has burnt out.` : reversed ? `${name}, in the same line, is facing the wrong way and blocks the current.` : null);
    } else if (part.kind === "capacitor") {
      join(part, at[0], at[1], `${name} is in the way: once a capacitor has filled, nothing more flows through it.`);
    } else if (part.kind === "button") {
      join(part, at[0], at[2], null);
      join(part, at[1], at[3], null);
      join(part, at[0], at[1], reading?.state === "pressed" ? null : `${name} isn't pressed.`);
    } else if (part.kind === "reed") {
      join(part, at[0], at[1], part.set === 1 ? null : `${name} is open.`);
    } else if (part.kind === "switch") {
      const joined = part.set === 1 ? 2 : 0;
      join(part, at[1], at[joined], null);
      join(part, at[1], at[2 - joined], `${name} is sending the current the other way.`);
    } else if (part.kind === "npn") {
      const on = Math.abs(reading?.amps ?? 0) > runnerRules.onAmps;
      const base = stripVolts(at[1]) - stripVolts(at[0]);
      join(part, at[2], at[0], on ? null : `${name} is off: its base is at ${voltsWords(base)} and it takes about 0.6 V to switch it on.`, 0, "", stripOf(at[1] as string));
    } else if (part.kind === "nmos") {
      const on = Math.abs(reading?.amps ?? 0) > runnerRules.onAmps;
      const gate = stripVolts(at[0]) - stripVolts(at[2]);
      join(part, at[1], at[2], on ? null : `${name} is off: its gate is at ${voltsWords(gate)} and it takes about ${voltsWords(models.nmos.vto)} to start switching it on.`, 0, "", stripOf(at[0] as string));
    } else if (part.kind === "motor" || part.kind === "buzzer") {
      join(part, at[0], at[1], null);
    } else if (part.kind === "strip") {
      join(part, at[0], at[2], null);
    }
  }
  for (const wire of circuit.wires) {
    const a = stripOf(wire.from);
    const b = stripOf(wire.to);
    if (a === b) continue;
    for (const [near, far] of [[a, b], [b, a]] as const) {
      const list = edges.get(near) ?? [];
      list.push({ from: near, to: far, part: wire.id, block: null, ohms: 0, label: "", gate: null, datum: null });
      edges.set(near, list);
    }
  }
  return { edges, ends };
}

function reachFrom(start: string, edges: Map<string, Edge[]>, ends: Map<string, End>): Map<string, Reach> {
  const reach = new Map<string, Reach>([[start, { cost: 0, via: null }]]);
  const queue: string[] = [start];
  while (queue.length > 0) {
    const here = queue.shift() as string;
    if (ends.has(here)) continue;
    const cost = (reach.get(here) as Reach).cost;
    for (const edge of edges.get(here) ?? []) {
      const next = cost + (edge.block === null ? 0 : 1);
      const seen = reach.get(edge.to);
      if (seen !== undefined && seen.cost <= next) continue;
      reach.set(edge.to, { cost: next, via: edge });
      if (edge.block === null) queue.unshift(edge.to);
      else queue.push(edge.to);
    }
  }
  return reach;
}

function pathTo(strip: string, reach: Map<string, Reach>): Edge[] {
  const path: Edge[] = [];
  let here = strip;
  for (let guard = 0; guard < 400; guard += 1) {
    const via = reach.get(here)?.via;
    if (via === null || via === undefined) break;
    path.push(via);
    here = via.from;
  }
  return path;
}

const loads: readonly Kind[] = ["led", "motor", "buzzer", "strip"];

function working(reading: PartReading): boolean {
  return reading.state === "lit" || reading.state === "spinning" || reading.state === "sounding";
}

function whyOne(circuit: Circuit, frame: RunFrame, part: Part, reading: PartReading): string[] {
  const name = named(part);
  const inside = mid(part);
  const amps = Math.abs(reading.amps);
  if (reading.state === "burnt") return [`${name} has burnt out. Fit a new one, with a resistor in line this time.`];
  if (part.kind === "led" && reading.state === "lit") {
    return [reading.light !== undefined && reading.light < 0.25 ? `${name} is lit, but only just: it's getting ${ampsWords(amps)}. A smaller resistor would brighten it.` : `${name} is lit: it's getting ${ampsWords(amps)}.`];
  }
  if (part.kind === "motor" && reading.state === "spinning") return [`${name} is spinning, on ${ampsWords(amps)}.`];
  if (part.kind === "buzzer" && reading.state === "sounding") return [`${name} is sounding, on ${ampsWords(amps)}.`];
  if (part.kind === "strip" && reading.state === "lit") return [`${name} is lit and drawing ${ampsWords(amps)}.`];
  if (!loads.includes(part.kind)) {
    return [amps > runnerRules.darkAmps ? `${name} has ${ampsWords(amps)} flowing through it.` : `Nothing is flowing through ${inside}.`];
  }
  if ((part.kind === "led" || part.kind === "buzzer") && reading.volts < -runnerRules.reversedVolts) {
    return [`${name} is the wrong way round: there's ${voltsWords(-reading.volts)} pushing against it and it only lets current through one way. Turn it round.`];
  }
  const shorted = frame.faults.find((fault) => fault.kind === "short");
  if (shorted !== undefined) return [`${shorted.words} Nothing else gets any power until that's put right.`];
  const plusHole = part.at[0] as string;
  const minusHole = (part.kind === "strip" ? part.at[2] : part.at[1]) as string;
  const { edges, ends } = tracesOf(circuit, frame, part.id);
  if (ends.size === 0) return [`There's nothing on the board to power ${inside}: no battery, no USB supply, no Pico.`];
  const above = reachFrom(stripOf(plusHole), edges, ends);
  const below = reachFrom(stripOf(minusHole), edges, ends);
  const voltsOf = (strip: string): number => frame.strips[strip] ?? 0;
  const tops = [...ends.values()].filter((end) => above.has(end.strip));
  const bottoms = [...ends.values()].filter((end) => below.has(end.strip));
  let best: { top: End; bottom: End; cost: number; push: number } | null = null;
  for (const top of tops) {
    for (const bottom of bottoms) {
      const push = voltsOf(top.strip) - voltsOf(bottom.strip);
      if (push < 0.5) continue;
      const cost = (above.get(top.strip) as Reach).cost + (below.get(bottom.strip) as Reach).cost;
      if (best === null || cost < best.cost || (cost === best.cost && push > best.push)) best = { top, bottom, cost, push };
    }
  }
  const blockers = (top: End, bottom: End): string[] => {
    const said: string[] = [];
    const say = (words: string): void => {
      if (!said.includes(words)) said.push(words);
    };
    for (const edge of [...pathTo(top.strip, above).reverse(), ...pathTo(bottom.strip, below).reverse()]) {
      if (edge.block === null) continue;
      if (edge.gate !== null && edge.datum !== null) {
        const control = reachFrom(edge.gate, edges, ends);
        const floor = voltsOf(edge.datum);
        let feed: End | null = null;
        let low: End | null = null;
        for (const end of ends.values()) {
          const reach = control.get(end.strip);
          if (reach === undefined) continue;
          if (voltsOf(end.strip) - floor >= 0.5) {
            if (feed === null || reach.cost < (control.get(feed.strip) as Reach).cost) feed = end;
          } else if (end.gpio !== null && reach.cost === 0) {
            low = end;
          }
        }
        if (feed !== null) for (const step of pathTo(feed.strip, control).reverse()) if (step.block !== null) say(step.block);
        if ((feed === null || (control.get(feed.strip) as Reach).cost > 0) && low !== null) say(low.input ? `${low.label} isn't driving anything. The code has to make that pin an output and set it high.` : `${low.label} is low (${voltsWords(voltsOf(low.strip))}). The code has to set that pin high.`);
      }
      say(edge.block);
    }
    return said;
  };
  if (best === null) {
    if (tops.length === 0 && bottoms.length === 0) return [`${name} isn't connected to anything that gives power. Neither leg leads to a battery, a supply or the Pico.`];
    if (tops.length === 0) return [`There's no path from the plus side of ${inside} (hole ${plusHole}) to anything that gives power.`];
    if (bottoms.length === 0) return [`There's no path from the minus side of ${inside} (hole ${minusHole}) back to the battery, so the current has nowhere to go.`];
    const lowPin = tops.find((end) => end.gpio !== null && voltsOf(end.strip) <= ratings.pinLowVolts.value);
    const lowBottom = bottoms.reduce((low, end) => (voltsOf(end.strip) < voltsOf(low.strip) ? end : low), bottoms[0] as End);
    if (lowPin !== undefined) {
      return [...blockers(lowPin, lowBottom), lowPin.input ? `${lowPin.label} isn't driving anything, so nothing is pushing current through ${inside}. The code has to make that pin an output and set it high.` : `${lowPin.label} is low (${voltsWords(voltsOf(lowPin.strip))}), so nothing is pushing current through ${inside}. The code has to set that pin high.`];
    }
    const highPin = bottoms.find((end) => end.gpio !== null && voltsOf(end.strip) >= ratings.pinHighVolts.value);
    if (highPin !== undefined) return [`${highPin.label} is high (${voltsWords(voltsOf(highPin.strip))}), and wired this way ${inside} only comes on when that pin goes low.`];
    const top = tops[0] as End;
    return [`Both legs of ${inside} lead to much the same voltage (${top.label}, ${voltsWords(voltsOf(top.strip))}), so there's nothing pushing current through it.`];
  }
  if (best.cost > 0) return blockers(best.top, best.bottom);
  const reasons: string[] = [];
  const route = [...pathTo(best.top.strip, above), ...pathTo(best.bottom.strip, below)];
  const biggest = route.reduce<Edge | null>((big, edge) => (edge.ohms > (big?.ohms ?? 0) ? edge : big), null);
  const across = Math.abs(reading.volts);
  if (part.kind === "led") {
    const need = ledNeedsVolts(part.colour);
    if (best.push < need) reasons.push(`Only ${voltsWords(best.push)} is on offer and a ${part.colour ?? "red"} LED needs about ${voltsWords(need)} before it lights.`);
    else if (biggest !== null && biggest.ohms >= 1000) reasons.push(`${biggest.label}, so only ${ampsWords(amps)} flows. ${inside} needs about ${ampsWords(runnerRules.litAmps)} before you'd see it. Use a much smaller resistor.`);
    else reasons.push(`Only ${ampsWords(amps)} is reaching ${inside}, and it needs about ${ampsWords(runnerRules.litAmps)} before you'd see it.`);
  } else if (part.kind === "motor") {
    if (best.top.gpio !== null) reasons.push(`${name} is hanging off ${best.top.label}. ${ratings.pinMaxAmps.words} ${ratings.motorStallAmps.words} Let the pin switch a transistor and the transistor run the motor.`);
    else if (biggest !== null && biggest.ohms >= 10) reasons.push(`${biggest.label}, which leaves ${inside} only ${voltsWords(across)} and ${ampsWords(amps)}. Motors want the supply almost to themselves.`);
    else reasons.push(`${name} has only ${voltsWords(across)} across it and ${ampsWords(amps)} through it, which isn't enough to turn it.`);
  } else if (part.kind === "buzzer") {
    if (biggest !== null && biggest.ohms >= 10) reasons.push(`${biggest.label}, which leaves ${inside} only ${voltsWords(across)}. It wants ${voltsWords(buzzer.soundsAbove)} or more.`);
    else reasons.push(`${name} has ${voltsWords(across)} across it and wants ${voltsWords(buzzer.soundsAbove)} or more.`);
  } else if (across < ratings.stripMinVolts.value) {
    reasons.push(`${name} has ${voltsWords(across)} on its power wire. ${ratings.stripMinVolts.words}`);
  } else {
    reasons.push(`${name} has power but hasn't been sent any colours. The code has to write to it.`);
  }
  return reasons;
}

export function whyNot(circuit: Circuit, frame: RunFrame, partId?: string): string[] {
  if (!frame.solved) return [frame.words ?? "The circuit can't be worked out as it stands."];
  if (partId !== undefined) {
    const part = circuit.parts.find((one) => one.id === partId);
    const reading = readingOf(frame, partId);
    if (part === undefined || reading === undefined) return ["There's no part by that name on the board."];
    return whyOne(circuit, frame, part, reading);
  }
  const reasons: string[] = [];
  let seen = 0;
  for (const part of circuit.parts) {
    const reading = readingOf(frame, part.id);
    if (reading === undefined || !loads.includes(part.kind)) continue;
    seen += 1;
    if (working(reading)) continue;
    for (const reason of whyOne(circuit, frame, part, reading)) if (!reasons.includes(reason)) reasons.push(reason);
  }
  if (seen === 0) return ["There's nothing on the board that lights, spins or sounds yet."];
  if (reasons.length === 0) return ["Everything that can light, spin or sound is doing so."];
  return reasons;
}
