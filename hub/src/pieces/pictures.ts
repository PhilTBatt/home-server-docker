import type { Orbit } from "../model/view.js";
import type { Scene } from "./place.js";
import type { Shower } from "./show.js";

export type Sheet = { columns: number; rows: number; tile: number; words: number; width: number; height: number };
export const sheetMostWidth = 1500;
export const wholeTile = 0;
export const pictureMostBytes = 1_400_000;
export const besideHeight = 720;
export const wholeOrbit: Orbit = { yaw: 35, pitch: 28, zoom: 1 };
export const paper = "#eef1f5";
const ink = "#18202b";

export function sheetFor(count: number, extra = 1): Sheet {
  const tiles = count + extra;
  const columns = Math.min(tiles, tiles <= 4 ? 2 : tiles <= 9 ? 3 : tiles <= 16 ? 4 : tiles <= 25 ? 5 : 7);
  const rows = Math.ceil(tiles / columns);
  const words = columns >= 7 ? 34 : 44;
  const tile = Math.min(480, Math.floor(sheetMostWidth / columns), Math.floor((sheetMostWidth - rows * words) / rows));
  return { columns, rows, tile, words, width: columns * tile, height: rows * (tile + words) };
}

export function pieceLabel(piece: { id: string; name: string; size: readonly number[] }): string {
  return `${piece.id}  ${piece.name}`;
}

type Pen = CanvasRenderingContext2D;

export function fitWords(pen: Pick<Pen, "measureText">, text: string, most: number): string {
  if (pen.measureText(text).width <= most) return text;
  let cut = [...text];
  while (cut.length > 1 && pen.measureText(`${cut.join("")}\u2026`).width > most) cut = cut.slice(0, -1);
  return `${cut.join("")}\u2026`;
}

function sheetPen(width: number, height: number): { canvas: HTMLCanvasElement; pen: Pen } | null {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width);
  canvas.height = Math.round(height);
  const pen = canvas.getContext("2d");
  if (pen === null) return null;
  pen.fillStyle = paper;
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return { canvas, pen };
}

export async function jpegOf(canvas: HTMLCanvasElement, most = pictureMostBytes): Promise<Blob | null> {
  for (const quality of [0.86, 0.72, 0.55]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob((made) => done(made), "image/jpeg", quality));
    if (blob !== null && blob.size <= most) return blob;
  }
  return null;
}

export function drawSheet(shower: Shower, scene: Scene, canvas: HTMLCanvasElement, title: string | null): HTMLCanvasElement | null {
  const sheet = sheetFor(scene.pieces.length, title === null ? 0 : 1);
  const made = sheetPen(sheet.width, sheet.height);
  if (made === null) return null;
  const { pen } = made;
  const tiles: { label: string; only: string | null }[] = [...(title === null ? [] : [{ label: title, only: null }]), ...scene.pieces.map((piece) => ({ label: pieceLabel(piece), only: piece.id }))];
  tiles.forEach((tile, index) => {
    const left = (index % sheet.columns) * sheet.tile;
    const top = Math.floor(index / sheet.columns) * (sheet.tile + sheet.words);
    shower.only(tile.only, wholeOrbit);
    const least = Math.min(canvas.width, canvas.height);
    pen.drawImage(canvas, (canvas.width - least) / 2, (canvas.height - least) / 2, least, least, left + 6, top + 6, sheet.tile - 12, sheet.tile - 12);
    pen.strokeStyle = "#b9c3cf";
    pen.lineWidth = 2;
    pen.strokeRect(left + 1, top + 1, sheet.tile - 2, sheet.tile + sheet.words - 2);
    pen.fillStyle = ink;
    pen.font = `600 ${Math.round(sheet.words * 0.55)}px system-ui, sans-serif`;
    pen.textBaseline = "middle";
    pen.fillText(fitWords(pen, tile.label, sheet.tile - 24), left + 12, top + sheet.tile + sheet.words / 2 - 2);
  });
  return made.canvas;
}

export function besideSize(width: number, height: number): { photo: { width: number; height: number }; drawing: number; words: number } {
  const scale = Math.min(1, besideHeight / Math.max(1, height), 960 / Math.max(1, width));
  return { photo: { width: Math.round(width * scale), height: Math.round(height * scale) }, drawing: 580, words: 40 };
}

export function drawBeside(photo: CanvasImageSource, width: number, height: number, drawing: CanvasImageSource & { width: number; height: number }, words: string): HTMLCanvasElement | null {
  const size = besideSize(width, height);
  const share = Math.min(size.drawing / drawing.width, besideHeight / drawing.height);
  const drawn = { width: Math.round(drawing.width * share), height: Math.round(drawing.height * share) };
  const made = sheetPen(size.photo.width + drawn.width + 24, Math.max(size.photo.height, drawn.height) + size.words);
  if (made === null) return null;
  const { canvas, pen } = made;
  pen.drawImage(photo, 0, size.words, size.photo.width, size.photo.height);
  pen.drawImage(drawing, size.photo.width + 24, size.words, drawn.width, drawn.height);
  pen.fillStyle = ink;
  pen.font = "600 24px system-ui, sans-serif";
  pen.textBaseline = "middle";
  pen.fillText("PHOTO", 12, size.words / 2);
  pen.fillText(fitWords(pen, words, drawn.width - 12), size.photo.width + 30, size.words / 2);
  return canvas;
}
