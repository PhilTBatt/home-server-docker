import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Himself, Picked } from "./himself.js";
import { endWords, noWords, readEnd, readGo, readGoId, readMove, readPlan, selfTimes, type HimselfTold, type Moved, type NoWhy } from "./himself-shared.js";
import { readAfter } from "./messages.js";
import { times } from "./shared.js";
import type { Waits } from "./waits.js";
import type { Asker, DriveRoute } from "./who.js";

export const himselfOff = { error: "Jarvis driving himself is switched off: set JARVIS_DRIVES to on in api/.env" };
export const himselfShape = { error: "That isn't the right shape: docs/drive-himself.md says what each message holds" };
export const himselfGuestsRefused: readonly DriveRoute[] = ["POST /drive/himself/go", "POST /drive/himself/look", "POST /drive/himself/plan", "POST /drive/himself/move", "GET /drive/himself/frame"];
const smallBody = 1024;

export type HimselfRouteOptions = {
  himself: Himself | undefined;
  waits: Waits;
  gate: (route: DriveRoute) => { logLevel: "warn"; onRequest: (request: FastifyRequest, reply: FastifyReply) => Promise<unknown> };
  guest: () => boolean;
  asker: (request: FastifyRequest) => Asker;
  wandering: () => boolean;
};

export function noFor(why: NoWhy): { error: string; why: NoWhy } {
  return { error: why === "off" || why === "recording" || why === "over" || why === "no-sign" ? noWords[why] : endWords[why], why };
}

export function notYet(why: NoWhy): { error: string; why: NoWhy } {
  return { error: why === "taken" ? noWords.taken : noFor(why).error.replace(/, so I've stopped(?: and I'm not looking)?\.$/, ", so I'm staying put."), why };
}

export function toldForGuests(told: HimselfTold): HimselfTold {
  return { ...told, on: false, go: null, goal: null, asked: null, phase: null, plan: null, picture: null, ended: null };
}

export function himselfRoutes(app: FastifyInstance, options: HimselfRouteOptions): void {
  const { waits } = options;
  const route = (name: DriveRoute) => {
    const gate = options.gate(name);
    return {
      ...gate,
      onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
        await gate.onRequest(request, reply);
        if (!reply.sent && options.himself === undefined) return reply.code(404).send(himselfOff);
      },
    };
  };
  const his = (): Himself => options.himself as Himself;
  const told = (): HimselfTold => (options.guest() ? toldForGuests(his().told()) : his().told());
  const refuse = (reply: FastifyReply, why: NoWhy): FastifyReply => reply.code(409).send(noFor(why));

  app.get("/himself", route("GET /drive/himself"), async () => told());

  app.get<{ Querystring: { after?: string } }>("/himself/live", route("GET /drive/himself/live"), async (request, reply) => {
    const after = readAfter(request.query.after);
    if (after === null) return reply.code(400).send(himselfShape);
    await waits.until(() => his().count() !== after, times.lookWaitMs, reply);
    return told();
  });

  app.get("/himself/frame", route("GET /drive/himself/frame"), async (_request, reply) => {
    const frame = his().frame();
    if (frame === null) return reply.code(204).send();
    return reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").header("x-frame", String(frame.n)).send(frame.bytes);
  });

  app.post("/himself/go", { ...route("POST /drive/himself/go"), bodyLimit: smallBody }, async (request, reply) => {
    const ask = readGo(request.body);
    if (ask === null) return reply.code(400).send(himselfShape);
    if (options.wandering()) return reply.code(409).send(notYet("taken"));
    let did = his().start(ask);
    const settled = (): boolean => {
      did = options.wandering() ? { why: "taken" } : his().start(ask);
      return !("why" in did) || did.why !== "no-robot";
    };
    if ("why" in did && did.why === "no-robot") await waits.until(settled, selfTimes.robotWaitMs, reply);
    if ("why" in did) return reply.code(409).send(notYet(did.why));
    return { go: did.go, told: his().told() };
  });

  app.post("/himself/look", { ...route("POST /drive/himself/look"), bodyLimit: smallBody }, async (request, reply) => {
    const go = readGoId(request.body);
    if (go === null) return reply.code(400).send(himselfShape);
    let found: Picked | "wait" | { why: NoWhy } = "wait";
    const looked = (): boolean => (found = his().look(go)) !== "wait";
    const here = await waits.until(looked, selfTimes.lookWaitMs + 1000, reply);
    if (here && (found as unknown) === "wait") looked();
    const got = found as Picked | "wait" | { why: NoWhy };
    if (got === "wait") return refuse(reply, "over");
    if (!("bytes" in got)) return refuse(reply, got.why);
    const { bytes, ...rest } = got;
    return { ...rest, photo: bytes.toString("base64") };
  });

  app.post("/himself/plan", { ...route("POST /drive/himself/plan"), bodyLimit: smallBody }, async (request, reply) => {
    const ask = readPlan(request.body);
    if (ask === null) return reply.code(400).send(himselfShape);
    const did = his().plan(ask);
    return "why" in did ? refuse(reply, did.why) : { ok: true, does: did.does };
  });

  app.post("/himself/move", { ...route("POST /drive/himself/move"), bodyLimit: smallBody }, async (request, reply) => {
    const ask = readMove(request.body);
    if (ask === null) return reply.code(400).send(himselfShape);
    const begun = his().move(ask.go, ask.picture);
    if (begun !== "begun") return refuse(reply, begun.why);
    let moved: Moved | null = null;
    const here = await waits.until(() => (moved = his().moved(ask.go)) !== null || !his().isGoing(ask.go), selfTimes.beginMostMs + selfTimes.moveMostMs + 1000, reply);
    if (!here || (moved === null && his().isGoing(ask.go))) his().hold(ask.go);
    moved ??= his().moved(ask.go);
    return moved ?? refuse(reply, his().whyOver());
  });

  app.post("/himself/hold", { ...route("POST /drive/himself/hold"), bodyLimit: smallBody }, async (request, reply) => {
    const go = readGoId(request.body);
    if (go === null) return reply.code(400).send(himselfShape);
    return his().hold(go) ? { held: true } : refuse(reply, his().whyOver());
  });

  const ended = (_error: unknown, _request: FastifyRequest, reply: FastifyReply): void => {
    his().end("asked");
    void reply.code(200).send({ on: false });
  };
  app.post("/himself/end", { ...route("POST /drive/himself/end"), bodyLimit: smallBody, errorHandler: ended }, async (request) => {
    const ask = readEnd(request.body) ?? { why: "asked" as const, say: "" };
    if (options.asker(request).who === "login") his().end("asked");
    else his().end(ask.why, ask.why === "found" || ask.why === "done" || ask.why === "not-sure" ? ask.say : "");
    return { on: false };
  });
}
