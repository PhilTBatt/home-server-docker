import type { ModelsFound } from "./models.js";

export type ModelsWallCard = { source: string; title: string; author: string | null; licence: string; likes: number | null; downloads: number | null; minutes: number | null; grams: number | null; picture: string | null };
export type ModelsWallPage = { kind: "models"; guest: boolean; query: string | null; cards: ModelsWallCard[]; more: number; notes: string[] };

export const modelsWallMost = 8;

export function modelsWallPage(found: ModelsFound | null, guest: boolean): ModelsWallPage {
  if (guest || found === null) return { kind: "models", guest, query: null, cards: [], more: 0, notes: [] };
  const notes = [found.sources.printables, found.sources.thingiverse].flatMap((one) => (one.state === "failed" ? [one.says] : []));
  const cards = found.results.slice(0, modelsWallMost).map((one) => ({ source: one.source, title: one.title, author: one.author, licence: one.licence, likes: one.likes, downloads: one.downloads, minutes: one.minutes, grams: one.grams, picture: one.picture }));
  return { kind: "models", guest: false, query: found.query, cards, more: Math.max(0, found.results.length - cards.length), notes };
}
