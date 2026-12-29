import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { createOnBoard } from "./change-watch.js";
import { homeRide } from "./home-ride-routes.js";
import type { HomeRide, MyRow } from "./my-train.js";

const now = new Date("2026-11-30T17:05:00Z");
const row: MyRow = { leaves: "17:14", expected: "17:14", late: 0, delayed: false, cancelled: false, bus: false, platform: "3", platformWas: null, leaveBy: null, getsIn: null, minutes: null };

function set(more: { guest?: () => boolean; locked?: () => boolean; off?: boolean } = {}) {
  const onBoard = createOnBoard();
  let on: string | null = null;
  const train = { home: async (): Promise<HomeRide> => ({ trains: [row], on }), take: async (_now: Date, leaves: string | null) => (leaves === null || leaves === "17:14" ? ((on = leaves), true) : false) };
  const app = Fastify();
  app.register(homeRide, { prefix: "/trains/home", train: more.off ? undefined : train, guest: more.guest ?? (() => false), locked: more.locked, onBoard, now: () => now });
  return { onBoard, get: () => app.inject({ url: "/trains/home" }), post: (payload: object) => app.inject({ method: "POST", url: "/trains/home", payload }), on: () => on };
}

test("picking a train home answers with it, and tells the change watch which one", async () => {
  const { get, post, onBoard } = set();
  assert.deepEqual((await get()).json(), { trains: [row], on: null });
  const picked = await post({ leaves: "17:14" });
  assert.deepEqual([picked.statusCode, picked.json().on, onBoard.peek(now)?.leaves], [200, "17:14", "17:14"]);
  assert.deepEqual([(await post({ leaves: null })).json().on, onBoard.peek(now)], [null, null], "taking it back takes back the tap too");
});

test("a train that's gone, a time that isn't one and nothing at all are refused, and nothing is noted", async () => {
  const { post, onBoard } = set();
  assert.deepEqual([(await post({ leaves: "12:00" })).statusCode, (await post({ leaves: "soon" })).statusCode, (await post({})).statusCode, onBoard.peek(now)], [409, 400, 400, null]);
});

test("guests see no train home and can't pick one, nor can anyone while it's off", async () => {
  const guests = set({ guest: () => true });
  assert.deepEqual([(await guests.get()).json(), (await guests.post({ leaves: "17:14" })).statusCode, guests.on()], [{ trains: [], on: null }, 403, null]);
  const off = set({ off: true });
  assert.deepEqual([(await off.get()).statusCode, (await off.post({ leaves: "17:14" })).statusCode], [404, 404]);
});

test("guests who arrive while the board's being read still see nothing", async () => {
  let asked = 0;
  const { get } = set({ guest: () => asked++ > 0 });
  assert.deepEqual((await get()).json(), { trains: [], on: null });
  let tried = 0;
  const { post } = set({ guest: () => tried++ > 0 });
  assert.deepEqual((await post({ leaves: "17:14" })).json(), { trains: [], on: null });
});

test("a lockdown reads no board and takes no pick", async () => {
  const { get, post, on } = set({ locked: () => true });
  assert.deepEqual([(await get()).statusCode, (await post({ leaves: "17:14" })).statusCode, on()], [423, 423, null]);
});
