import { modelQuery, modelTitle } from "./text.js";
import type { ModelResult } from "./types.js";

export const makerWorldHost = "makerworld.com";
export const makerWorldLinksMost = 6;
export const makerWorldPath = /^\/(?:[a-z]{2}(?:-[A-Za-z]{2})?\/)?models\/([1-9]\d{0,11})(?:-[A-Za-z0-9-]{0,150})?\/?$/;

export function makerWorldSearch(query: string): string {
  return `https://${makerWorldHost}/en/search/models?keyword=${encodeURIComponent(query)}`;
}

export function makerWorldLink(value: unknown): { link: string; id: string } | null {
  if (typeof value !== "string" || value.length > 400 || !value.startsWith("https://")) return null;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.hostname !== makerWorldHost || url.port !== "" || url.username !== "" || url.password !== "") return null;
  const found = makerWorldPath.exec(url.pathname);
  if (found === null) return null;
  return { link: `https://${makerWorldHost}${url.pathname.replace(/\/$/, "")}`, id: found[1] };
}

export function makerWorldResults(value: unknown): ModelResult[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > makerWorldLinksMost * 4) return null;
  const results: ModelResult[] = [];
  for (const one of value) {
    if (typeof one !== "object" || one === null || Array.isArray(one)) return null;
    const { title, link, ...more } = one as Record<string, unknown>;
    if (Object.keys(more).length > 0) return null;
    const read = makerWorldLink(link);
    const words = modelTitle(title);
    if (read === null || words === null) continue;
    if (results.some((other) => other.link === read.link)) continue;
    results.push({ ref: `makerworld-${read.id}`, source: "makerworld", title: words, author: null, licence: "see its page", likes: null, downloads: null, minutes: null, grams: null, picture: null, link: read.link });
    if (results.length >= makerWorldLinksMost) break;
  }
  return results;
}

export function sameQuery(one: string, other: unknown): boolean {
  const read = modelQuery(other);
  return read !== null && read.toLowerCase() === one.toLowerCase();
}
