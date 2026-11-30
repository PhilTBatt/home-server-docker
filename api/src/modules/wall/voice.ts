export const mostClipBytes = 2 * 1024 * 1024;
export const mostClipMs = 40_000;
export const clipKeptMs = 20_000;
export const voiceWaitMs = 20_000;
export const listenedMs = 25_000;
export const takenWaitMs = 2_000;

export type ClipNews = { seq: number; clip: { ms: number } | null };
export type WallVoice = {
  add(wav: Buffer, at: number): { seq: number; ms: number };
  news(at: number): ClipNews;
  clip(seq: number, at: number): Buffer | null;
  wait(after: number, ms: number, signal: AbortSignal, at: () => number): Promise<ClipNews>;
  stop(): { seq: number };
  taken(seq: number, ms: number, signal: AbortSignal): Promise<boolean>;
  giveBack(seq: number): void;
};

export function clipMs(wav: Buffer): number | null {
  if (wav.length <= 44 || wav.toString("latin1", 0, 4) !== "RIFF" || wav.toString("latin1", 8, 12) !== "WAVE" || wav.toString("latin1", 12, 16) !== "fmt " || wav.toString("latin1", 36, 40) !== "data") return null;
  const format = wav.readUInt16LE(20);
  const channels = wav.readUInt16LE(22);
  const rate = wav.readUInt32LE(24);
  const byteRate = wav.readUInt32LE(28);
  const bits = wav.readUInt16LE(34);
  const data = wav.readUInt32LE(40);
  if (format !== 1 || channels !== 1 || bits !== 16 || rate < 8000 || rate > 48_000 || byteRate !== rate * 2 || data !== wav.length - 44 || data % 2 !== 0) return null;
  const ms = Math.round((data / byteRate) * 1000);
  return ms > mostClipMs ? null : ms;
}

export function createWallVoice(): WallVoice {
  let seq = 0;
  let newest: { seq: number; wav: Buffer; ms: number; at: number } | null = null;
  const waiters = new Set<() => void>();
  const takers = new Map<number, (taken: boolean) => void>();
  const settle = (asked: number, taken: boolean) => takers.get(asked)?.(taken);
  const settleOthers = () => {
    for (const [asked, done] of [...takers]) if (newest === null || asked !== newest.seq) done(false);
  };
  const fresh = (at: number) => (newest !== null && at - newest.at <= clipKeptMs ? newest : null);
  const news = (at: number): ClipNews => {
    const kept = fresh(at);
    return { seq, clip: kept === null ? null : { ms: kept.ms } };
  };
  return {
    add(wav, at) {
      const ms = clipMs(wav) ?? 0;
      seq += 1;
      newest = { seq, wav, ms, at };
      settleOthers();
      for (const wake of [...waiters]) wake();
      return { seq, ms };
    },
    news,
    stop() {
      seq += 1;
      newest = null;
      settleOthers();
      for (const wake of [...waiters]) wake();
      return { seq };
    },
    clip(asked, at) {
      const kept = fresh(at);
      if (kept === null || kept.seq !== asked) return null;
      settle(asked, true);
      return kept.wav;
    },
    taken(asked, ms, signal) {
      if (newest === null || newest.seq !== asked || signal.aborted) return Promise.resolve(false);
      return new Promise((resolve) => {
        const done = (taken: boolean) => {
          clearTimeout(timer);
          takers.delete(asked);
          signal.removeEventListener("abort", gone);
          resolve(taken);
        };
        const gone = () => done(false);
        const timer = setTimeout(gone, ms);
        takers.set(asked, done);
        signal.addEventListener("abort", gone, { once: true });
      });
    },
    giveBack(asked) {
      if (newest !== null && newest.seq === asked) newest = null;
    },
    wait(after, ms, signal, at) {
      if (seq !== after || signal.aborted) return Promise.resolve(news(at()));
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          waiters.delete(done);
          signal.removeEventListener("abort", done);
          resolve(news(at()));
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
  };
}
