import type { Board, Circuit, Hole, Kind, LedColour, Wire, WireColour } from "../circuits/model.js";
import type { Rails, Spot } from "./flat.js";

export type StepKind = "part" | "wire" | "check" | "look" | "power" | "words" | "piece" | "solder";
export type Need = { kind: Kind | "wire" | "meter" | "piece" | "iron"; name: string; look: string; value?: number; colour?: LedColour | WireColour; bands?: string[]; bands5?: string[]; count?: number };
export type StepMark = { holes: Hole[]; wire: { from: Hole; to: Hole; colour: WireColour } | null; part: string | null };

export type BenchMode = "board" | "piece" | "solder";
export type CameraState = "off" | "finding" | "on" | "lost";
export type SeeTrouble = "dark" | "glare" | "blurred" | "far" | "near" | "hand" | "moved" | "no-board";
export type Pointed = { holes: Hole[]; sure: boolean };

export type StepVerdict =
  | { kind: "ticked" }
  | { kind: "wrong"; what: "end" | "part" | "way-round"; hole: Hole | null; want: Hole | null; colour: WireColour | null }
  | { kind: "nothing" }
  | { kind: "unsure"; why: SeeTrouble | "crossing" | "same-colour" | "covered" | "rail" | "faint" | "joined" | "shifted" };

export type BenchAsk = "point" | "step" | "board" | "part" | "where" | "why" | "see" | "piece" | "joint";
export type RailsNow = { top: Spot | null; bottom: Spot | null };
export type SeenPost = {
  session: string;
  camera: CameraState;
  trouble: SeeTrouble | null;
  board: Board | null;
  rails: RailsNow | null;
  verdict: { key: number; verdict: StepVerdict } | null;
  tapped: { key: number; what: "done" | "back" | "again" | "wait" | "carry-on" | "skip-look" } | null;
  answer: { ask: string; pointed: Pointed | null; cannot: string | null } | null;
};
export type StepNow = { key: number; id: string; step: number; of: number; title: string; say: string; done: string; kind: StepKind; need: Need | null; mark: StepMark | null; board: Board | null };
export type SeenReply = {
  session: string;
  step: StepNow | null;
  waiting: boolean;
  ask: { id: string; ask: BenchAsk } | null;
  looks: { on: boolean; usedToday: number; most: number; thisBuild: number };
  line: { n: number; say: string } | null;
  jarvis: { here: boolean; muted: boolean | null };
  wanted: boolean;
  circuit: string | null;
};
export type BenchState = { open: boolean; mode: BenchMode | null; camera: CameraState; trouble: SeeTrouble | null; step: StepNow | null; waiting: boolean; saw: string | null; wrongSoFar: string[]; looks: SeenReply["looks"] };
export type BenchLine = { n: number; key: number | null; kind: "opened" | "step" | "ticked" | "wrong" | "unsure" | "trouble" | "danger" | "finished" | "closed"; say: string; brief: string; listen: boolean };

export type Sure = "high" | "medium" | "low";
export type Danger = "power-backwards" | "short" | "mains" | "hot";
export type LookPost = { session: string; ask: Exclude<BenchAsk, "point">; key: number | null; by: "itself" | "asked"; request: string | null };
export type LookFinding = { kind: "missing-part" | "extra-part" | "wrong-hole" | "wrong-way-round" | "missing-wire" | "extra-wire" | "wrong-value" | "cant-see" | "dull-joint" | "bridged-joint" | "no-solder" | "piece-missing" | "piece-wrong" | "piece-wrong-way" | "piece-wrong-place" | "piece-not-home"; part?: string; wire?: string; hole?: Hole; row?: string; sure: Sure };
export type LookAnswer = { sure: Sure; board: "seen" | "partly" | "not-seen"; verdict: "right" | "wrong" | "cant-tell"; findings: LookFinding[]; danger: Danger | null; thing: { kind: Kind | "wire" | "unknown"; value: number | null; colour: string | null } | null; piece: string | null };
export type LookFailure = "claude-failed" | "bad-answer" | "too-slow" | "no-jarvis" | "guest" | "locked";

export type LookPart = { id: string; kind: Kind; name: string; legs: readonly string[]; at: Hole[]; value?: number; colour?: LedColour; count?: number };
export type LookCircuit = { board: Board; parts: LookPart[]; wires: Wire[] };
export type LookFlat = { board: Board; scale: number; rails: Rails | null };
export type LookSince = { before: string[]; now: string[] };
export type LookPiece = { title: string; holding: boolean; step: { say: string; done: string; how: string; pieces: string[] } | null; pieces: { id: string; name: string; size: readonly [number, number, number] }[] };
export type LookTaken = { look: string; photo: string; width: number; height: number; mode: BenchMode; ask: LookPost["ask"]; request: string | null; step: StepNow | null; circuit: LookCircuit | null; flat: LookFlat | null; since: LookSince | null; piece: LookPiece | null };
export type AskReply = { say: string; did: "pointed" | "looked" | "worked-out" | "nothing"; kind: BenchLine["kind"]; late?: true };
export type WaitReply = { waiting: boolean; say: string };
export type WantedReply = { asked: boolean; there: boolean };
export type Ended = "stopped" | "idle" | "quiet" | "taken" | "guest" | "locked" | "none";
export type SeenGone = { error: string; ended: Ended };
export type CircuitNow = { mark: string | null; circuit: Circuit | null };
export type BenchNow = BenchState & { wanted?: boolean; circuit?: LookCircuit | null };
export type BenchGlance = { mode: BenchMode; camera: CameraState; trouble: SeeTrouble | null; board: Board | null; rails: RailsNow | null; frameAt: number | null; verdict: { key: number; verdict: StepVerdict; say: string; at: number } | null; stop: string | null };
