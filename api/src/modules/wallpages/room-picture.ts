import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import type { FastifyPluginAsync } from "fastify";
import { bytesOn, type PersonalStore } from "../privacy/stores.js";

export const roomPictureFolder = "/data/room-picture";
export const roomLayers = ["none", "big", "lamp"] as const;
export const roomPictureRead = "GET /wall/room/:layer";
export const pictureMost = 1024 * 1024;
const placesMost = 1024;

export type RoomLayer = (typeof roomLayers)[number];
export type Spot = [across: number, down: number];
export type RoomPictureView = { v: string; lamp: Spot | null; big: Spot | null };
export type RoomPicture = { now(): Promise<RoomPictureView | null>; layer(name: RoomLayer): Promise<Buffer | null> };

export const roomPictureCallers = { error: "The picture of your room is shown on the phone and the wall only: never to Jarvis, Claude Code or the hub's token" };
export const roomPictureLocked = { error: "The hub's locked down, so your room isn't shown until that's undone" };
export const roomPictureGuest = { error: "The hub's in guest mode, so your room stays hidden until that's off" };
export const noRoomPicture = { error: "The hub has no picture of your room" };

const isLayer = (name: string): name is RoomLayer => (roomLayers as readonly string[]).includes(name);
const isWebp = (bytes: Buffer) => bytes.length > 12 && bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP";

function spotOf(value: unknown): Spot | null {
  return Array.isArray(value) && value.length === 2 && value.every((one) => typeof one === "number" && one >= 0 && one <= 1) ? [value[0], value[1]] : null;
}

export function createRoomPicture({ folder = roomPictureFolder }: { folder?: string } = {}): RoomPicture {
  const fileOf = (layer: RoomLayer) => join(folder, `${layer}.webp`);
  const places = async () => {
    try {
      const file = join(folder, "places.json");
      if ((await stat(file)).size > placesMost) return {};
      const read = JSON.parse(await readFile(file, "utf8")) as unknown;
      return typeof read === "object" && read !== null ? (read as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  };
  return {
    async now() {
      const found = await Promise.all(roomLayers.map((layer) => stat(fileOf(layer)).catch(() => null)));
      if (found.some((one) => one === null || !one.isFile() || one.size > pictureMost)) return null;
      const { lamp, big } = await places();
      return { v: createHash("sha256").update(found.map((one) => `${one?.size} ${one?.mtimeMs}`).join("\n")).digest("hex").slice(0, 16), lamp: spotOf(lamp), big: spotOf(big) };
    },
    async layer(name) {
      try {
        if ((await stat(fileOf(name))).size > pictureMost) return null;
        const bytes = await readFile(fileOf(name));
        return isWebp(bytes) ? bytes : null;
      } catch {
        return null;
      }
    },
  };
}

export const roomPictureRoutes: FastifyPluginAsync<{ picture: RoomPicture; guest: () => boolean; locked: () => boolean }> = async (app, options) => {
  app.get<{ Params: { layer: string } }>("/:layer", { logLevel: "warn" }, async (request, reply) => {
    reply.header("cache-control", "no-store");
    if (request.caller !== "login" && request.caller !== "wall") return reply.code(403).send(roomPictureCallers);
    if (options.locked()) return reply.code(423).send(roomPictureLocked);
    if (options.guest()) return reply.code(409).send(roomPictureGuest);
    const { layer } = request.params;
    const bytes = isLayer(layer) ? await options.picture.layer(layer) : null;
    return bytes === null ? reply.code(404).send(noRoomPicture) : reply.type("image/webp").header("x-content-type-options", "nosniff").send(bytes);
  });
};

export function roomPictureStore(folder: string = roomPictureFolder): PersonalStore {
  const files = [...roomLayers.map((layer) => `${layer}.webp`), "places.json"].map((name) => join(folder, name));
  return {
    id: "room-picture",
    title: "The picture of your room",
    holds: "A picture of your room for the wall, one file for each light, and where the lights are in it",
    kept: "Until you take it out (room-picture)",
    place: "disk",
    shown: () => files.some((file) => existsSync(file)),
    count: async () => ({ items: files.filter((file) => existsSync(file)).length, unit: "files", bytes: await bytesOn(files), oldest: null }),
    async forget() {
      for (const file of files) await rm(file, { force: true });
      return "forgot";
    },
  };
}
