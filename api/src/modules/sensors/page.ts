import { isDamp } from "../filament/climate.js";
import { defaultDryHumidity } from "../filament/settings.js";
import type { BoardRole } from "./boards.js";
import type { BoardView } from "./sensors.js";

export type AirPart = { name: string; temp: number | null; humidity: number | null; quiet: boolean };
export type OpenPart = { name: string; open: boolean | null; since: string | null; quiet: boolean };
export type BoxPart = AirPart & { damp?: number };
export type SensorsPage = { kind: "sensors"; boards: number; room: AirPart | null; filament: BoxPart | null; door: OpenPart | null; window: OpenPart | null; silent?: number; guest?: true };

const air = (board: BoardView | undefined): AirPart | null => (board === undefined ? null : { name: board.name, temp: board.quiet ? null : board.temp, humidity: board.quiet ? null : board.humidity, quiet: board.quiet });
const opening = (board: BoardView | undefined): OpenPart | null => (board === undefined ? null : { name: board.name, open: board.quiet ? null : (board.open?.now ?? null), since: board.quiet ? null : (board.open?.since ?? null), quiet: board.quiet });

const box = (part: AirPart | null, above: number): BoxPart | null => (part === null || !isDamp(part.humidity, above) ? part : { ...part, damp: above });

export function guestSensorsPage(): SensorsPage {
  return { kind: "sensors", boards: 0, room: null, filament: null, door: null, window: null, guest: true };
}

export function sensorsWallPage(boards: readonly BoardView[], above = defaultDryHumidity): SensorsPage {
  const first = (role: BoardRole) => boards.find((board) => board.role === role && !board.quiet) ?? boards.find((board) => board.role === role);
  const parts = { room: air(first("room")), filament: box(air(first("filament")), above), door: opening(first("door")), window: opening(first("window")) };
  const silent = boards.filter((board) => board.quiet).length;
  const seen = Object.values(parts).filter((part) => part?.quiet === true).length;
  return { kind: "sensors", boards: boards.length, ...parts, ...(silent > seen ? { silent } : {}) };
}
