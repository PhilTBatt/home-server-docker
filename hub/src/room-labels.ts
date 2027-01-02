import type { Label } from "./room-scene.js";

export type Box = { left: number; top: number; right: number; bottom: number };

export function labelBox(label: Label, letter: number, tall: number): Box {
  const wide = label.label.length * letter + 16;
  return { left: label.left - wide / 2, right: label.left + wide / 2, top: label.top - tall * 1.3, bottom: label.top - tall * 0.3 };
}

function clash(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function rank(label: Label): number {
  if (label.picked) return 0;
  if (label.live === true || label.key.startsWith("gadget-")) return 1;
  return label.key.startsWith("device-") ? 2 : 3;
}

export function labelsShown(labels: Label[], most: number, letter: number, tall: number): Label[] {
  const order = [...labels].sort((a, b) => rank(a) - rank(b));
  const kept: Label[] = [];
  const boxes: Box[] = [];
  for (const label of order) {
    if (kept.length >= most) break;
    const box = labelBox(label, letter, tall);
    if (!label.picked && boxes.some((other) => clash(box, other))) continue;
    kept.push(label);
    boxes.push(box);
  }
  return kept;
}

export function placeLabels(layer: HTMLElement, labels: Label[], most: number, prefix: string, letter = 8, tall = 24): void {
  const spans: HTMLElement[] = [];
  for (const label of labelsShown(labels, most, letter, tall)) {
    const span = document.createElement("span");
    span.className = `${prefix}-label${label.picked ? ` ${prefix}-picked` : ""}`;
    span.textContent = label.label;
    span.style.left = `${label.left}px`;
    span.style.top = `${label.top}px`;
    spans.push(span);
  }
  layer.replaceChildren(...spans);
}
