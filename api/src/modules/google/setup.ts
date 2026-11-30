import { createGoogleAuth, type GoogleAuth, type GoogleLog } from "./auth.js";
import { createCalendar, type Calendar } from "./calendar.js";
import type { GoogleSettings } from "./settings.js";

export type GoogleParts = { auth: GoogleAuth; calendar?: Calendar };

export function googleFor(settings: GoogleSettings, log: GoogleLog): GoogleParts {
  const auth = createGoogleAuth({ settings, log });
  return settings.calendar ? { auth, calendar: createCalendar({ auth, log }) } : { auth };
}
