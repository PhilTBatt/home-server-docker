import type { Library } from "../../library/library.js";
import type { LibraryShelves, LibraryTitle, ShelfItem } from "../../library/types.js";
import { comingDown, mostDownloads, stuckDown, type Media } from "../../mediapage/page.js";
import type { Coming, Download, MediaPage, NewItem, Request } from "../../mediapage/types.js";
import { dayWords, daysBetween, first, gap, longSpan, many, noAnswerBody, numberWord, onDay, plainSpan, sizeWords, spanWords, speedWords } from "../media-words.js";
import { bodyOf, cut, emptyBody, pageOf, rowValueMost, within } from "../parts.js";
import type { LookBody, LookReader, LookTab, LookWords } from "../types.js";

export type LibraryHelp = { finds: boolean; plays: boolean };
export type LibraryParts = {
  library?: Pick<Library, "shelves" | "title" | "shown">;
  media?: Pick<Media, "page" | "quick">;
  sources?: { newest: boolean; coming: boolean; downloads: boolean };
  spaceGB?: () => Promise<number | null>;
  help?: () => LibraryHelp;
};

export const newestShown = 7;
export const rowsShown = 4;
export const eachRow = 7;
export const newDays = 7;
export const readyHours = 24;
export const leftKeptMs = 5 * 60_000;
export const newestCap = 12;

const noHelp: LibraryHelp = { finds: false, plays: false };

function poster(from: "library" | "media", id: string | null): string | null {
  return id === null ? null : `/api/${from}/poster/${id}`;
}

function nameOf(item: { title: string; kind: string; series: string | null }): string {
  return item.kind === "episode" && item.series !== null ? item.series : item.title;
}

function partOf(item: { season: number | null; episode: number | null }): string {
  const season = item.season === null || item.season === 0 ? null : `series${gap}${item.season}`;
  const episode = item.episode === null ? null : `episode${gap}${item.episode}`;
  return [season, episode].filter((part) => part !== null).join(", ");
}

function kindWords(item: { kind: string; year: number | null; season: number | null; episode: number | null }): string {
  if (item.kind === "episode") return first(partOf(item)) || "An episode";
  const kind = item.kind === "film" ? "Film" : item.kind === "series" ? "Show" : "";
  return [kind, item.year === null ? "" : String(item.year)].filter((part) => part !== "").join(", ");
}

function sentences(parts: readonly (string | null)[]): string {
  return parts.filter((part): part is string => part !== null && part !== "").map((part) => (/[.!?…]$/.test(part) ? part : `${part}.`)).join(" ");
}

function onlyWords(body: LookWords): LookWords {
  return { kick: body.kick, big: body.big, sub: body.sub, rows: body.rows };
}

export function countsWords(counts: LibraryShelves["counts"]): string {
  return [counts.films === null ? "" : many(counts.films, "film"), counts.shows === null ? "" : many(counts.shows, "show")].filter((part) => part !== "").join(", ");
}

export function episodesAfter(title: Pick<LibraryTitle, "seasons">, id: string): number | null {
  const all = title.seasons.filter((season) => season.number !== null && season.number > 0).flatMap((season) => season.episodes);
  const at = all.findIndex((one) => one.id === id);
  return at < 0 ? null : all.slice(at + 1).filter((one) => !one.played).length;
}

function playRow(shelves: Pick<LibraryShelves, "playOn" | "sessions">, help: LibraryHelp): [string, string] | null {
  if (!shelves.playOn || !help.plays) return null;
  return shelves.sessions.some((one) => one.obeys && !one.ignoredLately) ? ["Say", "“play it”"] : ["To play it", "open Jellyfin on the TV"];
}

function continueWords(item: ShelfItem, now: Date, then: number | null, play: [string, string] | null): LookWords {
  const name = nameOf(item);
  const part = item.kind === "episode" ? partOf(item) : "";
  const left = item.minutesLeft === null ? null : `${spanWords(item.minutesLeft)} left`;
  return onlyWords(
    bodyOf({
      kick: "Carry on watching",
      big: left ?? name,
      sub: sentences([left === null ? kindWords(item) : [name, part].filter((words) => words !== "").join(", ")]),
      tone: "jarvis",
      rows: [["Last watched", item.lastPlayed === null ? null : dayWords(item.lastPlayed, now)], ["Then", then === null ? null : then === 0 ? "that’s the last one" : `${then}${gap}more episode${then === 1 ? "" : "s"}`], play],
    }),
  );
}

