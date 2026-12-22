import type { Config } from "../../config.js";
import { createBoards, type Boards, type BoardsNote } from "./boards.js";
import { createSensors, type Sensors, type SensorsNote } from "./sensors.js";

export const boardPostRoute = "POST /sensors/readings";
export type SensorParts = { boards: Boards; sensors: Sensors };

export type SensorsNotes = (facts: Parameters<BoardsNote>[0] | Parameters<SensorsNote>[0], line: string) => void;

export async function loadedSensors(config: Pick<Config, "sensors">, deps: { files?: { boards: string; readings: string | null }; note?: SensorsNotes } = {}): Promise<SensorParts | undefined> {
  if (config.sensors?.on !== true) return undefined;
  const boards = createBoards({ file: deps.files?.boards, note: deps.note });
  const sensors = createSensors({ boards, file: deps.files?.readings, note: deps.note });
  await boards.load();
  await sensors.load();
  return { boards, sensors };
}

export function boardAllowed(parts: SensorParts, bearer: string | undefined, protocol: string): boolean {
  return bearer !== undefined && protocol === "https" && parts.boards.whose(bearer) !== null;
}

export const saveEveryMs = 60_000;

export function lateNotes(): { note: SensorsNotes; to(log: SensorsNotes): void } {
  const waiting: { facts: Parameters<SensorsNotes>[0]; line: string }[] = [];
  let log: SensorsNotes | null = null;
  return {
    note: (facts, line) => (log === null ? void waiting.push({ facts, line }) : log(facts, line)),
    to(next) {
      log = next;
      for (const one of waiting.splice(0)) next(one.facts, one.line);
    },
  };
}

export function keepSaving(parts: SensorParts | undefined, now: () => Date = () => new Date(), every = saveEveryMs): (() => void) | undefined {
  if (parts === undefined) return undefined;
  const timer = setInterval(() => void parts.sensors.tick(now()).catch(() => undefined), every);
  timer.unref();
  return () => clearInterval(timer);
}
