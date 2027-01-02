import { render } from "preact";
import type { RoomWallView } from "../room-twin.js";
import { placeLabels } from "./room-labels.js";
import { createRoomScene, type RoomScene } from "./room-scene.js";

export const wallLabels = 14;
export const noWebgl = "This screen can't draw 3D. Open the Room in 3D page on the phone or laptop instead.";

const drawn = new WeakSet<HTMLElement>();
const scenes = new WeakMap<HTMLElement, RoomScene | "failed">();

export function RoomPanel({ view }: { view: RoomWallView }) {
  return (
    <>
      <aside class="rt-side">
        {view.layout === "" ? null : <span class="rt-layout">{view.layout}</span>}
        <span class="rt-size">{view.title}</span>
        {(view.live ?? []).map((row) => (
          <p key={row.kind} class={`rt-live rt-is-${row.tone}${row.page === null ? "" : " rt-opens"}`} data-rt-page={row.page ?? undefined}>
            <span class="rt-bead" aria-hidden="true"></span>
            <span class="rt-live-words">
              {row.name}: {row.words}
            </span>
          </p>
        ))}
        {view.lines.map((line, i) => (
          <p key={`line-${i}`} class="rt-line">
            {line}
          </p>
        ))}
        {view.guest === "" ? null : <span class="rt-guest">{view.guest}</span>}
        <p class="rt-note">{view.note}</p>
      </aside>
      <div class="rt-stage">
        {view.scene === null ? (
          <p class="rt-empty">{view.empty}</p>
        ) : (
          <>
            <canvas key="canvas" class="rt-canvas" aria-label="The room in 3D"></canvas>
            <div key="labels" class="rt-labels" aria-hidden="true"></div>
          </>
        )}
      </div>
    </>
  );
}

function sceneFor(box: HTMLElement, canvas: HTMLCanvasElement, labels: HTMLElement): RoomScene | null {
  const known = scenes.get(box);
  if (known === "failed") return null;
  if (known !== undefined) return known;
  try {
    const scene = createRoomScene(canvas, { pixelRatio: 1 });
    scene.onRender(() => placeLabels(labels, scene.labels(), wallLabels, "rt", 8.5, 26));
    scenes.set(box, scene);
    return scene;
  } catch {
    scenes.set(box, "failed");
    return null;
  }
}

export function drawRoomTwin(box: HTMLElement, view: RoomWallView): void {
  if (!drawn.has(box)) {
    box.replaceChildren();
    drawn.add(box);
  }
  render(<RoomPanel view={view} />, box);
  const canvas = box.querySelector("canvas");
  const labels = box.querySelector<HTMLElement>(".rt-labels");
  if (view.scene === null || canvas === null || labels === null) {
    const old = scenes.get(box);
    if (old !== undefined && old !== "failed") old.dispose();
    scenes.delete(box);
    return;
  }
  const scene = sceneFor(box, canvas, labels);
  if (scene === null) {
    labels.textContent = noWebgl;
    return;
  }
  scene.draw(view.scene);
}

export function forgetRoomTwin(box: HTMLElement): void {
  if (!drawn.has(box)) return;
  const scene = scenes.get(box);
  if (scene !== undefined && scene !== "failed") scene.dispose();
  scenes.delete(box);
  render(null, box);
  drawn.delete(box);
}
