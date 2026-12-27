import type { Need } from "../benchcam/types.js";
import { holeAt, stripOf, type Circuit, type Hole, type Kind, type Part, type Wire } from "../circuits/model.js";
import { valueSaid } from "../circuits/words.js";

export const nameMost = 48;
export const lookMost = 160;
export const electrolyticFarads = 1e-6;
export const bandColours: readonly string[] = ["black", "brown", "red", "orange", "yellow", "green", "blue", "purple", "grey", "white"];

function figures(ohms: number, count: number): { digits: number[]; times: number } | null {
  let times = Math.floor(Math.log10(ohms)) - (count - 1);
  let digits = Math.round(ohms / 10 ** times);
  if (digits >= 10 ** count) {
    digits /= 10;
    times += 1;
  }
  if (Math.abs(digits * 10 ** times - ohms) > ohms * 1e-6 || times < -2 || times > 9) return null;
  return { digits: String(digits).split("").map(Number), times };
}

function banded(ohms: number, count: number, last: string): string[] | null {
  if (!Number.isFinite(ohms) || ohms <= 0) return null;
  const read = figures(ohms, count);
  if (read === null) return null;
  const times = read.times === -1 ? "gold" : read.times === -2 ? "silver" : (bandColours[read.times] as string);
  return [...read.digits.map((digit) => bandColours[digit] as string), times, last];
}

export function bandsOf(ohms: number): { four: string[] | null; five: string[] | null } {
  return { four: banded(ohms, 2, "gold"), five: banded(ohms, 3, "brown") };
}

export function bandsSaid(ohms: number): string {
  const { four, five } = bandsOf(ohms);
  if (four !== null && five !== null) return `Its bands are ${four.join(", ")}, or ${five.join(", ")} if it has five`;
  if (five !== null) return `Its five bands are ${five.join(", ")}`;
  return "No coloured bands match that exactly, so find it with the meter on ohms";
}

export function amountOf(kind: Kind, value: number): string {
  return valueSaid(kind, value).replace(/s$/, "");
}

export function isElectrolytic(part: Part): boolean {
  return part.kind === "capacitor" && (part.value ?? 0) >= electrolyticFarads;
}

const plain: Readonly<Record<Kind, string>> = {
  battery: "battery",
  supply: "5 volt supply",
  resistor: "resistor",
  pot: "potentiometer",
  led: "LED",
  capacitor: "capacitor",
  button: "button",
  switch: "slide switch",
  diode: "diode",
  npn: "transistor",
  nmos: "MOSFET",
  motor: "motor",
  buzzer: "buzzer",
  ldr: "light-sensing resistor",
  pico: "Pico",
  strip: "LED strip",
  imu: "tilt sensor",
  sht: "temperature sensor",
  lux: "light sensor",
  pir: "motion sensor",
  joystick: "joystick",
  keypad: "keypad",
  lcd: "LCD screen",
  servo: "servo",
  sonar: "distance sensor",
  reed: "door contact",
  beam: "beam pair",
  bme: "air sensor",
  veml: "light sensor",
  oled: "small screen",
  dial: "dial",
};

const short: Readonly<Record<Kind, string>> = {
  battery: "Battery in",
  supply: "USB supply",
  resistor: "Resistor",
  pot: "Knob",
  led: "LED",
  capacitor: "Capacitor",
  button: "Button",
  switch: "Slide switch",
  diode: "Diode",
  npn: "Transistor",
  nmos: "MOSFET",
  motor: "Motor",
  buzzer: "Buzzer",
  ldr: "Light resistor",
  pico: "Seat the Pico",
  strip: "LED strip",
  imu: "Tilt sensor",
  sht: "Temp sensor",
  lux: "Light sensor",
  pir: "Motion sensor",
  joystick: "Joystick",
  keypad: "Keypad",
  lcd: "LCD screen",
  servo: "Servo",
  sonar: "Distance sensor",
  reed: "Door contact",
  beam: "Beam pair",
  bme: "Air sensor",
  veml: "Light sensor",
  oled: "Small screen",
  dial: "Dial",
};

const shortHere: Readonly<Partial<Record<Kind, string>>> = { battery: "battery", supply: "supply", npn: "NPN", capacitor: "cap", resistor: "resistor", ldr: "light", pico: "Pico", imu: "tilt", sht: "temp", lux: "light", pir: "motion", lcd: "screen", sonar: "distance", reed: "contact", beam: "beam", bme: "air", veml: "light", oled: "screen", strip: "strip", switch: "switch" };

export function plainName(kind: Kind): string {
  return plain[kind];
}

export function shortName(part: Part): string {
  if (part.kind === "led") return `${(part.colour ?? "red").charAt(0).toUpperCase()}${(part.colour ?? "red").slice(1)} LED`;
  if (part.kind !== "resistor" || part.value === undefined) return short[part.kind];
  const size = part.value >= 1e6 ? `${tidy(part.value / 1e6)}M` : part.value >= 1e3 ? `${tidy(part.value / 1e3)}k` : `${tidy(part.value)} ohm`;
  return `${short.resistor} ${size}`;
}

export function shortEnd(kind: Kind): string {
  return shortHere[kind] ?? short[kind].replace(/^[A-Z](?=[a-z])/, (letter) => letter.toLowerCase());
}

function tidy(value: number): string {
  return String(Number(value.toPrecision(3)));
}

