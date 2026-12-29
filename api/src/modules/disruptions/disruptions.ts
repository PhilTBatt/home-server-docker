import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { saveAtomically } from "../auth/sessions.js";
import type { JourneySearch, JourneysView } from "../journeys/search.js";
import { dataDir } from "../modes/setup.js";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { nextDay, usuallyIn } from "../office/days.js";
import { londonDayOf, londonLocalMs } from "../rtt/clock.js";
import { pageReserve } from "../rtt/limits.js";
import { leftOf } from "../trainexplorer/explorer.js";
import { dayNames, londonNow } from "../trains/alerts.js";
import { offset } from "../trains/journeys.js";
import type { TramsView } from "../trams/board.js";
import type { Timetable } from "../trams/gtfs.js";
import { feedCredit, unverifiedFeedShapes, type Feed, FeedError } from "./feed.js";
import { boardItems, isCrs, kindWords, mostItems, overlapsDay, shownSummaryMost, type DisruptionItem } from "./items.js";
import { usesBoard, usesFeed, type DisruptionSettings } from "./settings.js";
import { tramBoardItems, tramCredit, tramDay, tramDayItems } from "./trams.js";

export type SourceState = "ok" | "off" | "failed" | "budget" | "not-today";
export type Slot = "evening" | "morning";
export type When = "today" | "tomorrow";
export type WayState = "found" | "none" | "unsearched" | "bus" | "off" | "failed" | "trams";
export type WayRound = { state: WayState; text: string; departs: string | null; arrives: string | null; via: string | null; avoided: string[] };
export type DisruptionView = { at: string; day: string; when: When; office: boolean | null; items: DisruptionItem[]; way: WayRound | null; sources: Record<"board" | "feed" | "timetable" | "trams", SourceState>; warned: string[]; credit: string[]; unverified: readonly string[] };
export type HeadsUp = { key: string; sentences: string[] };
export type DisruptionCard = { title: string; kind: string; summary: string; way: string; more: number };
export type JourneyDisruption = { state: "clear" | "warn" | "failed" | "unchecked"; line: string; count: number; bus: boolean };
export type SentFile = { slots: string[]; said: string[] };
export type SentStore = { load(): Promise<SentFile | null>; save(file: SentFile): Promise<void> };
export type DisruptionFacts = Record<string, number | string>;
export type Stations = { from: string; to: string; via: string | null };

export type DisruptionDeps = {
  settings: DisruptionSettings;
  stations: Stations;
  leaveMinutes: number;
  board?: () => Promise<unknown>;
  feed?: Feed;
  timetable?: () => Promise<Timetable | null>;
  trams?: () => Promise<TramsView>;
  search?: JourneySearch;
  office?: (now: Date) => { today: boolean; tomorrow: boolean };
  mode?: () => string | null;
  send?: (notification: Notification) => Promise<void>;
  store?: SentStore;
  log?: (facts: DisruptionFacts, line: string) => void;
};

export type Disruptions = {
  check(when: When, now: Date): Promise<DisruptionView>;
  tick(now: Date): Promise<Slot | null>;
  headsUp(now: Date): HeadsUp | null;
  said(key: string): Promise<boolean>;
  card(now: Date, guest: boolean): DisruptionCard | null;
  forJourney(view: JourneysView): Promise<JourneyDisruption>;
  load(): Promise<void>;
};

export const slotMinutes: Record<Slot, number> = { evening: 120, morning: 120 };
export const retryMs = 10 * 60_000;
export const headsUpMs = 3 * 3_600_000;
export const keptSlots = 14;
export const sentFolder = "disruptions";
export const sentName = "sent.json";
export const heldModes = ["guest", "bedtime", "away"];
export const sourceRank = ["feed", "board", "timetable", "tram-board"];
export const checkKeptMs = 5 * 60_000;
export const wayKeptMs = 30 * 60_000;
export const busText = "Rail replacement bus: the railway says buses replace some trains.";
export const lowReadsText = "No way round searched: the hub's share of Realtime Trains reads is low just now.";

export function slotKey(day: string, slot: Slot): string {
  return `${day}-${slot}`;
}

