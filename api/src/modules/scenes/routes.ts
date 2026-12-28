import type { FastifyPluginAsync } from "fastify";
import { applyScene, type SceneDeps, type ScenePart } from "./apply.js";
import { builtIn, isTakenName, mostScenes, readSceneBody, sceneIdPattern, type SceneStore } from "./scenes.js";

export const scenesOff = { error: "Room scenes are off with the room's lights: set LIGHTS to on in api/.env" };
export const scenesCallers = { error: "Scenes are read and set from the phone, with the hub's token or with Jarvis's, never by the wall or any other token" };
export const scenesPhoneOnly = { error: "A scene is made, changed or removed only from the phone" };
export const scenesGuest = { error: "The hub's in guest mode, so only the built-in scenes' lights can be set until that's off" };
export const scenesLocked = { error: "The hub is locked down, so scenes wait until that's undone; the lights still work" };
export const scenesShape = { error: "Send { name, lights, tv, music }: name 1 to 3 words of a to z and 0 to 9, up to 24 characters; lights up to 20 of { target, on, and brightness, warmth or colour }; tv null or { id, on }; music null or { play: a Spotify playlist or album link or null to pause, device: a name or null, volume: 0 to 100 or null }; at least one of the three" };
export const scenesNoSuch = { error: "There's no scene called that" };
export const scenesTaken = { error: "There's already a scene with that name, and a built-in scene keeps its name" };
export const scenesOtherWord = { error: "That name already means something else to the hub, so pick another" };
export const scenesFull = { error: `There are already ${mostScenes} scenes of your own, so remove one first` };
export const scenesNotSaved = { error: "The scene couldn't be saved" };
export const scenesSetShape = { error: "Send nothing, or { without: [\"tv\", \"music\"] } to leave those parts alone" };

export type ScenesOptions = { store?: SceneStore; deps: () => SceneDeps; tvNames: () => { id: string; name: string }[]; guest: () => boolean; locked: () => boolean };

function readWithout(body: unknown): ScenePart[] | null {
  if (body === undefined || body === null) return [];
  if (typeof body !== "object" || Array.isArray(body)) return null;
  const asked = body as Record<string, unknown>;
  if (Object.keys(asked).some((key) => key !== "without")) return null;
  if (asked.without === undefined) return [];
  if (!Array.isArray(asked.without) || asked.without.length > 2 || !asked.without.every((part) => part === "tv" || part === "music")) return null;
  return asked.without as ScenePart[];
}

export const scenesRoutes: FastifyPluginAsync<ScenesOptions> = async (app, options) => {
  const allowed = (caller: string) => caller === "login" || caller === "hub" || caller === "jarvis";
  const idOf = (id: string) => (sceneIdPattern.test(id) && id.length <= 26 ? id : null);

  app.get("/", async (request, reply) => {
    if (options.store === undefined) return reply.code(404).send(scenesOff);
    if (!allowed(request.caller)) return reply.code(403).send(scenesCallers);
    if (options.locked()) return reply.code(423).send(scenesLocked);
    reply.header("cache-control", "no-store");
    const deps = options.deps();
    const parts = { lights: deps.room !== undefined, tv: deps.tvsOn, music: deps.spotifyOn };
    if (options.guest()) return reply.send({ guest: true, scenes: [], most: mostScenes, tvs: [], parts });
    const { damaged } = await options.store.kept();
    return reply.send({ scenes: await options.store.list(), most: mostScenes, tvs: options.tvNames(), parts, ...(damaged === true ? { damaged } : {}) });
  });

  app.post("/", { bodyLimit: 16 * 1024 }, async (request, reply) => {
    if (options.store === undefined) return reply.code(404).send(scenesOff);
    if (request.caller !== "login") return reply.code(403).send(scenesPhoneOnly);
    if (options.locked()) return reply.code(423).send(scenesLocked);
    if (options.guest()) return reply.code(409).send(scenesGuest);
    if (isTakenName(request.body)) return reply.code(409).send(scenesOtherWord);
    const body = readSceneBody(request.body, true);
    if (body === null) return reply.code(400).send(scenesShape);
    if (builtIn.some((scene) => scene.name === body.name)) return reply.code(409).send(scenesTaken);
    try {
      const saved = await options.store.save(null, body);
      if (saved === "taken" || saved === "missing") return reply.code(409).send(scenesTaken);
      if (saved === "full") return reply.code(409).send(scenesFull);
      app.log.info({ scenes: { saved: "new" } }, "a room scene was saved");
      return reply.code(201).send({ scene: saved });
    } catch {
      return reply.code(500).send(scenesNotSaved);
    }
  });

  app.put<{ Params: { id: string } }>("/:id", { bodyLimit: 16 * 1024 }, async (request, reply) => {
    if (options.store === undefined) return reply.code(404).send(scenesOff);
    if (request.caller !== "login") return reply.code(403).send(scenesPhoneOnly);
    if (options.locked()) return reply.code(423).send(scenesLocked);
    if (options.guest()) return reply.code(409).send(scenesGuest);
    const id = idOf(request.params.id);
    if (id === null) return reply.code(404).send(scenesNoSuch);
    if (isTakenName(request.body)) return reply.code(409).send(scenesOtherWord);
    const body = readSceneBody(request.body, true);
    if (body === null) return reply.code(400).send(scenesShape);
    try {
      const saved = await options.store.save(id, body);
      if (saved === "missing") return reply.code(404).send(scenesNoSuch);
      if (saved === "taken") return reply.code(409).send(scenesTaken);
      if (saved === "full") return reply.code(409).send(scenesFull);
      app.log.info({ scenes: { saved: "changed" } }, "a room scene was saved");
      return reply.send({ scene: saved });
    } catch {
      return reply.code(500).send(scenesNotSaved);
    }
  });

  app.delete<{ Params: { id: string } }>("/:id", async (request, reply) => {
    if (options.store === undefined) return reply.code(404).send(scenesOff);
    if (request.caller !== "login") return reply.code(403).send(scenesPhoneOnly);
    if (options.locked()) return reply.code(423).send(scenesLocked);
    if (options.guest()) return reply.code(409).send(scenesGuest);
    const id = idOf(request.params.id);
    try {
      const removed = id === null ? "missing" : await options.store.remove(id);
      if (removed === "missing") return reply.code(404).send(scenesNoSuch);
      return reply.send({ removed: removed === "removed", reset: removed === "reset" });
    } catch {
      return reply.code(500).send(scenesNotSaved);
    }
  });

  app.post<{ Params: { id: string } }>("/:id/set", { bodyLimit: 1024 }, async (request, reply) => {
    if (options.store === undefined) return reply.code(404).send(scenesOff);
    if (!allowed(request.caller)) return reply.code(403).send(scenesCallers);
    if (options.locked()) return reply.code(423).send(scenesLocked);
    const without = readWithout(request.body);
    if (without === null) return reply.code(400).send(scenesSetShape);
    const id = idOf(request.params.id);
    const scene = id === null ? null : await options.store.find(id);
    if (scene === null) return reply.code(404).send(scenesNoSuch);
    const guest = options.guest();
    if (guest && !scene.builtIn) return reply.code(409).send(scenesGuest);
    const result = await applyScene(scene, options.deps(), guest ? ["tv", "music"] : without);
    app.log.info({ scenes: { set: Object.keys(result.parts).length, done: Object.values(result.parts).filter((part) => part.done).length, guest } }, "a room scene was set");
    return reply.header("cache-control", "no-store").send(result);
  });
};
