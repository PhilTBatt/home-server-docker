export const circuitVersion = 1;

export const limits: { parts: 60; wires: 160; codeChars: 12000; jsonBytes: 65536 } = {
  parts: 60,
  wires: 160,
  codeChars: 12000,
  jsonBytes: 65536,
};

export type Board = "half" | "full";
export type Hole = string;
export type Kind =
  | "battery"
  | "supply"
  | "resistor"
  | "pot"
  | "led"
  | "capacitor"
  | "button"
  | "switch"
  | "diode"
  | "npn"
  | "nmos"
  | "motor"
  | "buzzer"
  | "ldr"
  | "pico"
  | "strip"
  | "imu"
  | "sht"
  | "lux"
  | "pir"
  | "joystick"
  | "keypad"
  | "lcd"
  | "servo"
  | "sonar"
  | "reed"
  | "beam"
  | "bme"
  | "veml"
  | "oled"
  | "dial";
export type WireColour = "red" | "black" | "blue" | "green" | "yellow" | "orange" | "white" | "purple";
export type LedColour = "red" | "yellow" | "green" | "blue" | "white";
export type Field = "value" | "colour" | "set" | "count";
export type Footprint = "flex" | "lead" | "row" | "button" | "dip";
export type Turn = 0 | 1 | 2 | 3;
export type Wire = { id: string; from: Hole; to: Hole; colour: WireColour };
export type Part = {
  id: string;
  kind: Kind;
  at: Hole[];
  value?: number;
  colour?: LedColour;
  set?: number;
  count?: number;
};
export type Circuit = { v: 1; board: Board; parts: Part[]; wires: Wire[]; code: string };
export type Fields = { value?: number; colour?: LedColour; set?: number; count?: number };
export type CatalogueEntry = {
  prefix: string;
  name: string;
  legs: readonly string[];
  footprint: Footprint;
  fields: readonly Field[];
  defaults: Fields;
  values?: readonly number[];
  range?: readonly [number, number];
};

export const kinds: readonly Kind[] = [
  "battery",
  "supply",
  "resistor",
  "pot",
  "led",
  "capacitor",
  "button",
  "switch",
  "diode",
  "npn",
  "nmos",
  "motor",
  "buzzer",
  "ldr",
  "pico",
  "strip",
  "imu",
  "sht",
  "lux",
  "pir",
  "joystick",
  "keypad",
  "lcd",
  "servo",
  "sonar",
  "reed",
  "beam",
  "bme",
  "veml",
  "oled",
  "dial",
];

export const wireColours: readonly WireColour[] = ["red", "black", "blue", "green", "yellow", "orange", "white", "purple"];
export const ledColours: readonly LedColour[] = ["red", "yellow", "green", "blue", "white"];

const picoLegs: readonly string[] = Array.from({ length: 40 }, (_, index) => `p${index + 1}`);

export const catalogue: Readonly<Record<Kind, CatalogueEntry>> = {
  battery: { prefix: "bat", name: "Battery", legs: ["p", "n"], footprint: "lead", fields: ["value"], defaults: { value: 9 }, values: [3, 4.5, 6, 9] },
  supply: { prefix: "usb", name: "USB 5 V supply", legs: ["p", "n"], footprint: "lead", fields: ["value"], defaults: { value: 1 }, values: [0.5, 1, 2, 3] },
  resistor: { prefix: "r", name: "Resistor", legs: ["a", "b"], footprint: "flex", fields: ["value"], defaults: { value: 330 }, range: [1, 10e6] },
  pot: { prefix: "pot", name: "Potentiometer", legs: ["a", "w", "b"], footprint: "row", fields: ["value", "set"], defaults: { value: 10000, set: 0.5 }, range: [100, 1e6] },
  led: { prefix: "led", name: "LED", legs: ["a", "k"], footprint: "flex", fields: ["colour"], defaults: { colour: "red" } },
  capacitor: { prefix: "c", name: "Capacitor", legs: ["p", "n"], footprint: "flex", fields: ["value"], defaults: { value: 1e-5 }, range: [1e-11, 4.7e-3] },
  button: { prefix: "btn", name: "Button", legs: ["a1", "a2", "b1", "b2"], footprint: "button", fields: [], defaults: {} },
  switch: { prefix: "sw", name: "Slide switch", legs: ["a", "c", "b"], footprint: "row", fields: ["set"], defaults: { set: 0 } },
  diode: { prefix: "d", name: "Diode (1N4148)", legs: ["a", "k"], footprint: "flex", fields: [], defaults: {} },
  npn: { prefix: "q", name: "NPN transistor (PN2222A)", legs: ["e", "b", "c"], footprint: "row", fields: [], defaults: {} },
  nmos: { prefix: "m", name: "N-channel MOSFET (IRLZ44N)", legs: ["g", "d", "s"], footprint: "row", fields: [], defaults: {} },
  motor: { prefix: "mot", name: "DC motor", legs: ["p", "n"], footprint: "lead", fields: [], defaults: {} },
  buzzer: { prefix: "bz", name: "Buzzer", legs: ["p", "n"], footprint: "flex", fields: [], defaults: {} },
  ldr: { prefix: "ldr", name: "Light-dependent resistor", legs: ["a", "b"], footprint: "flex", fields: ["set"], defaults: { set: 0.5 } },
  pico: { prefix: "pico", name: "Raspberry Pi Pico", legs: picoLegs, footprint: "dip", fields: [], defaults: {} },
  strip: { prefix: "px", name: "LED strip (WS2812B)", legs: ["v", "d", "g"], footprint: "lead", fields: ["count"], defaults: { count: 8 } },
  imu: { prefix: "imu", name: "Motion sensor (MPU-6050)", legs: ["vcc", "gnd", "scl", "sda", "xda", "xcl", "ad0", "int"], footprint: "row", fields: [], defaults: {} },
  sht: { prefix: "sht", name: "Temperature and humidity sensor (SHT40)", legs: ["vin", "3vo", "gnd", "scl", "sda"], footprint: "row", fields: ["value", "set"], defaults: { value: 21, set: 0.45 }, range: [-10, 50] },
  lux: { prefix: "lux", name: "Light sensor (BH1750)", legs: ["vin", "3vo", "gnd", "scl", "sda", "addr"], footprint: "row", fields: ["set"], defaults: { set: 0.5 } },
  pir: { prefix: "pir", name: "PIR motion sensor", legs: ["vcc", "out", "gnd"], footprint: "row", fields: ["set"], defaults: { set: 0 } },
  joystick: { prefix: "joy", name: "Joystick (two axes and a press)", legs: ["gnd", "vcc", "vrx", "vry", "sw"], footprint: "lead", fields: ["value", "set"], defaults: { value: 0.5, set: 0.5 }, range: [0, 1] },
  keypad: { prefix: "kp", name: "Keypad (4 by 4 matrix)", legs: ["r1", "r2", "r3", "r4", "c1", "c2", "c3", "c4"], footprint: "lead", fields: [], defaults: {} },
  lcd: { prefix: "lcd", name: "Character screen (LCD1602, 16 pins)", legs: ["vss", "vdd", "v0", "rs", "rw", "e", "d0", "d1", "d2", "d3", "d4", "d5", "d6", "d7", "a", "k"], footprint: "lead", fields: [], defaults: {} },
  servo: { prefix: "srv", name: "Hobby servo (SG90 size)", legs: ["gnd", "v", "sig"], footprint: "lead", fields: [], defaults: {} },
  sonar: { prefix: "dist", name: "Ultrasonic distance sensor (HC-SR04)", legs: ["vcc", "trig", "echo", "gnd"], footprint: "lead", fields: ["value"], defaults: { value: 20 }, range: [2, 400] },
  reed: { prefix: "reed", name: "Door contact (reed switch)", legs: ["a", "b"], footprint: "lead", fields: ["set"], defaults: { set: 1 } },
  beam: { prefix: "beam", name: "Infrared break beam (sender and receiver)", legs: ["led", "ledgnd", "vcc", "out", "gnd"], footprint: "lead", fields: ["set"], defaults: { set: 1 } },
  bme: { prefix: "bme", name: "Temperature, humidity and pressure sensor (BME280)", legs: ["vcc", "gnd", "sda", "scl", "addr", "cs"], footprint: "row", fields: ["value", "set", "count"], defaults: { value: 21, set: 0.45, count: 43 }, range: [-10, 50] },
  veml: { prefix: "veml", name: "Light sensor (VEML7700)", legs: ["vin", "3vo", "gnd", "scl", "sda"], footprint: "row", fields: ["set"], defaults: { set: 0.5 } },
  oled: { prefix: "oled", name: "OLED screen (128 by 64)", legs: ["gnd", "vcc", "scl", "sda"], footprint: "row", fields: ["set"], defaults: { set: 0 } },
  dial: { prefix: "dial", name: "Dial (rotary encoder board)", legs: ["gnd", "3v3", "sda", "scl"], footprint: "row", fields: ["value"], defaults: { value: 48 }, values: [48, 49, 50, 51, 52, 53, 54, 55] },
};

