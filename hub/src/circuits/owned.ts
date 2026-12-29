import { type Circuit, type Kind, type LedColour } from "./model.js";
import { needWords } from "./words.js";

export type DrawerPart = { id: string; name: string; count: number; place: string | null };
export type NeedKind = Kind | "breadboard" | "wires";
export type Need = { key: string; kind: NeedKind; count: number; words: string; value?: number; colour?: LedColour; leds?: number; board?: "half" | "full" };
export type Match = { how: "sure" | "guess" | "short" | "out"; part: DrawerPart } | { how: "none" };
export type Marked = { need: Need; match: Match; words: string };

const unseen = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\p{Co}\p{Cn}⠀ㅤᅟᅠﾠ]/gu;

export function cleaned(text: string): string {
  return text.normalize("NFKC").replace(unseen, "").replace(/\s+/g, " ").trim();
}

function lowered(text: string): string {
  return cleaned(text).toLowerCase().replace(/μ/g, "µ").replace(/ω/g, "Ω").replace(/Ω/g, "ohm");
}

export const turnedLegs = /\bp2n2222a?\b|\bbc(?:33|54)\d[abc]?\b/;
const otherLegs = /\bp2n2222a?\b|\bbc(?:33|54|63)\d[abc]?\b|\b(?:2s)?c(?:1815|945)\b|\bbd1\d\d\b|\btip\d+[abc]?\b/;

const kindWords: Readonly<Record<NeedKind, RegExp>> = {
  battery: /\bbatter(y|ies)\b|\b9 ?v\b|\bpp3\b|\baa\b|\bcells?\b/,
  supply: /\busb\b.*\b(supply|power|charger|plug|adapter|adaptor)\b|\b5 ?v\b.*\b(supply|adapter|adaptor|psu)\b|\bpower supply\b|\bphone charger\b/,
  resistor: /\bres(istors?)?\b|\b\d+(\.\d+)?(r|k|m)\d*\b.*\bres|\b\d+(\.\d+)?r\d*\b|\b\d+(\.\d+)? ?k?ohms?\b/,
  pot: /\bpots?\b|\bpotentiometers?\b|\btrimmers?\b|\btrim ?pots?\b/,
  led: /\bleds?\b/,
  capacitor: /\bcap(acitor)?s?\b|\belectrolytics?\b|\bceramics?\b/,
  button: /\btactile\b|\btact\b|\bpush ?buttons?\b|\bbuttons?\b|\bmomentary\b|\bswitch(es)?\b/,
  switch: /\bslide\b|\bslider\b|\bspdt\b|\btoggle\b|\bswitch(es)?\b/,
  diode: /\bdiodes?\b|\b1n4148\b|\b1n400\d\b|\b1n58\d\d\b/,
  npn: /\b2n2222a?\b|\bpn2222a?\b|\bnpn\b|\btransistors?\b|\bp2n2222a?\b|\bbc(?:33|54)\d[abc]?\b/,
  nmos: /\birlz44n?\b|\bmosfets?\b|\bn-?channel\b|\b2n7000\b|\birl\w+\b/,
  motor: /\bmotors?\b/,
  buzzer: /\bbuzzers?\b|\bpiezo\b/,
  ldr: /\bldrs?\b|\bphoto ?resistors?\b|\bphotocells?\b|\bgl55\d\d\b|\blight[- ]dependent\b/,
  pico: /\bpico\b|\brp2040\b/,
  strip: /\bws2812b?\b|\bneo ?pixels?\b|\bled strips?\b|\bpixel strips?\b|\bstrips?\b/,
  imu: /\bmpu-? ?6050\b|\bgy-? ?521\b|\bgyro(scope)?s?\b|\baccelerometers?\b|\bimu\b/,
  sht: /\bsht ?4\d\b|\bsht ?3\d\b|\bhumidity\b|\btemperature sensors?\b/,
  lux: /\bbh ?1750\b|\bgy-? ?302\b|\blux\b|\blight sensors?\b/,
  pir: /\bpir\b|\bam312\b|\bhc-? ?sr501\b|\bmotion sensors?\b/,
  joystick: /\bjoy ?sticks?\b|\bthumb ?sticks?\b|\bky-? ?023\b/,
  keypad: /\bkey ?pads?\b|\bmatrix keyboards?\b/,
  lcd: /\blcd ?1602a?\b|\b1602a?\b|\b16 ?x ?2\b|\bhd44780\b|\bcharacter (lcd|screen|display)s?\b|\blcds?\b/,
  servo: /\bservos?\b|\bsg-? ?90\b|\bmg-? ?90s?\b/,
  sonar: /\bhc-? ?sr04\b|\bultra ?sonic\b|\bsonar\b|\bdistance sensors?\b/,
  reed: /\breed\b|\bdoor (sensor|contact|switch)(es|s)?\b|\bmagnetic (contact|switch)(es|s)?\b/,
  beam: /\bbreak ?beams?\b|\bbeam sensors?\b|\binfra-?red (pair|barrier)s?\b|\bir (pair|barrier)s?\b/,
  bme: /\bbme ?280\b|\bbmp ?280\b|\bpressure sensors?\b|\bbarometers?\b/,
  veml: /\bveml ?7700\b|\blux\b|\blight sensors?\b/,
  oled: /\boleds?\b|\bssd ?1306\b|\bsh ?1106\b/,
  dial: /\brotary\b|\bencoders?\b|\bdials?\b/,
  breadboard: /\bbread ?boards?\b/,
  wires: /\bjumpers?\b|\bdupont\b|\bhook-? ?up wires?\b|\bjump wires?\b|\bwires?\b/,
};

