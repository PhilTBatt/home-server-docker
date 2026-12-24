import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { sky, skyOff, skyWall, stationSaid } from "./routes.js";
import { createSky } from "./sky.js";
import type { StationPass } from "./passes.js";
import type { SpaceStation } from "./station.js";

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

const pass: StationPass = { starts: "2026-12-02T18:12:00.000Z", ends: "2026-12-02T18:16:00.000Z", minutes: 4, from: "west", to: "east", highest: 61, facing: 190, bright: "very", path: [[270, 10], [190, 61], [90, 10]] };

test("the summary carries the space station's next pass once a real file has been read, null before that, and next null when there's none coming", async () => {
  const views = [null, { pass, fileFrom: "2026-12-01T00:00:00.000Z" }, { pass: null, fileFrom: "2026-12-01T00:00:00.000Z" }];
  const asked: number[] = [];
  const station: SpaceStation = { view: () => null, ready: async (now) => (asked.push(now), views.shift() ?? null) };
  const app = Fastify();
  app.register(sky, { prefix: "/sky", sky: createSky({ latitude: 10, longitude: 20 }, () => at), station });
  await app.ready();
  const read = async () => (await app.inject({ method: "GET", url: "/sky" })).json().spaceStation;
  assert.equal(await read(), null);
  assert.deepEqual(await read(), { next: { starts: pass.starts, ends: pass.ends, minutes: 4, from: "west", to: "east", highest: 61, bright: "very" } });
  assert.deepEqual(await read(), { next: null });
  assert.deepEqual(asked, [at, at, at]);
  assert.equal(stationSaid(null), null);
});
