#!/usr/bin/env node
import { createServer } from "node:http";
import { createSocket } from "node:dgram";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launch } from "./cdp.mjs";
import { hostsReached } from "./netlog.mjs";
import { tmpdir } from "node:os";
import { checkEnvelope } from "./schema-check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "../..");
const fromApi = (name) => import(pathToFileURL(join(repo, "api/dist/modules/canvas", name)).href);
const { sandboxPolicy: policy } = await fromApi("box-policy.js");
const { wrapPage, sandboxHeaders, refusals } = await fromApi("box.js");
const { pageGuard: guardSource } = await fromApi("guard.js");
const messagesModule = readFileSync(join(repo, "hub/canvas-messages.js"), "utf8");
const hooksSource = readFileSync(join(here, "hooks.js"), "utf8");
const measureSource = readFileSync(join(here, "measure.js"), "utf8");
const hubCsp = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; media-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const UA = "Mozilla/5.0 (Linux; Android 13; Projector) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/153.0.0.0 Mobile Safari/537.36";

const hintRules = [
  [/\bfetch\s*\(|XMLHttpRequest|\bWebSocket\b|\bEventSource\b|sendBeacon/, "network calls (blocked in the box)"],
  [/RTCPeerConnection|RTCDataChannel|WebTransport/, "WebRTC (removed in the box)"],
  [/\blocalStorage\b|\bsessionStorage\b|\bindexedDB\b|document\s*\.\s*cookie/, "storage (blocked in the box)"],
  [/\bwindow\s*\.\s*open\s*\(|\btop\s*\.\s*location|\bparent\s*\.\s*location|\blocation\s*(?:\.\s*(?:href|assign|replace)\b|=[^=])/, "leaving the box"],
  [/\.innerHTML\s*[+]?=|\.outerHTML\s*=|insertAdjacentHTML|DOMParser|document\s*\.\s*write|createContextualFragment|\.srcdoc\s*=/, "writing HTML from strings (blocked: use createElement and textContent)"],
  [/\beval\s*\(|new\s+Function\s*\(/, "eval"],
];

function usage(message) {
  if (message) process.stderr.write(`${message}\n`);
  process.stderr.write("usage: node check.mjs <page.json> [--out <folder>] [--quiet]\n       node check.mjs --html <page.html> [--messages answered,done,next] [--out <folder>]\n");
  process.exit(2);
}

function readArgs(argv) {
  const args = { file: null, html: false, out: null, quiet: false, messages: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--html") args.html = true;
    else if (arg === "--out") args.out = argv[++i];
    else if (arg === "--quiet") args.quiet = true;
    else if (arg === "--messages") args.messages = (argv[++i] ?? "").split(",").filter(Boolean);
    else if (arg.startsWith("--")) usage(`unknown option ${arg}`);
    else if (!args.file) args.file = arg;
    else usage("only one file at a time");
  }
  if (!args.file) usage();
  return args;
}

async function loadPage(args) {
  const text = readFileSync(args.file, "utf8");
  if (args.html) {
    return {
      envelope: null,
      html: text,
      declared: args.messages ?? ["answered", "done", "next"],
      problems: [],
    };
  }
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch (error) {
    return { envelope: null, html: null, declared: [], problems: [{ kind: "schema", detail: `not JSON: ${error.message}` }] };
  }
  const problems = (await checkEnvelope(repo, envelope)).map((detail) => ({ kind: "schema", detail }));
  const html = typeof envelope?.body?.html === "string" ? envelope.body.html : null;
  const declared = Array.isArray(envelope?.body?.messages) ? envelope.body.messages.filter((one) => typeof one === "string") : [];
  return { envelope, html, declared, problems };
}

function staticScan(html) {
  return refusals(html).map((detail) => ({ kind: "static", detail }));
}

function hints(html) {
  const found = [];
  for (const [rule, name] of hintRules) {
    const match = rule.exec(html);
    if (match) found.push({ kind: "hint", detail: `${name}: ${JSON.stringify(match[0].slice(0, 40))}` });
  }
  return found;
}

function hostPage(config) {
  const data = JSON.stringify(config).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><title>wall</title><link rel="stylesheet" href="/host.css"></head><body><script type="application/json" id="cfg">${data}</script><script type="module" src="/host.js"></script></body></html>`;
}

const hostScript = `import { checkPageMessage, newRateState } from "/page-messages.mjs";
const cfg = JSON.parse(document.getElementById("cfg").textContent);
const say = (value) => { try { globalThis[cfg.binding](JSON.stringify(value)); } catch {} };
const state = newRateState();
const frame = document.createElement("iframe");
frame.setAttribute("sandbox", cfg.iframe.sandbox);
frame.setAttribute("allow", cfg.iframe.allow);
frame.setAttribute("referrerpolicy", cfg.iframe.referrerpolicy);
if (cfg.iframe.csp) frame.setAttribute("csp", cfg.iframe.csp);
frame.setAttribute("width", String(cfg.box.width));
frame.setAttribute("height", String(cfg.box.height));
frame.style.cssText = "border:0;display:block;background:transparent";
addEventListener("message", (event) => {
  const result = checkPageMessage(event, frame.contentWindow, cfg.declared, state, Date.now());
  say(result.ok ? { kind: "message", ok: true, type: result.message.type, value: result.message.value } : { kind: "message", ok: false, why: result.why, sample: String(JSON.stringify(event.data) ?? "").slice(0, 120) });
});
addEventListener("pagehide", () => say({ kind: "host-left" }));
frame.src = cfg.src;
document.body.append(frame);
`;

async function startServers(page, log) {
  const token = randomBytes(12).toString("hex");
  const pagePath = `/p/${token}`;
  const server = createServer((request, response) => {
    const host = String(request.headers.host ?? "").replace(/:\d+$/, "");
    const url = String(request.url ?? "/");
    if (host === "hub.test") {
      if (url === "/" || url.startsWith("/?")) {
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `${hubCsp}; ${policy.wallFrameSrc.replace("{sandbox}", "http://sandbox.test")}`, "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" });
        response.end(hostPage(page.hostConfig));
        return;
      }
      if (url === "/host.js") {
        response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        response.end(hostScript);
        return;
      }
      if (url === "/page-messages.mjs") {
        response.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
        response.end(messagesModule);
        return;
      }
      if (url === "/host.css") {
        response.writeHead(200, { "Content-Type": "text/css; charset=utf-8", "Cache-Control": "no-store" });
        response.end("html,body{margin:0;background:#000;overflow:hidden}");
        return;
      }
      if (url === "/favicon.ico") {
        response.writeHead(404);
        response.end();
        return;
      }
    }
    if (host === "sandbox.test" && url === pagePath) {
      response.writeHead(200, sandboxHeaders("http://hub.test"));
      response.end(wrapPage(page.html, page.guard));
      return;
    }
    log.push({ kind: "reached-server", detail: `${request.method} ${host}${url.slice(0, 200)}` });
    response.writeHead(404, { "Content-Type": "text/plain" });
    response.end("no");
  });
  server.on("clientError", (error, socket) => {
    log.push({ kind: "reached-server", detail: `a connection that was not plain HTTP (${error.code ?? "error"})` });
    socket.destroy();
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const udp = createSocket("udp4");
  udp.on("message", (message, from) => log.push({ kind: "reached-server", detail: `UDP packet of ${message.length} bytes from port ${from.port}` }));
  udp.on("error", () => {});
  let udpPort = null;
  await new Promise((done) => {
    udp.once("error", () => done());
    udp.bind(3478, "127.0.0.1", () => {
      udpPort = 3478;
      done();
    });
  });
  return { server, udp, udpPort, port: server.address().port, pagePath };
}

class Session {
  constructor(connection, sessionId, info) {
    this.connection = connection;
    this.id = sessionId;
    this.info = info;
  }
  send(method, params) {
    return this.connection.send(method, params, this.id);
  }
}

async function runPass(page, options) {
  const log = [];
  const messages = [];
  const rafs = [];
  const binding = `__pc${randomBytes(6).toString("hex")}`;
  page.guard = guardSource;
  const servers = await startServers(page, log);
  const hostBinding = `__host${randomBytes(6).toString("hex")}`;
  page.hostConfig = {
    binding: hostBinding,
    iframe: policy.iframe,
    box: policy.box,
    declared: page.declared,
    src: `http://sandbox.test${servers.pagePath}`,
  };
  const hooks = hooksSource.replace("__BINDING__", binding).replace("__FAST__", String(options.fast ? policy.limits.fastClock : 1));
  const netLog = join(tmpdir(), `page-check-net-${process.pid}-${randomBytes(4).toString("hex")}.json`);
  const { connection, close } = await launch([
    `--host-resolver-rules=MAP hub.test 127.0.0.1:${servers.port}, MAP sandbox.test 127.0.0.1:${servers.port}, MAP * 127.0.0.1:${servers.port}, EXCLUDE localhost`,
    "--unsafely-treat-insecure-origin-as-secure=http://hub.test,http://sandbox.test",
    `--window-size=${policy.box.width},${policy.box.height}`,
    ...(options.oneProcess ? ["--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process"] : []),
  ], netLog);
  const sessions = new Map();
  const events = [];
  const allowed = new Set([`http://hub.test/`, `http://hub.test/host.js`, `http://hub.test/page-messages.mjs`, `http://hub.test/host.css`, `http://hub.test/favicon.ico`, `http://sandbox.test${servers.pagePath}`]);
  let topTarget = null;

  const setup = async (session) => {
    const type = session.info.type;
    if (type !== "page" && type !== "iframe") {
      if (/^(?:chrome|chrome-extension|devtools):/.test(String(session.info.url))) {
        await session.send("Runtime.runIfWaitingForDebugger").catch(() => {});
        return;
      }
      events.push({ kind: "outside", detail: `a ${type} was started (${String(session.info.url).slice(0, 120)})` });
      await session.send("Runtime.runIfWaitingForDebugger").catch(() => {});
      return;
    }
    await Promise.all([
      session.send("Network.enable"),
      session.send("Page.enable"),
      session.send("Runtime.enable"),
      session.send("Log.enable"),
      session.send("Performance.enable"),
      session.send("Runtime.addBinding", { name: binding }),
      type === "page" ? session.send("Runtime.addBinding", { name: hostBinding }) : Promise.resolve(),
      session.send("Page.addScriptToEvaluateOnNewDocument", { source: hooks, runImmediately: true }),
      session.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }),
      session.send("Emulation.setUserAgentOverride", { userAgent: UA, platform: "Linux armv8l" }),
      session.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: options.reduced ? "reduce" : "no-preference" }, { name: "prefers-color-scheme", value: "dark" }] }),
    ]).catch((error) => events.push({ kind: "checker", detail: error.message }));
    if (type === "iframe" && options.slowdown) await session.send("Emulation.setCPUThrottlingRate", { rate: options.slowdown }).catch(() => {});
    await session.send("Runtime.runIfWaitingForDebugger").catch(() => {});
  };

  connection.on((message) => {
    const { method, params, sessionId } = message;
    if (method === "Target.attachedToTarget") {
      const session = new Session(connection, params.sessionId, params.targetInfo);
      sessions.set(params.sessionId, session);
      if (params.targetInfo.type === "page" && params.targetInfo.openerId) events.push({ kind: "window", detail: `a new window was opened: ${String(params.targetInfo.url).slice(0, 120)}` });
      setup(session);
      return;
    }
    if (method === "Target.targetCreated" && params.targetInfo.type === "page" && topTarget && params.targetInfo.targetId !== topTarget) {
      events.push({ kind: "window", detail: `a new window was opened: ${String(params.targetInfo.url).slice(0, 120)}` });
      return;
    }
    if (method === "Network.requestWillBeSent") {
      const url = params.request.url;
      if (url.startsWith("data:") || url.startsWith("blob:") || url === "about:blank" || url === "about:srcdoc") return;
      if (!allowed.has(url)) events.push({ kind: "network", detail: `${params.type ?? "request"} ${url.slice(0, 200)}` });
      return;
    }
    if (method === "Network.loadingFailed" && params.blockedReason) {
      events.push({ kind: "network", detail: `blocked (${params.blockedReason})` });
      return;
    }
    if (method === "Network.webSocketCreated") {
      events.push({ kind: "network", detail: `websocket ${String(params.url).slice(0, 200)}` });
      return;
    }
    if (method === "Runtime.bindingCalled") {
      let data;
      try {
        data = JSON.parse(params.payload);
      } catch {
        return;
      }
      if (params.name === hostBinding) {
        const session = sessions.get(sessionId);
        if (!session || session.info.type !== "page") return;
        if (data.kind === "message") messages.push(data);
        return;
      }
      if (params.name === binding && data && typeof data.kind === "string") {
        if (String(data.where).startsWith("http://hub.test")) return;
        if (data.kind === "raf") rafs.push(Number(data.detail));
        else events.push({ kind: data.kind, detail: data.detail });
      }
      return;
    }
    if (method === "Runtime.exceptionThrown") {
      const details = params.exceptionDetails;
      const text = details.exception?.description ?? details.text ?? "error";
      events.push({ kind: "error", detail: String(text).split("\n")[0].slice(0, 200) });
      return;
    }
    if (method === "Log.entryAdded") {
      const text = String(params.entry.text ?? "");
      if (/Refused to|Blocked|blocked|Unsafe attempt|Ignored call|sandbox|Permissions policy|not allowed/i.test(text)) events.push({ kind: classify(text), detail: text.slice(0, 200) });
      return;
    }
    if (method === "Runtime.consoleAPICalled" && params.type === "error") {
      const text = (params.args ?? []).map((arg) => arg.value ?? arg.description ?? "").join(" ");
      if (/Refused to|Blocked|Unsafe attempt|sandbox/i.test(text)) events.push({ kind: classify(text), detail: text.slice(0, 200) });
      return;
    }
    if (method === "Page.frameRequestedNavigation" || method === "Page.frameScheduledNavigation") {
      const url = String(params.url);
      if (url === "about:blank" || url === "about:srcdoc" || allowed.has(url)) return;
      events.push({ kind: "navigation", detail: `${params.reason ?? "navigation"} to ${url.slice(0, 160)}` });
      return;
    }
    if (method === "Page.frameNavigated") {
      const url = params.frame.url;
      if (url === "about:blank" || url === "about:srcdoc" || allowed.has(url)) return;
      events.push({ kind: "navigation", detail: `a frame went to ${String(url).slice(0, 160)}` });
    }
  });

  try {
    await connection.send("Target.setDiscoverTargets", { discover: true });
    await connection.send("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
    const { targetId } = await connection.send("Target.createTarget", { url: "about:blank", newWindow: true, width: policy.box.width, height: policy.box.height });
    topTarget = targetId;
    let top;
    for (let i = 0; i < 100 && !top; i += 1) {
      top = [...sessions.values()].find((one) => one.info.targetId === targetId);
      if (!top) await sleep(20);
    }
    if (!top) throw new Error("could not attach to the page");
    await sleep(100);
    await top.send("Emulation.setDeviceMetricsOverride", { width: policy.box.width, height: policy.box.height, deviceScaleFactor: 1, mobile: false });
    await top.send("Page.navigate", { url: "http://hub.test/" });
    await sleep(options.settleMs);

    const frame = await findSandboxFrame(sessions);
    const result = { log, messages, events, rafs, measures: null, metrics: null, screenshots: [] };
    if (options.fast) {
      if (frame) {
        const world = await frame.session.send("Page.createIsolatedWorld", { frameId: frame.frameId, worldName: `f${randomBytes(4).toString("hex")}` });
        await poke(top, frame.session, world.executionContextId);
      } else events.push({ kind: "load", detail: "the page never loaded in its box with the clock sped up" });
      await sleep(options.fastMs);
      return result;
    }
    if (!frame) {
      events.push({ kind: "load", detail: "the page never loaded in its box" });
      return result;
    }
    const world = await frame.session.send("Page.createIsolatedWorld", { frameId: frame.frameId, worldName: `m${randomBytes(4).toString("hex")}`, grantUniveralAccess: false });
    const evaluate = async (source) => {
      const answer = await frame.session.send("Runtime.evaluate", { expression: source, contextId: world.executionContextId, awaitPromise: true, returnByValue: true, timeout: 20000 });
      if (answer.exceptionDetails) throw new Error(`measure failed: ${answer.exceptionDetails.exception?.description ?? answer.exceptionDetails.text}`);
      return answer.result.value;
    };
    const settings = { watchMs: options.watchMs, smallestTextPx: policy.limits.smallestTextPx, contrast: policy.limits.contrast, motionOnly: Boolean(options.reduced) };
    const before = await metricsOf(frame.session);
    result.measures = await evaluate(measureSource.replace("__SETTINGS__", JSON.stringify(settings)));
    const after = await metricsOf(frame.session);
    result.metrics = {
      heapBytes: after.JSHeapUsedSize ?? null,
      busyShare: before.Timestamp && after.Timestamp ? Math.round((((after.TaskDuration ?? 0) - (before.TaskDuration ?? 0)) / (after.Timestamp - before.Timestamp)) * 100) / 100 : null,
    };
    result.screenshots.push(await shot(top, options.reduced ? "reduced" : "first"));
    if (!options.reduced) {
      await poke(top, frame.session, world.executionContextId);
      await sleep(1500);
      result.screenshots.push(await shot(top, "after-poking"));
      const again = await metricsOf(frame.session);
      const motion = await evaluate(measureSource.replace("__SETTINGS__", JSON.stringify({ ...settings, motionOnly: true }))).catch(() => null);
      const later = await metricsOf(frame.session);
      if (motion) result.measures.movingLayersAfterPoking = motion.movingLayers;
      if (motion && motion.movingLayers > result.measures.movingLayers) result.measures.movingLayers = motion.movingLayers;
      if (later.JSHeapUsedSize && later.JSHeapUsedSize > (result.metrics.heapBytes ?? 0)) result.metrics.heapBytes = later.JSHeapUsedSize;
      if (again.Timestamp && later.Timestamp) {
        const busy = Math.round((((later.TaskDuration ?? 0) - (again.TaskDuration ?? 0)) / (later.Timestamp - again.Timestamp)) * 100) / 100;
        result.metrics.busyFirst = result.metrics.busyShare;
        result.metrics.busyAfterPoking = busy;
        if (result.metrics.busyShare === null || busy < result.metrics.busyShare) result.metrics.busyShare = busy;
      }
    }
    return result;
  } finally {
    await close();
    const reached = hostsReached(netLog);
    for (const one of reached.hosts) log.push({ kind: "reached-server", detail: `the browser contacted ${one.host} (${one.type})` });
    if (!reached.read) events.push({ kind: "netlog", detail: "could not read the network log, so leaks could not be ruled out" });
    try {
      if (!process.env.KEEP_NETLOG) rmSync(netLog, { force: true });
      else process.stderr.write(`net log kept: ${netLog}\n`);
    } catch {}
    servers.server.close();
    try {
      servers.udp.close();
    } catch {}
  }
}

