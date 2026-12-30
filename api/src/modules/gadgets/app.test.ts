import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import { test } from "node:test";
import { buildApp } from "../../app.js";
import { readConfig } from "../../config.js";
import { quietLogger, type QuietLogger } from "../../request-logs.js";
import { tokenPattern } from "../sensors/boards.js";
import { driveModeKeys } from "../drive/who.js";
import { createGadgets, mostGadgets } from "./gadgets.js";
import { askLastsMs, createPairing, mostWrongSecrets } from "./pairing.js";
import { addressKind, doorElsewhere, doorRefused, doorShut, elsewhereShut, gadgetAt, gadgetRoutes, onOwnNet, serverOnlyKinds, throughDoor } from "./reach.js";
import { askChanged, askGone, askWaiting, askWrong, gadgetOnly, gadgetsFromPhone, gadgetsGuest, gadgetsHubOnly, gadgetsLocked, gadgetUnknown } from "./routes.js";
import { fewest, fromServer, gadgetsApp, hub, jarvis, nets, overHttps, page, phone, serverDoor, wall } from "./test-app.js";

const at = new Date("2026-12-24T10:00:00.000Z");

test("a gadget's token is kept as a fingerprint only, a new one stops the old one, removing stops both, and a damaged file takes no token and lets nothing join", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gadgets-"));
  const file = join(dir, "gadgets.json");
  const gadgets = createGadgets({ file });
  await gadgets.load();
  const added = await gadgets.add({ name: "Sofa pad", kind: "pad" }, at);
  assert.ok(typeof added === "object");
  assert.match(added.token, tokenPattern);
  assert.deepEqual(added.gadget, { id: "pad-1", name: "Sofa pad", kind: "pad", addedAt: at.toISOString(), tokenAt: at.toISOString() });
  assert.equal((await readFile(file, "utf8")).includes(added.token), false);
  assert.equal(gadgets.whose(added.token)?.id, "pad-1");
  assert.equal(gadgets.whose("x".repeat(43)), null);
  const again = await gadgets.reissue("pad-1", at);
  assert.equal(gadgets.whose(added.token), null);
  assert.equal(gadgets.whose(again)?.id, "pad-1");
  const second = await gadgets.add({ name: "Sofa pad", kind: "pad" }, at);
  assert.ok(typeof second === "object" && second.gadget.id === "pad-2");
  const reread = createGadgets({ file });
  await reread.load();
  assert.equal(reread.whose(again)?.id, "pad-1");
  const gone: string[] = [];
  gadgets.watch((id) => gone.push(id));
  assert.equal(await gadgets.remove("pad-1"), "removed");
  assert.deepEqual([gadgets.whose(again), gone, await gadgets.remove("pad-1")], [null, ["pad-1"], "unknown"]);
  for (let n = gadgets.list().length; n < mostGadgets; n++) await gadgets.add({ name: "More", kind: "pad" }, at);
  assert.equal(await gadgets.add({ name: "One too many", kind: "pad" }, at), "full");
  await writeFile(file, "{ not json");
  const notes: string[] = [];
  const damaged = createGadgets({ file, note: (facts) => notes.push(facts.event) });
  await damaged.load();
  assert.deepEqual([damaged.list(), damaged.whose(again), await damaged.add({ name: "New", kind: "pad" }, at), notes], [[], null, "not saved", ["bad store"]]);
});