export function continueBody(shelves: LibraryShelves, now: Date, then: number | null, help: LibraryHelp): LookBody {
  const items = shelves.shelves.find((shelf) => shelf.kind === "continue")?.items ?? [];
  if (items.length === 0) return emptyBody({ kick: "Carry on watching", big: "Nothing half watched", sub: "Stop a film part way and it’ll wait for you here." });
  const words = continueWords(items[0], now, then, playRow(shelves, help));
  return bodyOf({
    ...words,
    tone: "jarvis",
    draw: {
      look: "posters",
      posters: items.map((item, i) => ({ key: `carry${i}`, title: nameOf(item), poster: poster("library", item.poster), share: item.progress, label: item.kind === "episode" && item.episode !== null ? `Episode${gap}${item.episode}` : "" })),
      picks: Object.fromEntries(items.map((item, i) => [`carry${i}`, i === 0 ? words : continueWords(item, now, null, null)])),
    },
  });
}

export function askedFor(item: NewItem, requests: readonly Request[], now: Date): string | null {
  const kind = item.kind === "film" ? "film" : "series";
  const matches = requests.filter((one) => one.kind === kind && (one.status === "available" || one.status === "partly available") && (kind === "film" ? item.tmdb !== null && one.tmdb === item.tmdb : one.title.toLowerCase() === nameOf(item).toLowerCase()));
  const asked = matches[0];
  if (asked === undefined || new Set(matches.map((one) => one.tmdb)).size > 1 || asked.requestedAt === null) return null;
  const who = asked.owner ? "You" : asked.by;
  return who === null ? null : `${who} asked for it ${onDay(asked.requestedAt, now)}`;
}

export function comingWords(coming: Coming, now: Date): string {
  const when = dayWords(coming.at, now);
  return `${cut(nameOf(coming), rowValueMost - when.length - 2)}, ${when}`;
}

function isFresh(item: NewItem, now: Date): boolean {
  return item.addedAt !== null && daysBetween(new Date(item.addedAt), now) < newDays;
}

function newWords(item: NewItem, page: Pick<MediaPage, "newest" | "requests">, coming: Coming | undefined, now: Date, guest: boolean): LookWords {
  const fresh = page.newest.filter((one) => isFresh(one, now)).length;
  const others = fresh - 1;
  return onlyWords(
    bodyOf({
      kick: isFresh(item, now) ? "New this week" : "In the library",
      big: nameOf(item),
      sub: sentences([kindWords(item), item.kind === "episode" && nameOf(item) !== item.title ? `“${item.title}”` : null, guest ? null : askedFor(item, page.requests, now)]),
      tone: "media",
      rows: [["Length", item.minutes === null ? null : spanWords(item.minutes)], ["Also new", others < 1 || !isFresh(item, now) ? null : fresh >= newestCap ? `${others}${gap}or more things` : `${others}${gap}thing${others === 1 ? "" : "s"}`], ["Coming", coming === undefined ? null : comingWords(coming, now)]],
    }),
  );
}

export function newBody(page: Pick<MediaPage, "newest" | "requests" | "coming">, now: Date, guest: boolean): LookBody {
  const ahead = page.coming.filter((one) => !one.hasFile && Date.parse(one.at) >= now.getTime());
  const items = page.newest.slice(0, newestShown);
  if (items.length === 0) {
    const next = ahead[0];
    if (next === undefined) return emptyBody({ kick: "New", big: "Nothing new yet", sub: "Whatever lands in the library next turns up here.", tone: "media" });
    return bodyOf({
      kick: "Coming up",
      big: nameOf(next),
      sub: sentences([kindWords({ ...next, year: null }), first(dayWords(next.at, now))]),
      tone: "media",
      rows: [["After that", ahead[1] === undefined ? null : comingWords(ahead[1], now)]],
      draw: { look: "posters", posters: ahead.slice(0, newestShown).map((one, i) => ({ key: `coming${i}`, title: nameOf(one), poster: poster("media", one.poster), share: null, label: first(dayWords(one.at, now)) })) },
    });
  }
  const draw = {
    look: "posters",
    posters: items.map((item, i) => ({ key: `new${i}`, title: nameOf(item), poster: poster("media", item.poster), share: null, label: item.addedAt === null ? "" : `Added ${onDay(item.addedAt, now)}` })),
    picks: Object.fromEntries(items.map((item, i) => [`new${i}`, newWords(item, page, ahead[0], now, guest)])),
  };
  const top = items[0];
  if (isFresh(top, now)) return bodyOf({ ...newWords(top, page, ahead[0], now, guest), tone: "media", draw });
  return bodyOf({
    kick: "New",
    big: "Nothing this week",
    sub: top.addedAt === null ? `Last was ${nameOf(top)}.` : `Last was ${nameOf(top)}, ${onDay(top.addedAt, now)}.`,
    tone: "media",
    rows: [["Length", top.minutes === null ? null : spanWords(top.minutes)], ["Coming", ahead[0] === undefined ? null : comingWords(ahead[0], now)]],
    draw,
  });
}

