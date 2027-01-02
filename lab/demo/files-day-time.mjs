export const minuteMs = 60_000;
export const hourMs = 60 * minuteMs;
export const dayMs = 24 * hourMs;

export function dice(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
  const whole = (least, most) => least + Math.floor(next() * (most - least + 1));
  const pick = (list) => list[Math.floor(next() * list.length)];
  const hex = (length) => Array.from({ length }, () => Math.floor(next() * 16).toString(16)).join("");
  return { next, whole, pick, hex, chance: (odds) => next() < odds };
}

export async function dayKit({ now, put, load }) {
  const [{ londonNow }, { londonAt }, { bankHolidayOn }] = await Promise.all([load("trains/alerts.js"), load("modes/modes.js"), load("google/holidays.js")]);
  const today = londonNow(new Date(now)).day;
  const dayOf = (offset, from = today) => new Date(Date.parse(`${from}T12:00:00Z`) + offset * dayMs).toISOString().slice(0, 10);
  const minutesOf = (clock) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  const at = (day, clock) => londonAt(typeof day === "number" ? dayOf(day) : day, minutesOf(clock)).getTime();
  const iso = (when) => new Date(when).toISOString();
  const isoShort = (when) => iso(when).replace(/\.\d{3}Z$/, "Z");
  const weekday = (day) => new Date(`${typeof day === "number" ? dayOf(day) : day}T12:00:00Z`).getUTCDay();
  const back = (count) => Array.from({ length: count }, (_, index) => dayOf(index - count + 1));
  const ago = (days, clock = "12:00") => iso(Math.min(at(-days, clock), now - 7 * minuteMs));
  const onDay = (day, wanted) => dayOf((wanted - weekday(day) + 7) % 7, day);
  return { now, put, load, today, dayOf, at, iso, isoShort, weekday, back, ago, onDay, free: (day) => bankHolidayOn(day) !== null };
}
