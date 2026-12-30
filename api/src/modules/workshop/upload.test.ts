import assert from "node:assert/strict";
import { mkdtemp, readdir, symlink } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import Fastify, { type FastifyInstance } from "fastify";
import { createFileStore, type FileStore } from "./files.js";
import { uploadCut, uploadFailed, uploadName, uploadNotSaved, uploadRoute, uploadTooBig, uploadType, uploadWanted } from "./upload.js";

const most = 1000;

async function built(t: TestContext): Promise<{ app: FastifyInstance; store: FileStore; dir: string; asked: string[] }> {
  const dir = join(await mkdtemp(join(tmpdir(), "upload-")), "files");
  const store = createFileStore({ dir, mostBytes: 5000, mostFiles: 3, mostFileBytes: 4000 });
  const asked: string[] = [];
  const app = Fastify({ logger: false, forceCloseConnections: true });
  t.after(() => app.close());
  app.post("/outside", async (request) => ({ got: typeof request.body }));
  await app.register(async (inner) => {
    uploadRoute(inner, {
      url: "/files/:name",
      store,
      mostBytes: most,
      name: (request) => (request.params as { name: string }).name,
      refused: (request, reply) => {
        asked.push(request.url);
        if (request.headers.authorization === "Bearer good") return false;
        void reply.code(401).send({ error: "no" });
        return true;
      },
      keep: () => new Set(["kept"]),
      done: (_request, reply, file) => reply.code(201).send({ name: file.name, bytes: file.bytes }),
    });
    uploadRoute(inner, { url: "/fixed", store, mostBytes: 10, name: () => "fixed.bin", refused: () => false, done: (_request, _reply, file) => ({ bytes: file.bytes }) });
    inner.post("/inside-json", async (request) => ({ got: request.body }));
  });
  await app.ready();
  return { app, store, dir, asked };
}

const good = { authorization: "Bearer good", "content-type": uploadType };

test("a file's bytes sent as application/octet-stream are saved whole under the route's name, and the route's own check runs before a byte is read", async (t) => {
  const { app, store, asked } = await built(t);
  const bytes = Buffer.from(Array.from({ length: most }, (_, i) => i % 256));
  const sent = await app.inject({ method: "POST", url: "/files/plate.gcode.3mf", headers: good, payload: bytes });
  assert.deepEqual([sent.statusCode, sent.json()], [201, { name: "plate.gcode.3mf", bytes: most }]);
  assert.ok((await store.read("plate.gcode.3mf"))?.equals(bytes), "every byte, binary ones too");
  const none = await app.inject({ method: "POST", url: "/files/empty", headers: good, payload: Buffer.alloc(0) });
  assert.equal(none.statusCode, 201);
  const refused = await app.inject({ method: "POST", url: "/files/secret", headers: { "content-type": uploadType }, payload: bytes });
  assert.equal(refused.statusCode, 401);
  assert.equal(await store.has("secret"), false);
  assert.deepEqual(asked, ["/files/plate.gcode.3mf", "/files/empty", "/files/secret"]);
  const fixed = await app.inject({ method: "POST", url: "/fixed", headers: { "content-type": uploadType }, payload: Buffer.alloc(10) });
  assert.deepEqual([fixed.statusCode, fixed.json()], [200, { bytes: 10 }]);
});

test("past the cap it's a 413 and nothing is kept, whether the length is declared or the bytes just keep coming", async (t) => {
  const { app, store, dir } = await built(t);
  await store.put("old", Buffer.from("old"));
  const declared = await app.inject({ method: "POST", url: "/files/old", headers: good, payload: Buffer.alloc(most + 1) });
  assert.deepEqual([declared.statusCode, declared.json(), declared.headers.connection], [413, uploadTooBig(most), "close"]);
  assert.equal(String(await store.read("old")), "old");
  await app.listen({ port: 0, host: "127.0.0.1" });
  const port = (app.server.address() as AddressInfo).port;
  const streamed = await new Promise<{ status: number; body: string }>((resolve, reject) => {
    const going = httpRequest({ port, host: "127.0.0.1", method: "POST", path: "/files/old", headers: { ...good, "transfer-encoding": "chunked" } }, (response) => {
      let body = "";
      response.on("data", (piece: Buffer) => (body += String(piece)));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, body }));
    });
    going.on("error", reject);
    going.write(Buffer.alloc(600));
    setTimeout(() => going.write(Buffer.alloc(600)), 50);
  });
  assert.deepEqual([streamed.status, JSON.parse(streamed.body)], [413, uploadTooBig(most)], "a sender still part-way through is told, not just cut off");
  assert.equal(String(await store.read("old")), "old", "the file it would have replaced is as it was");
  assert.deepEqual(await readdir(dir), ["old"], "no half-written file is left");
  const within = await new Promise<number>((resolve, reject) => {
    const going = httpRequest({ port, host: "127.0.0.1", method: "POST", path: "/files/chunks", headers: { ...good, "transfer-encoding": "chunked" } }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode ?? 0));
    });
    going.on("error", reject);
    going.write(Buffer.alloc(500, 1));
    going.end(Buffer.alloc(500, 2));
  });
  assert.equal(within, 201);
  assert.equal((await store.read("chunks"))?.length, 1000, "exactly the cap, in pieces with no length declared, is taken");
  const cut = await new Promise<string>((resolve) => {
    const going = httpRequest({ port, host: "127.0.0.1", method: "POST", path: "/files/cut", headers: { ...good, "content-length": "900" } });
    going.on("error", () => resolve("gone"));
    going.write(Buffer.alloc(300));
    setTimeout(() => going.destroy(), 50);
    going.on("close", () => resolve("gone"));
  });
  assert.equal(cut, "gone");
  for (let i = 0; i < 200 && (await readdir(dir)).length !== 2; i += 1) await new Promise((resolve) => setTimeout(resolve, 25));
  assert.equal(await store.has("cut"), false, "a sender who goes away part-way leaves no file");
  assert.deepEqual((await readdir(dir)).sort(), ["chunks", "old"], "and no half-written one");
  assert.equal(uploadCut.error.length > 0, true);
});

