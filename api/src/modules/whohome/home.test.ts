import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test, type TestContext } from "node:test";
import type { NetworkDevice, NetworkPage } from "../network/network.js";
import type { NetworkSettings } from "../network/settings.js";
import { checkMs, createWhoHome, endpointAddress, fullDevicesPath, homeSources, homeVerdict, homeWithinMs, lanAddress, publicAddress, readLanQueries, readTailnet, tailscaleHome, withArrivals, type HomeFacts, type HomeSources, type LanQuery, type TailnetDevice } from "./home.js";

const at = Date.parse("2026-11-28T18:00:00Z");

function device(name: string, addresses: string[]): NetworkDevice {
  return { name, addresses, adguard: true, tailscale: false, online: null, lastSeen: null, os: null, kind: "phone", queries: null, blocked: null, topBlocked: [] };
}

function page(devices: NetworkDevice[]): NetworkPage {
  return { kind: "network", guest: false, adguard: { state: "ok", why: null, queries: 0, blocked: 0, statsHours: 24, logCapped: false }, tailscale: { state: "ok", why: null }, devices };
}

const phonePage = page([device("Phone", ["192.168.1.57", "100.64.0.2"]), device("Laptop", ["192.168.1.64"])]);
const server: TailnetDevice = { name: "your-server", addresses: ["100.64.0.1"], connected: true, endpoints: ["203.0.113.9"] };

test("only private IPv4 addresses are the home network's, and only an endpoint's public IPv4 address can be shared with the server", () => {
  assert.deepEqual(["192.168.1.57", "10.1.2.3", "172.16.0.1", "172.32.0.1", "100.64.0.2", "203.0.113.9", "fd7a:115c:a1e0::2", "192.168.1"].map(lanAddress), [true, true, true, false, false, false, false, false]);
  assert.deepEqual(["203.0.113.9", "192.168.1.57", "100.100.100.100", "127.0.0.1", "169.254.1.1", "224.0.0.1", "0.1.2.3"].map(publicAddress), [true, false, false, false, false, false, false]);
  assert.deepEqual(["203.0.113.9:41641", "192.168.1.57:41641", "[2001:db8::1]:41641", "203.0.113.9", "999.0.113.9:1"].map(endpointAddress), ["203.0.113.9", null, null, null, null]);
});

test("Tailscale's full device list gives each device's public endpoint addresses, and nothing else of its connectivity", () => {
  const devices = readTailnet({ devices: [{ name: "Phone.example-tailnet.ts.net", hostname: "Phone", addresses: ["100.64.0.2"], connectedToControl: true, user: "hub@example.org", clientConnectivity: { endpoints: ["192.168.1.57:41641", "198.51.100.7:41641", "[2001:db8::1]:41641", 5], derp: "", mappingVariesByDestIP: false } }, { hostname: "your-server", addresses: [] }, "odd"] });
  assert.deepEqual(devices, [{ name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["198.51.100.7"] }, { name: "your-server", addresses: [], connected: null, endpoints: [] }]);
  assert.throws(() => readTailnet({ nodes: [] }), /Tailscale's device list wasn't what the hub expected/);
});

