import type { JarvisDesk } from "../wall/jarvis.js";

export type BenchThing = "circuit" | "pc" | "model";
export const benchThings: readonly BenchThing[] = ["circuit", "pc", "model"];

export function benchedDesk(desk: JarvisDesk, show: (what: BenchThing) => void): JarvisDesk {
  return {
    ...desk,
    openPage(id, by, at, forMs, tab) {
      const seq = desk.openPage(id, by, at, forMs, tab);
      const open = desk.view(at).page;
      const thing = open?.id === "bench" ? benchThings.find((one) => one === open.what) : undefined;
      if (thing !== undefined) show(thing);
      return seq;
    },
  };
}
