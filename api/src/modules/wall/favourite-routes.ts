import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { canBeFavourite, createPageFavourites, favouritesFirst, mostPageFavourites, PageFavouritesBad, type PageFavourites, type PagesInOrder } from "./favourites.js";
import type { JarvisDesk } from "./jarvis.js";
import { shownMsOf, wallPages } from "./pages.js";
import { nameThere, placeHidden, titleOfPlace, type PageParts } from "./places.js";

export type MenuPage = { id: string; title: string };
export type FavouritesWiring = {
  prefix: string;
  on: boolean;
  favourites?: PageFavourites;
  file?: string;
  parts: PageParts;
  privatePages: readonly string[];
  mode: () => string | null;
  binned: (id: string) => boolean;
  desk: Pick<JarvisDesk, "view" | "hides">;
  guest: () => boolean;
  locked: () => boolean;
  now?: () => number;
};
export type FavouritesSetUp = { favourites: PageFavourites; shown(id: string): boolean; menu(): PagesInOrder<MenuPage>; open(): string | null };
type RouteOptions = Pick<FavouritesWiring, "on" | "guest" | "locked"> & FavouritesSetUp;

export const favouritesWallOff = { error: "The wall is switched off" };
export const favouritesCallers = { error: "Favourite pages are read and picked from the phone, with the hub's token or by Jarvis when you ask aloud, never by the wall or any other token" };
export const favouritesLocked = { error: "The hub's locked down, so favourite pages aren't read or changed until that's undone" };
export const favouritesGuest = { error: "The hub's in guest mode, so favourite pages aren't changed until that's off" };
export const favouritesShape = { error: "Send { on } for the page that's open on the wall, or { page, on } with one of the wall's pages by its short name: on is true to make it a favourite and false to take it off" };
export const favouritesNothingOpen = { error: "No page is open on the wall, so there's nothing to make a favourite" };
export const favouritesNotThat = { error: "That page only comes up by itself, so it can't be a favourite" };
export const favouritesFull = { error: `That's the most favourites there can be: ${mostPageFavourites}, so take one off first` };
export const favouritesNotRead = { error: "The favourite pages' file couldn't be read, so nothing was changed: fix or remove it and they can be picked again" };
export const favouritesNotSaved = { error: "The favourite pages couldn't be saved, so nothing was changed" };

const idPattern = /^[a-z]{1,20}$/;

function readAsk(body: unknown): { page: string | null; on: boolean } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "page" && key !== "on") || typeof fields.on !== "boolean") return null;
  if (fields.page !== undefined && (typeof fields.page !== "string" || !idPattern.test(fields.page))) return null;
  return { page: fields.page === undefined ? null : (fields.page as string), on: fields.on };
}

export const favouriteRoutes: FastifyPluginAsync<RouteOptions> = async (app, options) => {
  const { favourites } = options;
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";

  app.addHook("preHandler", async (request, reply) => {
    if (!options.on) return reply.code(404).send(favouritesWallOff);
    if (!allowed(request.caller)) return reply.code(403).send(favouritesCallers);
    if (options.locked()) return reply.code(423).send(favouritesLocked);
  });

  app.get("/", async (_request, reply) => {
    const read = await favourites.load().then(
      () => true,
      () => false,
    );
    const menu = options.menu();
    return reply.header("cache-control", "no-store").send({ most: mostPageFavourites, read, starred: favourites.list().filter((id) => canBeFavourite(id) && (!options.guest() || options.shown(id))), favourites: menu.favourites, folders: menu.folders });
  });

  app.post("/", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.guest()) {
      app.log.info({ favourites: { refused: "guest" } }, "the favourite pages weren't changed");
      return reply.code(409).send(favouritesGuest);
    }
    const ask = readAsk(request.body);
    if (ask === null) return reply.code(400).send(favouritesShape);
    const page = ask.page ?? options.open();
    if (page === null) return reply.code(409).send(favouritesNothingOpen);
    const kept = favourites.list().includes(page);
    if (ask.page !== null && !canBeFavourite(page) && !(kept && !ask.on)) return reply.code(400).send(favouritesShape);
    if (!canBeFavourite(page) && !kept) return reply.code(409).send(favouritesNotThat);
    try {
      const done = await favourites.set(page, ask.on);
      if (done === "full") return reply.code(409).send(favouritesFull);
      app.log.info({ favourites: { page, on: ask.on, done, by: request.caller, open: ask.page === null } }, "a favourite page was picked");
      return { page, title: titleOfPlace(page), on: ask.on, changed: done === "starred" || done === "taken off", favourites: favourites.list().length };
    } catch (error) {
      const bad = error instanceof PageFavouritesBad;
      app.log.warn({ favourites: { event: bad ? "not read" : "not saved" } }, "the favourite pages weren't changed");
      return reply.code(500).send(bad ? favouritesNotRead : favouritesNotSaved);
    }
  });
};

export function setUpPageFavourites(app: FastifyInstance, wiring: FavouritesWiring): FavouritesSetUp {
  const favourites = wiring.favourites ?? createPageFavourites({ file: wiring.file, still: canBeFavourite, note: (facts, line) => app.log.info({ favourites: facts }, line) });
  const now = wiring.now ?? (() => Date.now());
  const shut = () => placeHidden(wiring.privatePages, wiring.mode(), (id) => wiring.desk.hides?.(id, now()) === true);
  const shown = (id: string) => wiring.on && !wiring.locked() && canBeFavourite(id) && nameThere(id, wiring.parts) && !wiring.binned(id) && !shut().name(id);
  const set: FavouritesSetUp = {
    favourites,
    shown,
    menu: () => favouritesFirst(wallPages.filter((page) => shown(page.id)).map((page) => ({ id: page.id, title: page.title })), favourites.list()),
    open() {
      const page = wiring.desk.view(now()).page;
      return page === null || page.ageMs >= shownMsOf(page) || shut().open(page) ? null : page.id;
    },
  };
  app.addHook("onReady", async () => {
    await favourites.load().catch(() => undefined);
  });
  app.register(favouriteRoutes, { prefix: wiring.prefix, on: wiring.on, guest: wiring.guest, locked: wiring.locked, ...set });
  return set;
}
