import type { BoardRole } from "./boards.js";
import type { BoardView } from "./sensors.js";

export type AirPart = { name: string; temp: number | null; humidity: number | null; quiet: boolean };
export type OpenPart = { name: string; open: boolean | null; since: string | null; quiet: boolean };
export type SensorsPage = { kind: "sensors"; boards: number; room: AirPart | null; filament: AirPart | null; door: OpenPart | null; window: OpenPart | null };

const air = (board: BoardView | undefined): AirPart | null => (board === undefined ? null : { name: board.name, temp: board.quiet ? null : board.temp, humidity: board.quiet ? null : board.humidity, quiet: board.quiet });
const opening = (board: BoardView | undefined): OpenPart | null => (board === undefined ? null : { name: board.name, open: board.quiet ? null : (board.open?.now ?? null), since: board.quiet ? null : (board.open?.since ?? null), quiet: board.quiet });

export function sensorsWallPage(boards: readonly BoardView[]): SensorsPage {
  const first = (role: BoardRole) => boards.find((board) => board.role === role && !board.quiet) ?? boards.find((board) => board.role === role);
  return { kind: "sensors", boards: boards.length, room: air(first("room")), filament: air(first("filament")), door: opening(first("door")), window: opening(first("window")) };
}
