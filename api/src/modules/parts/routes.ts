import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { saveIdOf, saveKeyBad } from "../../sent-again.js";
import { CodeTaken, mostChange, mostParts, PartsFileBad, PartsFull, readCode, readFields, shownPart, type Drawer, type Part } from "./drawer.js";
import { shownSizes, sizeRoutes } from "./size-routes.js";
import type { SizeBook } from "./sizes.js";

export const partsOff = { error: "The parts drawer is switched off" };
export const noSuchPart = { error: "There's no part with that id" };
export const notSaved = { error: "The parts drawer couldn't be saved" };
export const partsFileBad = { error: "The parts drawer's file can't be read, so nothing changes until api/data/parts.json is fixed or removed" };
export const partsFull = { error: `The parts drawer holds ${mostParts} parts at most: remove one first` };
export const codeShape = { error: "Send { code }: 1 to 48 letters, digits or . _ / : + - with no spaces" };
export const countShape = { error: `Send { by }: a whole number from -${mostChange} to ${mostChange}, not 0` };

const idPattern = /^[0-9a-f]{8}$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const partRoutes: FastifyPluginAsync<{ drawer?: Drawer; sizes?: SizeBook; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const seen = async (drawer: Drawer) => {
    const view = await drawer.view();
    const book = await options.sizes?.view();
    return book === undefined ? view : { ...view, sizes: shownSizes(book.sizes), ...(book.damaged === true ? { sizesDamaged: true } : {}) };
  };
  if (options.sizes !== undefined && options.drawer !== undefined) app.register(sizeRoutes, { prefix: "/sizes", book: options.sizes, drawer: options.drawer, now });
  const refused = (reply: FastifyReply, error: unknown, step: string) => {
    if (error instanceof PartsFileBad) return reply.code(409).send(partsFileBad);
    if (error instanceof PartsFull) return reply.code(409).send(partsFull);
    if (error instanceof CodeTaken) return reply.code(409).send({ error: "That code is already another part's", part: shownPart(error.part) });
    app.log.warn({ parts: { step } }, "the parts drawer couldn't be saved");
    return reply.code(500).send(notSaved);
  };
  const done = async (reply: FastifyReply, drawer: Drawer, part: Part, status: number, step: string) => {
    app.log.info({ parts: { step, id: part.id, count: part.count } }, "changed the parts drawer");
    return reply.code(status).header("cache-control", "no-store").send({ part: shownPart(part), view: await seen(drawer) });
  };

  app.get("/", async (_request, reply) => {
    if (options.drawer === undefined) return reply.code(404).send(partsOff);
    return reply.header("cache-control", "no-store").send(await seen(options.drawer));
  });

  app.post("/lookup", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.drawer === undefined) return reply.code(404).send(partsOff);
    const body = request.body;
    const code = isObject(body) && Object.keys(body).join(",") === "code" ? readCode(body.code) : null;
    if (code === null) return reply.code(400).send(codeShape);
    let part: Part | null;
    try {
      part = await options.drawer.lookup(code);
    } catch (error) {
      return refused(reply, error, "look up");
    }
    return reply.header("cache-control", "no-store").send({ part: part === null ? null : shownPart(part) });
  });

  app.post("/", { bodyLimit: 4096 }, async (request, reply) => {
    const drawer = options.drawer;
    if (drawer === undefined) return reply.code(404).send(partsOff);
    const read = readFields(request.body, true);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    const own = saveIdOf(request, 8);
    if (own === null) return reply.code(400).send(saveKeyBad);
    let part: Part;
    try {
      part = await drawer.add(read.fields, now(), own);
    } catch (error) {
      return refused(reply, error, "add");
    }
    return done(reply, drawer, part, 201, "add");
  });

  app.patch<{ Params: { id: string } }>("/:id", { bodyLimit: 4096 }, async (request, reply) => {
    const drawer = options.drawer;
    if (drawer === undefined) return reply.code(404).send(partsOff);
    if (!idPattern.test(request.params.id)) return reply.code(404).send(noSuchPart);
    const read = readFields(request.body, false);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    let part: Part | null;
    const was = read.fields.name === undefined || options.sizes === undefined ? undefined : (await drawer.view()).parts.find((one) => one.id === request.params.id)?.name;
    try {
      part = await drawer.change(request.params.id, read.fields, now());
    } catch (error) {
      return refused(reply, error, "change");
    }
    if (part === null) return reply.code(404).send(noSuchPart);
    if (was !== undefined && was !== part.name) await options.sizes?.rename(was, part.name, now()).catch(() => app.log.warn({ parts: { step: "rename size" } }, "a renamed part's size kept its old name"));
    return done(reply, drawer, part, 200, "change");
  });

  app.post<{ Params: { id: string } }>("/:id/count", { bodyLimit: 1024 }, async (request, reply) => {
    const drawer = options.drawer;
    if (drawer === undefined) return reply.code(404).send(partsOff);
    if (!idPattern.test(request.params.id)) return reply.code(404).send(noSuchPart);
    const body = request.body;
    const by = isObject(body) && Object.keys(body).join(",") === "by" ? body.by : null;
    if (typeof by !== "number" || !Number.isSafeInteger(by) || by === 0 || Math.abs(by) > mostChange) return reply.code(400).send(countShape);
    const tap = saveIdOf(request, 16);
    if (tap === null) return reply.code(400).send(saveKeyBad);
    let part: Part | null;
    try {
      part = await drawer.count(request.params.id, by, now(), tap);
    } catch (error) {
      return refused(reply, error, "count");
    }
    if (part === null) return reply.code(404).send(noSuchPart);
    return done(reply, drawer, part, 200, "count");
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    const drawer = options.drawer;
    if (drawer === undefined) return reply.code(404).send(partsOff);
    if (!idPattern.test(request.params.id)) return reply.code(404).send(noSuchPart);
    let gone: boolean;
    try {
      gone = await drawer.remove(request.params.id);
    } catch (error) {
      return refused(reply, error, "remove");
    }
    if (!gone) return reply.code(404).send(noSuchPart);
    app.log.info({ parts: { step: "remove", id: request.params.id } }, "changed the parts drawer");
    return reply.header("cache-control", "no-store").send({ view: await seen(drawer) });
  });
};
