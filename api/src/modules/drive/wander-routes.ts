import type { FastifyInstance, FastifyReply } from "fastify";
import type { HimselfRouteOptions } from "./himself-routes.js";
import { readGoId } from "./himself-shared.js";
import type { Waits } from "./waits.js";
import type { DriveRoute } from "./who.js";
import type { Wander } from "./wander.js";
import { wanderNoWords, wanderWords, type WanderNo, type WanderTold } from "./wander-shared.js";

export const wanderShape = { error: "That isn't the right shape: docs/drive-wander.md says what each message holds" };
export const wanderTaken = "Somebody's got the controls, or the menu's open, so it's staying put.";
export const wanderGuestsRefused: readonly DriveRoute[] = ["POST /drive/wander/start", "POST /drive/wander/keep"];
export const wanderRobotWaitMs = 1000;
const smallBody = 256;

export type WanderRouteOptions = { wander: Wander; waits: Waits; gate: HimselfRouteOptions["gate"]; himselfOn: () => boolean };

export function wanderNo(why: WanderNo): { error: string; why: WanderNo } {
  return { error: why === "off" || why === "over" ? wanderNoWords[why] : wanderWords[why], why };
}

export function wanderNotYet(why: WanderNo): { error: string; why: WanderNo } {
  return { error: why === "taken" ? wanderTaken : wanderNo(why).error.replace(/, so it's stopped\.$/, ", so it's staying put."), why };
}

export function wanderRoutes(app: FastifyInstance, options: WanderRouteOptions): void {
  const { wander, waits, gate } = options;
  let stops = 0;

  app.get("/wander", gate("GET /drive/wander"), async () => wander.told());

  app.post("/wander/start", { ...gate("POST /drive/wander/start"), bodyLimit: smallBody }, async (request, reply) => {
    const { body } = request;
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length > 0) return reply.code(400).send(wanderShape);
    const begin = (): ReturnType<Wander["start"]> => (options.himselfOn() ? { why: "taken" } : wander.start());
    let did = begin();
    const before = stops;
    const settled = (): boolean => {
      if (stops !== before) {
        did = { why: "asked" };
        return true;
      }
      did = begin();
      return !("why" in did) || did.why !== "no-robot";
    };
    if ("why" in did && did.why === "no-robot") await waits.until(settled, wanderRobotWaitMs, reply);
    return "why" in did ? reply.code(409).send(wanderNotYet(did.why)) : wander.told();
  });

  app.post("/wander/keep", { ...gate("POST /drive/wander/keep"), bodyLimit: smallBody }, async (request, reply) => {
    const go = readGoId(request.body);
    if (go === null) return reply.code(400).send(wanderShape);
    if (wander.keep(go)) return wander.told();
    const { on, ended } = wander.told();
    return reply.code(409).send(wanderNo(on ? "over" : (ended?.why ?? "over")));
  });

  const stop = (): WanderTold => {
    stops += 1;
    waits.stir();
    return wander.told();
  };
  const stopped = (_error: unknown, _request: unknown, reply: FastifyReply): void => void reply.code(200).send(stop());
  app.post("/wander/stop", { ...gate("POST /drive/wander/stop"), bodyLimit: smallBody, errorHandler: stopped }, async () => stop());
}
