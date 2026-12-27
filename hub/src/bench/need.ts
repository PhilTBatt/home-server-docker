import type { Pen } from "../../wall-look-pen.js";
import { lookTheme } from "../../wall-look-pen.js";
import type { Need } from "../benchcam/types.js";
import { catalogue, type Hole, type Kind, type LedColour, type Part } from "../circuits/model.js";
import type { Build } from "./build.js";
import type { Box } from "./marks.js";

export type Strip = { top: number; tall: number; art: number; kick: string; name: string[]; size: number; look: string[]; small: number; build: Build; key: string };
export type Drawer = { part: (pen: Pen, part: Part, box: Box) => void; piece: (pen: Pen, box: Box) => boolean };

export const stripLeft = 716;
export const stripWide = 1092;
export const stripGap = 14;
export const lookSizes: readonly number[] = [30, 28];
const artSize = 28;
const nameSizes: readonly number[] = [42, 37, 33];
const lineTall = 1.24;
const pad = 16;
const leastTall = 154;
const wordsMost = 3;
const electrolytic = 1e-6;
const stripLeds = 8;
const steel = "#AEB6BF";
const dark = "#0B0E12";
const pale = "#F4F6F9";
const wireInk: Readonly<Record<string, string>> = { red: "#E0483C", black: "#262A30", blue: "#3F7FF0", green: "#35AE58", yellow: "#EBC727", orange: "#F0862A", white: "#EEF1F4", purple: "#9A63DE" };
const ledInk: Readonly<Record<string, readonly [string, string]>> = { red: ["#E8493E", "#FFB3AC"], yellow: ["#F0C62D", "#FFF0B0"], green: ["#35B04C", "#B4F0C0"], blue: ["#3B7DF0", "#B6D2FF"], white: ["#E4E9EE", "#FFFFFF"] };
const bandInk: Readonly<Record<string, string>> = { black: "#1B1B1B", brown: "#7A4A21", red: "#D8372D", orange: "#EF7D1A", yellow: "#F2D21C", green: "#3C9D4B", blue: "#2F63C9", purple: "#8B4FC0", violet: "#8B4FC0", grey: "#8C8C8C", white: "#F6F6F6", gold: "#C9A23C", silver: "#B9BEC4" };
const artWide: Readonly<Partial<Record<Need["kind"], number>>> = { resistor: 230, led: 330, capacitor: 330, wire: 180, meter: 200, pico: 300, lcd: 280, strip: 300, piece: 230 };

export const restWords: Readonly<Partial<Record<Build["kind"], { name: string; look: string }>>> = {
  check: { name: "The meter", look: "Set it to the beep, and touch one probe to each place." },
  look: { name: "Nothing to pick up", look: "Check your board against this one, a wire at a time." },
  power: { name: "Keep a hand on the plug", look: "Pull it out if anything gets hot or smells." },
};

export function bareText(pen: Pen, words: string, x: number, y: number, size: number, c: string, a: number, align: CanvasTextAlign = "left", weight = 600, body = false): void {
  const k = pen.k;
  k.font = pen.font(size, weight, body);
  k.textAlign = align;
  k.textBaseline = "middle";
  k.globalAlpha = Math.min(1, a);
  k.fillStyle = pen.colour(c);
  k.fillText(words, x, y);
  k.globalAlpha = 1;
}

export function curly(text: string): string {
  return text.replace(/(\w)'(\w)/g, "$1’$2").replace(/s' /g, "s’ ").replace(/(\S) ([Ωµ]|mm\b|cm\b)/g, "$1\u00A0$2");
}

export function plainName(name: string): string {
  const bare = name.replace(/^(?:an?|the) /i, "");
  return curly(`${bare.charAt(0).toUpperCase()}${bare.slice(1)}`);
}

