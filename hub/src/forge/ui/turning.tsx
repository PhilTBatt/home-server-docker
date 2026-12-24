import { useEffect, useRef, useState } from "preact/hooks";
import { apartOffsets, boundsOf, movedBox } from "../apart.js";
import { fit, startCam, type Cam } from "../camera.js";
import { colourHex, envOf, evalNum, type Design } from "../model.js";
import { multiply, placed, translation, type Mat, type V3 } from "../pose.js";
import { createView3d } from "../view3d.js";
import type { Forge } from "../worker-client.js";

export const turnDegreesASecond = 24;

function restOf(design: Design, id: string): Mat | null {
  const part = design.parts.find((one) => one.id === id);
  if (part === undefined) return null;
  const env = envOf(design);
  return placed(part.at.map((one) => evalNum(one, env) ?? 0) as V3, part.turn.map((one) => evalNum(one, env) ?? 0) as V3);
}

export function Turning({ design, forge, label, apart = 0, still = false }: { design: Design; forge: Forge; label: string; apart?: number; still?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, setNote] = useState<string | null>("Drawing…");
  const share = useRef(apart);
  share.current = apart;
  useEffect(() => {
    const element = canvas.current;
    if (element === null) return;
    const view = createView3d(element);
    if (view === null) {
      setNote("This phone can't draw 3D here.");
      return;
    }
    let live = true;
    let frame = 0;
    const box = element.getBoundingClientRect();
    const screen = { width: Math.max(1, box.width), height: Math.max(1, box.height) };
    view.resize(screen.width, screen.height, Math.min(2, window.devicePixelRatio || 1));
    const calm = still || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    void forge.draw(design).then((answer) => {
      if (!live) return;
      if (answer.kind !== "drawn" || answer.parts.length === 0) {
        setNote(answer.kind === "failed" ? answer.words : "It couldn't be drawn.");
        return;
      }
      setNote(null);
      const rests = new Map(answer.parts.map((part) => [part.id, restOf(design, part.id)]));
      let drawnShare = -1;
      let cam: Cam = startCam;
      const place = (now: number) => {
        const offsets = apartOffsets(answer.stats, now);
        view.setParts(
          answer.parts.flatMap((part) => {
            const rest = rests.get(part.id) ?? null;
            const colour = design.parts.find((one) => one.id === part.id)?.colour;
            return rest === null || colour === undefined ? [] : [{ id: part.id, colour: colourHex[colour], drawn: part, pose: multiply(translation(offsets[part.id] ?? [0, 0, 0]), rest) }];
          }),
        );
        const all = boundsOf(answer.stats.map((stat) => movedBox(stat, offsets[stat.id] ?? [0, 0, 0])));
        if (all !== null) cam = { ...fit(all.min, all.max, screen, screen.height, { ...startCam, yaw: cam.yaw, pitch: 24 }), yaw: cam.yaw };
        drawnShare = now;
      };
      const began = performance.now();
      const draw = (time: number) => {
        if (!live) return;
        if (share.current !== drawnShare) place(share.current);
        view.setCam(calm ? cam : { ...cam, yaw: startCam.yaw + ((time - began) / 1000) * turnDegreesASecond });
        view.render();
        frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      view.dispose();
    };
  }, [design, forge, still]);
  return (
    <div class="fg-turning">
      <canvas ref={canvas} class="fg-turning-canvas" role="img" aria-label={label} />
      {note === null ? null : <p class="fg-turning-note">{note}</p>}
    </div>
  );
}
