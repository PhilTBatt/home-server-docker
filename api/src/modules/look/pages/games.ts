import type { GameNow } from "../../games/now.js";
import { nextLondon } from "../../modes/modes.js";
import { dayAfter, joinGapMs, londonMidnight, minutesIn, noteTick, playedMinutes, weekStartOf, type PlaySession } from "../../playtime/log.js";
import { londonLocalMs } from "../../rtt/clock.js";
import { steamWhys } from "../../steam/read.js";
import type { SteamRead } from "../../steam/types.js";
import type { XboxRead } from "../../xbox/types.js";
import { dateWords, dayOf, dayWords, first, gap, halfHours, halves, many, noAnswerBody, numberWord, onDay, spanWords } from "../media-words.js";
import { bodyOf, emptyBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTone } from "../types.js";

export type GamesParts = {
  sessions?: () => Promise<{ sessions: PlaySession[]; playing: GameNow | null }>;
  steam?: () => SteamRead;
  xbox?: () => XboxRead;
  bedtimeFrom?: number | null;
  alertsHeld?: () => number;
};
export type Played = { key: string; platform: PlaySession["platform"]; id: string; name: string; minutes: number };

export const gamesNamed = 3;
export const mostlyShare = 0.4;
export const usualWeeks = 8;
export const usualLeast = 5;
export const pastBedMs = 6 * 3_600_000;
const tones: LookTone[] = ["media", "jarvis", "civic"];
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayMs = 24 * 3_600_000;
const londonClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function clockMinutes(at: Date): number {
  const [hour, minute] = londonClock.format(at).split(":").map(Number);
  return hour * 60 + minute;
}

function nameOf(game: { platform: string; name: string }): string {
  return game.platform === "console" ? "Something on the Xbox" : game.name;
}

export function playedBy(sessions: readonly PlaySession[], from: number, to: number): Played[] {
  const games = new Map<string, Played>();
  for (const one of sessions) {
    const minutes = minutesIn(one, from, to);
    if (minutes <= 0) continue;
    const key = `${one.platform}:${one.id}`;
    games.set(key, { key, platform: one.platform, id: one.id, name: nameOf(one), minutes: (games.get(key)?.minutes ?? 0) + minutes });
  }
  return [...games.values()].sort((a, b) => b.minutes - a.minutes || (a.name < b.name ? -1 : 1));
}

function firstSeen(sessions: readonly PlaySession[]): string | null {
  return sessions.reduce<string | null>((soonest, one) => (soonest === null || one.start < soonest ? one.start : soonest), null);
}

export function usually(sessions: readonly PlaySession[], now: number): string | null {
  const lately = sessions.filter((one) => Date.parse(one.start) >= now - usualWeeks * 7 * dayMs && Date.parse(one.start) <= now);
  if (lately.length < usualLeast) return null;
  const starts = lately.map((one) => {
    const [hour, minute] = londonClock.format(new Date(one.start)).split(":").map(Number);
    return (hour < 6 ? hour + 24 : hour) * 60 + minute;
  }).sort((a, b) => a - b);
  const hour = Math.floor(starts[Math.floor((starts.length - 1) / 2)] / 60) % 24;
  if (hour === 0) return "after midnight";
  if (hour === 12) return "after midday";
  const said = `after ${numberWord(hour % 12)}`;
  return hour >= 17 ? said : hour > 12 ? `${said} in the afternoon` : `${said} in the morning`;
}

function namesOf(days: readonly string[]): string | null {
  if (days.length === 0) return null;
  if (days.length === 1) return days[0];
  return days.length === 2 ? `${days[0]} and ${days[1]}` : `${numberWord(days.length)} days`;
}

export function comparedWith(minutes: number, before: number): string {
  const more = minutes - before;
  const half = Math.round(Math.abs(more) / 30);
  if (half === 0) return "About the same as by now last week.";
  const hours = halves(half * 30);
  const said = half === 1 ? "Half an hour" : half % 2 === 0 && half <= 24 ? first(numberWord(half / 2)) : hours;
  const unit = half === 1 ? "" : half === 2 ? `${gap}hour` : `${gap}hours`;
  return `${said}${unit} ${more < 0 ? "less" : "more"} than by now last week.`;
}

function hoursShort(minutes: number): string {
  return minutes < 15 ? `${Math.max(1, Math.round(minutes))}${gap}min` : `${halves(Math.max(30, minutes))}${gap}h`;
}