export function looksLike(need: Need): string {
  const bands = [need.bands, need.bands5].flatMap((one) => (one === undefined || one.length === 0 ? [] : [one.join(", ")]));
  return curly(need.kind === "resistor" && bands.length > 0 ? `Bands: ${bands.join(", or ")}` : need.look);
}

export function wholeSentences(text: string, fits: (words: string) => boolean): string {
  let told = "";
  for (const sentence of text.split(/(?<=[.?!]) /)) {
    if (told !== "" && !fits(`${told} ${sentence}`)) break;
    told = told === "" ? sentence : `${told} ${sentence}`;
  }
  return told;
}

export function evened(room: number, lines: (wide: number) => string[]): string[] {
  let out = lines(room);
  for (let wide = room - 24; wide > room * 0.55; wide -= 24) {
    const next = lines(wide);
    if (next.length > out.length || next.some((line) => line.endsWith("…"))) break;
    out = next;
  }
  return out;
}

export function stripFor(pen: Pick<Pen, "wrap" | "wide">, build: Build, under: number, aside = 0): Strip | null {
  const made = (art: number, kick: string, title: string, about: string): Strip => {
    const room = stripWide - art - pad * 3 - aside;
    const lead = kick === "" ? 0 : pen.wide(kick, 30, 600) + 14;
    const size = nameSizes.find((one) => lead + pen.wide(title, one, 700) <= room);
    const name = size === undefined ? pen.wrap(title, room, nameSizes[2] as number, 3, 700) : [title];
    const lines = (words: string, one: number, wide = room) => (words === "" ? [] : pen.wrap(words, wide, one, 8, 500, true));
    const told = wholeSentences(about, (words) => lines(words, 28).length <= wordsMost);
    const small = lookSizes.find((one) => lines(told, one).length <= 2) ?? 28;
    const look = evened(room, (wide) => lines(told, small, wide));
    const big = size ?? (nameSizes[2] as number);
    const tall = Math.max(leastTall, Math.round(pad * 2 + name.length * big * 1.12 + look.length * small * lineTall));
    return { top: under - stripGap - tall, tall, art, kick: size === undefined ? "" : kick, name, size: big, look, small, build, key: "" };
  };
  const named = (strip: Strip): Strip => ({ ...strip, key: JSON.stringify([strip.top, strip.kick, strip.name, strip.look, build.kind, build.saw, build.need]) });
  const { need, saw } = build;
  if (saw !== null) {
    const say = curly(saw.say);
    const room = stripWide - 110 - pad * 3 - aside;
    const size = [42, 36, 32].find((one) => pen.wrap(say, room, one, 8, 600).length <= 2) ?? 30;
    const name = evened(room, (wide) => pen.wrap(say, wide, size, 5, 600));
    const tall = Math.max(leastTall, Math.round(pad * 2 + name.length * size * 1.18));
    return named({ top: under - stripGap - tall, tall, art: 110, kick: "", name, size, look: [], small: 28, build, key: "" });
  }
  if (need !== null) {
    const count = need.kind !== "strip" && need.kind !== "piece" && (need.count ?? 1) > 1 ? ` ×${need.count}` : "";
    return named(made(artWide[need.kind] ?? 230, "Pick up", `${plainName(need.name)}${count}`, looksLike(need)));
  }
  const rest = build.kind === "look" && build.live !== null ? undefined : restWords[build.kind];
  return rest === undefined ? null : named(made(210, "", rest.name, rest.look));
}

function holesFrom(row: string, count: number): Hole[] {
  return Array.from({ length: count }, (_, i) => `${row}${i + 1}`);
}

