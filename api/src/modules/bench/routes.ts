import type { FastifyPluginAsync } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import type { ViewStep } from "../modellibrary/view.js";
import { benchKinds, type BenchDesk } from "./bench.js";
import { lookWaitMs, mostWaiting, readLook, type BenchLook } from "./look.js";
import { ofModel, type BenchKind } from "./types.js";

export type BenchBy = "phone" | "jarvis" | "words";
export type Opened = "opened" | "private" | "binned" | "off";
export const benchLookRead = "GET /wall/bench/look";
export const benchLocked = { error: "The hub's locked down, so the workbench is put away until that's undone" };
export const benchGuest = { error: "The hub's in guest mode, so only a walk-through or a case can go on the workbench" };
export const benchLookGuest = { error: "The hub's in guest mode, so the workbench isn't turned until that's off" };
export const benchShowShape = { error: `Send { what, id }: what ${benchKinds.join(", ")}, id the thing's own id, or null for the one that's open` };
export const benchMissing = { error: "There's nothing like that to put on the workbench" };
export const benchUnread = { error: "Your saved file for that can't be read just now, so it can't go on the workbench" };
export const benchWalking = { error: "A walk-through is open on the workbench. Stop that first, then try again" };
export const benchOwnPage = { error: "Only your phone's own page turns the workbench freely; anything else sends { step }" };
export const benchNotUp = { error: "The wall isn't showing the workbench, so there's nothing to turn" };
export const benchFlat = { error: "That's a picture, so it doesn't turn" };
export const benchNotForJarvis = { error: "A model's names are words from outside the house, so what's on the workbench now goes to the phone and the wall, never to Jarvis's token" };
export const benchLooksBusy = { error: "Too many turns: at most 30 a second" };
export const benchAfterWrong = { error: "after must be -1 or a whole number, the rev of the last answer" };
export const benchSays: Readonly<Record<Opened, string>> = { opened: "It's on the wall.", private: "It's ready, but the workbench is private while guests are here.", binned: "It's ready, but you've put the workbench page away.", off: "It's ready. The wall is switched off." };

const quiet = { logLevel: "warn" as const };
const idPattern = /^[a-z0-9-]{1,40}$/;

export type BenchRouteOptions = { bench: BenchDesk; look: BenchLook; guest: () => boolean; locked: () => boolean; origins: readonly string[]; openWall?: (by: BenchBy) => Exclude<Opened, "off">; pageUp: () => boolean; turnModel?: (step: ViewStep) => Promise<number>; now?: () => number; waitMs?: number };

export function readShow(body: unknown): { what: BenchKind; id: string | null } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const { what, id = null, ...others } = body as Record<string, unknown>;
  if (Object.keys(others).length > 0 || typeof what !== "string" || !(benchKinds as readonly string[]).includes(what)) return null;
  return id === null || (typeof id === "string" && idPattern.test(id)) ? { what: what as BenchKind, id } : null;
}

export const benchRoutes: FastifyPluginAsync<BenchRouteOptions> = async (app, options) => {
  const { bench, look } = options;
  const now = options.now ?? (() => Date.now());

  app.get("/", quiet, async (request, reply) => {
    if (options.locked()) return reply.code(423).send(benchLocked);
    const { rev: _rev, key: _key, ...turned } = look.view();
    const up = await bench.view(options.guest());
    if (request.caller === "jarvis" && (up.what === "model" || up.what === "picture" || ofModel(up))) return reply.code(403).send(benchNotForJarvis);
    return reply.header("cache-control", "no-store").send({ ...up, look: turned });
  });

  app.post("/show", { bodyLimit: 256 }, async (request, reply) => {
    if (options.locked()) return reply.code(423).send(benchLocked);
    const asked = readShow(request.body);
    if (asked === null) return reply.code(400).send(benchShowShape);
    const open = asked.what === "walk" || asked.what === "case";
    if (options.guest() && !(open && request.caller === "login")) return reply.code(409).send(benchGuest);
    const shown = await bench.showOnBench(asked.what, asked.id);
    if (shown === "locked") return reply.code(423).send(benchLocked);
    if (shown === "missing") return reply.code(404).send(benchMissing);
    if (shown === "unread") return reply.code(409).send(benchUnread);
    if (shown === "walking") return reply.code(409).send(benchWalking);
    look.reset();
    const wall = options.openWall?.(request.caller === "jarvis" ? "jarvis" : "phone") ?? "off";
    return { shown: true, wall, say: benchSays[wall] };
  });

  app.post("/look", { ...quiet, bodyLimit: 256 }, async (request, reply) => {
    if (options.locked()) return reply.code(423).send(benchLocked);
    if (options.guest()) return reply.code(409).send(benchLookGuest);
    const asked = readLook(request.body);
    if ("refused" in asked) return reply.code(400).send({ error: asked.refused });
    if (!("step" in asked) && (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true))) return reply.code(403).send(benchOwnPage);
    if ("step" in asked && !options.pageUp()) return reply.code(409).send(benchNotUp);
    if (bench.up() === "picture" && (await bench.view(false)).what === "picture") return reply.code(409).send(benchFlat);
    if ("seq" in asked) {
      const taken = look.turn(asked, now());
      return taken === "busy" ? reply.code(429).send(benchLooksBusy) : taken;
    }
    if ("reset" in asked) {
      look.reset();
      return { rev: look.view().rev, kept: true };
    }
    const plates = (await options.turnModel?.(asked.step)) ?? 0;
    if (asked.step !== "plate") look.step(asked.step);
    return { rev: look.view().rev, kept: true, plates };
  });
};

export const benchLookRoute: FastifyPluginAsync<{ look: BenchLook; thing?: BenchLook; locked: () => boolean; waitMs?: number }> = async (app, options) => {
  const closing = new AbortController();
  let waiting = 0;
  app.addHook("onClose", async () => closing.abort());

  app.get<{ Querystring: { after?: string; of?: string } }>("/", quiet, async (request, reply) => {
    if (options.locked()) return reply.code(423).send(benchLocked);
    const after = request.query.after ?? "-1";
    const look = request.query.of === "thing" ? (options.thing ?? options.look) : options.look;
    if (typeof after !== "string" || !/^(-1|\d{1,15})$/.test(after)) return reply.code(400).send(benchAfterWrong);
    if (waiting >= mostWaiting) return reply.header("cache-control", "no-store").send(look.view());
    waiting += 1;
    try {
      const gone = new AbortController();
      reply.raw.once("close", () => gone.abort());
      return reply.header("cache-control", "no-store").send(await look.wait(Number(after), options.waitMs ?? lookWaitMs, AbortSignal.any([gone.signal, closing.signal])));
    } finally {
      waiting -= 1;
    }
  });
};