function keptPrivate(parts: Pick<GamesParts, "steam">): boolean {
  try {
    return parts.steam?.().source.why === steamWhys.private;
  } catch {
    return false;
  }
}

function quietSources(parts: GamesParts): string[] {
  const failed: string[] = [];
  try {
    if (parts.steam !== undefined && parts.steam().source.state === "failed" && !keptPrivate(parts)) failed.push("Steam");
    if (parts.xbox !== undefined && parts.xbox().source.state === "failed") failed.push("Xbox");
  } catch {
    return failed;
  }
  return failed;
}

function notAnswering(parts: GamesParts): string {
  const failed = quietSources(parts);
  const hidden = keptPrivate(parts) ? " Steam says your profile isn’t public, so I may not see what you play there." : "";
  return failed.length === 0 ? hidden : ` ${failed.join(" and ")} ${failed.length === 1 ? "isn’t" : "aren’t"} answering, so today may be short.${hidden}`;
}

export function playingSince(playing: GameNow, sessions: readonly PlaySession[]): number | null {
  if (playing.since === null) return null;
  const own = sessions.filter((one) => one.platform === playing.platform && one.id === playing.id).sort((a, b) => b.end.localeCompare(a.end));
  return own.reduce((since, one) => (Date.parse(one.end) >= since - joinGapMs ? Math.min(since, Date.parse(one.start)) : since), Date.parse(playing.since));
}

function lastPlayed(sessions: readonly PlaySession[]): PlaySession | null {
  return sessions.reduce<PlaySession | null>((latest, one) => (latest === null || one.end > latest.end ? one : latest), null);
}

export function weekBody(sessions: readonly PlaySession[], now: Date, trouble = "", from: { steam: boolean; xbox: boolean } = { steam: true, xbox: true }): LookBody {
  const at = now.getTime();
  const start = weekStartOf(at);
  const began = londonMidnight(start);
  const total = playedMinutes(sessions, began, at);
  const kept = firstSeen(sessions);
  if (total < 1) {
    const last = lastPlayed(sessions);
    return emptyBody({ kick: "This week", big: "Nothing played yet", sub: `${last === null ? `Play something on ${from.steam && from.xbox ? "Steam or the Xbox" : from.xbox ? "the Xbox" : "Steam"} and it’ll be here within minutes.` : `Last was ${nameOf(last)}, ${onDay(last.end, now)}.`}${trouble}`, tone: "civic" });
  }
  const today = dayOf(at);
  const lastFrom = londonMidnight(dayAfter(start, -7));
  const lastTo = londonLocalMs(dayAfter(today, -7), clockMinutes(now));
  const games = playedBy(sessions, began, at);
  const named = games.slice(0, gamesNamed);
  const rest = games.length > gamesNamed;
  const days = weekdays.map((name, i) => {
    const day = dayAfter(start, i);
    const dayFrom = londonMidnight(day);
    const dayTo = Math.min(at, londonMidnight(dayAfter(day, 1)));
    const minutes = dayFrom >= at ? 0 : playedMinutes(sessions, dayFrom, dayTo);
    const each = dayFrom >= at ? [] : playedBy(sessions, dayFrom, dayTo);
    const sum = each.reduce((all, game) => all + game.minutes, 0);
    const parts = [...named.map((game) => each.find((one) => one.key === game.key)?.minutes ?? 0), each.filter((one) => !named.some((game) => game.key === one.key)).reduce((all, game) => all + game.minutes, 0)];
    return { name, day, minutes, ahead: day > today, watched: kept !== null && dayTo > Date.parse(kept), parts: parts.map((one) => (sum === 0 ? 0 : (one * minutes) / sum / 60)) };
  });
  const best = days.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  const none = days.filter((day) => day.day < today && day.minutes < 1 && day.watched).map((day) => day.name);
  const compared = kept === null || Date.parse(kept) > lastFrom ? (kept !== null && Date.parse(kept) > began ? `I’ve only been counting since ${dayWords(kept, now)}.` : "") : comparedWith(total, playedMinutes(sessions, lastFrom, lastTo));
  const mostly = best.minutes / total > mostlyShare && days.filter((day) => day.minutes >= 1).length > 1 ? ` Mostly ${best.name}.` : "";
  return bodyOf({
    kick: "This week",
    big: halfHours(total),
    sub: `${compared}${mostly}${trouble}`.trim(),
    tone: "civic",
    rows: [["Best day", `${best.name}, ${hoursShort(best.minutes)}`], ["None at all", namesOf(none)], ["Usually", usually(sessions, at)]],
    draw: {
      look: "days",
      games: [...named.map((game, i) => ({ name: game.name, tone: tones[i] })), ...(rest ? [{ name: "The rest", tone: "stone" }] : [])],
      days: days.map((day) => ({ name: day.name.slice(0, 3), label: day.minutes < 1 ? "" : hoursShort(day.minutes), parts: day.parts, best: day.name === best.name, ahead: day.ahead })),
    },
  });
}