export function inHand(need: Need): Part | null {
  if (need.kind === "wire" || need.kind === "meter" || need.kind === "piece" || need.kind === "iron") return null;
  const kind: Kind = need.kind;
  const entry = catalogue[kind];
  const at = kind === "pico" ? [...holesFrom("c", 20), ...holesFrom("h", 20).reverse()] : kind === "button" ? ["e1", "e3", "f1", "f3"] : entry.footprint === "flex" ? ["c1", kind === "diode" ? "c5" : "c3"] : holesFrom(entry.footprint === "lead" ? "tp" : "e", entry.legs.length);
  const field = <T>(name: "value" | "set" | "count", value: T) => (entry.fields.includes(name) && value !== undefined ? { [name]: value } : {});
  return { id: `${entry.prefix}1`, kind, at, ...entry.defaults, ...field("value", need.value), ...(kind === "strip" ? { count: Math.min(stripLeds, need.count ?? stripLeds) } : {}) };
}

function art(pen: Pen, box: Box, wide: number, tall: number, run: (k: CanvasRenderingContext2D) => void): void {
  const by = Math.min((box[2] - box[0]) / wide, (box[3] - box[1]) / tall);
  const k = pen.k;
  k.save();
  k.translate((box[0] + box[2] - wide * by) / 2, (box[1] + box[3] - tall * by) / 2);
  k.scale(by, by);
  k.lineCap = k.lineJoin = "round";
  run(k);
  k.restore();
}

function shape(k: CanvasRenderingContext2D, path: string, fill: string | null, stroke: string | null = null, width = 2): void {
  const made = new Path2D(path);
  if (fill !== null) {
    k.fillStyle = fill;
    k.fill(made);
  }
  if (stroke !== null) {
    k.strokeStyle = stroke;
    k.lineWidth = width;
    k.stroke(made);
  }
}

function resistor(pen: Pen, box: Box, need: Need): void {
  const rows = [{ bands: need.bands ?? [], body: "#DCC391", edge: "#F3E2BA" }, { bands: need.bands5 ?? [], body: "#8FC3DD", edge: "#C7E6F4" }].filter((one) => one.bands.length > 0);
  if (rows.length === 0) rows.push({ bands: [], body: "#DCC391", edge: "#F3E2BA" });
  art(pen, box, 250, rows.length * 56, (k) => rows.forEach(({ bands, body, edge }, row) => {
    const y = 28 + row * 56;
    const spots = bands.length === 5 ? [73, 95, 117, 139, 176] : [77, 104, 131, 173];
    shape(k, `M4 ${y}H246`, null, steel, 5);
    shape(k, `M66 ${y - 24}H88Q94 ${y - 19} 100 ${y - 19}H150Q156 ${y - 19} 162 ${y - 24}H184Q196 ${y - 24} 196 ${y - 12}V${y + 12}Q196 ${y + 24} 184 ${y + 24}H162Q156 ${y + 19} 150 ${y + 19}H100Q94 ${y + 19} 88 ${y + 24}H66Q54 ${y + 24} 54 ${y + 12}V${y - 12}Q54 ${y - 24} 66 ${y - 24}Z`, body, edge, 2);
    bands.forEach((band, index) => {
      const high = index === 0 || index === bands.length - 1 ? 22 : 18;
      k.fillStyle = bandInk[band] ?? steel;
      k.fillRect((spots[index] as number) - 7, y - high, 14, high * 2);
    });
  }));
}

function diode(pen: Pen, box: Box): void {
  art(pen, box, 250, 64, (k) => {
    shape(k, "M4 32H246", null, steel, 5);
    shape(k, "M76 14H174Q184 14 184 24V40Q184 50 174 50H76Q66 50 66 40V24Q66 14 76 14Z", "#E2792F", "#FFC49A", 2);
    shape(k, "M150 14H168V50H150Z", "#15171B");
  });
}

function legs(pen: Pen, box: Box, at: number, words: readonly [string, string], ys: readonly [number, number], ends: readonly [number, number]): void {
  const by = Math.min((box[2] - box[0]) / 330, (box[3] - box[1]) / 100);
  const [x, y] = [(box[0] + box[2] - 330 * by) / 2, (box[1] + box[3] - 100 * by) / 2];
  words.forEach((one, index) => bareText(pen, one, x + (ends[index] as number) * by + 14, y + (ys[index] as number) * by, artSize, index === at ? lookTheme.ink : "soft", 1, "left", 600));
}

