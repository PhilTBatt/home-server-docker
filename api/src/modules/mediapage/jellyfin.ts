import { askJson, isObject, mediaCallMs as networkCallMs, SourceFailed } from "./ask.js";
import type { Ask, NewItem, Playing, Poster } from "./types.js";
import { smallPosterHeight } from "./settings.js";
import { unseenCharacters } from "../../unseen.js";

export type { NewItem, Playing } from "./types.js";

export type JellyfinAsk = Ask & { url: string; key: string };

export const newestMost = 12;
export const newestAsked = 100;
export const newestMore = 500;
export const playingMost = 4;
export const sessionsActiveSeconds = 960;
export const nameMost = 80;
export const whoMost = 40;
export const posterMostBytes = 2 * 1024 * 1024;
export const posterHeight = 720;
export const posterTypes = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"] as const;

const breaks = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

export function tidy(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.slice(0, 4096).replace(breaks, " ").replace(unseenCharacters, "").replace(/\s+/g, " ").trim();
  if (text === "") return null;
  if (text.length <= most) return text;
  const end = /[\ud800-\udbff]/.test(text[most - 1]) ? most - 1 : most;
  return text.slice(0, end).trimEnd();
}

export function jellyfinRefused(status: number): string {
  if (status === 401 || status === 403) return `Jellyfin refused the hub's key (${status}): check JELLYFIN_API_KEY`;
  return `Jellyfin replied ${status}`;
}

function usableKey(key: string): string {
  if (typeof key !== "string" || !/^[\x21-\x7e]{1,200}$/.test(key) || key.includes('"') || key.includes("\\")) throw new SourceFailed("JELLYFIN_API_KEY isn't a usable key");
  return key;
}

function headersOf(key: string, accept: string): Record<string, string> {
  return { authorization: `MediaBrowser Token="${usableKey(key)}"`, accept };
}

function baseOf(url: string): string {
  return url.replace(/\/+$/, "");
}

export function itemIdOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.toLowerCase();
  if (/^[0-9a-f]{32}$/.test(id)) return id;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) return id.replaceAll("-", "");
  return null;
}

function count(value: unknown, most: number): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= most ? value : null;
}

function yearOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1870 && value <= 2200 ? value : null;
}

function dateOf(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40 || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) return null;
  const at = Date.parse(value);
  if (!Number.isFinite(at)) return null;
  const year = new Date(at).getUTCFullYear();
  return year >= 1970 && year <= 2200 ? new Date(at).toISOString() : null;
}

function kindOf(value: unknown): NewItem["kind"] {
  if (value === "Movie") return "film";
  if (value === "Episode") return "episode";
  if (value === "Series") return "series";
  return "other";
}

function hasPrimary(item: Record<string, unknown>): boolean {
  return isObject(item.ImageTags) && typeof item.ImageTags.Primary === "string" && item.ImageTags.Primary !== "";
}

export function posterOf(item: Record<string, unknown>): Poster {
  if (item.Type === "Episode" || item.Type === "Season") {
    const series = itemIdOf(item.SeriesId);
    if (series !== null && typeof item.SeriesPrimaryImageTag === "string" && item.SeriesPrimaryImageTag !== "") return `jellyfin-item-${series}`;
  }
  const own = itemIdOf(item.Id);
  return own !== null && hasPrimary(item) ? `jellyfin-item-${own}` : null;
}

function minutesOf(ticks: unknown): number | null {
  return typeof ticks === "number" && Number.isFinite(ticks) && ticks > 0 && ticks < 1e15 ? Math.max(1, Math.round(ticks / 600_000_000)) : null;
}

function tmdbOf(ids: unknown): number | null {
  const id = isObject(ids) ? ids.Tmdb : null;
  return typeof id === "string" && /^[1-9]\d{0,8}$/.test(id) ? Number(id) : null;
}

export function newItemOf(value: unknown): NewItem | null {
  if (!isObject(value)) return null;
  const title = tidy(value.Name, nameMost);
  if (title === null) return null;
  const kind = kindOf(value.Type);
  const episodic = kind === "episode";
  return {
    title,
    kind,
    series: episodic ? tidy(value.SeriesName, nameMost) : null,
    season: episodic ? count(value.ParentIndexNumber, 9999) : null,
    episode: episodic ? count(value.IndexNumber, 99999) : null,
    year: yearOf(value.ProductionYear),
    addedAt: dateOf(value.DateCreated),
    poster: posterOf(value),
    minutes: minutesOf(value.RunTimeTicks),
    tmdb: kind === "film" ? tmdbOf(value.ProviderIds) : null,
  };
}

function progressOf(state: Record<string, unknown>, item: Record<string, unknown>): number | null {
  const at = state.PositionTicks;
  const length = item.RunTimeTicks;
  if (typeof at !== "number" || typeof length !== "number" || !Number.isFinite(at) || !Number.isFinite(length) || at < 0 || length <= 0) return null;
  return Math.min(1, Math.round((at / length) * 1000) / 1000);
}

export function playingOf(value: unknown): Playing | null {
  if (!isObject(value) || !isObject(value.NowPlayingItem)) return null;
  const item = value.NowPlayingItem;
  const title = tidy(item.Name, nameMost);
  if (title === null) return null;
  const state = isObject(value.PlayState) ? value.PlayState : {};
  return {
    title,
    series: item.Type === "Episode" ? tidy(item.SeriesName, nameMost) : null,
    who: tidy(value.UserName, whoMost),
    device: tidy(value.DeviceName, whoMost) ?? tidy(value.Client, whoMost),
    progress: progressOf(state, item),
    paused: state.IsPaused === true,
    poster: posterOf(item),
  };
}

