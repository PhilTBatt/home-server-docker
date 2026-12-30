import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, cpus, tmpdir, totalmem } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dayMs, isMadeUp, makeData, minuteMs, whyNotHere } from "./data.mjs";
import { heapMostMb, startHub, tokens } from "./start.mjs";

const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
const say = (line) => process.stdout.write(`${line}\n`);
const round = (value, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
export const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? null;
const pad = (value, width) => String(value).padStart(width);
export const leftAlone = [/\/events\/live/, /\/wait/, /\/stream/, /\/talk\/next/, /^\/drive\//, /\/camera/, /\/live$/, /\/mjpeg/];

const listed = {
  "/wall/look/:page": ["/wall/pages", (got) => ["home", ...got.pages.map((one) => one.id)]],
  "/wall/pages/:id": ["/wall/pages", (got) => got.pages.map((one) => one.id)],
  "/forge/designs/:id": ["/forge/designs", (got) => [got.designs[0].id]],
  "/deckbuilder/runs/:id": ["/deckbuilder", (got) => [got.recent[0].id]],
  "/explainer/:id": ["/explainer", (got) => [got.explanations[0].id]],
  "/deals/searches/:id/hidden": ["/deals/searches", (got) => [got.searches[0].id]],
  "/projects/:owner/:repo": ["/projects", (got) => got.repos.slice(0, 1).map((one) => one.repo)],
};

export async function fillers(hub, callers) {
  const ids = {};
  for (const [route, [from, take]] of Object.entries(listed)) {
    for (const headers of Object.values(callers)) {
      const { status, body } = await hub.get(from, headers).catch(() => ({ status: 0 }));
      if (status !== 200) continue;
      try {
        ids[route] = take(JSON.parse(body.toString("utf8")));
      } catch {
        ids[route] = [];
      }
      break;
    }
  }
  return ids;
}

export function pathsOf(route, ids) {
  if (!/[:*]/.test(route)) return [route];
  const first = route.indexOf(":");
  const end = route.endsWith("/hidden") ? "/hidden" : "";
  return (ids[route] ?? []).map((id) => `${route.slice(0, first)}${id}${end}`);
}

export async function idle(hub, minutes) {
  await hub.ask("counts", { garbage: true });
  const before = await hub.ask("look");
  const from = await hub.ask("counts");
  await hub.ask("advance", { to: before.now + minutes * minuteMs });
  const now = await hub.ask("counts");
  const after = await hub.ask("look");
  const each = (value) => round(value / (minutes * 60), 3);
  const most = (what, by) => Object.entries(now.byPath).filter(([, one]) => one[what] > 0).sort((a, b) => b[1][by] - a[1][by]).slice(0, 12).map(([path, one]) => ({ path: path.replace(hub.root, ""), times: one[what], ...(what === "look" ? {} : { bytes: one[by] }) }));
  return { minutes, cpuMs: each(now.cpuMs - from.cpuMs), timers: each(after.fired - before.fired), reads: each(now.tally.reads), readBytes: each(now.tally.readBytes), writes: each(now.tally.writes), writeBytes: each(now.tally.writeBytes), syncs: each(now.tally.syncs), looks: each(now.tally.looks), out: each(now.tally.out), timersBy: after.timersBy, readFiles: most("read", "readBytes"), writeFiles: most("write", "writeBytes"), lookedAt: most("look", "look") };
}

export async function whoMay(hub, path, callers) {
  for (const [who, headers] of Object.entries(callers)) {
    const { status } = await hub.get(path, headers).catch(() => ({ status: "slow" }));
    if (status !== 401 && status !== 403) return who;
  }
  return Object.keys(callers)[0];
}

export async function measureRoute(hub, path, times, headers = undefined) {
  const ms = [];
  let status = 0;
  let bytes = 0;
  await hub.ask("counts");
  const cpuBefore = (await hub.ask("counts")).cpuMs;
  for (let turn = 0; turn < times; turn += 1) {
    const from = performance.now();
    const reply = await hub.get(path, headers).catch((error) => ({ status: error.name === "TimeoutError" ? "slow" : "failed", body: Buffer.alloc(0) }));
    ms.push(performance.now() - from);
    status = reply.status;
    bytes = reply.body.length;
    if (typeof status === "string") break;
  }
  const after = await hub.ask("counts");
  return { path, status, bytes, firstMs: round(ms[0]), ms: round(middle(ms)), cpuMs: round((after.cpuMs - cpuBefore) / ms.length, 2), reads: round(after.tally.reads / ms.length, 1), readBytes: Math.round(after.tally.readBytes / ms.length), writes: round(after.tally.writes / ms.length, 1), looks: round(after.tally.looks / ms.length, 1), out: round(after.tally.out / ms.length, 1) };
}

async function measureAll() {
  const why = whyNotHere();
  if (why !== null) {
    process.stderr.write(`measuring the API: ${why}\n`);
    process.exit(2);
  }
  const own = asked.data === undefined;
  const root = own ? mkdtempSync(join(tmpdir(), "measure-api-")) : resolve(asked.data);
  const months = Number(asked.months ?? 6);
  const made = own || !isMadeUp(root) ? await makeData({ out: root, months, tokens }) : null;
  const cores = asked.cores ?? null;
  const api = asked.api === undefined ? {} : { api: resolve(asked.api) };
  const times = Math.max(5, Number(asked.times ?? 7));
  const settle = Number(asked.settle ?? 10);
  const watch = Number(asked.watch ?? 60);
  const only = asked.only === undefined ? null : new RegExp(asked.only);
  const report = { at: new Date().toISOString(), machine: { cpu: cpus()[0]?.model ?? null, cores: availableParallelism(), memoryMb: Math.round(totalmem() / 1e6) }, held: { cores, heapMb: heapMostMb }, data: made === null ? { folder: root } : { months, files: made.files.length, bytes: made.bytes, leftOut: made.leftOut }, starts: [], routes: [], skipped: [] };
  for (let turn = 1; turn < Number(asked.starts ?? 5); turn += 1) {
    const hub = await startHub({ root, cores, ...api });
    const use = await hub.ask("counts", { garbage: true });
    report.starts.push({ ms: round(hub.startMs, 0), cpuMs: round(use.cpuMs, 0), heapMb: round(use.heapMb), rssMb: round(use.rssMb), reads: use.tally.reads, readMb: round(use.tally.readBytes / 1e6), writes: use.tally.writes });
    await hub.stop();
  }
  const hub = await startHub({ root, cores, prof: asked.prof ?? null, ...api });
  const first = await hub.ask("counts", { garbage: true });
  report.starts.push({ ms: round(hub.startMs, 0), cpuMs: round(first.cpuMs, 0), heapMb: round(first.heapMb), rssMb: round(first.rssMb), reads: first.tally.reads, readMb: round(first.tally.readBytes / 1e6), writes: first.tally.writes });
  report.startReads = Object.entries(first.byPath).filter(([, one]) => one.readBytes > 0).sort((a, b) => b[1].readBytes - a[1].readBytes).slice(0, 12).map(([path, one]) => ({ path: path.replace(root, ""), bytes: one.readBytes }));
  say(`started in ${middle(report.starts.map((one) => one.ms))} ms (${middle(report.starts.map((one) => one.cpuMs))} ms of CPU), ${middle(report.starts.map((one) => one.heapMb))} MB of heap, ${middle(report.starts.map((one) => one.rssMb))} MB in all`);
  await hub.ask("advance", { to: (await hub.ask("look")).now + settle * minuteMs });
  report.idle = await idle(hub, watch);
  await hub.ask("run");
  const one = report.idle;
  say(`over ${watch} pretend minutes with nobody there, each second: ${one.cpuMs} ms of CPU, ${one.timers} timers, ${one.reads} files read (${Math.round(one.readBytes)} bytes), ${one.writes} written (${Math.round(one.writeBytes)} bytes), ${one.looks} folders looked at, ${one.out} requests out`);
  const all = (await hub.ask("routes")).filter((route) => route.startsWith("GET ")).map((route) => route.slice(4)).sort();
  const callers = { phone: { cookie: `hub_session=${await hub.signIn()}` }, hub: { authorization: `Bearer ${tokens.hub}` }, wall: { authorization: `Bearer ${tokens.wall}` }, jarvis: { authorization: `Bearer ${tokens.jarvis}` } };
  const ids = await fillers(hub, callers);
  const paths = all.flatMap((route) => {
    const found = leftAlone.some((rule) => rule.test(route)) ? [] : pathsOf(route, ids);
    if (found.length === 0) report.skipped.push(route);
    return found.filter((path) => only === null || only.test(path));
  });
  for (const path of paths) {
    const page = /^\/wall\/look\/([a-z]+)$/.exec(path)?.[1] ?? "home";
    if (page !== "home") await hub.get("/wall/page", callers.phone, "POST", { page, by: "words" });
    const warm = await measureRoute(hub, path, 1, callers.phone);
    const who = warm.status === 401 || warm.status === 403 ? await whoMay(hub, path, callers) : "phone";
    report.routes.push({ who, ...(await measureRoute(hub, path, times, callers[who])), firstMs: warm.firstMs, firstCpuMs: warm.cpuMs });
  }
  const answered = report.routes.filter((route) => route.status === 200);
  const table = (title, list) => {
    say(`\n${title}`);
    say("   ms  1st ms  CPU ms     bytes  files  read bytes  asks  route");
    for (const route of list) say(`${pad(route.ms, 5)} ${pad(route.firstMs, 7)} ${pad(route.cpuMs, 7)} ${pad(route.bytes, 9)} ${pad(route.reads, 6)} ${pad(route.readBytes, 11)} ${pad(route.out, 5)}  ${route.path}`);
  };
  table("The 20 that cost the most CPU", [...answered].sort((a, b) => b.cpuMs - a.cpuMs).slice(0, 20));
  table("The 12 biggest", [...answered].sort((a, b) => b.bytes - a.bytes).slice(0, 12));
  const turned = report.routes.filter((route) => route.status !== 200).reduce((by, route) => ({ ...by, [route.status]: (by[route.status] ?? 0) + 1 }), {});
  say(`\n${answered.length} routes answered, ${report.skipped.length} left alone (they need an id there is none of, or they wait), others: ${JSON.stringify(turned)}`);
  report.after = await hub.ask("counts", { garbage: true });
  delete report.after.byPath;
  say(`memory after: ${round(report.after.heapMb)} MB of heap, ${round(report.after.rssMb)} MB in all`);
  if (asked.days !== undefined) {
    await hub.ask("hold");
    const { now } = await hub.ask("look");
    const span = Number(asked.hours ?? 24) * (dayMs / 24);
    report.days = [];
    for (let day = 1; day <= Number(asked.days); day += 1) {
      await hub.ask("counts");
      await hub.ask("advance", { to: now + day * span });
      const use = await hub.ask("counts", { garbage: true });
      report.days.push({ day, heapMb: round(use.heapMb), rssMb: round(use.rssMb), readMb: round(use.tally.readBytes / 1e6), writeMb: round(use.tally.writeBytes / 1e6), writes: use.tally.writes, syncs: use.tally.syncs, cpuS: round(use.cpuMs / 1000), top: Object.entries(use.byPath).filter(([, row]) => row.write > 0).sort((a, b) => b[1].writeBytes - a[1].writeBytes).slice(0, 10).map(([path, row]) => ({ path: path.replace(root, ""), times: row.write, bytes: row.writeBytes })) });
      say(`day ${day}: ${JSON.stringify(report.days.at(-1))}`);
    }
  }
  report.warnings = hub.logs;
  await hub.stop();
  if (own) rmSync(root, { recursive: true, force: true });
  if (asked.report !== undefined) writeFileSync(resolve(asked.report), `${JSON.stringify(report, null, 1)}\n`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await measureAll();
