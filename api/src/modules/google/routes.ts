import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { phoneTap } from "../printer/routes.js";
import { GoogleProblem, readLabel, type GoogleAuth } from "./auth.js";
import { plainEvent, readDaysAsked, type Calendar } from "./calendar.js";
import { googleAccountIds, type GoogleAccountId } from "./settings.js";

export const googleOff = { error: "Google sign-in is switched off: set GOOGLE_CALENDAR, GMAIL or LIBRARY_YOUTUBE_SUBS to on in api/.env" };
export const googleFromPage = { error: "Signing in to Google and out again is only done on the hub's own Google page, on a phone or laptop that's logged in, never with a token" };
export const googleGuest = { error: "Google sign-in is refused while the hub is in guest mode: switch guest mode off first" };

export function alreadySignedIn(id: GoogleAccountId): { error: string } {
  return { error: `The ${id === "a" ? "first" : "second"} Google account is already signed in: sign it out first, which asks Google to cancel its old sign-in, then sign in again` };
}
export const calendarOff = { error: "The calendar is switched off: set GOOGLE_CALENDAR to on in api/.env" };

async function answer(reply: FastifyReply, work: () => Promise<unknown>): Promise<unknown> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof GoogleProblem) return reply.code(error.status).send({ error: error.message });
    return reply.code(500).send({ error: "Something went wrong talking to Google" });
  }
}

const account = { type: "string", enum: [...googleAccountIds] };

export const google: FastifyPluginAsync<{ auth?: GoogleAuth; origins: readonly string[]; guest?: () => boolean; sessionOf?: (request: FastifyRequest) => Promise<string> }> = async (app, options) => {
  app.addHook("onRequest", async (request, reply) => {
    if (options.auth === undefined) return reply.code(404).send(googleOff);
    if (request.method === "POST" && !phoneTap(request, options.origins)) return reply.code(403).send(googleFromPage);
    if (request.method === "POST" && (request.routeOptions.url?.endsWith("/sign-in") || request.routeOptions.url?.endsWith("/callback")) && options.guest?.() === true) return reply.code(403).send(googleGuest);
  });

  const use = () => options.auth as GoogleAuth;
  const sessionOf = async (request: FastifyRequest) => (options.sessionOf === undefined ? "" : options.sessionOf(request));

  app.get("/accounts", async (_request, reply) => answer(reply, async () => reply.header("cache-control", "no-store").send(await use().status())));

  app.post<{ Body: { account: GoogleAccountId; label?: string } }>(
    "/sign-in",
    { schema: { body: { type: "object", additionalProperties: false, required: ["account"], properties: { account, label: { type: "string", maxLength: 40 } } } } },
    async (request, reply) =>
      answer(reply, async () => {
        const label = readLabel(request.body.label);
        if (label === undefined) return reply.code(400).send({ error: "label must be up to 20 letters, digits, spaces, dashes or apostrophes, like Home or Work" });
        if ((await use().status()).accounts.some((one) => one.id === request.body.account && one.signedIn)) return reply.code(409).send(alreadySignedIn(request.body.account));
        return use().startSignIn(request.body.account, label, await sessionOf(request));
      }),
  );

  app.post<{ Body: { code?: string; state: string; error?: string } }>(
    "/callback",
    {
      schema: {
        body: {
          type: "object",
          additionalProperties: false,
          required: ["state"],
          properties: {
            code: { type: "string", minLength: 1, maxLength: 2000, pattern: "^[\\x21-\\x7E]+$" },
            state: { type: "string", minLength: 1, maxLength: 200, pattern: "^[A-Za-z0-9_-]+$" },
            error: { type: "string", minLength: 1, maxLength: 100 },
          },
        },
      },
      logLevel: "warn",
    },
    async (request, reply) => answer(reply, async () => use().finishSignIn(request.body, await sessionOf(request))),
  );

  app.post<{ Body: { account: GoogleAccountId } }>(
    "/sign-out",
    { schema: { body: { type: "object", additionalProperties: false, required: ["account"], properties: { account } } } },
    async (request, reply) => answer(reply, () => use().signOut(request.body.account)),
  );
};

export const calendar: FastifyPluginAsync<{ calendar?: Calendar }> = async (app, options) => {
  app.get<{ Querystring: { days?: string } }>("/", async (request, reply) => {
    if (options.calendar === undefined) return reply.code(404).send(calendarOff);
    const given: unknown = request.query.days;
    const days = given === undefined || typeof given === "string" ? readDaysAsked(given) : null;
    if (days === null) return reply.code(400).send({ error: "days must be a whole number from 1 to 7" });
    const reader = options.calendar;
    return answer(reply, async () => {
      const read = await reader.read(days);
      return reply.header("cache-control", "no-store").send({ ...read, days: read.days.map((day) => ({ ...day, events: day.events.map(plainEvent) })) });
    });
  });
};
