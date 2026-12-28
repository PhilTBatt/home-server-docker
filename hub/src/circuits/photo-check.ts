import { columnsOf, holeAt, isHole, pinsAlong, type Circuit } from "./model.js";
import { holePoint, pitch, type Box } from "./geometry.js";

export const sureWords = ["high", "medium", "low"] as const;
export const boardWords = ["seen", "partly", "not-seen"] as const;
export const findingKinds = ["missing-part", "extra-part", "wrong-hole", "wrong-way-round", "missing-wire", "extra-wire", "wrong-value", "cant-see"] as const;
export const failureWords = ["claude-failed", "bad-answer", "too-slow", "no-jarvis", "guest", "locked"] as const;
export const mostFindings = 20;
export const photoLongSide = 1600;
export const photoQuality = 0.85;
export const pollEveryMs = 2000;
export const photoWaitMs = 90_000;
export const photoWorkMs = 150_000;
export const pollForMs = photoWaitMs + photoWorkMs + pollEveryMs;
export const pollMostMs = 10_000;
export const sendMostMs = 60_000;
export const sendLostWords = "The hub didn't answer, so the photo may not have been sent. Try again in a minute.";
export const featureName = "circuitsPhotoCheck";

export type Sure = (typeof sureWords)[number];
export type BoardSeen = (typeof boardWords)[number];
export type FindingKind = (typeof findingKinds)[number];
export type Failure = (typeof failureWords)[number];
export type Finding = { kind: FindingKind; part?: string; wire?: string; hole?: string; row?: string; sure: Sure };
export type PhotoAnswer = { sure: Sure; board: BoardSeen; findings: Finding[] };
export type PhotoView = { state: "waiting" } | { state: "answered"; answer: PhotoAnswer } | { state: "failed"; why: Failure };
export type Tone = "bad" | "unsure" | "blind";
export type Mark = { hole?: string; part?: string; wire?: string; row?: string; tone: Tone; label: string };
export type FindingLine = { words: string; tone: Tone };

type Field = "part" | "wire" | "hole" | "row";

const fields: Record<FindingKind, { needs: readonly Field[]; may: readonly Field[] }> = {
  "missing-part": { needs: ["part"], may: [] },
  "extra-part": { needs: ["hole"], may: [] },
  "wrong-hole": { needs: ["part"], may: ["hole"] },
  "wrong-way-round": { needs: ["part"], may: [] },
  "missing-wire": { needs: ["wire"], may: [] },
  "extra-wire": { needs: ["hole"], may: [] },
  "wrong-value": { needs: ["part"], may: [] },
  "cant-see": { needs: ["row"], may: [] },
};

const rails: Record<string, string> = { tp: "the bottom plus rail", tn: "the bottom minus rail", bp: "the top plus rail", bn: "the top minus rail" };