export function newestUrl(base: string, from = 0): string {
  const query = new URLSearchParams({
    SortBy: "DateCreated",
    SortOrder: "Descending",
    IncludeItemTypes: "Movie,Episode",
    ExcludeLocationTypes: "Virtual",
    Recursive: "true",
    Fields: "DateCreated,ProviderIds",
    EnableImageTypes: "Primary",
    ImageTypeLimit: "1",
    EnableUserData: "false",
    EnableTotalRecordCount: "false",
    Limit: String(from === 0 ? newestAsked : newestMore),
    ...(from === 0 ? {} : { StartIndex: String(from) }),
  });
  return `${baseOf(base)}/Items?${query.toString()}`;
}

export function sessionsUrl(base: string): string {
  return `${baseOf(base)}/Sessions?${new URLSearchParams({ ActiveWithinSeconds: String(sessionsActiveSeconds) }).toString()}`;
}

function foldedNewest(items: readonly unknown[]): NewItem[] {
  const read = items.flatMap((value) => {
    const item = newItemOf(value);
    return item === null ? [] : [{ item, series: item.kind === "episode" && isObject(value) ? itemIdOf(value.SeriesId) : null }];
  });
  read.sort((a, b) => (b.item.addedAt === null ? 0 : Date.parse(b.item.addedAt)) - (a.item.addedAt === null ? 0 : Date.parse(a.item.addedAt)));
  const seriesSeen = new Set<string>();
  return read.flatMap(({ item, series }) => {
    if (series === null) return [item];
    if (seriesSeen.has(series)) return [];
    seriesSeen.add(series);
    return [item];
  });
}

export async function readJellyfin(o: JellyfinAsk): Promise<{ newest: NewItem[]; playing: Playing[] }> {
  const headers = headersOf(o.key, "application/json");
  const [items, sessions] = await Promise.all([
    askJson(newestUrl(o.url), { headers }, "Jellyfin", jellyfinRefused, o),
    askJson(sessionsUrl(o.url), { headers }, "Jellyfin", jellyfinRefused, o),
  ]);
  if (!isObject(items) || !Array.isArray(items.Items)) throw new SourceFailed("Jellyfin's newest items weren't what the hub expected");
  if (!Array.isArray(sessions)) throw new SourceFailed("Jellyfin's sessions weren't what the hub expected");
  let newest = foldedNewest(items.Items.slice(0, newestAsked));
  if (newest.length < newestMost && items.Items.length >= newestAsked) {
    const more = await askJson(newestUrl(o.url, newestAsked), { headers }, "Jellyfin", jellyfinRefused, o).catch(() => null);
    if (isObject(more) && Array.isArray(more.Items)) newest = foldedNewest([...items.Items.slice(0, newestAsked), ...more.Items.slice(0, newestMore)]);
  }
  const playing = sessions.slice(0, 200).map(playingOf).filter((one): one is Playing => one !== null);
  playing.sort((a, b) => Number(a.paused) - Number(b.paused));
  return { newest: newest.slice(0, newestMost), playing: playing.slice(0, playingMost) };
}

function posterFailed(error: unknown): SourceFailed {
  if (error instanceof SourceFailed) return error;
  const name = error instanceof Error ? error.name : "";
  if (name === "TimeoutError" || name === "AbortError") return new SourceFailed(`Jellyfin didn't answer within ${networkCallMs / 1000} seconds`);
  const cause = error instanceof Error && error.cause instanceof Error ? error.cause.message : "";
  if (cause.includes("redirect")) return new SourceFailed("Jellyfin answered with a redirect, which isn't followed");
  return new SourceFailed("couldn't reach Jellyfin");
}

export function posterTypeOf(value: string | null): string | null {
  const type = (value ?? "").split(";")[0].trim().toLowerCase();
  return (posterTypes as readonly string[]).includes(type) ? type : null;
}

export async function jellyfinPoster(o: JellyfinAsk & { itemId: string; size?: "small" }): Promise<{ type: string; body: Uint8Array }> {
  const id = typeof o.itemId === "string" && /^[0-9a-f]{32}$/.test(o.itemId) ? o.itemId : null;
  if (id === null) throw new SourceFailed("that isn't a Jellyfin poster", 404);
  const headers = headersOf(o.key, "image/*");
  const fetcher = o.fetcher ?? fetch;
  const url = `${baseOf(o.url)}/Items/${id}/Images/Primary?${new URLSearchParams({ maxHeight: String(o.size === "small" ? smallPosterHeight : posterHeight), quality: "90" }).toString()}`;
  try {
    const response = await fetcher(url, { headers, redirect: "error", signal: AbortSignal.timeout(networkCallMs) });
    if (!response.ok) {
      await response.body?.cancel().catch(() => undefined);
      throw new SourceFailed(response.status === 404 ? "Jellyfin has no poster for that item" : jellyfinRefused(response.status), response.status);
    }
    const type = posterTypeOf(response.headers.get("content-type"));
    if (type === null || Number(response.headers.get("content-length") ?? "0") > posterMostBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new SourceFailed(type === null ? "Jellyfin's poster wasn't a picture" : "Jellyfin's poster was too big");
    }
    if (response.body === null) throw new SourceFailed("Jellyfin's poster was empty");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > posterMostBytes) {
        await reader.cancel().catch(() => undefined);
        throw new SourceFailed("Jellyfin's poster was too big");
      }
      chunks.push(value);
    }
    if (size === 0) throw new SourceFailed("Jellyfin's poster was empty");
    return { type, body: new Uint8Array(Buffer.concat(chunks)) };
  } catch (error) {
    throw posterFailed(error);
  }
}
