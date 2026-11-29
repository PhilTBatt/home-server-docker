import type { Mode, ModeView } from "../modes/modes.js";
import type { Session } from "../sessions/sessions.js";

export const mostHeld = 9999;

export type ModeLooks = { held: number; sessions: { working: number; waiting: number } | null };
export type ModesPage = { kind: "modes"; mode: Mode; since: string; until: string | null; held: number };

function count(value: number): number {
  return Number.isFinite(value) ? Math.min(mostHeld, Math.max(0, Math.round(value))) : 0;
}

function instant(text: string | null): string | null {
  if (text === null) return null;
  const at = Date.parse(text);
  return Number.isFinite(at) ? new Date(at).toISOString() : null;
}

export function modeLooksOf(view: ModeView, sessions?: () => Session[]): ModeLooks {
  const listed = view.mode === "coding" && sessions !== undefined ? sessions() : null;
  return {
    held: count(view.held),
    sessions: listed === null ? null : { working: listed.filter((one) => one.state === "working").length, waiting: listed.filter((one) => one.state === "waiting").length },
  };
}

export function modesPage(view: ModeView): ModesPage {
  return { kind: "modes", mode: view.mode, since: instant(view.since) ?? new Date(0).toISOString(), until: instant(view.until), held: count(view.held) };
}
