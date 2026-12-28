import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { roomTwinBroken, roomTwinCouldNotRead, type RoomTwin, type RoomTwinPage, type SaveResult } from "./roomtwin.js";
import type { Caller } from "../../caller.js";
import { draftsOnly, roomTwinDamaged, roomTwinNotRead, roomTwinRoutes } from "./routes.js";
import { layoutHelp, pickHelp, roomHelp, roomTwinOff } from "./settings.js";

const empty: RoomTwinPage = { kind: "room", guest: false, room: null, current: null, shown: null, layouts: [], devices: { state: "off", list: [] }, counts: { layouts: 0, drafts: 0 } };

function fake(result: SaveResult = "ok") {
  const asked: unknown[] = [];
  const twin: RoomTwin = {
    page: async (guest) => (asked.push(["page", guest]), { ...empty, guest }),
    wallPage: async (guest) => (asked.push(["wall", guest]), { kind: "room", guest, room: null, layout: null, layouts: 0, devices: "off" }),
    room: async (body) => (asked.push(["room", body]), result),
    add: async (body, by) => (asked.push(["add", body, by]), { result, id: result === "ok" ? "0a1b2c3d" : null }),
    save: async (id, body) => (asked.push(["save", id, body]), result),
    remove: async (id) => (asked.push(["remove", id]), result),
    makeCurrent: async (body) => (asked.push(["current", body]), result),
    show: async (body) => (asked.push(["shown", body]), result),
  };
  return { asked, twin };
}

test("GET /room-twin gives the page, as a guest in guest mode, never cached", async () => {
  const { asked, twin } = fake();
  let guest = false;
  const app = Fastify();
  app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: twin, guest: () => guest });
  const reply = await app.inject({ method: "GET", url: "/room-twin" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, empty, "no-store"]);
  guest = true;
  assert.equal((await app.inject({ method: "GET", url: "/room-twin" })).json().guest, true);
  assert.deepEqual(asked, [["page", false], ["page", true]]);
});

test("every room twin route is a 404 that says how to switch it on while ROOM_TWIN is off", async () => {
  const app = Fastify();
  app.register(roomTwinRoutes, { prefix: "/room-twin", guest: () => false });
  for (const [method, url] of [["GET", "/room-twin"], ["PUT", "/room-twin/room"], ["POST", "/room-twin/layouts"], ["POST", "/room-twin/drafts"], ["PUT", "/room-twin/layouts/0a1b2c3d"], ["DELETE", "/room-twin/layouts/0a1b2c3d"], ["POST", "/room-twin/current"], ["POST", "/room-twin/shown"]] as const) {
    const reply = await app.inject({ method, url, payload: method === "GET" ? undefined : {} });
    assert.deepEqual([reply.statusCode, reply.json()], [404, roomTwinOff], `${method} ${url}`);
  }
  assert.match(roomTwinOff.error, /ROOM_TWIN to on/);
});

test("the app's layouts are made by the app and drafts by Jarvis or Claude, each answering with the new id", async () => {
  const { asked, twin } = fake();
  const app = Fastify();
  app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: twin, guest: () => false });
  assert.deepEqual((await app.inject({ method: "POST", url: "/room-twin/layouts", payload: { name: "A" } })).json(), { ok: true, id: "0a1b2c3d" });
  assert.deepEqual((await app.inject({ method: "POST", url: "/room-twin/drafts", payload: { name: "B" } })).json(), { ok: true, id: "0a1b2c3d" });
  assert.deepEqual(asked, [["add", { name: "A" }, "app"], ["add", { name: "B" }, "ai"]]);
});

