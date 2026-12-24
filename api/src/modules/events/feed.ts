import { appendFile, chmod, mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { londonNow } from "../trains/alerts.js";

export const audiences = ["room", "home", "owner"] as const;
export type Audience = (typeof audiences)[number];

export const eventKinds = {
  "hub.started": "home",
  "mode.switched": "room",
  "reminder.due": "home",
  "trains.changed": "home",
  "phone.rang": "room",
  "session.waiting": "owner",
  "screen.paired": "owner",
  "projector.switched": "room",
  "morning.up": "home",
  "backup.ran": "home",
  "container.stopped": "home",
  "container.started": "home",
  "container.unhealthy": "home",
  "monitor.down": "home",
  "monitor.up": "home",
  "note.arrived": "home",
  "deal.found": "home",
  "lookup.finished": "room",
  "watcher.fired": "home",
  "spend.warned": "owner",
  "reminder.snoozed": "owner",
  "dogs.fed": "home",
  "dogs.walked": "home",
  "game.achievement": "home",
  "place.arrived": "owner",
  "place.left": "owner",
  "sound.heard": "home",
  "door.moved": "owner",
  "room.stirred": "owner",
  "room.emptied": "owner",
  "door.lit": "owner",
  "window.cold": "owner",
  "print.started": "home",
  "print.finished": "home",
  "print.failed": "home",
  "print.watch.paused": "owner",
  "printer.power": "home",
} as const satisfies Record<string, Audience>;
export type EventKind = keyof typeof eventKinds;

export type Fact = string | number | boolean;
export type Facts = Record<string, Fact>;
export type HubEvent = { seq: number; at: string; kind: EventKind; audience: Audience; title: string; facts: Facts };
export type EventSink = { post(kind: EventKind, facts?: Facts, at?: Date): HubEvent | null };
export type FeedAnswer = { day: string; seq: number; all: boolean; events: HubEvent[]; more: number };
export type EventLog = {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn?: (fields: Record<string, unknown>, message: string) => void;
};
export type EventStore = {
  load(day: string): Promise<string[] | "missing">;
  append(day: string, line: string): Promise<void>;
  prune(keep: string): Promise<number>;
  forget?(): Promise<number>;
  keepsYesterday?: boolean;
};
export type EventFeed = EventSink & {
  load(): Promise<void>;
  answer(after: number, reach: Audience, most?: number): FeedAnswer;
  previous(after: number, reach: Audience): HubEvent[];
  waitForChange(after: number, ms: number, signal: AbortSignal): Promise<void>;
  waiters(): number;
  kept?(): { events: number; oldest: string | null };
  forget?(): Promise<void>;
};

export const mostPerDay = 5000;
export const seqPerDay = 1_000_000;
export const mostShown = 200;
export const factWord = /^[a-z0-9][a-z0-9-]{0,39}$/;

type FactKind = "word" | "count" | "yes";
const factShapes: Record<EventKind, Record<string, FactKind>> = {
  "hub.started": {},
  "mode.switched": { to: "word", from: "word", by: "word" },
  "reminder.due": { id: "word", urgent: "yes", late: "yes" },
  "trains.changed": { count: "count" },
  "phone.rang": {},
  "session.waiting": { name: "word" },
  "screen.paired": {},
  "projector.switched": { on: "yes" },
  "morning.up": { by: "word" },
  "backup.ran": { ok: "yes" },
  "container.stopped": { name: "word" },
  "container.started": { name: "word" },
  "container.unhealthy": { name: "word" },
  "monitor.down": { count: "count" },
  "monitor.up": { count: "count" },
  "note.arrived": { count: "count" },
  "deal.found": { count: "count" },
  "lookup.finished": { sites: "count" },
  "watcher.fired": { id: "word" },
  "spend.warned": { percent: "count" },
  "reminder.snoozed": { id: "word" },
  "dogs.fed": {},
  "dogs.walked": {},
  "game.achievement": { platform: "word", count: "count" },
  "place.arrived": {},
  "place.left": {},
  "sound.heard": { label: "word" },
  "door.moved": { what: "word", by: "word" },
  "room.stirred": {},
  "room.emptied": {},
  "door.lit": { count: "count" },
  "window.cold": {},
  "print.started": {},
  "print.finished": { minutes: "count" },
  "print.failed": {},
  "print.watch.paused": {},
  "printer.power": { on: "yes", by: "word" },
};

const rank: Record<Audience, number> = { room: 0, home: 1, owner: 2 };

export function canSee(audience: Audience, reach: Audience): boolean {
  return rank[audience] <= rank[reach];
}

export function narrower(a: Audience, b: Audience): Audience {
  return rank[a] <= rank[b] ? a : b;
}

export function isAudience(value: unknown): value is Audience {
  return typeof value === "string" && (audiences as readonly string[]).includes(value);
}

export function isEventKind(value: unknown): value is EventKind {
  return typeof value === "string" && Object.hasOwn(eventKinds, value);
}

export function firstSeq(day: string): number {
  return Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000) * seqPerDay;
}

