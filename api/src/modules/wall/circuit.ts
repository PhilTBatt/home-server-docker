import type { Frame } from "../circuits/live.js";
import type { Circuit } from "../circuits/model.js";
import { pageShownMs } from "./pages.js";

export type CircuitPage = { kind: "circuit"; guest: boolean; name: string | null; circuit: Circuit | null; frame: Frame | null; running: boolean; heard: number | null };
export type PageHolder = { keepPage?: (id: string, at: number, untilAt: number) => boolean; view?: (at: number) => { page: { id: string; ageMs: number; shownMs?: number } | null } };

export const heldAfterQuietMs = pageShownMs;

const heldOpenings = new WeakMap<PageHolder, number>();

export function circuitPage(open: { id: string; name: string; circuit: Circuit } | null, frame: Frame | null, guest: boolean, heard: number | null = null): CircuitPage {
  if (guest || open === null) return { kind: "circuit", guest, name: null, circuit: null, frame: null, running: false, heard: null };
  const shown = frame !== null && frame.id === open.id ? frame : null;
  return { kind: "circuit", guest: false, name: open.name, circuit: { ...open.circuit, code: "" }, frame: shown, running: shown !== null && shown.running, heard: shown === null || heard === null ? null : Math.max(0, Math.round(heard)) };
}

export function circuitHeldUntil(page: CircuitPage, at: number): number | null {
  return page.frame === null || page.heard === null ? null : at - page.heard + heldAfterQuietMs;
}

export function keepCircuitUp(desk: PageHolder, page: CircuitPage, at: number): CircuitPage {
  const until = circuitHeldUntil(page, at);
  if (until === null || desk.keepPage === undefined) return page;
  const shown = desk.view?.(at).page;
  const openedAt = shown === undefined || shown === null ? null : at - shown.ageMs;
  if (shown !== undefined && (shown === null || shown.id !== "bench" || (shown.shownMs !== undefined && shown.shownMs < pageShownMs && heldOpenings.get(desk) !== openedAt))) return page;
  if (desk.keepPage("circuit", at, until) && openedAt !== null) heldOpenings.set(desk, openedAt);
  return page;
}
