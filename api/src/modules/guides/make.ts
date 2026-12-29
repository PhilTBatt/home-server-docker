import type { Need } from "../benchcam/types.js";
import { catalogue, columnsOf, orderNames, picoPins, pinOrder, pinsAlong, stripOf, type Circuit, type Hole, type Kind, type Part, type Wire } from "../circuits/model.js";
import { doneMost, lookDone, lookSay, markOfPart, markOfWire, sayMost, shortMost, type Guide, type GuideStep } from "./guides.js";
import { bandsOf, bandsSaid, calledIn, isElectrolytic, nameOf, needMeter, needOf, needOfWire, placeSaid, railSaid, shortEnd, shortName, wireLong } from "./looks.js";
import { faultsIn, guardOf, mostMinds, unsettled } from "./faults.js";
import { dividerOf, netsOf, sources, type Net, type Nets } from "./nets.js";
import { reached, type Reached } from "./reach.js";
import { ampsSaid, ohmsAcross, ohmsSaid, troubleIn, workedOut, type Trouble, type Worked } from "./sums.js";

export type MakeOptions = { id: string; title: string; coded?: boolean };

export const beepOhms = 50;
export const halfWay = 31;
export const flatHoles = 3;
export const buzzerHoles = 3;
export const chirpFarads = 1e-4;
const unsureSay = "The sums wouldn't settle for all of this one, so a short or too many volts could be missed. Check every power lead against the drawing before you plug it in.";
const orders: Readonly<Record<Kind, number>> = { pico: 0, imu: 1, sht: 1, lux: 1, bme: 1, veml: 1, oled: 1, dial: 1, resistor: 2, diode: 2, button: 3, switch: 3, npn: 4, ldr: 4, led: 4, capacitor: 5, buzzer: 5, pot: 5, nmos: 5, pir: 5, motor: 6, strip: 6, reed: 6, beam: 6, joystick: 6, keypad: 6, lcd: 6, servo: 6, sonar: 6, battery: 7, supply: 7 };
const firsts: Readonly<Record<Kind, number>> = { pico: 0, imu: 1, sht: 2, lux: 3, bme: 4, veml: 5, oled: 6, dial: 7, pir: 8, beam: 9, lcd: 10, keypad: 11, joystick: 12, sonar: 13, servo: 14, strip: 15, npn: 16, nmos: 17, led: 18, motor: 19, buzzer: 20, button: 21, switch: 22, reed: 23, pot: 24, ldr: 25, capacitor: 26, diode: 27, resistor: 28, battery: 29, supply: 30 };
const named: readonly Kind[] = ["imu", "sht", "lux", "pir", "bme", "veml", "oled", "dial"];
const talking: readonly Kind[] = ["imu", "sht", "lux", "bme", "veml", "oled", "dial"];
const keypadLeads: readonly string[] = ["row 1", "row 2", "row 3", "row 4", "column 1", "column 2", "column 3", "column 4"];
const servoLeads: readonly string[] = ["brown", "red", "orange"];

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function fitted(sentences: readonly string[], most: number): string {
  let text = "";
  for (const sentence of sentences) {
    if (sentence === "") continue;
    const next = text === "" ? sentence : `${text} ${sentence}`;
    if (next.length <= most) text = next;
  }
  return text;
}

function listed(items: readonly string[], joining = "and"): string {
  return items.length < 2 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} ${joining} ${items[items.length - 1]}`;
}

function legAt(circuit: Circuit, hole: Hole): { part: Part; leg: number } | null {
  const strip = stripOf(hole);
  const here = circuit.parts.flatMap((part) => part.at.flatMap((at, leg) => (stripOf(at) === strip ? [{ part, leg }] : [])));
  return here.sort((a, b) => firsts[a.part.kind] - firsts[b.part.kind])[0] ?? null;
}

function printed(part: Part, leg: number): string {
  const name = catalogue[part.kind].legs[leg] ?? "";
  return { "3vo": "3Vo", vrx: "VRx", vry: "VRy", trig: "Trig", echo: "Echo" }[name] ?? (part.kind === "joystick" && name === "vcc" ? "+5V" : name.toUpperCase());
}

function leadNames(part: Part): string[] {
  if (part.kind === "keypad") return [...keypadLeads];
  return part.at.map((_, leg) => (part.kind === "servo" ? (servoLeads[leg] as string) : printed(part, leg)));
}

function legWords(circuit: Circuit, part: Part, leg: number): string {
  if (part.kind === "pico") {
    const pin = picoPins[leg];
    if (pin === undefined || pin.gpio !== null) return pin?.name ?? "the Pico";
    return pin.role === "gnd" ? "a ground pin" : `the Pico's ${pin.name === "3V3(OUT)" ? "3V3" : pin.name} pin`;
  }
  const own = calledIn(circuit, part);
  const its = (words: string): string => `${own.replace(/ at (\S+)$/, "")}'s ${words}`;
  if (part.kind === "led" || part.kind === "buzzer" || part.kind === "capacitor") return part.kind === "capacitor" && !isElectrolytic(part) ? own : its(leg === 0 ? "long leg" : "short leg");
  if (named.includes(part.kind)) return its(printed(part, leg));
  if (part.kind === "joystick" || part.kind === "lcd" || part.kind === "sonar") return its(`${printed(part, leg)} lead`);
  if (part.kind === "keypad" || part.kind === "servo") return its(`${leadNames(part)[leg]} lead`);
  if (part.kind === "npn") return its(["emitter", "base", "collector"][leg] as string);
  if (part.kind === "nmos") return its(["gate", "drain", "source"][leg] as string);
  if (part.kind === "diode") return its(leg === 1 ? "striped end" : "plain end");
  if (part.kind === "pot" || part.kind === "switch") return its(leg === 1 ? "middle leg" : "outer leg");
  if (part.kind === "strip") return its(["5 volt lead", "data lead", "ground lead"][leg] as string);
  if (part.kind === "beam") return ["the sender's red lead", "the sender's black lead", "the receiver's red lead", "the receiver's white lead", "the receiver's black lead"][leg] as string;
  if (part.kind === "battery" || part.kind === "supply" || part.kind === "motor") return its(leg === 0 ? "red lead" : "black lead");
  return own;
}

