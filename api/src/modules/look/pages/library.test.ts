import assert from "node:assert/strict";
import { test } from "node:test";
import type { LibraryShelves, LibraryTitle, Session, ShelfItem } from "../../library/types.js";
import type { Coming, Download, MediaPage, NewItem, Request } from "../../mediapage/types.js";
import { totalsOf } from "../../mediapage/page.js";
import type { LookAsk, LookPage } from "../types.js";
import { downloadsBody, episodesAfter, everythingBody, libraryLook, shownBody, plainName, type LibraryParts } from "./library.js";

const now = new Date("2026-05-12T19:32:00Z");
const ok = { state: "ok" as const, why: null };
const off = { state: "off" as const, why: null };
const failed = { state: "failed" as const, why: "couldn't reach Jellyfin" };
const id = (n: number) => String(n).padStart(32, "0");
const ago = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString();
const plain = (value: unknown) => JSON.parse(JSON.stringify(value).replaceAll("\u00a0", " "));
const ask = (more: Partial<LookAsk> = {}): LookAsk => ({ tab: null, guest: false, now, picked: null, ...more });

const item = (n: number, more: Partial<ShelfItem> = {}): ShelfItem => ({ id: id(n), title: `Made Up ${n}`, kind: "film", series: null, season: null, episode: null, year: 2024, poster: `jellyfin-item-${id(n)}`, progress: null, minutesLeft: null, played: false, seriesId: null, lastPlayed: null, minutes: 100, ...more });
const half = item(1, { title: "The Reef", kind: "episode", series: "Ocean Documentary", season: 2, episode: 3, progress: 0.52, minutesLeft: 31, seriesId: id(90), lastPlayed: "2026-05-10T20:00:00Z" });
const app: Session = { id: "5e55105e55105e55", device: "TV", client: "Jellyfin", obeys: true, ignoredLately: false, playing: null };
const shelves = (more: Partial<LibraryShelves> = {}): LibraryShelves => ({ kind: "library", source: ok, counts: { films: 412, shows: 63 }, unwatched: 188, funny: 21, longest: { id: id(7), title: "A Space Film", minutes: 214 }, shelves: [{ id: "continue", name: "Continue watching", kind: "continue", total: null, items: [half, item(2, { minutesLeft: 60, progress: 0.4 })] }, { id: "library-a", name: "Films", kind: "library", total: 412, items: [item(3), item(4, { played: true })] }, { id: "library-b", name: "Shows", kind: "library", total: 63, items: [item(5, { kind: "series", title: "Harbour Watch" })] }], libraries: [], sessions: [app], playOn: true, phoneOn: true, youtube: off, ...more });
const episode = (n: number, season: number, played: boolean) => ({ id: id(n), title: `E${n}`, season, episode: n, minutes: 45, progress: null, played });
const series: LibraryTitle = { kind: "title", id: id(90), title: "Ocean Documentary", type: "series", year: 2022, overview: "Made-up seas.", genres: ["Documentary"], poster: null, minutes: null, progress: null, played: false, seasons: [{ number: 2, name: "Season 2", episodes: [episode(80, 2, true), { ...episode(1, 2, false) }, episode(81, 2, false), episode(82, 2, true)] }, { number: 3, name: "Season 3", episodes: [episode(83, 3, false), episode(84, 3, false)] }, { number: 0, name: "Specials", episodes: [episode(85, 0, false)] }], next: { id: id(1), title: "The Reef", season: 2, episode: 3, fromMinutes: 14 }, sessions: [app], playOn: true, phoneOn: true };
const library = (page = shelves(), shown: string | null = null): NonNullable<LibraryParts["library"]> => ({ shelves: async (guest) => (guest ? { ...page, unwatched: null, shelves: page.shelves.filter((one) => one.kind !== "continue"), sessions: [] } : page), title: async () => series, shown: () => shown });

