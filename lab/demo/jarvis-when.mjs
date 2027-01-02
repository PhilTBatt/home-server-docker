const minuteMs = 60_000;
const dayMs = 24 * 60 * minuteMs;
const zone = "Europe/London";
const weekdays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const small = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, "twenty five": 25, "twenty-five": 25, thirty: 30, forty: 40, "forty five": 45, "forty-five": 45, fifty: 50, sixty: 60, ninety: 90 };
const numbers = `\\d{1,4}|${Object.keys(small).sort((one, other) => other.length - one.length).join("|")}`;
const unitMs = { second: 1_000, sec: 1_000, minute: minuteMs, min: minuteMs, hour: 60 * minuteMs, hr: 60 * minuteMs, day: dayMs };
const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hours = "\\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve";
const ends = "(?=$|\\s)";
const whenParts = [
  `\\b(?:in|for) (?:half an hour|(?:a )?quarter of an hour|(?:${numbers}) and a half hours?|(?:${numbers}) hours? and a half|(?:${numbers})[ -]?(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?)(?: and (?:${numbers}) (?:seconds?|minutes?|mins?))?)(?: from now)?${ends}`,
  `\\b(?:at|for|by|around) (?:half(?: past)? |quarter (?:past|to) |(?:${numbers}) (?:past|to) )?(?:${hours})(?:[:.]\\d\\d)?\\s*(?:am|pm|o'?clock)?${ends}`,
  `\\b(?:at )?(?:noon|midday|midnight)${ends}`,
  `\\b(?:\\d{1,2}[:.]\\d\\d|(?:${hours})\\s*(?:am|pm|o'?clock))${ends}`,
  `\\b(?:on |this |next )?(?:today|tonight|tomorrow|${weekdays.join("|")})(?: (?:morning|afternoon|evening|night))?${ends}`,
  `\\b(?:this|in the) (?:morning|afternoon|evening)${ends}`,
].map((one) => new RegExp(one, "g"));
const two = (value) => String(value).padStart(2, "0");

export const numberOf = (word) => (/^\d+$/.test(word) ? Number(word) : (small[word] ?? null));

export function london(at) {
  const read = Object.fromEntries(parts.formatToParts(at).map((part) => [part.type, part.value]));
  return { day: `${read.year}-${read.month}-${read.day}`, time: `${read.hour}:${read.minute}`, minutes: Number(read.hour) * 60 + Number(read.minute), weekday: new Date(`${read.year}-${read.month}-${read.day}T12:00:00Z`).getUTCDay() };
}

export function fromLondon(day, minutes) {
  const asUtc = Date.parse(`${day}T${two(Math.floor(minutes / 60))}:${two(minutes % 60)}:00Z`);
  const shown = london(new Date(asUtc));
  return new Date(asUtc - (Date.parse(`${shown.day}T${shown.time}:00Z`) - asUtc));
}

const dayAfter = (day, count) => new Date(Date.parse(`${day}T12:00:00Z`) + count * dayMs).toISOString().slice(0, 10);

export function lengthIn(text) {
  const said = text.toLowerCase();
  if (/\bhalf an hour\b/.test(said)) return { ms: 30 * minuteMs, words: "half an hour" };
  if (/\bquarter of an hour\b/.test(said)) return { ms: 15 * minuteMs, words: "15 minutes" };
  const whole = new RegExp(`\\b(${numbers}) and a half hours?\\b|\\b(an|${numbers}) hours? and a half\\b`).exec(said);
  if (whole !== null) {
    const hours = numberOf(whole[1] ?? whole[2]);
    return { ms: (hours * 60 + 30) * minuteMs, words: `${hours} hour${hours === 1 ? "" : "s"} and 30 minutes` };
  }
  let ms = 0;
  const words = [];
  for (const [, count, unit] of said.matchAll(new RegExp(`\\b(${numbers})[ -]?(second|sec|minute|min|hour|hr|day)s?\\b`, "g"))) {
    ms += numberOf(count) * unitMs[unit];
    const full = { sec: "second", min: "minute", hr: "hour" }[unit] ?? unit;
    words.push(`${numberOf(count)} ${full}${numberOf(count) === 1 ? "" : "s"}`);
  }
  return ms === 0 ? null : { ms, words: words.join(" and ") };
}

