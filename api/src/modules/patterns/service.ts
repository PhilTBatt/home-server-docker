import { mostPerDay, type EventFeed } from "../events/feed.js";
import type { Mode } from "../modes/modes.js";
import type { Reminders } from "../reminders/reminders.js";
import { actionFor, blockedBy, emptyKept, findPatterns, keyPattern, offeredToday, prune, recentlyOffered, tallyEvent, type Context, type Kept, type Offer, type Pattern, type PatternStore } from "./patterns.js";

export type PatternLog = {
  info?: (fields: Record<string, unknown>, message: string) => void;
  warn?: (fields: Record<string, unknown>, message: string) => void;
};

export type PatternView = { offerable: boolean; blocked: "bedtime" | "guest" | "offered today" | null; patterns: Pattern[]; offered: Offer | null; since: string; days: number };
export type OfferResult = { offered: string } | { refused: string; status: 404 | 409 };
export type AcceptResult = { done: string } | { refused: string; status: 404 | 409 | 502 };

export type Patterns = {
  load(now: Date): Promise<void>;
  sync(now: Date): Promise<number>;
  view(now: Date): PatternView;
  offer(key: string, now: Date): Promise<OfferResult>;
  accept(key: string, now: Date): Promise<AcceptResult>;
  kept?(): { days: number; offers: number; since: string };
  forget?(now: Date): Promise<void>;
};

export const syncMs = 60_000;
export const acceptWithinMs = 12 * 60 * 60 * 1000;

export function createPatterns(options: { store: PatternStore; feed: Pick<EventFeed, "answer"> & Partial<Pick<EventFeed, "previous">>; context: () => Context; mode: () => Mode | null; reminders?: Reminders; log?: PatternLog }): Patterns {
  const { log } = options;
  let kept: Kept = emptyKept(new Date());
  let saving: Promise<void> = Promise.resolve();
  const accepting = new Set<string>();

  function save(): Promise<void> {
    const snapshot: Kept = JSON.parse(JSON.stringify(kept)) as Kept;
    saving = saving
      .then(() => options.store.save(snapshot))
      .catch(() => log?.warn?.({ days: Object.keys(snapshot.days).length }, "the patterns couldn't be saved, so a restart may forget some"));
    return saving;
  }

  function current(now: Date): Pattern[] {
    return findPatterns(kept, now, options.context());
  }

  function shown(now: Date): Pattern[] {
    return current(now).filter((one) => !recentlyOffered(kept, one.key, now));
  }

  return {
    async load(now) {
      const loaded = await options.store.load();
      if (loaded === null) log?.warn?.({}, "the saved patterns couldn't be read, so they were moved to patterns.json.bad and it starts again");
      kept = loaded === null || loaded === "missing" ? emptyKept(now) : loaded;
      prune(kept, now);
      log?.info?.({ days: Object.keys(kept.days).length, offers: kept.offers.length, seq: kept.seq, saved: loaded === "missing" ? "none" : loaded === null ? "unreadable" : "read" }, "patterns at start");
      await this.sync(now);
    },
    async sync(now) {
      const answer = options.feed.answer(kept.seq, "owner", mostPerDay);
      const before = answer.all ? (options.feed.previous?.(kept.seq, "owner") ?? []) : [];
      let counted = 0;
      for (const event of [...before, ...answer.events]) if (tallyEvent(kept, event)) counted++;
      const unpruned = JSON.stringify(kept);
      prune(kept, now);
      if (counted > 0 || JSON.stringify(kept) !== unpruned) await save();
      return counted;
    },
    kept() {
      return { days: Object.keys(kept.days).length, offers: kept.offers.length, since: kept.since };
    },
    async forget(now) {
      kept = { ...emptyKept(now), seq: kept.seq };
      const snapshot: Kept = JSON.parse(JSON.stringify(kept)) as Kept;
      const writing = saving.then(() => options.store.save(snapshot)).then(() => options.store.removeAside?.());
      saving = writing.catch(() => undefined);
      await writing;
      log?.info?.({ seq: kept.seq }, "the patterns were forgotten");
    },
    view(now) {
      const blocked = blockedBy(kept, now, options.mode());
      const patterns = shown(now);
      return { offerable: blocked === null && patterns.length > 0, blocked, patterns, offered: offeredToday(kept, now), since: kept.since, days: Object.keys(kept.days).length };
    },
    async offer(key, now) {
      if (!keyPattern.test(key)) return { refused: "No pattern with that key", status: 404 };
      const blocked = blockedBy(kept, now, options.mode());
      if (blocked !== null) return { refused: blocked === "offered today" ? "A suggestion was already offered today: at most one a day" : `No suggestions in ${blocked} mode`, status: 409 };
      if (recentlyOffered(kept, key, now)) return { refused: "That suggestion was offered in the last week", status: 409 };
      if (!current(now).some((one) => one.key === key)) return { refused: "No pattern with that key", status: 404 };
      kept.offers.push({ key, at: now.toISOString(), accepted: false });
      log?.info?.({ key, offers: kept.offers.length }, "a pattern was offered");
      await save();
      return { offered: key };
    },
    async accept(key, now) {
      if (!keyPattern.test(key)) return { refused: "No pattern with that key", status: 404 };
      if (options.mode() === "guest") return { refused: "No suggestions in guest mode", status: 409 };
      const offer = [...kept.offers].reverse().find((one) => one.key === key && now.getTime() - Date.parse(one.at) < acceptWithinMs);
      if (offer === undefined) return { refused: "That suggestion wasn't offered in the last 12 hours: offer it first", status: 409 };
      if (offer.accepted || accepting.has(key)) return { refused: "That suggestion was already done", status: 409 };
      const context = options.context();
      const pattern = findPatterns(kept, now, context).find((one) => one.key === key);
      const action = pattern === undefined ? null : actionFor(pattern, now, context);
      if (action === null || options.reminders === undefined) return { refused: "That pattern isn't there any more, so nothing was changed", status: 409 };
      let done: string;
      accepting.add(key);
      try {
        if (action.kind === "snooze") {
          const result = await options.reminders.snooze(action.id, action.minutes, now);
          if (result === null || "refused" in result) return { refused: "The reminder couldn't be moved", status: 409 };
          done = `moved the reminder ${action.id} to tomorrow`;
        } else if (action.kind === "done") {
          const result = await options.reminders.done(action.id, now);
          if (result === null) return { refused: "The reminder couldn't be skipped", status: 409 };
          done = `skipped the reminder ${action.id} until its next time`;
        } else {
          const result = await options.reminders.add(action.asked, now);
          if ("refused" in result) return { refused: result.refused, status: 409 };
          done = action.asked.kind === "mode" ? `set a timed switch to bedtime every night, the reminder ${result.added.id}` : `set the reminder ${result.added.id}`;
        }
        offer.accepted = true;
      } finally {
        accepting.delete(key);
      }
      log?.info?.({ key, action: action.kind }, "a pattern's suggestion was done after Phil's yes");
      await save();
      return { done };
    },
  };
}
