import type { Speaker } from "./answer-speech.js";
import { hubApiUrl } from "./hub-tools.js";
import { wavOf } from "./phone.js";
import type { Player } from "./player.js";
import { pause } from "./wake.js";

export const speaksOnChoices = ["server", "wall", "both"] as const;
export type SpeaksOn = (typeof speaksOnChoices)[number];
export const clipSendMs = 5_000;
export const wallLagMs = 500;
export const mostClipSeconds = 40;

export type ClipSent = "sent" | "guest" | "no wall" | "off" | "too long" | { refused: number };
export type ClipSend = (wav: Uint8Array<ArrayBuffer>, signal: AbortSignal) => Promise<ClipSent>;
export type WallVoiceDeps = { where: "wall" | "both"; send: ClipSend; guest: () => boolean; server?: () => boolean; stop?: () => Promise<void>; note?: (line: string) => void; lagMs?: number; wait?: (ms: number, signal: AbortSignal) => Promise<void> };

export const wallVoiceBackNote = "wall voice: the hub is taking his voice again";

export function wallVoiceLine(where: "wall" | "both"): string {
  return where === "wall" ? "Voice on the wall: on, so the wall plays him and the server's speaker stays quiet (but not in guest mode)" : "Voice on the wall: on, so the wall and the server's speaker both play him (only the server in guest mode)";
}

export function wallVoiceNote(sent: Exclude<ClipSent, "sent">, where: "wall" | "both"): string {
  const after = where === "wall" ? "so he spoke on the server instead" : "so only the server played him";
  if (sent === "guest") return `wall voice: the hub is in guest mode, ${after}`;
  if (sent === "no wall") return `wall voice: no wall is listening (its page or the projector is off), ${after}`;
  if (sent === "off") return `wall voice: the hub's WALL_VOICE switch is off, so set WALL_VOICE=on in api/.env and rebuild the hub; until then, ${after.replace(/^so /, "")}`;
  if (sent === "too long") return `wall voice: a piece of his voice was longer than ${mostClipSeconds} seconds, ${after}`;
  return `wall voice: the hub answered ${sent.refused}, ${after}`;
}

export function hubClips(token: string, url = hubApiUrl): ClipSend {
  return async (wav, signal) => {
    const response = await fetch(`${url}/wall/voice`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "audio/wav" }, body: wav, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(clipSendMs)]) });
    if (response.status !== 409) await response.body?.cancel().catch(() => {});
    if (response.status === 200) return "sent";
    if (response.status === 409) return /no wall is listening/i.test(await response.text().catch(() => "")) ? "no wall" : "guest";
    if (response.status === 404) return "off";
    return { refused: response.status };
  };
}

export function hubStops(token: string, url = hubApiUrl): () => Promise<void> {
  return async () => {
    const response = await fetch(`${url}/wall/voice/stop`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, redirect: "error", signal: AbortSignal.timeout(clipSendMs) });
    await response.body?.cancel().catch(() => {});
  };
}

function joined(chunks: readonly Uint8Array[], bytes: number): Uint8Array {
  const whole = new Uint8Array(bytes);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.length;
  }
  return whole;
}

export function speakingOnWall(speaker: Speaker, deps: WallVoiceDeps): Speaker {
  const wait = deps.wait ?? pause;
  const lagMs = deps.lagMs ?? wallLagMs;
  let told: string | null = null;
  const tell = (sent: ClipSent) => {
    const line = sent === "sent" ? (told === null ? null : wallVoiceBackNote) : wallVoiceNote(sent, deps.where);
    if (line === null || line === told || (sent === "sent" && told === wallVoiceBackNote)) return;
    told = sent === "sent" ? null : line;
    deps.note?.(line);
  };
  const send = async (sound: Uint8Array, rate: number, signal: AbortSignal, posted: () => void): Promise<ClipSent> => {
    if (sound.length > rate * 2 * mostClipSeconds) return "too long";
    posted();
    try {
      return await deps.send(wavOf(sound, rate), signal);
    } catch (error) {
      if (signal.aborted) throw error;
      return { refused: 0 };
    }
  };
  const wallPlayer = (options: { device: string; rate: number }): Player => {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    const stopping = new AbortController();
    let posted = false;
    const post = () => void (posted = true);
    let server: Player | null = deps.where === "both" ? speaker.startPlayer(options) : null;
    let finishing: Promise<void> | null = null;
    let endNow: () => void = () => {};
    const ended = new Promise<void>((resolve) => (endNow = resolve));
    const serverPlay = async (sound: Uint8Array) => {
      server = speaker.startPlayer(options);
      void server.ended?.then(endNow, endNow);
      await server.write(sound);
      await server.finish();
    };
    const finishAll = async () => {
      const sound = joined(chunks, bytes);
      if (deps.where === "both") {
        const sending = sound.length === 0 ? Promise.resolve<ClipSent>("sent") : send(sound, options.rate, stopping.signal, post).catch(() => "sent" as const);
        try {
          await (server as Player).finish();
        } finally {
          tell(await sending);
        }
        return;
      }
      if (sound.length === 0 || stopping.signal.aborted) return;
      const sent = await send(sound, options.rate, stopping.signal, post);
      tell(sent);
      if (sent === "sent") await wait(Math.round((sound.length / 2 / options.rate) * 1000) + lagMs, stopping.signal);
      else if (!stopping.signal.aborted) await serverPlay(sound);
    };
    if (server !== null) void server.ended?.then(endNow, endNow);
    return {
      async write(sound) {
        if (stopping.signal.aborted || sound.length === 0) return;
        if (finishing !== null) throw new Error("The player is finishing, so no more sound can be added");
        chunks.push(sound.slice());
        bytes += sound.length;
        if (server !== null) await server.write(sound);
      },
      finish() {
        finishing ??= finishAll().finally(() => {
          if (server === null || deps.where === "wall") endNow();
        });
        return finishing;
      },
      stop() {
        if (posted && !stopping.signal.aborted) void deps.stop?.().catch(() => {});
        stopping.abort();
        server?.stop();
        endNow();
      },
      ended,
    };
  };
  return { ...speaker, startPlayer: (options) => (deps.guest() || deps.server?.() === true ? speaker.startPlayer(options) : wallPlayer(options)) };
}
