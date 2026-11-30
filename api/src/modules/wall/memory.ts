import { cut } from "./health.js";
import { mostTop, type MemoryUse } from "../memwatch/use.js";

export type MemoryPage = MemoryUse & { kind: "memory" };

export function memoryPage(use: MemoryUse): MemoryPage {
  return {
    kind: "memory",
    source: { state: use.source.state, why: use.source.why === null ? null : cut(use.source.why, 80) || null },
    memoryPct: use.memoryPct,
    swap: use.swap,
    swapState: use.swapState,
    top: use.top.slice(0, mostTop).map((one) => ({ name: cut(one.name, 40), memoryMB: one.memoryMB, pct: one.pct })),
    containers: use.containers,
    containersMB: use.containersMB,
    seenAt: use.seenAt,
  };
}
