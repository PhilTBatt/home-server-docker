import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../page-check/cdp.mjs";
import { startsOf, tripsOf } from "./goes.mjs";
import { fromApi, fromReplies, hubRules, makeIdentity, newestFile, openHub, slow4g } from "./caddy.mjs";

const repo = join(dirname(fileURLToPath(import.meta.url)), "../..");
const quietMs = 1_500;
const stuckMs = 12_000;
const mostMs = 60_000;

function readArgs(argv) {
  const args = { hub: join(repo, "hub"), caddyfile: join(repo, "caddy/Caddyfile"), times: 1, compress: "off", fresh: "off", slow: 4, api: null, json: null, look: null, only: ["first", "second", "places", "none", "silent"] };
  for (const one of argv) {
    const [, name, value] = /^--(\w+)=(.*)$/.exec(one) ?? [];
    if (!(name in args)) throw new Error(`unknown option ${one}. One of: ${Object.keys(args).map((key) => `--${key}=`).join(" ")}`);
    args[name] = ["times", "slow"].includes(name) ? Number(value) : name === "only" ? value.split(",") : value;
  }
  return args;
}

function watchPage() {
  const seen = { app: null, last: 0 };
  Object.defineProperty(window, "__phone", { value: seen });
  const note = (records) => {
    const now = performance.now();
    const app = document.getElementById("dashboard");
    if (seen.app === null && app !== null && !app.hidden) seen.app = now;
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (target === null || target.closest("[hidden]") !== null) continue;
      seen.last = now;
      return;
    }
  };
  new MutationObserver(note).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
}

function stillWaiting() {
  return [...document.querySelectorAll("#dashboard .tab:not([hidden]), #message")].some((one) => one.checkVisibility() && /Loading(\.\.\.|\u2026)/.test(one.innerText));
}

