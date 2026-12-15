import { switchKeys, type Features } from "../../config.js";
import { applyMost } from "../chores/chores.js";
import type { Change } from "./check.js";
import { hubSettings, type Seen } from "./registry.js";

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
export const flipBody = { error: `Send exactly { "changes": [{ "key": "REMINDERS", "on": true }] }: 1 to ${applyMost} of the hub's switches, each once, with true or false` };
export const flipNotASwitch = { error: "That isn't one of the hub's switches" };
export const flipWontStart = { error: "The hub wouldn't start with those changes" };
export const offOnlyWarning = "From the phone this can only be switched off. Switching it back on is done in api/.env on the server.";
export const applyByPage = { error: "That job is only asked for by the phone's Switches page, through POST /settings/flip, which checks every change first" };
export const flipNotRunning = { error: "The hub can't flip switches right now: that needs CHORES and SWITCHES both on" };
export const choreByPage = { error: "From the phone, a switch is flipped on the Switches page, which asks first. The hub's token and Jarvis still ask for the chore here" };

export const flipRequestHeader = "x-flip-request";
export const flipRequestBad = { error: "The page's request id has to be 32 characters, each 0 to 9 or a to f, so nothing was changed" };
export const flipRequestReused = { error: "That request id was already used for other changes, so nothing was changed" };
export const flipRequestsKept = 8;
export const flipRequestMs = 10 * 60_000;
export const flipRepeatRounds = 2;

export function flipRequestOf(headers: Readonly<Record<string, unknown>>): string | null | undefined {
  const given = headers[flipRequestHeader];
  if (given === undefined) return undefined;
  return typeof given === "string" && /^[0-9a-f]{32}$/.test(given) ? given : null;
}

export type FlipRepeats<T> = { find(id: string, changes: string, now: number): Promise<T | null> | "other" | undefined; keep(id: string, changes: string, answer: Promise<T | null>, now: number): void; size(): number };

export function createFlipRepeats<T>(): FlipRepeats<T> {
  const kept = new Map<string, { changes: string; at: number; answer: Promise<T | null> }>();
  const tidy = (now: number) => {
    for (const [id, one] of kept) if (now - one.at >= flipRequestMs || now < one.at) kept.delete(id);
  };
  return {
    find(id, changes, now) {
      tidy(now);
      const one = kept.get(id);
      return one === undefined ? undefined : one.changes === changes ? one.answer : "other";
    },
    keep(id, changes, answer, now) {
      tidy(now);
      const forget = (given: T | null) => {
        if (given === null && kept.get(id) === one) kept.delete(id);
        return given;
      };
      const one = { changes, at: now, answer: answer.then(forget, () => forget(null)) };
      kept.delete(id);
      kept.set(id, one);
      for (const oldest of kept.keys()) {
        if (kept.size <= flipRequestsKept) break;
        kept.delete(oldest);
      }
    },
    size: () => kept.size,
  };
}

export function featureOfSwitch(key: string): keyof Features | null {
  return (Object.keys(switchKeys) as (keyof Features)[]).find((feature) => switchKeys[feature] === key) ?? null;
}

export function choreSwitchesOn(key: string): boolean {
  const feature = featureOfSwitch(key);
  return feature !== null && flipRules[feature].way === "both";
}

export function choreOnByHand(key: string): { error: string } {
  return { error: `${key} is only switched on in api/.env on the server, never by a chore, as from the phone. A chore can still switch it off` };
}

export function tapFor(feature: keyof Features, on: boolean): { allowed: true; warning: string | null } | { allowed: false; why: string } {
  const rule = flipRules[feature];
  if (rule.way === "never") return { allowed: false, why: `${switchKeys[feature]} is only ever changed in api/.env on the server: switched off from here, the hub couldn't switch it back on` };
  if (rule.way === "off-only" && on) return { allowed: false, why: `${switchKeys[feature]} can be switched off from the phone, but it's only switched on in api/.env on the server` };
  return { allowed: true, warning: on ? null : (rule.offWarning ?? null) };
}

function changeOf(item: unknown): Change | null {
  if (typeof item !== "object" || item === null || Array.isArray(item)) return null;
  const fields = item as Record<string, unknown>;
  if (Object.keys(fields).length !== 2 || typeof fields.key !== "string" || typeof fields.on !== "boolean") return null;
  return /^[A-Z][A-Z0-9_]{1,40}$/.test(fields.key) ? { key: fields.key, on: fields.on } : null;
}

export function flipBodyOf(body: unknown): Change[] | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).length !== 1 || !Array.isArray(fields.changes) || fields.changes.length < 1 || fields.changes.length > applyMost) return null;
  const changes = fields.changes.map(changeOf);
  if (changes.some((change) => change === null)) return null;
  const keys = changes.map((change) => change?.key);
  return keys.some((key, at) => keys.indexOf(key) !== at) ? null : (changes as Change[]);
}

export type PhoneTap = { allowed: true; warning: string | null } | { allowed: false; status: 400 | 403; why: string };

export function phoneTap(key: string, on: boolean): PhoneTap {
  const entry = hubSettings.find((one) => one.key === key);
  if (entry === undefined) return { allowed: false, status: 400, why: flipNotASwitch.error };
  const feature = featureOfSwitch(key);
  if (feature !== null) {
    const tap = tapFor(feature, on);
    if (!tap.allowed) return { ...tap, status: 403 };
    return { allowed: true, warning: tap.warning ?? (!on && entry.phone === "off-only" ? offOnlyWarning : null) };
  }
  if (entry.phone === "desk") return { allowed: false, status: 403, why: `${key} is only changed in api/.env on the server, never from the phone` };
  if (entry.phone === "off-only" && on) return { allowed: false, status: 403, why: `${key} can be switched off from the phone, but it's only switched on in api/.env on the server` };
  return { allowed: true, warning: !on && entry.phone === "off-only" ? offOnlyWarning : null };
}

export const noTapNever = "Desk only: switched off here, the hub couldn't switch it back on.";
export const noTapChoice = "A choice, not on/off: set at the desk, in api/.env.";
export const noTapDesk = "Desk only: changed in api/.env on the server.";
export const noTapOffOnly = "Only switched on at the desk, in api/.env.";
export const noTapUnread = "Its line in api/.env isn't on or off: put it right at the desk.";

export function noTapWhy(key: string, features: Features, seen: Readonly<Record<string, Seen>>): string | null {
  const entry = hubSettings.find((one) => one.key === key);
  if (entry === undefined) return null;
  const now = switchState(key, features, seen);
  if (now !== null && phoneTap(key, !now).allowed) return null;
  const feature = featureOfSwitch(key);
  if (feature !== null) return flipRules[feature].way === "never" ? noTapNever : noTapOffOnly;
  if (entry.words !== undefined) return noTapChoice;
  if (entry.phone === "desk") return noTapDesk;
  return now === null ? noTapUnread : noTapOffOnly;
}

export function switchState(key: string, features: Features, seen: Readonly<Record<string, Seen>>): boolean | null {
  const feature = featureOfSwitch(key);
  if (feature !== null) return features[feature];
  const value = seen[key]?.value;
  return value === "on" ? true : value === "off" ? false : null;
}

export function phoneKeys(way: "both" | "off-only"): string[] {
  return hubSettings.filter((entry) => entry.phone === way).map((entry) => entry.key);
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
