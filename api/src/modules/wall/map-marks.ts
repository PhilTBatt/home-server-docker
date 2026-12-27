import { pageShownMs } from "./pages.js";

export const markBys = ["jarvis", "claude"] as const;
export const markKinds = ["pin", "label", "route", "area"] as const;
export const markTones = ["accent", "mint", "warm", "blue", "yellow", "soft"] as const;
export const marksMost = 20;
export const routeStopsLeast = 2;
export const routeStopsMost = 12;
export const markLabelMost = 32;
export const marksTitleMost = 40;
export const refNameMost = 40;
export const areaKmLeast = 0.1;
export const areaKmMost = 50;
export const marksSecondsLeast = 10;
export const marksSecondsMost = 600;
export const marksSecondsUsually = 120;
export const ownDecimals = 3;
export const circlePoints = 48;
export const mapArea = { west: -8.65, south: 49.86, east: 1.77, north: 60.86 } as const;

export type MarkBy = (typeof markBys)[number];
export type MarkKind = (typeof markKinds)[number];
export type MarkTone = (typeof markTones)[number];
export type LngLat = [number, number];
export type PlaceRef = { place: string } | { station: string } | { lon: number; lat: number };
export type MarkAsk =
  | { kind: "pin"; at: PlaceRef; label: string | null; tone: MarkTone | null }
  | { kind: "label"; at: PlaceRef; text: string; tone: MarkTone | null }
  | { kind: "route"; via: PlaceRef[]; label: string | null; tone: MarkTone | null }
  | { kind: "area"; around: PlaceRef; km: number; label: string | null; tone: MarkTone | null };
export type MarksAsk = { by: MarkBy; title: string | null; seconds: number; places: boolean; marks: MarkAsk[] };
export type MapShape =
  | { kind: "pin"; at: LngLat; label?: string; tone?: MarkTone }
  | { kind: "label"; at: LngLat; label: string; tone?: MarkTone }
  | { kind: "line"; path: LngLat[]; label?: string; tone?: MarkTone }
  | { kind: "area"; ring: LngLat[]; label?: string; tone?: MarkTone };
export type DrawnMark = { shape: MapShape; own: boolean };
export type OwnPlace = { id: string; name: string; lat: number; lon: number };
export type PlaceBook = { kind: "station"; find(name: string): Promise<LngLat | null> };
export type Resolvers = { own?: () => Promise<OwnPlace[]>; books: readonly PlaceBook[] };
export type Resolved = { shapes: DrawnMark[]; own: number; given: number; looked: number } | { refused: string; code: 400 | 403 | 404 };
export type MarksShowing = { by: MarkBy; title: string | null; marks: DrawnMark[]; at: number; until: number; seq: number };
export type MarksDetails = { by: MarkBy; title: string | null; seq: number; shapes: MapShape[]; held: number };
export type MarksState = { showing: boolean; by: MarkBy | null; title: string | null; marks: number; leftSeconds: number };

export const marksWhys = {
  body: "Send a JSON object with by and marks, and optionally title, seconds and places",
  fields: "Only by, title, seconds, places and marks can be given",
  by: `by must be ${markBys.join(" or ")}`,
  title: `title must be 1 to ${marksTitleMost} plain characters, with no markup or links`,
  seconds: `seconds must be a whole number from ${marksSecondsLeast} to ${marksSecondsMost}`,
  places: "places must be true or false",
  marks: `marks must be a list of 1 to ${marksMost} marks`,
} as const;

