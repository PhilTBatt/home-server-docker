import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { fromJarvis } from "../../caller.js";
import { mostTalkBytes, mostTalkSeconds, notRunning, thinksOff, thinkWaiting, tidyText, type TalkDesk } from "./desk.js";
import { mostAskChars, mostExtraSeconds, mostHeadlineChars, mostNoteChars, mostNoteTitle, mostPieceChars, mostThinkSeconds, thinkKeyPattern, thoughtPattern, type Did, type Refusal, type Sorted, type Thinking } from "./thinking.js";

export const thinkHeader = "talk-think";
export const thinkKeyHeader = "talk-think-key";

export type Shut = "guest" | "locked";
export type ThinkParts = { desk: TalkDesk; thinking: Thinking; now: () => number; shut: () => Shut | null; save?: (note: { title: string; text: string }) => Promise<string> };

export const thinkFromPhil = { error: "Thinking out loud comes from the phone or with the hub's token, never with Jarvis's own: it stands for what Phil said" };
export const thinkForJarvis = { error: "Only Jarvis says what he heard of it and how he sorted it" };
export const thinkGuest = { error: "The hub's in guest mode, so Jarvis isn't listening. What he heard before it is kept for an hour" };
export const thinkLocked = { error: "The hub is locked down, so nothing more goes to Claude. What Jarvis heard before it is kept for an hour" };
export const thinkAlready = { error: "You're already thinking out loud, here or on another phone: carry that on, sort it or throw it away first" };
export const thinkUploadsOff = { error: "Notes can't be sent to the brain's inbox: set MEMORY_UPLOAD to on in api/.env and restart the hub" };
export const thinkNotSaved = { error: "The brain's inbox couldn't be written, so it wasn't sent. It's still here: try again" };
export const thinkShape = { error: `question must be null or at most ${mostAskChars} characters, headlines at most ${mostHeadlineChars}, title at most ${mostNoteTitle} and text at most ${mostNoteChars}` };
export const thinkPieceShape = { error: "Send each piece as application/octet-stream, 16-bit mono sound at 16,000 samples a second, to its own number" };
export const thinkKeyWanted = { error: "Say which phone this is: talk-think-key, the key it was given when it started" };

const refusals: Record<Refusal, { status: 400 | 404 | 409 | 413; error: string }> = {
  gone: { status: 404, error: "That thinking has gone: it was sent, thrown away, forgotten after an hour, or the hub restarted" },
  "moved on": { status: 409, error: "That was carried on from another phone, so this one has stopped" },
  "too short": { status: 400, error: "That piece was too short to hear anything" },
  "too long": { status: 413, error: `A piece can be at most ${mostTalkSeconds} seconds` },
  "not sound": { status: 400, error: "That piece isn't 16-bit sound" },
  full: { status: 413, error: `That's as much as one go takes: ${mostThinkSeconds / 60} minutes, and ${mostExtraSeconds / 60} more to answer him` },
  "sorted already": { status: 409, error: "That's already sorted, so nothing more can be added to it" },
  "still hearing": { status: 409, error: "Jarvis is still hearing the last of it" },
  "nothing heard": { status: 409, error: "Jarvis didn't hear any words, so there's nothing to sort" },
  "no answer": { status: 409, error: "Jarvis didn't hear an answer: try again, or leave it out" },
  "nothing to leave": { status: 409, error: "Jarvis isn't asking about anything just now" },
  "not sorted": { status: 409, error: "Jarvis hasn't finished sorting it" },
  sending: { status: 409, error: "It's already on its way" },
};

const smallBody = 16 * 1024;
const sortedBody = 64 * 1024;
const quiet = { logLevel: "warn" as const };

type Thought = { Params: { thought: string } };

