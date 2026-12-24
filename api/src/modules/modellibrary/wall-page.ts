import type { LibraryModel, ModelLibrary } from "./library.js";
import type { ModelViews } from "./view.js";

export type ModelWallPage = { kind: "model"; guest: boolean; model: { id: string; title: string; author: string | null; licence: string; from: string | null; type: "3mf" | "stl"; plates: number[]; picture: boolean; colour: string | null } | null; view: { plate: number | null; yaw: number; pitch: number; zoom: number; rev: number } };

export function sourceHost(source: string | null): string | null {
  if (source === null) return null;
  try {
    return new URL(source).hostname.replace(/^www\./, "").slice(0, 60);
  } catch {
    return null;
  }
}

export function wallModel(model: LibraryModel, colour: string | null = null): NonNullable<ModelWallPage["model"]> {
  const file = model.files[0];
  return { id: model.id, title: model.title, author: model.author, licence: model.licence, from: sourceHost(model.source), type: file.kind, plates: file.plates, picture: model.picture === "plate", colour };
}

export async function modelWallPage(library: ModelLibrary, views: ModelViews, guest: boolean, colours?: () => Promise<ReadonlyMap<string, string>>): Promise<ModelWallPage> {
  const view = views.view();
  const blank = { plate: null, yaw: view.yaw, pitch: view.pitch, zoom: view.zoom, rev: view.rev };
  if (guest) return { kind: "model", guest: true, model: null, view: blank };
  const models = await library.list().catch(() => []);
  const shown = (view.id === null ? undefined : models.find((model) => model.id === view.id)) ?? [...models].sort((a, b) => b.added.localeCompare(a.added))[0];
  if (shown === undefined) return { kind: "model", guest: false, model: null, view: blank };
  return { kind: "model", guest: false, model: wallModel(shown, (await colours?.().catch(() => null))?.get(shown.id) ?? null), view: { ...blank, plate: view.id === shown.id ? view.plate : null } };
}
