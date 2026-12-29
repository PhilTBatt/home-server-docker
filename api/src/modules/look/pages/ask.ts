import type { PhrasesView } from "../../phrases/phrases.js";
import type { JarvisSwitchesView } from "../../wall/switchboard.js";
import { linesFor, mostTiles, said, showTiles, topFor, type AskCan, type AskNames, type AskTab, type HisNeed, type HubNeed, type ShowThing } from "../asks.js";
import type { ListedPage } from "../listed.js";
import { bodyOf, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookState, LookTab, LookTone } from "../types.js";

export type AskMade = { waiting: number; kept: number };
export type AskParts = {
  phrases?: (now: Date) => PhrasesView;
  switches: (now: Date) => JarvisSwitchesView | null;
  running?: () => boolean | null;
  pages: (guest: boolean) => readonly ListedPage[];
  hub: () => Promise<ReadonlySet<HubNeed>>;
  off?: () => readonly string[];
  names: () => AskNames | Promise<AskNames>;
  most?: (now: Date) => Promise<string | null>;
  made?: (now: Date) => Promise<AskMade>;
};

export type AskTile = { head: string; say: string; thing: ShowThing | null; open: string | null };
export type AskDraw = { kind: "ask"; example: string; grey: boolean; tiles: AskTile[] };

export const quietWords = "He isn’t running, so nothing here will work until he’s started.";
export const soonWords = "He hasn’t told me what he can do yet. It can take five minutes.";
const tones: Readonly<Record<AskTab, LookTone>> = { ask: "jarvis", doit: "watch", findout: "civic", makeme: "media" };

export function hisNeeds(view: JarvisSwitchesView | null): Set<HisNeed> | null {
  if (view === null) return null;
  const switches = new Map(view.switches);
  const on = (key: string) => (switches.get(key) ?? "off") !== "off";
  const needs: [HisNeed, string][] = [["tools", "JARVIS_HUB_TOOLS"], ["actions", "JARVIS_HUB_ACTIONS"], ["web", "JARVIS_WEB"], ["canvas", "JARVIS_HUB_TOOLS"], ["pages", "JARVIS_PAGES"], ["ideas", "JARVIS_MAKE_IDEAS"]];
  return new Set(needs.filter(([, key]) => on(key)).map(([need]) => need));
}

export type AskFacts = { can: AskCan; pages: readonly ListedPage[]; guestPages: number; most: string | null; made: AskMade | null; restarts: boolean; running?: boolean | null };

export function tilesOf(facts: AskFacts): AskTile[] {
  return showTiles
    .filter((tile) => facts.pages.some((page) => page.id === tile.page) && (facts.can.told === null || facts.can.told.has("page")))
    .slice(0, mostTiles)
    .map((tile) => ({ head: tile.head, say: said(tile.says), thing: tile.thing, open: tile.tab ?? tile.page }));
}

function example(tiles: readonly AskTile[], top: string | null): string {
  return top ?? (tiles[0]?.say ?? "").replace(/[“”]/g, "");
}

