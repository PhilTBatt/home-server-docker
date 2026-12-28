import { canSee, dayBefore, mostPerDay, type Audience, type EventFeed, type HubEvent } from "../events/feed.js";
import { rainKinds, type PastHour } from "../forecast/past.js";
import { numberWords } from "../forecast/words.js";
import type { ChoreResult } from "../chores/chores.js";
import type { NightlyView } from "../chores/nightly.js";
import type { MissionSlept } from "../mission/types.js";
import { londonAt, type Released } from "../modes/modes.js";
import type { PrintNewsItem } from "../printer/history.js";
import type { BatchIn } from "../roadmap/patches.js";
import { clockText, londonNow } from "../trains/alerts.js";
import { serverNodes } from "../wall/server-map.js";
import { cutWhole } from "../../unseen.js";

export type NightTone = "bad" | "watch" | "next" | "soft";
export type NightItem = { kind: string; tone: NightTone; at: string | null; atMs: number; what: string };
export type AppUpdate = { service: string; result: ChoreResult };
export type LastNight = { from: string; until: string; items: NightItem[]; more: number; needs: number; big: string; sub: string; rows: [string, string][] };
export type LastNightSources = {
  events: Pick<EventFeed, "answer" | "previous">;
  watchingApps: boolean;
  nightly?: (now: Date) => NightlyView;
  updates?: () => Promise<AppUpdate[]>;
  restarts?: () => Promise<AppUpdate[]>;
  batches?: () => Promise<BatchIn[]>;
  prints?: () => PrintNewsItem[];
  released?: () => Released | null;
  holding?: () => number;
  claude?: () => Promise<MissionSlept>;
  parcels?: () => Promise<number>;
  past?: () => PastHour[];
};
export type LastNightReader = (now: Date, reach: Audience) => Promise<LastNight>;

export const nightItemsShown = 5;
export const nightFromMinutes = 21 * 60;
export const bedtimeFromMinutes = 18 * 60;
export const bedtimeUntilMinutes = 5 * 60;
export const nightUntilMinutes = 12 * 60;
export const togetherMs = 5 * 60_000;
export const aroundUpdateMs = 3 * 60_000;
export const aroundBatchMs = 15 * 60_000;
export const manyApps = 3;
const minuteMs = 60_000;
const alwaysOn = new Set(serverNodes.filter((node) => node.container === "always").map((node) => node.id));

const appNames: Readonly<Record<string, string>> = { qbittorrent: "qBittorrent", adguard: "AdGuard", mcp: "Claude\u2019s tools", api: "The hub", kuma: "Uptime Kuma", byparr: "Byparr", dockerproxy: "The Docker proxy" };

export function appName(id: string): string {
  return appNames[id] ?? `${id.charAt(0).toUpperCase()}${id.slice(1)}`.replace(/-/g, " ");
}

const clock = (ms: number) => clockText(londonNow(new Date(ms)).minutes);
const count = (many: number, one: string, more = `${one}s`) => `${many} ${many === 1 ? one : more}`;

export function nightWindow(now: Date, events: readonly HubEvent[]): { from: number; until: number } {
  const { day, minutes } = londonNow(now);
  const evening = dayBefore(day);
  const asleep = events.find((event) => {
    if (event.kind !== "mode.switched" || event.facts.to !== "bedtime") return false;
    const ms = Date.parse(event.at);
    return ms >= londonAt(evening, bedtimeFromMinutes).getTime() && ms <= londonAt(day, bedtimeUntilMinutes).getTime();
  });
  const from = asleep === undefined ? londonAt(evening, nightFromMinutes).getTime() : Date.parse(asleep.at);
  const up = events.find((event) => event.kind === "morning.up" && londonNow(new Date(event.at)).day === day);
  const ends = up === undefined ? londonAt(day, nightUntilMinutes).getTime() : Date.parse(up.at);
  return { from, until: minutes < nightUntilMinutes || up !== undefined ? Math.min(now.getTime(), ends) : ends };
}

type Down = { name: string; from: number; to: number | null };

