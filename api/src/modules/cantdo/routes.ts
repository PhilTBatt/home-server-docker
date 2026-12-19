import type { FastifyPluginAsync } from "fastify";
import { fromJarvis } from "../../caller.js";
import type { Patches } from "../roadmap/patches.js";
import { askedFull, askedNotSaved } from "../roadmap/routes.js";
import { buildWordsOf, cantDoMost, cantDoTextMost, readSent, type CantDoCopy } from "./cantdo.js";

export const cantDoReaders = { error: "Jarvis's can't-do list is read and built from on the phone, with its login only" };
export const cantDoSenders = { error: "Only Jarvis sends his can't-do list" };
export const cantDoShape = { error: `Send { lines }: each { asked, kind, times, last, said }, with asked and said up to ${cantDoTextMost} characters; the hub keeps the first ${cantDoMost}` };
export const cantDoGuest = { error: "The hub's in guest mode, so the can't-do list isn't taken or changed until it's off" };
export const cantDoLocked = { error: "The hub is locked down, so the can't-do list is hidden until that's undone" };
export const cantDoForgetting = { error: "The can't-do list is being forgotten, so nothing's taken until Jarvis has forgotten his own" };
export const cantDoNotSaved = { error: "The can't-do list's copy couldn't be saved" };
export const buildShape = { error: "Send { asked } with a line's words, as the list gave them" };
export const buildGone = { error: "That isn't on the can't-do list any more" };

export type CantDoOptions = { copy: CantDoCopy; patches: Patches; guest: () => boolean; locked: () => boolean; forgetting: () => boolean; now?: () => Date };

export const cantDoRoutes: FastifyPluginAsync<CantDoOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(cantDoReaders);
    const view = await options.copy.view(now());
    const hidden = options.guest() ? { guest: true } : options.locked() ? { locked: true } : options.forgetting() ? { forgetting: true } : null;
    return reply.header("cache-control", "no-store").send(hidden === null ? view : { ...view, lines: [], ...hidden });
  });

  app.put("/", { bodyLimit: 64 * 1024 }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(cantDoSenders);
    if (options.guest()) return reply.code(403).send(cantDoGuest);
    if (options.forgetting()) return reply.code(409).send(cantDoForgetting);
    const lines = readSent(request.body);
    if (lines === null) return reply.code(400).send(cantDoShape);
    try {
      return { kept: await options.copy.replace(lines, now()) };
    } catch {
      app.log.warn({ cantDo: { event: "not saved" } }, "the can't-do list's copy couldn't be saved");
      return reply.code(500).send(cantDoNotSaved);
    }
  });

  app.post("/build", { bodyLimit: 4096 }, async (request, reply) => {
    if (request.caller !== "login") return reply.code(403).send(cantDoReaders);
    if (options.guest()) return reply.code(403).send(cantDoGuest);
    if (options.locked()) return reply.code(423).send(cantDoLocked);
    const body = request.body;
    const asked = typeof body === "object" && body !== null && Object.keys(body).join(",") === "asked" ? (body as { asked: unknown }).asked : null;
    if (typeof asked !== "string" || asked.length > cantDoTextMost * 4) return reply.code(400).send(buildShape);
    const at = now();
    if (options.forgetting()) return reply.code(404).send(buildGone);
    const line = (await options.copy.view(at)).lines.find((one) => one.asked.toLowerCase() === asked.toLowerCase());
    if (line === undefined) return reply.code(404).send(buildGone);
    const words = buildWordsOf(line.asked);
    if (words === null) return reply.code(400).send(buildShape);
    const done = await options.patches.ask(words, at).catch(() => null);
    if (done === null) return reply.code(500).send(askedNotSaved);
    if (!done.added && done.why === "full") return reply.code(409).send(askedFull);
    const marked = await options.copy.mark(line.asked, at).catch(() => null);
    app.log.info({ cantDo: { event: "built", added: done.added, marked: marked !== null } }, "a line of the can't-do list went on the build list from the phone");
    return reply.code(done.added ? 201 : 200).send({ added: done.added, words, built: marked?.built ?? null });
  });
};
