import { cutWhole } from "../../unseen.js";

export const mostTrainRows = 6;
export const mostNameChars = 40;

export type TrainChange = { arrives: string | null; leaves: string; expected: string; platform: string | null; minutes: number | null; bus: boolean };
export type TrainTram = { leaves: string; platform: string | null; minutes: number; tight: boolean; scheduled?: true };
export type TrainRow = { leaves: string; expected: string; late: boolean; cancelled: boolean; bus: boolean; platform: string | null; destination: string | null; arrives: string | null; arrivesExpected: string | null; change: TrainChange | null; tight: boolean; tram?: TrainTram | null; tramScheduled?: true };
export type TrainPage = { kind: "trains"; from: string; via: string | null; to: string; rows: TrainRow[]; updates: number };
export type ChangeWas = { leaves: string; platform: string | null };
export type TrainRowMore = TrainRow & { change: (TrainChange & { platformWas: string | null; arrivesWas: string | null }) | null; platformWas: string | null; changeWas: ChangeWas | null; tightChange: TrainChange | null; fallback: (TrainChange & { reaches: string | null }) | null };
export type TrainPageMore = Omit<TrainPage, "rows"> & { rows: TrainRowMore[]; walk: number | null };
export type TrainSeen = { day: string; rows: Map<string, { platform: string | null; change: ChangeWas | null }> };

export const mostSeenRows = 12;

function fieldsOf(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function name(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").replace(/\s+/g, " ").trim();
  if (text === "") return null;
  return text.length > mostNameChars ? `${cutWhole(text, mostNameChars - 1)}…` : text;
}

function clock(value: unknown): string | null {
  return typeof value === "string" && /^\d\d:\d\d$/.test(value) ? value : null;
}

function expectedOf(value: unknown): string {
  if (typeof value !== "string") return "No time yet";
  if (/^\d\d:\d\d$/.test(value)) return value;
  return ["On time", "Delayed", "Cancelled"].includes(value) ? value : "No time yet";
}

function platformOf(value: unknown): string | null {
  return typeof value === "string" && /^[A-Za-z0-9-]{1,4}$/.test(value) ? value : null;
}

function minutesOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < 600 ? value : null;
}

function isLate(leaves: string, expected: string): boolean {
  return expected === "Delayed" || (/^\d\d:\d\d$/.test(expected) && expected !== leaves);
}

function changeOf(value: unknown, arrives: string | null): TrainChange | null {
  const connection = fieldsOf(value);
  const leaves = clock(connection?.leaves);
  if (connection === null || leaves === null) return null;
  return { arrives, leaves, expected: expectedOf(connection.expected), platform: platformOf(connection.platform), minutes: minutesOf(connection.change), bus: connection.bus === true };
}

export function tramOf(value: unknown): TrainTram | null {
  const tram = fieldsOf(value);
  const leaves = clock(tram?.leaves);
  const minutes = minutesOf(tram?.catch);
  if (tram === null || leaves === null || minutes === null) return null;
  return { leaves, platform: platformOf(tram.platform), minutes, tight: tram.tight === true, ...(tram.scheduled === true ? { scheduled: true as const } : {}) };
}

function journeyRow(value: unknown): TrainRow | null {
  const journey = fieldsOf(value);
  const leaves = clock(journey?.leaves);
  if (journey === null || leaves === null) return null;
  const expected = expectedOf(journey.expected);
  const best = fieldsOf(journey.best);
  const change = changeOf(journey.best, clock(journey.arrives));
  return {
    leaves,
    expected,
    late: isLate(leaves, expected),
    cancelled: journey.cancelled === true || expected === "Cancelled",
    bus: journey.bus === true,
    platform: platformOf(journey.platform),
    destination: null,
    arrives: clock(best?.arrives),
    arrivesExpected: best === null ? null : clock(best.arrivesExpected) ?? (typeof best.arrivesExpected === "string" ? expectedOf(best.arrivesExpected) : null),
    change,
    tight: fieldsOf(journey.tight) !== null,
    ...("tram" in journey ? { tram: tramOf(journey.tram) } : {}),
    ...(journey.tramScheduled === true ? { tramScheduled: true as const } : {}),
  };
}

function departureRow(value: unknown): TrainRow | null {
  const departure = fieldsOf(value);
  const leaves = clock(departure?.due);
  if (departure === null || leaves === null) return null;
  const expected = expectedOf(departure.expected);
  return { leaves, expected, late: isLate(leaves, expected), cancelled: departure.cancelled === true || expected === "Cancelled", bus: departure.bus === true, platform: departure.bus === true ? null : platformOf(departure.platform), destination: name(departure.destination), arrives: null, arrivesExpected: null, change: null, tight: false };
}

export function createTrainSeen(): TrainSeen {
  return { day: "", rows: new Map() };
}

