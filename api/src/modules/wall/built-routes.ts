import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import { keptIds, readBuild, type BuiltCard, type BuiltPages } from "./built.js";
import type { JarvisDesk } from "./jarvis.js";
import { isPageBy, pageShownMs, shownMsOf } from "./pages.js";
import { pageBinned, switchedOff } from "./routes.js";

export const builtOff = { error: "Pages Jarvis builds are switched off: set WALL_BUILT_PAGES to on, with WALL on, in api/.env" };
export const builtPrivate = { error: "Pages Jarvis builds are private, so they aren't shown or changed while the hub is in guest mode" };
export const nothingToKeep = { error: "No page Jarvis made is on the wall just now, so there's nothing to keep" };
export const tooManyKept = { error: "Twelve pages are kept already: forget one first" };
export const keptNotSaved = { error: "The kept pages couldn't be saved in api/data/wall/built-pages.json: check the folder is there and the API may write to it" };
export const keptUnreadable = { error: "The kept pages in api/data/wall/built-pages.json couldn't be read, so none was kept or forgotten: put the file right or move it away" };
export const keptNoWords = { error: "That page's title has no words to open it by, so it can't be kept: show it again under a title in words" };
export const keptTaken = { error: "Another kept page opens with the same words: forget that one first, or show this one under another title" };
export const noSuchKept = { error: "No kept page has that name" };
export const keptIdWrong = { error: `id must be a kept page's short name: ${keptIds.join(", ")}` };

const bodyLimit = 4 * 1024;

export const builtRoutes: FastifyPluginAsync<{ features: Features; built?: BuiltPages; desk: JarvisDesk; shelf: () => BuiltCard[]; hidden: (id: string) => boolean; now?: () => number; binned?: (id: string) => boolean }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const fieldsOf = (body: unknown): Record<string, unknown> => (typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {});

  app.addHook("preHandler", async (_request, reply) => {
    if (!options.features.wall) return reply.code(404).send(switchedOff);
    if (options.built === undefined) return reply.code(404).send(builtOff);
  });

  app.post("/", { bodyLimit }, async (request, reply) => {
    const built = options.built as BuiltPages;
    const read = readBuild(request.body, options.shelf());
    if ("refused" in read) {
      app.log.info({ built: { refused: "bad layout" } }, "a page Jarvis made wasn't shown: its layout was refused");
      return reply.code(400).send({ error: read.refused });
    }
    if (options.binned?.("built") === true) {
      app.log.info({ built: { refused: "binned" } }, "a page Jarvis made wasn't shown: the page is binned in page review");
      return reply.code(409).send(pageBinned);
    }
    if (options.hidden("built")) {
      app.log.info({ built: { refused: "private in guest mode" } }, "a page Jarvis made wasn't shown, in guest mode");
      return reply.code(403).send(builtPrivate);
    }
    built.show(read.build);
    options.desk.openPage("built", read.by, now());
    app.log.info({ built: { cards: read.build.cards.length, by: read.by } }, "a page Jarvis made went up on the wall");
    return { open: "built", cards: read.build.cards, seconds: pageShownMs / 1000 };
  });

  app.post("/keep", { bodyLimit }, async (request, reply) => {
    const built = options.built as BuiltPages;
    const by = fieldsOf(request.body).by ?? "words";
    if (!isPageBy(by)) return reply.code(400).send({ error: "by must be words, jarvis or wand" });
    if (options.hidden("built")) return reply.code(403).send(builtPrivate);
    const open = options.desk.view(now()).page;
    if (open === null || open.id !== "built" || open.ageMs >= shownMsOf(open) || built.showing() === null) return reply.code(409).send(nothingToKeep);
    const kept = await built.keep(new Date(now()));
    if ("refused" in kept) {
      if (kept.refused === "full") return reply.code(409).send(tooManyKept);
      if (kept.refused === "not saved") return reply.code(500).send(keptNotSaved);
      if (kept.refused === "unreadable") return reply.code(503).send(keptUnreadable);
      if (kept.refused === "no words") return reply.code(409).send(keptNoWords);
      if (kept.refused === "taken") return reply.code(409).send(keptTaken);
      return reply.code(409).send(nothingToKeep);
    }
    return { kept: kept.kept.id, title: kept.kept.title, count: kept.count, replaced: kept.replaced };
  });

  app.post("/forget", { bodyLimit }, async (request, reply) => {
    const built = options.built as BuiltPages;
    const id = fieldsOf(request.body).id;
    if (typeof id !== "string" || !(keptIds as readonly string[]).includes(id)) return reply.code(400).send(keptIdWrong);
    if (options.hidden("built")) return reply.code(403).send(builtPrivate);
    const gone = await built.forget(id);
    if ("refused" in gone) return gone.refused === "unknown" ? reply.code(404).send(noSuchKept) : gone.refused === "unreadable" ? reply.code(503).send(keptUnreadable) : reply.code(500).send(keptNotSaved);
    return { forgot: gone.forgot.id, title: gone.forgot.title, count: gone.count };
  });
};
