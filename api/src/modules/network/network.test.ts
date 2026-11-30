import assert from "node:assert/strict";
import { test } from "node:test";
import type { AdguardClient, AdguardRead } from "./adguard.js";
import { blockedSince, createNetwork, keptMs, kindOf, mostDevicesShown, networkPage, tidyName, validDomain, type NetworkFacts, type NetworkReads } from "./network.js";
import type { NetworkSettings } from "./settings.js";
import type { TailscaleDevice } from "./tailscale.js";

const now = new Date("2026-11-28T10:00:00Z");

function client(name: string, addresses: string[], more: Partial<AdguardClient> = {}): AdguardClient {
  return { name, ids: addresses, addresses, queries: null, blocked: 0, domains: [], ...more };
}

function device(name: string, addresses: string[], more: Partial<TailscaleDevice> = {}): TailscaleDevice {
  return { name, addresses, os: null, connected: null, lastSeen: null, ...more };
}

function reads(clients: AdguardClient[] | null, devices: TailscaleDevice[] | null): NetworkReads {
  const adguard: AdguardRead = { queries: 900, blocked: 120, statsHours: 24, logCapped: false, clients: clients ?? [] };
  return { adguard: clients === null ? { state: "off" } : { state: "ok", value: adguard }, tailscale: devices === null ? { state: "off" } : { state: "ok", value: devices } };
}

test("a device on Tailscale that uses AdGuard through the tailnet is one device, with both sources' details", () => {
  const page = networkPage(reads([client("Phone (adguard)", ["100.64.0.2"], { queries: 300, blocked: 12, domains: [["ads.example.com", 9], ["track.example.net", 3]] })], [device("phone", ["100.64.0.2", "fd7a:115c:a1e0::2"], { os: "iOS", connected: true, lastSeen: null })]), false, now);
  assert.deepEqual(page, {
    kind: "network",
    guest: false,
    adguard: { state: "ok", why: null, queries: 900, blocked: 120, statsHours: 24, logCapped: false },
    tailscale: { state: "ok", why: null },
    devices: [{ name: "phone", addresses: ["100.64.0.2", "fd7a:115c:a1e0::2"], adguard: true, tailscale: true, online: true, lastSeen: null, os: "iOS", kind: "phone", queries: 300, blocked: 12, topBlocked: ["ads.example.com", "track.example.net"] }],
  });
});

test("devices that share no address stay apart, and a device only on AdGuard has no online, last seen or system", () => {
  const page = networkPage(reads([client("Laptop", ["192.0.2.10"], { queries: 5 })], [device("phone", ["100.64.0.2"], { os: "android", connected: false })]), false, now);
  assert.deepEqual(page.devices.map((one) => [one.name, one.adguard, one.tailscale, one.online, one.os, one.kind, one.queries, one.blocked]), [["Laptop", true, false, null, null, "computer", 5, 0], ["phone", false, true, false, "android", "phone", null, null]]);
});

test("in guest mode every device's blocked sites are left out, and everything else stays", () => {
  const both = reads([client("Laptop", ["192.0.2.10"], { blocked: 4, domains: [["ads.example.com", 4]] })], []);
  assert.deepEqual(networkPage(both, false, now).devices[0].topBlocked, ["ads.example.com"]);
  const guest = networkPage(both, true, now);
  assert.equal(guest.guest, true);
  assert.deepEqual([guest.devices[0].topBlocked, guest.devices[0].blocked], [[], 4]);
});

test("only plain domain names up to 64 characters are shown, three at most, most blocked first", () => {
  const domains: [string, number][] = [["b.example.com", 5], ["a.example.com", 5], ["c.example.com", 9], ["d.example.com", 1], ["Upper.example.com", 99], ["bad_name.example.com", 99], ["example", 99], ["192.0.2.1", 99], [`${"a".repeat(61)}.com`, 99], ["<b>.example.com", 99], ["ex ample.com", 99], ["xn--d1abbgf6aiiy.xn--p1ai", 2]];
  assert.deepEqual(networkPage(reads([client("Laptop", ["192.0.2.10"], { domains })], null), false, now).devices[0].topBlocked, ["c.example.com", "a.example.com", "b.example.com"]);
  for (const ok of ["ads.example.com", "a-b.example.co.uk", "xn--d1abbgf6aiiy.xn--p1ai", `${"a".repeat(59)}.com`]) assert.ok(validDomain(ok), ok);
  for (const bad of ["Ads.example.com", "example", "192.0.2.1", "a..example.com", ".example.com", "example.com.", `${"a".repeat(61)}.com`, "ex_ample.com", "example.1com"]) assert.equal(validDomain(bad), false, bad);
});

