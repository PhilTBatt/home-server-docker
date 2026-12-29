import { join } from "node:path";
import { guideSearchesKept, guideStepsKept, type GuideBook } from "../deals/guides.js";
import { dealsDir } from "../deals/setup.js";
import type { Commute } from "../commute/log.js";
import { commuteFile, keptDays as commuteDays, keptMost as commuteMost } from "../commute/log.js";
import type { Deckbuilder } from "../deckbuilder/deckbuilder.js";
import { deckbuilderDir, mostRuns as deckbuilderMost } from "../deckbuilder/deckbuilder.js";
import type { Devices } from "../devices/devices.js";
import { defaultDevicesFile, keptDays as deviceDays } from "../devices/settings.js";
import type { DogLog } from "../dogs/log.js";
import { dogLogFile, keptDays as dogDays, keptMost as dogMost } from "../dogs/log.js";
import { eventsFolder, type EventFeed } from "../events/feed.js";
import { watchedFile, type WatchedStore } from "../football/watched.js";
import type { Calendar } from "../google/calendar.js";
import { draftDays, mostDrafts, mostKept, type ClaudePages } from "../canvas/claude-pages.js";
import type { Mail } from "../google/gmail.js";
import { dataDir } from "../modes/setup.js";
import type { DayTally } from "../daymap/tally.js";
import { dayMapFolder, tallyDays, tallyFile } from "../daymap/tally.js";
import type { Location } from "../location/location.js";
import { mostEntries as notebookMost, notebookFolder, type Notebook } from "../notebook/book.js";
import { mostPlays as partyMost, partyFile, type Party } from "../party/party.js";
import { mostDays as locationSummaryDays } from "../location/location.js";
import { locationFolder } from "../location/store.js";
import { keptDays as patternDays } from "../patterns/patterns.js";
import type { Patterns } from "../patterns/service.js";
import { keptDays as playDays } from "../playtime/log.js";
import { playTimeFolder, sessionsFile, type PlayTime } from "../playtime/watch.js";
import type { JarvisLogDesk, JarvisLog } from "./jarvis.js";
import { bytesOn, type PersonalStore } from "./stores.js";

export type StoreParts = {
  events?: EventFeed;
  diary?: boolean;
  wallKeepsYesterday?: boolean;
  patterns?: Patterns;
  playTime?: PlayTime;
  devices?: Devices;
  dogs?: DogLog;
  mail?: Mail;
  calendar?: Calendar;
  football?: WatchedStore;
  dealGuides?: GuideBook;
  jarvis?: JarvisLogDesk;
  commute?: Commute;
  location?: { reader: Location; keepDays: number };
  deckbuilder?: Deckbuilder;
  dayTally?: DayTally;
  notebook?: Notebook;
  claudePages?: { pages: ClaudePages; offWall: (at: number) => void };
  party?: Party;
  files?: { events?: string; patterns?: string; playTime?: string; devices?: string; dogs?: string; football?: string; dealGuides?: string; deckbuilder?: string; location?: string; commute?: string; dayTally?: string; notebook?: string; party?: string };
};

export const footballNoForget = "It's only which matches you've marked watched and when you last tapped: forgetting it would hide those scores again";
export const guidesNoForget = "They're your own guide prices from searches.json: change or remove a search there and its history goes";
export const notebookNoForget = "It's your own record of boards, prints and experiments: delete an entry from the Log on the phone's Workshop page, and copies sent to the brain stay there";
export const diaryNoForget = "The diary's notes are in the brain's inbox, and the hub never deletes a note there: file or delete them in the brain yourself";

const jarvisRows: Record<JarvisLog, { id: string; title: string; holds: string; kept: string }> = {
  answers: { id: "jarvis-answers", title: "Jarvis's answer log", holds: "A line per answer: its times, cost, rating and whether it was spoken, typed or from the phone; never the words", kept: "Until it's forgotten: the log isn't trimmed (jarvis/data/answers.jsonl)" },
  "look-ups": { id: "jarvis-look-ups", title: "Jarvis's look-up log", holds: "A line per look-up: the question that was sent, the sites it used and what went wrong; never the answer", kept: "Until it's forgotten; past 1 MB only its newest 500 KB is kept (jarvis/data/look-ups.jsonl)" },
  "cant-do": { id: "jarvis-cant-do", title: "Jarvis's can't-do list", holds: "A line for each thing he couldn't do, misheard or that failed: when, what you asked in your own words and what he said, cut at 300 characters", kept: "Until it's forgotten here or cleared by voice: it isn't trimmed (jarvis/data/cant-do.jsonl)" },
};

