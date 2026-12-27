import { readAnswers, tidyText } from "../talk/desk.js";
import { pageHeldLongestMs, pageShownMs, resolvePage, usualShownMs, type PageBy } from "./pages.js";
import { pageOf, placeOf } from "./places.js";
import { readUsing, readYes, sameUsing, sameYes, yesView, type Row, type Using, type YesAsked, type YesView } from "./using.js";

export const activities = ["waiting", "heard", "listening", "thinking", "looking", "speaking", "done", "needs"] as const;
export const voices = ["owner", "other", "unknown"] as const;
export const mostSlot = 4;
export const mostHeardChars = 300;
export const mostSaidChars = 600;
export const runningMs = 45_000;
export const wordsKeptMs = 60_000;
export const lookUpSteps = ["asking", "searching", "reading", "answering"] as const;
export const siteStates = ["found", "reading", "read", "not read"] as const;
export const mostCards = 4;
export const mostSiteChars = 64;
export const mostSearches = 99;
export const lookUpKeptMs = 90_000;
export const sitePattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;

export type Activity = (typeof activities)[number];
export type Voice = (typeof voices)[number];
export type Heard = { text: string; voice: Voice | null; slot: number | null };
export type LookUpStep = (typeof lookUpSteps)[number];
export type SiteState = (typeof siteStates)[number];
export type LookUpCard = { site: string; state: SiteState };
export type LookUp = { step: LookUpStep; searches: number; cards: LookUpCard[] };
export type JarvisReport = { activity: Activity; muted: boolean | null; heard: Heard | null; said: string | null; lookUp: LookUp | null; answers?: string[]; using?: Using[]; yes?: YesAsked };
export type OpenPage = { id: string; by: PageBy; ageMs: number; shownMs?: number; tab?: string; what?: string };
export type HomeTab = { tab: string; ageMs: number };
export type JarvisView = { seq: number; running: boolean; activity: Activity; muted: boolean | null; heard: (Heard & { ageMs: number }) | null; said: string | null; saidAgeMs: number | null; lookUp: LookUp | null; page: OpenPage | null; homeTab: HomeTab | null; opens: number; backs: number; answers?: string[]; using?: Using[]; rows?: Row[]; yes?: YesView };

const fields = ["activity", "muted", "heard", "said", "lookUp", "answers", "using", "yes"];
const heardFields = ["text", "voice", "slot"];
const lookUpFields = ["step", "searches", "cards"];
const cardFields = ["site", "state"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function words(value: unknown, most: number): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const tidied = tidyText(value, most);
  return tidied === "" ? null : tidied;
}

function readHeard(value: unknown): Heard | null | { refused: string } {
  if (value === null) return null;
  if (!isRecord(value) || Object.keys(value).some((key) => !heardFields.includes(key))) return { refused: "heard must be null or an object with text, voice and slot" };
  const text = words(value.text, mostHeardChars);
  if (typeof text !== "string") return { refused: "heard.text must be what was heard" };
  const voice = value.voice === null || value.voice === undefined ? null : voices.find((one) => one === value.voice);
  if (voice === undefined) return { refused: `heard.voice must be null or one of ${voices.join(", ")}` };
  const slot = value.slot === null || value.slot === undefined ? null : value.slot;
  if (slot !== null && (typeof slot !== "number" || !Number.isInteger(slot) || slot < 0 || slot > mostSlot)) return { refused: `heard.slot must be null or a whole number from 0 to ${mostSlot}` };
  if (slot !== null && voice !== "other") return { refused: "heard.slot is only for another known voice" };
  return { text, voice, slot };
}

export function isSite(value: unknown): value is string {
  return typeof value === "string" && value.length <= mostSiteChars && sitePattern.test(value);
}

