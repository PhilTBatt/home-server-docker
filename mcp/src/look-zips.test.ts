import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { after, before, beforeEach, test } from "node:test";
import { createZipDrop, zipCaps } from "./look-zips.js";
import { createLook, livePlaces } from "./look.js";

const keys = { page: "p".repeat(43), notes: "n".repeat(43), zips: "z".repeat(43) };
const claude = "160.79.104.10";
const workspace = "192.0.2.7";
const host = "look.example.ts.net";
const sha = (what: string | Buffer) => createHash("sha256").update(what).digest("hex");
const said: string[] = [];
let clock = 0;
let root = "";
let zips = "";
let keyFile = "";
let port = 0;
let server: ReturnType<typeof createLook>;

type Answer = { status: number; text: string };
type Ask = { method?: string; path?: string; headers?: Record<string, string>; body?: string | Buffer; stopAfter?: number };

function ask({ method = "POST", path = "/zips", headers = {}, body = "", stopAfter }: Ask): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const sent = request({ host: "127.0.0.1", port, method, path, agent: false, headers: { "content-length": String(Buffer.byteLength(body)), ...headers } }, (response) => {
      let text = "";
      response.setEncoding("utf8").on("data", (part) => (text += part)).on("end", () => resolve({ status: response.statusCode ?? 0, text }));
    });
    sent.on("error", reject);
    if (stopAfter === undefined) sent.end(body);
    else sent.write(Buffer.from(body).subarray(0, stopAfter), () => setTimeout(() => sent.destroy(), 30));
  });
}