function endWords(circuit: Circuit, hole: Hole): { after: string; short: string } {
  const rail = railSaid(hole);
  if (rail !== null) return { after: "", short: rail };
  const found = legAt(circuit, hole);
  if (found === null) return { after: "", short: hole };
  const words = legWords(circuit, found.part, found.leg);
  const pin = found.part.kind === "pico" ? picoPins[found.leg] : undefined;
  return { after: `, in line with ${words},`, short: pin?.role === "gnd" ? "ground" : words.replace(/^the Pico's (.+) pin$/, "$1") };
}

function driven(net: Net): Part | null {
  return net.legs.find(({ part, leg }) => ["led", "buzzer", "motor", "npn", "nmos", "strip"].includes(part.kind) || (part.kind === "servo" && leg === 2) || (part.kind === "sonar" && leg === 1) || (part.kind === "lcd" && leg >= 3 && leg <= 13 && leg !== 4))?.part ?? null;
}

function read(net: Net): Part | null {
  return net.legs.find(({ part, leg }) => ["button", "switch", "reed", "pot", "ldr"].includes(part.kind) || (part.kind === "pir" && leg === 1) || (part.kind === "beam" && leg === 3) || (part.kind === "joystick" && leg >= 2) || (part.kind === "sonar" && leg === 2) || part.kind === "keypad")?.part ?? null;
}

function pastResistor(nets: Nets, net: Net, from: Hole): Part | null {
  for (const { part, leg } of net.legs) {
    if (part.kind !== "resistor") continue;
    const other = part.at[1 - leg] as Hole;
    if (!nets.same(other, from)) {
      const found = driven(nets.of(other));
      if (found !== null) return found;
    }
  }
  return null;
}

function splitSaid(circuit: Circuit, wire: Wire): string {
  const rail = [wire.from, wire.to].find((hole) => railSaid(hole) !== null);
  if (circuit.board !== "full" || rail === undefined) return "";
  const columns = [...circuit.parts.flatMap((part) => part.at), ...circuit.wires.flatMap((one) => [one.from, one.to])].filter((hole) => stripOf(hole) === stripOf(rail)).map((hole) => Number(columnOf(hole)));
  return Math.min(...columns) <= halfWay && Math.max(...columns) > halfWay ? " If its printed line has a gap half way, join the two halves with a short wire." : "";
}

function bareLight(nets: Nets, part: Part): boolean {
  return part.kind === "lcd" && nets.of(part.at[14] as Hole).role === "plus" && nets.of(part.at[15] as Hole).role === "minus";
}

function whyWire(circuit: Circuit, nets: Nets, wire: Wire): string {
  const net = nets.of(wire.from);
  if (net.role === "plus" && net.legs.some(({ part }) => bareLight(nets, part)) && [wire.from, wire.to].some((hole) => legAt(circuit, hole)?.leg === 14 && legAt(circuit, hole)?.part.kind === "lcd")) return "This one is 15, so a 220 ohm resistor goes here in place of the wire.";
  if (net.legs.some(({ part, leg }) => part.kind === "lcd" && leg === 4) && net.role === "minus" && [wire.from, wire.to].some((hole) => legAt(circuit, hole)?.leg === 4 && legAt(circuit, hole)?.part.kind === "lcd")) return "RW on ground tells the screen it's only ever written to, which keeps its 5 volts off the Pico.";
  const rails = [railSaid(wire.from), railSaid(wire.to)];
  const onRail = rails.filter((rail) => rail !== null).length;
  if (net.role === "minus" || net.role === "plus") {
    if (onRail === 2) return `That joins the two ${net.role} rails.`;
    const fed = [wire.from, wire.to].filter((hole) => railSaid(hole) === null).map((hole) => legAt(circuit, hole)).filter((leg) => leg !== null);
    const other = fed.find((leg) => leg.part.kind !== "pico") ?? fed[0];
    if (other === undefined || sources.includes(other.part.kind)) return "";
    if (other.part.kind === "pico") return onRail === 0 ? "" : `${net.role === "plus" ? "That feeds the whole rail." : "That makes the whole rail ground, the way back for the current."}${splitSaid(circuit, wire)}`;
    if (["ad0", "addr"].includes(catalogue[other.part.kind].legs[other.leg] ?? "")) return `That sets which of its two addresses ${calledIn(circuit, other.part)} answers at.`;
    return net.role === "plus" ? `That's where ${calledIn(circuit, other.part)} gets its power.` : `That's the way back to minus for ${calledIn(circuit, other.part)}.`;
  }
  for (const { part, leg } of net.legs) {
    if (!talking.includes(part.kind)) continue;
    if (printed(part, leg) === "SCL") return "SCL is the clock, which keeps the two in step.";
    if (printed(part, leg) === "SDA") return part.kind === "oled" ? "SDA carries what to draw." : "SDA carries the readings.";
  }
  if (net.gpio === null) return "";
  const read1 = read(net);
  if (read1 !== null) return `That's how the Pico reads ${calledIn(circuit, read1)}.`;
  const works = driven(net) ?? pastResistor(nets, net, wire.from);
  return works === null ? "" : `That's how the Pico works ${calledIn(circuit, works)}.`;
}

function echoBy(circuit: Circuit, part: Part, nets: Nets): Part | null {
  const echoes = (net: Net): Part | null => net.legs.find((one) => one.part.kind === "sonar" && one.leg === 2)?.part ?? null;
  for (const net of part.at.map(nets.of)) {
    if (net.role === "plus" || net.role === "minus") continue;
    const own = echoes(net);
    if (own !== null) return own;
    for (const one of net.legs) {
      if (one.part.kind !== "resistor" || one.part.id === part.id) continue;
      const past = one.part.at.map(nets.of).filter((other) => other !== net).map(echoes).find((found) => found !== null);
      if (past !== undefined) return past;
    }
  }
  return null;
}

export type ResistorJob = { does: "led" | "base" | "gate" | "data" | "echo" | "contrast" | "hold" | "level" | "divide" | "fill" | "none"; for: Part | null; pin: string | null; tap: Hole | null };

export function jobOf(circuit: Circuit, part: Part, nets: Nets = netsOf(circuit)): ResistorJob {
  const ends = part.at.map((hole) => nets.of(hole));
  const open = ends.filter((net) => net.role !== "plus" && net.role !== "minus");
  const past = open.flatMap((net) => net.legs.filter((one) => one.part.kind === "button" || one.part.kind === "switch").flatMap((one) => one.part.at.map((hole) => nets.of(hole)))).filter((net) => net.role !== "plus" && net.role !== "minus");
  const legs = [...open, ...past].flatMap((net) => net.legs).filter((one) => one.part.id !== part.id);
  const first = (fits: (one: { part: Part; leg: number }) => boolean): Part | null => legs.find(fits)?.part ?? null;
  const job = (does: ResistorJob["does"], part: Part | null, pin: string | null = null, tap: Hole | null = null): ResistorJob => ({ does, for: part, pin, tap });
  const base = first((one) => one.part.kind === "npn" && one.leg === 1);
  if (base !== null) return job("base", base);
  const gate = first((one) => one.part.kind === "nmos" && one.leg === 0);
  if (gate !== null) return job("gate", gate);
  const data = first((one) => one.part.kind === "strip" && one.leg === 1);
  if (data !== null) return job("data", data);
  const contrast = first((one) => one.part.kind === "lcd" && one.leg === 2);
  if (contrast !== null) return job("contrast", contrast);
  const echo = echoBy(circuit, part, nets);
  if (echo !== null) return job("echo", echo, open.map((net) => net.gpio).find((gpio) => gpio !== null) ?? null);
  const lamp = first((one) => one.part.kind === "led");
  const pin = ends.find((net) => net.role === "pin")?.gpio ?? null;
  if (lamp !== null) return job("led", lamp, pin);
  const split = dividerOf(nets, part);
  if (split !== null) return job(split.other.kind === "resistor" ? "divide" : "level", split.other, nets.of(split.tap).gpio, split.tap);
  if (pin !== null && ends.some((net) => net.role === "plus" || net.role === "minus")) return job("hold", null, pin);
  const store = first((one) => one.part.kind === "capacitor");
  return store === null ? job("none", null, pin) : job("fill", store, pin);
}

function whyResistor(circuit: Circuit, nets: Nets, part: Part): string {
  const job = jobOf(circuit, part, nets);
  if (job.does === "none") return "";
  if (job.does === "led") return `to keep ${calledIn(circuit, job.for as Part)} from burning out`;
  const made = job.pin === null ? `to set a voltage between it and ${calledIn(circuit, job.for as Part)}` : `to make a voltage ${job.pin} can read`;
  return { base: "to keep the current into the transistor small", gate: "to steady the MOSFET's gate", data: "to protect the strip's data lead", echo: "to bring Echo's 5 volts down to what a pin can take", contrast: "to set how dark the screen's letters are", hold: `to hold ${job.pin} steady when nothing else does`, level: made, divide: made, fill: "to slow down how fast the capacitor fills" }[job.does];
}

function facing(at: readonly Hole[]): string {
  const columns = at.map((hole) => Number(hole.replace(/^[a-z]+/, "")));
  return (columns[0] as number) < (columns[1] as number) ? "the bottom rails" : "the top rails";
}

function columnOf(hole: Hole): string {
  return hole.replace(/^[a-z]+/, "");
}

const eitherSaid = (hole: Hole): string => railSaid(hole) ?? hole;

function inARow(at: readonly Hole[]): boolean {
  const [row, column] = [(at[0] as Hole).replace(/\d+$/, ""), Number(columnOf(at[0] as Hole))];
  return [1, -1].some((step) => at.every((hole, index) => hole === `${row}${column + step * index}`));
}

export function leadsSaid(part: Part): string {
  const names = leadNames(part);
  if (inARow(part.at) && railSaid(part.at[0] as Hole) === null) {
    if (part.kind === "keypad") return `rows 1 to 4 then columns 1 to 4 go in ${part.at[0]} to ${part.at[7]}, in that order`;
    if (part.kind === "lcd") return `1 to 16 go in ${part.at[0]} to ${part.at[15]}, in that order`;
  }
  const places = new Map<string, string[]>();
  part.at.forEach((hole, leg) => places.set(eitherSaid(hole), [...(places.get(eitherSaid(hole)) ?? []), names[leg] as string]));
  return listed([...places].map(([place, on], index) => `${listed(on)}${index === 0 || place.startsWith("the ") ? " in" : ""} ${place}`));
}

function leadsFirst(part: Part, long: string, brief: string): string {
  const leads = leadsSaid(part);
  return `${long}${leads}.`.length <= sayMost ? `${long}${leads}.` : `${brief}${leads}.`;
}

function onEnd(part: Part): string {
  return wireLong(part.at[0] as Hole, part.at[1] as Hole) < flatHoles ? "Those holes are too close for it to lie flat, so stand it on one end." : "";
}

function partWords(circuit: Circuit, nets: Nets, part: Part): { say: string[]; done: string } {
  const at = part.at.map(placeSaid);
  const name = nameOf(part);
  const [first, second] = [at[0] as string, at[1] as string];
  const across = `${listed(part.at.slice(0, 3))}`;
  switch (part.kind) {
    case "pico":
      return { say: [`Seat the Pico across the middle gap: pin 1 in ${part.at[0]} and pin 40 in ${part.at[39]}, its USB socket towards column ${Number(columnOf(part.at[0] as Hole)) < Number(columnOf(part.at[19] as Hole)) ? 1 : columnsOf(circuit.board)}.`, "Press it down evenly at both ends."], done: "All forty pins are in and none is bent under." };
    case "resistor": {
      const why = whyResistor(circuit, nets, part);
      return { say: [`The ${name} goes from ${first} to ${second}, either way round${why === "" ? "" : `, ${why}`}.`, onEnd(part), ...(bandsOf(part.value ?? 0).five === null ? [`${bandsSaid(part.value ?? 0)}.`] : [])], done: `One end is in ${first} and the other in ${second}.` };
    }
    case "diode": {
      const guard = guardOf(circuit, nets, part);
      const coil = guard === null ? "" : calledIn(circuit, guard.coil);
      return { say: [`The diode, a small bead with a stripe, goes from ${first} to ${second}, its striped end in ${second}.`, onEnd(part), guard === null ? "It only lets current through towards the stripe." : guard.way === "right" ? `It soaks up ${coil}'s kick when it stops.` : `Drawn this way round it lets the current straight past ${coil}, so turn it round in the studio first.`], done: `The striped end is in ${second}.` };
    }
    case "led":
      return { say: [`The ${name} goes in with its long leg in ${first} and its short leg in ${second}.`, "The long leg is plus, and the rim is flat beside the short one.", "Spread the legs gently until they reach."], done: `Long leg in ${first}, short leg in ${second}.` };
    case "capacitor":
      if (!isElectrolytic(part)) return { say: [`The ${name}, a small disc or bead, goes from ${first} to ${second}, either way round.`], done: `One leg is in ${first} and the other in ${second}.` };
      return { say: [`The ${name}, a small can, goes in with its long leg in ${first} and its short leg in ${second}.`, "The stripe down its side marks the short leg, and it must be that way round."], done: `The striped side is at ${second}.` };
    case "buzzer":
      return { say: [`The buzzer goes in with its long leg in ${first} and its short leg in ${second}.`, "The long one is plus, and there's a plus printed above it.", wireLong(part.at[0] as Hole, part.at[1] as Hole) > buzzerHoles ? "They're stiff, so bend them out gently, or run a jumper wire to one." : ""], done: `The plus printed on it is over ${first}.` };
    case "ldr":
      return { say: [`The ${name}, a small disc with a wiggly line on its face, goes from ${first} to ${second}, either way round.`, "It lets more current through in the light."], done: `One leg is in ${first} and the other in ${second}.` };
    case "button":
      return { say: [`The button sits across the middle gap, its four legs in ${listed(part.at)}.`, "If it won't go in flat, turn it a quarter."], done: "It sits flat, and it clicks." };
    case "switch":
      return { say: [`The slide switch goes in ${across}, either way round.`, `Its middle leg, in ${part.at[1]}, joins to whichever side you slide it to.`], done: "Three legs in three columns, and it slides." };
    case "pot":
      return { say: [`The ${name}, the one you turn, goes in ${across}.`, `Its middle leg, in ${part.at[1]}, is the one that moves.`], done: "Three legs in three columns, and it turns." };
    case "npn":
      return { say: [`The transistor, small and black on three legs, goes in ${across}, its flat face towards ${facing(part.at)}.`, "Its print should say PN2222. A P2N2222, BC547 or BC337 has its legs the other way round, so don't fit one: say you haven't got a PN2222."], done: `The flat face is towards ${facing(part.at)}, and its print says PN2222, not P2N2222.` };
    case "nmos":
      return { say: [`The MOSFET, black with a metal tab, goes in ${across}, its printed face towards ${facing(part.at)}.`, "It's a switch the Pico can throw, and its print should say IRLZ44N."], done: `The metal tab is towards ${facing([...part.at].reverse())}.` };
    case "joystick":
      return { say: [leadsFirst(part, "The joystick stays off the board, on five leads: ", "The joystick's leads: "), "Go by the names printed beside its pins.", "One says +5V: it gets 3.3 volts here all the same."], done: "Five leads in, each from the pin the drawing says." };
    case "keypad":
      return { say: [leadsFirst(part, "The keypad stays off the board. Its leads aren't marked, so with the keys facing you and the tail down, count from the left: ", "The keypad, keys facing you and tail down, counting from the left: ")], done: "Eight leads in, and none swapped over." };
    case "lcd":
      return { say: [leadsFirst(part, `The LCD screen stays off the board. By the ${inARow(part.at) ? "numbers" : "names"} along its top edge, `, "The LCD screen, by the names on it: "), bareLight(nets, part) ? "Its backlight may have no resistor of its own, so put 220 ohms in line with 15." : ""], done: "Sixteen leads in, 1 first." };
    case "servo":
      return { say: [leadsFirst(part, "The servo stays off the board: ", "The servo's leads: "), "Brown is ground, red is 5 volts and orange is the signal."], done: "Three leads in, and its arm can turn freely." };
    case "sonar":
      return { say: [leadsFirst(part, "The distance sensor stays off the board, on four leads: ", "The distance sensor's leads: "), "Go by the names printed beside its pins."], done: "Four leads in, and nothing in front of its two eyes." };
    case "imu":
    case "sht":
    case "lux":
    case "pir":
    case "bme":
    case "veml":
    case "dial":
      return { say: [`The ${name} goes in ${part.at[0]} to ${part.at[part.at.length - 1]}, its ${printed(part, 0)} pin in column ${columnOf(part.at[0] as Hole)}.`, "The names are printed beside the pins, and makers differ: if yours run in another order, each wire goes to its name, not to the hole."], done: `The pins run ${listed(part.at.map((_, leg) => printed(part, leg)))}, starting in column ${columnOf(part.at[0] as Hole)}.` };
    case "oled": {
      const [holes, names] = [pinsAlong(part), orderNames(part.kind, pinOrder(part))];
      const column = columnOf(holes[0] as Hole);
      return { say: [`The ${name} goes in ${holes[0]} to ${holes[holes.length - 1]}, its ${names[0]} pin in column ${column}.`, `Read the four letters printed by its pins first: this is drawn ${names.join(" ")}.`, `If yours says ${names[1]} first, swap the ${names[0]} and ${names[1]} wires, or tap the screen in the studio and pick its order.`], done: `The pins run ${listed(names)}, starting in column ${column}.` };
    }
    case "motor":
      return { say: [`The motor stays off the board: one lead goes in ${first} and the other in ${second}.`, "Swapping them only turns it the other way."], done: "Two leads in, and the shaft can turn freely." };
    case "strip":
      return { say: [`The LED strip stays off the board: its 5 volt lead goes in ${first}, its data lead in ${second} and its ground lead in ${at[2]}.`, "Wire the end its printed arrows point away from."], done: "Three leads in, at the end the arrows leave from." };
    case "reed":
      return { say: [`The door contact stays off the board: its two leads go in ${first} and ${second}, either way round.`, "It joins them when its magnet is near."], done: "Two leads in two holes." };
    case "beam":
      return { say: [`The beam pair stays off the board. The sender's red and black go in ${listed(part.at.slice(0, 2).map(eitherSaid))}, then the receiver's red, white and black in ${listed(part.at.slice(2).map(eitherSaid))}.`], done: "Five leads in, in that order." };
    case "battery":
    case "supply": {
      const what = part.kind === "battery" ? "battery" : "5 volt supply";
      return { say: [`Now the power. The ${what}'s black lead goes in ${second}, then its red lead in ${first}.`, "If anything gets warm or smells, pull the red lead straight out."], done: "Nothing is getting warm, and nothing smells." };
    }
  }
}

function lengthThenPlace(a: Wire, b: Wire): number {
  return wireLong(a.from, a.to) - wireLong(b.from, b.to) || Number(columnOf(a.from)) - Number(columnOf(b.from)) || a.id.localeCompare(b.id);
}

export function partOrder(circuit: Circuit): Part[] {
  const least = (part: Part): number => Math.min(...part.at.map((hole) => Number(columnOf(hole))));
  return [...circuit.parts].sort((a, b) => orders[a.kind] - orders[b.kind] || least(a) - least(b) || a.id.localeCompare(b.id));
}

export function wireOrder(circuit: Circuit): Wire[] {
  const nets = netsOf(circuit);
  const rank = (wire: Wire): number => {
    const role = nets.of(wire.from).role;
    if (role !== "plus" && role !== "minus") return 2;
    const rail = railSaid(wire.from) !== null || railSaid(wire.to) !== null;
    const feeds = [wire.from, wire.to].every((hole) => railSaid(hole) !== null || legAt(circuit, hole)?.part.kind === "pico");
    return rail && feeds ? 0 : 1;
  };
  return [...circuit.wires].sort((a, b) => rank(a) - rank(b) || lengthThenPlace(a, b));
}

function wireShort(circuit: Circuit, nets: Nets, wire: Wire): string {
  const ends = [wire.from, wire.to].map((hole) => ({ rail: railSaid(hole) !== null, at: legAt(circuit, hole) }));
  const named = (words: string): string => `${capital(wire.colour)}: ${words}`;
  const pico = ends.find(({ at }) => at?.part.kind === "pico");
  const pin = pico === undefined ? undefined : picoPins[pico.at?.leg ?? -1];
  const other = ends.find(({ at, rail }) => !rail && at !== null && at.part.kind !== "pico" && at.part.kind !== "resistor") ?? ends.find(({ at, rail }) => !rail && at !== null && at.part.kind !== "pico");
  if (ends.every(({ rail }) => rail)) return named("rails");
  if (other?.at === undefined || other.at === null) return pin === undefined ? named(wire.from) : named(pin.role === "gnd" ? "ground" : pin.name === "3V3(OUT)" ? "3V3" : pin.name === "VBUS" ? "5 volts" : pin.name);
  const { part, leg } = other.at;
  const role = nets.of(wire.from).role;
  const own = part.kind === "keypad" ? (keypadLeads[leg] as string).replace("column", "col") : part.kind === "servo" ? "servo" : printed(part, leg);
  return named(part.kind === "lcd" || (role !== "plus" && role !== "minus") && (talking.includes(part.kind) || ["joystick", "keypad", "sonar"].includes(part.kind)) ? own : shortEnd(part.kind));
}

export function shortened(steps: readonly GuideStep[]): GuideStep[] {
  const fits = (words: string): string => (words.length <= shortMost ? words : words.slice(0, shortMost).trimEnd());
  const counts = new Map<string, number>();
  for (const step of steps) counts.set(fits(step.short), (counts.get(fits(step.short)) ?? 0) + 1);
  const used = new Set([...counts].filter(([, count]) => count === 1).map(([words]) => words));
  return steps.map((step) => {
    const first = fits(step.short);
    if (counts.get(first) === 1) return { ...step, short: first };
    const holes = step.mark?.holes ?? [];
    const base = step.mark?.wire ? first.replace(/:.*$/, ":") : first.replace(/ \S*\d\S*(?: ohm)?$/, "");
    const tries = [first, ...holes.map((hole) => `${base} ${hole}`), ...holes.map((hole) => `${base.split(" ")[0]} ${hole}`), ...steps.map((_, index) => `${base.slice(0, shortMost - 4).trimEnd()} ${index + 2}`)];
    const short = tries.find((one) => one.length <= shortMost && !used.has(one)) ?? first;
    used.add(short);
    return { ...step, short };
  });
}

function drewSaid(was: Reached["was"], id: string): string {
  const moves = was.get(id);
  return moves === undefined ? "" : `The studio has it in ${listed(moves.map(({ hole }) => placeSaid(hole)))}, under ${(moves[0] as { under: string }).under}, where it can't go.`;
}

function wireStep(circuit: Circuit, nets: Nets, wire: Wire, was: Reached["was"]): GuideStep {
  const from = endWords(circuit, wire.from);
  const to = endWords(circuit, wire.to);
  const say = `${capital(wire.colour)} wire from ${placeSaid(wire.from)}${from.after} to ${placeSaid(wire.to)}${to.after.replace(/,$/, "")}.`;
  const met = from.short === to.short || from.short === wire.from || to.short === wire.to ? "Both ends are pushed right in." : `${capital(from.short)} meets ${to.short}.`;
  return { id: wire.id, short: wireShort(circuit, nets, wire), say: fitted([say, drewSaid(was, wire.id), whyWire(circuit, nets, wire)], sayMost), done: fitted([met], doneMost) || "Both ends are pushed right in.", wire: wire.id, kind: "wire", need: needOfWire(wire), mark: markOfWire(wire) };
}

function partStep(circuit: Circuit, nets: Nets, part: Part, was: Reached["was"]): GuideStep {
  const words = partWords(circuit, nets, part);
  return { id: part.id, short: shortName(part), say: fitted([...words.say, drewSaid(was, part.id)], sayMost), done: fitted([words.done], doneMost) || "It's in, and sits flat.", part: part.id, kind: sources.includes(part.kind) ? "power" : "part", need: needOf(part), mark: markOfPart(part) };
}

type Feed = { said: string; from: string; holes: [Hole, Hole] };

function probesSaid(plus: Hole, minus: Hole): string {
  const rails = [railSaid(plus), railSaid(minus)];
  return rails.every((rail) => rail !== null) ? `between ${rails[0]} and ${rails[1]}` : `between plus, ${rails[0] ?? plus}, and minus, ${rails[1] ?? minus}`;
}

const picoFeeds: readonly { leg: number; said: string; from: string }[] = [
  { leg: 35, said: "between the Pico's 3V3 pin and its ground pin", from: "3V3 to ground" },
  { leg: 39, said: "between VBUS, the Pico's 5 volt pin, and ground", from: "VBUS to ground" },
  { leg: 38, said: "between the Pico's VSYS pin and ground", from: "VSYS to ground" },
];

export function feedsOf(circuit: Circuit, nets: Nets = netsOf(circuit)): Feed[] {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  const supplies = circuit.parts.filter((part) => sources.includes(part.kind)).filter((part, index, all) => !all.slice(0, index).some((one) => nets.same(one.at[0] as Hole, part.at[0] as Hole) && nets.same(one.at[1] as Hole, part.at[1] as Hole)));
  const own = supplies.map((part): Feed => ({ said: probesSaid(part.at[0] as Hole, part.at[1] as Hole), from: "plus to minus", holes: [part.at[0] as Hole, part.at[1] as Hole] }));
  if (pico === undefined) return own;
  const pins = picoFeeds.map(({ leg, said, from }) => ({ said, from, holes: [pico.at[leg], pico.at[37]] as [Hole, Hole] }));
  const used = pins.filter(({ holes: [plus] }) => nets.of(plus).legs.some(({ part }) => part !== pico) && !supplies.some((part) => nets.same(part.at[0] as Hole, plus)));
  const all = [...used, ...own];
  return all.length === 0 ? pins.slice(0, 1) : all;
}

export const mostChecks = 6;

function checkSteps(circuit: Circuit, nets: Nets): GuideStep[] {
  const feeds = feedsOf(circuit, nets);
  const wired = circuit.wires.length > 0;
  const start = "Before any power, put the meter on continuity, the setting that beeps.";
  const beeps = wired ? "Each wire should beep end to end." : "";
  if (feeds.length === 0) return [{ id: "check", short: "Meter check", say: fitted([start, beeps], sayMost), done: wired ? "Every wire beeps end to end." : "No beep between two parts that shouldn't touch.", kind: "check", need: needMeter, mark: null }];
  const probes = circuit.parts.some((part) => part.kind === "pico") ? "" : "Probes won't fit the holes, so touch a wire put in each.";
  const more = feeds.length - mostChecks;
  let beeping = true;
  return feeds.slice(0, mostChecks).map((feed, index): GuideStep => {
    const ohms = ohmsAcross(circuit, feed.holes[0], feed.holes[1]);
    const rest = more > 0 && index === mostChecks - 1 ? "Do the same for every other battery and supply, its plus to its minus." : "";
    const shape = { id: index === 0 ? "check" : `check-${index + 1}`, short: index === 0 ? "Meter check" : `Meter check ${index + 1}`, kind: "check" as const, need: needMeter, mark: { holes: [...feed.holes], wire: null, part: null } };
    if (ohms !== null && ohms >= 1 && ohms < beepOhms) {
      beeping = false;
      const then = index === 0 && wired ? "Then on the setting that beeps, each wire should beep end to end." : "";
      return { ...shape, say: fitted([`${index === 0 ? "Before any power, put the meter on ohms." : "Still no power, and the meter on ohms."} ${capital(feed.said)}, it should read about ${ohmsSaid(ohms)}, never next to nothing.`, then, rest], sayMost), done: `About ${ohmsSaid(ohms)} from ${feed.from}, not a dead short.` };
    }
    const chirp = circuit.parts.some((part) => part.kind === "capacitor" && (part.value ?? 0) >= chirpFarads && feed.holes.every((hole, end) => nets.same(hole, part.at[end] as Hole))) ? "One short chirp is the big capacitor filling." : "";
    const next = beeping ? "Still no power, and the meter still set to beep." : "Still no power. Put the meter on the setting that beeps.";
    beeping = true;
    return { ...shape, say: fitted([`${index === 0 ? start : next} It must not beep ${feed.said}${index === 0 ? "" : " either"}.`, chirp, index === 0 ? beeps : "", rest, probes], sayMost), done: `No beep from ${feed.from}.` };
  });
}

function feedsPico(circuit: Circuit, nets: Nets): Part | null {
  const pico = circuit.parts.find((part) => part.kind === "pico");
  if (pico === undefined) return null;
  return circuit.parts.find((part) => sources.includes(part.kind) && [35, 38, 39].some((leg) => nets.same(part.at[0] as Hole, pico.at[leg] as Hole))) ?? null;
}

function picoPower(circuit: Circuit, nets: Nets, coded: boolean): GuideStep {
  const feeder = feedsPico(circuit, nets);
  const program = coded ? "Its program is the one in the studio, saved on the real board as main.py." : "";
  if (feeder !== null) return { id: "power-pico", short: "USB lead out", say: fitted([`${capital(calledIn(circuit, feeder))} is going to feed the Pico as well, so take its USB lead out first and leave it out while that's in.`, program], sayMost), done: "The Pico's USB lead is out.", kind: "words", need: null, mark: null };
  const others = circuit.parts.some((part) => sources.includes(part.kind));
  return { id: "power-pico", short: "Plug it in", say: fitted([`${others ? "Then plug" : "Now the power. Plug"} the Pico's USB lead into the laptop or a charger.`, program, "If anything gets warm or smells, pull it straight out."], sayMost), done: "Nothing is getting warm, and nothing smells.", kind: "power", need: null, mark: null };
}

function doing(circuit: Circuit, id: string): string {
  const part = circuit.parts.find((one) => one.id === id) as Part;
  return `${calledIn(circuit, part)} should ${part.kind === "led" ? "light" : part.kind === "buzzer" ? "sound" : "spin"}`;
}

function stopping(circuit: Circuit, id: string): string {
  const part = circuit.parts.find((one) => one.id === id) as Part;
  return `${calledIn(circuit, part)} should ${part.kind === "led" ? "go out" : "stop"}`;
}

function changed(circuit: Circuit, rest: Worked, then: Worked | null): string | null {
  if (then === null) return null;
  const on = then.on.filter((id) => !rest.on.includes(id)).map((id) => doing(circuit, id));
  const off = rest.on.filter((id) => !then.on.includes(id)).map((id) => stopping(circuit, id));
  const all = [...on, ...off];
  return all.length === 0 || all.length > 3 ? (all.length === 0 ? null : "that should change what's lit") : listed(all);
}

export function expected(circuit: Circuit, coded = circuit.code.trim() !== ""): { say: string; done: string } {
  const source = circuit.parts.find((part) => sources.includes(part.kind));
  const pico = circuit.parts.some((part) => part.kind === "pico");
  if (pico && coded) return { say: "What it does from here is up to its program, so run it in the studio first to see what to look for. If the real one differs, ask me why.", done: "It does what the studio's one does." };
  if (source === undefined && !pico) return { say: "There's no battery or supply in this drawing, so there's nothing to switch on yet. Add one in the studio when you know what will power it.", done: "The board matches the drawing." };
  const rest = workedOut(circuit);
  if (rest === null) return { say: "The sums wouldn't settle for this one, so I can't say what it should do. Run it in the studio and compare.", done: "It does what the studio's one does." };
  const lines: string[] = [];
  if (rest.on.length > 3) lines.push(`${rest.on.length} things should come on straight away, the same ones as in the studio.`);
  else if (rest.on.length > 0) lines.push(`Straight away, ${listed(rest.on.map((id) => doing(circuit, id)))}${rest.on.length === 1 && circuit.parts.find((part) => part.id === rest.on[0])?.kind === "led" ? `, on about ${ampsSaid(rest.amps[rest.on[0] as string] ?? 0)}` : ""}.`);
  for (const part of circuit.parts) {
    if (part.kind === "button") {
      const then = changed(circuit, rest, workedOut(circuit, { pressed: [part.id] }));
      if (then !== null) lines.push(`Hold ${calledIn(circuit, part)}, and ${then}.`);
    } else if (part.kind === "switch") {
      const then = changed(circuit, rest, workedOut(circuit, { set: { [part.id]: part.set === 1 ? 0 : 1 } }));
      if (then !== null) lines.push(`Push ${calledIn(circuit, part)} over, and ${then}.`);
    } else if (part.kind === "pot" || part.kind === "ldr") {
      const [low, high] = [workedOut(circuit, { set: { [part.id]: 0 } }), workedOut(circuit, { set: { [part.id]: 1 } })];
      const lamp = circuit.parts.find((one) => one.kind === "led" && low !== null && high !== null && Math.max(low.amps[one.id] ?? 0, high.amps[one.id] ?? 0) > 2 * Math.max(5e-4, Math.min(low.amps[one.id] ?? 0, high.amps[one.id] ?? 0)));
      if (lamp !== undefined) lines.push(part.kind === "pot" ? `Turn ${calledIn(circuit, part)}, and ${calledIn(circuit, lamp)} should go from dim to bright.` : `Cover ${calledIn(circuit, part)} with a finger, and ${calledIn(circuit, lamp)} should change.`);
    }
  }
  if (lines.length === 0 && (pico || source === undefined)) return { say: "The Pico has no program yet, so nothing here happens until you give it one in the studio. No smoke and no heat is all you want for now.", done: "The Pico is powered and nothing is warm." };
  if (lines.length === 0 && source !== undefined) {
    const volts = rest.volts[source.id] ?? 0;
    return { say: `By the sums nothing here lights, sounds or spins. The meter on volts, ${railSaid(source.at[0] as Hole) ?? source.at[0]} to ${railSaid(source.at[1] as Hole) ?? source.at[1]}, should read about ${Number(volts.toPrecision(2))}.`, done: "The meter reads about that." };
  }
  return { say: fitted([...lines, "If it doesn't, ask me why."], sayMost), done: rest.on.length > 0 ? "It does that straight away." : "It does that each time." };
}

function stopSteps(trouble: Trouble, circuit: Circuit): { first: GuideStep; last: GuideStep } {
  const part = circuit.parts.find((one) => one.id === trouble.part);
  const mark = part === undefined ? null : markOfPart(part);
  return {
    first: { id: "stop", short: "Stop first", say: fitted([`Stop first. By the sums, ${trouble.say}.`, "Put that right in the studio before you build it, then start again."], sayMost), done: "The studio runs it with nothing marked as wrong.", kind: "words", need: null, mark },
    last: { id: "no-power", short: "Leave power off", say: fitted(["Leave the power off this one.", `By the sums, ${trouble.say}.`, "Put it right in the studio first."], sayMost), done: "The battery is out, and every lead is unplugged.", kind: "words", need: null, mark: null },
  };
}

function mindStep(mind: Trouble, index: number, circuit: Circuit): GuideStep {
  const part = circuit.parts.find((one) => one.id === mind.part);
  return { id: index === 0 ? "mind" : `mind-${index + 1}`, short: index === 0 ? "Before you start" : `And this ${index + 1}`, say: fitted([index === 0 ? "One thing before you start." : "And another.", mind.say], sayMost), done: "It's put right in the studio, or you've chosen to leave it.", kind: "words", need: null, mark: part === undefined ? null : markOfPart(part) };
}

export function guideFrom(drawn: Circuit, options: MakeOptions): Guide {
  const { circuit, was, stuck } = reached(drawn);
  const nets = netsOf(circuit);
  const coded = options.coded ?? circuit.code.trim() !== "";
  const order = partOrder(circuit);
  const faults = faultsIn(circuit, nets);
  const trouble = faults.stop ?? troubleIn(circuit);
  const stop = trouble === null ? null : stopSteps(trouble, circuit);
  const unsure: Trouble[] = stop === null && unsettled(circuit) ? [{ part: "", say: unsureSay }] : [];
  const steps: GuideStep[] = [
    ...(stop === null ? [] : [stop.first]),
    ...[...unsure, ...stuck, ...faults.minds].slice(0, mostMinds).map((mind, index) => mindStep(mind, index, circuit)),
    ...order.filter((part) => !sources.includes(part.kind)).map((part) => partStep(circuit, nets, part, was)),
    ...wireOrder(circuit).map((wire) => wireStep(circuit, nets, wire, was)),
    ...checkSteps(circuit, nets),
    { id: "look", short: "Look it over", say: lookSay, done: lookDone, kind: "look", need: null as Need | null, mark: null },
  ];
  if (stop !== null) steps.push(stop.last);
  else {
    const feeds = order.filter((part) => sources.includes(part.kind)).map((part) => partStep(circuit, nets, part, was));
    const usb = order.some((part) => part.kind === "pico") ? [picoPower(circuit, nets, coded)] : [];
    steps.push(...(usb[0]?.kind === "power" ? [...feeds, ...usb] : [...usb, ...feeds]));
    steps.push({ id: "expect", short: "What it does", ...expected(circuit, coded), kind: "words", need: null, mark: null });
  }
  return { id: options.id, title: options.title, names: [], starter: null, steps: shortened(steps), circuit: { ...circuit, code: "" } };
}