test("an ask lasts two minutes, there's one at a time, the secret is needed, a few wrong ones end it, and nothing is claimed before the tap", () => {
  const pairing = createPairing();
  const first = pairing.ask({ kind: "pad", name: "A" }, 0);
  assert.match(first.code, /^\d{4}$/);
  assert.equal(pairing.claim(first.ask, first.secret, 1), "waiting");
  assert.equal(pairing.allow("x".repeat(22), 1), false);
  assert.equal(pairing.allow(first.ask, 1), true);
  assert.deepEqual(pairing.claim(first.ask, first.secret, 2), { kind: "pad", name: "A" });
  assert.equal(pairing.claim(first.ask, first.secret, 2), "unknown", "the claim that's given the gadget uses the ask up there and then");
  assert.equal(pairing.waiting(2), null);
  const second = pairing.ask({ kind: "pad", name: "B" }, 10);
  assert.equal(pairing.claim(first.ask, first.secret, 11), "unknown");
  assert.equal(pairing.waiting(11)?.name, "B");
  assert.equal(pairing.allow(second.ask, 10 + askLastsMs), false);
  assert.equal(pairing.waiting(10 + askLastsMs), null);
  const third = pairing.ask({ kind: "pad", name: "C" }, 0);
  pairing.allow(third.ask, 0);
  for (let n = 0; n < mostWrongSecrets; n++) assert.equal(pairing.claim(third.ask, "y".repeat(43), 1), "wrong");
  assert.equal(pairing.claim(third.ask, third.secret, 1), "unknown");
  pairing.done(third.ask);
});

test("the server's own door is an address on one of the API's own Docker networks, and never the loopback, the LAN, the tailnet or anything unreadable", () => {
  const nets = [{ address: "172.30.0.5", netmask: "255.255.0.0" }, { address: "10.9.8.7", netmask: "255.255.255.0" }];
  for (const address of ["172.30.0.1", "172.30.200.9", "::ffff:172.30.0.1", "10.9.8.1"]) assert.equal(onOwnNet(address, nets), true, address);
  for (const address of ["127.0.0.1", "::1", "192.168.0.50", "100.64.0.9", "172.31.0.1", "10.9.9.1", "fd7a:115c:a1e0::1", "", "nonsense", undefined]) assert.equal(onOwnNet(address, nets), false, String(address));
  assert.equal(onOwnNet("172.30.0.1", []), false);
  assert.equal(onOwnNet("172.30.0.1", [{ address: "172.30.0.5", netmask: "0.0.0.0" }]), false);
});

test("a gadget joins only with the hub's token asking, the phone's tap allowing and the hub's token claiming: no one of them can do it alone, and the token is given once", async () => {
  const { app, file } = await gadgetsApp();
  const ask = { method: "POST" as const, url: "/gadgets/pair/ask", payload: { kind: "pad", name: "Sofa pad" } };
  assert.deepEqual([(await app.inject({ ...ask, headers: jarvis })).statusCode, (await app.inject({ ...ask, headers: jarvis })).json()], [403, gadgetsHubOnly]);
  assert.equal((await app.inject({ ...ask, cookies: phone, headers: page })).statusCode, 403);
  assert.equal((await app.inject({ ...ask, headers: wall })).statusCode, 401);
  for (const payload of [{ kind: "pad" }, { kind: "kettle", name: "A" }, { kind: "pad", name: "" }, { kind: "pad", name: "A", extra: 1 }]) assert.equal((await app.inject({ ...ask, headers: hub, payload })).statusCode, 400, JSON.stringify(payload));
  const asked = (await app.inject({ ...ask, headers: hub, payload: { kind: "pad", name: "Sofa\u200b pad" } })).json();
  assert.match(asked.code, /^\d{4}$/);
  const shown = (await app.inject({ url: "/gadgets", cookies: phone })).json().asking;
  assert.deepEqual([shown.ask, shown.code, shown.kind, shown.name, shown.allowed], [asked.ask, asked.code, "pad", "Sofa pad", false]);
  for (const headers of [hub, jarvis]) assert.equal((await app.inject({ url: "/gadgets", headers })).json().asking, null, "the code is only shown to the phone");
  const claim = { method: "POST" as const, url: "/gadgets/pair/claim", payload: { ask: asked.ask, secret: asked.secret } };
  assert.deepEqual([(await app.inject({ ...claim, headers: hub })).statusCode, (await app.inject({ ...claim, headers: hub })).json()], [409, askWaiting]);
  const allow = { method: "POST" as const, url: "/gadgets/pair/allow", payload: { ask: asked.ask } };
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }, { cookies: phone, headers: { origin: "https://elsewhere.example", "sec-fetch-site": "cross-site" } }]) {
    const reply = await app.inject({ ...allow, ...who });
    assert.deepEqual([reply.statusCode, reply.json()], [403, gadgetsFromPhone], JSON.stringify(Object.keys(who)));
  }
  assert.equal((await app.inject({ ...claim, headers: hub })).statusCode, 409, "nothing but the phone's tap moved it on");
  assert.deepEqual((await app.inject({ ...allow, cookies: phone, headers: page, payload: { ask: "x".repeat(22) } })).json(), askGone);
  assert.equal((await app.inject({ ...allow, cookies: phone, headers: page })).statusCode, 200);
  assert.equal((await app.inject({ ...claim, headers: jarvis })).statusCode, 403);
  assert.equal((await app.inject({ ...claim, cookies: phone, headers: page })).statusCode, 403);
  assert.deepEqual((await app.inject({ ...claim, headers: hub, payload: { ask: asked.ask, secret: "z".repeat(43) } })).json(), askWrong);
  const claimed = await app.inject({ ...claim, headers: hub });
  assert.equal(claimed.statusCode, 201);
  assert.match(claimed.json().token, tokenPattern);
  assert.equal(claimed.json().id, "pad-1");
  assert.deepEqual((await app.inject({ ...claim, headers: hub })).json(), askGone, "the token is given once");
  assert.equal((await readFile(file, "utf8")).includes(claimed.json().token), false);
  const listed = await app.inject({ url: "/gadgets", headers: hub });
  assert.equal(listed.body.includes(claimed.json().token), false);
  assert.deepEqual(listed.json().gadgets.map((one: { id: string; name: string }) => [one.id, one.name]), [["pad-1", "Sofa pad"]]);
  await app.close();
});

