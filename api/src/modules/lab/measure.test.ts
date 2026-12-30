import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const folder = fileURLToPath(new URL("../../../../lab/measure/", import.meta.url));
const real = existsSync(join(folder, "../../api/.env")) ? "the hub's real settings are here" : false;
const load = async (name: string): Promise<Record<string, any>> => (await import(pathToFileURL(join(folder, name)).href)) as Record<string, any>;
const runs = (args: string[]) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, ["--no-warnings", ...args], { env: { PATH: process.env.PATH ?? "" }, timeout: 180_000 }, (error, out, err) => done({ code: error === null ? 0 : typeof error.code === "number" ? error.code : 1, out: `${out}${err}` }));
  });
const folders: string[] = [];
const fresh = async (name: string): Promise<string> => {
  const made = await mkdtemp(join(tmpdir(), name));
  folders.push(made);
  return made;
};
after(() => Promise.all(folders.map((one) => rm(one, { recursive: true, force: true }))));
const print = async (root: string): Promise<string[]> => {
  const files = (readdirSync(root, { recursive: true }) as string[]).filter((name) => statSync(join(root, name)).isFile()).sort();
  return Promise.all(files.map(async (name) => `${name} ${createHash("sha256").update(await readFile(join(root, name))).digest("hex")}`));
};

test("measuring never runs where the hub's real settings are", async () => {
  const repo = await fresh("measure-real-");
  await mkdir(join(repo, "lab/measure"), { recursive: true });
  await mkdir(join(repo, "lab/week"), { recursive: true });
  await mkdir(join(repo, "api"), { recursive: true });
  for (const name of ["data", "start", "api"]) await writeFile(join(repo, `lab/measure/${name}.mjs`), await readFile(join(folder, `${name}.mjs`)));
  for (const name of ["pages", "settings", "house"]) await writeFile(join(repo, `lab/week/${name}.mjs`), await readFile(join(folder, `../week/${name}.mjs`)));
  await writeFile(join(repo, "api/.env"), "\n");
  for (const [name, args] of [["data", ["--out=/tmp/never-made"]], ["start", []], ["api", []]] as const) {
    const { code, out } = await runs([join(repo, `lab/measure/${name}.mjs`), ...args]);
    assert.deepEqual([name, code, /looks like the real server/.test(out)], [name, 2, true], out);
  }
  assert.equal(existsSync("/tmp/never-made"), false);
});

test("the made-up data fills only a folder it made itself, and asks which one when none is named", { skip: real }, async () => {
  const mine = await fresh("measure-mine-");
  await writeFile(join(mine, "notes.txt"), "kept\n");
  const taken = await runs([join(folder, "data.mjs"), `--out=${mine}`]);
  assert.deepEqual([taken.code, /has something else in it, so it's left alone/.test(taken.out), await readFile(join(mine, "notes.txt"), "utf8")], [2, true, "kept\n"], taken.out);
  const { code, out } = await runs([join(folder, "data.mjs")]);
  assert.deepEqual([code, /say which folder after --out=/.test(out)], [2, true], out);
});

test("six months of made-up data is what the hub reads now, the same each time, and the hub answers from it and says what that cost", { skip: real }, async () => {
  const { makeData } = await load("data.mjs");
  const { tokens } = await load("start.mjs");
  const root = join(await fresh("measure-data-"), "made");
  const made = (await makeData({ out: root, tokens })) as { files: { path: string }[]; leftOut: string[] };
  assert.deepEqual(made.leftOut, []);
  const first = await print(root);
  assert.ok(first.length > 1000, String(first.length));
  await makeData({ out: root, tokens });
  assert.deepEqual(await print(root), first);

  const file = join(root, "../report.json");
  const { code, out } = await runs([join(folder, "api.mjs"), `--data=${root}`, "--starts=1", "--settle=0", "--watch=1", "--times=5", "--only=^/(mode|playtime|deckbuilder|city/growth)$", `--report=${file}`]);
  assert.equal(code, 0, out);
  const report = JSON.parse(await readFile(file, "utf8")) as { starts: { ms: number; heapMb: number }[]; idle: Record<string, number>; routes: { path: string; status: number; bytes: number; reads: number; cpuMs: number }[]; warnings: Record<string, number> };
  assert.equal(report.starts.length, 1);
  assert.ok(report.starts[0].ms > 0 && report.starts[0].heapMb > 1);
  for (const key of ["cpuMs", "timers", "reads", "writes", "looks", "out"]) assert.equal(typeof report.idle[key], "number", key);
  assert.deepEqual(report.routes.map((route) => [route.path, route.status]), [["/city/growth", 200], ["/deckbuilder", 200], ["/mode", 200], ["/playtime", 200]]);
  assert.deepEqual(Object.keys(report.warnings).filter((line) => /\.bad|couldn't be read|wasn't the right shape|damaged/.test(line)), []);
  assert.ok(report.routes.every((route) => route.bytes > 0 && route.cpuMs >= 0));
});
