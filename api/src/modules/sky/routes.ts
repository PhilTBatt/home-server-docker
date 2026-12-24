import type { FastifyPluginAsync } from "fastify";
import { within } from "../planes/feed.js";
import type { Sky } from "./sky.js";
import type { SpaceStation, StationView } from "./station.js";

export const skyOff = { error: "The night sky is switched off: it needs WALL_TOKEN, FORECAST_LATITUDE and FORECAST_LONGITUDE in api/.env" };

const quiet = { logLevel: "warn" as const };

export const stationWaitMs = 4_000;

export function stationSaid(view: StationView | null): { next: Omit<NonNullable<StationView["pass"]>, "path" | "facing"> | null } | null {
  if (view === null) return null;
  if (view.pass === null) return { next: null };
  const { starts, ends, minutes, from, to, highest, bright } = view.pass;
  return { next: { starts, ends, minutes, from, to, highest, bright } };
}

export const sky: FastifyPluginAsync<{ sky?: Sky; station?: SpaceStation }> = async (app, options) => {
  app.get("/", async (_request, reply) => {
    if (options.sky === undefined) return reply.code(404).send(skyOff);
    const summary = options.sky.summary();
    if (options.station === undefined) return reply.header("cache-control", "no-store").send(summary);
    const view = await within(options.station.ready(Date.parse(summary.at)), stationWaitMs);
    return reply.header("cache-control", "no-store").send({ ...summary, spaceStation: stationSaid(view) });
  });
};

export const skyWall: FastifyPluginAsync<{ sky?: Sky }> = async (app, options) => {
  app.get("/", quiet, async (_request, reply) => {
    if (options.sky === undefined) return reply.code(404).send(skyOff);
    return reply.header("cache-control", "no-store").send(options.sky.page());
  });
};
