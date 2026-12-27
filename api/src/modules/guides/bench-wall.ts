import type { FlatBoard } from "../benchcam/flat.js";
import type { BenchGlance, RailsNow } from "../benchcam/types.js";
import type { Hole } from "../circuits/model.js";

export type BenchLive = { rails: RailsNow; board: FlatBoard; at: number };
export type BenchNote = "lost" | "finding" | "stopped";
export type BenchSaw = { kind: "ticked" | "wrong" | "stop"; say: string; hole: Hole | null; want: Hole | null };
export type BenchOnWall = { live: BenchLive | null; note: BenchNote | null; saw: BenchSaw | null };

export const noteMs = 60_000;
export const tickedMs = 4_000;
export const wrongMs = 8_000;
export const noBench: BenchOnWall = { live: null, note: null, saw: null };

function sawOf(verdict: BenchGlance["verdict"], key: number, at: number): BenchSaw | null {
  if (verdict === null) return null;
  const age = at - verdict.at;
  if (verdict.verdict.kind === "ticked") return age <= tickedMs ? { kind: "ticked", say: verdict.say, hole: null, want: null } : null;
  if (verdict.verdict.kind !== "wrong" || verdict.key !== key || age > wrongMs) return null;
  return { kind: "wrong", say: verdict.say, hole: verdict.verdict.hole, want: verdict.verdict.want };
}

export function benchOnWall(glance: () => BenchGlance | null): (at: number, key: number, board: FlatBoard | null) => BenchOnWall {
  let onAt: number | null = null;
  return (at, key, board) => {
    const seen = glance();
    const watching = seen !== null && seen.mode === "board" ? seen : null;
    const on = watching !== null && watching.camera === "on";
    if (on) onAt = at;
    const lately = onAt !== null && at - onAt <= noteMs;
    const live = on && watching.board !== null && (board === null || board === watching.board) ? { rails: watching.rails ?? { top: null, bottom: null }, board: watching.board, at: watching.frameAt ?? at } : null;
    const note = on || !lately || (seen !== null && watching === null) ? null : watching === null || watching.camera === "off" ? "stopped" : watching.camera === "lost" ? "lost" : "finding";
    const stop = seen?.stop ?? null;
    return { live, note, saw: stop !== null ? { kind: "stop", say: stop, hole: null, want: null } : watching === null ? null : sawOf(watching.verdict, key, at) };
  };
}
