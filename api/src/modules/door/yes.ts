import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const yesLastsMs = 2 * 60_000;
export type AwayAsked = { challenge: string; until: string };
export type AwayYes = { ask(who: string, now: Date): AwayAsked; take(who: string, challenge: string, now: Date): boolean };

function digest(text: string): Buffer {
  return createHash("sha256").update(text).digest();
}

export function createAwayYes(): AwayYes {
  let asked: { who: string; hash: Buffer; until: number } | null = null;
  return {
    ask(who, now) {
      const challenge = randomBytes(16).toString("hex");
      const until = now.getTime() + yesLastsMs;
      asked = { who, hash: digest(challenge), until };
      return { challenge, until: new Date(until).toISOString() };
    },
    take(who, challenge, now) {
      const pending = asked;
      if (pending === null || !/^[0-9a-f]{32}$/.test(challenge)) return false;
      if (!timingSafeEqual(pending.hash, digest(challenge))) return false;
      asked = null;
      return pending.who === who && pending.until > now.getTime();
    },
  };
}
