import { activePosition, positionsOf } from "../filament/view.js";
import type { Stock } from "../filament/stock.js";
import { printShapeKey, type Shapes, type ShapeState } from "../shapes/shapes.js";
import { sliced as slicedEnding } from "./commands.js";
import { faultLine } from "./errors.js";
import type { PrintRecord } from "./history.js";
import { lapseFewest } from "./lapse-routes.js";
import type { PrinterParts } from "./setup.js";
import type { Heat, PrinterView, PrintState } from "./state.js";
import { lapseFps } from "./timelapse.js";
import type { FailKind, Verdict, WatchState } from "./watch.js";
import { cardCamera, clockOf, notLive, shownFaults, stopped, toneOf, wallFaultsMost, type NotLiveKind, type Tone } from "./view.js";

export const bedOf = { name: "A1", side: 256 } as const;
export const watchedFromStartMs = 2 * 60_000;

export type ShapeFacts = { key: string; state: ShapeState; from: "gcode" | "mesh" | null; size: [number, number, number] | null; pieces: number | null; bed: string | null };
export type WatchFacts = { state: WatchState; everyMinutes: number; at: string | null; verdict: Verdict | null; kind: FailKind | null; looks: number; worried: number; since: string | null };
export type NowFacts = { state: PrintState; stopped: boolean; tone: Tone; word: string; stage: string | null; name: string | null; percent: number | null; layer: number | null; layers: number | null; minutesLeft: number | null; doneAt: string | null; doneClock: string | null; nozzle: Heat; bed: Heat; speed: string | null; errors: string[] };
export type EndedFacts = { id: string; result: PrintRecord["result"]; name: string | null; at: string; clock: string | null; minutes: number | null; pence: number | null; grams: number | null; layer: number | null; layers: number | null; fault: string | null };
export type CameraFacts = { live: boolean; line: string | null; at: string | null; last: { id: string; at: string; clock: string } | null };
export type PrinterFacts = {
  live: boolean;
  why: NotLiveKind | null;
  heardAt: string | null;
  now: NowFacts | null;
  ended: EndedFacts | null;
  grams: number | null;
  spool: { type: string; left: number } | null;
  loaded: { type: string; left: number | null } | null;
  camera: CameraFacts | null;
  watch: WatchFacts | null;
  lapse: { id: string; frames: number[]; fps: number } | null;
  lapseCount: number;
  plate: string | null;
  shape: ShapeFacts | null;
  bed: number;
  upkeep: string[];
  watts: number | null;
};
export type PrinterFactParts = { printer: PrinterParts; stock?: Pick<Stock, "spools">; shapes?: Shapes; model?: (names: readonly (string | null)[]) => Promise<string | null> };

function nowOf(printer: PrinterView, title: string | null): NowFacts {
  return {
    state: printer.state,
    stopped: stopped(printer),
    tone: toneOf(printer),
    word: printer.word,
    stage: printer.stage,
    name: title ?? printer.name ?? printer.file,
    percent: printer.percent,
    layer: printer.layer,
    layers: printer.layers,
    minutesLeft: printer.minutesLeft,
    doneAt: printer.doneAt,
    doneClock: printer.doneClock,
    nozzle: printer.nozzle,
    bed: printer.bed,
    speed: printer.speed,
    errors: shownFaults(printer.errors).filter((fault) => fault.level !== "info").slice(0, wallFaultsMost).map(faultLine),
  };
}

export function isBusy(state: PrintState | undefined): boolean {
  return state === "preparing" || state === "printing" || state === "paused";
}

export function gramsLeftNow(left: number, grams: number | null, percent: number | null): number | null {
  return grams === null || percent === null ? null : Math.max(0, Math.round(left - (grams * percent) / 100));
}