test("a whole file the disk then couldn't keep is a 500 that says so and is logged, never a sender who stopped part-way", async (t) => {
  const store = createFileStore({ dir: join(await mkdtemp(join(tmpdir(), "upload-")), "files"), mostBytes: 5000, mostFiles: 3, mostFileBytes: 4000 });
  let arrived = 0;
  const full: FileStore = {
    ...store,
    put: async (_name, data) => {
      for await (const piece of data as AsyncIterable<Buffer>) arrived += piece.length;
      throw Object.assign(new Error("ENOSPC: no space left on device, fsync"), { code: "ENOSPC" });
    },
  };
  const lines: string[] = [];
  const app = Fastify({ logger: { level: "error", stream: { write: (line: string) => void lines.push(line) } }, forceCloseConnections: true });
  t.after(() => app.close());
  uploadRoute(app, { url: "/files", store: full, mostBytes: most, name: () => "a.bin", refused: () => false, done: () => ({}) });
  const reply = await app.inject({ method: "POST", url: "/files", headers: { "content-type": uploadType }, payload: Buffer.alloc(600) });
  assert.deepEqual([arrived, reply.statusCode, reply.json()], [600, 500, uploadFailed]);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const real = await fetch(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}/files`, { method: "POST", headers: { "content-type": uploadType }, body: Buffer.alloc(600) });
  assert.deepEqual([arrived, real.status, await real.json()], [1200, 500, uploadFailed]);
  assert.deepEqual(lines.map((line) => JSON.parse(line).upload), [{ code: "ENOSPC" }, { code: "ENOSPC" }]);
});

test("a bad name is a 400, another kind of body a 415, a name that's a link a 409, and the newest file pushes out the oldest that isn't kept", async (t) => {
  const { app, store, dir } = await built(t);
  for (const name of ["..%2Fkept", "UPPER", ".hidden", "a%2Fb", "x".repeat(82)]) {
    const reply = await app.inject({ method: "POST", url: `/files/${name}`, headers: good, payload: Buffer.from("x") });
    assert.deepEqual([reply.statusCode, reply.json()], [400, uploadName], name);
  }
  const json = await app.inject({ method: "POST", url: "/files/a", headers: { authorization: "Bearer good" }, payload: { a: 1 } });
  assert.deepEqual([json.statusCode, json.json()], [415, uploadWanted]);
  const text = await app.inject({ method: "POST", url: "/files/a", headers: { authorization: "Bearer good", "content-type": "text/plain" }, payload: "hello" });
  assert.deepEqual([text.statusCode, text.json()], [415, uploadWanted]);
  const jpeg = await app.inject({ method: "POST", url: "/files/a", headers: { authorization: "Bearer good", "content-type": "image/jpeg" }, payload: Buffer.from("x") });
  assert.equal(jpeg.statusCode, 415);
  assert.deepEqual(await store.list(), []);
  await store.put("kept", Buffer.from("k"));
  await symlink(join(dir, "kept"), join(dir, "link"));
  const link = await app.inject({ method: "POST", url: "/files/link", headers: good, payload: Buffer.from("over") });
  assert.deepEqual([link.statusCode, link.json()], [409, uploadNotSaved]);
  assert.equal(String(await store.read("kept")), "k");
  for (const name of ["one", "two", "three"]) assert.equal((await app.inject({ method: "POST", url: `/files/${name}`, headers: good, payload: Buffer.from(name) })).statusCode, 201);
  assert.deepEqual((await store.list()).map((file) => file.name).sort(), ["kept", "three", "two"], "kept stays though it's the oldest");
});

test("only the plugin that asked takes binary bodies: a route outside it still refuses them, and JSON inside it still parses", async (t) => {
  const { app } = await built(t);
  const outside = await app.inject({ method: "POST", url: "/outside", headers: { "content-type": uploadType }, payload: Buffer.from("x") });
  assert.equal(outside.statusCode, 415, "no other route starts accepting binary");
  const inside = await app.inject({ method: "POST", url: "/inside-json", payload: { a: 1 } });
  assert.deepEqual([inside.statusCode, inside.json()], [200, { got: { a: 1 } }]);
  const plain = Fastify({ logger: false });
  t.after(() => plain.close());
  assert.throws(() => uploadRoute(plain, { url: "/x", store: createFileStore({ dir: "/nowhere", mostBytes: 1, mostFiles: 1, mostFileBytes: 1 }), mostBytes: 0, name: () => "x", refused: () => false, done: () => null }));
});
