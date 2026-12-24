import type { RunDone, Runner } from "./moves.js";
import { doneOf } from "./wall-moves.js";

export type HouseAsk = (method: "GET" | "POST", url: string, payload?: object) => Promise<{ code: number; body: object }>;

export const notInGuestSaid = "That isn't available in guest mode.";
export const guestRefusedMoves: readonly string[] = ["music-play-pause", "music-next", "music-previous", "music-volume", "timer"];

export function houseRunner(ask: HouseAsk, options: { guest: () => boolean; now?: () => number }): Runner {
  const now = options.now ?? (() => Date.now());
  const done = async (name: string, method: "GET" | "POST", url: string, payload?: object): Promise<RunDone> => doneOf(name, await ask(method, url, payload), options.guest());
  return async (run) => {
    const name = run.move.name;
    const amount = run.with;
    if (options.guest() && guestRefusedMoves.includes(run.move.id)) return { ok: false, why: "guest", said: notInGuestSaid };
    if (run.move.id === "scene") return done(`Scene ${String(amount)}`, "POST", `/scenes/${encodeURIComponent(String(amount))}/set`, {});
    if (run.move.id === "lights-on") return done(name, "POST", "/lights/set", { target: "all", on: true });
    if (run.move.id === "lights-off") return done(name, "POST", "/lights/set", { target: "all", on: false });
    if (run.move.id === "lights-dim") return done(`Lights to ${String(amount)} percent`, "POST", "/lights/set", { target: "all", brightness: Math.max(1, Number(amount)) });
    if (run.move.id === "music-next") return done(name, "POST", "/spotify/next", {});
    if (run.move.id === "music-previous") return done(name, "POST", "/spotify/previous", {});
    if (run.move.id === "music-volume") return done(`Music to ${String(amount)} percent`, "POST", "/spotify/volume", { percent: amount });
    if (run.move.id === "timer") return done(`${String(amount)} minute timer`, "POST", "/reminders", { text: `${String(amount)} minute timer`, at: new Date(now() + Number(amount) * 60_000).toISOString().replace(/\.\d{3}Z$/, "Z"), timer: true });
    if (run.move.id === "music-play-pause") {
      const playing = await ask("GET", "/spotify/playing");
      if (playing.code !== 200) return doneOf(name, playing, options.guest());
      const on = (playing.body as { playing?: unknown }).playing === true;
      return done(on ? "Paused" : "Playing", "POST", on ? "/spotify/pause" : "/spotify/play", {});
    }
    return { ok: false, why: "nothing there", said: `${name} isn't here yet` };
  };
}
