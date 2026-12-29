import { fork } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { openBrowser } from "./browser.mjs";
import { checkMoment, checkSent, checkShape, checkWeek } from "./checks.mjs";
import { createHouse, dayMs, minuteMs, places } from "./house.mjs";
import { servePages } from "./pages.mjs";
import { settings, tokens } from "./settings.mjs";
import { fixesDue, phoneHeaders, tellStory, whereIs } from "./story.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
const say = (line) => process.stdout.write(`${line}\n`);
const stop = (why) => {
  process.stderr.write(`the week: ${why}\n`);
  process.exit(2);
};

if (process.platform !== "linux") stop("it runs on Linux only: anywhere else the hub's own folders wouldn't be the made-up ones");
if (existsSync(join(repo, "api/.env")) || existsSync("/etc/home-hub") || existsSync(join(homedir(), "docker/api/.env"))) stop("this looks like the real server, so it won't run here");
if (!existsSync(join(repo, "api/dist/server.js"))) stop("build the API first: npx tsc in api/");
const pictures = asked.pictures !== "off";
if (pictures && !existsSync(join(repo, "hub/dist/wall-look-view.js"))) stop("build the pages first: npm run build in hub/");

const dist = (path) => import(pathToFileURL(join(repo, "api/dist", path)).href);
const kit = { ...(await dist("modules/rtt/clock.js")), ...(await dist("modules/rtt/stand-in.js")), fixtureFor: () => null };
const { hubFile, hubPolicy } = await dist("modules/lab/rehearse.js");
const story = tellStory(asked.week ?? "spring", kit);
const from = asked.from === undefined ? story.start : Date.parse(asked.from);
const until = asked.until === undefined ? story.end : Date.parse(asked.until);
if (asked.out === "" || asked.out === "on") stop("say which folder after --out=");
const out = resolve(asked.out ?? join(tmpdir(), `week-${story.name}`));
const ours = () => {
  try {
    return typeof JSON.parse(readFileSync(join(out, "report.json"), "utf8")).week === "string" && readdirSync(out).every((one) => ["report.json", "moments", "hub.log", "hub-warnings.log", "hub-stderr.log"].includes(one));
  } catch {
    return false;
  }
};
if (existsSync(out)) {
  if (readdirSync(out).length > 0 && !ours()) stop(`${out} has something else in it, so it's left alone: name a new folder`);
  rmSync(out, { recursive: true, force: true });
}
mkdirSync(join(out, "moments"), { recursive: true });
writeFileSync(join(out, "report.json"), `${JSON.stringify({ week: story.name })}\n`);
const root = mkdtempSync(join(tmpdir(), "week-hub-"));
for (const folder of ["data/location", "deals", "expiry", "memory/inbox", "brain/notes", "chores/requests", "chores/results", "spotify", "google", "projector", "decisions", "var/log/wifi-watchdog", "var/lib/home-hub/scout"]) mkdirSync(join(root, folder), { recursive: true });
const put = (path, value) => writeFileSync(join(root, path), typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`);
const before = new Date(from - 30 * dayMs).toISOString();
put("google/tokens.json", { accounts: [{ id: "a", label: null, refreshToken: "week-google-refresh-token", scopes: ["https://www.googleapis.com/auth/calendar.readonly"], signedInAt: before, refreshedAt: null }] });
put("spotify/tokens.json", { refreshToken: "week-spotify-refresh-token", scopes: ["user-read-playback-state", "user-modify-playback-state", "user-read-currently-playing"], signedInAt: before, refreshedAt: null });
put("data/location/places.json", { places });
put("expiry/items.json", { items: [] });
put("brain/README.md", "# The made-up brain\n");

let houseNow = { events: story.events, rain: story.rain, frost: story.frost, commits: story.commits, phil: story.phil, down: [], internet: true, music: null, gaming: null, print: null };
const truthHouse = createHouse(kit);
truthHouse.set(houseNow);
const report = { week: story.name, from: new Date(from).toISOString(), until: new Date(until).toISOString(), faults: [], sent: [], acts: [], memory: [], moments: [], opened: [], crashes: [], logs: {} };
const fault = (at, where, what) => {
  report.faults.push({ at: new Date(at).toISOString(), where, what });
  if (asked.quiet === undefined) say(`  ! ${where}: ${what}`);
};

let hub = null;
let nextAsk = 0;
async function startHub(startAt) {
  const env = { ...settings, PATH: process.env.PATH, WEEK_PLAN: JSON.stringify({ now: startAt, root, api: join(repo, "api"), house: houseNow }) };
  const child = fork(join(here, "hub.mjs"), { env, execArgv: ["--expose-gc", "--no-warnings"], stdio: ["ignore", "pipe", "pipe", "ipc"], cwd: join(repo, "api") });
  const waiting = new Map();
  const mine = { child, port: null, gone: false };
  let left = "";
  child.stdout.on("data", (chunk) => {
    const lines = (left + chunk).split("\n");
    left = lines.pop();
    if (asked["all-logs"] !== undefined) appendFileSync(join(out, "hub.log"), lines.map((line) => `${line}\n`).join(""));
    for (const line of lines) {
      if (!/"level":(40|50|60)/.test(line)) continue;
      appendFileSync(join(out, "hub-warnings.log"), `${line}\n`);
      try {
        const { level, msg, err } = JSON.parse(line);
        const key = `${level} ${err === undefined ? "" : `${err.type}: ${err.message} · `}${msg}`.slice(0, 200);
        report.logs[key] = (report.logs[key] ?? 0) + 1;
      } catch {
        continue;
      }
    }
  });
  child.stderr.on("data", (chunk) => appendFileSync(join(out, "hub-stderr.log"), chunk));
  child.on("exit", (code) => {
    mine.gone = true;
    for (const one of waiting.values()) one.refuse(new Error(`the hub stopped (${code})`));
    if (hub !== mine || mine.stopping) return;
    report.crashes.push({ at: new Date(now).toISOString(), code });
    writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 1)}\n`);
  });
  const ready = new Promise((done, refuse) => {
    child.on("message", (message) => {
      if (message.ready) return done(message);
      const one = waiting.get(message.id);
      waiting.delete(message.id);
      if (message.failed) one?.refuse(new Error(message.failed));
      else one?.done(message.done);
    });
    child.once("exit", (code) => refuse(new Error(`the hub didn't start (${code}): see ${join(out, "hub-stderr.log")}`)));
  });
  mine.ask = (what, rest = {}) => new Promise((done, refuse) => {
    nextAsk += 1;
    waiting.set(nextAsk, { done, refuse });
    child.send({ id: nextAsk, what, ...rest });
  });
  const said = await ready;
  mine.port = said.port;
  hub = mine;
  return said.now;
}

