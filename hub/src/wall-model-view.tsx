import type { ModelWallView } from "../wall-model.js";
import { aboutIt, loadInto } from "./model-viewer.js";
import { no3dLine, noPictureLine } from "./model/view.js";
import type { Model3d } from "./model/viewer3d.js";

type Held = { key: string; viewer: Model3d | null; orbit: ModelWallView["orbit"]; live: boolean };
const drawn = new WeakMap<HTMLElement, Held>();

function made(tag: string, name: string, words?: string): HTMLElement {
  const one = document.createElement(tag);
  one.className = name;
  if (words !== undefined) one.textContent = words;
  return one;
}

function fallback(box: HTMLElement, view: ModelWallView, says: string | null): void {
  const parts: HTMLElement[] = [];
  if (view.picture !== null) {
    const picture = made("img", "wmd-picture") as HTMLImageElement;
    picture.alt = "";
    picture.src = view.picture;
    parts.push(picture);
  }
  parts.push(made("p", "wmd-no3d", says ?? (view.picture === null ? noPictureLine : no3dLine)));
  box.replaceChildren(...parts);
}

export function drawModel(box: HTMLElement, view: ModelWallView): void {
  const before = drawn.get(box);
  if (view.model === null) {
    forgetModel(box);
    box.replaceChildren(made("p", "wmd-empty", view.line));
    return;
  }
  if (before !== undefined && before.key === view.key) {
    before.orbit = view.orbit;
    before.viewer?.look(view.orbit);
    return;
  }
  forgetModel(box);
  const canvas = made("canvas", "wmd-canvas") as HTMLCanvasElement;
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "The model in 3D");
  box.replaceChildren(canvas);
  const held: Held = { key: view.key, viewer: null, orbit: view.orbit, live: true };
  drawn.set(box, held);
  const model = view.model;
  import("./model/viewer3d.js").then(
    async ({ createModel3d }) => {
      if (!held.live) return;
      const viewer = createModel3d(canvas, { still: true, pixelRatio: 1 });
      if (viewer === null) return fallback(box, view, null);
      held.viewer = viewer;
      viewer.resize();
      viewer.look(view.orbit);
      const loaded = await loadInto(viewer, { id: model.id, type: model.type, plate: view.plate, colour: model.colour });
      if (!held.live) return viewer.dispose();
      if (loaded !== null && "failed" in loaded) {
        viewer.dispose();
        held.viewer = null;
        fallback(box, view, view.picture === null ? loaded.says : null);
        return;
      }
      viewer.look(held.orbit);
      const { fit } = aboutIt(viewer);
      if (fit !== null) box.append(made("p", "wmd-fit", fit));
    },
    () => {
      if (held.live) fallback(box, view, null);
    },
  );
}

export function forgetModel(box: HTMLElement): void {
  const held = drawn.get(box);
  if (held === undefined) return;
  held.live = false;
  held.viewer?.dispose();
  drawn.delete(box);
  box.replaceChildren();
}