function led(pen: Pen, box: Box, colour: LedColour): void {
  const [fill, rim] = ledInk[colour] as readonly [string, string];
  art(pen, box, 330, 100, (k) => {
    shape(k, "M70 38H86L94 28H232M70 62H86L94 74H168", null, steel, 6);
    shape(k, "M62 20H36A30 30 0 0 0 36 80H62Z", fill, rim, 2.5);
    shape(k, "M61 13H71V74H61Z", fill, rim, 2.5);
    shape(k, "M44 34H54V46L46 54V68H54", null, rim, 3);
    shape(k, "M28 34A20 20 0 0 0 16 50", null, "#FFFFFF", 5);
  });
  legs(pen, box, 0, ["long", "short"], [28, 74], [232, 168]);
}

function can(pen: Pen, box: Box): void {
  art(pen, box, 330, 100, (k) => {
    shape(k, "M108 36H124L132 28H232M108 64H124L132 74H172", null, steel, 6);
    shape(k, "M20 14H102Q110 14 110 22V78Q110 86 102 86H20Q12 86 12 78V22Q12 14 20 14Z", "#24365F", "#9DB4E8", 2.5);
    shape(k, "M13 58H109V76H13Z", "#D5DBE3");
    shape(k, "M26 67H40M54 67H68M82 67H96", null, "#24365F", 6);
  });
  legs(pen, box, 0, ["long", "stripe"], [28, 74], [232, 172]);
}

function wire(pen: Pen, box: Box, colour: string): void {
  const path = "M44 66C84 66 74 24 112 24S152 74 206 42";
  art(pen, box, 250, 92, (k) => {
    shape(k, "M18 66H6M232 30L243 24", null, steel, 4);
    shape(k, path, null, "#FFFFFF", 16);
    shape(k, path, null, dark, 13);
    shape(k, path, null, wireInk[colour] ?? pale, 10);
    k.lineCap = "butt";
    shape(k, "M18 66H44M206 42L232 30", null, "#FFFFFF", 19);
    shape(k, "M19.5 66H42.5M207.4 41.4L230.6 30.7", null, "#17191D", 16);
  });
}

function meter(pen: Pen, box: Box): void {
  art(pen, box, 210, 100, (k) => {
    shape(k, "M66 72C96 96 104 58 126 36", null, "#FFFFFF", 8);
    shape(k, "M66 72C96 96 104 58 126 36", null, "#262A30", 5.5);
    shape(k, "M66 84C112 108 130 90 148 68", null, "#E0483C", 6);
    shape(k, "M18 4H60Q70 4 70 14V86Q70 96 60 96H18Q8 96 8 86V14Q8 4 18 4Z", "#F0B323", "#FFE08A", 2.5);
    shape(k, "M16 14H62V38H16Z", "#C9D6C4", "#5B6657", 1.5);
    shape(k, "M39 48A17 17 0 1 0 39.1 48Z", "#23272D");
    shape(k, "M39 65L50 54", null, "#FFFFFF", 4);
    shape(k, "M28 26H50", null, "#23272D", 4);
    for (const [x, y, turn, hue, rim] of [[126, 36, 58, "#262A30", "#FFFFFF"], [148, 68, 76, "#E0483C", "#FFB3AC"]] as [number, number, number, string, string][]) {
      k.save();
      k.translate(x, y);
      k.rotate((turn * Math.PI) / 180);
      shape(k, "M0 -42V-62", null, steel, 4);
      shape(k, "M-6 0V-38Q-6 -42 -2 -42H2Q6 -42 6 -38V0Z", hue, rim, 1.8);
      k.restore();
    }
  });
}

