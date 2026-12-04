// @ts-check
import { loopLine, pinLine, pinOf } from "./wall-pin.js";

/** @type {HTMLElement | null} */
let chip = null;
let shown = "";

/**
 * @param {unknown} view
 * @param {import("./wall-cards.js").Opened | null} opened
 * @param {number} now
 */
export function showPin(view, opened, now) {
  const line = pinLine(pinOf(view), opened, now) ?? (opened === null ? null : loopLine(view));
  if (line === null && chip === null) return;
  if (chip === null) {
    chip = document.createElement("div");
    chip.id = "kp-pin";
    chip.className = "kp-pin";
    chip.setAttribute("role", "status");
    (document.getElementById("stage") ?? document.body).append(chip);
  }
  const key = line === null ? "" : `${line.how}|${line.text}`;
  if (key === shown) return;
  shown = key;
  chip.hidden = line === null;
  chip.dataset.how = line?.how ?? "";
  chip.textContent = line?.text ?? "";
}