const qualityMark = /(?:[\s([{]+(?:\d{3,4}[pi]|4k|uhd|hdr\d*|web[- ]?(?:dl|rip)|blu-?ray|bd-?rip|br-?rip|dvd(?:rip)?|hdtv|remux|repack|x26[45]|h ?26[45]|hevc|av1|(?:proper )?(?:web|proper)(?= (?:\d{3,4}[pi]|4k|uhd|x26[45]|h ?26[45]|hevc|av1)\b))|(?<=\b(?:(?:19|20)\d{2}|s\d{1,2}(?:e\d{1,3})?)[)\]}]?)[\s([{]+(?:web|proper))(?=[\s)\]}-]|$).*$/i;

export function plainName(raw: string): string {
  const spaced = raw.replace(/\.(mkv|mp4|avi|m4v)$/i, "").replace(/[._]+/g, " ").replace(/\s+/g, " ").trim();
  const short = spaced.replace(qualityMark, "").replace(/[\s([{]+(?:19|20)\d{2}[)\]}]?$/, "").trim();
  return short === "" ? spaced : short;
}

export function downloadWords(download: Download): { value: string; about: string; tone: string } {
  const part = partOf(download);
  const about = (words: string) => first(part === "" ? words : `${part}, ${words}`);
  if (!comingDown(download)) return { value: "Ready", about: about(download.sizeBytes === null ? "all here" : sizeWords(download.sizeBytes)), tone: "watch" };
  const percent = `${Math.floor(download.progress * 100)}%`;
  if (download.state === "error") return { value: "Stuck", about: about("qBittorrent hit a problem"), tone: "bad" };
  if (download.state === "stalled") return { value: "Stuck", about: about(download.seeds === 0 ? "nobody’s sharing it" : "waiting for someone sharing it"), tone: "next" };
  if (download.state === "paused") return { value: "Paused", about: about(`${percent} here`), tone: "soft" };
  if (download.state === "queued") return { value: "Waiting", about: about(`${percent} here`), tone: "soft" };
  return { value: percent, about: about(download.etaSeconds === null ? "can’t tell how long yet" : `${plainSpan(download.etaSeconds / 60)} left`), tone: "jarvis" };
}

