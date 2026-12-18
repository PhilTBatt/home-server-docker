import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { buildPicture, type WallSources } from "../wall/picture.js";
import { pairedFrom, pictureScreens, screenLink, screenSize, screensPage, smallTextMm, tvBrowsers } from "./screens.js";
import { screensOff, screensRoute } from "./routes.js";
import { profilesHelp, readScreens, type ScreenSettings } from "./settings.js";

const wall = "https://hub.home/wall.html";
const tvs = [{ id: "front-room", name: "front room", host: "192.168.1.31" }, { id: "den", name: "den", host: "192.168.1.32" }];
const settings: ScreenSettings = { list: [{ id: "projector", kind: "projector", inches: 100, calm: "lively" }, { id: "front-room", kind: "tv", inches: 55, calm: "calm" }], wall };

test("SCREEN_PROFILES off or empty is no profiles; a list reads each screen's kind, size and calm", () => {
  for (const value of ["", "off", "  off  "]) assert.deepEqual(readScreens(value, true, tvs, wall), { settings: null, notAllowed: [] }, value);
  assert.deepEqual(readScreens("off", false, [], wall), { settings: null, notAllowed: [] }, "off needs nothing else");
  assert.deepEqual(readScreens("projector:projector:100:lively, Front Room:tv:55:calm", true, tvs, wall), { settings, notAllowed: [] });
  assert.deepEqual(readScreens("den:tv:43:dim", true, tvs, wall).settings?.list, [{ id: "den", kind: "tv", inches: 43, calm: "dim" }]);
  assert.deepEqual(readScreens("front-room:tv:55:lively", true, tvs, wall).settings?.list, [{ id: "front-room", kind: "tv", inches: 55, calm: "lively" }], "the id works as well as the name");
  assert.deepEqual(readScreens("projector:tv:55:calm", true, [], wall).settings?.list, [{ id: "projector", kind: "tv", inches: 55, calm: "calm" }], "the projector's slot can hold a TV that took its place");
});

