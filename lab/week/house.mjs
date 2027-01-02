export const minuteMs = 60_000;
export const hourMs = 60 * minuteMs;
export const dayMs = 24 * hourMs;

export const home = { id: "home", name: "Home", lat: 10, lon: 20, radius: 120 };
export const office = { id: "office", name: "Office", lat: 10.3, lon: 20.4, radius: 150 };
export const pub = { id: "pub", name: "The Lab Arms", lat: 10.01, lon: 20.012, radius: 80 };
export const places = [home, office, pub];

export const stations = { home: "XAC", change: "XBJ", work: "XEB" };
export const boardUrl = "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetDepartureBoard";
export const arrivalsUrl = "https://api1.raildata.org.uk/example/LDBWS/api/20220120/GetArrBoardWithDetails";
const beszelId = "abcdefghijklmno";

export const songs = [
  ["Slow Lantern", "The Paper Harbour", 214_000],
  ["Nine Doors", "Halden Row", 187_000],
  ["Coastline", "Marrow & Pine", 251_000],
  ["Small Machines", "The Paper Harbour", 199_000],
  ["Bright Side Down", "Kettle Moon", 233_000],
  ["Orchard Road", "Halden Row", 205_000],
  ["Field Notes", "Marrow & Pine", 178_000],
  ["Winter Radio", "Kettle Moon", 262_000],
];

