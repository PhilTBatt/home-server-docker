import type { FastifyPluginAsync } from "fastify";
import { deckBodyLimit, deckShape, readPress, type Deck } from "./deck.js";

export const deckOff = { error: "The deck is switched off: set DECK to on in api/.env" };

export const deckRoutes: FastifyPluginAsync<{ deck?: Deck; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (options.deck === undefined) return reply.code(404).send(deckOff);
    return reply.header("cache-control", "no-store").send(await options.deck.view());
  });

  app.post("/press", { bodyLimit: deckBodyLimit, logLevel: "warn" }, async (request, reply) => {
    if (options.deck === undefined) return reply.code(404).send(deckOff);
    const button = readPress(request.body);
    if (button === null) return reply.code(400).send({ error: deckShape });
    const pressed = await options.deck.press(button, now());
    app.log.info({ deck: { button: pressed.button, presses: pressed.presses } }, "a deck button was pressed");
    return { button: pressed.button, presses: pressed.presses, saved: pressed.saved };
  });
};
