import { fork } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { Agent, createServer, request } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dayMs, places } from "../week/house.mjs";
import { servePages } from "../week/pages.mjs";
import { settings, tokens } from "../week/settings.mjs";
import { tellStory } from "../week/story.mjs";

export const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const folders = ["data/location", "deals", "expiry", "memory/inbox", "brain/notes", "chores/requests", "chores/results", "spotify", "google", "projector", "decisions", "var/log/wifi-watchdog", "var/lib/home-hub/scout"];

export function readAsked(argv) {
  return Object.fromEntries(argv.map((one) => /^--([a-z-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
}

export function refuse(why) {
  process.stderr.write(`${why}\n`);
  process.exit(2);
}

export function checkHere(needs = []) {
  if (process.platform !== "linux") refuse("it runs on Linux only: anywhere else the hub's own folders wouldn't be the made-up ones");
  if (existsSync(join(repo, "api/.env")) || existsSync("/etc/home-hub") || existsSync(join(homedir(), "docker/api/.env"))) refuse("this looks like the real server, so it won't run here");
  for (const [file, how] of [["api/dist/server.js", "build the API first: npx tsc in api/"], ...needs]) if (!existsSync(join(repo, file))) refuse(how);
}

export function middle(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = Math.floor(sorted.length / 2);
  return sorted.length === 0 ? null : sorted.length % 2 === 1 ? sorted[at] : (sorted[at - 1] + sorted[at]) / 2;
}
export const worst = (values) => (values.length === 0 ? null : Math.max(...values));
export const tenth = (value) => (value === null ? null : Math.round(value * 10) / 10);

const emptyFolder = () => {
  const root = mkdtempSync(join(tmpdir(), "measure-hub-"));
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true });
  return root;
};

export async function startHub({ now = Date.now(), root = emptyFolder(), env = {}, before = [], own = true } = {}) {
  const dist = (path) => import(pathToFileURL(join(repo, "api/dist", path)).href);
  const story = tellStory("spring", { ...(await dist("modules/rtt/clock.js")) });
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true });
  const put = (path, value) => existsSync(join(root, path)) || writeFileSync(join(root, path), typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
  const signedInAt = new Date(now - 30 * dayMs).toISOString();
  put("google/tokens.json", { accounts: [{ id: "a", label: null, refreshToken: "week-google-refresh-token", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], signedInAt, refreshedAt: null }] });
  put("spotify/tokens.json", { refreshToken: "week-spotify-refresh-token", scopes: ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing"], signedInAt, refreshedAt: null });
  put("data/location/places.json", { places });
  put("expiry/items.json", { items: [] });
  put("brain/README.md", "# The made-up brain\n");
  const house = { events: story.events, rain: story.rain, frost: story.frost, commits: story.commits, phil: story.phil, down: [], internet: true, music: null, gaming: null, print: null };
  const child = fork(join(repo, "lab/week/hub.mjs"), {
    env: { ...settings, ...env, PATH: process.env.PATH, WEEK_PLAN: JSON.stringify({ now, root, api: join(repo, "api"), house }) },
    execArgv: ["--expose-gc", "--no-warnings", ...before.map((file) => `--import=${pathToFileURL(file).href}`)],
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    cwd: join(repo, "api"),
  });
  const logged = { lines: 0, bytes: 0 };
  child.stdout.on("data", (chunk) => {
    logged.bytes += chunk.length;
    for (const byte of chunk) if (byte === 10) logged.lines += 1;
  });
  let words = "";
  child.stderr.on("data", (chunk) => (words = (words + chunk).slice(-4000)));
  const waiting = new Map();
  let asks = 0;
  const { port } = await new Promise((done, fail) => {
    child.on("message", (message) => {
      if (message.ready) return done(message);
      const one = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.failed) one?.fail(new Error(message.failed));
      else one?.done(message.done);
    });
    child.once("exit", (code) => {
      const why = new Error(`the hub stopped (${code}): ${words}`);
      for (const one of waiting.values()) one.fail(why);
      fail(why);
    });
  });
  const tell = (what, rest = {}) => new Promise((done, fail) => {
    asks += 1;
    waiting.set(asks, { done, fail });
    child.send({ id: asks, what, ...rest });
  });
  const ask = (method, path, headers = {}, body) => new Promise((done) => {
    const text = body === undefined ? undefined : JSON.stringify(body);
    const call = request({ host: "127.0.0.1", port, method, path, headers: { ...headers, ...(text === undefined ? {} : { "content-type": "application/json", "content-length": Buffer.byteLength(text) }) } }, (answer) => {
      const chunks = [];
      answer.on("data", (chunk) => chunks.push(chunk));
      answer.on("end", () => {
        const said = Buffer.concat(chunks);
        let json = null;
        try {
          json = JSON.parse(said.toString("utf8"));
        } catch {
          json = null;
        }
        done({ status: answer.statusCode, json, bytes: said.length, cookies: answer.headers["set-cookie"] ?? [] });
      });
    });
    call.on("error", () => done({ status: 0, json: null, bytes: 0, cookies: [] }));
    if (text !== undefined) call.write(text);
    call.end();
  });
  const got = await ask("POST", "/auth/login", {}, { token: tokens.hub });
  const session = /hub_session=([^;]+)/.exec(got.cookies.join(";"))?.[1];
  if (session === undefined) throw new Error(`the phone couldn't log in (${got.status})`);
  return {
    root,
    port,
    session,
    child,
    logged,
    tell,
    ask,
    asHub: { authorization: `Bearer ${tokens.hub}` },
    asJarvis: { authorization: `Bearer ${tokens.jarvis}` },
    asWall: { cookie: `wall_token=${tokens.wall}` },
    phone: (method, path, body) => ask(method, path, { cookie: `hub_session=${session}` }, body),
    async stop() {
      const gone = new Promise((done) => child.once("exit", done));
      child.kill("SIGKILL");
      await gone;
      if (own) rmSync(root, { recursive: true, force: true });
    },
  };
}

export async function startPages(hub) {
  const { hubFile, hubPolicy } = await import(pathToFileURL(join(repo, "api/dist/modules/lab/rehearse.js")).href);
  return servePages({ root: join(repo, "hub"), policy: hubPolicy(readFileSync(join(repo, "caddy/Caddyfile"), "utf8")), hubFile, apiPort: hub.port });
}

export async function between(port, headers, seen = () => undefined) {
  const agent = new Agent({ keepAlive: true });
  const server = createServer((from, to) => {
    const at = performance.now();
    const up = request({ host: "127.0.0.1", port, method: from.method, path: from.url, agent, headers: { ...from.headers, ...headers } }, (answer) => {
      to.writeHead(answer.statusCode, answer.headers);
      answer.pipe(to);
      answer.on("end", () => seen({ at, took: performance.now() - at, method: from.method, path: from.url.split("?")[0], status: answer.statusCode }));
    });
    up.on("error", () => to.destroy());
    to.on("close", () => up.destroy());
    from.pipe(up);
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { port: server.address().port, close: () => (agent.destroy(), server.closeAllConnections(), server.close()) };
}
