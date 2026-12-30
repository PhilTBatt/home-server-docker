import type { Design } from "../forge/model.js";
import { engineFile, wasmFile, workerFile } from "../forge/protocol.js";
import { markOf, printOf, type Worked } from "./worked.js";

export const movesCache = "hub-film-moves";
export const movesMost = 200;
export const engineWaitMs = 10_000;
export const engineFiles = [workerFile, `dist/${engineFile}`, `dist/${wasmFile}`];

export type MovesKept = { find(design: Design, fine?: number): Promise<Worked | null>; keep(design: Design, worked: Worked, fine?: number): Promise<void> };
type Box = Pick<Cache, "match" | "put" | "keys" | "delete">;
export type MovesNeeds = { open?: () => Promise<Box>; engine?: () => Promise<string> };

const isNumbers = (value: unknown, length: number): value is number[] => Array.isArray(value) && value.length === length && value.every((one) => typeof one === "number" && Number.isFinite(one));

export async function engineWords(get: typeof fetch = fetch): Promise<string> {
  const signal = AbortSignal.timeout(engineWaitMs);
  const marks = engineFiles.map(async (file) => {
    const answer = await get(file, { cache: "no-cache", signal });
    if (!answer.ok) throw new Error(String(answer.status));
    return markOf(await answer.text());
  });
  return (await Promise.all(marks)).join(" ");
}

async function openBox(): Promise<Box> {
  return caches.open(movesCache);
}

export function createMovesKept({ open = openBox, engine = () => engineWords() }: MovesNeeds = {}): MovesKept {
  const marked = engine().then(markOf, () => null);
  const addressOf = async (design: Design, fine: number): Promise<string | null> => {
    const mark = await marked;
    return mark === null ? null : `/film-moves/${mark}/${printOf(design, fine)}`;
  };
  return {
    async find(design, fine = 1) {
      try {
        const address = await addressOf(design, fine);
        const found = address === null ? undefined : await (await open()).match(address);
        const one = found === undefined ? null : ((await found.json()) as { progress?: unknown; frames?: unknown } | null);
        if (one === null || !Array.isArray(one.progress) || !Array.isArray(one.frames)) return null;
        const { progress, frames } = one;
        if (progress.length === 0 || !isNumbers(progress, progress.length) || frames.length !== progress.length) return null;
        if (!frames.every((frame): frame is number[] => isNumbers(frame, design.joints.length))) return null;
        return { joints: design.joints.map((joint) => joint.id), progress, frames, stop: null };
      } catch {
        return null;
      }
    },
    async keep(design, worked, fine = 1) {
      try {
        const address = await addressOf(design, fine);
        if (address === null) return;
        const box = await open();
        await box.put(address, new Response(JSON.stringify({ progress: worked.progress, frames: worked.frames }), { headers: { "content-type": "application/json" } }));
        const all = await box.keys();
        for (const old of all.slice(0, Math.max(0, all.length - movesMost))) await box.delete(old);
      } catch {
        return;
      }
    },
  };
}
