import { useEffect, useRef, useState } from "preact/hooks";
import { canDraw3d } from "../../circuits/can-3d.js";
import type { Build } from "../model.js";
import { createPc3d, type Pc3d } from "../scene3d-view.js";

export { canDraw3d };

export const no3dWords = "This phone's browser can't draw 3D here, so the bench is all there is.";

export function Pc3dPanel({ build }: { build: Build }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<Pc3d | null>(null);
  const [failed, setFailed] = useState(() => !canDraw3d());

  useEffect(() => {
    if (failed || canvas.current === null) return;
    const made = createPc3d(canvas.current);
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
    view.current?.set(build);
  }, [build, failed]);

  if (failed) return <p class="pc-3d-none">{no3dWords}</p>;
  return (
    <div class="pc-3d">
      <canvas ref={canvas} class="pc-3d-canvas" role="img" aria-label="Your PC in 3D, with the side panel off. Drag to turn it, pinch to zoom, double-tap to see it all again." />
      <button type="button" class="pc-3d-reset" onClick={() => view.current?.reset()}>
        See it all
      </button>
    </div>
  );
}
