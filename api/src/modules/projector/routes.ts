import type { FastifyPluginAsync, FastifyReply } from "fastify";
import type { Caller } from "../../caller.js";
import type { Features } from "../../config.js";
import { codePattern, type Projector } from "./projector.js";
import { projectorTvId, tvIdPattern, type TvOpen } from "./tvs.js";
import type { TvGate } from "./lg.js";
import { screenLink } from "../screens/screens.js";

export const projectorOff = { error: "The projector is switched off" };
export const alreadyBusy = { error: "The hub is already pairing with the projector or sending it a key: wait a moment, then try again" };
export const notPairing = { error: "The projector isn't waiting for a code: press Pair first" };
export const badCode = { error: "The code is the 6 letters and numbers the projector shows, 0 to 9 and A to F" };
export const wrongCode = { error: "That code didn't match the one on the projector. Press Pair to get a new one" };
export const codeTimedOut = { error: "The projector didn't answer in time. Press Pair to try again" };
export const pairingFailed = { error: "Pairing didn't finish. Press Pair to try again" };
export const tvsOff = { error: "No TVs are set up: set PROJECTOR_TVS or PROJECTOR_OPEN_HUB in api/.env" };
export const noSuchTv = { error: "There's no TV with that name in PROJECTOR_TVS" };
export const openHubOff = { error: "Opening the hub on a TV is switched off (PROJECTOR_OPEN_HUB)" };

export const noProjector = { error: "No projector is set up: set PROJECTOR_HOST in api/.env" };
export const lgPairsByPhone = { error: "Pairing or forgetting this TV is done on the phone" };
export const lgLocked = { error: "The hub is locked down, so it leaves this TV alone until that's undone", say: "The hub's locked down, so I'm leaving it alone." };
export const lgGuest = { error: "The hub's in guest mode, so it leaves this TV alone until that's off", say: "The hub's in guest mode, so I'm leaving it alone." };

export type TvRemote = { id: string; name: string; remote: Projector; kind?: "lg"; gate?: TvGate };

export type TvRemotes = { list: TvRemote[]; open: TvOpen | null };

const smallBody = 1024;
const codeBody = { type: "object", additionalProperties: false, required: ["code"], properties: { code: { type: "string", maxLength: 6 } } } as const;
const powerBody = { type: "object", additionalProperties: false, required: ["on"], properties: { on: { type: "boolean" } } } as const;
const tvParams = { type: "object", required: ["id"], properties: { id: { type: "string", maxLength: 40 } } } as const;

async function sendCode(remote: Projector, code: string, reply: FastifyReply) {
  if (!codePattern.test(code)) return reply.code(400).send(badCode);
  const result = await remote.code(code);
  if (result === "paired") return { paired: true };
  if (result === "wrong code") return reply.code(400).send(wrongCode);
  if (result === "not pairing") return reply.code(409).send(notPairing);
  if (result === "timed out") return reply.code(504).send(codeTimedOut);
  return reply.code(502).send(pairingFailed);
}

function refusal(refused: string, kind?: "lg") {
  return { error: refused, ...(kind === "lg" ? { say: `${refused}.` } : {}) };
}

async function sendPower(remote: Projector, on: boolean, reply: FastifyReply, kind?: "lg") {
  const result = await remote.power(on);
  if ("refused" in result) return reply.code(409).send(refusal(result.refused, kind));
  return result;
}

