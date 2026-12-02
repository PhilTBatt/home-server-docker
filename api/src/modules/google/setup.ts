import { createGoogleAuth, type GoogleAuth, type GoogleLog } from "./auth.js";
import { createCalendar, type Calendar } from "./calendar.js";
import { createMail, type Mail } from "./gmail.js";
import type { GoogleSettings } from "./settings.js";
import { createSubscriptions, type Subscriptions } from "./youtube.js";

export type GoogleParts = { auth: GoogleAuth; calendar?: Calendar; mail?: Mail; youtube?: Subscriptions };

export function googleFor(settings: GoogleSettings, log: GoogleLog): GoogleParts {
  const auth = createGoogleAuth({ settings, log });
  return { auth, ...(settings.calendar ? { calendar: createCalendar({ auth, log }) } : {}), ...(settings.gmail ? { mail: createMail({ auth, log }) } : {}), ...(settings.youtube ? { youtube: createSubscriptions({ auth, log }) } : {}) };
}
