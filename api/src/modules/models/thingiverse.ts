import { PoliteBusy, type Polite } from "./polite.js";
import { licenceChip, licenceMeans, modelAboutMost, modelAuthorMost, modelCount, modelNumberId, modelText, modelTitle } from "./text.js";
import { askSource, cached, modelAgent, modelCacheMost, modelCacheMs, modelResultsMost, ModelSourceFailed, pictureOf, type ModelDetailsRead, type ModelRead } from "./types.js";

export const thingiverseBase = "https://api.thingiverse.com";
export const thingiverseMediaHosts: readonly string[] = ["cdn.thingiverse.com"];
export const thingiverseOdd = "Thingiverse didn't answer in a way the hub understands";
export const thingiverseBlocked = "Thingiverse put a bot check in front of its API, so the hub leaves it alone";
export const thingiverseRefused = "Thingiverse refused the hub's token: check THINGIVERSE_TOKEN";
export const thingiverseBusy = "Too many Thingiverse questions are waiting, so this one wasn't asked";
export const thingiverseBlockedMs = 60 * 60_000;

export type Thingiverse = { search(query: string): Promise<ModelRead[]>; details(id: string): Promise<ModelDetailsRead>; forget(): void };
export type ThingiverseOptions = { token: string; fetcher?: typeof fetch; polite: Polite; now?: () => number; log?: (facts: Record<string, string | number>) => void };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function thingiverseLink(id: string): string {
  return `https://www.thingiverse.com/thing:${id}`;
}

export function thingiverseModel(value: unknown): ModelRead | null {
  if (!isObject(value)) return null;
  const id = modelNumberId(value.id);
  const title = modelTitle(value.name);
  if (id === null || title === null) return null;
  const creator = isObject(value.creator) ? value.creator : {};
  return {
    ref: `thingiverse-${id}`,
    source: "thingiverse",
    title,
    author: modelText(creator.name, modelAuthorMost) ?? modelText(creator.public_name, modelAuthorMost),
    licence: licenceChip(value.license),
    likes: modelCount(value.like_count),
    downloads: modelCount(value.download_count),
    minutes: null,
    grams: null,
    image: pictureOf(value.preview_image, thingiverseMediaHosts) ?? pictureOf(value.thumbnail, thingiverseMediaHosts),
    link: thingiverseLink(id),
  };
}

export function thingiverseFound(body: unknown): ModelRead[] | null {
  const hits = Array.isArray(body) ? body : isObject(body) && Array.isArray(body.hits) ? body.hits : null;
  if (hits === null) return null;
  const found: ModelRead[] = [];
  for (const one of hits.slice(0, 60)) {
    const model = thingiverseModel(one);
    if (model !== null && !found.some((other) => other.ref === model.ref)) found.push(model);
    if (found.length >= modelResultsMost) break;
  }
  return hits.length > 0 && found.length === 0 ? null : found;
}

export function thingiverseDetail(body: unknown, id: string): ModelDetailsRead | null {
  const model = thingiverseModel(body);
  if (model === null || model.ref !== `thingiverse-${id}` || !isObject(body)) return null;
  return { ...model, about: modelText(body.description, modelAboutMost), licenceMeans: licenceMeans(model.licence), makes: modelCount(body.make_count), pieces: null, files: modelCount(body.file_count), images: model.image === null ? [] : [model.image] };
}

export function createThingiverse(options: ThingiverseOptions): Thingiverse {
  const fetcher = options.fetcher ?? ((...sent: Parameters<typeof fetch>) => fetch(...sent));
  const now = options.now ?? Date.now;
  const searches = cached<ModelRead[]>(modelCacheMost, modelCacheMs, now);
  const detailed = cached<ModelDetailsRead>(modelCacheMost, modelCacheMs, now);
  let blockedAt: number | null = null;
  let forgotten = 0;
  const ask = async <T>(path: string, read: (body: unknown) => T | null): Promise<T> => {
    if (blockedAt !== null && now() - blockedAt < thingiverseBlockedMs) throw new ModelSourceFailed("blocked", thingiverseBlocked);
    let reply: Awaited<ReturnType<typeof askSource>>;
    try {
      reply = await options.polite.run(() => askSource("Thingiverse", fetcher, `${thingiverseBase}${path}`, { method: "GET", headers: { accept: "application/json", authorization: `Bearer ${options.token}`, "user-agent": modelAgent } }));
    } catch (error) {
      if (error instanceof PoliteBusy) throw new ModelSourceFailed("busy", thingiverseBusy);
      throw error;
    }
    if (reply.challenged || reply.type === "text/html" || ((reply.status === 403 || reply.status === 503) && reply.type !== "application/json")) {
      blockedAt = now();
      options.log?.({ event: "blocked", status: reply.status });
      throw new ModelSourceFailed("blocked", thingiverseBlocked);
    }
    if (reply.status === 401 || reply.status === 403) throw new ModelSourceFailed("refused", thingiverseRefused);
    if (reply.status !== 200) throw new ModelSourceFailed("failed", `Thingiverse replied ${reply.status}`);
    let body: unknown;
    try {
      body = JSON.parse(reply.text);
    } catch {
      throw new ModelSourceFailed("odd", thingiverseOdd);
    }
    const value = read(body);
    if (value === null) throw new ModelSourceFailed("odd", thingiverseOdd);
    blockedAt = null;
    return value;
  };
  return {
    async search(query) {
      const key = query.toLowerCase();
      const held = searches.get(key);
      if (held !== null) return held;
      const before = forgotten;
      const found = await ask(`/search/${encodeURIComponent(query)}/?type=things&sort=relevant&page=1&per_page=${modelResultsMost}`, thingiverseFound);
      if (before === forgotten) searches.set(key, found);
      options.log?.({ event: "searched", found: found.length });
      return found;
    },
    async details(id) {
      const held = detailed.get(id);
      if (held !== null) return held;
      const before = forgotten;
      const found = await ask(`/things/${id}`, (body) => thingiverseDetail(body, id));
      if (before === forgotten) detailed.set(id, found);
      return found;
    },
    forget() {
      forgotten += 1;
      searches.clear();
      detailed.clear();
    },
  };
}