const fresh = (n: number, more: Partial<NewItem> = {}): NewItem => ({ title: `Winter Road ${n}`, kind: "film", series: null, season: null, episode: null, year: 2026, addedAt: ago(n), poster: null, minutes: 112, tmdb: 1000 + n, ...more });
const asked = (more: Partial<Request> = {}): Request => ({ title: "Something else", kind: "film", status: "available", requestedAt: "2026-05-08T12:00:00Z", by: "Sam", tmdb: 1001, owner: true, ...more });
const coming: Coming = { title: "Slow River", kind: "film", series: null, season: null, episode: null, at: "2026-05-14T00:00:00Z", hasFile: false, poster: null };
const down = (name: string, more: Partial<Download> = {}): Download => ({ name, progress: 0.64, state: "downloading", etaSeconds: 600, sizeBytes: 3.2 * 1024 ** 3, speed: 3 * 1024 ** 2, seeds: 4, doneAt: null, title: null, season: null, episode: null, poster: null, ...more });
const media = (more: Partial<MediaPage> = {}): NonNullable<LibraryParts["media"]> => {
  const downloads = more.downloads ?? [];
  return { page: async () => ({ kind: "media", sources: { jellyfin: ok, sonarr: ok, radarr: ok, qbit: ok, seerr: ok }, playing: [], newest: [], coming: [], downloads, downloadTotals: totalsOf(downloads), requests: [], requestsOn: true, ...more }) };
};
const help = () => ({ finds: true, plays: true });
const read = async (parts: LibraryParts, more: Partial<LookAsk> = {}): Promise<LookPage> => plain(await (libraryLook({ help, ...parts }) as NonNullable<ReturnType<typeof libraryLook>>)(ask(more)));
const body = (page: LookPage, tab: string) => page.tabs.find((one) => one.id === tab)?.body;

test("there's no page with neither source on, and each tab is there only when its own source is", async () => {
  assert.equal(libraryLook({}), undefined);
  assert.equal(libraryLook({ media: media(), sources: { newest: false, coming: false, downloads: false } }), undefined);
  const tabs = async (parts: LibraryParts) => (await read(parts)).tabs.map((tab) => tab.id);
  assert.deepEqual(await tabs({ library: library(), media: media() }), ["library", "media", "downloads", "everything"]);
  assert.deepEqual(await tabs({ library: library() }), ["library", "everything"]);
  assert.deepEqual(await tabs({ media: media(), sources: { newest: true, coming: false, downloads: false } }), ["media"]);
  assert.deepEqual(await tabs({ media: media(), sources: { newest: false, coming: true, downloads: true } }), ["media", "downloads"]);
});

test("Carry on says what's left, where he was, when, how many more there are, and how to play it", async () => {
  const page = await read({ library: library() });
  assert.deepEqual([page.title, page.under, page.opens], ["Library", "412 films, 63 shows", "library"]);
  const carry = body(page, "library");
  assert.deepEqual([carry?.kick, carry?.big, carry?.sub], ["Carry on watching", "31 min left", "Ocean Documentary, series 2, episode 3."]);
  assert.deepEqual(carry?.rows, [["Last watched", "Sunday"], ["Then", "3 more episodes"], ["Say", "“play it”"]]);
  const draw = carry?.draw as { posters: Record<string, unknown>[]; picks: Record<string, { big: string; rows: unknown[] }> };
  assert.deepEqual(draw.posters[0], { key: "carry0", title: "Ocean Documentary", poster: `/api/library/poster/jellyfin-item-${id(1)}`, share: 0.52, label: "Episode 3" });
  assert.deepEqual([draw.picks.carry1.big, draw.picks.carry1.rows], ["1 h left", []]);
  assert.equal(episodesAfter(series, id(999)), null);
});

test("“play it” is offered only when it would work: playing on, an app that obeys, and Jarvis allowed to", async () => {
  const last = async (page: LibraryShelves, can = help) => body(await read({ library: library(page), help: can }), "library")?.rows.at(-1);
  assert.deepEqual(await last(shelves({ sessions: [] })), ["To play it", "open Jellyfin on the TV"]);
  assert.deepEqual(await last(shelves({ sessions: [{ ...app, obeys: false }] })), ["To play it", "open Jellyfin on the TV"]);
  assert.deepEqual(await last(shelves({ sessions: [{ ...app, ignoredLately: true }] })), ["To play it", "open Jellyfin on the TV"]);
  assert.deepEqual(await last(shelves({ playOn: false })), ["Then", "3 more episodes"]);
  assert.deepEqual(await last(shelves(), () => ({ finds: true, plays: false })), ["Then", "3 more episodes"]);
});

