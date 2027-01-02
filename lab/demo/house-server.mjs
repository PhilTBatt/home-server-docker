import { dice, hashOf, pictureFor } from "./house-pictures.mjs";
import { jpeg, json, text } from "./house-replies.mjs";

const minuteMs = 60_000;
const hourMs = 60 * minuteMs;
const dayMs = 24 * hourMs;
const systemId = "abcdefghijklmno";
const stampOf = (at) => new Date(at).toISOString().replace("T", " ");

export const containers = [
  ["adguard", 74, 0.6], ["api", 236, 2.4], ["beszel", 31, 0.3], ["beszel-agent", 17, 0.4], ["byparr", 118, 0.1], ["caddy", 29, 0.2], ["ears", 88, 1.9], ["homepage", 92, 0.1], ["jarvis", 264, 1.2], ["jellyfin", 388, 3.1], ["kokoro", 742, 0.2],
  ["kuma", 128, 0.9], ["mcp", 54, 0], ["openscad", 46, 0], ["openwakeword", 97, 2.8], ["piper", 58, 0.1], ["prowlarr", 142, 0.3], ["qbittorrent", 176, 1.6], ["radarr", 161, 0.4], ["robots", 205, 0.5], ["seerr", 149, 0.2], ["sonarr", 158, 0.4], ["speech", 36, 0.1], ["whisper", 611, 0.1],
];
const drift = (name, at, every) => Math.sin(at / every + (hashOf(name) % 628) / 100);
const memoryOf = ([name, mb], at) => Math.round(mb * (1 + 0.05 * drift(name, at, 41 * minuteMs)) * 10) / 10;
const workOf = ([name, , cpu], at) => Math.max(0, Math.round((cpu * (1 + 0.7 * drift(name, at, 3 * minuteMs)) + (hashOf(`${name}|${Math.floor(at / (30 * 1000))}`) % 100) / 400) * 100) / 100);
const usedAt = (at) => 4_900_000_000 + 380_000_000 * Math.sin(at / (3.1 * hourMs)) + 240_000_000 * Math.sin(at / (47 * minuteMs)) + 90_000_000 * Math.sin(at / (7 * minuteMs));

export function createBeszel(now) {
  const up = now - (18 * dayMs + 5 * hourMs);
  const stats = (at) => {
    const busy = Math.max(3, Math.round((9 + 5 * Math.sin(at / (53 * minuteMs)) + 2.5 * Math.sin(at / (4 * minuteMs))) * 10) / 10);
    return { created: stampOf(at), stats: { cpu: busy, mu: Math.round(usedAt(at) / 1e7) / 100, m: 7.6, mem: [8_160_000_000, Math.round(usedAt(at)), 1_900_000_000, 0], d: 465, du: 211, dp: 45, b: [Math.round(40_000 + 30_000 * Math.sin(at / (9 * minuteMs))), 120_000], s: 4, su: 0.3, t: { cpu: Math.round((46 + busy / 3) * 10) / 10, disk: 38 } } };
  };
  return (ask, at) => {
    if (ask.path === "/api/collections/users/auth-with-password") return json({ token: "demo-beszel-token", record: { role: "readonly" } });
    const name = /^\/api\/collections\/([a-z_]+)\/records$/.exec(ask.path)?.[1];
    const facts = stats(at).stats;
    if (name === "systems") return json({ items: [{ id: systemId, name: "home-server", status: "up", updated: stampOf(at - 20_000), info: { cpu: facts.cpu, mp: Math.round((usedAt(at) / 8_160_000_000) * 1000) / 10, dp: 45.4, la: [0.52, 0.47, 0.44], dt: facts.t.cpu, u: Math.floor((at - up) / 1000), pu: [3, 0], v: "0.21.2" } }] });
    if (name === "containers") return json({ items: containers.map((one, index) => ({ id: `c${index}`, system: systemId, name: one[0], image: `demo/${one[0]}:latest`, status: `Up ${2 + (hashOf(one[0]) % 16)} days`, health: 2, cpu: workOf(one, at), memory: memoryOf(one, at), updated: at - 20_000 })) });
    if (name !== "system_stats") return null;
    const filter = ask.query.get("filter") ?? "";
    const every = filter.includes("'120m'") ? 120 : filter.includes("'20m'") ? 20 : filter.includes("'10m'") ? 10 : 1;
    const from = Date.parse(/created\s*>=?\s*'([^']+)'/.exec(filter)?.[1]?.replace(" ", "T") ?? "");
    if (Number.isNaN(from)) return json({ items: [stats(at - 30_000)] });
    const items = [];
    for (let then = Math.floor(at / (every * minuteMs)) * every * minuteMs; then >= from && items.length < 500; then -= every * minuteMs) items.push(stats(then));
    return json({ items });
  };
}

