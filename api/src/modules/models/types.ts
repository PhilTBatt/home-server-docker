import { cappedText } from "../../capped.js";

export const modelSources = ["printables", "thingiverse", "makerworld"] as const;
export type ModelSource = (typeof modelSources)[number];
export type ModelPicture = { host: string; path: string };
export type ModelResult = { ref: string; source: ModelSource; title: string; author: string | null; licence: string; likes: number | null; downloads: number | null; minutes: number | null; grams: number | null; picture: string | null; link: string };
export type ModelDetails = ModelResult & { about: string | null; licenceMeans: string | null; makes: number | null; pieces: number | null; pictures: string[]; files: number | null };
export type ModelRead = Omit<ModelResult, "picture"> & { image: ModelPicture | null };
export type ModelDetailsRead = Omit<ModelDetails, "picture" | "pictures"> & { image: ModelPicture | null; images: ModelPicture[] };
export type SourceWhy = "blocked" | "odd" | "failed" | "busy" | "refused";

export const modelRefPattern = /^(printables|thingiverse)-[1-9]\d{0,11}$/;
export const modelResultsMost = 12;
export const modelPicturesMost = 6;
export const modelCallMs = 8_000;
export const modelReplyMost = 512 * 1024;
export const modelGapMs = 2_000;
export const modelCacheMs = 10 * 60_000;
export const modelCacheMost = 40;
export const modelAgent = "HomeHub/1.0 (a home server's model search for one household; caches results and asks slowly)";

export class ModelSourceFailed extends Error {
  kind: SourceWhy;

  constructor(kind: SourceWhy, message: string) {
    super(message);
    this.name = "ModelSourceFailed";
    this.kind = kind;
  }
}

export function pictureOf(address: unknown, hosts: readonly string[]): ModelPicture | null {
  if (typeof address !== "string" || address.length > 400) return null;
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || !hosts.includes(url.hostname)) return null;
  return picturePath(url.hostname, url.pathname);
}

export function picturePath(host: string, path: unknown): ModelPicture | null {
  if (typeof path !== "string") return null;
  const whole = path.startsWith("/") ? path : `/${path}`;
  if (whole.length > 300 || !/^\/[A-Za-z0-9._~/-]+$/.test(whole) || whole.includes("..") || whole.includes("//")) return null;
  return { host, path: whole };
}

export function cached<T>(most: number, keepMs: number, now: () => number): { get(key: string): T | null; set(key: string, value: T): void; clear(): void } {
  const kept = new Map<string, { at: number; value: T }>();
  return {
    get(key) {
      const found = kept.get(key);
      if (found === undefined) return null;
      if (now() - found.at > keepMs) {
        kept.delete(key);
        return null;
      }
      return found.value;
    },
    set(key, value) {
      kept.delete(key);
      kept.set(key, { at: now(), value });
      while (kept.size > most) kept.delete(kept.keys().next().value as string);
    },
    clear: () => kept.clear(),
  };
}

export async function askSource(who: string, fetcher: typeof fetch, url: string, init: { method: string; headers: Record<string, string>; body?: string }, ms = modelCallMs): Promise<{ status: number; type: string; text: string; challenged: boolean }> {
  let response: Response;
  try {
    response = await fetcher(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ms) });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
    if (cause.includes("redirect")) throw new ModelSourceFailed("failed", `${who} answered with a redirect, which isn't followed`);
    throw new ModelSourceFailed("failed", name === "TimeoutError" || name === "AbortError" ? `${who} didn't answer within ${ms / 1000} seconds` : `The hub couldn't reach ${who}`);
  }
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const challenged = response.headers.get("cf-mitigated") !== null;
  let text: string;
  try {
    text = await cappedText(response, modelReplyMost);
  } catch {
    throw new ModelSourceFailed("odd", `${who}'s reply was too big or stopped part way, so it wasn't read`);
  }
  return { status: response.status, type, text, challenged };
}
