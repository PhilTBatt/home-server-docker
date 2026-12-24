import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { seatCookie } from "./routes.js";

const wallToken = "test-wall-token-0123456789abcdef0123";
const env = {
  API_TOKEN: "test-token-0123456789abcdef0123456789",
  QBIT_API_KEY: "test-qbit-key",
  JELLYFIN_API_KEY: "test-jellyfin-key",
  ALERTS: "off",
  HEARTBEAT: "off",
  DAILY_SUMMARY: "off",
  MEMORY_INBOX: "off",
  MEMORY_UPLOAD: "off",
  DEALS: "off",
  FIND_PHONE: "off",
  TRAINS: "off",
  TRAIN_ALERTS: "off",
  EXPIRY_ALERTS: "off",
  WATCHERS: "off",
  CATCH_UP: "off",
  MODES: "off",
  REMINDERS: "off",
  CHORES: "off",
  SESSIONS: "off",
  SPOTIFY: "off",
  TALK: "off",
  WALL: "on",
  WALL_TOKEN: wallToken,
  WALL_SPEAKING: "wobble",
  LOGIN_GUARD: "off",
  PROJECTOR: "off",
  EVENTS: "off",
  MORNING: "off",
  SWITCHES: "off",
};

test("WALL_GAMES is left out unless on, and on needs the wall", () => {
  assert.equal(readConfig(env).wall.games, undefined);
  assert.equal(readConfig({ ...env, WALL_GAMES: "on" }).wall.games, true);
  assert.throws(() => readConfig({ ...env, WALL_GAMES: "yes" }));
  assert.throws(() => readConfig({ ...env, WALL_TOKEN: "", WALL_GAMES: "on" }), /WALL_GAMES/);
});

test("a seat cookie opens only the game's own routes, the wall's token only reads the game, and only the hub's token starts one", async () => {
  const app = await buildApp({ logger: false, config: readConfig({ ...env, WALL_GAMES: "on" }) });
  const bearer = { authorization: "Bearer test-token-0123456789abcdef0123456789" };
  const wall = { authorization: `Bearer ${wallToken}` };
  assert.equal((await app.inject({ method: "POST", url: "/games/pong" })).statusCode, 401, "no token can't start a game");
  assert.equal((await app.inject({ method: "POST", url: "/games/pong", headers: wall })).statusCode, 401, "nor can the wall's");
  assert.equal((await app.inject({ method: "POST", url: "/games/pong", cookies: { wall_token: wallToken } })).statusCode, 401);
  const started = await app.inject({ method: "POST", url: "/games/pong", headers: bearer });
  assert.equal(started.statusCode, 201);
  const code = started.json().code as string;
  const read = await app.inject({ method: "GET", url: "/wall/pong?after=-1", headers: wall });
  assert.deepEqual([read.statusCode, read.json().code], [200, code], "the wall's token reads the game and its code");
  assert.equal((await app.inject({ method: "GET", url: "/wall/pong?after=-1", cookies: { wall_token: wallToken } })).statusCode, 200);
  assert.equal((await app.inject({ method: "GET", url: "/wall/pong?after=-1" })).statusCode, 401, "nobody else does");
  assert.equal((await app.inject({ method: "GET", url: "/games/pong", headers: wall })).statusCode, 401);
  assert.equal((await app.inject({ method: "DELETE", url: "/games/pong", headers: wall })).statusCode, 401);
  const joined = await app.inject({ method: "POST", url: "/games/pong/join", payload: { code } });
  assert.equal(joined.statusCode, 200, "joining needs no token, only the code");
  const seat = joined.cookies.find((one) => one.name === seatCookie)?.value as string;
  const cookies = { [seatCookie]: seat };
  assert.equal((await app.inject({ method: "GET", url: "/games/pong/me", cookies })).statusCode, 200);
  for (const [method, url] of [["GET", "/wall"], ["GET", "/wall/pong?after=-1"], ["GET", "/games/pong"], ["POST", "/games/pong"], ["DELETE", "/games/pong"], ["GET", "/health"], ["GET", "/system/doctor"], ["POST", "/wall/pair/confirm"], ["GET", "/events/today"]] as const) {
    const response = await app.inject({ method, url, cookies, payload: method === "POST" ? { code: "123456" } : undefined });
    assert.equal(response.statusCode, 401, `${method} ${url} with a seat cookie`);
  }
  assert.equal((await app.inject({ method: "GET", url: "/games/pong/me", cookies: { hub_token: "test-token-0123456789abcdef0123456789" } })).statusCode, 401, "the hub's login isn't a seat");
  assert.equal((await app.inject({ method: "DELETE", url: "/games/pong", headers: bearer })).json().stopped, true);
  assert.equal((await app.inject({ method: "GET", url: "/games/pong/me", cookies })).statusCode, 401, "the seat ended with the game");
  await app.close();
});

test("with WALL_GAMES off the routes are 404s, and the wall's read is too, never a 401 that would send the wall to pairing", async () => {
  const app = await buildApp({ logger: false, config: readConfig(env) });
  assert.equal((await app.inject({ method: "GET", url: "/wall/pong?after=-1", headers: { authorization: `Bearer ${wallToken}` } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/games/pong/join", payload: { code: "123456" } })).statusCode, 404);
  assert.equal((await app.inject({ method: "POST", url: "/games/pong", headers: { authorization: "Bearer test-token-0123456789abcdef0123456789" } })).statusCode, 404);
  await app.close();
});

test("the wall's picture says games are on only with WALL_GAMES=on, so a wall with it off never asks for the game", async () => {
  const gamesFor = async (extra: Record<string, string>) => {
    const app = await buildApp({ logger: false, config: readConfig({ ...env, ...extra }) });
    const picture = (await app.inject({ method: "GET", url: "/wall", headers: { authorization: `Bearer ${wallToken}` } })).json();
    await app.close();
    return picture.games;
  };
  assert.equal(await gamesFor({ WALL_GAMES: "on" }), true);
  assert.equal(await gamesFor({}), undefined, "off, the picture is as before");
});
