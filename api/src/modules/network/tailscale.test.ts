import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import { createTailscale, devicesPath, fallbackTokenSeconds, readDevices, tailscaleBase, tokenPath } from "./tailscale.js";

const clientId = "test-client-id-0123";
const clientSecret = "test-client-secret-0123456789";

type Asked = { method: string; path: string; authorization: string | undefined; type: string | undefined; body: string };
type Handler = (asked: Asked, response: ServerResponse) => void;

async function standIn(t: TestContext, handler: Handler) {
  const asked: Asked[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString("utf8")));
    request.on("end", () => {
      const one = { method: request.method ?? "", path: request.url ?? "", authorization: request.headers.authorization, type: request.headers["content-type"], body };
      asked.push(one);
      handler(one, response);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => (server.closeAllConnections(), server.close(() => resolve()))));
  return { asked, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

function json(response: ServerResponse, body: unknown, status = 200) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

const device = { addresses: ["100.64.0.2", "fd7a:115c:a1e0::2"], name: "phone.example-tailnet.ts.net", hostname: "Phone", os: "iOS", connectedToControl: true, lastSeen: "2026-11-28T10:00:00Z", user: "someone@example.com", nodeKey: "nodekey:abc" };

function tailscale(tokens: string[] = ["test-access-token-one"]): Handler {
  let given = 0;
  return (asked, response) => {
    if (asked.path === tokenPath) return json(response, { access_token: tokens[Math.min(given++, tokens.length - 1)], token_type: "Bearer", expires_in: 3600, scope: "devices:core:read" });
    if (asked.path === devicesPath) return json(response, { devices: [device] });
    json(response, { message: "no" }, 404);
  };
}

test("Tailscale is asked for an access token with the trust credential, then for the tailnet's devices with that token", async (t) => {
  const { asked, base } = await standIn(t, tailscale());
  const devices = await createTailscale({ clientId, clientSecret, base }).devices();
  assert.deepEqual(asked.map((one) => [one.method, one.path]), [["POST", "/api/v2/oauth/token"], ["GET", "/api/v2/tailnet/-/devices"]]);
  assert.equal(asked[0].type, "application/x-www-form-urlencoded");
  assert.deepEqual(Object.fromEntries(new URLSearchParams(asked[0].body)), { client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" });
  assert.equal(asked[0].authorization, undefined);
  assert.equal(asked[1].authorization, "Bearer test-access-token-one");
  assert.deepEqual(devices, [{ name: "phone", addresses: ["100.64.0.2", "fd7a:115c:a1e0::2"], os: "iOS", connected: true, lastSeen: "2026-11-28T10:00:00.000Z" }]);
  assert.equal(tailscaleBase, "https://api.tailscale.com");
});

test("the access token is kept until five minutes before it runs out, then a new one is asked for", async (t) => {
  const { asked, base } = await standIn(t, tailscale(["test-access-token-one", "test-access-token-two"]));
  let at = Date.parse("2026-11-28T10:00:00Z");
  const reader = createTailscale({ clientId, clientSecret, base, now: () => at });
  await reader.devices();
  at += 54 * 60 * 1000;
  await reader.devices();
  assert.deepEqual(asked.map((one) => one.path), [tokenPath, devicesPath, devicesPath]);
  at += 60 * 1000;
  await reader.devices();
  assert.deepEqual(asked.map((one) => one.path), [tokenPath, devicesPath, devicesPath, tokenPath, devicesPath]);
  assert.equal(asked[4].authorization, "Bearer test-access-token-two");
});

test("two reads at once share one token request", async (t) => {
  const { asked, base } = await standIn(t, tailscale());
  const reader = createTailscale({ clientId, clientSecret, base });
  await Promise.all([reader.devices(), reader.devices()]);
  assert.equal(asked.filter((one) => one.path === tokenPath).length, 1);
});

test("a token Tailscale refuses is dropped and a new one asked for once, within the same read, and a second refusal is said plainly", async (t) => {
  let refusals = 1;
  const ok = tailscale(["test-access-token-one", "test-access-token-two", "test-access-token-three"]);
  const { asked, base } = await standIn(t, (one, response) => (one.path === devicesPath && refusals > 0 ? (refusals--, json(response, { message: "expired" }, 401)) : ok(one, response)));
  const reader = createTailscale({ clientId, clientSecret, base });
  assert.equal((await reader.devices()).length, 1);
  assert.deepEqual(asked.map((one) => [one.path, one.authorization]), [[tokenPath, undefined], [devicesPath, "Bearer test-access-token-one"], [tokenPath, undefined], [devicesPath, "Bearer test-access-token-two"]]);
  await reader.devices();
  assert.equal(asked.length, 5, "the new token is kept");
  refusals = 2;
  await assert.rejects(reader.devices(), { message: "Tailscale refused the access token (401)" });
  assert.deepEqual(asked.slice(5).map((one) => one.path), [devicesPath, tokenPath, devicesPath], "only one retry");
  refusals = 0;
  await reader.devices();
  assert.deepEqual(asked.slice(8).map((one) => one.path), [tokenPath, devicesPath], "a token refused twice isn't kept");
});

test("a token reply with no, zero or a broken expires_in is kept for 300 seconds, less the refresh margin", async (t) => {
  assert.equal(fallbackTokenSeconds, 300);
  for (const expires of [undefined, 0, -5, "3600", null]) {
    let given = 0;
    const { asked, base } = await standIn(t, (one, response) => (one.path === tokenPath ? json(response, { access_token: `test-access-token-${given++}`, expires_in: expires }) : tailscale()(one, response)));
    let at = Date.parse("2026-11-28T10:00:00Z");
    const reader = createTailscale({ clientId, clientSecret, base, now: () => at });
    await reader.devices();
    at += 149_000;
    await reader.devices();
    assert.equal(asked.filter((one) => one.path === tokenPath).length, 1, String(expires));
    at += 1_000;
    await reader.devices();
    assert.equal(asked.filter((one) => one.path === tokenPath).length, 2, String(expires));
  }
});

test("a refused credential, another status, a reply that isn't JSON or the right shape, a redirect, no answer in time or no connection, are each said plainly, never with the secret or a token", async (t) => {
  const onToken = (reply: (response: ServerResponse) => void): Handler => (one, response) => (one.path === tokenPath ? reply(response) : tailscale()(one, response));
  const onDevices = (reply: (response: ServerResponse) => void): Handler => (one, response) => (one.path === devicesPath ? reply(response) : tailscale()(one, response));
  const cases: [Handler, string][] = [
    [onToken((r) => json(r, { message: `bad ${clientSecret}` }, 401)), "Tailscale refused the credential (401): check TAILSCALE_CLIENT_ID and SECRET"],
    [onToken((r) => json(r, { message: clientSecret }, 400)), "Tailscale refused the credential (400): check TAILSCALE_CLIENT_ID and SECRET"],
    [onToken((r) => json(r, {}, 500)), "Tailscale replied 500"],
    [onToken((r) => json(r, { access_token: "has a space", expires_in: 3600 })), "Tailscale's token reply wasn't what the hub expected"],
    [onToken((r) => (r.writeHead(200), r.end(clientSecret))), "Tailscale's reply wasn't JSON"],
    [onToken((r) => (r.writeHead(307, { location: "/elsewhere" }), r.end())), "Tailscale answered with a redirect, which isn't followed"],
    [onDevices((r) => json(r, { message: "test-access-token-one" }, 403)), "Tailscale refused to list devices (403): the credential needs devices:core:read"],
    [onDevices((r) => json(r, { message: "slow down" }, 429)), "Tailscale refused the request (429) for asking too often"],
    [onDevices((r) => json(r, [device])), "Tailscale's device list wasn't what the hub expected"],
    [onDevices((r) => (r.writeHead(301, { location: "/elsewhere" }), r.end())), "Tailscale answered with a redirect, which isn't followed"],
    [onDevices(() => undefined), "Tailscale didn't answer within 0.2 seconds"],
  ];
  for (const [handler, why] of cases) {
    const { asked, base } = await standIn(t, handler);
    await assert.rejects(createTailscale({ clientId, clientSecret, base, ms: 200 }).devices(), (error: Error) => error.message === why && !error.message.includes(clientSecret) && !error.message.includes("test-access-token"), why);
    assert.ok(!asked.some((one) => one.path === "/elsewhere"), "a redirect is never followed");
  }
  await assert.rejects(createTailscale({ clientId, clientSecret, base: "http://127.0.0.1:1" }).devices(), { message: "couldn't reach Tailscale" });
});

test("each device keeps only its short name, addresses, system, whether it's connected and when it was last seen", () => {
  assert.deepEqual(readDevices({ devices: [{ ...device, name: "", hostname: "laptop", os: "", connectedToControl: "yes", lastSeen: "soon", addresses: ["100.64.0.3", "nope", 7] }, "odd", null] }), [{ name: "laptop", addresses: ["100.64.0.3"], os: null, connected: null, lastSeen: null }]);
});