export function dayBounds(day: string): { from: number; to: number } {
  return { from: londonLocalMs(day, 0), to: londonLocalMs(day, 24 * 60) };
}

function dayOf(now: Date, when: When): string {
  const today = londonDayOf(now.getTime());
  return when === "today" ? today : new Date(Date.parse(`${today}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

function weekdayName(day: string): string {
  return ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][(new Date(Date.parse(`${day}T12:00:00Z`)).getUTCDay() + 6) % 7];
}

export function defaultOffice(now: Date): { today: boolean; tomorrow: boolean } {
  const { day } = londonNow(now);
  return { today: usuallyIn(dayNames.slice(0, 5), day), tomorrow: usuallyIn(dayNames.slice(0, 5), nextDay(day)) };
}

export function slotNow(now: Date, settings: Pick<DisruptionSettings, "evening" | "morning">, office: { today: boolean; tomorrow: boolean }): { slot: Slot; when: When } | null {
  const { minutes } = londonNow(now);
  if (office.today && minutes >= settings.morning && minutes < settings.morning + slotMinutes.morning) return { slot: "morning", when: "today" };
  if (office.tomorrow && minutes >= settings.evening && minutes < Math.min(24 * 60, settings.evening + slotMinutes.evening)) return { slot: "evening", when: "tomorrow" };
  return null;
}

function clockOf(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export function avoidable(items: DisruptionItem[], stations: Stations): string[] {
  const ends = new Set([stations.from, stations.to]);
  return [...new Set(items.filter((item) => item.mode === "train" && item.source === "feed").flatMap((item) => item.stations))].filter((code) => isCrs(code) && !ends.has(code));
}

export function wayText(option: JourneysView["options"][number] | undefined): { text: string; via: string | null } | null {
  if (option === undefined) return null;
  const via = option.checks[0]?.at.name ?? null;
  return { text: `Way round: the ${option.departs}${via === null ? ", direct" : `, changing at ${via}`}, in at ${option.arrives}.`, via };
}

export function wayGone(way: WayRound | null, day: string, now: Date): boolean {
  const today = londonNow(now);
  return way !== null && way.departs !== null && day === today.day && (offset(today.minutes, way.departs) ?? 0) < 0;
}

function wayStill(view: DisruptionView, now: Date): WayRound | null {
  if (view.way === null || !wayGone(view.way, view.day, now)) return view.way;
  return view.way.text.includes(busText) ? { ...view.way, state: "bus", text: busText, departs: null, arrives: null, via: null } : null;
}

export function onlyNow(view: DisruptionView, slot: Slot): boolean {
  return slot === "evening" && view.items.every((item) => item.source === "board");
}

export function headsUpSentences(view: DisruptionView, slot: Slot, when = slot === "evening" ? "tomorrow" : "this morning"): string[] {
  const trains = view.items.filter((item) => item.mode === "train");
  const trams = view.items.filter((item) => item.mode === "tram");
  const kinds = [trains.some((item) => item.kind === "planned") ? "planned engineering work" : null, trains.some((item) => item.kind !== "planned") ? "disruption" : null, trams.length > 0 ? "a change to your trams" : null].filter((one) => one !== null);
  const first = onlyNow(view, slot) ? `Heads up: the departure board has train disruption now, so check again before you go ${when}.` : `Heads up: there's ${kinds.join(" and ")} on your journey ${when}.`;
  const way = view.way === null ? null : view.way.state === "found" || view.way.state === "bus" ? view.way.text : view.way.state === "none" ? "I couldn't find a way round by train." : null;
  return [first, ...(way === null ? [] : [way]), "The details are on your phone."];
}

export function alertWay(way: WayRound | null): string | null {
  if (way === null) return null;
  if (way.state !== "found" || way.departs === null || way.arrives === null) return way.text;
  const bus = way.text.includes("Rail replacement bus") ? " Rail replacement bus: the railway says buses replace some trains." : "";
  return `Way round: the ${way.departs}, ${way.via === null ? "direct" : "one change"}, in at ${way.arrives}. Details on the hub.${bus}`;
}

export function notificationOf(view: DisruptionView, slot: Slot): Notification {
  const lines = view.items.slice(0, 2).map((item) => `${kindWords(item)}: ${item.summary}`);
  const more = view.items.length - lines.length;
  const wayLine = alertWay(view.way);
  const way = wayLine === null ? [] : [wayLine];
  return {
    title: onlyNow(view, slot) ? "Train disruption now, check tomorrow" : slot === "evening" ? "Disruption tomorrow" : "Disruption this morning",
    message: [...lines, ...(more > 0 ? [`And ${more} more: ask the hub for the rest.`] : []), ...way].join("\n"),
    tags: "warning",
    priority: 3,
    click: appLinks.travel,
    sequence: `disruption-${view.day.replaceAll("-", "")}-${slot}`,
  };
}

function isSentFile(value: unknown): value is SentFile {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "slots" && key !== "said")) return false;
  const keys = (list: unknown) => Array.isArray(list) && list.length <= keptSlots && list.every((one) => typeof one === "string" && /^\d{4}-\d\d-\d\d-(evening|morning)$/.test(one));
  return keys(fields.slots) && keys(fields.said);
}

