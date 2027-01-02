export const mostMemoryBytes = 16_384;
export const mostDiskBytes = 16_384;
export const mostApps = 60;
export const mostFolders = 100;
export const keepMs = 24 * 60 * 60_000;
export const aheadMs = 5 * 60_000;

export const containerName = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
export const folderId = /^[a-z0-9][a-z0-9_.-]{0,63}$/;
const missedName = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

export type MemoryUse = { at: string; apps: { name: string; bytes: number }[] };
export type DiskFolder = { id: string; bytes: number; whole: boolean };
export type DiskUse = { at: string; images: number | null; oldImages: number | null; buildLeftovers: number | null; volumes: number | null; folders: DiskFolder[]; missed: string[] };

function objectIn(text: string, most: number): Record<string, unknown> | null {
  if (Buffer.byteLength(text) > most) return null;
  try {
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function lately(at: unknown, now: Date): at is string {
  if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(at)) return false;
  const age = now.getTime() - Date.parse(at);
  return age <= keepMs && age >= -aheadMs;
}

function isSize(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function rowsOf(value: unknown, most: number): Record<string, unknown>[] | null {
  if (!Array.isArray(value) || value.length > most) return null;
  return value.every((one) => typeof one === "object" && one !== null && !Array.isArray(one)) ? value : null;
}

export function readMemoryUse(text: string, now: Date): MemoryUse | null {
  const found = objectIn(text, mostMemoryBytes);
  if (found === null || !lately(found.at, now)) return null;
  const rows = rowsOf(found.apps, mostApps);
  if (rows === null || rows.length === 0) return null;
  const apps = rows.flatMap(({ name, bytes }) => (typeof name === "string" && containerName.test(name) && isSize(bytes) ? [{ name, bytes }] : []));
  return apps.length === rows.length && new Set(apps.map((app) => app.name)).size === apps.length ? { at: found.at, apps } : null;
}

export function readDiskUse(text: string, now: Date): DiskUse | null {
  const found = objectIn(text, mostDiskBytes);
  if (found === null || !lately(found.at, now)) return null;
  const rows = rowsOf(found.folders, mostFolders);
  if (rows === null) return null;
  const folders = rows.flatMap(({ id, bytes, whole }) => (typeof id === "string" && folderId.test(id) && isSize(bytes) && typeof whole === "boolean" ? [{ id, bytes, whole }] : []));
  if (folders.length !== rows.length || new Set(folders.map((folder) => folder.id)).size !== folders.length) return null;
  const { images, oldImages, buildLeftovers, volumes, missed } = found;
  if (!Array.isArray(missed) || missed.length > mostFolders || !missed.every((one): one is string => typeof one === "string" && missedName.test(one))) return null;
  const known = (value: unknown): value is number | null => value === null || isSize(value);
  return known(images) && known(oldImages) && known(buildLeftovers) && known(volumes) ? { at: found.at, images, oldImages, buildLeftovers, volumes, folders, missed } : null;
}
