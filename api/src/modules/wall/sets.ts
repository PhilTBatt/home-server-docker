import type { JarvisDesk } from "./jarvis.js";
import { isPrivate, openOnlyPages, resolvePage, type PageBy } from "./pages.js";
import { isUp, nameThere, oldPagesOf, titleOfPlace, type PageParts } from "./places.js";

export type PageSet = { id: string; name: string; say: readonly string[]; pages: readonly string[] };

export const pageSets: readonly PageSet[] = [
  { id: "visual", name: "Visual", say: ["show me cool stuff", "show me some cool visual pages"], pages: ["server", "sky", "brain", "how", "growth", "explorer"] },
  { id: "data", name: "Data", say: ["show me the numbers", "show me some data pages"], pages: ["today", "health", "memory", "code", "weather", "games"] },
  { id: "network", name: "Network", say: ["show me network stuff", "show me some network pages"], pages: ["server", "network", "security", "explorer"] },
  { id: "projects", name: "Projects", say: ["show me project stuff", "show me some project pages"], pages: ["projects", "code", "growth"] },
  { id: "plans", name: "People & plans", say: ["show me what's on", "show me some people and plans pages"], pages: ["calendar", "reminder", "train", "mail"] },
];

export const setIds: readonly string[] = pageSets.map((set) => set.id);
export const showBys = ["words", "jarvis", "claude"] as const;
export const showControls = ["next", "back", "pause", "stay", "go on", "stop"] as const;
export const showOrders = ["in order", "shuffled"] as const;
export const leastGapSeconds = 5;
export const mostGapSeconds = 600;
export const gapSecondsUsually = 20;
export const mostShowPages = 30;
export const mostShowMinutes = 60;
export const mostLoopMinutes = 720;
export const showRefreshMs = 60_000;
export const notInShows: readonly string[] = ["sets", "pages"];
export const upNextCount = 3;

export type ShowBy = (typeof showBys)[number];
export type ShowControl = (typeof showControls)[number];
export type ShowOrder = (typeof showOrders)[number];
export type ShowAsk = { sets: string[]; pages: string[]; gapSeconds: number; order: ShowOrder; count: number | null; minutes: number; by: ShowBy };
export type ShowEnd = "finished" | "stopped" | "time" | "taken over" | "nothing left";
export type ShowPage = { id: string; title: string };
export type UpNextPage = ShowPage & { position: number };
export type ShowView = { name: string; sets: string[]; page: ShowPage; position: number; count: number; upNext: UpNextPage[]; gapSeconds: number; order: ShowOrder; held: "paused" | "stay" | null; leftSeconds: number | null; minutesLeft: number; by: ShowBy; loop?: true };
export type SetView = { id: string; name: string; say: readonly string[]; pages: (ShowPage & { private: boolean })[]; skipped: number };

const askFields = ["sets", "pages", "gapSeconds", "order", "count", "minutes", "by"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function between(value: number, least: number, most: number): number {
  return Math.min(most, Math.max(least, value));
}

function wholeOrNull(value: unknown, name: string, least: number, most: number): number | null | { refused: string } {
  if (value === undefined || value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value)) return { refused: `${name} must be a number` };
  return between(Math.round(value), least, most);
}

export const titleOf = titleOfPlace;

export function readShowAsk(body: unknown): ShowAsk | { refused: string } {
  if (!isRecord(body)) return { refused: "Send a JSON object with sets or pages, and by" };
  if (Object.keys(body).some((key) => !askFields.includes(key))) return { refused: `Only ${askFields.join(", ")} are allowed` };
  const by = showBys.find((one) => one === body.by);
  if (by === undefined) return { refused: `by must be ${showBys.join(", ")}` };
  const sets = body.sets === undefined ? [] : body.sets;
  const pages = body.pages === undefined ? [] : body.pages;
  if (!Array.isArray(sets) || !Array.isArray(pages)) return { refused: "sets and pages must be lists" };
  if ((sets.length === 0) === (pages.length === 0)) return { refused: "Give sets or pages, not both and not neither" };
  if (sets.length > setIds.length || !sets.every((id) => typeof id === "string" && setIds.includes(id)) || new Set(sets).size !== sets.length) return { refused: `sets must be one or more of ${setIds.join(", ")}, each once` };
  if (pages.length > mostShowPages || !pages.every((id) => resolvePage(id) !== null && !notInShows.includes(id)) || new Set(pages).size !== pages.length) return { refused: `pages must be up to ${mostShowPages} of the wall's pages or tabs by their short names, each once, not ${notInShows.join(" or ")}` };
  const gap = wholeOrNull(body.gapSeconds, "gapSeconds", leastGapSeconds, mostGapSeconds);
  if (gap !== null && typeof gap === "object") return gap;
  const count = wholeOrNull(body.count, "count", 1, mostShowPages);
  if (count !== null && typeof count === "object") return count;
  const minutes = wholeOrNull(body.minutes, "minutes", 1, mostShowMinutes);
  if (minutes !== null && typeof minutes === "object") return minutes;
  const order = body.order === undefined ? "in order" : showOrders.find((one) => one === body.order);
  if (order === undefined) return { refused: `order must be ${showOrders.join(" or ")}` };
  return { sets: sets as string[], pages: pages as string[], gapSeconds: gap ?? gapSecondsUsually, order, count, minutes: minutes ?? mostShowMinutes, by };
}

