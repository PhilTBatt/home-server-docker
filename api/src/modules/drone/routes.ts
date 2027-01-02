import type { FastifyPluginAsync } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { createDroneDesk } from "./desk.js";
import { readDid, readNext, readSay } from "./read.js";

export const droneFromPage = { error: "Only your own login, from the hub's own page, holds the pretend drone" };
export const droneFromJarvis = { error: "Only Jarvis says words to the pretend drone here; everything else flies it on its own page" };
export const droneLocked = { error: "The hub's locked down, so Jarvis can't fly the pretend drone" };
export const droneGuest = { error: "The hub's in guest mode, so Jarvis can't fly the pretend drone until that's over" };
export const nextShape = { error: "Send exactly id, as 8 to 40 small letters, numbers and dashes, and after, from 0" };
export const didShape = { error: "Send exactly id, n and reply: ok, or error and a few plain words" };
export const sayShape = { error: "Send { word }: takeoff, land, stop, up, down, left, right, forward or back with 20 to 500, or cw or ccw with 1 to 360" };
export const noPage = { error: "The pretend drone's page isn't open", why: "closed" };
export const noAnswer = { error: "The pretend drone didn't answer in time", why: "late" };

export type DroneRouteOptions = {
  origins: readonly string[];
  guest: () => boolean;
  locked: () => boolean;
  whenLocked?: (listener: () => void) => void;
  now?: () => number;
};

export const droneRoutes: FastifyPluginAsync<DroneRouteOptions> = async (app, options) => {
  const desk = createDroneDesk(options.now);
  const closing = new AbortController();

  const shut = (): { code: 409 | 423; words: { error: string } } | null => {
    const no = options.locked() ? ({ code: 423, words: droneLocked } as const) : options.guest() ? ({ code: 409, words: droneGuest } as const) : null;
    if (no !== null) desk.clear();
    return no;
  };
  options.whenLocked?.(() => desk.clear());
  app.addHook("preClose", async () => closing.abort());
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("onRequest", async (request, reply) => {
    if (request.routeOptions.url?.endsWith("/say") === true) {
      if (request.caller !== "jarvis") return reply.code(403).send(droneFromJarvis);
    } else if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(droneFromPage);
    const no = shut();
    if (no !== null) return reply.code(no.code).send(no.words);
  });
  const until = (raw: { once(event: "close", run: () => void): unknown }): AbortSignal => {
    const left = new AbortController();
    raw.once("close", () => left.abort());
    return AbortSignal.any([left.signal, closing.signal]);
  };

  app.post("/next", { logLevel: "warn", bodyLimit: 512 }, async (request, reply) => {
    const page = readNext(request.body);
    if (page === null) return reply.code(400).send(nextShape);
    const next = await desk.next(page, until(reply.raw));
    const no = shut();
    if (no !== null) return reply.code(no.code).send(no.words);
    return next ?? reply.code(204).send();
  });

  app.post("/did", { logLevel: "warn", bodyLimit: 512 }, async (request, reply) => {
    const answer = readDid(request.body);
    if (answer === null) return reply.code(400).send(didShape);
    return { heard: desk.did(answer) };
  });

  app.post("/say", { bodyLimit: 512 }, async (request, reply) => {
    const word = readSay(request.body);
    if (word === null) return reply.code(400).send(sayShape);
    const said = await desk.say(word, until(reply.raw));
    const no = shut();
    if (no !== null) return reply.code(no.code).send(no.words);
    if (said.state === "none") return reply.code(404).send(noPage);
    if (said.state === "late") return reply.code(504).send(noAnswer);
    return { reply: said.reply };
  });
};
