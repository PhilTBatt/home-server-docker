import type { ComponentType } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Circuit } from "../../circuits/model.js";
import { drawingFailedWords, drawingGettingWords, showDrawingWords } from "../page-words.js";

type Board = ComponentType<{ circuit: Circuit; readOnly?: boolean; label: string }>;

export function Drawing({ circuit }: { circuit: Circuit }) {
  const [open, setOpen] = useState(false);
  const [board, setBoard] = useState<{ made: Board } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open || board !== null) return;
    let live = true;
    setFailed(false);
    import("../../circuits/ui/board-view.js").then(
      (module) => {
        if (live) setBoard({ made: module.BoardView });
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [open]);
  const Made = board?.made ?? null;
  return (
    <details class="bc-prop" onToggle={(event) => setOpen((event.currentTarget as HTMLDetailsElement).open)}>
      <summary>{showDrawingWords}</summary>
      {!open ? null : Made !== null ? (
        <div class="bc-drawn">
          <Made circuit={circuit} readOnly label="The whole board, as it's drawn" />
        </div>
      ) : (
        <p class="bc-small" role="status">
          {failed ? drawingFailedWords : drawingGettingWords}
        </p>
      )}
    </details>
  );
}
