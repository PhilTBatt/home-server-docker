// @ts-check
import { createShell } from "./shell.js";

const worker = "/app-worker.js";
const triedKey = "home-hub-demo-tried";
const shell = createShell({ onRestart: () => start(true) });
/** @type {Worker | null} */
let hub = null;
/** @type {(() => void) | null} */
let letGo = null;

const channel = (/** @type {{ postMessage: (message: unknown, ports: Transferable[]) => void }} */ to, /** @type {unknown} */ message) => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = ({ data }) => (port1.close(), done(data));
  to.postMessage(message, [port2]);
});

async function inCharge() {
  const workers = navigator.serviceWorker;
  await workers.register(worker, { scope: "/" });
  await workers.ready;
  if (workers.controller !== null) return true;
  await new Promise((done) => {
    workers.addEventListener("controllerchange", done, { once: true });
    setTimeout(done, 4_000);
  });
  return workers.controller !== null;
}

const onlyOne = () => new Promise((done) => {
  if (navigator.locks === undefined) return done(undefined);
  navigator.locks.request("home-hub-demo", { steal: true }, () => new Promise((free) => {
    letGo = () => free(undefined);
    done(undefined);
  })).catch(() => {
    hub?.terminate();
    hub = null;
    shell.failed("It's open in another tab now, and runs in one at a time.", { title: "The hub moved to another tab", help: false });
  });
});

/** @param {boolean} [again] */
async function start(again = false) {
  hub?.terminate();
  hub = null;
  if (again) {
    localStorage.clear();
    sessionStorage.clear();
  }
  shell.progress("Getting the hub's code", 0.05);
  if (!("serviceWorker" in navigator) || typeof DecompressionStream === "undefined") return shell.failed("This browser can't run the hub inside a page.");
  try {
    if (!(await inCharge())) {
      if (sessionStorage.getItem(triedKey) !== null) return shell.failed("This browser wouldn't let the page run a hub inside itself.");
      sessionStorage.setItem(triedKey, "1");
      return location.reload();
    }
    sessionStorage.removeItem(triedKey);
    letGo?.();
    await onlyOne();
  } catch {
    return shell.failed("This browser wouldn't let the page run a hub inside itself.");
  }
  shell.progress("Getting the hub's code", 0.15);
  const made = new Worker("/hub-worker.js", { type: "module" });
  hub = made;
  made.addEventListener("error", () => shell.failed("The hub's code didn't load."));
  made.addEventListener("message", ({ data }) => {
    if (made !== hub) return;
    if (data.progress !== undefined) shell.progress(data.progress, data.share);
    if (data.failed !== undefined) {
      console.error(data.failed);
      shell.failed("The hub stopped while it was starting.");
    }
    if (data.ready !== true) return;
    shell.ready({
      tv: "/wall.html",
      phone: "/?phone",
      putOnWall: (/** @type {string} */ page) => channel(made, { wall: page }),
      askJarvis: (/** @type {string} */ words) => channel(made, { words }),
    });
  });
}

navigator.serviceWorker?.addEventListener("message", ({ data, ports }) => {
  if (data?.demo !== undefined) hub?.postMessage(data.demo, [...ports]);
});
void start();