test("one tap on the phone makes exactly one gadget, however many claims arrive together", async () => {
  const { app } = await gadgetsApp();
  const asked = (await app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name: "Sofa pad" } })).json();
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pair/allow", cookies: phone, headers: page, payload: { ask: asked.ask } })).statusCode, 200);
  const claims = await Promise.all([1, 2, 3].map(() => app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: asked.ask, secret: asked.secret } })));
  assert.deepEqual(claims.map((reply) => reply.statusCode).sort(), [201, 404, 404]);
  assert.deepEqual((await app.inject({ url: "/gadgets", headers: hub })).json().gadgets.map((one: { id: string }) => one.id), ["pad-1"]);
  assert.equal(claims.filter((reply) => typeof reply.json().token === "string").length, 1);
  await app.close();
});

test("a tap allows only the ask it was drawn for: one put in its place isn't allowed by it, and a tap that names a code, kind or name that isn't the ask's allows nothing", async () => {
  const { app } = await gadgetsApp();
  const ask = (name: string) => app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name } });
  const allow = (payload: object) => app.inject({ method: "POST", url: "/gadgets/pair/allow", cookies: phone, headers: page, payload });
  const first = (await ask("Sofa pad")).json();
  const swapped = (await ask("Sofa pad")).json();
  assert.deepEqual([(await allow({ ask: first.ask })).statusCode, (await allow({ ask: first.ask, code: first.code, kind: "pad", name: "Sofa pad" })).statusCode], [404, 404]);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: swapped.ask, secret: swapped.secret } })).statusCode, 409, "the one put in its place is still waiting for a tap of its own");
  const wrongCode = swapped.code === "0000" ? "0001" : "0000";
  for (const saw of [{ code: wrongCode, kind: "pad", name: "Sofa pad" }, { code: swapped.code, kind: "pad", name: "Another" }, { code: swapped.code, kind: "kettle", name: "Sofa pad" }]) {
    const reply = await allow({ ask: swapped.ask, ...saw });
    assert.deepEqual([reply.statusCode, reply.json()], [409, askChanged], JSON.stringify(saw));
  }
  for (const bad of [{ ask: swapped.ask, code: swapped.code }, { ask: swapped.ask, code: 1, kind: "pad", name: "Sofa pad" }, { ask: swapped.ask, code: swapped.code, kind: "pad", name: "Sofa pad", more: 1 }]) assert.equal((await allow(bad)).statusCode, 400, JSON.stringify(Object.keys(bad)));
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: swapped.ask, secret: swapped.secret } })).statusCode, 409);
  assert.equal((await allow({ ask: swapped.ask, code: swapped.code, kind: "pad", name: "Sofa pad" })).statusCode, 200);
  assert.equal((await app.inject({ method: "POST", url: "/gadgets/pair/claim", headers: hub, payload: { ask: swapped.ask, secret: swapped.secret } })).statusCode, 201);
  await app.close();
});

