import { cutWhole, unseenCharacters } from "../../unseen.js";
import type { BenchGlance, Need, StepKind, StepMark } from "../benchcam/types.js";
import { benchOnWall, noBench, type BenchOnWall } from "../guides/bench-wall.js";
import type { GuidePieces, PieceGoes } from "../guides/guides.js";
import type { Walk, WalkView } from "../guides/walk.js";

export type WallGoes = { places: GuidePieces["places"]; steps: PieceGoes[] };
export type WallBuild = { kind: StepKind; need: Need | null; mark: StepMark | null; goes?: WallGoes } & BenchOnWall;
export type BuildOnWall = { read(guest: boolean, shows?: boolean): WallBuild | null; look(): void; moves(): number };

export const wallNeedMost = 60;
export const wallLookMost = 160;
export const wallSawMost = 160;

function plain(text: string, most: number): string {
  return cutWhole(text.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim(), most).trim();
}

function plainNeed(need: Need | null): Need | null {
  if (need === null) return null;
  const name = plain(need.name, wallNeedMost);
  return name === "" ? null : { ...need, name, look: plain(need.look, wallLookMost) };
}

const toldOf = ({ live, note, saw }: BenchOnWall): string => JSON.stringify([live?.board ?? null, note, saw]);

export function createBuildOnWall(parts: { walk: Pick<Walk, "open" | "place">; glance: (wanted: boolean) => BenchGlance | null; changed: () => void; now?: () => number }): BuildOnWall {
  const now = parts.now ?? (() => Date.now());
  let told = toldOf(noBench);
  let moves = 0;
  const bench = benchOnWall(() => parts.glance(false));
  const goesNow = (): { goes?: WallGoes } => {
    const guide = parts.walk.place()?.guide ?? null;
    const steps = guide?.steps.flatMap((step) => step.goes ?? []) ?? [];
    return guide?.model === undefined || steps.length !== guide.steps.length ? {} : { goes: { places: guide.model.places, steps } };
  };
  const walking = (): WalkView | null => (parts.walk.place()?.source.what === "walk" ? parts.walk.open() : null);

  return {
    read(guest, shows = true) {
      const open = walking();
      if (open === null) return null;
      const seen = guest ? noBench : bench(now(), open.key, open.board);
      if (shows && seen.live !== null) parts.glance(true);
      return { kind: open.kind, need: plainNeed(open.need), mark: open.mark, live: seen.live, note: seen.note, saw: seen.saw === null ? null : { ...seen.saw, say: plain(seen.saw.say, wallSawMost) }, ...goesNow() };
    },
    look() {
      const open = walking();
      const next = toldOf(open === null ? noBench : bench(now(), open.key, open.board));
      if (next === told) return;
      told = next;
      moves += 1;
      parts.changed();
    },
    moves: () => moves,
  };
}
