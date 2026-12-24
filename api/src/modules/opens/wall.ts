import type { FastifyPluginAsync } from "fastify";
import type { JarvisDesk } from "../wall/jarvis.js";
import { cardOnlyPages, resolvePage, shownMsOf, wallPages, type PageBy } from "../wall/pages.js";
import { homePage, pageOf } from "../wall/places.js";
import { homeTabs } from "../wall/tabs.js";
import { opensGuest, opensUnread } from "./routes.js";
import type { Opens, WallOpens } from "./opens.js";

export const notCountedPages: readonly string[] = ["showoff", ...cardOnlyPages];
export const countedWallPages: readonly string[] = wallPages.map((page) => page.id).filter((id) => !notCountedPages.includes(id));
export const countedBys: readonly PageBy[] = ["words", "wand"];
export const wallOpenedRoute = "POST /wall/opened";
export const wallOpenedBodyLimit = 256;
export const sameAgainMs = 10_000;
export const mostAMinute = 20;
export const mostTabsAMinute = 60;

export const wallOpenedShape = { error: `Send {"page": "server"}: one of the wall's pages that's there now` };
export const wallTabShape = { error: `Send {"page": "server", "tab": "memory"}: the page that's open and one of its own tabs, or "home" and one of Home's` };
export const wallTabNotOpen = { error: "That page isn't the one that's up, so its tab was left alone" };
export const wallTabPrivate = { error: "That tab is private, so it isn't shown while the hub is in guest mode" };
export const wallTabTooMany = { error: `At most ${mostTabsAMinute} tabs a minute are taken from the wall's screen` };
export const wallOpenedWallOnly = { error: "Only the wall's own screen says what it opened there" };
export const wallOpenedTooMany = { error: `At most ${mostAMinute} pages a minute are counted from the wall's screen` };

export function wallOpenId(page: string): string {
  return `wall:${page}`;
}

export const wallTitles: Readonly<Record<string, string>> = Object.fromEntries(wallPages.filter((page) => countedWallPages.includes(page.id)).map((page) => [wallOpenId(page.id), page.title]));

function showing(desk: JarvisDesk, id: string, at: number): boolean {
  const open = desk.view(at).page;
  return open !== null && open.id === id && open.ageMs < shownMsOf(open);
}

export function wallOpens(there: (id: string) => boolean): WallOpens {
  return { there: () => countedWallPages.filter(there).map(wallOpenId), titles: wallTitles };
}

export function countedDesk(desk: JarvisDesk, count: (id: string, at: number) => void, quiet: () => boolean): JarvisDesk {
  return {
    ...desk,
    openPage(id, by, at, forMs, tab) {
      const page = pageOf(id);
      const asked = countedBys.includes(by) && countedWallPages.includes(page) && !quiet() && !showing(desk, page, at);
      const seq = desk.openPage(id, by, at, forMs, tab);
      if (asked && showing(desk, page, at)) count(page, at);
      return seq;
    },
  };
}

export type TabPicks = { desk: JarvisDesk; hides: () => { tab(page: string, tab: string): boolean; homeTab(id: string): boolean }; picked?: (at: number) => void };
export type WallOpenedParts = { opens: Opens; there: (id: string) => boolean; guest: () => boolean; tabs?: TabPicks; now?: () => number; failed?: () => void };

function room(times: number[], at: number, most: number): boolean {
  while (times.length > 0 && at - times[0] >= 60_000) times.shift();
  return times.length < most;
}

export const wallOpenedRoutes: FastifyPluginAsync<WallOpenedParts> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const counted: number[] = [];
  const picked: number[] = [];
  const last = new Map<string, number>();

  const pickTab = (parts: TabPicks, page: string, tab: string, at: number): { code: number; body?: { error: string } } => {
    const home = page === homePage;
    const own = home ? homeTabs.some((one) => one.id === tab) : resolvePage(tab)?.page === page && resolvePage(tab)?.tab === tab;
    if (!own) return { code: 400, body: wallTabShape };
    if (!room(picked, at, mostTabsAMinute)) return { code: 429, body: wallTabTooMany };
    picked.push(at);
    const hides = parts.hides();
    if (home ? hides.homeTab(tab) : hides.tab(page, tab)) return { code: 403, body: wallTabPrivate };
    if (home ? !parts.desk.pickHomeTab(tab, at) : !showing(parts.desk, page, at) || !parts.desk.pickTab(tab, at)) return { code: 409, body: wallTabNotOpen };
    if (!home) parts.picked?.(at);
    return { code: 204 };
  };

  app.post("/", { bodyLimit: wallOpenedBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "wall") return reply.code(403).send(wallOpenedWallOnly);
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const at = now();
    if (options.tabs !== undefined && Object.keys(body).sort().join(",") === "page,tab") {
      if (typeof body.page !== "string" || typeof body.tab !== "string") return reply.code(400).send(wallTabShape);
      const done = pickTab(options.tabs, body.page, body.tab, at);
      return done.body === undefined ? reply.code(done.code).send() : reply.code(done.code).send(done.body);
    }
    const page = Object.keys(body).length === 1 && typeof body.page === "string" ? pageOf(body.page) : undefined;
    if (page === undefined || !countedWallPages.includes(page) || !options.there(page)) return reply.code(400).send(wallOpenedShape);
    if (options.guest()) return reply.code(409).send(opensGuest);
    if (at - (last.get(page) ?? -Infinity) < sameAgainMs) return reply.code(204).send();
    if (!room(counted, at, mostAMinute)) return reply.code(429).send(wallOpenedTooMany);
    counted.push(at);
    last.set(page, at);
    try {
      await options.opens.add({ [wallOpenId(page)]: 1 }, new Date(at));
    } catch {
      options.failed?.();
      return reply.code(500).send(opensUnread);
    }
    return reply.code(204).send();
  });
};