export function createSentStore(dir = dataDir): SentStore {
  const folder = join(dir, sentFolder);
  const file = join(folder, sentName);
  return {
    async load() {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch {
        return { slots: [], said: [] };
      }
      try {
        const parsed: unknown = JSON.parse(text);
        return isSentFile(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    async save(sent) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await saveAtomically(file, JSON.stringify(sent));
    },
  };
}

export function createDisruptions(deps: DisruptionDeps): Disruptions {
  const sent: SentFile = { slots: [], said: [] };
  let loaded = false;
  let unreadable = false;
  const failedAt = new Map<string, number>();
  const toldEarly = new Map<string, Set<string>>();
  let pending: { key: string; slot: Slot; view: DisruptionView; at: number } | null = null;
  const lastViews = new Map<string, DisruptionView>();
  const keptChecks = new Map<string, { at: number; view: Promise<DisruptionView> }>();
  const keptWays = new Map<string, { at: number; way: WayRound }>();
  const log = deps.log ?? (() => undefined);

  function warnedFor(day: string): string[] {
    const early = [...toldEarly].filter(([, items]) => items.size > 0).map(([key]) => key);
    return [...new Set([...sent.slots, ...early])].filter((key) => key.startsWith(day));
  }

  async function remember(): Promise<void> {
    if (deps.store === undefined || unreadable) return;
    await deps.store.save({ slots: sent.slots.slice(-keptSlots), said: sent.said.slice(-keptSlots) });
  }

  async function wayRound(items: DisruptionItem[], day: string, now: Date): Promise<WayRound | null> {
    const trains = items.filter((item) => item.mode === "train");
    if (trains.length === 0) return items.length === 0 ? null : { state: "trams", text: "The journey search covers trains only, so no way round was searched for the trams.", departs: null, arrives: null, via: null, avoided: [] };
    const bus = trains.some((item) => item.bus);
    const avoid = avoidable(trains, deps.stations);
    if (deps.search === undefined) return bus ? { state: "bus", text: busText, departs: null, arrives: null, via: null, avoided: avoid } : { state: "off", text: "No way round searched: the journey search is off (it needs TRAIN_EXPLORER=on).", departs: null, arrives: null, via: null, avoided: avoid };
    if (avoid.length === 0) return bus ? { state: "bus", text: busText, departs: null, arrives: null, via: null, avoided: [] } : { state: "unsearched", text: "No way round searched: the disruption doesn't name a station you could go round.", departs: null, arrives: null, via: null, avoided: [] };
    const wayKey = `${day}|${[...avoid].sort().join(",")}`;
    const keptWay = keptWays.get(wayKey);
    if (keptWay !== undefined && now.getTime() - keptWay.at < wayKeptMs && !wayGone(keptWay.way, day, now)) return keptWay.way;
    const budget = deps.search.client.budget();
    if (budget.holdUntil !== null || leftOf(budget).hour <= (deps.search.client.reserve?.() ?? pageReserve)) return { state: "failed", text: bus ? `${lowReadsText} ${busText}` : lowReadsText, departs: null, arrives: null, via: null, avoided: avoid };
    const leave = day === londonDayOf(now.getTime()) ? Math.max(deps.leaveMinutes, londonNow(now).minutes) : deps.leaveMinutes;
    const kept = (way: WayRound): WayRound => {
      keptWays.set(wayKey, { at: now.getTime(), way });
      for (const [old, one] of keptWays) if (now.getTime() - one.at >= wayKeptMs) keptWays.delete(old);
      return way;
    };
    try {
      const found = await deps.search.search({ from: deps.stations.from, to: deps.stations.to, day, after: clockOf(Math.min(leave, 23 * 60 + 59)), by: null, change: null, via: null }, { avoidStations: avoid });
      const option = found.options.find((one) => !one.gone);
      if (option === undefined && found.searched.stopped === "limit") throw new Error("the search was cut short");
      const words = wayText(option);
      log({ step: "way", found: option === undefined ? 0 : 1, avoided: avoid.length }, "searched for a way round");
      if (words === null || option === undefined) return kept({ state: bus ? "bus" : "none", text: bus ? busText : "No way round found by train that avoids the stations named.", departs: null, arrives: null, via: null, avoided: avoid });
      return kept({ state: "found", text: bus ? `${words.text} ${busText}` : words.text, departs: option.departs, arrives: option.arrives, via: words.via, avoided: avoid });
    } catch {
      log({ step: "way", failed: 1 }, "couldn't search for a way round");
      return { state: "failed", text: bus ? busText : "Couldn't search for a way round just now.", departs: null, arrives: null, via: null, avoided: avoid };
    }
  }

  async function check(when: When, now: Date): Promise<DisruptionView> {
    const key = `${dayOf(now, when)}|${when}`;
    const held = keptChecks.get(key);
    if (held !== undefined && now.getTime() - held.at < checkKeptMs) {
      const view = await held.view;
      if (!wayGone(view.way, view.day, now)) return { ...view, warned: warnedFor(view.day) };
    }
    for (const [old, one] of keptChecks) if (now.getTime() - one.at >= checkKeptMs) keptChecks.delete(old);
    const view = freshCheck(when, now);
    keptChecks.set(key, { at: now.getTime(), view });
    view.catch(() => keptChecks.delete(key));
    return view;
  }

  async function freshCheck(when: When, now: Date): Promise<DisruptionView> {
    const day = dayOf(now, when);
    const { from, to } = dayBounds(day);
    const stations = [deps.stations.from, deps.stations.via, deps.stations.to].filter((one): one is string => one !== null && isCrs(one));
    const sources: DisruptionView["sources"] = { board: "off", feed: "off", timetable: "off", trams: "off" };
    const items: DisruptionItem[] = [];
    const started = performance.now();
    const tasks: Promise<void>[] = [];
    if (usesBoard(deps.settings) && deps.board !== undefined) {
      tasks.push(deps.board().then((read) => {
        sources.board = "ok";
        items.push(...boardItems(read, [deps.stations.from, ...(deps.stations.via === null ? [] : [deps.stations.via])], now));
      }, () => {
        sources.board = "failed";
      }));
    }
    if (usesFeed(deps.settings) && deps.feed !== undefined && stations.length > 0) {
      tasks.push(deps.feed.read(stations).then((found) => {
        sources.feed = "ok";
        items.push(...found.filter((item) => overlapsDay(item, from, to)));
      }, (error: unknown) => {
        sources.feed = error instanceof FeedError && error.problem === "budget" ? "budget" : "failed";
      }));
    }
    if (deps.timetable !== undefined) {
      tasks.push(deps.timetable().then((timetable) => {
        if (timetable === null || timetable.out === null) {
          sources.timetable = timetable === null ? "failed" : "off";
          return;
        }
        sources.timetable = "ok";
        items.push(...tramDayItems(tramDay(timetable, timetable.out, day), weekdayName(day)));
      }, () => {
        sources.timetable = "failed";
      }));
    }
    if (deps.trams !== undefined) {
      if (when === "today") {
        tasks.push(deps.trams().then((view) => {
          sources.trams = "ok";
          items.push(...tramBoardItems(view, now));
        }, () => {
          sources.trams = "failed";
        }));
      } else sources.trams = "not-today";
    }
    await Promise.all(tasks);
    const unique = [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) => sourceRank.indexOf(a.source) - sourceRank.indexOf(b.source)).slice(0, mostItems);
    const office = deps.office === undefined ? null : when === "today" ? deps.office(now).today : deps.office(now).tomorrow;
    const way = await wayRound(unique, day, now);
    log({ step: "check", when, items: unique.length, trainItems: unique.filter((item) => item.mode === "train").length, tramItems: unique.filter((item) => item.mode === "tram").length, board: sources.board, feed: sources.feed, timetable: sources.timetable, trams: sources.trams, ms: Math.round(performance.now() - started) }, "checked for disruption");
    const credit = [...(sources.board === "ok" || sources.feed === "ok" ? [feedCredit] : []), ...(sources.timetable === "ok" || sources.trams === "ok" ? [tramCredit] : [])];
    const view: DisruptionView = { at: now.toISOString(), day, when, office, items: unique, way, sources, warned: warnedFor(day), credit, unverified: usesFeed(deps.settings) ? unverifiedFeedShapes : [] };
    if (sources.board === "ok" || sources.feed === "ok" || !lastViews.has(day)) lastViews.set(day, view);
    for (const old of lastViews.keys()) if (old < dayOf(now, "today")) lastViews.delete(old);
    return view;
  }

  async function load(): Promise<void> {
    if (loaded || deps.store === undefined) {
      loaded = true;
      return;
    }
    const file = await deps.store.load().catch(() => null);
    loaded = true;
    if (file === null) {
      unreadable = true;
      log({ step: "load", unreadable: 1 }, "the disruption warnings file couldn't be read, so nothing will be sent until it's fixed");
      return;
    }
    sent.slots = file.slots;
    sent.said = file.said;
  }

  async function tick(now: Date): Promise<Slot | null> {
    await load();
    if (unreadable) return null;
    const mode = deps.mode?.() ?? null;
    if (mode === "away") return null;
    const office = deps.office?.(now) ?? defaultOffice(now);
    const due = slotNow(now, deps.settings, office);
    if (due === null) return null;
    const key = slotKey(dayOf(now, due.when), due.slot);
    if (sent.slots.includes(key)) return null;
    const failed = failedAt.get(key);
    if (failed !== undefined && now.getTime() - failed < retryMs) return null;
    const view = await check(due.when, now);
    const asked = Object.values(view.sources).filter((state) => state !== "off" && state !== "not-today");
    const trainsUnread = [view.sources.board, view.sources.feed].some((state) => state === "failed" || state === "budget") && !view.items.some((item) => item.mode === "train");
    const nothingRead = asked.length > 0 && asked.every((state) => state !== "ok");
    const news = view.items.filter((item) => !toldEarly.get(key)?.has(item.id));
    if (nothingRead || (trainsUnread && news.length === 0)) {
      failedAt.set(key, now.getTime());
      log({ step: "tick", slot: due.slot, failed: 1 }, nothingRead ? "couldn't check for disruption, trying again in 10 minutes" : "couldn't check the trains for disruption, trying again in 10 minutes");
      return null;
    }
    if (news.length > 0 && deps.send !== undefined) {
      try {
        await deps.send(notificationOf(view, due.slot));
      } catch {
        failedAt.set(key, now.getTime());
        log({ step: "tick", slot: due.slot, sendFailed: 1 }, "couldn't send the disruption warning, trying again in 10 minutes");
        return null;
      }
    }
    if (view.items.length > 0) pending = { key, slot: due.slot, view, at: now.getTime() };
    if (trainsUnread) {
      failedAt.set(key, now.getTime());
      toldEarly.clear();
      toldEarly.set(key, new Set(view.items.map((item) => item.id)));
      log({ step: "tick", slot: due.slot, items: news.length, failed: 1 }, "sent what was found, but couldn't check the trains for disruption, trying again in 10 minutes");
      return null;
    }
    sent.slots.push(key);
    await remember().catch(() => log({ step: "tick", saveFailed: 1 }, "couldn't save the disruption warnings file"));
    log({ step: "tick", slot: due.slot, items: view.items.length, sent: news.length > 0 ? 1 : 0 }, "disruption check done");
    return due.slot;
  }

  return {
    check,
    tick,
    load,
    headsUp(now) {
      if (pending === null || sent.said.includes(pending.key) || now.getTime() - pending.at > headsUpMs) return null;
      const mode = deps.mode?.() ?? null;
      if (mode !== null && heldModes.includes(mode)) return null;
      const { key, slot, view } = pending;
      return { key, sentences: headsUpSentences({ ...view, way: wayStill(view, now) }, slot, slot === "evening" && londonDayOf(now.getTime()) === view.day ? "today" : undefined) };
    },
    async said(key) {
      if (pending === null || pending.key !== key) return false;
      if (!sent.said.includes(key)) sent.said.push(key);
      await remember().catch(() => log({ step: "said", saveFailed: 1 }, "couldn't save the disruption warnings file"));
      return true;
    },
    card(now, guest) {
      if (guest) return null;
      const view = lastViews.get(dayOf(now, "today"));
      const items = view?.items.filter((item) => view.when === "today" || item.source !== "board") ?? [];
      if (view === undefined || items.length === 0 || warnedFor(view.day).length === 0) return null;
      const first = items[0];
      const way = items.length === view.items.length || items.some((item) => item.mode === "train") ? wayStill(view, now) : null;
      return { title: items.every((item) => item.mode === "tram") ? "Trams today" : "Disruption today", kind: kindWords(first), summary: [...first.summary].slice(0, shownSummaryMost).join(""), way: way?.text ?? "", more: items.length - 1 };
    },
    async forJourney(view) {
      const codes = [...new Set([view.from.code, view.to.code, ...view.options.flatMap((option) => option.checks.map((one) => one.at.code))].filter(isCrs))].slice(0, 10);
      if (codes.length === 0 || (view.standIn && usesFeed(deps.settings))) return { state: "unchecked", line: "Not checked for disruption.", count: 0, bus: false };
      const { from, to } = dayBounds(view.day);
      let items: DisruptionItem[];
      if (usesFeed(deps.settings) && deps.feed !== undefined) {
        try {
          items = (await deps.feed.read(codes)).filter((item) => overlapsDay(item, from, to));
        } catch {
          return { state: "failed", line: "Couldn't check for disruption just now.", count: 0, bus: false };
        }
      } else {
        const now = new Date(view.at);
        const kept = lastViews.get(view.day);
        const old = kept !== undefined && view.day === dayOf(now, "today") && (kept.when === "tomorrow" || now.getTime() - Date.parse(kept.at) >= checkKeptMs);
        const known = old ? await check("today", now) : kept;
        if (known === undefined || known.when === "tomorrow") return { state: "unchecked", line: "Only your own commute is checked for disruption, and it hasn't been checked for that day yet.", count: 0, bus: false };
        items = known.items.filter((item) => item.mode === "train" && item.stations.some((code) => codes.includes(code)));
        if (items.length === 0 && known.sources.board !== "ok") return { state: "failed", line: "Couldn't check for disruption just now.", count: 0, bus: false };
        const covered = [deps.stations.from, deps.stations.via];
        if (items.length === 0 && !codes.every((code) => code === deps.stations.to || covered.includes(code))) return { state: "unchecked", line: "Only your own commute's stations are checked for disruption, and this journey uses others.", count: 0, bus: false };
      }
      if (items.length === 0) return { state: "clear", line: "No disruption found on this journey's stations.", count: 0, bus: false };
      const bus = items.some((item) => item.bus);
      return { state: "warn", line: `${kindWords(items[0])}: ${[...items[0].summary].slice(0, shownSummaryMost).join("")}${items.length > 1 ? ` (and ${items.length - 1} more)` : ""}${bus ? " Rail replacement buses are mentioned." : ""}`, count: items.length, bus };
    },
  };
}
