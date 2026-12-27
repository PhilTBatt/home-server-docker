import type { Circuit } from "../circuits/model.js";
import type { Found } from "./board-find.js";
import type { FlatBoard, Spot } from "./flat.js";
import type { By } from "./session.js";
import type { LookPost, Pointed, SeeTrouble, StepNow, StepVerdict } from "./types.js";

export type WatchStep = Pick<StepNow, "id" | "kind" | "mark" | "need">;
export type Placing = { found: Found; width: number; height: number };
export type ToBenchWorker =
  | { kind: "begin"; session: string; board: FlatBoard; last: Placing | null }
  | { kind: "session"; session: string }
  | { kind: "picture"; picture: ImageBitmap; now: number }
  | { kind: "fit"; board: FlatBoard; taps: Spot[] }
  | { kind: "unfit"; board: FlatBoard }
  | { kind: "step"; step: WatchStep | null; circuit: Circuit | null; whole: boolean; carried: boolean }
  | { kind: "circuit"; circuit: Circuit | null }
  | { kind: "tv"; everyMs: number }
  | { kind: "point"; ask: string | null }
  | { kind: "look"; post: LookPost }
  | { kind: "stop" };
export type TrackerTrouble = "blocked" | "missing" | "failed";
export type FromBenchWorker =
  | { kind: "seen"; now: number; found: Found | null; by: By; trouble: SeeTrouble | null; moving: boolean; ms: number }
  | { kind: "unfit"; trouble: SeeTrouble | null }
  | { kind: "verdict"; id: string; verdict: StepVerdict }
  | { kind: "getting" }
  | { kind: "tip"; ask: string | null; pointed: Pointed | null; cannot: "tracker" | "no-finger" | "no-board" | null; why: TrackerTrouble | null }
  | { kind: "looked"; status: number; words: string; cannot: "no-board" | null }
  | { kind: "broke" };