export function shareWords(share: number, games: number): string {
  if (games === 1) return "The only one this week.";
  if (share >= 0.9) return "Nearly your whole week.";
  if (share >= 0.55) return "Most of your week.";
  if (share >= 0.49) return "Half your week.";
  if (share >= 0.4) return "Nearly half your week.";
  if (share >= 0.3) return "About a third of your week.";
  return `The most of ${numberWord(games)} games.`;
}

export function achievementsOf(game: { platform: string; id: string }, parts: Pick<GamesParts, "steam" | "xbox">): string | null {
  try {
    if (game.platform === "steam") {
      const one = parts.steam?.().achievements.find((each) => String(each.appid) === game.id);
      return one === undefined || one.total < 1 ? null : `${one.unlocked} of ${one.total}`;
    }
    const one = game.platform === "xbox" ? parts.xbox?.().recent.find((each) => each.id === game.id)?.achievements : null;
    return one === null || one === undefined || one.total < 1 ? null : `${one.unlocked} of ${one.total}`;
  } catch {
    return null;
  }
}

export function totalOf(game: { platform: string; id: string }, sessions: readonly PlaySession[], parts: Pick<GamesParts, "steam">, now: Date): string | null {
  if (game.platform === "steam") {
    try {
      const minutes = parts.steam?.().recent?.games.find((one) => String(one.appid) === game.id)?.minutesForever;
      if (minutes !== undefined && minutes > 0) return halfHours(minutes < 600 ? minutes : Math.round(minutes / 60) * 60);
    } catch {
      return null;
    }
  }
  const own = sessions.filter((one) => one.platform === game.platform && one.id === game.id);
  const since = firstSeen(sessions);
  return own.length === 0 || since === null ? null : `${hoursShort(own.reduce((sum, one) => sum + minutesIn(one, 0, now.getTime()), 0))} since ${dateWords(since, now)}`;
}

export function gamesBody(sessions: readonly PlaySession[], now: Date, parts: Pick<GamesParts, "steam" | "xbox">): LookBody | null {
  const at = now.getTime();
  const from = londonMidnight(weekStartOf(at));
  const total = playedMinutes(sessions, from, at);
  const games = playedBy(sessions, from, at);
  if (total < 1 || games.length === 0) return null;
  const words = (game: Played) => {
    const own = sessions.filter((one) => `${one.platform}:${one.id}` === game.key);
    const seen = firstSeen(own);
    return {
      big: game.name,
      sub: shareWords(Math.min(1, game.minutes / total), games.length),
      rows: [["Total so far", totalOf(game, sessions, parts, now)], ["First seen", seen === null ? null : dateWords(seen, now)], ["Achievements", achievementsOf(game, parts)]] as [string, string | null][],
    };
  };
  const named = games.slice(0, games.length === gamesNamed + 1 ? gamesNamed + 1 : gamesNamed);
  const rest = games.length - named.length;
  const left = Math.max(0, total - named.reduce((sum, game) => sum + game.minutes, 0));
  return bodyOf({
    kick: "Where it went",
    ...words(games[0]),
    tone: "media",
    draw: {
      look: "split",
      total: hoursShort(total),
      rows: [...named.map((game, i) => ({ name: game.name, share: game.minutes, label: halfHours(game.minutes), tone: tones[i] ?? "stone" })), ...(rest > 0 && left >= 1 ? [{ name: "The rest", share: left, label: halfHours(left), tone: "stone" }] : [])],
    },
  });
}

