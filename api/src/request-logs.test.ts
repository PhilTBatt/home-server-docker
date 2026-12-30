import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { Writable } from "node:stream";
import Fastify from "fastify";
import { buildApp } from "./app.js";
import { readConfig } from "./config.js";
import { pathOf, quietLogger } from "./request-logs.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };

const aboveInfo = ["warn", "error", "fatal", "silent"];

function captured() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  return { lines, stream };
}

async function logsOf(logger: object) {
  const { lines, stream } = captured();
  const app = Fastify({ logger: { ...logger, stream } });
  app.get("/things/:id", async () => ({ ok: true }));
  await app.inject({ method: "GET", url: "/things/42?word=Northern%20Lights&id=abc#frag", headers: { authorization: "Bearer secret-token-0123456789", "user-agent": "Example/1.0", cookie: "hub_token=abc" }, remoteAddress: "192.0.2.7" });
  await app.close();
  return lines;
}

test("a request's log has its method and path only, never the query, headers, host, address or port, and its finish has the status and time", async () => {
  const lines = await logsOf(quietLogger);
  const incoming = lines.find((line) => line.msg === "incoming request");
  const done = lines.find((line) => line.msg === "request completed");
  assert.deepEqual(incoming?.req, { method: "GET", path: "/things/42" });
  assert.deepEqual(done?.res, { statusCode: 200 });
  assert.equal(typeof done?.responseTime, "number");
  const all = JSON.stringify(lines);
  for (const word of ["Northern", "word=", "abc", "secret-token", "Example/1.0", "hub_token", "192.0.2.7", "remotePort", "localhost", "frag"]) assert.ok(!all.includes(word), word);
});

async function brokenLogs(logger: object) {
  const { lines, stream } = captured();
  const app = Fastify({ logger: { ...logger, stream } });
  app.get("/things/:id", async () => ({ ok: true }));
  app.get("/broken", async () => {
    throw new Error("it broke");
  });
  for (const level of aboveInfo) {
    app.get(`/kept-out/${level}`, { logLevel: level as "warn" }, async () => {
      throw new Error("it broke");
    });
  }
  app.get("/kept-out/fine", { logLevel: "warn" }, async () => ({ ok: true }));
  app.get("/chatty", { logLevel: "debug" }, async () => {
    throw new Error("it broke");
  });
  const headers = { authorization: "Bearer secret-token-0123456789", "accept-version": "1.x" };
  for (const url of ["/things/42?word=Northern%20Lights&id=abc#frag", "/broken?word=Harbour%20Watch", "/chatty?word=Harbour%20Watch", "/no-such-route?word=Harbour%20Watch", "/things/%zz?word=Harbour%20Watch", "/kept-out/fine?words=Plantedwords", ...aboveInfo.map((level) => `/kept-out/${level}?words=Plantedwords&place=Plantedplace#frag`)]) await app.inject({ method: "GET", url, headers, remoteAddress: "192.0.2.7" });
  await app.close();
  return lines;
}

test("a route kept out of the request log that breaks leaves its path in the error line, never what was after the ?", async () => {
  const own = await brokenLogs({});
  assert.ok(JSON.stringify(own).includes("/kept-out/warn?words=Plantedwords&place=Plantedplace"), "Fastify's own log would have kept them");
  const lines = await brokenLogs(quietLogger);
  const errors = lines.filter((line) => line.level === 50 && JSON.stringify(line).includes("/kept-out/"));
  assert.deepEqual(errors.map((line) => [line.msg, line.req, line.res]), ["warn", "error"].map((level) => ["it broke", { method: "GET", path: `/kept-out/${level}` }, { statusCode: 500 }]));
  const all = JSON.stringify(lines);
  for (const word of ["Planted", "words=", "place=", "frag", "/kept-out/fine", "/kept-out/fatal", "/kept-out/silent"]) assert.ok(!all.includes(word), word);
});

test("the path is cut at the first ? or #, and anything that isn't text gives an empty path", () => {
  assert.equal(pathOf("/a/b?c=d?e"), "/a/b");
  assert.equal(pathOf("/a#b?c"), "/a");
  assert.equal(pathOf("/plain"), "/plain");
  assert.equal(pathOf(undefined), "");
  assert.equal(pathOf(7), "");
});

test("the hub always starts with the quiet log, whatever a line left for its old switch says, and the whole app logs quietly with it", async () => {
  for (const left of ["on", "off", "yes"]) assert.deepEqual(readConfig({ ...env, API_QUIET_LOGS: left }), readConfig(env), left);
  assert.match(readFileSync(join(import.meta.dirname, "..", "src", "server.ts"), "utf8"), /= await buildApp\(\{[^\n]* logger: quietLogger, /);
  const { lines, stream } = captured();
  const app = await buildApp({ logger: { ...quietLogger, stream } as typeof quietLogger, config: readConfig(env) });
  await app.inject({ method: "GET", url: "/no-such-route?word=Harbour%20Watch", remoteAddress: "192.0.2.9" });
  await app.close();
  const incoming = lines.find((line) => line.msg === "incoming request");
  assert.deepEqual(incoming?.req, { method: "GET", path: "/no-such-route" });
  assert.ok(!JSON.stringify(lines).includes("Harbour") && !JSON.stringify(lines).includes("192.0.2.9"));
});

async function notFoundOf(logger: object, authorization?: string) {
  const { lines, stream } = captured();
  const app = await buildApp({ logger: { ...logger, stream } as unknown as typeof quietLogger, config: readConfig(env) });
  const reply = await app.inject({ method: "GET", url: "/no-such-route?word=Harbour%20Watch", headers: authorization === undefined ? {} : { authorization }, remoteAddress: "192.0.2.9" });
  await app.close();
  return { lines, reply: { status: reply.statusCode, type: reply.headers["content-type"], body: reply.body } };
}

test("a signed-in request for a path with no route gets Fastify's own 404 reply, and no line logs what was after the ?", async () => {
  const token = `Bearer ${env.API_TOKEN}`;
  const quiet = await notFoundOf(quietLogger, token);
  const plain = await notFoundOf({}, token);
  assert.deepEqual(quiet.reply, { status: 404, type: "application/json; charset=utf-8", body: JSON.stringify({ message: "Route GET:/no-such-route?word=Harbour%20Watch not found", error: "Not Found", statusCode: 404 }) });
  assert.deepEqual(quiet.reply, plain.reply);
  for (const line of quiet.lines) assert.ok(!JSON.stringify(line).includes("Harbour") && !JSON.stringify(line).includes("word="), JSON.stringify(line));
  assert.deepEqual(quiet.lines.map((line) => [line.req, line.res]), [[{ method: "GET", path: "/no-such-route" }, undefined], [undefined, { statusCode: 404 }]]);
  assert.ok(plain.lines.some((line) => line.msg === "Route GET:/no-such-route?word=Harbour%20Watch not found"));
  const signedOut = await notFoundOf(quietLogger);
  assert.deepEqual([signedOut.reply.status, (await notFoundOf({})).reply], [401, signedOut.reply]);
});
