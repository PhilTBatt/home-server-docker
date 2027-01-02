import { dice, hashOf, pictureFor } from "./house-pictures.mjs";
import { jpeg, json, nothing, sent } from "./house-replies.mjs";

const hourMs = 3_600_000;
const dayMs = 24 * hourMs;
const ticks = (minutes) => Math.round(minutes * 600_000_000);
const idOf = (kind, index) => `de30${kind}${String(index).padStart(28 - kind.length, "0")}`;
const person = { id: 1, displayName: "You" };

const films = [
  ["The Lighthouse Shift", 2024, 108, "Mystery", "boat", 4, "A night keeper finds someone else's handwriting in the log, dated tomorrow."],
  ["Paper Aeroplane Club", 2022, 96, "Comedy", "peaks", 7, "Four neighbours set out to break a very small world record."],
  ["Under the Glass Sea", 2023, 121, "Adventure", "waves", 1, "A mapmaker follows a river that only runs at night."],
  ["Nine Minutes to Mars", 2021, 114, "Science Fiction", "stars", 0, "The slowest rescue in history has one chance to hurry."],
  ["The Clockmaker's Dog", 2019, 89, "Family", "rings", 6, "He can't tell the time, but he knows when something's wrong."],
  ["Copper Lane", 2025, 102, "Drama", "city", 2, "Three generations, one shop, and a lease that ends on Friday."],
  ["A Kettle for the Ghost", 2020, 94, "Comedy", "door", 9, "The flat was cheap, and the ghost takes two sugars."],
  ["High Ground", 2018, 117, "Adventure", "peaks", 5, "Two rival climbers get snowed in with one good sleeping bag."],
  ["Static and Snow", 2026, 99, "Mystery", "bars", 8, "A radio host takes a call from a town that was flooded years ago."],
  ["The Long Way Over", 2017, 131, "Adventure", "dusk", 2, "A ferry, a feud and a piano that won't stay tied down."],
  ["Round and Round", 2024, 86, "Family", "tiles", 3, "A lost toy robot rides the circle line for a week."],
  ["The Understudies", 2023, 104, "Comedy", "city", 8, "Opening night, no cast, and the audience are already seated."],
  ["Salt Dock", 2022, 110, "Mystery", "boat", 1, "Every crate is on the list, except the one that's humming."],
  ["Winter Orchard", 2016, 98, "Drama", "dusk", 9, "A family comes home for one last harvest."],
];
const shows = [
  ["Tidewell", 2022, "Mystery", "waves", 4, 3, "A harbour town, a stubborn sergeant, and a tide that brings things back.", ["Low Water", "The Wrong Boat", "Gull Season", "Everything in Its Net", "Two Bells", "High Tide"]],
  ["Small Repairs", 2024, "Comedy", "tiles", 1, 2, "A mending cafe where nothing that breaks is ever just the toaster.", ["Toaster", "Accordion", "Bicycle", "Wedding Cake", "Kettle", "Front Door"]],
  ["Moon Allotment", 2023, "Science Fiction", "stars", 5, 2, "Six gardeners, one crater and a strict rule about shed heights.", ["Ground Frost", "The Shed", "Visitors", "Slugs", "Harvest", "Long Night"]],
  ["The Night Bus", 2021, "Drama", "city", 0, 4, "One route, one driver, and a different story at every stop.", ["Terminus", "Request Stop", "Lost Property", "Diversion", "Last One Home", "First Light"]],
  ["Otto and the Weather", 2025, "Family", "rings", 7, 1, "A boy and a barometer with opinions.", ["Mostly Cloudy", "A Bit of a Breeze", "Hail", "Sunny Spells", "Fog", "Snow Day"]],
];

