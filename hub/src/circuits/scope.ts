export type Trace = {
  push(time: number, a: number | null, b: number | null): void;
  clear(): void;
  size(): number;
  timeAt(index: number): number;
  valueAt(index: number, channel: 0 | 1): number | null;
  latest(): { time: number; a: number | null; b: number | null } | null;
  read(time: number, channel: 0 | 1): number | null;
  range(from: number, to: number): { low: number; high: number } | null;
  firstIn(from: number): number;
};

export const timeBases: readonly number[] = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
export const traceCapacity = 40000;

export function createTrace(capacity: number = traceCapacity): Trace {
  const times = new Float64Array(capacity);
  const values = [new Float32Array(capacity), new Float32Array(capacity)] as const;
  let start = 0;
  let count = 0;
  const slot = (index: number): number => (start + index) % capacity;
  const firstIn = (from: number): number => {
    let low = 0;
    let high = count;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((times[slot(middle)] as number) < from) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const valueAt = (index: number, channel: 0 | 1): number | null => {
    const value = values[channel][slot(index)] as number;
    return Number.isNaN(value) ? null : value;
  };
  return {
    push(time, a, b) {
      if (count > 0 && time <= (times[slot(count - 1)] as number)) {
        if (time < (times[slot(count - 1)] as number)) {
          start = 0;
          count = 0;
        } else count -= 1;
      }
      if (count === capacity) {
        start = (start + 1) % capacity;
        count -= 1;
      }
      const at = slot(count);
      times[at] = time;
      values[0][at] = a ?? Number.NaN;
      values[1][at] = b ?? Number.NaN;
      count += 1;
    },
    clear() {
      start = 0;
      count = 0;
    },
    size: () => count,
    timeAt: (index) => times[slot(index)] as number,
    valueAt,
    latest() {
      if (count === 0) return null;
      return { time: times[slot(count - 1)] as number, a: valueAt(count - 1, 0), b: valueAt(count - 1, 1) };
    },
    read(time, channel) {
      if (count === 0) return null;
      const after = firstIn(time);
      if (after <= 0) return valueAt(0, channel);
      if (after >= count) return valueAt(count - 1, channel);
      const t0 = times[slot(after - 1)] as number;
      const t1 = times[slot(after)] as number;
      const v0 = valueAt(after - 1, channel);
      const v1 = valueAt(after, channel);
      if (v0 === null || v1 === null) return v1 ?? v0;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (time - t0)) / (t1 - t0);
    },
    range(from, to) {
      let low = Number.POSITIVE_INFINITY;
      let high = Number.NEGATIVE_INFINITY;
      for (let index = Math.max(0, firstIn(from) - 1); index < count && (times[slot(index)] as number) <= to; index += 1) {
        for (const channel of [0, 1] as const) {
          const value = valueAt(index, channel);
          if (value === null) continue;
          if (value < low) low = value;
          if (value > high) high = value;
        }
      }
      return low > high ? null : { low, high };
    },
    firstIn,
  };
}

export type Scale = { low: number; high: number; step: number };

export function niceScale(low: number, high: number, lines = 4): Scale {
  const bottom = Math.min(low, 0);
  const top = Math.max(high, bottom + 0.05);
  const rough = (top - bottom) / lines;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((one) => one * power).find((one) => one >= rough * 0.999) ?? 10 * power;
  const start = Math.floor(bottom / step + 1e-9) * step;
  const end = Math.ceil(top / step - 1e-9) * step;
  return { low: start, high: Math.max(end, start + step), step };
}

export function windowOf(latest: number, base: number): { from: number; to: number } {
  const to = Math.max(base, latest);
  return { from: to - base, to };
}

export function cursorTime(x: number, width: number, window: { from: number; to: number }): number {
  const share = width <= 0 ? 0 : Math.min(1, Math.max(0, x / width));
  return window.from + share * (window.to - window.from);
}

export function substeps(seconds: number, base: number): number {
  return Math.max(1, Math.min(12, Math.ceil(seconds / (base / 240))));
}

export function axisWords(volts: number, step: number): string {
  if (Math.abs(volts) < step / 1000) return "0 V";
  return step < 0.1 ? `${Math.round(volts * 1000)} mV` : `${Number(volts.toFixed(2))} V`;
}

export function spanWords(seconds: number): string {
  const size = Math.abs(seconds);
  if (size < 0.0995) return `${(seconds * 1000).toFixed(size < 0.00995 ? 2 : 1)} ms`;
  if (size < 0.9995) return `${Math.round(seconds * 1000)} ms`;
  return `${seconds.toFixed(2)} s`;
}

export function baseWords(seconds: number): string {
  return seconds < 1 ? `${Math.round(seconds * 1000)} ms` : `${seconds} s`;
}

export type Span = { from: number; to: number };

export const spanLimits = { least: 0.005, most: 60 } as const;

export function historyOf(trace: Trace): Span | null {
  if (trace.size() === 0) return null;
  return { from: trace.timeAt(0), to: trace.timeAt(trace.size() - 1) };
}

export function clampWindow(window: Span, history: Span | null): Span {
  const width = Math.min(spanLimits.most, Math.max(spanLimits.least, window.to - window.from));
  if (history === null) return { from: window.to - width, to: window.to };
  const lowest = history.from + width;
  const to = lowest >= history.to ? lowest : Math.min(history.to, Math.max(lowest, window.to));
  return { from: to - width, to };
}

