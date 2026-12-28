import { stripName } from "./geometry.js";
import { catalogue, gadgetKinds, orderNames, picoPins, pinOrder, pinOrders, pinsAlong, type Circuit, type Hole, type Kind, type Part, type Wire } from "./model.js";

export const shortNames: Readonly<Record<Kind, string>> = {
  battery: "Battery",
  supply: "USB 5 V",
  resistor: "Resistor",
  pot: "Pot",
  led: "LED",
  capacitor: "Capacitor",
  button: "Button",
  switch: "Switch",
  diode: "Diode",
  npn: "NPN",
  nmos: "MOSFET",
  motor: "Motor",
  buzzer: "Buzzer",
  ldr: "LDR",
  pico: "Pico",
  strip: "LED strip",
  imu: "Motion",
  sht: "Temp + humidity",
  lux: "Light (lux)",
  pir: "PIR",
  joystick: "Joystick",
  keypad: "Keypad",
  lcd: "LCD screen",
  servo: "Servo",
  sonar: "Distance",
  reed: "Door contact",
  beam: "Break beam",
  bme: "BME280",
  veml: "Light (VEML)",
  oled: "OLED screen",
  dial: "Dial",
};

export const labelNames: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "USB 5 V supply",
  resistor: "resistor",
  pot: "pot",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "switch",
  diode: "diode",
  npn: "NPN",
  nmos: "MOSFET",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "LDR",
  pico: "Pico",
  strip: "LED strip",
  imu: "motion sensor",
  sht: "temperature sensor",
  lux: "lux sensor",
  pir: "PIR sensor",
  joystick: "joystick",
  keypad: "keypad",
  lcd: "screen",
  servo: "servo",
  sonar: "distance sensor",
  reed: "door contact",
  beam: "break beam",
  bme: "BME280 sensor",
  veml: "VEML7700 sensor",
  oled: "OLED screen",
  dial: "dial",
};

export function partLabel(part: Part): string {
  return `${labelNames[part.kind]} ${part.id}`;
}

export function capitalised(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export const plainNames: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "USB 5 V supply",
  resistor: "resistor",
  pot: "potentiometer",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "slide switch",
  diode: "diode (1N4148)",
  npn: "NPN transistor (PN2222A)",
  nmos: "N-channel MOSFET (IRLZ44N)",
  motor: "DC motor",
  buzzer: "buzzer",
  ldr: "light-dependent resistor",
  pico: "Raspberry Pi Pico",
  strip: "LED strip (WS2812B)",
  imu: "motion sensor (MPU-6050)",
  sht: "temperature and humidity sensor (SHT40)",
  lux: "light sensor (BH1750)",
  pir: "mini PIR motion sensor",
  joystick: "two-axis joystick module",
  keypad: "4 by 4 matrix keypad",
  lcd: "LCD1602 character screen (the 16-pin kind)",
  servo: "small hobby servo (SG90 size)",
  sonar: "ultrasonic distance sensor (HC-SR04)",
  reed: "magnetic door contact (reed switch)",
  beam: "infrared break beam pair (a sender and a receiver)",
  bme: "temperature, humidity and pressure sensor (BME280)",
  veml: "light sensor (VEML7700)",
  oled: "small OLED screen (0.96 inch, 128 by 64, I2C)",
  dial: "dial board (rotary encoder with Qwiic)",
};

export function trimmed(value: number): string {
  return String(Number(value.toPrecision(3)));
}

export function ohmsWords(ohms: number): string {
  if (ohms >= 1e6) return `${trimmed(ohms / 1e6)} MΩ`;
  if (ohms >= 1e3) return `${trimmed(ohms / 1e3)} kΩ`;
  return `${trimmed(ohms)} Ω`;
}

export function faradsWords(farads: number): string {
  if (farads >= 1e-6) return `${trimmed(farads * 1e6)} µF`;
  if (farads >= 1e-9) return `${trimmed(farads * 1e9)} nF`;
  return `${trimmed(farads * 1e12)} pF`;
}

