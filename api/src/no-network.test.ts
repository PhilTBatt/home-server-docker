import "./no-network.js";
import assert from "node:assert/strict";
import { lookup } from "node:dns";
import { lookup as lookupPromise } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";

test("every test file is started with the network's names refused", async () => {
  const { scripts } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8")) as { scripts: { test: string } };
  assert.match(scripts.test, /&& node --import \.\/dist\/no-network\.js --test /);
});

test("a name that isn't this machine's is refused without a look-up, by fetch and by both look-ups", async () => {
  const refused = { code: "ENOTFOUND", hostname: "jellyfin", message: "getaddrinfo ENOTFOUND jellyfin, as a test never uses the network" };
  const failed = await fetch("http://jellyfin:8096/").then(() => null, (error: Error) => error.cause);
  assert.deepEqual([(failed as NodeJS.ErrnoException).code, (failed as Error).message], [refused.code, refused.message]);
  await assert.rejects(lookupPromise("jellyfin"), refused);
  for (const options of [{}, { all: true }]) await assert.rejects(new Promise((resolve, reject) => lookup("jellyfin", options, (error, address) => (error === null ? resolve(address) : reject(error)))), refused);
  await assert.rejects(new Promise((resolve, reject) => lookup("jellyfin", (error, address) => (error === null ? resolve(address) : reject(error)))), refused);
});

test("this machine's own names still answer", async () => {
  const server = createServer((_request, response) => response.end("here"));
  await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
  try {
    assert.equal(await (await fetch(`http://localhost:${(server.address() as AddressInfo).port}/`)).text(), "here");
    assert.equal((await lookupPromise("127.0.0.1")).address, "127.0.0.1");
  } finally {
    server.close();
  }
});
