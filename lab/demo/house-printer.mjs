import { Buffer } from "node:buffer";
import { canvas } from "./house-pictures.mjs";

const stepMs = 20_000;
const roundMs = 35 * stepMs;
const layers = 24;
const slotMs = 4_000;

export function layerAt(sinceMs) {
  if (sinceMs < stepMs) return 0;
  return Math.max(0, Math.min(layers, Math.floor((((sinceMs - stepMs) % roundMs) + stepMs - 6 * stepMs) / stepMs) + 1));
}

const widths = (up) => (up < 0.34 ? 52 + up * 62 : up < 0.4 ? 74 : up < 0.72 ? 34 : up < 0.78 ? 42 : 11);

export function printerPicture(layer, turn) {
  const art = canvas(480, 270, "#171a20", "#2c3038");
  const busy = layer > 0 && layer < layers;
  art.fan([[70, 196], [410, 196], [470, 262], [10, 262]], "#3b4149");
  for (let line = 1; line < 6; line += 1) art.line(70 + line * 57, 196, 10 + line * 77, 262, 1, "#555d68", 0.8);
  for (let line = 1; line < 4; line += 1) art.line(70 - line * 15, 196 + line * 16.5, 410 + line * 15, 196 + line * 16.5, 1, "#555d68", 0.8);
  const [middle, base, tall] = [240, 236, 132];
  const top = base - (tall * layer) / layers;
  if (layer > 0) {
    const away = (x, y, lean) => Math.max(Math.abs(x - middle - ((base - y) / tall > 0.78 ? -14 : lean)) - widths((base - y) / tall), y - base, top - y);
    art.circle(middle, base + 2, 74, "#14171c", 0.35);
    art.fan([[70, 262], [410, 262], [410, 270], [70, 270]], "#2c3038");
    art.shape((x, y) => away(x, y, 0), "#f08a3c", 1, [middle - 90, top - 1, middle + 90, base + 1]);
    for (let line = base; line > top; line -= 5.5) art.shape((x, y) => Math.max(away(x, y, 0), Math.abs(y - line) - 0.5), "#c96a25", 0.7, [middle - 90, line - 2, middle + 90, line + 2]);
    if (layer > 15) art.shape((x, y) => Math.max(Math.abs(x - middle - 4) - 15, Math.abs(y - base + tall * 0.57) - 11, top - y), "#171a20", 0.85);
  }
  const reach = busy ? middle + Math.sin(turn * 2.3) * widths(layer / layers) * 0.8 : 120;
  const nozzle = busy ? top - 2 : 92;
  art.box(0, nozzle - 64, 480, 12, "#59616d");
  art.box(reach - 30, nozzle - 82, 60, 58, "#d9dde3", 1, 7);
  art.box(reach - 22, nozzle - 74, 44, 30, "#2a2e35", 1, 4);
  art.fan([[reach - 9, nozzle - 24], [reach + 9, nozzle - 24], [reach + 2, nozzle], [reach - 2, nozzle]], "#b9893a");
  art.shape((x, y) => y - 270, "#ffe9c2", 0.06);
  return art.grain(7, `camera${turn}`).jpeg(72);
}

export function filmThePrinter(pictures, began, clock = Date.now) {
  let kept = { slot: -1, text: "" };
  pictures.length = 0;
  Object.defineProperty(pictures, 0, { configurable: true, enumerable: true, get() {
    const since = Math.max(0, clock() - began);
    const slot = Math.floor(since / slotMs);
    if (slot !== kept.slot) kept = { slot, text: Buffer.from(printerPicture(layerAt(since), slot)).toString("base64") };
    return kept.text;
  } });
}
