import { randomBytes } from "node:crypto";

export const jarvisWhats = ["talk", "tap", "stop-talking", "mute", "louder", "quieter", "looking", "yes", "no", "say"] as const;
export type JarvisWhat = (typeof jarvisWhats)[number];
export const jarvisOutcomes = ["listening", "sent", "nothing", "already", "muted", "wake off", "no chat", "speaking", "busy", "not ready", "guest", "most", "least", "done", "failed", "late", "refused"] as const;
export type JarvisOutcome = (typeof jarvisOutcomes)[number];
export const deskOutcomes = ["not there", "not picked up", "no answer", "full", "shut"] as const;
export type DeskOutcome = (typeof deskOutcomes)[number];
export type DeskAnswer = { outcome: JarvisOutcome | DeskOutcome; level: number | null; talk: string | null };
export type JarvisAsk = { id: string; what: JarvisWhat; talk: string | null; question?: string; words?: string };
export type Handed = { ask: JarvisAsk | null; live: string | null };

export const pickUpMs = 2_000;
export const answerMs = 3_500;
export const pressWithinMs = 1_500;
export const micWhats: readonly JarvisWhat[] = ["talk", "tap", "mute"];
export const endAnswerMs = 1_500;
export const mostHoldMs = 30_000;
export const liveEveryMs = 1_000;
export const mostWaiting = 4;
export const lowestLevel = 10;
export const deskIdPattern = /^[0-9a-f]{16}$/;

export type NextAsk = { mic?: boolean; says?: boolean; gone?: AbortSignal };

export type JarvisDesk = {
  ask(what: JarvisWhat, still?: () => boolean, withinMs?: number, question?: string, words?: string): Promise<DeskAnswer>;
  end(talk: string): Promise<JarvisOutcome | "no answer" | "ended">;
  next(waitMs: number, asked?: NextAsk): Promise<Handed>;
  back(id: string): boolean;
  done(id: string, outcome: JarvisOutcome, level: number | null): boolean;
  live(): string | null;
  waiting(): number;
};

type Item = { id: string; what: JarvisWhat; talk: string | null; question?: string; words?: string; at: number; pickUp: number; taken: boolean; took(): void; untook(): void; settle(outcome: JarvisOutcome | DeskOutcome, level?: number | null): void };

