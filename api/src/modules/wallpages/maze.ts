import { bodyOf, pageOf } from "../look/parts.js";
import type { LookReader } from "../look/types.js";

export type MazePageParts = { best?: () => number | null };
export const mazePageId = "maze";
export const mazePageTitle = "Marble maze";

export function timeWords(ms: number): string {
  const tenths = Math.floor(ms / 100);
  const seconds = Math.floor(tenths / 10);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}.${tenths % 10}`;
}

export function mazeLook(parts: MazePageParts): LookReader | undefined {
  const { best } = parts;
  if (best === undefined) return undefined;
  return async ({ guest, now }) => {
    const ms = best();
    const sub = guest ? "The Nunchuk’s off while guests are here. On a laptop, space starts it and the arrow keys roll." : "Tilt the Nunchuk, or push its stick, and roll the marble home.";
    const rows: [string, string][] = guest ? [] : [["Tap Z", "Start, or start again"], ["Z on the other", "Race two marbles"], ["Tap C", "Leave"]];
    const body = bodyOf({ kick: ms === null ? "No best time yet" : `Best time ${timeWords(ms)}`, big: mazePageTitle, sub, rows, tone: "pink", draw: { kind: mazePageId } });
    return pageOf({ id: mazePageId, title: mazePageTitle, under: "Roll it home", now, guest, tabs: [{ id: mazePageId, name: "Play", body }] });
  };
}
