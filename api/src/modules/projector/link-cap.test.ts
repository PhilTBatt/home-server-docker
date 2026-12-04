import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer as createNetServer, connect as netConnect, type AddressInfo } from "node:net";
import { test } from "node:test";
import tls from "node:tls";
import { createAndroidRemote } from "@kud/androidtv-remote";
import { capped, capTlsConnect, linkMostBytes, linkTooMuch } from "./link-cap.js";
import { tvsFor } from "./setup.js";

class FakeSocket extends EventEmitter {
  cutWith: Error | undefined | null = null;
  destroy(error?: Error) {
    this.cutWith = error;
  }
}

const cutOf = (socket: FakeSocket): Error | undefined | null => socket.cutWith;

let keys: Promise<{ key: string; cert: string }> | null = null;
function keysOnce(): Promise<{ key: string; cert: string }> {
  keys ??= (async () => {
    const keyMaker = createAndroidRemote("127.0.0.1", { pairing_port: 9, service_name: "test" });
    await keyMaker.start().catch(() => false);
    const made = keyMaker.getCertificate();
    keyMaker.stop();
    return { key: made.key, cert: made.cert };
  })();
  return keys;
}

test("a socket is cut once it has received more than the cap, counting every chunk, and not before", () => {
  assert.equal(linkMostBytes, 256 * 1024);
  const socket = capped(new FakeSocket(), 100);
  socket.emit("data", Buffer.alloc(60));
  socket.emit("data", Buffer.alloc(40));
  assert.equal(cutOf(socket), null, "exactly the cap is fine");
  socket.emit("data", Buffer.alloc(1));
  assert.equal(cutOf(socket)?.message, linkTooMuch);
});

test("capTlsConnect wraps connect so every socket it makes is capped, and can be put back", () => {
  const made: FakeSocket[] = [];
  const module = { connect: (..._args: never[]) => made[made.push(new FakeSocket()) - 1] as unknown };
  const original = module.connect;
  const restore = capTlsConnect(10, module);
  assert.notEqual(module.connect, original);
  const socket = (module.connect as (...args: unknown[]) => FakeSocket)({ host: "127.0.0.1" });
  assert.equal(socket, made[0], "the library still gets the socket it asked for");
  socket.emit("data", Buffer.alloc(11));
  assert.equal(cutOf(socket)?.message, linkTooMuch);
  restore();
  assert.equal(module.connect, original);
});

test("the count is shared by every socket one wrapped connect makes, so reconnecting doesn't earn a fresh allowance, and it says so once", () => {
  const made: FakeSocket[] = [];
  const module = { connect: (..._args: never[]) => made[made.push(new FakeSocket()) - 1] as unknown };
  let told = 0;
  const restore = capTlsConnect(100, module, () => told++);
  const connect = module.connect as (...args: unknown[]) => FakeSocket;
  const first = connect({ host: "127.0.0.1" });
  first.emit("data", Buffer.alloc(60));
  const second = connect({ host: "127.0.0.1" });
  second.emit("data", Buffer.alloc(40));
  assert.equal(cutOf(second), null, "exactly the cap between them is fine");
  second.emit("data", Buffer.alloc(1));
  assert.equal(cutOf(second)?.message, linkTooMuch);
  const third = connect({ host: "127.0.0.1" });
  assert.equal(cutOf(third)?.message, linkTooMuch, "a socket made after the cap is cut at once");
  assert.equal(told, 1);
  restore();
  const fresh = capTlsConnect(100, module);
  const another = (module.connect as (...args: unknown[]) => FakeSocket)({ host: "127.0.0.1" });
  assert.equal(cutOf(another), null, "a new worker's wrapper starts from nothing");
  fresh();
});

test("a real socket fed junk without end is cut near the cap, so memory can't run away", { timeout: 30_000 }, async () => {
  let sent = 0;
  const closed = new Promise<void>((resolve) => {
    const server = createNetServer((socket) => {
      const chunk = Buffer.alloc(16 * 1024, 0xff);
      const pump = () => {
        while (!socket.destroyed && sent < 64 * 1024 * 1024 && socket.write(chunk)) sent += chunk.length;
      };
      socket.on("drain", pump);
      socket.on("error", () => undefined);
      socket.on("close", () => {
        server.close();
        resolve();
      });
      pump();
    });
    server.listen(0, "127.0.0.1", () => {
      const client = capped(netConnect((server.address() as AddressInfo).port, "127.0.0.1"), linkMostBytes);
      client.on("error", () => undefined);
    });
  });
  await closed;
  assert.ok(sent < 4 * 1024 * 1024, `the sender got ${sent} bytes out before the link was cut`);
});

