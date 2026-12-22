import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Caller } from "../../caller.js";
import type { Bins, BinsCard } from "./collections.js";
import { binsOff, binsRoutes, keyWrong, notDue, saidByJarvis, withBinsCard } from "./routes.js";

const card: BinsCard = { key: "2026-12-08", title: "Bins out tonight", bins: ["Black bin"], line: "The black bin goes out tonight for tomorrow's collection.", note: null };

function fakeBins(): { bins: Bins; seen: (string | boolean | null)[] } {
  const seen: (string | boolean | null)[] = [];
  const bins: Bins = {
    refresh: async () => false,
    view: async (guest) => {
      seen.push(guest);
      if (guest) return { at: "t", guest: true, next: [], tomorrow: null, note: null, credit: "c" };
      throw new Error("The bin days haven't been downloaded yet");
    },
    card: async (mode) => (mode === "guest" ? null : card),
    evening: async (mode) => (seen.push(mode), { due: null, said: null, waiting: "before" }),
    said: async (key, mode) => (seen.push(mode), key === "2026-12-08"),
  };
  return { bins, seen };
}

test("without the house, street and postcode every route is a 404 that says it needs them", async () => {
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  app.register(binsRoutes, { prefix: "/bins" });
  for (const [method, url] of [["GET", "/bins"], ["GET", "/bins/evening"], ["POST", "/bins/evening/said"]] as const) {
    const reply = await app.inject({ method, url, ...(method === "POST" ? { payload: { key: "2026-12-08" } } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [404, binsOff]);
  }
});

test("GET /bins passes guest mode on, gives 502 with the reason before the first download, and the said route checks its key", async () => {
  const { bins, seen } = fakeBins();
  let mode: string | null = "normal";
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  app.register(binsRoutes, { prefix: "/bins", bins, mode: () => mode });
  const before = await app.inject({ method: "GET", url: "/bins" });
  assert.deepEqual([before.statusCode, before.json().error], [502, "Couldn't get the bin days: The bin days haven't been downloaded yet"]);
  mode = "guest";
  const guest = await app.inject({ method: "GET", url: "/bins" });
  assert.deepEqual([guest.statusCode, guest.json().guest, guest.headers["cache-control"]], [200, true, "no-store"]);
  assert.equal((await app.inject({ method: "GET", url: "/bins/evening" })).json().waiting, "before");
  for (const payload of [{}, { key: 5 }, { key: "tomorrow" }, []]) assert.deepEqual((await app.inject({ method: "POST", url: "/bins/evening/said", payload })).json(), keyWrong);
  assert.deepEqual((await app.inject({ method: "POST", url: "/bins/evening/said", payload: { key: "2026-12-09" } })).json(), notDue);
  const said = await app.inject({ method: "POST", url: "/bins/evening/said", payload: { key: "2026-12-08" } });
  assert.deepEqual([said.statusCode, said.json()], [200, { said: "2026-12-08" }]);
  assert.deepEqual(seen, [false, true, "guest", "guest", "guest"]);
});

test("the wall's picture gets the card only when there is one, never in guest mode, and a failing read leaves the picture as it was", async () => {
  const { bins } = fakeBins();
  const picture = (mode: string | null) => async () => ({ mode, at: "t" });
  assert.deepEqual(await withBinsCard(picture("normal"), bins)(), { mode: "normal", at: "t", bins: card });
  assert.deepEqual(await withBinsCard(picture("guest"), bins)(), { mode: "guest", at: "t" });
  const make = picture("normal");
  assert.equal(withBinsCard(make, undefined), make);
  const broken: Bins = { ...bins, card: async () => Promise.reject(new Error("disk")) };
  assert.deepEqual(await withBinsCard(picture("normal"), broken)(), { mode: "normal", at: "t" });
});

test("only Jarvis, or the hub's token he uses without his own, says the evening line was said: the phone's login and the wall's token are refused, and it stays due", async () => {
  const { bins } = fakeBins();
  const app = Fastify();
  app.decorateRequest("caller", "none");
  app.addHook("onRequest", async (request) => void (request.caller = (request.headers["x-test-caller"] as Caller | undefined) ?? "jarvis"));
  app.register(binsRoutes, { prefix: "/bins", bins, mode: () => "normal" });
  const say = (caller: Caller) => app.inject({ method: "POST", url: "/bins/evening/said", headers: { "x-test-caller": caller }, payload: { key: "2026-12-08" } });
  for (const caller of ["login", "wall", "deckbuilder", "location", "none"] as Caller[]) {
    const refused = await say(caller);
    assert.deepEqual([refused.statusCode, refused.json()], [403, saidByJarvis], caller);
  }
  assert.equal((await app.inject({ method: "GET", url: "/bins/evening", headers: { "x-test-caller": "login" } })).statusCode, 200, "the phone still reads it");
  for (const caller of ["jarvis", "hub"] as Caller[]) assert.notEqual((await say(caller)).statusCode, 403, caller);
});