export function panWindow(window: Span, seconds: number, history: Span | null): Span {
  return clampWindow({ from: window.from + seconds, to: window.to + seconds }, history);
}

export function zoomWindow(window: Span, factor: number, anchor: number, history: Span | null): Span {
  const width = window.to - window.from;
  const next = Math.min(spanLimits.most, Math.max(spanLimits.least, width * factor));
  const share = width <= 0 ? 1 : Math.min(1, Math.max(0, (anchor - window.from) / width));
  const from = anchor - share * next;
  return clampWindow({ from, to: from + next }, history);
}

export type Cursors = readonly [number | null, number | null];

export function nearestCursor(cursors: Cursors, time: number, reach: number): 0 | 1 | null {
  let best: 0 | 1 | null = null;
  let gap = reach;
  for (const index of [0, 1] as const) {
    const at = cursors[index];
    if (at === null) continue;
    const away = Math.abs(at - time);
    if (away <= gap) {
      best = index;
      gap = away;
    }
  }
  return best;
}

export function tapCursors(cursors: Cursors, time: number): Cursors {
  if (cursors[0] === null) return [time, cursors[1]];
  if (cursors[1] === null) return [cursors[0], time];
  return Math.abs(cursors[0] - time) <= Math.abs(cursors[1] - time) ? [time, cursors[1]] : [cursors[0], time];
}

export function moveCursor(cursors: Cursors, index: 0 | 1, time: number): Cursors {
  return index === 0 ? [time, cursors[1]] : [cursors[0], time];
}

export type TauFit = { tau: number; start: number; startVolts: number; settle: number; at: number; atVolts: number };

export const tauRules = { samples: 160, least: 0.05, wobble: 0.015, startShare: 0.01, settledRatio: 0.002, rampRatio: 0.95, fitShare: 0.02, fitVolts: 0.005, point: 1 - Math.exp(-1) } as const;

function sampled(read: (time: number) => number | null, from: number, to: number): { times: number[]; values: number[] } | null {
  const times: number[] = [];
  const values: number[] = [];
  for (let index = 0; index < tauRules.samples; index += 1) {
    const time = from + ((to - from) * index) / (tauRules.samples - 1);
    const value = read(time);
    if (value === null || !Number.isFinite(value)) return null;
    times.push(time);
    values.push(value);
  }
  return { times, values };
}

export function exponentialFit(read: (time: number) => number | null, one: number, two: number, sampleAfter: (time: number) => number = (time) => time): TauFit | null {
  const from = Math.min(one, two);
  const to = Math.max(one, two);
  if (!(to - from > 0)) return null;
  const rough = sampled(read, from, to);
  if (rough === null) return null;
  const firstVolts = rough.values[0] as number;
  const change = (rough.values[rough.values.length - 1] as number) - firstVolts;
  if (Math.abs(change) < tauRules.least) return null;
  const moved = rough.values.findIndex((value) => Math.abs(value - firstVolts) > tauRules.startShare * Math.abs(change));
  const start = moved <= 0 ? from : Math.min(to, Math.max(from, sampleAfter(rough.times[moved] as number)));
  if (!(to - start > 0)) return null;
  const fine = start > from ? sampled(read, start, to) : rough;
  if (fine === null) return null;
  const { times, values } = fine;
  const sign = Math.sign(change);
  for (let index = 1; index < values.length; index += 1) if (((values[index] as number) - (values[index - 1] as number)) * sign < -tauRules.wobble * Math.abs(change)) return null;
  const last = values.length - 1;
  const half = last >> 1;
  const v0 = values[0] as number;
  const v1 = values[half] as number;
  const v2 = values[2 * half] as number;
  const ratio = v1 === v0 ? Number.NaN : (v2 - v1) / (v1 - v0);
  if (!(ratio < tauRules.rampRatio) || ratio < -tauRules.wobble) return null;
  const settle = ratio <= tauRules.settledRatio ? (values[last] as number) : v0 + (v1 - v0) / (1 - ratio);
  const target = v0 + tauRules.point * (settle - v0);
  let at = Number.NaN;
  for (let index = 1; index < values.length; index += 1) {
    const before = values[index - 1] as number;
    const after = values[index] as number;
    if ((before - target) * sign < 0 && (after - target) * sign >= 0) {
      const t0 = times[index - 1] as number;
      const t1 = times[index] as number;
      at = after === before ? t1 : t0 + ((target - before) / (after - before)) * (t1 - t0);
      break;
    }
  }
  if (!Number.isFinite(at)) return null;
  const tau = at - (times[0] as number);
  if (!(tau > 0)) return null;
  const allowed = tauRules.fitShare * Math.abs(settle - v0) + tauRules.fitVolts;
  for (let index = 0; index < values.length; index += 1) {
    const model = settle + (v0 - settle) * Math.exp(-((times[index] as number) - (times[0] as number)) / tau);
    if (Math.abs((values[index] as number) - model) > allowed) return null;
  }
  return { tau, start: times[0] as number, startVolts: v0, settle, at, atVolts: target };
}

export function signedVoltsWords(volts: number, words: (volts: number) => string): string {
  const said = words(volts);
  return volts > 0 && said !== "0 V" ? `+${said}` : said.replace(/^-/, "\u2212");
}

export function sampleAfterIn(trace: Trace): (time: number) => number {
  return (time) => (trace.size() === 0 ? time : trace.timeAt(Math.min(trace.size() - 1, trace.firstIn(time))));
}
