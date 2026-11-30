import type { FastifyPluginAsync } from "fastify";

export const nfcFlows = ["up", "leave", "bedtime"] as const;
export type NfcFlow = (typeof nfcFlows)[number];
export const tagPrefix = "homehub:";

export const nfcOff = { error: "NFC flows are switched off: set NFC to on in api/.env" };

export type NfcView = { flows: NfcFlow[]; tags: Record<NfcFlow, string> };

export function nfcView(): NfcView {
  return { flows: [...nfcFlows], tags: { up: `${tagPrefix}up`, leave: `${tagPrefix}leave`, bedtime: `${tagPrefix}bedtime` } };
}

export const nfc: FastifyPluginAsync<{ on: boolean }> = async (app, options) => {
  app.get("/", { logLevel: "warn" }, async (_request, reply) => {
    if (!options.on) return reply.code(404).send(nfcOff);
    return reply.header("cache-control", "no-store").send(nfcView());
  });
};
