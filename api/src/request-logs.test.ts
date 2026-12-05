import assert from "node:assert/strict";
import { test } from "node:test";
import { Writable } from "node:stream";
import Fastify from "fastify";
import { buildApp } from "./app.js";
import { readConfig } from "./config.js";
import { loggerOf, pathOf, quietLogger } from "./request-logs.js";

const env = { API_TOKEN: "test-token-0123456789abcdef0123456789", QBIT_API_KEY: "q", JELLYFIN_API_KEY: "j", ALERTS: "off", HEARTBEAT: "off", DAILY_SUMMARY: "off", MEMORY_INBOX: "off", MEMORY_UPLOAD: "off", DEALS: "off", FIND_PHONE: "off", TRAINS: "off", TRAIN_ALERTS: "off", EXPIRY_ALERTS: "off", WATCHERS: "off", CATCH_UP: "off", MODES: "off", REMINDERS: "off", CHORES: "off", SESSIONS: "off", SPOTIFY: "off", TALK: "off", WALL: "off", LOGIN_GUARD: "off", PROJECTOR: "off", EVENTS: "off", MORNING: "off", SWITCHES: "off" };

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

test("API_QUIET_LOGS=on: a request's log has its method and path only, never the query, headers, host, address or port, and its finish has the status and time", async () => {
  const lines = await logsOf(quietLogger);
  const incoming = lines.find((line) => line.msg === "incoming request");
  const done = lines.find((line) => line.msg === "request completed");
  assert.deepEqual(incoming?.req, { method: "GET", path: "/things/42" });
  assert.deepEqual(done?.res, { statusCode: 200 });
  assert.equal(typeof done?.responseTime, "number");
  const all = JSON.stringify(lines);
  for (const word of ["Northern", "word=", "abc", "secret-token", "Example/1.0", "hub_token", "192.0.2.7", "remotePort", "localhost", "frag"]) assert.ok(!all.includes(word), word);
});

test("API_QUIET_LOGS off: Fastify's own request log, exactly as before, query and address included", async () => {
  assert.equal(loggerOf(false), true);
  assert.equal(loggerOf(true), quietLogger);
  const lines = await logsOf({});
  const incoming = lines.find((line) => line.msg === "incoming request")?.req as Record<string, unknown>;
  assert.equal(incoming.url, "/things/42?word=Northern%20Lights&id=abc");
  assert.equal(incoming.remoteAddress, "192.0.2.7");
  assert.ok("host" in incoming);
});

test("the path is cut at the first ? or #, and anything that isn't text gives an empty path", () => {
  assert.equal(pathOf("/a/b?c=d?e"), "/a/b");
  assert.equal(pathOf("/a#b?c"), "/a");
  assert.equal(pathOf("/plain"), "/plain");
  assert.equal(pathOf(undefined), "");
  assert.equal(pathOf(7), "");
});

test("API_QUIET_LOGS is read from api/.env: on gives quietLogs, unset or off leaves it out, anything else is refused, and the whole app logs quietly with it", async () => {
  assert.equal(readConfig(env).quietLogs, undefined);
  assert.ok(!("quietLogs" in readConfig({ ...env, API_QUIET_LOGS: "off" })));
  assert.deepEqual(readConfig({ ...env, API_QUIET_LOGS: "on" }).quietLogs, { on: true });
  assert.throws(() => readConfig({ ...env, API_QUIET_LOGS: "yes" }), /API_QUIET_LOGS \(off or on\)/);
  const { lines, stream } = captured();
  const config = readConfig({ ...env, API_QUIET_LOGS: "on" });
  const chosen = loggerOf(config.quietLogs?.on === true);
  assert.equal(chosen, quietLogger);
  const app = await buildApp({ logger: { ...quietLogger, stream } as typeof quietLogger, config });
  await app.inject({ method: "GET", url: "/no-such-route?word=Harbour%20Watch", remoteAddress: "192.0.2.9" });
  await app.close();
  const incoming = lines.find((line) => line.msg === "incoming request");
  assert.deepEqual(incoming?.req, { method: "GET", path: "/no-such-route" });
  assert.ok(!JSON.stringify(lines).includes("Harbour") && !JSON.stringify(lines).includes("192.0.2.9"));
});
