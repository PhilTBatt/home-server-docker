import type { FastifyPluginAsync } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { readShare, sharedAskedMost, sharedBroken, sharedIdPattern, sharedTextMost, sharedTitleMost, type Shared } from "./shared.js";

export const sharedOff = { error: "Sharing to the hub is switched off: set SHARED to on in api/.env" };
export const sharedShape = { error: `Send { title, text, url, print }: at least one of title, text or url (each up to ${sharedAskedMost} characters as sent; the hub keeps ${sharedTitleMost} of a title and ${sharedTextMost} of the words), url an http or https address with no password in it, and print true or false` };
export const sharedFromPhone = { error: "Things are shared, marked and removed from the phone's own login, never with a token in a request's header: what's shared is outside text, so Jarvis and Claude Code's tools don't add to it" };
export const sharedReaders = { error: "The shared things are read from the phone or with the hub's token, never Jarvis's or the wall's" };
export const sharedGuest = { error: "The hub's in guest mode, so nothing is shared to it until that's off" };
export const sharedNotSaved = { error: "The shared things couldn't be saved" };
export const sharedNotRead = { error: "The shared things couldn't be read just now, so nothing was changed" };
export const sharedDamaged = { error: "The file your shared things are in is damaged, so none are shown or changed. It's been left as it is: to start again, forget Things you shared to the hub under What the hub knows about me" };
const broken = (error: unknown) => (error instanceof Error && error.message === sharedBroken ? sharedDamaged : null);
export const sharedNoSuch = { error: "No shared thing has that id" };
export const sharedMarkShape = { error: "Send { print: true } or { print: false }" };

export type SharedOptions = { shared?: Shared; guest: () => boolean; now?: () => Date };

export const sharedRoutes: FastifyPluginAsync<SharedOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (request, reply) => {
    if (options.shared === undefined) return reply.code(404).send(sharedOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(sharedReaders);
    try {
      const view = await options.shared.view();
      return reply.header("cache-control", "no-store").send(options.guest() ? { ...view, items: [], guest: true } : view);
    } catch (error) {
      return reply.code(500).send(broken(error) ?? sharedNotRead);
    }
  });

  app.post("/", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    if (options.shared === undefined) return reply.code(404).send(sharedOff);
    if (request.caller !== "login") return reply.code(403).send(sharedFromPhone);
    if (options.guest()) {
      app.log.info({ shared: { refused: "guest" } }, "nothing was shared to the hub");
      return reply.code(403).send(sharedGuest);
    }
    const asked = readShare(request.body);
    if (asked === null) return reply.code(400).send(sharedShape);
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    try {
      const added = await options.shared.add(asked, now(), own);
      return reply.code(201).send({ item: added.item, dropped: added.dropped, again: added.again });
    } catch (error) {
      app.log.warn({ shared: { event: "not saved" } }, "the shared things couldn't be saved");
      return reply.code(500).send(broken(error) ?? sharedNotSaved);
    }
  });

  app.post<{ Params: { id: string } }>("/:id/print", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.shared === undefined) return reply.code(404).send(sharedOff);
    if (request.caller !== "login") return reply.code(403).send(sharedFromPhone);
    const body = request.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).join(",") !== "print" || typeof (body as { print: unknown }).print !== "boolean") return reply.code(400).send(sharedMarkShape);
    if (!sharedIdPattern.test(request.params.id)) return reply.code(404).send(sharedNoSuch);
    try {
      const item = await options.shared.mark(request.params.id, (body as { print: boolean }).print);
      return item === null ? reply.code(404).send(sharedNoSuch) : { item };
    } catch (error) {
      return reply.code(500).send(broken(error) ?? sharedNotSaved);
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (options.shared === undefined) return reply.code(404).send(sharedOff);
    if (request.caller !== "login") return reply.code(403).send(sharedFromPhone);
    if (!sharedIdPattern.test(request.params.id)) return reply.code(404).send(sharedNoSuch);
    try {
      return (await options.shared.remove(request.params.id)) ? { removed: true } : reply.code(404).send(sharedNoSuch);
    } catch (error) {
      return reply.code(500).send(broken(error) ?? sharedNotSaved);
    }
  });

  app.delete("/", async (request, reply) => {
    if (options.shared === undefined) return reply.code(404).send(sharedOff);
    if (request.caller !== "login") return reply.code(403).send(sharedFromPhone);
    try {
      return { cleared: await options.shared.clear() };
    } catch {
      app.log.warn({ shared: { event: "not cleared" } }, "the shared things couldn't be cleared");
      return reply.code(500).send(sharedNotSaved);
    }
  });
};