const notThisKind: Readonly<Partial<Record<NeedKind, RegExp>>> = {
  resistor: /\bldrs?\b|\bphoto ?resistors?\b|\blight[- ]dependent\b|\bpots?\b|\bpotentiometers?\b|\btrimmers?\b/,
  led: /\bstrips?\b|\bws2812b?\b|\bneo ?pixels?\b|\bdrivers?\b/,
  motor: /\bdrivers?\b|\bservo\b|\bstepper\b/,
  button: /\bslide\b|\bslider\b|\bspdt\b|\btoggle\b|\bbutton cells?\b/,
  switch: /\btactile\b|\btact\b|\bpush\b|\bmomentary\b/,
  diode: /\bleds?\b|\blight[- ]emitting\b|\bzener\b/,
  npn: new RegExp(`\\bpnp\\b|\\bmosfets?\\b|^(?!.*\\b[p2]n2222).*(?:${otherLegs.source})`),
  battery: /\bchargers?\b|\btesters?\b/,
  wires: /\bstrippers?\b|\bcutters?\b|\bsolder\b/,
  pico: /\bcases?\b/,
  breadboard: /\bpower (supply|module)\b/,
};

const sureWords: Readonly<Partial<Record<NeedKind, RegExp>>> = {
  button: /\btactile\b|\btact\b|\bpush ?buttons?\b|\bbuttons?\b|\bmomentary\b/,
  switch: /\bslide\b|\bslider\b|\bspdt\b/,
  diode: /\b1n4148\b/,
  npn: /\bpn2222a?\b/,
  nmos: /\birlz44n?\b/,
  strip: /\bws2812b?\b|\bneo ?pixels?\b/,
  imu: /\bmpu-? ?6050\b|\bgy-? ?521\b/,
  sht: /\bsht ?40\b/,
  lux: /\bbh ?1750\b/,
  pir: /\bpir\b|\bam312\b/,
  joystick: /\bjoy ?sticks?\b|\bky-? ?023\b/,
  keypad: /\bkey ?pads?\b/,
  lcd: /\blcd ?1602a?\b|\b1602a?\b|\bhd44780\b/,
  servo: /\bservos?\b|\bsg-? ?90\b/,
  sonar: /\bhc-? ?sr04\b|\bultra ?sonic\b/,
  reed: /\breed\b|\bdoor (sensor|contact)s?\b|\bmagnetic contacts?\b/,
  beam: /\bbreak ?beams?\b/,
  bme: /\bbme ?280\b/,
  veml: /\bveml ?7700\b/,
  oled: /\boleds?\b|\bssd ?1306\b|\bsh ?1106\b/,
  dial: /\brotary encoder (board|with)\b|\bqwiic\b.*\bencoder\b|\bencoder\b.*\bqwiic\b|\bdial boards?\b/,
  wires: /\bjumpers?\b|\bdupont\b|\bjump wires?\b/,
  supply: /\busb\b/,
  buzzer: /\bbuzzers?\b/,
};

