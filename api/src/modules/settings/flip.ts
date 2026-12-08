import { switchKeys, type Features } from "../../config.js";

export type FlipWay = "both" | "off-only" | "never";
export type FlipRule = { way: FlipWay; offWarning?: string };

export const flipRules: Record<keyof Features, FlipRule> = {
  chores: { way: "never" },
  switches: { way: "never" },
  sessions: { way: "off-only" },
  talk: { way: "off-only" },
  wall: { way: "off-only" },
  alerts: { way: "both", offWarning: "The hub stops telling your phone when something's wrong." },
  heartbeat: { way: "both", offWarning: "The outside monitor stops hearing from the server, so it will say the server is down." },
  modes: { way: "both", offWarning: "Guest, bedtime, gaming and away modes all stop, so anything guest mode hides shows again." },
  morning: { way: "both", offWarning: "There's no wake-up on the wall or from Jarvis until it's back on." },
  dailySummary: { way: "both" },
  memoryInbox: { way: "both" },
  memoryUpload: { way: "both" },
  deals: { way: "both" },
  findPhone: { way: "both" },
  trains: { way: "both" },
  trainAlerts: { way: "both" },
  expiryAlerts: { way: "both" },
  watchers: { way: "both" },
  catchUp: { way: "both" },
  reminders: { way: "both" },
  spotify: { way: "both" },
  projector: { way: "both" },
  events: { way: "both" },
};

export const flipOff = { error: "Flipping a switch from the phone is switched off: set SETTINGS_FLIP to on in api/.env" };
export const flipCallers = { error: "A switch is flipped here from the phone's own page or with the hub's token. Jarvis asks for the chore himself, with his own question" };
export const flipGuest = { error: "The hub's in guest mode, so no switch is flipped from the phone until that's off" };
export const flipElsewhere = { error: "That didn't come from the hub's own page, so nothing was changed" };
export const flipBody = { error: 'Send exactly { "key": "REMINDERS", "on": true }: one of the hub\'s switches and true or false' };
export const flipNotASwitch = { error: "That isn't one of the switches the hub can flip" };
export const flipNotRunning = { error: "The hub can't flip switches right now: that needs CHORES and SWITCHES both on" };
export const choreByPage = { error: "From the phone, a switch is flipped on the Switches page, which asks first. The hub's token and Jarvis still ask for the chore here" };

export function featureOfSwitch(key: string): keyof Features | null {
  return (Object.keys(switchKeys) as (keyof Features)[]).find((feature) => switchKeys[feature] === key) ?? null;
}

export function tapFor(feature: keyof Features, on: boolean): { allowed: true; warning: string | null } | { allowed: false; why: string } {
  const rule = flipRules[feature];
  if (rule.way === "never") return { allowed: false, why: `${switchKeys[feature]} is only ever changed in api/.env on the server: switched off from here, the hub couldn't switch it back on` };
  if (rule.way === "off-only" && on) return { allowed: false, why: `${switchKeys[feature]} can be switched off from the phone, but it's only switched on in api/.env on the server` };
  return { allowed: true, warning: on ? null : (rule.offWarning ?? null) };
}

export function flipBodyOf(body: unknown): { key: string; on: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  const names = Object.keys(fields);
  if (names.length !== 2 || typeof fields.key !== "string" || typeof fields.on !== "boolean") return null;
  return /^[A-Z][A-Z0-9_]{1,40}$/.test(fields.key) ? { key: fields.key, on: fields.on } : null;
}

export const hubOrigin = "https://hub.home";

export function ownOrigins(hubHostname: string | undefined): string[] {
  return hubHostname === undefined ? [hubOrigin] : [hubOrigin, `https://${hubHostname}`];
}

export function fromOwnPage(headers: Readonly<Record<string, string | string[] | undefined>>, origins: readonly string[], browser: boolean): boolean {
  const site = headers["sec-fetch-site"];
  if (site !== undefined && site !== "same-origin") return false;
  const origin = headers.origin;
  if (origin === undefined) return !browser;
  return typeof origin === "string" && origins.includes(origin);
}