export function downloadsBody(page: Pick<MediaPage, "downloads" | "downloadTotals" | "requestsOn">, spaceGB: number | null, now: Date, help: LibraryHelp): LookBody {
  const space = spaceGB === null ? null : sizeWords(spaceGB * 1024 ** 3);
  const ready = page.downloads.filter((one) => !comingDown(one) && one.doneAt !== null && now.getTime() - Date.parse(one.doneAt) < readyHours * 3_600_000).sort((a, b) => (b.doneAt ?? "").localeCompare(a.doneAt ?? ""));
  const coming = page.downloads.filter(comingDown).sort((a, b) => Number(stuckDown(a)) - Number(stuckDown(b)) || (a.etaSeconds ?? Number.MAX_SAFE_INTEGER) - (b.etaSeconds ?? Number.MAX_SAFE_INTEGER));
  const { coming: count, stuck, speed } = page.downloadTotals;
  if (count === 0 && ready.length === 0) return emptyBody({ kick: "Downloads", big: "Nothing on the way", sub: page.requestsOn && help.plays ? "Tell me a film you want and I’ll ask for it." : "Whatever’s downloading turns up here.", rows: [["Space left", space]], tone: "watch" });
  const soonest = coming.find((one) => one.state === "downloading" && one.etaSeconds !== null)?.etaSeconds ?? null;
  const shown = [...coming, ...ready].slice(0, rowsShown);
  const more = count - shown.filter(comingDown).length;
  const lead = count === 0 ? `${ready.length < mostDownloads ? first(numberWord(ready.length)) : `At least ${numberWord(ready.length)}`} landed in the last day` : soonest !== null ? `The first one’s ready in ${longSpan(soonest / 60)}` : stuck === count ? (count === 1 ? "It’s stuck" : "They’re all stuck") : "I can’t tell how long yet";
  return bodyOf({
    kick: count === 0 ? "Downloads" : "On the way",
    big: count === 0 ? "All here" : `${count}${gap}coming`,
    sub: sentences([lead, more > 0 ? `${first(numberWord(more))} more after these` : null]),
    tone: count > 0 && stuck === count ? "next" : "watch",
    rows: [["Speed", speed === null || speed === 0 ? null : speedWords(speed)], ["Stuck", stuck === 0 ? null : String(stuck)], ["Space left", space]],
    draw: { look: "list", rows: shown.map((one, i) => ({ key: `down${i}`, title: one.title ?? plainName(one.name), poster: poster("media", one.poster), share: one.progress, ...downloadWords(one), ...(i === 0 && one.state === "downloading" ? { tone: "watch" } : {}) })) },
  });
}

function heldWords(item: ShelfItem, guest: boolean): LookWords {
  return onlyWords(bodyOf({ kick: "In the library", big: nameOf(item), sub: sentences([kindWords(item), item.kind !== "film" || item.minutes === null ? null : spanWords(item.minutes), !guest && item.played ? "You’ve seen it" : null]), tone: "civic" }));
}

export function everythingBody(shelves: LibraryShelves, guest: boolean, help: LibraryHelp): LookBody {
  const { films, shows } = shelves.counts;
  const total = films === null || shows === null ? null : films + shows;
  const items = [...new Map(shelves.shelves.filter((shelf) => shelf.kind === "library").flatMap((shelf) => shelf.items).map((item) => [item.id, item])).values()];
  if (total === 0 && items.length === 0) return emptyBody({ kick: "All of it", big: "Nothing in it yet", sub: "Add a film to Jellyfin and it’ll turn up here.", tone: "civic" });
  const kinds = [{ name: "Films", items: items.filter((item) => item.kind === "film") }, { name: "Shows", items: items.filter((item) => item.kind === "series") }].filter((row) => row.items.length > 0);
  const rows = (kinds.length === 1 ? [kinds[0], { name: "", items: kinds[0].items.slice(eachRow) }] : kinds).map((row) => ({ name: row.name, items: row.items.slice(0, eachRow) })).filter((row) => row.items.length > 0);
  return bodyOf({
    kick: "All of it",
    big: total === null || total === 0 ? "Films and shows" : many(total, "thing"),
    sub: !help.finds ? "The best rated ones are up here." : (shelves.funny ?? 0) > 0 ? "Say a name, or “something funny”." : "Say a name and I’ll find it.",
    tone: "civic",
    rows: [["Not watched", guest || shelves.unwatched === null ? null : shelves.unwatched.toLocaleString("en-GB")], ["Longest", shelves.longest?.title], ["Pick for me", help.finds && !guest && (shelves.unwatched ?? 0) > 0 ? "“surprise me”" : null]],
    draw: rows.length === 0 ? null : {
      look: "rows",
      rows: rows.map((row, r) => ({ name: row.name, posters: row.items.map((item, i) => ({ key: `row${r}x${i}`, title: nameOf(item), poster: poster("library", item.poster) })) })),
      picks: Object.fromEntries(rows.flatMap((row, r) => row.items.map((item, i) => [`row${r}x${i}`, heldWords(item, guest)]))),
    },
  });
}

