import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { cityNow, cityStages, districtNames, districts, growthPage } from "./growth.js";
import { growthOff, growthRoutes } from "./growth-routes.js";
import { wallPages } from "./pages.js";
import { serverNodes } from "./server-map.js";
import type { DecisionRecord } from "./timeline.js";

const at = new Date("2026-11-30T23:30:00.000Z");
const records: DecisionRecord[] = [
  { file: "0001-a", number: "0001", date: "2026-11-10", title: "A" },
  { file: "0002-b", number: "0002", date: "2026-11-11", title: "B" },
];
const wallToken = "test-wall-token-0123456789abcdef0123";
const apiToken = "test-token-0123456789abcdef0123456789";
const env = { API_TOKEN: apiToken, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "PROJECTOR", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])) };

test("WALL_CITY_GROWTH is left out unless set to on, needs WALL and WALL_PREACT, and anything else is refused", () => {
  assert.equal("cityGrowth" in readConfig(base).wall, false);
  assert.equal("cityGrowth" in readConfig({ ...base, WALL_CITY_GROWTH: "off" }).wall, false);
  assert.equal(readConfig({ ...base, WALL_PREACT: "on", WALL_CITY_GROWTH: "on" }).wall.cityGrowth, true);
  assert.throws(() => readConfig({ ...base, WALL_CITY_GROWTH: "on" }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY_GROWTH (on needs WALL=on and WALL_PREACT=on too)" });
  assert.throws(() => readConfig({ ...base, WALL: "off", WALL_PREACT: "on", WALL_CITY_GROWTH: "on" }), /WALL_CITY_GROWTH \(on needs WALL=on and WALL_PREACT=on too\)/);
  for (const value of ["yes", "On", "1"]) assert.throws(() => readConfig({ ...base, WALL_PREACT: "on", WALL_CITY_GROWTH: value }), { message: "Settings in api/.env with a value that isn't allowed: WALL_CITY_GROWTH (off or on)" }, value);
});

test("today's city is every container on the server map, in four districts, never the host's Tailscale or an outside service", () => {
  const now = cityNow();
  assert.deepEqual(now.map((one) => one.id), serverNodes.filter((node) => node.container !== undefined).map((node) => node.id));
  assert.equal(now.length, 21);
  assert.ok(!now.some((one) => one.id === "tailscale" || one.id === "GitHub"));
  assert.deepEqual([...new Set(now.map((one) => one.district))].sort(), [...districts].sort());
  assert.deepEqual(Object.keys(districtNames).sort(), [...districts].sort());
  assert.deepEqual(Object.fromEntries(["caddy", "adguard", "jellyfin", "kuma", "jarvis"].map((id) => [id, now.find((one) => one.id === id)?.district])), { caddy: "civic", adguard: "civic", jellyfin: "media", kuma: "watch", jarvis: "voice" });
});

test("the stages go forward in time, each adds buildings no stage had, in the district today's city puts them, and together they are today's city", () => {
  const now = new Map(cityNow().map((one) => [one.id, one.district]));
  const seen = new Set<string>();
  for (const [i, stage] of cityStages.entries()) {
    assert.match(stage.commit, /^[0-9a-f]{7}$/);
    assert.match(stage.date, /^2026-\d{2}-\d{2}$/);
    assert.ok(stage.adds.length > 0, stage.title);
    assert.ok(stage.title.length <= 20 && stage.caption.length <= 60, stage.title);
    if (i > 0) {
      const before = cityStages[i - 1];
      assert.ok(stage.date >= before.date && stage.commits > before.commits && stage.records >= before.records, stage.title);
    }
    for (const one of stage.adds) {
      assert.ok(!seen.has(one.id), `${one.id} is added once`);
      seen.add(one.id);
      assert.equal(now.get(one.id), one.district, one.id);
    }
  }
  assert.deepEqual([...seen].sort(), [...now.keys()].sort());
});

test("the page builds each stage on the one before, with what it added, and today's city with nothing new or gone and the records it can read", () => {
  const page = growthPage(records, at);
  assert.equal(page.kind, "growth");
  assert.deepEqual(page.stages.map((stage) => [stage.step, stage.commits, stage.built.length, stage.added.length]), [[1, 1, 2, 2], [2, 8, 10, 8], [3, 12, 13, 3], [4, 71, 15, 2], [5, 247, 21, 6]]);
  assert.deepEqual(page.stages[0], { step: 1, commit: "6449d61", date: "2026-08-25", commits: 1, records: 0, title: "The first plot", caption: "AdGuard and Homepage on an empty plot", built: [{ id: "adguard", district: "civic" }, { id: "homepage", district: "civic" }], added: ["adguard", "homepage"] });
  assert.deepEqual(page.stages[4].added, ["jarvis", "kokoro", "piper", "ears", "whisper", "openwakeword"]);
  for (const [i, stage] of page.stages.entries()) if (i > 0) assert.deepEqual(stage.built.slice(0, page.stages[i - 1].built.length), page.stages[i - 1].built, "nothing knocked down");
  assert.deepEqual(page.now, { date: "2026-11-30", buildings: cityNow(), added: [], gone: [], districts: 4, records: 2 });
  assert.equal(growthPage(null, at).now.records, null, "records it can't read are null, never 0");
  assert.equal(growthPage(records, new Date("2026-11-30T00:30:00.000Z")).now.date, "2026-11-30", "London's day");
  assert.equal(growthPage(records, new Date("2026-06-30T23:30:00.000Z")).now.date, "2026-07-01", "London's day in summer time");
});

test("a container added since the last stage is new today, and one the server map dropped is gone, so the page never claims nothing was knocked down when it was", () => {
  const today = [...cityNow().filter((one) => one.id !== "byparr"), { id: "printer", district: "civic" as const }];
  const page = growthPage(records, at, today);
  assert.deepEqual(page.now.added, ["printer"]);
  assert.deepEqual(page.now.gone, ["byparr"]);
  assert.equal(page.now.buildings.length, 21);
  assert.deepEqual(growthPage(records, at, cityNow().filter((one) => one.district !== "voice")).now.districts, 3);
});

test("the page and its route give copies, so changing an answer never changes the stages", () => {
  const page = growthPage(records, at);
  page.stages[0].built.push({ id: "x", district: "civic" });
  page.stages[0].built[0].id = "changed";
  page.now.buildings[0].id = "changed";
  const again = growthPage(records, at);
  assert.equal(again.stages[0].built.length, 2);
  assert.equal(again.stages[0].built[0].id, "adguard");
  assert.equal(again.now.buildings[0].id, "caddy");
  assert.equal(cityStages[0].adds[0].id, "adguard");
});

test("the page opens with its own words, which start like the wall's other page words and don't take the timeline's", () => {
  const page = wallPages.find((one) => one.id === "growth");
  assert.deepEqual(page, { id: "growth", title: "How the city was built", say: ["show me how the city was built", "show me how the city grew", "show me the city growing"] });
  assert.ok(!(page?.say ?? []).some((words) => wallPages.find((one) => one.id === "timeline")?.say.includes(words)));
});

test("GET /city/growth is a 404 that says how to switch it on while it's off, and the page, not kept by a browser, while it's on", async () => {
  const off = Fastify();
  off.register(growthRoutes, { prefix: "/city/growth" });
  const refused = await off.inject({ method: "GET", url: "/city/growth" });
  assert.deepEqual([refused.statusCode, refused.json()], [404, growthOff]);
  assert.match(growthOff.error, /WALL_CITY_GROWTH/);
  const on = Fastify();
  on.register(growthRoutes, { prefix: "/city/growth", growth: async () => growthPage(records, at) });
  const answer = await on.inject({ method: "GET", url: "/city/growth" });
  assert.equal(answer.statusCode, 200);
  assert.equal(answer.headers["cache-control"], "no-store");
  assert.deepEqual(answer.json(), JSON.parse(JSON.stringify(growthPage(records, at))));
});

async function served(extra: Record<string, string>) {
  return buildApp({ logger: false, config: readConfig({ ...base, ...extra }), decisions: async () => records });
}

test("with WALL_CITY_GROWTH off the page isn't listed or opened and GET /city/growth is a 404; on, the hub's token reads it, and the wall's token only the open page", async () => {
  const hub = { authorization: `Bearer ${apiToken}` };
  const wall = { cookies: { wall_token: wallToken } };
  for (const extra of [{}, { WALL_PREACT: "on" }] as Record<string, string>[]) {
    const off = await served(extra);
    assert.ok(!(await off.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.some((page: { id: string }) => page.id === "growth"));
    assert.equal((await off.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "growth", by: "words" } })).statusCode, 404);
    assert.equal((await off.inject({ method: "GET", url: "/city/growth", headers: hub })).statusCode, 404);
    assert.equal("cityGrowth" in (await off.inject({ method: "GET", url: "/wall", ...wall })).json(), false, "the picture has nothing of it");
    await off.close();
  }
  const on = await served({ WALL_PREACT: "on", WALL_CITY_GROWTH: "on" });
  assert.deepEqual((await on.inject({ method: "GET", url: "/wall/pages", headers: hub })).json().pages.find((page: { id: string }) => page.id === "growth"), { id: "growth", title: "How the city was built", say: ["show me how the city was built", "show me how the city grew", "show me the city growing"], private: false });
  const read = await on.inject({ method: "GET", url: "/city/growth", headers: hub });
  assert.deepEqual([read.statusCode, read.json().kind, read.json().stages.length, read.json().now.records, read.json().now.buildings.length], [200, "growth", 5, 2, 21]);
  assert.equal((await on.inject({ method: "GET", url: "/city/growth", ...wall })).statusCode, 401, "the wall's token never reads the hub's route");
  assert.equal((await on.inject({ method: "GET", url: "/city/growth" })).statusCode, 401);
  assert.equal((await on.inject({ method: "GET", url: "/wall/pages/growth", ...wall })).statusCode, 404, "open-only: not while it's shut");
  assert.equal((await on.inject({ method: "POST", url: "/wall/page", headers: hub, payload: { page: "growth", by: "words" } })).statusCode, 200);
  const page = await on.inject({ method: "GET", url: "/wall/pages/growth", ...wall });
  assert.equal(page.statusCode, 200);
  assert.equal(page.json().details.kind, "growth");
  assert.deepEqual(page.json().details.stages.map((stage: { commit: string }) => stage.commit), cityStages.map((stage) => stage.commit));
  await on.close();
});

