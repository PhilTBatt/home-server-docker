const hourMs = 3_600_000;
const from = Date.UTC(1972, 0, 1);
const until = Date.UTC(2100, 0, 1);
export const mostHoursKept = 10_000;

const clock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
const shifts = new Map<number, number>();

export function londonShiftMs(at: number): number | null {
  if (!(at >= from && at < until)) return null;
  const hour = Math.floor(at / hourMs);
  const kept = shifts.get(hour);
  if (kept !== undefined) return kept;
  const parts = clock.formatToParts(new Date(hour * hourMs));
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value ?? "0");
  const shift = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second")) - hour * hourMs;
  if (shifts.size >= mostHoursKept) shifts.clear();
  shifts.set(hour, shift);
  return shift;
}

export function londonWall(at: number): Date | null {
  const shift = londonShiftMs(at);
  return shift === null ? null : new Date(at + shift);
}
