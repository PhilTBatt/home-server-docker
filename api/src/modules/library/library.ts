import { SourceFailed, whyOf } from "../mediapage/ask.js";
import { createPosterCache, type PosterCache } from "../mediapage/posters.js";
import type { Picture } from "../mediapage/types.js";
import type { Subscriptions, SubscriptionsRead } from "../google/youtube.js";
import { browse, checkNotAdmin, headersOf, libraryPoster, pick, play, readSessions, readShelves, readTitle, search, sessionPlaying, streamItem, type LibraryAsk, type Wanted } from "./jellyfin.js";
import type { LibrarySettings } from "./settings.js";
import { libraryPosterAddress, type Found, type LibraryShelves, type LibraryTitle, type Page, type PlayOutcome, type Session, type Shelf, type ShelfItem, type SourceState, type Video } from "./types.js";
import { readChannels, searchVideos, youtubePicture, type Channel, type YoutubeAuth } from "./youtube.js";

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
export const chosenMost = 10;
export const subscriptionsWhy = "couldn't read the YouTube subscriptions (the phone's card says why)";
export const okState: SourceState = { state: "ok", why: null };
export const offState: SourceState = { state: "off", why: null };

export type YoutubeChannel = Channel & { from: "chosen" | "subscribed" };
export type SubscribedState = { state: "ok" | "off" | "failed"; why: string | null; channels: number; at: string | null };
export type YoutubeShelf = { source: SourceState; channels: YoutubeChannel[]; subscriptions: SubscribedState; searchesLeft: number };
export const subscriptionsOff: SubscribedState = { state: "off", why: null, channels: 0, at: null };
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
  pick: (wanted: Wanted) => Promise<Found>;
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
  hold: () => (() => void) | null;
  posters: PosterCache;
};

export type LibraryDeps = { fetcher?: typeof fetch; now?: () => number; wait?: (ms: number) => Promise<void>; log?: LibraryLog; subscriptions?: Subscriptions };

const londonDays = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });

export function londonDay(at: number): string {
  return londonDays.format(new Date(at));
}

export function readRange(value: unknown): string | null {
  return typeof value === "string" && /^bytes=\d{0,15}-\d{0,15}$/.test(value) && value !== "bytes=-" ? value : null;
}

export function subscribedState(read: SubscriptionsRead | null): SubscribedState {
  if (read === null) return { state: "failed", why: "the Google sign-in isn't set up for YouTube: GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET with LIBRARY_YOUTUBE_SUBS", channels: 0, at: null };
  return { state: read.source.state === "ok" ? "ok" : "failed", why: read.source.state === "ok" ? (read.accounts.find((one) => one.state !== "ok")?.why ?? null) : read.source.why, channels: read.channels.length, at: read.at };
}

export const guestItems = (items: ShelfItem[]): ShelfItem[] => items.map((item) => ({ ...item, lastPlayed: null, played: false, progress: null, minutesLeft: null }));

export function guestShelves(page: LibraryShelves): LibraryShelves {
  const shelves = page.shelves.filter((shelf) => shelf.kind !== "continue" && shelf.kind !== "again").map((shelf) => ({ ...shelf, items: guestItems(shelf.items) }));
  return { ...page, unwatched: null, shelves, sessions: [] };
}

export function guestTitle<T extends Pick<LibraryTitle, "progress" | "played" | "seasons">>(title: T): T {
  return { ...title, progress: null, played: false, seasons: title.seasons.map((season) => ({ ...season, episodes: season.episodes.map((one) => ({ ...one, progress: null, played: false })) })) };
}