function later(a: string, b: string): boolean {
  const gap = ((clockMinutesOf(a) - clockMinutesOf(b)) % 1440 + 1440) % 1440;
  return gap > 0 && gap <= 720;
}

function clockMinutesOf(value: string): number {
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
}

export function noteMoves(row: TrainRow, seen: TrainSeen): Pick<TrainRowMore, "platformWas" | "changeWas"> & { changePlatformWas: string | null } {
  const first = seen.rows.get(row.leaves);
  const change = row.change === null ? null : { leaves: row.change.leaves, platform: row.change.platform };
  if (first === undefined) {
    if (seen.rows.size >= mostSeenRows) seen.rows.delete(seen.rows.keys().next().value ?? "");
    seen.rows.set(row.leaves, { platform: row.platform, change });
    return { platformWas: null, changeWas: null, changePlatformWas: null };
  }
  if (first.platform === null) first.platform = row.platform;
  const platformWas = first.platform !== null && row.platform !== null && first.platform !== row.platform ? first.platform : null;
  if (first.change === null || (change !== null && later(first.change.leaves, change.leaves))) {
    first.change = change;
    return { platformWas, changeWas: null, changePlatformWas: null };
  }
  if (row.cancelled) return { platformWas, changeWas: null, changePlatformWas: null };
  if (change === null || change.leaves !== first.change.leaves) return { platformWas, changeWas: { ...first.change }, changePlatformWas: null };
  if (first.change.platform === null) first.change.platform = change.platform;
  return { platformWas, changeWas: null, changePlatformWas: first.change.platform !== null && change.platform !== null && first.change.platform !== change.platform ? first.change.platform : null };
}

function fallbackOf(value: unknown, arrives: string | null): (TrainChange & { reaches: string | null }) | null {
  const change = changeOf(value, arrives);
  const fields = fieldsOf(value);
  return change === null || fields === null ? null : { ...change, reaches: clock(fields.arrivesExpected) ?? clock(fields.arrives) };
}

function walkOf(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 60 ? value : null;
}

export function trainPageMore(reply: unknown, seen: TrainSeen, day: string): TrainPageMore {
  const page = trainPage(reply);
  const fields = fieldsOf(reply) ?? {};
  if (seen.day !== day) {
    seen.day = day;
    seen.rows.clear();
  }
  const journeys = Array.isArray(fields.journeys) ? fields.journeys : [];
  const extras = new Map(
    journeys.flatMap((value) => {
      const journey = fieldsOf(value);
      const leaves = clock(journey?.leaves);
      if (journey === null || leaves === null) return [];
      const arrives = clock(journey.arrives);
      const expected = clock(journey.arrivesExpected);
      const into = expected ?? arrives;
      return [[leaves, { tightChange: changeOf(journey.tight, into), fallback: fallbackOf(journey.fallback, into), into, arrivesWas: expected !== null && expected !== arrives ? arrives : null }] as const];
    }),
  );
  const rows = page.rows.map((row): TrainRowMore => {
    const moved = noteMoves(row, seen);
    const extra = extras.get(row.leaves) ?? { tightChange: null, fallback: null, into: null, arrivesWas: null };
    const change = row.change === null ? null : { ...row.change, arrives: extra.into ?? row.change.arrives, arrivesWas: extra.arrivesWas, platformWas: moved.changePlatformWas };
    return { ...row, change, platformWas: moved.platformWas, changeWas: moved.changeWas, tightChange: extra.tightChange, fallback: extra.fallback };
  });
  return { ...page, rows, walk: page.via === null ? null : walkOf(fields.walk) };
}

export function trainPage(reply: unknown): TrainPage {
  const fields = fieldsOf(reply);
  if (fields === null) throw new Error("the train times weren't a board");
  const messages = Array.isArray(fields.messages) ? fields.messages.length : 0;
  if (Array.isArray(fields.journeys)) {
    const rows = fields.journeys.map(journeyRow).filter((row) => row !== null).slice(0, mostTrainRows);
    return { kind: "trains", from: name(fields.from) ?? "Your station", via: name(fields.via), to: name(fields.to) ?? "where you're going", rows, updates: messages };
  }
  if (Array.isArray(fields.departures)) {
    const buses = Array.isArray(fields.busDepartures) ? fields.busDepartures : [];
    const read = [...fields.departures, ...buses].map(departureRow).filter((row) => row !== null);
    const rows = (buses.length === 0 ? read : read.sort((a, b) => (a.leaves === b.leaves ? 0 : later(a.leaves, b.leaves) ? 1 : -1))).slice(0, mostTrainRows);
    return { kind: "trains", from: name(fields.from) ?? "Your station", via: null, to: name(fields.to) ?? "where you're going", rows, updates: messages };
  }
  throw new Error("the train times weren't a board");
}