function pageFacts() {
  const paint = performance.getEntriesByName("first-contentful-paint")[0];
  const page = performance.getEntriesByType("navigation")[0];
  const shown = [...document.querySelectorAll("#dashboard .tab:not([hidden]), .login:not([hidden]), #dashboard > .status-line, #home-status")].filter((one) => one.checkVisibility()).map((one) => one.innerText.trim()).filter(Boolean).join("\n");
  return {
    paint: paint?.startTime ?? null,
    app: window.__phone?.app ?? null,
    last: window.__phone?.last ?? null,
    now: performance.now(),
    html: page?.responseEnd ?? null,
    loaded: page?.loadEventStart || null,
    waiting: /Loading(\.\.\.|\u2026)/.test(shown),
    words: shown.slice(0, 700),
    files: performance.getEntriesByType("resource").map((one) => ({ path: new URL(one.name).pathname, from: one.startTime, to: one.responseEnd, blocks: one.renderBlockingStatus === "blocking" })),
  };
}

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function openPhone(browser, browserContextId, hub, slow) {
  const { connection } = browser;
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params, wait) => connection.send(method, params, sessionId, wait);
  const wrong = [];
  connection.on((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Runtime.exceptionThrown") wrong.push((message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text).slice(0, 300));
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") wrong.push(`${message.params.entry.text} ${message.params.entry.url ?? ""}`.slice(0, 300));
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2.625, mobile: true });
  await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });
  await send("Emulation.setCPUThrottlingRate", { rate: slow });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${watchPage})()` });
  const run = async (source, wait = 30_000) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: source, returnByValue: true, awaitPromise: true }, wait);
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const settled = async (from) => {
    const began = performance.now();
    while (performance.now() - began < mostMs) {
      await sleep(200);
      const facts = await run(`({ now: performance.now(), last: window.__phone?.last ?? 0, ready: document.readyState, waiting: (${stillWaiting})() })`).catch(() => null);
      const away = hub.line.refuse || hub.line.dead;
      const going = !away && hub.asked.some((one) => one.at >= from && one.over === null);
      const heard = Math.max(from, ...hub.asked.map((one) => one.over ?? one.at));
      const quietFor = Math.min(performance.now() - heard, (facts?.now ?? 0) - (facts?.last ?? 0));
      if (facts !== null && facts.ready === "complete" && !going && quietFor > (facts.waiting ? stuckMs : quietMs)) return true;
    }
    return false;
  };
  return { send, run, settled, wrong, close: () => connection.send("Target.closeTarget", { targetId }) };
}

async function measureOpen(browser, context, hub, args, { keep = false, look = null } = {}) {
  const phone = await openPhone(browser, context, hub, args.slow);
  const from = performance.now();
  const [asked, down] = [hub.asked.length, hub.line.down];
  await phone.send("Page.navigate", { url: "https://hub.home/" }, mostMs).catch(() => undefined);
  const quiet = await phone.settled(from);
  const facts = await phone.run(`(${pageFacts})()`);
  const requests = hub.asked.slice(asked);
  const files = requests.filter((one) => !one.path.startsWith("/api/"));
  const out = {
    paint: facts.paint,
    app: facts.app,
    full: facts.last,
    loaded: facts.loaded,
    quiet,
    requests: requests.length,
    files: files.length,
    unchanged: files.filter((one) => one.status === 304).length,
    api: requests.length - files.length,
    fileBytes: files.reduce((sum, one) => sum + one.bytes, 0),
    apiBytes: requests.filter((one) => one.path.startsWith("/api/")).reduce((sum, one) => sum + one.bytes, 0),
    lineBytes: hub.line.down - down,
    blocks: facts.files.filter((one) => one.blocks).map((one) => one.path),
    words: facts.words,
    waiting: facts.waiting,
    asked: requests.map((one) => ({ path: one.url, status: one.status, bytes: one.bytes, at: Math.round(one.at - from) })),
    timeline: facts.files,
    wrong: phone.wrong,
  };
  if (look !== null) {
    const { data } = await phone.send("Page.captureScreenshot", { format: "png" }, 30_000);
    writeFileSync(look, Buffer.from(data, "base64"));
  }
  if (!keep) await phone.close();
  return { out, phone };
}

async function measurePlaces(phone, hub) {
  const places = await phone.run(`[...document.querySelectorAll("#places [data-tab]")].filter((one) => !one.hidden).map((one) => one.dataset.tab)`);
  const found = [];
  for (const place of [...places.filter((one) => one !== "home"), "home"]) {
    const step = async (name, click) => {
      const [asked, down] = [hub.asked.length, hub.line.down];
      const from = performance.now();
      const began = await phone.run(`(() => { const began = performance.now(); ${click}; return new Promise((done) => requestAnimationFrame(() => setTimeout(() => done({ began, drawn: performance.now() })))); })()`);
      const quiet = await phone.settled(from);
      const facts = await phone.run(`(${pageFacts})()`);
      const requests = hub.asked.slice(asked);
      found.push({ name, drawn: began.drawn - began.began, full: Math.max(facts.last, began.drawn) - began.began, quiet, requests: requests.length, bytes: requests.reduce((sum, one) => sum + one.bytes, 0), lineBytes: hub.line.down - down, asked: requests.map((one) => one.url), waiting: facts.waiting });
    };
    await step(place, `document.getElementById("tab-button-${place}").click()`);
    const views = await phone.run(`[...document.querySelectorAll("#segments-${place} button")].filter((one) => one.checkVisibility() && one.getAttribute("aria-pressed") !== "true").map((one) => one.textContent.trim())`);
    for (const view of views) await step(`${place}: ${view}`, `[...document.querySelectorAll("#segments-${place} button")].find((one) => one.textContent.trim() === ${JSON.stringify(view)}).click()`);
  }
  return found;
}

async function onceThrough(browser, args, answer, look) {
  const hub = await openHub({ hub: resolve(args.hub), caddyfile: args.caddyfile, settings: { HUB_COMPRESS: args.compress, HUB_FRESH: args.fresh }, answer, identity: browser.identity });
  const { connection } = browser;
  const { browserContextId } = await connection.send("Target.createBrowserContext", {});
  const shot = (name) => (look === null ? null : join(look, `${name}.png`));
  const out = {};
  try {
    await connection.send("Target.setDiscoverTargets", { discover: true });
    browser.to(hub.port);
    const { out: first } = await measureOpen(browser, browserContextId, hub, args, { look: shot("first") });
    out.first = first;
    if (args.only.some((one) => ["second", "places", "none", "silent"].includes(one))) {
      hub.drop();
      const { out: second, phone } = await measureOpen(browser, browserContextId, hub, args, { keep: true, look: shot("second") });
      out.second = second;
      if (args.only.includes("places")) out.places = await measurePlaces(phone, hub);
      await phone.close();
    }
    for (const how of ["none", "silent"]) {
      if (!args.only.includes(how)) continue;
      hub.drop();
      hub.gone(how);
      const { out: away } = await measureOpen(browser, browserContextId, hub, args, { look: shot(how) });
      out[how] = away;
      hub.gone("back");
    }
  } finally {
    await connection.send("Target.disposeBrowserContext", { browserContextId }).catch(() => undefined);
    await hub.close();
  }
  return out;
}

export const middle = (numbers) => {
  const sorted = numbers.filter((one) => one !== null && one !== undefined).toSorted((a, b) => a - b);
  return sorted.length === 0 ? null : sorted.length % 2 === 1 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

const secs = (ms) => (ms === null ? "-" : `${(ms / 1000).toFixed(2)} s`);
const kb = (bytes) => `${Math.round(bytes / 1000)} KB`;

function spread(numbers) {
  const real = numbers.filter((one) => one !== null && one !== undefined);
  return real.length < 2 ? "" : ` (${(Math.min(...real) / 1000).toFixed(2)}-${(Math.max(...real) / 1000).toFixed(2)})`;
}

function table(rows) {
  const wide = rows[0].map((_, at) => Math.max(...rows.map((row) => String(row[at]).length)));
  return rows.map((row) => row.map((cell, at) => (at === 0 ? String(cell).padEnd(wide[at]) : String(cell).padStart(wide[at]))).join("  ")).join("\n");
}

function sayRuns(runs) {
  const rows = [["open", "first paint", "app shows", "page full", "requests", "files", "unchanged", "files' bytes", "down the line"]];
  for (const [name, words] of [["first", "first ever"], ["second", "again"], ["none", "no signal"], ["silent", "hub never answers"]]) {
    const got = runs.map((run) => run[name]).filter(Boolean);
    if (got.length === 0) continue;
    const of = (key) => got.map((one) => one[key]);
    rows.push([words, ...["paint", "app", "full"].map((key) => secs(middle(of(key))) + spread(of(key))), middle(of("requests")), middle(of("files")), middle(of("unchanged")), kb(middle(of("fileBytes"))), kb(middle(of("lineBytes")))]);
  }
  const places = runs.map((run) => run.places).filter(Boolean);
  const names = places[0]?.map((one) => one.name) ?? [];
  const more = names.map((name) => {
    const got = places.map((all) => all.find((one) => one.name === name)).filter(Boolean);
    return [name, secs(middle(got.map((one) => one.drawn))), secs(middle(got.map((one) => one.full))) + spread(got.map((one) => one.full)), middle(got.map((one) => one.requests)), kb(middle(got.map((one) => one.bytes))), kb(middle(got.map((one) => one.lineBytes)))];
  });
  return `${table(rows)}${more.length === 0 ? "" : `\n\n${table([["place", "drawn", "page full", "requests", "answers", "down the line"], ...more])}`}`;
}

function sayFiles(hub, caddyfile) {
  const html = readFileSync(join(hub, "index.html"), "utf8");
  const rules = hubRules(readFileSync(caddyfile, "utf8"));
  const read = (file) => readFileSync(join(hub, newestFile(hub, rules.triesFor(`/${file}`))), "utf8");
  const { trips, files } = tripsOf(html, read);
  const size = (names) => names.reduce((sum, one) => sum + Buffer.byteLength(read(one)), 0);
  return [
    `The page is ${kb(Buffer.byteLength(html))}, its style sheets (they hold up the first paint) ${startsOf(html).styles.join(", ")}: ${kb(size(startsOf(html).styles))}.`,
    `It starts ${files.length} modules, ${kb(size(files))}, found in ${trips.length} goes, one after the other:`,
    ...trips.map((trip, at) => `  ${at + 1}: ${trip.length} files, ${kb(size(trip))}`),
  ].join("\n");
}

export async function openBrowser() {
  const identity = makeIdentity();
  let port = 0;
  const { createServer, connect } = await import("node:net");
  const join = createServer((socket) => {
    const on = connect(port, "127.0.0.1");
    socket.pipe(on).pipe(socket);
    for (const one of [socket, on]) one.on("error", () => (socket.destroy(), on.destroy()));
    for (const one of [socket, on]) one.on("close", () => (socket.destroy(), on.destroy()));
  });
  await new Promise((done) => join.listen(0, "127.0.0.1", done));
  const { connection, close } = await launch([`--host-resolver-rules=MAP hub.home:443 127.0.0.1:${join.address().port}, MAP * ~NOTFOUND`, "--no-proxy-server", `--ignore-certificate-errors-spki-list=${identity.pin}`, "--disable-quic"]);
  return {
    connection,
    identity,
    to: (next) => (port = next),
    async close() {
      await close();
      join.close();
    },
  };
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const { featuresOf, pageReplies } = await import(pathToFileURL(join(repo, "hub/page-replies.js")).href);
  const answer = args.api === null ? fromReplies({ "/api/health": { ok: true }, "/api/system/features": featuresOf("most"), ...pageReplies() }) : fromApi(args.api, process.env.MEASURE_TOKEN);
  process.stdout.write(`${sayFiles(resolve(args.hub), args.caddyfile)}\n\n${args.slow} times slower than this machine (${cpus().length} cores, load ${loadavg()[0].toFixed(1)}), ${slow4g.name}: ${slow4g.downBits / 1e6} Mbit/s down, ${slow4g.tripMs} ms round trip. HUB_COMPRESS ${args.compress}, HUB_FRESH ${args.fresh}. ${args.api === null ? "The API's answers are made up" : "The real API answers"}.\n\n`);
  if (args.look !== null) mkdirSync(args.look, { recursive: true });
  const browser = await openBrowser();
  const runs = [];
  try {
    for (let time = 0; time < args.times; time += 1) {
      runs.push(await onceThrough(browser, args, answer, time === 0 ? args.look : null));
      process.stderr.write(`${time + 1} of ${args.times}\n`);
    }
  } finally {
    await browser.close();
  }
  if (args.json !== null) writeFileSync(args.json, JSON.stringify(runs, null, 1));
  process.stdout.write(`${sayRuns(runs)}\n`);
  const wrong = [...new Set(runs.flatMap((run) => Object.values(run).flatMap((one) => one.wrong ?? [])).map((one) => one.replace(/\?.*$/, "")))];
  if (wrong.length > 0) process.stdout.write(`\nThe page's own errors:\n${wrong.join("\n")}\n`);
}

if (process.argv[1] !== undefined && existsSync(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