export function valueWords(kind: Kind, value: number): string {
  if (kind === "battery") return `${trimmed(value)} V`;
  if (kind === "supply") return `${trimmed(value)} A`;
  if (kind === "capacitor") return faradsWords(value);
  if (kind === "sht" || kind === "bme") return `${trimmed(value)} °C`;
  if (kind === "dial") return `0x${value.toString(16).toUpperCase()}`;
  if (kind === "sonar") return `${trimmed(value)} cm`;
  if (kind === "joystick") return `${Math.round(value * 100)} % up`;
  return ohmsWords(value);
}

export function valueSaid(kind: Kind, value: number): string {
  const amount = (scaled: number, unit: string): string => `${trimmed(scaled)} ${unit}${trimmed(scaled) === "1" ? "" : "s"}`;
  if (kind === "battery") return amount(value, "volt");
  if (kind === "supply") return `up to ${amount(value, "amp")}`;
  if (kind === "sht" || kind === "bme") return amount(value, "degree");
  if (kind === "dial") return `address ${value}`;
  if (kind === "sonar") return amount(value, "centimetre");
  if (kind === "joystick") return `${Math.round(value * 100)} percent up`;
  if (kind === "capacitor") {
    if (value >= 1e-6) return amount(value * 1e6, "microfarad");
    if (value >= 1e-9) return amount(value * 1e9, "nanofarad");
    return amount(value * 1e12, "picofarad");
  }
  if (value >= 1e6) return amount(value / 1e6, "megohm");
  if (value >= 1e3) return amount(value / 1e3, "kilohm");
  return amount(value, "ohm");
}

export function partTitle(part: Part): string {
  return `${catalogue[part.kind].name} ${part.id}`;
}

export function needWords(kind: Kind, fields: { value?: number; colour?: string; count?: number }): string {
  const name = plainNames[kind];
  if (kind === "battery" && fields.value !== undefined) return fields.value === 9 ? "9 V battery (PP3) with a clip" : `${trimmed(fields.value)} V battery pack (${trimmed(fields.value / 1.5)} × AA)`;
  if (kind === "supply") return "USB 5 V supply";
  if (kind === "sht" || kind === "sonar" || kind === "joystick" || gadgetKinds.includes(kind)) return name;
  if (kind === "strip") return `LED strip (WS2812B), ${fields.count ?? 1} LEDs or more`;
  if (fields.value !== undefined) return `${valueWords(kind, fields.value)} ${name}`;
  if (fields.colour !== undefined) return `${fields.colour} ${name}`;
  return name;
}