export function downTimes(events: readonly HubEvent[], already: readonly string[] = []): Down[] {
  const downs: Down[] = [];
  const waiting = new Set(already);
  for (const event of events) {
    const name = String(event.facts.name ?? "");
    if (!alwaysOn.has(name)) continue;
    const open = downs.find((down) => down.name === name && down.to === null);
    if (event.kind === "container.stopped" && open === undefined) downs.push({ name, from: Date.parse(event.at), to: null });
    if (event.kind !== "container.started") continue;
    const at = Date.parse(event.at);
    if (open !== undefined) open.to = at;
    else if (!waiting.delete(name)) downs.push({ name, from: at, to: at });
  }
  return downs;
}

function appItems(events: readonly HubEvent[], until: number, already: readonly string[], restarts: readonly number[], backups: readonly number[], updated: readonly { service: string; from: number; to: number }[]): NightItem[] {
  const downs = downTimes(events, already).filter((down) => down.from <= until && (down.from !== down.to || !restarts.some((at) => Math.abs(at - down.from) <= aroundBatchMs)) && !backups.some((at) => down.to !== null && Math.max(Math.abs(at - down.from), Math.abs(at - down.to)) <= aroundBatchMs)).filter((down) => !updated.some((one) => one.service === down.name && down.from >= one.from - aroundUpdateMs && down.to !== null && down.to <= one.to + aroundUpdateMs));
  const still = downs.filter((down) => down.to === null);
  const back = downs.filter((down): down is Down & { to: number } => down.to !== null);
  const items: NightItem[] = [];
  if (still.length >= manyApps && Math.max(...still.map((down) => down.from)) - Math.min(...still.map((down) => down.from)) <= togetherMs) items.push({ kind: "down", tone: "bad", at: clock(still[0].from), atMs: still[0].from, what: `${still.length} apps stopped at ${clock(still[0].from)} and aren\u2019t back` });
  else for (const down of still) items.push({ kind: "down", tone: "bad", at: clock(down.from), atMs: down.from, what: `${appName(down.name)} stopped at ${clock(down.from)} and isn\u2019t back` });
  const names = [...new Set(back.map((down) => down.name))].filter((name) => !still.some((down) => down.name === name));
  if (names.length >= manyApps) {
    const first = back.filter((down) => names.includes(down.name));
    items.push({ kind: "back", tone: "watch", at: clock(first[0].from), atMs: first[0].from, what: `${names.length} apps went down and came back` });
    return items;
  }
  for (const name of names) {
    const times = back.filter((down) => down.name === name);
    items.push({ kind: "back", tone: "watch", at: clock(times[0].from), atMs: times[0].from, what: times.length > 1 ? `${appName(name)} fell over ${times.length === 2 ? "twice" : `${numberWords(times.length)} times`} but got back up` : clock(times[0].from) === clock(times[0].to) ? `${appName(name)} fell over at ${clock(times[0].from)} but got back up` : `${appName(name)} was down ${clock(times[0].from)} to ${clock(times[0].to)}` });
  }
  return items;
}

