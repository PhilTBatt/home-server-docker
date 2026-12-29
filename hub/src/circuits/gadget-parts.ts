import { catalogue, gadgetElectrics, gadgetKinds, humidityOf, luxOf, orderNames, picoPins, pinOrder, pressureOf, stripOf, type Circuit, type Hole, type Kind, type Part } from "./model.js";
import type { Gadget } from "./gadget-devices.js";
import { trimmed } from "./words.js";

export type GadgetNote = { part: string; words: string };
export type TiltPins = { part: string; sda: number; scl: number; ad0: boolean };
export type GadgetPins = { part: Part; sda: number | null; scl: number | null; sdaNet: string | null; sclNet: string | null; address: number };

export const gadgetRules = { wakeVolts: 2.3, mostVolts: 3.6, backwardsVolts: -0.3 } as const;

export const gadgetShort: Readonly<Record<string, string>> = { bme: "sensor", veml: "light sensor", oled: "screen", dial: "dial" };
export const chipWords: readonly string[] = ["SSD1306", "SH1106"];
export const readFirst = "Read the four letters on your board first";

export function isGadget(kind: Kind | string | undefined): boolean {
  return kind !== undefined && (gadgetKinds as readonly string[]).includes(kind);
}

export function hex(address: number): string {
  return `0x${address.toString(16).toUpperCase().padStart(2, "0")}`;
}

export function powerLeg(kind: Kind): string {
  return gadgetElectrics[kind]?.power ?? "vcc";
}

function netsOf(circuit: Circuit): (strip: string) => string {
  const parent = new Map<string, string>();
  const find = (strip: string): string => {
    let top = strip;
    while (parent.has(top) && parent.get(top) !== top) top = parent.get(top) as string;
    return top;
  };
  for (const wire of circuit.wires) {
    const a = find(stripOf(wire.from));
    const b = find(stripOf(wire.to));
    if (a !== b) parent.set(a, b);
  }
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const grounds = picoPins.flatMap((pin, index) => (pin.role === "gnd" && pico?.at[index] !== undefined ? [stripOf(pico.at[index])] : []));
  for (const ground of grounds) {
    const a = find(ground);
    const b = find(grounds[0] as string);
    if (a !== b) parent.set(a, b);
  }
  return find;
}

function gpiosOf(circuit: Circuit, net: (strip: string) => string): Map<string, number> {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const gpioOn = new Map<string, number>();
  if (pico === undefined) return gpioOn;
  picoPins.forEach((pin, index) => {
    const hole = pico.at[index];
    if (pin.gpio === null || hole === undefined) return;
    const home = net(stripOf(hole));
    if (!gpioOn.has(home)) gpioOn.set(home, pin.gpio);
  });
  return gpioOn;
}

export function tiltPins(circuit: Circuit): TiltPins[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const tilts = circuit.parts.filter((part) => part.kind === "imu");
  if (pico === undefined) return [];
  const net = netsOf(circuit);
  const gpioOn = gpiosOf(circuit, net);
  const threeVolts = net(stripOf(pico.at[picoPins.findIndex((pin) => pin.name === "3V3(OUT)")] as Hole));
  return tilts.flatMap((part) => {
    const on = (leg: string): string => net(stripOf(part.at[catalogue.imu.legs.indexOf(leg)] as Hole));
    const sda = gpioOn.get(on("sda"));
    const scl = gpioOn.get(on("scl"));
    return sda === undefined || scl === undefined || sda === scl ? [] : [{ part: part.id, sda, scl, ad0: [on("vcc"), threeVolts].includes(on("ad0")) }];
  });
}

export function gadgetPins(circuit: Circuit): GadgetPins[] {
  const net = netsOf(circuit);
  const gpioOn = gpiosOf(circuit, net);
  const found: GadgetPins[] = [];
  for (const part of circuit.parts) {
    if (!isGadget(part.kind)) continue;
    const netOf = (leg: string): string | null => {
      const hole = part.at[catalogue[part.kind].legs.indexOf(leg)];
      return hole === undefined ? null : net(stripOf(hole));
    };
    const sdaNet = netOf("sda");
    const sclNet = netOf("scl");
    const low = part.kind === "bme" && netOf("addr") !== null && netOf("addr") === netOf("gnd");
    const address = part.kind === "bme" ? (low ? 0x76 : 0x77) : part.kind === "veml" ? 0x10 : part.kind === "oled" ? 0x3c : (part.value ?? 0x30);
    found.push({ part, sda: sdaNet === null ? null : (gpioOn.get(sdaNet) ?? null), scl: sclNet === null ? null : (gpioOn.get(sclNet) ?? null), sdaNet, sclNet, address });
  }
  return found;
}

