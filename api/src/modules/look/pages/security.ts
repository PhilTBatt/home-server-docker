import type { TallyView } from "../../wall/security.js";
import type { DevicesPage } from "../../devices/devices.js";
import { drillWhys } from "../../drill/read.js";
import type { DrillRead } from "../../drill/types.js";
import type { ExpiryStatus } from "../../expiry/checker.js";
import type { RepoScan } from "../../github/secret-scan.js";
import { backupGraceMs, lastGoodTime, type BackupState } from "../../system/backup.js";
import type { UpdatesRead } from "../../updates/types.js";
import { countWord, whenShort, whenWords } from "../apps.js";
import { listedPages } from "../listed.js";
import { hiddenLook, withForcedPrivate } from "../../wall/pages.js";
import { daysBetween } from "../media-words.js";
import { bodyOf, clockOf, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTab, LookTone } from "../types.js";

export type Logins = { count: number; newest: string | null };
export type GuestSight = { on: boolean; sees: number; pages: number; hidden: readonly string[] };
export type SecurityParts = {
  guard?: boolean;
  sessions?: boolean;
  tally?: () => TallyView;
  logins?: () => Promise<Logins | null>;
  adminReach?: () => "lan" | "tailnet" | null;
  scan?: () => RepoScan | null | Promise<RepoScan | null>;
  expiries?: () => Promise<ExpiryStatus[] | null>;
  guests?: () => GuestSight | null;
  devices?: () => Promise<DevicesPage>;
  backup?: () => Promise<BackupState | null>;
  backupDays?: number;
  drill?: () => Promise<DrillRead | null>;
  updates?: () => Promise<UpdatesRead | null>;
};

export const guestPages: Readonly<Record<string, string>> = { daymap: "your day", train: "trains", games: "games", printer: "the printer", security: "security", library: "library", music: "music", calendar: "calendar", dealwatch: "deals", server: "the server" };

export function guestSight(has: (id: string) => boolean, on: boolean, privatePages: readonly string[]): GuestSight {
  const hides = hiddenLook(withForcedPrivate(privatePages), "guest");
  const there = listedPages.map((page) => page.id).filter(has);
  const hidden = there.filter(hides.page);
  return { on, sees: 1 + there.length - hidden.length, pages: 1 + there.length, hidden: Object.keys(guestPages).filter((id) => hidden.includes(id)).map((id) => guestPages[id]) };
}

export function loginsOf(sessions: readonly { createdAt: string }[]): Logins {
  return { count: sessions.length, newest: sessions.reduce<string | null>((newest, one) => (newest === null || Date.parse(one.createdAt) > Date.parse(newest) ? one.createdAt : newest), null) };
}

export const wallIds = ["frontdoor", "keys", "guests", "backup"] as const;
export type WallId = (typeof wallIds)[number];
export type WallState = "up" | "look" | "down" | "unknown";
export type Wall = { id: WallId; name: string; state: WallState; says: string };
export type SecurityFacts = {
  guard: boolean;
  sessions: boolean;
  tally: TallyView | null;
  scan: RepoScan | null;
  expiries: ExpiryStatus[] | null | undefined;
  guests: GuestSight | null;
  adminReach: "lan" | "tailnet" | null;
  backup: BackupState | null;
  backupDays: number | undefined;
  drill: DrillRead | null | undefined;
};

export const usualBackupDays = 7;
const dayMs = 24 * 60 * 60 * 1000;
const names: Record<WallId, string> = { frontdoor: "Front door", keys: "Passwords", guests: "Guests", backup: "Backups" };
const tones: Record<WallState, LookTone> = { up: "watch", look: "next", down: "bad", unknown: "stone" };

function wrongTries(tally: TallyView): number {
  return tally.login + tally.token + tally.pairing;
}

function frontDoor(facts: SecurityFacts): Wall {
  const wall = (state: WallState, says: string): Wall => ({ id: "frontdoor", name: names.frontdoor, state, says });
  if (facts.tally === null) return wall("unknown", "not checked");
  const wrong = wrongTries(facts.tally);
  if (wrong > 0) return wall("look", wrong === 1 ? "a wrong try" : "wrong tries");
  return facts.guard && facts.sessions ? wall("up", "guarded") : wall("look", "login needed");
}

function keys(facts: SecurityFacts): Wall {
  const wall = (state: WallState, says: string): Wall => ({ id: "keys", name: names.keys, state, says });
  if (facts.scan?.state === "failed") return wall("look", "didn’t pass");
  if (facts.expiries?.some((one) => one.overdue) === true) return wall("look", "one ran out");
  if (facts.scan === null || facts.scan.state !== "passed" || facts.expiries === null) return wall("unknown", "not checked");
  return wall("up", "scan’s clear");
}

