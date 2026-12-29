import { catalogue, picoPins, stripOf, type Circuit, type Hole, type Kind, type Part } from "../circuits/model.js";
import { ratings } from "../circuits/ratings.js";
import { calledIn, placeSaid, railSaid } from "./looks.js";
import { linked, sources, type Net, type Nets } from "./nets.js";
import { ampsSaid, workedOut, type State, type Trouble } from "./sums.js";

type Found = { stops: Trouble[]; minds: Trouble[] };
type Fed = { plus: string; minus: string; said: string; most: number | null; wants: string; alone?: true };

const again = "in the studio, then start again.";
const backwardsVolts = -0.3;
export const fedKinds: Readonly<Partial<Record<Kind, Fed>>> = {
  strip: { plus: "v", minus: "g", said: "5 volt and ground leads", most: 5.5, wants: "5" },
  servo: { plus: "v", minus: "gnd", said: "red and brown leads", most: null, wants: "5" },
  lcd: { plus: "vdd", minus: "vss", said: "VDD and VSS", most: 6.5, wants: "5" },
  sonar: { plus: "vcc", minus: "gnd", said: "VCC and GND", most: 6.5, wants: "5" },
  imu: { plus: "vcc", minus: "gnd", said: "VCC and GND", most: 5.5, wants: "3.3" },
  sht: { plus: "vin", minus: "gnd", said: "VIN and GND", most: 5.5, wants: "3.3" },
  lux: { plus: "vin", minus: "gnd", said: "VIN and GND", most: 5.5, wants: "3.3" },
  pir: { plus: "vcc", minus: "gnd", said: "VCC and GND", most: null, wants: "3.3" },
  beam: { plus: "vcc", minus: "gnd", said: "red and black receiver leads", most: 5.5, wants: "3.3" },
  bme: { plus: "vcc", minus: "gnd", said: "VCC and GND", most: 5.5, wants: "3.3", alone: true },
  veml: { plus: "vin", minus: "gnd", said: "VIN and GND", most: 5.5, wants: "3.3", alone: true },
  oled: { plus: "vcc", minus: "gnd", said: "VCC and GND", most: 5.5, wants: "3.3", alone: true },
  dial: { plus: "3v3", minus: "gnd", said: "3V3 and GND", most: 5.5, wants: "3.3", alone: true },
};
const twoLegged: readonly Kind[] = ["led", "resistor", "capacitor", "diode", "buzzer", "ldr", "motor"];
const [vbus, v3] = ["VBUS", "3V3(OUT)"].map((name) => picoPins.findIndex((pin) => pin.name === name)) as [number, number];
const grounds = picoPins.flatMap((pin, leg) => (pin.role === "gnd" ? [leg] : []));

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function legOf(part: Part, name: string): Hole {
  return part.at[catalogue[part.kind].legs.indexOf(name)] as Hole;
}

export function switched(circuit: Circuit): State[] {
  const buttons = circuit.parts.filter((part) => part.kind === "button").map((part) => part.id);
  const flips = Object.fromEntries(circuit.parts.filter((part) => part.kind === "switch" || part.kind === "reed").map((part) => [part.id, part.set === 1 ? 0 : 1]));
  return [{}, ...(buttons.length > 0 ? [{ pressed: buttons }] : []), ...(Object.keys(flips).length > 0 ? [{ set: flips }] : [])];
}

function fed(circuit: Circuit): Trouble[] {
  const pico = circuit.parts.some((part) => part.kind === "pico");
  const parts = circuit.parts.filter((part) => fedKinds[part.kind] !== undefined && !(fedKinds[part.kind]?.alone === true && pico));
  if (parts.length === 0) return [];
  const worked = switched(circuit).map((state) => workedOut(circuit, state)).filter((one) => one !== null);
  return parts.flatMap((part): Trouble[] => {
    const own = calledIn(circuit, part);
    const { plus, minus, said, most, wants } = fedKinds[part.kind] as Fed;
    const volts = worked.map(({ at }) => (at[stripOf(legOf(part, plus))] ?? 0) - (at[stripOf(legOf(part, minus))] ?? 0));
    if (Math.min(...volts) < backwardsVolts) return [{ part: part.id, say: `${own}'s ${said} are the wrong way round, which can kill it` }];
    const top = Math.max(...volts);
    return most !== null && top > most ? [{ part: part.id, say: `${own} would get ${Number(top.toPrecision(2))} volts, and it's built for ${wants}` }] : [];
  });
}

