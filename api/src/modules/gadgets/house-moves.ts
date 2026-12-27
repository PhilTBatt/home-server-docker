import { lightsNone } from "../lights/routes.js";
import { withFits, type RunDone, type Runner } from "./moves.js";
import type { Levels, Refusal } from "./turns.js";
import { doneOf } from "./wall-moves.js";

export type HouseAsk = (method: "GET" | "POST", url: string, payload?: object) => Promise<{ code: number; body: object }>;

export const notInGuestSaid = "That isn't available in guest mode.";
export const guestRefusedMoves: readonly string[] = ["music-play-pause", "music-next", "music-previous", "music-volume", "music-playlist", "timer"];

export type Lit = { ids: string[] };
type SeenLight = { id?: unknown; on?: unknown; brightness?: unknown; answering?: unknown };
export const lightsEveryMs = 150;
export const musicEveryMs = 500;
export const oddPlaylist = "There's no playlist on that button that the hub can play: choose one on the phone";
export const noVolume = "Nothing is playing on a speaker whose volume can be set";
export const noLightAnswers: Refusal = { ok: false, why: "nothing there", said: "The lights aren't answering" };

function lightsOf(body: object): SeenLight[] {
  const lights = (body as { lights?: unknown }).lights;
  return Array.isArray(lights) ? lights.filter((light): light is SeenLight => typeof light === "object" && light !== null) : [];
}

function anyOn(body: object): boolean {
  return lightsOf(body).some((light) => light.on === true);
}

export function houseLevels(ask: HouseAsk, options: { guest: () => boolean; lit: Lit }): Levels {
  return {
    "lights-dim": {
      word: "Lights", step: 5, least: 1, everyMs: lightsEveryMs, setBy: ["scene", "lights-on", "lights-off", "lights-switch", "lights-dim"],
      read: async () => {
        const lights = await ask("GET", "/lights");
        if (lights.code !== 200) return doneOf("Lights", lights, options.guest()) as Refusal;
        const seen = lightsOf(lights.body);
        if (seen.length === 0) return { ok: false, why: "nothing there", said: lightsNone.error };
        if (seen.every((light) => light.answering === false)) return noLightAnswers;
        options.lit.ids = seen.flatMap((light) => (light.on === true && typeof light.id === "string" ? [light.id] : []));
        return seen.reduce((most, light) => (light.on === true && typeof light.brightness === "number" ? Math.max(most, light.brightness) : most), 0);
      },
    },
    "music-volume": {
      word: "Music", step: 4, least: 0, everyMs: musicEveryMs, setBy: ["scene", "music-volume"],
      shut: () => (options.guest() ? { ok: false, why: "guest", said: notInGuestSaid } : null),
      read: async () => {
        const playing = await ask("GET", "/spotify/playing");
        if (playing.code !== 200) return doneOf("Music volume", playing, options.guest()) as Refusal;
        const volume = (playing.body as { device?: { volumePercent?: unknown } | null }).device?.volumePercent;
        return typeof volume === "number" ? volume : { ok: false, why: "nothing there", said: noVolume };
      },
    },
  };
}

export function houseRunner(ask: HouseAsk, options: { guest: () => boolean; lit: Lit; now?: () => number }): Runner {
  const now = options.now ?? (() => Date.now());
  const done = async (name: string, method: "GET" | "POST", url: string, payload?: object): Promise<RunDone> => doneOf(name, await ask(method, url, payload), options.guest());
  const setLights = async (name: string, change: object, targets: readonly string[] = ["all"]): Promise<RunDone> => {
    const answers = await Promise.all(targets.map((target) => ask("POST", "/lights/set", { target, ...change })));
    const answer = answers.find((one) => one.code === 200 && ((one.body as { changed?: unknown[] }).changed?.length ?? 0) > 0) ?? answers[0];
    const { changed, silent } = answer.body as { changed?: unknown; silent?: unknown };
    return answer.code === 200 && Array.isArray(changed) && changed.length === 0 && Array.isArray(silent) && silent.length > 0 ? noLightAnswers : doneOf(name, answer, options.guest());
  };
  const setScene = async (id: string): Promise<RunDone> => {
    const answer = await ask("POST", `/scenes/${encodeURIComponent(id)}/set`, {});
    const { parts, said } = answer.body as { parts?: unknown; said?: unknown };
    const nothing = answer.code === 200 && typeof parts === "object" && parts !== null && Object.values(parts).every((part) => (part as { done?: unknown } | null)?.done === false);
    return nothing && typeof said === "string" ? { ok: false, why: "nothing there", said } : doneOf(`Scene ${id}`, answer, options.guest());
  };
  return async (run) => {
    const name = run.move.name;
    const amount = run.with;
    if (options.guest() && guestRefusedMoves.includes(run.move.id)) return { ok: false, why: "guest", said: notInGuestSaid };
    if (run.move.id === "scene") return setScene(String(amount));
    if (run.move.id === "lights-on") return setLights(name, { on: true });
    if (run.move.id === "lights-off") return setLights(name, { on: false });
    if (run.move.id === "lights-dim") return setLights(`Lights to ${String(amount)} percent`, { brightness: Math.max(1, Number(amount)) }, run.how === "turn" && options.lit.ids.length > 0 ? options.lit.ids : undefined);
    if (run.move.id === "music-next") return done(name, "POST", "/spotify/next", {});
    if (run.move.id === "music-previous") return done(name, "POST", "/spotify/previous", {});
    if (run.move.id === "music-volume") return done(`Music to ${String(amount)} percent`, "POST", "/spotify/volume", { percent: amount });
    if (run.move.id === "music-playlist" && !withFits("playlist", amount)) return { ok: false, why: "nothing there", said: oddPlaylist };
    if (run.move.id === "music-playlist") return done("Playing the playlist", "POST", "/spotify/play", { uri: amount });
    if (run.move.id === "timer") return done(`${String(amount)} minute timer`, "POST", "/reminders", { text: `${String(amount)} minute timer`, at: new Date(now() + Number(amount) * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"), timer: true });
    if (run.move.id === "lights-switch") {
      const lights = await ask("GET", "/lights");
      if (lights.code !== 200) return doneOf(name, lights, options.guest());
      const on = anyOn(lights.body);
      return setLights(on ? "Lights off" : "Lights on", { on: !on });
    }
    if (run.move.id === "music-play-pause") {
      const playing = await ask("GET", "/spotify/playing");
      if (playing.code !== 200) return doneOf(name, playing, options.guest());
      const on = (playing.body as { playing?: unknown }).playing === true;
      return done(on ? "Paused" : "Playing", "POST", on ? "/spotify/pause" : "/spotify/play", {});
    }
    return { ok: false, why: "nothing there", said: `${name} isn't here yet` };
  };
}