function guests(facts: SecurityFacts): Wall {
  const wall = (state: WallState, says: string): Wall => ({ id: "guests", name: names.guests, state, says });
  if (facts.guests === null || facts.guests.hidden.length === 0) return wall("look", "not set up");
  if (facts.adminReach === null) return wall("unknown", "not checked");
  return facts.adminReach === "tailnet" ? wall("up", "pages hide") : wall("look", "needs a look");
}

function backups(facts: SecurityFacts, now: Date): Wall {
  const wall = (state: WallState, says: string): Wall => ({ id: "backup", name: names.backup, state, says });
  const { backup, drill } = facts;
  if (backup === null) return wall("unknown", "not checked");
  if (backup.lastRun === null && backup.lastSuccess === null) return wall("down", "none yet");
  if (backup.lastRun !== null && backup.lastRun.problem !== null) return wall("look", "last failed");
  const good = lastGoodTime(backup);
  const age = good === null ? Number.NaN : now.getTime() - Date.parse(good);
  if (!Number.isFinite(age) || age < 0) return wall("unknown", "not checked");
  if (age > (facts.backupDays === undefined ? usualBackupDays * dayMs : facts.backupDays * dayMs + backupGraceMs)) return wall("look", "overdue");
  if (drill?.source.state === "ok" && drill.result === "fail") return wall("look", "test failed");
  return wall("up", "up to date");
}

export function wallsOf(facts: SecurityFacts, now: Date): Wall[] {
  return [frontDoor(facts), keys(facts), guests(facts), backups(facts, now)];
}

export function wallsBig(walls: readonly Wall[], expected = true): string {
  const up = walls.filter((wall) => wall.state === "up").length;
  const unknown = walls.filter((wall) => wall.state === "unknown").length;
  const checked = walls.length - unknown;
  if (checked === 0) return "Couldn’t check them";
  if (up === 0) {
    const look = expected ? checked : walls.filter((wall) => wall.state === "look").length;
    return look === 0 ? "Couldn\u2019t check the rest" : look === 1 ? "1 needs a look" : `${look} need a look`;
  }
  return `${up} of ${checked} up${unknown === 0 ? "" : `, ${unknown} not checked`}`;
}

