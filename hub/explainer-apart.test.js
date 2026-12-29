// @ts-check
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";
import { source } from "./forge-rig.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const folder = realpathSync(mkdtempSync(join(tmpdir(), "explainer-apart-")));
after(() => rmSync(folder, { recursive: true }));
const dist = join(folder, "dist");
mkdirSync(dist);
const { scripts } = JSON.parse(source("./package.json"));
execFileSync("sh", ["-c", scripts.postbuild.replaceAll("dist/", `${dist}/`)], { cwd: here, env: { ...process.env, PATH: `${join(here, "node_modules", ".bin")}:${process.env.PATH}` } });

const held = (/** @type {string} */ reads) => ["--permission", `--allow-fs-read=${reads}`, "--max-old-space-size=384"];
/** @param {string} file @param {string} input @param {string[]} [more] */
const alone = (file, input, more = [], reads = dist) => spawnSync(process.execPath, [...held(reads), file, ...more], { input, env: {}, cwd: "/", encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
/** @param {string} input @param {string[]} [more] @returns {any} */
const sent = (input, more = []) => {
  const { status, stdout, stderr } = alone(join(dist, "film-apart.js"), input, more);
  assert.deepEqual([status, stderr], [0, ""]);
  return JSON.parse(stdout);
};
/** @param {any} film @param {string[]} [more] */
const checked = (film, more = []) => sent(JSON.stringify({ film }), more);

/** @param {any} film */
function commanded(film) {
  const file = join(folder, "film.json");
  writeFileSync(file, JSON.stringify(film));
  const { stdout } = spawnSync(process.execPath, [join(here, "explainer-check.mjs"), file, "--stills", join(folder, "stills")], { encoding: "utf8" });
  const lines = stdout.trimEnd().split("\n");
  const after = (/** @type {string} */ start) => lines.filter((line) => line.startsWith(start)).map((line) => line.slice(start.length));
  const sheets = lines.filter((line) => /sheet-\d+\.png, two across: /.test(line)).map((line) => {
    const [name = "", moments = ""] = line.split(", two across: ");
    return { png: readFileSync(name).toString("base64"), moments: moments.split("; ") };
  });
  const wrong = after("LOOK: ").map((line) => {
    const at = line.indexOf(": ");
    return { moment: line.slice(0, at), words: line.slice(at + 2) };
  });
  return { title: lines.find((line) => /^'.*': \d+ moments, \d+ seconds\.$/.test(line)), say: lines.filter((line) => /^ {2}(run '| {2}\S+ (goes from|stays at))/.test(line)).map((line) => line.slice(2)), wrong, notes: after("NOTE: "), sheets, problem: after("WRONG: ")[0] };
}

const moment = (/** @type {string} */ id, more = {}) => ({ id, title: "Example", say: "One part turns the other.", look: "technical", view: { on: ["everything"], from: [-80, 60] }, ...more });
const film = (/** @type {string} */ ready, /** @type {any[]} */ moments, more = {}) => ({ v: 1, name: "Example film", from: { ready }, moments, ...more });
const good = film("escapement", [...Array.from({ length: 5 }, (_, k) => moment(`m${k}`)), moment("ticks", { run: { name: "tick", to: 2 }, labels: [{ on: "anchor", text: "Anchor", at: [0, 34, 6] }] }), moment("last", { look: "real" })], { runs: [{ name: "tick" }] });
const ball = { kind: "sphere", r: 100 };
const part = (/** @type {string} */ id, /** @type {any} */ shape, more = {}) => ({ id, name: `Example ${id}`, colour: "grey", at: [0, 0, 0], turn: [0, 0, 0], shape, does: "", ...more });
const drawn = (/** @type {any[]} */ parts) => ({ design: { v: 1, sizes: [], gap: 0.3, links: [], joints: [], drive: [], back: false, ends: "runs", note: "", sure: "mine", parts } });

test("a good film gets the same words, the same pictures and the same times from the program that runs apart as from the command", () => {
  const [apart, command] = [checked(good), commanded(good)];
  assert.deepEqual([apart.ok, apart.wrong, apart.notes], [true, [], []]);
  assert.equal(`'Example film': ${apart.moments} moments, ${apart.seconds} seconds.`, command.title);
  assert.deepEqual(apart.say, command.say);
  assert.match(apart.say.join("\n"), /^run 'tick': goes to \d[\s\S]*anchor-turn goes from 4 to 4, by way of -4 and 4/);
  assert.deepEqual(apart.stills, command.sheets);
  assert.deepEqual(apart.stills.map((/** @type {any} */ one) => one.moments), [["m0", "m1", "m2", "m3", "m4", "ticks (1 Anchor)"], ["last"]]);
  const all = Buffer.from(apart.stills[0].png, "base64");
  assert.deepEqual([all.readUInt32BE(16), all.readUInt32BE(20)], [1286, 957]);
  assert.ok(apart.stills.reduce((/** @type {number} */ sum, /** @type {any} */ one) => sum + one.png.length, 0) < 1024 * 1024, "small enough to send on");
});

test("a film with things wrong in it gets every one the command points at, and what's only worth knowing apart from them", () => {
  const poor = film("ratchet", [moment("a", { arrows: [{ on: "wheel", push: [900, 0, 0] }] }), moment("b", { view: { on: ["everything"], from: [160, -5] }, run: { name: "run", to: 2 } })], { runs: [{ name: "run" }] });
  const [apart, command] = [checked(poor), commanded(poor)];
  assert.ok(apart.wrong.length > 0 && apart.wrong.every((/** @type {any} */ one) => one.moment !== "" && one.words !== ""));
  assert.deepEqual([apart.wrong, apart.notes, apart.say], [command.wrong, command.notes, command.say]);
  assert.match(apart.notes.join("\n"), /^b: 'run' is asked to run to 2, and it stops at .* That's right if it's meant to be stuck\.$/);
});

test("a part that comes out as nothing is one of the things that are wrong", () => {
  const gone = part("gone", { kind: "cut", of: [{ kind: "box", size: [5, 5, 5] }, { kind: "box", size: [50, 50, 50], at: [0, 0, -5] }] });
  const { ok, wrong } = checked({ ...film("gears", [moment("a")]), from: drawn([gone, part("ball", ball)]) });
  assert.deepEqual([ok, wrong], [true, [{ moment: "", words: "Example gone came out as nothing: what's cut away is all of it." }]]);
});

test("a film the reader refuses, a file that isn't one and nothing at all are each answered with a sentence", () => {
  const moon = film("gears", [moment("a")], { stage: "moon" });
  const refused = checked(moon);
  assert.deepEqual(refused, { ok: false, problem: commanded(moon).problem });
  assert.match(refused.problem, /^'stage' is 'moon'/);
  for (const junk of ["", "{", "null", "[1, 2", "\u0000\u0001", "<html>"]) assert.deepEqual(sent(junk), { ok: false, problem: "What came isn't one whole JSON file, so there's no film to check." }, junk);
  for (const none of ["{}", "[]", "7"]) assert.deepEqual(sent(none), { ok: false, problem: "There's no 'film' in what came, so there's nothing to check." }, none);
  for (const odd of [null, 7, "film", [], { v: 1 }, { toString: 1 }, { __proto__: null, moments: {} }]) {
    const { ok, problem } = checked(odd);
    assert.deepEqual([ok, typeof problem], [false, "string"], JSON.stringify(odd));
  }
  assert.deepEqual(sent(JSON.stringify({ film: good, more: "x".repeat(1024 * 1024) })), { ok: false, problem: "It's too big: an explanation can be 160 KB." });
});

test("a film that asks for too much is stopped, and told which part of it was too much", () => {
  const row = (/** @type {any} */ of, /** @type {number} */ count, /** @type {number[]} */ step) => ({ kind: "repeat", of, count, step });
  const from = drawn([part("many", row(ball, 200, [1.3, 0.7, 0.4])), part("more", row(ball, 200, [1.3, 0.7, 0.4]))]);
  assert.match(checked({ ...good, from, runs: [], moments: [moment("a")] }, ["0.02"]).problem, /^Making the shapes takes too long: /);
  assert.match(checked(film("planetary", [moment("a", { run: { name: "round", to: 1 } })], { runs: [{ name: "round" }] }), ["0.02"]).problem, /^Working out 'round' takes too long\. One run gets 45 seconds here and all of them together 60, /);
  const tubes = Array.from({ length: 36 }, (_, k) => part(`t${k}`, { kind: "cut", of: [{ kind: "cylinder", r: 15 + k * 5, h: 20 }, { kind: "cylinder", r: 11 + k * 5, h: 30, at: [0, 0, -5] }] }));
  const sprung = tubes.map((one, k) => ({ id: `${one.id}-turn`, part: one.id, on: null, kind: "turn", at: [0, 0, 0], axis: "z", min: null, max: null, spring: k === 0 ? "none" : "more", free: false }));
  const design = { ...drawn(tubes).design, joints: sprung, drive: [{ joint: "t0-turn", by: "hand", from: 0, to: 360, rpm: 10 }] };
  const began = performance.now();
  assert.match(checked({ ...good, from: { design }, runs: [{ name: "spin" }], moments: [moment("a", { run: { name: "spin", to: 1 } })] }, ["0.05"]).problem, /^Working out 'spin' takes too long\./, "stopped inside one step of a run, when a step is that slow");
  assert.ok(performance.now() - began < 60_000);
  const room = drawn([part("many", row(row(row({ kind: "sphere", r: 20 }, 9, [42, 0, 0]), 10, [0, 42, 0]), 10, [0, 0, 42]))]);
  assert.match(checked({ ...good, from: room, runs: [], moments: [moment("a")] }).problem, /^Working this film out takes more memory than there is for it\./);
});

test("being paused while somebody's talking to him isn't counted as time a film takes", async () => {
  const child = spawn(process.execPath, [...held(dist), join(dist, "film-apart.js"), "0.06"], { env: {}, cwd: "/", stdio: ["pipe", "pipe", "inherit"] });
  let said = "";
  child.stdout.setEncoding("utf8").on("data", (text) => (said += text));
  const over = new Promise((done) => child.on("close", done));
  child.stdin.end(JSON.stringify({ film: good }));
  for (let k = 0; k < 4; k += 1) {
    await new Promise((done) => setTimeout(done, 250));
    child.kill("SIGSTOP");
    await new Promise((done) => setTimeout(done, 1600));
    child.kill("SIGCONT");
  }
  assert.equal(await over, 0);
  assert.deepEqual([JSON.parse(said).ok, JSON.parse(said).moments], [true, good.moments.length], said.slice(0, 400));
});

test("a copy of a built-in film uses the moves that were already worked out for it, as the phone does", () => {
  const lock = JSON.parse(source("./explainer/lock.json"));
  const { ok, moments, say } = checked(lock, ["0.4"]);
  assert.deepEqual([ok, moments], [true, lock.moments.length]);
  assert.match(say.join("\n"), /^run 'right': goes to 2\n/);
});

test("run the way the hub runs it, it can read its own folder and nothing else, write nothing, start nothing and reach nobody", () => {
  const probe = join(dist, "probe.mjs");
  writeFileSync(probe, `
    import { spawnSync } from "node:child_process";
    import { readFileSync, writeFileSync } from "node:fs";
    import { connect } from "node:net";
    import { Worker } from "node:worker_threads";
    const tried = {};
    const attempt = async (name, work) => { try { await work(); tried[name] = "let"; } catch (error) { tried[name] = error.cause?.code ?? error.code; } };
    await attempt("own", () => readFileSync(new URL("film-apart.js", import.meta.url)));
    await attempt("read", () => readFileSync(${JSON.stringify(join(here, "package.json"))}));
    await attempt("write", () => writeFileSync(new URL("new.txt", import.meta.url), ""));
    await attempt("start", () => spawnSync("true"));
    await attempt("worker", () => new Worker("", { eval: true }));
    await attempt("reach", () => new Promise((done, no) => connect(9, "127.0.0.1").on("connect", done).on("error", no)));
    console.log(JSON.stringify(tried));
  `);
  const denied = "ERR_ACCESS_DENIED";
  assert.deepEqual(JSON.parse(alone(probe, "").stdout), { own: "let", read: denied, write: denied, start: denied, worker: denied, reach: denied });
  const apart = join(folder, "apart");
  mkdirSync(apart);
  copyFileSync(join(dist, "film-apart.js"), join(apart, "film-apart.js"));
  const { status, stdout } = alone(join(apart, "film-apart.js"), JSON.stringify({ film: good }), [], apart);
  assert.deepEqual([status, JSON.parse(stdout)], [0, { ok: false, problem: "The shape engine didn't start, so nothing was checked. The hub's pages may need building again: bash host/hub-build.sh" }]);
});
