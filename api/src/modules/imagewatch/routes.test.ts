import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { imageUpdates, imageUpdatesOff } from "./routes.js";
import type { ImageUpdatesView, ImageWatch } from "./watch.js";

const shown: ImageUpdatesView = {
  check: { state: "ok", why: null, at: "2026-11-29T10:00:00.000Z", next: "2026-11-30T10:00:00.000Z" },
  runningAt: "2026-11-29T10:00:00.000Z",
  runningWhy: null,
  newer: 1,
  images: [{ service: "jellyfin", image: "jellyfin/jellyfin:latest", running: "sha256:000000000000", latest: "sha256:ffffffffffff", newer: true, pinned: false, why: null, notes: "https://github.com/jellyfin/jellyfin/releases" }],
};

function fake(): { watch: ImageWatch; updates: string[] } {
  const updates: string[] = [];
  return {
    updates,
    watch: {
      view: async () => shown,
      check: async () => "ok",
      update: async (service, now) => (updates.push(service), service === "sonarr" ? { refused: "Nothing newer is known for that container: the daily check says when there is", status: 409 } : { id: "0123456789abcdef", job: `update-${service}`, requestedAt: now.toISOString() }),
      start: () => assert.fail("a watch given to the routes is never started by them"),
      stop: () => undefined,
    },
  };
}

test("with UPDATE_WATCH off every route is a 404 saying how to switch it on, and nothing is asked", async () => {
  const { watch, updates } = fake();
  const app = Fastify();
  app.register(imageUpdates, { prefix: "/image-updates", on: false, watch });
  for (const [method, url] of [["GET", "/image-updates"], ["POST", "/image-updates/jellyfin/update"]] as const) {
    const reply = await app.inject({ method, url });
    assert.deepEqual([reply.statusCode, reply.json()], [404, imageUpdatesOff]);
  }
  assert.deepEqual(updates, []);
  assert.match(imageUpdatesOff.error, /UPDATE_WATCH/);
  assert.match(imageUpdatesOff.error, /CHORES=on/);
});

test("GET /image-updates gives the view as it is, kept from the browser's cache", async () => {
  const { watch } = fake();
  const app = Fastify();
  app.register(imageUpdates, { prefix: "/image-updates", on: true, watch });
  const reply = await app.inject({ method: "GET", url: "/image-updates" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"]], [200, shown, "no-store"]);
});

test("POST /image-updates/<service>/update takes only a watched service's name, and passes on a refusal", async () => {
  const { watch, updates } = fake();
  const app = Fastify();
  app.register(imageUpdates, { prefix: "/image-updates", on: true, watch, now: () => new Date("2026-11-29T10:00:00.000Z") });
  for (const service of ["beszel", "kokoro", "api", "Jellyfin", "x", "jellyfin%3Bls", "..%2Fapi"]) {
    const reply = await app.inject({ method: "POST", url: `/image-updates/${service}/update` });
    assert.equal(reply.statusCode, 400, service);
  }
  assert.deepEqual(updates, []);
  const ok = await app.inject({ method: "POST", url: "/image-updates/jellyfin/update" });
  assert.deepEqual([ok.statusCode, ok.json()], [200, { id: "0123456789abcdef", job: "update-jellyfin", requestedAt: "2026-11-29T10:00:00.000Z" }]);
  const refused = await app.inject({ method: "POST", url: "/image-updates/sonarr/update" });
  assert.equal(refused.statusCode, 409);
  assert.deepEqual(updates, ["jellyfin", "sonarr"]);
});
