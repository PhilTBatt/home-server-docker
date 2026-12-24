import { catalogue, picoPins, type Kind } from "./model.js";

export type Spot = [number, number];
export type Bounds = [number, number, number, number];
export type SymbolNode = { tag: string; attrs: Record<string, string | number>; kids: SymbolNode[]; text: string | null };
export type Drawn = { kind: string; pins: Record<string, Spot>; node: SymbolNode };
export type Wired = { kind: "wire"; points: Spot[]; node: SymbolNode };
export type Worded = { kind: "label"; node: SymbolNode };
export type PartOptions = { at: Spot; turn?: number; color?: string; label?: string | number };
export type TextOptions = { size?: number; color?: string; anchor?: string };
export type ChipPin = { key: string; label: string };
export type ChipOptions = { at: Spot; name: string; top: ChipPin; bottom: ChipPin; sides: readonly ChipPin[]; color?: string; least?: number };
export type PicoRow = { legs: readonly string[]; label: string; y: number };
export type PicoOptions = { at: Spot; height: number; rows: readonly PicoRow[]; color?: string; width?: number };

type Placer = (u: number, v: number) => Spot;
type Extra = Record<string, string | number>;

export const ink = "#e4ecf5";
export const warning = "#ffb454";
export const lights: Readonly<Record<string, string>> = { red: "#ff5a52", yellow: "#ffd23f", green: "#3ddc84", blue: "#4da3ff", white: "#ffffff" };
export const picoWidth = 150;
export const stubLength = 20;
export const picoText = 20;

const measured = "0123456789 !\"#$%&'()*+,-./:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~Ωµ×°–·";
const widths = [64, 58, 61, 62, 65, 61, 63, 58, 62, 63, 29, 29, 47, 65, 65, 99, 73, 30, 37, 37, 56, 67, 29, 46, 29, 42, 29, 31, 67, 67, 67, 56, 102, 69, 67, 74, 73, 67, 62, 78, 75, 28, 58, 68, 57, 91, 76, 78, 67, 78, 73, 67, 65, 75, 69, 99, 69, 68, 63, 37, 42, 37, 58, 56, 34, 57, 62, 58, 62, 59, 38, 62, 62, 26, 26, 55, 26, 93, 62, 61, 62, 62, 41, 53, 36, 62, 57, 82, 55, 57, 56, 43, 55, 43, 69, 79, 62, 67, 46, 66, 34];

export function textWidth(words: string | number, size: number): number {
  let total = 0;
  for (const ch of String(words)) {
    const at = measured.indexOf(ch);
    total += at < 0 ? 100 : (widths[at] as number);
  }
  return (total * size) / 100;
}

const turns: Record<number, Spot> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], 270: [0, -1] };
const round = (n: number): number => Math.round(n * 100) / 100 + 0;

function placer(at: Spot, turn: number): Placer {
  const [c, s] = turns[turn] ?? (turns[0] as Spot);
  return (u, v) => [round(at[0] + u * c - v * s), round(at[1] + u * s + v * c)];
}

function node(tag: string, attrs: Extra, kids: SymbolNode[] = [], text: string | null = null): SymbolNode {
  return { tag, attrs, kids, text };
}

function trace(p: Placer, pts: readonly Spot[]): string {
  return pts.map((q, i) => (i ? "L" : "M") + p(q[0], q[1]).join(" ")).join(" ");
}

function strokes(p: Placer, runs: readonly (readonly Spot[])[], extra: Extra = {}): SymbolNode {
  return node("path", { d: runs.map((run) => trace(p, run)).join(" "), ...extra });
}

function shut(p: Placer, pts: readonly Spot[], extra: Extra = {}): SymbolNode {
  return node("path", { d: trace(p, pts) + " Z", ...extra });
}

function blob(p: Placer, pts: readonly Spot[], color: string): SymbolNode {
  return node("polygon", { points: pts.map((q) => p(q[0], q[1]).join(",")).join(" "), fill: color, stroke: "none" });
}

function plus(p: Placer, u: number, v: number): SymbolNode {
  return strokes(p, [[[u - 6, v], [u + 6, v]], [[u, v - 6], [u, v + 6]]], { "stroke-width": 3 });
}