export function ago(changed: string, now: number): string {
  const then = Date.parse(changed);
  if (!Number.isFinite(then)) return "";
  const minutes = Math.max(0, Math.round((now - then) / 60000));
  if (minutes < 1) return "changed just now";
  if (minutes < 60) return `changed ${minutes} minute${minutes === 1 ? "" : "s"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `changed ${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `changed ${days} day${days === 1 ? "" : "s"} ago`;
}

export function counted(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

function placeWords(at: readonly string[]): string {
  if (at.length === 0) return "off the board";
  if (at.length === 1) return `in ${at[0]}`;
  if (at.length === 2) return `from ${at[0]} to ${at[1]}`;
  if (at.length <= 4) return `in ${at.slice(0, -1).join(", ")} and ${at[at.length - 1]}`;
  return `with ${at.length} pins from ${at[0]} to ${at[at.length - 1]}`;
}

export function pinsSaid(part: Part): string {
  return pinOrders[part.kind] === undefined ? "" : orderNames(part.kind, pinOrder(part)).join(" ");
}

export function partSaid(part: Part): string {
  const extra = part.value !== undefined && catalogue[part.kind].fields.includes("value") ? ` ${valueWords(part.kind, part.value)}` : part.colour !== undefined ? ` ${part.colour}` : part.count !== undefined ? ` ${counted(part.count, "LED")}` : "";
  const pins = pinsSaid(part);
  return `${labelNames[part.kind]} ${part.id}${extra} ${placeWords(pinsAlong(part))}${pins === "" ? "" : `, its pins ${pins}`}`;
}

export function wireSaid(wire: Wire): string {
  return `${wire.colour} wire ${wire.id} from ${wire.from} to ${wire.to}`;
}

export function boardSummary(circuit: Circuit): string {
  const board = circuit.board === "full" ? "Full-size breadboard" : "Half-size breadboard";
  const parts = circuit.parts.length === 0 ? "no parts" : `${counted(circuit.parts.length, "part")}: ${circuit.parts.map(partSaid).join("; ")}`;
  const wires = circuit.wires.length === 0 ? "no wires" : `${counted(circuit.wires.length, "wire")}: ${circuit.wires.map(wireSaid).join("; ")}`;
  return `${board} with ${parts}. ${capitalised(wires)}.`;
}

const legNames: Readonly<Partial<Record<Kind, Readonly<Record<string, string>>>>> = {
  battery: { p: "+ lead", n: "− lead" },
  supply: { p: "+ lead", n: "− lead" },
  capacitor: { p: "+ leg", n: "− leg" },
  buzzer: { p: "+ leg", n: "− leg" },
  motor: { p: "+ lead", n: "− lead" },
  led: { a: "+ leg (long)", k: "− leg (short)" },
  diode: { a: "anode", k: "cathode (band end)" },
  npn: { e: "emitter", b: "base", c: "collector" },
  nmos: { g: "gate", d: "drain", s: "source" },
  pot: { w: "wiper" },
  strip: { v: "5 V lead", d: "data lead", g: "ground lead" },
  joystick: { gnd: "GND lead", vcc: "+5V lead", vrx: "VRx lead", vry: "VRy lead", sw: "SW lead" },
  keypad: { r1: "row 1 lead", r2: "row 2 lead", r3: "row 3 lead", r4: "row 4 lead", c1: "column 1 lead", c2: "column 2 lead", c3: "column 3 lead", c4: "column 4 lead" },
  lcd: { vss: "pin 1, VSS", vdd: "pin 2, VDD", v0: "pin 3, V0 (contrast)", rs: "pin 4, RS", rw: "pin 5, RW", e: "pin 6, E", d0: "pin 7, D0", d1: "pin 8, D1", d2: "pin 9, D2", d3: "pin 10, D3", d4: "pin 11, D4", d5: "pin 12, D5", d6: "pin 13, D6", d7: "pin 14, D7", a: "pin 15, A (backlight +)", k: "pin 16, K (backlight −)" },
  servo: { gnd: "brown lead (ground)", v: "red lead (5 V)", sig: "orange lead (signal)" },
  sonar: { vcc: "VCC lead", trig: "Trig lead", echo: "Echo lead", gnd: "GND lead" },
  reed: { a: "first lead", b: "second lead" },
  beam: { led: "sender's red lead", ledgnd: "sender's black lead", vcc: "receiver's red lead", out: "receiver's white lead", gnd: "receiver's black lead" },
};

export function legSaid(part: Part, leg: number): string {
  const name = catalogue[part.kind].legs[leg];
  if (part.kind === "pico") return `pin ${leg + 1}${picoPins[leg] === undefined ? "" : ` (${picoPins[leg].name})`}`;
  if (part.kind === "imu" || part.kind === "sht" || part.kind === "lux" || part.kind === "pir") return `pin ${(name ?? String(leg + 1)).toUpperCase()}`;
  if (gadgetKinds.includes(part.kind)) return `pin ${(name ?? String(leg + 1)).toUpperCase()}`;
  return (name === undefined ? undefined : legNames[part.kind]?.[name]) ?? `leg ${leg + 1}`;
}

export function holeSaid(circuit: Circuit, hole: Hole, pin: string | null = null): string {
  const here = pin === null ? hole : `${hole}, ${pin}`;
  const things: string[] = [];
  for (const part of circuit.parts) {
    const leg = part.at.indexOf(hole);
    if (leg >= 0) things.push(`${partLabel(part)}, ${legSaid(part, leg)}`);
  }
  for (const wire of circuit.wires) if (wire.from === hole || wire.to === hole) things.push(`${wire.colour} wire ${wire.id} to ${wire.from === hole ? wire.to : wire.from}`);
  return `${here}: ${things.length === 0 ? "empty" : things.join("; ")}, on ${stripName(hole)}`;
}
