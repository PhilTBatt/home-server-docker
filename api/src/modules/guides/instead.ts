import { catalogue, ledColours, stripOf, wireColours, type Circuit, type Hole, type Kind, type LedColour, type Part, type WireColour } from "../circuits/model.js";
import { faradsIn, matchNeed, ohmsIn, turnedLegs, type DrawerPart, type Need } from "../circuits/owned.js";
import { ratings } from "../circuits/ratings.js";
import type { Drawer } from "../parts/drawer.js";
import { faultsIn } from "./faults.js";
import { fitted, jobOf, type ResistorJob } from "./make.js";
import { netsOf } from "./nets.js";
import { amountOf, bandsSaid, calledIn, isElectrolytic, nameOf } from "./looks.js";
import { ampsSaid, statesOf, workedOut, type State, type Worked } from "./sums.js";
import type { Walk } from "./walk.js";

export type Missing = { kind: Kind | "wire" | "meter" | "breadboard" | null; value: number | null; colour: string | null };
type Row = { value: number; count: number; place: string | null };
type Choice = { value: number; how: "one" | "end to end" | "side by side"; parts: number[]; place: string | null; cost: number };

export const withoutMost = 420;
export const noDrawingSay = "There's no drawing for this one, so I can't work out what else would do.";
export const notInThisSay = "I couldn't tell which part you mean. Say it like: I haven't got a 220 ohm resistor.";
export const meterSay = "Nothing else does the meter's job properly, so leave the power off until you have one. You can fit everything up to that step.";
export const picoSay = "Any Pico fits there: a Pico, Pico W, Pico 2 or Pico 2 W all have the same pins. Nothing else would do.";
const triedMost = 14;
const brightEnough = 0.3;

const spans: Readonly<Record<ResistorJob["does"], readonly [number, number]>> = { led: [0.3, 5], base: [0.3, 2.2], gate: [0.2, 10], data: [0.4, 1.6], echo: [0.7, 1.4], contrast: [0.2, 1.1], hold: [0.2, 10], level: [0.2, 5], divide: [0.2, 5], fill: [0.5, 2], none: [0.85, 1.15] };
const series: readonly number[] = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const voltsMove = 0.05;
const voltsLeast = 0.03;
const pinMove = 0.165;
const capVolts: readonly number[] = [6.3, 10, 16, 25, 35, 50];

const ones: readonly string[] = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const tens: readonly string[] = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];

function small(word: string): number | null {
  if (/^\d+(?:\.\d+)?$/.test(word)) return Number(word);
  if (ones.includes(word)) return ones.indexOf(word);
  return tens.includes(word) ? (tens.indexOf(word) + 2) * 10 : null;
}

export function digitsIn(said: string): string {
  const words = said.split(" ");
  const out: string[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const first = small(words[at] as string) ?? (/^(?:hundred|thousand)$/.test(words[at] as string) ? 1 : null);
    if (first === null || (words[at] === "one" && small(words[at + 1] ?? "") === null && !/^(?:hundred|thousand|k|kay|kilo|kilohms?|meg|megohms?|ohms?|point|micro|microfarads?|nanofarads?)$/.test(words[at + 1] ?? ""))) {
      out.push(words[at] as string);
      continue;
    }
    let total = first;
    let next = small(words[at] as string) === null ? at : at + 1;
    const read = (): number | null => small(words[next] ?? "");
    if (words[next] === "point") {
      const after = small(words[next + 1] ?? "");
      if (after !== null) {
        total = Number(`${total}.${after}`);
        next += 2;
      }
    } else {
      if (words[next] === "hundred") {
        total *= 100;
        next += 1;
        if (words[next] === "and" && small(words[next + 1] ?? "") !== null) next += 1;
      } else if (total >= 1 && total <= 9 && read() !== null && (read() as number) >= 10) total *= 100;
      if (read() !== null && (read() as number) < 100 && total % 100 === 0 && total > 0) {
        total += read() as number;
        next += 1;
      }
      if (read() !== null && (read() as number) < 10 && total % 10 === 0 && total % 100 !== 0 && total > 10) {
        total += read() as number;
        next += 1;
      }
    }
    if (words[next] === "thousand") {
      total *= 1000;
      next += 1;
    }
    out.push(String(total));
    at = next - 1;
  }
  return out.join(" ");
}

