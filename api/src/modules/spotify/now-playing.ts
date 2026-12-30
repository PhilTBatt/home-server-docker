import { SpotifyProblem } from "./auth.js";
import { queueMost, type Item, type Playing, type SpotifyClient } from "./client.js";
import type { Covers } from "./covers.js";
import type { Dip } from "./dip.js";

export const musicKeptMs = 15_000;
export const musicFailedMs = 30_000;
export const musicNextShown = 6;

export const musicWhys = {
  signedOut: "Spotify isn't signed in",
  waiting: "Spotify asked the hub to wait",
  refused: "Spotify wouldn't tell the hub",
  silent: "Spotify didn't answer",
} as const;

const contextWords: Record<string, string> = { playlist: "From a playlist", album: "From an album", artist: "From an artist", show: "From a podcast" };

export type MusicState = "playing" | "paused" | "nothing" | "failed";
export type MusicSong = { title: string; by: string; album: string | null; durationMs: number | null; cover: string | null };
export type MusicNow = {
  state: MusicState;
  why: string | null;
  at: number;
  lastGoodAt: number | null;
  song: MusicSong | null;
  progressMs: number | null;
  volume: number | null;
  device: string | null;
  context: string | null;
  next: MusicSong[] | null;
  more: number;
  capped: boolean;
  endsAt: number | null;
  unnamed?: true;
};
export type MusicReader = { read(): Promise<MusicNow>; playing(): Promise<Playing>; queue(): Promise<{ current: Item | null; next: Item[] }>; forget(): void };

type Read = { at: number; playing: Playing; queue: { current: Item | null; next: Item[] } | null; volume: number | null };

export function whyOf(error: unknown): string {
  if (!(error instanceof SpotifyProblem)) return musicWhys.silent;
  if (error.status === 429) return musicWhys.waiting;
  if (error.status === 409) return musicWhys.signedOut;
  return error.status === 401 || error.status === 403 ? musicWhys.refused : musicWhys.silent;
}

export function contextOf(playing: Pick<Playing, "context">): string | null {
  const kind = playing.context?.kind ?? "";
  return Object.hasOwn(contextWords, kind) ? contextWords[kind] : null;
}

export function finishesAt(playing: Playing, next: readonly Item[] | null, at: number): number | null {
  const { item, progressMs, repeat } = playing;
  if (!playing.playing || item === null || item.durationMs === null || progressMs === null || repeat !== "off" || next === null || next.length >= queueMost) return null;
  let left = Math.max(0, item.durationMs - progressMs);
  for (const one of next) {
    if (one.durationMs === null) return null;
    left += one.durationMs;
  }
  return at + left;
}

export function songOf(item: Item, covers?: Pick<Covers, "idFor">): MusicSong {
  return { title: item.name, by: item.by.join(", "), album: item.album, durationMs: item.durationMs, cover: covers?.idFor(item.uri) ?? null };
}

export function forgetting(client: SpotifyClient, forget: () => void): SpotifyClient {
  const changes = ["play", "pause", "next", "previous", "seek", "volume", "shuffle", "repeat", "addToQueue", "transfer"] as const;
  const wrapped = { ...client };
  for (const name of changes) {
    const act = client[name] as (...given: unknown[]) => Promise<unknown>;
    Object.assign(wrapped, { [name]: (...given: unknown[]) => act.apply(client, given).finally(forget) });
  }
  return wrapped;
}

