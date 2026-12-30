import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import http from "node:http";
import http2 from "node:http2";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { connect } from "node:net";
import { fileURLToPath, pathToFileURL } from "node:url";
import { zstdDecompressSync } from "node:zlib";

const repo = fileURLToPath(new URL("../../../../", import.meta.url));
const { hubRules, openHub, fromApi, fromReplies } = (await import(pathToFileURL(join(repo, "lab/measure/caddy.mjs")).href)) as Record<string, any>;
const { tripsOf } = (await import(pathToFileURL(join(repo, "lab/measure/goes.mjs")).href)) as Record<string, any>;
const caddyfile = join(repo, "caddy/Caddyfile");

test("the measuring server keeps the Caddyfile's own rules, and stops at one it can't read", async () => {
  const { readFile } = await import("node:fs/promises");
  const text = await readFile(caddyfile, "utf8");
  const plain = hubRules(text, { HUB_COMPRESS: "on" });
  assert.match(plain.headersFor("/")["Content-Security-Policy"], /script-src 'self';/);
  assert.match(plain.headersFor("/dist/forge-worker.js")["Content-Security-Policy"], /script-src 'self' 'wasm-unsafe-eval'/);
  assert.equal(plain.headersFor("/robots-wall.html")["X-Frame-Options"], "SAMEORIGIN");
  assert.equal(plain.headersFor("/app.js")["Cache-Control"], "no-cache");
  assert.equal(hubRules(text, { HUB_FRESH: "off" }).headersFor("/app.js")["Cache-Control"], undefined);
  assert.equal(plain.squash.when("/app.js"), true);
  assert.equal(plain.squash.when("/map/tiles/uk.pmtiles"), false);
  assert.ok(plain.hidden.includes("package.json"));
  assert.deepEqual(["/dist/chunk-ABC123.js", "/dist/home.js", "/app.js"].map((path) => plain.goneTo(path)), ["/old-page.js", null, null]);
  assert.throws(() => hubRules(text.replace("not file", "not path /x")), /can't read the Caddyfile's @part_gone/);
  assert.throws(() => hubRules(text.replace("import robots_page", "import nothing_here")), /no snippet called nothing_here/);
  assert.throws(() => hubRules(text.replace("import robots_page", "templates")), /doesn't know the Caddyfile's templates/);
});

