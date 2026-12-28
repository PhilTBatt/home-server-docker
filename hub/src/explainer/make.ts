import type { Design } from "../forge/model.js";
import type { Fetched, NotShown } from "../pieces/show.js";
import { boxesOf, firstGo, planApart, standingAt } from "./first-go.js";
import type { Explanation, Problem } from "./format.js";
import { piecesOf } from "./from-model.js";
import type { Maker } from "./prepare.js";
import { readyMade } from "./ready.js";

export type Made = { explanation: Explanation };

export async function fromDesign(name: string, design: Design, maker: Maker, say: (words: string) => void = () => undefined): Promise<Made | Problem> {
  if (design.parts.length === 0) return { problem: "There's nothing in this design yet." };
  say("Making the shapes.");
  const drawn = await maker.draw(design);
  if (drawn.kind !== "drawn") return { problem: drawn.kind === "failed" ? drawn.words : "The shapes couldn't be made." };
  if (drawn.parts.length === 0) return { problem: drawn.problems[0]?.problem ?? "There's nothing in this design to show." };
  let stops: string | null = null;
  let standing = design;
  if (design.drive.length > 0) {
    say("Seeing how it moves.");
    const ran = await maker.run(design);
    if (ran.kind === "ran") {
      stops = ran.tape.stop?.say ?? null;
      standing = standingAt(design, Object.fromEntries(ran.tape.joints.map((joint, k) => [joint, ran.tape.frames[0]?.[k] ?? 0])));
    }
  }
  say("Working out how it comes apart.");
  const plan = drawn.parts.length < 2 ? null : await planApart(standing, boxesOf(standing, drawn.parts), (asked) => maker.run(asked));
  return { explanation: firstGo({ name, design, plan, stops }) };
}

export async function fromReady(id: string, name: string, maker: Maker, say?: (words: string) => void): Promise<Made | Problem> {
  const design = readyMade(id);
  return design === null ? { problem: "That one isn't here any more." } : fromDesign(name, design, maker, say);
}

export function fromPieces(name: string, model: string, fetched: Fetched | NotShown): Made | Problem {
  if ("failed" in fetched) return { problem: fetched.says };
  const pieces = piecesOf(fetched);
  return "problem" in pieces ? pieces : { explanation: firstGo({ name, design: pieces.design, plan: null, stops: null, model, plate: !pieces.real }) };
}
