import type { FastifyPluginAsync } from "fastify";
import { partIds, partNames, started, type PartId } from "./format.js";
import { gadgetBodyLimit, gadgetNotSaved, gadgetStudioFileBad, gadgetStudioFull, gadgetStudioGuest, gadgetStudioLocked } from "./routes.js";
import { GadgetsFileBad, GadgetsFull, type GadgetStudioStore, type Saved } from "./store.js";

export const startCallers = { error: "Only Jarvis and the hub's tools start a gadget this way" };
export const startShape = { error: "Send { name, parts }, and first (vcc or gnd) only if he read it off his screen" };
export const noParts = { error: "A gadget needs at least one part" };
export const sameName = { error: "There's already a gadget with that name" };
export const startedWhere = "It's on the phone: Workshop, Studios, then Gadgets.";

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const listed = (words: readonly string[]): string => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

export function startedSay(gadget: Saved["gadget"]): string {
  if (gadget.parts.includes("wheels")) return `Started ${gadget.name}: a robot on two wheels${gadget.parts.includes("phone") ? ", with a phone for its eyes" : ""}. ${startedWhere} Try it with its wheels in the air first, and check it stops, before it goes on the floor.`;
  const parts = listed(gadget.parts.map((id) => partNames[id].toLowerCase()));
  const screen = gadget.parts.includes("oled") ? ` It's wired for a screen whose first pin says ${gadget.first.toUpperCase()}, so check that before power goes in.` : "";
  return `Started ${gadget.name}: a Pico with the ${parts}. ${startedWhere}${screen}`;
}

export const gadgetStartRoutes: FastifyPluginAsync<{ store: GadgetStudioStore; guest: () => boolean; locked: () => boolean; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  app.post("/start", { bodyLimit: gadgetBodyLimit }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.caller !== "jarvis" && request.caller !== "hub") return reply.code(403).send(startCallers);
    if (options.locked()) return reply.code(423).send(gadgetStudioLocked);
    if (options.guest()) return reply.code(409).send(gadgetStudioGuest);
    const body = request.body;
    if (!isObject(body) || Object.keys(body).some((key) => !["name", "parts", "first"].includes(key))) return reply.code(400).send(startShape);
    const { name, parts, first } = body;
    if (typeof name !== "string" || !Array.isArray(parts) || !parts.every((one) => typeof one === "string") || (first !== undefined && first !== "vcc" && first !== "gnd")) return reply.code(400).send(startShape);
    if (parts.length === 0) return reply.code(400).send(noParts);
    const strange = parts.find((one) => !partIds.includes(one as PartId));
    if (strange !== undefined) return reply.code(400).send({ error: `The studio doesn't know that part. It has: ${partIds.map((id) => `${id} (${partNames[id].toLowerCase()})`).join(", ")}` });
    const read = started(name, parts, first);
    if ("problem" in read) return reply.code(400).send({ error: read.problem });
    try {
      const saved = await options.store.start(read.gadget, now());
      if (saved === null) return reply.code(409).send(sameName);
      app.log.info({ gadgetStudio: { step: "start", id: saved.id, by: request.caller, parts: saved.gadget.parts.length } }, "changed a saved gadget");
      return reply.code(201).send({ id: saved.id, name: saved.name, parts: saved.gadget.parts, say: startedSay(saved.gadget) });
    } catch (error) {
      if (error instanceof GadgetsFileBad) return reply.code(409).send(gadgetStudioFileBad);
      if (error instanceof GadgetsFull) return reply.code(409).send(gadgetStudioFull);
      app.log.warn({ gadgetStudio: { step: "start" } }, "the saved gadgets couldn't be saved");
      return reply.code(500).send(gadgetNotSaved);
    }
  });
};
