export const rttPublished = { minute: 10, hour: 100, day: 1_000 } as const;
export const hubLimits = { minute: 8, hour: 80, day: 800 } as const;
export const windowMs = { minute: 60_000, hour: 3_600_000, day: 86_400_000 } as const;
export const toldForMs = { ...windowMs, week: 7 * 86_400_000 } as const;
export const emptyHoldMs = { minute: 60_000, hour: 15 * 60_000, day: 60 * 60_000, week: 60 * 60_000 } as const;
export const defaultRetryMs = 60 * 60_000;
export const mostRetryMs = 86_400_000;
export const pageReserve = 20;

export type Span = keyof typeof hubLimits;
export type Left = { minute: number; hour: number; day: number };
export type Told = { minute: number | null; hour: number | null; day: number | null; week: number | null };
export type BudgetView = { left: Left; told: Told; holdUntil: string | null };
export type Taken = { ok: true } | { ok: false; until: number; span: Span | "rtt" | "reserve" };
export type Spare = number | "page";
export type Budget = { take(spare?: Spare): Taken; noteHeaders(headers: Headers): void; hold(untilMs: number): void; view(): BudgetView; reserve(): number; addReserve(extra: () => number): void };

export function retryMsOf(value: string | null, now: number): number | null {
  if (value === null) return null;
  const text = value.trim();
  if (/^\d{1,9}$/.test(text)) return Math.min(Number(text) * 1000, mostRetryMs);
  const at = Date.parse(text);
  return Number.isFinite(at) ? Math.min(Math.max(0, at - now), mostRetryMs) : null;
}

export function toldOf(headers: Headers): Told {
  const one = (name: string): number | null => {
    const text = headers.get(`x-ratelimit-remaining-${name}`);
    return text !== null && /^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : null;
  };
  return { minute: one("minute"), hour: one("hour"), day: one("day"), week: one("week") };
}

export function createBudget(now: () => number = Date.now, limits: Record<Span, number> = hubLimits): Budget {
  const stamps: number[] = [];
  let holdUntil = 0;
  const heard: Record<keyof Told, { count: number; at: number } | null> = { minute: null, hour: null, day: null, week: null };
  const toldNow = (at: number): Told => {
    const one = (span: keyof Told) => {
      const last = heard[span];
      return last === null || at - last.at >= toldForMs[span] ? null : last.count;
    };
    return { minute: one("minute"), hour: one("hour"), day: one("day"), week: one("week") };
  };
  const extras: (() => number)[] = [];
  const reserveNow = () => pageReserve + extras.reduce((sum, extra) => sum + Math.max(0, extra()), 0);
  const trim = (at: number) => {
    while (stamps.length > 0 && stamps[0] <= at - windowMs.day) stamps.shift();
  };
  const used = (span: Span, at: number) => stamps.filter((stamp) => stamp > at - windowMs[span]).length;
  const left = (at: number): Left => ({ minute: Math.max(0, limits.minute - used("minute", at)), hour: Math.max(0, limits.hour - used("hour", at)), day: Math.max(0, limits.day - used("day", at)) });
  return {
    take(asked = 0) {
      const spare = asked === "page" ? reserveNow() : asked;
      const at = now();
      trim(at);
      if (at < holdUntil) return { ok: false, until: holdUntil, span: "rtt" };
      for (const span of ["minute", "hour", "day"] as const) {
        const inSpan = stamps.filter((stamp) => stamp > at - windowMs[span]);
        if (inSpan.length >= limits[span]) return { ok: false, until: inSpan[0] + windowMs[span], span };
      }
      if (spare > 0) {
        const inHour = stamps.filter((stamp) => stamp > at - windowMs.hour);
        const room = limits.hour - spare;
        if (inHour.length >= room) return { ok: false, until: (inHour[Math.max(0, inHour.length - Math.max(1, room))] ?? at) + windowMs.hour, span: "reserve" };
        const toldHour = toldNow(at).hour;
        if (toldHour !== null && toldHour <= spare) return { ok: false, until: at + windowMs.minute, span: "reserve" };
      }
      stamps.push(at);
      return { ok: true };
    },
    noteHeaders(headers) {
      const at = now();
      const fresh = toldOf(headers);
      for (const span of ["minute", "hour", "day", "week"] as const) {
        const count = fresh[span];
        if (count === null) continue;
        heard[span] = { count, at };
        if (count === 0) holdUntil = Math.max(holdUntil, at + emptyHoldMs[span]);
      }
    },
    hold(untilMs) {
      holdUntil = Math.max(holdUntil, untilMs);
    },
    view() {
      const at = now();
      trim(at);
      return { left: left(at), told: toldNow(at), holdUntil: at < holdUntil ? new Date(holdUntil).toISOString() : null };
    },
    reserve: reserveNow,
    addReserve(extra) {
      extras.push(extra);
    },
  };
}
