import type { Show } from "./types.js";

export const ringColour = "#00ff5a";
export const ringShare = 0.008;
export const mostOfRing = 0.2;

const spanOf = (numbers: readonly number[]): number => Math.max(...numbers) - Math.min(...numbers);

type Pen = Pick<CanvasRenderingContext2D, "fillStyle" | "strokeStyle" | "lineWidth" | "lineJoin" | "fillRect" | "beginPath" | "arc" | "fill" | "moveTo" | "lineTo" | "closePath" | "stroke">;

export function paintShow(pen: Pen, width: number, height: number, show: Show): void {
  pen.fillStyle = "#000000";
  pen.fillRect(0, 0, width, height);
  if (show.kind === "dot") {
    pen.fillStyle = "#ffffff";
    pen.beginPath();
    pen.arc(show.x * width, show.y * height, show.r * height, 0, 2 * Math.PI);
    pen.fill();
  } else if (show.kind === "ring") {
    pen.strokeStyle = ringColour;
    const across = Math.min(spanOf(show.points.map((point) => point.x * width)), spanOf(show.points.map((point) => point.y * height)));
    pen.lineWidth = Math.max(1, Math.min(ringShare * height, across * mostOfRing));
    pen.lineJoin = "round";
    pen.beginPath();
    show.points.forEach((point, index) => (index === 0 ? pen.moveTo(point.x * width, point.y * height) : pen.lineTo(point.x * width, point.y * height)));
    pen.closePath();
    pen.stroke();
  }
}