test("AdGuard's query log gives only queries from home network addresses, with the client's name and time", () => {
  const queries = readLanQueries({ data: [{ client: "192.168.1.57", time: "2026-11-28T17:59:00Z", client_info: { name: "Phone" }, question: { name: "example.org" } }, { client: "100.64.0.2", time: "2026-11-28T17:59:30Z" }, { client: "192.168.1.57", time: "not a time" }, "odd"], oldest: "" });
  assert.deepEqual(queries, [{ client: "192.168.1.57", name: "phone", at: Date.parse("2026-11-28T17:59:00Z") }]);
  assert.deepEqual(readLanQueries({ data: null }), []);
  assert.throws(() => readLanQueries({ data: "x" }), /AdGuard's query log/);
});

test("the phone is home when it shares the server's public address on Tailscale while connected, and only then", () => {
  const phone = (more: Partial<TailnetDevice>): TailnetDevice => ({ name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["203.0.113.9"], ...more });
  assert.equal(tailscaleHome([server, phone({})], ["phone"], []), true);
  assert.equal(tailscaleHome([server, phone({ name: "pixel" })], ["phone"], ["100.64.0.2"]), true, "found by the network page's address");
  assert.equal(tailscaleHome([server, phone({ endpoints: ["198.51.100.7"] })], ["phone"], []), false, "on another network");
  assert.equal(tailscaleHome([server, phone({ connected: false })], ["phone"], []), false, "a disconnected phone's endpoints are old");
  assert.equal(tailscaleHome([phone({})], ["phone"], []), null, "no server to compare with");
});

test("home is a recent query on the home network or Tailscale's yes, and unknown when a source that's on failed or none answered", () => {
  assert.equal(homeVerdict(at - 60_000, false, at), true);
  assert.equal(homeVerdict(at - homeWithinMs - 1, false, at), false);
  assert.equal(homeVerdict(at + 10 * 60_000, null, at), false, "a time from the future isn't believed");
  assert.equal(homeVerdict(null, true, at), true);
  assert.equal(homeVerdict("off", true, at), true);
  assert.equal(homeVerdict(null, null, at), false);
  assert.equal(homeVerdict("off", false, at), false);
  assert.equal(homeVerdict(null, "off", at), false);
  assert.equal(homeVerdict("off", null, at), null);
  assert.equal(homeVerdict("off", "off", at), null);
  assert.equal(homeVerdict("failed", true, at), true, "a positive home still counts");
  assert.equal(homeVerdict(at - 60_000, "failed", at), true, "a positive home still counts");
  assert.equal(homeVerdict("failed", false, at), null, "AdGuard failed: away isn't believed");
  assert.equal(homeVerdict(null, "failed", at), null, "Tailscale failed: away isn't believed");
  assert.equal(homeVerdict(null, false, at, true), null, "the network page failed: away isn't believed");
  assert.equal(homeVerdict(null, true, at, true), true);
});

function fakes(over: Partial<HomeSources> = {}) {
  const asked: string[] = [];
  const state = { queries: [] as LanQuery[], tailnet: [server] as TailnetDevice[], fail: false };
  const sources: HomeSources = {
    network: async () => phonePage,
    adguard: async (search) => {
      asked.push(search);
      if (state.fail) throw new Error("down");
      return state.queries;
    },
    tailscale: async () => state.tailnet,
    ...over,
  };
  return { asked, state, sources };
}

test("arriving counts once when the phone goes from away to home, never on the first look, and leaving does nothing", async () => {
  const clock = { at };
  const logs: HomeFacts[] = [];
  const { asked, state, sources } = fakes();
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at, log: (facts) => logs.push(facts) });
  const step = async (queries?: LanQuery[]) => {
    if (queries !== undefined) state.queries = queries;
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  state.queries = [{ client: "192.168.1.57", name: "phone", at: at - 1000 }];
  home.arrivals();
  await home.settled();
  assert.equal(home.arrivals(), 0, "already home when the hub started isn't an arrival");
  assert.deepEqual(asked, ["192.168.1.57", "phone"], "the phone's home address from the network page, and its name");
  assert.equal(await step(), 0, "gone quiet, within the quarter hour");
  clock.at += homeWithinMs;
  assert.equal(await step(), 0, "quiet for over a quarter hour: away, and nothing happens");
  assert.equal(await step([{ client: "192.168.1.64", name: "laptop", at: clock.at }]), 0, "another device isn't the phone");
  assert.equal(await step([{ client: "192.168.1.57", name: "", at: clock.at + checkMs - 5000 }]), 1, "back");
  assert.equal(await step([{ client: "192.168.1.57", name: "", at: clock.at + checkMs - 5000 }]), 1, "still home: once only");
  assert.deepEqual(logs, [{ home: true }, { home: false }, { home: true }], "logged as a yes or no, only on a change");
});

