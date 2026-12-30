import { fork } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { servePages } from "../week/pages.mjs";
import { settings, tokens } from "../week/settings.mjs";
import { isMadeUp, makeData, markFile, repo, whyNotHere } from "./data.mjs";

const here = dirname(fileURLToPath(import.meta.url));
export { tokens };
export const measured = {
  ...settings,
  DEALS: "on",
  DEALS_SEEN: "disk",
  DEALS_AI: "off",
  EBAY_ENVIRONMENT: "production",
  EBAY_CLIENT_ID: "lab-ebay-client-id",
  EBAY_CLIENT_SECRET: "lab-ebay-client-secret",
  DOG_LOG: "on",
  CHORES: "on",
  GMAIL: "on",
  EMAIL_READER: "on",
  MODEL_DESIGN: "on",
  CANVAS: "on",
  CANVAS_PAGES: "on",
  DECKBUILDER: "on",
  DECKBUILDER_TOKEN: "week-deckbuilder-token-not-real-0000000000",
  FILAMENT: "on",
  WORKSHOP: "on",
  FORGE_IDEAS: "on",
  ROOM_TWIN: "on",
  DEALS_PAGE: "on",
  PARTS_DEALS: "on",
  DECK: "on",
  DRIVE_MODE: "on",
  EXPLAIN: "on",
  EXPLORER: "on",
  MODELS: "on",
  MISSION: "on",
  NFC: "on",
  PARTY: "on",
  PROJECTS: "example/home-hub,example/robot,example/deckbuilder",
  PROJECTS_BRAIN: "on",
  PROJECTS_GITHUB_TOKEN: "github_pat_test_projects_0123456789ab",
  TEACH: "on",
  TEACH_REPO: "example/home-hub",
  UPDATE_WATCH: "on",
  BACKUP_EXPECTED: "on",
  BACKUP_DRILL: "on",
  WAND: "on",
  WALL_SURFACES: "on",
  JARVIS_LIGHT: "on",
  LOCKDOWN_SUGGEST: "on",
};
export const heapMostMb = 512;

const nowOf = (root) => Date.parse(JSON.parse(readFileSync(join(root, markFile), "utf8")).now);

export async function startHub({ root, now = nowOf(root), env = {}, house = {}, cores = null, heapMb = heapMostMb, prof = null, api = join(repo, "api") }) {
  const plan = { now, root, api, house: { phil: [{ from: 0, place: "home", awake: true }], ...house } };
  const execArgv = ["--expose-gc", "--no-warnings", `--max-old-space-size=${heapMb}`, "--import", pathToFileURL(join(here, "counts.mjs")).href, ...(prof === null ? [] : ["--cpu-prof", `--cpu-prof-dir=${prof}`])];
  const week = join(here, "../week/hub.mjs");
  const options = { env: { ...measured, ...env, PATH: process.env.PATH, WEEK_PLAN: JSON.stringify(plan) }, stdio: ["ignore", "pipe", "pipe", "ipc"], cwd: api };
  const began = performance.now();
  const child = cores === null ? fork(week, { ...options, execArgv }) : fork(week, { ...options, execPath: "taskset", execArgv: ["-c", cores, process.execPath, ...execArgv] });
  const hub = { child, root, port: null, startMs: null, logs: {}, errors: "" };
  const waiting = new Map();
  let left = "";
  child.stdout.on("data", (chunk) => {
    const lines = (left + chunk).split("\n");
    left = lines.pop();
    for (const line of lines) {
      if (!/"level":(40|50|60)/.test(line)) continue;
      const { level, msg, err } = JSON.parse(line);
      const key = `${level} ${err === undefined ? "" : `${err.type}: ${err.message} · `}${msg}`.slice(0, 240);
      hub.logs[key] = (hub.logs[key] ?? 0) + 1;
    }
  });
  child.stderr.on("data", (chunk) => (hub.errors = (hub.errors + chunk).slice(-4000)));
  let asks = 0;
  hub.ask = (what, rest = {}) => new Promise((done, refuse) => {
    asks += 1;
    waiting.set(asks, { done, refuse });
    child.send({ id: asks, what, ...rest });
  });
  await new Promise((done, refuse) => {
    child.on("message", (message) => {
      if (message.ready) {
        hub.port = message.port;
        hub.startMs = performance.now() - began;
        return done();
      }
      const one = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.failed) one?.refuse(new Error(message.failed));
      else one?.done(message.done);
    });
    child.once("exit", (code) => {
      refuse(new Error(`the hub didn't start (${code}): ${hub.errors}`));
      for (const one of waiting.values()) one.refuse(new Error(`the hub stopped (${code}): ${hub.errors}`));
    });
  });
  hub.stop = () => new Promise((done) => {
    child.once("exit", done);
    child.send({ id: 0, what: "stop" });
  });
  hub.signIn = async () => {
    const reply = await fetch(`http://127.0.0.1:${hub.port}/auth/login`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: tokens.hub }) });
    return /hub_session=([^;]+)/.exec(reply.headers.getSetCookie().join(";"))?.[1] ?? null;
  };
  hub.get = async (path, who = { authorization: `Bearer ${tokens.hub}` }, method = "GET", body = undefined) => {
    const reply = await fetch(`http://127.0.0.1:${hub.port}${path}`, { method, headers: { ...who, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    return { status: reply.status, body: Buffer.from(await reply.arrayBuffer()) };
  };
  return hub;
}

export async function startPages(hub, of = repo) {
  const { hubFile, hubPolicy } = await import(pathToFileURL(join(repo, "api/dist/modules/lab/rehearse.js")).href);
  const policy = hubPolicy(readFileSync(join(of, "caddy/Caddyfile"), "utf8"));
  return servePages({ root: join(of, "hub"), policy, hubFile, apiPort: hub.port });
}

const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const why = whyNotHere();
  if (why !== null) {
    process.stderr.write(`the hub on made-up data: ${why}\n`);
    process.exit(2);
  }
  const root = asked.data === undefined ? mkdtempSync(join(tmpdir(), "measure-")) : resolve(asked.data);
  if (!isMadeUp(root)) await makeData({ out: root, tokens });
  const hub = await startHub({ root, ...(asked.api === undefined ? {} : { api: resolve(asked.api) }) });
  await hub.ask("run");
  const pages = await startPages(hub, asked.pages === undefined ? repo : resolve(asked.pages));
  const session = await hub.signIn();
  const facts = { pages: pages.origin, api: `http://127.0.0.1:${hub.port}`, session, token: tokens.hub, wall: tokens.wall, jarvis: tokens.jarvis, data: root, pid: process.pid };
  if (asked.facts !== undefined) writeFileSync(resolve(asked.facts), `${JSON.stringify(facts)}\n`);
  process.stdout.write(`${JSON.stringify(facts)}\n`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => void hub.stop().then(() => process.exit(0)));
}
