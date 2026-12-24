import type { LookReader } from "../types.js";

export type CalendarParts = { made?: never };

export function calendarLook(_parts: CalendarParts): LookReader | undefined {
  return undefined;
}