export const projector: FastifyPluginAsync<{ features: Features; projector?: Projector; tvs?: TvRemotes }> = async (app, options) => {
  const remote = options.projector;
  const { tvs } = options;
  const alone = remote === undefined ? (tvs?.list ?? []).length > 0 : false;
  app.addHook("onClose", async () => {
    remote?.close();
    for (const tv of tvs?.list ?? []) tv.remote.close();
  });
  app.addHook("onRequest", async (request, reply) => {
    if (!options.features.projector || (remote === undefined && !alone)) return reply.code(404).send(projectorOff);
    if (remote === undefined && !/\/tvs(?:\/|$)/.test(request.routeOptions.url ?? "")) return reply.code(404).send(noProjector);
  });

  app.get("/", async () => remote?.status());

  app.post("/pair", { bodyLimit: smallBody }, async (_request, reply) => {
    if (remote?.pair() === "busy") return reply.code(409).send(alreadyBusy);
    return reply.code(202).send({ pairing: true });
  });

  app.post<{ Body: { code: string } }>("/pair/code", { bodyLimit: smallBody, schema: { body: codeBody } }, async (request, reply) => sendCode(remote as Projector, request.body.code, reply));

  app.post<{ Body: { on: boolean } }>("/power", { bodyLimit: smallBody, schema: { body: powerBody } }, async (request, reply) => sendPower(remote as Projector, request.body.on, reply));

  app.post("/forget", { bodyLimit: smallBody }, async () => {
    await (remote as Projector).forget();
    return { forgotten: true };
  });

  const everyTv: TvRemote[] = tvs === undefined ? [] : [...(remote === undefined ? [] : [{ id: projectorTvId, name: projectorTvId, remote }]), ...tvs.list];
  const tvFor = (id: string): TvRemote | undefined => (tvIdPattern.test(id) ? everyTv.find((tv) => tv.id === id) : undefined);

  app.get("/tvs", async (_request, reply) => {
    if (tvs === undefined) return reply.code(404).send(tvsOff);
    return { tvs: everyTv.map((tv) => ({ id: tv.id, name: tv.name, ...(tv.kind === undefined ? {} : { kind: tv.kind }), ...tv.remote.status() })), openHub: tvs.open !== null };
  });

  app.register(async (one) => {
    one.addHook<{ Params: { id: string } }>("preHandler", async (request, reply) => {
      if (tvs === undefined) return reply.code(404).send(tvsOff);
      const asked = tvFor(request.params.id);
      if (asked === undefined) return reply.code(404).send(noSuchTv);
      const shut = asked.gate?.shut() ?? null;
      if (shut !== null) return reply.code(shut === "locked" ? 423 : 409).send(shut === "locked" ? lgLocked : lgGuest);
    });
    const tv = (id: string) => tvFor(id) as TvRemote;
    const notHisToDo = (id: string, caller: Caller) => tv(id).kind === "lg" && caller === "jarvis";

    one.post<{ Params: { id: string } }>("/tvs/:id/pair", { bodyLimit: smallBody, schema: { params: tvParams } }, async (request, reply) => {
      if (notHisToDo(request.params.id, request.caller)) return reply.code(403).send(lgPairsByPhone);
      if (tv(request.params.id).remote.pair() === "busy") return reply.code(409).send(alreadyBusy);
      return reply.code(202).send({ pairing: true });
    });

    one.post<{ Params: { id: string }; Body: { code: string } }>("/tvs/:id/pair/code", { bodyLimit: smallBody, schema: { params: tvParams, body: codeBody } }, async (request, reply) => sendCode(tv(request.params.id).remote, request.body.code, reply));

    one.post<{ Params: { id: string }; Body: { on: boolean } }>("/tvs/:id/power", { bodyLimit: smallBody, schema: { params: tvParams, body: powerBody } }, async (request, reply) => sendPower(tv(request.params.id).remote, request.body.on, reply, tv(request.params.id).kind));

    one.post<{ Params: { id: string } }>("/tvs/:id/forget", { bodyLimit: smallBody, schema: { params: tvParams } }, async (request, reply) => {
      if (notHisToDo(request.params.id, request.caller)) return reply.code(403).send(lgPairsByPhone);
      await tv(request.params.id).remote.forget();
      return { forgotten: true };
    });

    one.post<{ Params: { id: string } }>("/tvs/:id/open", { bodyLimit: smallBody, schema: { params: tvParams } }, async (request, reply) => {
      const open = tvs?.open ?? null;
      if (open === null) return reply.code(404).send(openHubOff);
      const chosen = tv(request.params.id);
      const result = await chosen.remote.open(screenLink(open.url, chosen.id, open.screens));
      if ("refused" in result) return reply.code(409).send(refusal(result.refused, chosen.kind));
      return { opened: true, ...(result.told === undefined ? {} : { told: result.told }) };
    });
  });
};
