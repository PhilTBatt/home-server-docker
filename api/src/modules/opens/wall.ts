import type { FastifyPluginAsync } from "fastify";
import type { JarvisDesk } from "../wall/jarvis.js";
import { cardOnlyPages, shownMsOf, wallPages, type PageBy } from "../wall/pages.js";
import { opensGuest, opensUnread } from "./routes.js";
import type { Opens, WallOpens } from "./opens.js";

export const notCountedPages: readonly string[] = ["mum", "showoff", "wifi", ...cardOnlyPages];
export const countedWallPages: readonly string[] = wallPages.map((page) => page.id).filter((id) => !notCountedPages.includes(id));
export const countedBys: readonly PageBy[] = ["words", "wand"];
export const wallOpenedRoute = "POST /wall/opened";
export const wallOpenedBodyLimit = 256;
export const sameAgainMs = 10_000;
export const mostAMinute = 20;

export const wallOpenedShape = { error: `Send {"page": "server"}: one of the wall's pages that's there now` };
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
    openPage(id, by, at, forMs) {
      const asked = countedBys.includes(by) && countedWallPages.includes(id) && !quiet() && !showing(desk, id, at);
      const seq = desk.openPage(id, by, at, forMs);
      if (asked && showing(desk, id, at)) count(id, at);
      return seq;
    },
  };
}

export const wallOpenedRoutes: FastifyPluginAsync<{ opens: Opens; there: (id: string) => boolean; guest: () => boolean; now?: () => number; failed?: () => void }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const counted: number[] = [];
  const last = new Map<string, number>();

  app.post("/", { bodyLimit: wallOpenedBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (request.caller !== "wall") return reply.code(403).send(wallOpenedWallOnly);
    const body = request.body;
    const page = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).page : undefined;
    if (typeof page !== "string" || !countedWallPages.includes(page) || !options.there(page)) return reply.code(400).send(wallOpenedShape);
    if (options.guest()) return reply.code(409).send(opensGuest);
    const at = now();
    while (counted.length > 0 && at - counted[0] >= 60_000) counted.shift();
    if (at - (last.get(page) ?? -Infinity) < sameAgainMs) return reply.code(204).send();
    if (counted.length >= mostAMinute) return reply.code(429).send(wallOpenedTooMany);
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
