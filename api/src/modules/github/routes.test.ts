import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import { github, githubOff } from "./routes.js";
import type { Github, GithubRead } from "./types.js";

const shown: GithubRead = { source: { state: "ok", why: null }, at: "2026-11-28T12:00:00.000Z", login: "example-user", repos: [], more: false, languages: [{ name: "TypeScript", pct: 100 }], year: null };

test("GET /github gives the last read as it is, without asking GitHub, kept from the browser's cache", async () => {
  let refreshed = 0;
  const reader: Github = { read: () => shown, refresh: async () => (refreshed++, shown), start: () => undefined, stop: () => undefined };
  const app = Fastify();
  app.register(github, { prefix: "/github", github: reader });
  const reply = await app.inject({ method: "GET", url: "/github" });
  assert.deepEqual([reply.statusCode, reply.json(), reply.headers["cache-control"], refreshed], [200, shown, "no-store", 0]);
  assert.deepEqual(Object.keys(reply.json()), ["source", "at", "login", "repos", "more", "languages", "year"]);
});

test("GET /github is a 404 saying how to switch it on while GITHUB is off", async () => {
  const app = Fastify();
  app.register(github, { prefix: "/github" });
  const reply = await app.inject({ method: "GET", url: "/github" });
  assert.deepEqual([reply.statusCode, reply.json()], [404, { error: "The GitHub page is switched off: set GITHUB to on in api/.env" }]);
  assert.deepEqual(githubOff, reply.json());
});
