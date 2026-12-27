import { isHole, kinds, ledColours, wireColours, type Board, type Circuit, type Hole } from "../circuits/model.js";
import { isRow } from "../circuits/photo.js";
import { unseenCharacters } from "../../unseen.js";
import type { Spot } from "./flat.js";
import type { BenchAsk, BenchMode, CameraState, Danger, LookAnswer, LookFailure, LookFinding, LookPost, Pointed, RailsNow, SeenPost, SeeTrouble, StepVerdict, Sure } from "./types.js";

export const modes: readonly BenchMode[] = ["board", "piece"];
export const cameras: readonly CameraState[] = ["off", "finding", "on", "lost"];
export const troubleKinds: readonly SeeTrouble[] = ["dark", "glare", "blurred", "far", "near", "hand", "moved", "no-board"];
export const unsureKinds = [...troubleKinds, "crossing", "same-colour", "covered", "rail", "faint", "joined", "shifted"] as const;
export const asks: readonly BenchAsk[] = ["point", "step", "board", "part", "where", "why", "see", "piece"];
export const taps = ["done", "back", "again", "wait", "carry-on", "skip-look"] as const;
export const sures: readonly Sure[] = ["high", "medium", "low"];
export const dangers: readonly Danger[] = ["power-backwards", "short", "mains", "hot"];
export const jarvisFailures = ["claude-failed", "bad-answer", "too-slow", "guest", "locked"] as const satisfies readonly LookFailure[];
export const mutedWords = { yes: true, no: false, unknown: null } as const;
export const sessionPattern = /^[0-9a-f]{32}$/;
export const lookPattern = /^[0-9a-f]{16}$/;
export const mostRequest = 300;
export const mostCannot = 40;
export const mostFindings = 20;
export const mostRailShift = 3;
export const mostLookHeader = 4_000;