function head(p: Placer, from: Spot, to: Spot, color: string): SymbolNode {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const len = Math.hypot(dx, dy);
  const [ux, uy] = [dx / len, dy / len];
  return blob(p, [to, [to[0] - 10 * ux - 5 * uy, to[1] - 10 * uy + 5 * ux], [to[0] - 10 * ux + 5 * uy, to[1] - 10 * uy - 5 * ux]], color);
}

function text(at: Spot, words: string | number, { size = 22, color = ink, anchor = "middle" }: TextOptions = {}): SymbolNode {
  return node("text", { x: at[0], y: at[1], fill: color, stroke: "none", "font-size": size, "font-family": "system-ui, sans-serif", "text-anchor": anchor, "dominant-baseline": "middle" }, [], String(words));
}

function side(p: Placer, center: Spot, spot: Spot, words: string | number, color: string): SymbolNode {
  const c = p(center[0], center[1]);
  const at = p(spot[0], spot[1]);
  return text(at, words, { color, anchor: at[0] > c[0] + 1 ? "start" : at[0] < c[0] - 1 ? "end" : "middle" });
}

function part(kind: string, o: PartOptions, kids: (p: Placer, color: string) => SymbolNode[], pins: Record<string, Spot>, center: Spot, spot: Spot | null): Drawn {
  const color = o.color ?? ink;
  const p = placer(o.at, o.turn ?? 0);
  const all = kids(p, color);
  if (o.label !== undefined && spot) all.push(side(p, center, spot, o.label, color));
  const at: Record<string, Spot> = {};
  for (const [name, q] of Object.entries(pins)) at[name] = p(q[0], q[1]);
  return { kind, pins: at, node: node("g", { "data-part": kind, stroke: color, fill: "none", "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, all) };
}

function ring(p: Placer, u: number, v: number, r: number, extra: Extra = {}): SymbolNode {
  const [cx, cy] = p(u, v);
  return node("circle", { cx, cy, r, ...extra });
}

const two: Record<string, Spot> = { a: [0, 0], b: [80, 0] };

export function resistor(o: PartOptions): Drawn {
  return part("resistor", o, (p) => [strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]]]), shut(p, [[24, -10], [56, -10], [56, 10], [24, 10]])], two, [40, 0], [40, -32]);
}

export function led(o: PartOptions & { light?: string }): Drawn {
  return part(
    "led",
    o,
    (p, color) => [
      node("circle", { "data-role": "light", cx: p(40, 0)[0], cy: p(40, 0)[1], r: 24, fill: o.light ?? color, stroke: "none", opacity: 0 }),
      strokes(p, [[[0, 0], [28, 0]], [[52, 0], [80, 0]], [[52, -14], [52, 14]], [[36, -20], [46, -30]], [[46, -16], [56, -26]]]),
      shut(p, [[28, -14], [28, 14], [52, 0]]),
      head(p, [36, -20], [50, -34], color),
      head(p, [46, -16], [60, -30], color),
    ],
    { a: [0, 0], k: [80, 0] },
    [40, 0],
    [40, 36],
  );
}

export function battery(o: PartOptions): Drawn {
  return part(
    "battery",
    o,
    (p) => [strokes(p, [[[0, 0], [36, 0]], [[44, 0], [80, 0]], [[36, -22], [36, 22]]]), strokes(p, [[[44, -11], [44, 11]]], { "stroke-width": 8, "stroke-linecap": "butt" }), plus(p, 24, -20)],
    { p: [0, 0], n: [80, 0] },
    [40, 0],
    [40, 38],
  );
}

export function toggle(o: PartOptions & { closed?: boolean }): Drawn {
  return part(
    "switch",
    o,
    (p, color) => [
      strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]], [[24, 0], o.closed ? [56, 0] : [54, -20]]]),
      node("circle", { cx: p(24, 0)[0], cy: p(24, 0)[1], r: 5, fill: color }),
      node("circle", { cx: p(56, 0)[0], cy: p(56, 0)[1], r: 5, fill: color }),
    ],
    two,
    [40, 0],
    [40, -38],
  );
}

