import { pageShownMs } from "../wall/pages.js";
import type { CircuitPage, PageHolder } from "../wall/circuit.js";
import type { Walk, WalkView } from "./walk.js";

export type GuidePage = CircuitPage & { guide: { step: number; of: number; say: string; done: string; show: WalkView["show"]["kind"]; flash: WalkView["flash"]; key: number } };

export function guidePage(walk: Walk, desk: PageHolder | undefined, at: number): GuidePage | null {
  const open = walk.open();
  if (open === null || walk.place()?.source.what !== "walk") return null;
  if (desk?.view?.(at).page?.id === "circuit") desk.keepPage?.("circuit", at, at + pageShownMs);
  return { kind: "circuit", guest: false, name: open.title, circuit: walk.circuit(), frame: null, running: false, heard: null, guide: { step: open.step, of: open.of, say: open.say, done: open.done, show: open.show.kind, flash: open.flash, key: open.key } };
}
