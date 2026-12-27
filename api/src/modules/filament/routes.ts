import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { phoneTap, printerFromPhone, printerOff } from "../printer/routes.js";
import { mostSpools, idPattern, positionPattern, readEdit, readFields, type Stock, type StockResult } from "./stock.js";
import { guestView, type FilamentView } from "./view.js";

export const filamentCallers = { error: "The filament stock is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const filamentGuest = { error: "The hub's in guest mode, so the filament stock is left alone until that's off" };
export const filamentLocked = { error: "The hub's locked down, so the filament stock isn't read or changed until that's undone" };
export const filamentShape = { error: "Send { type, colour: { name, hex }, brand, pricePence, bought, shop, gramsNew, gramsLeft }: type like PLA or PETG, a colour name with a hex like #FFFFFF, a price in whole pence or null, bought as YYYY-MM-DD or null, and grams left no more than grams new. Leave gramsLeft out of a change to keep the count as it is" };
export const filamentOnShape = { error: 'Send { on: "external" } for the spool holder, { on: "ams-0-0" } for an AMS slot, or { on: null } to take it off' };
export const filamentBoxShape = { error: "Send { boxed: true } when the spool goes in the box, or { boxed: false } when it comes out" };
export const filamentCountShape = { error: "Send { spool }: the id of the spool that print came off, or { spool: null } to leave it uncounted" };
export const filamentNoPrint = { error: "That print isn't waiting for its spool" };
export const filamentNoSuch = { error: "The hub has no spool with that id" };
export const filamentFull = { error: `The stock list is full: it holds ${mostSpools} spools, so remove one first` };
export const filamentDamaged = { error: "The filament stock's file couldn't be read, so nothing is changed. Forget it on the privacy page to start again" };
export const filamentNotKept = { error: "The filament stock couldn't be saved" };
export const filamentBodyLimit = 4 * 1024;

export type FilamentRouteOptions = { on: boolean; stock?: Stock; view?: () => FilamentView; lowGrams: number; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number };

export const filamentRoutes: FastifyPluginAsync<FilamentRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const stock = options.stock;

  function refused(request: FastifyRequest, reply: FastifyReply, phone: boolean): boolean {
    if (!options.on || stock === undefined || options.view === undefined) {
      void reply.code(404).send(printerOff);
      return true;
    }
    const caller = request.caller;
    if (!phone && caller !== "login" && caller !== "hub" && caller !== "jarvis") {
      void reply.code(403).send(filamentCallers);
      return true;
    }
    if (phone && !phoneTap(request, options.origins)) {
      void reply.code(403).send(printerFromPhone);
      return true;
    }
    if (options.locked()) {
      void reply.code(423).send(filamentLocked);
      return true;
    }
    if (phone && options.guest()) {
      void reply.code(409).send(filamentGuest);
      return true;
    }
    return false;
  }

  function answer<T>(reply: FastifyReply, done: StockResult<T>, made = 200): FastifyReply | { spool: T; filament: FilamentView } {
    if (!done.ok) return done.why === "none" ? reply.code(404).send(filamentNoSuch) : done.why === "full" ? reply.code(409).send(filamentFull) : done.why === "damaged" ? reply.code(409).send(filamentDamaged) : reply.code(500).send(filamentNotKept);
    void reply.code(made);
    return { spool: done.value, filament: (options.view as () => FilamentView)() };
  }

  function body(request: FastifyRequest, keys: readonly string[]): Record<string, unknown> | null {
    const sent = request.body;
    if (typeof sent !== "object" || sent === null || Array.isArray(sent)) return null;
    return Object.keys(sent).length === keys.length && keys.every((key) => Object.hasOwn(sent, key)) ? (sent as Record<string, unknown>) : null;
  }

  app.get("/", async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (refused(request, reply, false) || options.view === undefined) return reply;
    return options.guest() ? guestView(now(), options.lowGrams) : options.view();
  });

  app.post("/spools", { bodyLimit: filamentBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    const fields = readFields(request.body);
    if (fields === null) return reply.code(400).send(filamentShape);
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    return answer(reply, await stock.add(fields, own), 201);
  });

  app.put<{ Params: { id: string } }>("/spools/:id", { bodyLimit: filamentBodyLimit }, async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    if (!idPattern.test(request.params.id)) return reply.code(404).send(filamentNoSuch);
    const fields = readEdit(request.body);
    if (fields === null) return reply.code(400).send(filamentShape);
    return answer(reply, await stock.edit(request.params.id, fields));
  });

  app.delete<{ Params: { id: string } }>("/spools/:id", async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    if (!idPattern.test(request.params.id)) return reply.code(404).send(filamentNoSuch);
    return answer(reply, await stock.remove(request.params.id));
  });

  app.post<{ Params: { id: string } }>("/spools/:id/on", { bodyLimit: 1024 }, async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    const sent = body(request, ["on"]);
    if (sent === null || !(sent.on === null || (typeof sent.on === "string" && positionPattern.test(sent.on)))) return reply.code(400).send(filamentOnShape);
    if (!idPattern.test(request.params.id)) return reply.code(404).send(filamentNoSuch);
    return answer(reply, await stock.putOn(request.params.id, sent.on));
  });

  app.post<{ Params: { id: string } }>("/spools/:id/box", { bodyLimit: 1024 }, async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    const sent = body(request, ["boxed"]);
    if (sent === null || typeof sent.boxed !== "boolean") return reply.code(400).send(filamentBoxShape);
    if (!idPattern.test(request.params.id)) return reply.code(404).send(filamentNoSuch);
    return answer(reply, await stock.boxed(request.params.id, sent.boxed));
  });

  app.post<{ Params: { print: string } }>("/prints/:print/spool", { bodyLimit: 1024 }, async (request, reply) => {
    if (refused(request, reply, true) || stock === undefined) return reply;
    const sent = body(request, ["spool"]);
    if (sent === null || !(sent.spool === null || (typeof sent.spool === "string" && idPattern.test(sent.spool)))) return reply.code(400).send(filamentCountShape);
    if (!stock.uncounted().some((one) => one.print === request.params.print)) return reply.code(404).send(filamentNoPrint);
    return answer(reply, await stock.count(request.params.print, sent.spool));
  });
};