export function capacitor(o: PartOptions & { polar?: boolean }): Drawn {
  return part("capacitor", o, (p) => [strokes(p, [[[0, 0], [36, 0]], [[44, 0], [80, 0]], [[36, -20], [36, 20]], [[44, -20], [44, 20]]]), ...(o.polar ? [plus(p, 24, -20)] : [])], two, [40, 0], [40, 38]);
}

export function transistor(o: PartOptions): Drawn {
  return part(
    "transistor",
    o,
    (p, color) => [
      node("circle", { cx: p(4, 0)[0], cy: p(4, 0)[1], r: 32 }),
      strokes(p, [[[-48, 0], [-12, 0]], [[-12, -8], [16, -26], [16, -48]], [[-12, 8], [16, 26], [16, 48]]]),
      strokes(p, [[[-12, -18], [-12, 18]]], { "stroke-width": 6 }),
      head(p, [-12, 8], [12, 23.4], color),
      text(p(-32, -18), "B", { size: 20, color }),
      text(p(34, -40), "C", { size: 20, color }),
      text(p(34, 40), "E", { size: 20, color }),
    ],
    { b: [-48, 0], c: [16, -48], e: [16, 48] },
    [4, 0],
    [60, 0],
  );
}

export function ground(o: PartOptions): Drawn {
  return part("ground", { turn: 90, ...o }, (p) => [strokes(p, [[[0, 0], [18, 0]], [[18, -18], [18, 18]], [[26, -11], [26, 11]], [[34, -4], [34, 4]]])], { g: [0, 0] }, [0, 0], null);
}

function route(points: readonly Spot[], first?: string): Spot[] {
  const out: Spot[] = [points[0] as Spot];
  for (const to of points.slice(1)) {
    const from = out[out.length - 1] as Spot;
    if (from[0] !== to[0] && from[1] !== to[1]) out.push(first === "v" ? [from[0], to[1]] : [to[0], from[1]]);
    out.push(to);
  }
  return out
    .filter((q, i) => {
      if (i === 0) return true;
      const prev = out[i - 1] as Spot;
      return q[0] !== prev[0] || q[1] !== prev[1];
    })
    .filter((q, i, all) => {
      if (i === 0 || i === all.length - 1) return true;
      const before = all[i - 1] as Spot;
      const after = all[i + 1] as Spot;
      return !((before[0] === q[0] && q[0] === after[0]) || (before[1] === q[1] && q[1] === after[1]));
    });
}

export function wire(points: readonly Spot[], o: { first?: string; color?: string } = {}): Wired {
  const path = route(
    points.map((q): Spot => [round(q[0]), round(q[1])]),
    o.first,
  );
  const color = o.color ?? ink;
  return { kind: "wire", points: path, node: node("path", { d: path.map((q, i) => (i ? "L" : "M") + q.join(" ")).join(" "), fill: "none", stroke: color, "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }) };
}

export function dot(at: Spot, o: { color?: string } = {}): Drawn {
  return { kind: "dot", pins: { at }, node: node("circle", { cx: at[0], cy: at[1], r: 7, fill: o.color ?? ink }) };
}

function inside(q: Spot, a: Spot, b: Spot): boolean {
  return (a[0] === b[0] && q[0] === a[0] && q[1] > Math.min(a[1], b[1]) && q[1] < Math.max(a[1], b[1])) || (a[1] === b[1] && q[1] === a[1] && q[0] > Math.min(a[0], b[0]) && q[0] < Math.max(a[0], b[0]));
}

export function junctions(wires: readonly { points: Spot[] }[], o: { color?: string } = {}): Drawn[] {
  const ends = new Map<string, { q: Spot; n: number }>();
  for (const w of wires) for (const q of [w.points[0] as Spot, w.points[w.points.length - 1] as Spot]) ends.set(q.join(","), { q, n: (ends.get(q.join(","))?.n ?? 0) + 1 });
  const found: Drawn[] = [];
  for (const { q, n } of ends.values()) {
    const crossed = wires.some((w) => w.points.some((a, i) => i > 0 && inside(q, w.points[i - 1] as Spot, a)) || w.points.slice(1, -1).some((c) => c[0] === q[0] && c[1] === q[1]));
    if (n >= 3 || crossed) found.push(dot(q, o));
  }
  return found;
}

export function label(at: Spot, words: string | number, o: TextOptions = {}): Worded {
  return { kind: "label", node: text(at, words, o) };
}

export function diode(o: PartOptions): Drawn {
  return part("diode", o, (p) => [strokes(p, [[[0, 0], [28, 0]], [[52, 0], [80, 0]], [[52, -14], [52, 14]]]), shut(p, [[28, -14], [28, 14], [52, 0]])], { a: [0, 0], k: [80, 0] }, [40, 0], [40, -32]);
}

export function pot(o: PartOptions): Drawn {
  return part(
    "pot",
    o,
    (p, color) => [strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]], [[40, -40], [40, -20]]]), shut(p, [[24, -10], [56, -10], [56, 10], [24, 10]]), head(p, [40, -40], [40, -11], color)],
    { a: [0, 0], w: [40, -40], b: [80, 0] },
    [40, 0],
    [40, 32],
  );
}