export function gadgetsOf(circuit: Circuit): Gadget[] {
  const wired: Gadget[] = [];
  for (const one of gadgetPins(circuit)) {
    const { part, sda, scl } = one;
    if (sda === null || scl === null || sda === scl) continue;
    const base = { id: part.id, sda, scl };
    if (part.kind === "bme") wired.push({ ...base, kind: "bme280", low: one.address === 0x76, temp: part.value ?? 21, humidity: humidityOf(part.set ?? 0), pressure: pressureOf(part.count ?? 43) });
    else if (part.kind === "veml") wired.push({ ...base, kind: "veml7700", lux: luxOf(part.set ?? 0) });
    else if (part.kind === "oled") wired.push({ ...base, kind: "oled", sh1106: part.set === 1 });
    else wired.push({ ...base, kind: "dial", address: one.address });
  }
  return wired;
}

export function tiltNotes(circuit: Circuit): GadgetNote[] {
  const tilts = circuit.parts.filter((part) => part.kind === "imu").length < 2 ? [] : tiltPins(circuit);
  return tilts.flatMap((one) => {
    const twin = tilts.find((other) => other.part !== one.part && other.sda === one.sda && other.scl === one.scl && other.ad0 === one.ad0);
    if (twin === undefined) return [];
    const move = one.ad0 ? "Take the wire off one's AD0 pin to move it to 0x68." : "Wire one's AD0 pin to 3V3(OUT) to move it to 0x69.";
    return [{ part: one.part, words: `${one.part} and ${twin.part} both answer to ${one.ad0 ? "0x69" : "0x68"} on the same two wires, so neither can be read. ${move}` }];
  });
}

function busOf(gpio: number): number {
  return (gpio >> 1) & 1;
}

export function gadgetNotes(circuit: Circuit, voltsOf: (part: string) => number | undefined): GadgetNote[] {
  if (!circuit.parts.some((part) => part.kind === "pico")) return [];
  const notes: GadgetNote[] = tiltNotes(circuit);
  const pins = gadgetPins(circuit);
  for (const one of pins) {
    const { part, sda, scl } = one;
    const noun = gadgetShort[part.kind] ?? "part";
    const power = powerLeg(part.kind).toUpperCase();
    const say = (words: string): void => {
      notes.push({ part: part.id, words });
    };
    const volts = voltsOf(part.id);
    if (volts !== undefined && volts < gadgetRules.backwardsVolts) say(`This ${noun}'s ${power} and GND are the wrong way round: ${power} goes to 3V3(OUT) and GND to a GND pin.${part.kind === "oled" ? " Read the four letters on your board: if they run the other way from the drawing, pick that order below." : ""}`);
    else if (volts !== undefined && volts < gadgetRules.wakeVolts) say(`This ${noun} has ${trimmed(Math.max(0, volts))} V between ${power} and GND, which isn't enough to wake it, so nothing answers at ${hex(one.address)}. Wire ${power} to 3V3(OUT) and GND to a GND pin.`);
    else if (volts !== undefined && volts > gadgetRules.mostVolts) {
      say(
        part.kind === "dial"
          ? `This dial board is a 3.3 V part and has ${trimmed(volts)} V on it. Feed it from 3V3(OUT), not VBUS.`
          : `This ${noun} is fed ${trimmed(volts)} V, and it pulls SDA and SCL up to whatever feeds it. A Pico pin takes 3.3 V at most: feed it from 3V3(OUT), not VBUS.`,
      );
    }
    if (one.sdaNet !== null && one.sdaNet === one.sclNet) say(`This ${noun}'s SDA and SCL are joined together. Each needs a Pico pin of its own.`);
    else {
      if (sda === null) say(`This ${noun}'s SDA pin isn't wired to a Pico pin, so the Pico can't talk to it.`);
      if (scl === null) say(`This ${noun}'s SCL pin isn't wired to a Pico pin, so the Pico can't talk to it.`);
    }
    if (sda !== null && scl !== null && sda !== scl) {
      if (sda % 2 === 1 && scl % 2 === 0) say(`This ${noun}'s SDA is on GP${sda} and its SCL on GP${scl}. With machine.I2C, GP${sda} can only be the clock and GP${scl} only the data: swap the two wires.`);
      else if (sda % 2 === 1 || scl % 2 === 0) say(`GP${sda} and GP${scl} can't be a machine.I2C pair: SDA needs an even-numbered pin and SCL an odd one. Move a wire, or use SoftI2C, which takes any two pins.`);
      else if (busOf(sda) !== busOf(scl)) say(`GP${sda} is I2C${busOf(sda)}'s data pin and GP${scl} is I2C${busOf(scl)}'s clock: machine.I2C needs both from one bus. Move a wire, or use SoftI2C, which takes any two pins.`);
      const twin = pins.find((other) => other.part.id !== part.id && other.sda === sda && other.scl === scl && other.address === one.address);
      if (twin !== undefined) {
        say(
          part.kind === "dial"
            ? `${part.id} and ${twin.part.id} both answer to ${hex(one.address)} on the same two wires, so neither can be read. Give one another address: Edit it and pick one, as its three little switches do.`
            : part.kind === "bme"
              ? `${part.id} and ${twin.part.id} both answer to ${hex(one.address)} on the same two wires, so neither can be read. ${one.address === 0x76 ? "Take the wire off one's ADDR pin to move it to 0x77." : "Wire one's ADDR pin to GND to move it to 0x76."}`
              : `${part.id} and ${twin.part.id} both answer to ${hex(one.address)} on the same two wires, so neither can be read. This part has only the one address: give one of them two other pins.`,
        );
      }
    }
  }
  return notes;
}

