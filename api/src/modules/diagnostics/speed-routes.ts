import type { FastifyPluginAsync } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { isPhoneSpeed, readPhonePresses, readWallSays } from "./speed-shapes.js";
import type { SpeedChecks } from "./speed.js";

export const wallSpeedRoute = "POST /wall/speed";
export const gadgetPressPath = "/gadgets/presses";
export const speedFromPhone = { error: "A speed check is started on your phone, never by a token or another page" };
export const speedGuest = { error: "A speed check isn't run while the hub is in guest mode" };
export const speedLocked = { error: "The hub is locked down, so no speed check is run until that's undone" };
export const speedOver = { error: "That speed check has ended" };
export const speedPhoneShape = { error: "Send { id, phone, presses }: the check's id, the phone's own numbers and when each press was sent and answered" };
export const speedWallOnly = { error: "Only a screen with the wall open says how fast it was" };
export const speedWallShape = { error: "Send the check's id, this screen's number and one of here, a press or its pages' numbers, with the hub's own page names" };
export const speedWallNow = { error: "No speed check is running, so nothing's taken from the wall's screen" };
export const speedWallTooMany = { error: "That's more than one speed check needs from the wall's screens" };
export const speedUnreadable = { error: "The speed checks couldn't be read" };
export const speedPhoneBodyLimit = 2 * 1024;
export const speedWallBodyLimit = 4 * 1024;

export type SpeedOptions = { checks: SpeedChecks; titles?: Readonly<Record<string, string>>; origins: readonly string[]; guest: () => boolean; locked: () => boolean };

const quiet = { logLevel: "warn" as const };

function idIn(body: unknown): string {
  const id = typeof body === "object" && body !== null ? (body as { id?: unknown }).id : undefined;
  return typeof id === "string" ? id : "";
}

export function pressAgo(body: unknown): number | null {
  const { action, ago } = (typeof body === "object" && body !== null ? body : {}) as { action?: unknown; ago?: unknown };
  return action === "down" && typeof ago === "number" && Number.isFinite(ago) ? ago : null;
}

export const speedRoutes: FastifyPluginAsync<SpeedOptions> = async (app, options) => {
  const { checks } = options;

  app.addHook("preHandler", async (request, reply) => {
    if (request.method !== "POST") return;
    if (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true)) return reply.code(403).send(speedFromPhone);
    if (options.locked()) return reply.code(423).send(speedLocked);
    if (options.guest()) return reply.code(409).send(speedGuest);
  });

  app.get("/", quiet, async (request, reply) => {
    if (request.caller !== "login" && request.caller !== "hub" && request.caller !== "jarvis") return reply.code(403).send(speedFromPhone);
    reply.header("cache-control", "no-store");
    try {
      return { running: checks.now(), runs: await checks.runs(), titles: options.titles ?? {} };
    } catch {
      return reply.code(500).send(speedUnreadable);
    }
  });

  app.post("/", { bodyLimit: 256 }, async (_request, reply) => reply.header("cache-control", "no-store").send(checks.start()));

  app.post("/press", { ...quiet, bodyLimit: 256 }, async (request, reply) => {
    const press = checks.press(idIn(request.body));
    if (press === null) return reply.code(409).send(speedOver);
    checks.hubTook(press.n, reply.elapsedTime);
    return reply.header("cache-control", "no-store").send(press);
  });

  app.post("/phone", { ...quiet, bodyLimit: speedPhoneBodyLimit }, async (request, reply) => {
    const body = typeof request.body === "object" && request.body !== null && !Array.isArray(request.body) ? (request.body as Record<string, unknown>) : {};
    const presses = readPhonePresses(body.presses);
    if (Object.keys(body).sort().join(",") !== "id,phone,presses" || presses === null || !isPhoneSpeed(body.phone)) return reply.code(400).send(speedPhoneShape);
    const now = checks.phoneSays(idIn(body), body.phone, presses);
    return now === null ? reply.code(409).send(speedOver) : reply.header("cache-control", "no-store").send(now);
  });

  app.post("/stop", { bodyLimit: 256 }, async (request, reply) => (checks.stop(idIn(request.body)) ? { stopped: true } : reply.code(409).send(speedOver)));
};

export type WallSpeedOptions = SpeedOptions & { isPage: (id: string) => boolean };

export const wallSpeedRoutes: FastifyPluginAsync<WallSpeedOptions> = async (app, options) => {
  app.post("/", { ...quiet, bodyLimit: speedWallBodyLimit }, async (request, reply) => {
    if (request.caller !== "wall" && (request.caller !== "login" || !fromOwnPage(request.headers, options.origins, true))) return reply.code(403).send(speedWallOnly);
    if (options.locked()) return reply.code(423).send(speedLocked);
    if (options.guest()) return reply.code(409).send(speedGuest);
    if (options.checks.now() === null) return reply.code(409).send(speedWallNow);
    const says = readWallSays(request.body, options.isPage);
    if (says === null) return reply.code(400).send(speedWallShape);
    const taken = options.checks.wallSays(says);
    if (taken === "not running") return reply.code(409).send(speedWallNow);
    if (taken === "too many") return reply.code(429).send(speedWallTooMany);
    return reply.code(204).send();
  });
};
