import { londonDayOf, minutesOfClock } from "../rtt/clock.js";
import type { OnBoard } from "../trains/change-watch.js";
import type { LeaveNudge } from "../trains/leave.js";
import { afterWindowMinutes, type AlertSettings } from "../trains/alerts.js";
import type { TrainSettings } from "../trains/board.js";
import type { HomeTrains } from "../trains/watch-settings.js";

export const shareTapKeptMs = 3 * 60 * 60_000;

export type ShareTap = { at: number; leaves: string | null };
export type ShareTaps = { note(at: Date, leaves: string | null): void; forget(): void; last(now: number): ShareTap | null };
export type BoardWay = { from: number; until: number; station: string };

export function createShareTaps(): ShareTaps {
  let kept: ShareTap | null = null;
  return {
    note(at, leaves) {
      kept = { at: at.getTime(), leaves: leaves !== null && minutesOfClock(leaves) !== null ? leaves : null };
    },
    forget() {
      kept = null;
    },
    last(now) {
      if (kept === null) return null;
      if (now - kept.at > shareTapKeptMs || now < kept.at - 60_000 || londonDayOf(now) !== londonDayOf(kept.at)) return null;
      return kept;
    },
  };
}

export function withShareTap(onBoard: OnBoard | undefined, taps: ShareTaps | undefined, nudge?: LeaveNudge): OnBoard | undefined {
  if (onBoard === undefined || taps === undefined) return onBoard;
  return {
    ...onBoard,
    tap(at, leaves) {
      const view = nudge?.view(at);
      const named = leaves ?? (view !== undefined && (view.state === "waiting" || view.state === "sent") ? view.train : null);
      taps.note(at, named ?? null);
      onBoard.tap(at, leaves);
    },
    untap(at) {
      taps.forget();
      onBoard.untap?.(at);
    },
  };
}

export function boardWaysFor(parts: { trains: TrainSettings; alerts: AlertSettings; home: HomeTrains | null }): BoardWay[] {
  const ways: BoardWay[] = [];
  if (parts.trains.from !== "") ways.push({ from: parts.alerts.reminder, until: parts.alerts.end + afterWindowMinutes, station: parts.trains.from });
  if (parts.home !== null && parts.home.trains.from !== "") ways.push({ from: parts.home.alerts.reminder, until: parts.home.alerts.end + afterWindowMinutes, station: parts.home.trains.from });
  return ways;
}

export function stationAt(ways: readonly BoardWay[], minutes: number): string | null {
  return ways.find((one) => minutes >= one.from && minutes <= one.until)?.station ?? null;
}
