import type { Mode } from "./modes.js";
import type { Volumes } from "./volumes.js";

export type Undo = { kind: "volumes"; before: Volumes; after?: Volumes } | { kind: "said"; word: string; before: string | null } | { kind: "mode"; before: Mode } | HubUndo | { kind: "claude"; tool: string; input: string } | { kind: "none"; why: string };
export type HubUndo = { kind: "hub"; steps: HubStep[]; say: string; lastsMs?: number };
export type HubStep = { method: "POST" | "DELETE"; path: string; body?: unknown };
export type Did = { what: string; undo: Undo };

export const pageUndoMs = 2 * 60_000;
export const musicUndoMs = 15 * 60_000;
export const mostSteps = 60;