test("nothing half watched, nothing new, nothing coming down and an empty library each say one useful thing", async () => {
  const page = await read({ library: library(shelves({ shelves: [], counts: { films: 0, shows: 0 } })), media: media(), spaceGB: async () => 301 }, { tab: "downloads" });
  assert.deepEqual(page.tabs.map((tab) => [tab.body?.state, tab.body?.big]), [["empty", "Nothing half watched"], ["empty", "Nothing new yet"], ["empty", "Nothing on the way"], ["empty", "Nothing in it yet"]]);
  assert.deepEqual(body(page, "downloads")?.rows, [["Space left", "301 GB"]]);
});

test("What's new names the newest thing, who asked for it when it's sure, what else is new and what's coming", async () => {
  const page = await read({ media: media({ newest: [fresh(1, { title: "Winter Road" }), fresh(30), fresh(40, { kind: "episode", series: "Harbour Watch", season: 1, episode: 2, title: "The Lamp" }), fresh(24 * 20)], requests: [asked()], coming: [{ ...coming, title: "Had it already", hasFile: true }, coming] }) });
  const newest = body(page, "media");
  assert.deepEqual([newest?.kick, newest?.big, newest?.sub], ["New this week", "Winter Road", "Film, 2026. You asked for it on Friday."]);
  assert.deepEqual(newest?.rows, [["Length", "1 h 52"], ["Also new", "2 things"], ["Coming", "Slow River, Thursday"]]);
  const draw = newest?.draw as { posters: { label: string }[]; picks: Record<string, { sub: string; kick: string }> };
  assert.equal(draw.posters[0].label, "Added today");
  assert.equal(draw.picks.new2.sub, "Series 1, episode 2. “The Lamp”.");
  assert.equal(draw.picks.new3.kick, "In the library");
});

test("who asked is said only on a sure match: the film's own database number, or one series of that name", async () => {
  const sub = async (one: NewItem, requests: Request[], guest = false) => body(await read({ media: media({ newest: [one], requests }) }, { guest }), "media")?.sub;
  const film = fresh(1, { title: "Winter Road" });
  assert.equal(await sub(film, [asked({ owner: false })]), "Film, 2026. Sam asked for it on Friday.");
  assert.equal(await sub(film, [asked({ owner: false, by: null })]), "Film, 2026.");
  assert.equal(await sub(film, [asked({ tmdb: 5, title: "Winter Road" })]), "Film, 2026.", "the same name isn't the same film");
  assert.equal(await sub({ ...film, tmdb: null }, [asked()]), "Film, 2026.");
  assert.equal(await sub(film, [asked({ status: "pending" })]), "Film, 2026.");
  assert.equal(await sub(film, [asked()], true), "Film, 2026.", "guests aren't told who asked");
  const show = fresh(1, { kind: "episode", series: "Harbour Watch", season: 1, episode: 2, title: "Harbour Watch" });
  const wanted = asked({ kind: "series", title: "harbour watch", tmdb: 8 });
  assert.equal(await sub(show, [wanted]), "Series 1, episode 2. You asked for it on Friday.");
  assert.equal(await sub(show, [wanted, { ...wanted, tmdb: 9 }]), "Series 1, episode 2.", "two of that name could be either");
});

test("a week with nothing new says what came last, a full list says or more, and with nothing in at all what's coming is up", async () => {
  const quiet = body(await read({ media: media({ newest: [fresh(24 * 20, { title: "Winter Road" })] }) }), "media");
  assert.deepEqual([quiet?.kick, quiet?.big, quiet?.sub], ["New", "Nothing this week", "Last was Winter Road, on 22 April."]);
  const full = body(await read({ media: media({ newest: Array.from({ length: 12 }, (_, n) => fresh(n)) }) }), "media");
  assert.deepEqual(full?.rows[1], ["Also new", "11 or more things"]);
  const ahead = body(await read({ media: media({ coming: [coming] }) }), "media");
  assert.deepEqual([ahead?.kick, ahead?.big, ahead?.sub], ["Coming up", "Slow River", "Film. Thursday."]);
});

