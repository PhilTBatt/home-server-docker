export type Thumb = { wide: number; high: number; cells: Uint8Array };
export type Area = { x0: number; y0: number; x1: number; y1: number };

export const thumbWide = 96;
export const cellStep = 10;
export const leastCells = 6;
export const leastShare = 0.0035;
export const leastChanged = 4;

export function thumbOf(grey: Uint8Array | Uint8ClampedArray, width: number, height: number): Thumb {
  const cell = Math.max(1, Math.floor(width / thumbWide));
  const wide = Math.max(1, Math.floor(width / cell));
  const high = Math.max(1, Math.floor(height / cell));
  const hop = Math.max(1, Math.floor(cell / 5));
  const cells = new Uint8Array(wide * high);
  for (let row = 0; row < high; row += 1) {
    for (let column = 0; column < wide; column += 1) {
      let sum = 0;
      let count = 0;
      for (let y = row * cell; y < (row + 1) * cell; y += hop) {
        for (let x = column * cell; x < (column + 1) * cell; x += hop) {
          sum += grey[y * width + x] as number;
          count += 1;
        }
      }
      cells[row * wide + column] = Math.round(sum / count);
    }
  }
  return { wide, high, cells };
}

function middleOf(numbers: number[]): number {
  if (numbers.length === 0) return 0;
  numbers.sort((left, right) => left - right);
  return numbers[Math.floor(numbers.length / 2)] as number;
}

export function movedCells(before: Thumb, now: Thumb, area: Area | null = null): { moved: number; of: number } {
  if (before.wide !== now.wide || before.high !== now.high) return { moved: now.cells.length, of: now.cells.length };
  const x0 = area === null ? 0 : Math.max(0, Math.floor(area.x0 * now.wide));
  const x1 = area === null ? now.wide : Math.min(now.wide, Math.ceil(area.x1 * now.wide));
  const y0 = area === null ? 0 : Math.max(0, Math.floor(area.y0 * now.high));
  const y1 = area === null ? now.high : Math.min(now.high, Math.ceil(area.y1 * now.high));
  const gaps: number[] = [];
  for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) gaps.push((now.cells[y * now.wide + x] as number) - (before.cells[y * now.wide + x] as number));
  const lighter = middleOf([...gaps]);
  return { moved: gaps.filter((gap) => Math.abs(gap - lighter) > cellStep).length, of: gaps.length };
}

export function isMoving(before: Thumb | null, now: Thumb, area: Area | null = null): boolean {
  if (before === null) return true;
  const { moved, of } = movedCells(before, now, area);
  return moved >= Math.max(leastCells, of * leastShare);
}

export function hasChanged(settled: Thumb | null, now: Thumb, area: Area | null = null): boolean {
  return settled !== null && movedCells(settled, now, area).moved >= leastChanged;
}
