import { knownSizes, measures, partNames, partsProblem, readGadget, sizeOf, type BoardWish, type Gadget, type PartId, type Problem } from "./format.js";

export const shortcutPad: Gadget = { v: 1, name: "Shortcut pad", board: "auto", first: "vcc", parts: ["keypad", "oled"], sizes: knownSizes, copies: {} };

export const robot: Gadget = { v: 1, name: "Two-wheeled robot", board: "auto", first: "vcc", parts: ["wheels", "phone"], sizes: {}, copies: {} };

export { started } from "./format.js";

export function freshNamed(gadget: Gadget, taken: readonly string[]): Gadget {
  let name = gadget.name;
  for (let next = 2; taken.includes(name); next += 1) name = `${gadget.name} ${next}`;
  return { ...gadget, name };
}

export type Edit =
  | { do: "add"; id: PartId }
  | { do: "remove"; id: PartId }
  | { do: "size"; id: PartId; size: string; mm: number | null }
  | { do: "sizes"; id: PartId; sizes: Readonly<Record<string, number>> }
  | { do: "board"; board: BoardWish }
  | { do: "first"; first: Gadget["first"] }
  | { do: "name"; name: string };

export function edited(gadget: Gadget, edit: Edit): { gadget: Gadget } | Problem {
  if (edit.do === "add") return readGadget({ ...gadget, parts: [...gadget.parts.filter((id) => id !== edit.id), edit.id] });
  if (edit.do === "remove") return readGadget({ ...gadget, parts: gadget.parts.filter((id) => id !== edit.id) });
  if (edit.do === "board") return readGadget({ ...gadget, board: edit.board });
  if (edit.do === "first") return readGadget({ ...gadget, first: edit.first });
  if (edit.do === "name") return readGadget({ ...gadget, name: edit.name });
  if (edit.do === "sizes") return readGadget({ ...gadget, sizes: { ...gadget.sizes, [edit.id]: { ...gadget.sizes[edit.id], ...edit.sizes } } });
  const { [edit.size]: _was, ...others } = gadget.sizes[edit.id] ?? {};
  return readGadget({ ...gadget, sizes: { ...gadget.sizes, [edit.id]: edit.mm === null ? others : { ...others, [edit.size]: edit.mm } } });
}

export function labelOf(edit: Edit): string {
  if (edit.do === "add") return `put the ${partNames[edit.id].toLowerCase()} in`;
  if (edit.do === "remove") return `took the ${partNames[edit.id].toLowerCase()} out`;
  if (edit.do === "size" || edit.do === "sizes") return edit.id === "wheels" ? "the wheels' size" : edit.id === "phone" ? "the phone's size" : `the ${partNames[edit.id].toLowerCase()}'s size`;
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
  const across = id === "wheels" ? `Wheels ${sizeOf(gadget, id, "wheel")} mm across. ` : second === undefined || first === undefined ? "" : `${sizeOf(gadget, id, first.size)} × ${sizeOf(gadget, id, second.size)} mm. `;
  if (guessed === 0) return `${across}Measured.`;
  return `${across}${guessed === measures[id].length ? "Every size is a guess." : `${guessed} of ${measures[id].length} sizes ${guessed === 1 ? "is a guess" : "are guesses"}.`}`;
}