export function button(o: PartOptions & { pressed?: boolean }): Drawn {
  const bar = o.pressed ? -6 : -16;
  return part(
    "button",
    o,
    (p, color) => [
      strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]], [[20, bar], [60, bar]], [[40, bar], [40, bar - 14]]]),
      ring(p, 24, 0, 5, { fill: color }),
      ring(p, 56, 0, 5, { fill: color }),
    ],
    two,
    [40, 0],
    [40, 30],
  );
}

export function spdt(o: PartOptions & { set?: number }): Drawn {
  return part(
    "spdt",
    o,
    (p, color) => [
      strokes(p, [[[0, 0], [24, 0]], [[56, 20], [80, 20]], [[56, -20], [80, -20]], [[24, 0], [56, o.set === 1 ? -20 : 20]]]),
      ring(p, 24, 0, 5, { fill: color }),
      ring(p, 56, 20, 5, { fill: color }),
      ring(p, 56, -20, 5, { fill: color }),
    ],
    { c: [0, 0], a: [80, 20], b: [80, -20] },
    [40, 0],
    [36, -46],
  );
}

export function mosfet(o: PartOptions): Drawn {
  return part(
    "mosfet",
    o,
    (p, color) => [
      ring(p, 4, 0, 32),
      strokes(p, [[[-48, 0], [-18, 0]], [[-18, -16], [-18, 16]], [[-8, -18], [16, -18], [16, -48]], [[-8, 18], [16, 18], [16, 48]], [[-8, 0], [16, 0], [16, 18]]]),
      strokes(p, [[[-8, -24], [-8, -12]], [[-8, -6], [-8, 6]], [[-8, 12], [-8, 24]]]),
      head(p, [16, 0], [-6, 0], color),
      text(p(-32, -18), "G", { size: 20, color }),
      text(p(34, -40), "D", { size: 20, color }),
      text(p(34, 40), "S", { size: 20, color }),
    ],
    { g: [-48, 0], d: [16, -48], s: [16, 48] },
    [4, 0],
    [60, 0],
  );
}

export function motor(o: PartOptions): Drawn {
  return part("motor", o, (p, color) => [ring(p, 40, 0, 22), strokes(p, [[[0, 0], [18, 0]], [[62, 0], [80, 0]]]), text(p(40, 0), "M", { color })], { p: [0, 0], n: [80, 0] }, [40, 0], [40, -40]);
}

export function buzzer(o: PartOptions): Drawn {
  const dome: Spot[] = Array.from({ length: 13 }, (_, i): Spot => [40 - 22 * Math.cos((Math.PI * i) / 12), -6 - 22 * Math.sin((Math.PI * i) / 12)]);
  return part("buzzer", o, (p) => [strokes(p, [[[0, 0], [30, 0], [30, -6]], [[80, 0], [50, 0], [50, -6]]]), shut(p, dome), plus(p, 8, -14)], { p: [0, 0], n: [80, 0] }, [40, 0], [40, 28]);
}

export function ldr(o: PartOptions): Drawn {
  return part(
    "ldr",
    o,
    (p, color) => [
      ring(p, 40, 0, 28),
      strokes(p, [[[0, 0], [24, 0]], [[56, 0], [80, 0]], [[50, -56], [44, -44]], [[66, -50], [60, -38]]]),
      shut(p, [[24, -10], [56, -10], [56, 10], [24, 10]]),
      head(p, [50, -56], [40, -36], color),
      head(p, [66, -50], [56, -30], color),
    ],
    two,
    [40, 0],
    [40, 44],
  );
}

