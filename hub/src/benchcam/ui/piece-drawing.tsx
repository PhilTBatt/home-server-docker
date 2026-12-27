import { useEffect, useRef, useState } from "preact/hooks";
import { drawingFailedWords, drawingGettingWords, showPieceWords } from "../page-words.js";
import { openPieces, type PieceDrawer } from "../pieces.js";

const side = 900;

export function PieceDrawing({ model, step }: { model: string; step: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [drawer, setDrawer] = useState<PieceDrawer | "failed" | null>(null);
  useEffect(() => {
    let live = true;
    let opened: PieceDrawer | null = null;
    setDrawer(null);
    void openPieces(model)
      .catch(() => null)
      .then((made) => {
        if (!live) return made?.close();
        opened = made;
        setDrawer(made ?? "failed");
      });
    return () => {
      live = false;
      opened?.close();
    };
  }, [model]);
  useEffect(() => {
    if (drawer !== null && drawer !== "failed" && canvas.current !== null) drawer.drawStep(canvas.current, step);
  }, [drawer, step]);
  return (
    <>
      <canvas ref={canvas} class="bc-piece" width={side} height={side} role="img" aria-label="How it should look after this step"></canvas>
      {drawer === null || drawer === "failed" ? (
        <p class="bc-line" role="status">
          {drawer === null ? drawingGettingWords : drawingFailedWords}
        </p>
      ) : null}
    </>
  );
}

export function PieceFold({ model, step }: { model: string; step: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details class="bc-prop" onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary>{showPieceWords}</summary>
      {open ? (
        <div class="bc-drawn">
          <PieceDrawing model={model} step={step} />
        </div>
      ) : null}
    </details>
  );
}
