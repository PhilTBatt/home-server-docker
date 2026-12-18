import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { sky, skyOff, skyWall } from "./routes.js";
import { createSky } from "./sky.js";

const at = new Date("2026-12-01T22:30:00Z").getTime();

async function serve(on: boolean) {
  const app = Fastify();
  const reader = on ? createSky({ latitude: 10, longitude: 20 }, () => at) : undefined;
  app.register(sky, { prefix: "/sky", sky: reader });
  app.register(skyWall, { prefix: "/wall/sky", sky: reader });
  await app.ready();
  return app;
}

test("without the wall and the coordinates both routes are 404s that say what they need", async () => {
  const app = await serve(false);
  for (const url of ["/sky", "/wall/sky"]) {
    const reply = await app.inject({ method: "GET", url });
    assert.equal(reply.statusCode, 404);
    assert.deepEqual(reply.json(), skyOff);
  }
  assert.match(skyOff.error, /switched off: it needs WALL_TOKEN, FORECAST_LATITUDE and FORECAST_LONGITUDE/);
});

test("GET /sky gives the summary without stars or lines, and GET /wall/sky the whole page, neither kept by a browser", async () => {
  const app = await serve(true);
  const summary = await app.inject({ method: "GET", url: "/sky" });
  assert.equal(summary.statusCode, 200);
  assert.equal(summary.headers["cache-control"], "no-store");
  assert.deepEqual(Object.keys(summary.json()).sort(), ["at", "dark", "moon", "planets", "starsUp", "sunAlt"]);
  const page = await app.inject({ method: "GET", url: "/wall/sky" });
  assert.equal(page.statusCode, 200);
  assert.equal(page.headers["cache-control"], "no-store");
  assert.equal(page.json().kind, "sky");
  assert.ok(page.json().stars.length > 0);
});