const breaks = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
const hidden = /[\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u3164\uffa0\ufe00-\ufe0f]/gu;
const odd = /[<>{}[\]\\`]|:\/\/|\bwww\./i;
const kindFields: Record<MarkKind, readonly string[]> = {
  pin: ["kind", "at", "label", "tone"],
  label: ["kind", "at", "text", "tone"],
  route: ["kind", "via", "label", "tone"],
  area: ["kind", "around", "km", "label", "tone"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

export function cleanMarkText(value: unknown, most: number): string | null {
  if (typeof value !== "string" || value.length > most * 8) return null;
  const text = value.replace(breaks, " ").replace(hidden, "").replace(/\s+/gu, " ").trim();
  if (text === "" || [...text].length > most || odd.test(text)) return null;
  return text;
}

function refName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (name === "" || name !== value || [...name].length > refNameMost) return null;
  if (new RegExp(`${breaks.source}|${hidden.source}`, "u").test(name) || odd.test(name)) return null;
  return name;
}

export function insideMapArea(lon: number, lat: number): boolean {
  return lon >= mapArea.west && lon <= mapArea.east && lat >= mapArea.south && lat <= mapArea.north;
}

export function readRef(value: unknown, where: string): PlaceRef | string {
  const shape = `${where} must be one of {"place": name}, {"station": name} or {"lon": number, "lat": number}`;
  if (!isRecord(value)) return shape;
  const keys = Object.keys(value).sort().join(",");
  if (keys === "place" || keys === "station") {
    const name = refName(keys === "place" ? value.place : value.station);
    if (name === null) return `${where}.${keys} must be a name of 1 to ${refNameMost} characters with no spaces at either end, hidden characters or markup`;
    return keys === "place" ? { place: name } : { station: name };
  }
  if (keys === "lat,lon") {
    const { lon, lat } = value;
    if (typeof lon !== "number" || typeof lat !== "number" || !Number.isFinite(lon) || !Number.isFinite(lat)) return `${where}: lon and lat must be numbers`;
    if (!insideMapArea(lon, lat)) return `${where}: lon must be ${mapArea.west} to ${mapArea.east} and lat ${mapArea.south} to ${mapArea.north}, the map's area (check they aren't swapped)`;
    return { lon, lat };
  }
  return shape;
}

function readTone(value: unknown, where: string): MarkTone | null | string {
  if (value === undefined) return null;
  return (markTones as readonly unknown[]).includes(value) ? (value as MarkTone) : `${where}.tone must be one of ${markTones.join(", ")}`;
}

function readLabel(value: unknown, where: string): string | null | { refused: string } {
  if (value === undefined) return null;
  const text = cleanMarkText(value, markLabelMost);
  return text === null ? { refused: `${where}.label must be 1 to ${markLabelMost} plain characters, with no markup or links` } : text;
}

export function readMark(value: unknown, index: number): MarkAsk | string {
  const where = `marks[${index}]`;
  if (!isRecord(value)) return `${where} must be an object with a kind`;
  const kind = value.kind;
  if (typeof kind !== "string" || !(markKinds as readonly string[]).includes(kind)) return `${where}.kind must be one of ${markKinds.join(", ")}`;
  const fields = kindFields[kind as MarkKind];
  if (!onlyKeys(value, fields)) return `${where}: ${kind === "area" ? "an" : "a"} ${kind} takes only ${fields.join(", ")}`;
  const tone = readTone(value.tone, where);
  if (typeof tone === "string" && !(markTones as readonly string[]).includes(tone)) return tone;
  const toneOk = tone as MarkTone | null;
  if (kind === "label") {
    const at = readRef(value.at, `${where}.at`);
    if (typeof at === "string") return at;
    const text = cleanMarkText(value.text, markLabelMost);
    if (text === null) return `${where}.text must be 1 to ${markLabelMost} plain characters, with no markup or links`;
    return { kind, at, text, tone: toneOk };
  }
  const label = readLabel(value.label, where);
  if (label !== null && typeof label === "object") return label.refused;
  if (kind === "pin") {
    const at = readRef(value.at, `${where}.at`);
    if (typeof at === "string") return at;
    return { kind, at, label, tone: toneOk };
  }
  if (kind === "route") {
    const via = value.via;
    if (!Array.isArray(via) || via.length < routeStopsLeast || via.length > routeStopsMost) return `${where}.via must be a list of ${routeStopsLeast} to ${routeStopsMost} places, in order`;
    const stops: PlaceRef[] = [];
    for (const [stop, one] of via.entries()) {
      const ref = readRef(one, `${where}.via[${stop}]`);
      if (typeof ref === "string") return ref;
      stops.push(ref);
    }
    return { kind, via: stops, label, tone: toneOk };
  }
  const around = readRef(value.around, `${where}.around`);
  if (typeof around === "string") return around;
  const km = value.km;
  if (typeof km !== "number" || !Number.isFinite(km) || km < areaKmLeast || km > areaKmMost) return `${where}.km must be a number from ${areaKmLeast} to ${areaKmMost}`;
  return { kind: "area", around, km, label, tone: toneOk };
}

export function readMarksAsk(body: unknown): MarksAsk | { refused: string } {
  if (!isRecord(body)) return { refused: marksWhys.body };
  if (!onlyKeys(body, ["by", "title", "seconds", "places", "marks"])) return { refused: marksWhys.fields };
  const by = markBys.find((one) => one === body.by);
  if (by === undefined) return { refused: marksWhys.by };
  const title = body.title === undefined ? null : cleanMarkText(body.title, marksTitleMost);
  if (title === null && body.title !== undefined) return { refused: marksWhys.title };
  const seconds = body.seconds ?? marksSecondsUsually;
  if (typeof seconds !== "number" || !Number.isInteger(seconds) || seconds < marksSecondsLeast || seconds > marksSecondsMost) return { refused: marksWhys.seconds };
  const places = body.places ?? false;
  if (typeof places !== "boolean") return { refused: marksWhys.places };
  if (!Array.isArray(body.marks) || body.marks.length === 0 || body.marks.length > marksMost) return { refused: marksWhys.marks };
  const marks: MarkAsk[] = [];
  for (const [index, one] of body.marks.entries()) {
    const mark = readMark(one, index);
    if (typeof mark === "string") return { refused: mark };
    marks.push(mark);
  }
  return { by, title, seconds, places, marks };
}

export function refsOf(mark: MarkAsk): PlaceRef[] {
  return mark.kind === "route" ? mark.via : mark.kind === "area" ? [mark.around] : [mark.at];
}

function rounded(value: number): number {
  const scale = 10 ** ownDecimals;
  return Math.round(value * scale) / scale;
}

export function circleRing(centre: LngLat, km: number): LngLat[] {
  const [lon, lat] = centre;
  const dLat = km / 111.32;
  const dLon = km / (111.32 * Math.max(0.01, Math.cos((lat * Math.PI) / 180)));
  const ring: LngLat[] = [];
  for (let step = 0; step < circlePoints; step++) {
    const turn = (2 * Math.PI * step) / circlePoints;
    ring.push([Number((lon + dLon * Math.cos(turn)).toFixed(5)), Number((lat + dLat * Math.sin(turn)).toFixed(5))]);
  }
  return ring;
}

export function sameName(one: string, other: string): boolean {
  return one.toLocaleLowerCase("en-GB").replace(/\s+/g, " ") === other.toLocaleLowerCase("en-GB").replace(/\s+/g, " ");
}

export async function resolveMarks(ask: MarksAsk, resolvers: Resolvers, guest: boolean): Promise<Resolved> {
  const refs = ask.marks.flatMap(refsOf);
  const ownWanted = refs.some((ref) => "place" in ref);
  if (ownWanted && !ask.places) return { refused: "Phil's own places can only be named with the places switch on (MCP_PLACES for Claude Code, JARVIS_PLACES for Jarvis)", code: 403 };
  if (ownWanted && guest) return { refused: "Phil's own places aren't put on the map while the hub is in guest mode", code: 403 };
  if (ownWanted && resolvers.own === undefined) return { refused: "Phil's own places aren't known to the hub: where you are (LOCATION) is switched off", code: 404 };
  const own = ownWanted && resolvers.own !== undefined ? await resolvers.own() : [];
  const found = new Map<PlaceRef, { at: LngLat; own: boolean }>();
  for (const [index, ref] of refs.entries()) {
    if ("place" in ref) {
      const place = own.find((one) => one.id === ref.place) ?? own.find((one) => sameName(one.name, ref.place));
      if (place === undefined) return { refused: `Place ${index + 1} isn't one of Phil's own places: use a name get_places gives`, code: 400 };
      found.set(ref, { at: [rounded(place.lon), rounded(place.lat)], own: true });
    } else if ("station" in ref) {
      const book = resolvers.books.find((one) => one.kind === "station");
      if (book === undefined) return { refused: "The hub doesn't know stations' positions yet: give the station's lon and lat instead", code: 400 };
      const at = await book.find(ref.station);
      if (at === null) return { refused: `Place ${index + 1} isn't a station the hub knows`, code: 400 };
      found.set(ref, { at, own: false });
    } else {
      found.set(ref, { at: [ref.lon, ref.lat], own: false });
    }
  }
  const pick = (ref: PlaceRef) => found.get(ref) as { at: LngLat; own: boolean };
  const extras = (label: string | null, tone: MarkTone | null) => ({ ...(label === null ? {} : { label }), ...(tone === null ? {} : { tone }) });
  const shapes: DrawnMark[] = ask.marks.map((mark): DrawnMark => {
    if (mark.kind === "route") {
      const stops = mark.via.map(pick);
      return { shape: { kind: "line", path: stops.map((stop) => stop.at), ...extras(mark.label, mark.tone) }, own: stops.some((stop) => stop.own) };
    }
    if (mark.kind === "area") {
      const centre = pick(mark.around);
      return { shape: { kind: "area", ring: circleRing(centre.at, mark.km), ...extras(mark.label, mark.tone) }, own: centre.own };
    }
    const spot = pick(mark.at);
    if (mark.kind === "label") return { shape: { kind: "label", at: spot.at, label: mark.text, ...extras(null, mark.tone) }, own: spot.own };
    return { shape: { kind: "pin", at: spot.at, ...extras(mark.label, mark.tone) }, own: spot.own };
  });
  return { shapes, own: shapes.filter((one) => one.own).length, given: refs.filter((ref) => "lon" in ref).length, looked: refs.filter((ref) => !("lon" in ref)).length };
}

