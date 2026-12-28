import type { FastifyPluginAsync } from "fastify";
import { withAside } from "../../aside.js";
import type { NetworkPage } from "../network/network.js";
import type { Devices } from "./devices.js";
import { deviceKinds, isDeviceId, mostNameLength } from "./settings.js";

export const devicesOff = { error: "Device tracking is switched off: set DEVICES to on in api/.env" };

export const devices: FastifyPluginAsync<{ devices?: Devices; guest: () => boolean; network?: () => Promise<NetworkPage> }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.devices === undefined) return reply.code(404).send(devicesOff);
    const guest = options.guest();
    const page = await options.devices.page(guest, options.network);
    return reply.header("cache-control", "no-store").send({ ...page, ...(guest ? {} : withAside(await options.devices.namesAside?.())) });
  });

  app.post<{ Params: { id: string }; Body: unknown }>("/:id/name", async (request, reply) => {
    if (options.devices === undefined) return reply.code(404).send(devicesOff);
    if (!isDeviceId(request.params.id)) return reply.code(404).send({ error: "There's no device with that id" });
    const body = request.body;
    const fields = typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
    if (fields === null || Object.keys(fields).some((key) => key !== "name" && key !== "kind")) return reply.code(400).send({ error: `Send { name, kind }: a name of up to ${mostNameLength} characters ("" clears it) and a kind (${deviceKinds.join(", ")})` });
    const result = await options.devices.name(request.params.id, fields.name, fields.kind);
    if (result === "bad") return reply.code(400).send({ error: `Send { name, kind }: a name of up to ${mostNameLength} characters ("" clears it) and a kind (${deviceKinds.join(", ")})` });
    if (result === "unknown") return reply.code(404).send({ error: "There's no device with that id" });
    if (result === "not saved") return reply.code(500).send({ error: "The name couldn't be saved" });
    return reply.send({ ok: true });
  });
};
