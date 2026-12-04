import type { BoardRead, StationBoards } from "./board.js";

export type DeparturesRow = { due: string; destination: string; via: string | null; platform: string | null; expected: string; cancelled: boolean };

export type DeparturesPage = {
  kind: "departures";
  state: "ok" | "none" | "failed" | "busy";
  station: string | null;
  name: string | null;
  at: string;
  rows: DeparturesRow[];
  buses: number;
  messages: number;
};

export const departuresRows = 7;

export function departuresPage(station: string | null, read: BoardRead | null, now: Date): DeparturesPage {
  const empty = { kind: "departures" as const, station, name: null, at: now.toISOString(), rows: [], buses: 0, messages: 0 };
  if (station === null || read === null) return { ...empty, state: "none" };
  if (!("board" in read)) return { ...empty, state: read.why === "busy" ? "busy" : "failed" };
  const board = read.board;
  return {
    kind: "departures",
    state: "ok",
    station: board.station,
    name: board.name,
    at: board.at,
    rows: board.departures.slice(0, departuresRows).map((one) => ({ due: one.due, destination: one.destination ?? "See the station's board", via: one.via, platform: one.platform, expected: one.expected, cancelled: one.cancelled })),
    buses: board.buses,
    messages: board.messages.length,
  };
}

export async function departuresWallPage(boards: StationBoards, guest: boolean, now: Date): Promise<DeparturesPage> {
  const station = boards.shown(guest);
  return departuresPage(station, station === null ? null : await boards.read(station), now);
}