export type MapMarks = {
  put(by: MarkBy, title: string | null, marks: DrawnMark[], at: number, seconds: number): number;
  clear(): boolean;
  hold(at: number): ((next: number) => void) | null;
  details(at: number, guest: boolean): MarksDetails | null;
  state(at: number): MarksState;
};

export function createMapMarks(): MapMarks {
  let showing: MarksShowing | null = null;
  let seq = 0;
  let cleared = 0;
  const live = (at: number): MarksShowing | null => {
    if (showing !== null && at >= showing.until) showing = null;
    return showing;
  };
  return {
    put(by, title, marks, at, seconds) {
      seq += 1;
      showing = { by, title, marks: marks.map((one) => ({ shape: structuredClone(one.shape), own: one.own })), at, until: at + seconds * 1000, seq };
      return seq;
    },
    clear() {
      const had = showing !== null;
      showing = null;
      cleared += 1;
      return had;
    },
    hold(at) {
      let held = live(at);
      if (held === null) return null;
      const before = cleared;
      return (next) => {
        held = live(next) ?? held;
        if (held !== null && cleared === before) showing = { ...held, until: next + pageShownMs };
      };
    },
    details(at, guest) {
      const now = live(at);
      if (now === null) return null;
      const shown = now.marks.filter((one) => !(guest && one.own));
      return { by: now.by, title: shown.length < now.marks.length ? null : now.title, seq: now.seq, shapes: shown.map((one) => structuredClone(one.shape)), held: now.marks.length - shown.length };
    },
    state(at) {
      const now = live(at);
      return now === null ? { showing: false, by: null, title: null, marks: 0, leftSeconds: 0 } : { showing: true, by: now.by, title: now.title, marks: now.marks.length, leftSeconds: Math.ceil((now.until - at) / 1000) };
    },
  };
}