function fieldsOf(body: unknown): Record<string, unknown> {
  return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

function textWithin(value: unknown, most: number): string | null {
  if (typeof value !== "string") return null;
  const tidied = tidyText(value, most + 1);
  return tidied === "" || tidied.length > most ? null : tidied;
}

export function readSorted(body: unknown): { version: number; sorted: Sorted } | null {
  const { version, question, headlines, title, text } = fieldsOf(body);
  const read = { question: question === null ? null : textWithin(question, mostAskChars), headlines: textWithin(headlines, mostHeadlineChars), title: textWithin(title, mostNoteTitle), text: textWithin(text, mostNoteChars) };
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1 || (question !== null && read.question === null) || read.headlines === null || read.title === null || read.text === null) return null;
  return { version, sorted: { question: read.question, headlines: read.headlines, title: read.title.replace(/\n/g, " "), text: `${read.text}\n` } };
}

export function thinkRoutes(app: FastifyInstance, parts: ThinkParts): void {
  const { desk, thinking, now, shut } = parts;

  const refused = (reply: FastifyReply, why: Refusal) => reply.code(refusals[why].status).send({ error: refusals[why].error });
  const did = (reply: FastifyReply, done: Did) => (done === "done" ? reply.send({ done: true }) : refused(reply, done));
  const philOnly = (request: FastifyRequest, reply: FastifyReply): boolean => {
    if (request.caller === "login" || request.caller === "hub") return true;
    void reply.code(403).send(thinkFromPhil);
    return false;
  };
  const open = (request: FastifyRequest, reply: FastifyReply): boolean => {
    if (!philOnly(request, reply)) return false;
    const why = shut();
    if (why === null) return true;
    void reply.code(why === "guest" ? 409 : 423).send({ ...(why === "guest" ? thinkGuest : thinkLocked), shut: why });
    return false;
  };
  const keyOf = (request: FastifyRequest, reply: FastifyReply): string | null => {
    const key = request.headers[thinkKeyHeader];
    if (typeof key === "string" && thinkKeyPattern.test(key)) return key;
    void reply.code(400).send(thinkKeyWanted);
    return null;
  };
  const sort = (id: string, reply: FastifyReply) => {
    const added = desk.think(id, now());
    if ("refused" in added) return reply.code(added.status).send({ error: added.refused });
    app.log.info({ talk: { id: added.id, think: id } }, "thinking out loud from the phone is waiting for Jarvis to sort it");
    return reply.code(202).send(added);
  };

  app.get("/think", quiet, async (request, reply) => {
    if (!philOnly(request, reply)) return reply;
    const why = shut();
    const thought = thinking.now(now());
    return reply.header("cache-control", "no-store").send({ thinks: desk.thinksNow(now()), canSend: parts.save !== undefined, shut: why, held: thought !== null, thought: why === "guest" ? null : thought, sorting: why !== "guest" && thought !== null && desk.sorting(thought.id, now()) });
  });

  app.post("/think", { bodyLimit: smallBody }, async (request, reply) => {
    if (!open(request, reply)) return reply;
    const carryOn = fieldsOf(request.body).carryOn;
    if (carryOn !== undefined) {
      const claim = typeof carryOn === "string" ? thinking.carryOn(carryOn, now()) : null;
      return claim === null ? refused(reply, "gone") : reply.header("cache-control", "no-store").send(claim);
    }
    if (!desk.thinksNow(now())) return desk.jarvisSeen(now()) ? reply.code(409).send({ error: thinksOff }) : reply.code(503).send({ error: notRunning });
    const started = thinking.start(now());
    if ("already" in started) return reply.code(409).send(thinkAlready);
    app.log.info({ talk: { think: started.id } }, "thinking out loud has started on the phone");
    return reply.code(201).header("cache-control", "no-store").send(started);
  });

  app.post<{ Params: { thought: string; n: string } }>("/think/:thought/pieces/:n", { ...quiet, bodyLimit: mostTalkBytes + 1024 }, async (request, reply) => {
    if (!open(request, reply)) return reply;
    const key = keyOf(request, reply);
    if (key === null) return reply;
    if (!Buffer.isBuffer(request.body) || !/^[1-9]\d{0,2}$/.test(request.params.n)) return reply.code(415).send(thinkPieceShape);
    const added = thinking.add(request.params.thought, key, Number(request.params.n), request.body, now());
    if (added !== "done") return refused(reply, added);
    desk.wake();
    app.log.info({ talk: { think: request.params.thought, piece: Number(request.params.n), bytes: request.body.length } }, "a piece of thinking out loud is waiting for Jarvis");
    return reply.code(202).send({ done: true });
  });

  app.post<{ Params: { piece: string } }>("/think/pieces/:piece/heard", { ...quiet, bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(thinkForJarvis);
    const text = fieldsOf(request.body).text;
    if (typeof text !== "string" || text.length > mostPieceChars * 4) return reply.code(400).send({ error: "text must be what Jarvis heard in that piece, or empty when it was nothing" });
    const done = thinking.heard(request.params.piece, text, now());
    desk.wake();
    return did(reply, done);
  });

  app.post<{ Params: { piece: string } }>("/think/pieces/:piece/unheard", { ...quiet, bodyLimit: smallBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(thinkForJarvis);
    const done = thinking.unheard(request.params.piece, now());
    desk.wake();
    return did(reply, done);
  });

  app.post<Thought>("/think/:thought/sort", { bodyLimit: smallBody }, async (request, reply) => {
    if (!open(request, reply)) return reply;
    const key = keyOf(request, reply);
    if (key === null) return reply;
    const { pieces, leave } = fieldsOf(request.body);
    if (pieces !== undefined && (typeof pieces !== "number" || !Number.isInteger(pieces) || pieces < 0 || pieces > 999)) return reply.code(400).send({ error: "pieces must be how many pieces the phone made" });
    if (thinking.now(now())?.id === request.params.thought && desk.sorting(request.params.thought, now())) return reply.code(409).send({ error: thinkWaiting });
    const added = leave === true ? thinking.leave(request.params.thought, key, now()) : thinking.sort(request.params.thought, key, typeof pieces === "number" ? pieces : null, now());
    return added === "done" ? sort(request.params.thought, reply) : refused(reply, added);
  });

  app.post<Thought>("/think/:thought/sorted", { bodyLimit: sortedBody }, async (request, reply) => {
    if (!fromJarvis(request.caller)) return reply.code(403).send(thinkForJarvis);
    const why = shut();
    if (why !== null) return reply.code(why === "guest" ? 409 : 423).send({ ...(why === "guest" ? thinkGuest : thinkLocked), shut: why });
    const read = readSorted(request.body);
    if (read === null) return reply.code(400).send(thinkShape);
    return did(reply, thinking.sorted(request.params.thought, read.version, read.sorted, now()));
  });

  app.post<Thought>("/think/:thought/send", { bodyLimit: smallBody }, async (request, reply) => {
    if (!open(request, reply)) return reply;
    const key = keyOf(request, reply);
    if (key === null) return reply;
    const version = fieldsOf(request.body).version;
    if (typeof version !== "number" || !Number.isInteger(version)) return reply.code(400).send({ error: "version must be the number of the sorting that was on screen" });
    if (parts.save === undefined) return reply.code(404).send(thinkUploadsOff);
    try {
      const sent = await thinking.send(request.params.thought, key, version, parts.save, now());
      if ("refused" in sent) return refused(reply, sent.refused);
      app.log.info({ talk: { think: request.params.thought, sent: true } }, "thinking out loud went to the brain's inbox, on Phil's tap");
      return reply.send(sent);
    } catch {
      app.log.warn({ talk: { think: request.params.thought, sent: false } }, "thinking out loud couldn't be saved in the brain's inbox");
      return reply.code(500).send(thinkNotSaved);
    }
  });

  app.delete<Thought>("/think/:thought", async (request, reply) => {
    if (!philOnly(request, reply)) return reply;
    if (!thoughtPattern.test(request.params.thought) || !thinking.forget(request.params.thought)) return refused(reply, "gone");
    app.log.info({ talk: { think: request.params.thought, forgotten: true } }, "thinking out loud was thrown away");
    return reply.send({ done: true });
  });
}
