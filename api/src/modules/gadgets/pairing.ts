import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { GadgetKind } from "./gadgets.js";

export const askLastsMs = 120_000;
export const mostWrongSecrets = 5;
export const askPattern = /^[A-Za-z0-9_-]{22}$/;
export const secretPattern = /^[A-Za-z0-9_-]{43}$/;

type Waiting = { ask: string; code: string; hash: Buffer; kind: GadgetKind; name: string; until: number; allowed: boolean; wrong: number };
export type AskView = { ask: string; code: string; kind: GadgetKind; name: string; seconds: number; allowed: boolean };
export type Pairing = {
  ask(want: { kind: GadgetKind; name: string }, now: number): { ask: string; code: string; secret: string; seconds: number };
  waiting(now: number): AskView | null;
  allow(ask: string, now: number, saw?: { code: string; kind: string; name: string }): boolean | "changed";
  claim(ask: string, secret: string, now: number): { kind: GadgetKind; name: string } | "unknown" | "wrong" | "waiting";
  done(ask: string): void;
};

export function createPairing(options: { random?: (bytes: number) => string; code?: () => string } = {}): Pairing {
  const random = options.random ?? ((bytes: number) => randomBytes(bytes).toString("base64url"));
  const newCode = options.code ?? (() => String(randomInt(0, 10_000)).padStart(4, "0"));
  let held: Waiting | null = null;
  const live = (now: number): Waiting | null => {
    if (held !== null && now >= held.until) held = null;
    return held;
  };
  return {
    ask(want, now) {
      const secret = random(32);
      held = { ask: random(16), code: newCode(), hash: createHash("sha256").update(secret).digest(), kind: want.kind, name: want.name, until: now + askLastsMs, allowed: false, wrong: 0 };
      return { ask: held.ask, code: held.code, secret, seconds: askLastsMs / 1000 };
    },
    waiting(now) {
      const one = live(now);
      return one === null ? null : { ask: one.ask, code: one.code, kind: one.kind, name: one.name, seconds: Math.ceil((one.until - now) / 1000), allowed: one.allowed };
    },
    allow(ask, now, saw) {
      const one = live(now);
      if (one === null || one.ask !== ask) return false;
      if (saw !== undefined && (saw.code !== one.code || saw.kind !== one.kind || saw.name !== one.name)) return "changed";
      one.allowed = true;
      return true;
    },
    claim(ask, secret, now) {
      const one = live(now);
      if (one === null || one.ask !== ask) return "unknown";
      if (!timingSafeEqual(createHash("sha256").update(secret).digest(), one.hash)) {
        if (++one.wrong >= mostWrongSecrets) held = null;
        return "wrong";
      }
      if (!one.allowed) return "waiting";
      held = null;
      return { kind: one.kind, name: one.name };
    },
    done(ask) {
      if (held?.ask === ask) held = null;
    },
  };
}