test("SCREEN_PROFILES needs PROJECTOR, and refuses unknown screens, bad kinds, sizes and calms, repeats and more than five", () => {
  assert.deepEqual(readScreens("projector:projector:100:lively", false, [], wall), { settings: null, notAllowed: ["SCREEN_PROFILES (needs PROJECTOR=on too: a profile is for the projector or a TV the hub pairs with)"] });
  for (const bad of ["on", "kitchen:tv:55:calm", "projector:monitor:55:calm", "projector:tv:55:loud", "projector:tv:19:calm", "projector:tv:301:calm", "projector:tv:55.5:calm", "projector:tv:055:calm", "projector:tv:55", "projector:tv:55:calm:extra", "projector:projector:100:lively,projector:tv:55:calm", "den:tv:43:dim,front room:tv:55:calm,den:tv:43:calm", "projector:Projector:100:lively", "projector:tv:55:Calm", ",", "the den:tv:43:calm"]) {
    assert.deepEqual(readScreens(bad, true, tvs, wall), { settings: null, notAllowed: [profilesHelp] }, bad);
  }
  assert.deepEqual(readScreens(Array(6).fill("projector:tv:55:calm").join(","), true, tvs, wall).notAllowed, [profilesHelp]);
  assert.match(profilesHelp, /^SCREEN_PROFILES \(off, or up to 5 screens/);
});

test("the size gives the screen's width and height and how tall the wall's 14px text is there", () => {
  assert.deepEqual(screenSize(55), { width: 122, height: 68 });
  assert.deepEqual(screenSize(100), { width: 221, height: 125 });
  assert.equal(smallTextMm(55), 13.3);
  assert.equal(smallTextMm(100), 24.2);
});

test("the picture's screens are only id, kind, inches and calm, and none at all while off", () => {
  assert.equal(pictureScreens(undefined), undefined);
  assert.deepEqual(pictureScreens(settings), settings.list);
  assert.deepEqual(Object.keys(pictureScreens(settings)?.[0] ?? {}), ["id", "kind", "inches", "calm"]);
});

test("the wall's link gets ?screen= only for a screen with a profile", () => {
  assert.equal(screenLink(wall, "front-room", ["projector", "front-room"]), "https://hub.home/wall.html?screen=front-room");
  assert.equal(screenLink(wall, "den", ["projector", "front-room"]), wall);
  assert.equal(screenLink(wall, "front-room", undefined), wall);
});

test("the page lists each profile with its name, fit, sizes, pairing and link, and says what TVs' browsers report", () => {
  const status = (paired: boolean) => ({ status: () => ({ paired }) });
  const paired = pairedFrom(status(true), [{ id: "front-room", remote: status(false) }]);
  assert.equal(paired("projector"), true);
  assert.equal(paired("front-room"), false);
  assert.equal(paired("den"), null);
  assert.equal(pairedFrom(undefined, undefined)("projector"), null);
  const page = screensPage(settings, tvs, paired);
  assert.deepEqual(page.screens, [
    { id: "projector", kind: "projector", inches: 100, calm: "lively", name: "projector", fit: "corners", screenCm: { width: 221, height: 125 }, smallTextMm: 24.2, paired: true, wallLink: "https://hub.home/wall.html?screen=projector" },
    { id: "front-room", kind: "tv", inches: 55, calm: "calm", name: "front room", fit: "letterbox", screenCm: { width: 122, height: 68 }, smallTextMm: 13.3, paired: false, wallLink: "https://hub.home/wall.html?screen=front-room" },
  ]);
  assert.deepEqual(page.stage, { width: 1280, height: 720 });
  assert.equal(page.tvBrowsers, tvBrowsers);
  assert.match(tvBrowsers, /1920x1080 CSS pixels with a device pixel ratio of 2/);
});

test("GET /screens is a 404 while off, the page while on, and logs counts only", async () => {
  const lines: string[] = [];
  const stream = { write: (line: string) => void lines.push(line) };
  const off = Fastify();
  off.register(screensRoute, { prefix: "/screens" });
  const refused = await off.inject({ method: "GET", url: "/screens" });
  assert.deepEqual([refused.statusCode, refused.json()], [404, screensOff]);
  const on = Fastify({ logger: { level: "info", stream } });
  on.register(screensRoute, { prefix: "/screens", page: () => screensPage(settings, tvs, () => true) });
  const read = await on.inject({ method: "GET", url: "/screens" });
  assert.equal(read.statusCode, 200);
  assert.equal(read.json().screens.length, 2);
  const mine = lines.map((line) => JSON.parse(line)).filter((one) => typeof one.msg === "string" && one.msg.startsWith("screens:"));
  assert.deepEqual(mine.map((one) => one.msg), ["screens: profiles read", "screens: read"]);
  assert.deepEqual(mine[0].screens, { profiles: 2, tvs: 1, projectors: 1, calm: 1 });
  assert.deepEqual(Object.keys(mine[1].screens), ["read", "paired", "ms"]);
  assert.ok(!lines.join("").includes("front room") && !lines.join("").includes("front-room") && !lines.join("").includes("hub.home"), "no name, id or link in a log");
});

const at = new Date("2026-12-03T19:00:00.000Z");
const sources: WallSources = { problems: async () => [], backup: async () => ({ lastRun: null, lastSuccess: null }) };

test("the picture carries screens only when given, and nothing else changes; the keys are those of the hub's fixture", async () => {
  const off = await buildPicture(sources, { speaking: "wobble", trainAlerts: null }, at);
  assert.equal("screens" in off, false);
  assert.equal("screens" in (await buildPicture(sources, { speaking: "wobble", trainAlerts: null, screens: undefined }, at)), false);
  const on = await buildPicture(sources, { speaking: "wobble", trainAlerts: null, screens: pictureScreens(settings) }, at);
  assert.deepEqual(on.screens, settings.list);
  assert.deepEqual({ ...on, screens: undefined }, { ...off, screens: undefined });
  assert.deepEqual(Object.keys(on), ["at", "clock", "day", "phase", "mode", "modeUntil", "speaking", "remote", "wand", "weatherTop", "standby", "notes", "music", "items", "train", "timers", "playing", "morning", "retry", "preact", "devicesR9", "gamesR9", "screens"]);
});

const wallToken = "test-wall-token-0123456789abcdef0123";
const token = "test-token-0123456789abcdef0123456789";
const env = { API_TOKEN: token, QBIT_API_KEY: "k", JELLYFIN_API_KEY: "k", WALL: "on", WALL_TOKEN: wallToken, WALL_SPEAKING: "wobble", LOGIN_GUARD: "off", SERVER_BESZEL: "off", HEALTH_KUMA: "off", SECURITY_UPDATES: "off", PROJECTOR_HOST: "192.168.1.23" };
const offs = ["ALERTS", "HEARTBEAT", "DAILY_SUMMARY", "MEMORY_UPLOAD", "DEALS", "FIND_PHONE", "TRAINS", "TRAIN_ALERTS", "EXPIRY_ALERTS", "WATCHERS", "CATCH_UP", "CHORES", "SESSIONS", "SPOTIFY", "TALK", "EVENTS", "MORNING", "SWITCHES", "MEMORY_INBOX", "MODES", "REMINDERS"];
const base: Record<string, string> = { ...env, ...Object.fromEntries(offs.map((name) => [name, "off"])), PROJECTOR: "on" };

test("the whole app: with SCREEN_PROFILES off GET /wall has no screens and GET /screens is a 404; on, the wall gets the profiles and the hub's token reads the page", async () => {
  const run = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...base, ...extra }) });
    const picture = (await app.inject({ method: "GET", url: "/wall", cookies: { wall_token: wallToken } })).json() as Record<string, unknown>;
    const page = await app.inject({ method: "GET", url: "/screens", headers: { authorization: `Bearer ${token}` } });
    const byWall = await app.inject({ method: "GET", url: "/screens", cookies: { wall_token: wallToken } });
    await app.close();
    return { picture, page, byWall };
  };
  for (const extra of [{}, { SCREEN_PROFILES: "off" }] as Record<string, string>[]) {
    const { picture, page } = await run(extra);
    assert.equal("screens" in picture, false);
    assert.deepEqual([page.statusCode, page.json()], [404, screensOff]);
  }
  const { picture, page, byWall } = await run({ SCREEN_PROFILES: "projector:tv:55:dim", PROJECTOR_OPEN_HUB: "on" });
  assert.deepEqual(picture.screens, [{ id: "projector", kind: "tv", inches: 55, calm: "dim" }]);
  assert.equal(page.statusCode, 200);
  assert.equal(page.json().screens[0].wallLink, "https://hub.home/wall.html?screen=projector");
  assert.equal(page.json().screens[0].paired, null);
  assert.equal(byWall.statusCode, 401, "the wall's token never reads the page");
});