const monitors = [["Home hub", "http", 9], ["Jellyfin", "http", 14], ["qBittorrent", "http", 11], ["Sonarr", "http", 16], ["Radarr", "http", 15], ["Requests", "http", 22], ["AdGuard", "dns", 4], ["Router", "ping", 2], ["Printer", "ping", 7], ["Internet", "ping", 13]];
export function kuma(ask, at) {
  if (ask.path === "/api/status-page/home") return json({ config: { slug: "home", title: "Juniper Lane" }, incidents: [], publicGroupList: [{ id: 1, name: "Apps", monitorList: monitors.slice(0, 6).map(([name, type], index) => ({ id: index + 1, name, type })) }, { id: 2, name: "Network", monitorList: monitors.slice(6).map(([name, type], index) => ({ id: index + 7, name, type })) }] });
  if (ask.path !== "/api/status-page/heartbeat/home") return null;
  const beats = ([name, , ping]) => Array.from({ length: 50 }, (_, index) => {
    const then = Math.floor(at / minuteMs) * minuteMs - (49 - index) * minuteMs;
    return { status: 1, time: stampOf(then).slice(0, 23), msg: "", ping: ping + (hashOf(`${name}${then}`) % Math.max(3, ping)) };
  });
  return json({ heartbeatList: Object.fromEntries(monitors.map((one, index) => [index + 1, beats(one)])), uptimeList: Object.fromEntries(monitors.map(([name], index) => [`${index + 1}_24`, hashOf(name) % 3 === 0 ? 0.9986 : 1])) });
}

const people = [["Phone", 101, 2_310], ["Laptop", 102, 1_940], ["Bedroom TV", 30, 1_420], ["Home server", 2, 980], ["Kitchen speaker", 35, 610], ["Games console", 31, 540], ["Tablet", 104, 310], ["3D printer", 41, 120], ["Weather clock", 60, 90]];
const onTailnet = [2, 101, 102, 104];
const stopped = ["ads.example", "tracker.example", "metrics.shop.example", "pixel.news.example", "telemetry.tv.example", "banner.example", "counter.games.example", "beacon.weather.example"];
const wanted = [["i.scdn.co", 812], ["youtube.com", 934], ["steampowered.com", 421], ["outlook.com", 388], ["connectivitycheck.gstatic.com", 604], ["hub.home", 1_020], ["news.example", 260], ["recipes.example", 148], ["trains.example", 131], ["maps.example", 96]];