function otherItems(events: readonly HubEvent[], later: readonly HubEvent[], prints: readonly PrintNewsItem[]): NightItem[] {
  const items: NightItem[] = [];
  const add = (event: HubEvent, tone: NightTone, what: string) => items.push({ kind: event.kind, tone, at: clock(Date.parse(event.at)), atMs: Date.parse(event.at), what });
  const downNames = new Set(events.filter((event) => event.kind === "container.stopped").map((event) => String(event.facts.name)));
  const unwell = new Map<string, HubEvent>();
  let monitors = 0;
  let monitorDown: HubEvent | null = null;
  let deals = 0;
  let lastDeal: HubEvent | null = null;
  for (const event of events) {
    const time = clock(Date.parse(event.at));
    if (event.kind === "container.unhealthy" && !downNames.has(String(event.facts.name))) unwell.set(String(event.facts.name), event);
    else if (event.kind === "backup.ran") add(event, event.facts.ok === true ? "soft" : "bad", event.facts.ok === true ? `The backup ran at ${time}` : `The backup failed at ${time}`);
    else if (event.kind === "print.finished" || event.kind === "print.failed") {
      const found = prints.find((one) => `print.${one.kind}` === event.kind && one.name !== null && Math.abs(Date.parse(one.at) - Date.parse(event.at)) <= 10 * minuteMs);
      const named = found?.name ?? null;
      const name = named === null ? "Your print" : [...named].length <= 24 ? named : `${cutWhole(named, 23).trimEnd()}\u2026`;
      add(event, event.kind === "print.failed" ? "bad" : "next", event.kind === "print.failed" ? `${name} failed at ${time}` : `${name} finished at ${time}`);
    } else if (event.kind === "sound.heard" && event.facts.label === "alarm") add(event, "bad", `I heard an alarm at ${time}`);
    else if (event.kind === "sound.heard" && (event.facts.label === "doorbell" || event.facts.label === "knocking")) add(event, "watch", `I heard ${event.facts.label === "doorbell" ? "the doorbell" : "knocking"} at ${time}`);
    else if (event.kind === "monitor.down") {
      monitors += Number(event.facts.count);
      monitorDown ??= event;
    } else if (event.kind === "monitor.up") {
      monitors = Math.max(0, monitors - Number(event.facts.count));
      if (monitors === 0) monitorDown = null;
    } else if (event.kind === "deal.found") {
      deals += Number(event.facts.count);
      lastDeal = event;
    }
  }
  let fresh = 0;
  for (const event of later) {
    if (event.kind === "monitor.down") fresh += Number(event.facts.count);
    if (event.kind !== "monitor.up") continue;
    const back = Number(event.facts.count);
    monitors = Math.max(0, monitors - Math.max(0, back - fresh));
    fresh = Math.max(0, fresh - back);
    if (monitors === 0) monitorDown = null;
  }
  for (const [name, event] of unwell) add(event, "watch", `${appName(name)} wasn\u2019t well at ${clock(Date.parse(event.at))}`);
  if (monitorDown !== null) add(monitorDown, "bad", `${monitors === 1 ? "A check has" : `${count(monitors, "check")} have`} been failing since ${clock(Date.parse(monitorDown.at))}`);
  if (lastDeal !== null) add(lastDeal, "soft", `${deals === 1 ? "A deal" : count(deals, "deal")} turned up`);
  return items;
}

const suiteNames: Readonly<Record<string, string>> = { api: "the hub", mcp: "Claude\u2019s tools", jarvis: "Jarvis", ears: "the ears", hub: "the pages" };

function testItem(view: NightlyView | null, window: { from: number; until: number }): NightItem | null {
  if (view === null || !view.fresh) return null;
  const ended = view.endedAt === null ? null : Date.parse(view.endedAt);
  if (ended !== null && (ended < window.from || ended > window.until)) return null;
  const at = ended === null ? null : clock(ended);
  const atMs = ended ?? window.until;
  if (view.state === "passed" && at !== null) return { kind: "tests", tone: "soft", at, atMs, what: `The tests passed at ${at}` };
  if (view.state === "failed") return { kind: "tests", tone: "bad", at, atMs, what: view.failed.length === 0 ? (view.timedOut ? "The tests ran out of time" : "The tests failed") : `The tests failed in ${view.failed.length === 1 ? (suiteNames[view.failed[0]] ?? view.failed[0]) : `${view.failed.length} parts`}` };
  if (view.state === "missed") return { kind: "tests", tone: "watch", at: null, atMs, what: "The tests didn\u2019t run" };
  return null;
}

const toneRank: Record<NightTone, number> = { bad: 0, watch: 1, next: 2, soft: 3 };

export function worstFirst(items: readonly NightItem[]): NightItem[] {
  return [...items].sort((one, two) => toneRank[one.tone] - toneRank[two.tone] || two.atMs - one.atMs);
}

function sentence(items: readonly NightItem[], watchingApps: boolean): string {
  if (items.length === 0) return watchingApps ? "Nothing fell over." : "Nothing happened that I know of.";
  return items.slice(0, 2).map((item) => `${item.what}.`).join(" ");
}

const quietly = async <Value>(work: (() => Value | Promise<Value>) | undefined, missing: Value): Promise<Value> => {
  if (work === undefined) return missing;
  try {
    return await work();
  } catch {
    return missing;
  }
};

