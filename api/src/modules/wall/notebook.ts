import { notebookKinds, type NotebookEntry, type NotebookKind } from "../notebook/book.js";
import { cutWhole } from "../../unseen.js";

export const wallNotebookMost = 8;
export const wallNotesMost = 140;

export type NotebookPageEntry = { id: string; kind: NotebookKind; title: string; notes: string; at: string; photo: string | null; photos: number };
export type NotebookPage = { kind: "notebook"; guest: boolean; count: number; photos: number; kinds: Record<NotebookKind, number>; entries: NotebookPageEntry[] };

export function cutNotes(notes: string, most = wallNotesMost): string {
  const one = notes.replace(/\s+/g, " ").trim();
  if (one.length <= most) return one;
  const cut = cutWhole(one, most - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function notebookPage(newestFirst: readonly NotebookEntry[], guest: boolean): NotebookPage {
  const kinds = Object.fromEntries(notebookKinds.map((one) => [one, newestFirst.filter((entry) => entry.kind === one).length])) as Record<NotebookKind, number>;
  const photos = newestFirst.reduce((sum, entry) => sum + entry.photos.length, 0);
  const entries = guest
    ? []
    : newestFirst.slice(0, wallNotebookMost).map((entry) => ({ id: entry.id, kind: entry.kind, title: entry.title, notes: cutNotes(entry.notes), at: entry.at, photo: entry.photos[0] ?? null, photos: entry.photos.length }));
  return { kind: "notebook", guest, count: newestFirst.length, photos, kinds, entries };
}
