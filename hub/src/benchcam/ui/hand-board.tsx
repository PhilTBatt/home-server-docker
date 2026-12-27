import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Circuit } from "../../circuits/model.js";
import { modelOf, type HandDrawing, type Lit } from "../by-hand.js";
import { drawingFailedWords, drawingGettingWords } from "../page-words.js";
import type { StepNow } from "../types.js";
import { PieceDrawing } from "./piece-drawing.js";

type BoardProps = { circuit: Circuit; readOnly?: boolean; label?: string; fitKey?: string; focus?: { names: readonly string[]; key: number; near?: boolean } | null; flash?: { what: "part" | "wire"; id: string; key: number } | null };
type DiagramProps = { circuit: Circuit; label?: string };
type Made = { Board: ComponentType<BoardProps>; Diagram: ComponentType<DiagramProps> };

export function focusOf(step: StepNow, lit: Lit | null): string[] {
  const { mark } = step;
  if (mark === null) return lit?.what === "part" ? [lit.id] : [];
  return mark.part !== null && mark.holes.length > 4 ? [mark.part] : [...mark.holes];
}

export function HandBoard({ guide, step, lit, drawing }: { guide: string; step: StepNow; lit: Lit | null; drawing: HandDrawing | null }) {
  const [made, setMade] = useState<Made | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = drawing !== null;
  useEffect(() => {
    if (!wanted || made !== null) return;
    let live = true;
    setFailed(false);
    Promise.all([import("../../circuits/ui/board-view.js"), import("../../circuits/ui/diagram-view.js")]).then(
      ([board, diagram]) => {
        if (live) setMade({ Board: board.BoardView, Diagram: diagram.DiagramView });
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [wanted]);
  const model = modelOf(guide);
  if (model !== null) return <PieceDrawing model={model} step={step.step} />;
  if (drawing === null) return null;
  if (made === null) {
    return (
      <p class="bc-line" role="status">
        {failed ? drawingFailedWords : drawingGettingWords}
      </p>
    );
  }
  const { Board, Diagram } = made;
  if (drawing.by === "diagram") return <Diagram key={guide} circuit={drawing.circuit} label="How this step is wired" />;
  const names = focusOf(step, lit);
  return <Board circuit={drawing.circuit} readOnly label="The board, with this step lit" fitKey={guide} focus={names.length === 0 ? null : { names, key: step.key, near: drawing.circuit.board === "full" }} flash={lit === null ? null : { ...lit, key: step.key }} />;
}