const ask = (method, path, headers, body) => new Promise((done) => {
  const text = body === undefined ? undefined : JSON.stringify(body);
  const call = request({ host: "127.0.0.1", port: hub.port, method, path, headers: { ...headers, ...(text === undefined ? {} : { "content-type": "application/json", "content-length": Buffer.byteLength(text) }) } }, (answer) => {
    const chunks = [];
    answer.on("data", (chunk) => chunks.push(chunk));
    answer.on("end", () => {
      const said = Buffer.concat(chunks).toString("utf8");
      let json = null;
      try {
        json = JSON.parse(said);
      } catch {
        json = said;
      }
      done({ status: answer.statusCode, json, cookies: answer.headers["set-cookie"] ?? [] });
    });
  });
  call.on("error", () => done({ status: 0, json: null, cookies: [] }));
  if (text !== undefined) call.write(text);
  call.end();
});

let now = await startHub(from);
say(`the hub is up at ${new Date(now).toISOString()}, on made-up data in ${root}`);
let session = null;
const signIn = async () => {
  const got = await ask("POST", "/auth/login", {}, { token: tokens.hub });
  session = /hub_session=([^;]+)/.exec(got.cookies.join(";"))?.[1] ?? null;
  if (session === null) stop(`the phone couldn't log in (${got.status})`);
};
await signIn();
const phone = (method, path, body) => ask(method, path, { cookie: `hub_session=${session}` }, body);
const lockedNow = async () => (await phone("GET", "/lockdown")).json?.locked === true;
const shutIn = async () => !houseNow.internet || (await lockedNow());
const pin = "246810";
await phone("POST", "/lockdown/pin", { pin });

const policy = hubPolicy(readFileSync(join(repo, "caddy/Caddyfile"), "utf8"));
const server = await servePages({ root: join(repo, "hub"), policy, hubFile, apiPort: hub.port });
const browser = pictures ? await openBrowser() : null;
const wallCookies = { wall_token: tokens.wall };
const wall = browser === null ? null : await browser.newPage({ width: 1280, height: 720, cookies: wallCookies, now, still: true, origin: server.origin });
if (wall !== null) {
  await wall.go(`${server.origin}/wall.html`);
  await new Promise((done) => setTimeout(done, 1500));
}

