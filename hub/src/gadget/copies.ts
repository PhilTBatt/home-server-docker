import type { Copy } from "./format.js";

type Failure = { ok: false; why: string; words: string };
export type Place<T> = {
  studio: string;
  get: (id: string) => Promise<{ ok: true; value: { rev: number; thing: T } } | Failure>;
  add: (name: string, thing: T) => Promise<{ ok: true; value: Copy } | Failure>;
  save: (id: string, rev: number, thing: T) => Promise<{ ok: true; value: Copy } | Failure>;
};
export type Placed = { ok: true; copy: Copy; news: string | null } | { ok: false; words: string };

export async function placed<T>(place: Place<T>, copy: Copy | undefined, name: string, thing: T): Promise<Placed> {
  const fresh = async (news: string | null): Promise<Placed> => {
    const reply = await place.add(name, thing);
    return reply.ok ? { ok: true, copy: reply.value, news } : { ok: false, words: `It couldn't be put in the ${place.studio}: ${reply.words.replace(/\.$/, "")}.` };
  };
  if (copy === undefined) return fresh(null);
  const kept = `You've changed the last one in the ${place.studio}, so that's left as it is and this is a new one.`;
  const there = await place.get(copy.id);
  if (!there.ok) return there.why === "gone" ? fresh(null) : { ok: false, words: `It couldn't be read from the ${place.studio}: ${there.words.replace(/\.$/, "")}.` };
  if (JSON.stringify(there.value.thing) === JSON.stringify(thing)) return { ok: true, copy: { id: copy.id, rev: there.value.rev }, news: null };
  if (there.value.rev !== copy.rev) return fresh(kept);
  const reply = await place.save(copy.id, copy.rev, thing);
  if (reply.ok) return { ok: true, copy: reply.value, news: null };
  if (reply.why === "stale") return fresh(kept);
  return reply.why === "gone" ? fresh(null) : { ok: false, words: `It couldn't be put in the ${place.studio}: ${reply.words.replace(/\.$/, "")}.` };
}