test("Downloads counts what's coming, soonest first with the stuck ones last, in their clean names, and says why one's stuck only when it knows", async () => {
  const page = await read({ media: media({ downloads: [down("Quiz.Night.1080p", { state: "stalled", etaSeconds: null, speed: 0, seeds: 0, title: "Quiz Night", season: 1 }), down("Slow.River.2025.2160p.WEB-DL.x265-GRP.mkv", { progress: 0.129, etaSeconds: 3900 }), down("Winter.Road", { title: "Winter Road", poster: "radarr-movie-4" }), down("Harbour Lights", { state: "seeding", progress: 1, etaSeconds: null, doneAt: ago(2) }), down("Old One", { state: "seeding", progress: 1, etaSeconds: null, doneAt: ago(100) })] }), spaceGB: async () => 301 }, { tab: "downloads" });
  const downloads = body(page, "downloads");
  assert.deepEqual([downloads?.kick, downloads?.big, downloads?.sub, downloads?.tone], ["On the way", "3 coming", "The first one’s ready in ten minutes.", "watch"]);
  assert.deepEqual(downloads?.rows, [["Speed", "6 MB/s"], ["Stuck", "1"], ["Space left", "301 GB"]]);
  const rows = (downloads?.draw as { rows: Record<string, unknown>[] }).rows;
  assert.deepEqual(rows.map((row) => [row.title, row.value, row.about, row.tone]), [["Winter Road", "64%", "10 minutes left", "watch"], ["Slow River", "12%", "1 h 5 left", "jarvis"], ["Quiz Night", "Stuck", "Series 1, nobody’s sharing it", "next"], ["Harbour Lights", "Ready", "3.2 GB", "watch"]]);
  assert.equal(rows[0].poster, "/api/media/poster/radarr-movie-4");
  const waiting = await read({ media: media({ downloads: [down("A", { state: "stalled", seeds: null, etaSeconds: null }), down("B", { state: "stalled", seeds: 2, etaSeconds: null })] }) });
  assert.deepEqual([body(waiting, "downloads")?.sub, body(waiting, "downloads")?.tone, body(waiting, "downloads")?.rows], ["They’re all stuck.", "next", [["Stuck", "2"]]]);
  assert.ok((body(waiting, "downloads")?.draw as { rows: { about: string }[] }).rows.every((row) => row.about === "Waiting for someone sharing it"));
});

test("with forty coming four are shown and the rest counted, and once they're all in it says so", async () => {
  const downloads = Array.from({ length: 8 }, (_, n) => down(`Item ${n}`));
  const many = body(await read({ media: media({ downloads, downloadTotals: { coming: 40, stuck: 0, speed: null } }) }), "downloads");
  assert.deepEqual([many?.big, many?.sub, (many?.draw as { rows: unknown[] }).rows.length], ["40 coming", "The first one’s ready in ten minutes. 36 more after these.", 4]);
  const done = body(await read({ media: media({ downloads: [down("A", { state: "done", progress: 1, doneAt: ago(1) })] }) }), "downloads");
  assert.deepEqual([done?.big, done?.sub], ["All here", "One landed in the last day."]);
});

test("a raw name loses its dots, year and quality marks, and never ends up empty", () => {
  assert.equal(plainName("Slow.River.2025.2160p.WEB-DL.x265-GRP.mkv"), "Slow River");
  assert.equal(plainName("Harbour_Watch_S02E05_720p"), "Harbour Watch S02E05");
  assert.equal(plainName("Madame.Web.2024.1080p.WEB-DL.mkv"), "Madame Web");
  assert.equal(plainName("A.Proper.Garden.2006.PROPER.1080p"), "A Proper Garden");
  assert.equal(plainName("Slow.River.(2025).WEB"), "Slow River");
  assert.equal(plainName("Harbour.Watch.S02E05.WEB.x264"), "Harbour Watch S02E05");
  assert.equal(plainName("Harbour.Watch.S02E05.The.Long.Night.WEB.H264-GRP"), "Harbour Watch S02E05 The Long Night");
  assert.equal(plainName("Harbour.Watch.S02E05.The.Long.Night.PROPER.1080p.WEB"), "Harbour Watch S02E05 The Long Night");
  assert.equal(plainName("Harbour.Watch.S02E05.The.Long.Night.WEB.720p.x264"), "Harbour Watch S02E05 The Long Night");
  assert.equal(plainName("2049"), "2049");
  assert.equal(plainName("1080p"), "1080p");
  assert.equal(plainName("Northern Lights"), "Northern Lights");
});

