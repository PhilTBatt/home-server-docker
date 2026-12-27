export type FlatBoard = "half" | "full";
export type Spot = { x: number; y: number };
export type Rails = { top: Spot; bottom: Spot };
export type FlatSize = { board: FlatBoard; scale: number; width: number; height: number };

export const flatMargin = 2;
export const flatRows: readonly string[] = ["bn", "bp", "j", "i", "h", "g", "f", "e", "d", "c", "b", "a", "tn", "tp"];
export const flatHeights: readonly number[] = [0, 1, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 16, 17];
export const flatTall = 17;
export const flatColumns: Readonly<Record<FlatBoard, number>> = { half: 30, full: 63 };
export const tvScale: Readonly<Record<FlatBoard, number>> = { half: 36, full: 20 };
export const lookScale: Readonly<Record<FlatBoard, number>> = { half: 44, full: 27 };
export const noRails: Rails = { top: { x: 0, y: 0 }, bottom: { x: 0, y: 0 } };

const holePattern = /^(tp|tn|bp|bn|[a-j])([1-9][0-9]?)$/;

export function flatSize(board: FlatBoard, scale: number): FlatSize {
  return { board, scale, width: Math.round((flatColumns[board] - 1 + 2 * flatMargin) * scale), height: Math.round((flatTall + 2 * flatMargin) * scale) };
}

export function unitOf(hole: string, rails: Rails = noRails): Spot | null {
  const match = holePattern.exec(hole);
  if (match === null) return null;
  const row = match[1] as string;
  const y = flatHeights[flatRows.indexOf(row)] as number;
  const off = row === "bn" || row === "bp" ? rails.top : row === "tn" || row === "tp" ? rails.bottom : { x: 0, y: 0 };
  return { x: Number(match[2]) - 1 + off.x, y: y + off.y };
}

export function flatSpot(hole: string, scale: number, rails: Rails = noRails): Spot | null {
  const at = unitOf(hole, rails);
  return at === null ? null : { x: (at.x + flatMargin) * scale, y: (at.y + flatMargin) * scale };
}