export function createAdguard({ londonDayOf, londonLocalMs }) {
  const byHour = (hour) => {
    const clock = Math.round((hour * hourMs - londonLocalMs(londonDayOf(hour * hourMs), 0)) / hourMs);
    return Math.round((90 + 520 * Math.exp(-(((clock - 20) / 3.2) ** 2)) + 260 * Math.exp(-(((clock - 8) / 1.8) ** 2)) + (clock > 8 && clock < 23 ? 120 : 0)) * (0.85 + (hashOf(`hour${hour}`) % 300) / 1000));
  };
  return (ask, at) => {
    if (ask.path === "/control/clients") return json({ clients: people.map(([name, last]) => ({ name, ids: [`192.168.1.${last}`, ...(onTailnet.includes(last) ? [`100.64.0.${onTailnet.indexOf(last) + 1}`] : [])] })), auto_clients: [] });
    if (ask.path === "/control/stats/config") return json({ enabled: true, interval: dayMs, ignored: [] });
    if (ask.path === "/control/status") return json({ running: true, protection_enabled: true, version: "v0.107.60" });
    const last = Math.floor(at / hourMs);
    const into = (at % hourMs) / hourMs;
    const asked = Array.from({ length: 24 }, (_, index) => Math.round(byHour(last - 23 + index) * (index === 23 ? into : 1)));
    const blocked = asked.map((one, index) => Math.round(one * (0.1 + (hashOf(`share${last - 23 + index}`) % 70) / 1000)));
    const sum = (list) => list.reduce((all, one) => all + one, 0);
    const whole = sum(asked);
    const share = whole / sum(people.map((one) => one[2]));
    if (ask.path === "/control/stats") return json({ time_units: "hours", num_dns_queries: whole, num_blocked_filtering: sum(blocked), num_replaced_safebrowsing: 0, num_replaced_parental: 0, dns_queries: asked, blocked_filtering: blocked, top_queried_domains: wanted.map(([name, many]) => ({ [name]: Math.round(many * share * 0.9) })), top_blocked_domains: stopped.map((name, index) => ({ [name]: Math.round(sum(blocked) / (index + 3.2)) })), top_clients: people.map(([, last, many]) => ({ [`192.168.1.${last}`]: Math.round(many * share) })) });
    if (ask.path !== "/control/querylog") return null;
    const search = (ask.query.get("search") ?? "").replaceAll('"', "");
    const only = ask.query.getAll("reason").length > 0 || /block|filter/.test(ask.query.get("response_status") ?? "");
    const before = Date.parse(ask.query.get("older_than") ?? "") || at;
    const entry = (then, [name, last], domain, reason) => ({ time: new Date(then).toISOString(), client: `192.168.1.${last}`, client_info: { name }, question: { name: domain, type: "A", class: "IN" }, reason, status: "NOERROR", answer: [] });
    const mine = people.filter(([name, last]) => search === "" || name === search || `192.168.1.${last}` === search);
    const data = mine.length === 0 ? [] : Array.from({ length: 420 }, (_, index) => {
      const then = Math.floor(at / (200 * 1000)) * 200 * 1000 - index * 200 * 1000;
      const dealt = hashOf(`log${then}`);
      return entry(then, mine[dealt % Math.min(mine.length, 1 + (dealt % 9))], only ? stopped[dealt % (1 + (dealt % stopped.length))] : wanted[dealt % wanted.length][0], only ? "FilteredBlackList" : "NotFilteredNotFound");
    }).filter((one) => Date.parse(one.time) < before).slice(0, Number(ask.query.get("limit") ?? 500));
    return json({ data, oldest: data.at(-1)?.time ?? "" });
  };
}

export function tailscale(ask, at) {
  if (ask.path === "/api/v2/oauth/token") return json({ access_token: "demo-tailscale-token", token_type: "Bearer", expires_in: 3600, scope: "devices:core:read" });
  if (ask.path !== "/api/v2/tailnet/-/devices") return null;
  const machines = [["home-server", "linux", 2, true], ["phone", "android", 101, true], ["laptop", "windows", 102, true], ["tablet", "android", 104, false]];
  return json({ devices: machines.map(([name, os, last, on], index) => ({ id: String(index + 1), name: `${name}.demo.ts.net`, hostname: name, os, addresses: [`100.64.0.${index + 1}`], connectedToControl: on, lastSeen: new Date(on ? at - minuteMs : at - 19 * hourMs).toISOString(), clientConnectivity: { endpoints: [`192.168.1.${last}:41641`] }, updateAvailable: false, authorized: true })) });
}