test("a game pad's token is taken from the server's own door only: over https from anywhere else it is refused and says so, while a kind that isn't server-only still comes over https", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token, id } = await joined();
  const mine = await app.inject({ url: "/gadgets/mine", headers: fromServer(token) });
  assert.deepEqual([mine.statusCode, mine.json()], [200, { id, name: "Sofa pad", kind: "pad" }]);
  for (const from of ["192.168.50.7", "100.64.0.9", "8.8.8.8"]) {
    const away = await app.inject({ url: "/gadgets/mine", headers: { ...overHttps(token), "x-forwarded-for": from } });
    assert.deepEqual([away.statusCode, away.json()], [401, doorElsewhere], from);
  }
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: { ...overHttps(token), "x-forwarded-for": serverDoor } })).statusCode, 200, "https from the server itself is still the server");
  assert.deepEqual(serverOnlyKinds, ["pad"]);
  const store = { whose: (bearer: string) => (bearer === "t" ? { id: "controller-1", name: "Controller", kind: "controller" as never, addedAt: "", tokenAt: "" } : null) };
  const lan = { protocol: "https", ip: "192.168.50.7" };
  const pico = gadgetAt(store, "GET /gadgets/mine", "t", lan, nets());
  assert.equal(typeof pico === "object" && pico !== null && pico.id, "controller-1");
  assert.equal(gadgetAt(store, "GET /gadgets/mine", "t", { protocol: "http", ip: "192.168.50.7" }, nets()), "refused");
  const away = gadgetAt(store, "GET /gadgets/mine", "t", lan, nets(), ["controller"]);
  assert.equal(typeof away === "object" && away !== null && "away" in away, true);
  const logged: string[] = [];
  const request = { ...lan, headers: {}, log: { warn: (_facts: object, line: string) => void logged.push(line) } };
  assert.equal(throughDoor(pico, request), pico, "a kind that isn't server-only needs no forwarded address over https");
  assert.equal(throughDoor(pico, request, ["controller"]), "refused", "a server-only kind always needs the proxy's word for where it came from");
  assert.deepEqual([throughDoor(away, request), logged], [doorElsewhere, [doorShut, elsewhereShut]]);
  await app.close();
});

test("a gadget's token reads its own route from the server's own door, and is refused over plain http from anywhere else", async () => {
  const { app, join: joined } = await gadgetsApp();
  const { token, id } = await joined();
  for (const headers of [fromServer(token)]) {
    const mine = await app.inject({ url: "/gadgets/mine", headers });
    assert.deepEqual([mine.statusCode, mine.json()], [200, { id, name: "Sofa pad", kind: "pad" }]);
  }
  const plain = await app.inject({ url: "/gadgets/mine", headers: { authorization: `Bearer ${token}`, "x-forwarded-proto": "http", "x-forwarded-for": "192.168.50.7" } });
  assert.deepEqual([plain.statusCode, plain.json()], [401, doorRefused]);
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: { authorization: `Bearer ${token}` } })).statusCode, 401, "the loopback isn't the server's door");
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: overHttps("x".repeat(43)) })).statusCode, 401);
  assert.equal((await app.inject({ url: "/gadgets/mine", cookies: { wall_token: token } })).statusCode, 401, "never as a cookie");
  for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await app.inject({ url: "/gadgets/mine", ...who })).json(), gadgetOnly);
  await app.close();
});

function routesOf(printed: string): [string, string][] {
  const found: [string, string][] = [];
  const above: string[] = [];
  for (const line of printed.split("\n")) {
    const parts = /^((?:[│ ] {3})*)[├└]── (.*?)(?: \(([A-Z, ]+)\))?$/.exec(line);
    if (parts === null) continue;
    above.length = parts[1].length / 4;
    above.push(parts[2]);
    for (const method of (parts[3] ?? "").split(", ")) if (method !== "" && method !== "HEAD") found.push([method, above.join("")]);
  }
  return found;
}