test("devices are sorted online first, then by most queries, then by name, and at most 40 are shown", () => {
  const page = networkPage(reads([client("zeta", ["192.0.2.1"], { queries: 10 }), client("alpha", ["192.0.2.2"], { queries: 10 }), client("Busy", ["192.0.2.3"], { queries: 99 }), client("quiet", ["192.0.2.4"])], [device("offline", ["100.64.0.9"], { connected: false }), device("online", ["100.64.0.8"], { connected: true })]), false, now);
  assert.deepEqual(page.devices.map((one) => one.name), ["online", "Busy", "alpha", "zeta", "offline", "quiet"]);
  const many = networkPage(reads(Array.from({ length: 60 }, (_, n) => client(`device ${String(n).padStart(2, "0")}`, [`192.0.2.${n + 1}`], { queries: n })), null), false, now);
  assert.equal(many.devices.length, mostDevicesShown);
  assert.equal(many.devices[0].name, "device 59");
});

test("online is Tailscale's connected-to-control when it says, or else last seen within five minutes", () => {
  const online = (more: Partial<TailscaleDevice>) => networkPage(reads(null, [device("x", ["100.64.0.2"], more)]), false, now).devices[0].online;
  assert.equal(online({ connected: true, lastSeen: "2026-11-01T00:00:00.000Z" }), true);
  assert.equal(online({ connected: false, lastSeen: "2026-11-28T09:59:00.000Z" }), false);
  assert.equal(online({ lastSeen: "2026-11-28T09:56:00.000Z" }), true);
  assert.equal(online({ lastSeen: "2026-11-28T09:54:00.000Z" }), false);
  assert.equal(online({}), false);
});

test("names are tidied and cut to 40 characters, a missing one falls back to an address, and addresses to four, systems to 20 characters", () => {
  assert.equal(tidyName("  Living\u0000 room\u200b  TV\n"), "Living room TV");
  assert.equal(tidyName("x".repeat(50)).length, 40);
  const page = networkPage(reads([client("", ["192.0.2.10"])], [device("box", ["100.64.0.2", "100.64.0.3", "fd7a::2", "fd7a::3", "fd7a::4"], { os: "a-very-long-operating-system-name" })]), false, now);
  assert.deepEqual(page.devices.map((one) => [one.name, one.addresses.length, one.os]), [["192.0.2.10", 1, null], ["box", 4, "a-very-long-operatin"]]);
  assert.equal(networkPage(reads([client("\u200b", [])], null), false, now).devices[0].name, "Unknown device");
});

test("a device's kind is guessed from its system, then its name", () => {
  const cases: [string, string | null, string][] = [
    ["phone", "android", "phone"], ["x", "iOS", "phone"], ["x", "windows", "computer"], ["x", "macOS", "computer"], ["x", "linux", "computer"],
    ["Apple TV", "tvOS", "tv"], ["living-room-tv", "android", "tv"], ["Fire TV Stick", null, "tv"], ["Lounge", "Tizen", "tv"], ["x", "webOS", "tv"], ["firetv", null, "tv"],
    ["firestick", "android", "phone"], ["samsungtv", null, "other"], ["mytv", null, "other"], ["tvheadend", "linux", "computer"], ["fire pit", null, "other"],
    ["your-server", "linux", "server"], ["Your-Server", null, "server"], ["your-server.example.ts.net", null, "server"], ["server", null, "other"], ["mediaserver", "linux", "computer"], ["your-server-2", "linux", "computer"], ["game server", null, "other"],
    ["my iPhone", null, "phone"], ["work-laptop", null, "computer"], ["firewall", null, "other"], ["printer", null, "other"],
  ];
  for (const [name, os, kind] of cases) assert.equal(kindOf(name, os), kind, `${name} ${os}`);
});

test("a source that's off or failed says so, with its own wording, and the other is still shown", () => {
  const page = networkPage({ adguard: { state: "failed", why: "couldn't reach AdGuard" }, tailscale: { state: "ok", value: [device("phone", ["100.64.0.2"])] } }, false, now);
  assert.deepEqual([page.adguard, page.tailscale, page.devices.length], [{ state: "failed", why: "couldn't reach AdGuard", queries: null, blocked: null, statsHours: null, logCapped: false }, { state: "ok", why: null }, 1]);
  const off = networkPage(reads(null, null), false, now);
  assert.deepEqual([off.adguard, off.tailscale, off.devices], [{ state: "off", why: null, queries: null, blocked: null, statsHours: null, logCapped: false }, { state: "off", why: null }, []]);
});

