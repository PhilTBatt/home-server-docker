import assert from "node:assert/strict";
import { execFile, fork } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { connect, createServer, type AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = fileURLToPath(new URL("../../../../lab/", import.meta.url));
const load = async (name: string): Promise<Record<string, any>> => (await import(pathToFileURL(join(folder, "measure", name)).href)) as Record<string, any>;
const real = existsSync(join(folder, "../api/.env")) ? "the hub's real settings are here" : false;

const runs = (args: string[]) =>
  new Promise<{ code: number; out: string; err: string }>((done) => {
    execFile(process.execPath, ["--no-warnings", ...args], { env: { PATH: process.env.PATH ?? "" }, timeout: 180_000 }, (error, out, err) => done({ code: error === null ? 0 : typeof error.code === "number" ? error.code : 1, out, err }));
  });

const saver = `
import { appendFile, mkdir, open, readFile, rename, writeFile } from "node:fs/promises";
const root = process.env.MEASURE_ROOT;
await mkdir(root + "/data", { recursive: true });
const save = async (name, text) => {
  const spare = root + "/data/" + name + ".0123456789abcdef.saving";
  const handle = await open(spare, "wx", 0o600);
  await handle.writeFile(text);
  await handle.sync();
  await handle.close();
  await rename(spare, root + "/data/" + name);
};
await save("kept.json", "one two three");
await save("kept.json", "one two three");
await save("kept.json", "one 2 three");
await writeFile(root + "/data/plain.json.77.1", "plain");
await rename(root + "/data/plain.json.77.1", root + "/data/plain.json");
await appendFile(root + "/data/lines.jsonl", "a line\\n");
await appendFile(root + "/data/lines.jsonl", "more\\n");
await writeFile(root + "-elsewhere", "not the hub's");
if ((await readFile(root + "/data/kept.json", "utf8")) !== "one 2 three") process.exit(3);
process.send({ ready: true });
`;

test("the disk's count is right to the byte: what was written, flushed, new and the same as before, by the file's own name", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "measure-count-"));
  const script = join(root, "saver.mjs");
  await writeFile(script, saver);
  const child = fork(script, { env: { PATH: process.env.PATH ?? "", MEASURE_ROOT: root }, execArgv: ["--no-warnings", `--import=${pathToFileURL(join(folder, "measure/disk-watch.mjs")).href}`] });
  t.after(async () => {
    child.kill("SIGKILL");
    for (const one of [root, `${root}-elsewhere`]) await rm(one, { recursive: true, force: true });
  });
  const heard = () => new Promise<Record<string, any>>((done, refuse) => {
    child.once("message", (message) => done(message as Record<string, any>));
    child.once("exit", (code) => refuse(new Error(`the saver stopped (${code})`)));
  });
  assert.deepEqual(await heard(), { ready: true });
  const answer = heard();
  child.send({ id: 7, what: "written", clear: true });
  const { id, done } = await answer;
  assert.equal(id, 7);
  const rows = Object.fromEntries((done as Record<string, unknown>[]).map(({ file, writes, bytes, whole, same, moved, flushes, size }) => [file, { writes, bytes, whole, same, moved, flushes, size }]));
  assert.deepEqual(rows, {
    "/data/kept.json": { writes: 3, bytes: 37, whole: 3, same: 1, moved: 14, flushes: 3, size: 11 },
    "/data/plain.json": { writes: 1, bytes: 5, whole: 1, same: 0, moved: 5, flushes: 0, size: 5 },
    "/data/lines.jsonl": { writes: 2, bytes: 12, whole: 0, same: 0, moved: 12, flushes: 0, size: 0 },
  });
  const cleared = heard();
  child.send({ id: 8, what: "written" });
  assert.deepEqual(await cleared, { id: 8, done: [] });
});

test("the disk's count runs on the real hub, on a clock that jumps, and names each file as the hub does", { skip: real }, async () => {
  const { code, out, err } = await runs([join(folder, "measure/disk.mjs"), "--hours=0.2", "--only=nobody", "--json", "--rows=100"]);
  assert.equal(code, 0, err);
  type Row = { file: string; size: number; wholeAnHour: number; flushesAnHour: number };
  const { starting, nobody } = JSON.parse(out) as { starting: { rows: Row[] }; nobody: { files: number; log: { linesAnHour: number }; rows: Row[] } };
  const sessions = starting.rows.find((row) => row.file === "/data/sessions.json");
  assert.ok(sessions !== undefined && sessions.size > 50 && sessions.wholeAnHour > 0 && sessions.flushesAnHour > 0, JSON.stringify(starting.rows));
  assert.ok(nobody.log.linesAnHour > 0 && nobody.files === nobody.rows.length);
  assert.deepEqual([...starting.rows, ...nobody.rows].filter((row) => /\.(saving|tmp|new)$/.test(row.file)).map((row) => row.file), []);
});

test("a slow line passes every byte on in order, late by at least what it's told, and no faster than it's allowed", async (t) => {
  const { slowLine } = await load("slow-line.mjs");
  const echo = createServer((socket) => void socket.pipe(socket));
  await new Promise<void>((done) => echo.listen(0, "127.0.0.1", done));
  const line = await slowLine((echo.address() as AddressInfo).port, { eachWayMs: 30, wobbleMs: 10, bytesASecond: 200_000, stallEvery: 0, stallMs: 0 });
  t.after(() => {
    line.close();
    echo.close();
  });
  const sent = Buffer.from(Array.from({ length: 20_000 }, (_, at) => (at * 7) % 251));
  const began = performance.now();
  const got = await new Promise<Buffer>((done, refuse) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const socket = connect({ host: "127.0.0.1", port: line.port }, () => socket.write(sent));
    socket.on("error", refuse);
    socket.on("data", (chunk) => {
      chunks.push(chunk as Buffer);
      size += chunk.length;
      if (size >= sent.length) {
        socket.destroy();
        done(Buffer.concat(chunks));
      }
    });
  });
  const took = performance.now() - began;
  assert.ok(got.equals(sent));
  assert.ok(took >= 150, `${took} ms for 20,000 bytes each way at 200,000 a second and 60 ms of delay`);
});

test("the middle and the worst of a list are what they say, and none of an empty one", async () => {
  const { middle, worst, tenth } = await load("hub-up.mjs");
  assert.deepEqual([middle([9, 1, 5]), middle([4, 1, 2, 9]), worst([3, 8, 2]), tenth(1.26)], [5, 3, 8, 1.3]);
  assert.deepEqual([middle([]), worst([]), tenth(middle([]))], [null, null, null]);
});

test("none of the measuring scripts runs where the hub's real settings are", async (t) => {
  const repo = await mkdtemp(join(tmpdir(), "measure-real-"));
  t.after(() => rm(repo, { recursive: true, force: true }));
  for (const part of ["measure", "week", "page-check"]) {
    await mkdir(join(repo, "lab", part), { recursive: true });
    for (const one of await readdir(join(folder, part), { withFileTypes: true })) if (one.isFile()) await writeFile(join(repo, "lab", part, one.name), await readFile(join(folder, part, one.name)));
  }
  await mkdir(join(repo, "api"), { recursive: true });
  await writeFile(join(repo, "api/.env"), "\n");
  for (const name of ["disk", "press", "words", "picture"]) {
    const { code, err } = await runs([join(repo, `lab/measure/${name}.mjs`)]);
    assert.deepEqual([name, code, /looks like the real server/.test(err)], [name, 2, true], err);
  }
});