const repos = [
  { name: "home-hub", about: "My home server: an API, a wall and a voice", stars: 7, open: 3, pace: 1, pushed: 3.2, languages: { TypeScript: 812_000, JavaScript: 344_000, Python: 61_000, CSS: 48_000 }, verbs: ["Show", "Tidy", "Fix", "Test", "Speed up", "Explain"], things: ["the train board when a train is cancelled", "the wall's night colours", "the bin reminder on a bank holiday", "how lights follow the sunset", "the music card's queue", "the phone's list page", "the printer's time left", "the weather strip", "the backup drill's message", "the door sensor's quiet hours"] },
  { name: "robot", about: "A small walking robot and the program in its head", stars: 3, open: 4, pace: 0.45, pushed: 29, languages: { Python: 118_000, TypeScript: 22_000, OpenSCAD: 14_000 }, verbs: ["Slow", "Smooth", "Fix", "Measure", "Simplify"], things: ["the turn on carpet", "the front legs' timing", "the battery warning", "the stop button", "the way it stands up", "the servo limits", "the camera's start-up", "the bump sensor"] },
  { name: "weather-clock", about: "A clock that shows the next dry hour", stars: 12, open: 1, pace: 0.2, pushed: 96, languages: { Python: 34_000, OpenSCAD: 9_000 }, verbs: ["Dim", "Redraw", "Fix", "Shrink"], things: ["the screen after sunset", "the rain icons", "the clocks going forward", "the case's back plate", "the Wi-Fi retry"] },
  { name: "recipe-box", about: "Recipes that scale themselves", stars: 1, open: 0, pace: 0.08, pushed: 410, languages: { JavaScript: 41_000, CSS: 8_000 }, verbs: ["Add", "Fix"], things: ["the metric switch", "the shopping list", "printing on one page"] },
];
const todo = {
  "home-hub": ["Show tomorrow's first event on the night page", "Let the music card follow me between rooms", "Warn when the filament runs low mid-print"],
  robot: ["Slow down before a turn", "Find the charger by itself", "Print softer tyres", "Log the battery every minute"],
  "weather-clock": ["Dim the screen after sunset"],
  "recipe-box": [],
};