test("blocked counts are over the last 24 hours, rolling, not since midnight", () => {
  assert.equal(new Date(blockedSince(new Date("2026-11-28T10:00:00Z"))).toISOString(), "2026-11-27T10:00:00.000Z");
  assert.equal(new Date(blockedSince(new Date("2026-07-01T00:30:00Z"))).toISOString(), "2026-06-30T00:30:00.000Z");
});

const settings: NetworkSettings = { adguard: true, adguardUrl: "http://adguard.example:3000", adguardUser: "hub-reader", adguardPassword: "adguard-pass-123", tailscale: true, tailscaleClientId: "test-client-id-0123", tailscaleClientSecret: "test-client-secret-0123456789" };

function fakeFetch(failAdguard: { on: boolean }) {
  const asked: string[] = [];
  const fetcher = (async (url: string) => {
    asked.push(new URL(url).pathname);
    const path = new URL(url).pathname;
    if (path.startsWith("/control/") && failAdguard.on) throw new TypeError("fetch failed");
    if (path === "/control/clients") return Response.json({ clients: [{ name: "Laptop", ids: ["192.0.2.10"] }], auto_clients: [] });
    if (path === "/control/stats") return Response.json({ num_dns_queries: 10, num_blocked_filtering: 2, top_clients: [{ "192.0.2.10": 10 }] });
    if (path === "/control/querylog") return Response.json({ data: [{ client: "192.0.2.10", question: { name: "ads.example.com" }, reason: "FilteredBlackList", time: "2026-11-28T09:00:00Z" }], oldest: "" });
    if (path === "/api/v2/oauth/token") return Response.json({ access_token: "test-access-token-789", expires_in: 3600 });
    if (path === "/api/v2/tailnet/-/devices") return Response.json({ devices: [{ name: "phone.example.ts.net", addresses: ["100.64.0.2"], os: "iOS", connectedToControl: true }] });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return { asked, fetcher };
}

test("reads are kept for 60 seconds and shared, a failing source never breaks the other, and the log holds only counts and states", async () => {
  const failing = { on: true };
  const { asked, fetcher } = fakeFetch(failing);
  let at = now.getTime();
  const logged: NetworkFacts[] = [];
  const reader = createNetwork(settings, { fetcher, now: () => new Date(at), log: (facts) => logged.push(facts) });
  const [first, second] = await Promise.all([reader.page(false), reader.page(true)]);
  assert.deepEqual([first.adguard.state, first.adguard.why, first.tailscale.state, first.devices.map((one) => one.name)], ["failed", "couldn't reach AdGuard", "ok", ["phone"]]);
  assert.equal(second.guest, true);
  assert.equal(asked.filter((one) => one === "/api/v2/tailnet/-/devices").length, 1);
  failing.on = false;
  at += keptMs - 1;
  await reader.page(false);
  assert.equal(asked.filter((one) => one === "/api/v2/tailnet/-/devices").length, 1);
  at += 1;
  const fresh = await reader.page(false);
  assert.deepEqual([fresh.adguard.state, fresh.devices.map((one) => one.name), fresh.devices.find((one) => one.name === "Laptop")?.topBlocked], ["ok", ["phone", "Laptop"], ["ads.example.com"]]);
  assert.deepEqual(logged, [{ devices: 1, adguard: "failed", tailscale: "ok" }, { devices: 2, adguard: "ok", tailscale: "ok" }]);
  const text = JSON.stringify(logged) + JSON.stringify(first) + JSON.stringify(fresh);
  for (const secret of [settings.adguardPassword, settings.tailscaleClientSecret, "test-access-token-789", settings.adguardUser]) assert.ok(!text.includes(secret), secret);
});

test("a source that's switched off is never asked", async () => {
  const { asked, fetcher } = fakeFetch({ on: false });
  const page = await createNetwork({ ...settings, tailscale: false }, { fetcher, now: () => now }).page(false);
  assert.ok(asked.every((one) => one.startsWith("/control/")));
  assert.equal(page.tailscale.state, "off");
  const { asked: only, fetcher: other } = fakeFetch({ on: false });
  assert.equal((await createNetwork({ ...settings, adguard: false }, { fetcher: other, now: () => now }).page(false)).adguard.state, "off");
  assert.ok(only.every((one) => one.startsWith("/api/v2/")));
});