function jarvisStore(desk: JarvisLogDesk, log: JarvisLog): PersonalStore {
  const row = jarvisRows[log];
  return {
    id: row.id,
    title: row.title,
    holds: row.holds,
    kept: row.kept,
    place: "jarvis",
    async count() {
      const told = desk.size(log);
      return { items: told?.size?.lines ?? 0, unit: "lines", bytes: told?.size?.bytes ?? 0, oldest: told?.size?.oldest ?? null };
    },
    async forget() {
      desk.ask(log);
      return "asked";
    },
    waiting: () => desk.asked(log),
    shown: () => desk.size(log) !== null,
  };
}

export function personalStores(parts: StoreParts): PersonalStore[] {
  const files = parts.files ?? {};
  const stores: PersonalStore[] = [];
  const { events, patterns, playTime, devices, dogs, mail, calendar, football, dealGuides, jarvis, deckbuilder, location, commute, dayTally, notebook, party, claudePages } = parts;
  if (events?.kept !== undefined && events.forget !== undefined) {
    const kept = events.kept.bind(events);
    const forget = events.forget.bind(events);
    stores.push({
      id: "events",
      title: "What happened today",
      holds: "The events feed: when modes changed, reminders went off, the dogs were fed, the phone rang and the rest, as kinds and counts",
      kept: parts.wallKeepsYesterday === true ? "Today and yesterday (yesterday for the wall's morning), then deleted" : parts.diary === true ? "Today and yesterday (yesterday for the diary), then deleted" : "Today only, then deleted at midnight",
      place: "disk",
      async count() {
        const held = kept();
        return { items: held.events, unit: "events", bytes: await bytesOn([files.events ?? eventsFolder]), oldest: held.oldest };
      },
      async forget() {
        await forget();
        return "forgot";
      },
    });
  }
  if (parts.diary === true) {
    stores.push({
      id: "diary",
      title: "The diary",
      holds: "Each morning, a note of yesterday's events counted by kind, sent to the brain's inbox",
      kept: "In the brain until you file or delete it; the hub keeps only the last day it wrote",
      place: "brain",
      async count() {
        return { items: null, unit: "notes", bytes: null, oldest: null };
      },
      noForget: diaryNoForget,
    });
  }
  if (patterns?.kept !== undefined && patterns.forget !== undefined) {
    const kept = patterns.kept.bind(patterns);
    const forget = patterns.forget.bind(patterns);
    stores.push({
      id: "patterns",
      title: "Your habits",
      holds: "Per day: when bedtime started, which reminders were snoozed, train changes and backups, and which suggestions were offered",
      kept: `${patternDays} days`,
      place: "disk",
      async count() {
        const held = kept();
        return { items: held.days, unit: "days", bytes: await bytesOn([files.patterns ?? join(dataDir, "patterns.json")]), oldest: held.days === 0 ? null : `${held.since}T00:00:00.000Z` };
      },
      async forget(now) {
        await forget(now);
        return "forgot";
      },
    });
  }
  if (playTime?.forget !== undefined) {
    const forget = playTime.forget.bind(playTime);
    stores.push({
      id: "playtime",
      title: "Play time",
      holds: "Each game session from Steam and Xbox: the game, when it started and when it ended",
      kept: `A year (${playDays} days)`,
      place: "disk",
      async count() {
        await playTime.load();
        const held = playTime.view().kept;
        return { items: held.sessions, unit: "sessions", bytes: await bytesOn([files.playTime ?? join(playTimeFolder, sessionsFile)]), oldest: held.from };
      },
      async forget() {
        await forget();
        return "forgot";
      },
    });
  }
  if (devices?.history !== undefined && devices.forgetHistory !== undefined) {
    const history = devices.history.bind(devices);
    const forget = devices.forgetHistory.bind(devices);
    stores.push({
      id: "devices",
      title: "Device history",
      holds: "Which hours each device on the home network was online; forgetting it keeps which devices the hub knows and your names for them",
      kept: `${deviceDays} days`,
      place: "disk",
      async count() {
        const held = await history();
        return { items: held.days, unit: "device-days", bytes: await bytesOn([files.devices ?? defaultDevicesFile]), oldest: held.oldest === null ? null : `${held.oldest}T00:00:00.000Z` };
      },
      async forget() {
        await forget();
        return "forgot";
      },
    });
  }
  if (dogs?.kept !== undefined && dogs.forget !== undefined) {
    const kept = dogs.kept.bind(dogs);
    const forget = dogs.forget.bind(dogs);
    stores.push({
      id: "dogs",
      title: "The dog log",
      holds: "When the dogs were fed and walked, and whether it was logged by phone or by voice",
      kept: `${dogDays} days, at most ${dogMost} entries`,
      place: "disk",
      async count(now) {
        const held = await kept(now);
        return { items: held.entries, unit: "entries", bytes: await bytesOn([files.dogs ?? dogLogFile]), oldest: held.oldest };
      },
      async forget() {
        await forget();
        return "forgot";
      },
    });
  }
  if (mail?.held !== undefined && mail.forget !== undefined) {
    const held = mail.held.bind(mail);
    const forget = mail.forget.bind(mail);
    stores.push({
      id: "mail",
      title: "Email",
      holds: "The unread count, and each unread email's sender, subject and time, as last read from Gmail; Gmail keeps the real thing",
      kept: "In memory for 2 minutes (1 after a failed read), never on disk",
      place: "memory",
      async count() {
        const now = held();
        return { items: now?.messages ?? 0, unit: "emails", bytes: null, oldest: null };
      },
      async forget() {
        forget();
        return "forgot";
      },
    });
  }
  if (calendar?.held !== undefined && calendar.forget !== undefined) {
    const held = calendar.held.bind(calendar);
    const forget = calendar.forget.bind(calendar);
    stores.push({
      id: "calendar",
      title: "Calendar",
      holds: "This week's, this month's and yesterday's events as last read from Google: titles, times, places, colours, and how many are coming, never who; Google keeps the real thing",
      kept: "In memory only, never on disk: read again after 5 minutes (15 for the month), with the last good week and yesterday's day kept until newer ones replace them or the hub restarts",
      place: "memory",
      async count() {
        const now = held();
        return { items: now?.events ?? 0, unit: "events", bytes: null, oldest: null };
      },
      async forget() {
        forget();
        return "forgot";
      },
    });
  }
  if (football !== undefined) {
    stores.push({
      id: "football",
      title: "Football: what you've watched",
      holds: "The ids of the matches you've marked I've watched it, and when you last tapped it; never a score or a team",
      kept: "Until you tap again: each tap keeps the matches finished by then, up to 500",
      place: "disk",
      async count() {
        const held = await football.load();
        return { items: held.ids.size, unit: "matches", bytes: await bytesOn([files.football ?? watchedFile]), oldest: held.at };
      },
      noForget: footballNoForget,
    });
  }
  if (dealGuides !== undefined) {
    stores.push({
      id: "deal-guides",
      title: "Deal watcher: your guide prices",
      holds: "Each deal search's guide price as you set it, and the day it changed; never a listing or a price seen",
      kept: `The last ${guideStepsKept} changes for each of up to ${guideSearchesKept} searches`,
      place: "disk",
      async count() {
        const held = await dealGuides.read();
        const days = Object.values(held).flatMap((steps) => steps.map((step) => step.from)).sort();
        return { items: Object.values(held).reduce((sum, steps) => sum + steps.length, 0), unit: "prices", bytes: await bytesOn([files.dealGuides ?? join(dealsDir, "guides.json")]), oldest: days.length === 0 ? null : `${days[0]}T00:00:00.000Z` };
      },
      noForget: guidesNoForget,
    });
  }
  if (deckbuilder !== undefined) {
    stores.push({
      id: "deckbuilder",
      title: "Deckbuilder runs",
      holds: "Each run the game sent: when it started and ended, its seed, cards, choices and how it ended; forgetting it keeps the card table",
      kept: `The last ${deckbuilderMost} runs`,
      place: "disk",
      async count() {
        const held = await deckbuilder.kept();
        return { items: held.runs, unit: "runs", bytes: await bytesOn([join(files.deckbuilder ?? deckbuilderDir, "runs.jsonl")]), oldest: held.oldest };
      },
      async forget() {
        await deckbuilder.forget();
        return "forgot";
      },
    });
  }
  if (location !== undefined) {
    const { reader, keepDays } = location;
    const folder = files.location ?? locationFolder;
    stores.push({
      id: "location",
      title: "Where you've been",
      holds: "The phone's trail of positions and each day's summary: points, distance and the named places visited; forgetting it keeps your named places and where you are now",
      kept: `The trail ${keepDays} days (LOCATION_KEEP_DAYS), the day summaries up to ${locationSummaryDays} days`,
      place: "disk",
      async count() {
        const held = await reader.kept();
        return { items: held.days, unit: "days", bytes: await bytesOn([join(folder, "trail"), join(folder, "state.json"), join(folder, "days.json")]), oldest: held.oldest };
      },
      async forget() {
        await reader.forget();
        return "forgot";
      },
    });
  }
  if (commute !== undefined) {
    stores.push({
      id: "commute",
      title: "Commute stats",
      holds: "Each office-day journey: the train planned and taken, its platform and how long the ride took, minutes late, the change made or missed and minutes lost",
      kept: `${commuteDays} days, at most ${commuteMost} journeys`,
      place: "disk",
      async count() {
        const held = await commute.kept();
        return { items: held.journeys, unit: "journeys", bytes: await bytesOn([files.commute ?? commuteFile]), oldest: held.oldest };
      },
      async forget() {
        await commute.forget();
        return "forgot";
      },
    });
  }
  if (dayTally !== undefined) {
    stores.push({
      id: "daymap",
      title: "Day map counts",
      holds: "Per hour of each day: how many times you talked to Jarvis, opened a wall page and played a song; numbers only, never what was said or played",
      kept: `${tallyDays} days`,
      place: "disk",
      async count() {
        const held = await dayTally.kept();
        return { items: held.days, unit: "days", bytes: await bytesOn([join(files.dayTally ?? dayMapFolder, tallyFile)]), oldest: held.oldest };
      },
      async forget() {
        await dayTally.forget();
        return "forgot";
      },
    });
  }
  if (notebook !== undefined) {
    stores.push({
      id: "notebook",
      title: "The lab notebook",
      holds: "Each entry you logged: its kind, title, notes, time and up to 6 photos, with their Exif stripped",
      kept: `Until you delete it, at most ${notebookMost} entries`,
      place: "disk",
      async count() {
        const held = await notebook.list().catch(() => null);
        const oldest = held === null || held.length === 0 ? null : held.map((entry) => entry.at).sort()[0];
        return { items: held?.length ?? null, unit: "entries", bytes: await bytesOn([files.notebook ?? notebookFolder, join(files.notebook ?? notebookFolder, "photos")]), oldest };
      },
      noForget: notebookNoForget,
    });
  }
  if (party !== undefined) {
    stores.push({
      id: "party",
      title: "What was played at parties",
      holds: "Each game played while party mode was on: its name, when it started and ended, and whether the phone, Jarvis or the console said so. Never who played; the bracket's names and the night's songs are only in memory until the party ends",
      kept: `Until you forget it, the newest ${partyMost} games`,
      place: "disk",
      async count() {
        const held = await party.kept().catch(() => null);
        return { items: held?.plays ?? null, unit: "games", bytes: await bytesOn([files.party ?? partyFile]), oldest: held?.oldest ?? null };
      },
      async forget() {
        await party.forget();
        return "forgot";
      },
    });
  }
  if (claudePages !== undefined) {
    const { pages, offWall } = claudePages;
    stores.push({
      id: "claude-pages",
      title: "Pages from Claude",
      holds: "Each page Claude Code made for the wall (its title, summary, sources and code) and each research report from Claude Code or Jarvis (its title, the answer, its points and its sources), as drafts and the pages you kept, private ones included",
      kept: `Drafts ${draftDays} days, at most ${mostDrafts}; kept pages until you forget them, at most ${mostKept}`,
      place: "disk",
      async count(now) {
        const held = (await pages.load()) === null ? null : pages.list(false, now.getTime());
        const oldest = held === null || held.length === 0 ? null : (held.map((one) => one.made).sort()[0] ?? null);
        return { items: held?.length ?? null, unit: "pages", bytes: await bytesOn([pages.folder]), oldest };
      },
      async forget(now) {
        const at = now.getTime();
        if ((await pages.load()) === null) throw new Error("unreadable");
        await pages.tidy(at);
        for (const one of pages.list(false, at)) {
          const gone = await pages.forget(one.state, one.from, one.id);
          if ("refused" in gone && gone.refused !== "unknown") throw new Error(gone.refused);
        }
        if (!(await pages.forgetLeft())) throw new Error("not removed");
        offWall(at);
        return "forgot";
      },
    });
  }
  if (jarvis !== undefined) stores.push(jarvisStore(jarvis, "answers"), jarvisStore(jarvis, "look-ups"), jarvisStore(jarvis, "cant-do"));
  return stores;
}
