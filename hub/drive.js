// @ts-check
import { createMenu, createPusher, menuOf, setupAfter, spinOf, testMostMs } from "./drive-menu.js";
import { bootWord, sticksOf, times } from "./drive-shared.js";
import { createView, nextEye, troubleOf, troubleWords } from "./drive-view.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-shared.js").Setup} Setup */
/** @typedef {import("./drive-shared.js").Sticks} Sticks */
/** @typedef {import("./drive-shared.js").SticksKind} SticksKind */
/** @typedef {import("./drive-view.js").Trouble} Trouble */
/** @typedef {{ kind: SticksKind, name: string, go: boolean, drive: number, slide: number, spin: number, buttons: number }} Held */
/** @typedef {{ start: () => void, stop: () => void, now: () => Held | null, there: () => { kind: SticksKind, name: string }[] }} Controllers */
/** @typedef {{ createSticks: (parts: { send: (sticks: Sticks) => Promise<unknown>, ageMs: () => number | null, surface: HTMLElement }) => Controllers }} SticksFile */
/** @typedef {{ stop: () => void }} Pretend */
/** @typedef {{ startPretend: (parts: { onStop: (why?: string) => void }) => Pretend | Promise<Pretend> }} PretendFile */

const sticksFile = "./drive-sticks.js";
const pretendFile = "./drive-pretend.js";
const pagesOf = { "drv-camera": "drive-camera.html", "drv-try": "drive-try.html", "drv-room": "drive-pretend.html" };
const sendMostMs = 1000;
const tellMostMs = 5000;
const takeOverMs = times.handOverMs + 300;
const saidMs = 5000;
const readyEveryMs = 1000;
const modeEveryMs = 10_000;
const aloneMs = 1500;

/** @param {string} id @returns {any} */
const part = (id) => document.getElementById(id);
/** @param {string} path @param {RequestInit} [init] @returns {Promise<Response>} */
const ask = (path, init) => fetch(path, init);
/** @param {string} file @returns {Promise<any>} */
const load = (file) => import(file).then((got) => got, () => null);
/** @param {number} ms */
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

const ready = part("drv-ready");
const surface = part("drv-sticks");
const opener = part("drv-open");
const again = part("drv-again");
const menuBox = part("drv-menu");
const touch = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/** @type {Controllers | null} */
let sticks = null;
let sticksAsked = false;
let driving = false;
/** @type {Pretend | null} */
let pretend = null;
let pretendComing = false;
/** @type {Trouble | null} */
let trouble = null;
let guests = false;
let place = "main";
let menuUp = false;
let spinning = false;
let pressing = false;
let busy = false;
let aloneSince = Infinity;
/** @type {Setup | null} */
let wantedSetup = null;
/** @type {Setup | null} */
let restSetup = null;
/** @type {Set<string>} */
const mine = new Set();
/** @type {any} */
let saidTimer = null;
const pusher = createPusher();

/** @param {string} words */
function say(words) {
  const line = part("drv-said");
  line.textContent = words;
  line.hidden = words === "";
  clearTimeout(saidTimer);
  if (words !== "") saidTimer = setTimeout(() => say(""), saidMs);
}

const view = createView({
  host: part("drv-view"),
  ask,
  changes: true,
  heard: onLook,
  troubled(is) {
    trouble = is;
    if (is === "guests") guests = true;
    if (is !== null && is !== "lost") settle();
    show();
  },
  hold: () => sticks?.now()?.kind ?? sticks?.there()[0]?.kind ?? null,
});

/**
 * @param {string} path
 * @param {unknown} body
 * @param {string} [method]
 * @returns {Promise<boolean>}
 */
