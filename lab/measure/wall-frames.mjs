import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "../page-check/cdp.mjs";
import { servePages } from "../week/pages.mjs";
import { scenes } from "./wall-hub.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const asked = Object.fromEntries(process.argv.slice(2).map((one) => /^--([a-z0-9-]+)(?:=(.*))?$/.exec(one)).filter(Boolean).map((one) => [one[1], one[2] ?? "on"]));
const hubs = (asked.hubs ?? join(repo, "hub")).split(",").map((one) => resolve(one));
if (!existsSync(join(repo, "api/dist/modules/lab/rehearse.js"))) {
  process.stderr.write("the wall's pictures: build the API first: npx tsc in api/\n");
  process.exit(2);
}
const { hubFile, hubPolicy } = await import(pathToFileURL(join(repo, "api/dist/modules/lab/rehearse.js")).href);
const policy = hubPolicy(readFileSync(join(repo, "caddy/Caddyfile"), "utf8"));
const alone = { talk: ["talk", "full"], phone: ["phone", "full"], leave: ["leave", "full"], morning: ["morning", "full"], night: ["night", "full"] };
const from = { ...scenes, ...alone };
const frames = Number(asked.frames ?? 60);
const times = Number(asked.times ?? 1);
const proof = asked.proof !== undefined;

async function drive({ id, file, name, tab, orb, proof, tally, warm }) {
  const [{ createStage }, { lookFiles }, fixtures] = await Promise.all([import("/wall-look-stage.js"), import("/wall-look-pages.js"), import(`/wall-look-fixtures/${file}.js`)]);
  const { look } = await import(lookFiles[id].replace("./", "/"));
  const page = fixtures[name].home ?? fixtures[name];
  const one = page.tabs.find((each) => each.id === (tab ?? page.opens)) ?? page.tabs[0];
  document.querySelectorAll("canvas").forEach((each) => each.remove());
  const canvas = Object.assign(document.createElement("canvas"), { width: 1920, height: 1080 });
  Object.assign(canvas.style, { position: "fixed", left: 0, top: 0, width: "1920px", height: "1080px", transformOrigin: "0 0", transform: "translate(-124.9px, -52.95px) scale(1.09123)" });
  document.body.append(canvas);
  document.body.style.cssText = "margin:0;background:#090A12;overflow:hidden";
  let clock = 1_800_000_000_000;
  let calls = 0;
  let drawn = 0;
  let queue = [];
  let timers = [];
  const context = canvas.getContext("2d", { alpha: false });
  const plain = Object.fromEntries(["fill", "stroke", "fillRect", "fillText", "strokeText", "drawImage"].map((what) => [what, CanvasRenderingContext2D.prototype[what]]));
  const stage = createStage(context, { now: () => clock, ask: (run) => (queue.push(run), queue.length), cancel: () => undefined, later: (run, ms) => { const timer = { run, due: clock + ms }; timers.push(timer); return timer; }, unlater: (timer) => void (timers = timers.filter((each) => each !== timer)), visible: () => true, makeCanvas: (width, height) => Object.assign(document.createElement("canvas"), { width, height }) });
  stage.feel({ still: false, dim: false, awake: true, spin: 0, turn: null, orb });
  stage.show({ key: id, page, tab: one.id, body: one.body, look, flip: false, pick: null });
  const prints = [];
  const step = async () => {
    for (let tries = 0; tries < 80; tries += 1) {
      clock += 17;
      const due = timers.filter((each) => each.due <= clock);
      timers = timers.filter((each) => each.due > clock);
      due.forEach((each) => each.run());
      const runs = queue;
      queue = [];
      runs.forEach((run) => run());
      if (clock - 1_800_000_000_000 >= (drawn + 1) * 68) {
        drawn += 1;
        await new Promise((done) => requestAnimationFrame(done));
        return;
      }
    }
  };
  for (let i = 0; i < warm; i += 1) await step();
  const count = () => {
    for (const what of Object.keys(plain)) CanvasRenderingContext2D.prototype[what] = function counted(...given) {
      calls += 1;
      return plain[what].apply(this, given);
    };
  };
  const uncount = () => Object.assign(CanvasRenderingContext2D.prototype, plain);
  if (tally) {
    count();
    for (let i = 0; i < 10; i += 1) await step();
    uncount();
    calls = Math.round(calls / 10);
  }
  window.__step = async (many) => {
    for (let i = 0; i < many; i += 1) {
      await step();
      if (proof && i % 7 === 3) {
        const bytes = context.getImageData(0, 0, 1920, 1080).data;
        prints.push(bytes);
      }
    }
    return { calls, prints: prints.length };
  };
  window.__marks = () => Promise.all(prints.map(async (bytes) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).join(".")));
  window.__print = (at) => {
    let text = "";
    const bytes = prints[at];
    for (let i = 0; i < bytes.length; i += 32_768) text += String.fromCharCode(...bytes.subarray(i, i + 32_768));
    return btoa(text);
  };
  return { tab: one.id };
}

