import type { EventKind, Facts } from "../events/feed.js";
import type { Mode } from "../modes/modes.js";

export const glowLevels = ["off", "dim", "on"] as const;
export type GlowLevel = Exclude<(typeof glowLevels)[number], "off">;
export const momentKinds = ["speaking", "page", "timer", "alert", "mode"] as const;
export type MomentKind = (typeof momentKinds)[number];
export type Moment = { kind: MomentKind; colour: string };

export const modeHex: Record<Mode, string> = { normal: "#5FD4F4", gaming: "#FF9F5A", coding: "#F5D547", bedtime: "#8FA8FF", guest: "#5EE3B0", away: "#A9B8CA" };
export const momentColours: Record<MomentKind, string> = { speaking: modeHex.normal, page: modeHex.bedtime, timer: modeHex.coding, alert: modeHex.gaming, mode: modeHex.guest };

type Rule = { kind: MomentKind; when?: Facts };
export const eventMoments: Partial<Record<EventKind, Rule>> = {
  "mode.switched": { kind: "mode" },
  "reminder.due": { kind: "timer" },
  "trains.changed": { kind: "alert" },
  "container.stopped": { kind: "alert" },
  "container.unhealthy": { kind: "alert" },
  "monitor.down": { kind: "alert" },
  "backup.ran": { kind: "alert", when: { ok: false } },
  "watcher.fired": { kind: "alert" },
  "sound.heard": { kind: "alert" },
  "phone.rang": { kind: "alert" },
};

export function momentFor(kind: MomentKind): Moment {
  return { kind, colour: momentColours[kind] };
}

export function momentOf(kind: EventKind, facts: Facts): Moment | null {
  const rule = Object.hasOwn(eventMoments, kind) ? eventMoments[kind] : undefined;
  if (rule === undefined) return null;
  if (rule.when !== undefined && !Object.entries(rule.when).every(([name, value]) => facts[name] === value)) return null;
  return momentFor(rule.kind);
}

export function glowTable(): { colours: Record<MomentKind, string>; modes: Record<Mode, string>; events: Partial<Record<EventKind, Rule>> } {
  return { colours: { ...momentColours }, modes: { ...modeHex }, events: structuredClone(eventMoments) };
}

export const glowStates = ["listening", "thinking", "speaking"] as const;
export type GlowState = (typeof glowStates)[number];
export const stateColour = momentColours.speaking;
export const activityStates: Readonly<Record<string, GlowState>> = { heard: "listening", listening: "listening", thinking: "thinking", looking: "thinking", speaking: "speaking" };

export function glowStateOf(activity: string): GlowState | null {
  return Object.hasOwn(activityStates, activity) ? activityStates[activity] : null;
}

export function stateTable(): { states: GlowState[]; colour: string; activities: Record<string, GlowState> } {
  return { states: [...glowStates], colour: stateColour, activities: { ...activityStates } };
}