export function createLastNight(sources: LastNightSources): LastNightReader {
  return async (now, reach) => {
    const today = sources.events.answer(0, reach, mostPerDay);
    const events = [...sources.events.previous(0, reach), ...today.events].filter((event) => canSee(event.audience, reach)).sort((one, two) => one.seq - two.seq);
    const window = nightWindow(now, events);
    const inside = (ms: number) => ms >= window.from && ms <= window.until;
    const seen = events.filter((event) => inside(Date.parse(event.at)));
    const homeReach = canSee("home", reach);
    const [updates, batches, claude, parcels] = homeReach ? await Promise.all([quietly(sources.updates, []), quietly(sources.batches, []), quietly<MissionSlept | null>(sources.claude, null), quietly<number | null>(sources.parcels, null)]) : [[], [], null, null];
    const doneOf = (jobs: readonly AppUpdate[]) => jobs.flatMap(({ service, result }) => {
      const to = result.endedAt === null ? NaN : Date.parse(result.endedAt);
      const from = result.startedAt === null ? to : Date.parse(result.startedAt);
      return result.state === "done" && inside(to) ? [{ service, from, to, ok: result.exit === 0 }] : [];
    });
    const done = doneOf(updates);
    const asked = homeReach ? doneOf(await quietly(sources.restarts, [])) : [];
    const already = downTimes(events.filter((event) => Date.parse(event.at) < window.from)).filter((down) => down.to === null).map((down) => down.name);
    const later = events.filter((event) => Date.parse(event.at) > window.until);
    const restarts = batches.map((one) => Date.parse(one.at));
    const backups = events.filter((event) => event.kind === "backup.ran").map((event) => Date.parse(event.at));
    const items = [...appItems([...seen, ...later], window.until, already, restarts, backups, [...done, ...asked].filter((one) => one.ok)), ...otherItems(seen, later, homeReach ? await quietly(sources.prints, []) : [])];
    const good = done.filter((one) => one.ok);
    if (good.length > 0) items.push({ kind: "updates", tone: "next", at: clock(good[good.length - 1].to), atMs: Math.max(...good.map((one) => one.to)), what: good.length === 1 ? `${appName(good[0].service)} was updated` : `${good.length} apps were updated` });
    for (const one of done.filter((other) => !other.ok)) items.push({ kind: "updates", tone: "bad", at: clock(one.to), atMs: one.to, what: `${appName(one.service)} couldn\u2019t be updated` });
    const went = batches.filter((batch) => inside(Date.parse(batch.at)));
    if (went.length > 0) {
      const first = Math.min(...went.map((batch) => batch.first));
      const last = Math.max(...went.map((batch) => batch.last));
      const atMs = Math.max(...went.map((batch) => Date.parse(batch.at)));
      items.push({ kind: "hub-update", tone: "next", at: clock(atMs), atMs, what: first === last ? `An update went in, patch ${first}` : `An update went in, patches ${first} to ${last}` });
    }
    const tests = homeReach ? testItem(await quietly<NightlyView | null>(sources.nightly === undefined ? undefined : () => (sources.nightly as (now: Date) => NightlyView)(now), null), window) : null;
    if (tests !== null) items.push(tests);
    if (claude !== null && claude.patchesMade > 0) items.push({ kind: "claude", tone: "next", at: null, atMs: window.until, what: `Claude finished ${count(claude.patchesMade, "thing")}` });
    const wet = homeReach ? rainKinds(await quietly(sources.past, []), new Date(window.from), new Date(window.until)) : null;
    if (wet !== null) items.push({ kind: "weather", tone: wet === "snow" ? "next" : "soft", at: null, atMs: window.from, what: wet === "snow" ? "It snowed" : "It rained" });
    const freed = homeReach ? await quietly<Released | null>(sources.released, null) : null;
    const holding = homeReach ? await quietly(sources.holding, 0) : 0;
    const held = holding > 0 ? holding : freed !== null && Date.parse(freed.at) >= window.from && Date.parse(freed.at) <= window.until + 30 * minuteMs ? freed.count : 0;
    const sorted = worstFirst(items);
    const needs = sorted.filter((item) => item.tone === "bad").length;
    const rows: ([string, string] | null)[] = [
      held > 0 ? ["I held back", count(held, "alert")] : null,
      parcels !== null && parcels > 0 ? ["Parcels today", String(parcels)] : null,
      tests === null ? null : ["Tests", tests.tone === "soft" ? `passed at ${tests.at}` : tests.tone === "bad" ? "failed" : "didn\u2019t run"],
    ];
    return {
      from: clock(window.from),
      until: clock(window.until),
      items: sorted.slice(0, nightItemsShown),
      more: Math.max(0, sorted.length - nightItemsShown),
      needs,
      big: needs === 0 ? (sorted.some((item) => item.tone === "watch") ? "Mostly quiet" : "All quiet") : `${count(needs, "thing")} to look at`,
      sub: sentence(sorted, sources.watchingApps),
      rows: rows.filter((row): row is [string, string] => row !== null),
    };
  };
}
