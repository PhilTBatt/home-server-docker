import type { FastifyPluginAsync } from "fastify";
import { CountdownFileBad, countdownName, idPattern, nameMost, realDate, type CountdownAsk, type Countdowns } from "./countdowns.js";

export const countdownsOff = { error: "Countdowns are switched off: set COUNTDOWNS to on in api/.env" };
export const countdownShape = { error: `Send { name, date: YYYY-MM-DD } or { name, day: 1 to 31, month: 1 to 12 or left out }, name 1 to ${nameMost} characters` };
export const countdownBadName = { error: `name must be 1 to ${nameMost} characters once hidden characters are taken out` };
export const countdownNotSaved = { error: "The countdowns couldn't be saved" };
export const countdownFileBad = { error: "The countdowns' file can't be read, so nothing is set or cancelled until /data/countdowns.json is fixed or removed" };
export const countdownBadId = { error: "id must be a countdown's id from GET /countdowns" };
export const countdownMissing = { error: "No countdown with that id" };

function whole(value: unknown, lowest: number, highest: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= lowest && value <= highest;
}

export function readCountdownAsk(body: unknown): CountdownAsk | { refused: { error: string } } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { refused: countdownShape };
  const fields = body as Record<string, unknown>;
  const keys = Object.keys(fields).sort().join(",");
  if (!["date,name", "day,name", "day,month,name"].includes(keys)) return { refused: countdownShape };
  const name = countdownName(fields.name);
  if (name === null) return { refused: countdownBadName };
  if (keys === "date,name") return realDate(fields.date) ? { name, date: fields.date } : { refused: countdownShape };
  if (!whole(fields.day, 1, 31)) return { refused: countdownShape };
  if (fields.month === undefined || fields.month === null) return { name, day: fields.day, month: null };
  return whole(fields.month, 1, 12) ? { name, day: fields.day, month: fields.month } : { refused: countdownShape };
}

export const countdownRoutes: FastifyPluginAsync<{ countdowns?: Countdowns; now?: () => Date }> = async (app, options) => {
  const now = options.now ?? (() => new Date());

  app.get("/", async (_request, reply) => {
    if (options.countdowns === undefined) return reply.code(404).send(countdownsOff);
    return reply.header("cache-control", "no-store").send(await options.countdowns.view(now()));
  });

  app.post("/", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.countdowns === undefined) return reply.code(404).send(countdownsOff);
    const asked = readCountdownAsk(request.body);
    if ("refused" in asked) return reply.code(400).send(asked.refused);
    let done;
    try {
      done = await options.countdowns.add(asked, now());
    } catch (error) {
      if (error instanceof CountdownFileBad) return reply.code(409).send(countdownFileBad);
      app.log.warn({ countdowns: { event: "not saved" } }, "a countdown couldn't be saved");
      return reply.code(500).send(countdownNotSaved);
    }
    if ("refused" in done) return reply.code(409).send({ error: done.refused });
    return reply.code(done.set ? 201 : 200).send(done);
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (options.countdowns === undefined) return reply.code(404).send(countdownsOff);
    if (!idPattern.test(request.params.id)) return reply.code(400).send(countdownBadId);
    let gone;
    try {
      gone = await options.countdowns.cancel(request.params.id, now());
    } catch (error) {
      if (error instanceof CountdownFileBad) return reply.code(409).send(countdownFileBad);
      app.log.warn({ countdowns: { event: "not saved" } }, "a countdown couldn't be cancelled");
      return reply.code(500).send(countdownNotSaved);
    }
    if (gone === null) return reply.code(404).send(countdownMissing);
    return { cancelled: gone };
  });
};
