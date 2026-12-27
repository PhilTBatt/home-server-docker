import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { londonDay } from "../google/calendar.js";
import type { GoogleAccountId } from "../google/settings.js";
import { throughProxy } from "../../proxy.js";
import { phoneTap } from "../printer/routes.js";
import { clockPattern } from "../rtt/clock.js";
import { fromOwnPage } from "../settings/flip.js";
import { canRead, createOpened, isProved, openedView, type OpenedMail, type OpenedView, type Readers } from "./opened.js";
import type { OutsideLookup, OutsideRequest } from "./outside.js";
import { emailFromServer } from "./routes.js";
import { createPictures, pictureIdPattern, type HeldPicture, type ShownPicture } from "./pictures.js";
import { pulledItems, type PulledItem } from "./pulled.js";
import { createReplies, draftIdPattern, readReplyText, readWant, replyRefusals, replyTarget, yesPattern, type DraftRow, type Replies } from "./reply.js";
import { createSenders, type Senders, type SenderSource } from "./senders.js";
import { emailKeyPattern, fromKey, mostReplyWords, mostWant, type AskClaude, type EmailBox, type EmailFailure, type Head } from "./types.js";
import { senderPattern, statusIn, undoIdPattern, UndoNotSaved, type EmailLog, type Undo, type UndoWhat } from "./undo.js";
import { unsubscribeOnce } from "./unsubscribe.js";

export const openMs = 45_000;
export const pullMs = 100_000;
export const undoMs = 5 * 60_000;
export const tidyEveryMs = 15_000;
export const openBodyLimit = 2048;
export const wantBodyLimit = 8 * 1024;
export const replyBodyLimit = 40 * 1024;
export const whoMost = 80;

export const openOff = { error: "Reading my email is switched off: set EMAIL_READER to on in api/.env" };
export const openForPhone = { error: "Email is read and changed only from the phone's own login: never by Jarvis, Claude Code, the wall or any other token" };
export const openFromPage = { error: "That didn't come from the hub's own page, so nothing was changed" };
export const openForJarvis = { error: "Only Jarvis, with his own token, asks that" };
export const openLocked = { error: "The hub's locked down, so no email is read or changed until that's undone" };
export const openGuest = { error: "The hub's in guest mode, so no email is shown until that's off" };
export const emailGone = { error: "That email isn't in Gmail any more" };
export const senderGone = { error: "The hub doesn't know that sender any more" };
export const undoGone = { error: "That's been undone already, or it's more than 30 days old" };
export const undoStuck = { error: "Google stopped part way, so not all of it's back. Press Undo again to carry on" };
export const undoUnsaved = { error: "The hub couldn't keep a note of how to undo it, so nothing was changed" };
export const pictureGone = { error: "The hub only holds an email's pictures for 5 minutes: press Show pictures again" };
export const draftGone = { error: "That reply isn't here any more: they're kept for a day, and not over a restart" };
export const draftSent = { error: "That reply's been sent: it's in Sent" };
export const draftWriting = { error: "It's still being written" };
export const olderWent = { error: "The version you sent before this one went: it's in Sent. This one isn't there, so press Check it again if you still want to send it" };
export const notThatYes = { error: "That isn't the text you checked last, or it was more than 10 minutes ago: press Check it again. Nothing was sent" };
export const sendGoing = { error: "It's being sent" };
export const sendRefused = { error: "Google didn't take it, so nothing was sent" };
export const sendUnsure = { error: "Google didn't say if it went, and I couldn't find it in Sent. Press See if it went in a minute" };
export const secretPull = { error: "That's a security message, so Claude never sees it" };
export const unreadPull = { error: "The hub couldn't read that one, so there's nothing to pull out of it" };
export const pullWhys: Record<EmailFailure, string> = {
  "claude-failed": "Claude couldn't be asked just now",
  "bad-answer": "What Claude answered wasn't in the hub's shape, so it was thrown away",
  "too-slow": "Claude took too long",
  guest: openGuest.error,
  locked: openLocked.error,
  "no-jarvis": "Jarvis isn't running, and he's the one who asks Claude: start him first",
  day: "That's as many as Claude's asked in a day",
};
export const wantShape = { error: `Send { want }: what you want to say, up to ${mostWant} characters` };
export const textShape = { error: `Send { text }: the reply, up to ${mostReplyWords} characters` };
export const yesShape = { error: "Send { yes }: the one that came with the text you checked" };
export const stopShape = { error: "Send {}, or { confirm: true } once it's asked you" };
export const voiceShape = { error: `Send { who, want }: whose email in up to ${whoMost} characters, and what to say in up to ${mostWant}` };
export const nothingWanted = { error: "Send nothing with that, or {}" };
export const openTrouble = { error: "Something went wrong with the email" };
export const openLate = { error: "Gmail took too long to answer" };
export const voiceReady = "It's on your phone to read. Nothing's sent until you press Send.";

