import type { FastifyPluginAsync } from "fastify";
import { isWord, readTweak, tweakBodyLimit } from "./cards.js";
import { RunsUnreadable, type Deckbuilder } from "./deckbuilder.js";
import { idPattern, readRun, runBodyLimit, thingPattern } from "./run.js";

export const deckbuilderOff = { error: "The deckbuilder is switched off: it needs DECKBUILDER_TOKEN in api/.env" };
export const elementWrong = { error: "element must be one word or a few, letters only, like Earth" };
export const noSuchRun = { error: "No run with that id" };
export const noSuchCard = { error: "No card with that id in the card table" };
export const runsUnreadable = { error: "The deckbuilder's runs file can't be read, so new runs are refused until /data/deckbuilder/runs.jsonl is fixed or moved" };
export const notSaved = { error: "The deckbuilder couldn't save that" };
export const plainHttpGame = { error: "Send runs to https://api.home: the game's token is refused over plain http" };
export const deckbuilderGameRoutes = new Set(["POST /deckbuilder/runs", "GET /deckbuilder/cards"]);

const quiet = { logLevel: "warn" as const };

export const deckbuilderRoutes: FastifyPluginAsync<{ store?: Deckbuilder; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  const store = options.store;

  app.get("/", quiet, async (request, reply) => {
    if (store === undefined) return reply.code(404).send(deckbuilderOff);
    const query = request.query as Record<string, unknown>;
    const keys = Object.keys(query);
    if (keys.some((key) => key !== "element")) return reply.code(400).send(elementWrong);
    const element = query.element;
    if (element !== undefined && !isWord(element)) return reply.code(400).send(elementWrong);
    return reply.header("cache-control", "no-store").send(await store.view(element ?? null));
  });

  app.get("/runs/:id", async (request, reply) => {
    if (store === undefined) return reply.code(404).send(deckbuilderOff);
    const { id } = request.params as { id: string };
    if (!idPattern.test(id)) return reply.code(404).send(noSuchRun);
    const run = await store.run(id);
    if (run === null) return reply.code(404).send(noSuchRun);
    return reply.header("cache-control", "no-store").send(run);
  });

  app.post("/runs", { bodyLimit: runBodyLimit }, async (request, reply) => {
    if (store === undefined) return reply.code(404).send(deckbuilderOff);
    const at = now();
    const run = readRun(request.body, at.getTime());
    if ("refused" in run) {
      app.log.info({ deckbuilder: { refused: true } }, "refused a deckbuilder run");
      return reply.code(400).send({ error: `That run isn't in the run format: ${run.refused}` });
    }
    let posted;
    try {
      posted = await store.post(run, at);
    } catch (error) {
      if (error instanceof RunsUnreadable) return reply.code(409).send(runsUnreadable);
      app.log.warn({ deckbuilder: { saved: false } }, "a deckbuilder run couldn't be saved");
      return reply.code(500).send(notSaved);
    }
    app.log.info({ deckbuilder: { stored: posted.stored, cards: run.cards.length, choices: run.choices.length, floor: run.floor, won: run.won, runs: posted.runs } }, "a deckbuilder run came in");
    return reply.code(posted.stored ? 201 : 200).header("cache-control", "no-store").send(posted);
  });

  app.get("/cards", async (_request, reply) => {
    if (store === undefined) return reply.code(404).send(deckbuilderOff);
    return reply.header("cache-control", "no-store").send(await store.table());
  });

  app.post("/cards/:id", { bodyLimit: tweakBodyLimit }, async (request, reply) => {
    if (store === undefined) return reply.code(404).send(deckbuilderOff);
    const { id } = request.params as { id: string };
    if (!thingPattern.test(id)) return reply.code(404).send(noSuchCard);
    const change = readTweak(request.body);
    if ("refused" in change) return reply.code(400).send({ error: change.refused });
    let done;
    try {
      done = await store.tweak(id, change, now());
    } catch {
      app.log.warn({ deckbuilder: { tweaked: false } }, "a deckbuilder card couldn't be saved");
      return reply.code(500).send(notSaved);
    }
    if ("missing" in done) return reply.code(404).send(noSuchCard);
    if ("bad" in done) return reply.code(409).send({ error: `The card table can't be changed: ${done.bad}` });
    if ("refused" in done) return reply.code(400).send({ error: done.refused });
    app.log.info({ deckbuilder: { tweaked: true, numbers: Object.keys(change.numbers ?? {}).length, cost: change.cost === undefined ? 0 : 1, name: change.name === undefined ? 0 : 1, by: change.by } }, "a deckbuilder card was changed");
    return reply.header("cache-control", "no-store").send(done);
  });
};
