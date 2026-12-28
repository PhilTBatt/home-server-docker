import type { Marks, SnapAsk, Snapped, Untold } from "./breaking.js";
import type { Check } from "./checks.js";
import type { Drawn } from "./engine.js";
import type { Design } from "./model.js";
import type { V3 } from "./pose.js";
import type { Tape } from "./running.js";

export type PartStat = { id: string; min: V3; max: V3; volume: number; area: number; triangles: number };
export type BuildReply = { kind: "built"; parts: Drawn[]; same: string[]; stats: PartStat[]; problems: { id: string; problem: string }[]; ms: number };
export type CheckReply = { kind: "checked"; checks: Check[]; ms: number };
export type RunReply = { kind: "ran"; tape: Tape };
export type DrawReply = { kind: "drawn"; parts: Drawn[]; stats: PartStat[]; problems: { id: string; problem: string }[] };
export type ExportReply = { kind: "exported"; as: "stl" | "3mf"; bytes: Uint8Array; triangles: number; parts: number };
export type MarkReply = { kind: "marked"; marks: Marks };
export type SnapReply = { kind: "snapped"; found: Snapped | Untold; ms: number };
export type Ask = { kind: "mark"; design: Design; ask: SnapAsk } | { kind: "snap"; design: Design; ask: SnapAsk } | { kind: "export"; design: Design; as: "stl" | "3mf" } | { kind: "build"; design: Design } | { kind: "check"; design: Design } | { kind: "run"; design: Design; fine?: number } | { kind: "draw"; design: Design };
export type Drop = { kind: "drop" };
export type Answer = BuildReply | CheckReply | RunReply | DrawReply | ExportReply | MarkReply | SnapReply | { kind: "failed"; words: string };
export type Envelope<T> = { id: number; body: T };

export const workerFile = "dist/forge-worker.js";
export const engineFile = "forge-manifold.js";
export const wasmFile = "forge-manifold.wasm";
export const engineStopped = "The shape engine stopped part way, so that wasn't worked out. It starts afresh with the next change.";
export const engineFailed = "The shape engine didn't start. Check the hub is reachable and open the studio again.";