const leading = /^(?:(?:i|we)(?: have not|'ve not| haven't| havent) got|(?:i|we)(?: don't| dont| do not) have|(?:i|we)(?: can't| cant| cannot) find|(?:i|we)(?:'ve| have) (?:got no|run out of|lost)|(?:i|we)(?:'m|'re| am| are) (?:out of|missing)|there(?:'s| is| are) no|what (?:else )?can i use instead of|what else would do for|what can i use for) /;
const kindSaid: readonly (readonly [RegExp, NonNullable<Missing["kind"]>])[] = [
  [/\b(?:multi ?)?meter\b/, "meter"],
  [/\bbread ?board\b/, "breadboard"],
  [/\b(?:wires?|jumpers?)\b/, "wire"],
  [/\b(?:light dependent resistor|light sensing resistor|photoresistor|ldr)\b|\blight(?:'?s)? resistor\b/, "ldr"],
  [/\bresistors?\b/, "resistor"],
  [/\bled strip\b|\bstrip\b/, "strip"],
  [/\b(?:oled|o led|small screen|little screen)\b/, "oled"],
  [/\b(?:lcd|l c d|screen|display)\b/, "lcd"],
  [/\bleds?\b|\bl e d\b/, "led"],
  [/\bcapacitors?\b|\bcaps?\b|farads?\b|\buf\b/, "capacitor"],
  [/\bkey ?pad\b/, "keypad"],
  [/\bjoy ?stick\b|\bthumb ?stick\b/, "joystick"],
  [/\bslide switch\b|\bswitch\b/, "switch"],
  [/\bbuttons?\b/, "button"],
  [/\bmosfet\b/, "nmos"],
  [/\btransistors?\b|\b2222\b/, "npn"],
  [/\bdiodes?\b/, "diode"],
  [/\bservos?\b/, "servo"],
  [/\bmotor\b/, "motor"],
  [/\bbuzzer\b/, "buzzer"],
  [/\bdial\b|\bencoder\b/, "dial"],
  [/\bpotentiometer\b|\bpot\b|\bknob\b/, "pot"],
  [/\bpico\b/, "pico"],
  [/\bsupply\b/, "supply"],
  [/\bbatter(?:y|ies)\b|\bvolts?\b/, "battery"],
  [/\bdistance sensor\b|\bultra ?sonic\b|\bhc ?sr ?04\b/, "sonar"],
  [/\bair sensor\b|\bpressure sensor\b|\bbme ?280\b/, "bme"],
  [/\bveml ?7700\b/, "veml"],
  [/\btilt sensor\b/, "imu"],
  [/\btemperature sensor\b|\bhumidity\b/, "sht"],
  [/\blight sensor\b/, "lux"],
  [/\bmotion sensor\b/, "pir"],
  [/\bcontact\b/, "reed"],
  [/\bbeam\b/, "beam"],
  [/\b(?:kil|meg)?ohms?\b/, "resistor"],
];

const valued: readonly NonNullable<Missing["kind"]>[] = ["resistor", "capacitor", "pot", "battery", "supply"];

export function missingIn(said: string): Missing {
  const lowered = said.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[µμ]/g, "u").replace(/[Ωω]/g, " ohm ").replace(/[^a-z0-9.' ]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/\b(\d+)k(\d+)\b/g, "$1.$2 k").replace(/(\d)(ohms?|k|m|uf|nf|pf|v)\b/g, "$1 $2").replace(/ {2,}/g, " ").trim();
  const text = digitsIn(lowered.replace(leading, "").replace(/^(?:a|an|any|the|one of the|some|another) /, ""));
  const kind = kindSaid.find(([pattern]) => pattern.test(text))?.[1] ?? null;
  const number = /\b(\d+(?:\.\d+)?) ?(k|kay|kilo ?ohms?|kilohms?|kilo|meg|megs|megohms?|uf|microfarads?|micro|nf|nanofarads?|pf|picofarads?|volts?|v|ohms?)?\b/.exec(text);
  const unit = number?.[2] ?? "";
  const scale = /^k/.test(unit) ? 1e3 : /^meg/.test(unit) ? 1e6 : /^(?:uf|micro)/.test(unit) ? 1e-6 : /^n/.test(unit) ? 1e-9 : /^p/.test(unit) ? 1e-12 : kind === "capacitor" ? 1e-6 : 1;
  const howMany = number !== null && unit === "" && Number(number[1]) <= 20 && new RegExp(`\\b${number[1]} (?:[a-z]+ ){0,2}(?:resistors|capacitors|caps|batteries|knobs|pots)\\b`).test(text);
  const value = number === null || howMany || (kind !== null && !valued.includes(kind)) || (kind === "supply" && /^v/.test(unit)) ? null : Number(number[1]) * scale;
  const colour = [...wireColours, ...ledColours].find((one) => new RegExp(`\\b${one}\\b`).test(text)) ?? null;
  const unitKind = /^(?:uf|micro|n|p)/.test(unit) ? "capacitor" : /^v/.test(unit) ? "battery" : null;
  return { kind: kind ?? unitKind ?? (value !== null ? "resistor" : null), value, colour };
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.abs(b) * 0.011;
}

function rowsOf(kind: "resistor" | "capacitor" | "pot", drawer: readonly DrawerPart[], circuit: Circuit, missing: Part): Row[] {
  const rows: Row[] = [];
  for (const part of drawer) {
    for (const value of kind === "capacitor" ? faradsIn(part.name) : ohmsIn(part.name)) {
      if (matchNeed({ key: "", kind, count: 1, words: "", value }, [{ ...part, count: 1 }]).how !== "sure") continue;
      const used = circuit.parts.filter((one) => one.id !== missing.id && one.kind === kind && near(one.value ?? 0, value)).length;
      const count = part.count - used;
      if (count > 0 && !rows.some((row) => near(row.value, value))) rows.push({ value, count, place: part.place });
    }
  }
  return rows;
}

function swapped(circuit: Circuit, id: string, fields: Partial<Part>): Circuit {
  return { ...circuit, parts: circuit.parts.map((part) => (part.id === id ? { ...part, ...fields } : part)) };
}

function sound(circuit: Circuit, minds = Number.POSITIVE_INFINITY): boolean {
  const faults = faultsIn(circuit, netsOf(circuit));
  return faults.stop === null && faults.minds.length <= minds;
}

function several(kind: "resistor" | "capacitor", value: number): string {
  const one = amountOf(kind, value);
  return /^1 /.test(one) ? one : `${one}s`;
}

type Rest = { states: State[]; worked: (Worked | null)[] };

function restOf(circuit: Circuit): Rest {
  const states = statesOf(circuit);
  return { states, worked: states.map((state) => workedOut(circuit, state)) };
}

function whereItCarries(rest: Rest, id: string): Rest {
  const kept = rest.states.flatMap((_, index) => (index === 0 || rest.worked[index] === null || Math.abs(rest.worked[index]?.amps[id] ?? 0) > 1e-7 ? [index] : []));
  return { states: kept.map((index) => rest.states[index] as State), worked: kept.map((index) => rest.worked[index] ?? null) };
}

function mostAmps(rest: Rest, id: string): number {
  return Math.max(0, ...rest.worked.map((one) => one?.amps[id] ?? 0));
}

export function stillFits(rest: Rest, changed: Circuit, lamp: string | null): Rest | null {
  const worked: (Worked | null)[] = [];
  for (const [index, state] of rest.states.entries()) {
    const before = rest.worked[index] ?? null;
    const after = workedOut(changed, state);
    if (before === null || after === null || after.trouble !== null || [...before.on].sort().join() !== [...after.on].sort().join()) return null;
    worked.push(after);
  }
  const then = { states: rest.states, worked };
  if (lamp !== null && mostAmps(then, lamp) > Math.max(ratings.ledWarnAmps.value, mostAmps(rest, lamp)) * 1.0001) return null;
  return then;
}

function voltsHold(circuit: Circuit, job: ResistorJob, before: Rest, after: Rest): boolean {
  if (!["hold", "level", "divide", "echo", "none"].includes(job.does)) return true;
  const nets = netsOf(circuit);
  const pins = circuit.parts.flatMap((part) => (part.kind === "pico" ? part.at.filter((hole) => nets.of(hole).role === "pin") : []));
  return before.worked.every((was, index) => {
    const now = after.worked[index] ?? null;
    if (was === null || now === null) return was === now;
    const moved = (hole: Hole): number => Math.abs((now.at[stripOf(hole)] ?? 0) - (was.at[stripOf(hole)] ?? 0));
    if (pins.some((hole) => moved(hole) > pinMove)) return false;
    return job.tap === null || moved(job.tap) <= Math.max(voltsLeast, voltsMove * Math.abs(was.at[stripOf(job.tap)] ?? 0));
  });
}

function tapWords(job: ResistorJob, before: Rest, after: Rest): string {
  const at = (rest: Rest): number => rest.worked[0]?.at[stripOf(job.tap as Hole)] ?? 0;
  const [was, now] = [voltsSaid(at(before)), voltsSaid(at(after))];
  return job.does === "level" || was === now ? "The voltage it makes stays about the same." : `The voltage it makes goes from ${was} volts to ${now}, which is near enough.`;
}

function voltsSaid(volts: number): string {
  return String(Number(volts.toPrecision(3)));
}

function choicesOf(rows: readonly Row[], target: number, span: readonly [number, number], adds: "end to end" | "side by side"): Choice[] {
  const choices: Choice[] = [];
  const offer = (value: number, how: Choice["how"], parts: number[], place: string | null): void => {
    const ratio = value / target;
    if (ratio < span[0] || ratio > span[1]) return;
    choices.push({ value, how, parts, place, cost: Math.abs(Math.log(ratio)) + (parts.length > 1 ? 0.3 : 0) + (ratio < 0.99 ? 0.15 : 0) });
  };
  rows.forEach((one, index) => {
    offer(one.value, "one", [one.value], one.place);
    for (const other of rows.slice(index)) {
      if (other === one && one.count < 2) continue;
      const together = (one.value * other.value) / (one.value + other.value);
      const pair = [one.value, other.value].sort((a, b) => a - b);
      offer(one.value + other.value, adds, pair, one.place);
      offer(together, adds === "end to end" ? "side by side" : "end to end", pair, one.place);
    }
  });
  return choices.sort((a, b) => a.cost - b.cost);
}

function range(circuit: Circuit, part: Part, rest: Rest, span: readonly [number, number], lamp: string | null, job: ResistorJob): [number, number] | null {
  const target = part.value ?? 0;
  const decade = 10 ** Math.floor(Math.log10(target));
  const steps = [0.1, 1, 10].flatMap((times) => series.map((one) => Number((one * decade * times).toPrecision(3)))).filter((value) => value / target >= span[0] && value / target <= span[1]);
  const good = (value: number): boolean => {
    const changed = swapped(circuit, part.id, { value });
    const then = stillFits(rest, changed, lamp);
    return then !== null && voltsHold(circuit, job, rest, then) && sound(changed);
  };
  let low = target;
  let high = target;
  for (const value of steps.filter((one) => one < target * 0.99).reverse()) {
    if (!good(value)) break;
    low = value;
  }
  for (const value of steps.filter((one) => one > target * 1.01)) {
    if (!good(value)) break;
    high = value;
  }
  return low === high ? null : [low, high];
}

function inPlace(place: string | null): string {
  return place === null ? "" : `, in ${place}`;
}

function amounts(kind: Kind, values: readonly number[]): string {
  const [one, other] = values as [number, number];
  return one === other ? `two ${amountOf(kind, one)} ones` : `a ${amountOf(kind, one)} and a ${amountOf(kind, other)} one`;
}

function resistorSay(circuit: Circuit, part: Part, drawer: readonly DrawerPart[] | null, rest: Rest): string[] {
  const job = jobOf(circuit, part);
  const lamp = job.does === "led" ? (job.for as Part) : null;
  const span = spans[job.does];
  const tried = drawer === null ? [] : choicesOf(rowsOf("resistor", drawer, circuit, part).filter((row) => !near(row.value, part.value ?? 0)), part.value ?? 1, span, "end to end");
  for (const choice of tried.slice(0, triedMost)) {
    const changed = swapped(circuit, part.id, { value: choice.value });
    const then = stillFits(rest, changed, lamp?.id ?? null);
    if (then === null || !voltsHold(circuit, job, rest, then) || !sound(changed)) continue;
    const effect = lamp !== null ? lampWords(circuit, lamp, rest, then) : job.tap !== null ? tapWords(job, rest, then) : "It's near enough for this job.";
    if (choice.how === "one") return [`Use a ${amountOf("resistor", choice.value)} one${inPlace(choice.place)}, in the same two holes.`, effect, `${bandsSaid(choice.value)}.`];
    const made = `about ${several("resistor", Number(choice.value.toPrecision(3)))}`;
    if (choice.how === "end to end") return [`Put ${amounts("resistor", choice.parts)} end to end, which makes ${made}: join them in an empty column, with the outer ends in ${part.at[0]} and ${part.at[1]}.`, effect];
    return [`Put ${amounts("resistor", choice.parts)} side by side, which makes ${made}: both run from the ${stripWords(part.at[0] as Hole)} to the ${stripWords(part.at[1] as Hole)}.`, effect];
  }
  const safe = range(circuit, part, rest, span, lamp?.id ?? null, job);
  const wants = job.tap !== null && safe === null ? `It really wants a ${amountOf("resistor", part.value ?? 0)} one: it makes a voltage with ${calledIn(circuit, job.for as Part)}, and another value would change it.` : safe === null ? `It really wants ${several("resistor", part.value ?? 0)}, give or take a tenth.` : `By the sums anything from ${several("resistor", safe[0])} to ${several("resistor", safe[1])} is fine there.`;
  return drawer === null ? [wants] : [`Nothing in your parts drawer would do.`, wants, "Leave it out and the power off until you have one."];
}

function stripWords(hole: Hole): string {
  const strip = stripOf(hole);
  return strip === "tp" || strip === "bp" ? "plus rail" : strip === "tn" || strip === "bn" ? "minus rail" : `same half of column ${strip.slice(0, -1)}`;
}

function lampWords(circuit: Circuit, lamp: Part, before: Rest, after: Rest): string {
  const [was, now] = [mostAmps(before, lamp.id), mostAmps(after, lamp.id)];
  if (was === 0 || now === 0) return "The sums can't show the difference, and it stays inside every limit.";
  const how = now / was < 0.93 ? "so it's a bit dimmer" : now / was > 1.07 ? "so it's a bit brighter" : "so you won't see the difference";
  return `${calledIn(circuit, lamp).replace(/^t/, "T")} gets about ${ampsSaid(now)}, ${how}, and that's inside its limit.`;
}

function ledSay(circuit: Circuit, part: Part, drawer: readonly DrawerPart[] | null, rest: Rest): string[] {
  const works = (colour: LedColour): boolean => {
    const then = colour === part.colour ? null : stillFits(rest, swapped(circuit, part.id, { colour }), part.id);
    return then !== null && mostAmps(then, part.id) >= mostAmps(rest, part.id) * brightEnough;
  };
  const has = (colour: LedColour): boolean => {
    const used = circuit.parts.filter((one) => one.id !== part.id && one.kind === "led" && one.colour === colour).length;
    return drawer !== null && matchNeed({ key: "", kind: "led", count: used + 1, words: "", colour }, drawer).how === "sure";
  };
  const fits = ledColours.filter(works);
  const mine = fits.filter(has);
  if (mine.length > 0) return [`Use a ${mine[0]} one: same holes, long leg in ${part.at[0]}, and it stays inside its limit.`];
  const colours = fits.length === 0 ? "No other colour would light properly there." : `By the sums a ${fits.join(" or ")} one would light there too, inside its limit.`;
  return drawer === null ? [colours] : ["I can't see another LED in your parts drawer.", colours, "Leave it out until you have one."];
}

function capacitorSay(circuit: Circuit, part: Part, drawer: readonly DrawerPart[] | null): string[] {
  const target = part.value ?? 0;
  const rows = drawer === null ? [] : rowsOf("capacitor", drawer, circuit, part).filter((row) => !near(row.value, target) && (isElectrolytic(part) || row.value < 1e-6));
  const choice = choicesOf(rows, target, [0.5, 2.5], "side by side").find((one) => one.how !== "end to end");
  const most = Math.max(5, ...circuit.parts.filter((one) => one.kind === "battery").map((one) => one.value ?? 0));
  const marked = isElectrolytic(part) ? `Check the can says ${capVolts.find((volts) => volts >= most * 1.4) ?? 50} volts or more.` : "";
  if (choice === undefined) {
    const wants = `Anything from ${several("capacitor", target / 2)} to ${several("capacitor", target * 2)} would do, and only its timing changes.`;
    return drawer === null ? [wants, marked] : ["Nothing in your parts drawer would do.", wants, "Leave it out and the power off until you have one."];
  }
  const timing = choice.value > target ? "It fills and empties a bit slower." : "It fills and empties a bit quicker.";
  if (choice.how === "one") return [`Use a ${amountOf("capacitor", choice.value)} one${inPlace(choice.place)}, in the same two holes, the same way round.`, timing, marked];
  return [`Put ${amounts("capacitor", choice.parts)} side by side, which adds up to ${several("capacitor", choice.value)}, both the same way round.`, timing, marked];
}

function valueSay(circuit: Circuit, part: Part, drawer: readonly DrawerPart[] | null, rest: Rest): string[] {
  const kind = part.kind as "pot" | "battery";
  const values = kind === "battery" ? [...(catalogue.battery.values ?? [])] : drawer === null ? [] : rowsOf("pot", drawer, circuit, part).map((row) => row.value);
  const minds = faultsIn(circuit, netsOf(circuit)).minds.length;
  const strains = kind === "battery" && circuit.parts.some((one) => one.kind === "motor");
  const works = values.filter((value) => !near(value, part.value ?? 0) && !(strains && value > (part.value ?? 0)) && stillFits(rest, swapped(circuit, part.id, { value }), null) !== null && sound(swapped(circuit, part.id, { value }), minds)).sort((a, b) => Math.abs(Math.log(a / (part.value ?? 1))) - Math.abs(Math.log(b / (part.value ?? 1))));
  const mine = works.filter((value) => drawer !== null && matchNeed({ key: "", kind, count: 1, words: "", value }, drawer).how === "sure");
  if (mine.length > 0) return [`Use a ${amountOf(kind, mine[0] as number)} one in the same holes. By the sums everything still works and stays inside its limits.`];
  if (kind === "battery" && works.length > 0) return [`${drawer === null ? "" : "I can't see one in your parts drawer. "}By the sums a ${amountOf(kind, works[0] as number)} one would run it too, with nothing over its limit.`.trim()];
  return ["Nothing I can see would do in its place.", "Leave it out and the power off until you have one."];
}

function linkSay(circuit: Circuit, part: Part): string[] {
  const others = new Set([...circuit.parts.filter((one) => one.id !== part.id).flatMap((one) => one.at), ...circuit.wires.flatMap((wire) => [wire.from, wire.to])].map(stripOf));
  if (part.kind === "switch") return [`A spare jumper wire does its job: one end in ${part.at[1]}, and the other in ${part.at[part.set === 1 ? 2 : 0]} or ${part.at[part.set === 1 ? 0 : 2]}, whichever side you'd slide it to.`];
  const [left, right] = [[part.at[0], part.at[2]], [part.at[1], part.at[3]]].map((pair) => (pair as Hole[]).filter((hole) => others.has(stripOf(hole))));
  if (left?.length !== 1 || right?.length !== 1) return ["Its legs carry the circuit across the gap as well, so there's no simple stand-in.", "Leave it out and the power off until you have one."];
  return [`A spare jumper wire does its job: one end in ${left[0]}, and dip the other end in ${right[0]} whenever you'd press it.`];
}

function namedIn(drawer: readonly DrawerPart[] | null, pattern: RegExp): DrawerPart | null {
  return drawer?.find((part) => part.count > 0 && pattern.test(part.name.toLowerCase())) ?? null;
}

function transistorSay(drawer: readonly DrawerPart[] | null): string[] {
  const same = namedIn(drawer, /\bs?s?8050\b/);
  if (same !== null) return [`The ${same.name} in your drawer does the same job, with its legs in the same order: same holes, flat face the same way.`];
  const wanted = "Look for PN2222 or S8050 in its print, and leave the power off until you have one.";
  const turned = namedIn(drawer, turnedLegs);
  if (turned !== null && /\bp2n2222/.test(turned.name.toLowerCase())) return [`You've got ${turned.name} in your drawer, which does the job, but its legs are the other way round.`, "Put it in the same three holes with its flat face turned the opposite way from the drawing."];
  if (turned !== null) return [`You've got ${turned.name} in your drawer, but the legs are the other way round, so don't fit one like the drawing.`, wanted];
  const unsure = namedIn(drawer, /\b2n2222/);
  if (unsure !== null) return [`You've got ${unsure.name} in your drawer: go by the print.`, "PN2222 goes in as drawn.", "P2N2222 has its legs the other way round, so its flat face goes the opposite way.", "If it says anything else, check its maker's sheet for which leg is which before you fit it."];
  return ["Another transistor might not have its legs in the same order, so I won't guess.", wanted, "A P2N2222 looks the same, but its legs are the other way round."];
}

function otherSay(circuit: Circuit, part: Part, drawer: readonly DrawerPart[] | null): string[] {
  if (part.kind === "npn") return transistorSay(drawer);
  const motor = part.kind === "diode" && circuit.parts.some((one) => one.kind === "motor");
  const stand = motor ? namedIn(drawer, /\b1n400\d\b|\b1n58\d\d\b/) : null;
  if (stand !== null) return [`The ${stand.name} in your drawer does the job too: same holes, with its stripe in ${part.at[1]}.`];
  if (motor && drawer === null) return ["A 1N4001 or 1N4007 does the job too, in the same holes with the stripe the same way."];
  return [`I can't see anything that does the job of ${calledIn(circuit, part)}.`, "Leave its holes empty and the power off until you have one."];
}

function exactName(circuit: Circuit, part: Part): string {
  return circuit.parts.some((one) => one.id !== part.id && nameOf(one) === nameOf(part)) ? calledIn(circuit, part) : `the ${nameOf(part)}`;
}

const sameWords: Readonly<Partial<Record<Kind, readonly Kind[]>>> = { lcd: ["oled"], oled: ["lcd"], lux: ["veml"], sht: ["bme"], bme: ["sht"], pot: ["dial"], dial: ["pot"], motor: ["servo"] };

function kindHere(circuit: Circuit, kind: Missing["kind"]): Missing["kind"] {
  if (kind === null || kind === "wire" || kind === "meter" || kind === "breadboard" || circuit.parts.some((part) => part.kind === kind)) return kind;
  return (sameWords[kind] ?? []).find((other) => circuit.parts.some((part) => part.kind === other)) ?? kind;
}

function wantedParts(circuit: Circuit, own: Part | null, missing: Missing, said: string): Part[] {
  if (missing.kind === null && missing.colour === null) return own === null ? [] : [own];
  const lit = /\b(?:leds?|lights?|lamps?)\b(?! (?:sens|dep))/i.test(said);
  const bare = missing.kind === "ldr" && !circuit.parts.some((part) => part.kind === "ldr") && /\blight(?:['\u2019]?s)? resistor\b/i.test(said);
  const kind = bare ? "resistor" : kindHere(circuit, missing.kind);
  const fits = (part: Part): boolean => (kind === null || part.kind === kind) && (missing.value === null || near(missing.value, part.value ?? 0)) && (missing.colour === null || part.colour === missing.colour || (part.kind !== "led" && kind !== null && part.colour === undefined));
  const all = circuit.parts.filter((part) => fits(part) && (!bare || jobOf(circuit, part).does === "led"));
  const forLamp = kind === "resistor" && lit ? all.filter((part) => jobOf(circuit, part).does === "led") : [];
  const forColour = missing.colour === null ? [] : forLamp.filter((part) => jobOf(circuit, part).for?.colour === missing.colour);
  const found = forColour.length > 0 ? forColour : forLamp.length > 0 ? forLamp : all;
  return own !== null && found.includes(own) ? [own] : found;
}

export function insteadOf(circuit: Circuit | null, own: { part: Part | null; wire: WireColour | null }, said: string, drawer: readonly DrawerPart[] | null): string {
  const missing = missingIn(said);
  if (missing.kind === "meter") return meterSay;
  if (circuit === null) return noDrawingSay;
  const lamp = circuit.parts.some((part) => part.kind === "led" && part.colour === missing.colour);
  if (missing.kind === "wire" || (missing.kind === null && own.part === null && own.wire !== null) || (missing.kind === null && missing.colour !== null && !lamp)) {
    return "Any colour carries the current just the same, so use whichever you have. I tick wires off by their colour, so for that one say next step yourself.";
  }
  if (missing.kind === "breadboard") return "It needs a breadboard, and there's nothing else I'd put it on.";
  const wanted = wantedParts(circuit, own.part, missing, said);
  const part = wanted[0];
  if (part === undefined && missing.kind === null && missing.colour === null) return notInThisSay;
  const names = [...new Set(wanted.map(nameOf))];
  if (names.length > 1) return `Which one do you mean: ${names.slice(0, 4).map((name) => `the ${name}`).join(", or ")}? Say it like: I haven't got the ${names[0]}.`;
  if (part === undefined) {
    const same = [...new Set(circuit.parts.filter((one) => one.kind === missing.kind).map(nameOf))];
    return same.length === 0 ? "This one doesn't use that, so you won't need it." : fitted([`This one doesn't use that. It uses ${same.length === 1 ? `the ${same[0]}` : same.slice(0, 4).join(", ")}.`], withoutMost) || "This one doesn't use that.";
  }
  if (part.kind === "pico") return picoSay;
  const need: Need = { key: "", kind: part.kind, count: 1, words: "", ...(part.value === undefined ? {} : { value: part.value }), ...(part.colour === undefined ? {} : { colour: part.colour }) };
  const match = drawer === null ? { how: "none" as const } : matchNeed(need, drawer);
  const look = match.how === "sure" ? `Your parts drawer says you have ${match.part.count}${inPlace(match.part.place)}, so have another look.` : "";
  const rest = restOf(circuit);
  if (rest.worked.some((one) => one !== null && one.trouble !== null) || !sound(circuit)) return "The drawing itself has something to put right first, so I won't suggest a swap. Fix it in the studio and start again.";
  const words =
    part.kind === "resistor" ? resistorSay(circuit, part, drawer, whereItCarries(rest, part.id))
    : part.kind === "led" ? ledSay(circuit, part, drawer, rest)
    : part.kind === "capacitor" ? capacitorSay(circuit, part, drawer)
    : part.kind === "pot" || part.kind === "battery" ? valueSay(circuit, part, drawer, rest)
    : part.kind === "button" || part.kind === "switch" ? linkSay(circuit, part)
    : otherSay(circuit, part, drawer);
  const name = exactName(circuit, part);
  const named = part === own.part || (words[0] as string).includes(name) ? "" : `That's ${name}.`;
  return fitted(look === "" ? [named, ...words] : [named, look, `If they're gone: ${/^I\b/.test(words[0] as string) ? words[0] : `${(words[0] as string).charAt(0).toLowerCase()}${(words[0] as string).slice(1)}`}`, ...words.slice(1)], withoutMost);
}

export function insteadFor(walk: Pick<Walk, "open" | "circuit">, drawer: () => Pick<Drawer, "view"> | undefined): (said: string) => Promise<{ say: string } | null> {
  return async (said) => {
    const open = walk.open();
    if (open === null) return null;
    const circuit = walk.circuit();
    const parts = await drawer()?.view().catch(() => null);
    const owned = parts === undefined || parts === null || parts.parts.length === 0 ? null : parts.parts.map((part) => ({ id: part.id, name: part.name, count: part.count, place: part.place }));
    const own = circuit?.parts.find((part) => part.id === open.mark?.part) ?? null;
    return { say: insteadOf(circuit, { part: own, wire: open.mark?.wire?.colour ?? null }, said, owned) };
  };
}