export function supply(o: PartOptions): Drawn {
  return part(
    "supply",
    o,
    (p, color) => [strokes(p, [[[0, 0], [14, 0]], [[66, 0], [80, 0]]]), shut(p, [[14, -24], [66, -24], [66, 24], [14, 24]]), plus(p, 4, -14), text(p(40, 0), "5 V", { size: 20, color })],
    { p: [0, 0], n: [80, 0] },
    [40, 0],
    [40, 40],
  );
}

export function open(at: Spot, toward: Spot, o: { color?: string } = {}): { kind: "open"; node: SymbolNode } {
  const color = o.color ?? ink;
  const p = placer(at, 0);
  return {
    kind: "open",
    node: node("g", { "data-part": "open", stroke: color, fill: "none", "stroke-width": 3, "stroke-linecap": "round" }, [
      strokes(p, [[[0, 0], [toward[0] * 9, toward[1] * 9]]]),
      ring(p, toward[0] * 14, toward[1] * 14, 5),
    ]),
  };
}

function chipShape(o: ChipOptions): { width: number; height: number; left: number; top: number } {
  const width = Math.max(o.least ?? 120, Math.ceil(textWidth(o.name, 20)) + 28);
  const rows = o.sides.length;
  const height = 70 + 28 * Math.max(0, rows - 1) + (rows > 0 ? 14 : 0) + 34;
  return { width, height, left: round(o.at[0] - width / 2), top: o.at[1] + stubLength };
}

export function chipBounds(o: ChipOptions): Bounds {
  const { width, height, left, top } = chipShape(o);
  return [left, top, left + width, top + height];
}

