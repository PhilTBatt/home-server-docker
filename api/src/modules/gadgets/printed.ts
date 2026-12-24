import { endsOf, trendOf, type RecentKind, type Trend } from "../sensors/recent.js";

export const keptMs = 10 * 60_000;
export const stepMs = 5_000;
export const namesMost = 24;
export const nameMost = 24;
export const numbersMost = 4;
export const changeSpanMs = 10_000;
export const steadyPart = 0.03;

export type Printed = { name: string; value: number; unit: string | null };
export type TestReading = { name: string; unit: string | null; last: number; lastAt: string; lowest: number; lowestAt: string; highest: number; highestAt: string; trend: Trend | null; readings: number; from: string };
export type Series = { add(one: Printed, now: number): void; drop(now: number): void; read(now: number, minutes: number): TestReading[]; clear(): void; names(): number; steps(): number };

type Step = { at: number; last: number; lastAt: number; lowest: number; lowestAt: number; highest: number; highestAt: number; sum: number; count: number };

const unitWords: readonly (readonly [unit: string, reads: string, ...spellings: string[]])[] = [
  ["C", "temperature", "c", "°c", "degc", "celsius"],
  ["F", "temperature", "f", "°f", "degf"],
  ["%", "percent", "%", "%rh", "percent"],
  ["lux", "light", "lux", "lx"],
  ["hPa", "pressure", "hpa"],
  ["mbar", "pressure", "mbar"],
  ["kPa", "pressure", "kpa"],
  ["Pa", "pressure", "pa"],
  ["mm", "distance", "mm"],
  ["cm", "distance", "cm"],
  ["m", "distance", "m"],
  ["V", "voltage", "v", "volts"],
  ["mV", "voltage", "mv"],
  ["A", "current", "a", "amps"],
  ["mA", "current", "ma"],
  ["W", "power", "w", "watts"],
  ["mW", "power", "mw"],
  ["Hz", "frequency", "hz"],
  ["kHz", "frequency", "khz"],
  ["s", "time", "s", "seconds"],
  ["ms", "time", "ms"],
  ["us", "time", "us"],
  ["°", "angle", "°", "deg", "degrees"],
  ["g", "reading", "g"],
  ["kg", "weight", "kg"],
  ["rpm", "speed", "rpm"],
  ["ppm", "reading", "ppm"],
];
const units = new Map(unitWords.flatMap(([unit, reads, ...spellings]) => spellings.map((word) => [word, { unit, reads }] as const)));
const kinds: Readonly<Record<string, RecentKind>> = { C: "temp", "%": "humidity", lux: "light", hPa: "pressure", mbar: "pressure" };
const wordPattern = /^[A-Za-z_][\w.-]*$/;
const numberPattern = /^([-+]?\d{1,10}(?:\.\d{1,17})?(?:e[-+]?\d{1,3})?)(\D.*)?$/i;
const equals = "=";

function numberIn(token: string | undefined): { value: number; unit: string | null } | null {
  const found = token === undefined ? null : numberPattern.exec(token);
  if (found === null) return null;
  const value = Number(found[1]);
  const glued = found[2] === undefined ? null : units.get(found[2].toLowerCase());
  return !Number.isFinite(value) || glued === undefined ? null : { value, unit: glued?.unit ?? null };
}

function readPiece(tokens: readonly string[]): Printed[] {
  const found: Printed[] = [];
  let at = 0;
  while (at < tokens.length) {
    const words: string[] = [];
    while (at < tokens.length && (wordPattern.test(tokens[at]) || (words.length > 0 && /^\d+$/.test(tokens[at]) && tokens[at + 1] === equals))) words.push(tokens[at++]);
    if (at === tokens.length) return words.length > 1 ? [] : found;
    if (tokens[at] === equals && words.length > 0) at += 1;
    const numbers: { value: number; unit: string | null }[] = [];
    for (let one = numberIn(tokens[at]); one !== null; one = numberIn(tokens[at])) {
      at += 1;
      const unit = one.unit === null ? units.get((tokens[at] ?? "").toLowerCase()) : undefined;
      if (unit !== undefined && tokens[at + 1] !== equals && (!wordPattern.test(tokens[at]) || numberIn(tokens[at + 1]) === null)) {
        one.unit = unit.unit;
        at += 1;
      }
      numbers.push(one);
    }
    const alone = words.length === 0 && found.length === 0 && at === tokens.length && numbers.length === 1 ? numbers[0].unit : null;
    const name = words.length > 0 ? words.join(" ").toLowerCase() : alone === null ? "" : (units.get(alone.toLowerCase())?.reads ?? "");
    if (name === "" || name.length > nameMost || numbers.length === 0 || numbers.length > numbersMost) return [];
    numbers.forEach((one, index) => found.push({ name: numbers.length === 1 ? name : `${name} ${index + 1}`, ...one }));
  }
  return found;
}

