import { hidesNothing, trimmed, type LookHides, type LookPages } from "../look/look.js";
import { alongside, placesOf, type PlaceId } from "../look/listed.js";
import { inboxRow, needsHim, type InboxRow } from "./inbox.js";
import { resolvePage } from "../wall/pages.js";
import type { LightView } from "../lights/room.js";
import { cut } from "../look/parts.js";
import type { LookBody, LookHome, LookTone } from "../look/types.js";

export const quickLeadMs = 30_000;
export const slowLeadMs = 5 * 60_000;
export const leadKeptMs = 15 * 60_000;
export const askedMs = 60_000;
export const readMostMs = 10_000;
export const sayMost = 28;
export const quickLeads: readonly string[] = ["music", "myroom"];
export const neverRead: readonly string[] = ["departures", "bench", "train", "weather", "server", "printer", "inbox", "drive"];
export const homeLeads: Readonly<Record<string, string>> = { train: "train", weather: "outside", server: "server", printer: "print" };
export const shortNames: Readonly<Record<string, string>> = { robots: "Robots", how: "How he works", overnight: "While you slept" };
export const placeTiles: Readonly<Record<PlaceId, readonly string[]>> = {
  home: ["music", "myroom", "bench", "inbox"],
  day: ["daymap", "calendar", "weather", "sky"],
  travel: ["train", "departures", "weather", "calendar"],
  house: ["myroom", "inbox", "dealwatch", "weather"],
  play: ["music", "library", "games", "maze"],
  workshop: ["printer", "bench", "robots", "drive"],
  server: ["server", "security", "inbox", "settings"],
  jarvis: ["ask", "how", "calendar", "settings"],
  settings: ["settings", "security", "how", "server"],
};

export const driveSays = "See what it sees";
export const mailMost = 3;
export type Lead = { says: string[]; bad: boolean };
export type PlaceTile = { id: string; name: string; place: PlaceId; says: string[]; bad: boolean };
export type PlaceNow = { id: PlaceId; name: string; tone: LookTone; bad: boolean; pages: { id: string; name: string }[]; tiles: PlaceTile[]; also: { id: string; name: string; on: string }[] };
export type PlacesMail = { count: number; bad: boolean; rows: InboxRow[]; more: number; says: { lights: string; music: string; timer: string } };
export type PlacesNow = { kind: "places"; guest: boolean; places: PlaceNow[]; mail: PlacesMail };
export type LeadParts = {
  pages: LookPages;
  title: (id: string) => string | null;
  there: (id: string) => boolean;
  home: (ask: { guest: boolean; now: Date }) => Promise<LookHome>;
  departures?: () => readonly string[] | Promise<readonly string[]>;
  bench?: (guest: boolean) => Promise<LookBody | null> | LookBody | null;
  lights?: () => Promise<LightView[]>;
  later?: (run: () => void) => void;
};
export type Leads = { read: (ask: { guest: boolean; now: Date }, hides: LookHides) => Promise<PlacesNow>; heard: (id: string, guest: boolean, body: LookBody, at: number) => void; forget: () => void };

export function lightsSaid(lights: readonly LightView[]): string {
  const on = lights.filter((one) => one.answering && one.on === true);
  if (!lights.some((one) => one.answering)) return "";
  if (on.length === 0) return "Off";
  const bright = on.flatMap((one) => (one.brightness === null ? [] : [one.brightness]));
  return bright.length === 0 ? "On" : `${Math.max(...bright)}%`;
}

export function leadOf(body: LookBody | null | undefined): Lead {
  if (body === null || body === undefined || body.state === "failed" || body.state === "waiting" || body.state === "off") return { says: [], bad: false };
  return { says: [body.big, body.kick].filter((words) => words !== "").map((words) => cut(words, sayMost)), bad: body.tone === "bad" };
}

