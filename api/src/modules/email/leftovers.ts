import { readdir, rm } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

export async function removeWith(file: string): Promise<void> {
  const names = await readdir(dirname(file)).catch(() => [] as string[]);
  for (const name of names) if (name === basename(file) || name.startsWith(`${basename(file)}.`)) await rm(join(dirname(file), name), { force: true });
}

export async function removeSaving(folder: string): Promise<void> {
  const names = await readdir(folder).catch(() => [] as string[]);
  for (const name of names) if (name.endsWith(".saving")) await rm(join(folder, name), { force: true }).catch(() => undefined);
}