export function readingsOf(line: string): Printed[] {
  return line
    .replace(/\([^()\d]*\)/g, " ")
    .replace(/["']/g, "")
    .replace(/[(){}]/g, " ")
    .replace(/(?:,\s+|\s+)(?=[-+]?\d)/g, " ")
    .replace(/\s*[:=]\s*/g, ` ${equals} `)
    .split(/\s{2,}|(?<!\d),|,(?!\d)|[;|]/)
    .flatMap((piece) => readPiece(piece.trim().split(/\s+/).filter((token) => token !== "")));
}

const stamp = (at: number): string => new Date(at).toISOString();

function changing(steps: readonly Step[], unit: string | null): Trend | null {
  const seen = steps.map((step) => ({ at: step.lastAt, value: step.sum / step.count }));
  const kind = unit === null ? undefined : kinds[unit];
  if (kind !== undefined) return trendOf(kind, seen, changeSpanMs);
  const ends = endsOf(seen, changeSpanMs);
  if (ends === null) return null;
  const wobble = steps.reduce((sum, step) => sum + step.highest - step.lowest, 0) / steps.length;
  if (Math.abs(ends.late - ends.early) <= Math.max(wobble / 2, Math.max(Math.abs(ends.early), Math.abs(ends.late)) * steadyPart)) return "steady";
  return ends.late > ends.early ? "rising" : "falling";
}

export function createSeries(): Series {
  const every = new Map<string, { unit: string | null; steps: Step[] }>();
  const drop = (now: number) => {
    for (const [name, held] of every) {
      held.steps = held.steps.filter((step) => now - step.lastAt < keptMs);
      if (held.steps.length === 0) every.delete(name);
    }
  };
  return {
    add({ name, value, unit }, now) {
      const held = every.get(name) ?? { unit, steps: [] };
      every.delete(name);
      if (every.size >= namesMost) every.delete(every.keys().next().value as string);
      every.set(name, held);
      held.unit = unit;
      const step = held.steps.at(-1);
      if (step === undefined || now - step.at >= stepMs) {
        held.steps.push({ at: now, last: value, lastAt: now, lowest: value, lowestAt: now, highest: value, highestAt: now, sum: value, count: 1 });
        return;
      }
      step.last = value;
      step.lastAt = now;
      step.sum += value;
      step.count += 1;
      if (value < step.lowest) [step.lowest, step.lowestAt] = [value, now];
      if (value > step.highest) [step.highest, step.highestAt] = [value, now];
    },
    drop,
    read(now, minutes) {
      drop(now);
      return [...every].flatMap(([name, { unit, steps }]) => {
        const seen = steps.filter((step) => now - step.lastAt <= minutes * 60_000);
        if (seen.length === 0) return [];
        const last = seen[seen.length - 1];
        const lowest = seen.reduce((best, one) => (one.lowest < best.lowest ? one : best));
        const highest = seen.reduce((best, one) => (one.highest > best.highest ? one : best));
        return [{ name, unit, last: last.last, lastAt: stamp(last.lastAt), lowest: lowest.lowest, lowestAt: stamp(lowest.lowestAt), highest: highest.highest, highestAt: stamp(highest.highestAt), trend: changing(seen, unit), readings: seen.reduce((sum, step) => sum + step.count, 0), from: stamp(seen[0].at) }];
      });
    },
    clear: () => every.clear(),
    names: () => every.size,
    steps: () => [...every.values()].reduce((sum, held) => sum + held.steps.length, 0),
  };
}
