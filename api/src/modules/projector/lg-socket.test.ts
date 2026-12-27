import assert from "node:assert/strict";
import net from "node:net";
import { after, test } from "node:test";
import tls from "node:tls";
import { acceptFor, clientFrame, createFrames, openLgSocket, type LgSecure, type SocketOpened } from "./lg-socket.js";
import { createLgStandIn, type LgManner, type LgStandIn } from "./lg-stand-in.js";

const host = "192.168.1.31";
const stands: LgStandIn[] = [];
after(async () => {
  for (const one of stands) await one.close();
});

async function stand(set: Partial<LgManner> = {}): Promise<LgStandIn> {
  const tv = await createLgStandIn(set);
  stands.push(tv);
  return tv;
}

function heardBy() {
  const texts: string[] = [];
  const heard = { texts, closed: 0, events: { text: (message: string) => void texts.push(message), closed: () => void (heard.closed += 1) } };
  return heard;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 2_000 && !check(); tries++) await wait(5);
  assert.equal(check(), true);
}

function opened(result: SocketOpened) {
  assert.ok(result.ok);
  return result.socket;
}

test("the hub's answer to the TV's handshake is the one the WebSocket standard gives as its example", () => {
  assert.equal(acceptFor("dGhlIHNhbXBsZSBub25jZQ=="), "s3pPLMBiTxaQ9kYGzzhZRbK+xOo=");
});

test("what the hub sends is masked, as a client's must be, in the two sizes it ever needs", () => {
  const mask = Buffer.from([1, 2, 3, 4]);
  assert.deepEqual([...clientFrame(1, Buffer.from("hey"), mask)], [0x81, 0x83, 1, 2, 3, 4, "h".charCodeAt(0) ^ 1, "e".charCodeAt(0) ^ 2, "y".charCodeAt(0) ^ 3]);
  assert.deepEqual([...clientFrame(1, Buffer.alloc(300), mask).subarray(0, 4)], [0x81, 0xfe, 1, 44]);
  assert.notDeepEqual(clientFrame(1, Buffer.from("hey")).subarray(2, 6), clientFrame(1, Buffer.from("hey")).subarray(2, 6));
  assert.throws(() => clientFrame(1, Buffer.alloc(65_536)), RangeError);
});

test("frames are read whole however they're cut up, pieces are joined, a ping is answered and a goodbye ends it", () => {
  const seen: unknown[] = [];
  const events = { text: (message: string) => void seen.push(message), ping: (body: Buffer) => void seen.push(["ping", body.toString()]), closed: () => void seen.push("closed"), odd: () => void seen.push("odd") };
  const bytes = Buffer.concat([Buffer.from([0x81, 2]), Buffer.from("ab"), Buffer.from([0x01, 1]), Buffer.from("c"), Buffer.from([0x89, 1]), Buffer.from("!"), Buffer.from([0x80, 1]), Buffer.from("d"), Buffer.from([0x81, 126, 0, 200]), Buffer.alloc(200, 0x65), Buffer.from([0x88, 0]), Buffer.from([0x81, 1]), Buffer.from("z")]);
  const frames = createFrames(events);
  for (const byte of bytes) frames.push(Buffer.from([byte]));
  assert.deepEqual(seen, ["ab", ["ping", "!"], "cd", "e".repeat(200), "closed"]);
  seen.length = 0;
  createFrames(events).push(bytes);
  assert.equal(seen.length, 5);
});