export function nameOf(part: Part): string {
  if (part.kind === "led") return `${part.colour ?? "red"} LED`;
  if ((part.kind === "resistor" || part.kind === "capacitor" || part.kind === "pot" || part.kind === "battery") && part.value !== undefined) return `${amountOf(part.kind, part.value)} ${plain[part.kind]}`;
  return plain[part.kind];
}

export function calledIn(circuit: Circuit, part: Part): string {
  const alike = circuit.parts.filter((one) => one.id !== part.id && plain[one.kind] === plain[part.kind]);
  if (alike.length === 0 && part.kind !== "led") return `the ${plain[part.kind]}`;
  const name = nameOf(part);
  return alike.some((one) => nameOf(one) === name) ? `the ${name} at ${part.at[0]}` : `the ${name}`;
}

function lookOf(part: Part): string {
  if (part.kind === "resistor") return `A small bead with a wire at each end. ${bandsSaid(part.value ?? 0)}.`;
  if (part.kind === "led") return `A small ${part.colour ?? "red"} or clear dome on two legs. The long leg is plus, and the rim is flat beside the short one.`;
  if (part.kind === "capacitor") return isElectrolytic(part) ? "A small can on two legs, its size printed on the side. The stripe marks the short leg, which is minus." : "A small flat disc or bead on two legs, with no plus or minus.";
  const looks: Readonly<Partial<Record<Kind, string>>> = {
    battery: "Its clip or holder has a red lead for plus and a black lead for minus.",
    supply: "A 5 volt USB supply with a red lead for plus and a black lead for minus.",
    pot: "Three legs in a row under a knob or a little slot you turn.",
    button: "A small square button on four legs.",
    switch: "Three legs in a row under a little slider.",
    diode: "A small glass or black bead with a wire at each end and a stripe round one end.",
    npn: "Small and black on three legs, round at the back and flat on the front, with PN2222 in its print, not P2N2222.",
    nmos: "Black with a metal tab and three thick legs, IRLZ44N in its print.",
    motor: "A small metal can with a shaft and two leads.",
    buzzer: "A small black can with a hole in the top, a plus printed by its longer leg.",
    ldr: "A small disc on two legs with a wiggly line across its face.",
    pico: "The green Raspberry Pi board with a USB socket at one end and 20 pins down each side.",
    strip: "A ribbon of LEDs with three leads. Arrows printed on it point away from the end you wire.",
    imu: "A small board with eight pins, their names printed beside them from VCC to INT.",
    sht: "A small board with five pins, their names printed beside them from VIN to SDA.",
    lux: "A small board with six pins, their names printed beside them from VIN to ADDR.",
    pir: "A small white dome on three pins.",
    joystick: "A thumb stick on a small board with five pins, their names printed beside them from GND to SW.",
    keypad: "A thin pad of 16 keys with a flat tail of eight leads, and nothing on them to say which is which.",
    lcd: "A wide screen, two lines of 16 letters, with 16 holes along its top edge. 1 and 16 are marked at the ends.",
    servo: "A small box with a plastic arm on top and three leads: brown is ground, red is 5 volts, orange is the signal.",
    sonar: "A small board with two round silver eyes and four pins, their names printed beside them: VCC, Trig, Echo and GND.",
    reed: "Two small white blocks: a switch with two leads, and a magnet with none.",
    beam: "Two small black eyes: the sender has two leads, and the receiver has three.",
    bme: "A small board marked BME280 with six pins, their names printed beside them.",
    veml: "A small board marked VEML7700 with five pins, their names printed beside them from VIN to SDA.",
    oled: "A small dark glass screen on a board with four pins, their names printed beside them. Makers put them in different orders.",
    dial: "A small board with a knob you turn and press, and four pins: GND, 3V3, SDA and SCL.",
  };
  return looks[part.kind] ?? "";
}

const valued: readonly Kind[] = ["battery", "supply", "resistor", "pot", "capacitor"];

export function needOf(part: Part): Need {
  const need: Need = { kind: part.kind, name: nameOf(part), look: lookOf(part) };
  if (part.value !== undefined && valued.includes(part.kind)) need.value = part.value;
  if (part.colour !== undefined) need.colour = part.colour;
  if (part.count !== undefined && part.kind === "strip") need.count = part.count;
  if (part.kind === "resistor") {
    const { four, five } = bandsOf(part.value ?? 0);
    if (four !== null) need.bands = four;
    if (five !== null) need.bands5 = five;
  }
  return need;
}

export function wireLong(from: Hole, to: Hole): number {
  const a = holeAt(from);
  const b = holeAt(to);
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function needOfWire(wire: Wire): Need {
  const centimetres = Math.max(3, Math.ceil((wireLong(wire.from, wire.to) * 2.54) / 10) + 2);
  return { kind: "wire", name: `${wire.colour} wire`, look: `A jumper wire with a pin at each end, ${centimetres} centimetres or longer.`, colour: wire.colour };
}

export const needMeter: Need = { kind: "meter", name: "meter", look: "Your multimeter, on continuity: the setting that beeps when the two probes touch. None yet? Check by eye that nothing on plus touches anything on minus." };

export function railSaid(hole: Hole): string | null {
  const strip = stripOf(hole);
  if (strip === "tp") return "the bottom plus rail";
  if (strip === "tn") return "the bottom minus rail";
  if (strip === "bp") return "the top plus rail";
  if (strip === "bn") return "the top minus rail";
  return null;
}

export function placeSaid(hole: Hole): string {
  const rail = railSaid(hole);
  return rail === null ? hole : `${rail} at column ${hole.slice(2)}`;
}