export function guestYoutube(shelf: YoutubeShelf): YoutubeShelf {
  return { ...shelf, channels: shelf.channels.filter((channel) => channel.from === "chosen"), subscriptions: subscriptionsOff };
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
  let kept: { at: number; page: Promise<{ full: LibraryShelves; guest: LibraryShelves }> } | null = null;
  let youtubeKept: { at: number; failed: boolean; key: string; read: Promise<{ channels: YoutubeChannel[]; why: string | null }> } | null = null;
  const subscribedThrew: SubscriptionsRead = { source: { state: "failed", why: "the YouTube subscriptions couldn't be read" }, at: null, accounts: [], channels: [] };
  const searches = { day: "", used: 0 };
  let shownTitle: { id: string; at: number } | null = null;
  const titleNow = () => {
    const at = now();
    if (shownTitle !== null && (at < shownTitle.at || at - shownTitle.at >= shownKeptMs)) shownTitle = null;
    return shownTitle;
  };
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

  const readYoutube = async (): Promise<YoutubeShelf> => {
    const youtube = settings.youtube;
    if (youtube === null) return { source: offState, channels: [], subscriptions: subscriptionsOff, searchesLeft: 0 };
    const subscribed = await readSubscribed();
    const chosen = youtube.channels.slice(0, chosenMost);
    const extra = subscribed === null ? [] : subscribed.channels.filter((id) => !chosen.includes(id));
    const subscriptions = youtube.subscriptions ? subscribedState(subscribed) : subscriptionsOff;
    const ids = [...chosen, ...extra];
    const key = ids.join(",");
    const at = now();
    const fresh = youtubeKept !== null && youtubeKept.key === key && at >= youtubeKept.at && at - youtubeKept.at < (youtubeKept.failed ? youtubeFailedKeptMs : youtubeKeptMs);
    const one = fresh && youtubeKept !== null ? youtubeKept : { at, failed: false, key, read: Promise.resolve<{ channels: YoutubeChannel[]; why: string | null }>({ channels: [], why: null }) };
    if (!fresh) {
      one.read = (async () => {
        try {
          const read = ids.length === 0 ? [] : await readChannels({ ...(await youtubeAuth()), channels: ids, most: ids.length, fetcher: deps.fetcher });
          const channels = read.map((channel) => ({ ...channel, from: chosen.includes(channel.id) ? ("chosen" as const) : ("subscribed" as const) }));
          log({ channels: channels.length, subscribed: channels.filter((channel) => channel.from === "subscribed").length, videos: channels.reduce((sum, channel) => sum + channel.videos.length, 0) }, "read YouTube's channels");
          return { channels, why: null };
        } catch (error) {
          one.failed = true;
          log({ channels: null }, "couldn't read YouTube's channels");
          return { channels: [], why: whyOf(error, "YouTube") };
        }
      })();
      youtubeKept = one;
    }
    const read = await one.read;
    if (read.why !== null) return { source: { state: "failed", why: read.why }, channels: [], subscriptions, searchesLeft: searchesLeft() };
    const source: SourceState = chosen.length === 0 && subscriptions.state === "failed" ? { state: "failed", why: subscriptionsWhy } : okState;
    return { source, channels: read.channels, subscriptions, searchesLeft: searchesLeft() };
  };

  const readSubscribed = async (): Promise<SubscriptionsRead | null> => {
    if (settings.youtube === null || !settings.youtube.subscriptions || deps.subscriptions === undefined) return null;
    try {
      return await deps.subscriptions.read();
    } catch {
      log({ subscribed: null }, "couldn't read YouTube's subscriptions");
      return subscribedThrew;
    }
  };

  const youtubeAuth = async (): Promise<YoutubeAuth> => {
    const key = settings.youtube?.key ?? null;
    if (key !== null) return { key };
    const token = deps.subscriptions === undefined ? null : await deps.subscriptions.token().catch((error: unknown) => {
      throw new SourceFailed(whyOf(error, "Google"));
    });
    if (token === null) throw new SourceFailed("no Google account is signed in with YouTube and there's no YOUTUBE_API_KEY");
    return { token };
  };

  const youtubeShelf = (shelf: YoutubeShelf, guest: boolean): Shelf[] => {
    const videos = shelf.channels.filter((channel) => !guest || channel.from === "chosen").flatMap((channel) => channel.videos.slice(0, 3));
    videos.sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""));
    return videos.length === 0 ? [] : [{ id: "youtube", name: "New on YouTube", kind: "youtube", total: null, items: videos.slice(0, 16).map((video) => ({ id: video.id, title: video.title, kind: "other", series: video.channel, season: null, episode: null, year: null, poster: video.poster, progress: null, minutesLeft: null, played: false, seriesId: null, lastPlayed: null, minutes: null })) }];
  };

  const readPage = async (): Promise<{ full: LibraryShelves; guest: LibraryShelves }> => {
    const [read, sessions, youtube] = await Promise.all([
      sure(() => readShelves({ ...o, genres: settings.genres })).then((page) => ({ page, why: null }), (error: unknown) => ({ page: null, why: whyOf(error, "Jellyfin") })),
      sure(() => readSessions(o, isIgnored)).catch(() => [] as Session[]),
      settings.youtube === null ? Promise.resolve(null) : readYoutube(),
    ]);
    const youtubeState = youtube === null ? offState : youtube.source;
    const both = (page: Omit<LibraryShelves, "shelves">, shelves: Shelf[]) => ({ full: { ...page, shelves: [...shelves, ...(youtube === null ? [] : youtubeShelf(youtube, false))] }, guest: { ...page, shelves: [...shelves, ...(youtube === null ? [] : youtubeShelf(youtube, true))] } });
    if (read.page === null) {
      log({ shelves: null }, "couldn't read the library");
      return both({ kind: "library", source: { state: "failed", why: read.why }, counts: { films: null, shows: null }, unwatched: null, funny: null, longest: null, libraries: [], sessions, playOn: settings.play, phoneOn: settings.phone, youtube: youtubeState }, []);
    }
    log({ shelves: read.page.shelves.length, items: read.page.shelves.reduce((sum, shelf) => sum + shelf.items.length, 0), dropped: read.page.dropped, sessions: sessions.length }, "read the library");
    return both({ kind: "library", source: okState, counts: read.page.counts, unwatched: read.page.unwatched, funny: read.page.funny, longest: read.page.longest, libraries: read.page.libraries, sessions, playOn: settings.play, phoneOn: settings.phone, youtube: youtubeState }, read.page.shelves);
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
        one.page.then((pages) => {
          if (pages.full.source.state !== "ok" && kept === one) kept = null;
        }, () => {
          if (kept === one) kept = null;
        });
      }
      const pages = await kept.page;
      return guest ? guestShelves(pages.guest) : pages.full;
    },
    search: (query) => sure(() => search({ ...o, query })),
    pick: (wanted) => sure(() => pick({ ...o, ...wanted })),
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
        const videos = await searchVideos({ ...(await youtubeAuth()), query, fetcher: deps.fetcher });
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
    shown: () => titleNow()?.id ?? null,
    hold: () => {
      let held = titleNow();
      if (held === null) return null;
      return () => {
        held = titleNow() ?? held;
        if (held !== null) shownTitle = { id: held.id, at: now() };
      };
    },
  };
}
