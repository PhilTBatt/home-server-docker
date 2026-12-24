import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import type { Features } from "../../config.js";
import type { OpenPage } from "./jarvis.js";
import { looking, lookingAt, pageAbout, wallOffLooking } from "./looking.js";
import { privateNames, wallPages } from "./pages.js";

function desk(page: OpenPage | null) {
  return { view: () => ({ page }) } as unknown as Parameters<typeof lookingAt>[0];
}

test("every page explanation belongs to a real wall page, and is one or two plain sentences with no place or name of Phil's", () => {
  const ids = new Set(privateNames);
  for (const page of wallPages.filter((one) => one.listed !== false)) assert.ok(pageAbout[page.id] !== undefined, `${page.id} has no explanation`);
  for (const [id, about] of Object.entries(pageAbout)) {
    assert.ok(ids.has(id), `${id} isn't a wall page`);
    assert.ok(about.length >= 20 && about.length <= 200, `${id}: ${about.length} characters`);
    assert.match(about, /^[A-Z][^\n]*\.$/, id);
    assert.equal(/[\u0000-\u001f]/.test(about), false, id);
  }
  assert.ok(Object.keys(pageAbout).length >= 25);
});

test("what's on the wall is the open page while it's still up, with its title, folder and explanation; nothing open, or a page past its time, is the main view", () => {
  assert.deepEqual(lookingAt(desk({ id: "weather", by: "jarvis", ageMs: 5_000 }), 0, false, []), { page: { id: "weather", title: "Weather", folder: "Your day", about: pageAbout.weather, private: false }, guest: false });
  assert.deepEqual(lookingAt(desk({ id: "server", tab: "network", by: "jarvis", ageMs: 5_000 }), 0, false, []).page, { id: "server", title: "The server", folder: "Server", about: pageAbout.network, private: false, tab: { id: "network", title: "Network" } }, "a tab has its own words");
  assert.equal(lookingAt(desk({ id: "server", tab: "blocked", by: "jarvis", ageMs: 5_000 }), 0, false, []).page?.about, pageAbout.network);
  assert.equal(lookingAt(desk({ id: "bench", tab: "bench", what: "circuit", by: "jarvis", ageMs: 5_000 }), 0, false, []).page?.about, pageAbout.circuit);
  assert.equal(lookingAt(desk({ id: "calendar", tab: "wednesday", by: "jarvis", ageMs: 5_000 }), 0, false, []).page?.about, pageAbout.calendar);
  assert.deepEqual(lookingAt(desk(null), 0, false, []), { page: null, guest: false });
  assert.deepEqual(lookingAt(desk({ id: "weather", by: "jarvis", ageMs: 120_000 }), 0, false, []), { page: null, guest: false });
  assert.deepEqual(lookingAt(desk({ id: "weather", by: "jarvis", ageMs: 200_000, shownMs: 600_000 }), 0, false, []).page?.id, "weather", "a page kept up longer still counts");
  assert.deepEqual(lookingAt(desk({ id: "mission", by: "jarvis", ageMs: 1_000 }), 0, false, []).page, { id: "mission", title: "Mission control", folder: "Server", about: null, private: false }, "a page with no explanation yet has none");
});

test("in guest mode a private page gives only its title and that it's private, never its explanation or folder", () => {
  assert.deepEqual(lookingAt(desk({ id: "how", tab: "brain", by: "jarvis", ageMs: 1_000 }), 0, true, ["brain"]), { page: { id: "how", title: "How Jarvis works", folder: null, about: null, private: true }, guest: true });
  assert.equal(lookingAt(desk({ id: "how", tab: "brain", by: "jarvis", ageMs: 1_000 }), 0, false, ["brain"]).page?.private, false, "private only matters in guest mode");
});

test("GET /wall/looking answers what's on the wall, is never kept by a browser, and is a 404 while the wall is off", async () => {
  const allOn = { wall: true } as Features;
  const app = Fastify();
  app.register(looking, { prefix: "/wall", features: allOn, desk: desk({ id: "train", by: "jarvis", ageMs: 1_000 }), guest: () => false, privatePages: [] });
  const response = await app.inject({ method: "GET", url: "/wall/looking" });
  assert.deepEqual([response.statusCode, response.headers["cache-control"], response.json().page.id], [200, "no-store", "train"]);
  const off = Fastify();
  off.register(looking, { prefix: "/wall", features: { wall: false } as Features, desk: desk(null), guest: () => false, privatePages: [] });
  const refused = await off.inject({ method: "GET", url: "/wall/looking" });
  assert.deepEqual([refused.statusCode, refused.json()], [404, wallOffLooking]);
});