export const oneOnly: readonly Kind[] = ["pico", "sht", "lux"];
export const twoWay: readonly Kind[] = ["switch", "pir", "reed", "beam"];
export const gadgetKinds: readonly Kind[] = ["bme", "veml", "oled", "dial"];
export const eitherChip: readonly Kind[] = ["oled"];
export const pinOrders: Readonly<Partial<Record<Kind, readonly (readonly number[])[]>>> = { oled: [[1, 0, 2, 3], [0, 1, 2, 3]] };

export type PicoPin = { pin: number; name: string; gpio: number | null; role: "gpio" | "gnd" | "power" | "run" | "adcref" };

const picoPinNames: readonly string[] = [
  "GP0", "GP1", "GND", "GP2", "GP3", "GP4", "GP5", "GND", "GP6", "GP7",
  "GP8", "GP9", "GND", "GP10", "GP11", "GP12", "GP13", "GND", "GP14", "GP15",
  "GP16", "GP17", "GND", "GP18", "GP19", "GP20", "GP21", "GND", "GP22", "RUN",
  "GP26", "GP27", "AGND", "GP28", "ADC_VREF", "3V3(OUT)", "3V3_EN", "GND", "VSYS", "VBUS",
];

export const picoPins: readonly PicoPin[] = picoPinNames.map((name, index) => {
  const pin = index + 1;
  if (name.startsWith("GP")) return { pin, name, gpio: Number(name.slice(2)), role: "gpio" as const };
  if (name === "GND" || name === "AGND") return { pin, name, gpio: null, role: "gnd" as const };
  if (name === "RUN") return { pin, name, gpio: null, role: "run" as const };
  if (name === "ADC_VREF") return { pin, name, gpio: null, role: "adcref" as const };
  return { pin, name, gpio: null, role: "power" as const };
});

export type DiodeModel = { is: number; n: number; rs: number };
export type BjtModel = { is: number; bf: number; br: number };
export type MosModel = { vto: number; kp: number; lambda: number };
export type MotorModel = { ohms: number; henries: number; backEmf: number; inertia: number; friction: number };

export const models: {
  readonly led: Readonly<Record<LedColour, DiodeModel>>;
  readonly diode: DiodeModel;
  readonly npn: BjtModel;
  readonly nmos: MosModel;
  readonly motor: MotorModel;
} = {
  led: {
    red: { is: 1.52e-18, n: 2, rs: 4 },
    yellow: { is: 2.199e-19, n: 2, rs: 4 },
    green: { is: 1.877e-18, n: 2.2, rs: 5 },
    blue: { is: 1.084e-18, n: 3.2, rs: 10 },
    white: { is: 8.922e-20, n: 3, rs: 10 },
  },
  diode: { is: 2.52e-9, n: 1.752, rs: 0.568 },
  npn: { is: 1e-14, bf: 200, br: 5 },
  nmos: { vto: 1.5, kp: 11.43, lambda: 0.01 },
  motor: { ohms: 7.5, henries: 0.0015, backEmf: 0.004546, inertia: 2e-7, friction: 2.64e-7 },
};

