import type { FastifyInstance, FastifyPluginAsync, FastifyReply } from "fastify";
import { createChores } from "../chores/chores.js";
import { bluetoothAsks, bluetoothWhys, createBluetooth, isBluetoothJob, type Bluetooth, type BluetoothAsk, type PadHeard, type PadService } from "./bluetooth.js";
import { gadgetsCallers, gadgetsLocked, refusedTap, type GadgetsOptions } from "./routes.js";

export const bluetoothOff = { error: bluetoothWhys.off };
export const bluetoothUnknown = { error: `Ask for one of ${bluetoothAsks.join(", ")}` };

export type BluetoothOptions = Pick<GadgetsOptions, "origins" | "guest" | "locked"> & { bluetooth: Bluetooth | undefined };
export type BluetoothWiring = Pick<GadgetsOptions, "origins" | "guest" | "locked"> & { prefix: string; dir: string | null; heard: () => readonly PadHeard[]; service: () => PadService; now?: () => Date };

export const bluetoothRoutes: FastifyPluginAsync<BluetoothOptions> = async (app, options) => {
  const { bluetooth } = options;
  app.addHook("onSend", async (_request, reply) => void reply.header("cache-control", "no-store"));

  const ask = async (reply: FastifyReply, what: BluetoothAsk, id?: string) => {
    if (bluetooth === undefined) return reply.code(404).send(bluetoothOff);
    const asked = await bluetooth.ask(what, id);
    return "refused" in asked ? reply.code(asked.status).send({ error: asked.refused }) : reply.send(asked);
  };

  app.get("/bluetooth", async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(gadgetsCallers);
    if (options.locked()) return reply.code(423).send(gadgetsLocked);
    if (options.guest()) return { guest: true };
    if (bluetooth === undefined) return reply.code(404).send(bluetoothOff);
    return bluetooth.view();
  });

  app.post<{ Params: { what: string } }>("/bluetooth/:what", { bodyLimit: 64 }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    const what = bluetoothAsks.find((one) => one === request.params.what);
    if (what === undefined) return reply.code(400).send(bluetoothUnknown);
    return ask(reply, what);
  });

  app.delete<{ Params: { pad: string } }>("/bluetooth/:pad", { logLevel: "warn" }, async (request, reply) => {
    const refused = refusedTap(options, request.caller, request.headers);
    if (refused !== null) return reply.code(refused.code).send(refused.body);
    return ask(reply, "forget", request.params.pad);
  });
};

export function setUpBluetooth(app: FastifyInstance, wiring: BluetoothWiring): void {
  const { dir, prefix, heard, service, now, ...doors } = wiring;
  const log = { info: (fields: Record<string, unknown>, message: string) => app.log.info({ bluetooth: fields }, message), warn: (fields: Record<string, unknown>, message: string) => app.log.warn({ bluetooth: fields }, message) };
  const bluetooth = dir === null ? undefined : createBluetooth({ dir, chores: createChores({ dir, jobs: isBluetoothJob, log }), heard, service, now, log });
  app.register(bluetoothRoutes, { prefix, ...doors, bluetooth });
}