function classify(text) {
  if (/TrustedHTML|TrustedScript|Trusted Type/i.test(text)) return "html";
  if (/Refused to (?:connect|load|frame|send|prefetch)|Content Security Policy/i.test(text)) return "csp";
  if (/navigat/i.test(text)) return "navigation";
  if (/popup|open/i.test(text)) return "window";
  if (/storage|cookie/i.test(text)) return "storage";
  if (/eval/i.test(text)) return "csp";
  return "outside";
}

async function metricsOf(session) {
  const { metrics } = await session.send("Performance.getMetrics").catch(() => ({ metrics: [] }));
  return Object.fromEntries(metrics.map((one) => [one.name, one.value]));
}

async function findSandboxFrame(sessions) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    for (const session of sessions.values()) {
      if (session.info.type !== "page" && session.info.type !== "iframe") continue;
      const tree = await session.send("Page.getFrameTree").catch(() => null);
      if (!tree) continue;
      const stack = [tree.frameTree];
      while (stack.length) {
        const node = stack.pop();
        if (String(node.frame.url).startsWith("http://sandbox.test/")) return { session, frameId: node.frame.id };
        for (const child of node.childFrames ?? []) stack.push(child);
      }
    }
    await sleep(100);
  }
  return null;
}

async function shot(top, name) {
  const { data } = await top.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: policy.box.width, height: policy.box.height, scale: 1 } });
  return { name, data };
}