export function createLeads(parts: LeadParts): Leads {
  const kept = new Map<string, { lead: Lead; at: number }>();
  const tried = new Map<string, number>();
  const later = parts.later ?? ((run) => void setImmediate(run));
  let busy = false;
  let round = 0;
  let asked = { at: -Infinity, guest: false };
  let wanted: string[] = [];
  let hiding: LookHides = hidesNothing;
  const keyOf = (id: string, guest: boolean) => `${guest ? "guest" : "his"}/${id}`;
  const everyMs = (id: string) => (quickLeads.includes(id) ? quickLeadMs : slowLeadMs);

  const heard: Leads["heard"] = (id, guest, body, at) => void kept.set(keyOf(id, guest), { lead: leadOf(body), at });

  const next = async (at: number) => {
    if (busy) return;
    const { guest } = asked;
    const id = wanted.find((one) => at - (tried.get(keyOf(one, guest)) ?? -Infinity) >= everyMs(one));
    const read = id === undefined ? undefined : parts.pages[id];
    if (id === undefined || read === undefined) return;
    busy = true;
    tried.set(keyOf(id, guest), at);
    const started = round;
    const hidden = hiding;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const page = await Promise.race([Promise.resolve().then(() => read({ tab: null, guest, now: new Date(at), picked: null })).catch(() => null), new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), readMostMs)))]);
    clearTimeout(timer);
    busy = false;
    if (started !== round) return;
    const shown = page === null ? null : trimmed(page, hidden);
    const body = shown?.tabs.find((tab) => tab.id === shown.opens)?.body;
    if (body !== undefined && body !== null) heard(id, guest, body, at);
    if (at - asked.at < askedMs) later(() => void next(at));
  };

  return {
    heard,
    async read({ guest, now }, hides) {
      const at = now.getTime();
      const shown = (id: string) => parts.there(id) && !hides.page(id);
      const home = await parts.home({ guest, now });
      const homeSays = (id: string) => {
        const tab = homeLeads[id] === undefined || hides.homeTab(homeLeads[id]) ? undefined : home.home.tabs.find((one) => one.id === homeLeads[id]);
        return leadOf(tab?.body);
      };
      const mine = guest ? [] : home.notes.filter((note) => needsHim(note) && !hides.note(note.tab ?? ""));
      const stations = shown("departures") ? await Promise.resolve(parts.departures?.() ?? []).catch(() => []) : [];
      const bench = shown("bench") ? await Promise.resolve(parts.bench?.(guest) ?? null).catch(() => null) : null;
      const leadNow = (id: string): Lead => {
        if (id === "inbox") return { says: [mine.length === 0 ? "All clear" : `${mine.length} thing${mine.length === 1 ? "" : "s"}`], bad: mine.some((note) => note.tone === "bad") };
        if (id === "departures") return { says: stations.slice(0, 1).map((name) => cut(name, sayMost)), bad: false };
        if (id === "bench") return leadOf(bench);
        if (id === "drive") return { says: [driveSays], bad: false };
        if (homeLeads[id] !== undefined) return homeSays(id);
        const had = kept.get(keyOf(id, guest));
        if (id === "music" && had !== undefined && had.lead.says[0]?.startsWith("Nothing") === true) return { says: ["Nothing on"], bad: false };
        return had === undefined || at - had.at > leadKeptMs ? { says: [], bad: false } : had.lead;
      };
      const named = (id: string) => shortNames[id] ?? parts.title(id) ?? id;
      const pages = placesOf.flatMap((place) => place.ids.filter(shown));
      wanted = pages.filter((id) => !neverRead.includes(id) && parts.pages[id] !== undefined);
      asked = { at, guest };
      hiding = hides;
      later(() => void next(at));
      const placed = (id: string) => placesOf.find((place) => place.ids.includes(id))?.id;
      const places = placesOf.flatMap(({ id, name, tone, ids }): PlaceNow[] => {
        const own = id === "home" ? [{ id: "home", name }] : ids.filter((one) => pages.includes(one)).map((one) => ({ id: one, name: named(one) }));
        if (own.length === 0) return [];
        const tiles = placeTiles[id].flatMap((one): PlaceTile[] => {
          const place = placed(one);
          return place === undefined || !pages.includes(one) ? [] : [{ id: one, name: named(one), place, ...leadNow(one) }];
        });
        const also = Object.entries(alongside).filter(([one, on]) => own.some((page) => page.id === on) && shown(one)).map(([one, on]) => ({ id: one, name: named(one), on }));
        return [{ id, name, tone, bad: id !== "home" && own.some((page) => page.id !== "inbox" && leadNow(page.id).bad), pages: own, tiles, also }];
      });
      const seen = guest ? [] : home.notes.filter((note) => !hides.note(note.tab ?? ""));
      const lights = guest || !shown("myroom") ? [] : await Promise.resolve(parts.lights?.() ?? []).catch(() => []);
      const says = { lights: lightsSaid(lights), music: shown("music") ? (leadNow("music").says[0] ?? "") : "", timer: seen.some((note) => note.tab === "timer") ? "Running" : "Not on" };
      return { kind: "places", guest, places, mail: { count: mine.length, bad: mine.some((note) => note.tone === "bad"), rows: mine.slice(0, mailMost).map((note) => inboxRow(note, (id) => shown(resolvePage(id)?.page ?? id))), more: seen.length - Math.min(mine.length, mailMost), says } };
    },
    forget() {
      round++;
      kept.clear();
      tried.clear();
      wanted = [];
      asked = { at: -Infinity, guest: false };
    },
  };
}