function readLookUp(value: unknown): LookUp | null | { refused: string } {
  if (value === null) return null;
  if (!isRecord(value) || Object.keys(value).some((key) => !lookUpFields.includes(key))) return { refused: "lookUp must be null or an object with step, searches and cards" };
  const step = lookUpSteps.find((one) => one === value.step);
  if (step === undefined) return { refused: `lookUp.step must be one of ${lookUpSteps.join(", ")}` };
  const searches = value.searches;
  if (typeof searches !== "number" || !Number.isInteger(searches) || searches < 0 || searches > mostSearches) return { refused: `lookUp.searches must be a whole number from 0 to ${mostSearches}` };
  if (!Array.isArray(value.cards) || value.cards.length > mostCards) return { refused: `lookUp.cards must be a list of at most ${mostCards}` };
  const cards: LookUpCard[] = [];
  for (const card of value.cards) {
    if (!isRecord(card) || Object.keys(card).some((key) => !cardFields.includes(key))) return { refused: "each of lookUp.cards must be an object with site and state" };
    const state = siteStates.find((one) => one === card.state);
    if (state === undefined) return { refused: `each card's state must be one of ${siteStates.join(", ")}` };
    if (typeof card.site !== "string") return { refused: "each card's site must be a site's name" };
    if (isSite(card.site) && !cards.some((had) => had.site === card.site)) cards.push({ site: card.site, state });
  }
  return { step, searches, cards };
}

export function readReport(body: unknown): JarvisReport | { refused: string } {
  if (!isRecord(body)) return { refused: "Send a JSON object with activity, muted, heard and said" };
  if (Object.keys(body).some((key) => !fields.includes(key))) return { refused: `Only ${fields.join(", ")} are allowed` };
  const activity = activities.find((one) => one === body.activity);
  if (activity === undefined) return { refused: `activity must be one of ${activities.join(", ")}` };
  const muted = body.muted === undefined ? null : body.muted;
  if (muted !== null && typeof muted !== "boolean") return { refused: "muted must be true, false or null" };
  const heard = readHeard(body.heard ?? null);
  if (heard !== null && "refused" in heard) return heard;
  const said = words(body.said ?? null, mostSaidChars);
  if (said === undefined) return { refused: "said must be null or Jarvis's words" };
  const lookUp = readLookUp(body.lookUp ?? null);
  if (lookUp !== null && "refused" in lookUp) return lookUp;
  const using = readUsing(body.using ?? []);
  if ("refused" in using) return using;
  const yes = readYes(body.yes ?? null);
  if (yes !== null && "refused" in yes) return yes;
  const more = { ...(using.length === 0 ? {} : { using }), ...(yes === null ? {} : { yes }) };
  if (body.answers === undefined) return { activity, muted, heard, said, lookUp, ...more };
  const answers = readAnswers(body.answers);
  if (answers === null) return { refused: "answers must be a list of 1 to 3 short plain answers he could say" };
  return { activity, muted, heard, said, lookUp, answers, ...more };
}

type Kept = { report: JarvisReport; heardAt: number | null; saidAt: number | null; lookUpAt: number | null; yesAt: number | null };
type Forgotten = { heard: Heard | null; said: string | null };

export type JarvisDesk = {
  report(report: JarvisReport, at: number): number;
  tellRows?(rows: readonly Row[]): void;
  view(at: number): JarvisView;
  asking?(at: number): YesAsked | null;
  waitForChange(after: number, ms: number, signal: AbortSignal): Promise<void>;
  openPage(id: string, by: PageBy, at: number, forMs?: number, tab?: string): number;
  pickTab(tab: string, at: number): boolean;
  pickHomeTab(tab: string, at: number): boolean;
  stir(): void;
  closePage(at: number): boolean;
  keepPage?: (id: string, at: number, untilAt: number) => boolean;
  hides?: (id: string, at: number) => boolean;
};

const nothing: JarvisReport = { activity: "waiting", muted: null, heard: null, said: null, lookUp: null };

export function sameLookUp(a: LookUp | null, b: LookUp | null): boolean {
  return a === b || (a !== null && b !== null && a.step === b.step && a.searches === b.searches && a.cards.length === b.cards.length && a.cards.every((card, i) => card.site === b.cards[i].site && card.state === b.cards[i].state));
}

