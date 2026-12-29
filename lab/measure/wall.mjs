import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../page-check/cdp.mjs";
import { servePages } from "../week/pages.mjs";
import { countWork } from "./wall-count.mjs";
import { moments, readScenes, scenes, standInHub } from "./wall-hub.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z0-9-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
const hubFolder = resolve(asked.hub ?? join(repo, "hub"));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const stop = (why) => {
  process.stderr.write(`the wall's numbers: ${why}\n`);
  process.exit(2);
};
if (!existsSync(join(hubFolder, "dist/wall-look-view.js"))) stop("build the pages first: npm run build in hub/");
if (!existsSync(join(repo, "api/dist/modules/lab/rehearse.js"))) stop("build the API first: npx tsc in api/");

const size = { width: 1920, height: 1080 };
const slow = (asked.slow ?? "").split(",").filter(Boolean).map(Number);
const quietMs = Number(asked.for ?? 6_000);
const settleMs = Number(asked.settle ?? 4_500);
const times = Number(asked.times ?? 1);
const list = (asked.pages ?? [...Object.keys(scenes), ...moments].join(",")).split(",").map((one) => ({ name: one, id: one.split("/")[0], tab: one.split("/")[1] ?? null }));

const round = (value, to = 1) => Math.round(value * to) / to;
const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const near = (values, share) => [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * share))] ?? 0;

const { hubFile, hubPolicy } = await import(pathToFileURL(join(repo, "api/dist/modules/lab/rehearse.js")).href);
const policy = hubPolicy(readFileSync(join(repo, "caddy/Caddyfile"), "utf8"));
const given = await readScenes(hubFolder);
const hub = await standInHub(given);
const pages = await servePages({ root: hubFolder, policy, hubFile, apiPort: hub.port });
const { connection, close } = await launch(["--js-flags=--expose-gc", "--enable-precise-memory-info"]);

async function openPage() {
  const { browserContextId } = await connection.send("Target.createBrowserContext");
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank", browserContextId, width: size.width, height: size.height });
  const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params, ms) => connection.send(method, params, sessionId, ms);
  const troubles = [];
  const network = new Map();
  const asks = [];
  connection.on((message) => {
    if (message.sessionId !== sessionId) return;
    if (message.method === "Runtime.exceptionThrown") troubles.push((message.params.exceptionDetails.exception?.description ?? message.params.exceptionDetails.text).slice(0, 300));
    if (message.method === "Network.requestWillBeSent") network.set(message.params.requestId, message.params.request.url);
    if (message.method === "Network.loadingFinished" && network.has(message.params.requestId)) {
      asks.push({ path: new URL(network.get(message.params.requestId)).pathname, bytes: message.params.encodedDataLength });
      network.delete(message.params.requestId);
    }
  });
  await send("Runtime.enable");
  await send("Page.enable");
  await send("Performance.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: size.width, height: size.height, deviceScaleFactor: 1, mobile: false });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `(${countWork})();` });
  const run = async (expression, ms = 60_000) => {
    const got = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms);
    if (got.exceptionDetails) throw new Error(got.exceptionDetails.exception?.description ?? got.exceptionDetails.text);
    return got.result.value;
  };
  return { send, run, troubles, asks };
}

const page = await openPage();
await page.send("Page.navigate", { url: `${pages.origin}/wall.html` });
await wait(Number(asked.load ?? 25_000));

async function spent() {
  const { metrics } = await page.send("Performance.getMetrics");
  const { processInfo } = await connection.send("SystemInfo.getProcessInfo");
  return { ...Object.fromEntries(metrics.map((one) => [one.name, one.value])), cpu: processInfo.reduce((sum, one) => sum + one.cpuTime, 0) };
}

async function memory() {
  await page.run("window.gc?.(), window.gc?.(), 0");
  const { metrics } = await page.send("Performance.getMetrics");
  return round(metrics.find((one) => one.name === "JSHeapUsedSize").value / 1e6, 10);
}