test("the room, saving, deleting, current and shown pass the body on and answer in fixed words, with a bad id a 404 before the store is asked", async () => {
  const { asked, twin } = fake();
  const app = Fastify();
  app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: twin, guest: () => false });
  assert.deepEqual((await app.inject({ method: "PUT", url: "/room-twin/room", payload: { width: 400 } })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "PUT", url: "/room-twin/layouts/0a1b2c3d", payload: { name: "x" } })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "DELETE", url: "/room-twin/layouts/0a1b2c3d" })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/room-twin/current", payload: { id: "0a1b2c3d" } })).json(), { ok: true });
  assert.deepEqual((await app.inject({ method: "POST", url: "/room-twin/shown", payload: { id: "0a1b2c3d" } })).json(), { ok: true });
  for (const method of ["PUT", "DELETE"] as const) assert.equal((await app.inject({ method, url: "/room-twin/layouts/not-an-id", payload: method === "PUT" ? {} : undefined })).statusCode, 404);
  assert.deepEqual(asked, [["room", { width: 400 }], ["save", "0a1b2c3d", { name: "x" }], ["remove", "0a1b2c3d"], ["current", { id: "0a1b2c3d" }], ["shown", { id: "0a1b2c3d" }]]);
  for (const [result, code] of [["bad", 400], ["unknown", 404], ["full", 409], ["current", 409], ["not yours", 409], ["not saved", 500]] as const) {
    const one = Fastify();
    one.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: fake(result).twin, guest: () => false });
    const room = await one.inject({ method: "PUT", url: "/room-twin/room", payload: {} });
    const save = await one.inject({ method: "PUT", url: "/room-twin/layouts/0a1b2c3d", payload: {} });
    const add = await one.inject({ method: "POST", url: "/room-twin/drafts", payload: {} });
    const shown = await one.inject({ method: "POST", url: "/room-twin/shown", payload: {} });
    assert.deepEqual([room.statusCode, save.statusCode, add.statusCode, shown.statusCode], [code, code, code, code], result);
    if (result === "bad") assert.deepEqual([room.json().error, save.json().error, add.json().error, shown.json().error], [roomHelp, layoutHelp, layoutHelp, pickHelp]);
  }
});

test("Jarvis's own token reads the room and saves drafts, and nothing else: only the app sets the size, adds, changes, deletes, picks or shows a layout", async () => {
  const changes = [["PUT", "/room-twin/room"], ["POST", "/room-twin/layouts"], ["PUT", "/room-twin/layouts/0a1b2c3d"], ["DELETE", "/room-twin/layouts/0a1b2c3d"], ["POST", "/room-twin/current"], ["POST", "/room-twin/shown"]] as const;
  for (const caller of ["jarvis", "login", "hub"] as Caller[]) {
    const { asked, twin } = fake();
    const app = Fastify();
    app.addHook("onRequest", async (request) => void (request.caller = caller));
    app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: twin, guest: () => false });
    assert.equal((await app.inject({ method: "GET", url: "/room-twin" })).statusCode, 200, caller);
    assert.equal((await app.inject({ method: "POST", url: "/room-twin/drafts", payload: { name: "B" } })).statusCode, 200, caller);
    for (const [method, url] of changes) {
      const reply = await app.inject({ method, url, payload: method === "DELETE" ? undefined : {} });
      assert.equal(reply.statusCode, caller === "jarvis" ? 403 : 200, `${caller} ${method} ${url}`);
      if (caller === "jarvis") assert.deepEqual(reply.json(), draftsOnly);
    }
    assert.equal(asked.length, caller === "jarvis" ? 2 : 2 + changes.length);
  }
});

test("a damaged 3D room file is said to be damaged and where it is, and anything else that goes wrong isn't called damage", async () => {
  for (const [method, url, does] of [["GET", "/room-twin", "page"], ["PUT", "/room-twin/room", "room"], ["POST", "/room-twin/drafts", "add"], ["PUT", "/room-twin/layouts/0a1b2c3d", "save"]] as const) {
    let wrong = roomTwinBroken;
    const app = Fastify();
    const twin = { ...fake().twin, [does]: async () => Promise.reject(new Error(wrong)) };
    app.register(roomTwinRoutes, { prefix: "/room-twin", roomTwin: twin, guest: () => false });
    const ask = async () => {
      const reply = await app.inject({ method, url, payload: method === "GET" ? undefined : {} });
      return [reply.statusCode, reply.json()];
    };
    assert.deepEqual(await ask(), [500, roomTwinDamaged], url);
    wrong = roomTwinCouldNotRead;
    assert.deepEqual(await ask(), [500, roomTwinNotRead], url);
    wrong = "something else";
    assert.notDeepEqual((await ask())[1], roomTwinDamaged, url);
  }
  assert.equal(roomTwinDamaged.damaged, true);
  assert.match(roomTwinDamaged.error, /api\/data\/room-twin\.json/);
});