const kitFor = {
  phone,
  house: async (patch) => {
    houseNow = { ...houseNow, ...patch };
    truthHouse.set(patch);
    await hub.ask("house", { patch });
  },
  disk: (full) => hub.ask("disk", { full }),
  wifi: async (up) => void (server.state.away = !up),
  async restart(awayMs = 20_000) {
    const was = hub;
    was.stopping = true;
    await noteLook();
    was.child.kill("SIGKILL");
    now = await startHub(now + awayMs);
    server.state.apiPort = hub.port;
    return { status: 200 };
  },
  async unlock() {
    const got = await phone("POST", "/lockdown/undo/ask");
    return phone("POST", "/lockdown/undo", { challenge: got.json?.challenge, pin });
  },
};

async function noteLook() {
  const look = await hub.ask("look");
  for (const one of look.sent) report.sent.push({ ...one, at: new Date(one.at).toISOString() });
  for (const one of look.faults) fault(one.at, `hub ${one.kind}`, one.what.split("\n").slice(0, 4).join(" | "));
  report.asked = look.asked;
  report.missed = look.missed;
  if (look.reached.length > 0) fault(now, "hub", `tried to reach ${[...new Set(look.reached)].join(", ")} without fetch`);
  return look;
}

const stepMs = Number(asked.step ?? 10_000);
let sentFixes = from;
async function goTo(to) {
  while (now < to) {
    const next = Math.min(to, now + (wall === null ? minuteMs : stepMs));
    const both = [hub.ask("advance", { to: next })];
    if (wall !== null) both.push(wall.run(`__week.advance(${next}, ${Math.floor(next / minuteMs) !== Math.floor(now / minuteMs)})`));
    await Promise.all(both);
    now = next;
    if (now - sentFixes >= 5 * minuteMs) {
      const list = fixesDue(story.phil, sentFixes, now);
      sentFixes = now;
      if (list.length > 0 && !server.state.away) {
        const { status } = await ask("POST", "/location/positions", phoneHeaders, list);
        if (!(status >= 200 && status < 300) && status !== 423) fault(now, "the phone's positions", `weren't taken (${status || "no answer"})`);
      }
    }
  }
}