function plug(pen: Pen, box: Box): void {
  art(pen, box, 216, 72, (k) => {
    shape(k, "M8 36H78", null, "#5B6678", 11);
    shape(k, "M86 12H156Q162 12 162 18V54Q162 60 156 60H86Q80 60 80 54V18Q80 12 86 12Z", "#E4ECF5", "#FFFFFF", 2);
    shape(k, "M162 19H210V53H162Z", steel, "#E8EDF2", 2);
    shape(k, "M176 29H190M176 43H190", null, dark, 6);
  });
}

function eye(pen: Pen, box: Box): void {
  art(pen, box, 150, 88, (k) => {
    shape(k, "M8 44C38 6 112 6 142 44C112 82 38 82 8 44Z", null, "#E4ECF5", 7);
    shape(k, "M75 24A20 20 0 1 0 75.1 24Z", "#5FD8F0");
    shape(k, "M75 35A9 9 0 1 0 75.1 35Z", dark);
  });
}

export const sawTone = { ticked: "watch", wrong: "next", stop: "bad" } as const;

function badge(pen: Pen, x: number, y: number, kind: keyof typeof sawTone): void {
  const c = sawTone[kind];
  pen.lamp(x, y, 90, c, 0.45);
  pen.arc(x, y, 38, 0, 6.3, c, 5, 1);
  if (kind === "ticked") pen.line([[x - 17, y + 1], [x - 5, y + 14], [x + 18, y - 13]], c, 8, 1, { flat: 1 });
  else {
    pen.line([[x, y - 18], [x, y + 5]], c, 8, 1, { flat: 1 });
    pen.line([[x, y + 19], [x, y + 19.5]], c, 9, 1, { flat: 1 });
  }
}

export function drawStrip(pen: Pen, strip: Strip, drawer: Drawer): void {
  const { build, top, tall } = strip;
  const middle = top + tall / 2;
  const x = stripLeft + pad * 2 + strip.art;
  const box: Box = [stripLeft + pad, top + 12, stripLeft + pad + strip.art, top + tall - 12];
  if (build.saw !== null) badge(pen, stripLeft + pad + strip.art / 2, middle, build.saw.kind);
  else if (build.need !== null) picture(pen, box, build.need, drawer);
  else if (build.kind === "check") meter(pen, box);
  else if (build.kind === "look") eye(pen, box);
  else plug(pen, [box[0], middle - 38, box[2], middle + 38]);
  const line = strip.size * (build.saw === null ? 1.12 : 1.18);
  const nameTall = strip.name.length * line;
  const start = middle - (nameTall + strip.look.length * strip.small * lineTall) / 2;
  let from = x;
  if (strip.kick !== "") {
    bareText(pen, strip.kick, x, start + strip.size * 0.62, 30, "soft", 1, "left", 600);
    from += pen.wide(strip.kick, 30, 600) + 14;
  }
  strip.name.forEach((one, index) => bareText(pen, one, from, start + (index + 0.5) * line, strip.size, lookTheme.ink, 1, "left", build.saw === null ? 700 : 600));
  strip.look.forEach((one, index) => bareText(pen, one, x, start + nameTall + (index + 0.5) * strip.small * lineTall, strip.small, "soft", 1, "left", 500, true));
}

function picture(pen: Pen, box: Box, need: Need, drawer: Drawer): void {
  if (need.kind === "wire") return wire(pen, box, need.colour ?? "red");
  if (need.kind === "resistor") return resistor(pen, box, need);
  if (need.kind === "diode") return diode(pen, box);
  if (need.kind === "led") return led(pen, box, need.colour !== undefined && Object.hasOwn(ledInk, need.colour) ? (need.colour as LedColour) : "red");
  if (need.kind === "capacitor" && (need.value ?? 0) >= electrolytic) return can(pen, box);
  if (need.kind === "meter") return meter(pen, box);
  if (need.kind === "piece") return void drawer.piece(pen, box);
  const part = inHand(need);
  if (part !== null) drawer.part(pen, part, box);
}
