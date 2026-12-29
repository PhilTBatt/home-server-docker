import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFilmsDesk, type Closed, type FilmsDesk, type FilmsState } from "./films.js";
import { createExplanationStore } from "./store.js";
import { exampleDesign, ids } from "./test-kit.js";

export const t0 = Date.parse("2026-12-29T14:00:00.000Z");

export function openDesign() {
  return { id: "0000000a", name: "Example lock", rev: 1, changed: "2026-12-29T13:00:00.000Z", by: "phone" as const, design: { ...exampleDesign(), note: "Example private note", parts: exampleDesign().parts.map((part) => ({ ...part, does: "Example does" })) } };
}

export async function setUp(more: { dir?: string; most?: number; usd?: number; save?: (file: string, text: string) => Promise<void>; saveFilms?: (file: string, text: string) => Promise<void> } = {}) {
  const dir = more.dir ?? (await mkdtemp(join(tmpdir(), "explainer-films-")));
  const mode: { closed: Closed | null; open: ReturnType<typeof openDesign> | null; quiet: boolean } = { closed: null, open: null, quiet: false };
  const notes: { facts: Record<string, string | number>; line: string }[] = [];
  const storeFile = join(dir, "explainer.json");
  const file = join(dir, "explainer-films.json");
  const newId = ids();
  const store = createExplanationStore({ file: storeFile, newId, save: more.save });
  const desk: FilmsDesk = createFilmsDesk({ store, designs: { opened: async () => mode.open }, most: more.most, usd: more.usd, file, save: more.saveFilms, closed: () => mode.closed, quiet: () => mode.quiet, note: (facts, line) => void notes.push({ facts, line }), newId, now: () => t0 });
  const onDisk = async () => JSON.parse(await readFile(file, "utf8")) as FilmsState;
  return { desk, dir, file, mode, notes, onDisk, store, storeFile };
}
