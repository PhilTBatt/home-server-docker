import { picoPins, stripOf, type Circuit, type Kind, type Live, type Part } from "./model.js";
import { ground, ink, junctions, label as words, open, pico, picoText, picoWord, stubLength, symbolFor, textWidth, warning, wire, type Bounds, type KindSymbol, type PicoRow, type Spot, type SymbolNode, type Wired } from "./symbols.js";
import { valueWords } from "./words.js";
import { gadgetElectrics, gadgetKinds } from "./model.js";

export type { SymbolNode } from "./symbols.js";
export type Hit = { id: string; x: number; y: number; r: number };
export type Schematic = { width: number; height: number; nodes: SymbolNode[]; hits: Hit[] };
export type PlacedSymbol = { id: string; kind: Kind; symbol: string; bounds: Bounds; words: Bounds[]; pins: Record<string, Spot>; shorted: boolean; column: number };
export type Plan = Schematic & { symbols: PlacedSymbol[]; wires: { net: number; points: Spot[] }[]; dots: Spot[]; grounds: Spot[]; opens: Spot[]; rails: { plus: number; ground: number } };

type Role = "up" | "down" | "side";
type Route = "straight" | "left" | "right" | "direct";
type Pin = { key: string; legs: string[]; net: number; role: Role; open: boolean; feeds: boolean; x: number; y: number; route: Route; lane: number };
type Unit = {
  part: Part;
  index: number;
  pins: Pin[];
  flipped: boolean;
  labelLeft: boolean;
  simple: "a" | "b" | undefined;
  shorted: boolean;
  chained: boolean;
  axisKey: string;
  axis: number;
  top: number;
  height: number;
  left: number;
  right: number;
  row: number;
  column: number;
  y: number;
};
type Column = { units: Unit[]; left: number; right: number; body: [number, number]; x: number };
type Lane = { net: number; column: number; row: number; unit: Unit; pin: Pin };
type Direct = { unit: Unit; pin: Pin; row: number; from: number; to: number };
type Track = { net: number; level: number; index: number; from: number; to: number };

const pad = 22;
const trackGap = 28;
const laneGap = 24;
const columnGap = 30;
const margin = 18;
const labelGap = 8;
const labelSize = 22;
const lineGap = 24;
const twoLegged: ReadonlySet<Kind> = new Set<Kind>(["battery", "supply", "resistor", "led", "capacitor", "button", "diode", "motor", "buzzer", "ldr", "reed"]);
const chips: ReadonlySet<Kind> = new Set<Kind>(["strip", "imu", "sht", "lux", "pir", "joystick", "keypad", "lcd", "servo", "sonar", "beam", "bme", "veml", "oled", "dial"]);

function upper(id: string): string {
  return id.toUpperCase();
}

function labelOf(part: Part): string[] {
  if (part.kind === "resistor" || part.kind === "capacitor" || part.kind === "battery" || part.kind === "pot") return [part.value === undefined ? upper(part.id) : valueWords(part.kind, part.value)];
  if (part.kind === "led") return part.colour === undefined ? [upper(part.id)] : [upper(part.id), part.colour];
  if (part.kind === "supply") return ["USB"];
  return [upper(part.id)];
}

function textBounds(node: SymbolNode): Bounds {
  const size = Number(node.attrs["font-size"] ?? 22);
  const width = textWidth(node.text ?? "", size);
  const x = Number(node.attrs.x);
  const y = Number(node.attrs.y);
  const anchor = node.attrs["text-anchor"];
  const from = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
  return [from, y - size * 0.6, from + width, y + size * 0.6];
}

function pinKey(leg: string): number {
  const pin = picoPins[Number(leg.slice(1)) - 1];
  if (pin === undefined) return 2000;
  if (pin.role === "gpio") return pin.gpio ?? 0;
  if (pin.role === "power") return -100 - pin.pin;
  if (pin.role === "gnd") return 1000 + pin.pin;
  return 100 + pin.pin;
}

function spread(boxes: readonly Bounds[]): Bounds {
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}