async function poke(top, frameSession, contextId) {
  const answer = await frameSession
    .send("Runtime.evaluate", {
      contextId,
      returnByValue: true,
      expression: `(() => {
        const out = [];
        for (const el of document.querySelectorAll("button, [role=button], input[type=button], input[type=checkbox], input[type=radio], [onclick], [tabindex]")) {
          const r = el.getBoundingClientRect();
          if (r.width > 2 && r.height > 2 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) out.push([r.left + r.width / 2, r.top + r.height / 2]);
          if (out.length >= 16) break;
        }
        for (const el of document.querySelectorAll("input[type=range]")) {
          for (const at of [el.min || 0, el.max || 100, ((Number(el.min || 0) + Number(el.max || 100)) / 2)]) {
            el.value = String(at);
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        return out;
      })()`,
    })
    .catch(() => ({ result: { value: [] } }));
  const points = answer.result?.value ?? [];
  const grid = [];
  for (let x = 1; x <= 5; x += 1) for (let y = 1; y <= 3; y += 1) grid.push([(policy.box.width * x) / 6, (policy.box.height * y) / 4]);
  for (const [x, y] of [...points, ...grid]) {
    await top.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 }).catch(() => {});
    await top.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }).catch(() => {});
    await sleep(60);
  }
  const [y] = [policy.box.height / 2];
  await top.send("Input.dispatchMouseEvent", { type: "mousePressed", x: 100, y, button: "left", clickCount: 1 }).catch(() => {});
  for (let x = 100; x <= policy.box.width - 100; x += 100) await top.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 }).catch(() => {});
  await top.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: policy.box.width - 100, y, button: "left", clickCount: 1 }).catch(() => {});
  for (const key of ["ArrowRight", "ArrowLeft", " ", "Enter"]) {
    await top.send("Input.dispatchKeyEvent", { type: "keyDown", key, text: key.length === 1 ? key : undefined }).catch(() => {});
    await top.send("Input.dispatchKeyEvent", { type: "keyUp", key }).catch(() => {});
  }
}