test("the hub's fixture in hub/wall-growth.test.js is this code's real output, pasted", () => {
  const many = Array.from({ length: 145 }, (_, i) => ({ file: `x${i}`, number: String(i).padStart(4, "0"), date: null, title: "t" }));
  assert.equal(JSON.stringify(growthPage(many, new Date("2026-11-30T12:00:00Z"))), `{"kind":"growth","stages":[{"step":1,"commit":"6449d61","date":"2026-08-25","commits":1,"records":0,"title":"The first plot","caption":"AdGuard and Homepage on an empty plot","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"}],"added":["adguard","homepage"]},{"step":2,"commit":"c6dc8e3","date":"2026-09-07","commits":8,"records":0,"title":"The media district","caption":"Jellyfin and its helpers, and Kuma's first watchtower","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"}],"added":["kuma","jellyfin","qbittorrent","prowlarr","sonarr","radarr","byparr","seerr"]},{"step":3,"commit":"a8fd2f0","date":"2026-09-21","commits":12,"records":0,"title":"The gate","caption":"Caddy at the gate, and Beszel's watchtowers","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"}],"added":["caddy","beszel","beszel-agent"]},{"step":4,"commit":"9e1023a","date":"2026-11-14","commits":71,"records":3,"title":"The civic centre","caption":"The hub's own API, and the MCP server for Claude Code","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"},{"id":"api","district":"civic"},{"id":"mcp","district":"civic"}],"added":["api","mcp"]},{"step":5,"commit":"daa539f","date":"2026-11-21","commits":247,"records":40,"title":"The voice quarter","caption":"Jarvis's tower, his voices and his ears","built":[{"id":"adguard","district":"civic"},{"id":"homepage","district":"civic"},{"id":"kuma","district":"watch"},{"id":"jellyfin","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"prowlarr","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"byparr","district":"media"},{"id":"seerr","district":"media"},{"id":"caddy","district":"civic"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"},{"id":"api","district":"civic"},{"id":"mcp","district":"civic"},{"id":"jarvis","district":"voice"},{"id":"kokoro","district":"voice"},{"id":"piper","district":"voice"},{"id":"ears","district":"voice"},{"id":"whisper","district":"voice"},{"id":"openwakeword","district":"voice"}],"added":["jarvis","kokoro","piper","ears","whisper","openwakeword"]}],"now":{"date":"2026-11-30","buildings":[{"id":"caddy","district":"civic"},{"id":"api","district":"civic"},{"id":"homepage","district":"civic"},{"id":"mcp","district":"civic"},{"id":"adguard","district":"civic"},{"id":"jarvis","district":"voice"},{"id":"kokoro","district":"voice"},{"id":"piper","district":"voice"},{"id":"ears","district":"voice"},{"id":"whisper","district":"voice"},{"id":"openwakeword","district":"voice"},{"id":"jellyfin","district":"media"},{"id":"seerr","district":"media"},{"id":"qbittorrent","district":"media"},{"id":"sonarr","district":"media"},{"id":"radarr","district":"media"},{"id":"prowlarr","district":"media"},{"id":"byparr","district":"media"},{"id":"kuma","district":"watch"},{"id":"beszel","district":"watch"},{"id":"beszel-agent","district":"watch"}],"added":[],"gone":[],"districts":4,"records":145}}`);
});
