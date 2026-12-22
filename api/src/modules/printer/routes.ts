import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";
import { fromOwnPage } from "../settings/flip.js";
import { printerCard, type Facts } from "./view.js";

export const printerOff = { error: "The 3D printer is switched off" };
export const printerCallers = { error: "The printer is read from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const printerGuest = { error: "The hub's in guest mode, so the printer is left alone until that's off" };
export const printerLocked = { error: "The hub's locked down, so the printer isn't read or touched until that's undone" };
export const printerFromPhone = { error: "Only the phone's own login, from the hub's own page, can do that: never Jarvis, the wall, Claude Code or the hub's token" };
export const noPlate = { error: "The hub doesn't have a picture of what's printing" };
export const nothingToTrust = { error: "The printer's certificate hasn't changed, so there's nothing to trust again" };
export const trustNotKept = { error: "The hub couldn't forget its note of the printer's certificate" };
export const trustBodyLimit = 1024;
export const noPicture = { error: "The camera hasn't sent a picture" };
export const noLastPicture = { error: "The hub hasn't kept a last picture of a print" };
export const cameraCallers = { error: "The printer's camera is shown on the phone and the wall only: never to Jarvis, Claude Code or the hub's token" };
export const printerWallReads: ReadonlySet<string> = new Set(["GET /printer/plate", "GET /printer/camera", "GET /printer/camera/last"]);
export const cameraRoutes: ReadonlySet<string> = new Set(["GET /printer/camera", "GET /printer/camera/last"]);

export type PlatePicture = { id: string; png: Buffer };
export type PrinterWatch = {
  facts(): Facts;
  trustAgain(): Promise<"done" | "nothing" | "failed">;
  plate(): Promise<PlatePicture | null>;
  cameraFrame?(): { jpeg: Buffer; at: number } | null;
  lastFrame?(): Promise<{ jpeg: Buffer; at: number; id: string } | null>;
};
export type PrinterRouteOptions = { on: boolean; watch?: PrinterWatch; guest: () => boolean; locked: () => boolean; origins: readonly string[]; now?: () => number };

export function phoneTap(request: FastifyRequest, origins: readonly string[]): boolean {
  return request.caller === "login" && fromOwnPage(request.headers, origins, true);
}

export const printerRoutes: FastifyPluginAsync<PrinterRouteOptions> = async (app, options) => {
  const now = options.now ?? (() => Date.now());
  const watch = options.watch;
  const readers = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";

  app.addHook("preHandler", async (request, reply) => {
    if (!options.on || watch === undefined) return reply.code(404).send(printerOff);
    const route = `${request.method} ${request.routeOptions.url}`;
    if (!readers(request.caller) && !(request.caller === "wall" && printerWallReads.has(route))) return reply.code(403).send(printerCallers);
    if (cameraRoutes.has(route) && request.caller !== "login" && request.caller !== "wall") return reply.code(403).send(cameraCallers);
    if (options.locked()) return reply.code(423).send(printerLocked);
  });

  app.get("/", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    return printerCard(watch.facts(), now(), options.guest());
  });

  app.get("/plate", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    if (options.guest()) return reply.code(409).send(printerGuest);
    const picture = await watch.plate().catch(() => null);
    if (picture === null) return reply.code(404).send(noPlate);
    return reply.header("content-type", "image/png").header("printer-plate", picture.id).header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(picture.png);
  });

  const picture = (reply: FastifyReply, jpeg: Buffer) => reply.header("content-type", "image/jpeg").header("x-content-type-options", "nosniff").header("content-security-policy", "default-src 'none'; sandbox").send(jpeg);

  app.get("/camera", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    if (options.guest()) return reply.code(409).send(printerGuest);
    const frame = watch.cameraFrame?.() ?? null;
    if (frame === null) return reply.code(404).send(noPicture);
    return picture(reply.header("printer-camera-age", String(Math.max(0, Math.round((now() - frame.at) / 1000)))), frame.jpeg);
  });

  app.get("/camera/last", async (_request, reply) => {
    reply.header("cache-control", "no-store");
    if (watch === undefined) return reply.code(404).send(printerOff);
    if (options.guest()) return reply.code(409).send(printerGuest);
    const frame = (await watch.lastFrame?.().catch(() => null)) ?? null;
    if (frame === null) return reply.code(404).send(noLastPicture);
    return picture(reply.header("printer-camera-at", new Date(frame.at).toISOString()), frame.jpeg);
  });

  app.post("/trust", { bodyLimit: trustBodyLimit }, async (request, reply) => {
    if (watch === undefined) return reply.code(404).send(printerOff);
    if (!phoneTap(request, options.origins)) return reply.code(403).send(printerFromPhone);
    if (options.guest()) return reply.code(409).send(printerGuest);
    const trusted = await watch.trustAgain();
    if (trusted === "nothing") return reply.code(409).send(nothingToTrust);
    if (trusted === "failed") return reply.code(500).send(trustNotKept);
    app.log.warn({ printer: { event: "trusted again" } }, "the printer's certificate was trusted again from the phone");
    return printerCard(watch.facts(), now(), false);
  });
};
