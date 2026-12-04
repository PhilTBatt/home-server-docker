import { tidy } from "./session-notes.js";

export const trainWatchActionTools = ["watch_train"];

const stationPattern = /^[A-Za-z0-9][A-Za-z0-9 '&.,()-]{1,59}$/;
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;
const fields = ["from", "at", "day", "to", "minutes"];

function station(value: unknown): string | null {
  return typeof value === "string" && stationPattern.test(value) ? tidy(value) : null;
}

export function trainWatchText(input: unknown): string | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const given = input as Record<string, unknown>;
  if (Object.keys(given).some((key) => !fields.includes(key))) return null;
  const from = station(given.from);
  const to = given.to === undefined ? null : station(given.to);
  const minutes = given.minutes === undefined ? 10 : given.minutes;
  if (from === null || typeof given.at !== "string" || !clockPattern.test(given.at)) return null;
  if (given.to !== undefined && to === null) return null;
  if (given.day !== undefined && given.day !== "today" && given.day !== "tomorrow") return null;
  if (typeof minutes !== "number" || !Number.isInteger(minutes) || minutes < 1 || minutes > 120) return null;
  const day = given.day === "tomorrow" ? " tomorrow" : "";
  const span = `${String(minutes)} minute${minutes === 1 ? "" : "s"}`;
  const when = to === null ? `${span} before it leaves` : `${span} before it gets in to "${to}"`;
  return `watch the ${given.at} from "${from}"${day} and tell your phone once, ${when}, with a card on the wall meanwhile`;
}
