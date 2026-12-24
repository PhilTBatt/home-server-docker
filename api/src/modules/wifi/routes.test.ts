import assert from "node:assert/strict";
import { test } from "node:test";
import { findListed, listing } from "../wall/test-list.js";
import { buildApp } from "../../app.js";
import type { Config } from "../../config.js";
import type { Modes } from "../modes/modes.js";
import { createJarvisDesk } from "../wall/jarvis.js";
import { pageSwitchedOff } from "../wall/routes.js";

const config: Config = {
  apiToken: "test-token",
  qbitApiKey: "test-qbit-key",
  jellyfinApiKey: "test-jellyfin-key",
  ntfyTopic: "test-topic",
  healthcheckUrl: "https://hc-ping.com/test",
  deals: { seen: "memory", ebayEnvironment: "production", ebayClientId: "test-ebay-id", ebayClientSecret: "test-ebay-secret", ai: false },
  trains: { key: "test-rail-key", from: "AAA", to: "BBB", boardUrl: "https://api1.raildata.org.uk/test-board" },
  trainAlerts: { days: ["mon", "wed"], start: 420, end: 510, reminder: 405 },
  catchUp: { repos: [], token: "" },
  modes: { bedtimeFrom: null, bedtimeUntil: null },
  phone: { ring: "once", seconds: 30 },
  spotify: { clientId: "", redirectUri: "" },
  wall: { token: "test-wall-token-0123456789abcdef0123", speaking: "wobble", privatePages: [], remote: false, standby: null, notes: false, music: false, lookUps: false, wand: false, weather: false, weatherTop: "off", builtPages: false },
  login: { guard: false },
  projector: { host: "192.168.1.23", power: "wake-sleep" },
  morning: { at: 405, days: ["mon", "tue", "wed", "thu", "fri"] },
  network: { adguard: false, adguardUrl: "http://adguard:3000", adguardUser: "", adguardPassword: "", tailscale: false, tailscaleClientId: "", tailscaleClientSecret: "" },
  media: { jellyfin: false, jellyfinUrl: "http://jellyfin:8096", sonarr: false, sonarrUrl: "http://sonarr:8989", sonarrKey: "", radarr: false, radarrUrl: "http://radarr:7878", radarrKey: "", qbit: false, qbitUrl: "http://qbittorrent:8081", seerr: false, seerrUrl: "http://seerr:5055", seerrKey: "", requests: false },
  beszel: { on: false, url: "http://beszel:8090", user: "", password: "", system: "" },
  kuma: { on: false, url: "http://kuma:3001", slug: "" },
  updates: { on: false },
  drill: { on: false },
  forecast: { on: false, source: "openmeteo", latitude: 0, longitude: 0, metofficeKey: "" },
  github: { on: false, token: "" },
  devices: { on: false, ping: false },
  explorer: { on: false },
  projects: { repos: [], token: "" },
  spend: { on: false },
  features: { alerts: true, heartbeat: true, dailySummary: true, memoryInbox: true, memoryUpload: true, deals: true, findPhone: true, trains: true, trainAlerts: true, expiryAlerts: true, watchers: true, catchUp: true, modes: true, reminders: true, chores: true, sessions: true, spotify: true, talk: true, wall: true, projector: true, events: true, morning: true, switches: true }
};

const goodHeader = { authorization: "Bearer test-token" };
const wallToken = config.wall.token;
const wifi = { ssid: "Hub", password: "guest pass" };

function modesAt(start: string) {
  const held = { mode: start };
  return { held, modes: { view: () => ({ mode: held.mode }), set: () => ({}) } as unknown as Modes };
}

test("with GUEST_WIFI off the Wi-Fi page isn't listed, won't open and gives nothing", async () => {
  const { modes } = modesAt("guest");
  const app = await buildApp({ logger: false, config, modes });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.equal(findListed(listed, "wifi"), undefined);
  assert.deepEqual((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "wifi", by: "words" } })).json(), pageSwitchedOff);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/wifi", cookies: { wall_token: wallToken } })).statusCode, 404);
});

