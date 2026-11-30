export const levelFreshMs = 1_000;
export const screenSeenMs = 5_000;
export const mostPostsPerSecond = 20;

export type LoudnessView = { level: number | null };
export type LoudnessTally = { posts: number; reads: number; busy: number; mutedDrops: number };
export type LoudnessStore = { take(level: number | null, at: number, muted: boolean): "kept" | "busy"; read(at: number, muted: boolean): LoudnessView; wanted(at: number): boolean; tally(): LoudnessTally };

export function readLevel(body: unknown): { level: number | null } | { refused: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { refused: "Send a JSON object with level" };
  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== "level") return { refused: "Send only level" };
  const level = (body as { level: unknown }).level;
  if (level === null) return { level: null };
  if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 100) return { refused: "level must be a whole number from 0 to 100, or null" };
  return { level };
}

export function createLoudnessStore(freshMs = levelFreshMs, seenMs = screenSeenMs, most = mostPostsPerSecond): LoudnessStore {
  let last: { level: number; at: number } | null = null;
  let seenAt = -Infinity;
  let window = { start: -Infinity, count: 0 };
  let counts: LoudnessTally = { posts: 0, reads: 0, busy: 0, mutedDrops: 0 };
  return {
    take(level, at, muted) {
      if (at - window.start >= 1_000) window = { start: at, count: 0 };
      if (window.count >= most) {
        counts.busy++;
        return "busy";
      }
      window.count++;
      if (level !== null) counts.posts++;
      if (muted && level !== null) counts.mutedDrops++;
      last = level === null || muted ? null : { level, at };
      return "kept";
    },
    read(at, muted) {
      seenAt = at;
      counts.reads++;
      if (muted) last = null;
      if (last === null || at - last.at > freshMs || at < last.at) return { level: null };
      return { level: last.level };
    },
    wanted: (at) => at - seenAt < seenMs,
    tally() {
      const now = counts;
      counts = { posts: 0, reads: 0, busy: 0, mutedDrops: 0 };
      return now;
    },
  };
}