export function createMusicNow(options: { client: Pick<SpotifyClient, "playing" | "queue">; dip?: Pick<Dip, "state">; covers?: Pick<Covers, "idFor">; deviceWord: (type: string | null) => string | null; now?: () => number; keptMs?: number }): MusicReader {
  const now = options.now ?? Date.now;
  const keptMs = options.keptMs ?? musicKeptMs;
  const dipped = () => options.dip?.state().dipped === true;
  let playing: { at: number; until: number; dipped: boolean; read: Promise<Playing> } | null = null;
  let whole: { at: number; until: number; read: Promise<Read> } | null = null;
  let held: { device: string | null; percent: number } | null = null;
  let lastGoodAt: number | null = null;

  function volumeOf(read: Playing, during: boolean): number | null {
    const device = read.device?.id ?? null;
    const percent = read.device?.volumePercent ?? null;
    if (!during && !dipped()) {
      held = percent === null ? null : { device, percent };
      return percent;
    }
    return held !== null && held.device === device ? held.percent : null;
  }

  const left = (read: Playing, at: number) => (read.playing && read.item?.durationMs != null && read.progressMs !== null ? at + Math.max(0, read.item.durationMs - read.progressMs) + 500 : Number.POSITIVE_INFINITY);

  function askPlaying(): { at: number; until: number; dipped: boolean; read: Promise<Playing> } {
    const at = now();
    if (playing !== null && at >= playing.at && at < playing.until) return playing;
    const one = { at, until: at + keptMs, dipped: dipped(), read: options.client.playing() };
    playing = one;
    one.read.then(
      (read) => {
        one.until = Math.min(one.until, left(read, one.at));
      },
      () => {
        one.until = at + keptMs;
      },
    );
    return one;
  }

  function askWhole(): { at: number; until: number; read: Promise<Read> } {
    const at = now();
    if (whole !== null && at >= whole.at && at < whole.until) return whole;
    const from = askPlaying();
    const one = {
      at: from.at,
      until: at + keptMs,
      read: from.read.then(async (read): Promise<Read> => {
        const volume = volumeOf(read, from.dipped);
        const queue = read.active && read.item !== null ? await options.client.queue().catch(() => null) : null;
        return { at: from.at, playing: read, queue, volume };
      }),
    };
    whole = one;
    one.read.then(
      (read) => {
        one.until = Math.min(one.until, left(read.playing, one.at));
        lastGoodAt = one.at;
      },
      () => {
        one.until = at + musicFailedMs;
      },
    );
    return one;
  }

  function moved(read: Playing, at: number): Playing {
    if (!read.playing || read.progressMs === null) return read;
    const progress = read.progressMs + Math.max(0, now() - at);
    return { ...read, progressMs: read.item?.durationMs == null ? progress : Math.min(progress, read.item.durationMs) };
  }

  const none = (state: MusicState, why: string | null, at: number): MusicNow => ({ state, why, at, lastGoodAt, song: null, progressMs: null, volume: null, device: null, context: null, next: null, more: 0, capped: false, endsAt: null });

  return {
    async read() {
      const one = askWhole();
      let got: Read;
      try {
        got = await one.read;
      } catch (error) {
        return none("failed", whyOf(error), one.at);
      }
      const { item } = got.playing;
      if (!got.playing.active || item === null) return { ...none("nothing", null, got.at), ...(got.playing.active && got.playing.playing ? { unnamed: true as const } : {}) };
      const shown = moved(got.playing, got.at);
      const next = got.queue?.next ?? null;
      return {
        state: shown.playing ? "playing" : "paused",
        why: null,
        at: got.at,
        lastGoodAt,
        song: songOf(item, options.covers),
        progressMs: shown.progressMs,
        volume: got.volume,
        device: options.deviceWord(shown.device?.type ?? null),
        context: contextOf(shown),
        next: next === null ? null : next.slice(0, musicNextShown).map((each) => songOf(each, options.covers)),
        more: Math.max(0, (next?.length ?? 0) - musicNextShown),
        capped: (next?.length ?? 0) >= queueMost,
        endsAt: finishesAt(got.playing, next, got.at),
      };
    },
    async playing() {
      const one = askPlaying();
      return moved(await one.read, one.at);
    },
    async queue() {
      const got = await askWhole().read;
      if (got.queue === null) throw new SpotifyProblem(502, musicWhys.silent);
      return got.queue;
    },
    forget() {
      playing = null;
      whole = null;
    },
  };
}
