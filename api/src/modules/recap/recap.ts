import type { HubEvent } from "../events/feed.js";
import { londonNow } from "../trains/alerts.js";
import { dayAfter, londonMidnight, weekStartOf } from "../playtime/log.js";

export const recapSpans = ["today", "yesterday", "week"] as const;
export type RecapSpan = (typeof recapSpans)[number];
export type DayVisit = { id: string; name: string; from: string; to: string | null };
export type VisitDay = { day: string; visits: DayVisit[] };
export type RecapSources = {
  days?: () => Promise<VisitDay[]>;
  events?: (day: string) => HubEvent[] | null;
  played?: (from: number, to: number) => Promise<number>;
  week?: () => Promise<{ minutes: number; lastWeek: number }>;
  commits?: (days: number, now: Date) => Promise<Map<string, number>>;
};
export type Stay = { name: string | null; home: boolean; from: string; to: string | null };
export type HouseCounts = { reminders: number; walks: number; feeds: number; notes: number; deals: number; achievements: number };
export type DayFacts = { day: string; up: string | null; stays: Stay[] | null; played: number | null; commits: number | null; house: HouseCounts | null };
export type WeekFacts = { from: string; to: string; days: number; daysOut: number | null; places: Array<{ name: string | null; days: number }> | null; played: number | null; lastWeek: number | null; commits: number | null; busiest: { day: string; commits: number } | null };
export type DayRecap = { kind: "day"; span: "today" | "yesterday"; at: string; names: boolean; sentences: [string, string, string]; facts: DayFacts };
export type WeekRecap = { kind: "week"; span: "week"; at: string; names: boolean; sentences: [string, string, string]; facts: WeekFacts };
export type Recap = DayRecap | WeekRecap;

export const homePlace = "home";
export const sourceWaitMs = 5_000;
export const mostNamed = 3;
export const weekDays = 7;

const timeFormat = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

export function clockOf(iso: string): string {
  return timeFormat.format(new Date(iso));
}

export function weekdayName(day: string): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long" }).format(new Date(`${day}T12:00:00Z`));
}

export function within<Value>(work: () => Promise<Value>, ms = sourceWaitMs): Promise<Value | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    let started: Promise<Value>;
    try {
      started = work();
    } catch {
      clearTimeout(timer);
      resolve(null);
      return;
    }
    started.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}

export function houseOf(events: HubEvent[]): HouseCounts {
  const count = (kind: HubEvent["kind"]) => events.filter((event) => event.kind === kind).length;
  return { reminders: count("reminder.due"), walks: count("dogs.walked"), feeds: count("dogs.fed"), notes: count("note.arrived"), deals: count("deal.found"), achievements: count("game.achievement") };
}

export function upOf(events: HubEvent[]): string | null {
  const up = events.find((event) => event.kind === "morning.up");
  return up === undefined ? null : clockOf(up.at);
}

export function visitsIn(days: VisitDay[], from: number, to: number): DayVisit[] {
  return days
    .flatMap((one) => one.visits)
    .filter((visit) => Date.parse(visit.from) < to && (visit.to === null || Date.parse(visit.to) > from))
    .map((visit) => ({ ...visit, from: Date.parse(visit.from) < from ? new Date(from).toISOString() : visit.from, to: visit.to !== null && Date.parse(visit.to) >= to ? null : visit.to }));
}