const guessOnly: Readonly<Partial<Record<NeedKind, RegExp>>> = {
  npn: otherLegs,
  buzzer: /\bpassive\b/,
};

function near(a: number, b: number): boolean {
  return Math.abs(a - b) <= Math.abs(b) * 0.011;
}

export function ohmsIn(name: string): number[] {
  const text = lowered(name);
  const found: number[] = [];
  for (const match of text.matchAll(/(?<![\w.])(\d+)(r|k|m)(\d+)(?![\w.])/g)) {
    const scale = match[2] === "r" ? 1 : match[2] === "k" ? 1e3 : 1e6;
    found.push(Number(`${match[1]}.${match[3]}`) * scale);
  }
  for (const match of text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?) ?(r|ohms?|k ?ohms?|kohms?|k|meg ?ohms?|megs?|m ?ohms?|m)(?![\w.])/g)) {
    const unit = (match[2] as string).replace(/ /g, "");
    const scale = unit.startsWith("k") ? 1e3 : unit.startsWith("m") ? 1e6 : 1;
    found.push(Number(match[1]) * scale);
  }
  for (const match of text.matchAll(/(?<![\w.])(\d{2,8})(?![\w.])(?! ?(?:(?:pcs|pieces|packs?|x|mm|w|v|r|ohms?|k|kohms?|m|mohms?|megs?|megohms?)\b|%))/g)) found.push(Number(match[1]));
  return found;
}

export function faradsIn(name: string): number[] {
  const text = lowered(name);
  const found: number[] = [];
  const scales: Record<string, number> = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3 };
  for (const match of text.matchAll(/(?<![\w.])(\d+)(p|n|u|µ)(\d+)(?![\w.])/g)) found.push(Number(`${match[1]}.${match[3]}`) * (scales[match[2] as string] as number));
  for (const match of text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?) ?(p|n|u|µ|m)f?(?![\w.])/g)) found.push(Number(match[1]) * (scales[match[2] as string] as number));
  for (const match of text.matchAll(/(?<![\w.])(\d\d)(\d)(?![\w.])/g)) found.push(Number(match[1]) * 10 ** Number(match[2]) * 1e-12);
  return found;
}

function voltsIn(name: string): number[] {
  const text = lowered(name);
  const found: number[] = [];
  for (const match of text.matchAll(/(?<![\w.])(\d+(?:\.\d+)?) ?v(olts?)?(?![\w.])/g)) found.push(Number(match[1]));
  for (const match of text.matchAll(/(?<![\w.])(\d) ?(x|×)? ?aa(?!a)\b/g)) found.push(Number(match[1]) * 1.5);
  if (/\bpp3\b/.test(text)) found.push(9);
  return found;
}

function specific(need: Need, name: string): boolean {
  const text = lowered(name);
  if (need.kind === "resistor" || need.kind === "pot") return need.value !== undefined && ohmsIn(name).some((ohms) => near(ohms, need.value as number));
  if (need.kind === "capacitor") return need.value !== undefined && faradsIn(name).some((farads) => near(farads, need.value as number));
  if (need.kind === "battery") return need.value !== undefined && voltsIn(name).some((volts) => near(volts, need.value as number));
  if (need.kind === "led") return need.colour !== undefined && new RegExp(`\\b${need.colour}\\b`).test(text);
  if (need.kind === "breadboard") return need.board === "full" ? /\bfull\b|\b830\b|\b840\b|\blarge\b/.test(text) : /\bhalf\b|\b400\b|\bfull\b|\b830\b|\b840\b|\blarge\b/.test(text);
  const sure = sureWords[need.kind];
  return sure === undefined ? true : sure.test(text);
}