function endsOn(circuit: Circuit): Map<string, number> {
  const ends = new Map<string, number>();
  for (const hole of [...circuit.parts.flatMap((part) => part.at), ...circuit.wires.flatMap((wire) => [wire.from, wire.to])]) ends.set(stripOf(hole), (ends.get(stripOf(hole)) ?? 0) + 1);
  return ends;
}

function oneSided(circuit: Circuit): Trouble[] {
  const ends = endsOn(circuit);
  return circuit.parts.flatMap((part): Trouble[] => {
    if (part.kind !== "button") return [];
    const used = part.at.map((hole) => (ends.get(stripOf(hole)) ?? 0) > 1);
    if ((used[0] || used[2]) === (used[1] || used[3])) return [];
    return [{ part: part.id, say: `Only one side of ${calledIn(circuit, part)} is joined to anything, so pressing it does nothing. Its legs facing each other across the gap are always joined, so use two on a diagonal: change it ${again}` }];
  });
}

function turnedRound(circuit: Circuit, nets: Nets): Trouble[] {
  return circuit.parts.flatMap((part): Trouble[] => {
    if (part.kind !== "npn" && part.kind !== "nmos") return [];
    const [low, high, down, up] = part.kind === "npn" ? [0, 2, "emitter", "collector"] as const : [2, 1, "source", "drain"] as const;
    if (nets.of(part.at[high] as Hole).role !== "minus" || nets.of(part.at[low] as Hole).role === "minus") return [];
    return [{ part: part.id, say: `${capital(calledIn(circuit, part))} is drawn the wrong way round: its ${up} is on ground, and it's the ${down} that goes there. Turn it round ${again}` }];
  });
}

function loose(circuit: Circuit, nets: Nets): Trouble[] {
  const ends = endsOn(circuit);
  const said = (hole: Hole): string => (railSaid(hole) === null ? "nothing else is in that half of its column" : "nothing else is on that rail");
  const tail = `Put it right ${again}`;
  const spare = (hole: Hole): boolean => railSaid(hole) !== null && ["plus", "minus"].includes(nets.of(hole).role);
  for (const wire of circuit.wires) for (const hole of [wire.from, wire.to]) if (ends.get(stripOf(hole)) === 1 && !spare(hole)) return [{ part: "", say: `The ${wire.colour} wire's end in ${placeSaid(hole)} joins nothing: ${said(hole)}. ${tail}` }];
  for (const part of circuit.parts) for (const hole of part.at) if (twoLegged.includes(part.kind) && ends.get(stripOf(hole)) === 1) return [{ part: part.id, say: `${capital(calledIn(circuit, part))}'s leg in ${placeSaid(hole)} joins nothing: ${said(hole)}. ${tail}` }];
  return [];
}

function bridged(circuit: Circuit, nets: Nets): Trouble[] {
  return circuit.parts.flatMap((part): Trouble[] => {
    const [one, other] = part.at as [Hole, Hole];
    if (!twoLegged.includes(part.kind) || !nets.same(one, other)) return [];
    const own = calledIn(circuit, part);
    const how = stripOf(one) !== stripOf(other) ? `A wire joins the two ends of ${own} together` : railSaid(one) !== null ? `Both ends of ${own} are on ${railSaid(one)}, which joins them` : `Both ends of ${own} are in the same half of column ${one.replace(/^[a-z]+/, "")}, which joins them`;
    return [{ part: part.id, say: `${how}, so it does nothing. Move one ${again}` }];
  });
}