export const wireOhms = 0.02;
export const contactOhms = 0.05;
export const linkOhms = 0.001;
export const openOhms = 10e6;
export const buzzer: { ohms: number; soundsAbove: number } = { ohms: 200, soundsAbove: 3 };
export const picoElectrics = {
  pinVolts: 3.3,
  pinOhms: 40,
  pullOhms: 60000,
  vbus: { volts: 5, ohms: 0.3, limit: 0.5 },
  out3v3: { volts: 3.3, ohms: 0.2, limit: 0.3 },
} as const;
export const supplyElectrics = { volts: 5, ohms: 0.1 } as const;
export const stripElectrics = { volts: 5, idleAmpsEach: 0.001, fullAmpsEach: 0.06 } as const;
export const imuElectrics = { loadOhms: 825, pullOhms: 4700 } as const;
export const breakoutElectrics = { loadOhms: 10000, pullOhms: 10000, regulatorOhms: 10 } as const;
export const kitElectrics = { stickOhms: 10000, keyOhms: 100, lcdLoadOhms: 3300, lcdLadderOhms: 11000, lcdLightOhms: 250, servoOhms: 500, sonarLoadOhms: 333, sonarOutOhms: 100 } as const;
export const pirElectrics = { loadOhms: 33000, outOhms: 1000 } as const;
export const beamElectrics = { senderOhms: 180, loadOhms: 10000, stageOhms: 10000 } as const;
export const gadgetElectrics: Readonly<Record<string, { power: string; loadOhms: number; pullOhms: number }>> = {
  bme: { power: "vcc", loadOhms: 10000, pullOhms: 10000 },
  veml: { power: "vin", loadOhms: 10000, pullOhms: 10000 },
  oled: { power: "vcc", loadOhms: 330, pullOhms: 4700 },
  dial: { power: "3v3", loadOhms: 2200, pullOhms: 4700 },
};

export function batteryOhms(volts: number): number {
  return volts === 9 ? 1.7 : (volts / 1.5) * 0.15;
}

export function ldrOhms(light: number): number {
  const lux = 0.01 * 10 ** (5 * Math.min(1, Math.max(0, light)));
  return Math.min(1e6, 15000 * (lux / 10) ** -0.7);
}

export function luxOf(light: number): number {
  return Math.round(10 ** (4.5 * Math.min(1, Math.max(0, light)))) - 1;
}

export function humidityOf(set: number): number {
  return Math.round(Math.min(1, Math.max(0, set)) * 100);
}

export function pressureOf(count: number): number {
  return 970 + Math.round(Math.min(60, Math.max(1, count)));
}

const rails: readonly string[] = ["tp", "tn", "bp", "bn"];
const rows: readonly string[] = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
const rowHeights: readonly number[] = [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17];
const holePattern = /^(tp|tn|bp|bn|[a-j])([1-9][0-9]?)$/;
const partIdPattern = /^([a-z]{1,4})[1-9][0-9]{0,2}$/;
const wireIdPattern = /^w[1-9][0-9]{0,2}$/;
const unseenInCode = /(?![\n\t])[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{DI}⠀]/u;

export function columnsOf(board: Board): number {
  return board === "full" ? 63 : 30;
}

function splitHole(hole: Hole): { row: string; column: number } | null {
  const match = typeof hole === "string" ? holePattern.exec(hole) : null;
  if (!match) return null;
  return { row: match[1] as string, column: Number(match[2]) };
}

export function holesOf(board: Board): Hole[] {
  const columns = columnsOf(board);
  const holes: Hole[] = [];
  for (const row of rows) for (let column = 1; column <= columns; column += 1) holes.push(`${row}${column}`);
  return holes;
}

export function isHole(board: Board, hole: Hole): boolean {
  const split = splitHole(hole);
  return split !== null && split.column <= columnsOf(board);
}

export function holeAt(hole: Hole): { x: number; y: number } {
  const split = splitHole(hole);
  if (!split) return { x: Number.NaN, y: Number.NaN };
  return { x: split.column, y: rowHeights[rows.indexOf(split.row)] as number };
}

export function stripOf(hole: Hole): string {
  const split = splitHole(hole);
  if (!split) return "";
  if (rails.includes(split.row)) return split.row;
  return `${split.column}${split.row <= "e" ? "t" : "b"}`;
}

export function emptyCircuit(board: Board = "half"): Circuit {
  return { v: 1, board, parts: [], wires: [], code: "" };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oddKey(value: Record<string, unknown>, allowed: readonly string[]): string | null {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) return key;
  return null;
}

function isTerminalRow(row: string): boolean {
  return !rails.includes(row);
}

function sideBySide(at: readonly Hole[]): boolean {
  const spots = at.map(splitHole);
  const first = spots[0] ?? null;
  return first !== null && [1, -1].some((way) => spots.every((spot, index) => spot !== null && spot.row === first.row && spot.column === first.column + way * index));
}

export function pinOrder(part: { kind: Kind; at: readonly Hole[] }): readonly number[] {
  return pinOrders[part.kind]?.find((order) => sideBySide(order.map((leg) => part.at[leg] ?? ""))) ?? part.at.map((_, leg) => leg);
}

export function pinsAlong(part: { kind: Kind; at: readonly Hole[] }): Hole[] {
  return pinOrder(part).map((leg) => part.at[leg] as Hole);
}

export function orderNames(kind: Kind, order: readonly number[] = pinOrders[kind]?.[0] ?? catalogue[kind].legs.map((_, leg) => leg)): string[] {
  return order.map((leg) => (catalogue[kind].legs[leg] ?? "").toUpperCase());
}

export function placedIn(order: readonly number[], along: readonly Hole[]): Hole[] {
  return along.map((_, leg) => along[order.indexOf(leg)] as Hole);
}