export function createGithub(now, { londonDayOf, londonLocalMs, dayAfter }) {
  const today = londonDayOf(now);
  const made = new Map(repos.map((repo) => {
    const deal = dice(`commits ${repo.name}`);
    const commits = [];
    for (let back = 0; back < 372; back += 1) {
      const day = dayAfter(today, -back);
      const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
      const keen = 0.5 + 0.5 * Math.sin(back / 23 + hashOf(repo.name) % 7);
      const many = deal() < repo.pace * (weekend ? 0.85 : 0.5) * (0.35 + keen) ? 1 + Math.floor(deal() * (weekend ? 7 : 4) * repo.pace + deal()) : 0;
      for (let index = 0; index < many; index += 1) {
        const at = londonLocalMs(day, 0) + Math.round((weekend ? 10 + deal() * 12 : 18.2 + deal() * 4.3) * 60) * minuteMs;
        const message = `${repo.verbs[Math.floor(deal() * repo.verbs.length)]} ${repo.things[Math.floor(deal() * repo.things.length)]}`;
        if (at < now - repo.pushed * hourMs) commits.push({ at, message });
      }
    }
    commits.push({ at: now - repo.pushed * hourMs, message: `${repo.verbs[0]} ${repo.things[0]}` });
    commits.sort((a, b) => b.at - a.at);
    return [repo.name, commits.map((one, index) => ({ sha: Array.from({ length: 5 }, (_, part) => hashOf(`${repo.name}${index}${one.at}${part}`).toString(16).padStart(8, "0")).join(""), commit: { message: one.message, author: { name: "example", date: new Date(one.at).toISOString() }, committer: { name: "example", date: new Date(one.at).toISOString() } } }))];
  }));
  const facts = (repo) => ({ id: hashOf(repo.name), name: repo.name, full_name: `example/${repo.name}`, owner: { login: "example", type: "User" }, private: false, fork: false, archived: false, language: Object.keys(repo.languages)[0], pushed_at: made.get(repo.name)[0].commit.author.date, stargazers_count: repo.stars, open_issues_count: repo.open, default_branch: "main", description: repo.about, has_issues: true });
  const run = (repo, name) => {
    const newest = made.get(repo.name)[0];
    return { id: hashOf(`${repo.name}${name}`) % 1e9, name, status: "completed", conclusion: "success", head_sha: newest.sha, head_branch: "main", event: "push", created_at: newest.commit.author.date, updated_at: new Date(Date.parse(newest.commit.author.date) + 4 * minuteMs).toISOString() };
  };
  return (ask) => {
    if (ask.path === "/user") return json({ login: "example", name: "Example" });
    if (ask.path === "/user/repos") return json((ask.query.get("page") ?? "1") === "1" ? repos.map(facts) : []);
    const found = /^\/repos\/example\/([a-z-]+)(\/.*)?$/.exec(ask.path);
    const repo = repos.find((one) => one.name === found?.[1]);
    if (repo === undefined) return null;
    const rest = found[2] ?? "";
    const mostly = Number(ask.query.get("per_page") ?? 30);
    if (rest === "") return json(facts(repo));
    if (rest === "/collaborators") return json([{ login: "example" }]);
    if (rest === "/languages") return json(repo.languages);
    if (rest === "/pulls") return json(repo.name === "home-hub" ? [{ number: 214, title: "Let the wall rest when nobody's home", draft: true, user: { login: "example", type: "User" } }] : []);
    if (rest === "/issues") return json(todo[repo.name].map((title, index) => ({ number: 30 - index * 4, title, user: { login: "example", type: "User" } })));
    if (rest === "/commits") {
      const since = Date.parse(ask.query.get("since") ?? "") || 0;
      const page = Number(ask.query.get("page") ?? 1);
      const list = made.get(repo.name).filter((one) => Date.parse(one.commit.author.date) >= since);
      const more = list.length > page * mostly;
      return json(list.slice((page - 1) * mostly, page * mostly), 200, more ? { link: `<https://api.github.com${ask.path}?page=${page + 1}>; rel="next"` } : {});
    }
    if (rest === "/stats/commit_activity") {
      const day = Math.floor(now / dayMs);
      const sunday = (day - new Date(now).getUTCDay()) * dayMs;
      const weeks = Array.from({ length: 52 }, (_, index) => ({ week: (sunday - (51 - index) * 7 * dayMs) / 1000, total: 0, days: [0, 0, 0, 0, 0, 0, 0] }));
      for (const one of made.get(repo.name)) {
        const into = Date.parse(one.commit.author.date) - weeks[0].week * 1000;
        const week = weeks[Math.floor(into / (7 * dayMs))];
        if (into < 0 || week === undefined) continue;
        week.days[Math.floor((into % (7 * dayMs)) / dayMs)] += 1;
        week.total += 1;
      }
      return json(weeks);
    }
    if (rest === "/contents/TODO.md") return text(`# To do\n\n${todo[repo.name].map((title) => `- [ ] ${title}`).join("\n")}\n`);
    if (rest === "/actions/runs") return json({ total_count: made.get(repo.name).length, workflow_runs: [run(repo, "Tests")] });
    if (rest === "/actions/workflows") return json({ total_count: 1, workflows: [{ id: 1, name: "Safety", path: ".github/workflows/safety.yaml", state: "active" }] });
    if (/^\/actions\/workflows\/[a-z0-9.]+\/runs$/.test(rest)) return json({ total_count: 1, workflow_runs: [run(repo, "Safety")] });
    if (/^\/actions\/runs\/\d+\/jobs$/.test(rest)) return json({ total_count: 1, jobs: [{ id: 1, name: "secrets", status: "completed", conclusion: "success", completed_at: new Date(now).toISOString() }] });
    return null;
  };
}

export function createShops(now, listingsFor) {
  return (ask, at) => {
    if (ask.path === "/identity/v1/oauth2/token") return json({ access_token: "demo-access-token", expires_in: 7200, token_type: "Application Access Token" });
    if (ask.path !== "/buy/browse/v1/item_summary/search") return null;
    const itemSummaries = listingsFor(ask.query.get("q") ?? "", now);
    return json({ total: itemSummaries.length, limit: 50, offset: 0, itemSummaries });
  };
}

