import type { FastifyPluginAsync } from "fastify";
import { appLinks } from "../notify/app-links.js";
import { sendToNtfy, type Notification } from "../notify/notifier.js";

export const zipsHubOnly = { error: "Only the server's own script says a zip has come" };
export const zipsShape = { error: "Send { what, file, about }: placed or refused, the zip's name, and who sent it or why it was turned away" };
export const zipsNoPhone = { error: "There's no NTFY_TOPIC, so the phone can't be told" };
export const zipsNotTold = { error: "Couldn't reach ntfy" };

type Told = { what: "placed" | "refused"; file: string; about: string };

const fileShape = /^batch-[a-z0-9][a-z0-9-]{0,59}\.zip$/;
const aboutShape = /^[ -~]{3,300}$/;

function toldIn(body: unknown): Told | null {
  if (typeof body !== "object" || body === null) return null;
  const { what, file, about } = body as Partial<Record<keyof Told, unknown>>;
  if (what !== "placed" && what !== "refused") return null;
  if (typeof file !== "string" || !fileShape.test(file) || typeof about !== "string" || !aboutShape.test(about)) return null;
  return { what, file, about };
}

export function zipNotice({ what, file, about }: Told): Notification {
  return what === "placed"
    ? { title: "A zip has come from Claude", message: `${file} is waiting in patches. Who it says it's from: "${about}". Nothing goes in until you apply it. If you don't know it, don't apply it.`, tags: "package", click: appLinks.inbox }
    : { title: "A zip from Claude was turned away", message: `The new ${file} wasn't put in patches: ${about}.`, tags: "no_entry_sign", click: appLinks.inbox };
}

export const zipsRoutes: FastifyPluginAsync<{ ntfyTopic: string; send?: (topic: string, notification: Notification) => Promise<void> }> = async (app, options) => {
  const send = options.send ?? sendToNtfy;

  app.post("/told", { bodyLimit: 2048 }, async (request, reply) => {
    if (request.caller !== "hub") return reply.code(403).send(zipsHubOnly);
    const told = toldIn(request.body);
    if (told === null) return reply.code(400).send(zipsShape);
    if (options.ntfyTopic === "") return reply.code(404).send(zipsNoPhone);
    try {
      await send(options.ntfyTopic, zipNotice(told));
    } catch {
      return reply.code(502).send(zipsNotTold);
    }
    return { told: true };
  });
};
