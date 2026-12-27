import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { askHello, askHub, askPort, checkTv, mostPairPolls, type CheckParts, type HubSays } from "./lg-check.js";
import { createLgStandIn } from "./lg-stand-in.js";
import type { Tv } from "./tvs.js";

const bedroom: Tv = { id: "bedroom", name: "bedroom", host: "192.168.1.31", kind: "lg" };
const frontRoom: Tv = { id: "front-room", name: "front room", host: "192.168.1.32", kind: "lg" };
const den: Tv = { id: "den", name: "den", host: "192.168.1.33" };
const well = { id: "bedroom", name: "bedroom", kind: "lg", paired: true, busy: null, problem: null, wakes: true };

function trial(set: Partial<CheckParts> & { lists?: Array<Record<string, unknown> | HubSays>; pair?: HubSays; open?: HubSays } = {}) {
  const lines: string[] = [];
  const asked: string[] = [];
  const lists = [...(set.lists ?? [well])];
  const parts: CheckParts = {
    tvs: [bedroom, den],
    asked: "",
    say: (line) => void lines.push(line),
    port: async (_host, port) => (port === 3001 ? "open" : "shut"),
    hello: async () => ({ ok: true, version: "10.2.0" }),
    hub: async (method, path) => {
      asked.push(`${method} ${path}`);
      if (method === "GET") {
        const next = lists.length > 1 ? lists.shift() : lists[0];
        return next === null || next === undefined ? null : "status" in next ? (next as HubSays) : { status: 200, body: { tvs: [{ id: "den", paired: true }, next], openHub: true } };
      }
      return path.endsWith("/pair") ? (set.pair === undefined ? { status: 202, body: { pairing: true } } : set.pair) : set.open === undefined ? { status: 200, body: { opened: true, told: true } } : set.open;
    },
    pause: async () => undefined,
    ...set,
  };
  return { run: () => checkTv(parts), lines, asked };
}

test("a TV that's well gets six short answers, and the whole check only reads the list and opens the wall", async () => {
  const { run, lines, asked } = trial();
  assert.equal(await run(), true);
  assert.deepEqual(lines, [
    "Checking the bedroom TV. Nothing here shows its address or its key, so all of it can be pasted into a chat.",
    "1. Can the hub reach it? Yes, on port 3001. Port 3000, the older one, isn't, and the hub doesn't need it.",
    "2. Does it talk like an LG TV? Yes. It says its software is webOS 10.2.0.",
    "3. Will it let the hub in? It already has.",
    "4. Is the key kept? Yes, in projector/ on the server, where only the hub reads it.",
    "5. Does it open the wall? It says yes. Look at the TV: if it shows a certificate warning or a pairing code instead, that's once for this address.",
    "6. Can the hub switch it on? It knows how to try, and only trying shows if it works: press Off on the phone's TVs card, wait a minute, then On.",
  ]);
  assert.deepEqual(asked, ["GET /projector/tvs", "POST /projector/tvs/bedroom/open", "GET /projector/tvs"]);
});