test("Everything counts it all, shows films and shows, and offers only what Jarvis can do", async () => {
  const everything = body(await read({ library: library() }), "everything");
  assert.deepEqual([everything?.big, everything?.sub], ["475 things", "Say a name, or “something funny”."]);
  assert.deepEqual(everything?.rows, [["Not watched", "188"], ["Longest", "A Space Film"], ["Pick for me", "“surprise me”"]]);
  const draw = everything?.draw as { rows: { name: string; posters: { key: string }[] }[]; picks: Record<string, { sub: string }> };
  assert.deepEqual(draw.rows.map((row) => [row.name, row.posters.length]), [["Films", 2], ["Shows", 1]]);
  assert.equal(draw.picks.row0x1.sub, "Film, 2024. 1 h 40. You’ve seen it.");
  assert.equal(body(await read({ library: library(shelves({ funny: 0 })) }), "everything")?.sub, "Say a name and I’ll find it.");
  const alone = body(await read({ library: library(), help: () => ({ finds: false, plays: false }) }), "everything");
  assert.ok(!JSON.stringify(alone).includes("“"));
  const films = Array.from({ length: 16 }, (_, n) => item(n + 20));
  const only = body(await read({ library: library(shelves({ shelves: [{ id: "library-a", name: "Films", kind: "library", total: 40, items: films }] })) }), "everything");
  assert.deepEqual((only?.draw as { rows: { name: string; posters: unknown[] }[] }).rows.map((row) => [row.name, row.posters.length]), [["Films", 7], ["", 7]]);
});

test("a title put up by name or as a surprise takes Everything over and the page opens on it", async () => {
  const page = await read({ library: library(shelves(), id(90)) });
  assert.equal(page.opens, "everything");
  const shown = body(page, "everything");
  assert.deepEqual([shown?.kick, shown?.big, shown?.sub], ["Documentary", "Ocean Documentary", "Show, 2022. 2 series, 6 episodes. Made-up seas."]);
  assert.deepEqual(shown?.rows, [["Up to", "Series 2, episode 3"], ["You’re", "14 min in"], ["Say", "“play it”"]]);
  const guest = body(await read({ library: library(shelves(), id(90)) }, { guest: true }), "everything");
  assert.deepEqual(guest?.rows, []);
});

test("guests lose Carry on, Downloads, who asked and what isn't watched, and nothing of them is anywhere on the page", async () => {
  const page = await read({ library: library(), media: media({ newest: [fresh(1)], requests: [asked()], downloads: [down("Secret.Raw.Name")] }) }, { guest: true });
  assert.deepEqual([body(page, "everything")?.sub, body(page, "everything")?.rows], ["The best rated ones are up here.", [["Longest", "A Space Film"]]], "he finds nothing for a guest, so it isn't offered");
  assert.deepEqual(page.tabs.map((tab) => tab.id), ["media", "everything"]);
  assert.equal(page.opens, "media");
  assert.doesNotMatch(JSON.stringify(page), /Ocean|Secret|asked for|Not watched|surprise|You’ve seen/);
  const helps = { finds: true, plays: true };
  assert.match(JSON.stringify(everythingBody(shelves(), false, helps).rows), /Not watched.*surprise/);
  assert.doesNotMatch(JSON.stringify(everythingBody(shelves(), true, helps).rows), /Not watched|surprise/, "even if the library had said how many");
  const film = { ...series, type: "film" as const, progress: 0.4 };
  const share = (guest: boolean) => (shownBody(film, guest, helps).draw as { posters: { share: number | null }[] }).posters[0].share;
  assert.deepEqual([share(false), share(true)], [0.4, null], "nor how far into a film he is");
});