export function readShowControl(body: unknown): ShowControl | null {
  if (!isRecord(body) || Object.keys(body).some((key) => key !== "do" && key !== "by")) return null;
  if (!showBys.some((one) => one === body.by)) return null;
  return showControls.find((one) => one === body.do) ?? null;
}

export function pagesOfAsk(ask: Pick<ShowAsk, "sets" | "pages">): string[] {
  const listed = ask.pages.length > 0 ? ask.pages : ask.sets.flatMap((id) => pageSets.find((set) => set.id === id)?.pages ?? []);
  return [...new Set(listed)];
}

export function nameOfAsk(ask: Pick<ShowAsk, "sets">): string {
  const names = ask.sets.map((id) => pageSets.find((set) => set.id === id)?.name ?? id);
  if (names.length === 0) return "Your pages";
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function setsView(skip: (id: string) => boolean, privatePages: readonly string[]): SetView[] {
  return pageSets.map((set) => {
    const kept = set.pages.filter((id) => !skip(id));
    return { id: set.id, name: set.name, say: set.say, pages: kept.map((id) => ({ id, title: titleOf(id), private: isPrivate(privatePages, id) })), skipped: set.pages.length - kept.length };
  });
}

export type SetsPage = { kind: "sets"; sets: SetView[]; guest: boolean; gapSeconds: number };

export function notShowable(id: string, pageDetails: PageParts | undefined): boolean {
  if (notInShows.includes(id) || !nameThere(id, pageDetails)) return true;
  const old = oldPagesOf(id);
  return pageDetails !== undefined && old.length > 0 && old.every((one) => !openOnlyPages.includes(one) && one in pageDetails && pageDetails[one] === undefined);
}

export function setsPage(pageDetails: PageParts, privatePages: readonly string[], guest: boolean, binned: (id: string) => boolean = () => false): SetsPage {
  return { kind: "sets", sets: setsView((id) => notShowable(id, pageDetails) || (guest && isPrivate(privatePages, id)) || binned(id), privatePages), guest, gapSeconds: gapSecondsUsually };
}

export function shuffled<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Running = { name: string; sets: string[]; order: string[]; orderWord: ShowOrder; gapMs: number; count: number; position: number; stepAt: number; endsAt: number; lengthMs: number; held: "paused" | "stay" | null; leftMs: number; by: ShowBy; current: string; loop: boolean };
export type ShowPace = { gapSeconds: number | null; loop: boolean | null };

export type SlideShow = {
  start(ask: ShowAsk, usable: (id: string) => boolean, at: number): { started: ShowView } | { refused: string };
  control(what: ShowControl, hidden: (id: string) => boolean, at: number): ShowView | "ended" | null;
  tick(hidden: (id: string) => boolean, at: number): void;
  takenOver(at: number): void;
  pace(change: ShowPace, hidden: (id: string) => boolean, at: number): ShowView | null;
  view(hidden: (id: string) => boolean, at: number): ShowView | null;
  lastEnd(): ShowEnd | null;
};

export const nothingToShow = "None of those pages can be shown right now: they're switched off, not built yet, or private while guests are here";

export function deskBy(by: ShowBy): PageBy {
  return by === "words" ? "words" : "jarvis";
}

export function createSlideShow(desk: JarvisDesk, random: () => number = Math.random, log: (facts: object, line: string) => void = () => {}): SlideShow {
  let show: Running | null = null;
  let ended: ShowEnd | null = null;

  const end = (why: ShowEnd, at: number, close: boolean) => {
    if (show === null) return;
    const was = show;
    show = null;
    ended = why;
    if (close && isUp(desk.view(at).page, was.current)) desk.closePage(at);
    log({ show: { ended: why, position: was.position + 1, count: was.count } }, "a slideshow ended");
  };

  const pageAt = (running: Running, position: number) => running.order[position % running.order.length];

  const settle = (running: Running, hidden: (id: string) => boolean, at: number, step: 1 | -1) => {
    let tries = 0;
    while (hidden(pageAt(running, running.position)) && tries < running.order.length) {
      const next = running.loop ? (running.position + step + running.count) % running.count : running.position + step;
      if (next < 0 || next >= running.count) break;
      running.position = next;
      tries++;
    }
    if (hidden(pageAt(running, running.position))) {
      end("nothing left", at, true);
      return;
    }
    const id = pageAt(running, running.position);
    const open = desk.view(at).page;
    if (id !== running.current || open === null || !isUp(open, id) || open.ageMs >= showRefreshMs) desk.openPage(id, deskBy(running.by), at);
    running.current = id;
  };

  const tick = (hidden: (id: string) => boolean, at: number) => {
    const running = show;
    if (running === null) return;
    if (at < running.stepAt) running.stepAt = at;
    running.endsAt = Math.min(running.endsAt, at + running.lengthMs);
    if (at >= running.endsAt) return end("time", at, true);
    const open = desk.view(at).page;
    if (open !== null && !isUp(open, running.current)) return end("taken over", at, false);
    if (running.held === null) {
      while (at - running.stepAt >= running.gapMs) {
        running.position++;
        running.stepAt += running.gapMs;
        if (running.position >= running.count && running.loop) running.position = 0;
        if (running.position >= running.count) return end("finished", at, true);
      }
    }
    settle(running, hidden, at, 1);
  };

  const view = (hidden: (id: string) => boolean, at: number): ShowView | null => {
    const running = show;
    if (running === null) return null;
    const upNext: UpNextPage[] = [];
    for (let step = 1; step < running.count && upNext.length < upNextCount; step++) {
      const position = running.position + step;
      if (position >= running.count && !running.loop) break;
      const id = pageAt(running, position % running.count);
      if (!hidden(id)) upNext.push({ id, title: titleOf(id), position: (position % running.count) + 1 });
    }
    const left = running.held === null ? Math.max(0, running.gapMs - (at - running.stepAt)) : null;
    return {
      name: running.name,
      sets: running.sets,
      page: { id: running.current, title: titleOf(running.current) },
      position: running.position + 1,
      count: running.count,
      upNext,
      gapSeconds: running.gapMs / 1000,
      order: running.orderWord,
      held: running.held,
      leftSeconds: left === null ? null : Math.ceil(left / 1000),
      minutesLeft: Math.max(0, Math.ceil((running.endsAt - at) / 60_000)),
      by: running.by,
      ...(running.loop ? { loop: true as const } : {}),
    };
  };

  return {
    start(ask, usable, at) {
      const listed = pagesOfAsk(ask).filter(usable);
      if (listed.length === 0) return { refused: nothingToShow };
      const order = ask.order === "shuffled" ? shuffled(listed, random) : listed;
      const count = Math.min(mostShowPages, ask.count ?? order.length);
      if (show !== null) end("stopped", at, false);
      show = { name: nameOfAsk(ask), sets: ask.sets, order, orderWord: ask.order, gapMs: ask.gapSeconds * 1000, count, position: 0, stepAt: at, endsAt: at + ask.minutes * 60_000, lengthMs: ask.minutes * 60_000, held: null, leftMs: 0, by: ask.by, current: order[0], loop: false };
      ended = null;
      desk.openPage(order[0], deskBy(ask.by), at);
      log({ show: { started: true, pages: order.length, count, gapSeconds: ask.gapSeconds, minutes: ask.minutes, shuffled: ask.order === "shuffled", by: ask.by } }, "a slideshow started");
      return { started: view(() => false, at) as ShowView };
    },
    control(what, hidden, at) {
      tick(hidden, at);
      const running = show;
      if (running === null) return null;
      if (what === "stop") {
        end("stopped", at, true);
        return "ended";
      }
      if (what === "next") {
        if (running.position + 1 >= running.count && running.loop) running.position = -1;
        if (running.position + 1 >= running.count) {
          end("finished", at, true);
          return "ended";
        }
        running.position++;
        running.stepAt = at;
        running.leftMs = running.gapMs;
        settle(running, hidden, at, 1);
      } else if (what === "back") {
        let before = running.position - 1;
        while (before >= 0 && hidden(pageAt(running, before))) before--;
        if (before >= 0) running.position = before;
        running.stepAt = at;
        running.leftMs = running.gapMs;
        settle(running, hidden, at, before >= 0 ? -1 : 1);
      } else if (what === "pause" || what === "stay") {
        if (running.held === null) running.leftMs = Math.max(0, running.gapMs - (at - running.stepAt));
        running.held = what === "pause" ? "paused" : "stay";
      } else if (running.held !== null) {
        running.stepAt = at - (running.gapMs - running.leftMs);
        running.held = null;
      }
      desk.stir();
      log({ show: { control: what, position: running.position + 1 } }, "a slideshow was told what to do");
      return show === null ? "ended" : view(hidden, at);
    },
    tick,
    takenOver(at) {
      end("taken over", at, false);
    },
    pace(change, hidden, at) {
      tick(hidden, at);
      const running = show;
      if (running === null) return null;
      if (change.gapSeconds !== null) {
        running.gapMs = between(Math.round(change.gapSeconds), leastGapSeconds, mostGapSeconds) * 1000;
        running.leftMs = Math.min(running.leftMs, running.gapMs);
        if (running.held === null && at - running.stepAt >= running.gapMs) running.stepAt = at;
      }
      if (change.loop === true && !running.loop) {
        running.loop = true;
        running.count = running.order.length;
        running.position = running.position % running.count;
        running.lengthMs = mostLoopMinutes * 60_000;
        running.endsAt = at + running.lengthMs;
      } else if (change.loop === false && running.loop) {
        running.loop = false;
        running.lengthMs = mostShowMinutes * 60_000;
        running.endsAt = Math.min(running.endsAt, at + running.lengthMs);
      }
      tick(hidden, at);
      return show === null ? null : view(hidden, at);
    },
    view(hidden, at) {
      tick(hidden, at);
      return view(hidden, at);
    },
    lastEnd() {
      return show === null ? ended : null;
    },
  };
}