const json = (body, status = 200, headers = {}) => ({ status, body: JSON.stringify(body), headers: { "content-type": "application/json", ...headers } });
const text = (body, status = 200, type = "text/plain; charset=utf-8") => ({ status, body, headers: { "content-type": type } });
const nothing = (status = 204) => ({ status, body: null, headers: {} });
const two = (n) => String(n).padStart(2, "0");
const onePixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export function createHouse(kit) {
  const { londonDayOf, londonLocalMs, dayAfter, trainsOn, standInDelay, standInStations, standInOperator, fixtureFor } = kit;
  const clockOf = (at) => new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  const state = { events: [], down: [], internet: true, music: null, gaming: null, rain: [], frost: [], commits: [], downloads: [], sent: [], beats: 0, asked: {}, missed: {}, watching: null, slow: 0, meter: false };

  const nameOf = (code) => standInStations.find((one) => one.code === code)?.name ?? code;
  const hashOf = (value) => {
    let hash = 2166136261;
    for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
    return hash;
  };
  const trainNow = (train, code) => {
    const index = train.line.stops.findIndex((stop) => stop.code === code);
    if (index < 0) return null;
    const last = index === train.line.stops.length - 1;
    const first = index === 0;
    const arrives = londonLocalMs(train.date, train.start + train.line.stops[index].at);
    const leaves = arrives + (first || last ? 0 : minuteMs);
    return { index, first, last, arrives, leaves, platform: train.line.stops[index].platform, delay: standInDelay(train.identity, train.date), cancelled: last && hashOf(`${train.identity}|${train.date}`) % 13 === 0 };
  };
  const trainsRound = (now) => {
    const day = londonDayOf(now);
    return [dayAfter(day, -1), day, dayAfter(day, 1)].flatMap((date) => trainsOn(date));
  };
  const shown = (booked, delay, cancelled, now) => {
    if (cancelled) return "Cancelled";
    if (now < booked - 2 * hourMs || delay <= 0) return "On time";
    return clockOf(booked + delay * minuteMs);
  };
  const rail = (ask, now) => {
    const crs = ask.path.split("/").pop() ?? "";
    const other = ask.query.get("filterCrs") ?? "";
    const rows = Math.min(Number(ask.query.get("numRows") ?? "5") || 5, 10);
    const arrivals = ask.path.includes("GetArrBoard");
    const details = ask.path.includes("WithDetails");
    const found = trainsRound(now)
      .flatMap((train) => {
        const here = trainNow(train, crs);
        if (here === null || (arrivals ? here.first : here.last)) return [];
        const there = other === "" ? null : trainNow(train, other);
        if (other !== "" && (there === null || (arrivals ? there.index >= here.index : there.index <= here.index))) return [];
        const booked = arrivals ? here.arrives : here.leaves;
        const expected = booked + Math.max(0, here.delay) * minuteMs;
        return expected < now || booked > now + 2 * hourMs ? [] : [{ train, here, there, booked }];
      })
      .sort((a, b) => a.booked - b.booked)
      .slice(0, rows)
      .map(({ train, here, there }) => {
        const stops = train.line.stops;
        const end = stops[stops.length - 1].code;
        const point = (at) => ({ locationName: nameOf(stops[at.index].code), crs: stops[at.index].code, st: clockOf(at.arrives), et: shown(at.arrives, at.delay, at.cancelled, now), isCancelled: at.cancelled });
        const gone = there !== null && arrivals && there.leaves + Math.max(0, there.delay) * minuteMs <= now;
        const delayed = here.delay >= 5 ? { delayReason: "This train has been delayed by a made-up delay" } : {};
        const off = there?.cancelled === true || here.cancelled;
        return {
          ...(here.first ? {} : { sta: clockOf(here.arrives), eta: shown(here.arrives, here.delay, here.cancelled, now) }),
          ...(here.last ? {} : { std: clockOf(here.leaves), etd: shown(here.leaves, here.delay, here.cancelled, now) }),
          platform: here.platform,
          isCancelled: here.cancelled,
          ...(there !== null && !arrivals && there.cancelled ? { filterLocationCancelled: true } : {}),
          ...(off ? { cancelReason: "This train has been cancelled by a made-up fault" } : delayed),
          operator: standInOperator.name,
          origin: [{ locationName: nameOf(stops[0].code), crs: stops[0].code }],
          destination: [{ locationName: nameOf(end), crs: end }],
          ...(details && there !== null && arrivals ? { previousCallingPoints: [{ callingPoint: [{ ...point({ ...there, arrives: there.leaves }), ...(gone ? { at: there.delay > 0 ? clockOf(there.leaves + there.delay * minuteMs) : "On time", et: undefined } : {}) }] }] } : {}),
          ...(details && there !== null && !arrivals ? { subsequentCallingPoints: [{ callingPoint: [point(there)] }] } : {}),
        };
      });
    return json({ generatedAt: new Date(now).toISOString(), crs, locationName: nameOf(crs), ...(other === "" ? {} : { filterLocationName: nameOf(other) }), trainServices: found, nrccMessages: [] });
  };

  const wetAt = (at) => state.rain.some((one) => at >= one.from && at < one.to);
  const coldAt = (at) => state.frost.some((one) => at >= one.from && at < one.to);
  const warmthAt = (at) => {
    const hour = (at / hourMs) % 24;
    return Math.round((9 + 4 * Math.sin(((hour - 9) / 24) * 2 * Math.PI) - (coldAt(at) ? 9 : 0)) * 10) / 10;
  };
  const weather = (ask, now) => {
    if (ask.path !== "/v1/forecast") return null;
    const past = Number(ask.query.get("past_days") ?? "0") || 0;
    const zone = ask.query.get("timezone") ?? "GMT";
    const local = (at) => {
      if (zone === "GMT" || zone === "UTC") return new Date(at).toISOString().slice(0, 16);
      const day = londonDayOf(at);
      return `${day}T${clockOf(at)}`;
    };
    const days = Number(ask.query.get("forecast_days") ?? "7") || 7;
    const today = zone === "GMT" || zone === "UTC" ? new Date(now).toISOString().slice(0, 10) : londonDayOf(now);
    const dayStart = (day) => (zone === "GMT" || zone === "UTC" ? Date.parse(`${day}T00:00:00Z`) : londonLocalMs(day, 0));
    const dates = Array.from({ length: days + past }, (_, index) => dayAfter(today, index - past));
    const wantHours = ask.query.get("forecast_hours");
    const hourStart = Math.floor(now / hourMs) * hourMs;
    const hours = wantHours !== null && wantHours !== undefined ? Array.from({ length: Number(wantHours) }, (_, index) => hourStart + index * hourMs) : [];
    if (hours.length === 0) for (let at = dayStart(dates[0]); at < dayStart(dayAfter(dates[dates.length - 1], 1)); at += hourMs) hours.push(at);
    const code = (at) => (wetAt(at) ? 61 : coldAt(at) ? 0 : 3);
    const sunUp = (at) => { const hour = (at / hourMs) % 24; return hour >= 6 && hour < 18 ? 1 : 0; };
    const offset = zone === "GMT" || zone === "UTC" ? 0 : Math.round((Date.parse(`${local(now)}:00Z`) - Math.floor(now / minuteMs) * minuteMs) / 1000);
    const span = (day) => { const list = []; for (let at = dayStart(day); at < dayStart(dayAfter(day, 1)); at += hourMs) list.push(at); return list; };
    return json({
      utc_offset_seconds: offset,
      timezone: zone,
      current: { time: local(Math.floor(now / (15 * minuteMs)) * 15 * minuteMs), temperature_2m: warmthAt(now), apparent_temperature: warmthAt(now) - 2, weather_code: code(now), wind_speed_10m: 11, is_day: sunUp(now), precipitation: wetAt(now) ? 0.8 : 0, relative_humidity_2m: 70 },
      hourly: {
        time: hours.map(local),
        temperature_2m: hours.map(warmthAt),
        apparent_temperature: hours.map((at) => warmthAt(at) - 2),
        precipitation_probability: hours.map((at) => (wetAt(at) ? 85 : 5)),
        precipitation: hours.map((at) => (wetAt(at) ? 0.8 : 0)),
        weather_code: hours.map(code),
        wind_speed_10m: hours.map(() => 11),
        wind_gusts_10m: hours.map(() => 24),
        is_day: hours.map(sunUp),
        cloud_cover: hours.map((at) => (wetAt(at) ? 100 : coldAt(at) ? 5 : 60)),
      },
      daily: {
        time: dates,
        weather_code: dates.map((day) => (span(day).some(wetAt) ? 61 : 3)),
        temperature_2m_max: dates.map((day) => Math.max(...span(day).map(warmthAt))),
        temperature_2m_min: dates.map((day) => Math.min(...span(day).map(warmthAt))),
        precipitation_probability_max: dates.map((day) => (span(day).some(wetAt) ? 85 : 5)),
        precipitation_sum: dates.map((day) => Math.round(span(day).filter(wetAt).length * 8) / 10),
        sunrise: dates.map((day) => local(dayStart(day) + 6 * hourMs + 40 * minuteMs)),
        sunset: dates.map((day) => local(dayStart(day) + 18 * hourMs + 30 * minuteMs)),
      },
    });
  };

  const calendar = (ask) => {
    const from = Date.parse(ask.query.get("timeMin") ?? "");
    const to = Date.parse(ask.query.get("timeMax") ?? "");
    const spans = (one) => {
      const at = (value) => (value.dateTime === undefined ? londonLocalMs(value.date, 0) : Date.parse(value.dateTime));
      return [at(one.start), at(one.end)];
    };
    const items = state.events
      .filter((one) => { const [start, end] = spans(one); return end > from && start < to; })
      .sort((a, b) => spans(a)[0] - spans(b)[0]);
    return json({ items });
  };
  const google = (ask) => {
    if (ask.host === "oauth2.googleapis.com" && ask.path === "/token") return json({ access_token: "lab-google-access-token", token_type: "Bearer", expires_in: 3599, scope: "https://www.googleapis.com/auth/calendar.readonly" });
    if (ask.path === "/calendar/v3/calendars/primary/events") return calendar(ask);
    return null;
  };

  const playingAt = (now) => {
    if (state.music === null || now < state.music.from || now >= state.music.to) return null;
    const round = songs.reduce((sum, song) => sum + song[2], 0);
    let into = (now - state.music.from) % round;
    for (let index = 0; index < songs.length; index += 1) {
      if (into < songs[index][2]) return { index, into };
      into -= songs[index][2];
    }
    return null;
  };
  const track = (index) => {
    const [name, by, length] = songs[index % songs.length];
    const id = String(index % songs.length).repeat(22);
    return { type: "track", id, name, uri: `spotify:track:${id}`, duration_ms: length, artists: [{ name: by, uri: `spotify:artist:${id}` }], album: { name: `${by} live`, uri: `spotify:album:${id}`, images: [{ url: `https://i.scdn.co/image/lab${index % songs.length}`, width: 300, height: 300 }] }, is_playable: true };
  };
  const device = { id: "0d1841b0976bae2a3a310dd74c0f3df354899bc8", name: "Lab speaker", type: "Speaker", is_active: true, is_private_session: false, is_restricted: false, supports_volume: true, volume_percent: 40 };
  const spotify = (ask, now) => {
    if (ask.host === "accounts.spotify.com") return json({ access_token: "lab-spotify-access-token", token_type: "Bearer", expires_in: 3600, scope: "user-read-playback-state user-modify-playback-state" });
    if (ask.host === "i.scdn.co") return { status: 200, body: onePixel, headers: { "content-type": "image/png" } };
    const path = ask.path.replace(/^\/v1/, "");
    const on = playingAt(now);
    if (path === "/me/player" || path === "/me/player/currently-playing") return on === null ? nothing() : json({ is_playing: true, progress_ms: on.into, item: track(on.index), device, shuffle_state: false, repeat_state: "off", currently_playing_type: "track", timestamp: now, context: null, actions: { disallows: {} } });
    if (path === "/me/player/queue") return json({ currently_playing: on === null ? null : track(on.index), queue: on === null ? [] : [1, 2, 3, 4, 5, 6].map((step) => track(on.index + step)) });
    if (path === "/me/player/devices") return json({ devices: [device] });
    if (path === "/me/playlists") return json({ items: [], total: 0, next: null });
    if (path === "/me") return json({ id: "lab", display_name: "Lab", product: "premium" });
    if (path.startsWith("/me/player/")) return nothing();
    return null;
  };

  const containers = ["adguard", "api", "beszel", "beszel-agent", "byparr", "caddy", "homepage", "jellyfin", "kokoro", "kuma", "openscad", "prowlarr", "qbittorrent", "radarr", "robots", "seerr", "sonarr", "whisper"];
  const stampOf = (at) => new Date(at).toISOString().replace("T", " ");
  const beszel = (ask, now) => {
    if (ask.path === "/api/collections/users/auth-with-password") return json({ token: "lab-beszel-token", record: { role: "readonly" } });
    if (ask.path === "/api/realtime" && ask.method === "POST") return nothing();
    if (ask.path === "/api/realtime") {
      const second = Math.floor(now / 1000);
      const live = { info: { cpu: 9.5, mp: 61, dp: 47, la: [0.6, 0.5, 0.4] }, container: containers.filter((one) => !state.down.includes(one)).map((one, index) => ({ n: one, c: 1.2, m: state.meter && one === "adguard" ? 1600 * ((10 + (second % 80)) / 100) ** 2 : 120 + index * 30 })) };
      return { status: 200, body: `id:lab\nevent:PB_CONNECT\ndata:{"clientId":"labclient"}\n\nid:lab\nevent:rt_metrics?options=lab\ndata:${JSON.stringify(live)}\n\n`, headers: { "content-type": "text/event-stream" } };
    }
    const name = /^\/api\/collections\/([a-z_]+)\/records$/.exec(ask.path)?.[1];
    const sampled = state.meter ? Math.floor(now / minuteMs) * minuteMs : null;
    const turn = sampled === null ? null : sampled / minuteMs;
    const busy = turn === null ? null : 10 + (turn % 80);
    const hot = turn === null ? 51 : 30 + (turn % 40);
    if (name === "systems") return json({ items: [{ id: beszelId, name: "home-server", status: "up", updated: stampOf(sampled ?? now - 20_000), info: { cpu: busy ?? 9.5, mp: 61, dp: 47, la: [0.6, 0.5, 0.4], dt: hot, u: 400_000, pu: [3, 1], v: "0.21.2" } }] });
    if (name === "containers") return json({ items: containers.map((one, index) => ({ id: `c${index}`, system: beszelId, name: one, image: `lab/${one}:1`, status: state.down.includes(one) ? "Exited (1) 2 minutes ago" : "Up 4 days", health: state.down.includes(one) ? 3 : 2, cpu: 1.2, memory: busy !== null && index === 0 ? 1600 * ((state.meter === "live" ? 10 + ((sampled / 1000) % 80) : busy) / 100) ** 2 : 120 + index * 30, updated: sampled ?? (state.down.includes(one) ? now - 30_000 : now - 15_000) })) });
    if (name === "system_stats") {
      const filter = ask.query.get("filter") ?? "";
      const every = filter.includes("'120m'") ? 120 : filter.includes("'20m'") ? 20 : 1;
      const from = Date.parse(/created>='([^']+)'/.exec(filter)?.[1]?.replace(" ", "T") ?? "");
      const stats = (at) => ({ created: stampOf(at), stats: { cpu: busy ?? 9, mu: 4.8, m: 7.6, mem: [8_160_000_000, 4_900_000_000 + Math.round(600_000_000 * Math.sin(at / (3 * hourMs))), 1_200_000_000, 0], s: 4, su: turn === null ? 0.4 : ((turn % 30) + 1) / 10, t: { cpu_thermal: hot } } });
      if (Number.isNaN(from)) return json({ items: [stats(sampled ?? now - 30_000)] });
      const items = [];
      for (let at = Math.floor(now / (every * minuteMs)) * every * minuteMs; at >= from && items.length < 500; at -= every * minuteMs) items.push(stats(at));
      return json({ items });
    }
    return null;
  };
  const kumaMonitors = [[1, "Jellyfin", "jellyfin"], [2, "Sonarr", "sonarr"], [3, "AdGuard", "adguard"]];
  const kuma = (ask, now) => {
    if (ask.path === "/api/status-page/home") return json({ config: { slug: "home", title: "Lab Hub" }, incidents: [], publicGroupList: [{ id: 1, name: "Apps", monitorList: kumaMonitors.map(([id, name]) => ({ id, name, type: "http" })) }] });
    if (ask.path !== "/api/status-page/heartbeat/home") return null;
    const beat = (at, up) => ({ status: up ? 1 : 0, time: stampOf(at).slice(0, 23), msg: "", ping: up ? 12 : null });
    return json({ heartbeatList: Object.fromEntries(kumaMonitors.map(([id, , app]) => [id, [beat(now - 90_000, true), beat(now - 30_000, !state.down.includes(app))]])), uptimeList: Object.fromEntries(kumaMonitors.map(([id]) => [`${id}_24`, 0.997])) });
  };
  const adguard = (ask, now) => {
    if (ask.path === "/control/clients") return json({ clients: [{ name: "Lab phone", ids: ["192.168.1.101"] }], auto_clients: [] });
    if (ask.path === "/control/stats/config") return json({ enabled: true, interval: dayMs, ignored: [] });
    const midnight = londonLocalMs(londonDayOf(now), 0);
    const count = Math.round((now - midnight) / minuteMs) * 7;
    if (ask.path === "/control/stats") return json({ num_dns_queries: 9000 + count, num_blocked_filtering: 900 + Math.round(count / 9), num_replaced_safebrowsing: 0, num_replaced_parental: 0, top_queried_domains: [{ "video.example": 400 }, { "mail.example": 90 }], top_blocked_domains: [{ "ads.example": 210 }], top_clients: [{ "192.168.1.101": 5000 }], dns_queries: Array.from({ length: 24 }, () => 400), blocked_filtering: Array.from({ length: 24 }, () => 40), time_units: "hours" });
    if (ask.path === "/control/querylog") return json({ data: [], oldest: "" });
    return null;
  };
  const media = (ask, now) => {
    if (ask.host === "jellyfin") {
      if (state.down.includes("jellyfin")) return "refused";
      if (ask.path === "/Items/Counts") return json({ MovieCount: 312, SeriesCount: 48, EpisodeCount: 2210 });
      if (ask.path === "/System/Info/Public") return json({ Version: "10.11.0", ServerName: "lab" });
      if (ask.path === "/Library/Refresh") return nothing();
      if (ask.path === "/Sessions") return json([]);
      return json({ Items: [], TotalRecordCount: 0 });
    }
    if (ask.path.startsWith("/api/v2/torrents/info") && state.meter) return json((ask.query.get("filter") ?? "downloading") === "completed" ? [] : [{ name: `clock${Math.floor(now / 100)}`, hash: "0123456789abcdef0123456789abcdef01234567", state: "downloading", progress: (Math.floor(now / 1000) % 100) / 100, dlspeed: 2_048_000, eta: 600, size: 4_000_000_000, num_seeds: 5, category: "", added_on: Math.floor(now / 1000) - 600, completion_on: 0 }]);
    if (ask.path.startsWith("/api/v2/torrents/info")) return json(state.downloads);
    if (ask.path.startsWith("/api/v2/")) return json({});
    return null;
  };
  const steam = (ask, now) => {
    const on = state.gaming !== null && now >= state.gaming.from && now < state.gaming.to;
    if (ask.path === "/ISteamUser/GetPlayerSummaries/v2/") return json({ response: { players: [{ steamid: "76561190000000001", personaname: "lab", personastate: on ? 1 : 0, communityvisibilitystate: 3, ...(on ? { gameid: "400", gameextrainfo: "Lab Game One" } : {}) }] } });
    if (ask.path === "/IPlayerService/GetRecentlyPlayedGames/v1/") return json({ response: { total_count: 1, games: [{ appid: 400, name: "Lab Game One", playtime_2weeks: 90, playtime_forever: 900 }] } });
    return null;
  };
  const github = (ask, now) => {
    if (/\/commits$/.test(ask.path)) {
      const since = Date.parse(ask.query.get("since") ?? "") || 0;
      return json(state.commits.filter((one) => one.at <= now && one.at >= since).sort((a, b) => b.at - a.at).map((one, index) => ({ sha: two(index).repeat(20), commit: { message: one.message, author: { date: new Date(one.at).toISOString() }, committer: { date: new Date(one.at).toISOString() } } })));
    }
    return json({ message: "Not Found" }, 404);
  };
  const ntfy = (ask, now) => {
    if (ask.method === "GET") return null;
    let body = null;
    try {
      body = JSON.parse(ask.body);
    } catch {
      body = { message: ask.body };
    }
    state.sent.push({ at: now, method: ask.method, path: ask.path, title: ask.headers.title ?? body.title ?? null, message: body.message ?? null, priority: ask.headers.priority ?? body.priority ?? null, tags: ask.headers.tags ?? body.tags ?? null, id: ask.headers["x-sequence-id"] ?? body.sequence_id ?? null });
    return json({ id: "lab", event: "message", time: Math.floor(now / 1000) });
  };

  const inside = ["adguard", "beszel", "kuma", "jellyfin", "qbittorrent", "sonarr", "radarr", "seerr", "openscad", "robots"];
  const isHome = (host) => inside.includes(host) || /^(10|192\.168|127)\./.test(host);
  const answers = [
    [(host) => host.endsWith("raildata.org.uk"), rail],
    [(host) => host === "api.open-meteo.com", weather],
    [(host) => host.endsWith("googleapis.com"), google],
    [(host) => host.endsWith("spotify.com") || host === "i.scdn.co", spotify],
    [(host) => host === "beszel", beszel],
    [(host) => host === "kuma", kuma],
    [(host) => host === "adguard", adguard],
    [(host) => host === "jellyfin" || host === "qbittorrent", media],
    [(host) => host === "api.steampowered.com", steam],
    [(host) => host === "api.github.com", github],
    [(host) => host === "ntfy.sh", ntfy],
  ];

  function answer(ask, now) {
    if (!isHome(ask.host) && !state.internet) return "refused";
    if (isHome(ask.host) && state.down.includes(ask.host)) return "refused";
    if (ask.host === "hc-ping.com") state.beats += 1;
    let reply = null;
    const mine = answers.find(([fits]) => fits(ask.host));
    if (mine !== undefined) reply = mine[1](ask, now);
    if (reply === null) {
      const lab = fixtureFor(ask.host);
      const given = lab === null ? null : lab({ method: ask.method, host: ask.host, path: ask.path, query: ask.query, body: ask.body }, new Date(now));
      if (given !== null && given.status !== 404) reply = given.text === undefined ? json(given.body ?? {}, given.status) : text(given.text, given.status);
    }
    const tally = reply === null ? state.missed : state.asked;
    const key = `${ask.host} ${ask.path.split("/").slice(0, 4).join("/")}`;
    tally[key] = (tally[key] ?? 0) + 1;
    return reply ?? json({ lab: "not in the lab yet" }, 404);
  }

  return { state, answer, set: (patch) => Object.assign(state, patch), clockOf, trainNow, trainsRound, wetAt, coldAt, warmthAt, playingAt };
}
