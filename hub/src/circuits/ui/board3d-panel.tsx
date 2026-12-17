import { useEffect, useRef, useState } from "preact/hooks";
import { canDraw3d } from "../can-3d.js";
import { createBoard3d, type Board3d, type PartState } from "../board3d-view.js";
import type { Circuit } from "../model.js";

export { canDraw3d };
export type { PartState };

export const no3dWords = "This phone's browser can't draw 3D here, so the flat board is all there is.";

const noStates: Readonly<Record<string, PartState>> = {};

export function Board3dPanel({ circuit, states }: { circuit: Circuit; states?: Readonly<Record<string, PartState>> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<Board3d | null>(null);
  const [failed, setFailed] = useState(() => !canDraw3d());

  useEffect(() => {
    if (failed || canvas.current === null) return;
    const made = createBoard3d(canvas.current);
    if (made === null) {
      setFailed(true);
      return;
    }
    view.current = made;
    made.resize();
    const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(() => made.resize()) : null;
    watcher?.observe(canvas.current);
    const onResize = () => made.resize();
    window.addEventListener("resize", onResize);
    return () => {
      watcher?.disconnect();
      window.removeEventListener("resize", onResize);
      view.current = null;
      made.dispose();
    };
  }, [failed]);

  useEffect(() => {
    view.current?.set(circuit);
  }, [circuit, failed]);

  useEffect(() => {
    view.current?.decorate(states ?? noStates);
  }, [states, failed]);

  if (failed) return <p class="cs-3d-none">{no3dWords}</p>;
  return (
    <div class="cs-3d">
      <canvas ref={canvas} class="cs-3d-canvas" role="img" aria-label="The breadboard in 3D. Drag to turn it, pinch to zoom, double-tap to see it all again." />
      <button type="button" class="cs-3d-reset" onClick={() => view.current?.reset()}>
        See it all
      </button>
    </div>
  );
}
