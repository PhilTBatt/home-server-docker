import assert from "node:assert/strict";
import { test } from "node:test";
import { checkApp, checkedApps, isCheckedApp, type AppSettings, type CheckedApp } from "./check-apps.js";
import { mediaOff } from "./modules/mediapage/settings.js";

const key = "not-a-real-key-not-a-real-key-00";
const settings: AppSettings = {
  media: { ...mediaOff, jellyfin: true, sonarr: true, sonarrKey: key, radarr: true, radarrKey: key, qbit: true, seerr: true, seerrKey: key },
  network: { adguard: true, adguardUrl: "http://adguard:3000", adguardUser: "someone", adguardPassword: "not-a-real-password", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" },
  kuma: { on: true, url: "http://kuma:3001", slug: "home" },
  qbitApiKey: key,
  jellyfinApiKey: key,
};
const off: AppSettings = { ...settings, media: mediaOff, network: { ...settings.network, adguard: false }, kuma: { ...settings.kuma, on: false } };

const film = { type: "movie", status: 2, createdAt: "2026-12-01T10:00:00.000Z", media: { tmdbId: 11, status: 5 }, requestedBy: { id: 1, displayName: "Someone" } };
const good: [RegExp, unknown][] = [
  [/seerr:5055\/api\/v1\/status$/, { version: "1.0.0" }],
  [/seerr:5055\/api\/v1\/request\?/, { pageInfo: { results: 12 }, results: [film] }],
  [/seerr:5055\/api\/v1\/movie\/11$/, { title: "A Made Up Film" }],
  [/homepage:3000$/, "<!DOCTYPE html><html><body></body></html>"],
  [/kuma:3001\/api\/status-page\/heartbeat\/home$/, { heartbeatList: {}, uptimeList: {} }],
  [/kuma:3001\/api\/status-page\/home$/, { config: { title: "Home" }, incident: null, publicGroupList: [{ name: "Things", monitorList: [{ id: 1, name: "One", type: "http" }, { id: 2, name: "Two", type: "http" }] }] }],
  [/kuma:3001$/, "hello"],
  [/(prowlarr:9696|sonarr:8989|radarr:7878)\/ping$/, { status: "OK" }],
  [/(sonarr:8989|radarr:7878)\/api\/v3\/calendar\?/, []],
  [/(sonarr:8989|radarr:7878)\/api\/v3\/queue\?/, { records: [] }],
  [/(sonarr:8989|radarr:7878)\/api\/v3\/history\?/, { totalRecords: 40 }],
  [/qbittorrent:8081\/api\/v2\/torrents\/info\?/, [{ name: "A made up download", state: "stalledUP", progress: 1, size: 5, hash: "a".repeat(40) }]],
  [/adguard:3000\/control\/clients$/, { clients: [{ name: "A phone", ids: ["192.0.2.7"] }], auto_clients: [{ ip: "192.0.2.30", name: "seen", source: "ARP" }, { ip: "192.0.2.31", name: "seen too", source: "ARP" }] }],
  [/adguard:3000\/control\/stats$/, { num_dns_queries: 9, num_blocked_filtering: 1, top_clients: [{ "192.0.2.30": 5 }, { "192.0.2.31": 4 }] }],
  [/adguard:3000\/control\/stats\/config$/, { interval: 86_400_000 }],
  [/adguard:3000\/control\/querylog\?/, { data: [], oldest: "" }],
  [/adguard:3000$/, "hello"],
  [/jellyfin:8096\/Items\/Counts$/, { MovieCount: 120, SeriesCount: 14, EpisodeCount: 800 }],
  [/jellyfin:8096\/Items\?/, { Items: [] }],
  [/jellyfin:8096\/Sessions\?/, []],
];

function hub(changed: [RegExp, unknown | number][] = []): { fetcher: typeof fetch; asked: string[] } {
  const asked: string[] = [];
  const fetcher: typeof fetch = async (input) => {
    const url = String(input);
    asked.push(url);
    const found = [...changed, ...good].find(([shape]) => shape.test(url));
    if (found === undefined) throw new TypeError(`nothing answers ${url}`);
    if (typeof found[1] === "number") return new Response("no", { status: found[1] });
    return typeof found[1] === "string" ? new Response(found[1]) : Response.json(found[1]);
  };
  return { fetcher, asked };
}

async function check(app: CheckedApp, changed: [RegExp, unknown | number][] = [], with_: AppSettings = settings) {
  const { fetcher, asked } = hub(changed);
  const real = globalThis.fetch;
  globalThis.fetch = fetcher;
  try {
    return { ...(await checkApp(app, with_, { fetcher, names: async () => 2, now: () => Date.parse("2026-12-29T03:00:00.000Z") })), asked };
  } finally {
    globalThis.fetch = real;
  }
}

test("each app that answers the hub's own calls is fine, with what it holds counted", async () => {
  const lines: Record<string, string> = {};
  for (const app of checkedApps) lines[app] = (await check(app)).line;
  assert.deepEqual(lines, {
    seerr: "ok requests=12",
    homepage: "ok",
    kuma: "ok monitors=2",
    prowlarr: "ok",
    sonarr: "ok history=40",
    radarr: "ok history=40",
    qbittorrent: "ok downloads=1",
    adguard: "ok names=2 devices=1",
    jellyfin: "ok films=120 series=14 episodes=800",
  });
});

test("it asks what the hub's pages ask, by the same functions", async () => {
  const { asked } = await check("sonarr");
  for (const path of ["/ping", "/api/v3/calendar?", "/api/v3/queue?"]) assert.ok(asked.some((url) => url.startsWith(`http://sonarr:8989${path}`)), path);
  const jellyfin = await check("jellyfin");
  for (const path of ["/Items/Counts", "/Items?", "/Sessions?"]) assert.ok(jellyfin.asked.some((url) => url.startsWith(`http://jellyfin:8096${path}`)), path);
});

test("a refusal, an odd reply or silence is bad, in plain words", async () => {
  const bad: [CheckedApp, [RegExp, unknown | number][], RegExp][] = [
    ["seerr", [[/api\/v1\/request/, 403]], /^bad .+/],
    ["seerr", [[/api\/v1\/request/, { pageInfo: {} }]], /^bad Seerr's request list wasn't what the hub expected$/],
    ["homepage", [[/homepage/, "hello"]], /^bad Homepage's page wasn't a page$/],
    ["homepage", [[/homepage/, 502]], /^bad Homepage replied 502$/],
    ["kuma", [[/heartbeat/, []]], /^bad .+/],
    ["prowlarr", [[/ping/, { status: "Error" }]], /^bad Prowlarr says it isn't ready$/],
    ["sonarr", [[/calendar/, {}]], /^bad Sonarr's calendar wasn't what the hub expected$/],
    ["radarr", [[/queue/, 500]], /^bad .+/],
    ["radarr", [[/history/, {}]], /^bad Radarr's history wasn't what the hub expected$/],
    ["qbittorrent", [[/torrents/, {}]], /^bad qBittorrent's torrent list wasn't what the hub expected$/],
    ["adguard", [[/clients/, 401]], /^bad .+/],
    ["jellyfin", [[/Counts/, 401]], /^bad Jellyfin replied 401$/],
    ["jellyfin", [[/Counts/, {}]], /^bad Jellyfin's counts weren't what the hub expected$/],
  ];
  for (const [app, changed, words] of bad) {
    const found = await check(app, changed);
    assert.equal(found.ok, false, app);
    assert.match(found.line, words);
  }
});

test("an app the hub has no key for is only asked whether it's there, and says so", async () => {
  for (const app of ["seerr", "kuma", "sonarr", "radarr"] as const) assert.deepEqual([(await check(app, [], off)).line, app], ["unset", app]);
  assert.equal((await check("adguard", [], off)).line, "ok names=2");
  assert.equal((await check("sonarr", [[/ping/, 503]], off)).ok, false);
});

test("AdGuard's devices are the ones set up in it, not the ones it has seen, which it forgets when it restarts", async () => {
  assert.equal((await check("adguard")).line, "ok names=2 devices=1");
  assert.equal((await check("adguard", [[/clients$/, { clients: null, auto_clients: [] }]])).line, "ok names=2 devices=0");
});

test("AdGuard that looks no name up is bad, whatever its page says", async () => {
  const { fetcher } = hub();
  assert.deepEqual(await checkApp("adguard", settings, { fetcher, names: async () => 0 }), { ok: false, line: "bad AdGuard didn't look any name up" });
  assert.deepEqual(await checkApp("adguard", off, { fetcher, names: async () => { throw new Error("no address"); } }), { ok: false, line: "bad AdGuard didn't look any name up" });
});

test("a key never comes out in what it says", async () => {
  for (const app of checkedApps) {
    const found = await check(app, [[/./, 401]]);
    assert.ok(!found.line.includes(key) && !found.line.includes("not-a-real-password"), found.line);
  }
});

test("only the apps on the list are asked", () => {
  assert.equal(isCheckedApp("seerr"), true);
  for (const name of ["beszel", "caddy", "", undefined, "__proto__"]) assert.equal(isCheckedApp(name), false);
});