test("a frame that breaks the rules, or is longer than a talk ever needs, stops the reading there and then", () => {
  const bad: Array<[string, number[]]> = [
    ["masked by the TV", [0x81, 0x80]],
    ["a reserved bit", [0xc1, 0]],
    ["binary", [0x82, 0]],
    ["an unknown kind", [0x83, 0]],
    ["a long ping", [0x89, 126, 0, 126, ...Array<number>(126).fill(65)]],
    ["an unknown kind of note", [0x8b, 0]],
    ["binary in the middle of a message", [0x01, 1, 65, 0x82, 1, 65]],
    ["a ping in pieces", [0x09, 0]],
    ["a second piece with no first", [0x80, 1, 65]],
    ["two firsts", [0x01, 1, 65, 0x81, 1, 65]],
    ["too long by a little", [0x81, 126, 0, 129]],
    ["longer than a number can hold", [0x81, 127, 0, 0, 1, 0, 0, 0, 0, 0]],
    ["too long by a lot", [0x81, 127, 0, 0, 0, 0, 0x7f, 0, 0, 0]],
    ["not text", [0x81, 1, 0xff]],
    ["an empty piece in the middle, which would never end", [0x01, 1, 65, 0x00, 0]],
  ];
  for (const [name, bytes] of bad) {
    const seen: string[] = [];
    const frames = createFrames({ text: () => void seen.push("text"), ping: () => void seen.push("ping"), closed: () => void seen.push("closed"), odd: () => void seen.push("odd") }, 128);
    frames.push(Buffer.from(bytes));
    frames.push(Buffer.from([0x81, 1, 65]));
    assert.deepEqual(seen, ["odd"], name);
  }
  const pieces: string[] = [];
  const frames = createFrames({ text: () => void pieces.push("text"), ping: () => undefined, closed: () => undefined, odd: () => void pieces.push("odd") }, 128);
  frames.push(Buffer.concat([Buffer.from([0x01, 100]), Buffer.alloc(100, 65), Buffer.from([0x00, 100]), Buffer.alloc(100, 65)]));
  assert.deepEqual(pieces, ["odd"], "pieces count together");
  const long: string[] = [];
  const many = createFrames({ text: (message) => void long.push(message), ping: () => undefined, closed: () => undefined, odd: () => void long.push("odd") }, 1 << 20);
  const began = performance.now();
  many.push(Buffer.concat([Buffer.from([0x01, 1, 65]), ...Array.from({ length: 60_000 }, () => Buffer.from([0x00, 1, 65])), Buffer.from([0x80, 1, 66])]));
  assert.deepEqual([long[0]?.length, long[0]?.at(-1)], [60_002, "B"]);
  assert.ok(performance.now() - began < 5_000, "thousands of tiny pieces are joined once, not copied again for each");
});

test("a talk opens over TLS on the TV's own port, says which certificate it saw, and carries text both ways", async () => {
  const tv = await stand();
  const heard = heardBy();
  const asked: unknown[] = [];
  const socket = opened(await openLgSocket({ host, pin: null, events: heard.events, waitMs: 2_000, connect: (to) => (asked.push(to), tv.connect(to)) }));
  assert.deepEqual(asked, [{ host, port: 3001, rejectUnauthorized: false }]);
  assert.match(socket.cert, /^[0-9a-f]{64}$/);
  assert.equal(socket.send(JSON.stringify({ id: "a", type: "hello", payload: {} })), true);
  await until(() => heard.texts.length === 1);
  assert.equal(JSON.parse(heard.texts[0]).type, "hello");
  assert.equal(opened(await openLgSocket({ host, pin: socket.cert, events: heardBy().events, waitMs: 2_000, connect: tv.connect })).cert, socket.cert);
  socket.close();
  assert.deepEqual([socket.closed(), socket.send("late")], [true, false]);
  await wait(20);
  assert.equal(heard.closed, 0, "closing it yourself isn't news");
});

test("a certificate that isn't the one it was paired with is refused before a byte is sent", async () => {
  const tv = await stand();
  const heard = heardBy();
  assert.deepEqual(await openLgSocket({ host, pin: "0".repeat(64), events: heard.events, waitMs: 2_000, connect: tv.connect }), { ok: false, why: "changed" });
  await wait(20);
  assert.equal(tv.raw(), 0);
  const kept = opened(await openLgSocket({ host, pin: null, events: heard.events, waitMs: 2_000, connect: tv.connect }));
  await tv.newCertificate();
  const before = tv.raw();
  assert.deepEqual(await openLgSocket({ host, pin: kept.cert, events: heard.events, waitMs: 2_000, connect: tv.connect }), { ok: false, why: "changed" });
  assert.equal(tv.raw(), before);
});