function listed(all: readonly string[]): string {
  const [first, ...rest] = all;
  const words = [first, ...rest.map((one) => one.toLowerCase())];
  return words.length === 1 ? words[0] : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function wallsLine(walls: readonly Wall[], expected: boolean): string {
  const lines: string[] = [];
  const backup = walls.find((wall) => wall.id === "backup");
  if (backup?.state === "down") lines.push(expected ? "No backup has run yet." : "Backups are switched off on purpose for now.");
  const look = walls.filter((wall) => wall.state === "look").map((wall) => wall.name);
  if (look.length > 0) lines.push(`${listed(look)} ${look.length === 1 && !look[0].endsWith("s") ? "needs" : "need"} a look.`);
  const unknown = walls.filter((wall) => wall.state === "unknown").map((wall) => wall.name);
  if (unknown.length > 0) lines.push(unknown.length === walls.length ? "None of the checks behind them answered." : `I couldn’t check ${listed(unknown).toLowerCase().replace("front door", "the front door")}.`);
  return lines.length === 0 ? "Every check behind them came back good." : lines.join(" ");
}

function sinceDay(at: string, now: Date): string {
  const days = daysBetween(new Date(at), now);
  if (now.getTime() - Date.parse(at) < dayMs) return whenWords(at, now).replace(/^at /, "today, ").replace(" at ", ", ");
  if (days < 14) return days === 1 ? "yesterday" : `${days}\u00a0days ago`;
  return days < 60 ? `${Math.floor(days / 7)}\u00a0weeks ago` : `${Math.floor(days / 30)}\u00a0months ago`;
}

export function triesWords(tally: TallyView | null): string | null {
  if (tally === null) return null;
  const wrong = wrongTries(tally);
  return `${wrong === 0 ? "none" : wrong.toLocaleString("en-GB")}${tally.since === null ? "" : ` since ${tally.since}`}`;
}

export function securityUpdates(updates: UpdatesRead | null | undefined, now: Date): string | null {
  if (updates === undefined || updates?.source.state === "off") return null;
  if (updates === null || updates.source.state !== "ok" || updates.security === null) return "couldn’t count them";
  const said = updates.security === 0 ? "none waiting" : `${updates.security}\u00a0waiting`;
  return updates.stale && updates.checkedAt !== null ? `${said}, ${whenShort(updates.checkedAt, now)}` : said;
}

function frontBody(facts: SecurityFacts, wall: Wall, logins: Logins | null | undefined, now: Date): Omit<LookBody, "tone" | "draw"> {
  const wrong = facts.tally === null ? 0 : wrongTries(facts.tally);
  return bodyOf({
    kick: "Front door",
    big: wall.state === "unknown" ? "Couldn’t check" : facts.guard && facts.sessions ? "Guarded" : "Login needed",
    sub: wall.state === "unknown" ? "I couldn’t read how many wrong tries there’ve been today." : `The hub asks who you are first.${wrong > 0 ? ` ${countWord(wrong)} wrong ${wrong === 1 ? "try" : "tries"} at the hub today.` : ""}${wall.state === "look" && wrong === 0 ? " Something about logging in needs a look." : ""}`,
    rows: [
      ["Logged in", logins === null || logins === undefined ? null : `${logins.count} ${logins.count === 1 ? "place" : "places"}`],
      ["Last login", logins?.newest == null ? null : sinceDay(logins.newest, now)],
      ["Admin pages", facts.adminReach === null ? null : facts.adminReach === "tailnet" ? "Tailscale only" : "anyone on the Wi\u2011Fi"],
    ],
    tone: "watch",
  });
}

function keysBody(facts: SecurityFacts, wall: Wall, now: Date): Omit<LookBody, "tone" | "draw"> {
  const { scan } = facts;
  const soonest = [...(facts.expiries ?? [])].sort((a, b) => a.daysLeft - b.daysLeft)[0];
  const sub = scan === null || scan.state === "other" ? "I can’t see how the last scan of your code went." : scan.state === "failed" ? "The last scan of your code didn’t pass. It found something, or it couldn’t run: GitHub says which." : "The last scan found none in your code.";
  return bodyOf({
    kick: "Passwords and keys",
    big: scan === null || scan.state === "other" ? "Not checked" : scan.state === "failed" ? "Scan didn’t pass" : wall.state === "look" ? "One’s run out" : "Scan’s clear",
    sub: `${sub}${facts.expiries === null ? " The list of what runs out couldn’t be read." : ""}`,
    rows: [
      ["Scanned", scan?.at == null ? null : sinceDay(scan.at, now)],
      ["The hub’s own", "long enough"],
      ["Next to run out", soonest === undefined ? null : soonest.overdue ? "one already has" : soonest.daysLeft === 0 ? "today" : `in ${soonest.daysLeft}\u00a0${soonest.daysLeft === 1 ? "day" : "days"}`],
    ],
    tone: "watch",
  });
}

export function hiddenWords(hidden: readonly string[]): string | null {
  const three: string[] = [];
  for (const name of hidden) {
    if (three.length === 3 || [...three, name].join(", ").length > 30) break;
    three.push(name);
  }
  return three.length === 0 ? null : three.join(", ");
}

function guestsBody(facts: SecurityFacts, unnamed: number | null): Omit<LookBody, "tone" | "draw"> {
  const seen = facts.guests;
  if (seen === null) return bodyOf({ kick: "Guests", big: "No guest mode", sub: "Anyone looking at the wall sees all of it.", tone: "watch" });
  const lan = facts.adminReach === "lan" ? " The admin pages’ logins show to anyone on it." : facts.adminReach === null ? " I can’t check who can open the admin pages." : "";
  return bodyOf({
    kick: "Guests",
    big: seen.on ? "Guest mode’s on" : "Guest mode’s off",
    sub: `${seen.on ? "Your private pages are hidden. They’re still on your Wi\u2011Fi." : "When it’s on, your private pages hide. They’re still on your Wi\u2011Fi."}${lan}`,
    rows: [
      [seen.on ? "They see" : "They’d see", `${seen.sees} of ${seen.pages} pages`],
      [seen.on ? "They can’t see" : "They wouldn’t", hiddenWords(seen.hidden)],
      ["Not named", unnamed === null ? null : unnamed === 0 ? "none here now" : `${unnamed} ${unnamed === 1 ? "device" : "devices"} here`],
    ],
    tone: "watch",
  });
}

const keeps: readonly [string, string] = ["Keeps", "7 days, 4 weeks, 6 months"];

export function drillWords(drill: DrillRead | null | undefined, now: Date): string | null {
  if (drill === undefined || drill?.source.state === "off") return null;
  if (drill === null || (drill.source.state === "failed" && drill.source.why !== drillWhys.notYet)) return "couldn’t check";
  if (drill.source.state !== "ok" || drill.result === null) return "not run yet";
  const when = drill.checkedAt === null ? "" : `, ${sinceDay(drill.checkedAt, now)}`;
  return `${drill.result === "fail" ? "failed" : "worked"}${when}`;
}

function backupBody(facts: SecurityFacts, wall: Wall, now: Date): Omit<LookBody, "tone" | "draw"> {
  const lose = "If the disk died, you’d lose what’s only on this server.";
  const plan = facts.backupDays === undefined ? null : `one every ${facts.backupDays === 1 ? "day" : `${facts.backupDays} days`}`;
  if (wall.state === "unknown") return bodyOf({ kick: "Backups", big: "Couldn’t check", sub: "The backup’s own notes couldn’t be read, so I can’t say how it’s doing.", rows: [["Expected", plan], keeps], tone: "watch" });
  if (wall.state === "down") return bodyOf({ kick: "Backups", big: "None yet", sub: lose, rows: [plan === null ? ["Right now", "off on purpose"] : ["Expected", plan], ["When it’s on", "every night"], keeps], tone: "watch" });
  const good = facts.backup === null ? null : lastGoodTime(facts.backup);
  const big: Record<string, string> = { "last failed": "Last one failed", overdue: "Overdue", "test failed": "Test restore failed", "up to date": "Up to date" };
  const sub = wall.state === "up" ? "The last run finished, and it’s recent." : good === null ? lose : "What’s changed since the last good one is only on this server.";
  return bodyOf({ kick: "Backups", big: big[wall.says] ?? "Needs a look", sub: wall.says === "test failed" ? "The last backup ran, but putting it back didn’t work." : sub, rows: [["Last good one", good === null ? "none yet" : sinceDay(good, now)], ["Test restore", drillWords(facts.drill, now)], keeps], tone: "watch" });
}

export function securityLook(parts: SecurityParts): LookReader | undefined {
  if (parts.tally === undefined) return undefined;
  return async ({ now, guest, tab }) => {
    const page = (tabs: LookTab[]) => pageOf({ id: "security", title: "Security", under: "How safe each bit is", now, guest, opens: tab, tabs });
    if (guest) return page([]);
    const read = async <T>(asked: (() => Promise<T | null> | T | null) | undefined): Promise<T | null | undefined> => (asked === undefined ? undefined : within(Promise.resolve().then(asked)));
    const [tally, logins, scan, expiries, sight, devices, backup, drill, updates] = await Promise.all([read(parts.tally), read(parts.logins), read(parts.scan), read(parts.expiries), read(parts.guests), read(parts.devices), read(parts.backup), read(parts.drill), read(parts.updates)]);
    const facts: SecurityFacts = { guard: parts.guard === true, sessions: parts.sessions === true, tally: tally ?? null, scan: scan ?? null, expiries, guests: sight ?? null, adminReach: parts.adminReach?.() ?? null, backup: backup ?? null, backupDays: parts.backupDays, drill };
    const walls = wallsOf(facts, now);
    const drawn = walls.map(({ id, name, state, says }) => ({ id, name, says, state }));
    const unnamed = devices === null || devices === undefined || devices.scout.state !== "ok" ? null : devices.devices.filter((device) => device.online === true && !device.named).length;
    const one = (id: WallId, body: (wall: Wall) => Omit<LookBody, "tone" | "draw">): LookTab => {
      const wall = walls.find((each) => each.id === id) as Wall;
      return { id, name: wall.name, body: { ...body(wall), tone: tones[wall.state], draw: { walls: drawn, on: id } } };
    };
    return page([
      { id: "security", name: "Everything", body: bodyOf({ kick: "Your walls", big: wallsBig(walls, parts.backupDays !== undefined), sub: wallsLine(walls, parts.backupDays !== undefined), rows: [["Last checked", clockOf(now)], ["Wrong tries today", triesWords(facts.tally)], ["Security updates", securityUpdates(updates, now)]], tone: "jarvis", draw: { walls: drawn, on: null } }) },
      one("frontdoor", (wall) => frontBody(facts, wall, logins, now)),
      one("keys", (wall) => keysBody(facts, wall, now)),
      one("guests", () => guestsBody(facts, unnamed)),
      one("backup", (wall) => backupBody(facts, wall, now)),
    ]);
  };
}
