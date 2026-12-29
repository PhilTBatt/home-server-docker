export const doneMost = 100;

export function readDone(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const done: string[] = [];
  for (const one of value as unknown[]) if (typeof one === "string" && /^[a-z0-9-]{1,32}$/.test(one) && !done.includes(one)) done.push(one);
  return done.slice(0, doneMost);
}