function clashes(need: Need, name: string): boolean {
  const text = lowered(name);
  if (need.kind === "resistor" || need.kind === "pot") return ohmsIn(name).length > 0;
  if (need.kind === "capacitor") return faradsIn(name).length > 0;
  if (need.kind === "battery") return voltsIn(name).length > 0;
  if (need.kind === "led") return /\b(red|yellow|green|blue|white|amber|orange|pink|uv|ir|infra ?red|rgb)\b/.test(text);
  return false;
}

export function matchNeed(need: Need, drawer: readonly DrawerPart[]): Match {
  let best: { rank: number; match: Match } = { rank: 0, match: { how: "none" } };
  for (const part of drawer) {
    const text = lowered(part.name);
    if (!kindWords[need.kind].test(text) || notThisKind[need.kind]?.test(text)) continue;
    const exact = specific(need, part.name) && !guessOnly[need.kind]?.test(text);
    if (!exact && clashes(need, part.name)) continue;
    const how: "sure" | "guess" | "short" | "out" = !exact ? "guess" : part.count <= 0 ? "out" : part.count < need.count && need.kind !== "wires" ? "short" : "sure";
    if (how === "guess" && part.count <= 0) continue;
    const rank = how === "sure" ? 4 : how === "short" ? 3 : how === "guess" ? 2 : 1;
    if (rank > best.rank) best = { rank, match: { how, part } };
  }
  return best.match;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const boughtByValue: readonly string[] = ["battery", "resistor", "pot", "capacitor"];

export function needsOf(circuit: Circuit): Need[] {
  const needs = new Map<string, Need>();
  for (const part of circuit.parts) {
    const value = boughtByValue.includes(part.kind) ? part.value : undefined;
    const key = `${part.kind}:${value ?? ""}:${part.colour ?? ""}:${part.kind === "strip" ? (part.count ?? "") : ""}`;
    const known = needs.get(key);
    if (known !== undefined) {
      known.count += 1;
      continue;
    }
    const need: Need = { key, kind: part.kind, count: 1, words: capital(needWords(part.kind, { value: part.value, colour: part.colour, count: part.count })) };
    if (value !== undefined) need.value = value;
    if (part.colour !== undefined) need.colour = part.colour;
    if (part.kind === "strip" && part.count !== undefined) need.leds = part.count;
    needs.set(key, need);
  }
  const list = [...needs.values()];
  list.push({ key: "breadboard", kind: "breadboard", count: 1, board: circuit.board, words: circuit.board === "full" ? "Full-size breadboard (63 columns)" : "Half-size breadboard (30 columns)" });
  if (circuit.wires.length > 0) list.push({ key: "wires", kind: "wires", count: circuit.wires.length, words: circuit.wires.length === 1 ? "Jumper wire" : "Jumper wires" });
  return list;
}

function placed(part: DrawerPart): string {
  const place = part.place === null ? "" : cleaned(part.place);
  return place === "" ? "" : ` (${place})`;
}

export function matchWords(need: Need, match: Match): string {
  if (match.how === "none") return need.count === 1 ? "You'd need this" : "You'd need these";
  const name = cleaned(match.part.name);
  if (match.how === "sure") return `${need.count === 1 && need.kind !== "wires" ? "You have this" : "You have these"}${placed(match.part)}`;
  if (match.how === "short") return `You have ${match.part.count} of the ${need.count}${placed(match.part)}`;
  if (match.how === "out") return `You've run out: '${name}'${placed(match.part)} is down to none`;
  return `Might be in your drawer: '${name}'${placed(match.part)}`;
}

export function marked(circuit: Circuit, drawer: readonly DrawerPart[]): Marked[] {
  return needsOf(circuit).map((need) => {
    const match = matchNeed(need, drawer);
    return { need, match, words: matchWords(need, match) };
  });
}

export function counts(count: number): string {
  return `${count} ×`;
}

export function alsoNeeded(kinds: number): string {
  return kinds === 0 ? "" : "You'll also want a multimeter, and a cheap one is fine: there's a check with it before any power goes in.";
}

export function needsSummary(rows: readonly Marked[] | null, kinds: number): string {
  if (rows === null) return `${kinds === 1 ? "One kind" : `${kinds} kinds`} of part.`;
  const have = rows.filter((row) => row.match.how === "sure").length;
  const maybe = rows.filter((row) => row.match.how === "guess").length;
  const all = have === rows.length ? "You have everything this circuit uses." : `You have ${have} of ${rows.length} kinds.`;
  return maybe === 0 ? all : `${all} ${maybe === 1 ? "One more might be" : `${maybe} more might be`} in your drawer.`;
}

export function missingList(rows: readonly Marked[] | null, needs: readonly Need[], name?: string): { text: string; lines: number } {
  const title = name === undefined || cleaned(name) === "" ? "" : ` for ${cleaned(name)}`;
  if (rows === null) {
    const lines = needs.map((need) => `${counts(need.count)} ${need.words}`);
    return { text: [`Parts${title}:`, ...lines].join("\n"), lines: lines.length };
  }
  const get: string[] = [];
  const check: string[] = [];
  for (const row of rows) {
    const { need, match } = row;
    if (match.how === "none" || match.how === "out") get.push(`${counts(need.count)} ${need.words}`);
    else if (match.how === "short") get.push(`${counts(need.count - match.part.count)} ${need.words} (you have ${match.part.count} of ${need.count})`);
    else if (match.how === "guess") check.push(`${counts(need.count)} ${need.words} (maybe '${cleaned(match.part.name)}'${match.part.place === null || cleaned(match.part.place) === "" ? "" : `, ${cleaned(match.part.place)}`})`);
  }
  const text = [...(get.length > 0 ? [`To get${title}:`, ...get] : []), ...(check.length > 0 ? [`${get.length > 0 ? "\n" : ""}To check in the drawer${title}:`, ...check] : [])];
  return { text: text.join("\n"), lines: get.length + check.length };
}

export function trayMark(kind: Kind, drawer: readonly DrawerPart[]): "sure" | "guess" | "none" {
  let mark: "sure" | "guess" | "none" = "none";
  for (const part of drawer) {
    if (part.count <= 0) continue;
    const text = lowered(part.name);
    if (!kindWords[kind].test(text) || notThisKind[kind]?.test(text)) continue;
    const valued = kind === "resistor" || kind === "pot" ? ohmsIn(part.name).length > 0 : kind === "capacitor" ? faradsIn(part.name).length > 0 : kind === "battery" ? voltsIn(part.name).length > 0 : kind === "led" ? /\b(red|yellow|green|blue|white)\b/.test(text) : (sureWords[kind]?.test(text) ?? true);
    if (valued && !guessOnly[kind]?.test(text)) return "sure";
    mark = "guess";
  }
  return mark;
}

export function readDrawer(value: unknown): DrawerPart[] | null {
  if (typeof value !== "object" || value === null) return null;
  const parts = (value as { parts?: unknown }).parts;
  if (!Array.isArray(parts)) return null;
  const drawer: DrawerPart[] = [];
  for (const raw of parts.slice(0, 500) as unknown[]) {
    if (typeof raw !== "object" || raw === null) continue;
    const part = raw as Record<string, unknown>;
    if (typeof part.id !== "string" || typeof part.name !== "string" || typeof part.count !== "number" || !Number.isFinite(part.count)) continue;
    const name = cleaned(part.name).slice(0, 60);
    if (name === "") continue;
    drawer.push({ id: part.id.slice(0, 16), name, count: part.count, place: typeof part.place === "string" ? cleaned(part.place).slice(0, 40) : null });
  }
  return drawer;
}
