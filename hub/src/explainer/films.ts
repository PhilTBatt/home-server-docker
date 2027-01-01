import type { Kept } from "./prepare.js";
import type { Packed } from "./worked.js";

export type BuiltIn = { id: string; name: string; about: string; minutes: string; subject: string; brief: string };
export type Get = (path: string) => Promise<unknown>;

export const builtIns: readonly BuiltIn[] = [
  { id: "lock", name: "How a lock knows its key", about: "Why one key turns a door lock and every other key doesn't.", minutes: "2 and a half minutes", subject: "Locks", brief: "2½ minutes" },
  { id: "hub", name: "How my hub works", about: "From somebody asking about the weather to the answer on the wall.", minutes: "2 and a half minutes", subject: "My hub", brief: "2½ minutes" },
];

export const getFile: Get = async (path) => {
  const answer = await fetch(path, { cache: "no-cache" });
  if (!answer.ok) throw new Error(String(answer.status));
  return answer.json();
};

export async function keptRuns(get: Get = getFile): Promise<Packed[]> {
  const all = await Promise.all(builtIns.map((one) => get(`explainer/${one.id}.kept.json`).catch(() => null)));
  return all.flatMap((one) => Object.values((one as Kept | null)?.runs ?? {}));
}

export async function builtIn(id: string, get: Get = getFile): Promise<{ raw: unknown; kept: Kept } | { problem: string }> {
  try {
    const [raw, kept] = await Promise.all([get(`explainer/${id}.json`), get(`explainer/${id}.kept.json`).catch(() => ({}))]);
    return { raw, kept: typeof kept === "object" && kept !== null ? (kept as Kept) : {} };
  } catch {
    return { problem: "Couldn't fetch this film from the hub. Is it reachable?" };
  }
}
