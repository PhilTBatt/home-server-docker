import type { FastifyPluginAsync } from "fastify";
import type { Config } from "../../config.js";
import { isAuthorized } from "../../token.js";
import type { Tally } from "../wall/security.js";
import { idPattern, sessionCookie, SessionsNotSaved, type LoginSessions } from "./sessions.js";

type LoginBody = {
  token: string;
};

type AuthOptions = Pick<Config, "apiToken"> & {
  guard?: boolean;
  now?: () => number;
  tally?: Tally;
  sessions?: LoginSessions;
};

const loginSchema = {
  body: {
    type: "object",
    required: ["token"],
    properties: {
      token: { type: "string", minLength: 1, maxLength: 200 },
    },
  },
};

export const loginBodyLimit = 1024;
export const logoutBodyLimit = 256;
export const mostWrongLogins = 10;
export const wrongLoginWindowMs = 60_000;
export const plainHttpRefused = { error: "Log in at https://hub.home: with LOGIN_GUARD on, logins over plain http are refused" };
export const sessionsOff = { error: "Logins per device are switched off: set LOGIN_SESSIONS to on in api/.env" };
export const sessionsAmbiguous = { error: "More than one login starts with that id, so none was logged out" };
export const sessionsReaders = { error: "Logins are listed and ended from the phone or with the hub's token, never with Jarvis's" };
export const sessionUnknown = { error: "No login has that id" };
const cookieLife = 60 * 60 * 24 * 60;

export function loginCookieFlags(guard: boolean) {
  return { httpOnly: true, secure: guard ? true : ("auto" as const), sameSite: "strict" as const, path: "/", maxAge: cookieLife };
}

export function clearCookieFlags(guard: boolean) {
  return { path: "/", secure: guard ? true : ("auto" as const) };
}
const sessionParams = {
  params: {
    type: "object",
    required: ["id"],
    properties: { id: { type: "string", pattern: idPattern.source } },
  },
};

export const tooManyWrong = { error: "Too many wrong tokens in the last minute, so logins are paused: try again in a minute" };

export const auth: FastifyPluginAsync<AuthOptions> = async (app, options) => {
  const guard = options.guard === true;
  const now = options.now ?? (() => Date.now());
  const wrong: number[] = [];
  const sessions = options.sessions;
  const cookieFlags = loginCookieFlags(guard);
  const clearFlags = clearCookieFlags(guard);

  app.post<{ Body: LoginBody }>("/login", { schema: loginSchema, bodyLimit: loginBodyLimit }, async (request, reply) => {
    if (guard) {
      if (request.protocol !== "https") {
        app.log.warn({ login: { refused: "plain http" } }, "a login was refused: it came over plain http");
        return reply.code(403).send(plainHttpRefused);
      }
      const at = now();
      while (wrong.length > 0 && at - wrong[0] >= wrongLoginWindowMs) wrong.shift();
      if (wrong.length >= mostWrongLogins) {
        app.log.warn({ login: { refused: "paused", wrongInLastMinute: wrong.length } }, "a login was refused: logins are paused after too many wrong tokens");
        return reply.code(429).send(tooManyWrong);
      }
    }
    if (!isAuthorized(request.body.token, options.apiToken)) {
      options.tally?.add("login", new Date(now()));
      if (guard) {
        wrong.push(now());
        app.log.warn({ login: { refused: "wrong token", wrongInLastMinute: wrong.length } }, "a login was refused: wrong token");
      }
      return reply.code(401).send({ error: "Unauthorized" });
    }
    if (sessions !== undefined) {
      const before = await sessions.keyOf(request.cookies[sessionCookie]);
      let id: string;
      try {
        id = await sessions.create(request.headers["user-agent"]);
      } catch (error) {
        if (error instanceof SessionsNotSaved) return reply.code(500).send({ error: error.message });
        throw error;
      }
      if (before !== null) await sessions.removeKey(before).catch(() => undefined);
      reply.setCookie(sessionCookie, id, cookieFlags);
      reply.clearCookie("hub_token", clearFlags);
      return { status: "logged in" };
    }
    reply.setCookie("hub_token", request.body.token, cookieFlags);
    return { status: "logged in" };
  });

  app.post("/logout", { bodyLimit: logoutBodyLimit }, async (request, reply) => {
    const key = sessions === undefined ? null : await sessions.keyOf(request.cookies[sessionCookie]);
    if (sessions !== undefined) reply.clearCookie(sessionCookie, clearFlags);
    reply.clearCookie("hub_token", clearFlags);
    try {
      if (key !== null) await sessions?.removeKey(key);
    } catch (error) {
      if (error instanceof SessionsNotSaved) return reply.code(500).send({ error: error.message });
      throw error;
    }
    return { status: "logged out" };
  });

  app.get("/sessions", async (request, reply) => {
    if (sessions === undefined) return reply.code(404).send(sessionsOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(sessionsReaders);
    const key = await sessions.keyOf(request.cookies[sessionCookie]);
    reply.header("cache-control", "no-store");
    return { sessions: await sessions.list(key) };
  });

  app.delete<{ Params: { id: string } }>("/sessions/:id", { schema: sessionParams }, async (request, reply) => {
    if (sessions === undefined) return reply.code(404).send(sessionsOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(sessionsReaders);
    const current = await sessions.keyOf(request.cookies[sessionCookie]);
    let removal: Awaited<ReturnType<LoginSessions["remove"]>>;
    try {
      removal = await sessions.remove(request.params.id);
    } catch (error) {
      if (error instanceof SessionsNotSaved) return reply.code(500).send({ error: error.message });
      throw error;
    }
    if (removal.result === "unknown") return reply.code(404).send(sessionUnknown);
    if (removal.result === "ambiguous") return reply.code(409).send(sessionsAmbiguous);
    if (current !== null && removal.key === current) reply.clearCookie(sessionCookie, clearFlags);
    return { status: "logged out", id: request.params.id };
  });

  app.post("/sessions/others", async (request, reply) => {
    if (sessions === undefined) return reply.code(404).send(sessionsOff);
    if (request.caller !== "hub" && request.caller !== "login") return reply.code(403).send(sessionsReaders);
    const current = await sessions.keyOf(request.cookies[sessionCookie]);
    try {
      return { status: "logged out", count: await sessions.removeOthers(current) };
    } catch (error) {
      if (error instanceof SessionsNotSaved) return reply.code(500).send({ error: error.message });
      throw error;
    }
  });
};
