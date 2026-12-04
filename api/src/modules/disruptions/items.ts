import { createHash } from "node:crypto";
import { cleanText } from "../deals/source.js";
import { text } from "../trains/board.js";

export type ItemSource = "feed" | "board" | "timetable" | "tram-board";
export type ItemKind = "planned" | "unplanned" | "message" | "closure" | "fewer";
export type DisruptionItem = { id: string; mode: "train" | "tram"; source: ItemSource; kind: ItemKind; summary: string; stations: string[]; startsAt: string | null; endsAt: string | null; bus: boolean };

export const summaryMost = 160;
export const shownSummaryMost = 120;
export const mostItems = 8;
export const mostStations = 10;

export const disruptionWords = /disrupt|cancel|delay|engineering|improvement work|closed|closure|closing|strike|industrial action|replac|bus|no trains|no trams|not running|suspend|reduced|amended|alter|blocked|flood|signal|fault|late running|may be revised|severe/i;
export const busWords = /replacement bus|bus replacement|buses replace|buses will replace|rail replacement|replacement coach|coaches replace|bus service will run|buses are running|buses will run/i;

export function untrusted(value: unknown, most = summaryMost): string {
  const plain = typeof value === "string" ? (text(value.slice(0, most * 16), most * 8) ?? "") : "";
  return cleanText(plain, most);
}

export function idOf(prefix: string, words: string): string {
  return `${prefix}${createHash("sha256").update(words).digest("hex").slice(0, 12)}`;
}

export function isCrs(value: unknown): value is string {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function boardFacts(read: unknown): { messages: string[]; buses: boolean } {
  if (!isRecord(read)) return { messages: [], buses: false };
  const messages = Array.isArray(read.messages) ? read.messages.filter((one): one is string => typeof one === "string").slice(0, 6) : [];
  const legBus = (leg: unknown) => isRecord(leg) && leg.bus === true;
  const buses = typeof read.buses === "number" ? read.buses > 0 : Array.isArray(read.journeys) && read.journeys.some((journey) => legBus(journey) || (isRecord(journey) && (legBus(journey.best) || legBus(journey.fallback) || legBus(journey.tight))));
  return { messages, buses };
}

export function boardItems(read: unknown, stations: string[], now: Date): DisruptionItem[] {
  const { messages, buses } = boardFacts(read);
  const at = now.toISOString();
  const items: DisruptionItem[] = [];
  for (const message of messages) {
    const summary = untrusted(message);
    if (summary === "" || !disruptionWords.test(summary)) continue;
    items.push({ id: idOf("b", summary), mode: "train", source: "board", kind: "message", summary, stations: stations.filter(isCrs).slice(0, mostStations), startsAt: at, endsAt: null, bus: busWords.test(summary) });
  }
  if (buses && items.length === 0) items.push({ id: "bbuses", mode: "train", source: "board", kind: "message", summary: "The departure board lists buses running instead of some trains.", stations: stations.filter(isCrs).slice(0, mostStations), startsAt: at, endsAt: null, bus: true });
  else if (buses) for (const item of items) item.bus = true;
  return items.slice(0, mostItems);
}

export function overlapsDay(item: Pick<DisruptionItem, "startsAt" | "endsAt">, from: number, to: number): boolean {
  const starts = item.startsAt === null ? Number.NEGATIVE_INFINITY : Date.parse(item.startsAt);
  const ends = item.endsAt === null ? Number.POSITIVE_INFINITY : Date.parse(item.endsAt);
  return starts < to && ends > from;
}

export function kindWords(item: Pick<DisruptionItem, "kind" | "mode">): string {
  if (item.mode === "tram") return item.kind === "closure" ? "No trams timetabled" : item.kind === "fewer" ? "Fewer trams timetabled" : "Tram message";
  return item.kind === "planned" ? "Engineering works" : item.kind === "unplanned" ? "Disruption" : "Board message";
}