export const failureLines: Record<Failure, string> = {
  "claude-failed": "Claude couldn't be asked just now. The photo's gone; try again in a minute.",
  "bad-answer": "Claude's answer wasn't in the shape this page takes, so none of it is shown. The photo's gone; try another.",
  "too-slow": "That took too long, so it was stopped. The photo's gone; try again.",
  "no-jarvis": "Jarvis didn't pick the photo up within a minute and a half, so it was dropped. Is he running?",
  guest: "Guest mode came on before the photo went to Claude, so it was dropped unsent.",
  locked: "The hub was locked down before the photo went to Claude, so it was dropped unsent.",
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function oneOf<T extends string>(words: readonly T[], value: unknown): value is T {
  return typeof value === "string" && (words as readonly string[]).includes(value);
}

export function isRow(board: Circuit["board"], value: unknown): value is string {
  if (typeof value !== "string") return false;
  if (/^[a-j]$/.test(value) || Object.hasOwn(rails, value)) return true;
  return /^[1-9][0-9]?$/.test(value) && Number(value) <= columnsOf(board);
}

function readFinding(value: unknown, circuit: Circuit): Finding | null {
  if (!isObject(value) || !oneOf(findingKinds, value.kind) || !oneOf(sureWords, value.sure)) return null;
  const rule = fields[value.kind];
  const allowed: string[] = ["kind", "sure", ...rule.needs, ...rule.may];
  if (Object.keys(value).some((key) => !allowed.includes(key)) || rule.needs.some((key) => value[key] === undefined)) return null;
  const finding: Finding = { kind: value.kind, sure: value.sure };
  if (value.part !== undefined) {
    if (typeof value.part !== "string" || !circuit.parts.some((part) => part.id === value.part)) return null;
    finding.part = value.part;
  }
  if (value.wire !== undefined) {
    if (typeof value.wire !== "string" || !circuit.wires.some((wire) => wire.id === value.wire)) return null;
    finding.wire = value.wire;
  }
  if (value.hole !== undefined) {
    if (typeof value.hole !== "string" || !isHole(circuit.board, value.hole)) return null;
    finding.hole = value.hole;
  }
  if (value.row !== undefined) {
    if (!isRow(circuit.board, value.row)) return null;
    finding.row = value.row;
  }
  return finding;
}

export function readPhotoAnswer(value: unknown, circuit: Circuit): PhotoAnswer | null {
  if (!isObject(value) || Object.keys(value).sort().join(",") !== "board,findings,sure") return null;
  if (!oneOf(sureWords, value.sure) || !oneOf(boardWords, value.board) || !Array.isArray(value.findings) || value.findings.length > mostFindings) return null;
  const findings: Finding[] = [];
  for (const one of value.findings as unknown[]) {
    const finding = readFinding(one, circuit);
    if (finding === null) return null;
    findings.push(finding);
  }
  return { sure: value.sure, board: value.board, findings };
}

export function readPhotoView(value: unknown, circuit: Circuit): PhotoView | null {
  if (!isObject(value)) return null;
  const keys = Object.keys(value).sort().join(",");
  if (value.state === "waiting" && keys === "state") return { state: "waiting" };
  if (value.state === "failed" && keys === "state,why" && oneOf(failureWords, value.why)) return { state: "failed", why: value.why };
  if (value.state === "answered" && keys === "answer,state") {
    const answer = readPhotoAnswer(value.answer, circuit);
    return answer === null ? null : { state: "answered", answer };
  }
  return null;
}

export function readCheckId(value: unknown): string | null {
  return isObject(value) && typeof value.check === "string" && /^[0-9a-f]{16}$/.test(value.check) ? value.check : null;
}

export function sureLabel(sure: Sure): string {
  return sure === "high" ? "sure" : sure === "medium" ? "fairly sure" : "not sure";
}

export function rowWords(row: string): string {
  if (Object.hasOwn(rails, row)) return rails[row] as string;
  return /^[a-j]$/.test(row) ? `row ${row}` : `column ${row}`;
}

function shouldBe(circuit: Circuit, id: string): string {
  const part = circuit.parts.find((one) => one.id === id);
  const at = part === undefined ? [] : pinsAlong(part);
  if (at.length === 0 || at.length > 4) return "";
  return at.length === 1 ? ` (it should be in ${at[0]})` : ` (it should be in ${at.slice(0, -1).join(", ")} and ${at[at.length - 1]})`;
}

function toneOf(finding: Finding): Tone {
  return finding.kind === "cant-see" ? "blind" : finding.sure === "low" ? "unsure" : "bad";
}

function said(circuit: Circuit, finding: Finding): string {
  const unsure = finding.sure === "low";
  const part = finding.part ?? "";
  const wire = circuit.wires.find((one) => one.id === finding.wire);
  if (finding.kind === "missing-part") return unsure ? `${part} might be missing from the board` : `I can't find ${part} on the board`;
  if (finding.kind === "extra-part") return unsure ? `There might be something at ${finding.hole} that isn't in the circuit` : `There's something at ${finding.hole} that isn't in the circuit`;
  if (finding.kind === "wrong-hole") {
    if (finding.hole === undefined) return `${part} ${unsure ? "might be" : "looks like it's"} in the wrong holes${shouldBe(circuit, part)}`;
    return `${part} ${unsure ? "might have" : "looks like it has"} a leg in ${finding.hole}${shouldBe(circuit, part)}`;
  }
  if (finding.kind === "wrong-way-round") return `${part} ${unsure ? "might be" : "looks like it's"} the wrong way round`;
  if (finding.kind === "missing-wire") return wire === undefined ? "" : unsure ? `The wire from ${wire.from} to ${wire.to} (${wire.id}) might be missing` : `I can't find the wire from ${wire.from} to ${wire.to} (${wire.id})`;
  if (finding.kind === "extra-wire") return unsure ? `There might be a wire at ${finding.hole} that isn't in the circuit` : `There's a wire at ${finding.hole} that isn't in the circuit`;
  if (finding.kind === "wrong-value") return `${part} ${unsure ? "might not be" : "doesn't look like"} the right value`;
  return `I can't see ${rowWords(finding.row ?? "")}`;
}

export function findingsWords(circuit: Circuit, answer: PhotoAnswer): FindingLine[] {
  return answer.findings.map((finding) => ({ words: finding.kind === "cant-see" ? said(circuit, finding) : `${said(circuit, finding)} (${sureLabel(finding.sure)})`, tone: toneOf(finding) }));
}

export function headline(answer: PhotoAnswer): string {
  if (answer.board === "not-seen") return "I couldn't see a breadboard in that photo.";
  const wrong = answer.findings.filter((finding) => finding.kind !== "cant-see").length;
  const blind = answer.findings.length - wrong;
  const partly = answer.board === "partly" ? " I could only see part of the board." : "";
  if (wrong === 0) return `${blind > 0 ? "Nothing looks wrong in what I could see" : "It matches the circuit, as far as I can see"} (${sureLabel(answer.sure)}).${partly}`;
  return `${wrong === 1 ? "One thing looks" : `${wrong} things look`} different (${sureLabel(answer.sure)} overall).${partly}`;
}

function shortLabel(finding: Finding): string {
  if (finding.kind === "missing-part" || finding.kind === "missing-wire") return "missing?";
  if (finding.kind === "extra-part" || finding.kind === "extra-wire") return "extra?";
  if (finding.kind === "wrong-hole") return finding.hole === undefined ? "wrong holes?" : "here?";
  if (finding.kind === "wrong-way-round") return "reversed?";
  if (finding.kind === "wrong-value") return "value?";
  return "can't see";
}

export function findingMarks(circuit: Circuit, answer: PhotoAnswer): Mark[] {
  const marks: Mark[] = [];
  for (const finding of answer.findings) {
    const tone = toneOf(finding);
    const label = shortLabel(finding);
    if (finding.kind === "cant-see" && finding.row !== undefined) marks.push({ row: finding.row, tone, label });
    else if (finding.kind === "wrong-hole" && finding.hole !== undefined && finding.part !== undefined) marks.push({ part: finding.part, tone, label: "moved?" }, { hole: finding.hole, tone, label });
    else if (finding.hole !== undefined) marks.push({ hole: finding.hole, tone, label });
    else if (finding.wire !== undefined && circuit.wires.some((wire) => wire.id === finding.wire)) marks.push({ wire: finding.wire, tone, label });
    else if (finding.part !== undefined && circuit.parts.some((part) => part.id === finding.part)) marks.push({ part: finding.part, tone, label });
  }
  return marks;
}

export function photoSize(width: number, height: number, longSide = photoLongSide): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (!(longest > 0)) return { width: 1, height: 1 };
  const scale = Math.min(1, longSide / longest);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export function refusalWords(status: number, json: unknown): string {
  if (status === 401) return "Log in on the hub's main page first, then come back.";
  const error = isObject(json) && typeof json.error === "string" ? json.error.replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ").slice(0, 200) : "";
  return error === "" ? "The hub didn't take the photo." : error;
}

export const leastLabelPx = 13;
export const mostLabelPx = 22;

export function labelPx(pitchPx: number): number {
  return Math.max(leastLabelPx, Math.min(mostLabelPx, pitchPx * 0.62));
}

export function labelSize(label: string, font: number): { width: number; height: number } {
  return { width: (label.length * 0.62 + 0.9) * font, height: font * 1.45 };
}

export function rowBox(circuit: Circuit, row: string): Box {
  const columns = columnsOf(circuit.board);
  const half = pitch / 2;
  if (/^[0-9]+$/.test(row)) {
    const x = Number(row) * pitch;
    return { x: x - half, y: holeAt(`j${row}`).y * pitch - half, width: pitch, height: (holeAt(`a${row}`).y - holeAt(`j${row}`).y + 1) * pitch };
  }
  const y = holeAt(`${row}1`).y * pitch;
  return { x: pitch - half, y: y - half, width: columns * pitch, height: pitch };
}

export function markHoles(circuit: Circuit, mark: Mark): string[] {
  if (mark.hole !== undefined) return [mark.hole];
  const part = mark.part === undefined ? undefined : circuit.parts.find((one) => one.id === mark.part);
  if (part !== undefined) return part.at.slice(0, 4);
  const wire = mark.wire === undefined ? undefined : circuit.wires.find((one) => one.id === mark.wire);
  return wire !== undefined ? [wire.from, wire.to] : [];
}

export const ringRadius = pitch * 0.62;

export function markBox(circuit: Circuit, mark: Mark, point: (hole: string) => { x: number; y: number } = holePoint): Box | null {
  if (mark.row !== undefined) return rowBox(circuit, mark.row);
  const points = markHoles(circuit, mark)
    .map(point)
    .filter((one) => Number.isFinite(one.x) && Number.isFinite(one.y));
  if (points.length === 0) return null;
  const xs = points.map((one) => one.x);
  const ys = points.map((one) => one.y);
  const left = Math.min(...xs) - ringRadius;
  const top = Math.min(...ys) - ringRadius;
  return { x: left, y: top, width: Math.max(...xs) + ringRadius - left, height: Math.max(...ys) + ringRadius - top };
}

export function marksBox(circuit: Circuit, marks: readonly Mark[], point?: (hole: string) => { x: number; y: number }): Box | null {
  const boxes = marks.map((mark) => markBox(circuit, mark, point)).filter((box): box is Box => box !== null);
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map((box) => box.x)) - pitch * 4;
  const top = Math.min(...boxes.map((box) => box.y)) - pitch * 2;
  const right = Math.max(...boxes.map((box) => box.x + box.width)) + pitch * 4;
  const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + pitch * 2;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export type LabelSpot = { x: number; y: number; width: number; height: number; lead: boolean };

function clash(a: Box, b: Box, gap: number): boolean {
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
}

export function placeLabels(items: readonly { box: Box; width: number; height: number }[], gap: number): LabelSpot[] {
  const placed: LabelSpot[] = [];
  for (const [index, item] of items.entries()) {
    const { box, width, height } = item;
    const middle = box.y + box.height / 2;
    const tries: LabelSpot[] = [
      { x: box.x, y: box.y - gap - height, width, height, lead: false },
      { x: box.x + box.width + gap, y: middle - height / 2, width, height, lead: false },
      { x: box.x, y: box.y + box.height + gap, width, height, lead: false },
      { x: box.x - gap - width, y: middle - height / 2, width, height, lead: false },
    ];
    for (let step = 1; step <= 8; step += 1) {
      tries.push({ x: box.x, y: box.y - gap - height - step * (height + gap), width, height, lead: true });
      tries.push({ x: box.x, y: box.y + box.height + gap + step * (height + gap), width, height, lead: true });
      tries.push({ x: box.x + box.width + gap + step * (width / 2 + gap), y: middle - height / 2 - step * (height + gap), width, height, lead: true });
    }
    const others = items.filter((_, at) => at !== index).map((one) => one.box);
    const free = (spot: LabelSpot, rings: boolean) => !placed.some((one) => clash(spot, one, gap)) && (!rings || !others.some((one) => clash(spot, one, 0)));
    let chosen = tries.find((spot) => free(spot, true)) ?? tries.find((spot) => free(spot, false));
    if (chosen === undefined) {
      const highest = Math.min(box.y, ...placed.map((one) => one.y));
      chosen = { x: box.x, y: highest - gap * 2 - height, width, height, lead: true };
    }
    placed.push(chosen);
  }
  return placed;
}
