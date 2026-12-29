import type { Gadget, GadgetKind } from "./gadgets.js";
import { isPicoKind } from "./pico.js";
import type { Presses } from "./presses.js";
import type { UpdateView } from "./update.js";

export const onForMs = 90_000;
export type LiveGadget = { id: string; name: string; kind: GadgetKind; on: boolean | null; heardAt: string | null; setUp: boolean; update: boolean };

export function liveGadget(gadget: Gadget, presses: Pick<Presses, "heard" | "padsOf">, update: UpdateView | undefined, now: number): LiveGadget {
  const heardAt = [presses.heard(gadget.id).heardAt, update?.heardAt ?? null].filter((at) => at !== null).sort().at(-1) ?? null;
  const pads = presses.padsOf(gadget);
  const here = pads === null ? heardAt !== null && now - Date.parse(heardAt) < onForMs : pads.plugged > 0;
  return { id: gadget.id, name: gadget.name, kind: gadget.kind, on: here ? true : heardAt === null ? null : false, heardAt, setUp: !isPicoKind(gadget.kind) || gadget.tokenAt !== gadget.addedAt, update: update?.ready === true };
}
