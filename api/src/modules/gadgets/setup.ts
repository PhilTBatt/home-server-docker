import type { FastifyInstance, FastifyRequest } from "fastify";
import type { PersonalStore } from "../privacy/stores.js";
import { createGadgets, type Gadget, type Gadgets, type GadgetsNote } from "./gadgets.js";
import { createPairing, type Pairing } from "./pairing.js";
import { gadgetsStore } from "./privacy.js";
import { gadgetAt, ownNets, type Net } from "./reach.js";
import { gadgetsRoutes } from "./routes.js";

export type GadgetParts = { gadgets?: Gadgets; pairing?: Pairing; file?: string; buttonsFile?: string; nets?: () => readonly Net[]; now?: () => Date };
export type GadgetsWiring = { prefix: string; parts?: GadgetParts; origins: readonly string[]; guest: () => boolean; locked: () => boolean };
export type GadgetsSetUp = { gadgets: Gadgets; stores: PersonalStore[]; seen(routeKey: string, bearer: string | undefined, request: FastifyRequest): Gadget | "refused" | null };

export async function setUpGadgets(app: FastifyInstance, wiring: GadgetsWiring): Promise<GadgetsSetUp> {
  const note: GadgetsNote = (facts, line) => app.log.warn({ gadgets: facts }, line);
  const gadgets = wiring.parts?.gadgets ?? createGadgets({ file: wiring.parts?.file, note });
  if (wiring.parts?.gadgets === undefined) await gadgets.load();
  const pairing = wiring.parts?.pairing ?? createPairing();
  const nets = wiring.parts?.nets ?? ownNets;
  app.register(gadgetsRoutes, { prefix: wiring.prefix, gadgets, pairing, origins: wiring.origins, guest: wiring.guest, locked: wiring.locked, now: wiring.parts?.now });
  return {
    gadgets,
    stores: [gadgetsStore(gadgets, wiring.parts?.file)],
    seen: (routeKey, bearer, request) => gadgetAt(gadgets, routeKey, bearer, { protocol: request.protocol, ip: request.ip }, nets()),
  };
}
