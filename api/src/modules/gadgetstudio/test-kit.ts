import type { Caller } from "../../caller.js";
import type { Gadget, PartId } from "./format.js";

export const hubPage = "https://hub.home";
export const callers: readonly Caller[] = ["login", "hub", "jarvis", "wall", "deckbuilder", "location", "board", "gadget", "none"];

export function ids(): () => string {
  let n = 0;
  return () => (++n).toString(16).padStart(8, "0");
}

export function example(name = "Example pad", parts: PartId[] = ["keypad", "oled"]): Gadget {
  return { v: 1, name, board: "auto", first: "vcc", parts, sizes: { keypad: { wide: 70 } }, copies: { circuit: { id: "0000000a", rev: 2 } } };
}
