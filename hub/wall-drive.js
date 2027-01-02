// @ts-check
import { createView } from "./drive-view.js";
import { createCar } from "./wall-car.js";

export const driveOnClass = "drv-walled";
export const driveLayerClass = "drv-wall";

/** @type {{ layer: HTMLElement, view: ReturnType<typeof createView>, car: ReturnType<typeof createCar> } | null} */
let shown = null;

/** @param {{ page: string } | null} up @returns {boolean} */
export function driveUp(up) {
  return up !== null && up.page === "drive";
}

/**
 * @param {HTMLElement} box
 * @param {boolean} on
 * @param {boolean} [calm]
 */
export function showDrive(box, on, calm = false) {
  shown?.car.calm(calm);
  if (on === (shown !== null)) return;
  box.classList.toggle(driveOnClass, on);
  if (shown !== null) {
    shown.view.stop();
    shown.car.show(false);
    shown.layer.remove();
    shown = null;
    return;
  }
  const layer = document.createElement("div");
  layer.className = driveLayerClass;
  box.querySelector("canvas")?.after(layer);
  const car = createCar(layer, { calm });
  shown = { layer, car, view: createView({ host: layer, ask: (path, init) => fetch(path, init), heard: (now) => car.show(!now.on), troubled: (trouble) => trouble !== null && car.show(false) }) };
  shown.view.start();
}