const ideas = [["Folding phone stand", "waves"], ["Cable clip for a desk edge", "bars"], ["Snap-shut seed box", "tiles"], ["Hook that holds a wet coat", "peaks"], ["Twisty planter", "rings"], ["Parts tray with a lid", "city"], ["Little sailing boat", "boat"], ["Lamp shade with stars", "stars"], ["Door stop, quiet", "door"], ["Spool holder on bearings", "dusk"]];
const slug = (words) => words.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function createModelSites() {
  const about = (words) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
  const thing = (query, index) => {
    const [name, scene] = ideas[(index + hashOf(query)) % ideas.length];
    const title = query === "" ? name : index < 4 ? `${about(query)}, ${["the simple one", "prints without supports", "two-piece", "for small beds"][index]}` : name;
    return { id: 9_100_000 + (hashOf(`${query}|${index}`) % 800_000), name: title, creator: { name: ["fern_makes", "copperworkshop", "late_night_prints", "tinybench"][index % 4] }, license: "Creative Commons - Attribution", like_count: 40 + (hashOf(title) % 2_400), download_count: 300 + (hashOf(`${title}d`) % 19_000), make_count: hashOf(`${title}m`) % 60, file_count: 1 + (index % 3), preview_image: `https://cdn.thingiverse.com/demo/${scene}-${index % 10}-${slug(title)}.jpg`, description: "A made-up model for the demo. It prints flat and needs no supports." };
  };
  const shown = new Map();
  return (ask) => {
    if (ask.host === "cdn.thingiverse.com") {
      const [, scene, paint] = /\/demo\/([a-z]+)-(\d)-/.exec(ask.path) ?? [];
      return scene === undefined ? null : jpeg(pictureFor(ask.path, { width: 320, height: 240, scene, paint: Number(paint) }));
    }
    const search = /^\/search\/([^/]+)\/?$/.exec(ask.path);
    if (search !== null) {
      const hits = Array.from({ length: 8 }, (_, index) => thing(decodeURIComponent(search[1]), index));
      for (const hit of hits) shown.set(String(hit.id), hit);
      return json({ total: hits.length, hits });
    }
    const one = /^\/things\/(\d+)\/?$/.exec(ask.path);
    return one === null || !shown.has(one[1]) ? null : json(shown.get(one[1]));
  };
}

export function createStation(now) {
  const [tall, around, tilt] = [6_791, 92.9 * minuteMs, 0.9013];
  const pace = (2 * Math.PI * tall) / (around / 1000);
  const line = (at) => {
    const turn = (2 * Math.PI * (at - 1_700_000_000_000)) / around;
    const node = 1.9 - ((at - 1_700_000_000_000) / dayMs) * 0.0873;
    const set = (along, up) => [along * Math.cos(node) - up * Math.cos(tilt) * Math.sin(node), along * Math.sin(node) + up * Math.cos(tilt) * Math.cos(node), up * Math.sin(tilt)];
    const place = set(tall * Math.cos(turn), tall * Math.sin(turn));
    const speed = set(-pace * Math.sin(turn), pace * Math.cos(turn));
    return `${new Date(at).toISOString().slice(0, 23)} ${[...place, ...speed].map((value) => value.toFixed(6)).join(" ")}`;
  };
  const stamp = (at) => new Date(at).toISOString().slice(0, 23);
  return (ask) => {
    if (!ask.path.endsWith("ISS.OEM_J2K_EPH.txt")) return null;
    const first = Math.floor(now / dayMs) * dayMs;
    const points = Array.from({ length: 15 * 360 }, (_, index) => first + index * 4 * minuteMs);
    return text(["CCSDS_OEM_VERS = 2.0", `CREATION_DATE = ${stamp(now - 5 * hourMs)}`, "ORIGINATOR = DEMO", "META_START", "OBJECT_NAME = ISS", "OBJECT_ID = 1998-067-A", "CENTER_NAME = EARTH", "REF_FRAME = EME2000", "TIME_SYSTEM = UTC", `START_TIME = ${stamp(points[0])}`, `STOP_TIME = ${stamp(points.at(-1))}`, "META_STOP", "COMMENT A made-up path for the demo", ...points.map(line), ""].join("\n"));
  };
}