type Field = "part" | "wire" | "hole" | "row";
const findingFields: Readonly<Record<LookFinding["kind"], { one: readonly Field[]; may: readonly Field[] }>> = {
  "missing-part": { one: ["part"], may: [] },
  "extra-part": { one: ["hole"], may: [] },
  "wrong-hole": { one: ["part", "wire"], may: ["hole"] },
  "wrong-way-round": { one: ["part"], may: [] },
  "missing-wire": { one: ["wire"], may: [] },
  "extra-wire": { one: ["hole"], may: [] },
  "wrong-value": { one: ["part"], may: [] },
  "cant-see": { one: ["row"], may: [] },
  "dull-joint": { one: ["part", "wire", "hole"], may: [] },
  "bridged-joint": { one: ["part", "wire", "hole"], may: [] },
  "no-solder": { one: ["part", "wire", "hole"], may: [] },
  "piece-missing": { one: ["part"], may: [] },
  "piece-wrong": { one: ["part"], may: [] },
  "piece-wrong-way": { one: ["part"], may: [] },
  "piece-wrong-place": { one: ["part"], may: [] },
  "piece-not-home": { one: ["part"], may: [] },
};

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function exactly(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isObject(value) && Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

function isKey(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

export function plainWords(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const plain = value.replace(unseenCharacters, " ").replace(/\s+/g, " ").trim().slice(0, most).trim();
  return plain === "" ? null : plain;
}

function readSpot(value: unknown): Spot | null {
  if (!exactly(value, ["x", "y"]) || typeof value.x !== "number" || typeof value.y !== "number") return null;
  return Math.abs(value.x) <= mostRailShift && Math.abs(value.y) <= mostRailShift ? { x: value.x, y: value.y } : null;
}

export function readRails(value: unknown): RailsNow | null {
  if (!exactly(value, ["top", "bottom"])) return null;
  const top = value.top === null ? null : readSpot(value.top);
  const bottom = value.bottom === null ? null : readSpot(value.bottom);
  return (value.top !== null && top === null) || (value.bottom !== null && bottom === null) ? null : { top, bottom };
}

function readHole(board: Board, value: unknown): Hole | null {
  return typeof value === "string" && isHole(board, value) ? value : null;
}

export function readPointed(value: unknown, board: Board): Pointed | null {
  if (!exactly(value, ["holes", "sure"]) || typeof value.sure !== "boolean" || !Array.isArray(value.holes) || value.holes.length > 2) return null;
  const holes = (value.holes as unknown[]).map((hole) => readHole(board, hole));
  return holes.some((hole) => hole === null) ? null : { holes: holes as Hole[], sure: value.sure };
}

export function readVerdict(value: unknown, board: Board): StepVerdict | null {
  if (!isObject(value)) return null;
  if (value.kind === "ticked" || value.kind === "nothing") return exactly(value, ["kind"]) ? { kind: value.kind } : null;
  if (value.kind === "unsure") return exactly(value, ["kind", "why"]) && oneOf(unsureKinds, value.why) ? { kind: "unsure", why: value.why } : null;
  if (value.kind !== "wrong" || !exactly(value, ["kind", "what", "hole", "want", "colour"])) return null;
  if (!oneOf(["end", "part", "way-round"] as const, value.what)) return null;
  const hole = value.hole === null ? null : readHole(board, value.hole);
  const want = value.want === null ? null : readHole(board, value.want);
  if ((value.hole !== null && hole === null) || (value.want !== null && want === null)) return null;
  if (value.colour !== null && !oneOf(wireColours, value.colour)) return null;
  return { kind: "wrong", what: value.what, hole, want, colour: value.colour };
}

export function readSeen(value: unknown): SeenPost | null {
  if (!exactly(value, ["session", "camera", "trouble", "board", "rails", "verdict", "tapped", "answer"])) return null;
  if (typeof value.session !== "string" || !sessionPattern.test(value.session) || !oneOf(cameras, value.camera)) return null;
  if (value.trouble !== null && !oneOf(troubleKinds, value.trouble)) return null;
  if (value.board !== null && value.board !== "half" && value.board !== "full") return null;
  const board: Board = value.board ?? "full";
  const rails = value.rails === null ? null : readRails(value.rails);
  if (value.rails !== null && rails === null) return null;
  let verdict: SeenPost["verdict"] = null;
  if (value.verdict !== null) {
    if (!exactly(value.verdict, ["key", "verdict"]) || !isKey(value.verdict.key)) return null;
    const read = readVerdict(value.verdict.verdict, board);
    if (read === null) return null;
    verdict = { key: value.verdict.key, verdict: read };
  }
  let tapped: SeenPost["tapped"] = null;
  if (value.tapped !== null) {
    if (!exactly(value.tapped, ["key", "what"]) || !isKey(value.tapped.key) || !oneOf(taps, value.tapped.what)) return null;
    tapped = { key: value.tapped.key, what: value.tapped.what };
  }
  let answer: SeenPost["answer"] = null;
  if (value.answer !== null) {
    if (!exactly(value.answer, ["ask", "pointed", "cannot"]) || typeof value.answer.ask !== "string" || !lookPattern.test(value.answer.ask)) return null;
    const pointed = value.answer.pointed === null ? null : readPointed(value.answer.pointed, board);
    if (value.answer.pointed !== null && pointed === null) return null;
    if (value.answer.cannot !== null && (typeof value.answer.cannot !== "string" || value.answer.cannot.length > mostCannot)) return null;
    answer = { ask: value.answer.ask, pointed, cannot: value.answer.cannot };
  }
  return { session: value.session, camera: value.camera, trouble: value.trouble, board: value.board, rails, verdict, tapped, answer };
}

export function readStart(value: unknown): { mode: BenchMode; take: boolean } | null {
  if (!isObject(value) || Object.keys(value).some((key) => key !== "mode" && key !== "take") || !oneOf(modes, value.mode)) return null;
  return value.take === undefined || typeof value.take === "boolean" ? { mode: value.mode, take: value.take === true } : null;
}

export function readAsk(value: unknown): { ask: BenchAsk; said: string | null } | null {
  if (!isObject(value) || Object.keys(value).some((key) => key !== "ask" && key !== "said") || !oneOf(asks, value.ask)) return null;
  if (value.said !== undefined && typeof value.said !== "string") return null;
  return { ask: value.ask, said: plainWords(value.said, mostRequest) };
}

export function readWait(value: unknown): boolean | null {
  return exactly(value, ["on"]) && typeof value.on === "boolean" ? value.on : null;
}

export function readFailed(value: unknown): (typeof jarvisFailures)[number] | null {
  return oneOf(jarvisFailures, value) ? value : null;
}

export function readLookHeader(header: unknown): LookPost | null {
  if (typeof header !== "string" || header.length > mostLookHeader || !/^[A-Za-z0-9_-]+$/.test(header)) return null;
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!exactly(value, ["session", "ask", "key", "by", "request"])) return null;
  if (typeof value.session !== "string" || !sessionPattern.test(value.session) || !oneOf(asks, value.ask) || value.ask === "point") return null;
  if ((value.key !== null && !isKey(value.key)) || !oneOf(["itself", "asked"] as const, value.by)) return null;
  if (value.request !== null && typeof value.request !== "string") return null;
  return { session: value.session, ask: value.ask, key: value.key, by: value.by, request: plainWords(value.request, mostRequest) };
}

export type LookedWith = { circuit: Pick<Circuit, "board" | "parts" | "wires"> | null; pieces: readonly string[] };

function readFinding(value: unknown, seen: LookedWith): LookFinding | null {
  if (!isObject(value) || typeof value.kind !== "string" || !Object.hasOwn(findingFields, value.kind) || !oneOf(sures, value.sure)) return null;
  const kind = value.kind as LookFinding["kind"];
  const rule = findingFields[kind];
  const allowed: readonly string[] = ["kind", "sure", ...rule.one, ...rule.may];
  if (Object.keys(value).some((key) => !allowed.includes(key)) || rule.one.filter((key) => value[key] !== undefined).length !== 1) return null;
  const finding: LookFinding = { kind, sure: value.sure };
  const board: Board = seen.circuit?.board ?? "full";
  if (value.part !== undefined) {
    if (typeof value.part !== "string") return null;
    if (kind.startsWith("piece-") ? !seen.pieces.includes(value.part) : seen.circuit?.parts.some((part) => part.id === value.part) !== true) return null;
    finding.part = value.part;
  }
  if (value.wire !== undefined) {
    if (typeof value.wire !== "string" || seen.circuit?.wires.some((wire) => wire.id === value.wire) !== true) return null;
    finding.wire = value.wire;
  }
  if (value.hole !== undefined) {
    const hole = readHole(board, value.hole);
    if (hole === null) return null;
    finding.hole = hole;
  }
  if (value.row !== undefined) {
    if (!isRow(board, value.row)) return null;
    finding.row = value.row;
  }
  return finding;
}

function readThing(value: unknown): LookAnswer["thing"] | undefined {
  if (value === null) return null;
  if (!exactly(value, ["kind", "value", "colour"]) || !oneOf([...kinds, "wire", "unknown"] as const, value.kind)) return undefined;
  if (value.value !== null && (typeof value.value !== "number" || !Number.isFinite(value.value) || value.value <= 0 || value.value > 1e9)) return undefined;
  if (value.colour !== null && !oneOf([...wireColours, ...ledColours], value.colour)) return undefined;
  return { kind: value.kind, value: value.value, colour: value.colour };
}

export function readLookAnswer(value: unknown, seen: LookedWith): LookAnswer | null {
  if (!exactly(value, ["sure", "board", "verdict", "findings", "danger", "thing", "piece"])) return null;
  if (!oneOf(sures, value.sure) || !oneOf(["seen", "partly", "not-seen"] as const, value.board) || !oneOf(["right", "wrong", "cant-tell"] as const, value.verdict)) return null;
  if (!Array.isArray(value.findings) || value.findings.length > mostFindings || (value.danger !== null && !oneOf(dangers, value.danger))) return null;
  const findings = (value.findings as unknown[]).map((one) => readFinding(one, seen));
  const thing = readThing(value.thing);
  if (findings.some((one) => one === null) || thing === undefined) return null;
  if (value.piece !== null && !oneOf(seen.pieces, value.piece)) return null;
  return { sure: value.sure, board: value.board, verdict: value.verdict, findings: findings as LookFinding[], danger: value.danger, thing, piece: value.piece };
}

