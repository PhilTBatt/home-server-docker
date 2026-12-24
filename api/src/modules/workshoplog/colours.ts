import type { PrintItem } from "../printlist/printlist.js";
import type { LogEntry } from "./log.js";

export function modelColours(entries: readonly LogEntry[], items: readonly PrintItem[]): Map<string, string> {
  const listed = new Map(items.flatMap((item) => (item.model === null ? [] : [[item.id, item.model.id] as const])));
  const colours = new Map<string, string>();
  for (const entry of [...entries].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const hex = entry.print?.filament.hex ?? null;
    const model = entry.model === null ? undefined : entry.model.kind === "library" ? entry.model.id : listed.get(entry.model.id);
    if (hex !== null && model !== undefined && !colours.has(model)) colours.set(model, hex.toLowerCase());
  }
  return colours;
}