function rawPins(part: Part): { key: string; legs: string[]; hole: string }[] {
  const at = part.at;
  if (part.kind === "button") return [{ key: "a", legs: ["a1", "b1"], hole: at[0] ?? "" }, { key: "b", legs: ["a2", "b2"], hole: at[1] ?? "" }];
  if (part.kind === "pico") return at.map((hole, index) => ({ key: `p${index + 1}`, legs: [`p${index + 1}`], hole }));
  const legs: Readonly<Record<string, readonly string[]>> = {
    battery: ["p", "n"],
    supply: ["p", "n"],
    resistor: ["a", "b"],
    pot: ["a", "w", "b"],
    led: ["a", "k"],
    capacitor: ["p", "n"],
    switch: ["a", "c", "b"],
    diode: ["a", "k"],
    npn: ["e", "b", "c"],
    nmos: ["g", "d", "s"],
    motor: ["p", "n"],
    buzzer: ["p", "n"],
    ldr: ["a", "b"],
    strip: ["v", "d", "g"],
    imu: ["vcc", "gnd", "scl", "sda", "xda", "xcl", "ad0", "int"],
    sht: ["vin", "3vo", "gnd", "scl", "sda"],
    lux: ["vin", "3vo", "gnd", "scl", "sda", "addr"],
    pir: ["vcc", "out", "gnd"],
    joystick: ["gnd", "vcc", "vrx", "vry", "sw"],
    keypad: ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"],
    lcd: ["vss", "vdd", "v0", "rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "a", "k"],
    servo: ["gnd", "v", "sig"],
    sonar: ["vcc", "trig", "echo", "gnd"],
    reed: ["a", "b"],
    beam: ["led", "ledgnd", "vcc", "out", "gnd"],
    bme: ["vcc", "gnd", "sda", "scl", "addr", "cs"],
    veml: ["vin", "3vo", "gnd", "scl", "sda"],
    oled: ["gnd", "vcc", "scl", "sda"],
    dial: ["gnd", "3v3", "sda", "scl"],
  };
  return (legs[part.kind] ?? []).map((leg, index) => ({ key: leg, legs: [leg], hole: at[index] ?? "" }));
}

const roles: Readonly<Record<string, Readonly<Record<string, Role>>>> = {
  pot: { a: "up", w: "side", b: "down" },
  switch: { c: "up", a: "down", b: "down" },
  npn: { c: "up", b: "side", e: "down" },
  nmos: { d: "up", g: "side", s: "down" },
  strip: { v: "up", d: "side", g: "down" },
  imu: { vcc: "up", gnd: "down" },
  sht: { vin: "up", gnd: "down" },
  lux: { vin: "up", gnd: "down" },
  pir: { vcc: "up", gnd: "down" },
  joystick: { vcc: "up", gnd: "down" },
  lcd: { vdd: "up", vss: "down" },
  servo: { v: "up", gnd: "down" },
  sonar: { vcc: "up", gnd: "down" },
  beam: { vcc: "up", gnd: "down" },
  bme: { vcc: "up", gnd: "down" },
  veml: { vin: "up", gnd: "down" },
  oled: { vcc: "up", gnd: "down" },
  dial: { "3v3": "up", gnd: "down" },
};
const axisKeys: Readonly<Record<string, string>> = { pot: "a", switch: "c", npn: "c", nmos: "d", strip: "v", imu: "vcc", sht: "vin", lux: "vin", pir: "vcc", joystick: "vcc", keypad: "r1", lcd: "vdd", servo: "v", sonar: "vcc", beam: "vcc", bme: "vcc", veml: "vin", oled: "vcc", dial: "3v3" };

function drawUnit(unit: Unit, at: Spot, live: Live | undefined): { made: KindSymbol; extra: SymbolNode[]; words: Bounds[] } {
  const part = unit.part;
  const kind = part.kind;
  const turned = twoLegged.has(kind) || kind === "pot" || kind === "switch";
  const made = symbolFor(kind, {
    at,
    ...(turned ? { turn: unit.flipped ? 270 : 90 } : {}),
    ...(part.value === undefined ? {} : { value: part.value }),
    ...(part.colour === undefined ? {} : { colour: part.colour }),
    ...(part.set === undefined ? {} : { set: part.set }),
    ...(part.count === undefined ? {} : { count: part.count }),
    ...(kind === "button" ? { pressed: live?.pressed?.includes(part.id) === true } : {}),
    ...(kind === "imu" || kind === "sht" || kind === "lux" || kind === "pir" || kind === "lcd" ? { shown: unit.pins.map((pin) => pin.key) } : {}),
    ...(gadgetKinds.includes(kind) ? { shown: unit.pins.map((pin) => pin.key) } : {}),
    ...(unit.simple === undefined ? {} : { simple: unit.simple }),
  });
  const boxes: Bounds[] = [];
  const extra: SymbolNode[] = [];
  const chip = chips.has(kind);
  if (!chip) {
    const lines: { words: string; size: number; color: string }[] = labelOf(part).map((line) => ({ words: line, size: labelSize, color: ink }));
    if (unit.shorted) lines.push({ words: "shorted", size: 20, color: warning });
    const x = unit.labelLeft ? made.bounds[0] - labelGap : made.bounds[2] + labelGap;
    const middle = (made.bounds[1] + made.bounds[3]) / 2;
    lines.forEach((line, at) => {
      const mark = words([x, Math.round(middle + (at - (lines.length - 1) / 2) * lineGap)], line.words, { size: line.size, color: line.color, anchor: unit.labelLeft ? "end" : "start" }).node;
      extra.push(mark);
      boxes.push(textBounds(mark));
    });
  } else if (unit.shorted) {
    const mark = words([made.bounds[2] + 8, (made.bounds[1] + made.bounds[3]) / 2], "shorted", { size: 20, color: warning, anchor: "start" }).node;
    extra.push(mark);
    boxes.push(textBounds(mark));
  }
  return { made, extra, words: boxes };
}

function pinSpot(unit: Unit, made: KindSymbol, pin: Pin): Spot {
  return made.pins[pin.legs[0] ?? ""] ?? made.pins[pin.key] ?? [0, 0];
}

function measure(unit: Unit): void {
  const bare = drawUnit(unit, [0, 0], undefined).made;
  const axisAt = (bare.pins[unit.axisKey] ?? bare.pins[unit.pins[0]?.legs[0] ?? ""] ?? [0, 0])[0];
  unit.labelLeft = unit.pins.some((pin) => pin.role === "side" && pinSpot(unit, bare, pin)[0] > axisAt + 0.01);
  const { made, words: boxes } = drawUnit(unit, [0, 0], undefined);
  const axisSpot = made.pins[unit.axisKey] ?? made.pins[unit.pins[0]?.legs[0] ?? ""] ?? [0, 0];
  unit.axis = axisSpot[0];
  let top = made.bounds[1];
  let bottom = made.bounds[3];
  let left = Math.min(made.bounds[0], ...boxes.map((b) => b[0]));
  let right = Math.max(made.bounds[2], ...boxes.map((b) => b[2]));
  for (const pin of unit.pins) {
    const [x, y] = pinSpot(unit, made, pin);
    pin.x = x - unit.axis;
    pin.y = y;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    left = Math.min(left, x - (pin.role === "side" ? 22 : 0));
    right = Math.max(right, x + (pin.role === "side" ? 22 : 0));
  }
  unit.top = top;
  unit.height = bottom - top;
  for (const pin of unit.pins) pin.y -= top;
  unit.left = Math.max(20, Math.ceil(unit.axis - left));
  unit.right = Math.max(20, Math.ceil(right - unit.axis));
}

function emptyPlan(): Plan {
  return { width: 240, height: 160, nodes: [], hits: [], symbols: [], wires: [], dots: [], grounds: [], opens: [], rails: { plus: -1, ground: -1 } };
}

export function planSchematic(circuit: Circuit, live?: Live): Plan {
  try {
    return plan(circuit, live);
  } catch {
    return emptyPlan();
  }
}

export function layoutSchematic(circuit: Circuit, live?: Live): Schematic {
  const made = planSchematic(circuit, live);
  return { width: made.width, height: made.height, nodes: made.nodes, hits: made.hits };
}

function plan(circuit: Circuit, live: Live | undefined, strict = false): Plan {
  if (circuit.parts.length === 0) return emptyPlan();

  const parent = new Map<string, string>();
  const find = (strip: string): string => {
    let at = strip;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at) as string;
    parent.set(strip, at);
    return at;
  };
  const join = (a: string, b: string): void => {
    const [x, y] = [find(a), find(b)];
    if (x !== y) parent.set(x < y ? y : x, x < y ? x : y);
  };
  for (const made of circuit.wires) join(stripOf(made.from), stripOf(made.to));
  for (const part of circuit.parts) {
    if (part.kind !== "button") continue;
    join(stripOf(part.at[0] ?? ""), stripOf(part.at[2] ?? ""));
    join(stripOf(part.at[1] ?? ""), stripOf(part.at[3] ?? ""));
  }
  const netIds = new Map<string, number>();
  const netOf = (hole: string): number => {
    const root = find(stripOf(hole));
    if (!netIds.has(root)) netIds.set(root, netIds.size);
    return netIds.get(root) as number;
  };

  const units: Unit[] = [];
  let board: { part: Part; pins: { leg: string; net: number }[] } | null = null;
  const degree: number[] = [];
  const listed = circuit.parts.map((part, index) => ({ part, index, raw: rawPins(part).map((pin) => ({ ...pin, net: netOf(pin.hole) })) }));
  for (const { raw } of listed) for (const pin of raw) degree[pin.net] = (degree[pin.net] ?? 0) + 1;
  const netCount = netIds.size;

  for (const { part, index, raw } of listed) {
    if (part.kind === "pico") {
      if (board === null) board = { part, pins: raw.filter((pin) => (degree[pin.net] ?? 0) >= 2).map((pin) => ({ leg: pin.key, net: pin.net })) };
      continue;
    }
    const isOpen = (net: number): boolean => (degree[net] ?? 0) < 2;
    let shown = raw;
    let simple: "a" | "b" | undefined;
    if (part.kind === "switch") {
      const [a, b] = [raw.find((pin) => pin.key === "a"), raw.find((pin) => pin.key === "b")];
      if (a !== undefined && b !== undefined && isOpen(a.net) !== isOpen(b.net)) {
        simple = isOpen(a.net) ? "b" : "a";
        shown = raw.filter((pin) => pin.key === "c" || pin.key === simple);
      }
      shown = [...shown].sort((x, y) => (x.key === "c" ? -1 : y.key === "c" ? 1 : 0));
    }
    if (part.kind === "sht" || part.kind === "lux") shown = raw.filter((pin) => pin.key === "vin" || pin.key === "gnd" || pin.key === "scl" || pin.key === "sda" || !isOpen(pin.net));
    if (gadgetKinds.includes(part.kind)) shown = raw.filter((pin) => pin.key === gadgetElectrics[part.kind]?.power || pin.key === "gnd" || pin.key === "scl" || pin.key === "sda" || !isOpen(pin.net));
    if (part.kind === "lcd") shown = raw.filter((pin) => !["d0", "d1", "d2", "d3"].includes(pin.key) || !isOpen(pin.net));
    if (part.kind === "imu") shown = raw.filter((pin) => pin.key === "vcc" || pin.key === "gnd" || pin.key === "scl" || pin.key === "sda" || !isOpen(pin.net));
    const plain = twoLegged.has(part.kind) || simple !== undefined;
    const pins: Pin[] = shown.map((pin, at) => {
      const role: Role = plain ? (at === 0 ? "up" : "down") : (roles[part.kind]?.[pin.key] ?? "side");
      return { key: pin.key, legs: pin.legs, net: pin.net, role, open: isOpen(pin.net), feeds: role === "side" && part.kind !== "pot", x: 0, y: 0, route: "straight", lane: 0 };
    });
    units.push({
      part,
      index,
      pins,
      flipped: false,
      labelLeft: false,
      simple,
      shorted: raw.length > 1 && raw.every((pin) => pin.net === raw[0]?.net),
      chained: false,
      axisKey: plain ? (pins[0]?.legs[0] ?? "") : (axisKeys[part.kind] ?? ""),
      axis: 0,
      top: 0,
      height: 0,
      left: 0,
      right: 0,
      row: 0,
      column: 0,
      y: 0,
    });
  }

  const picoNets = new Set<number>((board?.pins ?? []).map((pin) => pin.net));
  let plusNet = -1;
  let groundNet = -1;
  const source = units.find((unit) => unit.part.kind === "supply") ?? units.find((unit) => unit.part.kind === "battery");
  if (source !== undefined) {
    const [p, n] = [source.pins[0], source.pins[1]];
    if (p !== undefined && !p.open) plusNet = p.net;
    if (n !== undefined && !n.open && n.net !== plusNet) groundNet = n.net;
  } else if (board !== null) {
    const earthy = (net: number): boolean => (board?.pins ?? []).some((pin) => pin.net === net) && (board?.pins ?? []).every((pin) => pin.net !== net || picoWord(pin.leg) === "GND");
    const weight = (net: number): number => units.filter((unit) => unit.pins.some((pin) => pin.net === net && !pin.open) && unit.pins.some((pin) => pin.net !== net && !pin.open && !earthy(pin.net))).length;
    const named = (...names: string[]): number => {
      const nets = names.flatMap((name) => (board?.pins ?? []).filter((pin) => picoWord(pin.leg) === name).map((pin) => pin.net)).filter((net) => net !== groundNet);
      return nets.find((net) => weight(net) > 0) ?? nets[0] ?? -1;
    };
    groundNet = named("GND");
    plusNet = named("VBUS", "3V3");
    if (plusNet === groundNet) plusNet = -1;
  }

  const touching: number[][] = Array.from({ length: netCount }, () => []);
  for (const unit of units) {
    const nets = [...new Set(unit.pins.filter((pin) => !pin.open).map((pin) => pin.net))];
    for (const a of nets) for (const b of nets) if (a !== b) (touching[a] as number[]).push(b);
  }
  const far = (from: number, wall: number): number[] => {
    const steps: number[] = Array.from({ length: netCount }, () => Infinity);
    if (from < 0) return steps;
    steps[from] = 0;
    const queue = [from];
    for (let at = 0; at < queue.length; at += 1) {
      const net = queue[at] as number;
      for (const next of touching[net] as number[]) {
        if (next === wall || steps[next] !== Infinity) continue;
        steps[next] = (steps[net] as number) + 1;
        queue.push(next);
      }
    }
    return steps;
  };
  const fromPlus = far(plusNet, groundNet);
  const fromGround = far(groundNet, plusNet);
  const picoRoles = (net: number): string[] => (board?.pins ?? []).filter((pin) => pin.net === net).map((pin) => picoPins[Number(pin.leg.slice(1)) - 1]?.role ?? "");
  const rank = (net: number): number => {
    if (net === plusNet) return -1e9;
    if (net === groundNet) return 1e9;
    const roles = picoRoles(net);
    if (roles.length > 0 && roles.every((role) => role === "gnd")) return 1e9 - 1 - net;
    if (roles.includes("power")) return -1e9 + 1 + net;
    const [down, up] = [fromPlus[net] as number, fromGround[net] as number];
    if (down !== Infinity) return down * 1000 - (up === Infinity ? 0 : up) + net / 1000;
    if (up !== Infinity) return 500000 - up * 1000 + net / 1000;
    return 800000 + net;
  };

  const below: Set<number>[] = Array.from({ length: netCount }, () => new Set<number>());
  const reaches = (from: number, to: number): boolean => {
    const seen = new Set<number>([from]);
    const stack = [from];
    while (stack.length > 0) {
      const net = stack.pop() as number;
      if (net === to) return true;
      for (const next of below[net] as Set<number>) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    return false;
  };
  const hang = (over: number, under: number): boolean => {
    if (over === under || under === plusNet || over === groundNet) return false;
    if ((below[over] as Set<number>).has(under)) return true;
    if (reaches(under, over)) return false;
    (below[over] as Set<number>).add(under);
    return true;
  };
  const swap = (unit: Unit): void => {
    unit.flipped = !unit.flipped;
    for (const pin of unit.pins) pin.role = pin.role === "up" ? "down" : pin.role === "down" ? "up" : "side";
  };
  const wiredPins = (unit: Unit, role: Role): Pin[] => unit.pins.filter((pin) => pin.role === role && !pin.open);

  for (const unit of units) {
    const plain = twoLegged.has(unit.part.kind) || unit.simple !== undefined;
    if (plain) continue;
    if (unit.part.kind === "pot" || unit.part.kind === "switch") {
      const ups = wiredPins(unit, "up");
      const downs = wiredPins(unit, "down");
      const turnOver =
        unit.part.kind === "pot"
          ? (ups.length === 1 && downs.length === 1 && rank((downs[0] as Pin).net) < rank((ups[0] as Pin).net)) || (ups.length === 0 && downs.length === 1 && (downs[0] as Pin).net !== groundNet) || (ups.length === 1 && downs.length === 0 && (ups[0] as Pin).net === groundNet)
          : ups.length === 1 && downs.length > 0 && downs.every((pin) => rank(pin.net) < rank((ups[0] as Pin).net));
      if (turnOver) swap(unit);
    }
    const ups = wiredPins(unit, "up");
    const downs = wiredPins(unit, "down");
    const sides = wiredPins(unit, "side");
    for (const over of ups) for (const under of downs) hang(over.net, under.net);
    for (const pin of sides) {
      if (pin.feeds) for (const under of downs) hang(pin.net, under.net);
      else {
        for (const over of ups) hang(over.net, pin.net);
        for (const under of downs) hang(pin.net, under.net);
      }
    }
  }
  for (const unit of units) {
    const plain = twoLegged.has(unit.part.kind) || unit.simple !== undefined;
    if (!plain) continue;
    const [first, second] = [unit.pins[0], unit.pins[1]];
    if (first === undefined || second === undefined) continue;
    if (first.open && second.open) continue;
    if (first.open || second.open) {
      const held = first.open ? second : first;
      const wantsUp = held.net !== groundNet;
      if ((held.role === "up") !== wantsUp) swap(unit);
      continue;
    }
    if (first.net === second.net) continue;
    if (rank(second.net) < rank(first.net)) swap(unit);
    const over = unit.pins.find((pin) => pin.role === "up") as Pin;
    const under = unit.pins.find((pin) => pin.role === "down") as Pin;
    if (!hang(over.net, under.net)) {
      swap(unit);
      hang(under.net, over.net);
    }
  }

  const level: number[] = Array.from({ length: netCount }, () => 0);
  const waiting: number[] = Array.from({ length: netCount }, () => 0);
  for (const set of below) for (const net of set) waiting[net] = (waiting[net] as number) + 1;
  const sources = waiting.map((count, net) => (count === 0 ? net : -1)).filter((net) => net >= 0);
  const ready = [...sources];
  for (let at = 0; at < ready.length; at += 1) {
    const net = ready[at] as number;
    for (const next of below[net] as Set<number>) {
      level[next] = Math.max(level[next] as number, (level[net] as number) + 1);
      waiting[next] = (waiting[next] as number) - 1;
      if (waiting[next] === 0) ready.push(next);
    }
  }
  for (const net of sources) {
    const under = [...(below[net] as Set<number>)];
    if (net === plusNet || under.length === 0) continue;
    level[net] = Math.max(0, Math.min(...under.map((next) => level[next] as number)) - 1);
  }

  const picoKey = (net: number): number => Math.min(Infinity, ...(board?.pins ?? []).filter((pin) => pin.net === net).map((pin) => pinKey(pin.leg)));
  const picoOrder = [...picoNets].filter((net) => net !== plusNet && net !== groundNet).sort((a, b) => picoKey(a) - picoKey(b) || a - b);
  const loose = (net: number): boolean => sources.includes(net) && (below[net] as Set<number>).size === 0;
  const fixedOrder = picoOrder.filter((net) => !loose(net));
  for (let at = fixedOrder.length - 2; at >= 0; at -= 1) {
    const [net, next] = [fixedOrder[at] as number, fixedOrder[at + 1] as number];
    if (sources.includes(net) && (level[net] as number) > (level[next] as number)) level[net] = level[next] as number;
  }
  picoOrder.forEach((net, at) => {
    if (!loose(net)) return;
    const prior = picoOrder.slice(0, at).filter((other) => !loose(other)).at(-1);
    const next = picoOrder.slice(at + 1).find((other) => !loose(other));
    level[net] = Math.min(prior === undefined ? 0 : (level[prior] as number), next === undefined ? Infinity : (level[next] as number));
  });

  for (const unit of units) measure(unit);

  const settle = (unit: Unit): void => {
    const ups = wiredPins(unit, "up").map((pin) => level[pin.net] as number);
    const downs = wiredPins(unit, "down").map((pin) => (level[pin.net] as number) - 1);
    const feeds = unit.pins.filter((pin) => pin.feeds && !pin.open).map((pin) => level[pin.net] as number);
    const low = ups.length > 0 ? Math.max(...ups) : 0;
    const high = downs.length > 0 ? Math.min(...downs) : Infinity;
    const wanted = Math.max(low, ...feeds);
    if (ups.length === 0) unit.row = Math.max(0, high === Infinity ? wanted : high);
    else unit.row = high >= low ? Math.min(wanted, high) : low;
  };
  for (const unit of units) settle(unit);
  let rowCount = Math.max(1, ...units.map((unit) => unit.row + 1), ...level.map((value, net) => (net === groundNet ? 0 : value)));
  if (groundNet >= 0) {
    rowCount = Math.max(rowCount, level[groundNet] as number);
    level[groundNet] = rowCount;
    for (const unit of units) if (wiredPins(unit, "up").length === 0 && wiredPins(unit, "down").some((pin) => pin.net === groundNet)) settle(unit);
  }

  const above = new Map<Unit, Unit>();
  const under = new Map<Unit, Unit>();
  const links = new Map<number, [Unit, Unit]>();
  for (let net = 0; net < netCount; net += 1) {
    if (net === plusNet || net === groundNet || (degree[net] ?? 0) < 2) continue;
    const onAxis = (pin: Pin): boolean => Math.abs(pin.x) < 0.01;
    const ins = units.filter((unit) => unit.pins.filter((pin) => pin.role === "down").length === 1 && unit.pins.some((pin) => pin.role === "down" && pin.net === net && !pin.open && onAxis(pin)) && unit.row < (level[net] as number));
    const outs = units.filter((unit) => unit.pins.filter((pin) => pin.role === "up").length === 1 && unit.pins.some((pin) => pin.role === "up" && pin.net === net && !pin.open && onAxis(pin)) && unit.row >= (level[net] as number));
    for (let at = 0; at < Math.min(ins.length, outs.length); at += 1) {
      const [upperUnit, lowerUnit] = [ins[at] as Unit, outs[at] as Unit];
      if (upperUnit === lowerUnit || under.has(upperUnit) || above.has(lowerUnit)) continue;
      under.set(upperUnit, lowerUnit);
      above.set(lowerUnit, upperUnit);
      if (degree[net] === 2 && !picoNets.has(net)) links.set(net, [upperUnit, lowerUnit]);
    }
  }

  const columns: Column[] = [];
  for (const unit of units) {
    if (above.has(unit)) continue;
    const chain: Unit[] = [];
    for (let at: Unit | undefined = unit; at !== undefined; at = under.get(at)) chain.push(at);
    columns.push({ units: chain, left: 0, right: 0, body: [0, 0], x: 0 });
  }

  const tracked = (net: number): boolean => (degree[net] ?? 0) >= 2 && !links.has(net);
  const fit = (): void => {
   for (const column of columns) {
    const sides: Record<"left" | "right", { unit: Unit; pin: Pin; rising: boolean }[]> = { left: [], right: [] };
    for (const unit of column.units) {
      for (const pin of unit.pins) {
        if (pin.route === "direct") continue;
        pin.route = "straight";
        if (pin.open || !tracked(pin.net)) continue;
        const rising = (level[pin.net] as number) <= unit.row;
        if (pin.role === "side") pin.route = pin.x < 0 ? "left" : "right";
        else if ((pin.role === "up") !== rising) pin.route = pin.x > 0 ? "right" : "left";
        if (pin.route !== "straight") sides[pin.route].push({ unit, pin, rising });
      }
    }
    const bodyLeft = Math.max(...column.units.map((unit) => unit.left));
    const bodyRight = Math.max(...column.units.map((unit) => unit.right));
    for (const where of ["left", "right"] as const) {
      const wanted = sides[where];
      const order = [...wanted.filter((one) => one.rising).sort((a, b) => a.unit.row - b.unit.row || a.pin.y - b.pin.y), ...wanted.filter((one) => !one.rising).sort((a, b) => b.unit.row - a.unit.row || b.pin.y - a.pin.y)];
      order.forEach((one, at) => {
        one.pin.lane = where === "left" ? -(bodyLeft + 18 + at * laneGap) : bodyRight + 18 + at * laneGap;
      });
    }
    const gutter = (count: number): number => (count === 0 ? 0 : 18 + (count - 1) * laneGap + 10);
    column.body = [bodyLeft, bodyRight];
    column.left = bodyLeft + gutter(sides.left.length);
    column.right = bodyRight + gutter(sides.right.length);
   }
  };
  fit();

  const lanes: Lane[] = [];
  columns.forEach((column, at) => {
    for (const unit of column.units) {
      unit.column = at;
      for (const pin of unit.pins) {
        if (pin.open || !tracked(pin.net)) continue;
        lanes.push({ net: pin.net, column: at, row: unit.row, unit, pin });
      }
    }
  });
  const offsetOf = (lane: Lane): number => (lane.pin.route === "straight" ? lane.pin.x : lane.pin.lane);
  const lanesOf: Lane[][] = Array.from({ length: netCount }, () => []);
  for (const lane of lanes) (lanesOf[lane.net] as Lane[]).push(lane);
  const trackedNets: number[] = [];
  for (let net = 0; net < netCount; net += 1) if (tracked(net) && ((lanesOf[net] as Lane[]).length > 0 || picoNets.has(net))) trackedNets.push(net);

  const picoNames = new Map<number, string[]>();
  for (const pin of board?.pins ?? []) {
    const names = picoNames.get(pin.net) ?? [];
    if (!names.includes(picoWord(pin.leg))) names.push(picoWord(pin.leg));
    picoNames.set(pin.net, names);
  }
  const boardWidth = Math.max(96, ...[...picoNames.values()].map((names) => Math.ceil(textWidth(names.join("/"), picoText)) + 28));
  const start = board === null ? 0 : boardWidth + stubLength + 30;
  const stubEnd = boardWidth + stubLength;
  const place = (order: readonly number[]): number[] => {
    const xs: number[] = [];
    let cursor = start;
    for (const at of order) {
      const column = columns[at] as Column;
      xs[at] = Math.round(cursor + column.left);
      cursor = (xs[at] as number) + column.right + columnGap;
    }
    return xs;
  };
  const rungs = [...links.values()].map(([top, bottom]) => ({ column: top.column, from: top.row, to: bottom.row }));
  const price = (order: readonly number[]): number => {
    const xs = place(order);
    const laneX = lanes.map((lane) => (xs[lane.column] === undefined ? NaN : (xs[lane.column] as number) + offsetOf(lane)));
    let total = 0;
    for (const net of trackedNets) {
      let from = picoNets.has(net) ? stubEnd : Infinity;
      let to = picoNets.has(net) ? stubEnd : -Infinity;
      for (let at = 0; at < lanes.length; at += 1) {
        if ((lanes[at] as Lane).net !== net || Number.isNaN(laneX[at])) continue;
        from = Math.min(from, laneX[at] as number);
        to = Math.max(to, laneX[at] as number);
      }
      if (to <= from) continue;
      total += to - from;
      const channel = level[net] as number;
      for (let at = 0; at < lanes.length; at += 1) {
        const lane = lanes[at] as Lane;
        const x = laneX[at] as number;
        if (lane.net === net || Number.isNaN(x) || x <= from || x >= to) continue;
        const end = level[lane.net] as number;
        const rising = end <= lane.row;
        if (rising ? end < channel && channel <= lane.row : lane.row < channel && channel < end) total += 1000;
        else if (end === channel) {
          if (picoOrder.includes(net) && picoOrder.includes(lane.net)) total += picoKey(lane.net) < picoKey(net) === lane.row >= channel ? 1000 : 0;
          else total += net === plusNet || net === groundNet ? 0 : lane.net === plusNet || lane.net === groundNet ? 1000 : 500;
        }
      }
      for (const rung of rungs) {
        const x = xs[rung.column];
        if (x !== undefined && x > from && x < to && rung.from < channel && channel <= rung.to) total += 1000;
      }
    }
    return total;
  };
  const fixed = source === undefined ? -1 : source.column;
  let order: number[] = fixed >= 0 ? [fixed] : [];
  for (let column = 0; column < columns.length; column += 1) {
    if (column === fixed) continue;
    let best = [...order, column];
    let least = price(best);
    for (let at = order.length - 1; at >= (fixed >= 0 ? 1 : 0); at -= 1) {
      const tried = [...order.slice(0, at), column, ...order.slice(at)];
      const cost = price(tried);
      if (cost < least - 1e-6) {
        least = cost;
        best = tried;
      }
    }
    order = best;
  }
  const spotOf = new Map<number, number>();
  order.forEach((column, at) => spotOf.set(column, at));
  const pos = (column: number): number => spotOf.get(column) as number;
  const directs = new Map<number, Direct>();
  for (const unit of units) {
    for (const pin of unit.pins) {
      if (pin.role !== "side" || pin.open || !tracked(pin.net) || pin.net === plusNet || pin.net === groundNet || directs.has(pin.net)) continue;
      if (unit.pins.some((other) => other !== pin && other.net === pin.net)) continue;
      const here = pos(unit.column);
      const leftward = pin.x < 0;
      const others = (lanesOf[pin.net] as Lane[]).filter((lane) => lane.pin !== pin);
      const boarded = picoNets.has(pin.net);
      if ((others.length === 0 && !boarded) || (boarded && (!leftward || strict))) continue;
      const fine = others.every((lane) => {
        const there = pos(lane.column);
        if (leftward ? there >= here : there <= here) return false;
        if (lane.pin.route !== "straight" || Math.abs(lane.pin.x) > 0.01 || lane.row === unit.row) return false;
        if ((lane.pin.role === "down") !== lane.row < unit.row) return false;
        return (columns[lane.column] as Column).units.every((other) => other === lane.unit || (lane.row < unit.row ? other.row < lane.row || other.row > unit.row : other.row > lane.row || other.row < unit.row));
      });
      if (!fine) continue;
      const reached = others.map((lane) => pos(lane.column));
      const from = leftward ? (boarded ? 0 : Math.min(...reached)) : here + 1;
      const to = leftward ? here - 1 : Math.max(...reached);
      let clear = true;
      for (let at = from; at <= to; at += 1) if ((columns[order[at] as number] as Column).units.some((other) => other.row === unit.row)) clear = false;
      for (const other of directs.values()) if (other.row === unit.row && Math.min(other.from, pos(other.unit.column)) <= Math.max(to, here) && Math.min(from, here) <= Math.max(other.to, pos(other.unit.column))) clear = false;
      if (!clear) continue;
      pin.route = "direct";
      directs.set(pin.net, { unit, pin, row: unit.row, from, to });
    }
  }
  fit();
  const xs = place(order);
  columns.forEach((column, at) => {
    column.x = xs[at] as number;
  });
  const laneAt = (lane: Lane): number => (columns[lane.column] as Column).x + offsetOf(lane);

  const tracks = new Map<number, Track>();
  for (const net of trackedNets) {
    if (directs.has(net)) continue;
    const points = (lanesOf[net] as Lane[]).map(laneAt);
    if (picoNets.has(net)) points.push(stubEnd);
    tracks.set(net, { net, level: level[net] as number, index: 0, from: Math.min(...points), to: Math.max(...points) });
  }
  const channels: Track[][] = Array.from({ length: rowCount + 1 }, () => []);
  for (const track of tracks.values()) {
    track.level = Math.min(rowCount, Math.max(0, track.level));
    (channels[track.level] as Track[]).push(track);
  }
  const pinned = (track: Track): number => (track.net === plusNet ? -1 : track.net === groundNet ? 1 : 0);
  for (const [channel, held] of channels.entries()) {
    const clash = (over: Track, lower: Track): number => {
      let count = 0;
      for (const lane of lanesOf[lower.net] as Lane[]) if (lane.row < channel && laneAt(lane) > over.from && laneAt(lane) < over.to) count += 1;
      for (const lane of lanesOf[over.net] as Lane[]) if (lane.row >= channel && laneAt(lane) > lower.from && laneAt(lane) < lower.to) count += 1;
      return count;
    };
    held.sort((a, b) => pinned(a) - pinned(b) || picoKey(a.net) - picoKey(b.net) || a.net - b.net);
    for (let pass = 0; pass < held.length * held.length; pass += 1) {
      let moved = false;
      for (let at = 0; at + 1 < held.length; at += 1) {
        const [a, b] = [held[at] as Track, held[at + 1] as Track];
        if (pinned(a) !== 0 || pinned(b) !== 0 || (picoNets.has(a.net) && picoNets.has(b.net))) continue;
        if (clash(b, a) < clash(a, b)) {
          held[at] = b;
          held[at + 1] = a;
          moved = true;
        }
      }
      if (!moved) break;
    }
    held.forEach((track, at) => {
      let index = 0;
      for (const earlier of held.slice(0, at)) {
        const rail = pinned(earlier) !== 0 || pinned(track) !== 0;
        if (rail || (earlier.from <= track.to + 30 && track.from <= earlier.to + 30)) index = Math.max(index, earlier.index + 1);
      }
      track.index = index;
    });
  }

  const rowHeight: number[] = Array.from({ length: rowCount }, () => 44);
  for (const unit of units) rowHeight[unit.row] = Math.max(rowHeight[unit.row] as number, Math.ceil(unit.height) + 2 * pad);
  const channelTop: number[] = [];
  const rowTop: number[] = [];
  let cursor = 0;
  for (let channel = 0; channel <= rowCount; channel += 1) {
    channelTop[channel] = cursor;
    const held = channels[channel] as Track[];
    cursor += held.length === 0 ? 0 : (Math.max(...held.map((track) => track.index)) + 1) * trackGap;
    if (channel < rowCount) {
      rowTop[channel] = cursor;
      cursor += rowHeight[channel] as number;
    }
  }
  const trackY = (net: number): number => {
    const track = tracks.get(net) as Track;
    return (channelTop[track.level] as number) + trackGap / 2 + track.index * trackGap;
  };

  for (const unit of units) unit.y = Math.round((rowTop[unit.row] as number) + ((rowHeight[unit.row] as number) - unit.height) / 2);
  for (const column of columns) {
    const band: [number, number] = [column.x - column.left, column.x + column.right];
    let run: Unit[] = [];
    const finish = (): void => {
      const [first, last] = [run[0], run[run.length - 1]];
      const members = run;
      run = [];
      if (first === undefined || last === undefined) return;
      if (members.some((unit) => unit.pins.length !== 2 || unit.pins.some((pin) => pin.route !== "straight"))) return;
      const tail = last.pins.find((pin) => pin.role === "down");
      const from = first.row;
      const to = tail !== undefined && !tail.open ? Math.max(last.row, (level[tail.net] as number) - 1) : last.row;
      if (to - from + 1 === members.length && members.length === 1 && to === from) return;
      for (const track of tracks.values()) if (track.level > from && track.level <= to && track.from <= band[1] && track.to >= band[0]) return;
      for (const direct of directs.values()) if (direct.row >= from && direct.row <= to && pos(first.column) >= direct.from && pos(first.column) <= direct.to) return;
      const [y0, y1] = [rowTop[from] as number, (rowTop[to] as number) + (rowHeight[to] as number)];
      const gap = (y1 - y0 - members.reduce((sum, unit) => sum + unit.height, 0)) / (members.length + 1);
      let y = y0;
      for (const unit of members) {
        y += gap;
        unit.y = Math.round(y);
        y += unit.height;
      }
    };
    for (const unit of column.units) {
      const head = above.get(unit);
      const joined = head !== undefined && [...links.values()].some(([a, b]) => a === head && b === unit);
      if (!joined) finish();
      run.push(unit);
    }
    finish();
  }

  let ordered = true;
  const draw = (dx: number, dy: number): Plan & { box: Bounds } => {
    const symbols: PlacedSymbol[] = [];
    const partNodes: SymbolNode[] = [];
    const wires: Wired[] = [];
    const wireNets: number[] = [];
    const openNodes: SymbolNode[] = [];
    const opens: Spot[] = [];
    const grounds: Spot[] = [];
    const hits: Hit[] = [];
    const boxes: Bounds[] = [];
    const spots = new Map<Pin, Spot>();
    const run = (net: number, points: Spot[]): void => {
      wires.push(wire(points));
      wireNets.push(net);
    };
    const reach = (id: string, bounds: Bounds): void => {
      const [w, h] = [bounds[2] - bounds[0], bounds[3] - bounds[1]];
      const r = Math.max(24, Math.min(w, h) / 2 + 6);
      const count = Math.max(1, Math.round(Math.max(w, h) / (2 * r)));
      for (let at = 0; at < count; at += 1) {
        const t = (at + 0.5) / count;
        hits.push({ id, x: Math.round(w >= h ? bounds[0] + w * t : bounds[0] + w / 2), y: Math.round(w >= h ? bounds[1] + h / 2 : bounds[1] + h * t), r: Math.round(r) });
      }
    };

    for (const unit of units) {
      const column = columns[unit.column] as Column;
      const { made, extra, words: wordBoxes } = drawUnit(unit, [column.x + dx - unit.axis, unit.y + dy - unit.top], live);
      const node = made.drawn.node;
      node.attrs["data-id"] = unit.part.id;
      if (unit.shorted) node.attrs["data-short"] = "true";
      node.kids.push(...extra);
      partNodes.push(node);
      const pins: Record<string, Spot> = {};
      for (const pin of unit.pins) {
        const spot = pinSpot(unit, made, pin);
        spots.set(pin, spot);
        for (const leg of pin.legs) pins[leg] = spot;
        if (pin.open) {
          const toward: Spot = pin.role === "up" ? [0, -1] : pin.role === "down" ? [0, 1] : [pin.x < 0 ? -1 : 1, 0];
          openNodes.push(open(spot, toward).node);
          opens.push(spot);
        }
      }
      symbols.push({ id: unit.part.id, kind: unit.part.kind, symbol: made.symbol, bounds: made.bounds, words: wordBoxes, pins, shorted: unit.shorted, column: pos(unit.column) });
      boxes.push(made.bounds, ...wordBoxes);
      reach(unit.part.id, made.bounds);
    }

    for (const [net, [upperUnit, lowerUnit]] of links) {
      const from = spots.get(upperUnit.pins.find((pin) => pin.role === "down" && pin.net === net) as Pin) as Spot;
      const to = spots.get(lowerUnit.pins.find((pin) => pin.role === "up" && pin.net === net) as Pin) as Spot;
      run(net, [from, to]);
    }
    const heightOf = (net: number): number => {
      const direct = directs.get(net);
      return direct === undefined ? trackY(net) + dy : (spots.get(direct.pin) as Spot)[1];
    };
    for (const net of trackedNets) {
      const y = heightOf(net);
      const ends: number[] = picoNets.has(net) ? [stubEnd + dx] : [];
      for (const lane of lanesOf[net] as Lane[]) {
        const spot = spots.get(lane.pin) as Spot;
        if (lane.pin.route === "direct") {
          ends.push(spot[0]);
          continue;
        }
        const x = laneAt(lane) + dx;
        ends.push(lane.pin.route === "straight" ? spot[0] : x);
        run(net, lane.pin.route === "straight" ? [spot, [spot[0], y]] : [spot, [x, spot[1]], [x, y]]);
      }
      if (Math.max(...ends) > Math.min(...ends)) run(net, [[Math.min(...ends), y], [Math.max(...ends), y]]);
    }
    if (groundNet >= 0 && tracks.has(groundNet) && (board !== null || (degree[groundNet] ?? 0) >= 3)) {
      const track = tracks.get(groundNet) as Track;
      const own = (lanesOf[groundNet] as Lane[]).map(laneAt);
      const x = (own.length > 0 ? Math.min(...own) : track.from) + dx;
      const y = trackY(groundNet) + dy;
      run(groundNet, [[x, y], [x, y + 16]]);
      const earth = ground({ at: [x, y + 16] });
      partNodes.push(earth.node);
      grounds.push([x, y + 16]);
      boxes.push([x - 18, y + 16, x + 18, y + 50]);
    }
    if (board !== null) {
      const rows = new Map<number, { legs: string[]; names: string[]; y: number }>();
      for (const pin of board.pins) {
        if (!tracks.has(pin.net) && !directs.has(pin.net)) continue;
        const row = rows.get(pin.net) ?? { legs: [], names: [], y: heightOf(pin.net) };
        row.legs.push(pin.leg);
        if (!row.names.includes(picoWord(pin.leg))) row.names.push(picoWord(pin.leg));
        rows.set(pin.net, row);
      }
      const ys = [...rows.values()].map((row) => row.y);
      const top = ys.length === 0 ? dy : Math.min(...ys) - 56;
      const height = ys.length === 0 ? 110 : Math.max(110, Math.max(...ys) + 30 - top);
      const keys = [...rows.entries()].sort((a, b) => a[1].y - b[1].y).map(([net]) => (net === plusNet ? -Infinity : net === groundNet ? Infinity : picoKey(net)));
      ordered = keys.every((key, at) => at === 0 || (keys[at - 1] as number) <= key);
      const shown: PicoRow[] = [...rows.values()].sort((a, b) => a.y - b.y).map((row) => ({ legs: row.legs, label: row.names.join("/"), y: row.y - top }));
      const made = pico({ at: [dx, top], height, rows: shown, width: boardWidth });
      made.node.attrs["data-id"] = board.part.id;
      partNodes.push(made.node);
      const bounds: Bounds = [dx, top, dx + boardWidth, top + height];
      symbols.push({ id: board.part.id, kind: "pico", symbol: "pico", bounds, words: [], pins: made.pins, shorted: false, column: -1 });
      boxes.push([bounds[0], bounds[1], bounds[2] + stubLength, bounds[3]]);
      reach(board.part.id, bounds);
    }

    const dots = junctions(wires);
    for (const made of wires) for (const q of made.points) boxes.push([q[0], q[1], q[0], q[1]]);
    for (const q of opens) boxes.push([q[0] - 20, q[1] - 20, q[0] + 20, q[1] + 20]);
    const box = spread(boxes);
    return {
      width: Math.ceil(box[2] + margin),
      height: Math.ceil(box[3] + margin),
      nodes: [...wires.map((made) => made.node), ...dots.map((made) => made.node), ...partNodes, ...openNodes],
      hits,
      symbols,
      wires: wires.map((made, at) => ({ net: wireNets[at] as number, points: made.points })),
      dots: dots.map((made) => made.pins.at as Spot),
      grounds,
      opens,
      rails: { plus: plusNet, ground: groundNet },
      box,
    };
  };
  const rough = draw(0, 0);
  const { box: _box, ...made } = draw(Math.round(margin - rough.box[0]), Math.round(margin - rough.box[1]));
  void _box;
  if (!ordered && !strict && [...directs.keys()].some((net) => picoNets.has(net))) return plan(circuit, live, true);
  return made;
}
