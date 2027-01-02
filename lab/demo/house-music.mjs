import { dice, pictureFor } from "./house-pictures.mjs";
import { jpeg, json, nothing, sent } from "./house-replies.mjs";

const albums = [
  ["Night Ferry", "The Paper Harbour", 2021, "boat", 4, ["Slow Lantern", "Small Machines", "Harbour Lights Off", "The Long Way Over"]],
  ["Nine Doors", "Halden Row", 2019, "door", 2, ["Nine Doors", "Orchard Road", "Second Kettle", "Leave the Porch On"]],
  ["Tide Tables", "Marrow & Pine", 2023, "waves", 3, ["Coastline", "Field Notes", "Low Water", "Gulls at the Window"]],
  ["Winter Radio", "Kettle Moon", 2020, "stars", 8, ["Winter Radio", "Bright Side Down", "Signal Hill", "Static and Snow"]],
  ["Ten Past Four", "Juno Farrow", 2024, "dusk", 0, ["Ten Past Four", "Borrowed Coat", "Every Other Sunday"]],
  ["Concrete Gardens", "Velvet Ladder", 2022, "city", 9, ["Concrete Gardens", "Lift Music for Ghosts", "Roof Access"]],
  ["Loose Change", "Otto & the Understudies", 2018, "tiles", 7, ["Loose Change", "Understudy Shuffle", "Bus Lane Waltz"]],
  ["High Ground", "Sable Peaks", 2025, "peaks", 6, ["High Ground", "Cairn", "Map With No Legend"]],
  ["Round and Round", "Pocket Orbit", 2023, "rings", 1, ["Round and Round", "Spare Keys", "Good Dog"]],
  ["Warm Up", "The Soldering Club", 2026, "bars", 5, ["Warm Up", "Flux", "Breadboard Blues"]],
];
const lists = [
  ["Kitchen, loud", [25, 19, 31, 16, 24, 27, 4, 20]],
  ["Slow evenings", [0, 9, 12, 8, 16, 5, 2, 15, 11]],
  ["Workshop", [31, 32, 30, 28, 19, 13, 1, 22]],
  ["Train home", [3, 8, 14, 23, 25, 10, 17]],
  ["Sunday washing up", [18, 21, 24, 6, 26, 29, 7]],
];
const idOf = (kind, index) => `demo${kind}${String(index).padStart(16, "0")}`;
const songs = albums.flatMap(([, , , , , names], album) => names.map((name) => ({ name, album })));
songs.forEach((song, index) => Object.assign(song, { id: idOf("track", index), length: 150_000 + Math.floor(dice(song.name)() * 130) * 1000 }));

const person = { id: "demo", display_name: "You" };
const artistOf = (album) => ({ type: "artist", id: idOf("artist", album), name: albums[album][1], uri: `spotify:artist:${idOf("artist", album)}` });
const albumOf = (album) => ({ type: "album", id: idOf("album", album), name: albums[album][0], uri: `spotify:album:${idOf("album", album)}`, release_date: String(albums[album][2]), total_tracks: albums[album][5].length, artists: [artistOf(album)], images: [300, 64].map((width) => ({ url: `https://i.scdn.co/image/${idOf("cover", album)}`, width, height: width })) });
const trackOf = (index) => ({ type: "track", id: songs[index].id, name: songs[index].name, uri: `spotify:track:${songs[index].id}`, duration_ms: songs[index].length, artists: [artistOf(songs[index].album)], album: albumOf(songs[index].album), is_playable: true });
const listOf = (index, made) => ({ type: "playlist", id: idOf("list", index), name: made[index].name, uri: `spotify:playlist:${idOf("list", index)}`, owner: person, collaborative: false, public: false, items: { total: made[index].tracks.length }, tracks: { total: made[index].tracks.length } });
const numberIn = (uri) => Number(/(\d{16})$/.exec(uri ?? "")?.[1] ?? "NaN");

