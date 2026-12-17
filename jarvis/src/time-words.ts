export type ClockTime = { hour: number; minute: number; half: "am" | "pm" | null };

const hourWords: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const minuteWords: Readonly<Record<string, number>> = { "oh five": 5, five: 5, ten: 10, fifteen: 15, quarter: 15, "a quarter": 15, twenty: 20, "twenty five": 25, thirty: 30, half: 30, "thirty five": 35, forty: 40, "forty five": 45, fifty: 50, "fifty five": 55 };
const byLength = (words: object) =>
  Object.keys(words)
    .sort((one, other) => other.length - one.length)
    .join("|");
const hourPart = `(\\d{1,2}|${byLength(hourWords)})`;
const minutePart = `(\\d{1,2}|${byLength(minuteWords)})`;
const pastPattern = new RegExp(`^${minutePart}(?: minutes?)? (past|to) ${hourPart}$`);
const halfPattern = new RegExp(`^half ${hourPart}$`);
const plainPattern = new RegExp(`^${hourPart}(?: o'?clock)?(?: ${minutePart})?$`);
const halfSaid = /^(.+?) ?(am|pm|a m|p m|tonight|this evening|in the evening|at night|this afternoon|in the afternoon|this morning|in the morning)$/;
const untilPattern = /^(.+?) (?:until|till|til|'til|up to) (?:about |around |roughly )?(.+)$/;

function numberOf(word: string, names: Readonly<Record<string, number>>): number {
  return /^\d+$/.test(word) ? Number(word) : (names[word] ?? Number.NaN);
}

function clockOf(hour: number, minute: number, half: ClockTime["half"]): ClockTime | null {
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute, half: hour === 0 || hour > 12 ? null : half };
}

function plainClock(time: string): { hour: number; minute: number } | null {
  const past = pastPattern.exec(time);
  if (past !== null) {
    const minute = numberOf(past[1], minuteWords);
    const hour = numberOf(past[3], hourWords);
    if (minute < 1 || minute > 59 || hour < 1) return null;
    return past[2] === "past" ? { hour, minute } : { hour: hour === 1 ? 12 : hour - 1, minute: 60 - minute };
  }
  const halfPast = halfPattern.exec(time);
  if (halfPast !== null) return { hour: numberOf(halfPast[1], hourWords), minute: 30 };
  const plain = plainPattern.exec(time.replace(/^(\d{1,2})(\d{2})$/, "$1 $2"));
  return plain === null ? null : { hour: numberOf(plain[1], hourWords), minute: plain[2] === undefined ? 0 : numberOf(plain[2], minuteWords) };
}

export function clockTimeIn(words: string): ClockTime | null {
  if (words === "midnight") return { hour: 0, minute: 0, half: null };
  if (words === "midday" || words === "noon") return { hour: 12, minute: 0, half: "pm" };
  const said = halfSaid.exec(words);
  const day = said?.[2] ?? null;
  const time = plainClock((said?.[1] ?? words).trim());
  if (time === null || time.hour > 23 || time.minute > 59) return null;
  const hour = time.hour === 12 && day !== null && /night|evening/.test(day) ? 0 : time.hour;
  const small = day !== null && /night$/.test(day) && time.hour >= 1 && time.hour <= 4;
  const half = day === null ? null : small || /^a ?m$|morning$/.test(day) ? "am" : "pm";
  return { hour, minute: time.minute, half: hour === 0 || hour > 12 ? null : half };
}

export function untilIn(request: string): { rest: string; at: ClockTime } | null {
  const found = untilPattern.exec(request);
  const at = found === null ? null : clockTimeIn(found[2]);
  return found === null || at === null ? null : { rest: found[1], at };
}

export function hoursOf(time: ClockTime): number[] {
  if (time.hour === 0 || time.hour > 12) return [time.hour];
  if (time.half === "am") return [time.hour % 12];
  if (time.half === "pm") return [(time.hour % 12) + 12];
  return [time.hour % 12, (time.hour % 12) + 12];
}