test("an address that isn't on the home network is never called, whatever asked for it", async () => {
  let calls = 0;
  for (const away of ["8.8.8.8", "127.0.0.1", "100.64.0.1", "169.254.1.1", "172.32.0.1", "tv.example", "", "192.168.1.31.example", "::1"]) {
    const result = await openLgSocket({ host: away, pin: null, events: heardBy().events, waitMs: 500, connect: () => (calls++, new net.Socket() as unknown as LgSecure) });
    assert.deepEqual(result, { ok: false, why: "away" }, away);
  }
  assert.equal(calls, 0);
});

test("a port that's shut, one that never answers, and something that isn't an LG TV are told apart", async () => {
  const tv = await stand();
  const port = tv.port();
  await tv.sleep();
  const events = heardBy().events;
  assert.deepEqual(await openLgSocket({ host, pin: null, events, waitMs: 1_000, connect: () => tls.connect({ host: "127.0.0.1", port, rejectUnauthorized: false }) as unknown as LgSecure }), { ok: false, why: "shut" });
  const mute = new net.Socket() as unknown as LgSecure;
  assert.deepEqual(await openLgSocket({ host, pin: null, events, waitMs: 60, connect: () => mute }), { ok: false, why: "silent" });
  assert.deepEqual(await openLgSocket({ host, pin: null, events, waitMs: 60, connect: () => { throw new Error("no"); } }), { ok: false, why: "silent" });
  const plain = net.createServer((socket) => socket.on("error", () => undefined).end("hello\r\n"));
  await new Promise<void>((resolve) => plain.listen(0, "127.0.0.1", resolve));
  const at = (plain.address() as net.AddressInfo).port;
  assert.deepEqual(await openLgSocket({ host, pin: null, events, waitMs: 1_000, connect: () => tls.connect({ host: "127.0.0.1", port: at, rejectUnauthorized: false }) as unknown as LgSecure }), { ok: false, why: "odd" });
  plain.close();
});

test("a TV that answers the call but not as a WebSocket is odd, and none of it is kept waiting on", async () => {
  for (const upgrade of ["wrong hash", "not a websocket", "endless head", "nothing"] as const) {
    const tv = await stand({ upgrade });
    const heard = heardBy();
    assert.deepEqual(await openLgSocket({ host, pin: null, events: heard.events, waitMs: 1_000, connect: tv.connect }), { ok: false, why: "odd" }, upgrade);
    await until(() => tv.open() === 0);
    assert.deepEqual([heard.texts, heard.closed], [[], 0]);
  }
  const from = Date.now();
  await openLgSocket({ host, pin: null, events: heardBy().events, waitMs: 20_000, connect: (await stand({ upgrade: "endless head" })).connect });
  assert.ok(Date.now() - from < 10_000, "a head without end is given up on for its size, not its time");
});

test("a flood is cut once the talk has had more than one ever needs, and nothing more is read", async () => {
  const tv = await stand({ odd: "endless" });
  const heard = heardBy();
  const socket = opened(await openLgSocket({ host, pin: null, events: heard.events, waitMs: 2_000, connect: tv.connect, most: 40_000 }));
  socket.send(JSON.stringify({ id: "a", type: "hello", payload: {} }));
  await until(() => heard.closed === 1);
  assert.ok(heard.texts.length > 0 && heard.texts.length <= 10, String(heard.texts.length));
  await until(() => tv.open() === 0);
  assert.equal(socket.closed(), true);
});

test("the talk with a TV is the only thing whose certificate the hub checks this way: Node's own checks stay as they are", async () => {
  const tv = await stand();
  opened(await openLgSocket({ host, pin: null, events: heardBy().events, waitMs: 2_000, connect: tv.connect })).close();
  assert.equal(process.env.NODE_TLS_REJECT_UNAUTHORIZED, undefined);
  await assert.rejects(new Promise((resolve, reject) => tls.connect({ host: "127.0.0.1", port: tv.port() }, () => resolve("trusted")).on("error", reject)), /self-signed|self signed/i);
});
