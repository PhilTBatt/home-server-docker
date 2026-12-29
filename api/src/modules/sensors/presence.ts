import type { EventSink } from "../events/feed.js";
import type { Mode } from "../modes/modes.js";
import { quietAfterMs, type Reading, type Sensors } from "./sensors.js";

export const mostMoves = 1_000_000_000;
export const stillMovingMs = 4 * 60_000;
export const asleepModes: readonly Mode[] = ["bedtime", "away"];
export type Presence = { moved: number; empty: boolean };
export type WallPresence = { onReading(reading: Reading): void; tick(now: Date): void; view(now: Date): Presence | null; stop(): void };
export type PresenceDeps = { sensors: Pick<Sensors, "first" | "heard" | "latest" | "onReading">; minutes: number; locked: () => boolean; mode: () => Mode | null; events?: EventSink; log?: (facts: { event: "stirred" | "emptied" }) => void };

export function createWallPresence(deps: PresenceDeps): WallPresence {
  let moved = 0;
  let board: string | null = null;
  let lastMoveAt: number | null = null;
  let countedAt = 0;
  let empty = false;
  const acts = () => {
    const mode = deps.mode();
    return !deps.locked() && (mode === null || !asleepModes.includes(mode));
  };
  const mine = (id: string) => {
    const first = deps.sensors.first("room", (last) => last.motion !== null);
    if (first !== null) board = first.board;
    return board === id;
  };

  function onReading(reading: Reading) {
    if (reading.role !== "room" || reading.readings.motion === undefined || !mine(reading.board)) return;
    const at = reading.at.getTime();
    if (reading.before === null || at - Date.parse(reading.before.at) > quietAfterMs) {
      lastMoveAt = null;
      empty = false;
    }
    if (!reading.readings.motion) {
      lastMoveAt ??= at;
      return;
    }
    lastMoveAt = at;
    if (reading.changed.motion || empty || at - countedAt >= stillMovingMs) {
      moved = (moved + 1) % mostMoves;
      countedAt = at;
    }
    if (!empty) return;
    empty = false;
    if (!acts()) return;
    deps.events?.post("room.stirred", {}, reading.at);
    deps.log?.({ event: "stirred" });
  }

  const stop = deps.sensors.onReading(onReading);

  return {
    onReading,
    tick(now) {
      if (board === null) return;
      if (!deps.sensors.heard(board, now)) {
        empty = false;
        lastMoveAt = null;
        return;
      }
      if (empty || lastMoveAt === null || deps.sensors.latest(board)?.motion?.now !== false || now.getTime() - lastMoveAt < deps.minutes * 60_000) return;
      empty = true;
      if (!acts()) return;
      deps.events?.post("room.emptied", {}, now);
      deps.log?.({ event: "emptied" });
    },
    view(now) {
      if (!acts() || board === null || !deps.sensors.heard(board, now)) return null;
      return { moved, empty };
    },
    stop,
  };
}