test("the Android TV library opens its sockets through node's tls.connect, so the cap reaches it (pinned in case an update changes that)", async () => {
  const library = await readFile(new URL("../../../node_modules/@kud/androidtv-remote/dist/index.js", import.meta.url), "utf8");
  const imports = [...library.matchAll(/^import (\w+) from "(?:node:)?tls";$/gm)].map((found) => found[1]);
  assert.ok(imports.length >= 1, "it imports tls as a default import");
  const calls = [...library.matchAll(/(\w+)\.connect\(/g)].map((found) => found[1]);
  assert.ok(calls.length >= 2);
  assert.deepEqual([...new Set(calls)].filter((name) => !imports.includes(name)), [], "every connect goes through that import");
  assert.doesNotMatch(library, /new\s+(?:tls\d*\.)?TLSSocket|net\d*\.connect|createConnection/);
});

test("with the cap on, the library itself drops a fake projector that sends junk forever", { timeout: 30_000 }, async () => {
  const { key, cert } = await keysOnce();
  let sent = 0;
  let cut = false;
  const server = tls.createServer({ key, cert }, (socket) => {
    const chunk = Buffer.alloc(16 * 1024, 0xff);
    const pump = () => {
      while (!socket.destroyed && sent < 64 * 1024 * 1024 && socket.write(chunk)) sent += chunk.length;
    };
    socket.on("drain", pump);
    socket.on("error", () => undefined);
    socket.on("close", () => {
      cut = true;
    });
    pump();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const restore = capTlsConnect(linkMostBytes);
  try {
    const remote = createAndroidRemote("127.0.0.1", { pairing_port: (server.address() as AddressInfo).port, remote_port: (server.address() as AddressInfo).port, service_name: "test", cert: { key, cert } });
    remote.on("error", () => undefined);
    const stopAt = Date.now() + 15_000;
    void remote.start().catch(() => false);
    while (!cut && Date.now() < stopAt && sent < 64 * 1024 * 1024) await new Promise((resolve) => setTimeout(resolve, 50));
    remote.stop();
  } finally {
    restore();
    server.close();
  }
  assert.ok(cut, "the library's socket was closed");
  assert.ok(sent < 4 * 1024 * 1024, `the fake projector got ${sent} bytes out first`);
});

test("with two TVs each link is its own worker with its own cap: the TV sending junk is cut, and the other, under the cap, keeps its link", { timeout: 30_000 }, async (t) => {
  const { key, cert } = await keysOnce();
  const sent = { junk: 0, under: 0 };
  const listen = (host: string, name: keyof typeof sent, most: number) =>
    new Promise<tls.Server>((resolve, reject) => {
      const server = tls.createServer({ key, cert }, (socket) => {
        const chunk = Buffer.alloc(16 * 1024, 0xff);
        const pump = () => {
          while (!socket.destroyed && sent[name] < most) {
            sent[name] += chunk.length;
            if (!socket.write(chunk)) break;
          }
        };
        socket.on("drain", pump);
        socket.on("error", () => undefined);
        pump();
      });
      server.once("error", reject);
      server.listen(6467, host, () => resolve(server));
    });
  const servers: tls.Server[] = [];
  try {
    servers.push(await listen("127.0.0.2", "junk", 64 * 1024 * 1024));
    servers.push(await listen("127.0.0.3", "under", 192 * 1024));
  } catch (error) {
    for (const server of servers) server.close();
    t.skip(`the pairing port couldn't be opened on 127.0.0.2 and 127.0.0.3: ${(error as NodeJS.ErrnoException).code}`);
    return;
  }
  const ended: { tv: unknown; why: unknown }[] = [];
  const tvs = tvsFor({ list: [{ id: "junk", name: "junk", host: "127.0.0.2" }, { id: "under", name: "under", host: "127.0.0.3" }], open: null }, { info: (fields) => (fields.projector !== undefined && "why" in (fields.projector as object) ? ended.push({ tv: fields.tv, why: (fields.projector as { why: unknown }).why }) : undefined) });
  try {
    for (const tv of tvs) assert.equal(tv.remote.pair(), "started");
    const stopAt = Date.now() + 15_000;
    while (ended.length === 0 && Date.now() < stopAt) await new Promise((resolve) => setTimeout(resolve, 50));
    while (sent.under < 192 * 1024 && Date.now() < stopAt) await new Promise((resolve) => setTimeout(resolve, 50));
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.deepEqual(ended, [{ tv: 2, why: linkTooMuch }], "only the first TV's link was cut");
    assert.equal(sent.under, 192 * 1024, "the second TV got all of its 192 KB, under the cap, and its link wasn't cut");
    assert.deepEqual([tvs[0].remote.status().busy, tvs[1].remote.status().busy], [null, "asking"]);
  } finally {
    for (const tv of tvs) tv.remote.close();
    for (const server of servers) server.close();
  }
});

test("the link's worker puts the cap on before the library makes any connection", async () => {
  const worker = await readFile(new URL("../../../src/modules/projector/worker.ts", import.meta.url), "utf8");
  const capAt = worker.indexOf("capTlsConnect(linkMostBytes, tls, () => post({ kind: \"problem\", why: linkTooMuch }));");
  assert.ok(capAt > 0);
  assert.ok(capAt < worker.indexOf("createAndroidRemote("), "before the remote is made");
  assert.ok(capAt < worker.indexOf("remote.start()"), "and before it starts");
  assert.match(worker, /^import tls from "node:tls";$/m, "on the same default tls import the library uses");
});