export type FindEmail = (who: string, signal: AbortSignal) => Promise<{ key: string } | { say: string }>;
export const undoAllMs = 40_000;
export type UndoRow = { id: string; what: UndoWhat; name: string | null; count: number; at: string; until: string };
export type Pull = { items: PulledItem[] } | { failed: EmailFailure } | "gone" | "secret" | "unreadable";
export type Opening = {
  opened: OpenedMail;
  senders: Senders;
  replies: Replies;
  undo: Undo;
  view(key: string, signal: AbortSignal): Promise<OpenedView | null>;
  pulled(key: string, signal: AbortSignal): Promise<Pull>;
  pictures(key: string, signal: AbortSignal): Promise<ShownPicture[] | null>;
  picture(id: string): HeldPicture | null;
  archive(key: string, signal: AbortSignal): Promise<{ undo: string | null } | null>;
  drafts(): DraftRow[];
  undoRows(signal: AbortSignal, most?: number): Promise<{ rows: UndoRow[]; more: number }>;
  stopped(head: Head): boolean;
  arrived(account: GoogleAccountId, heads: readonly Head[], signal: AbortSignal): Promise<string[]>;
  jarvisThere(): boolean;
  find: FindEmail | null;
  load(): Promise<void>;
  clear(): void;
  tidy(): void;
  forget(): Promise<void>;
};

export function createOpening(options: {
  box: EmailBox;
  ask: AskClaude;
  readers: Readers;
  source: SenderSource;
  undo: Undo;
  guest: () => boolean;
  locked: () => boolean;
  jarvisThere: () => boolean;
  find?: FindEmail;
  answered?: (head: Head, at: number) => void;
  stoppedFile?: string;
  lookup?: OutsideLookup;
  request?: OutsideRequest;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  log?: EmailLog;
}): Opening {
  const { box, ask, readers, source, undo, guest, locked, jarvisThere, lookup, request, log } = options;
  const now = options.now ?? (() => Date.now());
  const shut = () => locked() || guest();
  const opened = createOpened({ box, readers, guest, locked, now, log });
  const pictures = createPictures({ guest, locked, lookup, request, now, log });
  const replies = createReplies({ box, ask, opened, readers, guest, locked, jarvisThere, answered: options.answered, now, wait: options.wait, log });
  const senders = createSenders({ box, readers, opened, undo, source, unsubscribe: (oneClick) => unsubscribeOnce(oneClick, { locked: shut, lookup, request }), file: options.stoppedFile, now, log });
  const pulls = new Map<string, { until: number; items: PulledItem[] }>();

  function clear(): void {
    opened.clear();
    pictures.clear();
    senders.clear();
    pulls.clear();
    if (locked()) replies.clear();
  }

  return {
    opened,
    senders,
    replies,
    undo: { ...undo, run: (id, signal) => undo.run(id, signal).finally(() => opened.returned()) },
    async view(key, signal) {
      const one = await opened.open(key, signal);
      if (one === null) return null;
      const view = openedView(one, replyTarget(one.head, one.warn, readers.sameOrg));
      await opened.read(one, signal);
      return view;
    },
    async pulled(key, signal) {
      const one = await opened.open(key, signal);
      if (one === null) return "gone";
      if (one.secret) return "secret";
      if (!canRead(one.words)) return "unreadable";
      const held = pulls.get(key);
      if (held !== undefined && held.until > now()) return { items: held.items };
      if (!jarvisThere()) return { failed: "no-jarvis" };
      const began = now();
      const told = await ask<"pull">({ kind: "pull", today: londonDay(new Date(began)), mail: readers.forFull(one.head, one.words, 1) }, signal);
      if ("failed" in told) return told;
      if (shut()) return { failed: locked() ? "locked" : "guest" };
      const items = pulledItems(told.answer.items, `${one.head.subject ?? ""}\n${one.words.text}`, one.head.at, now()).map((item) => ({ ...item, until: item.until !== null && clockPattern.test(item.until) ? item.until : null }));
      pulls.set(key, { until: now() + 10 * 60_000, items });
      log?.({ email: "pulled", said: told.answer.items.length, kept: items.length, ms: now() - began }, "dates and codes were pulled out of an email, by his tap");
      return { items };
    },
    async pictures(key, signal) {
      const one = await opened.open(key, signal);
      return one === null ? null : pictures.show(key, one.words.pictures, signal);
    },
    picture: (id) => pictures.take(id),
    async archive(key, signal) {
      const asked = fromKey(key);
      const raw = asked === null ? null : await box.head(asked.account, asked.id, signal);
      if (asked === null || raw === null) return null;
      if (!raw.labels.includes("INBOX")) return { undo: null };
      const head = readers.headOf(raw, await box.address(asked.account, signal));
      const entry = await undo.begin("archived", { sender: head.address === null ? null : source.senderOf(head.address, isProved(head)), key });
      await undo.archive(entry, asked.account, [asked.id], signal);
      opened.archived(key);
      return { undo: entry };
    },
    drafts: () => replies.list(),
    async undoRows(signal, most = Number.POSITIVE_INFINITY) {
      await senders.load();
      const all = await undo.list();
      const shown = all.slice(0, most);
      const names = new Map<string, Promise<string | null>>();
      const nameOf = async (first: string) => {
        const head = await opened.head(first, signal).catch(() => null);
        return head?.name ?? head?.address ?? null;
      };
      const rows = await Promise.all(
        shown.map(async ({ id, what, sender, first, count, at, until }) => {
          const who = sender ?? first ?? id;
          const held = sender === null ? null : senders.nameOf(sender);
          if (held === null && first !== null && !names.has(who)) names.set(who, nameOf(first));
          return { id, what, name: held ?? (await names.get(who)) ?? null, count, at, until };
        }),
      );
      return { rows, more: all.length - shown.length };
    },
    stopped: (head) => senders.stopped(head),
    arrived: (account, heads, signal) => senders.arrived(account, heads, signal),
    jarvisThere,
    find: options.find ?? null,
    load: () => senders.load(),
    clear,
    tidy() {
      if (shut()) return clear();
      opened.tidy();
      pictures.tidy();
      replies.tidy();
      for (const [key, one] of pulls) if (one.until <= now()) pulls.delete(key);
    },
    async forget() {
      clear();
      replies.clear();
      await senders.forget();
      await undo.forget();
    },
  };
}

