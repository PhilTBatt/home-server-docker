import type { FlatBoard } from "../flat.js";
import { cornersOf } from "../session.js";

const wide = 232;
const high = 104;
const gap = 14;

export function cornerAt(board: FlatBoard, index: number): { x: number; y: number } {
  const hole = cornersOf(board)[index] ?? "j1";
  return { x: hole.slice(1) === "1" ? 26 : wide - 26, y: hole.startsWith("j") ? 28 : high - 28 };
}

export function CornerPicture({ board, index }: { board: FlatBoard; index: number }) {
  const last = board === "half" ? 30 : 63;
  const columns = 13;
  const across = (column: number): number => 26 + (column * (wide - 52)) / (columns - 1);
  const rows = [28, 34, 40, high - 40, high - 34, high - 28];
  const at = cornerAt(board, index);
  return (
    <svg class="bc-corner" viewBox={`0 0 ${wide} ${high}`} role="img" aria-label={`Where ${cornersOf(board)[index]} is on the board`}>
      <rect x="4" y="4" width={wide - 8} height={high - 8} rx="6" fill="#eef1f4" />
      <path d={`M12 ${gap + 5}H${wide - 12}M12 ${high - 7}H${wide - 12}`} stroke="#d9382e" stroke-width="1.4" />
      <path d={`M12 ${gap - 2}H${wide - 12}M12 ${high - 14}H${wide - 12}`} stroke="#2f6fe0" stroke-width="1.4" />
      <rect x="10" y={high / 2 - 2.5} width={wide - 20} height="5" fill="#c9d0d7" />
      <g fill="#7c858f">{rows.flatMap((y) => Array.from({ length: columns }, (_, column) => <circle key={`${y}-${column}`} cx={across(column)} cy={y} r="1.7" />))}</g>
      <g class="bc-corner-words" fill="#30343a">
        <text x="8" y="34">j</text>
        <text x="8" y={high - 22}>a</text>
        <text x="26" y={high / 2 + 6} text-anchor="middle">1</text>
        <text x={wide - 26} y={high / 2 + 6} text-anchor="middle">{last}</text>
      </g>
      <circle class="bc-corner-ring" cx={at.x} cy={at.y} r="9" fill="none" stroke="#e2611f" stroke-width="3.4" />
    </svg>
  );
}