function footprintProblem(kind: Kind, at: readonly Hole[]): string | null {
  const entry = catalogue[kind];
  const spots = at.map((hole) => splitHole(hole) as { row: string; column: number });
  const first = spots[0] as { row: string; column: number };
  if (entry.footprint === "flex") {
    const from = holeAt(at[0] as Hole);
    const to = holeAt(at[1] as Hole);
    if (at[0] === at[1]) return `needs its two legs in different holes`;
    if (Math.max(Math.abs(from.x - to.x), Math.abs(from.y - to.y)) > 12) return `has its legs more than 12 holes apart`;
    return null;
  }
  if (entry.footprint === "row") {
    if (!isTerminalRow(first.row)) return `can't sit on a power rail`;
    return sideBySide(pinsAlong({ kind, at })) ? null : `needs its legs side by side in one row`;
  }
  if (entry.footprint === "button") {
    const wanted =
      first.row === "e"
        ? [`e${first.column}`, `e${first.column + 2}`, `f${first.column}`, `f${first.column + 2}`]
        : [`f${first.column}`, `f${first.column - 2}`, `e${first.column}`, `e${first.column - 2}`];
    return wanted.every((hole, index) => hole === at[index]) ? null : `needs to straddle the middle gap, in rows e and f, two columns wide`;
  }
  if (entry.footprint === "dip") {
    const wanted =
      first.row === "c"
        ? picoLegs.map((_, index) => (index < 20 ? `c${first.column + index}` : `h${first.column + 39 - index}`))
        : picoLegs.map((_, index) => (index < 20 ? `h${first.column - index}` : `c${first.column - 39 + index}`));
    return wanted.every((hole, index) => hole === at[index]) ? null : `needs to straddle the middle gap, in rows c and h, twenty columns long`;
  }
  return null;
}

function fieldProblem(kind: Kind, part: Record<string, unknown>): string | null {
  const entry = catalogue[kind];
  for (const field of ["value", "colour", "set", "count"] as const) {
    const wanted = entry.fields.includes(field);
    const given = part[field] !== undefined;
    if (given && !wanted) return `doesn't take "${field}"`;
    if (!given && wanted) return `needs "${field}"`;
  }
  if (entry.fields.includes("value")) {
    const value = part.value;
    if (typeof value !== "number" || !Number.isFinite(value)) return `needs "value" to be a number`;
    if (entry.values && !entry.values.includes(value)) return `needs "value" to be one of ${entry.values.join(", ")}`;
    if (entry.range && (value < entry.range[0] || value > entry.range[1])) return `needs "value" between ${entry.range[0]} and ${entry.range[1]}`;
  }
  if (entry.fields.includes("colour")) {
    if (typeof part.colour !== "string" || !(ledColours as readonly string[]).includes(part.colour)) return `needs "colour" to be one of ${ledColours.join(", ")}`;
  }
  if (entry.fields.includes("set")) {
    const set = part.set;
    if (typeof set !== "number" || !Number.isFinite(set)) return `needs "set" to be a number`;
    const flips = twoWay.includes(kind) || eitherChip.includes(kind);
    if (flips ? set !== 0 && set !== 1 : set < 0 || set > 1) return flips ? `needs "set" to be 0 or 1` : `needs "set" between 0 and 1`;
  }
  if (entry.fields.includes("count")) {
    const count = part.count;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 60) return `needs "count" to be a whole number from 1 to 60`;
  }
  return null;
}