export type OpenRouteOptions = { opening?: Opening; guest: () => boolean; locked: () => boolean; origins: readonly string[]; tidyMs?: number };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function only(body: unknown, key: string): unknown {
  return isObject(body) && Object.keys(body).join(",") === key ? body[key] : undefined;
}

const empty = (body: unknown) => body === undefined || body === null || (isObject(body) && Object.keys(body).length === 0);

export function readWho(value: unknown): string | null {
  const who = readWant(value);
  return who === null || who.includes("\n") || [...who].length > whoMost ? null : who;
}

export const openRoutes: FastifyPluginAsync<OpenRouteOptions> = async (app, options) => {
  const quiet = { logLevel: "warn" as const, bodyLimit: openBodyLimit };
  const forJarvis = `${app.prefix}/reply`;
  const opening = options.opening as Opening;
  const closing = new AbortController();
  if (options.opening !== undefined) {
    const tidying = setInterval(() => opening.tidy(), options.tidyMs ?? tidyEveryMs);
    tidying.unref();
    app.addHook("onClose", async () => {
      clearInterval(tidying);
      closing.abort();
    });
  }

  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addHook("preHandler", async (request: FastifyRequest, reply: FastifyReply) => {
    if (options.opening === undefined) return reply.code(404).send(openOff);
    if (request.routeOptions.url === forJarvis) {
      if (request.caller !== "jarvis") return reply.code(403).send(openForJarvis);
      if (throughProxy(request.raw)) return reply.code(403).send(emailFromServer);
    } else {
      if (request.caller !== "login") return reply.code(403).send(openForPhone);
      const looking = request.method === "GET" || request.method === "HEAD";
      if (looking ? !fromOwnPage(request.headers, options.origins, false) : !phoneTap(request, options.origins)) return reply.code(403).send(openFromPage);
    }
    if (options.locked()) return reply.code(423).send(openLocked);
    if (options.guest()) return reply.code(409).send(openGuest);
  });
  app.addHook("preSerialization", async (request, reply, payload) => {
    if (reply.statusCode >= 400 || (request.method !== "GET" && ![`${app.prefix}/message/:key/pulled`, `${app.prefix}/draft/:id/went`].includes(request.routeOptions.url ?? ""))) return payload;
    if (options.locked()) {
      reply.code(423);
      return openLocked;
    }
    if (options.guest()) {
      reply.code(409);
      return openGuest;
    }
    return payload;
  });
  app.setErrorHandler((error: Error & { statusCode?: number }, _request, reply) => {
    if (error instanceof UndoNotSaved) return reply.code(500).send(undoUnsaved);
    if (error.name === "EmailBoxProblem") return reply.code(502).send({ error: error.message });
    if (error.name === "EmailShut") return options.guest() ? reply.code(409).send(openGuest) : reply.code(423).send(openLocked);
    if (error.name === "TimeoutError" || error.name === "AbortError") return reply.code(502).send(openLate);
    const status = error.statusCode ?? 500;
    if (status >= 400 && status < 500) return reply.code(status).send({ error: error.message });
    app.log.warn({ email: { event: "failed", status: statusIn(error) ?? 0 } }, "something went wrong with the email");
    return reply.code(500).send(openTrouble);
  });

  const within = (ms: number) => AbortSignal.any([closing.signal, AbortSignal.timeout(ms)]);
  const failedWhy = (reply: FastifyReply, failed: EmailFailure) => reply.code(failed === "locked" ? 423 : failed === "guest" || failed === "no-jarvis" || failed === "day" ? 409 : 502).send({ error: pullWhys[failed] });

  app.get<{ Params: { key: string } }>("/message/:key", quiet, async (request, reply) => {
    const view = emailKeyPattern.test(request.params.key) ? await opening.view(request.params.key, within(openMs)) : null;
    return view ?? reply.code(404).send(emailGone);
  });

  app.post<{ Params: { key: string } }>("/message/:key/pulled", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const got = emailKeyPattern.test(request.params.key) ? await opening.pulled(request.params.key, within(pullMs)) : "gone";
    if (got === "gone") return reply.code(404).send(emailGone);
    if (got === "secret") return reply.code(409).send(secretPull);
    if (got === "unreadable") return reply.code(409).send(unreadPull);
    return "failed" in got ? failedWhy(reply, got.failed) : got;
  });

  app.post<{ Params: { key: string } }>("/message/:key/pictures", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const shown = emailKeyPattern.test(request.params.key) ? await opening.pictures(request.params.key, within(openMs)) : null;
    return shown === null ? reply.code(404).send(emailGone) : { pictures: shown };
  });

  app.get<{ Params: { id: string } }>("/picture/:id", quiet, async (request, reply) => {
    const picture = pictureIdPattern.test(request.params.id) ? opening.picture(request.params.id) : null;
    if (picture === null) return reply.code(404).send(pictureGone);
    return reply.header("content-type", picture.type).header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").header("cross-origin-resource-policy", "same-origin").send(picture.body);
  });

  app.post<{ Params: { key: string } }>("/message/:key/archive", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const done = emailKeyPattern.test(request.params.key) ? await opening.archive(request.params.key, within(openMs)) : null;
    return done === null ? reply.code(404).send(emailGone) : { ok: true, undo: done.undo };
  });

  app.get("/senders", quiet, async () => opening.senders.view(within(openMs)));

  app.post<{ Params: { id: string } }>("/senders/:id/stop", quiet, async (request, reply) => {
    const sure = only(request.body, "confirm") === true;
    if (!sure && !empty(request.body)) return reply.code(400).send(stopShape);
    const done = senderPattern.test(request.params.id) ? await opening.senders.stop(request.params.id, sure, within(pullMs)) : "unknown";
    return done === "unknown" ? reply.code(404).send(senderGone) : done;
  });

  app.post<{ Params: { id: string } }>("/senders/:id/start", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const back = senderPattern.test(request.params.id) && (await opening.senders.start(request.params.id));
    return back ? { ok: true } : reply.code(404).send(senderGone);
  });

  app.post<{ Params: { id: string } }>("/senders/:id/archive", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const done = senderPattern.test(request.params.id) ? await opening.senders.archive(request.params.id, within(openMs)) : "unknown";
    return done === "unknown" ? reply.code(404).send(senderGone) : done;
  });

  app.get("/undo", quiet, async () => ({ undo: (await opening.undoRows(within(undoAllMs))).rows }));

  app.post<{ Params: { id: string } }>("/undo/:id", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    const done = undoIdPattern.test(request.params.id) ? await opening.undo.run(request.params.id, within(undoMs)) : "none";
    if (done === "none") return reply.code(404).send(undoGone);
    return done === "failed" ? reply.code(502).send(undoStuck) : done;
  });

  app.post<{ Params: { key: string } }>("/message/:key/reply", { ...quiet, bodyLimit: wantBodyLimit }, async (request, reply) => {
    const want = readWant(only(request.body, "want"));
    if (want === null) return reply.code(400).send(wantShape);
    if (!emailKeyPattern.test(request.params.key)) return reply.code(404).send(emailGone);
    const begun = await opening.replies.begin(request.params.key, want, "phone", within(openMs));
    if ("draft" in begun) return reply.code(202).send(begun);
    return reply.code(begun.refused === replyRefusals.gone ? 404 : 409).send({ error: begun.refused });
  });

  app.get<{ Params: { id: string } }>("/draft/:id", quiet, async (request, reply) => (draftIdPattern.test(request.params.id) ? opening.replies.view(request.params.id) : null) ?? reply.code(404).send(draftGone));

  app.post<{ Params: { id: string } }>("/draft/:id/ready", { ...quiet, bodyLimit: replyBodyLimit }, async (request, reply) => {
    const text = readReplyText(only(request.body, "text"));
    if (text === null) return reply.code(400).send(textShape);
    const ready = draftIdPattern.test(request.params.id) ? opening.replies.ready(request.params.id, text) : "none";
    if (ready === "sent") return reply.code(409).send(draftSent);
    if (ready === "none") return reply.code(404).send(draftGone);
    return ready === "writing" ? reply.code(409).send(draftWriting) : ready;
  });

  app.post<{ Params: { id: string } }>("/draft/:id/send", quiet, async (request, reply) => {
    const yes = only(request.body, "yes");
    if (typeof yes !== "string" || !yesPattern.test(yes)) return reply.code(400).send(yesShape);
    const sent = draftIdPattern.test(request.params.id) ? await opening.replies.send(request.params.id, yes) : "none";
    if (sent === "sent") return { sent: true };
    if (sent === "none") return reply.code(404).send(draftGone);
    if (sent === "not-that") return reply.code(409).send(notThatYes);
    if (sent === "going") return reply.code(409).send(sendGoing);
    if (sent === "older") return reply.code(409).send(olderWent);
    if (sent === "shut") return options.locked() ? reply.code(423).send(openLocked) : reply.code(409).send(openGuest);
    return sent === "refused" ? reply.code(422).send(sendRefused) : reply.code(502).send(sendUnsure);
  });

  app.post<{ Params: { id: string } }>("/draft/:id/went", quiet, async (request, reply) => {
    const yes = only(request.body, "yes");
    if (typeof yes !== "string" || !yesPattern.test(yes)) return reply.code(400).send(yesShape);
    return { went: draftIdPattern.test(request.params.id) ? await opening.replies.went(request.params.id, yes) : "unknown" };
  });

  app.post<{ Params: { id: string } }>("/draft/:id/drop", quiet, async (request, reply) => {
    if (!empty(request.body)) return reply.code(400).send(nothingWanted);
    return draftIdPattern.test(request.params.id) && opening.replies.drop(request.params.id) ? { ok: true } : reply.code(404).send(draftGone);
  });

  app.post("/reply", { ...quiet, bodyLimit: wantBodyLimit }, async (request, reply) => {
    const body = request.body;
    const who = isObject(body) && Object.keys(body).sort().join(",") === "want,who" ? readWho(body.who) : null;
    const want = isObject(body) ? readWant(body.want) : null;
    if (who === null || want === null) return reply.code(400).send(voiceShape);
    if (opening.find === null) return { say: "I can't look for that email just now." };
    const found = await opening.find(who, within(openMs)).catch(() => ({ say: "Gmail didn't answer just now, so nothing's been written." }));
    if ("say" in found) return found;
    const begun = await opening.replies.begin(found.key, want, "voice", within(openMs)).catch(() => ({ refused: "Gmail didn't answer just now, so nothing's been written" }));
    return { say: "draft" in begun ? voiceReady : `${begun.refused}.` };
  });
};
