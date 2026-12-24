import type { FastifyPluginAsync } from "fastify";
import { GoogleProblem } from "./auth.js";
import { countsOnly, subjectsOnly, type Mail } from "./gmail.js";

export const mailOff = { error: "Gmail is switched off: set GMAIL to on in api/.env" };

export const mailForPhone = { error: "With EMAIL_READER on, who wrote and what about is only for the phone's own login: never Jarvis, Claude Code or any other token" };
export const mailLocked = { error: "The hub's locked down, so no email is shown until that's undone" };
export const mailGuest = { error: "The hub's in guest mode, so no email is shown until that's off" };

export type MailRouteOptions = { mail?: Mail; reader?: { guest(): boolean; locked(): boolean } };

export const mail: FastifyPluginAsync<MailRouteOptions> = async (app, options) => {
  const { reader } = options;
  app.addHook("onRequest", async (_request, reply) => {
    if (options.mail === undefined) return reply.code(404).send(mailOff);
  });

  const read = async (shape: "all" | "subjects") => {
    const got = await (options.mail as Mail).read();
    return shape === "all" ? got : reader === undefined ? subjectsOnly(got) : countsOnly(got);
  };

  for (const [url, shape] of [["/", "all"], ["/subjects", "subjects"]] as const) {
    app.get(url, async (request, reply) => {
      const shut = () => (reader === undefined ? null : reader.locked() ? { code: 423, why: mailLocked } : reader.guest() ? { code: 409, why: mailGuest } : null);
      if (reader !== undefined && shape === "all" && request.caller !== "login") return reply.code(403).send(mailForPhone);
      const before = shut();
      if (before !== null) return reply.code(before.code).send(before.why);
      try {
        const got = await read(shape);
        const after = shut();
        if (after !== null) return reply.code(after.code).send(after.why);
        return reply.header("cache-control", "no-store").send(got);
      } catch (error) {
        if (error instanceof GoogleProblem) return reply.code(error.status).send({ error: error.message });
        return reply.code(500).send({ error: "Something went wrong talking to Google" });
      }
    });
  }
};
