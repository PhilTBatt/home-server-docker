import type { Adapted } from "./from-walk.js";

export type BenchPicture = { id: string; model: string; title: string; kind: "still" | "turn" };

export function fromPicture(picture: BenchPicture): Adapted {
  return { what: "picture", id: picture.id, title: picture.title, draw: { by: "picture", id: picture.id, film: picture.kind === "turn" }, parts: [], joins: [], steps: [], at: 0, flash: null, notes: [] };
}
