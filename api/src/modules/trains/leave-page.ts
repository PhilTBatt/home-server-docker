import { clockMinutes, clockText } from "./alerts.js";
import type { LeaveNudge, LeaveTimer } from "./leave.js";
import type { LeaveSettings } from "./leave-settings.js";

export type WallLeave = { kind: "leave" | "last"; usual: string; train: string; expected: string; late: number; platform: string | null; leaveAt: string; plannedLeaveAt: string; lastCall: string | null; due: string; walk: number; spare: number; usualCancelled: boolean; board: "live" | "timetable"; bus?: true; delayed?: true; notListed?: true; slowBus?: string };

export function minutesLate(due: string, expected: string): number {
  const was = clockMinutes(due);
  const now = clockMinutes(expected);
  if (was === null || now === null) return 0;
  const gap = (now - was + 1440) % 1440;
  return gap > 720 ? 0 : gap;
}

export function wallLeave(nudge: LeaveNudge, settings: Pick<LeaveSettings, "train" | "walk" | "spare">, now: Date): WallLeave | null {
  const timer: LeaveTimer | null = nudge.timer(now, false);
  if (timer === null) return null;
  const view = nudge.view(now);
  if ((view.state !== "waiting" && view.state !== "sent") || view.train === null || view.expected === null || view.leaveAt === null) return null;
  const usual = clockMinutes(view.usual);
  if (usual === null) return null;
  return {
    kind: timer.text.startsWith("Last call") ? "last" : "leave",
    usual: view.usual,
    train: view.train,
    expected: view.expected,
    late: minutesLate(view.train, view.expected),
    platform: view.platform,
    leaveAt: view.leaveAt,
    plannedLeaveAt: clockText((usual - settings.walk - settings.spare + 1440) % 1440),
    lastCall: view.lastCall,
    due: timer.due,
    walk: settings.walk,
    spare: settings.spare,
    usualCancelled: view.usualCancelled,
    board: view.board,
    ...(view.bus === true ? { bus: true as const } : {}),
    ...(view.delayed === true ? { delayed: true as const } : {}),
    ...(view.notListed === true ? { notListed: true as const } : {}),
    ...(view.slowBus === undefined ? {} : { slowBus: view.slowBus }),
  };
}

export async function withLeavePage<Picture extends object>(picture: Promise<Picture>, nudge: LeaveNudge | undefined, settings: Pick<LeaveSettings, "train" | "walk" | "spare"> | undefined, now: () => Date = () => new Date()): Promise<Picture | (Picture & { leave: WallLeave })> {
  if (nudge === undefined || settings === undefined) return picture;
  const made = await picture;
  const leave = wallLeave(nudge, settings, now());
  return leave === null ? made : { ...made, leave };
}
