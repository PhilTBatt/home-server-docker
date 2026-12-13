import assert from "node:assert/strict";
import { test } from "node:test";
import { Writable } from "node:stream";
import Fastify from "fastify";
import { buildApp } from "./app.js";
import { readConfig } from "./config.js";
import { aboveInfo, loggerOf, pathOf, plainLogger, quietLogger, type QuietLogger } from "./request-logs.js";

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

async function brokenLogs(logger: object) {
  const { lines, stream } = captured();
  const app = Fastify({ logger: { ...logger, stream } });
  app.get("/things/:id", async () => ({ ok: true }));
  app.get("/broken", async () => {
    throw new Error("it broke");
  });
  for (const level of aboveInfo) {
    app.get(`/kept-out/${String(level)}`, { logLevel: String(level) as "warn" }, async () => {
      throw new Error("it broke");
    });
  }
  app.get("/kept-out/fine", { logLevel: "warn" }, async () => ({ ok: true }));
  app.get("/chatty", { logLevel: "debug" }, async () => {
    throw new Error("it broke");
  });
  const headers = { authorization: "Bearer secret-token-0123456789", "accept-version": "1.x" };
  for (const url of ["/things/42?word=Northern%20Lights&id=abc#frag", "/broken?word=Harbour%20Watch", "/chatty?word=Harbour%20Watch", "/no-such-route?word=Harbour%20Watch", "/things/%zz?word=Harbour%20Watch", "/kept-out/fine?words=Plantedwords", ...aboveInfo.map((level) => `/kept-out/${String(level)}?words=Plantedwords&place=Plantedplace#frag`)]) await app.inject({ method: "GET", url, headers, remoteAddress: "192.0.2.7" });
  await app.close();
  return lines;
}

function steady(lines: Record<string, unknown>[]): string[] {
  return lines.map((line) => JSON.stringify({ ...line, time: 0, ...(typeof line.responseTime === "number" ? { responseTime: 0 } : {}), ...(typeof line.err === "object" && line.err !== null ? { err: { ...line.err, stack: "" } } : {}) }));
}

test("API_QUIET_LOGS off: Fastify's own request log, exactly as before, query and address included", async () => {
  assert.equal(loggerOf(false), plainLogger);
  assert.equal(loggerOf(true), quietLogger);
  const lines = await logsOf(plainLogger);
  const incoming = lines.find((line) => line.msg === "incoming request")?.req as Record<string, unknown>;
  assert.equal(incoming.url, "/things/42?word=Northern%20Lights&id=abc");
  assert.equal(incoming.remoteAddress, "192.0.2.7");
  assert.ok("host" in incoming);
  assert.deepEqual(steady(lines), steady(await logsOf({})));
});

test("API_QUIET_LOGS off: every line is Fastify's own, field for field and in its order, but for the error line of a route kept out of the request log", async () => {
  const own = await brokenLogs({});
  const ours = await brokenLogs(plainLogger);
  const keptOut = (line: Record<string, unknown>) => JSON.stringify(line).includes("/kept-out/");
  assert.deepEqual(steady(ours.filter((line) => !keptOut(line))), steady(own.filter((line) => !keptOut(line))));
  assert.equal(ours.filter((line) => !keptOut(line)).length, 11);
  const broken = ours.find((line) => line.msg === "it broke" && (line.req as { url?: string }).url?.startsWith("/broken")) as { req: Record<string, unknown> };
  assert.deepEqual(Object.keys(broken.req), ["method", "url", "version", "host", "remoteAddress"]);
  assert.deepEqual([broken.req.url, broken.req.version, broken.req.remoteAddress], ["/broken?word=Harbour%20Watch", "1.x", "192.0.2.7"]);
  assert.equal((ours.find((line) => line.msg === "it broke" && (line.req as { url?: string }).url?.startsWith("/chatty")) as { req: Record<string, unknown> }).req.url, "/chatty?word=Harbour%20Watch");
});

