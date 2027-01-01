import { useId } from "preact/hooks";
import type { Circuit } from "../model.js";
import { boardBox, contentBox, offBoardSpots, pitch, workBox, type Box } from "../geometry.js";
import { BoardLayer, order, WireShape } from "./board-view.js";
import { PartShape } from "./part-shapes.js";

const leastWide = 15 * pitch;

export function pictureBox(circuit: Circuit): Box {
  const content = contentBox(circuit);
  if (content === null) return workBox(circuit.board);
  const board = boardBox(circuit.board);
  const wide = Math.max(leastWide, content.width + 2 * pitch);
  const tall = Math.max(wide * 0.62, content.height + pitch);
  const middle = content.x + content.width / 2;
  const x = wide >= board.width ? middle - wide / 2 : Math.min(Math.max(middle - wide / 2, Math.min(board.x, content.x - pitch)), Math.max(board.x + board.width, content.x + content.width + pitch) - wide);
  return { x, y: content.y + content.height / 2 - tall / 2, width: wide, height: tall };
}

export function BoardPicture({ circuit }: { circuit: Circuit }) {
  const id = useId();
  const box = pictureBox(circuit);
  const spots = offBoardSpots(circuit);
  const parts = [...circuit.parts].sort((left, right) => order(left) - order(right));
  return (
    <svg class="cs-picture" viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <BoardLayer board={circuit.board} holes={`${id}-holes`} />
      {parts.map((part) => (
        <PartShape key={part.id} part={part} spot={spots.get(part.id)} />
      ))}
      {circuit.wires.map((wire) => (
        <WireShape key={wire.id} wire={wire} />
      ))}
    </svg>
  );
}
