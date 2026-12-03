import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const places = {
  linux: ["/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium"],
  darwin: ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium"],
  win32: [
    join(process.env.PROGRAMFILES ?? "C:\\Program Files", "Google\\Chrome\\Application\\chrome.exe"),
    join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Google\\Chrome\\Application\\chrome.exe"),
    join(process.env.LOCALAPPDATA ?? "C:\\", "Google\\Chrome\\Application\\chrome.exe"),
    join(process.env["PROGRAMFILES(X86)"] ?? "C:\\Program Files (x86)", "Microsoft\\Edge\\Application\\msedge.exe"),
  ],
};

export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const found = (places[process.platform] ?? []).find((place) => existsSync(place));
  if (!found) throw new Error("Chrome not found: set CHROME to its path");
  return found;
}

export async function launch(extraArgs, netLog) {
  const profile = mkdtempSync(join(tmpdir(), "page-check-"));
  if (process.env.PREDICT_OFF) {
    mkdirSync(join(profile, "Default"), { recursive: true });
    writeFileSync(join(profile, "Default", "Preferences"), JSON.stringify({ net: { network_prediction_options: 2 } }));
  }
  const args = [
    "--headless=new",
    "--remote-debugging-pipe",
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    "--disable-component-update",
    "--disable-sync",
    "--disable-default-apps",
    "--disable-extensions",
    "--disable-domain-reliability",
    "--disable-client-side-phishing-detection",
    "--disable-features=Translate,OptimizationHints,MediaRouter,InterestFeedContentSuggestions,AutofillServerCommunication,CertificateTransparencyComponentUpdater",
    "--metrics-recording-only",
    "--mute-audio",
    "--hide-scrollbars",
    "--force-color-profile=srgb",
    ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
    ...extraArgs,
    ...(netLog ? [`--log-net-log=${netLog}`, "--net-log-capture-mode=Everything"] : []),
    "about:blank",
  ];
  const child = spawn(findChrome(), args, { stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr = (stderr + chunk).slice(-4000);
  });
  const connection = new Connection(child.stdio[3], child.stdio[4]);
  const exited = new Promise((done) => child.once("exit", done));
  const close = async () => {
    try {
      await Promise.race([connection.send("Browser.close"), new Promise((done) => setTimeout(done, 3000))]);
    } catch {}
    await Promise.race([exited, new Promise((done) => setTimeout(done, 5000))]);
    child.kill("SIGKILL");
    await new Promise((done) => setTimeout(done, 100));
    try {
      rmSync(profile, { recursive: true, force: true });
    } catch {}
  };
  const killer = () => child.kill("SIGKILL");
  process.on("exit", killer);
  child.on("exit", () => connection.dead(`Chrome exited: ${stderr.slice(-400)}`));
  return { connection, close };
}

export class Connection {
  constructor(writable, readable) {
    this.writable = writable;
    this.nextId = 1;
    this.waiting = new Map();
    this.listeners = [];
    this.buffer = "";
    this.gone = null;
    readable.setEncoding("utf8");
    readable.on("data", (chunk) => this.take(chunk));
  }

  take(chunk) {
    this.buffer += chunk;
    let end;
    while ((end = this.buffer.indexOf("\0")) !== -1) {
      const text = this.buffer.slice(0, end);
      this.buffer = this.buffer.slice(end + 1);
      const message = JSON.parse(text);
      if (message.id !== undefined && this.waiting.has(message.id)) {
        const { done, fail, method } = this.waiting.get(message.id);
        this.waiting.delete(message.id);
        if (message.error) fail(new Error(`${method}: ${message.error.message}`));
        else done(message.result);
      } else if (message.method) {
        for (const listener of this.listeners) listener(message);
      }
    }
  }

  dead(why) {
    this.gone = why;
    for (const { fail } of this.waiting.values()) fail(new Error(why));
    this.waiting.clear();
  }

  send(method, params = {}, sessionId, waitMs = 15000) {
    if (this.gone) return Promise.reject(new Error(this.gone));
    const id = this.nextId++;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        if (!this.waiting.has(id)) return;
        this.waiting.delete(id);
        fail(new Error(`${method}: no answer in ${waitMs} ms`));
      }, waitMs);
      this.waiting.set(id, { done: (value) => (clearTimeout(timer), done(value)), fail: (error) => (clearTimeout(timer), fail(error)), method });
      this.writable.write(JSON.stringify(message) + "\0");
    });
  }

  on(listener) {
    this.listeners.push(listener);
  }
}