const { connection, close } = await launch([]);
const served = await Promise.all(hubs.map((root) => servePages({ root, policy, hubFile, apiPort: 9 })));
const tabs = await Promise.all(served.map(async ({ origin }) => {
  const { browserContextId } = await connection.send("Target.createBrowserContext");
  const { targetId } = await connection.send("Target.createTarget", { url: "about:blank", browserContextId, width: 1920, height: 1080 });
  const { sessionId } = await connection.send("Target.attachToTarget", { targetId, flatten: true });
  const send = (method, params, ms) => connection.send(method, params, sessionId, ms);
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: Number(asked.scale ?? 1), mobile: false });
  await send("Emulation.setTimezoneOverride", { timezoneId: "Europe/London" });
  await send("Page.navigate", { url: `${origin}/wall-look.css` });
  await new Promise((done) => setTimeout(done, 700));
  const run = async (expression) => {
    const got = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, 90_000);
    if (got.exceptionDetails) throw new Error(got.exceptionDetails.exception?.description ?? got.exceptionDetails.text);
    return got.result.value;
  };
  await run(`(async () => { document.body.replaceChildren(); document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: "/wall-look.css" })); await new Promise((done) => setTimeout(done, 400)); await Promise.all([500, 600, 700].flatMap((weight) => [document.fonts.load(weight + ' 40px "Chakra Petch"'), document.fonts.load(weight + ' 40px "Sora"')])); return document.fonts.size; })()`);
  return { run, send };
}));
const cpu = async () => (await connection.send("SystemInfo.getProcessInfo")).processInfo.reduce((sum, one) => sum + one.cpuTime, 0);
const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const { orbAt } = await import(pathToFileURL(join(repo, "hub/wall-look-seats.js")).href);
const list = (asked.pages ?? Object.keys(from).join(",")).split(",").map((one) => ({ name: one, id: one.split("/")[0], tab: one.split("/")[1] ?? null }));
const rows = [];
for (const one of list) {
  const [file, name] = from[one.id];
  const row = { page: one.name, each: hubs.map(() => []), draws: [], differ: null };
  try {
    for (let time = 0; time < (proof ? 1 : times); time += 1) {
      const prints = [];
      for (const [at, tab] of tabs.entries()) {
        const given = await tab.run(`(${drive})(${JSON.stringify({ id: one.id, file, name, tab: one.tab, orb: orbAt, proof, tally: !proof && time === 0, warm: time === 0 ? Number(asked.warm ?? 40) : 12 })})`);
        row.page = `${one.id}/${given.tab}`;
        const before = await cpu();
        const { calls } = await tab.run(`__step(${proof ? 40 : frames})`);
        row.each[at].push(((await cpu()) - before) * 1000 / (proof ? 40 : frames));
        if (time === 0) row.draws[at] = calls;
        if (proof) prints.push(await tab.run("__marks()"));
      }
      if (proof && prints.length === 2) {
        const odd = prints[0].findIndex((mark, i) => mark !== prints[1][i]);
        row.differ = { pictures: prints[0].length, most: 0, count: 0, same: new Set(prints[0]).size > 1 ? "moving" : "still" };
        if (odd !== -1) {
          const [one, two] = await Promise.all(tabs.map(async (tab) => Buffer.from(await tab.run(`__print(${odd})`), "base64")));
          one.forEach((value, i) => {
            const gap = Math.abs(value - two[i]);
            if (gap > 0) row.differ.count += 1;
            if (gap > row.differ.most) row.differ.most = gap;
          });
        }
      }
    }
    rows.push(row);
    process.stdout.write(`${row.page.padEnd(24)} ${proof ? `biggest difference ${row.differ?.most} in ${row.differ?.count} values over ${row.differ?.pictures} pictures, ${row.differ?.same}` : row.each.map((values, at) => `${middle(values).toFixed(1)} ms a picture (${values.map((each) => each.toFixed(1)).join(" ")}), ${row.draws[at]} calls`).join("  ->  ")}\n`);
  } catch (error) {
    process.stdout.write(`${one.name}: ${String(error?.message ?? error).slice(0, 300)}\n`);
  }
}
if (asked.out !== undefined) writeFileSync(asked.out, `${JSON.stringify(rows, null, 1)}\n`);
await close();
await Promise.all(served.map((one) => one.close()));
process.exit(0);
