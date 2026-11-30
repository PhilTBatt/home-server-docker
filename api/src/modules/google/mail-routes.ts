import type { FastifyPluginAsync } from "fastify";
import { GoogleProblem } from "./auth.js";
import { subjectsOnly, type Mail } from "./gmail.js";

export const mailOff = { error: "Gmail is switched off: set GMAIL to on in api/.env" };

export const mail: FastifyPluginAsync<{ mail?: Mail }> = async (app, options) => {
  app.addHook("onRequest", async (_request, reply) => {
    if (options.mail === undefined) return reply.code(404).send(mailOff);
  });

  const read = async (shape: "all" | "subjects") => {
    const got = await (options.mail as Mail).read();
    return shape === "all" ? got : subjectsOnly(got);
  };

  for (const [url, shape] of [["/", "all"], ["/subjects", "subjects"]] as const) {
    app.get(url, async (_request, reply) => {
      try {
        return reply.header("cache-control", "no-store").send(await read(shape));
      } catch (error) {
        if (error instanceof GoogleProblem) return reply.code(error.status).send({ error: error.message });
        return reply.code(500).send({ error: "Something went wrong talking to Google" });
      }
    });
  }
};