const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
let shot = 0;
const lookMs = Number(asked.look ?? 1800);
async function lookAt(page, name, folder, where, moment) {
  const file = `${slug(name)}`;
  const text = await page.run("__week.text()");
  await page.picture(join(folder, `${file}.jpg`), writeFileSync);
  writeFileSync(join(folder, `${file}.txt`), `${text.join("\n")}\n`);
  for (const one of [...(await page.run("__week.seen()")), ...page.notes()]) fault(now, `${where} · ${moment.what}`, one);
  for (const one of checkMoment({ text, now, name, where, story, house: truthHouse, houseNow, server: server.state, clock: where === "wall" ? await page.run("__week.clock()") : null })) fault(now, `${where} ${name} · ${moment.clock} ${moment.what}`, one);
  shot += 1;
}
async function takeMoment(moment) {
  const folder = join(out, "moments", `${kit.londonDayOf(moment.at).slice(5)}-${moment.clock.replace(":", "")}-${slug(moment.what)}`);
  mkdirSync(folder, { recursive: true });
  const reads = {};
  const locked = await lockedNow();
  const guest = (await phone("GET", "/mode")).json?.mode === "guest";
  const shut = await shutIn();
  for (const [name, path] of [["wall", "/wall"], ["mode", "/mode"], ["trains", "/trains"], ["reminders", "/reminders"], ["calendar", "/calendar?days=2"], ["forecast", "/forecast"], ["location", "/location"], ["morning", "/morning"], ["leave", "/trains/leave"]]) {
    const got = await phone("GET", path);
    reads[name] = got.json;
    if (got.status !== 200 && !(got.status === 502 && shut)) fault(now, `GET ${path}`, `answered ${got.status}`);
    for (const one of checkShape(got.json)) fault(now, `GET ${path} · ${moment.what}`, one);
  }
  const truth = { now: new Date(now).toISOString(), london: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", dateStyle: "full", timeStyle: "short" }).format(now), phil: whereIs(story.phil, now), down: houseNow.down, internet: houseNow.internet, wifi: !server.state.away, raining: truthHouse.wetAt(now), song: truthHouse.playingAt(now), print: houseNow.print };
  writeFileSync(join(folder, "truth.json"), `${JSON.stringify({ truth, reads }, null, 1)}\n`);
  report.moments.push({ at: new Date(now).toISOString(), what: moment.what, folder });
  if (browser === null) return;
  await hub.ask("run");
  const began = Date.now();
  const at = () => now + (Date.now() - began);
  await wall.run("__week.live(), 0");
  await wait(lookMs);
  await wall.run("__week.loaded(8000)");
  await lookAt(wall, "wall as it stood", folder, "wall", moment);
  for (const one of moment.wall) {
    const { status } = await phone("POST", "/wall/page", { page: one, by: "words" });
    const keptOff = (status === 403 && guest) || (status === 423 && locked);
    report.opened.push({ at: new Date(now).toISOString(), page: one, status });
    if (status !== 200 && !keptOff) fault(now, `wall ${one} · ${moment.clock} ${moment.what}`, `opening the page answered ${status}`);
    await wait(lookMs + 900);
    await wall.run("__week.loaded(8000)");
    await lookAt(wall, `wall ${one}${status === 200 ? "" : " kept off"}`, folder, "wall", moment);
  }
  if (moment.wall.length > 0) await phone("POST", "/wall/page/back", { by: "words" });
  for (const one of moment.phone) {
    const page = await browser.newPage({ width: 390, height: 844, scale: 2, mobile: true, cookies: { hub_session: session }, now: at(), origin: server.origin });
    await page.go(`${server.origin}/#${one === "home" ? "" : one}`);
    await wait(lookMs);
    await page.run("__week.loaded(8000)");
    await lookAt(page, `phone ${one}`, folder, "phone", moment);
    await page.close();
  }
  await wall.run("__week.still()");
  now = (await hub.ask("hold")).now;
  await wall.run(`__week.advance(${now})`);
}

const todo = [...story.acts.map((one) => ({ ...one, kind: "act" })), ...story.moments.map((one) => ({ ...one, kind: "moment" }))].filter((one) => one.at >= from && one.at < until).sort((a, b) => a.at - b.at || (a.kind === "act" ? -1 : 1));
let memoryDay = "";
async function noteMemory() {
  const look = await noteLook();
  const size = (folder) => readdirSync(folder, { withFileTypes: true }).reduce((sum, one) => sum + (one.isDirectory() ? size(join(folder, one.name)) : statSync(join(folder, one.name)).size), 0);
  report.memory.push({ at: new Date(now).toISOString(), hub: { heapMb: look.heapMb, rssMb: look.rssMb, otherMb: look.otherMb, timers: look.timers }, wall: wall === null ? null : { ...(await wall.heap()), ...(await wall.run("__week.facts()")) }, dataBytes: size(join(root, "data")) });
}
const began = Date.now();
for (const one of todo) {
  if (one.at > now) await goTo(one.at);
  const day = kit.londonDayOf(now);
  if (day !== memoryDay) {
    memoryDay = day;
    await noteMemory();
    say(`${day} · ${Math.round((Date.now() - began) / 1000)} s in, ${report.faults.length} faults, ${shot} pictures, hub ${report.memory.at(-1).hub.heapMb} MB`);
  }
  if (one.kind === "moment") await takeMoment(one);
  else {
    const got = await one.run(kitFor);
    const status = got?.status;
    server.state.shut = await shutIn();
    report.acts.push({ at: new Date(now).toISOString(), what: one.what, status, said: status === undefined || status < 400 ? undefined : got.json });
    const good = one.expect ?? [200, 201, 204];
    if (status !== undefined && !good.includes(status)) fault(now, one.what, `answered ${status} ${JSON.stringify(got.json).slice(0, 200)}`);
  }
  writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 1)}\n`);
}
await goTo(until);
await noteMemory();
for (const one of checkSent(report.sent, story)) fault(Date.parse(one.at), "phone alerts", one.what);
for (const one of checkWeek(report)) fault(now, "the whole week", one);
for (const [what, count] of Object.entries(server.state.errors)) fault(now, "the hub's answers", `${what}, ${count} times`);
report.errors = server.state.errors;
report.tookSeconds = Math.round((Date.now() - began) / 1000);
writeFileSync(join(out, "report.json"), `${JSON.stringify(report, null, 1)}\n`);
await hub.ask("look").catch(() => undefined);
hub.stopping = true;
hub.child.kill("SIGKILL");
await browser?.close();
await server.close();
if (asked.keep === undefined) rmSync(root, { recursive: true, force: true });
if (Object.keys(report.missed ?? {}).length > 0) say(`nothing made up to answer: ${Object.keys(report.missed).join(", ")}`);
say(`done in ${report.tookSeconds} s: ${report.moments.length} moments, ${shot} pictures, ${report.faults.length} faults, ${report.crashes.length} crashes. ${join(out, "report.json")}`);
process.exit(report.faults.length === 0 ? 0 : 1);
