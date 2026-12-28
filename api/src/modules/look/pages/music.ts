import { musicWhys, type MusicNow, type MusicReader, type MusicSong } from "../../spotify/now-playing.js";
import { clockAbout, first, noAnswerBody, numberWord } from "../media-words.js";
import { bodyOf, emptyBody, failedBody, pageOf, within } from "../parts.js";
import type { LookBody, LookReader, LookTab } from "../types.js";

export type MusicParts = { music?: Pick<MusicReader, "read">; says?: () => { moves: boolean; adds: boolean } };

const coverId = /^[0-9a-f]{16}$/;

export function lengthOf(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return minutes < 60 ? `${minutes}:${rest}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${rest}`;
}

export function lettersOf(title: string): string {
  const words = title.match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.slice(0, 2).map((word) => [...word][0].toUpperCase()).join("") || "♪";
}

function songBody(now: MusicNow, song: MusicSong, moves: boolean): LookBody {
  const paused = now.state === "paused";
  return bodyOf({
    kick: paused ? "Paused" : "Now playing",
    big: song.title === "" ? "Something" : song.title,
    sub: paused && moves ? `${song.by === "" ? "" : `${song.by}. `}Say “resume the music”.` : song.by,
    tone: paused ? "soft" : "media",
    rows: [["Album", song.album], ["From", now.context === null ? null : now.context.replace(/^From /, "")], ["Volume", now.volume === null ? null : `${now.volume}%`]],
    draw: { look: "record", letters: lettersOf(song.title), title: song.title, cover: song.cover !== null && coverId.test(song.cover) ? `/api/spotify/cover/${song.cover}` : null, progressMs: now.progressMs, durationMs: song.durationMs, playing: !paused },
  });
}

function nothingBody(now: MusicNow | null, adds: boolean, at: Date): LookBody {
  const why = now?.why ?? null;
  if (why === musicWhys.signedOut) return emptyBody({ kick: "Spotify", big: "Not signed in", sub: "Sign in on the Spotify page on your phone, and what’s playing turns up here.", tone: "next" });
  if (why === musicWhys.waiting) return { ...failedBody("Spotify"), kick: "Asked to wait", sub: "Spotify asked the hub to slow down. I’ll try again by myself." };
  if (now === null || now.state === "failed") return noAnswerBody("Spotify", now === null || now.lastGoodAt === null ? null : new Date(now.lastGoodAt), at);
  if (now.unnamed) return emptyBody({ kick: "Now playing", big: "Something’s playing", sub: "Spotify hasn’t said what it is. It doesn’t for adverts, so it may be one of those.", tone: "media" });
  return emptyBody({ kick: "Now playing", big: "Nothing’s playing", sub: adds ? "Say “play”, then a song or somebody’s name." : "Start something on Spotify and it turns up here.", tone: "media" });
}

export function moreWords(after: number, capped: boolean): string {
  if (after <= 0) return "That’s the last one lined up.";
  return capped ? `At least ${after} more after that.` : `${first(numberWord(after))} more after that.`;
}

function nextBody(now: MusicNow, next: readonly MusicSong[], says: { moves: boolean; adds: boolean }): LookBody {
  return bodyOf({
    kick: "Up next",
    big: next[0].title === "" ? "Something" : next[0].title,
    sub: moreWords(next.length - 1 + now.more, now.capped),
    tone: "media",
    rows: [["Skip to it", says.moves ? "“next song”" : null], ["Add one", says.adds ? "“play … after this”" : null], ["These finish", now.endsAt === null ? null : clockAbout(now.endsAt)]],
    draw: { look: "queue", songs: next.map((song) => ({ title: song.title, by: song.by, length: song.durationMs === null ? "" : lengthOf(song.durationMs) })) },
  });
}

export function musicLook(parts: MusicParts): LookReader | undefined {
  const { music } = parts;
  if (music === undefined) return undefined;
  return async ({ guest, now: at }) => {
    const says = guest ? { moves: false, adds: false } : (parts.says?.() ?? { moves: false, adds: false });
    const now = await within(music.read());
    const song = now?.song ?? null;
    const up = now !== null && song !== null && (now.state === "playing" || now.state === "paused");
    const tabs: (LookTab | false)[] = [
      { id: "music", name: "Now playing", body: up ? songBody(now, song, says.moves) : nothingBody(now, says.adds, at) },
      up && now.next === null && { id: "upnext", name: "Up next", body: failedBody("Spotify’s queue") },
      up && now.next !== null && now.next.length > 0 && { id: "upnext", name: "Up next", body: nextBody(now, now.next, says) },
    ];
    const under = up ? (now.device === null ? "On Spotify" : `On ${now.device}`) : "What’s on Spotify";
    return pageOf({ id: "music", title: "Now playing", under, now: at, guest, tabs });
  };
}