export function createMedia(now) {
  const at = (days) => new Date(now - days * dayMs).toISOString();
  const library = [];
  const add = (item) => (library.push(item), item);
  films.forEach(([name, year, minutes, genre, scene, paint, about], index) => {
    const seen = index % 3 === 1;
    const into = { 2: 0.41, 8: 0.72 }[index] ?? 0;
    add({ Id: idOf("f", index), Name: name, Type: "Movie", ProductionYear: year, RunTimeTicks: ticks(minutes), Overview: about, Genres: [genre], CommunityRating: 9 - index * 0.17, DateCreated: at([1, 34, 61, 90, 120, 4, 150, 200, 9, 260, 17, 75, 24, 300][index]), ImageTags: { Primary: "a" }, ProviderIds: { Tmdb: String(900_000 + index) }, UserData: { Played: seen, PlaybackPositionTicks: ticks(minutes * into), ...(seen || into > 0 ? { LastPlayedDate: at(into > 0 ? index / 4 : index * 9) } : {}) }, art: { scene, paint }, parent: idOf("d", 0) });
  });
  shows.forEach(([name, year, genre, scene, paint, seasons, about, names], index) => {
    const series = add({ Id: idOf("c", index), Name: name, Type: "Series", ProductionYear: year, Overview: about, Genres: [genre], CommunityRating: 8.8 - index * 0.2, DateCreated: at(40 + index * 50), ImageTags: { Primary: "a" }, UserData: { Played: index === 3, ...(index === 3 ? { LastPlayedDate: at(20) } : {}) }, art: { scene, paint }, parent: idOf("d", 1) });
    const last = [13, 4, 7, 23, 2][index];
    for (let turn = 0; turn < seasons * names.length; turn += 1) {
      const minutes = 38 + (hashOf(`${name}${turn}`) % 16);
      add({ Id: idOf(`e${index}a`, turn), Name: turn < names.length ? names[turn] : `${names[turn % names.length]}, again`.replace(/, again$/, turn < names.length * 2 ? " Returns" : turn < names.length * 3 ? " at Night" : " at Last"), Type: "Episode", SeriesName: name, SeriesId: series.Id, SeriesPrimaryImageTag: "a", ParentIndexNumber: Math.floor(turn / names.length) + 1, IndexNumber: (turn % names.length) + 1, ProductionYear: year, RunTimeTicks: ticks(minutes), Genres: [genre], DateCreated: at(index === 4 ? 2 + (seasons * names.length - turn) * 7 : 30 + index * 40 + (seasons * names.length - turn) * 7), UserData: { Played: turn < last, PlaybackPositionTicks: turn === last && index < 2 ? ticks(minutes * 0.35) : 0, ...(turn <= last && index < 2 ? { LastPlayedDate: at(0.9 + index + (last - turn)) } : {}) } });
    }
  });
  const find = (id) => library.find((one) => one.Id === id);
  const bare = ({ art: _art, parent: _parent, ...item }) => item;
  const sessions = [
    { Id: "de3050000000000000000000000000a1", DeviceName: "Living room TV", Client: "Jellyfin Android TV", SupportsRemoteControl: true, PlayableMediaTypes: ["Audio", "Video"], UserName: "You", LastActivityDate: at(0) },
    { Id: "de3050000000000000000000000000a2", DeviceName: "Bedroom TV", Client: "Jellyfin Android TV", SupportsRemoteControl: true, PlayableMediaTypes: ["Audio", "Video"], UserName: "You", LastActivityDate: at(0.02) },
  ];
  let watching = null;
  const shownSessions = (now) => sessions.map((one) => {
    if (watching?.session !== one.Id) return one;
    const item = bare(find(watching.item));
    const position = watching.from + (now - watching.since) * 10_000;
    if (position >= item.RunTimeTicks) return one;
    return { ...one, NowPlayingItem: item, PlayState: { PositionTicks: position, IsPaused: false } };
  });

  const listed = (ask) => {
    const has = (name) => ask.query.get(name);
    const kinds = (has("IncludeItemTypes") ?? "Movie,Series").split(",");
    const words = has("searchTerm")?.toLowerCase();
    const filters = has("Filters") ?? "";
    let found = library.filter((one) => kinds.includes(one.Type)
      && (has("ParentId") === null || one.parent === has("ParentId"))
      && (has("Genres") === null || one.Genres.includes(has("Genres")))
      && (words === undefined || one.Name.toLowerCase().includes(words) || (one.Type !== "Episode" && one.Genres.join(" ").toLowerCase().includes(words)))
      && (!filters.includes("IsUnplayed") || !one.UserData.Played)
      && (!filters.includes("IsPlayed") || one.UserData.Played));
    const sort = (has("SortBy") ?? "SortName").split(",")[0];
    const value = { CommunityRating: (one) => one.CommunityRating ?? 0, DateCreated: (one) => Date.parse(one.DateCreated), DatePlayed: (one) => Date.parse(one.UserData.LastPlayedDate ?? 0), Runtime: (one) => one.RunTimeTicks ?? 0, Random: () => Math.random() }[sort] ?? ((one) => one.Name.replace(/^The /, ""));
    const keyed = found.map((one) => ({ one, key: value(one) })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    found = (has("SortOrder") === "Descending" ? keyed.reverse() : keyed).map(({ one }) => one);
    const from = Number(has("StartIndex") ?? "0");
    return json({ Items: found.slice(from, from + Number(has("Limit") ?? "100")).map(bare), TotalRecordCount: found.length });
  };

  function jellyfin(ask, now) {
    const { path } = ask;
    if (path === "/Items/Counts") return json({ MovieCount: films.length, SeriesCount: shows.length, EpisodeCount: library.filter((one) => one.Type === "Episode").length });
    if (path === "/System/Info/Public" || path === "/System/Info") return json({ Version: "10.11.0", ServerName: "home" });
    if (path === "/Library/Refresh") return nothing();
    if (path === "/Users/Me") return json({ Name: "home-hub", Id: ask.query.get("userId") ?? "", Policy: { IsAdministrator: false, EnableRemoteControlOfOtherUsers: false } });
    if (path === "/UserViews") return json({ Items: [{ Id: idOf("d", 0), Name: "Films", CollectionType: "movies" }, { Id: idOf("d", 1), Name: "Shows", CollectionType: "tvshows" }] });
    if (path === "/UserItems/Resume") return json({ Items: library.filter((one) => one.UserData.PlaybackPositionTicks > 0).sort((a, b) => Date.parse(b.UserData.LastPlayedDate) - Date.parse(a.UserData.LastPlayedDate)).map(bare) });
    if (path === "/Items/Latest") {
      const newest = library.filter((one) => one.Type !== "Episode").map((one) => ({ one, when: one.Type === "Movie" ? one.DateCreated : library.filter((other) => other.SeriesId === one.Id).map((other) => other.DateCreated).sort().at(-1) }));
      return json(newest.sort((a, b) => b.when.localeCompare(a.when)).slice(0, Number(ask.query.get("Limit") ?? "20")).map(({ one }) => bare(one)));
    }
    if (path === "/Items") return listed(ask);
    if (path === "/Sessions") return json(shownSessions(now));
    const playing = /^\/Sessions\/([0-9a-f]+)\/Playing$/.exec(path);
    if (playing !== null && ask.method === "POST") {
      const item = find(ask.query.get("itemIds"));
      if (item === undefined) return json({}, 404);
      watching = { session: playing[1], item: item.Id, since: now, from: Number(ask.query.get("startPositionTicks") ?? "0") };
      return nothing();
    }
    const picture = /^\/Items\/([0-9a-f]{32})\/Images\/Primary$/.exec(path);
    if (picture !== null) {
      const item = find(picture[1]);
      return item?.art === undefined ? null : jpeg(pictureFor(item.Name, { width: 224, height: 336, ...item.art }));
    }
    if (path === "/Shows/NextUp") {
      const next = library.find((one) => one.Type === "Episode" && (ask.query.get("seriesId") === null || one.SeriesId === ask.query.get("seriesId")) && !one.UserData.Played);
      return json({ Items: next === undefined ? [] : [bare(next)] });
    }
    const show = /^\/Shows\/([0-9a-f]{32})\/(Episodes|Seasons)$/.exec(path);
    if (show !== null) {
      const episodes = library.filter((one) => one.SeriesId === show[1]);
      return json({ Items: show[2] === "Episodes" ? episodes.map(bare) : [...new Set(episodes.map((one) => one.ParentIndexNumber))].map((season) => ({ IndexNumber: season, Name: `Season ${season}` })) });
    }
    const one = /^\/Items\/([0-9a-f]{32})$/.exec(path);
    if (one !== null && find(one[1]) !== undefined) return json(bare(find(one[1])));
    return null;
  }

  const torrents = [
    ["Heron Linux 28.04 desktop", 5_800_000_000, 0.46, 9_200_000, "downloading", 0],
    ["Open Film Archive: The Tin Comet, restored", 7_100_000_000, 0.18, 4_100_000, "downloading", 0],
    ["Fernley from above, open map pictures", 2_300_000_000, 0.71, 0, "stoppedDL", 0],
    ["Puffin Linux 13 server", 690_000_000, 1, 0, "stalledUP", 3],
    ["Open Film Archive: Harbour Scenes", 3_900_000_000, 1, 0, "uploading", 22],
  ].map(([name, size, progress, speed, state, hours], index) => ({ name, size, state, speed, hash: dice(name)().toString(16).slice(2).padEnd(8, "a").slice(0, 8).repeat(5), from: progress, since: now, completion_on: progress === 1 ? Math.floor((now - hours * hourMs) / 1000) : 0, added_on: Math.floor((now - (hours + 1 + index) * hourMs) / 1000) }));
  const torrentOf = (one, now) => {
    const moving = one.state === "downloading";
    const speed = moving ? Math.round(one.speed * (0.8 + 0.3 * Math.sin(now / 21_000 + one.size))) : 0;
    const progress = moving ? Math.min(1, one.from + ((now - one.since) / 1000) * (one.speed / one.size)) : one.from;
    if (moving && progress >= 1) Object.assign(one, { state: "uploading", from: 1, completion_on: Math.floor(now / 1000) });
    const done = Math.round(one.size * progress);
    return { name: one.name, hash: one.hash, size: one.size, total_size: one.size, progress, state: one.state, dlspeed: speed, upspeed: one.state === "uploading" ? 310_000 : 0, eta: speed > 0 ? Math.round((one.size - done) / speed) : 8_640_000, amount_left: one.size - done, completed: done, downloaded: done, num_seeds: 14, num_complete: 61, completion_on: one.completion_on, added_on: one.added_on, category: "", ratio: 1.2 };
  };
  function qbittorrent(ask, now) {
    if (ask.path === "/api/v2/torrents/info") {
      const filter = ask.query.get("filter") ?? "all";
      const hashes = ask.query.get("hashes")?.split("|");
      const shown = torrents.map((one) => torrentOf(one, now));
      return json(shown.filter((one) => (hashes === undefined || hashes.includes(one.hash)) && (filter === "all" || (filter === "completed") === (one.progress >= 1))));
    }
    const action = /^\/api\/v2\/torrents\/(stop|start)$/.exec(ask.path)?.[1];
    if (action !== undefined) {
      for (const hash of (new URLSearchParams(ask.body).get("hashes") ?? "").split("|")) {
        const one = torrents.find((torrent) => torrent.hash === hash);
        if (one === undefined) continue;
        const { progress } = torrentOf(one, now);
        Object.assign(one, { from: progress, since: now, speed: one.speed || 5_200_000, state: progress >= 1 ? (action === "stop" ? "stoppedUP" : "uploading") : action === "stop" ? "stoppedDL" : "downloading" });
      }
      return nothing(200);
    }
    return ask.path.startsWith("/api/v2/") ? json({}) : null;
  }

  const poster = [{ coverType: "poster", url: "/poster.jpg" }];
  function sonarr(ask, now) {
    if (ask.path === "/api/v3/queue") return json({ records: [] });
    if (ask.path === "/api/v3/calendar") {
      const evening = Math.floor(now / dayMs) * dayMs + 20 * hourMs;
      return json([[0, 1, 4, 3], [2, 1, 7, 6], [5, 0, 4, 2], [7, 0, 5, 9]].map(([days, , show, episode], index) => {
        const which = show % shows.length;
        return { id: index + 1, seriesId: which + 1, seasonNumber: shows[which][5] + 1, episodeNumber: episode, title: ["Cold Frames", "Spare Parts", "The Third Boat", "Night Ferry"][index], airDateUtc: new Date(evening + days * dayMs).toISOString(), hasFile: false, series: { id: which + 1, title: shows[which][0], images: poster } };
      }));
    }
    const picture = /^\/api\/v3\/mediacover\/(\d+)\//i.exec(ask.path);
    if (picture !== null && shows[picture[1] - 1] !== undefined) return jpeg(pictureFor(shows[picture[1] - 1][0], { width: 224, height: 336, scene: shows[picture[1] - 1][3], paint: shows[picture[1] - 1][4] }));
    return null;
  }
  const coming = [["The Cartographer's Cat", 6, "rings", 2], ["Everyone at the Ferry", 19, "boat", 9], ["Brass Birds", 33, "bars", 6]];
  function radarr(ask, now) {
    if (ask.path === "/api/v3/queue") return json({ records: [{ downloadId: torrents[1].hash, movie: { id: 9, title: "The Tin Comet", images: poster } }] });
    if (ask.path === "/api/v3/calendar") return json(coming.map(([title, days], index) => ({ id: index + 1, title, year: new Date(now).getUTCFullYear(), digitalRelease: new Date(Math.floor(now / dayMs) * dayMs + days * dayMs + 9 * hourMs).toISOString(), hasFile: false, images: poster })));
    const picture = /^\/api\/v3\/mediacover\/(\d+)\//i.exec(ask.path);
    if (picture === null) return null;
    const [title, , scene, paint] = coming[picture[1] - 1] ?? ["The Tin Comet", 0, "stars", 2];
    return jpeg(pictureFor(title, { width: 224, height: 336, scene, paint }));
  }

  const catalogue = [
    ...films.map(([title, year], index) => ({ id: 900_000 + index, kind: "movie", title, year, status: 5 })),
    ...shows.map(([title, year], index) => ({ id: 910_000 + index, kind: "tv", title, year, status: 5 })),
    ...[["The Cartographer's Cat", 2026, "movie", 3], ["Everyone at the Ferry", 2026, "movie", 2], ["Brass Birds", 2026, "movie", 1], ["The Tin Comet", 1931, "movie", 3], ["Postcards to Nobody", 2023, "movie", 1], ["The Marmalade Files", 2024, "tv", 1], ["Lantern Bay", 2025, "tv", 3], ["Seven Umbrellas", 2021, "movie", 1]].map(([title, year, kind, status], index) => ({ id: 920_000 + index, kind, title, year, status })),
  ];
  const asked = [[920_006, 2, 0.4], [920_000, 2, 1.3], [920_001, 1, 2.1], [910_004, 2, 12], [900_010, 2, 17]].map(([id, status, days]) => ({ id, status, at: at(days) }));
  function seerr(ask, now) {
    const shape = (one) => ({ id: one.id, mediaType: one.kind, ...(one.kind === "movie" ? { title: one.title, releaseDate: `${one.year}-05-01` } : { name: one.title, firstAirDate: `${one.year}-05-01` }), ...(one.status === 1 ? {} : { mediaInfo: { status: one.status } }) });
    if (ask.path === "/api/v1/search") {
      const words = (ask.query.get("query") ?? "").toLowerCase().split(/\s+/).filter((word) => word.length > 1);
      return json({ results: catalogue.filter((one) => words.some((word) => one.title.toLowerCase().includes(word))).map(shape) });
    }
    if (ask.path === "/api/v1/request" && ask.method === "POST") {
      const one = catalogue.find((other) => other.id === sent(ask).mediaId);
      if (one === undefined) return json({ message: "Not found" }, 404);
      if (one.status > 1) return json({ message: "Already asked for" }, 409);
      one.status = 3;
      asked.unshift({ id: one.id, status: 2, at: new Date(now).toISOString() });
      return json({ id: asked.length, status: 2 }, 201);
    }
    if (ask.path === "/api/v1/request") return json({ results: asked.slice(0, Number(ask.query.get("take") ?? "20")).map((one, index) => {
      const media = catalogue.find((other) => other.id === one.id);
      return { id: index + 1, type: media.kind, status: one.status, createdAt: one.at, requestedBy: person, media: { mediaType: media.kind, tmdbId: one.id, status: media.status } };
    }) });
    const one = catalogue.find((other) => other.id === Number(/^\/api\/v1\/(?:movie|tv)\/(\d+)$/.exec(ask.path)?.[1]));
    return one === undefined ? null : json(shape(one));
  }
  const hosts = { jellyfin, qbittorrent, sonarr, radarr, seerr };
  return { answer: (ask, now) => hosts[ask.host]?.(ask, now) ?? null, films, shows };
}
