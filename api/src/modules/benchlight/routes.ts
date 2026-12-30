import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { benchCameraOff } from "../benchcam/routes.js";
import { fromOwnPage } from "../settings/flip.js";
import { createLightDesk } from "./desk.js";
import { readScreen, readShow, readShown } from "./read.js";

export const lightSweepMs = 1_000;

export const lightFromPage = { error: "Only your own login, from the hub's own page, runs the bench light: never Jarvis, the wall, Claude Code or the hub's token" };
export const lightLocked = { error: "The hub's locked down, so the bench light is off" };
export const lightGuest = { error: "The hub's in guest mode, so the bench light is off until that's over" };
export const screenShape = { error: "Send exactly id, width, height and seen: id as 8 to 40 small letters, numbers and dashes, the sizes in whole pixels, and seen from 0" };
export const showShape = { error: "Send { show }: ready, dark, a dot with x, y and r, or a ring with 3 to 64 points" };
export const shownShape = { error: "Send { seq }, the number the bench light was given" };

export type LightRouteOptions = {
  on: boolean;
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  whenLocked?: (listener: () => void) => void;
  now?: () => number;
};

export const lightRoutes: FastifyPluginAsync<LightRouteOptions> = async (app, options) => {
  const desk = createLightDesk(options.now);
  const closing = new AbortController();

  const shut = (): { code: 409 | 423; words: { error: string } } | null => {
    const no = options.locked() ? ({ code: 423, words: lightLocked } as const) : options.guest() ? ({ code: 409, words: lightGuest } as const) : null;
    if (no !== null) desk.clear();
    return no;
  };
  options.whenLocked?.(() => desk.clear());
  if (options.on) {
    const sweeping = setInterval(() => {
      if (shut() === null) desk.sweep();
    }, lightSweepMs);
    sweeping.unref();
    app.addHook("onClose", async () => clearInterval(sweeping));
  }
  app.addHook("preClose", async () => closing.abort());
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(lightFromPage);
    if (!options.on) return reply.code(404).send(benchCameraOff);
    const no = shut();
    if (no !== null) return reply.code(no.code).send(no.words);
  });

  async function waited<T>(reply: FastifyReply, ask: (signal: AbortSignal) => Promise<T | null>): Promise<unknown> {
    const left = new AbortController();
    reply.raw.once("close", () => left.abort());
    const answer = await ask(AbortSignal.any([left.signal, closing.signal]));
    if (answer === null) return reply.code(204).send();
    const no = shut();
    return no === null ? answer : reply.code(no.code).send(no.words);
  }

  app.post("/screen", { logLevel: "warn", bodyLimit: 1024 }, async (request, reply) => {
    const post = readScreen(request.body);
    if (post === null) return reply.code(400).send(screenShape);
    return waited(reply, (signal) => desk.screen(post, signal));
  });

  app.post("/show", { logLevel: "warn", bodyLimit: 8 * 1024 }, async (request, reply) => {
    const show = readShow(request.body);
    if (show === null) return reply.code(400).send(showShape);
    return desk.show(show);
  });

  app.post("/shown", { logLevel: "warn", bodyLimit: 1024 }, async (request, reply) => {
    const seq = readShown(request.body);
    if (seq === null) return reply.code(400).send(shownShape);
    return waited(reply, (signal) => desk.shown(seq, signal));
  });
};
