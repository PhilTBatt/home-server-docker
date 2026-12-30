import type { LightChange, RoomLight } from "../lights/adapter.js";
import type { Room } from "../lights/room.js";
import type { TvRemote } from "../projector/routes.js";
import type { Projector } from "../projector/projector.js";
import { projectorTvId } from "../projector/tvs.js";
import { SpotifyProblem } from "../spotify/auth.js";
import type { SpotifyClient } from "../spotify/client.js";
import type { Scene } from "./scenes.js";

export type ScenePart = "lights" | "tv" | "music";
export type SceneDeps = {
  room?: Room;
  projector?: Projector;
  tvs?: readonly TvRemote[];
  tvsOn: boolean;
  spotify?: { client: Pick<SpotifyClient, "devices" | "play" | "pause" | "volume">; signedIn(): Promise<boolean> };
  spotifyOn: boolean;
};
export type SceneResult = { scene: string; parts: Partial<Record<ScenePart, { done: boolean; says: string }>>; said: string };

export const lightsOffSays = "the lights aren't switched on in settings";
export const tvOffSays = "the TV isn't switched on in settings";
export const spotifyOffSays = "Spotify isn't switched on in settings";
export const spotifySignedOutSays = "Spotify isn't connected";
export const noDeviceSays = "Spotify has no device to play on";
export const musicFailedSays = "Spotify didn't take it";
export const volumeFailedSays = ", but its volume couldn't be set";

async function lights(scene: Scene, room: Room | undefined): Promise<{ done: boolean; says: string }> {
  if (room === undefined) return { done: false, says: lightsOffSays };
  const changes = new Map<string, { light: RoomLight; change: LightChange }>();
  for (const one of scene.lights) {
    const { target, on, ...look } = one;
    const change: LightChange = on ? (Object.keys(look).length === 0 ? { on: true } : look) : { on: false };
    for (const light of room.find(target) ?? []) changes.set(light.id, { light, change });
  }
  if (changes.size === 0) return { done: false, says: "none of its lights are set up" };
  const result = await room.setEach([...changes.values()], "scene");
  if (result.changed.length === 0) return { done: false, says: "the lights aren't answering" };
  return { done: true, says: result.silent.length === 0 ? "lights set" : `lights set, but ${result.silent.length === 1 ? "one isn't" : `${result.silent.length} aren't`} answering` };
}

async function tv(scene: Scene, deps: SceneDeps): Promise<{ done: boolean; says: string }> {
  const asked = scene.tv;
  if (asked === null) return { done: false, says: "" };
  if (!deps.tvsOn) return { done: false, says: tvOffSays };
  const found = asked.id === projectorTvId ? (deps.projector === undefined ? undefined : { name: "projector", remote: deps.projector }) : deps.tvs?.find((one) => one.id === asked.id);
  if (found === undefined) return { done: false, says: "the TV it names isn't set up any more" };
  const called = asked.id === projectorTvId ? "the projector" : `the ${found.name} TV`;
  try {
    const result = await found.remote.power(asked.on);
    if ("refused" in result) return { done: false, says: `${called} didn't take it` };
    return { done: true, says: `${called} ${asked.on ? "on" : "off"}` };
  } catch {
    return { done: false, says: `${called} couldn't be reached` };
  }
}

function alreadyPaused(error: unknown): void {
  if (!(error instanceof SpotifyProblem && error.status === 403)) throw error;
}

async function music(scene: Scene, deps: SceneDeps): Promise<{ done: boolean; says: string }> {
  const asked = scene.music;
  if (asked === null) return { done: false, says: "" };
  if (!deps.spotifyOn || deps.spotify === undefined) return { done: false, says: spotifyOffSays };
  try {
    if (!(await deps.spotify.signedIn())) return { done: false, says: spotifySignedOutSays };
    let device: string | undefined;
    if (asked.device !== null) {
      const wanted = asked.device.toLowerCase();
      const found = (await deps.spotify.client.devices()).devices.find((one) => one.name.toLowerCase() === wanted && one.id !== null);
      if (found === undefined || found.id === null) return { done: false, says: "Spotify can't see the device it names" };
      device = found.id;
    }
    if (asked.play === null) await deps.spotify.client.pause(device).catch(alreadyPaused);
    else await deps.spotify.client.play(asked.play, device);
    const loud = asked.volume === null || (await deps.spotify.client.volume(asked.volume, device).then(() => true, () => false));
    return { done: true, says: `${asked.play === null ? "music paused" : "music playing"}${loud ? "" : volumeFailedSays}` };
  } catch (error) {
    if (error instanceof SpotifyProblem && error.status === 409) return { done: false, says: noDeviceSays };
    return { done: false, says: musicFailedSays };
  }
}

export async function applyScene(scene: Scene, deps: SceneDeps, without: readonly ScenePart[] = []): Promise<SceneResult> {
  const parts: SceneResult["parts"] = {};
  if (scene.lights.length > 0 && !without.includes("lights")) parts.lights = await lights(scene, deps.room);
  const [screen, sound] = await Promise.all([without.includes("tv") ? null : tv(scene, deps), without.includes("music") ? null : music(scene, deps)]);
  if (screen !== null && screen.says !== "") parts.tv = screen;
  if (sound !== null && sound.says !== "") parts.music = sound;
  const said = Object.values(parts).map((part) => part.says);
  const name = `${scene.name.charAt(0).toUpperCase()}${scene.name.slice(1)}`;
  return { scene: scene.name, parts, said: `${name}: ${said.length === 0 ? "nothing in it could be set here" : said.join("; ")}.` };
}
