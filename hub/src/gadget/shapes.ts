import { partNames, sizeOf, type Gadget, type PartId } from "./format.js";

export type Source = { title: string; url: string };
export type Opening = { shape: "window"; size: [number, number]; at: [number, number] } | { shape: "round"; d: number; at: [number, number] } | { shape: "slots"; size: [number, number]; at: [number, number] };
export type Body = { name: string; size: [number, number, number]; where: "face" | "on-face" | "wall"; opening: Opening | null; tail: { wide: number; thick: number } | null };

export const picoSize = [51, 21, 1] as const;
export const boardThick = 1.6;

export const sources: Readonly<Record<PartId, Source>> = {
  keypad: { title: "Parallax: 4x4 matrix membrane keypad", url: "https://www.ece.nus.edu.sg/ee3032/html/Common/4x4MembraneKeypad.pdf" },
  oled: { title: "0.96 inch OLED panel datasheet: its lit part is 21.7 by 10.9 mm", url: "https://cdn.shopify.com/s/files/1/0264/7629/files/DM-OLED096-624panel_Datasheet.pdf" },
  dial: { title: "Soldered: rotary encoder board, 38 by 38 mm", url: "https://docs.soldered.com/rotary-encoder/hardware/" },
  dialtwo: { title: "Soldered: rotary encoder board, 38 by 38 mm", url: "https://docs.soldered.com/rotary-encoder/hardware/" },
  air: { title: "The room box's own case, 27 by 20 mm", url: "/circuits/boards/cases/room-box.scad" },
  light: { title: "The room box's own case, 16.6 by 16.5 mm", url: "/circuits/boards/cases/room-box.scad" },
  door: { title: "Any two-wire door contact", url: "" },
};

export function bodyOf(gadget: Pick<Gadget, "sizes">, id: PartId): Body {
  const by = (size: string): number => sizeOf(gadget, id, size);
  const name = partNames[id];
  if (id === "keypad") return { name, size: [by("wide"), by("deep"), 1], where: "on-face", opening: null, tail: { wide: by("tail"), thick: 3.5 } };
  if (id === "oled") return { name, size: [by("wide"), by("deep"), by("thick")], where: "face", opening: { shape: "window", size: [by("window_wide"), by("window_deep")], at: [by("right"), by("up")] }, tail: null };
  if (id === "dial" || id === "dialtwo") return { name, size: [by("wide"), by("deep"), by("thick") + boardThick], where: "face", opening: { shape: "round", d: by("hole"), at: [by("right"), by("up")] }, tail: null };
  if (id === "air") return { name, size: [by("wide"), by("deep"), by("thick")], where: "face", opening: { shape: "slots", size: [Math.max(6, by("wide") - 8), Math.max(5, by("deep") - 6)], at: [0, 0] }, tail: null };
  if (id === "light") return { name, size: [by("wide"), by("deep"), by("thick")], where: "face", opening: { shape: "round", d: by("hole"), at: [0, 0] }, tail: null };
  return { name, size: [by("cable"), by("cable"), 0], where: "wall", opening: { shape: "round", d: by("cable"), at: [0, 0] }, tail: null };
}
