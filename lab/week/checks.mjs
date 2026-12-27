import { hourMs, minuteMs } from "./house.mjs";

const london = (at, options) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", ...options }).format(at);
const clockAt = (at) => london(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const weekdayAt = (at) => london(at, { weekday: "long" });
const oddWords = [/\bundefined\b/, /\bNaN\b/, /\bInfinity\b/, /Invalid Date/, /\[object /, /\bnull\b/];

export function checkShape(value, path = "") {
  if (typeof value === "number") return Number.isFinite(value) ? [] : [`${path} isn't a number`];
  if (typeof value === "string") return /\bundefined\b|\bNaN\b|Invalid Date|\[object /.test(value) ? [`${path} says "${value.slice(0, 80)}"`] : [];
  if (Array.isArray(value)) return value.flatMap((one, index) => checkShape(one, `${path}[${index}]`)).slice(0, 5);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, one]) => checkShape(one, `${path}.${key}`)).slice(0, 5);
}

export function checkMoment({ text, now, name, where, story, house, houseNow, server, clock = null }) {
  const found = [];
  const all = text.join("\n");
  for (const odd of oddWords) if (odd.test(all)) found.push(`says ${odd.source.replace(/\\[bs]/g, "")}: "${text.find((one) => odd.test(one))?.slice(0, 120)}"`);
  for (const line of text) {
    const minus = /(^|\s)-\d+ (min|minute|hour|day)s?\b/.exec(line);
    if (minus !== null) found.push(`a time below nothing: "${line.slice(0, 120)}"`);
    if (/\b1 (minutes|hours|days|trains|things|apps|photos|items)\b/.test(line)) found.push(`one of many: "${line.slice(0, 120)}"`);
  }
  if (where === "wall" && name === "wall as it stood" && text.length === 0) found.push("nothing at all is drawn");
  if (where === "wall" && clock !== null && server.away === false) {
    const near = [-1, 0, 1].map((step) => clockAt(now + step * minuteMs));
    if (!near.includes(clock)) found.push(`the clock says ${clock} at ${clockAt(now)}`);
  }
  const song = house.playingAt(now);
  if (song === null && houseNow.music === null && /\bNow playing\b/i.test(all) && /Slow Lantern|Nine Doors|Coastline|Small Machines|Bright Side Down|Orchard Road|Field Notes|Winter Radio/.test(all)) found.push("names a song while nothing has been playing");
  if (where !== "wall" || !houseNow.internet) return found;
  const starts = story.events.filter((one) => one.start.dateTime !== undefined).map((one) => Date.parse(one.start.dateTime)).filter((at) => at > now - minuteMs).sort((a, b) => a - b);
  const next = text.map((line) => /^Next, (\d\d:\d\d)$/.exec(line)?.[1]).find((one) => one !== undefined);
  if (next !== undefined && (starts.length === 0 || clockAt(starts[0]) !== next)) found.push(`says the next thing is at ${next}, and it's ${starts.length === 0 ? "nothing" : `at ${clockAt(starts[0])}`}`);
  const outside = text.map((line) => /^(-?\d+)°, (dry|raining)$/.exec(line)).find((one) => one !== null);
  if (outside !== undefined) {
    const lately = [0, 15, 30, 45].map((back) => now - back * minuteMs);
    if (!lately.some((at) => Math.abs(house.warmthAt(at) - Number(outside[1])) <= 1)) found.push(`says it's ${outside[1]}° outside, and it's ${house.warmthAt(now)}°`);
    if (!lately.some((at) => house.wetAt(at) === (outside[2] === "raining"))) found.push(`says it's ${outside[2]}, and it hasn't been`);
  }
  return found;
}

export function checkSent(sent, story) {
  const found = [];
  const seen = new Map();
  for (const one of sent) {
    const at = Date.parse(one.at);
    const day = story.days.findLast((day) => day <= london(at, { year: "numeric", month: "2-digit", day: "2-digit" }).split("/").reverse().join("-"));
    const words = `${one.title ?? ""}: ${one.message ?? ""}`;
    if (/^Lockdown undo PIN set/.test(words)) continue;
    if (/has gone from the board before it was due/.test(words)) found.push({ at: one.at, what: `says a train has gone, and none goes early here: ${words.slice(0, 160)}` });
    if (/undefined|NaN|null|Invalid Date|\[object/.test(words)) found.push({ at: one.at, what: `odd words: ${words.slice(0, 160)}` });
    const key = `${day} ${words}`;
    const before = seen.get(key);
    if (before !== undefined && at - before < 6 * hourMs && !/reminder|timer/i.test(words)) found.push({ at: one.at, what: `sent again after ${Math.round((at - before) / minuteMs)} minutes: ${words.slice(0, 160)}` });
    seen.set(key, at);
    const minute = Number(clockAt(at).slice(0, 2)) * 60 + Number(clockAt(at).slice(3));
    const span = story.phil.findLast((span) => span.from <= at);
    if (span !== undefined && !span.awake && minute < 390 && String(one.priority) !== "5" && one.priority !== "urgent" && one.priority !== "max" && one.title !== "Reminder") found.push({ at: one.at, what: `sent while asleep, at ${clockAt(at)}: ${words.slice(0, 160)}` });
    if (/leave/i.test(one.title ?? "") && !story.inOffice(day)) found.push({ at: one.at, what: `a time to leave on a day off (${weekdayAt(at)}): ${words.slice(0, 160)}` });
  }
  return found;
}

export function checkWeek(report) {
  const found = [];
  const memory = report.memory;
  if (memory.length >= 5) {
    const grows = (read, most, what) => {
      const list = memory.map(read);
      const early = Math.max(...list.slice(1, 3));
      const late = Math.min(...list.slice(-2));
      if (late - early > most) found.push(`${what} grew from ${early} to ${late}`);
    };
    grows((one) => one.hub.heapMb, 12, "the hub's memory, in MB,");
    grows((one) => one.hub.timers, 6, "the hub's timers");
    if (memory.every((one) => one.wall !== null)) {
      grows((one) => one.wall.heapMb, 12, "the wall's memory, in MB,");
      grows((one) => one.wall.timers, 12, "the wall's timers");
      grows((one) => one.wall.listeners, 400, "the wall's listeners");
      grows((one) => one.wall.nodes, 4000, "the wall's drawn parts");
    }
  }
  for (const one of report.crashes) found.push(`the hub stopped by itself (${one.code})`);
  return found;
}