test("with GUEST_WIFI on, the code is given only while the page is open and the mode is guest, and never the password as text", async () => {
  const { held, modes } = modesAt("normal");
  const app = await buildApp({ logger: false, config: { ...config, guestWifi: wifi }, modes });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.deepEqual(findListed(listed, "wifi"), listing("wifi", false));
  held.mode = "guest";
  const closed = await app.inject({ method: "GET", url: "/wall/pages/wifi", cookies: { wall_token: wallToken } });
  assert.deepEqual([closed.statusCode, closed.json()], [404, { error: "That page only gives its details while it's open on the wall" }]);
  held.mode = "normal";
  assert.equal((await app.inject({ method: "POST", url: "/wall/page", headers: goodHeader, payload: { page: "wifi", by: "words" } })).statusCode, 200);
  const normal = await app.inject({ method: "GET", url: "/wall/pages/wifi", cookies: { wall_token: wallToken } });
  assert.deepEqual(normal.json().details, { kind: "wifi", state: "guest-only", network: null, size: 0, rows: [] });
  held.mode = "guest";
  const shown = await app.inject({ method: "GET", url: "/wall/pages/wifi", cookies: { wall_token: wallToken } });
  assert.equal(shown.statusCode, 200);
  assert.equal(shown.headers["cache-control"], "no-store");
  const details = shown.json().details;
  assert.deepEqual([details.kind, details.state, details.network, details.size, details.rows.length], ["wifi", "showing", "Hub", 29, 29]);
  assert.ok(!shown.body.includes("guest pass"));
  assert.ok(!(await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).body.includes("guest pass"), "the picture every screen reads never holds it");
  const map = (await app.inject({ method: "GET", url: "/wall/pages/pages", cookies: { wall_token: wallToken } })).json().details;
  assert.ok(!JSON.stringify(map).includes("guest pass"));
  assert.equal((await app.inject({ method: "POST", url: "/wall/page/back", headers: goodHeader, payload: { by: "words" } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pages/wifi", cookies: { wall_token: wallToken } })).statusCode, 404, "closed again, the code isn't given");
});

test("with GUEST_WIFI on but MODES off, the page isn't there, since it only shows in guest mode", async () => {
  const app = await buildApp({ logger: false, config: { ...config, guestWifi: wifi, features: { ...config.features, modes: false } } });
  const listed = (await app.inject({ method: "GET", url: "/wall/pages", headers: goodHeader })).json().pages;
  assert.equal(findListed(listed, "wifi"), undefined);
});

test("the new look's Settings gives the code only in guest mode, only with Settings open, and drops it the moment guest mode ends", async () => {
  const { held, modes } = modesAt("normal");
  const jarvisDesk = createJarvisDesk();
  const app = await buildApp({ logger: false, config: { ...config, guestWifi: wifi }, modes, jarvisDesk });
  const look = async (tab = "") => app.inject({ method: "GET", url: `/wall/look/settings${tab}`, cookies: { wall_token: wallToken } });
  const code = (reply: { json(): { tabs: { id: string; body: { draw: { kind?: string } | null } | null }[] } }) => reply.json().tabs.find((one) => one.id === "wifi")?.body?.draw?.kind ?? null;
  assert.equal((await look()).statusCode, 404);
  jarvisDesk.openPage("settings", "words", Date.now());
  assert.deepEqual([(await look()).statusCode, code(await look()), code(await look("?tab=wifi"))], [200, null, null]);
  held.mode = "guest";
  jarvisDesk.openPage("settings", "words", Date.now());
  const shown = await look();
  assert.deepEqual([shown.statusCode, code(shown), shown.headers["cache-control"]], [200, "code", "no-store"]);
  assert.ok(!shown.body.includes(wifi.password));
  assert.equal(code(await look("?tab=settings")), "code");
  held.mode = "normal";
  assert.deepEqual([code(await look()), code(await look("?tab=wifi"))], [null, null]);
  await app.close();
});
