import type { FastifyPluginAsync } from "fastify";
import { appLinks } from "../notify/app-links.js";
import type { Notification } from "../notify/notifier.js";
import { inboxText, inboxTextMost, inboxTitle, inboxTitleMost, type Inbox, type InboxAsk, type InboxFrom } from "./inbox.js";

export const inboxOff = { error: "The phone inbox is switched off: set PHONE_INBOX to on in api/.env" };
export const inboxShape = { error: `Send { text, title }: text 1 to ${inboxTextMost} characters, title left out or 1 to ${inboxTitleMost} characters, once hidden characters are taken out` };
export const inboxSenders = { error: "Things go in the phone inbox from Jarvis or Claude Code with a token; the phone and the wall only read and clear it" };
export const inboxReaders = { error: "The phone inbox is read and cleared from the phone, never with Jarvis's token or the wall's" };
export const inboxGuest = { error: "The hub's in guest mode, so nothing goes in the phone inbox until it's off" };
export const inboxNotSaved = { error: "The phone inbox couldn't be saved" };
export const inboxBuzz: Notification = { title: "Jarvis", message: "Something from Jarvis is waiting", tags: "inbox_tray", click: appLinks.inbox };
export const buzzGapMs = 60_000;

export type InboxOptions = { inbox?: Inbox; guest: () => boolean; buzz?: (notification: Notification) => Promise<void>; now?: () => Date };

export function readInboxAsk(body: unknown): InboxAsk | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const fields = body as Record<string, unknown>;
  if (Object.keys(fields).some((key) => key !== "text" && key !== "title")) return null;
  const text = inboxText(fields.text);
  const title = inboxTitle(fields.title);
  return text === null || title === undefined ? null : { text, title };
}

export const inboxRoutes: FastifyPluginAsync<InboxOptions> = async (app, options) => {
  const now = options.now ?? (() => new Date());
  let buzzedAt = Number.NEGATIVE_INFINITY;

  app.get("/", async (request, reply) => {
    if (options.inbox === undefined) return reply.code(404).send(inboxOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(inboxReaders);
    const view = await options.inbox.view(now());
    const guest = options.guest();
    return reply.header("cache-control", "no-store").send(guest ? { ...view, items: [], guest: true } : view);
  });

  app.post("/", { bodyLimit: 32 * 1024 }, async (request, reply) => {
    if (options.inbox === undefined) return reply.code(404).send(inboxOff);
    const from: InboxFrom | null = request.caller === "jarvis" ? "jarvis" : request.caller === "hub" ? "claude" : null;
    if (from === null) return reply.code(403).send(inboxSenders);
    if (options.guest()) {
      app.log.info({ phoneInbox: { refused: "guest", from } }, "nothing was put in the phone inbox");
      return reply.code(403).send(inboxGuest);
    }
    const asked = readInboxAsk(request.body);
    if (asked === null) return reply.code(400).send(inboxShape);
    const at = now();
    let added;
    try {
      added = await options.inbox.add(asked, from, at);
    } catch {
      app.log.warn({ phoneInbox: { event: "not saved" } }, "the phone inbox couldn't be saved");
      return reply.code(500).send(inboxNotSaved);
    }
    let buzzed = false;
    if (options.buzz !== undefined && at.getTime() - buzzedAt >= buzzGapMs) {
      buzzedAt = at.getTime();
      try {
        await options.buzz(inboxBuzz);
        buzzed = true;
      } catch {
        app.log.warn({ phoneInbox: { event: "buzz failed", id: added.item.id } }, "the phone wasn't buzzed for the inbox");
      }
    }
    return reply.code(201).send({ id: added.item.id, at: added.item.at, dropped: added.dropped, buzzed });
  });

  app.delete("/", async (request, reply) => {
    if (options.inbox === undefined) return reply.code(404).send(inboxOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(inboxReaders);
    try {
      return { cleared: await options.inbox.clear() };
    } catch {
      app.log.warn({ phoneInbox: { event: "not cleared" } }, "the phone inbox couldn't be cleared");
      return reply.code(500).send(inboxNotSaved);
    }
  });
};
