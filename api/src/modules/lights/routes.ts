import type { FastifyPluginAsync } from "fastify";
import { leastBrightness, mostBrightness, type LightChange } from "./adapter.js";
import { colourNames, isColourName } from "./palette.js";
import { mostTargetChars, type Room } from "./room.js";

export const lightsOff = { error: "The room's lights are switched off: set LIGHTS to on in api/.env" };
export const lightsCallers = { error: "The lights are read and switched from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const lightsShape = { error: `Send { target, and any of on, brightness, warmth, colour }: target a light's name or all, lamps, strips or ceiling; on true or false; brightness a whole number from ${leastBrightness} to ${mostBrightness}; warmth a whole number from 0 (cool) to 100 (warm); colour one of ${colourNames.join(", ")}; never warmth and colour together` };
export const lightsNoSuch = { error: "There's no light or group of lights called that" };
export const lightsNone = { error: "No lights are set up yet" };
export const lightsWaiting = ["LIGHTS_BULBS", "WLED", "PICO_GADGETS"] as const;

export type LightsOptions = { room?: Room };

const keys = ["target", "on", "brightness", "warmth", "colour"];

function whole(value: unknown, least: number, most: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= least && value <= most;
}

export function readLightAsk(body: unknown): { target: string; change: LightChange } | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
  const ask = body as Record<string, unknown>;
  if (Object.keys(ask).some((key) => !keys.includes(key)) || typeof ask.target !== "string" || ask.target.trim() === "" || ask.target.length > mostTargetChars) return null;
  if (ask.on !== undefined && typeof ask.on !== "boolean") return null;
  if (ask.brightness !== undefined && !whole(ask.brightness, leastBrightness, mostBrightness)) return null;
  if (ask.warmth !== undefined && !whole(ask.warmth, 0, 100)) return null;
  if (ask.colour !== undefined && !isColourName(ask.colour)) return null;
  if (ask.warmth !== undefined && ask.colour !== undefined) return null;
  if (ask.on === undefined && ask.brightness === undefined && ask.warmth === undefined && ask.colour === undefined) return null;
  if (ask.on === false && (ask.brightness !== undefined || ask.warmth !== undefined || ask.colour !== undefined)) return null;
  return { target: ask.target, change: { ...(ask.on === undefined ? {} : { on: ask.on }), ...(ask.brightness === undefined ? {} : { brightness: ask.brightness }), ...(ask.warmth === undefined ? {} : { warmth: ask.warmth }), ...(ask.colour === undefined ? {} : { colour: ask.colour }) } };
}

export const lightsRoutes: FastifyPluginAsync<LightsOptions> = async (app, options) => {
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";

  app.get("/", async (request, reply) => {
    if (options.room === undefined) return reply.code(404).send(lightsOff);
    if (!allowed(request.caller)) return reply.code(403).send(lightsCallers);
    const lights = await options.room.list();
    return reply.header("cache-control", "no-store").send({ lights, groups: options.room.groups(), colours: colourNames, ...(lights.length === 0 ? { waiting: lightsWaiting } : {}) });
  });

  app.post("/set", { bodyLimit: 4 * 1024 }, async (request, reply) => {
    if (options.room === undefined) return reply.code(404).send(lightsOff);
    if (!allowed(request.caller)) return reply.code(403).send(lightsCallers);
    const ask = readLightAsk(request.body);
    if (ask === null) return reply.code(400).send(lightsShape);
    if (options.room.lights().length === 0) return reply.code(404).send(lightsNone);
    const found = options.room.find(ask.target);
    if (found === null || found.length === 0) return reply.code(404).send(lightsNoSuch);
    const result = await options.room.set(found, ask.change, "hand");
    app.log.info({ lights: { asked: found.length, changed: result.changed.length, silent: result.silent.length } }, "the room's lights were set");
    return reply.header("cache-control", "no-store").send(result);
  });
};
