import { SourceFailed, whyOf } from "../mediapage/ask.js";
import { createPosterCache, type PosterCache } from "../mediapage/posters.js";
import type { Picture } from "../mediapage/types.js";
import { browse, checkNotAdmin, headersOf, libraryPoster, play, readSessions, readShelves, readTitle, search, sessionPlaying, streamItem, type LibraryAsk } from "./jellyfin.js";
import type { LibrarySettings } from "./settings.js";
import { libraryPosterAddress, type Found, type LibraryShelves, type LibraryTitle, type Page, type PlayOutcome, type Session, type Shelf, type SourceState, type Video } from "./types.js";
import { readChannels, searchVideos, youtubePicture, type Channel } from "./youtube.js";

export const shelvesKeptMs = 60_000;
export const youtubeKeptMs = 30 * 60_000;
export const youtubeFailedKeptMs = 5 * 60_000;
export const ignoredKeptMs = 60 * 60_000;
export const shownKeptMs = 120_000;
export const searchesADay = 50;
export const confirmFirstMs = 3_000;
export const confirmEveryMs = 2_000;
export const confirmTries = 3;
export const streamHeadersMs = 15_000;
export const okState: SourceState = { state: "ok", why: null };
export const offState: SourceState = { state: "off", why: null };

export type YoutubeShelf = { source: SourceState; channels: Channel[]; searchesLeft: number };
export class RangeRefused extends Error {
  constructor(readonly range: string | null) {
    super("Jellyfin can't send that part of the video");
  }
}

export type Stream = { status: number; type: string; length: string | null; range: string | null; body: ReadableStream<Uint8Array>; direct: boolean };
export type LibraryLog = (facts: Record<string, string | number | boolean | null>, line: string) => void;

export type Library = {
  shelves: (guest: boolean) => Promise<LibraryShelves>;
  search: (query: string) => Promise<Found>;
  browse: (viewId: string, start: number) => Promise<Page>;
  title: (itemId: string, guest: boolean) => Promise<LibraryTitle>;
  sessions: () => Promise<Session[]>;
  play: (itemId: string, sessionId: string, fromStart: boolean) => Promise<PlayOutcome>;
  poster: (id: string) => Promise<Picture | null>;
  youtube: () => Promise<YoutubeShelf>;
  youtubeSearch: (query: string) => Promise<{ videos: Video[]; searchesLeft: number } | { why: string; searchesLeft: number }>;
  stream: (itemId: string, range: string | null, signal: AbortSignal) => Promise<Stream>;
  show: (itemId: string) => void;
  shown: () => string | null;
  posters: PosterCache;
};

export type LibraryDeps = { fetcher?: typeof fetch; now?: () => number; wait?: (ms: number) => Promise<void>; log?: LibraryLog };