test("a source that doesn't answer blanks only its own tabs, with when it last worked", async () => {
  let up = true;
  const reader = libraryLook({ library: { ...library(), shelves: async () => (up ? shelves() : shelves({ source: failed, counts: { films: null, shows: null }, shelves: [] })) }, media: media({ newest: [fresh(1)] }), help }) as NonNullable<ReturnType<typeof libraryLook>>;
  await reader(ask());
  up = false;
  const page = await reader(ask({ now: new Date(now.getTime() + 60_000) }));
  assert.deepEqual(page.tabs.map((tab) => tab.body?.state), ["failed", "ok", "empty", "failed"]);
  assert.equal(page.tabs[0].body?.sub, "It last worked at 20:32. I’ll keep trying.");
  assert.equal(page.under, "What there is to watch");
  const none = await read({ library: { ...library(), shelves: async () => { throw new Error("no"); } }, media: { page: async () => { throw new Error("no"); } } });
  assert.deepEqual(none.tabs.map((tab) => [tab.body?.state, tab.body?.big, tab.body?.draw]), [["failed", "From Jellyfin", null], ["failed", "From Jellyfin", null], ["failed", "From qBittorrent", null], ["failed", "From Jellyfin", null]]);
});

test("one that hasn't answered since yesterday says so, never just the time", async () => {
  let up = true;
  const gone = () => { throw new Error("no"); };
  const reader = libraryLook({ library: { ...library(), shelves: async () => (up ? shelves() : gone()) }, media: { page: async () => (up ? media().page() : gone()) }, help }) as NonNullable<ReturnType<typeof libraryLook>>;
  await reader(ask());
  up = false;
  const page = await reader(ask({ now: new Date(now.getTime() + 24 * 3_600_000) }));
  assert.deepEqual(page.tabs.map((tab) => tab.body?.sub), Array(4).fill("It last worked at 20:32 yesterday. I’ll keep trying."));
});

test("a day when more finished than the hub lists is at least that many", () => {
  const done = (count: number) => plain(downloadsBody({ downloads: Array.from({ length: count }, (_, i) => down(`One ${i}`, { progress: 1, state: "seeding", etaSeconds: null, doneAt: new Date(now.getTime() - 3_600_000).toISOString() })), downloadTotals: { coming: 0, stuck: 0, speed: null }, requestsOn: false }, null, now, help())) as { sub: string };
  assert.deepEqual([done(7).sub, done(8).sub], ["Seven landed in the last day.", "At least eight landed in the last day."]);
});

test("a count Jellyfin didn't give is never a total of the other one, and titles it can't show leave no drawing", () => {
  assert.equal(everythingBody(shelves({ counts: { films: null, shows: 63 } }), false, help()).big, "Films and shows");
  const none = everythingBody(shelves({ shelves: [] }), false, help());
  assert.deepEqual([plain(none.big), none.draw], ["475 things", null]);
});

test("the Downloads tab, when it's the one asked for, is read the quick way; every other tab, a guest, downloads switched off and a reader with no quick way get the page", async () => {
  const counted = (quick = true) => {
    const asked = { page: 0, quick: 0 };
    const one = media({ downloads: [down("Slow.River")] });
    const fast = media({ downloads: [down("Slow.River"), down("Winter.Road")] });
    const parts: NonNullable<LibraryParts["media"]> = { page: async () => (asked.page += 1, one.page()), ...(quick ? { quick: async () => (asked.quick += 1, fast.page()) } : {}) };
    return { asked, parts };
  };
  const on = counted();
  const shown = await read({ library: library(), media: on.parts, spaceGB: async () => 301 }, { tab: "downloads" });
  assert.deepEqual(on.asked, { page: 0, quick: 1 });
  assert.equal(body(shown, "downloads")?.big, "2 coming", "and it's the quick answer that's shown");
  for (const tab of [null, "library", "media", "everything"]) {
    const other = counted();
    const page = await read({ library: library(), media: other.parts }, { tab });
    assert.deepEqual(other.asked, { page: 1, quick: 0 }, String(tab));
    assert.equal(body(page, "downloads")?.big, "1 coming", String(tab));
  }
  const guest = counted();
  await read({ library: library(), media: guest.parts }, { tab: "downloads", guest: true });
  assert.deepEqual(guest.asked, { page: 1, quick: 0 }, "a guest");
  const off = counted();
  await read({ media: off.parts, sources: { newest: true, coming: false, downloads: false } }, { tab: "downloads" });
  assert.deepEqual(off.asked, { page: 1, quick: 0 }, "downloads off");
  const plainReader = counted(false);
  const old = await read({ media: plainReader.parts }, { tab: "downloads" });
  assert.deepEqual(plainReader.asked, { page: 1, quick: 0 });
  assert.equal(body(old, "downloads")?.big, "1 coming");
});
