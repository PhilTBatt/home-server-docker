import type { FastifyPluginAsync } from "fastify";
import { known } from "../email/names.js";
import type { Deliveries, DeliveriesCard, DeliveryShown } from "./deliveries.js";

export const deliveriesOff = { error: "Deliveries are switched off: set DELIVERIES to on in api/.env (it needs GMAIL=on)" };

const lettersOf = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
const shopNames = new Map(known.flatMap((one) => [one.name, ...one.claims].map((name) => [lettersOf(name), one.name] as const)));

export function knownShopsOnly(one: DeliveryShown): DeliveryShown {
  return { ...one, item: null, shop: one.shop === null ? null : (shopNames.get(lettersOf(one.shop)) ?? null) };
}

export function knownShopsCard(card: DeliveriesCard | null): DeliveriesCard | null {
  if (card === null) return null;
  const shops = card.shops.flatMap((one) => shopNames.get(lettersOf(one)) ?? []);
  return { count: card.count, shops, more: 0 };
}

export function wordsFor(deliveries: Deliveries, reader: boolean): Deliveries {
  return !reader ? deliveries : { ...deliveries, card: (guest) => knownShopsCard(deliveries.card(guest)), view: async (guest) => { const view = await deliveries.view(guest); return { ...view, deliveries: view.deliveries.map(knownShopsOnly) }; } };
}

export const deliveriesRoute: FastifyPluginAsync<{ deliveries?: Deliveries; guest: () => boolean; locked?: () => boolean; reader?: boolean }> = async (app, options) => {
  app.get("/", async (request, reply) => {
    if (options.deliveries === undefined) return reply.code(404).send(deliveriesOff);
    try {
      const view = await options.deliveries.view(options.guest());
      const locked = options.reader === true && options.locked?.() === true;
      const shut = locked || (options.reader === true && options.guest() && !view.guest);
      const shown = shut ? { ...(await options.deliveries.view(true)), ...(locked ? { locked: true } : {}) } : view;
      return reply.header("cache-control", "no-store").send(options.reader === true && request.caller !== "login" ? { ...shown, deliveries: shown.deliveries.map(knownShopsOnly) } : shown);
    } catch {
      return reply.code(500).send({ error: "Something went wrong reading the deliveries" });
    }
  });
};