test("over its slow line a file takes as long as its bytes do, comes compressed, and costs only a question the next time", async () => {
  const folder = await mkdtemp(join(tmpdir(), "measure-test-"));
  await mkdir(join(folder, "node_modules"));
  const code = `export const words = [${Array.from({ length: 4000 }, (_, at) => `"${(at * 7919) % 100_003}"`).join(", ")}];\n`;
  await writeFile(join(folder, "app.js"), code);
  await writeFile(join(folder, "picture.png"), Buffer.alloc(20_000, 1));
  await writeFile(join(folder, "node_modules/hidden.js"), "hidden");
  await mkdir(join(folder, "dist"));
  await writeFile(join(folder, "dist/chunk-HERE.js"), "here");
  const speed = { name: "test", downBits: 800_000, upBits: 800_000, tripMs: 40 };
  const hub = await openHub({ hub: folder, caddyfile, settings: { HUB_COMPRESS: "on" }, speed, identity: null, answer: fromReplies({ "/api/health": { ok: true } }) });
  const session = http2.connect("http://hub.home", { createConnection: () => connect({ host: "127.0.0.1", port: hub.port }) });
  const get = (path: string, headers = {}) =>
    new Promise<{ head: Record<string, any>; body: Buffer; ms: number }>((done, fail) => {
      const from = performance.now();
      const stream = session.request({ ":path": path, "accept-encoding": "gzip, deflate, br, zstd", ...headers });
      let head = {};
      const parts: Buffer[] = [];
      stream.on("response", (given) => (head = given));
      stream.on("data", (part: Buffer) => parts.push(part));
      stream.on("end", () => done({ head, body: Buffer.concat(parts), ms: performance.now() - from }));
      stream.on("error", fail);
    });
  try {
    const first = await get("/app.js");
    assert.equal(first.head["content-encoding"], "zstd");
    assert.equal(zstdDecompressSync(first.body).toString(), code);
    assert.match(first.head.etag, /-zstd"$/);
    const again = await get("/app.js", { "if-none-match": first.head.etag });
    assert.equal(again.head[":status"], 304);
    assert.equal(again.body.length, 0);
    const picture = await get("/picture.png");
    assert.equal(picture.head["content-encoding"], undefined);
    assert.ok(picture.ms >= 200 + 40 - 5, `20 KB at 100 KB a second took ${picture.ms} ms`);
    assert.equal((await get("/node_modules/hidden.js")).head[":status"], 404);
    assert.equal((await get("/api/health")).body.toString(), '{"ok":true}');
    assert.equal((await get("/dist/chunk-HERE.js")).body.toString(), "here");
    const gone = await get("/dist/chunk-GONE.js");
    assert.deepEqual([gone.head[":status"], gone.head.location], [302, "/old-page.js"], "a built part that's gone goes to the script that gets the page again");
    assert.deepEqual(hub.asked.map((one: { status: number }) => one.status), [200, 304, 200, 404, 200, 200, 302]);
  } finally {
    session.destroy();
    await hub.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("a page's own file comes from the smaller copy the build made, until the file is changed after the build", async () => {
  const folder = await mkdtemp(join(tmpdir(), "measure-small-"));
  await mkdir(join(folder, "dist/small"), { recursive: true });
  await writeFile(join(folder, "app.js"), "const plain = 1;\n");
  await writeFile(join(folder, "alone.js"), "const alone = 1;\n");
  await writeFile(join(folder, "dist/small/app.js"), "small");
  const hub = await openHub({ hub: folder, caddyfile, settings: {}, speed: { name: "test", downBits: 8e6, upBits: 8e6, tripMs: 1 }, identity: null, answer: fromReplies({}) });
  const session = http2.connect("http://hub.home", { createConnection: () => connect({ host: "127.0.0.1", port: hub.port }) });
  const get = (path: string) =>
    new Promise<string>((done, fail) => {
      const stream = session.request({ ":path": path });
      let body = "";
      stream.on("data", (part: Buffer) => (body += part));
      stream.on("end", () => done(body));
      stream.on("error", fail);
    });
  try {
    await utimes(join(folder, "app.js"), 1000, 1000);
    await utimes(join(folder, "dist/small/app.js"), 1000.001, 1000.001);
    assert.equal(await get("/app.js"), "small");
    assert.equal(await get("/alone.js"), "const alone = 1;\n", "one with no copy is served as it is");
    await utimes(join(folder, "app.js"), 1001, 1001);
    assert.equal(await get("/app.js"), "const plain = 1;\n", "a change that hasn't been built is never hidden by the old copy");
  } finally {
    session.destroy();
    await hub.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test("the goes a browser needs to find a page's files are counted, and naming a file finds it in the first", () => {
  const files: Record<string, string> = {
    "a.js": 'import { one } from "./b.js";\nimport {\n  two,\n} from "./c.js";\nconst words = \'import { no } from "./never.js"\';\n',
    "b.js": 'export { three } from "./d.js";\n',
    "c.js": 'import "./d.js";\nawait import("./later.js");\n',
    "d.js": "export const three = 3;\n",
    "small.js": 'import{one as o}from"./b.js";import"./c.js";const w=\'import { no } from "./never.js"\';',
  };
  const page = (named: string) => `<link rel="stylesheet" href="a.css"><script type="module" src="a.js"></script>${named}`;
  assert.deepEqual(tripsOf(page(""), (file: string) => files[file]).trips, [["a.js"], ["b.js", "c.js"], ["d.js"]]);
  assert.deepEqual(tripsOf('<script type="module" src="small.js"></script>', (file: string) => files[file]).trips, [["small.js"], ["b.js", "c.js"], ["d.js"]]);
  assert.deepEqual(tripsOf(page('<link rel="modulepreload" href="d.js">'), (file: string) => files[file]).trips, [["a.js", "d.js"], ["b.js", "c.js"]]);
});

test("a real API is asked without /api in front, with its token, and one that's away is a 502", async () => {
  const asked: string[] = [];
  const api = http.createServer((request, response) => {
    asked.push(`${request.method} ${request.url} ${request.headers.authorization}`);
    response.writeHead(200, { "content-type": "application/json" });
    response.end('{"ok":true}');
  });
  await new Promise<void>((done) => api.listen(0, "127.0.0.1", done));
  const answer = fromApi(`http://127.0.0.1:${(api.address() as AddressInfo).port}`, "made-up");
  const reply = await answer({ method: "GET", url: "/api/calendar?days=3", body: "" });
  assert.deepEqual([reply.status, reply.type, reply.body.toString()], [200, "application/json", '{"ok":true}']);
  assert.deepEqual(asked, ["GET /calendar?days=3 Bearer made-up"]);
  await new Promise((done) => api.close(done));
  assert.equal((await answer({ method: "GET", url: "/api/health", body: "" })).status, 502);
});