test("leaving counts once when the phone goes from home to away, never on the first look, for the leave-now nudge", async () => {
  const clock = { at };
  const { state, sources } = fakes();
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const step = async () => {
    clock.at += checkMs;
    home.departures?.();
    await home.settled();
    return home.departures?.();
  };
  state.queries = [];
  home.departures?.();
  await home.settled();
  assert.equal(home.departures?.(), 0, "away when the hub started isn't a leave");
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await step(), 0);
  assert.equal(home.arrivals(), 1, "home again");
  clock.at += homeWithinMs;
  assert.equal(await step(), 1, "quiet for over a quarter hour: gone");
  assert.equal(await step(), 1, "once only");
});

test("whether he's in is the last look's own answer: yes, no, or not known when that look failed", async () => {
  const clock = { at };
  const { state, sources } = fakes();
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const step = async () => {
    clock.at += checkMs;
    home.home?.();
    await home.settled();
    return home.home?.();
  };
  assert.equal(home.home?.(), null, "not looked yet");
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at }];
  assert.equal(await step(), true);
  const { adguard } = sources;
  sources.adguard = async () => { throw new Error("no"); };
  assert.equal(await step(), null);
  sources.adguard = adguard;
  state.queries = [];
  assert.equal(await step(), false);
});

test("a failed read changes nothing, and coming home during one still counts after", async () => {
  const clock = { at };
  const { state, sources } = fakes({ tailscale: null });
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const look = async () => {
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  assert.equal(await look(), 0);
  state.fail = true;
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0);
  state.fail = false;
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 1);
});

test("with both sources on, one failing changes nothing unless the other says home", async () => {
  const clock = { at };
  const tailFail = { on: false };
  const { state, sources } = fakes({ tailscale: async () => {
    if (tailFail.on) throw new Error("down");
    return state.tailnet;
  } });
  const phone: TailnetDevice = { name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["203.0.113.9"] };
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const look = async () => {
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  state.tailnet = [server, phone];
  assert.equal(await look(), 0, "home at the start");
  tailFail.on = true;
  assert.equal(await look(), 0, "Tailscale down and AdGuard quiet: still home, not away");
  tailFail.on = false;
  assert.equal(await look(), 0, "Tailscale back and saying home isn't an arrival");
  tailFail.on = true;
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0, "AdGuard says home while Tailscale is down: home, as before");
  state.tailnet = [server];
  state.queries = [];
  tailFail.on = false;
  assert.equal(await look(), 0, "both answer: away");
  state.fail = true;
  state.tailnet = [server, phone];
  assert.equal(await look(), 1, "AdGuard down, but Tailscale positively says home");
});

test("the network page failing changes nothing unless a source says home", async () => {
  const clock = { at };
  const net = { fail: false };
  const { state, sources } = fakes({ tailscale: null, network: async () => {
    if (net.fail) throw new Error("down");
    return phonePage;
  } });
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const look = async () => {
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0);
  net.fail = true;
  state.queries = [];
  assert.equal(await look(), 0);
  net.fail = false;
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0, "never seen away, so no arrival");
});

test("coming home in bedtime mode isn't an arrival, and isn't counted when bedtime ends either", async () => {
  const clock = { at };
  const mode = { now: "normal" as string | null };
  const { state, sources } = fakes({ tailscale: null });
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at, mode: () => mode.now });
  const look = async () => {
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  assert.equal(await look(), 0, "away");
  mode.now = "bedtime";
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0, "home at 2am: the wall stays asleep");
  mode.now = "normal";
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 0, "still home when bedtime ends: nothing");
  clock.at += homeWithinMs;
  state.queries = [];
  assert.equal(await look(), 0);
  state.queries = [{ client: "192.168.1.57", name: "phone", at: clock.at + checkMs }];
  assert.equal(await look(), 1, "a real arrival after bedtime counts");
});

