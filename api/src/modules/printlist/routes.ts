import type { FastifyPluginAsync } from "fastify";
import { printAskedMost, printIdPattern, printItemsMost, printListBroken, printModelPattern, printNote, printNoteMost, printText, printTextMost, printTitle, printTitleMost, type PrintList } from "./printlist.js";

export const printListCallers = { error: "The print list is read and changed from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const printListGuest = { error: "The hub's in guest mode, so the print list isn't changed until that's off" };
export const printListLocked = { error: "The hub's locked down, so the print list isn't read or changed until that's undone" };
export const printListShape = { error: `Send { text } or { text, note }: text is 1 to ${printAskedMost} characters as sent, and the hub takes out hidden characters and keeps the first ${printTextMost}; a note is kept to ${printNoteMost}` };
export const printListDoneShape = { error: "Send { done: true } to tick it as made, or { done: false } to put it back" };
export const printListModelShape = { error: `Send { id, title }: a model's id is 1 to 40 lower-case letters, numbers and dashes, and its title is kept to ${printTitleMost} characters` };
export const printListNoSuch = { error: "Nothing on the print list has that id" };
export const printListFull = { error: `The print list is full: it holds ${printItemsMost} things, so remove some first` };
export const printListNotSaved = { error: "The print list couldn't be saved" };
export const printListNotRead = { error: "The print list couldn't be read just now, so nothing was changed" };
export const printListDamaged = { error: "The print list's file is damaged, so nothing on it is shown or changed. It's been left as it is: to start again, forget Your print list under What the hub knows about me" };
const broken = (error: unknown) => (error instanceof Error && error.message === printListBroken ? printListDamaged : null);

export type PrintListOptions = { list: PrintList; guest: () => boolean; locked: () => boolean; now?: () => Date };

function fields(body: unknown, allowed: readonly string[]): Record<string, unknown> | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  return Object.keys(body).every((key) => allowed.includes(key)) ? (body as Record<string, unknown>) : null;
}

export const printListRoutes: FastifyPluginAsync<PrintListOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";
  const refuseGuest = (what: string) => {
    app.log.info({ printList: { refused: "guest", what } }, "the print list wasn't changed");
    return printListGuest;
  };
  const notSaved = (what: string) => {
    app.log.warn({ printList: { event: "not saved", what } }, "the print list couldn't be saved");
    return printListNotSaved;
  };

  app.addHook("preHandler", async (request, reply) => {
    if (!allowed(request.caller)) return reply.code(403).send(printListCallers);
    if (options.locked()) return reply.code(423).send(printListLocked);
  });

  app.get("/", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (options.guest()) return { most: { items: printItemsMost, text: printTextMost, note: printNoteMost, title: printTitleMost }, items: [], guest: true };
    try {
      return await options.list.view();
    } catch (error) {
      return reply.code(500).send(broken(error) ?? printListNotRead);
    }
  });

  app.post("/", { bodyLimit: 8 * 1024 }, async (request, reply) => {
    if (options.guest()) return reply.code(409).send(refuseGuest("add"));
    const body = fields(request.body, ["text", "note"]);
    const text = body === null ? null : printText(body.text);
    const note = body === null || body.note === undefined || body.note === null || body.note === "" ? null : printNote(body.note);
    if (body === null || text === null || (note === null && body.note !== undefined && body.note !== null && body.note !== "")) return reply.code(400).send(printListShape);
    try {
      const added = await options.list.add(text, note, now());
      if (added.result === "full") return reply.code(409).send(printListFull);
      return reply.code(added.result === "added" ? 201 : 200).send({ item: added.item, items: added.items, again: added.result === "again" });
    } catch (error) {
      return reply.code(500).send(broken(error) ?? notSaved("add"));
    }
  });

  app.post<{ Params: { id: string } }>("/:id/done", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.guest()) return reply.code(409).send(refuseGuest("tick"));
    const body = fields(request.body, ["done"]);
    if (body === null || typeof body.done !== "boolean") return reply.code(400).send(printListDoneShape);
    if (!printIdPattern.test(request.params.id)) return reply.code(404).send(printListNoSuch);
    try {
      const item = await options.list.tick(request.params.id, body.done, now());
      return item === null ? reply.code(404).send(printListNoSuch) : { item };
    } catch (error) {
      return reply.code(500).send(broken(error) ?? notSaved("tick"));
    }
  });

  app.put<{ Params: { id: string } }>("/:id/model", { bodyLimit: 2 * 1024 }, async (request, reply) => {
    if (options.guest()) return reply.code(409).send(refuseGuest("link"));
    const body = fields(request.body, ["id", "title"]);
    const title = body === null ? null : printTitle(body.title);
    if (body === null || typeof body.id !== "string" || !printModelPattern.test(body.id) || title === null) return reply.code(400).send(printListModelShape);
    if (!printIdPattern.test(request.params.id)) return reply.code(404).send(printListNoSuch);
    try {
      const item = await options.list.link(request.params.id, { id: body.id, title });
      return item === null ? reply.code(404).send(printListNoSuch) : { item };
    } catch (error) {
      return reply.code(500).send(broken(error) ?? notSaved("link"));
    }
  });

  app.delete<{ Params: { id: string } }>("/:id/model", async (request, reply) => {
    if (options.guest()) return reply.code(409).send(refuseGuest("unlink"));
    if (!printIdPattern.test(request.params.id)) return reply.code(404).send(printListNoSuch);
    try {
      const item = await options.list.link(request.params.id, null);
      return item === null ? reply.code(404).send(printListNoSuch) : { item };
    } catch (error) {
      return reply.code(500).send(broken(error) ?? notSaved("unlink"));
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (options.guest()) return reply.code(409).send(refuseGuest("remove"));
    if (!printIdPattern.test(request.params.id)) return reply.code(404).send(printListNoSuch);
    try {
      return (await options.list.remove(request.params.id)) ? { removed: true } : reply.code(404).send(printListNoSuch);
    } catch (error) {
      return reply.code(500).send(broken(error) ?? notSaved("remove"));
    }
  });
};
