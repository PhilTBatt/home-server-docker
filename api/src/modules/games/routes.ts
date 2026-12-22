import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { codePattern, createGames, readAim, tickMs, type EndFacts, type Games } from "./games.js";

export const gamesOff = { error: "Games on the wall are switched off" };
export const gameOn = { error: "A game is being played: end it first" };
export const noGame = { error: "No game is waiting for players: start one from the hub's own phone first" };
export const wrongCode = { error: "That isn't the code on the wall. Check it and try again." };
export const codeDropped = { error: "Too many wrong codes, so the wall shows a new one" };
export const seatsFull = { error: "Both seats are taken" };
export const notPlaying = { error: "This phone isn't in a game: the game has ended, or it hasn't joined" };
export const tooManyAims = { error: "Too many moves: at most 60 a second" };
export const aimWrong = { error: "An aim must be exactly { seq, y }: seq a whole number from 0, y a number from -1 to 1" };
export const codeWrong = { error: "code must be the 6 digits on the wall" };
export const joinNeedsJson = { error: "Join with a JSON body, application/json" };
export const plainHttpGame = { error: "Join at https://hub.home: with LOGIN_GUARD on, games over plain http are refused" };
export const tooManyReaders = { error: "Too many screens are waiting for the game: try again in a second" };
export const afterWrong = { error: "after must be -1 or a whole number, the seq of the last answer" };
export const seatCookie = "game_seat";
export const seatCookieSeconds = 60 * 60;
export const gameOpenRoutes = new Set(["POST /games/pong/join", "GET /games/pong/me", "POST /games/pong/aim", "POST /games/pong/leave"]);
export const gameWallRead = "GET /wall/pong";
export const nextWaitMs = 20_000;
export const mostWaiting = 4;
export const aimBodyLimit = 128;
export const joinBodyLimit = 256;
export const leaveBodyLimit = 128;

const quiet = { logLevel: "warn" as const };

export type GamesOptions = { on: boolean; guard?: boolean; makeGames?: (onEnd: (facts: EndFacts) => void) => Games; now?: () => number; waitMs?: number; tickMs?: number };