export function createMusic(now) {
  const devices = [["Living room speaker", "Speaker", 38], ["Kitchen speaker", "Speaker", 30], ["Phone", "Smartphone", 60]].map(([name, type, volume], index) => ({ id: idOf("device", index), name, type, is_active: index === 0, is_private_session: false, is_restricted: false, supports_volume: true, volume_percent: volume }));
  const made = lists.map(([name, tracks]) => ({ name, tracks }));
  const player = { playing: true, since: now - 47_000, into: 0, line: [...lists[1][1]], at: 0, queue: [], shuffle: false, repeat: "context", context: `spotify:playlist:${idOf("list", 1)}`, on: null };
  const played = lists[1][1].slice(3).map((track, index, all) => ({ track, at: now - (all.length - index) * 230_000 }));
  const current = () => player.on ?? player.line[player.at];
  const into = (at) => (player.playing ? at - player.since : player.into);
  const start = (at) => Object.assign(player, { since: at, into: 0 });
  const step = (at, by = 1) => {
    played.push({ track: current(), at });
    if (played.length > 50) played.shift();
    if (by > 0 && player.queue.length > 0) player.on = player.queue.shift();
    else {
      player.on = null;
      player.at = player.shuffle && by > 0 ? (player.at + 1 + Math.floor(Math.random() * (player.line.length - 1 || 1))) % player.line.length : (player.at + by + player.line.length) % player.line.length;
    }
    start(at);
  };
  const settle = (now) => {
    for (let turn = 0; player.playing && into(now) >= songs[current()].length && turn < 500; turn += 1) {
      const ended = player.since + songs[current()].length;
      if (player.repeat === "track") start(ended);
      else step(ended);
    }
  };
  const active = () => devices.find((one) => one.is_active);
  const choose = (id) => {
    if (devices.some((one) => one.id === id)) for (const one of devices) one.is_active = one.id === id;
  };
  const tracksOf = (uri) => {
    const number = numberIn(uri);
    if (uri.startsWith("spotify:playlist:")) return made[number]?.tracks;
    if (uri.startsWith("spotify:album:")) return songs.flatMap((song, index) => (song.album === number ? [index] : []));
    if (uri.startsWith("spotify:artist:")) return songs.flatMap((song, index) => (albums[song.album][1] === albums[number]?.[1] ? [index] : []));
    return undefined;
  };
  const play = (ask, now) => {
    const { uris, context_uri: context, offset } = sent(ask);
    if (Array.isArray(uris)) {
      const line = uris.map(numberIn).filter((index) => songs[index] !== undefined);
      if (line.length === 0) return json({ error: { status: 404, message: "Resource not found" } }, 404);
      const near = songs.map((_, index) => index).filter((index) => songs[index].album === songs[line[0]].album && !line.includes(index));
      Object.assign(player, { line: [...line, ...near], at: 0, on: null, context: null, playing: true });
      start(now);
    } else if (typeof context === "string") {
      const line = tracksOf(context);
      if (line === undefined || line.length === 0) return json({ error: { status: 404, message: "Resource not found" } }, 404);
      Object.assign(player, { line: [...line], at: Math.min(line.length - 1, offset?.position ?? 0), on: null, context, playing: true });
      start(now);
    } else if (!player.playing) Object.assign(player, { since: now - player.into, playing: true });
    return nothing();
  };
  const search = (ask) => {
    const words = (ask.query.get("q") ?? "").toLowerCase().replace(/\b(track|artist|album):/g, " ").replace(/[^a-z0-9 ]/g, " ").split(" ").filter((word) => word.length > 1 && !["the", "by", "and", "some", "of"].includes(word));
    const most = Number(ask.query.get("limit") ?? "10") || 10;
    const best = (list, wordsOf, shape) => {
      const scored = list.map((_, index) => ({ index, score: words.filter((word) => wordsOf(index).toLowerCase().includes(word)).length })).filter((one) => one.score > 0).sort((a, b) => b.score - a.score || a.index - b.index);
      return { items: scored.slice(0, most).map((one) => shape(one.index)), total: scored.length };
    };
    const byAlbum = (index) => `${albums[index][0]} ${albums[index][1]}`;
    return json({
      tracks: best(songs, (index) => `${songs[index].name} ${byAlbum(songs[index].album)}`, trackOf),
      albums: best(albums, byAlbum, albumOf),
      artists: best(albums, (index) => albums[index][1], artistOf),
      playlists: best(made, (index) => made[index].name, (index) => listOf(index, made)),
    });
  };

  function answer(ask, now) {
    if (ask.host === "accounts.spotify.com") return json({ access_token: "demo-spotify-access-token", token_type: "Bearer", expires_in: 3600, scope: "user-read-playback-state user-modify-playback-state user-read-currently-playing user-read-recently-played playlist-read-private" });
    if (ask.host === "i.scdn.co") {
      const album = albums[numberIn(ask.path)];
      return album === undefined ? null : jpeg(pictureFor(`${album[0]} ${album[1]}`, { scene: album[3], paint: album[4] }));
    }
    settle(now);
    const path = ask.path.replace(/^\/v1/, "");
    if (ask.query.get("device_id")) choose(ask.query.get("device_id"));
    if (ask.method === "GET") {
      if (path === "/me") return json({ ...person, product: "premium", country: "GB" });
      if (path === "/me/player" || path === "/me/player/currently-playing") return json({ is_playing: player.playing, progress_ms: Math.round(into(now)), item: trackOf(current()), device: active(), shuffle_state: player.shuffle, repeat_state: player.repeat, currently_playing_type: "track", timestamp: now, context: player.context === null ? null : { type: player.context.split(":")[1], uri: player.context }, actions: { disallows: {} } });
      if (path === "/me/player/queue") return json({ currently_playing: trackOf(current()), queue: [...player.queue, ...Array.from({ length: 12 }, (_, index) => player.line[(player.at + 1 + index) % player.line.length])].map(trackOf) });
      if (path === "/me/player/devices") return json({ devices });
      if (path === "/me/player/recently-played") return json({ items: played.filter((one) => one.at > Number(ask.query.get("after") ?? "0")).slice(-Number(ask.query.get("limit") ?? "50")).reverse().map((one) => ({ track: trackOf(one.track), played_at: new Date(one.at).toISOString(), context: null })) });
      if (path === "/me/playlists") return json({ items: made.map((_, index) => listOf(index, made)).slice(Number(ask.query.get("offset") ?? "0")), total: made.length, next: null });
      if (path === "/search") return search(ask);
      if (/^\/playlists\/demolist\d{16}$/.test(path) && made[numberIn(path)] !== undefined) return json(listOf(numberIn(path), made));
      return null;
    }
    if (path === "/me/player/play") return play(ask, now);
    if (path === "/me/player/pause") Object.assign(player, { into: into(now), playing: false });
    else if (path === "/me/player/next") Object.assign(player, { playing: true }, step(now));
    else if (path === "/me/player/previous") into(now) > 4000 ? start(now) : step(now, -1);
    else if (path === "/me/player/seek") {
      const to = Number(ask.query.get("position_ms"));
      Object.assign(player, { into: to, since: now - to });
    } else if (path === "/me/player/volume") active().volume_percent = Number(ask.query.get("volume_percent"));
    else if (path === "/me/player/shuffle") player.shuffle = ask.query.get("state") === "true";
    else if (path === "/me/player/repeat") player.repeat = ask.query.get("state");
    else if (path === "/me/player/queue") player.queue.push(...[numberIn(ask.query.get("uri"))].filter((index) => songs[index] !== undefined));
    else if (path === "/me/player") choose(sent(ask).device_ids?.[0]);
    else if (path === "/me/playlists") {
      made.push({ name: String(sent(ask).name ?? "New playlist"), tracks: [] });
      return json(listOf(made.length - 1, made), 201);
    } else if (/^\/playlists\/demolist\d{16}\/(items|tracks)$/.test(path)) {
      made[Number(/(\d{16})/.exec(path)[1])]?.tracks.push(...(sent(ask).uris ?? []).map(numberIn).filter((index) => songs[index] !== undefined));
      return json({ snapshot_id: "demo" }, 201);
    } else if (path !== "/me/library") return null;
    return nothing();
  }
  return { answer, playing: (now) => (settle(now), player.playing ? trackOf(current()) : null) };
}