test("the server's own door needs the proxy's own word: an address nobody forwarded, or one from something that isn't the trusted proxy, is refused, and the log says which without the address", async () => {
  const dir = await mkdtemp(join(tmpdir(), "gadgets-door-"));
  const gadgets = createGadgets({ file: join(dir, "gadgets.json") });
  await gadgets.load();
  const added = await gadgets.add({ name: "Pad", kind: "pad" }, at);
  assert.ok(typeof added === "object");
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      for (const line of String(chunk).split("\n")) if (line.trim() !== "") lines.push(JSON.parse(line) as Record<string, unknown>);
      done();
    },
  });
  const caddy = "172.30.0.2";
  const logger: QuietLogger & { stream: Writable } = { ...quietLogger, stream };
  const app = await buildApp({ logger, config: readConfig({ ...fewest, TRUSTED_PROXY: "caddy" }), gadgets: { gadgets, nets }, proxyLookup: async () => [caddy], pcFile: join(dir, "pc.json"), circuitsFile: join(dir, "circuits.json"), opensFile: join(dir, "opens.json") });
  const mine = (headers: Record<string, string>, remoteAddress: string) => app.inject({ url: "/gadgets/mine", headers: { authorization: `Bearer ${added.token}`, ...headers }, remoteAddress });
  const plain = { "x-forwarded-proto": "http", "x-forwarded-for": serverDoor };
  assert.equal((await mine(plain, caddy)).statusCode, 200, "the proxy says it came from the bridge's own address");
  const away = await mine({ "x-forwarded-proto": "https", "x-forwarded-for": "192.168.50.7" }, caddy);
  assert.deepEqual([away.statusCode, away.json()], [401, doorElsewhere]);
  assert.equal((await mine({ "x-forwarded-proto": "https" }, caddy)).statusCode, 401, "https with no address from the proxy isn't the server's door either");
  const shut = [await mine({ "x-forwarded-proto": "http", "x-forwarded-for": "192.168.50.7" }, caddy), await mine({}, caddy), await mine(plain, "172.30.0.9"), await mine({}, "172.30.0.9"), await mine({ "x-forwarded-proto": "http", "x-forwarded-for": "100.64.0.9" }, caddy)];
  for (const reply of shut) assert.deepEqual([reply.statusCode, reply.json()], [401, doorRefused]);
  assert.equal(doorRefused.door, "plain");
  assert.match(doorRefused.error, /bash host\/pad\.sh status/);
  assert.deepEqual(lines.filter((line) => line.msg === elsewhereShut).map((line) => line.gadgets), [{ event: "elsewhere", forwarded: true, from: "private" }]);
  const said = lines.filter((line) => line.msg === doorShut);
  assert.deepEqual(said.map((line) => line.gadgets), [{ event: "door", forwarded: false, from: "private" }, { event: "door", forwarded: true, from: "private" }, { event: "door", forwarded: false, from: "private" }, { event: "door", forwarded: false, from: "private" }, { event: "door", forwarded: false, from: "private" }, { event: "door", forwarded: true, from: "tailnet" }]);
  assert.match(doorShut, /plain http/);
  assert.equal(lines.some((line) => JSON.stringify(line.gadgets ?? "").includes("192.168.50.7")), false);
  assert.deepEqual(["", undefined, "127.0.0.1", "::1", "::ffff:127.0.0.1", "172.30.0.1", "192.168.0.9", "10.1.2.3", "fe80::1", "fd00::5", "100.64.0.9", "fd7a:115c:a1e0::1", "8.8.8.8", "2001:db8::1", "nonsense"].map(addressKind), ["none", "none", "loopback", "loopback", "loopback", "private", "private", "private", "private", "private", "tailnet", "tailnet", "other", "other", "other"]);
  await app.close();
});

