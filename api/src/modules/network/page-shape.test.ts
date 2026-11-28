import assert from "node:assert/strict";
import { test } from "node:test";
import { adguardRefused, readAdguard, type AdguardClient } from "./adguard.js";
import { whyOf } from "./ask.js";
import { networkPage, type NetworkReads } from "./network.js";
import { createTailscale, devicesRefused, tokenRefused, type TailscaleDevice } from "./tailscale.js";

const user = "hub-reader";
const password = "adguard-pass-never-shown";
const clientId = "test-client-id-0123";
const clientSecret = "test-client-secret-0123456789";
const accessToken = "test-access-token-0123";
const secrets = [user, password, clientId, clientSecret, accessToken];

type Reply = (path: string) => Response | Promise<Response>;

function fetcherOf(reply: Reply): typeof fetch {
  return (async (url: string) => reply(new URL(url).pathname)) as typeof fetch;
}

function failing(name: string, cause?: Error): () => never {
  return () => {
    const error = new Error("failed", cause === undefined ? undefined : { cause });
    error.name = name;
    throw error;
  };
}

const goodAdguard: Reply = (path) => Response.json(path === "/control/querylog" ? { data: [], oldest: "" } : path === "/control/stats" ? { top_clients: [] } : path === "/control/clients" ? { clients: [] } : {});
const goodTailscale: Reply = (path) => Response.json(path.endsWith("/token") ? { access_token: accessToken, expires_in: 3600 } : { devices: [] });

function breakings(paths: string[], good: Reply, shapes: unknown[]): Reply[] {
  const ways: ((path: string) => Response | never)[] = [
    failing("TypeError"),
    failing("TypeError", new Error("unexpected redirect")),
    failing("TimeoutError"),
    failing("AbortError"),
    () => new Response("not json", { status: 200 }),
    () => new Response("{}", { status: 200, headers: { "content-length": String(64 * 1024 * 1024) } }),
    () => new Response(new ReadableStream({ start: (controller) => controller.enqueue(new Uint8Array(9 * 1024 * 1024)) }), { status: 200 }),
    ...shapes.map((shape) => () => Response.json(shape)),
    ...[301, 400, 401, 403, 404, 429, 500, 502, 503, 599].map((status) => () => new Response(JSON.stringify({ message: secrets.join(" ") }), { status })),
  ];
  return paths.flatMap((path) => ways.map((way): Reply => (asked) => (asked === path ? way(asked) : good(asked))));
}

async function everyWhy(): Promise<string[]> {
  const whys = new Set<string>();
  for (let status = 100; status <= 999; status++) for (const why of [adguardRefused(status), tokenRefused(status), devicesRefused(status)]) whys.add(why);
  for (const who of ["AdGuard", "Tailscale"]) whys.add(whyOf(new Error(secrets.join(" ")), who));
  const adguardShapes = [[], "x", null, { clients: "x" }, { clients: [], auto_clients: 7 }, { data: "x" }, { top_clients: {} }, { ids: 1 }];
  for (const reply of breakings(["/control/clients", "/control/stats", "/control/querylog", "/control/stats/config"], goodAdguard, adguardShapes)) {
    await readAdguard({ url: "http://adguard.example:3000", user, password, since: 0, fetcher: fetcherOf(reply) }).catch((error: unknown) => whys.add(whyOf(error, "AdGuard")));
  }
  const tailscaleShapes = [[], "x", null, { access_token: 7 }, { access_token: "has space" }, { devices: "x" }, {}];
  for (const reply of breakings(["/api/v2/oauth/token", "/api/v2/tailnet/-/devices"], goodTailscale, tailscaleShapes)) {
    await createTailscale({ clientId, clientSecret, base: "https://api.example.org", fetcher: fetcherOf(reply) }).devices().catch((error: unknown) => whys.add(whyOf(error, "Tailscale")));
  }
  return [...whys];
}

test("every why the API can give for AdGuard or Tailscale is 80 characters or fewer, and never holds a secret", async () => {
  const whys = await everyWhy();
  assert.ok(whys.length > 20, String(whys.length));
  for (const expected of ["AdGuard refused the hub's login (401): check ADGUARD_USER and ADGUARD_PASSWORD", "Tailscale refused the credential (401): check TAILSCALE_CLIENT_ID and SECRET", "Tailscale refused to list devices (403): the credential needs devices:core:read", "AdGuard didn't answer within 5 seconds", "AdGuard's stats wasn't what the hub expected", "Tailscale's reply was too big"]) assert.ok(whys.includes(expected), expected);
  for (const why of whys) {
    assert.ok(why.length > 0 && why.length <= 80, `${why.length}: ${why}`);
    for (const secret of secrets) assert.ok(!why.includes(secret), why);
  }
});