async function measureOne(one) {
  if (slow.length > 0) {
    await page.run("localStorage.clear(), 0");
    await page.send("Page.reload");
    await wait(3_500);
  }
  hub.show(one.id, one.tab);
  await wait(settleMs + (one.id === "standby" ? 95_000 : ["night", "leave", "morning"].includes(one.id) ? 31_000 : 0));
  const facts = await page.run("__work.facts()");
  await page.run("__work.on(), __work.take(), 0");
  const before = await spent();
  const began = performance.now();
  page.asks.length = 0;
  await wait(quietMs);
  const work = await page.run("__work.off(), __work.take()");
  const after = await spent();
  const seconds = (performance.now() - began) / 1000;
  const asks = page.asks.splice(0);
  const each = (name) => round(((after[name] - before[name]) * 1000) / seconds, 10);
  const frames = {};
  for (const rate of slow) {
    await page.send("Emulation.setCPUThrottlingRate", { rate });
    await wait(700);
    const { gaps, long } = await page.run(`__work.frames(${Math.max(quietMs, 3_000)})`);
    await page.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    frames[`${rate}x`] = { median: round(middle(gaps)), p95: round(near(gaps, 0.95)), over33: round((gaps.filter((gap) => gap > 33.5).length / gaps.length) * 100), long: long.length, longest: round(Math.max(0, ...long)) };
  }
  const { step } = await page.run("__work.facts()");
  return {
    page: one.name,
    cpuMs: each("cpu"),
    mainMs: each("TaskDuration"),
    scriptMs: each("ScriptDuration"),
    styleMs: each("RecalcStyleDuration"),
    layoutMs: each("LayoutDuration"),
    styles: round((after.RecalcStyleCount - before.RecalcStyleCount) / seconds, 10),
    layouts: round((after.LayoutCount - before.LayoutCount) / seconds, 10),
    frames: round(work.frames / seconds, 10),
    timers: round(work.timers / seconds, 10),
    draws: round(work.draws / seconds),
    repaints: round(work.canvas / seconds, 10),
    busiest: work.busiest.map((canvas) => ({ ...canvas, calls: round(canvas.calls / seconds), times: round(canvas.times / seconds, 10) })),
    heapMb: await memory(),
    nodes: facts.nodes,
    canvases: facts.canvases,
    unseenCanvases: facts.unseenCanvases,
    moving: facts.moving,
    movingUnseen: facts.movingUnseen,
    says: facts.page,
    slowed: frames,
    step,
    asks: asks.map((ask) => `${ask.path} ${round(ask.bytes)}`),
  };
}

const rows = [];
if (asked.shots !== undefined) mkdirSync(asked.shots, { recursive: true });
for (let time = 0; time < times; time += 1) {
  for (const one of list) {
    const row = await measureOne(one).catch((error) => String(error?.message ?? error).slice(0, 200));
    if (typeof row === "string") {
      process.stdout.write(`${one.name}: ${row}\n`);
      continue;
    }
    rows.push(row);
    if (asked.shots !== undefined && time === 0) writeFileSync(join(asked.shots, `${one.name.replace("/", "-")}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" }, 30_000)).data, "base64"));
    process.stdout.write(`${row.page.padEnd(22)} cpu ${String(row.cpuMs).padStart(6)} ms/s · main ${String(row.mainMs).padStart(6)} · script ${String(row.scriptMs).padStart(6)} · style ${String(row.styleMs).padStart(5)} (${row.styles}/s) · layouts ${row.layouts}/s · rAF ${row.frames}/s · timers ${row.timers}/s · draws ${row.draws}/s · repaints ${row.repaints}/s · nodes ${row.nodes} · moving ${row.moving} (${row.movingUnseen.length} unseen) · ${row.heapMb} MB${Object.entries(row.slowed).map(([rate, one]) => ` · ${rate} ${one.median}/${one.p95} ms, ${one.over33}% over 33, ${one.long} long, ${one.longest} ms`).join("")}${row.step > 0 ? ` · slowed itself down to step ${row.step}` : ""}\n`);
  }
}
if (page.troubles.length > 0) process.stdout.write(`the page threw: ${[...new Set(page.troubles)].join(" | ")}\n`);
if (asked.out !== undefined) writeFileSync(asked.out, `${JSON.stringify(rows, null, 1)}\n`);
await close();
await pages.close();
await hub.close();
process.exit(0);
