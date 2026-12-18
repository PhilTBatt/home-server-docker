import type { EventSink } from "../events/feed.js";
import { achievementsNow, freshAchievements, type GameAchievement, type GameReaders } from "../games/now.js";

export type Spark = { seq: number; platform: "steam" | "xbox"; game: string; name: string; unlockedAt: string; seenAt: string };
export type SparkNews = { seq: number; quiet: boolean; news: Spark[] };
export type WallSpark = { seq: number; platform: "steam" | "xbox"; game: string; name: string };
export type AchievementFacts = Record<string, number | string>;
export type Achievements = { tick(): void; news(after: number): SparkNews; sparks(): WallSpark[]; start(): void; stop(): void };
export type AchievementOptions = { readers: GameReaders; feed?: EventSink; quiet?: () => boolean; now?: () => number; everyMs?: number; log?: (facts: AchievementFacts) => void };

export const achievementTickMs = 60_000;
export const sparkShownMs = 10 * 60_000;
export const sparksKept = 20;
export const mostPerTick = 5;
export const mostSeen = 5_000;
export const quietModes: readonly string[] = ["bedtime", "away", "guest"];

export function createAchievements(options: AchievementOptions): Achievements {
  const now = options.now ?? (() => Date.now());
  const from = new Date(now()).toISOString();
  const seen = new Set<string>();
  let kept: Spark[] = [];
  let seq = Math.floor(now() / 1000);
  let timer: ReturnType<typeof setInterval> | null = null;

  const remember = (all: readonly GameAchievement[]) => {
    for (const one of all) seen.add(one.key);
    if (seen.size > mostSeen) {
      const keep = new Set(all.map((one) => one.key));
      for (const key of [...seen]) if (seen.size > mostSeen && !keep.has(key)) seen.delete(key);
    }
  };

  const tick = () => {
    const at = now();
    const all = achievementsNow(options.readers);
    const waiting = freshAchievements(seen, all, from).sort((a, b) => a.unlockedAt.localeCompare(b.unlockedAt) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const fresh = waiting.slice(0, mostPerTick);
    const later = new Set(waiting.slice(mostPerTick).map((one) => one.key));
    remember(all.filter((one) => !later.has(one.key)));
    const made = fresh.map((one): Spark => ({ seq: ++seq, platform: one.platform, game: one.game, name: one.name, unlockedAt: one.unlockedAt, seenAt: new Date(at).toISOString() }));
    kept = [...kept, ...made].slice(-sparksKept);
    for (const platform of ["steam", "xbox"] as const) {
      const count = made.filter((one) => one.platform === platform).length;
      if (count > 0) options.feed?.post("game.achievement", { platform, count }, new Date(at));
    }
    try {
      options.log?.({ known: all.length, fresh: made.length });
    } catch {
      return;
    }
  };

  const quietNow = () => {
    try {
      return options.quiet?.() === true;
    } catch {
      return false;
    }
  };

  return {
    tick,
    news: (after) => ({ seq, quiet: quietNow(), news: kept.filter((one) => one.seq > after) }),
    sparks: () => {
      const at = now();
      return kept.filter((one) => at - Date.parse(one.seenAt) < sparkShownMs).map(({ seq: id, platform, game, name }) => ({ seq: id, platform, game, name }));
    },
    start() {
      if (timer !== null) return;
      tick();
      timer = setInterval(tick, options.everyMs ?? achievementTickMs);
      timer.unref?.();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
  };
}
