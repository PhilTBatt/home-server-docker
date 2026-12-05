import type { HeldState, WallChat } from "./wall.js";

export const glowStates = ["listening", "thinking", "speaking", "idle"] as const;
export type GlowState = (typeof glowStates)[number];
export type GlowStateDeps = { wall?: Pick<WallChat, "hold" | "letGo"> };
export const glowBriefMs = 8_000;

export function glowState(deps: GlowStateDeps, state: GlowState, options: { held?: true } = {}): () => void {
  const wall = deps.wall;
  if (wall === undefined) return () => {};
  if (state === "idle") {
    wall.letGo?.();
    return () => {};
  }
  const held: HeldState = state;
  return wall.hold?.(held, options.held === true ? null : glowBriefMs) ?? (() => {});
}
