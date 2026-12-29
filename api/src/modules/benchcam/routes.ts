import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { cleanJpeg } from "../notebook/jpeg.js";
import { fromOwnPage } from "../settings/flip.js";
import type { CameraDesk, LookRefused } from "./desk.js";
import { exactly, isObject, lookPattern, mutedWords, readAsk, readFailed, readLookHeader, readSeen, readStart, readWait } from "./read.js";
import type { AskReply, BenchNow, CircuitNow, LookPiece, LookTaken, SeenGone, WantedReply } from "./types.js";
import { lookCircuit } from "./walk-link.js";
import { cameraNotOn, endings, failures, lookBusy, lookDayFull, lookOff, noDrawing, noStepOpen, troubles } from "./words.js";

export const benchFrameRead = "GET /benchcam/frame";
export const mostFrameBytes = 400 * 1024;
export const mostLookBytes = 1536 * 1024;
export const lineWaitMs = 25_000;
export const lookNextWaitMs = 25_000;
export const sweepMs = 1_000;
export const hubPageMs = 60_000;
export const lookHeader = "bench-look";
export const sessionHeader = "benchcam-session";

export const benchFromPhone = { error: "Only the phone's own login, from the hub's own page, runs the bench camera: never Jarvis, the wall, Claude Code or the hub's token" };
export const benchPictures = { error: "The bench camera's picture is shown on the phone and the wall only: never to Jarvis, Claude Code or the hub's token" };
export const benchReaders = { error: "The bench is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const benchCircuitReaders = { error: "Only the phone's login reads the bench's circuit here" };
export const benchForJarvis = { error: "Only Jarvis, with his own token, does that on the bench" };
export const benchLooker = { error: "Only Jarvis, with his own token, takes a bench picture to look at and answers it: it's his Claude key that looks" };
export const benchAskers = { error: "Only Jarvis or the phone's own page asks the bench something" };
export const benchLocked = { error: "The hub's locked down, so the bench camera is off" };
export const benchGuest = { error: "The hub's in guest mode, so the bench camera is off until that's over" };
export const benchTaken = { error: "Another phone has the bench open. Take it over from here?", taken: true };
export const benchOff = { error: cameraNotOn };
export const benchCameraOff = { error: "The bench camera is switched off: set BENCH_CAMERA to on in api/.env", off: true };
export const startShape = { error: 'Send { mode: "board" or "piece" }, with take: true to take over from another phone' };
export const seenShape = { error: "Send exactly session, camera, trouble, board, rails, verdict, tapped and answer, in the bench's own words" };
export const askShape = { error: "Send { ask, said? }: ask as one of the bench's own words, and said in a few words" };
export const waitShape = { error: "Send { on: true or false }" };
export const nextShape = { error: "after is a whole number from 0, and muted is yes, no or unknown" };
export const notABenchPicture = { error: "Send one JPEG, image/jpeg, with nothing after its end" };
export const lookShape = { error: "Say what the picture is for in the bench-look header" };
export const lookAnswerShape = { error: "Send { answer } in the fixed shape, or { failed } as one of the fixed words" };
export const noSuchLook = { error: "There's no such picture waiting for an answer: each is answered once, within a minute and a half" };
export const lookNotTaken = { error: "That picture hasn't been taken yet, so it can't be answered" };
export const notYourBench = { error: "That isn't the phone that has the bench open" };

const lookRefusals: Readonly<Record<LookRefused, { code: number; error: string }>> = {
  off: { code: 404, error: lookOff },
  session: { code: 404, error: cameraNotOn },
  moved: { code: 409, error: "The step's moved on since that picture was taken" },
  once: { code: 409, error: "I can't tell from here, so check it against the drawing yourself and tap Done" },
  busy: { code: 409, error: lookBusy },
  day: { code: 429, error: lookDayFull },
  "no-jarvis": { code: 503, error: failures["no-jarvis"] },
  "no-board": { code: 409, error: troubles["no-board"] },
  "no-build": { code: 409, error: noStepOpen },
  "no-drawing": { code: 409, error: noDrawing },
};

export type BenchPieces = { context(guide: string, step: number, holding: boolean): Promise<LookPiece | null> };
export type CameraRouteOptions = {
  on: boolean;
  desk: CameraDesk;
  origins: readonly string[];
  jarvisToken: boolean;
  guest: () => boolean;
  locked: () => boolean;
  ownerOf: (request: FastifyRequest) => Promise<string>;
  openGuide: () => { guide: string; step: number } | null;
  pieces?: BenchPieces;
  buzz?: () => Promise<boolean>;
  ticked?: () => void;
  showWall?: () => void;
  wallShows?: () => boolean;
  now?: () => number;
};

export const cameraRoutes: FastifyPluginAsync<CameraRouteOptions> = async (app, options) => {
  const { desk } = options;
  const now = options.now ?? (() => Date.now());
  const closing = new AbortController();
  let pageReadAt: number | null = null;
  let buzzed: Promise<boolean> = Promise.resolve(false);

  const shut = (): { code: 409 | 423; words: { error: string } } | null => {
    if (options.locked()) {
      desk.end("locked", now());
      return { code: 423, words: benchLocked };
    }
    if (!options.guest()) return null;
    desk.end("guest", now());
    return { code: 409, words: benchGuest };
  };
  const tick = () => {
    if (!desk.open() || shut() === null) desk.sweep(now());
    options.ticked?.();
  };
  const sweeping = setInterval(tick, sweepMs);
  sweeping.unref();
  app.addHook("onClose", async () => {
    clearInterval(sweeping);
    closing.abort();
    desk.end("stopped", now());
  });
  app.addHook("onSend", async (_request, reply) => {
    reply.header("cache-control", "no-store");
  });
  app.addContentTypeParser("image/jpeg", { parseAs: "buffer", bodyLimit: mostLookBytes }, (_request, body, done) => done(null, body));

  const phone = (request: FastifyRequest) => request.caller === "login" && fromOwnPage(request.headers, options.origins, true);
  const his = (request: FastifyRequest) => request.caller === "jarvis" || (request.caller === "hub" && !options.jarvisToken);
  const gate = (allowed: (request: FastifyRequest) => boolean, words: { error: string }) => ({
    logLevel: "warn" as const,
    onRequest: async (request: FastifyRequest, reply: FastifyReply) => {
      if (!allowed(request)) return reply.code(403).send(words);
      if (!options.on) return reply.code(404).send(benchCameraOff);
      const no = shut();
      if (no !== null) return reply.code(no.code).send(no.words);
    },
  });
  const byPhone = gate(phone, benchFromPhone);
  const byEither = gate((request) => phone(request) || his(request), benchAskers);
  const byJarvis = gate(his, benchForJarvis);
  const byLooker = gate((request) => request.caller === "jarvis", benchLooker);

  async function waited(what: "line" | "look", ms: number, reply: FastifyReply): Promise<boolean> {
    const left = new AbortController();
    reply.raw.once("close", () => left.abort());
    await desk.waitFor(what, ms, AbortSignal.any([left.signal, closing.signal]));
    return !left.signal.aborted && !closing.signal.aborted;
  }

  app.get("/", gate((request) => request.caller === "login" || request.caller === "hub" || request.caller === "jarvis", benchReaders), async (request) => {
    const at = now();
    const state: BenchNow = desk.state(at);
    if (request.caller === "login") {
      pageReadAt = at;
      return { ...state, wanted: desk.wanted(at) };
    }
    return request.caller === "jarvis" ? { ...state, circuit: state.open ? lookCircuit(desk.circuit().circuit) : null } : state;
  });

  app.get("/circuit", gate((request) => request.caller === "login", benchCircuitReaders), async (): Promise<CircuitNow> => desk.circuit());


  app.post("/start", { ...byPhone, bodyLimit: 1024 }, async (request, reply) => {
    const asked = readStart(request.body);
    if (asked === null) return reply.code(400).send(startShape);
    const started = desk.start(asked.mode, await options.ownerOf(request), asked.take, now());
    if ("refused" in started) return reply.code(409).send(benchTaken);
    if (options.openGuide() !== null) options.showWall?.();
    app.log.info({ bench: { event: "started", mode: asked.mode } }, "the bench camera was started from the phone");
    return started;
  });

  app.post("/seen", { ...byPhone, bodyLimit: 4 * 1024 }, async (request, reply) => {
    const post = readSeen(request.body);
    if (post === null) return reply.code(400).send(seenShape);
    const answer = desk.seen(post, now());
    if (answer !== null) return answer;
    const ended = desk.endedWhy(post.session);
    return reply.code(404).send({ error: endings[ended], ended } satisfies SeenGone);
  });

  app.post("/stop", { ...byPhone, bodyLimit: 1024 }, async (request, reply) => {
    if (!desk.open()) return reply.code(404).send(benchOff);
    if (!desk.owns(await options.ownerOf(request))) return reply.code(409).send(notYourBench);
    if (exactly(request.body, ["session"]) && !desk.is(request.body.session)) return reply.code(404).send(benchOff);
    desk.stop(now());
    app.log.info({ bench: { event: "stopped" } }, "the bench camera was stopped from the phone");
    return reply.code(204).send();
  });

  app.put("/frame", { ...byPhone, bodyLimit: mostFrameBytes }, async (request, reply) => {
    if (!desk.open()) return reply.code(404).send(benchOff);
    if (!desk.owns(await options.ownerOf(request))) return reply.code(409).send(notYourBench);
    const from = request.headers[sessionHeader];
    if (from !== undefined && !desk.is(from)) return reply.code(404).send(benchOff);
    const clean = Buffer.isBuffer(request.body) ? cleanJpeg(request.body) : null;
    if (clean === null) return reply.code(415).send(notABenchPicture);
    return desk.keepFrame(clean.bytes, now()) ? reply.code(204).send() : reply.code(404).send(benchOff);
  });

  app.get("/frame", gate((request) => request.caller === "login" || request.caller === "wall", benchPictures), async (request, reply) => {
    const jpeg = request.caller === "wall" && options.wallShows?.() === false ? null : desk.frame(now());
    if (jpeg === null) return reply.code(404).send(benchOff);
    return reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(jpeg);
  });

  app.get<{ Querystring: { after?: string; muted?: string } }>("/next", byJarvis, async (request, reply) => {
    const { after: text, muted: mic = "unknown" } = request.query;
    if ((text !== undefined && !/^\d{1,12}$/.test(text)) || !Object.hasOwn(mutedWords, mic)) return reply.code(400).send(nextShape);
    const after = text === undefined ? null : Number(text);
    const muted = mutedWords[mic as keyof typeof mutedWords];
    const first = desk.lines(after, muted, now());
    if (after === null || first.lines.length > 0) return first;
    if (!(await waited("line", lineWaitMs, reply))) return reply.code(204).send();
    const no = shut();
    return no === null ? desk.lines(after, muted, now()) : reply.code(no.code).send(no.words);
  });

  app.post("/ask", { ...byEither, bodyLimit: 2 * 1024 }, async (request, reply) => {
    const asked = readAsk(request.body);
    if (asked === null) return reply.code(400).send(askShape);
    const waiting = desk.ask(asked.ask, asked.said, request.caller === "login" ? "phone" : "voice", now());
    if (waiting === null) return reply.code(404).send({ ...benchOff, say: cameraNotOn });
    const timer = setTimeout(tick, Math.max(0, waiting.until - now()) + 10);
    const answer: AskReply = await waiting.reply;
    clearTimeout(timer);
    const no = shut();
    return no === null ? answer : reply.code(no.code).send({ ...no.words, say: answer.say });
  });

  app.post("/wait", { ...byEither, bodyLimit: 1024 }, async (request, reply) => {
    const on = readWait(request.body);
    if (on === null) return reply.code(400).send(waitShape);
    const answer = desk.wait(on, request.caller === "login" ? "phone" : "voice", now());
    return answer ?? reply.code(404).send({ ...benchOff, say: cameraNotOn });
  });

  app.post("/wanted", { ...byJarvis, bodyLimit: 1024 }, async (_request, reply) => {
    const at = now();
    if (desk.open()) return reply.code(202).send({ asked: false, there: true } satisfies WantedReply);
    const there = pageReadAt !== null && Math.abs(at - pageReadAt) < hubPageMs;
    const fresh = !desk.wanted(at);
    desk.want(at);
    if (fresh || !(await buzzed)) buzzed = options.buzz?.() ?? Promise.resolve(false);
    return reply.code(202).send({ asked: (await buzzed) || there, there } satisfies WantedReply);
  });

  app.post("/look", { ...byPhone, bodyLimit: mostLookBytes }, async (request, reply) => {
    const post = readLookHeader(request.headers[lookHeader]);
    if (post === null) return reply.code(400).send(lookShape);
    if (desk.open() && !desk.owns(await options.ownerOf(request))) return reply.code(409).send(notYourBench);
    const clean = Buffer.isBuffer(request.body) ? cleanJpeg(request.body) : null;
    if (clean === null) return reply.code(415).send(notABenchPicture);
    const open = options.openGuide();
    const piece = open === null ? null : ((await options.pieces?.context(open.guide, open.step, post.ask === "part" || post.ask === "where").catch(() => null)) ?? null);
    const added = desk.look(post, { bytes: clean.bytes, width: clean.width, height: clean.height }, piece, now());
    if ("refused" in added) {
      const no = lookRefusals[added.refused];
      return reply.code(no.code).send({ error: no.error });
    }
    app.log.info({ bench: { event: "look", look: added.look, ask: post.ask, bytes: clean.bytes.length, width: clean.width, height: clean.height, dropped: clean.dropped, today: desk.held().today } }, "a bench picture is waiting for Jarvis");
    return reply.code(202).send(added);
  });

  app.get("/look/next", byLooker, async (_request, reply) => {
    let taken = desk.takeLook(now());
    if (taken === null) {
      if (!(await waited("look", lookNextWaitMs, reply))) return reply.code(204).send();
      const no = shut();
      if (no !== null) return reply.code(no.code).send(no.words);
      taken = desk.takeLook(now());
    }
    if (taken === null) return reply.code(204).send();
    app.log.info({ bench: { event: "look taken", look: taken.id, bytes: taken.bytes.length } }, "Jarvis took a bench picture to look at");
    const { ask, request, flat, since, piece } = taken.asked;
    return { look: taken.id, photo: taken.bytes.toString("base64"), width: taken.width, height: taken.height, mode: taken.mode, ask, request, step: taken.step, circuit: lookCircuit(taken.seen.circuit), flat, since, piece } satisfies LookTaken;
  });

  app.post<{ Params: { look: string } }>("/look/:look/answer", { ...byLooker, bodyLimit: 8 * 1024 }, async (request, reply) => {
    const { look } = request.params;
    if (!lookPattern.test(look)) return reply.code(404).send(noSuchLook);
    const body = request.body;
    const why = exactly(body, ["failed"]) ? readFailed(body.failed) : null;
    if (why === null && !exactly(body, ["answer"])) return reply.code(400).send(lookAnswerShape);
    const ended = why !== null ? desk.failLook(look, why, now()) : desk.answerLook(look, (body as { answer: unknown }).answer, now());
    if (ended === "unknown") return reply.code(404).send(noSuchLook);
    if (ended === "wrong state") return reply.code(409).send(lookNotTaken);
    app.log.info({ bench: { event: "look answered", look, ended: why ?? ended } }, "Jarvis answered a bench picture");
    return { done: true, kept: why === null && ended === "done" };
  });
};