export function checkFacts(kind: EventKind, facts: Record<string, unknown>): Facts | null {
  const shape = factShapes[kind];
  const names = Object.keys(facts);
  if (names.length !== Object.keys(shape).length || !names.every((name) => Object.hasOwn(shape, name))) return null;
  const checked: Facts = {};
  for (const [name, wanted] of Object.entries(shape)) {
    const value = facts[name];
    if (wanted === "word" && (typeof value !== "string" || !factWord.test(value))) return null;
    if (wanted === "count" && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 1000)) return null;
    if (wanted === "yes" && typeof value !== "boolean") return null;
    checked[name] = value as Fact;
  }
  return checked;
}

const byWords: Record<string, string> = { voice: "by voice", typed: "typed", phone: "from the phone", schedule: "on a timer", start: "as the hub started" };

function named(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const doorBys: Record<string, string> = { phone: "from the phone", away: "from the phone, from away, after a yes", voice: "by voice", claude: "by Claude Code" };
const doorWhys: Record<string, string> = { doorway: "the doorway wasn't clear", asked: "it was told to stop", lockdown: "the hub was locked down", sensor: "the doorway sensor stopped answering", opener: "the opener stopped answering", slow: "closing took too long", lease: "the opener went back to open by itself", restart: "the hub restarted", shutdown: "the hub was shutting down", file: "its state couldn't be saved" };

function doorTitle(what: string, by: string): string {
  if (what === "opened") return `The door was opened, ${doorBys[by] ?? by}`;
  if (what === "closing") return `The door started closing, ${doorBys[by] ?? by}`;
  if (what === "closed") return "The door closed";
  if (what === "stopped") return `The door stopped: ${doorWhys[by] ?? by}`;
  if (what === "fault") return `The door has a fault: ${doorWhys[by] ?? by}`;
  if (what === "cleared") return "The door's fault was cleared from the phone";
  return "The door changed";
}

export function titleFor(kind: EventKind, facts: Facts): string {
  switch (kind) {
    case "hub.started":
      return "The hub started";
    case "mode.switched":
      return `Mode: ${named(String(facts.to))}, ${byWords[String(facts.by)] ?? String(facts.by)}`;
    case "reminder.due":
      return `${facts.urgent === true ? "An urgent reminder" : "A reminder"} went off${facts.late === true ? ", late" : ""}`;
    case "trains.changed":
      return facts.count === 1 ? "A train you watch changed" : `${String(facts.count)} trains you watch changed`;
    case "phone.rang":
      return "Your phone was rung";
    case "session.waiting":
      return `Claude Code session ${String(facts.name)} is waiting for you`;
    case "screen.paired":
      return "A screen was paired with the wall";
    case "projector.switched":
      return facts.on === true ? "The projector came on" : "The projector went off";
    case "morning.up":
      return `Up for the morning, ${byWords[String(facts.by)] ?? String(facts.by)}`;
    case "backup.ran":
      return facts.ok === true ? "The backup ran" : "The backup failed";
    case "container.stopped":
      return `${String(facts.name)} stopped`;
    case "container.started":
      return `${String(facts.name)} started`;
    case "container.unhealthy":
      return `${String(facts.name)} became unhealthy`;
    case "monitor.down":
      return facts.count === 1 ? "A Kuma monitor went down" : `${String(facts.count)} Kuma monitors went down`;
    case "monitor.up":
      return facts.count === 1 ? "A Kuma monitor came back" : `${String(facts.count)} Kuma monitors came back`;
    case "note.arrived":
      return facts.count === 1 ? "A note reached the brain's inbox" : `${String(facts.count)} notes reached the brain's inbox`;
    case "deal.found":
      return facts.count === 1 ? "A deal was found" : `${String(facts.count)} deals were found`;
    case "lookup.finished":
      return facts.sites === 1 ? "A look-up read 1 site" : `A look-up read ${String(facts.sites)} sites`;
    case "watcher.fired":
      return `Watcher ${String(facts.id)} fired`;
    case "spend.warned":
      return `Jarvis's API spend reached ${String(facts.percent)}% of a limit`;
    case "reminder.snoozed":
      return "A reminder was snoozed";
    case "dogs.fed":
      return "The dogs were fed";
    case "dogs.walked":
      return "The dogs were walked";
    case "game.achievement":
      return facts.count === 1 ? (facts.platform === "xbox" ? "An Xbox achievement unlocked" : "A Steam achievement unlocked") : `${String(facts.count)} ${facts.platform === "xbox" ? "Xbox" : "Steam"} achievements unlocked`;
    case "place.arrived":
      return "You arrived at one of your places";
    case "place.left":
      return "You left one of your places";
    case "sound.heard":
      return facts.label === "doorbell" ? "Jarvis heard the doorbell" : facts.label === "knocking" ? "Jarvis heard knocking" : facts.label === "alarm" ? "Jarvis heard an alarm" : facts.label === "dog" ? "Jarvis heard a dog" : "Jarvis heard beeping";
    case "door.moved":
      return doorTitle(String(facts.what), String(facts.by));
    case "room.stirred":
      return "Movement in your room woke the wall";
    case "room.emptied":
      return "Your room went still, so the wall rested";
    case "door.lit":
      return "Your door opened after dark, so the lights came on";
    case "window.cold":
      return "Your window was open while it was cold out";
    case "print.started":
      return "A print started";
    case "print.finished":
      return "A print finished";
    case "print.failed":
      return "A print failed";
    case "print.watch.paused":
      return "Jarvis paused a print that looked failed";
    case "printer.power":
      return facts.on === true ? "The printer's power was turned on" : facts.by === "hub" ? "The hub turned the printer's power off after a print cooled" : "The printer's power was turned off";
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readEvent(line: string, day: string): HubEvent | null {
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isObject(value)) return null;
  const keys = Object.keys(value).sort().join(",");
  if (keys !== "at,facts,kind,seq") return null;
  const { seq, at, kind, facts } = value;
  if (typeof seq !== "number" || !Number.isSafeInteger(seq) || seq <= firstSeq(day) || seq >= firstSeq(day) + seqPerDay) return null;
  if (typeof at !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at) || !Number.isFinite(Date.parse(at)) || londonNow(new Date(at)).day !== day) return null;
  if (!isEventKind(kind) || !isObject(facts)) return null;
  const checked = checkFacts(kind, facts);
  if (checked === null) return null;
  return { seq, at, kind, audience: eventKinds[kind], title: titleFor(kind, checked), facts: checked };
}

export function savedLine(event: HubEvent): string {
  return JSON.stringify({ seq: event.seq, at: event.at, kind: event.kind, facts: event.facts });
}

const dayFile = /^\d{4}-\d\d-\d\d\.jsonl$/;

export function dayBefore(day: string): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
}

