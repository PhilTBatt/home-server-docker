import type { FastifyPluginAsync } from "fastify";
import type { ScreensPage } from "./screens.js";

export const screensOff = { error: "Screen profiles are switched off (SCREEN_PROFILES)" };

export const screensRoute: FastifyPluginAsync<{ page?: () => ScreensPage }> = async (app, options) => {
  const page = options.page;
  if (page !== undefined) {
    const first = page();
    app.log.info({ screens: { profiles: first.screens.length, tvs: first.screens.filter((one) => one.kind === "tv").length, projectors: first.screens.filter((one) => one.kind === "projector").length, calm: first.screens.filter((one) => one.calm !== "lively").length } }, "screens: profiles read");
  }
  app.get("/", async (_request, reply) => {
    if (page === undefined) return reply.code(404).send(screensOff);
    const started = performance.now();
    const read = page();
    app.log.info({ screens: { read: read.screens.length, paired: read.screens.filter((one) => one.paired === true).length, ms: Math.round(performance.now() - started) } }, "screens: read");
    return read;
  });
};
