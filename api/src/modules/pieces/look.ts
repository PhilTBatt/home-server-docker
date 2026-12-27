import type { LookPiece } from "../benchcam/types.js";
import { howWords, namesOf, stepOfPiece, theName } from "./guide.js";
import type { Apart } from "./pieces.js";
import type { KeptSteps } from "./steps.js";

export type PieceContext = LookPiece;
export const pieceFindings = ["piece-missing", "piece-wrong", "piece-wrong-way", "piece-wrong-place", "piece-not-home"] as const;
export type PieceFinding = (typeof pieceFindings)[number];

export function pieceContext(title: string, apart: Apart, kept: KeptSteps, step: number, holding: boolean): PieceContext {
  const names = namesOf(apart, kept);
  const now = kept.steps[step - 1];
  return {
    title,
    holding,
    step: now === undefined ? null : { say: now.say, done: now.done, how: howWords(now, names), pieces: [...now.pieces] },
    pieces: apart.pieces.map((piece) => ({ id: piece.id, name: names[piece.id], size: piece.size })),
  };
}

export const noStepSay = "It isn't in any of the steps yet.";

export function goesWords(apart: Apart, kept: KeptSteps): Record<string, string> {
  const names = namesOf(apart, kept);
  return Object.fromEntries(
    apart.pieces.map((piece) => {
      const step = stepOfPiece(kept, piece.id);
      const how = step === null ? "" : howWords(kept.steps[step - 1], names);
      return [piece.id, step === null ? noStepSay : `That's step ${step}: ${how.charAt(0).toLowerCase()}${how.slice(1)}`];
    }),
  );
}

export const findingSays: Readonly<Record<PieceFinding, (name: string) => string>> = {
  "piece-missing": (name) => `I can't see ${name} on it yet.`,
  "piece-wrong": (name) => `That doesn't look like ${name}: check it against the picture.`,
  "piece-wrong-way": (name) => `${name} looks the wrong way round.`,
  "piece-wrong-place": (name) => `${name} looks to be in the wrong place.`,
  "piece-not-home": (name) => `${name} doesn't look all the way in yet.`,
};
export const matchesSay = "Yes, that matches the drawing, as far as I can see.";
export const cantTellPieceSay = "I can't tell from here. Turn it towards the camera and ask me again.";
export const notYetSay = "Not yet.";
export const thinkItsSay = (name: string) => `I think that's ${name}.`;
export const notSureWhichSay = "I can't tell which piece that is. Hold it flat to the camera, on its own, and ask me again.";

const capital = (words: string): string => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

export type PieceSeen = { verdict: "right" | "wrong" | "cant-tell"; board: "seen" | "partly" | "not-seen"; sure: "high" | "medium" | "low"; findings: readonly { kind: string; part?: string }[]; piece: string | null };

export function pieceSays(seen: PieceSeen, context: Pick<PieceContext, "holding" | "pieces">, goes: Readonly<Record<string, string>> = {}): string {
  const nameOf = (id: string | null | undefined) => {
    const found = context.pieces.find((piece) => piece.id === id);
    return found === undefined ? null : theName(found.name);
  };
  if (context.holding) {
    const name = nameOf(seen.piece);
    if (name === null || seen.piece === null || seen.sure === "low" || seen.board === "not-seen") return notSureWhichSay;
    return goes[seen.piece] === undefined ? thinkItsSay(name) : `${thinkItsSay(name)} ${goes[seen.piece]}`;
  }
  if (seen.verdict === "cant-tell" || seen.board === "not-seen" || seen.sure === "low") return cantTellPieceSay;
  if (seen.verdict === "right") return seen.findings.length === 0 && seen.board === "seen" ? matchesSay : cantTellPieceSay;
  const why = seen.findings.flatMap((finding) => {
    const name = nameOf(finding.part);
    return name !== null && (pieceFindings as readonly string[]).includes(finding.kind) ? [capital(findingSays[finding.kind as PieceFinding](name))] : [];
  });
  return why.length === 0 ? cantTellPieceSay : `${notYetSay} ${why.slice(0, 2).join(" ")}`;
}

export function isHolding(ask: string): boolean {
  return ask === "part" || ask === "where";
}
