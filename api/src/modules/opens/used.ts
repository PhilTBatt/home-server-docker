import { openPageNames } from "./ids.js";
import type { OpenCounts } from "./opens.js";

export const notMostUsed: readonly string[] = ["home"];

function times(count: number): string {
  return count === 1 ? "once" : count === 2 ? "twice" : `${count} times`;
}

function most(counts: OpenCounts, names: Readonly<Record<string, string>>): { name: string; count: number } | null {
  const found = Object.entries(counts)
    .filter(([id, count]) => Object.hasOwn(names, id) && !notMostUsed.includes(id) && count > 0)
    .sort(([a, one], [b, other]) => other - one || (names[a] < names[b] ? -1 : names[a] > names[b] ? 1 : 0))[0];
  return found === undefined ? null : { name: names[found[0]].replace(/[?!.]+$/, ""), count: found[1] };
}

export function usedLine(counts: OpenCounts, wallTitles: Readonly<Record<string, string>>): string | null {
  const phone = most(counts, openPageNames);
  const wall = most(counts, wallTitles);
  const parts = [phone === null ? null : `${phone.name} in the app, ${times(phone.count)}`, wall === null ? null : `${wall.name} on the wall, ${times(wall.count)}`].filter((part): part is string => part !== null);
  return parts.length === 0 ? null : `What you used most: ${parts.join(", and ")}.`;
}