export function staysOf(visits: DayVisit[], names: boolean): Stay[] {
  return [...visits].sort((a, b) => Date.parse(a.from) - Date.parse(b.from)).map((visit) => ({ name: names ? visit.name : null, home: visit.id === homePlace, from: clockOf(visit.from), to: visit.to === null ? null : clockOf(visit.to) }));
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

function times(count: number): string {
  return count === 1 ? "once" : count === 2 ? "twice" : `${count} times`;
}

export function durationWords(minutes: number): string {
  const whole = Math.round(minutes);
  const hours = Math.floor(whole / 60);
  const rest = whole % 60;
  if (hours === 0) return plural(rest, "minute");
  if (rest === 0) return plural(hours, "hour");
  return `${plural(hours, "hour")} ${plural(rest, "minute")}`;
}

export function listWords(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function stayWords(stay: Stay): string {
  return stay.to === null ? `${stay.name ?? "one of your places"} from ${stay.from}` : `${stay.name ?? "one of your places"} from ${stay.from} to ${stay.to}`;
}

function homeWords(stays: Stay[], when: string): string {
  const last = stays[stays.length - 1];
  if (last.to !== null) return `you were at home until ${last.to}`;
  return stays.length === 1 ? `you stayed home ${when}` : `you were at home until ${stays[0].to}, and home by ${last.from}`;
}

export function placesSentence(facts: DayFacts, when: string): string {
  if (facts.stays === null) return facts.up === null ? `I can't say where you went ${when}.` : `You were up at ${facts.up}.`;
  const away = facts.stays.filter((stay) => !stay.home);
  const homeAfter = facts.stays.filter((stay) => stay.home && (away.length === 0 || stay.from >= away[away.length - 1].from));
  const up = facts.up === null ? "" : `You were up at ${facts.up}, then `;
  const start = (text: string) => (up === "" ? `${capital(text)}` : `${up}${text}`);
  if (away.length === 0) return facts.stays.length === 0 ? (facts.up === null ? `The hub didn't see you at any of your places ${when}.` : `You were up at ${facts.up}.`) : `${start(homeWords(facts.stays, when))}.`;
  const back = homeAfter.length > 0 && away[away.length - 1].to !== null ? `, and home by ${homeAfter[homeAfter.length - 1].from}` : "";
  if (away.every((stay) => stay.name === null)) {
    const first = away[0].from;
    const last = away[away.length - 1].to;
    const span = last === null ? `from ${first}` : `from ${first} to ${last}`;
    return `${start(`you went out to your places ${times(away.length)}, ${span}`)}${back}.`;
  }
  const named = away.slice(0, mostNamed).map(stayWords);
  const more = away.length > mostNamed ? [`${plural(away.length - mostNamed, "more place")}`] : [];
  return `${start(`you were at ${listWords([...named, ...more])}`)}${back}.`;
}

export function doingSentence(played: number | null, commits: number | null, when: string): string {
  const parts: string[] = [];
  if (played !== null && Math.round(played) > 0) parts.push(`played games for ${durationWords(played)}`);
  if (commits !== null && commits > 0) parts.push(`made ${plural(commits, "commit")}`);
  if (parts.length > 0) return `You ${listWords(parts)}.`;
  if (played === null && commits === null) return `There's nothing from games or code ${when}.`;
  const none = [played === null ? null : "games", commits === null ? null : "commits"].filter((part): part is string => part !== null);
  return `No ${listWords(none).replace(" and ", " or ")} ${when}.`;
}

export function houseSentence(house: HouseCounts | null, when: string): string {
  if (house === null) return `That's ${when === "today" ? "your day so far" : "the day"}.`;
  const parts: string[] = [];
  if (house.reminders > 0) parts.push(`${plural(house.reminders, "reminder")} went off`);
  if (house.walks > 0) parts.push(`the dogs were walked ${times(house.walks)}`);
  if (house.feeds > 0) parts.push(`the dogs were fed ${times(house.feeds)}`);
  if (house.notes > 0) parts.push(`${plural(house.notes, "note")} reached the brain's inbox`);
  if (house.deals > 0) parts.push(`${plural(house.deals, "deal")} turned up`);
  if (house.achievements > 0) parts.push(`${plural(house.achievements, "achievement")} unlocked`);
  if (parts.length === 0) return `It was a quiet day on the hub.`;
  return `On the hub, ${listWords(parts.slice(0, 3))}.`;
}

export function weekPlacesSentence(facts: WeekFacts): string {
  if (facts.daysOut === null || facts.places === null) return "I can't say where you went this week.";
  if (facts.daysOut === 0) return `The hub didn't see you out at your places this week.`;
  const out = `This week you were out on ${facts.daysOut} of ${plural(facts.days, "day")}`;
  if (facts.places.every((place) => place.name === null)) return `${out}, at ${facts.places.length === 1 ? "one of your places" : `${facts.places.length} of your places`}.`;
  const named = facts.places.slice(0, mostNamed).map((place, index) => (index === 0 ? `${place.name ?? "one of your places"} (${plural(place.days, "day")})` : `${place.name ?? "one of your places"} (${place.days})`));
  return `${out}, most often at ${listWords(named)}.`;
}

export function weekDoingSentence(facts: WeekFacts): string {
  return doingSentence(facts.played, facts.commits, "this week");
}

export function weekLastSentence(facts: WeekFacts): string {
  if (facts.busiest !== null && facts.busiest.commits > 0) return `Your busiest coding day was ${weekdayName(facts.busiest.day)}, with ${plural(facts.busiest.commits, "commit")}.`;
  if (facts.played !== null && facts.lastWeek !== null) {
    const change = Math.round(facts.played) - Math.round(facts.lastWeek);
    if (change > 0) return `That's ${durationWords(change)} more gaming than last week.`;
    if (change < 0) return `That's ${durationWords(-change)} less gaming than last week.`;
    if (facts.played > 0) return "That's the same gaming as last week.";
  }
  return "That's your week.";
}

export function dayRecap(span: "today" | "yesterday", facts: DayFacts, at: Date, names: boolean): DayRecap {
  const when = span;
  return { kind: "day", span, at: at.toISOString(), names, sentences: [placesSentence(facts, when), doingSentence(facts.played, facts.commits, when), houseSentence(facts.house, when)], facts };
}

export function weekRecap(facts: WeekFacts, at: Date, names: boolean): WeekRecap {
  return { kind: "week", span: "week", at: at.toISOString(), names, sentences: [weekPlacesSentence(facts), weekDoingSentence(facts), weekLastSentence(facts)], facts };
}

export function daysFrom(from: string, to: string): string[] {
  const days: string[] = [];
  for (let day = from; day <= to && days.length < 31; day = dayAfter(day, 1)) days.push(day);
  return days;
}

export type Recaps = { day(span: "today" | "yesterday", names: boolean, now?: Date): Promise<DayRecap>; week(names: boolean, now?: Date): Promise<WeekRecap> };

export function createRecaps(sources: RecapSources, options: { waitMs?: number; now?: () => Date } = {}): Recaps {
  const now = options.now ?? (() => new Date());
  const waitMs = options.waitMs ?? sourceWaitMs;
  const visitDays = async () => (sources.days === undefined ? null : await within(sources.days, waitMs));
  const commitDays = async (days: number, at: Date) => (sources.commits === undefined ? null : await within(() => (sources.commits as NonNullable<RecapSources["commits"]>)(days, at), waitMs));
  return {
    async day(span, names, at = now()) {
      const today = londonNow(at).day;
      const day = span === "today" ? today : dayAfter(today, -1);
      const from = londonMidnight(day);
      const to = span === "today" ? at.getTime() : londonMidnight(today);
      const [visits, played, commits] = await Promise.all([visitDays(), sources.played === undefined ? null : within(() => (sources.played as NonNullable<RecapSources["played"]>)(from, to), waitMs), commitDays(weekDays, at)]);
      const events = sources.events?.(day) ?? null;
      const facts: DayFacts = {
        day,
        up: events === null ? null : upOf(events),
        stays: visits === null ? null : staysOf(visitsIn(visits, from, to), names),
        played: played === null ? null : Math.round(played),
        commits: commits === null ? null : (commits.get(day) ?? 0),
        house: events === null ? null : houseOf(events),
      };
      return dayRecap(span, facts, at, names);
    },
    async week(names, at = now()) {
      const today = londonNow(at).day;
      const start = weekStartOf(at.getTime());
      const days = daysFrom(start, today);
      const [visits, week, commits] = await Promise.all([visitDays(), sources.week === undefined ? null : within(sources.week, waitMs), commitDays(weekDays, at)]);
      let daysOut: number | null = null;
      let places: WeekFacts["places"] = null;
      if (visits !== null) {
        const inWeek = visits.filter((one) => one.day >= start && one.day <= today);
        const byPlace = new Map<string, { name: string; days: Set<string> }>();
        const out = new Set<string>();
        for (const one of inWeek) {
          for (const visit of one.visits) {
            if (visit.id === homePlace) continue;
            out.add(one.day);
            const known = byPlace.get(visit.id) ?? { name: visit.name, days: new Set<string>() };
            known.days.add(one.day);
            byPlace.set(visit.id, known);
          }
        }
        daysOut = out.size;
        places = [...byPlace.values()].sort((a, b) => b.days.size - a.days.size || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)).map((place) => ({ name: names ? place.name : null, days: place.days.size }));
      }
      let busiest: WeekFacts["busiest"] = null;
      let total: number | null = null;
      if (commits !== null) {
        total = 0;
        for (const day of days) {
          const count = commits.get(day) ?? 0;
          total += count;
          if (count > 0 && (busiest === null || count > busiest.commits)) busiest = { day, commits: count };
        }
      }
      const facts: WeekFacts = { from: start, to: today, days: days.length, daysOut, places, played: week === null ? null : Math.round(week.minutes), lastWeek: week === null ? null : Math.round(week.lastWeek), commits: total, busiest };
      return weekRecap(facts, at, names);
    },
  };
}