export function shownBody(title: LibraryTitle, guest: boolean, help: LibraryHelp): LookBody {
  const { next } = title;
  const seasons = title.seasons.filter((season) => season.number !== null && season.number > 0);
  const episodes = seasons.reduce((sum, season) => sum + season.episodes.length, 0);
  const about = title.type === "series" ? [title.year === null ? "Show" : `Show, ${title.year}`, seasons.length === 0 ? null : `${seasons.length}${gap}series, ${many(episodes, "episode")}`] : [title.type === "film" ? kindWords({ kind: "film", year: title.year, season: null, episode: null }) : next === null ? null : first(partOf(next))];
  return bodyOf({
    kick: title.genres[0] ?? "In the library",
    big: title.title,
    sub: sentences([...about, title.overview]),
    tone: "civic",
    rows: [
      title.type === "series" ? ["Up to", guest || next === null ? null : first(partOf(next))] : ["Length", title.minutes === null ? null : spanWords(title.minutes)],
      ["You’re", guest || next === null || next.fromMinutes < 1 ? null : `${spanWords(next.fromMinutes)} in`],
      guest ? null : playRow(title, help),
    ],
    draw: { look: "posters", posters: [{ key: "shown", title: title.title, poster: poster("library", title.poster), share: guest || title.type === "series" ? null : title.progress, label: "" }] },
  });
}

export function libraryLook(parts: LibraryParts): LookReader | undefined {
  const { library, media } = parts;
  const sources = media === undefined ? { newest: false, coming: false, downloads: false } : (parts.sources ?? { newest: true, coming: true, downloads: true });
  if (library === undefined && !sources.newest && !sources.coming && !sources.downloads) return undefined;
  const worked: { library?: Date; newest?: Date; downloads?: Date } = {};
  let left: { id: string; at: number; then: number | null } | null = null;

  const after = async (item: ShelfItem | undefined, now: Date): Promise<number | null> => {
    if (library === undefined || item === undefined || item.kind !== "episode" || item.seriesId === null) return null;
    if (left !== null && left.id === item.id && now.getTime() - left.at < leftKeptMs && now.getTime() >= left.at) return left.then;
    const title = await within(library.title(item.seriesId, false));
    if (title === null) return null;
    left = { id: item.id, at: now.getTime(), then: episodesAfter(title, item.id) };
    return left.then;
  };

  return async ({ tab, guest, now }) => {
    const help = guest ? noHelp : (parts.help?.() ?? noHelp);
    const shown = library?.shown() ?? null;
    const downloads = sources.downloads && !guest;
    const newest = sources.newest || sources.coming;
    const [shelves, page, title, space] = await Promise.all([
      library === undefined ? null : within(library.shelves(guest)),
      media === undefined || !(newest || downloads) ? null : within(downloads && tab === "downloads" && media.quick !== undefined ? media.quick() : media.page()),
      library === undefined || shown === null ? null : within(library.title(shown, guest)),
      !downloads || tab !== "downloads" || parts.spaceGB === undefined ? null : within(parts.spaceGB()),
    ]);
    const good = shelves !== null && shelves.source.state === "ok" ? shelves : null;
    const newRead = page !== null && (sources.newest ? page.sources.jellyfin.state === "ok" : page.sources.sonarr.state === "ok" || page.sources.radarr.state === "ok");
    const downRead = page !== null && page.sources.qbit.state === "ok";
    if (good !== null) worked.library = now;
    if (newRead) worked.newest = now;
    if (downRead) worked.downloads = now;
    const half = good?.shelves.find((shelf) => shelf.kind === "continue")?.items[0];
    const then = guest || (tab !== null && tab !== "library") ? null : await after(half, now);
    const tabs: (LookTab | false)[] = [
      library !== undefined && !guest && { id: "library", name: "Carry on", body: good === null ? noAnswerBody("Jellyfin", worked.library, now) : continueBody(good, now, then, help) },
      newest && { id: "media", name: "What’s new", body: newRead ? newBody(page, now, guest) : noAnswerBody(sources.newest ? "Jellyfin" : "Sonarr and Radarr", worked.newest, now) },
      downloads && { id: "downloads", name: "Downloads", body: downRead ? downloadsBody(page, space, now, help) : noAnswerBody("qBittorrent", worked.downloads, now) },
      library !== undefined && { id: "everything", name: "Everything", body: title !== null ? shownBody(title, guest, help) : good === null ? noAnswerBody("Jellyfin", worked.library, now) : everythingBody(good, guest, help) },
    ];
    return pageOf({ id: "library", title: "Library", under: (good === null ? "" : countsWords(good.counts)) || "What there is to watch", now, guest, opens: title === null ? null : "everything", tabs });
  };
}
