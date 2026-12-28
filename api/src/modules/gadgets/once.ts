import { clipButtons } from "./defaults.js";

export const sameWithinMs = 400;
export const twinWaitsMs = 2_000;
export const readsLastMs = 6_000;
export const matchesToKnow = 2;
export const knownLastMs = 10_000;
export const mostTwins = 64;

export type Side = "wire" | "pad";
export type OnceDown = { side: Side; who: string; button: string; ago: number; does: boolean; has: (button: string) => boolean };
type Waiting = { side: Side; who: string; button: string; from: number; to: number; ran: boolean; left: boolean; has: (button: string) => boolean };
type Same = { pad: string; matches: number; at: number; wireHas: (button: string) => boolean; padHas: (button: string) => boolean };

export type Once = {
  down(one: OnceDown): "run" | "twin";
  refused(who: string, button: string): void;
  reads(id: string, yes: boolean): void;
  forget(id: string): void;
};

export function createOnce(options: { now: () => number; padFirst: () => boolean }): Once {
  let waiting: Waiting[] = [];
  const known = new Map<string, Same>();
  const readAt = new Map<string, number>();

  const wireOf = (one: { side: Side; who: string }): string | undefined => (one.side === "wire" ? one.who : [...known].find(([, same]) => same.pad === one.who)?.[0]);
  const isSure = (same: Same | undefined): same is Same => same !== undefined && same.matches >= matchesToKnow;
  const tidy = (at: number) => {
    const kept = waiting.slice(-mostTwins).filter((one) => at - one.to <= twinWaitsMs);
    for (const alone of waiting) {
      if (kept.includes(alone)) continue;
      const wire = wireOf(alone);
      if (wire !== undefined && (alone.left || !isSure(known.get(wire)))) known.delete(wire);
    }
    waiting = kept;
  };

  return {
    down(one) {
      if (!(clipButtons as readonly string[]).includes(one.button)) return "run";
      const at = options.now();
      tidy(at);
      const from = at - one.ago;
      const close = waiting.filter((other) => other.side !== one.side && other.button === one.button && other.from - sameWithinMs <= at && from - sameWithinMs <= other.to);
      const isPair = (other: Waiting) => known.get(one.side === "wire" ? one.who : other.who)?.pad === (one.side === "wire" ? other.who : one.who);
      const isSpoken = (other: Waiting) => {
        const same = known.get(one.side === "wire" ? one.who : other.who);
        return isSure(same) && at - same.at <= knownLastMs;
      };
      const twin = close.find(isPair) ?? close.find((other) => !isSpoken(other));
      if (twin !== undefined) {
        waiting.splice(waiting.indexOf(twin), 1);
        const [wire, pad] = one.side === "wire" ? [one, twin] : [twin, one];
        const before = known.get(wire.who);
        known.set(wire.who, { pad: pad.who, matches: before?.pad === pad.who ? before.matches + 1 : 1, at, wireHas: wire.has, padHas: pad.has });
        return twin.ran ? "twin" : "run";
      }
      const wire = wireOf(one);
      const same = wire === undefined ? undefined : known.get(wire);
      const padFirst = options.padFirst();
      const read = wire !== undefined && at - (readAt.get(wire) ?? -Infinity) <= readsLastMs;
      const left = isSure(same) && (one.side === "wire" ? (padFirst || !one.does) && same.padHas(one.button) : !padFirst && read && same.wireHas(one.button));
      waiting.push({ side: one.side, who: one.who, button: one.button, from, to: at, ran: one.does && !left, left, has: one.has });
      return left ? "twin" : "run";
    },
    refused(who, button) {
      const last = waiting.findLast((one) => one.who === who && one.button === button);
      if (last !== undefined) last.ran = false;
    },
    reads(id, yes) {
      if (yes) readAt.set(id, options.now());
      else readAt.delete(id);
    },
    forget(id) {
      readAt.delete(id);
      known.delete(id);
      waiting = waiting.filter((one) => one.who !== id && !one.who.startsWith(`${id} `));
      for (const [wire, same] of [...known]) if (same.pad.startsWith(`${id} `)) known.delete(wire);
    },
  };
}