function chip(kind: string, o: ChipOptions): Drawn {
  const color = o.color ?? ink;
  const { width, height, left, top } = chipShape(o);
  const p = placer([0, 0], 0);
  const bottom = top + height;
  const x = o.at[0];
  const pins: Record<string, Spot> = { [o.top.key]: [x, o.at[1]], [o.bottom.key]: [x, bottom + stubLength] };
  const kids: SymbolNode[] = [
    shut(p, [[left, top], [left + width, top], [left + width, bottom], [left, bottom]]),
    strokes(p, [[[x, o.at[1]], [x, top]], [[x, bottom], [x, bottom + stubLength]]]),
    text([x, top + 16], o.top.label, { size: 20, color }),
    text([x, top + 44], o.name, { size: 20, color }),
    text([x, bottom - 16], o.bottom.label, { size: 20, color }),
  ];
  o.sides.forEach((pin, index) => {
    const y = top + 72 + 28 * index;
    pins[pin.key] = [left - stubLength, y];
    kids.push(strokes(p, [[[left - stubLength, y], [left, y]]]), text([left + 8, y], pin.label, { size: 20, color, anchor: "start" }));
  });
  return { kind, pins, node: node("g", { "data-part": kind, stroke: color, fill: "none", "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, kids) };
}

export const stripWords: Readonly<Record<string, string>> = { v: "5V", d: "DIN", g: "GND" };

export function stripChip(at: Spot, count: number, color?: string): ChipOptions {
  return { at, name: `LED strip ×${count}`, top: { key: "v", label: "5V" }, bottom: { key: "g", label: "GND" }, sides: [{ key: "d", label: "DIN" }], ...(color === undefined ? {} : { color }) };
}

export function imuChip(at: Spot, shown: readonly string[] = [], color?: string): ChipOptions {
  const sides = catalogue.imu.legs.filter((leg) => leg !== "vcc" && leg !== "gnd" && (leg === "scl" || leg === "sda" || shown.includes(leg)));
  return { at, name: "MPU-6050", top: { key: "vcc", label: "VCC" }, bottom: { key: "gnd", label: "GND" }, sides: sides.map((leg) => ({ key: leg, label: leg.toUpperCase() })), ...(color === undefined ? {} : { color }) };
}

export const breakoutChips: Readonly<Record<string, { name: string; top: string; always: readonly string[]; least?: number }>> = {
  sht: { name: "SHT40", top: "vin", always: ["scl", "sda"], least: 84 },
  lux: { name: "Light", top: "vin", always: ["scl", "sda"], least: 84 },
  pir: { name: "PIR", top: "vcc", always: ["out"], least: 64 },
  bme: { name: "BME280", top: "vcc", always: ["scl", "sda"], least: 84 },
  veml: { name: "VEML7700", top: "vin", always: ["scl", "sda"], least: 84 },
  oled: { name: "OLED", top: "vcc", always: ["scl", "sda"], least: 84 },
  dial: { name: "Dial", top: "3v3", always: ["scl", "sda"], least: 84 },
};

export function breakoutChip(kind: "sht" | "lux" | "pir", at: Spot, shown: readonly string[] = [], color?: string): ChipOptions {
  const facts = breakoutChips[kind] as { name: string; top: string; always: readonly string[]; least?: number };
  const sides = catalogue[kind].legs.filter((leg) => leg !== facts.top && leg !== "gnd" && (facts.always.includes(leg) || shown.includes(leg)));
  return { at, name: facts.name, top: { key: facts.top, label: facts.top.toUpperCase() }, bottom: { key: "gnd", label: "GND" }, sides: sides.map((leg) => ({ key: leg, label: leg.toUpperCase() })), ...(facts.least === undefined ? {} : { least: facts.least }), ...(color === undefined ? {} : { color }) };
}

export function strip(o: { at: Spot; count?: number; color?: string }): Drawn {
  return chip("strip", stripChip(o.at, o.count ?? 8, o.color));
}

export function imu(o: { at: Spot; shown?: readonly string[]; color?: string }): Drawn {
  return chip("imu", imuChip(o.at, o.shown, o.color));
}

export function picoWord(leg: string): string {
  const pin = picoPins[Number(leg.slice(1)) - 1];
  if (pin === undefined) return leg;
  return pin.name === "3V3(OUT)" ? "3V3" : pin.name;
}

export function pico(o: PicoOptions): Drawn {
  const color = o.color ?? ink;
  const p = placer([0, 0], 0);
  const [x, y] = o.at;
  const width = o.width ?? picoWidth;
  const right = x + width;
  const pins: Record<string, Spot> = {};
  const kids: SymbolNode[] = [shut(p, [[x, y], [right, y], [right, y + o.height], [x, y + o.height]]), text([x + width / 2, y + 24], "Pico", { color })];
  const seen = new Set<number>();
  for (const row of o.rows) {
    const at: Spot = [right + stubLength, round(y + row.y)];
    for (const leg of row.legs) pins[leg] = at;
    if (seen.has(at[1])) continue;
    seen.add(at[1]);
    kids.push(strokes(p, [[[right, at[1]], at]]), text([right - 8, at[1]], row.label, { size: picoText, color, anchor: "end" }));
  }
  return { kind: "pico", pins, node: node("g", { "data-part": "pico", stroke: color, fill: "none", "stroke-width": 4, "stroke-linecap": "round", "stroke-linejoin": "round" }, kids) };
}

export const extents: Readonly<Record<string, Bounds>> = {
  resistor: [0, -12, 80, 12],
  led: [0, -36, 80, 24],
  battery: [0, -28, 80, 24],
  switch: [0, -24, 80, 8],
  capacitor: [0, -28, 80, 22],
  transistor: [-48, -48, 44, 48],
  ground: [0, -18, 34, 18],
  diode: [0, -16, 80, 16],
  pot: [0, -40, 80, 12],
  button: [0, -32, 80, 8],
  spdt: [0, -26, 80, 26],
  mosfet: [-48, -48, 44, 48],
  motor: [0, -24, 80, 24],
  buzzer: [0, -30, 80, 4],
  ldr: [0, -58, 80, 30],
  supply: [0, -26, 80, 26],
};

export function boundsOf(name: string, at: Spot, turn = 0): Bounds {
  const local = extents[name];
  if (local === undefined) return [at[0], at[1], at[0], at[1]];
  const p = placer(at, turn);
  const a = p(local[0], local[1]);
  const b = p(local[2], local[3]);
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

export type KindOptions = {
  at: Spot;
  turn?: number;
  label?: string;
  color?: string;
  value?: number;
  colour?: string;
  set?: number;
  count?: number;
  pressed?: boolean;
  shown?: readonly string[];
  simple?: "a" | "b";
};

export function beamChip(at: Spot, set: number, color?: string): ChipOptions {
  return { at, name: set === 1 ? "Beam clear" : "Beam broken", top: { key: "vcc", label: "V+" }, bottom: { key: "gnd", label: "GND" }, sides: [{ key: "led", label: "LED+" }, { key: "ledgnd", label: "LED−" }, { key: "out", label: "OUT" }], ...(color === undefined ? {} : { color }) };
}

const kitChips: Readonly<Record<string, { name: string; top: [string, string]; bottom: [string, string]; sides: readonly [string, string][] }>> = {
  joystick: { name: "Joystick", top: ["vcc", "+5V"], bottom: ["gnd", "GND"], sides: [["vrx", "VRx"], ["vry", "VRy"], ["sw", "SW"]] },
  keypad: { name: "Keypad", top: ["r1", "R1"], bottom: ["c4", "C4"], sides: [["r2", "R2"], ["r3", "R3"], ["r4", "R4"], ["c1", "C1"], ["c2", "C2"], ["c3", "C3"]] },
  lcd: { name: "LCD", top: ["vdd", "VDD"], bottom: ["vss", "VSS"], sides: [["v0", "V0"], ["rs", "RS"], ["rw", "RW"], ["e", "E"], ["d0", "D0"], ["d1", "D1"], ["d2", "D2"], ["d3", "D3"], ["d4", "D4"], ["d5", "D5"], ["d6", "D6"], ["d7", "D7"], ["a", "A"], ["k", "K"]] },
  servo: { name: "Servo", top: ["v", "5V"], bottom: ["gnd", "GND"], sides: [["sig", "SIG"]] },
  sonar: { name: "HC-SR04", top: ["vcc", "VCC"], bottom: ["gnd", "GND"], sides: [["trig", "TRIG"], ["echo", "ECHO"]] },
};

const kitSpare: readonly string[] = ["d0", "d1", "d2", "d3"];

export function kitChip(kind: string, at: Spot, shown?: readonly string[], color?: string): ChipOptions | null {
  const facts = kitChips[kind];
  if (facts === undefined) return null;
  const sides = facts.sides.filter(([key]) => kind !== "lcd" || shown === undefined || !kitSpare.includes(key) || shown.includes(key));
  return { at, name: facts.name, top: { key: facts.top[0], label: facts.top[1] }, bottom: { key: facts.bottom[0], label: facts.bottom[1] }, sides: sides.map(([key, label]) => ({ key, label })), least: kind === "lcd" ? 64 : 84, ...(color === undefined ? {} : { color }) };
}

export type KindSymbol = { symbol: string; drawn: Drawn; pins: Record<string, Spot>; bounds: Bounds };

export const symbolNames: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "supply",
  resistor: "resistor",
  pot: "pot",
  led: "led",
  capacitor: "capacitor",
  button: "button",
  switch: "spdt",
  diode: "diode",
  npn: "transistor",
  nmos: "mosfet",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "ldr",
  pico: "pico",
  strip: "strip",
  imu: "imu",
  sht: "sht",
  lux: "lux",
  pir: "pir",
  joystick: "joystick",
  keypad: "keypad",
  lcd: "lcd",
  servo: "servo",
  sonar: "sonar",
  reed: "switch",
  beam: "beam",
  bme: "bme",
  veml: "veml",
  oled: "oled",
  dial: "dial",
};

function basics(o: KindOptions): PartOptions {
  return { at: o.at, ...(o.turn === undefined ? {} : { turn: o.turn }), ...(o.label === undefined ? {} : { label: o.label }), ...(o.color === undefined ? {} : { color: o.color }) };
}

export function symbolFor(kind: Kind, o: KindOptions): KindSymbol {
  const base = basics(o);
  const turn = o.turn ?? 0;
  const plain = (symbol: string, drawn: Drawn, pins: Record<string, Spot> = drawn.pins): KindSymbol => ({ symbol, drawn, pins, bounds: boundsOf(symbol, o.at, turn) });
  if (kind === "battery") return plain("battery", battery(base));
  if (kind === "supply") return plain("supply", supply(base));
  if (kind === "resistor") return plain("resistor", resistor(base));
  if (kind === "pot") return plain("pot", pot(base));
  if (kind === "led") return plain("led", led({ ...base, ...(o.colour !== undefined && lights[o.colour] !== undefined ? { light: lights[o.colour] as string } : {}) }));
  if (kind === "capacitor") {
    const drawn = capacitor({ ...base, polar: (o.value ?? 0) >= 1e-6 });
    return plain("capacitor", drawn, { p: drawn.pins.a as Spot, n: drawn.pins.b as Spot });
  }
  if (kind === "button") {
    const drawn = button({ ...base, pressed: o.pressed === true });
    return plain("button", drawn, { a1: drawn.pins.a as Spot, b1: drawn.pins.a as Spot, a2: drawn.pins.b as Spot, b2: drawn.pins.b as Spot });
  }
  if (kind === "switch") {
    if (o.simple !== undefined) {
      const drawn = toggle({ ...base, closed: (o.set === 1) === (o.simple === "b") });
      return plain("switch", drawn, { c: drawn.pins.a as Spot, [o.simple]: drawn.pins.b as Spot });
    }
    return plain("spdt", spdt({ ...base, set: o.set ?? 0 }));
  }
  if (kind === "diode") return plain("diode", diode(base));
  if (kind === "npn") return plain("transistor", transistor(base));
  if (kind === "nmos") return plain("mosfet", mosfet(base));
  if (kind === "motor") return plain("motor", motor(base));
  if (kind === "buzzer") return plain("buzzer", buzzer(base));
  if (kind === "ldr") return plain("ldr", ldr(base));
  if (kind === "strip") {
    const options = stripChip(o.at, o.count ?? 8, o.color);
    const drawn = chip("strip", options);
    return { symbol: "strip", drawn, pins: drawn.pins, bounds: chipBounds(options) };
  }
  const kit = kitChip(kind, o.at, o.shown, o.color);
  if (kit !== null) {
    const drawn = chip(kind, kit);
    return { symbol: kind, drawn, pins: drawn.pins, bounds: chipBounds(kit) };
  }
  if (kind === "reed") return plain("switch", toggle({ ...base, closed: o.set === 1 }));
  if (kind === "beam") {
    const options = beamChip(o.at, o.set ?? 1, o.color);
    const drawn = chip("beam", options);
    return { symbol: "beam", drawn, pins: drawn.pins, bounds: chipBounds(options) };
  }
  if (kind === "sht" || kind === "lux" || kind === "pir") {
    const options = breakoutChip(kind, o.at, o.shown ?? catalogue[kind].legs, o.color);
    const drawn = chip(kind, options);
    return { symbol: kind, drawn, pins: drawn.pins, bounds: chipBounds(options) };
  }
  if (kind === "bme" || kind === "veml" || kind === "oled" || kind === "dial") {
    const options = breakoutChip(kind as "sht", o.at, o.shown ?? catalogue[kind].legs, o.color);
    const drawn = chip(kind, options);
    return { symbol: kind, drawn, pins: drawn.pins, bounds: chipBounds(options) };
  }
  if (kind === "imu") {
    const options = imuChip(o.at, o.shown ?? catalogue.imu.legs, o.color);
    const drawn = chip("imu", options);
    return { symbol: "imu", drawn, pins: drawn.pins, bounds: chipBounds(options) };
  }
  const legs = o.shown ?? catalogue.pico.legs;
  const drawn = pico({ at: o.at, height: 56 + 28 * legs.length + 2, rows: legs.map((leg, index) => ({ legs: [leg], label: picoWord(leg), y: 56 + 28 * index })), ...(o.color === undefined ? {} : { color: o.color }) });
  return { symbol: "pico", drawn, pins: drawn.pins, bounds: [o.at[0], o.at[1], o.at[0] + picoWidth, o.at[1] + 56 + 28 * legs.length + 2] };
}

export const circuit = { resistor, led, battery, switch: toggle, capacitor, transistor, ground, wire, junctions, dot, label };
