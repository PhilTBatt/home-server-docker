import { tidy } from "./session-notes.js";

export const leavePlanReadTools = ["get_leave_plan"];
export const leavePlanActionTools = ["set_leave_plan", "clear_leave_plan"];

const placePattern = /^[A-Za-z0-9][A-Za-z0-9 '-]{1,29}$/;
const clockPattern = /^([01]\d|2[0-3]):[0-5]\d$/;

function fieldsOf(input: unknown, allowed: string[]): Record<string, unknown> | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const given = input as Record<string, unknown>;
  return Object.keys(given).every((key) => allowed.includes(key)) ? given : null;
}

function dayText(value: unknown): string | null {
  if (value === undefined) return "";
  return value === "today" ? " today" : value === "tomorrow" ? " tomorrow" : null;
}

export function setLeavePlanText(input: unknown): string | null {
  const given = fieldsOf(input, ["place", "arrive", "day"]);
  if (given === null || typeof given.place !== "string" || !placePattern.test(given.place) || typeof given.arrive !== "string" || !clockPattern.test(given.arrive)) return null;
  const day = dayText(given.day);
  if (day === null) return null;
  return `set the leave-now nudge${day} to the train that gets you to "${tidy(given.place)}" by ${given.arrive}, in place of your usual train, so your phone buzzes when it's time to leave for it`;
}

export function clearLeavePlanText(input: unknown): string | null {
  const given = fieldsOf(input, ["day"]);
  if (given === null) return null;
  const day = dayText(given.day);
  if (day === null) return null;
  return `put the leave-now nudge${day === "" ? " today" : day} back to your usual train`;
}