function jsonBytes(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const point = character.codePointAt(0) as number;
    bytes += point < 0x80 ? 1 : point < 0x800 ? 2 : point < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export function readCircuit(value: unknown): { circuit: Circuit } | { problem: string } {
  if (!isRecord(value)) return { problem: "A circuit has to be an object." };
  const odd = oddKey(value, ["v", "board", "parts", "wires", "code"]);
  if (odd !== null) return { problem: `A circuit can't have "${odd}" in it.` };
  if (value.v !== circuitVersion) return { problem: "Only version 1 circuits can be read." };
  if (value.board !== "half" && value.board !== "full") return { problem: `The board has to be "half" or "full".` };
  const board: Board = value.board;
  if (!Array.isArray(value.parts)) return { problem: "The parts have to be a list." };
  if (!Array.isArray(value.wires)) return { problem: "The wires have to be a list." };
  if (typeof value.code !== "string") return { problem: "The code has to be text." };
  if (value.parts.length > limits.parts) return { problem: `A circuit can hold at most ${limits.parts} parts.` };
  if (value.wires.length > limits.wires) return { problem: `A circuit can hold at most ${limits.wires} wires.` };
  if (value.code.length > limits.codeChars) return { problem: `The code can be at most ${limits.codeChars} characters.` };
  if (unseenInCode.test(value.code)) return { problem: "The code has an invisible character in it." };

  const ids = new Set<string>();
  const used = new Set<Hole>();
  const once = new Set<Kind>();
  const parts: Part[] = [];
  const wires: Wire[] = [];

  for (const raw of value.parts as unknown[]) {
    if (!isRecord(raw)) return { problem: "Every part has to be an object." };
    const id = raw.id;
    if (typeof id !== "string") return { problem: "Every part needs an id." };
    const idMatch = partIdPattern.exec(id);
    if (!idMatch) return { problem: `"${id.slice(0, 20)}" isn't a part id.` };
    const kind = raw.kind;
    if (typeof kind !== "string" || !(kinds as readonly string[]).includes(kind)) return { problem: `Part ${id} isn't a kind of part the studio knows.` };
    const known = kind as Kind;
    const entry = catalogue[known];
    if (idMatch[1] !== entry.prefix) return { problem: `Part ${id} needs an id starting with "${entry.prefix}".` };
    const oddPart = oddKey(raw, ["id", "kind", "at", "value", "colour", "set", "count"]);
    if (oddPart !== null) return { problem: `Part ${id} can't have "${oddPart}" in it.` };
    if (ids.has(id)) return { problem: `Two things are called ${id}.` };
    ids.add(id);
    if (oneOnly.includes(known) && once.has(known)) return { problem: `A circuit can hold only one ${entry.name}.` };
    once.add(known);
    const at = raw.at;
    if (!Array.isArray(at) || at.length !== entry.legs.length) return { problem: `Part ${id} needs ${entry.legs.length} legs.` };
    for (const hole of at as unknown[]) {
      if (typeof hole !== "string" || !isHole(board, hole)) return { problem: `Part ${id} has a leg that isn't in a hole on the board.` };
    }
    const holes = at as Hole[];
    const fields = fieldProblem(known, raw);
    if (fields !== null) return { problem: `Part ${id} ${fields}.` };
    const shape = footprintProblem(known, holes);
    if (shape !== null) return { problem: `Part ${id} ${shape}.` };
    for (const hole of holes) {
      if (used.has(hole)) return { problem: `Two things are in hole ${hole}.` };
      used.add(hole);
    }
    const part: Part = { id, kind: known, at: [...holes] };
    if (raw.value !== undefined) part.value = raw.value as number;
    if (raw.colour !== undefined) part.colour = raw.colour as LedColour;
    if (raw.set !== undefined) part.set = raw.set as number;
    if (raw.count !== undefined) part.count = raw.count as number;
    parts.push(part);
  }

  for (const raw of value.wires as unknown[]) {
    if (!isRecord(raw)) return { problem: "Every wire has to be an object." };
    const id = raw.id;
    if (typeof id !== "string") return { problem: "Every wire needs an id." };
    if (!wireIdPattern.test(id)) return { problem: `"${id.slice(0, 20)}" isn't a wire id.` };
    const oddWire = oddKey(raw, ["id", "from", "to", "colour"]);
    if (oddWire !== null) return { problem: `Wire ${id} can't have "${oddWire}" in it.` };
    if (ids.has(id)) return { problem: `Two things are called ${id}.` };
    ids.add(id);
    const { from, to, colour } = raw;
    if (typeof from !== "string" || !isHole(board, from) || typeof to !== "string" || !isHole(board, to)) return { problem: `Wire ${id} has an end that isn't in a hole on the board.` };
    if (typeof colour !== "string" || !(wireColours as readonly string[]).includes(colour)) return { problem: `Wire ${id} needs a colour from ${wireColours.join(", ")}.` };
    for (const hole of [from, to]) {
      if (used.has(hole)) return { problem: `Two things are in hole ${hole}.` };
      used.add(hole);
    }
    wires.push({ id, from, to, colour: colour as WireColour });
  }

  const circuit: Circuit = { v: 1, board, parts, wires, code: value.code };
  if (jsonBytes(JSON.stringify(circuit)) > limits.jsonBytes) return { problem: "The circuit is bigger than 64 KB." };
  return { circuit };
}

function stepped(board: Board, anchor: Hole, turn: Turn, steps: number): Hole | null {
  const split = splitHole(anchor);
  if (!split) return null;
  const rowIndex = rows.indexOf(split.row);
  const column = split.column + (turn === 0 ? steps : turn === 2 ? -steps : 0);
  const row = rows[rowIndex + (turn === 1 ? steps : turn === 3 ? -steps : 0)];
  if (row === undefined || column < 1 || column > columnsOf(board)) return null;
  return `${row}${column}`;
}

export function footprint(kind: Kind, board: Board, anchor: Hole, turn: Turn): Hole[] | null {
  const entry = catalogue[kind];
  if (entry === undefined || !isHole(board, anchor) || ![0, 1, 2, 3].includes(turn)) return null;
  const split = splitHole(anchor) as { row: string; column: number };
  const sideways = turn === 0 || turn === 2;
  const sign = turn === 0 ? 1 : -1;
  let holes: (Hole | null)[];
  if (entry.footprint === "flex") {
    holes = [anchor, stepped(board, anchor, turn, 4)];
  } else if (entry.footprint === "lead") {
    holes = entry.legs.map((_, index) => stepped(board, anchor, turn, index));
  } else if (!sideways) {
    return null;
  } else if (entry.footprint === "row") {
    if (!isTerminalRow(split.row)) return null;
    holes = entry.legs.map((_, index) => stepped(board, anchor, turn, index));
  } else if (entry.footprint === "button") {
    if (split.row !== (turn === 0 ? "e" : "f")) return null;
    const other = turn === 0 ? "f" : "e";
    holes = [anchor, `${split.row}${split.column + 2 * sign}`, `${other}${split.column}`, `${other}${split.column + 2 * sign}`];
  } else {
    if (split.row !== (turn === 0 ? "c" : "h")) return null;
    const other = turn === 0 ? "h" : "c";
    holes = picoLegs.map((_, index) => (index < 20 ? `${split.row}${split.column + sign * index}` : `${other}${split.column + sign * (39 - index)}`));
  }
  const fitted: Hole[] = [];
  for (const hole of holes) {
    if (hole === null || !isHole(board, hole)) return null;
    fitted.push(hole);
  }
  const order = pinOrders[kind]?.[0];
  return order === undefined ? fitted : placedIn(order, fitted);
}

export type Taken = { part: string; leg: string } | { wire: string; end: "from" | "to" };

export function taken(circuit: Circuit): Map<Hole, Taken> {
  const map = new Map<Hole, Taken>();
  for (const part of circuit.parts) {
    const legs = catalogue[part.kind].legs;
    part.at.forEach((hole, index) => map.set(hole, { part: part.id, leg: legs[index] as string }));
  }
  for (const wire of circuit.wires) {
    map.set(wire.from, { wire: wire.id, end: "from" });
    map.set(wire.to, { wire: wire.id, end: "to" });
  }
  return map;
}

export function nextId(circuit: Circuit, kind: Kind | "wire"): string {
  const prefix = kind === "wire" ? "w" : catalogue[kind].prefix;
  const ids = new Set<string>(kind === "wire" ? circuit.wires.map((wire) => wire.id) : circuit.parts.map((part) => part.id));
  let number = 1;
  while (ids.has(`${prefix}${number}`)) number += 1;
  return `${prefix}${number}`;
}

export type Op =
  | { op: "add"; kind: Kind; at: Hole[]; value?: number; colour?: LedColour; set?: number; count?: number }
  | { op: "set"; id: string; value?: number; colour?: LedColour; set?: number; count?: number }
  | { op: "move"; id: string; at: Hole[] }
  | { op: "connect"; from: Hole; to: Hole; colour?: WireColour }
  | { op: "disconnect"; id: string }
  | { op: "remove"; id: string }
  | { op: "code"; code: string };

const opKeys: Readonly<Record<string, readonly string[]>> = {
  add: ["op", "kind", "at", "value", "colour", "set", "count"],
  set: ["op", "id", "value", "colour", "set", "count"],
  move: ["op", "id", "at"],
  connect: ["op", "from", "to", "colour"],
  disconnect: ["op", "id"],
  remove: ["op", "id"],
  code: ["op", "code"],
};

const fieldNames: readonly Field[] = ["value", "colour", "set", "count"];

function wireColourFor(from: Hole, to: Hole): WireColour {
  const strips = [stripOf(from), stripOf(to)];
  if (strips.includes("tp") || strips.includes("bp")) return "red";
  if (strips.includes("tn") || strips.includes("bn")) return "black";
  return "blue";
}

export function applyOps(circuit: Circuit, ops: readonly Op[]): { circuit: Circuit; made: string[] } | { problem: string } {
  const start = readCircuit(circuit);
  if ("problem" in start) return start;
  if (!Array.isArray(ops)) return { problem: "The changes have to be a list." };
  let current = start.circuit;
  const made: string[] = [];
  for (const raw of ops as readonly unknown[]) {
    if (!isRecord(raw) || typeof raw.op !== "string" || !Object.hasOwn(opKeys, raw.op)) return { problem: "One of the changes isn't a change the studio knows." };
    const odd = oddKey(raw, opKeys[raw.op] as readonly string[]);
    if (odd !== null) return { problem: `A "${raw.op}" change can't have "${odd}" in it.` };
    const op = raw as Op;
    const draft: Record<string, unknown> = { ...current, parts: [...current.parts], wires: [...current.wires] };
    const parts = draft.parts as unknown[];
    const wires = draft.wires as unknown[];
    if (op.op === "add") {
      if (typeof op.kind !== "string" || !(kinds as readonly string[]).includes(op.kind)) return { problem: "That isn't a kind of part the studio knows." };
      const id = nextId(current, op.kind);
      const part: Record<string, unknown> = { id, kind: op.kind, at: op.at, ...catalogue[op.kind].defaults };
      for (const field of fieldNames) if (op[field] !== undefined) part[field] = op[field];
      parts.push(part);
      made.push(id);
    } else if (op.op === "set" || op.op === "move" || op.op === "remove") {
      const index = current.parts.findIndex((part) => part.id === op.id);
      if (index < 0) return { problem: `There's no part called ${String(op.id).slice(0, 20)}.` };
      const part: Record<string, unknown> = { ...current.parts[index] };
      if (op.op === "remove") {
        parts.splice(index, 1);
      } else if (op.op === "move") {
        part.at = op.at;
        parts[index] = part;
      } else {
        const given = fieldNames.filter((field) => op[field] !== undefined);
        if (given.length === 0) return { problem: `Nothing was given to change on ${op.id}.` };
        for (const field of given) part[field] = op[field];
        parts[index] = part;
      }
    } else if (op.op === "connect") {
      const id = nextId(current, "wire");
      const colour = op.colour ?? (typeof op.from === "string" && typeof op.to === "string" ? wireColourFor(op.from, op.to) : "blue");
      wires.push({ id, from: op.from, to: op.to, colour });
      made.push(id);
    } else if (op.op === "disconnect") {
      const index = current.wires.findIndex((wire) => wire.id === op.id);
      if (index < 0) return { problem: `There's no wire called ${String(op.id).slice(0, 20)}.` };
      wires.splice(index, 1);
    } else {
      draft.code = op.code;
    }
    const checked = readCircuit(draft);
    if ("problem" in checked) return checked;
    current = checked.circuit;
  }
  return { circuit: current, made };
}

export type PinDrive = { mode: "out"; level: number } | { mode: "in"; pull: "up" | "down" | "none" };
export type Live = { pressed?: readonly string[]; pins?: Readonly<Record<number, PinDrive>> };

export type Element =
  | { type: "r"; id: string; a: number; b: number; ohms: number }
  | { type: "v"; id: string; p: number; n: number; volts: number; ohms: number; limit?: number }
  | { type: "d"; id: string; a: number; k: number; model: DiodeModel }
  | { type: "c"; id: string; p: number; n: number; farads: number }
  | { type: "l"; id: string; a: number; b: number; henries: number }
  | { type: "q"; id: string; c: number; b: number; e: number; model: BjtModel }
  | { type: "m"; id: string; d: number; g: number; s: number; model: MosModel }
  | { type: "motor"; id: string; p: number; n: number; model: MotorModel };

export type Netlist = { nodes: number; ground: number; elements: Element[]; nodeOf: Record<string, number> };

function stripOrder(strip: string): number {
  if (strip === "tp") return 0;
  if (strip === "tn") return 1;
  if (strip === "bp") return 1000;
  if (strip === "bn") return 1001;
  return Number(strip.slice(0, -1)) + (strip.endsWith("t") ? 100 : 500);
}

export function netlistOf(circuit: Circuit, live: Live = {}): Netlist {
  const touched = new Set<string>();
  for (const part of circuit.parts) for (const hole of part.at) touched.add(stripOf(hole));
  for (const wire of circuit.wires) {
    touched.add(stripOf(wire.from));
    touched.add(stripOf(wire.to));
  }
  const strips = [...touched].sort((left, right) => stripOrder(left) - stripOrder(right));
  const legStrip = (kind: Kind, leg: number): string | null => {
    const part = circuit.parts.find((candidate) => candidate.kind === kind);
    return part ? stripOf(part.at[leg] as Hole) : null;
  };
  const groundStrip = legStrip("supply", 1) ?? legStrip("battery", 1) ?? legStrip("pico", 2) ?? strips[0] ?? null;
  const nodeOf: Record<string, number> = {};
  let nodes = 0;
  if (groundStrip !== null) {
    nodeOf[groundStrip] = 0;
    nodes = 1;
  }
  for (const strip of strips) {
    if (strip === groundStrip) continue;
    nodeOf[strip] = nodes;
    nodes += 1;
  }
  const elements: Element[] = [];
  const pressed = live.pressed ?? [];
  const pins = live.pins ?? {};

  for (const part of circuit.parts) {
    const id = part.id;
    const at = part.at.map((hole) => nodeOf[stripOf(hole)] as number);
    const leg = (index: number): number => at[index] as number;
    const value = part.value ?? 0;
    const set = part.set ?? 0;
    if (part.kind === "battery") {
      elements.push({ type: "v", id, p: leg(0), n: leg(1), volts: value, ohms: batteryOhms(value) });
    } else if (part.kind === "supply") {
      elements.push({ type: "v", id, p: leg(0), n: leg(1), volts: supplyElectrics.volts, ohms: supplyElectrics.ohms, limit: value });
    } else if (part.kind === "resistor") {
      elements.push({ type: "r", id, a: leg(0), b: leg(1), ohms: value });
    } else if (part.kind === "pot") {
      elements.push({ type: "r", id: `${id}.a`, a: leg(0), b: leg(1), ohms: Math.max(1, value * set) });
      elements.push({ type: "r", id: `${id}.b`, a: leg(1), b: leg(2), ohms: Math.max(1, value * (1 - set)) });
    } else if (part.kind === "led") {
      elements.push({ type: "d", id, a: leg(0), k: leg(1), model: models.led[part.colour ?? "red"] });
    } else if (part.kind === "capacitor") {
      elements.push({ type: "c", id, p: leg(0), n: leg(1), farads: value });
    } else if (part.kind === "button") {
      elements.push({ type: "r", id: `${id}.a`, a: leg(0), b: leg(2), ohms: linkOhms });
      elements.push({ type: "r", id: `${id}.b`, a: leg(1), b: leg(3), ohms: linkOhms });
      if (pressed.includes(id)) elements.push({ type: "r", id: `${id}.s`, a: leg(0), b: leg(1), ohms: contactOhms });
    } else if (part.kind === "switch") {
      elements.push({ type: "r", id: `${id}.s`, a: leg(1), b: set === 1 ? leg(2) : leg(0), ohms: contactOhms });
    } else if (part.kind === "diode") {
      elements.push({ type: "d", id, a: leg(0), k: leg(1), model: models.diode });
    } else if (part.kind === "npn") {
      elements.push({ type: "q", id, c: leg(2), b: leg(1), e: leg(0), model: models.npn });
    } else if (part.kind === "nmos") {
      elements.push({ type: "m", id, d: leg(1), g: leg(0), s: leg(2), model: models.nmos });
    } else if (part.kind === "motor") {
      elements.push({ type: "motor", id, p: leg(0), n: leg(1), model: models.motor });
    } else if (part.kind === "buzzer") {
      elements.push({ type: "r", id, a: leg(0), b: leg(1), ohms: buzzer.ohms });
    } else if (part.kind === "ldr") {
      elements.push({ type: "r", id, a: leg(0), b: leg(1), ohms: ldrOhms(set) });
    } else if (part.kind === "strip") {
      elements.push({ type: "r", id, a: leg(0), b: leg(2), ohms: stripElectrics.volts / (stripElectrics.idleAmpsEach * (part.count ?? 1)) });
      elements.push({ type: "r", id: `${id}.d`, a: leg(1), b: leg(2), ohms: openOhms });
    } else if (part.kind === "imu") {
      elements.push({ type: "r", id, a: leg(0), b: leg(1), ohms: imuElectrics.loadOhms });
      elements.push({ type: "r", id: `${id}.scl`, a: leg(0), b: leg(2), ohms: imuElectrics.pullOhms });
      elements.push({ type: "r", id: `${id}.sda`, a: leg(0), b: leg(3), ohms: imuElectrics.pullOhms });
      for (const [index, name] of [[4, "xda"], [5, "xcl"], [6, "ad0"], [7, "int"]] as const) {
        elements.push({ type: "r", id: `${id}.${name}`, a: leg(index), b: leg(1), ohms: openOhms });
      }
    } else if (part.kind === "sht" || part.kind === "lux") {
      elements.push({ type: "r", id, a: leg(0), b: leg(2), ohms: breakoutElectrics.loadOhms });
      elements.push({ type: "r", id: `${id}.3vo`, a: leg(0), b: leg(1), ohms: breakoutElectrics.regulatorOhms });
      elements.push({ type: "r", id: `${id}.scl`, a: leg(0), b: leg(3), ohms: breakoutElectrics.pullOhms });
      elements.push({ type: "r", id: `${id}.sda`, a: leg(0), b: leg(4), ohms: breakoutElectrics.pullOhms });
      if (part.kind === "lux") elements.push({ type: "r", id: `${id}.addr`, a: leg(5), b: leg(2), ohms: openOhms });
    } else if (gadgetKinds.includes(part.kind)) {
      const wired = gadgetElectrics[part.kind] as { power: string; loadOhms: number; pullOhms: number };
      const pin = (name: string): number => leg(catalogue[part.kind].legs.indexOf(name));
      const power = pin(wired.power);
      elements.push({ type: "r", id, a: power, b: pin("gnd"), ohms: wired.loadOhms });
      elements.push({ type: "r", id: `${id}.scl`, a: power, b: pin("scl"), ohms: wired.pullOhms });
      elements.push({ type: "r", id: `${id}.sda`, a: power, b: pin("sda"), ohms: wired.pullOhms });
      if (part.kind === "veml") elements.push({ type: "r", id: `${id}.3vo`, a: power, b: pin("3vo"), ohms: breakoutElectrics.regulatorOhms });
      if (part.kind === "bme") {
        elements.push({ type: "r", id: `${id}.addr`, a: power, b: pin("addr"), ohms: wired.pullOhms });
        elements.push({ type: "r", id: `${id}.cs`, a: power, b: pin("cs"), ohms: openOhms });
      }
    } else if (part.kind === "pir") {
      elements.push({ type: "r", id, a: leg(0), b: leg(2), ohms: pirElectrics.loadOhms });
      elements.push({ type: "r", id: `${id}.out`, a: set === 1 ? leg(0) : leg(2), b: leg(1), ohms: pirElectrics.outOhms });
    } else if (part.kind === "joystick") {
      const half = kitElectrics.stickOhms;
      elements.push({ type: "r", id: `${id}.xa`, a: leg(1), b: leg(2), ohms: Math.max(1, half * (1 - set)) });
      elements.push({ type: "r", id: `${id}.xb`, a: leg(2), b: leg(0), ohms: Math.max(1, half * set) });
      elements.push({ type: "r", id: `${id}.ya`, a: leg(1), b: leg(3), ohms: Math.max(1, half * (1 - value)) });
      elements.push({ type: "r", id: `${id}.yb`, a: leg(3), b: leg(0), ohms: Math.max(1, half * value) });
      elements.push({ type: "r", id: `${id}.s`, a: leg(4), b: leg(0), ohms: pressed.includes(id) ? contactOhms : openOhms });
    } else if (part.kind === "keypad") {
      for (let key = 0; key < 16; key += 1) {
        if (pressed.includes(`${id}.${key + 1}`)) elements.push({ type: "r", id: `${id}.k${key + 1}`, a: leg(key >> 2), b: leg(4 + (key & 3)), ohms: kitElectrics.keyOhms });
      }
      for (let line = 1; line < 8; line += 1) elements.push({ type: "r", id: `${id}.l${line}`, a: leg(line - 1), b: leg(line), ohms: openOhms });
    } else if (part.kind === "lcd") {
      elements.push({ type: "r", id, a: leg(1), b: leg(0), ohms: kitElectrics.lcdLoadOhms });
      elements.push({ type: "r", id: `${id}.v0`, a: leg(1), b: leg(2), ohms: kitElectrics.lcdLadderOhms });
      elements.push({ type: "r", id: `${id}.rw`, a: leg(1), b: leg(4), ohms: openOhms });
      for (const [index, name] of [[3, "rs"], [5, "e"], [6, "d0"], [7, "d1"], [8, "d2"], [9, "d3"], [10, "d4"], [11, "d5"], [12, "d6"], [13, "d7"]] as const) {
        elements.push({ type: "r", id: `${id}.${name}`, a: leg(index), b: leg(0), ohms: openOhms });
      }
      elements.push({ type: "r", id: `${id}.light`, a: leg(14), b: leg(15), ohms: kitElectrics.lcdLightOhms });
    } else if (part.kind === "servo") {
      elements.push({ type: "r", id, a: leg(1), b: leg(0), ohms: kitElectrics.servoOhms });
      elements.push({ type: "r", id: `${id}.sig`, a: leg(2), b: leg(0), ohms: openOhms });
    } else if (part.kind === "sonar") {
      elements.push({ type: "r", id, a: leg(0), b: leg(3), ohms: kitElectrics.sonarLoadOhms });
      elements.push({ type: "r", id: `${id}.trig`, a: leg(1), b: leg(3), ohms: openOhms });
      elements.push({ type: "r", id: `${id}.echo`, a: leg(2), b: pressed.includes(id) ? leg(0) : leg(3), ohms: kitElectrics.sonarOutOhms });
    } else if (part.kind === "reed") {
      elements.push({ type: "r", id, a: leg(0), b: leg(1), ohms: set === 1 ? contactOhms : openOhms });
    } else if (part.kind === "beam") {
      const lamp = nodes;
      const seen = nodes + 1;
      const stage = nodes + 2;
      const drive = nodes + 3;
      nodes += 4;
      elements.push({ type: "r", id, a: leg(0), b: lamp, ohms: beamElectrics.senderOhms });
      elements.push({ type: "d", id: `${id}.lamp`, a: lamp, k: seen, model: models.diode });
      if (set === 1) elements.push({ type: "q", id: `${id}.eye`, c: stage, b: seen, e: leg(1), model: models.npn });
      else elements.push({ type: "d", id: `${id}.eye`, a: seen, k: leg(1), model: models.diode });
      elements.push({ type: "r", id: `${id}.load`, a: leg(2), b: leg(4), ohms: beamElectrics.loadOhms });
      elements.push({ type: "r", id: `${id}.stage`, a: leg(2), b: stage, ohms: beamElectrics.stageOhms });
      elements.push({ type: "r", id: `${id}.drive`, a: stage, b: drive, ohms: beamElectrics.stageOhms });
      elements.push({ type: "q", id: `${id}.out`, c: leg(3), b: drive, e: leg(4), model: models.npn });
    } else {
      const inside = nodes;
      nodes += 1;
      const rail = leg(35);
      for (const pin of picoPins) {
        const node = leg(pin.pin - 1);
        if (pin.role === "gnd") {
          elements.push({ type: "r", id: `${id}.${pin.name === "AGND" ? "agnd" : `gnd${pin.pin}`}`, a: node, b: inside, ohms: linkOhms });
        } else if (pin.name === "VBUS") {
          elements.push({ type: "v", id: `${id}.vbus`, p: node, n: inside, ...picoElectrics.vbus });
        } else if (pin.name === "3V3(OUT)") {
          elements.push({ type: "v", id: `${id}.3v3`, p: node, n: inside, ...picoElectrics.out3v3 });
        } else if (pin.gpio !== null) {
          const drive = pins[pin.gpio];
          const pinId = `${id}.gp${pin.gpio}`;
          if (drive !== undefined && drive.mode === "out") {
            const level = Number.isFinite(drive.level) ? Math.min(1, Math.max(0, drive.level)) : 0;
            elements.push({ type: "v", id: pinId, p: node, n: inside, volts: level * picoElectrics.pinVolts, ohms: picoElectrics.pinOhms });
          } else if (drive !== undefined && drive.mode === "in" && drive.pull === "up") {
            elements.push({ type: "r", id: pinId, a: node, b: rail, ohms: picoElectrics.pullOhms });
          } else if (drive !== undefined && drive.mode === "in" && drive.pull === "down") {
            elements.push({ type: "r", id: pinId, a: node, b: inside, ohms: picoElectrics.pullOhms });
          } else {
            elements.push({ type: "r", id: pinId, a: node, b: inside, ohms: openOhms });
          }
        } else {
          const name = pin.name === "RUN" ? "run" : pin.name === "ADC_VREF" ? "vref" : pin.name === "3V3_EN" ? "en" : "vsys";
          elements.push({ type: "r", id: `${id}.${name}`, a: node, b: inside, ohms: openOhms });
        }
      }
    }
  }

  for (const wire of circuit.wires) {
    const a = nodeOf[stripOf(wire.from)] as number;
    const b = nodeOf[stripOf(wire.to)] as number;
    if (a !== b) elements.push({ type: "r", id: wire.id, a, b, ohms: wireOhms });
  }

  return { nodes, ground: 0, elements, nodeOf };
}