export const eventsFolder = "/data/events";

export function createEventStore(folder = eventsFolder, options: { keepYesterday?: boolean } = {}): EventStore {
  const file = (day: string) => join(folder, `${day}.jsonl`);
  return {
    keepsYesterday: options.keepYesterday === true,
    async load(day) {
      try {
        return (await readFile(file(day), "utf8")).split("\n").filter((line) => line !== "");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return "missing";
        throw error;
      }
    },
    async append(day, line) {
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await appendFile(file(day), `${line}\n`, { mode: 0o600 });
      await chmod(file(day), 0o600);
    },
    async prune(keep) {
      let names: string[];
      try {
        names = await readdir(folder);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
        throw error;
      }
      const kept = options.keepYesterday === true ? [`${keep}.jsonl`, `${dayBefore(keep)}.jsonl`] : [`${keep}.jsonl`];
      const old = names.filter((name) => dayFile.test(name) && !kept.includes(name));
      for (const name of old) await rm(join(folder, name), { force: true });
      return old.length;
    },
    async forget() {
      let names: string[];
      try {
        names = await readdir(folder);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return 0;
        throw error;
      }
      const days = names.filter((name) => dayFile.test(name));
      for (const name of days) await rm(join(folder, name), { force: true });
      return days.length;
    },
  };
}