export function createJarvisDesk(options: { now?: () => number; later?: (ms: number, work: () => void) => () => void; newId?: () => string; shut?: () => boolean } = {}): JarvisDesk {
  const now = options.now ?? (() => Date.now());
  const later = options.later ?? ((ms: number, work: () => void) => {
    const timer = setTimeout(work, ms);
    timer.unref();
    return () => clearTimeout(timer);
  });
  const newId = options.newId ?? (() => randomBytes(8).toString("hex"));
  const shut = () => options.shut?.() === true;
  let items: Item[] = [];
  const ends = new Map<string, (outcome: JarvisOutcome) => void>();
  let live: { talk: string; still: () => boolean; stop: () => void } | null = null;
  const pollers = { any: 0, mic: 0 };
  const leftAt: { any: number | null; mic: number | null } = { any: null, mic: null };
  let stirs: (() => void)[] = [];
  const stir = () => {
    for (const wake of stirs.splice(0)) wake();
  };
  const drop = (talk: string) => {
    if (live?.talk !== talk) return;
    live.stop();
    live = null;
    stir();
  };
  const there = (kind: "any" | "mic") => pollers[kind] > 0 || (leftAt[kind] !== null && now() - (leftAt[kind] as number) <= pickUpMs);
  const fits = (item: Item, mic: boolean, says: boolean) => !item.taken && (mic || !micWhats.includes(item.what)) && (says || item.what !== "say");
  const liveNow = () => {
    if (live !== null && (shut() || !live.still())) drop(live.talk);
    return live?.talk ?? null;
  };

  return {
    ask(what, still = () => true, withinMs, question, words) {
      const at = now();
      const straight = (outcome: JarvisOutcome | DeskOutcome): Promise<DeskAnswer> => Promise.resolve({ outcome, level: null, talk: null });
      if (shut()) return straight("shut");
      if ((what === "yes" || what === "no") !== (question !== undefined && deskIdPattern.test(question))) return straight("failed");
      if ((what === "say") !== (words !== undefined && words !== "")) return straight("failed");
      if (!there("any")) return straight("not there");
      if (micWhats.includes(what) && !there("mic")) return straight("no chat");
      if (what === "talk" && liveNow() !== null) return straight("already");
      if (items.length >= mostWaiting) return straight("full");
      const id = newId();
      const talk = what === "talk" ? id : null;
      return new Promise((resolve) => {
        let settled = false;
        const settle: Item["settle"] = (outcome, level = null) => {
          if (settled) return;
          settled = true;
          cancel();
          items = items.filter((one) => one.id !== id);
          if (talk !== null && outcome !== "listening") drop(talk);
          resolve({ outcome, level, talk: outcome === "listening" ? talk : null });
        };
        const pickUp = withinMs === undefined ? pickUpMs : Math.min(pickUpMs, withinMs);
        let cancel = later(pickUp, () => settle("not picked up"));
        const took = () => {
          cancel();
          cancel = later(withinMs === undefined ? answerMs : Math.max(0, at + withinMs - now()), () => settle("no answer"));
        };
        const untook = () => {
          cancel();
          cancel = later(Math.max(0, at + pickUp - now()), () => settle("not picked up"));
        };
        items.push({ id, what, talk, ...(question === undefined ? {} : { question }), ...(words === undefined ? {} : { words }), at, pickUp, taken: false, took, untook, settle });
        if (talk !== null) live = { talk, still, stop: later(mostHoldMs, () => drop(talk)) };
        stir();
      });
    },
    end(talk) {
      if (live?.talk !== talk) return Promise.resolve("ended");
      return new Promise((resolve) => {
        const cancel = later(endAnswerMs, () => {
          ends.delete(talk);
          resolve("no answer");
        });
        ends.set(talk, (outcome) => {
          cancel();
          resolve(outcome);
        });
        drop(talk);
      });
    },
    async next(waitMs, asked = {}) {
      const mic = asked.mic !== false;
      const says = asked.says === true;
      const gone = asked.gone;
      const left = () => gone !== undefined && gone.aborted;
      if (left()) return { ask: null, live: null };
      pollers.any++;
      if (mic) pollers.mic++;
      const leave = () => stir();
      gone?.addEventListener("abort", leave, { once: true });
      try {
        const until = now() + waitMs;
        for (;;) {
          const was = liveNow();
          if (left()) return { ask: null, live: null };
          for (const late of items.filter((one) => !one.taken && now() - one.at > one.pickUp)) late.settle("not picked up");
          const item = shut() ? undefined : items.find((one) => fits(one, mic, says));
          if (item !== undefined) {
            item.taken = true;
            item.took();
            return { ask: { id: item.id, what: item.what, talk: item.talk, ...(item.question === undefined ? {} : { question: item.question }), ...(item.words === undefined ? {} : { words: item.words }) }, live: liveNow() };
          }
          const more = until - now();
          if (more <= 0) return { ask: null, live: was };
          await new Promise<void>((resolve) => {
            const done = () => {
              cancel();
              stirs = stirs.filter((one) => one !== done);
              resolve();
            };
            const cancel = later(was === null ? more : Math.min(more, liveEveryMs), done);
            stirs.push(done);
          });
          if (left()) return { ask: null, live: null };
          if (items.some((one) => fits(one, mic, says))) continue;
          if (was !== null || liveNow() !== was) return { ask: null, live: liveNow() };
        }
      } finally {
        gone?.removeEventListener("abort", leave);
        pollers.any--;
        leftAt.any = now();
        if (mic) {
          pollers.mic--;
          leftAt.mic = now();
        }
      }
    },
    back(id) {
      const item = items.find((one) => one.id === id && one.taken);
      if (item === undefined) return false;
      item.taken = false;
      item.untook();
      stir();
      return true;
    },
    done(id, outcome, level) {
      const item = items.find((one) => one.id === id && one.taken);
      if (item !== undefined) {
        item.settle(outcome, level);
        return true;
      }
      const end = ends.get(id);
      if (end === undefined) return false;
      ends.delete(id);
      end(outcome);
      return true;
    },
    live: () => liveNow(),
    waiting: () => items.length,
  };
}