const from = (key: string, address = claude) => ({ "x-forwarded-for": address, "x-forwarded-host": host, authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" });
const message = (method: string, params: unknown = {}) => JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
const parcelOf = (body: Buffer, more: object = {}) => ({ file: "batch-made-up.zip", bytes: body.length, sha256: sha(body), chat: "A made up chat", ...more });

async function send(parcel: unknown, headers: Record<string, string> = from(keys.zips)): Promise<{ text: string; isError: boolean }> {
  const answer = await ask({ headers, body: message("tools/call", { name: "send_zip", arguments: parcel }) });
  assert.equal(answer.status, 200, answer.text);
  const line = answer.text.split("\n").find((one) => one.startsWith("data: "));
  const reply = JSON.parse(line?.slice("data: ".length) ?? answer.text);
  return { text: reply.result?.content[0].text ?? reply.error.message, isError: reply.result?.isError === true || reply.error !== undefined };
}

const linkIn = (text: string) => /\/drop\/[A-Za-z0-9_-]{43}/.exec(text)?.[0] ?? assert.fail(text);
const upload = (path: string, body: Buffer, more: Ask = {}) => ask({ method: "PUT", path, body, headers: { "x-forwarded-for": workspace }, ...more });

before(async () => {
  root = await mkdtemp(join(tmpdir(), "zips-"));
  keyFile = join(root, "zips-sha256");
  await writeFile(join(root, "page-sha256"), sha(keys.page));
  await writeFile(join(root, "notes-sha256"), sha(keys.notes));
  zips = join(root, "in");
});

beforeEach(async () => {
  server?.closeAllConnections();
  server?.close();
  await rm(zips, { recursive: true, force: true });
  await mkdir(zips);
  await writeFile(keyFile, sha(keys.zips));
  clock = Date.parse("2027-01-01T12:00:00Z");
  said.length = 0;
  server = createLook({ folder: root, keyFile: join(root, "page-sha256"), notesFolder: join(root, "notes"), notesKeyFile: join(root, "notes-sha256"), zipsFolder: zips, zipsKeyFile: keyFile, log: (line) => said.push(line), now: () => clock, tellEveryMs: 1, bodyMs: 300 });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  server.closeAllConnections();
  server.close();
  await rm(root, { recursive: true, force: true });
});

test("the zips door opens only to its own key from one of Claude's addresses, and has the one tool", async () => {
  for (const key of [keys.page, keys.notes, "x"]) assert.equal((await ask({ headers: from(key), body: message("tools/list") })).status, 401);
  assert.equal((await ask({ headers: from(keys.zips, workspace), body: message("tools/list") })).status, 404);
  for (const path of ["/mcp", "/notes"]) assert.equal((await ask({ path, headers: from(keys.zips), body: message("tools/list") })).status, 401);
  const listed = (await ask({ headers: from(keys.zips), body: message("tools/list") })).text;
  assert.deepEqual([...listed.matchAll(/"name":"(\w+)"/g)].map((one) => one[1]), ["send_zip"]);
});

test("a zip goes in through its link from any address, whole, with who says they sent it", async () => {
  const body = randomBytes(900_000);
  const { text, isError } = await send(parcelOf(body));
  assert.equal(isError, false);
  assert.match(text, new RegExp(`^curl -sS -T batch-made-up\\.zip https://${host.replaceAll(".", "\\.")}/drop/[A-Za-z0-9_-]{43}$`, "m"));
  const done = await upload(linkIn(text), body);
  assert.equal(done.status, 201, done.text);
  assert.deepEqual((await readdir(zips)).sort(), [`${sha(body)}.json`, `${sha(body)}.zip`]);
  assert.ok((await readFile(join(zips, `${sha(body)}.zip`))).equals(body));
  assert.deepEqual(JSON.parse(await readFile(join(zips, `${sha(body)}.json`), "utf8")), { file: "batch-made-up.zip", chat: "A made up chat" });
});

test("a link works once, and only until its 10 minutes are up", async () => {
  const body = Buffer.from("one");
  const used = linkIn((await send(parcelOf(body))).text);
  assert.equal((await upload(used, body)).status, 201);
  assert.equal((await upload(used, body)).status, 404);
  const late = linkIn((await send(parcelOf(Buffer.from("two")))).text);
  clock += zipCaps.linkMs;
  assert.equal((await upload(late, Buffer.from("two"))).status, 404);
  assert.equal((await readdir(zips)).length, 2);
});

test("whoever has a link can only send the exact file it was made for, and gets three tries", async () => {
  const body = Buffer.from("the real one");
  const link = linkIn((await send(parcelOf(body))).text);
  assert.equal((await upload(link, Buffer.from("something longer than it"))).status, 422);
  assert.equal((await upload(link, body, { method: "POST" })).status, 405);
  for (let n = 0; n < zipCaps.tries; n++) assert.equal((await upload(link, Buffer.from("the fake one"))).status, 422);
  assert.equal((await upload(link, body)).status, 404);
  assert.deepEqual(await readdir(zips), []);
});

test("one cut off part way leaves nothing behind, and the link can be tried again", async () => {
  const body = randomBytes(300_000);
  const link = linkIn((await send(parcelOf(body))).text);
  await assert.rejects(upload(link, body, { stopAfter: 1000 }));
  for (let n = 0; n < 100 && (await readdir(zips)).length > 0; n++) await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(await readdir(zips), []);
  assert.equal((await upload(link, body)).status, 201);
});

test("one that takes too long is dropped", async () => {
  const drop = createZipDrop(zips, () => clock, () => "a key", 40);
  const body = Buffer.from("slow");
  const link = linkIn((await drop.ask(parcelOf(body), host)).say);
  const never = Object.assign(new Readable({ read() {} }), { method: "PUT", headers: { "content-length": "4" } });
  assert.equal((await drop.take(link, never as never)).status, 408);
  assert.deepEqual(await readdir(zips), []);
});

test("a key changed while a zip is on its way in keeps that zip out", async () => {
  let key = "old";
  const drop = createZipDrop(zips, () => clock, () => key);
  const body = Buffer.from("slow");
  const link = linkIn((await drop.ask(parcelOf(body), host)).say);
  const coming = Object.assign(new Readable({ read() {} }), { method: "PUT", headers: { "content-length": "4" } });
  const done = drop.take(link, coming as never);
  coming.push("sl");
  await new Promise((resolve) => setTimeout(resolve, 20));
  key = "new";
  coming.push("ow");
  coming.push(null);
  assert.equal((await done).status, 404);
  assert.deepEqual(await readdir(zips), []);
});

test("someone with a key who never finishes their question is let go of", { timeout: 5_000 }, async () => {
  const sent = request({ host: "127.0.0.1", port, method: "POST", path: "/zips", agent: false, headers: { ...from(keys.zips), "content-length": "500" } });
  const gone = new Promise((resolve) => sent.on("error", resolve));
  sent.write("{");
  await gone;
});

test("the real page looks for zips where the add-on compose file and host/look.sh put them, and waits long enough for one", () => {
  assert.deepEqual([livePlaces.zipsFolder, livePlaces.zipsKeyFile], ["/look/zips", "/look/key/zips-sha256"]);
  assert.ok(server.requestTimeout > zipCaps.uploadMs);
});

test("a link that's being sent to takes no second one meanwhile, and one that's in shuts every other link for the same file", async () => {
  const drop = createZipDrop(zips, () => clock, () => "a key");
  const body = Buffer.from("slow");
  const link = linkIn((await drop.ask(parcelOf(body), host)).say);
  const other = linkIn((await drop.ask(parcelOf(body), host)).say);
  const coming = Object.assign(new Readable({ read() {} }), { method: "PUT", headers: { "content-length": "4" } });
  const done = drop.take(link, coming as never);
  assert.equal((await drop.take(link, coming as never)).status, 409);
  coming.push(body);
  coming.push(null);
  assert.equal((await done).status, 201);
  assert.equal(drop.knows(other), false);
});

test("made-up links get what any other wrong address gets, and the log never holds a link", async () => {
  const wrong = await upload(`/drop/${"a".repeat(43)}`, Buffer.from("x"));
  assert.deepEqual(wrong, { status: 404, text: "" });
  for (const path of ["/drop/", "/drop/../zips", "/drop"]) assert.equal((await upload(path, Buffer.from("x"))).status, 404);
  const link = linkIn((await send(parcelOf(Buffer.from("x")))).text);
  await upload(link, Buffer.from("x"));
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.match(said.at(-1) ?? "", /asked 1, last send_zip at .*, 4 for another path\.$/);
  assert.ok(!said.join("\n").includes("/drop"));
});

test("with the zips key changed or gone, its door and every link already given are shut at once", async () => {
  const old = linkIn((await send(parcelOf(Buffer.from("old")))).text);
  await writeFile(keyFile, sha("another key"));
  assert.equal((await upload(old, Buffer.from("old"))).status, 404, "a link given under the old key goes with it");
  await writeFile(keyFile, sha(keys.zips));
  const link = linkIn((await send(parcelOf(Buffer.from("x")))).text);
  await rm(keyFile);
  assert.equal((await upload(link, Buffer.from("x"))).status, 404);
  assert.equal((await ask({ headers: from(keys.zips), body: message("tools/list") })).status, 404);
});

test("a name that isn't a batch's, a chat that isn't plain words, or a size over the most is refused", async () => {
  const body = Buffer.from("x");
  for (const more of [{ file: "../batch-x.zip" }, { file: "batch-x.zip; rm" }, { file: "notes.zip" }, { file: "batch-X.zip" }, { bytes: zipCaps.bytes + 1 }, { bytes: 0 }, { sha256: "abc" }, { chat: "a\nb c" }, { chat: "x".repeat(81) }, { chat: "" }]) {
    const { text, isError } = await send(parcelOf(body, more));
    assert.ok(isError && !text.includes("/drop/"), JSON.stringify(more));
  }
});

test("so many links an hour and at once, and none while too many zips wait", async () => {
  const some = (n: number) => parcelOf(Buffer.from(`zip ${n}`));
  for (let n = 0; n < zipCaps.links; n++) assert.equal((await send(some(n))).isError, false);
  assert.match((await send(some(9))).text, /are open already/);
  clock += zipCaps.linkMs;
  for (let n = 0; n < zipCaps.links; n++) await send(some(n));
  clock += zipCaps.linkMs;
  for (let n = 0; n < zipCaps.anHour - 2 * zipCaps.links; n++) assert.equal((await send(some(n))).isError, false);
  assert.match((await send(some(9))).text, /in the last hour/);
  clock += 60 * 60_000;
  const early = linkIn((await send(some(0))).text);
  for (let n = 0; n < zipCaps.waiting; n++) await writeFile(join(zips, `${sha(String(n))}.zip`), "");
  assert.match((await send(some(1))).text, /already waiting/);
  assert.equal((await upload(early, Buffer.from("zip 0"))).status, 429);
});

test("asked again for a file that's already here, it says so and gives no link", async () => {
  const body = Buffer.from("x");
  await upload(linkIn((await send(parcelOf(body))).text), body);
  const again = await send(parcelOf(body));
  assert.ok(!again.isError && !again.text.includes("/drop/"));
});

test("an address that isn't a plain https name is never put in the command", async () => {
  for (const name of ["look.example.ts.net$(id)", "a b.c.d", "look"]) {
    const { text } = await send(parcelOf(Buffer.from(name)), { ...from(keys.zips), "x-forwarded-host": name });
    assert.match(text, /curl -sS -T batch-made-up\.zip \/drop\//);
  }
});
