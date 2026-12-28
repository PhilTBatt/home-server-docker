import { partNames, partsProblem, readGadget, sizeOf, measures, type BoardWish, type Gadget, type PartId, type Problem } from "./format.js";

export const shortcutPad: Gadget = { v: 1, name: "Shortcut pad", board: "auto", first: "vcc", parts: ["keypad", "oled"], sizes: { keypad: { wide: 70, deep: 78 }, oled: { wide: 28, deep: 22 } }, copies: {} };

export type Edit =
  | { do: "add"; id: PartId }
  | { do: "remove"; id: PartId }
  | { do: "size"; id: PartId; size: string; mm: number | null }
  | { do: "board"; board: BoardWish }
  | { do: "first"; first: Gadget["first"] }
  | { do: "name"; name: string };

export function started(name: string, parts: readonly PartId[]): { gadget: Gadget } | Problem {
  const known = Object.fromEntries(Object.entries(shortcutPad.sizes).filter(([id]) => parts.includes(id as PartId)));
  return readGadget({ v: 1, name, board: "auto", first: "vcc", parts: [...parts], sizes: known, copies: {} });
}

export function edited(gadget: Gadget, edit: Edit): { gadget: Gadget } | Problem {
  if (edit.do === "add") return readGadget({ ...gadget, parts: [...gadget.parts.filter((id) => id !== edit.id), edit.id] });
  if (edit.do === "remove") return readGadget({ ...gadget, parts: gadget.parts.filter((id) => id !== edit.id) });
  if (edit.do === "board") return readGadget({ ...gadget, board: edit.board });
  if (edit.do === "first") return readGadget({ ...gadget, first: edit.first });
  if (edit.do === "name") return readGadget({ ...gadget, name: edit.name });
  const { [edit.size]: _was, ...others } = gadget.sizes[edit.id] ?? {};
  return readGadget({ ...gadget, sizes: { ...gadget.sizes, [edit.id]: edit.mm === null ? others : { ...others, [edit.size]: edit.mm } } });
}

export function labelOf(edit: Edit): string {
  if (edit.do === "add") return `put the ${partNames[edit.id].toLowerCase()} in`;
  if (edit.do === "remove") return `took the ${partNames[edit.id].toLowerCase()} out`;
  if (edit.do === "size") return `the ${partNames[edit.id].toLowerCase()}'s size`;
  return edit.do === "board" ? "the breadboard" : edit.do === "first" ? "the screen's first pin" : "its name";
}

export const mergeOf = (edit: Edit): string | null => (edit.do === "size" ? `size:${edit.id}:${edit.size}` : null);

export function whyNot(gadget: Pick<Gadget, "parts">, id: PartId): string | null {
  return partsProblem([...gadget.parts, id]);
}

export function takingOut(gadget: Pick<Gadget, "parts">, id: PartId): string | null {
  return partsProblem(gadget.parts.filter((one) => one !== id));
}

export function guessedOf(gadget: Pick<Gadget, "sizes">, id: PartId): number {
  return measures[id].filter((one) => gadget.sizes[id]?.[one.size] === undefined).length;
}

export function sizeWords(gadget: Pick<Gadget, "sizes">, id: PartId): string {
  const guessed = guessedOf(gadget, id);
  const [first, second] = measures[id];
  const across = second === undefined || first === undefined ? "" : `${sizeOf(gadget, id, first.size)} × ${sizeOf(gadget, id, second.size)} mm. `;
  if (guessed === 0) return `${across}Measured.`;
  return `${across}${guessed === measures[id].length ? "Every size is a guess." : `${guessed} of ${measures[id].length} sizes ${guessed === 1 ? "is a guess" : "are guesses"}.`}`;
}