export const games: FastifyPluginAsync<GamesOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const waitMs = options.waitMs ?? nextWaitMs;
  const every = options.tickMs ?? tickMs;
  const closing = new AbortController();
  let timer: ReturnType<typeof setInterval> | null = null;
  let waiting = 0;
  const told = (facts: EndFacts) => app.log.info({ games: { ended: facts.ended, left: facts.left, right: facts.right, seconds: facts.seconds, joined: facts.tally.joined, wrong: facts.tally.wrong, aims: facts.tally.aims, stale: facts.tally.stale, refused: facts.tally.refused } }, "a game of pong ended");
  const kept = options.makeGames?.(told) ?? createGames({ onEnd: told });

  const stopTimer = () => {
    if (timer !== null) clearInterval(timer);
    timer = null;
  };
  const keepTicking = () => {
    if (timer !== null || !kept.running()) return;
    timer = setInterval(() => {
      kept.tick(now());
      if (!kept.running()) stopTimer();
    }, every);
    timer.unref?.();
  };

  app.addHook("onClose", async () => {
    stopTimer();
    closing.abort();
    kept.close();
  });

  app.addHook("onRequest", async (_request, reply) => {
    if (!options.on) return reply.code(404).send(gamesOff);
  });

  const plainRefused = (request: FastifyRequest) => options.guard === true && request.protocol !== "https";
  const cookieFlags = { httpOnly: true, secure: options.guard === true ? true : ("auto" as const), sameSite: "strict" as const, path: "/" };
  const heldBy = (request: FastifyRequest): string | undefined => request.cookies[seatCookie];
  const shutOut = (reply: FastifyReply) => {
    reply.clearCookie(seatCookie, { path: "/", secure: cookieFlags.secure });
    return reply.code(401).header("cache-control", "no-store").send(notPlaying);
  };

  app.post("/games/pong", async (_request, reply) => {
    const started = kept.start(now());
    if (started === "playing") return reply.code(409).send(gameOn);
    keepTicking();
    if (!started.again) app.log.info({ games: { started: true } }, "a game of pong is waiting for two players");
    return reply.code(started.again ? 200 : 201).header("cache-control", "no-store").send({ code: started.code, seconds: started.seconds });
  });

  app.get("/games/pong", quiet, async (_request, reply) => reply.header("cache-control", "no-store").send(kept.view(now())));

  app.delete("/games/pong", async (_request, reply) => {
    const stopped = kept.stop(now());
    keepTicking();
    return reply.header("cache-control", "no-store").send({ stopped });
  });

  app.post("/games/pong/join", { bodyLimit: joinBodyLimit }, async (request, reply) => {
    if (plainRefused(request)) return reply.code(403).send(plainHttpGame);
    if (!/^application\/json(;|$)/.test(request.headers["content-type"] ?? "")) return reply.code(415).send(joinNeedsJson);
    const body = request.body;
    const code = typeof body === "object" && body !== null && !Array.isArray(body) && Object.keys(body).length === 1 ? (body as Record<string, unknown>).code : undefined;
    if (typeof code !== "string" || !codePattern.test(code)) return reply.code(400).send(codeWrong);
    const joined = kept.join(code, heldBy(request), now());
    reply.header("cache-control", "no-store");
    if (joined === "none") return reply.code(409).send(noGame);
    if (joined === "full") return reply.code(409).send(seatsFull);
    if (joined === "wrong" || joined === "dropped") {
      app.log.warn({ games: { refused: joined === "wrong" ? "wrong code" : "too many wrong codes" } }, "a phone gave a wrong game code");
      return reply.code(403).send(joined === "wrong" ? wrongCode : codeDropped);
    }
    keepTicking();
    reply.setCookie(seatCookie, joined.token, { ...cookieFlags, maxAge: seatCookieSeconds });
    if (!joined.again) app.log.info({ games: { joined: joined.seat } }, "a phone took a seat in the game");
    return { seat: joined.seat };
  });

  app.get("/games/pong/me", quiet, async (request, reply) => {
    if (plainRefused(request)) return reply.code(403).send(plainHttpGame);
    const held = heldBy(request);
    const seen = held === undefined ? null : kept.me(held, now());
    if (seen === null) return shutOut(reply);
    return reply.header("cache-control", "no-store").send(seen);
  });

  app.post("/games/pong/aim", { ...quiet, bodyLimit: aimBodyLimit }, async (request, reply) => {
    if (plainRefused(request)) return reply.code(403).send(plainHttpGame);
    const held = heldBy(request);
    if (held === undefined || kept.seatOf(held) === null) return shutOut(reply);
    const aim = readAim(request.body);
    if (aim === null) return reply.code(400).send(aimWrong);
    const taken = kept.aim(held, aim, now());
    if (taken === null) return shutOut(reply);
    if (taken === "busy") return reply.code(429).send(tooManyAims);
    return reply.header("cache-control", "no-store").send({ kept: taken.kept, ...taken.view });
  });

  app.post("/games/pong/leave", { bodyLimit: leaveBodyLimit }, async (request, reply) => {
    const held = heldBy(request);
    const left = held !== undefined && kept.leave(held, now());
    reply.clearCookie(seatCookie, { path: "/", secure: cookieFlags.secure });
    return reply.header("cache-control", "no-store").send({ left });
  });

  app.get<{ Querystring: { after?: string } }>("/wall/pong", quiet, async (request, reply) => {
    const after = request.query.after ?? "-1";
    if (typeof after !== "string" || !/^(-1|\d{1,15})$/.test(after)) return reply.code(400).send(afterWrong);
    const seen = Number(after);
    if (waiting >= mostWaiting && kept.seq() === seen) return reply.code(429).header("cache-control", "no-store").send(tooManyReaders);
    if (waiting < mostWaiting) {
      waiting++;
      try {
        const gone = new AbortController();
        reply.raw.once("close", () => gone.abort());
        const signal = AbortSignal.any([gone.signal, closing.signal]);
        const started = Date.now();
        while (!signal.aborted && kept.seq() === seen && Date.now() - started < waitMs) {
          await kept.waitForChange(seen, waitMs - (Date.now() - started), signal);
        }
      } finally {
        waiting--;
      }
    }
    return reply.header("cache-control", "no-store").send(kept.view(now()));
  });
};
