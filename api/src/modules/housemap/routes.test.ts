import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { houseMapBroken, houseMapCouldNotRead, type HouseMap, type HouseMapPage, type SaveResult } from "./housemap.js";
import { houseMapDamaged, houseMapNotRead, houseMapRoutes } from "./routes.js";
import { houseMapOff, roomsHelp, spotHelp } from "./settings.js";

const empty: HouseMapPage = { kind: "house", guest: false, grid: { width: 48, height: 27 }, home: null, scout: "ok", rooms: [], placed: [], waiting: [], more: 0, heardOnly: 0, counts: { placed: 0, waiting: 0, online: 0, onlinePlaced: 0 } };

function fake(result: SaveResult = "ok") {
  const asked: unknown[] = [];
  const map: HouseMap = {
    page: async (guest) => (asked.push(["page", guest]), { ...empty, guest }),
    rooms: async (body) => (asked.push(["rooms", body]), result),
    place: async (id, body) => (asked.push(["place", id, body]), result),
    unplace: async (id) => (asked.push(["unplace", id]), result),
    kept: async () => (asked.push(["kept"]), { rooms: 0, placed: 0 }),
    forget: async () => (asked.push(["forget"]), result),
  };
  return { asked, map };
}

test("GET /house-map gives the page, as a guest in guest mode, never cached", async () => {
  const { asked, map } = fake();
  let guest = false;
  const app = Fastify();
  app.register(houseMapRoutes, { prefix: "/house-map", houseMap: map, guest: () => guest });
  const reply = await app.inject({ method: "GET", url: "/house-map" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  guest = true;
  assert.equal((await app.inject({ method: "GET", url: "/house-map" })).json().guest, true);
  assert.deepEqual(asked, [["page", false], ["page", true]]);
});

test("every house map route is a 404 that says it needs DEVICES while that's off", async () => {
  const app = Fastify();
  app.register(houseMapRoutes, { prefix: "/house-map", guest: () => false });
  for (const [method, url] of [["GET", "/house-map"], ["PUT", "/house-map/rooms"], ["PUT", "/house-map/devices/0123456789ab"], ["DELETE", "/house-map/devices/0123456789ab"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "PUT" ? {} : undefined });
    assert.deepEqual([reply.statusCode, reply.json()], [404, houseMapOff], `${method} ${url}`);
  }
  assert.match(houseMapOff.error, /switched off: it needs DEVICES=on in api\/\.env$/);
});

test("PUT /house-map/rooms, PUT and DELETE /house-map/devices/<id> pass the body on and answer in fixed words", async () => {
  const { asked, map } = fake();
  const app = Fastify();
  app.register(houseMapRoutes, { prefix: "/house-map", houseMap: map, guest: () => false });
  assert.deepEqual((await app.inject({ method: "PUT", url: "/house-map/rooms", payload: { rooms: [] } })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "PUT", url: "/house-map/devices/0123456789ab", payload: { x: 1, y: 2 } })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/house-map/devices/0123456789ab" })).json(), { ok: true });
  assert.equal((await app.inject({ method: "PUT", url: "/house-map/devices/not-an-id", payload: { x: 1, y: 2 } })).statusCode, 404);
  assert.deepEqual(asked, [["rooms", { rooms: [] }], ["place", "0123456789ab", { x: 1, y: 2 }], ["unplace", "0123456789ab"]]);
  for (const [result, code] of [["bad", 400], ["unknown", 404], ["full", 409], ["not saved", 500]] as const) {
    const one = Fastify();
    one.register(houseMapRoutes, { prefix: "/house-map", houseMap: fake(result).map, guest: () => false });
    const rooms = await one.inject({ method: "PUT", url: "/house-map/rooms", payload: { rooms: [] } });
    const place = await one.inject({ method: "PUT", url: "/house-map/devices/0123456789ab", payload: { x: 1, y: 2 } });
    assert.deepEqual([rooms.statusCode, place.statusCode], [code, code], result);
    if (result === "bad") assert.deepEqual([rooms.json().error, place.json().error], [roomsHelp, spotHelp]);
  }
});

test("a damaged house map file is said to be damaged and where it is, and anything else that goes wrong isn't called damage", async () => {
  for (const [method, url, does] of [["GET", "/house-map", "page"], ["PUT", "/house-map/rooms", "rooms"], ["PUT", "/house-map/devices/aaaaaaaaaaa1", "place"], ["DELETE", "/house-map/devices/aaaaaaaaaaa1", "unplace"]] as const) {
    let wrong = houseMapBroken;
    const app = Fastify();
    const map = { ...fake().map, [does]: async () => Promise.reject(new Error(wrong)) };
    app.register(houseMapRoutes, { prefix: "/house-map", houseMap: map, guest: () => false });
    const ask = async () => {
      const reply = await app.inject({ method, url, payload: method === "GET" || method === "DELETE" ? undefined : {} });
      return [reply.statusCode, reply.json()];
    };
    assert.deepEqual(await ask(), [500, houseMapDamaged], url);
    wrong = houseMapCouldNotRead;
    assert.deepEqual(await ask(), [500, houseMapNotRead], url);
    wrong = "something else";
    assert.notDeepEqual((await ask())[1], houseMapDamaged, url);
  }
  assert.equal(houseMapDamaged.damaged, true);
  assert.match(houseMapDamaged.error, /api\/data\/house-map\.json/);
});