test("it checks at most once a minute, and the picture never waits for a check", async () => {
  const clock = { at };
  let looks = 0;
  let release = () => {};
  const { sources } = fakes({ network: () => {
    looks++;
    return new Promise((resolve) => (release = () => resolve(phonePage)));
  } });
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  assert.equal(home.arrivals(), 0);
  assert.equal(home.arrivals(), 0);
  clock.at += checkMs - 1;
  home.arrivals();
  assert.equal(looks, 1);
  const picture = await withArrivals(Promise.resolve({ clock: "18:00" }), home);
  assert.deepEqual(picture, { clock: "18:00", arrived: 0 });
  release();
  await home.settled();
  clock.at += 1;
  home.arrivals();
  assert.equal(looks, 2);
  release();
  await home.settled();
  assert.deepEqual(await withArrivals(Promise.resolve({ clock: "18:00" }), undefined), { clock: "18:00" }, "with it off the picture is the very same");
});

test("Tailscale alone can see the phone come home, by the server's public address", async () => {
  const clock = { at };
  const { state, sources } = fakes({ adguard: null });
  const home = createWhoHome({ on: true, phones: ["phone"] }, sources, { now: () => clock.at });
  const look = async () => {
    clock.at += checkMs;
    home.arrivals();
    await home.settled();
    return home.arrivals();
  };
  state.tailnet = [server, { name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["198.51.100.7"] }];
  assert.equal(await look(), 0);
  state.tailnet = [server, { name: "phone", addresses: ["100.64.0.2"], connected: true, endpoints: ["203.0.113.9"] }];
  assert.equal(await look(), 1);
});

type Asked = { method: string; path: string; authorization: string | undefined };

async function standIn(t: TestContext, handler: (asked: Asked, response: ServerResponse) => void) {
  const asked: Asked[] = [];
  const server = createServer((request: IncomingMessage, response) => {
    request.resume();
    request.on("end", () => {
      const one = { method: request.method ?? "", path: request.url ?? "", authorization: request.headers.authorization };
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

test("against stand-in AdGuard and Tailscale servers: strict query log searches and Tailscale's full device list, GETs only", async (t) => {
  const adguard = await standIn(t, (asked, response) => {
    if (asked.path.startsWith("/control/querylog?")) return json(response, { data: [{ client: "192.168.1.57", time: new Date(at).toISOString(), client_info: { name: "Phone" } }], oldest: "" });
    json(response, {}, 404);
  });
  const tailnet = await standIn(t, (asked, response) => {
    if (asked.path === "/api/v2/oauth/token") return json(response, { access_token: "test-access-token", expires_in: 3600 });
    if (asked.path === fullDevicesPath) return json(response, { devices: [{ name: "your-server.example-tailnet.ts.net", addresses: ["100.64.0.1"], connectedToControl: true, clientConnectivity: { endpoints: ["203.0.113.9:41641"] } }] });
    json(response, {}, 404);
  });
  const settings: NetworkSettings = { adguard: true, adguardUrl: adguard.base, adguardUser: "hub-reader", adguardPassword: "test-password", tailscale: true, tailscaleClientId: "test-client-id", tailscaleClientSecret: "test-client-secret" };
  const sources = homeSources(async () => phonePage, settings, {}, tailnet.base);
  assert.deepEqual(await sources.adguard?.("192.168.1.57"), [{ client: "192.168.1.57", name: "phone", at }]);
  const url = new URL(adguard.asked[0].path, adguard.base);
  assert.deepEqual([adguard.asked[0].method, url.pathname, url.searchParams.get("search"), url.searchParams.get("limit")], ["GET", "/control/querylog", "\"192.168.1.57\"", "20"]);
  assert.equal(adguard.asked[0].authorization, `Basic ${Buffer.from("hub-reader:test-password").toString("base64")}`);
  assert.deepEqual(await sources.tailscale?.(), [{ name: "your-server", addresses: ["100.64.0.1"], connected: true, endpoints: ["203.0.113.9"] }]);
  assert.deepEqual(tailnet.asked.map((one) => [one.method, one.path]), [["POST", "/api/v2/oauth/token"], ["GET", "/api/v2/tailnet/-/devices?fields=all"]]);
  const off = homeSources(async () => phonePage, { ...settings, adguard: false, tailscale: false });
  assert.deepEqual([off.adguard, off.tailscale], [null, null]);
});