function clockIn(said) {
  if (/\bmidnight\b/.test(said)) return { minutes: 0, sure: true };
  if (/\b(noon|midday)\b/.test(said)) return { minutes: 720, sure: true };
  const near = new RegExp(`\\b(half|quarter past|quarter to|(?:${numbers}) (?:past|to)) (?:past )?(${hours})\\s*(am|pm)?\\b`).exec(said);
  const plain = new RegExp(`\\b(?:at|for|till|until|by|around) (${hours})(?:[:.](\\d\\d))?\\s*(am|pm|o'?clock)?\\b|\\b(\\d{1,2})[:.](\\d\\d)\\s*(am|pm)?\\b|\\b(${hours})\\s*(am|pm|o'?clock)\\b`).exec(said);
  const bare = new RegExp(`^(${hours})$`).exec(said.trim());
  let hour = null;
  let minute = 0;
  let half = null;
  if (near !== null) {
    hour = numberOf(near[2]);
    half = near[3] ?? null;
    const how = near[1];
    const count = how === "half" ? 30 : how.startsWith("quarter") ? 15 : numberOf(how.replace(/ (past|to)$/, ""));
    minute = how.endsWith(" to") ? -count : count;
  } else if (plain !== null || bare !== null) {
    hour = numberOf(plain?.[1] ?? plain?.[4] ?? plain?.[7] ?? bare?.[1]);
    minute = Number(plain?.[2] ?? plain?.[5] ?? 0);
    half = [plain?.[3], plain?.[6], plain?.[8]].find((one) => one === "am" || one === "pm") ?? null;
  }
  if (hour === null || hour > 24 || minute > 59) return null;
  if (half === "pm" && hour < 12) hour += 12;
  if (half === "am" && hour === 12) hour = 0;
  const minutes = (hour * 60 + minute + 1_440) % 1_440;
  return { minutes, sure: half !== null || hour > 12 };
}

export function whenIn(text, now) {
  const said = text.toLowerCase();
  const length = /\b(in|for) /.test(said) || /\bfrom now\b/.test(said) ? lengthIn(said) : null;
  if (length !== null) return new Date(now.getTime() + length.ms);
  const today = london(now);
  const named = weekdays.findIndex((day) => new RegExp(`\\b${day}\\b`).test(said));
  const ahead = /\btomorrow\b/.test(said) ? 1 : named === -1 ? 0 : (named - today.weekday + 7) % 7 || 7;
  const evening = /\b(tonight|evening|night|afternoon)\b/.test(said);
  const morning = /\bmorning\b/.test(said);
  const clock = clockIn(said);
  const dayGiven = ahead > 0 || /\b(today|tonight|this (morning|afternoon|evening))\b/.test(said);
  if (clock === null) {
    if (!dayGiven) return null;
    const at = fromLondon(dayAfter(today.day, ahead), morning ? 540 : /\bafternoon\b/.test(said) ? 840 : /\bnight\b|\btonight\b/.test(said) ? 1_200 : 1_080);
    return at > now ? at : null;
  }
  let { minutes } = clock;
  if (!clock.sure && minutes < 720 && evening) minutes += 720;
  else if (!clock.sure && ahead > 0 && !morning && minutes < 420) minutes += 720;
  const on = (add, at) => fromLondon(dayAfter(today.day, add), at);
  if (ahead > 0) return on(ahead, minutes);
  for (const at of clock.sure || evening || morning ? [on(0, minutes), on(1, minutes)] : [on(0, minutes), on(0, (minutes + 720) % 1_440), on(1, minutes)]) if (at > now) return at;
  return null;
}

export function saidTime(at, now) {
  const there = london(at);
  const here = london(now);
  const days = Math.round((Date.parse(there.day) - Date.parse(here.day)) / dayMs);
  return `${days === 0 ? "" : days === 1 ? "tomorrow " : `${weekdays[there.weekday].replace(/^./, (letter) => letter.toUpperCase())} `}at ${there.time}`;
}

export function withoutWhen(text) {
  return whenParts.reduce((left, part) => left.replace(part, " "), text).replace(/\s+/g, " ").trim().replace(/^(to|about) /, "");
}