const hidden = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff]/;
const addressPattern = /^(?:\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7})$/i;
const domainPattern = /^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]*$/;

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function isText(value: unknown, most: number): boolean {
  return typeof value === "string" && value.length > 0 && value.length <= most && !hidden.test(value) && value.isWellFormed();
}
function isCount(value: unknown): boolean {
  return value === null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);
}
function isSource(value: unknown): boolean {
  return isObject(value) && ["ok", "off", "failed"].includes(String(value.state)) && (value.why === null || isText(value.why, 80));
}
function isAddress(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 2 || value.length > 39 || !addressPattern.test(value)) return false;
  if (value.includes(".")) return value.split(".").every((part) => Number(part) <= 255);
  return (value.match(/::/g) ?? []).length <= 1;
}
function isDevice(value: unknown): boolean {
  if (!isObject(value) || !isText(value.name, 40) || typeof value.adguard !== "boolean" || typeof value.tailscale !== "boolean") return false;
  if (!Array.isArray(value.addresses) || value.addresses.length > 4 || !value.addresses.every(isAddress)) return false;
  if (!(value.online === null || (typeof value.online === "boolean" && value.tailscale))) return false;
  if (!(value.lastSeen === null || (isText(value.lastSeen, 40) && Number.isFinite(Date.parse(String(value.lastSeen)))))) return false;
  if (!(value.os === null || isText(value.os, 20)) || !["phone", "computer", "tv", "server", "other"].includes(String(value.kind)) || !isCount(value.queries) || !isCount(value.blocked)) return false;
  return Array.isArray(value.topBlocked) && value.topBlocked.length <= 3 && value.topBlocked.every((one) => typeof one === "string" && one.length <= 64 && domainPattern.test(one));
}
function frozenWallCheck(value: unknown): boolean {
  if (!isObject(value) || value.kind !== "network" || typeof value.guest !== "boolean" || !isSource(value.tailscale)) return false;
  const adguard = value.adguard;
  if (!isSource(adguard) || !isObject(adguard) || !isCount(adguard.queries) || !isCount(adguard.blocked) || typeof adguard.logCapped !== "boolean") return false;
  if (!(adguard.statsHours === null || (typeof adguard.statsHours === "number" && Number.isSafeInteger(adguard.statsHours) && adguard.statsHours > 0))) return false;
  return Array.isArray(value.devices) && value.devices.length <= 40 && value.devices.every(isDevice);
}

test("frozen copy of the wall's isNetworkPage rules, since dist can't import hub: the page passes them for refusals, emoji names, hidden characters and odd addresses", async () => {
  const now = new Date("2026-11-28T10:00:00Z");
  const refusedAdguard = await readAdguard({ url: "http://adguard.example:3000", user, password, since: 0, fetcher: fetcherOf(() => new Response("{}", { status: 401 })) }).catch((error: unknown) => whyOf(error, "AdGuard"));
  const refusedTailscale = await createTailscale({ clientId, clientSecret, base: "https://api.example.org", fetcher: fetcherOf((path) => (path.endsWith("/token") ? goodTailscale(path) : new Response("{}", { status: 403 }))) }).devices().catch((error: unknown) => whyOf(error, "Tailscale"));
  assert.equal(typeof refusedAdguard, "string");
  assert.equal(typeof refusedTailscale, "string");
  const failed: NetworkReads = { adguard: { state: "failed", why: String(refusedAdguard) }, tailscale: { state: "failed", why: String(refusedTailscale) } };
  const failedPage = networkPage(failed, false, now);
  assert.ok(frozenWallCheck(failedPage), JSON.stringify(failedPage.adguard) + JSON.stringify(failedPage.tailscale));
  const emoji = "📱".repeat(25);
  const client = (name: string, addresses: string[]): AdguardClient => ({ name, ids: addresses, addresses, queries: 3, blocked: 1, domains: [["ads.example.com", 1]] });
  const device = (name: string, addresses: string[], os: string | null): TailscaleDevice => ({ name, addresses, os, connected: true, lastSeen: "2026-11-28T09:59:00.000Z" });
  const reads: NetworkReads = {
    adguard: { state: "ok", value: { queries: 10, blocked: 2, statsHours: 24, logCapped: true, clients: [client(emoji, ["192.0.2.10"]), client("x\ud83d", ["::ffff:192.0.2.1", "fe80::1%eth0"]), client("", ["::ffff:192.0.2.1", "fe80::1%eth0"])] } },
    tailscale: { state: "ok", value: [device(`a${emoji}`, ["100.64.0.2"], "i\u200bOS\u0007 with a very long system name"), device("tv", ["fe80::1%eth0", "::ffff:192.0.2.1", "100.64.0.3"], "\u200b\u0007")] },
  };
  for (const guest of [false, true]) {
    const page = networkPage(reads, guest, now);
    assert.ok(frozenWallCheck(page), JSON.stringify(page));
    const names = page.devices.map((one) => one.name);
    assert.ok(names.includes("📱".repeat(20)), "an emoji name is cut to 40 UTF-16 units, whole emoji only");
    assert.ok(names.includes(`a${"📱".repeat(19)}`), "an odd length is cut before the pair, not inside it");
    assert.ok(page.devices.some((one) => one.os === "i OS with a very lon"));
    assert.ok(page.devices.every((one) => one.addresses.every((address) => !address.includes("%") && !address.startsWith("::ffff:"))));
    assert.deepEqual(page.devices.find((one) => one.name === "tv")?.os, null);
  }
});