function sameAnswers(a: string[] | undefined, b: string[] | undefined): boolean {
  return (a ?? []).join("|") === (b ?? []).join("|");
}

function sameHeard(a: Heard | null, b: Heard | null): boolean {
  return a === b || (a !== null && b !== null && a.text === b.text && a.voice === b.voice && a.slot === b.slot);
}

export function createJarvisDesk(): JarvisDesk {
  let seq = 0;
  let kept: Kept = { report: nothing, heardAt: null, saidAt: null, lookUpAt: null, yesAt: null };
  let lastAt: number | null = null;
  let wasRunning = false;
  let forgotten: Forgotten = { heard: null, said: null };
  let page: { id: string; tab: string | null; what?: string; by: PageBy; at: number; since: number; shownMs: number } | null = null;
  let homeTab: { tab: string; at: number } | null = null;
  let rows: Row[] = [];
  let opens = 0;
  let backs = 0;
  const waiters = new Set<() => void>();

  const stir = () => {
    for (const waiter of [...waiters]) waiter();
  };

  const forget = (at: number) => {
    const heardOld = kept.heardAt !== null && at - kept.heardAt > wordsKeptMs;
    const saidOld = kept.saidAt !== null && at - kept.saidAt > wordsKeptMs;
    if (!heardOld && !saidOld) return;
    forgotten = { heard: heardOld ? kept.report.heard : forgotten.heard, said: saidOld ? kept.report.said : forgotten.said };
    kept = { ...kept, report: { ...kept.report, heard: heardOld ? null : kept.report.heard, said: saidOld ? null : kept.report.said }, heardAt: heardOld ? null : kept.heardAt, saidAt: saidOld ? null : kept.saidAt };
  };

  const running = (at: number) => lastAt !== null && at - lastAt <= runningMs;

  const pageOver = (at: number) => {
    const over = page !== null && at - page.at >= page.shownMs;
    const left = homeTab !== null && at - homeTab.at >= pageShownMs;
    if (over) page = null;
    if (left) homeTab = null;
    if (!over && !left) return;
    seq++;
    stir();
  };

  return {
    report(given, at) {
      forget(at);
      const report = { ...given, heard: given.heard !== null && sameHeard(given.heard, forgotten.heard) ? null : given.heard, said: given.said !== null && given.said === forgotten.said ? null : given.said };
      if (report.heard === null && given.heard === null) forgotten = { ...forgotten, heard: null };
      if (report.said === null && given.said === null) forgotten = { ...forgotten, said: null };
      const was = kept.report;
      const changed = !wasRunning || was.activity !== report.activity || was.muted !== report.muted || !sameHeard(was.heard, report.heard) || was.said !== report.said || !sameLookUp(was.lookUp, report.lookUp) || !sameAnswers(was.answers, report.answers) || !sameUsing(was.using, report.using) || !sameYes(was.yes, report.yes);
      const heardAt = report.heard === null ? null : sameHeard(was.heard, report.heard) && kept.heardAt !== null ? kept.heardAt : at;
      const saidAt = report.said === null ? null : was.said === report.said && kept.saidAt !== null ? kept.saidAt : at;
      const lookUpAt = report.lookUp === null ? null : sameLookUp(was.lookUp, report.lookUp) && kept.lookUpAt !== null ? kept.lookUpAt : at;
      const yesAt = report.yes === undefined ? null : sameYes(was.yes, report.yes) && kept.yesAt !== null ? kept.yesAt : at;
      kept = { report, heardAt, saidAt, lookUpAt, yesAt };
      lastAt = at;
      wasRunning = true;
      if (report.activity !== "speaking") rows = [];
      if (changed) {
        seq++;
        stir();
      }
      return seq;
    },
    tellRows(next) {
      if (kept.report.activity !== "speaking" || JSON.stringify(next) === JSON.stringify(rows)) return;
      rows = next.map(([name, value]) => [name, value]);
      seq++;
      stir();
    },
    view(at) {
      forget(at);
      pageOver(at);
      if (wasRunning && !running(at)) {
        wasRunning = false;
        kept = { report: nothing, heardAt: null, saidAt: null, lookUpAt: null, yesAt: null };
        rows = [];
        seq++;
        stir();
      }
      const { report, heardAt, saidAt, lookUpAt, yesAt } = kept;
      return {
        seq,
        running: running(at),
        activity: report.activity,
        muted: report.muted,
        heard: report.heard === null || heardAt === null ? null : { ...report.heard, ageMs: at - heardAt },
        said: report.said,
        saidAgeMs: report.said === null || saidAt === null ? null : at - saidAt,
        lookUp: report.lookUp === null || lookUpAt === null || at - lookUpAt > lookUpKeptMs ? null : report.lookUp,
        page: page === null ? null : { id: page.id, by: page.by, ageMs: Math.max(0, at - page.at), ...(page.shownMs === pageShownMs ? {} : { shownMs: page.shownMs }), ...(page.tab === null ? {} : { tab: page.tab }), ...(page.what === undefined ? {} : { what: page.what }) },
        homeTab: homeTab === null ? null : { tab: homeTab.tab, ageMs: Math.max(0, at - homeTab.at) },
        opens,
        backs,
        ...(report.answers === undefined ? {} : { answers: [...report.answers] }),
        ...(report.using === undefined ? {} : { using: report.using.map((one) => ({ ...one })) }),
        ...(rows.length === 0 ? {} : { rows: rows.map(([name, value]): Row => [name, value]) }),
        ...(report.yes === undefined || yesAt === null ? {} : { yes: yesView(report.yes, at - yesAt) }),
      };
    },
    asking(at) {
      return running(at) && kept.report.yes !== undefined ? { ...kept.report.yes } : null;
    },
    openPage(id, by, at, forMs = usualShownMs(id), tab) {
      const place = placeOf(id, tab);
      page = { id: place.page, tab: place.tab, ...(place.what === undefined ? {} : { what: place.what }), by, at, since: at, shownMs: Math.max(0, forMs) };
      opens++;
      seq++;
      stir();
      return seq;
    },
    pickTab(tab, at) {
      pageOver(at);
      const place = resolvePage(tab);
      if (page === null || place === null || place.tab === null || place.page !== page.id) return false;
      const leftMs = page.shownMs - (at - page.at);
      const renewedMs = Math.min(usualShownMs(place.tab), page.since + pageHeldLongestMs - at);
      page = { id: page.id, tab: place.tab, by: page.by, since: page.since, ...(leftMs >= renewedMs ? { at: page.at, shownMs: page.shownMs } : { at, shownMs: renewedMs }) };
      seq++;
      stir();
      return true;
    },
    pickHomeTab(tab, at) {
      pageOver(at);
      if (page !== null) return false;
      homeTab = { tab, at };
      seq++;
      stir();
      return true;
    },
    stir() {
      seq++;
      stir();
    },
    keepPage(id, at, untilAt) {
      pageOver(at);
      if (page === null || page.id !== pageOf(id)) return false;
      const shownMs = Math.min(pageHeldLongestMs, Math.round(untilAt - page.at));
      if (!(shownMs > page.shownMs)) return false;
      page = { ...page, shownMs };
      return true;
    },
    closePage(at) {
      pageOver(at);
      const was = page !== null;
      page = null;
      backs++;
      seq++;
      stir();
      return was;
    },
    waitForChange(after, ms, signal) {
      if (seq !== after || signal.aborted) return Promise.resolve();
      return new Promise((resolve) => {
        const done = () => {
          clearTimeout(timer);
          signal.removeEventListener("abort", done);
          waiters.delete(done);
          resolve();
        };
        const timer = setTimeout(done, ms);
        waiters.add(done);
        signal.addEventListener("abort", done, { once: true });
      });
    },
  };
}
