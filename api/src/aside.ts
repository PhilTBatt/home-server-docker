import { lstat } from "node:fs/promises";

export const asideShownMs = 30 * 86_400_000;

export async function asideAt(file: string, now = Date.now()): Promise<string | null> {
  const found = await lstat(`${file}.bad`).catch(() => null);
  if (found === null || !found.isFile() || found.size === 0 || found.ctimeMs <= now - asideShownMs) return null;
  return new Date(found.ctimeMs).toISOString();
}

export function withAside(at: string | null | undefined): { aside?: string } {
  return at === null || at === undefined ? {} : { aside: at };
}