test("a TV that isn't paired is asked, he's told to press OK while it's on the screen, and told once", async () => {
  const asking = { ...well, paired: false, busy: "asking" };
  const ok = { ...asking, busy: "ok" };
  const { run, lines, asked } = trial({ lists: [{ ...well, paired: false }, asking, ok, ok, ok, { ...well, wakes: false }] });
  assert.equal(await run(), true);
  assert.deepEqual(lines.slice(3, 5), ["3. Will it let the hub in? It's asking you now. Look at the TV and press OK with its remote (you have about two minutes)...", "   Yes."]);
  assert.match(lines.at(-1) ?? "", /^6\. Can the hub switch it on\? Not when it's off/);
  assert.equal(asked[1], "POST /projector/tvs/bedroom/pair");
});

test("each thing that can go wrong stops the check there, with what to do about it", async () => {
  const no = { ...well, paired: false };
  const cases: Array<[Parameters<typeof trial>[0], RegExp]> = [
    [{ tvs: null }, /^PROJECTOR_TVS in api\/\.env can't be read/],
    [{ tvs: [den] }, /^No LG TV is set up\. Add lg:/],
    [{ tvs: [bedroom, frontRoom] }, /^There's more than one LG TV\. Say which: bash host\/tv-check\.sh bedroom, or bash host\/tv-check\.sh front room$/],
    [{ asked: "kitchen" }, /^There's no LG TV with that name/],
    [{ asked: "den" }, /^There's no LG TV with that name/],
    [{ port: async () => "silent" }, /^1\. .* No\. Nothing answered\. Switch the TV on/],
    [{ port: async (_host, port) => (port === 3000 ? "open" : "shut") }, /^1\. .* No\. Something's at its address, but port 3001 is shut\..* the hub won't use it, because it isn't encrypted\.$/],
    [{ hello: async () => ({ ok: false, why: "odd" }) }, /^2\. .* No: it took the call/],
    [{ lists: [null] }, /^3\. .* Couldn't ask\. The hub's API didn't answer\.$/],
    [{ lists: [{ ...well, id: "other" }] }, /^3\. .* The hub was started before this TV was in its settings/],
    [{ lists: [{ status: 404, body: { error: "The projector is switched off" } }] }, /^3\. .* The projector is switched off\.$/],
    [{ lists: [no], pair: { status: 409, body: { error: "The hub's in guest mode, so it leaves this TV alone until that's off" } } }, /^3\. .* Couldn't ask\. The hub's in guest mode/],
    [{ lists: [no, { ...no, busy: "asking" }, { ...no, problem: "The bedroom TV answered, but never said it was asking you" }] }, /^3\. Will it let the hub in\? No\. The bedroom TV answered, but never said it was asking you\.$/],
    [{ lists: [no, { ...no, busy: "ok" }, { ...no, problem: "Nobody pressed OK" }] }, /^ {3}No\. Nobody pressed OK\.$/],
    [{ lists: [no, { ...no, busy: "ok" }, null] }, /^ {3}The hub's API didn't answer\.$/],
    [{ lists: [{ ...well, problem: "Paired, but the pairing couldn't be saved, so it's lost when the API restarts" }] }, /^4\. Is the key kept\? No\./],
    [{ open: { status: 404, body: { error: "Opening the hub on a TV is switched off (PROJECTOR_OPEN_HUB)" } } }, /^5\. .* No\. Opening the hub on a TV is switched off \(PROJECTOR_OPEN_HUB\)\.$/],
    [{ open: null }, /^5\. .* No\. The hub's API didn't answer\.$/],
  ];
  for (const [set, last] of cases) {
    const { run, lines } = trial(set);
    assert.equal(await run(), false, String(last));
    assert.match(lines.at(-1) ?? "", last);
  }
});

test("a TV is found by its name, however it's typed, and one that never settles doesn't hold the check for ever", async () => {
  for (const asked of ["Front Room", "front-room", "front room tv"]) {
    const { run, lines } = trial({ tvs: [bedroom, frontRoom], asked, lists: [{ ...well, id: "front-room" }] });
    assert.equal(await run(), true);
    assert.match(lines[0], /^Checking the front room TV/);
  }
  const stuck = trial({ lists: [{ ...well, paired: false }, { ...well, paired: false, busy: "ok" }] });
  assert.equal(await stuck.run(), false);
  assert.equal(stuck.asked.length, mostPairPolls + 2);
});

test("nothing the check prints has an address, a key or the TV's own words in it", async () => {
  const tv = await createLgStandIn();
  const { run, lines } = trial({ hello: () => askHello(bedroom.host, tv.connect), open: { status: 200, body: { opened: true, told: false } } });
  assert.equal(await run(), true);
  assert.equal(lines[2], "2. Does it talk like an LG TV? Yes. It says its software is webOS 10.2.0.");
  assert.match(lines[5], /^5\. .* It didn't say\./);
  assert.doesNotMatch(lines.join("\n"), /192\.168|made-up|MADE-UP|02:00|https?:/);
  assert.ok(tv.heard.every((one) => one.type !== "register"), "the check's own look never asks to be let in");
  tv.manner.hello = false;
  assert.deepEqual(await askHello(bedroom.host, tv.connect), { ok: false, why: "odd" });
  tv.manner.upgrade = "not a websocket";
  assert.deepEqual(await askHello(bedroom.host, tv.connect), { ok: false, why: "odd" });
  await tv.close();
});

test("a port says whether it's open, shut or silent, and the hub is asked with its own token", async () => {
  const seen: string[] = [];
  const server = net.createServer((socket) => {
    socket.on("error", () => undefined);
    socket.once("data", (chunk) => {
      seen.push(chunk.toString());
      socket.end("HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: 8\r\nconnection: close\r\n\r\n{\"a\": 1}");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  assert.equal(await askPort("127.0.0.1", port), "open");
  assert.deepEqual(await askHub("made-up-token", `http://127.0.0.1:${port}`)("POST", "/x"), { status: 200, body: { a: 1 } });
  assert.match(seen[0], /^POST \/x HTTP[^]*authorization: Bearer made-up-token/i);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  assert.equal(await askPort("127.0.0.1", port), "shut");
  assert.equal(await askHub("made-up-token", `http://127.0.0.1:${port}`)("GET", "/x"), null);
});