test("a gadget's token reaches the routes in the one list and no other, found by sending it to every route the API has: a pad's through the server's own door only, a Pico gadget's over https with Pico gadgets on, and with them off a pad's alone", async () => {
  for (const pico of ["on", "off"]) {
    const { app, gadgets, join: joined } = await gadgetsApp({ SENSORS: "on", LIGHTS: "on", PICO_GADGETS: pico });
    const { token } = await joined();
    const built = await gadgets.add({ name: "Room box", kind: "roombox" }, new Date());
    const builtToken = typeof built === "object" ? built.token : "";
    assert.notEqual(builtToken, "");
    await app.ready();
    const routes = routesOf(app.printRoutes({ commonPrefix: false }));
    assert.ok(routes.length > 300, `only ${routes.length} routes were read from printRoutes`);
    const urlOf = (path: string) => path.replace(/:[A-Za-z]+/g, "0").replace(/\*/g, "x");
    const reached = { "a pad through the server's own door": [] as string[], "a Pico gadget over https": [] as string[], "a Pico gadget through the server's own door": [] as string[] };
    const doors = { "a pad through the server's own door": fromServer(token), "a Pico gadget over https": overHttps(builtToken), "a Pico gadget through the server's own door": fromServer(builtToken) };
    for (const [method, path] of routes) {
      const url = urlOf(path);
      const bare = await app.inject({ method: method as never, url });
      if (bare.statusCode !== 401 || bare.body !== JSON.stringify({ error: "Unauthorized" })) continue;
      const key = `${method} ${path.replace(/(.)\/$/, "$1")}`;
      const send = (headers: Record<string, string>) => app.inject({ method: method as never, url, headers, ...(method === "GET" || method === "DELETE" ? {} : { payload: {} }) });
      for (const who of Object.keys(doors) as (keyof typeof doors)[]) {
        const reply = await send(doors[who]);
        if (reply.statusCode !== 401) reached[who].push(key);
        else assert.equal(reply.body, JSON.stringify({ error: "Unauthorized" }), `${key}: ${who}, PICO_GADGETS ${pico}`);
      }
      const away = await send(overHttps(token));
      assert.deepEqual([away.statusCode, away.body], [401, JSON.stringify(gadgetRoutes.includes(key) ? doorElsewhere : { error: "Unauthorized" })], `${key} over https from the Wi-Fi`);
      const plain = await send({ ...overHttps(builtToken), "x-forwarded-proto": "http" });
      assert.deepEqual([plain.statusCode, plain.body], [401, JSON.stringify(gadgetRoutes.includes(key) ? doorRefused : { error: "Unauthorized" })], `${key} with a Pico gadget's token over plain http from the Wi-Fi`);
    }
    const all = [...gadgetRoutes].sort();
    assert.deepEqual([...new Set(reached["a pad through the server's own door"])].sort(), all, "a route a gadget's token can reach must be in gadgetRoutes, with a decision record saying why");
    for (const who of ["a Pico gadget over https", "a Pico gadget through the server's own door"] as const) assert.deepEqual([...new Set(reached[who])].sort(), pico === "on" ? all : [], `${who}, PICO_GADGETS ${pico}`);
    await app.close();
  }
  for (const route of gadgetRoutes) assert.ok(/^(GET|POST) \/gadgets\//.test(route) || driveModeKeys.includes(route) || route === "POST /air-moves/drawn", "a gadget's routes are its own module's, the one a Nunchuk sends what it drew to, and drive mode's, which has its own table of which kind may use which");
});

test("in guest mode the list is blanked and nothing joins; locked down every gadget route but a gadget's own read says so", async () => {
  const guest = await gadgetsApp();
  const { token } = await guest.join();
  const waiting = (await guest.app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name: "Second" } })).json();
  await guest.modes.set({ mode: "guest", by: "phone", until: null }, new Date());
  assert.deepEqual((await guest.app.inject({ url: "/gadgets", cookies: phone })).json(), { guest: true, gadgets: [], kinds: ["pad", "controller", "shortcuts", "roombox", "filamentbox", "doorboard", "windowboard", "test", "robot", "nunchuk", "camera", "handheld", "face", "littlescreen", "clipon", "oldphone"], most: mostGadgets, asking: null });
  assert.deepEqual((await guest.app.inject({ method: "POST", url: "/gadgets/pair/ask", headers: hub, payload: { kind: "pad", name: "Third" } })).json(), gadgetsGuest);
  for (const [method, url, payload] of [["POST", "/gadgets/pair/allow", { ask: waiting.ask }], ["POST", "/gadgets/pad-1/token", undefined], ["DELETE", "/gadgets/pad-1", undefined]] as const) {
    const reply = await guest.app.inject({ method, url, cookies: phone, headers: page, ...(payload === undefined ? {} : { payload }) });
    assert.deepEqual([reply.statusCode, reply.json()], [409, gadgetsGuest], url);
  }
  assert.equal((await guest.app.inject({ url: "/gadgets/mine", headers: fromServer(token) })).statusCode, 200);
  await guest.app.close();
  const locked = await gadgetsApp({}, { locked: true });
  for (const [method, url, who] of [["GET", "/gadgets", { cookies: phone }], ["POST", "/gadgets/pair/ask", { headers: hub }], ["POST", "/gadgets/pair/claim", { headers: hub }], ["POST", "/gadgets/pair/allow", { cookies: phone, headers: page }], ["POST", "/gadgets/pad-1/token", { cookies: phone, headers: page }], ["DELETE", "/gadgets/pad-1", { cookies: phone, headers: page }]] as const) {
    const reply = await locked.app.inject({ method, url, ...who, ...(method === "POST" ? { payload: {} } : {}) });
    assert.deepEqual([reply.statusCode, reply.json()], [423, gadgetsLocked], url);
  }
  await locked.app.close();
});