async function tell(path, body, method = "POST") {
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), tellMostMs);
  try {
    const reply = await ask(`/api/drive${path}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: stop.signal });
    const got = await reply.json().catch(() => null);
    if (reply.ok) {
      if (got?.v === 1) view.take(got);
      return true;
    }
    if (reply.status === 409 && path === "/start") {
      guests = true;
      show();
    } else say(typeof got?.error === "string" ? got.error : troubleWords[troubleOf(reply.status)][0]);
  } catch {
    say(troubleWords.lost[0]);
  } finally {
    clearTimeout(late);
  }
  return false;
}

/** @param {Sticks} one @returns {Promise<unknown>} */
async function send(one) {
  mine.add(`page-${one.boot}`);
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), sendMostMs);
  try {
    const reply = await ask("/api/drive/sticks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(one), keepalive: true, signal: stop.signal });
    return reply.ok ? await reply.json() : null;
  } catch {
    return null;
  } finally {
    clearTimeout(late);
  }
}

const isOn = () => view.look()?.on === true;
const sightMs = () => view.ageMs() ?? (view.look()?.view ? times.pictureForgetMs : null);

function settle() {
  if (driving) sticks?.stop();
  driving = false;
  menuUp = false;
  place = "main";
  menu.hide();
  pretend?.stop();
  pretend = null;
  aloneSince = Infinity;
}

/** @param {Look} look */
function onLook(look) {
  if (look.on) guests = false;
  else {
    settle();
    show();
    return;
  }
  if (!driving && sticks !== null && !spinning) {
    driving = true;
    sticks.start();
  }
  if (look.want !== "pretend" && pretend !== null) {
    pretend.stop();
    pretend = null;
  }
  const alone = look.want === "pretend" && look.stopped === "no-robot" && pretend === null && !pretendComing;
  aloneSince = alone ? Math.min(aloneSince, performance.now()) : Infinity;
  if (look.driver?.go !== true) restSetup = look.setup;
  if (look.menu !== menuUp && !spinning) {
    menuUp = look.menu;
    place = "main";
    pusher.reset();
    if (menuUp) requestAnimationFrame(steer);
  }
  show();
}

function show() {
  const look = view.look();
  const away = guests || (trouble !== null && trouble !== "lost") || look === null || !look.on;
  if (ready.hidden === away) ready.hidden = !away;
  document.body.classList.toggle("drv-menu-up", !away && (menuUp || spinning));
  surface.hidden = away || trouble !== null || !touch || menuUp || sticks === null;
  opener.hidden = away;
  again.hidden = away || menuUp || performance.now() - aloneSince < aloneMs;
  if (away) return showReady(look);
  if (!menuUp && !spinning) return menu.hide();
  menu.show(menuOf({ ...look, setup: wantedSetup ?? look.setup }, place));
}

/** @param {Look | null} look */
function showReady(look) {
  const shut = trouble !== null && trouble !== "lost" ? trouble : guests ? "guests" : trouble !== null && look === null ? trouble : null;
  const robot = look?.robot !== null && look?.robot !== undefined && !look.robot.pretend && look.robot.there;
  part("drv-list").hidden = shut !== null || look === null;
  part("drv-go").hidden = shut !== null || look === null;
  part("drv-links").hidden = shut !== null || look === null;
  part("drv-title").textContent = shut === null ? "Drive mode" : troubleWords[shut][0];
  part("drv-lead").textContent = shut !== null ? troubleWords[shut][1] : look === null ? "Finding the hub" : trouble === "lost" ? "Can't reach the hub, still trying" : robot ? "Ready when you are" : "No robot yet. You can still start, or drive the pretend one";
  const back = part("drv-back");
  back.textContent = shut === "login" ? "Log in" : "Workshop";
  back.setAttribute("href", shut === "login" ? "/#drive" : "/#workshop");
  if (look === null) return;
  const cameras = look.cameras.filter((eye) => eye.kind !== "pretend").map((eye) => eye.name);
  const held = sticks?.there().map((one) => one.name) ?? [];
  part("drv-robot").classList.toggle("drv-good", robot);
  part("drv-robot-says").textContent = robot ? "Ready" : "Not heard yet. Is it on?";
  part("drv-cameras").classList.toggle("drv-good", cameras.length > 0);
  part("drv-cameras-say").textContent = cameras.length > 0 ? cameras.join(", ") : look.want === "pretend" ? "They show once the real robot's started" : "None yet. Any phone or laptop can be one";
  part("drv-controller").classList.toggle("drv-good", held.length > 0);
  part("drv-controller-says").textContent = held.length > 0 ? held.join(", ") : sticks === null && sticksAsked ? "This page can't read one yet. One on the Wi-Fi still drives" : "None yet. Press and let go of a button on it";
  part("drv-start").disabled = busy;
  part("drv-pretend").disabled = busy;
  part("drv-pretend").hidden = robot;
}

async function askMode() {
  if (isOn() || document.hidden) return;
  try {
    const reply = await ask("/api/mode", { cache: "no-store" });
    const got = reply.ok ? await reply.json() : null;
    if (isOn()) return;
    guests = got?.mode === "guest";
    show();
  } catch {
    return;
  }
}

/** @param {"real" | "pretend"} robot */
async function start(robot) {
  if (busy) return;
  busy = true;
  show();
  try {
    if (robot === "real") await tell("/start", { robot });
    else await startPretend();
  } finally {
    busy = false;
    show();
  }
}

async function startPretend() {
  pretendComing = true;
  try {
    const file = /** @type {PretendFile | null} */ (await load(pretendFile));
    if (file === null) return say("The pretend robot isn't here yet");
    if (!(await tell("/start", { robot: "pretend" }))) return;
    pretend?.stop();
    pretend = null;
    const robot = view.look()?.robot;
    if (robot?.pretend === true && robot.there) return;
    pretend = await file.startPretend({
      onStop(why) {
        pretend = null;
        if (typeof why === "string") say(why);
      },
    });
    if (view.look()?.on !== true || view.look()?.want !== "pretend") {
      pretend?.stop();
      pretend = null;
    }
  } catch {
    say("The pretend robot couldn't start on this device");
  } finally {
    pretendComing = false;
  }
}

/** @param {string} file @param {boolean} shut */
async function goTo(file, shut) {
  const there = await ask(file, { method: "HEAD" }).then((reply) => reply.ok, () => false);
  if (!there) return say("That page isn't here yet");
  if (shut && menuUp) await tell("/menu", { open: false });
  window.location.assign(file);
}

/** @param {number} wheel @param {() => boolean} held */
async function spin(wheel, held) {
  const look = view.look();
  if (look === null || spinning) return;
  if (look.robot?.there !== true) return say("Can't hear the robot");
  spinning = true;
  const boot = bootWord();
  const push = spinOf(look.setup.wheels, wheel, look.setup.top);
  let n = 0;
  const one = (/** @type {boolean} */ go) => send(sticksOf({ boot, n: n++, kind: "touch", go, ...(go ? push : { drive: 0 }) }));
  const still = () => held() && !document.hidden && isOn() && trouble === null;
  try {
    if (!(await tell("/menu", { open: false })) || !still()) return;
    await one(false);
    const began = performance.now();
    while (still() && performance.now() - began < testMostMs) {
      const sentAt = performance.now();
      const answer = /** @type {{ yours?: boolean } | null} */ (await one(true));
      if (answer?.yours === false && performance.now() - began > takeOverMs) {
        say("Somebody else is driving");
        break;
      }
      await nap(Math.max(0, times.sticksEveryMs - (performance.now() - sentAt)));
    }
    await one(false);
  } finally {
    if (isOn()) await tell("/menu", { open: true });
    spinning = false;
    pusher.reset();
    const now = view.look();
    if (now?.on === true) onLook(now);
    else show();
  }
}

/** @param {string} key @param {"here" | "own" | "far"} [by] */
async function pick(key, by = "here") {
  const look = view.look();
  if (look === null || !look.on || spinning) return;
  const [what, which] = key.split(":");
  if (what === "main" || what === "wheels" || what === "wheel") {
    const from = place;
    place = key;
    menu.show(menuOf(look, place), what === "main" ? "wheels" : what === "wheel" ? `spin:${which}` : from.startsWith("wheel:") ? from : look.setup.wheels);
    return;
  }
  if (what === "drive") return void (await tell("/menu", { open: false }));
  if (what === "leave") return void (await tell("/stop", {}));
  if (what === "view") return void (await tell("/view", { to: which }));
  if (what === "camera" || what === "try") {
    if (by === "far") return say("Tap that one on the screen itself");
    return goTo(pagesOf[what === "try" ? "drv-try" : "drv-camera"], what === "camera");
  }
  if (what === "spin") {
    if (by === "far") return say("Hold that one on a phone or laptop");
    return spin(Number(which), by === "own" ? () => sticks?.now()?.go === true : () => pressing);
  }
  if (what === "pretend" || what === "real") {
    await start(what);
    if (menuUp) await tell("/menu", { open: false });
    return;
  }
  const next = setupAfter((by === "far" ? restSetup : wantedSetup) ?? look.setup, key);
  if (next === null) return;
  wantedSetup = next;
  show();
  await tell("/setup", next, "PUT");
  if (wantedSetup === next) wantedSetup = null;
  show();
}

/** @param {string} key */
function press(key) {
  pressing = true;
  void pick(key);
}

function letGo() {
  pressing = false;
}

const menu = createMenu({ box: menuBox, pick: (key) => void pick(key), hold: press });

/** @returns {{ pushed: { go: boolean, drive: number } | null, far: boolean }} */
function menuPush() {
  const driver = view.look()?.driver ?? null;
  if (driver !== null && !mine.has(driver.id)) return { pushed: driver.id.startsWith("page-") ? null : driver, far: true };
  return { pushed: sticks?.now() ?? null, far: false };
}

function steer() {
  if (!menuUp) return;
  requestAnimationFrame(steer);
  if (spinning || document.hidden) return;
  const { pushed, far } = menuPush();
  const { move, pick: picked } = pusher.read(pushed, performance.now());
  if (move !== 0) menu.move(move);
  if (picked) void pick(menu.at(), far ? "far" : "own");
}

function fullScreen() {
  if (document.fullscreenElement) return;
  document.documentElement.requestFullscreen?.({ navigationUI: "hide" })?.catch(() => undefined);
}

async function stayAwake() {
  if (document.hidden) return;
  try {
    await navigator.wakeLock?.request("screen");
  } catch {
    return;
  }
}

/** @param {KeyboardEvent} event */
function onKey(event) {
  if (event.type === "keyup") letGo();
  if (!isOn() || event.ctrlKey || event.altKey || event.metaKey) return;
  const { key } = event;
  if (key === " " && (sticks !== null || menuUp)) {
    event.preventDefault();
    if (sticks === null && event.type === "keydown" && !event.repeat) press(menu.at());
    return;
  }
  if (event.type !== "keydown") return;
  if (menuUp) {
    if (key === "ArrowUp" || key === "ArrowLeft") menu.move(-1);
    else if (key === "ArrowDown" || key === "ArrowRight") menu.move(1);
    else if (key === "Enter" && !event.repeat) press(menu.at());
    else if (key !== "Enter") return withoutSticks(event);
    event.preventDefault();
    return;
  }
  withoutSticks(event);
}

/** @param {KeyboardEvent} event */
function withoutSticks({ key, repeat }) {
  if (sticks !== null || repeat) return;
  if (key === "m" || key === "M") void tell("/menu", { open: !menuUp });
  if (key === "v" || key === "V") swap();
}

function swap() {
  const next = nextEye(view.look());
  if (next !== null) void tell("/view", { to: next.id });
}

document.body.classList.toggle("drv-touch", touch);
document.addEventListener("keydown", onKey);
document.addEventListener("keyup", onKey);
for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, letGo);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return letGo();
  view.wake();
  void stayAwake();
  void askMode();
});
document.addEventListener("pointermove", () => view.stir());
part("drv-view").addEventListener("click", (/** @type {Event} */ event) => {
  view.stir();
  if (/** @type {Element} */ (event.target).closest(".drv-next") !== null) {
    /** @type {HTMLElement} */ (view.next).blur();
    return swap();
  }
  if (isOn()) fullScreen();
});
opener.addEventListener("click", () => {
  opener.blur();
  void tell("/menu", { open: !menuUp });
});
again.addEventListener("click", () => {
  again.blur();
  void start("pretend");
});
part("drv-start").addEventListener("click", () => void start("real"));
part("drv-pretend").addEventListener("click", () => void start("pretend"));
for (const [id, file] of Object.entries(pagesOf)) {
  part(id).addEventListener("click", (/** @type {Event} */ event) => {
    event.preventDefault();
    void goTo(file, false);
  });
}
setInterval(() => {
  if (!document.hidden && (!isOn() || aloneSince !== Infinity)) show();
}, readyEveryMs);
setInterval(() => void askMode(), modeEveryMs);

view.facts.append(opener);
view.start();
show();
void stayAwake();
void askMode();
void load(sticksFile).then((/** @type {SticksFile | null} */ file) => {
  sticksAsked = true;
  if (file !== null) sticks = file.createSticks({ send, ageMs: sightMs, surface });
  const look = view.look();
  if (look !== null) onLook(look);
  else show();
});