export function londonDay(at: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

export function readRange(value: unknown): string | null {
  return typeof value === "string" && /^bytes=\d{0,15}-\d{0,15}$/.test(value) && value !== "bytes=-" ? value : null;
}

export function guestShelves(page: LibraryShelves): LibraryShelves {
  return { ...page, shelves: page.shelves.filter((shelf) => shelf.kind !== "continue" && shelf.kind !== "again"), sessions: [] };
}

export function createLibrary(settings: LibrarySettings, deps: LibraryDeps = {}): Library {
  const now = deps.now ?? Date.now;
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const log = deps.log ?? (() => undefined);
  const o: LibraryAsk = { url: settings.url, user: settings.user, token: settings.token, fetcher: deps.fetcher };
  const ignored = new Map<string, number>();
  const isIgnored = (id: string) => {
    const at = ignored.get(id);
    if (at === undefined) return false;
    if (now() - at >= ignoredKeptMs || at > now()) {
      ignored.delete(id);
      return false;
    }
    return true;
  };
  let kept: { at: number; page: Promise<LibraryShelves> } | null = null;
  let youtubeKept: { at: number; failed: boolean; shelf: Promise<YoutubeShelf> } | null = null;
  const searches = { day: "", used: 0 };
  let shownTitle: { id: string; at: number } | null = null;
  let notAdmin: Promise<void> | null = null;
  const checked = (): Promise<void> => {
    if (notAdmin === null) {
      const one = checkNotAdmin(o);
      notAdmin = one;
      one.then(
        () => log({ admin: false }, "checked the hub's Jellyfin user"),
        () => {
          if (notAdmin === one) notAdmin = null;
          log({ admin: null }, "the hub's Jellyfin user wasn't usable");
        },
      );
    }
    return notAdmin;
  };
  const sure = <T>(run: () => Promise<T>): Promise<T> => checked().then(run);

  const searchesLeft = () => {
    const day = londonDay(now());
    if (searches.day !== day) {
      searches.day = day;
      searches.used = 0;
    }
    return Math.max(0, searchesADay - searches.used);
  };

  const readYoutube = (): Promise<YoutubeShelf> => {
    const youtube = settings.youtube;
    if (youtube === null) return Promise.resolve({ source: offState, channels: [], searchesLeft: 0 });
    const at = now();
    if (youtubeKept !== null && at >= youtubeKept.at && at - youtubeKept.at < (youtubeKept.failed ? youtubeFailedKeptMs : youtubeKeptMs)) return youtubeKept.shelf.then((shelf) => ({ ...shelf, searchesLeft: searchesLeft() }));
    const one = { at, failed: false, shelf: Promise.resolve<YoutubeShelf>({ source: okState, channels: [], searchesLeft: 0 }) };
    one.shelf = readChannels({ key: youtube.key, channels: youtube.channels, fetcher: deps.fetcher }).then(
      (channels) => {
        log({ channels: channels.length, videos: channels.reduce((sum, channel) => sum + channel.videos.length, 0) }, "read YouTube's channels");
        return { source: okState, channels, searchesLeft: searchesLeft() };
      },
      (error: unknown) => {
        one.failed = true;
        log({ channels: null }, "couldn't read YouTube's channels");
        return { source: { state: "failed" as const, why: whyOf(error, "YouTube") }, channels: [], searchesLeft: searchesLeft() };
      },
    );
    youtubeKept = one;
    return one.shelf;
  };

  const youtubeShelf = (shelf: YoutubeShelf): Shelf[] => {
    const videos = shelf.channels.flatMap((channel) => channel.videos.slice(0, 3));
    videos.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
    return videos.length === 0 ? [] : [{ id: "youtube", name: "New on YouTube", kind: "youtube", total: null, items: videos.slice(0, 16).map((video) => ({ id: video.id, title: video.title, kind: "other", series: video.channel, season: null, episode: null, year: null, poster: video.poster, progress: null, minutesLeft: null, played: false })) }];
  };

  const readPage = async (): Promise<LibraryShelves> => {
    const [read, sessions, youtube] = await Promise.all([
      sure(() => readShelves({ ...o, genres: settings.genres })).then((page) => ({ page, why: null }), (error: unknown) => ({ page: null, why: whyOf(error, "Jellyfin") })),
      sure(() => readSessions(o, isIgnored)).catch(() => [] as Session[]),
      settings.youtube === null ? Promise.resolve(null) : readYoutube(),
    ]);
    const extra = youtube === null ? [] : youtubeShelf(youtube);
    const youtubeState = youtube === null ? offState : youtube.source;
    if (read.page === null) {
      log({ shelves: null }, "couldn't read the library");
      return { kind: "library", source: { state: "failed", why: read.why }, counts: { films: null, shows: null }, shelves: extra, libraries: [], sessions, playOn: settings.play, phoneOn: settings.phone, youtube: youtubeState };
    }
    log({ shelves: read.page.shelves.length, items: read.page.shelves.reduce((sum, shelf) => sum + shelf.items.length, 0), dropped: read.page.dropped, sessions: sessions.length }, "read the library");
    return { kind: "library", source: okState, counts: read.page.counts, shelves: [...read.page.shelves, ...extra], libraries: read.page.libraries, sessions, playOn: settings.play, phoneOn: settings.phone, youtube: youtubeState };
  };

  const posters = createPosterCache(
    (address) => (address.source === "jellyfin" ? sure(() => libraryPoster({ ...o, itemId: address.itemId })) : settings.youtube === null ? null : youtubePicture({ videoId: address.videoId, fetcher: deps.fetcher })),
    now,
    libraryPosterAddress,
  );

  const sessionsNow = () => sure(() => readSessions(o, isIgnored));

  return {
    posters,
    shelves: async (guest) => {
      const at = now();
      if (kept === null || at < kept.at || at - kept.at >= shelvesKeptMs) {
        const one = { at, page: readPage() };
        kept = one;
        one.page.then((page) => {
          if (page.source.state !== "ok" && kept === one) kept = null;
        }, () => {
          if (kept === one) kept = null;
        });
      }
      const page = await kept.page;
      return guest ? guestShelves(page) : page;
    },
    search: (query) => sure(() => search({ ...o, query })),
    browse: (viewId, start) => sure(() => browse({ ...o, viewId, start })),
    title: async (itemId, guest) => {
      const [title, sessions] = await Promise.all([sure(() => readTitle({ ...o, itemId })), guest ? Promise.resolve([] as Session[]) : sessionsNow().catch(() => [] as Session[])]);
      return { ...title, sessions, playOn: settings.play, phoneOn: settings.phone };
    },
    sessions: sessionsNow,
    play: async (itemId, sessionId, fromStart) => {
      const sessions = await sessionsNow().catch(() => null);
      if (sessions === null) return { ok: false, state: "failed", device: null, why: "couldn't read Jellyfin's open apps" };
      const session = sessions.find((one) => one.id === sessionId);
      if (session === undefined) return { ok: false, state: "not ready", device: null, why: "that Jellyfin app isn't open any more" };
      if (!session.obeys) return { ok: false, state: "refused", device: session.device, why: "that Jellyfin app doesn't take remote play" };
      let title: Awaited<ReturnType<typeof readTitle>>;
      try {
        title = await readTitle({ ...o, itemId });
      } catch (error) {
        return { ok: false, state: "failed", device: session.device, why: whyOf(error, "Jellyfin") };
      }
      if (title.next === null) return { ok: false, state: "failed", device: session.device, why: "there's nothing in that to play" };
      const playing = title.next;
      try {
        await play({ ...o, sessionId, itemId: playing.id, fromMinutes: fromStart ? 0 : playing.fromMinutes });
      } catch (error) {
        log({ ok: false, sent: false }, "couldn't ask a Jellyfin app to play");
        return { ok: false, state: "failed", device: session.device, why: whyOf(error, "Jellyfin") };
      }
      await wait(confirmFirstMs);
      for (let tried = 0; tried < confirmTries; tried += 1) {
        if (tried > 0) await wait(confirmEveryMs);
        const current = await sessionPlaying(o, sessionId).catch(() => undefined);
        if (current === playing.id) {
          ignored.delete(sessionId);
          log({ ok: true, tries: tried + 1 }, "a Jellyfin app started playing");
          return { ok: true, state: "playing", device: session.device };
        }
      }
      ignored.set(sessionId, now());
      kept = null;
      log({ ok: false, sent: true }, "a Jellyfin app didn't start playing");
      return { ok: false, state: "no answer", device: session.device, why: "it was asked but didn't start: its app may not take remote play" };
    },
    poster: (id) => posters.get(id),
    youtube: readYoutube,
    youtubeSearch: async (query) => {
      const youtube = settings.youtube;
      if (youtube === null) return { why: "YouTube is switched off", searchesLeft: 0 };
      if (searchesLeft() <= 0) return { why: `the hub's ${searchesADay} YouTube searches for today are used up`, searchesLeft: 0 };
      searches.used += 1;
      try {
        const videos = await searchVideos({ key: youtube.key, query, fetcher: deps.fetcher });
        log({ videos: videos.length }, "searched YouTube");
        return { videos, searchesLeft: searchesLeft() };
      } catch (error) {
        log({ videos: null }, "couldn't search YouTube");
        return { why: whyOf(error, "YouTube"), searchesLeft: searchesLeft() };
      }
    },
    stream: async (itemId, range, signal) => {
      const plan = await sure(() => streamItem({ ...o, itemId }));
      const query = new URLSearchParams({ userId: settings.user, ...plan.query }).toString();
      const fetcher = deps.fetcher ?? fetch;
      const headersDone = new AbortController();
      const timer = setTimeout(() => headersDone.abort(), streamHeadersMs);
      const stop = () => headersDone.abort();
      signal.addEventListener("abort", stop, { once: true });
      let response: Response;
      try {
        response = await fetcher(`${settings.url.replace(/\/+$/, "")}${plan.path}?${query}`, { headers: { ...headersOf(settings.token, "video/*"), ...(plan.direct && range !== null ? { range } : {}) }, redirect: "error", signal: headersDone.signal });
      } catch {
        throw new SourceFailed("couldn't reach Jellyfin for the video");
      } finally {
        clearTimeout(timer);
      }
      if (response.status === 416) {
        signal.removeEventListener("abort", stop);
        await response.body?.cancel().catch(() => undefined);
        const whole = response.headers.get("content-range");
        log({ status: 416, direct: plan.direct }, "Jellyfin couldn't send that part of a video");
        throw new RangeRefused(whole !== null && /^bytes \*\/\d{1,15}$/.test(whole) ? whole : null);
      }
      const type = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if ((response.status !== 200 && response.status !== 206) || response.body === null || !/^video\/[a-z0-9.+-]{1,40}$/.test(type)) {
        signal.removeEventListener("abort", stop);
        await response.body?.cancel().catch(() => undefined);
        throw new SourceFailed(response.status === 200 || response.status === 206 ? "Jellyfin's reply wasn't a video" : `Jellyfin replied ${response.status} for the video`, response.status);
      }
      const length = response.headers.get("content-length");
      const contentRange = response.headers.get("content-range");
      log({ status: response.status, direct: plan.direct }, "streaming a video to the phone");
      return { status: response.status, type, length: length !== null && /^\d{1,15}$/.test(length) ? length : null, range: contentRange !== null && /^bytes \d{1,15}-\d{1,15}\/(\d{1,15}|\*)$/.test(contentRange) ? contentRange : null, body: response.body, direct: plan.direct };
    },
    show: (itemId) => {
      shownTitle = { id: itemId, at: now() };
    },
    shown: () => {
      if (shownTitle === null) return null;
      const at = now();
      if (at < shownTitle.at || at - shownTitle.at >= shownKeptMs) {
        shownTitle = null;
        return null;
      }
      return shownTitle.id;
    },
  };
}