function groundsApart(circuit: Circuit, nets: Nets): Trouble[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  if (pico === undefined) return [];
  const met = new Set<Net>(pico.at.map((hole) => nets.of(hole)).filter((net) => net.legs.some(({ part }) => part !== pico)));
  for (const net of met) for (const { part } of net.legs) if (part !== pico && !sources.includes(part.kind)) for (const hole of part.at) met.add(nets.of(hole));
  return circuit.parts.flatMap((part): Trouble[] => {
    if (!sources.includes(part.kind)) return [];
    const [plus, minus] = part.at.map((hole) => nets.of(hole)) as [Net, Net];
    if (grounds.some((leg) => linked(nets, part.at[1] as Hole, pico.at[leg] as Hole))) return [];
    if (minus.legs.some((one) => sources.includes(one.part.kind) && one.leg === 0) || (!met.has(plus) && !met.has(minus))) return [];
    return [{ part: part.id, say: `${capital(calledIn(circuit, part))}'s minus isn't joined to the Pico's ground, so the Pico's signals have no way back and won't work. Join the two ${again}` }];
  });
}

function hungry(circuit: Circuit, nets: Nets): Trouble[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const on = (pin: number) => (part: Part): boolean => pico !== undefined && part.at.some((hole) => nets.same(hole, pico.at[pin] as Hole));
  const strips = circuit.parts.filter((part) => part.kind === "strip");
  const motors = circuit.parts.filter((part) => part.kind === "motor");
  const found: Trouble[] = [];
  const asks = (list: readonly Part[]): { count: number; amps: number } => {
    const count = list.reduce((sum, part) => sum + (part.count ?? 0), 0);
    return { count, amps: count * ratings.stripAmpsEach.value };
  };
  const dim = strips.find(on(v3));
  if (dim !== undefined) found.push({ part: dim.id, say: `${capital(calledIn(circuit, dim))} is fed from the 3V3 pin, which is too few volts for it and can't spare the current. Move its 5 volt lead to VBUS ${again}` });
  const byUsb = strips.filter(on(vbus));
  if (asks(byUsb).amps > ratings.usbAmps.value) found.push({ part: (byUsb[0] as Part).id, say: `At full white ${asks(byUsb).count} LEDs ask for ${ampsSaid(asks(byUsb).amps)}, and USB through the Pico gives half of one. Keep them dim in the program, or give the strip its own 5 volt supply, grounds joined.` });
  const own = strips.filter((part) => !on(vbus)(part) && !on(v3)(part));
  const rest = own.length === 0 ? null : workedOut(circuit);
  for (const part of own) {
    const volts = rest === null ? 0 : (rest.at[stripOf(part.at[0] as Hole)] ?? 0) - (rest.at[stripOf(part.at[2] as Hole)] ?? 0);
    if (volts > 0.5 && volts < ratings.stripMinVolts.value) found.push({ part: part.id, say: `${capital(calledIn(circuit, part))} gets ${Number(volts.toPrecision(2))} volts and is built for 5, so it won't light. Give it a 5 volt supply ${again}` });
  }
  if (asks(own).amps > ratings.breadboardAmps.value) found.push({ part: (own[0] as Part).id, say: `At full white ${asks(own).count} LEDs ask for ${ampsSaid(asks(own).amps)}, and a breadboard's clips take about 1. Keep them dim in the program, or run the strip's power leads straight to its supply, not through the board.` });
  const weak = motors.find(on(v3));
  if (weak !== undefined) found.push({ part: weak.id, say: `${capital(calledIn(circuit, weak))} is fed from the 3V3 pin, and an ordinary small one pulls more than that can spare as it starts. Move it to VBUS or a battery ${again.replace(/\.$/, "")}. The little buzz disc is fine there.` });
  const several = motors.filter(on(vbus));
  if (several.length > 1) found.push({ part: (several[0] as Part).id, say: `${several.length === 2 ? "Two" : String(several.length)} motors starting together ask for more than USB gives. Give them a battery of their own, its minus joined to the Pico's ground, ${again}` });
  return found;
}

export function drawnFaults(circuit: Circuit, nets: Nets): Found {
  return { stops: fed(circuit), minds: [...groundsApart(circuit, nets), ...turnedRound(circuit, nets), ...hungry(circuit, nets), ...bridged(circuit, nets), ...oneSided(circuit), ...loose(circuit, nets)] };
}