export function bedOf(now: Date, bedtimeFrom: number | null | undefined): { left: string; label: string; ms: number } | null {
  if (bedtimeFrom === null || bedtimeFrom === undefined) return null;
  const ms = nextLondon(now, bedtimeFrom).getTime() - now.getTime();
  return ms > dayMs - pastBedMs ? { left: "it’s past bedtime", label: "Past bedtime", ms: 0 } : { left: spanWords(ms / 60_000), label: `Bed in ${spanWords(ms / 60_000)}`, ms };
}

function unlockedSince(parts: Pick<GamesParts, "steam" | "xbox">, since: string): number {
  try {
    const steam = parts.steam?.().achievements.flatMap((game) => game.latest.map((one) => one.unlockedAt)) ?? [];
    const xbox = parts.xbox?.().achievements.map((one) => one.unlockedAt) ?? [];
    return [...steam, ...xbox].filter((at): at is string => typeof at === "string" && Date.parse(at) >= Date.parse(since)).length;
  } catch {
    return 0;
  }
}

export function nowBody(playing: GameNow, sessions: readonly PlaySession[], now: Date, parts: Pick<GamesParts, "steam" | "xbox" | "bedtimeFrom" | "alertsHeld">): LookBody {
  const at = now.getTime();
  const began = playingSince(playing, sessions);
  const since = began === null ? null : Math.min(at, began);
  const minutes = since === null ? 0 : (at - since) / 60_000;
  const whole = Math.round(minutes);
  const bed = bedOf(now, parts.bedtimeFrom);
  const midnight = londonMidnight(dayOf(at));
  const today = Math.max(playedMinutes(sessions, midnight, at), since === null ? 0 : (at - Math.max(since, midnight)) / 60_000);
  const unlocked = since === null || playing.platform === "console" ? 0 : unlockedSince(parts, new Date(since).toISOString());
  const tonight = [at, since ?? at].every((one) => ((hour) => hour >= 18 || hour < 6)(Number(londonClock.format(one).slice(0, 2))));
  const held = parts.alertsHeld?.() ?? 0;
  const lasting = whole < 1 ? "Just started." : `Playing for ${whole < 60 ? many(whole, "minute") : spanWords(whole)}.`;
  return bodyOf({
    kick: playing.platform === "steam" ? "On Steam" : playing.platform === "xbox" ? "On the Xbox" : "Playing now",
    big: nameOf(playing),
    sub: `${playing.platform === "console" ? `${whole < 1 ? "It’s just come on" : `It’s been on for ${whole < 60 ? many(whole, "minute") : spanWords(whole)}`}. I can’t see which game.` : lasting}${held > 0 ? ` ${many(held, "alert")} saved for the next summary.` : ""}`,
    tone: "jarvis",
    rows: [bed === null ? null : [bed.ms === 0 ? "Bed" : "Bed in", bed.left], ["Today", today < 1 ? null : spanWords(today)], ["Achievements", unlocked === 0 ? null : `${unlocked}${gap}${tonight ? "tonight" : "so far"}`]],
    draw: { look: "now", value: whole < 60 ? String(whole) : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`, unit: whole < 60 ? (whole === 1 ? "minute" : "minutes") : "hours", share: bed === null ? null : bed.ms === 0 ? 1 : Math.min(1, (at - (since ?? at)) / (at - (since ?? at) + bed.ms)), label: bed?.label ?? "" },
  });
}

export function gamesLook(parts: GamesParts): LookReader | undefined {
  const { sessions: read } = parts;
  if (read === undefined) return undefined;
  let worked: Date | null = null;
  return async ({ guest, now }) => {
    const page = { id: "games", title: "Games", under: "How you’ve played", now, guest };
    if (guest) return pageOf({ ...page, tabs: [] });
    const got = await within(read());
    if (got === null) return pageOf({ ...page, tabs: [{ id: "games", name: "This week", body: noAnswerBody("the play log", worked, now) }] });
    worked = now;
    const sessions = got.playing === null || got.playing.platform === "console" ? got.sessions : noteTick(got.sessions, [got.playing], now.getTime());
    const which = gamesBody(sessions, now, parts);
    return pageOf({
      ...page,
      tabs: [
        { id: "games", name: "This week", body: weekBody(sessions, now, notAnswering(parts), { steam: parts.steam !== undefined, xbox: parts.xbox !== undefined }) },
        which !== null && { id: "whichgames", name: "Which games", body: which },
        got.playing !== null && { id: "gamenow", name: "Playing now", body: nowBody(got.playing, sessions, now, parts) },
      ],
    });
  };
}
