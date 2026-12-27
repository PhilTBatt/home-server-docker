// @ts-check
import { createView } from "./drive-view.js";

export const driveOnClass = "drv-walled";
export const driveLayerClass = "drv-wall";

/** @type {{ layer: HTMLElement, view: ReturnType<typeof createView> } | null} */
let shown = null;

/** @param {{ page: string } | null} up @returns {boolean} */
export function driveUp(up) {
  return up !== null && up.page === "drive";
}

/**
 * @param {HTMLElement} box
 * @param {boolean} on
 */
export function showDrive(box, on) {
  if (on === (shown !== null)) return;
  box.classList.toggle(driveOnClass, on);
  if (shown !== null) {
    shown.view.stop();
    shown.layer.remove();
    shown = null;
    return;
  }
  const layer = document.createElement("div");
  layer.className = driveLayerClass;
  box.querySelector("canvas")?.after(layer);
  shown = { layer, view: createView({ host: layer, ask: (path, init) => fetch(path, init) }) };
  shown.view.start();
}
