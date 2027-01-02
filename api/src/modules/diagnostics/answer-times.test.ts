import assert from "node:assert/strict";
import { test } from "node:test";
import { gadgetsApp, hub, jarvis, page, phone, wall } from "../gadgets/test-app.js";
import { answerName, createAnswerTimes, mostAnswerRoutes } from "./answer-times.js";
import { answersHubOnly } from "./routes.js";

test("every answer is timed by its route, the wall's quiet reads too, and never by what was in the address", async () => {
  const { app } = await gadgetsApp();
  await app.inject({ url: "/wall/jarvis?after=-1", headers: wall });
  await app.inject({ url: "/wall/look/home", headers: wall });
  await app.inject({ url: "/wall/look/my-private-thing", headers: wall });
  await app.inject({ url: "/nowhere/my-private-thing", headers: hub });
  const reply = await app.inject({ url: "/diagnostics/answers", headers: hub });
  const { routes, steps, since } = reply.json();
  for (const route of ["GET /wall/jarvis", "GET /wall/look/home", "GET /wall/look/:page"]) assert.equal(routes[route]?.steps.reduce((sum: number, count: number) => sum + count, 0), 1, route);
  assert.equal(routes["GET /wall/jarvis"].steps.length, steps.length + 1);
  assert.ok(Number.isFinite(Date.parse(since)));
  assert.doesNotMatch(reply.body, /private/);
  for (const who of [{ headers: jarvis }, { cookies: phone, headers: page }]) assert.deepEqual((await app.inject({ url: "/diagnostics/answers", ...who })).json(), answersHubOnly);
  await app.close();
});

test("times are counted by how long they took, and a page's name only when it's the hub's own", () => {
  const times = createAnswerTimes(new Date(0));
  for (const ms of [50, 51, 40_000.4]) times.took("GET /one", ms);
  assert.deepEqual(times.view().routes["GET /one"], { steps: [1, 1, 0, 0, 0, 0, 0, 0, 0, 1], most: 40_000 });
  for (let n = 0; n < mostAnswerRoutes + 5; n++) times.took(`GET /${n}`, 1);
  assert.equal(Object.keys(times.view().routes).length, mostAnswerRoutes);
  const isPage = (id: string) => id === "server";
  assert.deepEqual([answerName("GET", "/wall/look/:page", { page: "server" }, isPage), answerName("GET", "/wall/look/:page", { page: "Mum" }, isPage), answerName("GET", "/models/:page", { page: "server" }, isPage)], ["GET /wall/look/server", "GET /wall/look/:page", "GET /models/:page"]);
});
