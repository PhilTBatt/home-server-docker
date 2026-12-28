import file from "./lesson-boards.json";
import { readCircuit, type Circuit } from "./model.js";

const lessons = new Map(Object.entries(file.lessons));

export function boardAt(lesson: string, reached: number): Circuit | null {
  const kept = lessons.get(lesson);
  const board = kept?.boards[kept.at[reached] ?? -1];
  if (board === undefined) return null;
  const read = readCircuit({ ...board, code: file.codes[board.code] });
  return "problem" in read ? null : read.circuit;
}