export async function printerFacts(parts: PrinterFactParts): Promise<PrinterFacts> {
  const { printer, shapes } = parts;
  const facts = printer.watch.facts();
  const link = facts.link;
  const seen = link?.printer ?? null;
  const live = link?.live === true;
  const busy = isBusy(seen?.state);
  const running = busy ? printer.prints.current() : null;
  const last = printer.prints.last();
  const past = busy || last === null || last.result === "running" || last.endedAt === null ? null : last;
  const record = running ?? past;
  const card = cardCamera(facts);
  const kept = past === null || card?.last == null ? null : { id: card.last.id, at: card.last.at, clock: card.last.clock };

  const spools = parts.stock?.spools() ?? [];
  const place = seen === null ? null : activePosition(seen);
  const on = place === null ? undefined : spools.find((spool) => spool.on === place);
  const left = on === undefined ? null : running === null ? Math.round(on.gramsLeft) : gramsLeftNow(on.gramsLeft, running.grams, seen?.percent ?? null);
  const fed = seen === null ? undefined : (positionsOf(seen, spools).find((one) => one.active) ?? positionsOf(seen, spools).find((one) => one.type !== null));
  const holds = fed === undefined ? undefined : spools.find((spool) => spool.id === fed.spool);
  const type = holds?.type ?? fed?.type ?? null;

  const frames = record === null ? [] : await printer.lapses.frames(record.id).catch(() => []);
  const watcher = printer.watcher;
  const view = watcher?.view();
  const counts = watcher?.counts() ?? null;

  const sent = printer.files.lastRunning();
  const plate = printer.runningPlate() ?? (past !== null && sent !== null && past.name === sent.sendAs.slice(0, -slicedEnding.length) ? sent : null);
  const key = plate !== null ? printShapeKey(plate.id, plate.plate) : record === null || parts.model === undefined ? null : await parts.model([record.title, record.name]).catch(() => null);
  if (key !== null) shapes?.want(key);
  const shape = key === null || shapes === undefined ? null : await shapes.get(key).catch(() => null);

  return {
    live,
    why: notLive(facts)?.kind ?? null,
    heardAt: seen?.lastReportAt ?? null,
    now: seen === null ? null : nowOf(seen, record?.title ?? null),
    ended: past === null || past.endedAt === null ? null : { id: past.id, result: past.result, name: past.title ?? past.name, at: past.endedAt, clock: past.unseenEnd === true || clockOf(past.endedAt) === "" ? null : clockOf(past.endedAt), minutes: past.minutes, pence: printer.costs.of(past)?.totalPence ?? null, grams: past.grams, layer: past.layer, layers: past.layers, fault: past.errors[0]?.text ?? null },
    grams: record?.grams ?? null,
    spool: on === undefined || left === null ? null : { type: on.type, left },
    loaded: type === null ? null : { type, left: holds === undefined ? null : Math.round(holds.gramsLeft) },
    camera: !busy || card === null ? (kept === null ? null : { live: false, line: null, at: null, last: kept }) : { live: card.state === "live", line: card.line, at: card.at, last: null },
    watch: view === undefined || running === null ? null : { state: view.state, everyMinutes: view.everyMinutes, at: view.last?.at ?? null, verdict: view.last?.verdict ?? null, kind: view.last?.kind ?? null, looks: counts?.looks ?? 0, worried: counts?.worried ?? 0, since: counts === null || (Date.parse(counts.since) - Date.parse(running.startedAt) < watchedFromStartMs && running.joined !== true) ? null : counts.since },
    lapse: past === null || frames.length < lapseFewest ? null : { id: past.id, frames, fps: lapseFps },
    lapseCount: frames.length,
    plate: facts.plate,
    shape: key === null || shapes === undefined ? null : { key, state: shape === null ? (shapes.state(key) === "none" ? "none" : "coming") : "ready", from: shape?.outline.from ?? null, size: shape?.outline.size ?? null, pieces: shape?.pieces ?? null, bed: shape?.bed ?? null },
    bed: bedOf.side,
    upkeep: facts.upkeep?.due ?? [],
    watts: facts.power?.watts ?? null,
  };
}