export function gadgetSummary(part: Part): string {
  if (part.kind === "bme") return `${trimmed(part.value ?? 21)} °C`;
  if (part.kind === "veml") return `${luxOf(part.set ?? 0)} lux`;
  if (part.kind === "oled") return `${orderNames(part.kind, pinOrder(part))[0]} first`;
  return hex(part.value ?? 0x30);
}

export function gadgetAnswer(part: Part, address: number): string {
  if (part.kind === "bme") return `would answer ${trimmed(part.value ?? 21)} °C, ${humidityOf(part.set ?? 0)} % humidity and ${pressureOf(part.count ?? 43)} hPa at ${hex(address)}`;
  if (part.kind === "veml") return `would answer ${luxOf(part.set ?? 0)} lux at ${hex(address)}`;
  if (part.kind === "oled") return `is listening at ${hex(address)} as an ${chipWords[part.set === 1 ? 1 : 0]}`;
  return `is listening at ${hex(address)}`;
}

export function gadgetLines(circuit: Circuit, part: Part, volts: number, lit: boolean): string[] {
  const noun = gadgetShort[part.kind] ?? "part";
  const pins = gadgetPins(circuit).find((one) => one.part.id === part.id);
  const notes = gadgetNotes(circuit, (id) => (id === part.id ? volts : undefined)).filter((note) => note.part === part.id);
  if (notes.length > 0) return notes.map((note) => note.words);
  if (volts < gadgetRules.backwardsVolts) return [`This ${noun}'s ${powerLeg(part.kind).toUpperCase()} and GND are the wrong way round.`];
  if (volts < gadgetRules.wakeVolts) return [`This ${noun} has ${trimmed(Math.max(0, volts))} V, which isn't enough to wake it.`];
  const address = pins?.address ?? 0;
  const first = `This ${noun} has ${trimmed(volts)} V and ${gadgetAnswer(part, address)}.`;
  if (part.kind === "oled") return [first, lit ? "The code has drawn on it." : "It's dark: nothing has been drawn and switched on yet."];
  return [first];
}

export function gadgetHow(part: Part): string | null {
  if (part.kind === "bme") return `Slide the room's temperature, humidity and pressure below and ${part.id} reads them next time the code asks.`;
  if (part.kind === "veml") return `Slide the light below and ${part.id} reads it next time the code asks.`;
  if (part.kind === "oled") return `Whatever the code draws shows on ${part.id}, here and on the board. Below, pick the order its four pins are in and its chip: an SH1106 shows an SSD1306's picture two columns out, and SHIFT = 2 in the Small screen starter puts that right.`;
  if (part.kind === "dial") return `Turn ${part.id} and press it with the buttons below: the code sees the count and each click.`;
  return null;
}

export function gadgetReading(part: Part, amp: (id: string) => number, watt: (id: string) => number, voltsAt: (leg: number) => number): { volts: number; amps: number; watts: number; into: number[] } {
  const names = catalogue[part.kind].legs;
  const power = powerLeg(part.kind);
  const pulled = names.filter((name) => name !== power && name !== "gnd");
  const load = amp(part.id);
  let given = 0;
  let watts = watt(part.id);
  const out = new Map<string, number>();
  for (const name of pulled) {
    const amps = amp(`${part.id}.${name}`);
    out.set(name, amps);
    given += amps;
    watts += watt(`${part.id}.${name}`);
  }
  return {
    volts: voltsAt(names.indexOf(power)) - voltsAt(names.indexOf("gnd")),
    amps: load + given,
    watts,
    into: names.map((name) => (name === power ? load + given : name === "gnd" ? -load : -(out.get(name) ?? 0))),
  };
}
