import { mkdir, readFile, rename } from "node:fs/promises";
import { dirname } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { BeszelRead } from "../beszel/types.js";
import { matchesContainer, seeing } from "../wall/container-states.js";
import { cityApps } from "./apps.js";

export const downsFile = "/data/apps-down.json";
export const downsEveryMs = 60_000;
export const mostBetweenMs = 5 * 60_000;
export type Downs = { look(): Promise<void>; since(id: string): string | null };
export type DownsLog = (facts: Record<string, number | string>, line: string) => void;

export function readDowns(text: string): Record<string, string> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
  const kept: Record<string, string> = {};
  for (const app of cityApps) {
    const at = (parsed as Record<string, unknown>)[app.id];
    if (at === undefined) continue;
    if (typeof at !== "string" || at.length > 30 || !Number.isFinite(Date.parse(at))) return null;
    kept[app.id] = new Date(at).toISOString();
  }
  return kept;
}

export function createDowns(options: { read: () => Promise<BeszelRead>; file?: string; now?: () => Date; log?: DownsLog }): Downs {
  const file = options.file ?? downsFile;
  const now = options.now ?? (() => new Date());
  let downs: Record<string, string> | null = null;
  let last: { at: number; running: Set<string> } | null = null;
  let busy: Promise<void> | null = null;
  let unsaved = false;

  const load = async (): Promise<Record<string, string>> => {
    const text = await readFile(file, "utf8").catch((error: NodeJS.ErrnoException) => (error.code === "ENOENT" ? "{}" : null));
    const read = text === null ? null : readDowns(text);
    if (read !== null) return read;
    options.log?.({ event: "bad file" }, "the file of when each app stopped couldn't be read, so it's kept as .bad and starts again");
    await rename(file, `${file}.bad`).catch(() => undefined);
    return {};
  };

  const once = async () => {
    downs ??= await load();
    const read = seeing(await options.read().catch(() => null));
    if (read === null || read.source.state !== "ok") return;
    const at = now();
    const running = new Set(cityApps.filter((app) => read.containers.some((container) => matchesContainer(app.id, container.name))).map((app) => app.id));
    const before = last !== null && at.getTime() - last.at <= mostBetweenMs ? last.running : null;
    const next: Record<string, string> = {};
    for (const app of cityApps) {
      if (running.has(app.id)) continue;
      if (before?.has(app.id) === true) next[app.id] = at.toISOString();
      else if (downs[app.id] !== undefined && last?.running.has(app.id) !== true) next[app.id] = downs[app.id];
    }
    last = { at: at.getTime(), running };
    if (!unsaved && JSON.stringify(next) === JSON.stringify(downs)) return;
    downs = next;
    unsaved = true;
    await mkdir(dirname(file), { recursive: true, mode: 0o700 });
    await saveAtomically(file, `${JSON.stringify(next)}\n`);
    unsaved = false;
  };

  return {
    look() {
      busy ??= once()
        .catch(() => options.log?.({ event: "not saved" }, "when an app stopped couldn't be saved"))
        .finally(() => {
          busy = null;
        });
      return busy;
    },
    since: (id) => downs?.[id] ?? null,
  };
}
