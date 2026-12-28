import type { FastifyPluginAsync } from "fastify";
import { listAskedMost, listIdPattern, listItemsMost, listName, listNameMost, listsBroken, listsMost, listText, listTextMost, type Lists } from "./lists.js";

export const listsOff = { error: "Lists are switched off: set LISTS to on in api/.env" };
export const listsCallers = { error: "Lists are read and changed from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const listsGuest = { error: "The hub's in guest mode, so the lists aren't changed until that's off" };
export const listsShape = { error: `Send { text }: 1 to ${listAskedMost} characters as sent; the hub takes out hidden characters and keeps the first ${listTextMost}` };
export const listsNoList = { error: `A list's name is 1 to 3 words of lower-case letters and numbers, up to ${listNameMost} characters, like shopping or to do` };
export const listsNoSuch = { error: "Nothing on that list has that id" };
export const listsFull = { error: `That list is full: it holds ${listItemsMost} things, so tick some off first` };
export const listsTooMany = { error: `There are already ${listsMost} lists, so clear one before starting another` };
export const listsNotSaved = { error: "The lists couldn't be saved" };
export const listsNotRead = { error: "The lists couldn't be read just now, so nothing was changed" };
export const listsDamaged = { error: "The file your lists are in is damaged, so nothing on them is shown or changed. It's been left as it is: to start again, forget Your lists under What the hub knows about me" };
const broken = (error: unknown) => (error instanceof Error && error.message === listsBroken ? listsDamaged : null);

export const shoppingNames = ["grocery", "groceries", "food shopping", "food"];

export type ListsOptions = { lists?: Lists; guest: () => boolean; now?: () => Date };

export const listsRoutes: FastifyPluginAsync<ListsOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";
  const asked = (value: unknown) => {
    const name = listName(value);
    return name !== null && shoppingNames.includes(name) ? "shopping" : name;
  };
  const heldAs = async (lists: Lists, value: unknown) => {
    const name = listName(value);
    return name === null || asked(value) === name || (await lists.view()).lists.some((one) => one.name === name) ? name : asked(value);
  };
  const refuseGuest = (what: string) => {
    app.log.info({ lists: { refused: "guest", what } }, "the lists weren't changed");
    return listsGuest;
  };

  app.get("/", async (request, reply) => {
    if (options.lists === undefined) return reply.code(404).send(listsOff);
    if (!allowed(request.caller)) return reply.code(403).send(listsCallers);
    if (options.guest()) return reply.header("cache-control", "no-store").send({ most: { lists: listsMost, items: listItemsMost, text: listTextMost }, lists: [], guest: true });
    try {
      return reply.header("cache-control", "no-store").send(await options.lists.view());
    } catch (error) {
      return reply.code(500).send(broken(error) ?? listsNotRead);
    }
  });

  app.post<{ Params: { name: string } }>("/:name/items", { bodyLimit: 8 * 1024 }, async (request, reply) => {
    if (options.lists === undefined) return reply.code(404).send(listsOff);
    if (!allowed(request.caller)) return reply.code(403).send(listsCallers);
    if (options.guest()) return reply.code(403).send(refuseGuest("add"));
    const name = asked(request.params.name);
    if (name === null) return reply.code(404).send(listsNoList);
    const body = request.body;
    const text = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).join(",") === "text" ? listText((body as { text: unknown }).text) : null;
    if (text === null) return reply.code(400).send(listsShape);
    try {
      const added = await options.lists.add(name, text, now());
      if (added.result === "full") return reply.code(409).send(listsFull);
      if (added.result === "too many") return reply.code(409).send(listsTooMany);
      return reply.code(added.result === "added" ? 201 : 200).send({ list: name, item: added.item, items: added.items, again: added.result === "again" });
    } catch (error) {
      app.log.warn({ lists: { event: "not saved" } }, "the lists couldn't be saved");
      return reply.code(500).send(broken(error) ?? listsNotSaved);
    }
  });

  app.delete<{ Params: { name: string; id: string } }>("/:name/items/:id", async (request, reply) => {
    if (options.lists === undefined) return reply.code(404).send(listsOff);
    if (!allowed(request.caller)) return reply.code(403).send(listsCallers);
    if (options.guest()) return reply.code(403).send(refuseGuest("remove"));
    const name = await heldAs(options.lists, request.params.name).catch(() => listName(request.params.name));
    if (name === null) return reply.code(404).send(listsNoList);
    if (!listIdPattern.test(request.params.id)) return reply.code(404).send(listsNoSuch);
    try {
      return (await options.lists.remove(name, request.params.id)) ? { removed: true } : reply.code(404).send(listsNoSuch);
    } catch (error) {
      return reply.code(500).send(broken(error) ?? listsNotSaved);
    }
  });

  app.delete<{ Params: { name: string } }>("/:name", async (request, reply) => {
    if (options.lists === undefined) return reply.code(404).send(listsOff);
    if (!allowed(request.caller)) return reply.code(403).send(listsCallers);
    if (options.guest()) return reply.code(403).send(refuseGuest("clear"));
    const name = await heldAs(options.lists, request.params.name).catch(() => listName(request.params.name));
    if (name === null) return reply.code(404).send(listsNoList);
    try {
      return { cleared: await options.lists.clear(name) };
    } catch (error) {
      app.log.warn({ lists: { event: "not cleared" } }, "a list couldn't be cleared");
      return reply.code(500).send(broken(error) ?? listsNotSaved);
    }
  });
};