test("API_QUIET_LOGS off: over a real connection the request's line has Fastify's own fields, the port it came from included", async () => {
  const seen: Record<string, unknown>[] = [];
  for (const logger of [{}, plainLogger]) {
    const { lines, stream } = captured();
    const app = Fastify({ logger: { ...logger, stream } });
    app.get("/things/:id", async () => ({ ok: true }));
    const at = await app.listen({ port: 0, host: "127.0.0.1" });
    await fetch(`${at}/things/42?word=Northern`);
    await app.close();
    seen.push(lines.find((line) => line.msg === "incoming request")?.req as Record<string, unknown>);
  }
  const [own, ours] = seen;
  assert.deepEqual(Object.keys(ours), ["method", "url", "host", "remoteAddress", "remotePort"]);
  assert.deepEqual(Object.keys(ours), Object.keys(own));
  assert.deepEqual([ours.method, ours.url, ours.remoteAddress, typeof ours.remotePort, typeof own.remotePort], ["GET", "/things/42?word=Northern", "127.0.0.1", "number", "number"]);
  assert.match(String(ours.host), /^127\.0\.0\.1:\d+$/);
  assert.match(String(own.host), /^127\.0\.0\.1:\d+$/);
});

test("a route kept out of the request log that breaks leaves its path in the error line, never what was after the ?, with API_QUIET_LOGS on or off", async () => {
  assert.deepEqual(aboveInfo, ["warn", "error", "fatal", "silent"]);
  const own = await brokenLogs({});
  assert.ok(JSON.stringify(own).includes("/kept-out/warn?words=Plantedwords&place=Plantedplace"));
  for (const logger of [plainLogger, quietLogger]) {
    const lines = await brokenLogs(logger);
    const errors = lines.filter((line) => line.level === 50 && JSON.stringify(line).includes("/kept-out/"));
    assert.deepEqual(errors.map((line) => [line.msg, (line.req as Record<string, unknown>)[logger === plainLogger ? "url" : "path"], (line.res as Record<string, unknown>).statusCode]), [["it broke", "/kept-out/warn", 500], ["it broke", "/kept-out/error", 500]]);
    if (logger === plainLogger) assert.deepEqual([errors[0].req, Object.keys(errors[0].req as object)], [{ method: "GET", url: "/kept-out/warn", version: "1.x", host: "localhost:80", remoteAddress: "192.0.2.7" }, ["method", "url", "version", "host", "remoteAddress"]]);
    const all = JSON.stringify(lines);
    for (const word of ["Planted", "words=", "place=", "frag", "/kept-out/fine", "/kept-out/fatal", "/kept-out/silent"]) assert.ok(!all.includes(word), word);
  }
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

async function notFoundOf(logger: QuietLogger, authorization?: string) {
  const { lines, stream } = captured();
  const app = await buildApp({ logger: { ...logger, stream } as QuietLogger, config: readConfig(logger === quietLogger ? { ...env, API_QUIET_LOGS: "on" } : env) });
  const reply = await app.inject({ method: "GET", url: "/no-such-route?word=Harbour%20Watch", headers: authorization === undefined ? {} : { authorization }, remoteAddress: "192.0.2.9" });
  await app.close();
  return { lines, reply: { status: reply.statusCode, type: reply.headers["content-type"], body: reply.body } };
}

test("API_QUIET_LOGS=on: a signed-in request for a path with no route gets Fastify's own 404 reply, and no line logs what was after the ?", async () => {
  const token = `Bearer ${env.API_TOKEN}`;
  const quiet = await notFoundOf(quietLogger, token);
  const plain = await notFoundOf(plainLogger, token);
  assert.deepEqual(quiet.reply, { status: 404, type: "application/json; charset=utf-8", body: JSON.stringify({ message: "Route GET:/no-such-route?word=Harbour%20Watch not found", error: "Not Found", statusCode: 404 }) });
  assert.deepEqual(quiet.reply, plain.reply);
  for (const line of quiet.lines) assert.ok(!JSON.stringify(line).includes("Harbour") && !JSON.stringify(line).includes("word="), JSON.stringify(line));
  assert.deepEqual(quiet.lines.map((line) => [line.req, line.res]), [[{ method: "GET", path: "/no-such-route" }, undefined], [undefined, { statusCode: 404 }]]);
  assert.ok(plain.lines.some((line) => line.msg === "Route GET:/no-such-route?word=Harbour%20Watch not found"));
  const signedOut = await notFoundOf(quietLogger);
  assert.deepEqual([signedOut.reply.status, (await notFoundOf(plainLogger)).reply], [401, signedOut.reply]);
});
