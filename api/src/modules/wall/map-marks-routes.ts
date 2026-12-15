import type { FastifyPluginAsync } from "fastify";
import type { Features } from "../../config.js";
import type { JarvisDesk } from "./jarvis.js";
import { markBys, readMarksAsk, resolveMarks, type MapMarks, type PlaceBook, type OwnPlace } from "./map-marks.js";
import { pageBinned, switchedOff } from "./routes.js";

export const marksOff = { error: "Marks on the map are switched off: set WALL_MAP_MARKS to on, with WALL_MAP on, in api/.env" };
export const marksPrivate = { error: "The map is private, so nothing is put on it while the hub is in guest mode" };
export const clearWhy = { error: `Send only by: ${markBys.join(" or ")}` };

const bodyLimit = 32 * 1024;

export const mapMarksRoutes: FastifyPluginAsync<{ features: Features; marks?: MapMarks; desk: JarvisDesk; own?: () => Promise<OwnPlace[]>; books?: readonly PlaceBook[]; hidden: (id: string) => boolean; guest: () => boolean; now?: () => number; binned?: (id: string) => boolean }> = async (app, options) => {
  const now = options.now ?? (() => Date.now());

  app.addHook("preHandler", async (_request, reply) => {
    if (!options.features.wall) return reply.code(404).send(switchedOff);
    if (options.marks === undefined) return reply.code(404).send(marksOff);
  });

  app.get("/", async (_request, reply) => reply.header("cache-control", "no-store").send((options.marks as MapMarks).state(now())));

  app.post("/", { bodyLimit }, async (request, reply) => {
    const marks = options.marks as MapMarks;
    const started = performance.now();
    const ask = readMarksAsk(request.body);
    if ("refused" in ask) {
      app.log.info({ mapMarks: { refused: "bad marks" } }, "marks for the map were refused: they weren't the right shape");
      return reply.code(400).send({ error: ask.refused });
    }
    if (options.binned?.("map") === true) {
      app.log.info({ mapMarks: { refused: "binned", by: ask.by } }, "marks for the map weren't shown: the map is binned in page review");
      return reply.code(409).send(pageBinned);
    }
    if (options.hidden("map")) {
      app.log.info({ mapMarks: { refused: "private in guest mode", by: ask.by } }, "marks for the map weren't shown, in guest mode");
      return reply.code(403).send(marksPrivate);
    }
    const resolved = await resolveMarks(ask, { own: options.own, books: options.books ?? [] }, options.guest());
    if ("refused" in resolved) {
      app.log.info({ mapMarks: { refused: `places ${resolved.code}`, by: ask.by } }, "marks for the map were refused: a place couldn't be used");
      return reply.code(resolved.code).send({ error: resolved.refused });
    }
    const at = now();
    const seq = marks.put(ask.by, ask.title, resolved.shapes, at, ask.seconds);
    options.desk.openPage("map", "jarvis", at, ask.seconds * 1000);
    const kinds = { pins: 0, labels: 0, routes: 0, areas: 0 };
    for (const mark of ask.marks) kinds[`${mark.kind}s` as keyof typeof kinds] += 1;
    app.log.info({ mapMarks: { by: ask.by, marks: ask.marks.length, ...kinds, own: resolved.own, given: resolved.given, looked: resolved.looked, seconds: ask.seconds, seq, ms: Math.round(performance.now() - started) } }, "marks went up on the wall's map");
    return { open: "map", marks: ask.marks.length, seconds: ask.seconds, by: ask.by };
  });

  app.post("/clear", { bodyLimit: 1024 }, async (request, reply) => {
    const body = request.body;
    const by = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).by : undefined;
    if (!(markBys as readonly unknown[]).includes(by)) return reply.code(400).send(clearWhy);
    const cleared = (options.marks as MapMarks).clear();
    app.log.info({ mapMarks: { cleared, by } }, "the wall's map marks were cleared");
    return { cleared };
  });
};
