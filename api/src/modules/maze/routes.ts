import type { FastifyPluginAsync } from "fastify";
import { wallLocked } from "../wall/routes.js";
import { readSay, type Maze } from "./maze.js";

export const mazeWallRead = "GET /wall/maze";
export const mazeOff = { error: "The marble maze needs the wall in its new look" };
export const mazeShut = { error: "The marble maze isn't the page that's open" };
export const mazeNotForJarvis = { error: "The marble maze is played by hand, never with Jarvis's token" };
export const mazeAfterWrong = { error: "after must be -1 or a whole number, the seq of the last answer" };
export const mazeSayWrong = { error: "say must be start:<round> or done:<round>:<marble>:<ms>" };
export const mazeFull = { error: "Too many screens are watching the marble maze" };
export const mazeWaitMs = 1_000;
export const mostMazeWaiting = 8;

export const mazeRoutes: FastifyPluginAsync<{ maze?: Maze; locked?: () => boolean; waitMs?: number }> = async (app, options) => {
  const waitMs = options.waitMs ?? mazeWaitMs;
  const closing = new AbortController();
  let waiting = 0;
  app.addHook("onClose", async () => closing.abort());

  app.get<{ Querystring: { after?: string; say?: string; keys?: string } }>("/wall/maze", { logLevel: "warn" }, async (request, reply) => {
    const { maze } = options;
    if (maze === undefined) return reply.code(404).send(mazeOff);
    if (request.caller === "jarvis") return reply.code(403).send(mazeNotForJarvis);
    if (options.locked?.() === true) return reply.code(423).send(wallLocked);
    const { after = "-1", say, keys } = request.query;
    if (typeof after !== "string" || !/^(-1|\d{1,15})$/.test(after)) return reply.code(400).send(mazeAfterWrong);
    const said = say === undefined ? undefined : typeof say === "string" ? readSay(say) : null;
    if (said === null) return reply.code(400).send(mazeSayWrong);
    reply.header("cache-control", "no-store");
    if (!maze.up()) return reply.code(409).send(mazeShut);
    if (keys === "1") maze.keys();
    if (said !== undefined) maze.say(said);
    else if (waiting >= mostMazeWaiting) return reply.code(503).send(mazeFull);
    else {
      waiting++;
      try {
        const gone = new AbortController();
        reply.raw.once("close", () => gone.abort());
        await maze.waitForChange(Number(after), waitMs, AbortSignal.any([gone.signal, closing.signal]));
      } finally {
        waiting--;
      }
    }
    if (options.locked?.() === true) return reply.code(423).send(wallLocked);
    return maze.view();
  });
};