function reasonOf(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return typeof code === "string" && /^[A-Z0-9_]{1,30}$/.test(code) ? code : "unknown";
}

export function createEventFeed(options: { store: EventStore; log?: EventLog; now?: () => Date }): EventFeed {
  const { store, log } = options;
  const now = options.now ?? (() => new Date());
  let open = false;
  let dropped = 0;
  const held: Array<{ kind: EventKind; facts: Facts; at: Date }> = [];
  let day = londonNow(now()).day;
  let events: HubEvent[] = [];
  let earlier: { day: string; events: HubEvent[] } = { day: "", events: [] };
  let seq = firstSeq(day);
  let refused = 0;
  let saving: Promise<void> = Promise.resolve();
  const waiting = new Set<() => void>();

  const wake = () => {
    for (const done of [...waiting]) done();
  };

  const prune = (keep: string) => {
    store
      .prune(keep)
      .then((removed) => {
        if (removed > 0) log?.info?.({ events: { removed, kept: keep } }, "events from earlier days were removed");
      })
      .catch((error: unknown) => log?.warn?.({ events: { why: reasonOf(error) } }, "events from earlier days couldn't be removed"));
  };

  const readEarlier = async () => {
    const before = dayBefore(day);
    if (store.keepsYesterday !== true || earlier.day === before) return;
    const lines = await store.load(before).catch(() => "missing" as const);
    if (lines === "missing" || lines.length === 0) return;
    const read = lines.flatMap((line) => readEvent(line, before) ?? []).sort((a, b) => a.seq - b.seq);
    earlier = { day: before, events: read.filter((event, i) => i === 0 || event.seq !== (read[i - 1] as HubEvent).seq).slice(-mostPerDay) };
  };

  const roll = (at: Date) => {
    const today = londonNow(at).day;
    if (today === day) return;
    log?.info?.({ events: { day: today, was: day, events: events.length, refused } }, "a new day for the events feed");
    earlier = { day, events };
    day = today;
    events = [];
    seq = firstSeq(day);
    refused = 0;
    prune(day);
    wake();
  };

  const keep = (kind: EventKind, facts: Facts, asked: Date): HubEvent | null => {
    const at = londonNow(asked).day === londonNow(now()).day ? asked : now();
    roll(at);
    const checked = checkFacts(kind, facts);
    if (checked === null) {
      log?.warn?.({ events: { kind } }, "an event's details didn't fit its kind, so it wasn't kept");
      return null;
    }
    if (events.length >= mostPerDay) {
      refused++;
      if (refused === 1) log?.warn?.({ events: { kind, most: mostPerDay } }, "the events feed has kept the most it keeps in a day, so later ones today aren't kept");
      return null;
    }
    seq++;
    const event: HubEvent = { seq, at: at.toISOString(), kind, audience: eventKinds[kind], title: titleFor(kind, checked), facts: checked };
    events.push(event);
    const line = savedLine(event);
    const into = day;
    saving = saving.then(() =>
      store.append(into, line).catch((error: unknown) => {
        log?.warn?.({ events: { seq: event.seq, kind, why: reasonOf(error) } }, "an event couldn't be saved, so a restart will forget it");
      }),
    );
    log?.info?.({ events: { seq: event.seq, kind, audience: event.audience } }, "event");
    wake();
    return event;
  };

  return {
    async load() {
      open = false;
      try {
        roll(now());
        await readEarlier();
        let lines: string[] | "missing";
        try {
          lines = await store.load(day);
        } catch (error) {
          log?.warn?.({ events: { day, why: reasonOf(error) } }, "today's events couldn't be read, so the feed starts empty");
          prune(day);
          return;
        }
        if (lines !== "missing") {
          let bad = 0;
          const read: HubEvent[] = [];
          for (const line of lines) {
            const event = readEvent(line, day);
            if (event === null) bad++;
            else read.push(event);
          }
          read.sort((a, b) => a.seq - b.seq);
          const kept = read.filter((event, i) => i === 0 || event.seq !== (read[i - 1] as HubEvent).seq).slice(-mostPerDay);
          events = kept;
          seq = Math.max(seq, kept.at(-1)?.seq ?? seq);
          if (bad > 0) log?.warn?.({ events: { day, bad } }, "some of today's saved events couldn't be read and were left out");
        }
        log?.info?.({ events: { day, events: events.length, seq, saved: lines === "missing" ? "none" : "read" } }, "events at start");
        prune(day);
      } finally {
        open = true;
        const waited = held.splice(0);
        for (const one of waited) keep(one.kind, one.facts, one.at);
        if (waited.length > 0) log?.info?.({ events: { held: waited.length } }, "events posted before the feed had loaded were kept after today's saved ones");
        if (dropped > 0) log?.warn?.({ events: { dropped, most: mostPerDay } }, "more events were posted before the feed had loaded than it holds, so the rest weren't kept");
        dropped = 0;
      }
    },
    post(kind, facts = {}, at = now()) {
      if (open) return keep(kind, facts, at);
      if (held.length < mostPerDay) held.push({ kind, facts, at });
      else dropped++;
      return null;
    },
    answer(after, reach, most = mostShown) {
      roll(now());
      const all = after < firstSeq(day) || after > seq;
      const seen = events.filter((event) => canSee(event.audience, reach) && (all || event.seq > after));
      const shown = seen.slice(-most);
      return { day, seq, all, events: shown, more: seen.length - shown.length };
    },
    previous(after, reach) {
      roll(now());
      if (earlier.day !== dayBefore(day)) return [];
      return earlier.events.filter((event) => event.seq > after && canSee(event.audience, reach));
    },
    waiters: () => waiting.size,
    kept() {
      roll(now());
      const all = [...(earlier.day === dayBefore(day) ? earlier.events : []), ...events];
      return { events: all.length, oldest: all[0]?.at ?? null };
    },
    async forget() {
      roll(now());
      events = [];
      earlier = { day: "", events: [] };
      refused = 0;
      const removing = saving.then(async () => {
        await store.forget?.();
      });
      saving = removing.catch(() => undefined);
      await removing;
      log?.info?.({ events: { day, seq } }, "the events feed was forgotten");
      wake();
    },
    waitForChange(after, ms, signal) {
      roll(now());
      if (after !== seq || signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          waiting.delete(done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        signal.addEventListener("abort", done, { once: true });
        waiting.add(done);
      });
    },
  };
}
