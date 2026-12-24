export type PhoneHow = "found" | "time" | "once";
export type PhoneView = { ringing: { forMs: number; sends: number; failed: number } | null; last: { how: PhoneHow; ms: number | null; agoMs: number; sends: number; failed: number } | null };
export type PhoneWatch = {
  now(): number;
  rang(): void;
  started(): void;
  sent(sends: number, failed: number): void;
  stopped(how: "found" | "time"): void;
  view(): PhoneView;
  onChange(told: () => void): void;
};

export function createPhoneWatch(clock: () => number = () => performance.now()): PhoneWatch {
  let ringing: { startedAt: number; sends: number; failed: number } | null = null;
  let last: { how: PhoneHow; ms: number | null; at: number; sends: number; failed: number } | null = null;
  const listeners: (() => void)[] = [];
  const tell = () => {
    for (const told of listeners) told();
  };
  return {
    now: clock,
    rang() {
      last = { how: "once", ms: null, at: clock(), sends: 1, failed: 0 };
      tell();
    },
    started() {
      ringing = { startedAt: clock(), sends: 1, failed: 0 };
      tell();
    },
    sent(sends, failed) {
      if (ringing === null) return;
      ringing = { ...ringing, sends, failed };
      tell();
    },
    stopped(how) {
      if (ringing === null) return;
      const at = clock();
      last = { how, ms: Math.max(0, at - ringing.startedAt), at, sends: ringing.sends, failed: ringing.failed };
      ringing = null;
      tell();
    },
    view() {
      const at = clock();
      return {
        ringing: ringing === null ? null : { forMs: Math.max(0, at - ringing.startedAt), sends: ringing.sends, failed: ringing.failed },
        last: last === null ? null : { how: last.how, ms: last.ms, agoMs: Math.max(0, at - last.at), sends: last.sends, failed: last.failed },
      };
    },
    onChange(told) {
      listeners.push(told);
    },
  };
}