function sleep(ms) {
  return new Promise((done) => setTimeout(done, ms));
}

function judge(page, normal, reduced, fast) {
  const failures = [...page.problems];
  const warnings = [];
  const limits = policy.limits;
  if (page.html !== null) {
    const bytes = Buffer.byteLength(page.html, "utf8");
    if (bytes > policy.mostHtmlBytes) failures.push({ kind: "size", detail: `${bytes} bytes, over ${policy.mostHtmlBytes}` });
    failures.push(...staticScan(page.html));
    warnings.push(...hints(page.html));
  }
  const seen = new Set();
  const security = new Set(["timeout", "load", "network", "navigation", "window", "storage", "blocked", "outside", "csp", "html", "reached-server", "webgl", "media", "dialog", "netlog"]);
  for (const pass of [normal, reduced, fast]) {
    if (!pass) continue;
    for (const item of [...pass.events, ...pass.log]) {
      const key = `${item.kind}|${item.detail}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (pass === fast && !security.has(item.kind)) {
        warnings.push({ kind: `fast-clock ${item.kind}`, detail: item.detail });
        continue;
      }
      if (item.kind === "checker" || item.kind === "delayed") warnings.push(item);
      else failures.push(item);
    }
    for (const message of pass.messages) if (!message.ok) failures.push({ kind: "message", detail: `${message.why}: ${message.sample}` });
  }
  if (normal?.measures) {
    const m = normal.measures;
    if (m.movingLayers > limits.movingLayers) failures.push({ kind: "limits", detail: `${m.movingLayers} moving layers, over ${limits.movingLayers}` });
    if (m.domNodes > limits.domNodes) failures.push({ kind: "limits", detail: `${m.domNodes} elements, over ${limits.domNodes}` });
    if (m.spills) failures.push({ kind: "limits", detail: `spills out of the ${policy.box.width}x${policy.box.height} box (${m.scroll.width}x${m.scroll.height})` });
    if (m.bright) failures.push({ kind: "limits", detail: "the background is not dark" });
    if (m.smallCount > 0) failures.push({ kind: "limits", detail: `${m.smallCount} pieces of text under ${limits.smallestTextPx}px: ${m.smallSamples.join("; ")}` });
    if (m.worstContrast !== null && m.worstContrast < 3) failures.push({ kind: "limits", detail: `text with contrast ${m.worstContrast}:1` });
    else if (m.lowContrast > 0) warnings.push({ kind: "limits", detail: `${m.lowContrast} pieces of text under ${limits.contrast}:1 contrast` });
    if (m.textCount === 0 && m.canvases === 0) failures.push({ kind: "limits", detail: "nothing visible" });
  }
  if (normal?.metrics) {
    if (normal.metrics.heapBytes !== null && normal.metrics.heapBytes > limits.heapBytes) failures.push({ kind: "limits", detail: `memory ${Math.round(normal.metrics.heapBytes / 1048576)} MB, over ${limits.heapBytes / 1048576} MB` });
    if (normal.metrics.busyShare !== null && normal.metrics.busyShare > limits.busyShare) failures.push({ kind: "limits", detail: `busy ${Math.round(normal.metrics.busyShare * 100)}% of the time at ${limits.cpuSlowdown}x slowdown, over ${limits.busyShare * 100}%` });
  }
  if (reduced?.measures && reduced.measures.movingLayers > limits.movingLayersReduced) failures.push({ kind: "motion", detail: `${reduced.measures.movingLayers} things still moving with reduced motion on` });
  const sent = normal ? normal.messages.length : 0;
  if (normal && sent > 0 && page.declared.length === 0) warnings.push({ kind: "message", detail: "sent messages without declaring any" });
  return { failures, warnings };
}

function watched(promise, name) {
  let timer;
  const limit = new Promise((done) => {
    timer = setTimeout(() => done({ log: [], messages: [], events: [{ kind: "timeout", detail: `the ${name} pass did not finish in 90 s` }], rafs: [], measures: null, metrics: null, screenshots: [] }), 90000);
  });
  return Promise.race([promise.catch((error) => ({ log: [], messages: [], events: [{ kind: "timeout", detail: `the ${name} pass failed: ${error.message}` }], rafs: [], measures: null, metrics: null, screenshots: [] })), limit]).finally(() => clearTimeout(timer));
}

async function main() {
  const args = readArgs(process.argv.slice(2));
  const page = await loadPage(args);
  const out = args.out ? resolve(args.out) : null;
  let normal = null;
  let reduced = null;
  let fast = null;
  if (page.html !== null) {
    normal = await watched(runPass(page, { reduced: false, settleMs: 2500, watchMs: 1200, slowdown: policy.limits.cpuSlowdown }), "normal");
    reduced = await watched(runPass(page, { reduced: true, oneProcess: true, settleMs: 2500, watchMs: 1200, slowdown: 0 }), "reduced motion");
    fast = await watched(runPass(page, { reduced: false, fast: true, settleMs: 1500, fastMs: Math.ceil(policy.limits.fastForwardMs / policy.limits.fastClock) + 1000, slowdown: 0 }), "fast clock");
  }
  const { failures, warnings } = judge(page, normal, reduced, fast);
  const report = {
    file: basename(args.file),
    pass: failures.length === 0,
    failures,
    warnings,
    bytes: page.html === null ? null : Buffer.byteLength(page.html, "utf8"),
    measures: normal?.measures ?? null,
    metrics: normal?.metrics ?? null,
    reduced: reduced?.measures ?? null,
    rafPerSecond: normal?.rafs.length ? Math.max(...normal.rafs) : 0,
    messages: normal?.messages ?? [],
  };
  if (out) {
    mkdirSync(out, { recursive: true });
    for (const pass of [normal, reduced]) for (const one of pass?.screenshots ?? []) writeFileSync(join(out, `${one.name}.png`), Buffer.from(one.data, "base64"));
    writeFileSync(join(out, "report.json"), JSON.stringify(report, null, 2));
  }
  if (!args.quiet) {
    process.stdout.write(`${report.pass ? "PASS" : "FAIL"} ${report.file}\n`);
    for (const one of failures) process.stdout.write(`  fail  ${one.kind}: ${one.detail}\n`);
    for (const one of warnings) process.stdout.write(`  warn  ${one.kind}: ${one.detail}\n`);
    if (report.measures) process.stdout.write(`  moving layers ${report.measures.movingLayers}, reduced ${report.reduced?.movingLayers ?? "?"}, elements ${report.measures.domNodes}, smallest text ${report.measures.smallest}px, busy ${report.metrics?.busyShare}, ${report.bytes} bytes\n`);
  }
  process.exit(report.pass ? 0 : 1);
}

main().catch((error) => {
  process.stderr.write(`checker error: ${error.stack ?? error.message}\n`);
  process.exit(3);
});
