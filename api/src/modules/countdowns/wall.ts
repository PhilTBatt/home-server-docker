import type { Mode } from "../modes/modes.js";
import type { Countdowns } from "./countdowns.js";

export type WallCountdown = { name: string; date: string; days: number };
export const wallCountdownsMost = 3;

export function wallCountdowns(view: { countdowns: { name: string; date: string; days: number }[] }, mode: Mode | null): WallCountdown[] {
  if (mode === "guest") return [];
  return view.countdowns.slice(0, wallCountdownsMost).map(({ name, date, days }) => ({ name, date, days }));
}

export function withCountdowns<Picture extends { mode: Mode | null }>(make: () => Promise<Picture>, countdowns: Countdowns | undefined, clock: () => Date = () => new Date()): () => Promise<Picture & { countdowns?: WallCountdown[] }> {
  if (countdowns === undefined) return make;
  return async () => {
    const picture = await make();
    const view = await countdowns.view(clock()).catch(() => null);
    return { ...picture, countdowns: view === null ? [] : wallCountdowns(view, picture.mode) };
  };
}