export function askBodies(facts: AskFacts): Record<AskTab, LookBody | null> {
  const { can } = facts;
  const { guest } = can;
  const awake = can.told !== null && can.his !== null && facts.running !== false;
  const soon = facts.running === true || facts.running === null;
  const his = (need: HisNeed) => can.his?.has(need) === true;
  const told = (id: string) => can.told?.has(id) === true;
  const state: LookState = awake ? "ok" : soon ? "waiting" : "off";
  const body = (tab: AskTab, tiles: AskTile[], words: { kick: string; big: string; sub: string; rows: [string, string | null][] }): LookBody | null => {
    if (tiles.length === 0) return null;
    const draw: AskDraw = { kind: "ask", example: example(tiles, topFor(tab, can)), grey: !awake, tiles };
    return awake ? bodyOf({ ...words, tone: tones[tab], draw }) : bodyOf({ kick: words.kick, big: soon ? "Give him a minute" : "He’s not listening just now", sub: soon ? soonWords : quietWords, rows: [], tone: "stone", state, draw });
  };
  const saying = (tab: AskTab): AskTile[] => linesFor(tab, can).map((line) => ({ head: line.head, say: said(line.say), thing: null, open: null }));
  const waiting = facts.made?.waiting ?? 0;
  const pages = String(facts.pages.length);
  return {
    ask: body("ask", tilesOf(facts), {
      kick: "Show me",
      big: "Anything here",
      sub: guest ? "Any of these pages. Say it out loud." : his("canvas") ? "Any page, a map, a chart, or a picture he makes." : "Any page. Say its name.",
      rows: guest ? [["Pages", pages], ["Put it away", told("back") ? "“go back”" : null]] : [["Pages", pages], ["You open most", facts.most], ["Guests see", `${facts.guestPages} of them`]],
    }),
    doit: body("doit", saying("doit"), {
      kick: "Do it",
      big: "Just ask",
      sub: guest ? "These work for anyone here." : his("actions") ? "He checks with you before anything big." : "He can’t change much until JARVIS_HUB_ACTIONS is on.",
      rows: [["Always asks first", guest || !his("actions") ? null : facts.restarts ? "restarts" : can.hub.has("printer") ? "stopping a print" : null], ["Never does", guest ? null : "buying"], ["Stop him", told("never-mind") ? "“never mind”" : null]],
    }),
    findout: body("findout", saying("findout"), {
      kick: "Find out",
      big: "Go on, try him",
      sub: his("web") ? (his("canvas") && !guest ? "He’ll look it up, and draw it if that helps." : "He’ll look it up if he needs to.") : "Ask him anything. He can’t look at the web just now.",
      rows: [["Looks in", guest ? (his("web") ? "the web" : null) : his("web") ? "your notes, the web" : "your notes"], ["Shows", his("web") ? "where it’s from" : null], ["Quiz", !guest && told("quiz") ? "“quiz me on trains”" : null]],
    }),
    makeme: guest
      ? null
      : body("makeme", saying("makeme"), {
          kick: "Make me",
          big: his("pages") ? "A new page" : "Something new",
          sub: his("pages") ? "He drafts it on the wall. Keep it or bin it." : his("canvas") ? "He puts it on the wall for you." : "Ask, and he’ll make it.",
          rows: facts.made === null ? [["To keep it", told("keep-page") ? "“keep this page”" : null]] : [["Waiting for you", waiting === 0 ? "nothing" : String(waiting)], ["Kept", String(facts.made.kept)], ["To keep it", told("keep-page") ? "“keep this page”" : null]],
        }),
  };
}

const none: AskNames = { light: null, tv: null, app: null };

export function askLook(parts: AskParts): LookReader {
  return async (ask) => {
    const heard = parts.phrases?.(ask.now);
    const off = parts.off?.() ?? [];
    const told = heard === undefined || heard.stale || heard.phrases.length === 0 ? null : new Set(heard.phrases.filter((one) => !one.hub.some((name) => off.includes(name))).map((one) => one.id));
    const [hub, names, most, made] = await Promise.all([within(parts.hub()), within(Promise.resolve(parts.names())), ask.guest ? null : within(parts.most?.(ask.now)), ask.guest ? null : within(parts.made?.(ask.now))]);
    const real = names ?? none;
    const his = hisNeeds(parts.switches(ask.now));
    for (const need of ["canvas", "pages"] as const) if (hub?.has(need) !== true) his?.delete(need);
    const can: AskCan = { told, his, hub: hub ?? new Set(), names: ask.guest ? { light: real.light === null ? null : "lights", tv: null, app: null } : real, guest: ask.guest };
    const bodies = askBodies({ can, pages: parts.pages(ask.guest), guestPages: parts.pages(true).length, most, made, restarts: can.hub.has("restart"), ...(parts.running === undefined ? {} : { running: parts.running() }) });
    const tab = (id: AskTab, name: string): LookTab | null => (bodies[id] === null ? null : { id, name, body: bodies[id] });
    return pageOf({ id: "ask", title: "Ask Jarvis", under: ask.guest ? "Say “Hey Jarvis”, then one of these" : "Say it, or type it on your phone", now: ask.now, guest: ask.guest, tabs: [tab("ask", "Show me"), tab("doit", "Do it"), tab("findout", "Find out"), tab("makeme", "Make me")] });
  };
}