test("only the phone's tap removes a gadget or gives it a new token, and either stops the old token at once; the privacy list names the store once there's a gadget and never the token", async () => {
  const { app, join: joined } = await gadgetsApp({ PRIVACY: "on" });
  assert.equal((await app.inject({ url: "/privacy", headers: hub })).json().stores.some((row: { id: string }) => row.id === "gadgets"), false);
  const { token, id } = await joined();
  const row = (await app.inject({ url: "/privacy", headers: hub })).json().stores.find((one: { id: string }) => one.id === "gadgets");
  assert.deepEqual([row.items, row.unit, row.forget], [1, "gadgets", "no"]);
  for (const [method, url] of [["POST", `/gadgets/${id}/token`], ["DELETE", `/gadgets/${id}`]] as const) {
    for (const who of [{ headers: hub }, { headers: jarvis }, { cookies: phone }]) assert.deepEqual((await app.inject({ method, url, ...who })).json(), gadgetsFromPhone, url);
    assert.equal((await app.inject({ method, url, headers: fromServer(token) })).statusCode, 401, url);
  }
  assert.deepEqual((await app.inject({ method: "POST", url: "/gadgets/pad-9/token", cookies: phone, headers: page })).json(), gadgetUnknown);
  const fresh = await app.inject({ method: "POST", url: `/gadgets/${id}/token`, cookies: phone, headers: page });
  assert.equal(fresh.statusCode, 200);
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: fromServer(token) })).statusCode, 401);
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: fromServer(fresh.json().token) })).statusCode, 200);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/${id}`, cookies: phone, headers: page })).json(), { removed: id });
  assert.equal((await app.inject({ url: "/gadgets/mine", headers: fromServer(fresh.json().token) })).statusCode, 401);
  assert.deepEqual((await app.inject({ method: "DELETE", url: `/gadgets/${id}`, cookies: phone, headers: page })).json(), gadgetUnknown);
  await app.close();
});

test("a damaged gadgets file is said to be damaged, never that there are no gadgets", async () => {
  const { app, gadgets, file } = await gadgetsApp();
  const list = async () => (await app.inject({ url: "/gadgets", cookies: phone })).json();
  assert.equal("damaged" in (await list()), false);
  await writeFile(file, "{ not json");
  await gadgets.load();
  assert.deepEqual([(await list()).gadgets, (await list()).damaged], [[], true]);
});
