// @ts-check
import { atRest, findingsOf, isNewReport, isStill, thresholds, turnsAlone } from "./drive-check.js";
import { clearMm, createMenu, createPusher, menuOf, setupAfter, spinOf, testMostMs } from "./drive-menu.js";
import { bootWord, sticksOf, times, wheelNames } from "./drive-shared.js";
import { drawGuide, handPath, heardLately, isHandNow, setNames, usedLately } from "./nunchuk-guide.js";
import { againWords, createView, delayWords, nextEye, saysFor, slowFromMs, troubleOf, troubleWords } from "./drive-view.js";
import { createWander, pickHeld, wanderId } from "./drive-wander.js";

/** @typedef {import("./drive-shared.js").Look} Look */
/** @typedef {import("./drive-shared.js").Setup} Setup */
/** @typedef {import("./drive-shared.js").Sticks} Sticks */
/** @typedef {import("./drive-sticks.js").HandSticks} HandSticks */
/** @typedef {import("./nunchuk-guide.js").HandNow} HandNow */
/** @typedef {import("./drive-view.js").Trouble} Trouble */
/** @typedef {import("./drive-check.js").Findings} Findings */
/** @typedef {import("./drive-check.js").Seen} Seen */
/** @typedef {{ drive: number, slide: number, spin: number }} Push */
/** @typedef {{ yours?: boolean, near?: number | null, stopped?: import("./drive-shared.js").Stopped | null }} Answer */
/** @typedef {typeof import("./drive-sticks.js")} SticksFile */
/** @typedef {ReturnType<SticksFile["createSticks"]>} Controllers */
/** @typedef {typeof import("./drive-pretend.js")} PretendFile */
/** @typedef {ReturnType<PretendFile["startPretend"]>} Pretend */

const sticksFile = "./drive-sticks.js";
const pretendFile = "./drive-pretend.js";
const pagesOf = { "drv-past": "drive-log.html", "drv-camera": "drive-camera.html", "drv-try": "drive-try.html", "drv-room": "drive-pretend.html", "drv-drone": "drone.html" };
const sendMostMs = 1000;
const tellMostMs = 5000;
const filmSettledMs = 1000;
const takeOverMs = times.handOverMs + 300;
const saidMs = 5000;
const readyEveryMs = 1000;
const modeEveryMs = 10_000;
const aloneMs = 1500;
const theirsMs = 1500;
const knownMs = 1000;
const handEveryMs = 200;
const askHandEveryMs = 1000;
const aheadDegrees = 20;
const aheadOldMs = 1000;
const tapEndMs = 350;
const himStopMs = 1000;
const nothingTold = Object.freeze({ head: "", parts: [] });
const jarvisId = "jarvis";
const firstTries = 3;
const otherSays = "Somebody else is driving";
const jarvisSays = "Jarvis is driving. Stop him first";
const closeSays = "Something's close in front, so it can't be tried here. Give it half a metre of room";

/** @param {string} id @returns {any} */
const part = (id) => document.getElementById(id);
/** @param {string} path @param {RequestInit} [init] @returns {Promise<Response>} */
const ask = async (path, init) => {
  const reply = await fetch(path, init);
  if (path.startsWith("/api/drive/live") && reply.ok) filmed(reply.headers.get("x-filming") === "1");
  return reply;
};
/** @param {string} file @returns {Promise<any>} */
const load = (file) => import(file).then((got) => got, () => null);
/** @param {number} ms */
const nap = (ms) => new Promise((done) => setTimeout(done, ms));

const ready = part("drv-ready");
const surface = part("drv-sticks");
const opener = part("drv-open");
const again = part("drv-again");
const hand = part("drv-hand");
const handBack = part("drv-hand-back");
const menuBox = part("drv-menu");
const touch = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;

/** @type {Controllers | null} */
let sticks = null;
let sticksAsked = false;
let driving = false;
/** @type {Pretend | null} */
let pretend = null;
let pretendComing = false;
let mineEndedAt = -Infinity;
let ownSent = 0;
let hubHasGo = false;
let goComing = false;
let refusedAt = Infinity;
/** @type {boolean | null} */
let pictureHere = null;
/** @type {boolean | null} */
let watched = null;
/** @type {HandNow | null} */
let handNow = null;
let handAsked = 0;
let inHand = false;
let stopping = false;
let filming = false;
let filmAsking = false;
let filmHeard = false;
let filmSince = -Infinity;
/** @type {any} */
let filmTimer = null;
/** @type {number | null} */
let screenMs = null;
/** @type {Trouble | null} */
let trouble = null;
let guests = false;
let place = "main";
let menuUp = false;
let spinning = false;
let pressing = false;
let lets = 0;
let ownLets = 0;
/** @type {{ shut: boolean, menu: boolean, other: boolean } | null} */
let run = null;
let busy = false;
let aloneSince = Infinity;
/** @type {Setup | null} */
let wantedSetup = null;
/** @type {Setup | null} */
let restSetup = null;
let restWiring = false;
/** @type {Findings} */
let told = nothingTold;
/** @type {((seen: Seen) => void) | null} */
let watching = null;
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

/** @param {boolean} on */
function filmed(on) {
  filmHeard = on;
  if (filmAsking || filming === on) return;
  const early = filmSettledMs - (performance.now() - filmSince);
  if (early > 0) {
    clearTimeout(filmTimer);
    filmTimer = setTimeout(() => filmed(filmHeard), early);
    return;
  }
  const alone = filming && isOn();
  filming = on;
  filmSince = performance.now();
  showFilm();
  if (alone) say("Recording has stopped");
}

function showFilm() {
  for (const id of ["drv-film", "drv-hand-film"]) {
    part(id).textContent = filming ? "Recording" : "Record";
    part(id).setAttribute("aria-pressed", String(filming));
  }
}

async function film() {
  if (filmAsking) return;
  filmAsking = true;
  const want = !filming;
  try {
    if (!(await tell("/film", { on: want }))) return;
    filming = want;
    filmSince = performance.now();
    showFilm();
    say(want ? "Recording while you drive, until you press it again or leave drive mode. It's kept on the server" : "Not recording any more");
  } finally {
    filmAsking = false;
  }
}

const view = createView({
  host: part("drv-view"),
  ask,
  changes: true,
  heard: onLook,
  troubled(is) {
    trouble = is;
    if (is === "guests") guests = true;
    if (is !== null && is !== "lost") {
      wander.away();
      settle();
    }
    show();
  },
  hold() {
    const kind = sticks?.now()?.kind ?? sticks?.there()[0]?.kind ?? null;
    return kind === null ? null : holdOf(kind);
  },
  holds: holdOf,
  again: heldOn,
  himStop: stopHim,
  himChanged: () => show(),
  peek: part("drv-hand-shot"),
});

const wander = createWander({ box: part("drv-wander"), big: part("drv-wander-big"), small: part("drv-wander-small"), button: part("drv-wander-stop"), ask, say });

/** @returns {Promise<boolean>} */
async function stopHim() {
  const post = (/** @type {string} */ path, /** @type {unknown} */ body, /** @type {number} */ ms) => ask(`/api/drive${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true, signal: AbortSignal.timeout(ms) }).then((reply) => reply.ok, () => false);
  return (await post("/himself/end", { why: "asked", say: "" }, himStopMs)) || post("/stop", {}, tellMostMs);
}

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
      if (path === "/race") view.takeRace(got);
      else if (got?.v === 1) view.take(got);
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

/** @param {import("./drive-shared.js").SticksKind} kind @returns {import("./drive-view.js").Hold} */
function holdOf(kind) {
  return kind === "nunchuk" && handNow?.steer === "stick" ? "nunchuk-stick" : kind;
}

/** @param {Partial<import("./nunchuk-guide.js").HandNow> | null} choice @returns {Promise<void>} */
async function askHand(choice = null) {
  const number = (handAsked += 1);
  try {
    const reply = await ask(handPath, { cache: "no-store", headers: { "x-screen": view.screen, ...(choice === null ? {} : { "Content-Type": "application/json" }) }, ...(choice === null ? {} : { method: "PUT", body: JSON.stringify(choice) }), signal: AbortSignal.timeout(tellMostMs) });
    const got = await reply.json().catch(() => null);
    if (!reply.ok && choice !== null) say(typeof got?.error === "string" ? got.error : troubleWords[troubleOf(reply.status)][0]);
    if (number !== handAsked) return;
    if (!reply.ok || !isHandNow(got)) return;
    handNow = got;
    inHand = heardLately(got) && sticks?.now()?.go !== true && (inHand || usedLately(got));
    if (!plugged()) watched = got.sightMs !== null;
    if (isOn()) show();
  } catch {
    if (choice !== null) say(troubleWords.lost[0]);
  }
}

/** @param {Sticks | HandSticks} one @param {(reply: Response | null) => void} [came] @returns {Promise<any>} */
async function send(one, came) {
  mine.add(`page-${one.boot}`);
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), sendMostMs);
  try {
    const reply = await ask("y" in one ? handPath : "/api/drive/sticks", { method: "POST", headers: { "Content-Type": "application/json", "x-screen": view.screen }, body: JSON.stringify(one), keepalive: true, signal: stop.signal });
    came?.(reply);
    return reply.ok ? await reply.json() : null;
  } catch {
    came?.(null);
    return null;
  } finally {
    clearTimeout(late);
  }
}

/** @param {Sticks | HandSticks} one @returns {Promise<any>} */
async function sendOwn(one) {
  const number = (ownSent += 1);
  if (!one.go) hubHasGo = false;
  goComing = one.go;
  const got = await send(one, (reply) => {
    const ms = reply?.headers.get("x-sight-ms") ?? null;
    if (number !== ownSent) return;
    screenMs = ms === null ? null : Number(ms);
    if (reply?.ok === true) watched = ms !== null;
  });
  if (number === ownSent) {
    goComing = false;
    hubHasGo = got !== null && one.go;
  }
  if (typeof got?.set === "string" && handNow !== null && got.set !== handNow.set) void askHand();
  refusedAt = one.go && got?.yours === false && got.stopped === "let-go" ? Math.min(refusedAt, performance.now()) : Infinity;
  return got;
}

/** @returns {Promise<boolean>} */
async function hubKnows() {
  const until = performance.now() + knownMs;
  const known = () => hubHasGo || (sticks?.now()?.go !== true && !goComing);
  while (!known() && performance.now() < until) await nap(10);
  return known();
}

const isOn = () => view.look()?.on === true;
/** @returns {boolean | null} */
const tilting = () => {
  const kinds = touch ? (sticks?.there().map((one) => one.kind) ?? []) : [];
  return kinds.includes("tilt") ? true : kinds.includes("touch") ? false : null;
};
const sightMs = () => (handUp() ? screenMs : view.ageMs()) ?? (view.look()?.view ? times.pictureForgetMs : null);

function heldOn() {
  return performance.now() - refusedAt > times.handOverMs;
}

function stopped() {
  stopping = false;
  show();
}

const plugged = () => touch && sticks?.plugged() === true;
const holding = () => plugged() || (touch && inHand);
const handUp = () => holding() && !(pictureHere ?? watched === false);

function endPretend() {
  if (pretend === null) return;
  pretend.stop();
  pretend = null;
  mineEndedAt = performance.now();
}

const pretendThere = () => view.look()?.robot?.pretend === true && view.look()?.robot?.there === true;

function settle() {
  if (driving) sticks?.stop();
  driving = false;
  menuUp = false;
  place = "main";
  told = nothingTold;
  menu.hide();
  endPretend();
  aloneSince = Infinity;
}

/** @param {Look} look */
const otherDriver = ({ driver }) => (driver === null || mine.has(driver.id) ? null : driver);

/** @param {{ shut: boolean, menu: boolean, other: boolean }} now @param {Look} look */
function notice(now, look) {
  if (look.menu) now.menu ||= now.shut;
  else {
    const other = otherDriver(look);
    now.shut = true;
    now.other ||= other?.id === jarvisId || other?.id === wanderId || (other?.go === true && look.stopped === null);
  }
}

/** @param {Look} look */
function onLook(look) {
  wander.look(look);
  if (run !== null) notice(run, look);
  watching?.({ at: performance.now(), look });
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
  if (look.want !== "pretend") endPretend();
  const alone = look.want === "pretend" && look.stopped === "no-robot" && pretend === null && !pretendComing;
  aloneSince = alone ? Math.min(aloneSince, performance.now()) : Infinity;
  if (look.driver?.go !== true) {
    restSetup = look.setup;
    restWiring = wiringOn(look);
  }
  if (look.menu !== menuUp && !spinning) {
    menuUp = look.menu;
    place = "main";
    told = nothingTold;
    pusher.reset();
    if (menuUp) requestAnimationFrame(steer);
    void askHand();
  }
  show();
}

function show() {
  if (stopping) return;
  const look = view.look();
  const away = guests || (trouble !== null && trouble !== "lost") || look === null || !look.on;
  if (ready.hidden === away) ready.hidden = !away;
  document.body.classList.toggle("drv-menu-up", !away && (menuUp || spinning));
  if (!holding()) pictureHere = watched = null;
  const up = !away && handUp();
  document.body.classList.toggle("drv-in-hand", up);
  hand.hidden = !up;
  handBack.hidden = away || up || !holding();
  view.blind(up);
  if (up) showHand(look);
  if (guests) view.himself.away();
  surface.hidden = away || up || trouble !== null || !touch || menuUp || sticks === null || view.himself.on();
  opener.hidden = away;
  part("drv-film").hidden = away || up || (menuUp && !filming);
  part("drv-turn").hidden = away || up || menuUp || look.view === null;
  again.hidden = away || up || menuUp || performance.now() - aloneSince < aloneMs;
  if (away) return showReady(look);
  if (!menuUp && !spinning) return menu.hide();
  menu.show(menuOf({ ...look, setup: wantedSetup ?? look.setup }, place, tilting(), view.race(), nunchukHere(), told));
}

/** @param {Look} look */
function showHand(look) {
  const words = saysFor({ look, trouble, ageMs: 0, hold: holdOf("nunchuk"), again: heldOn() });
  const set = handNow?.set ?? "robot";
  if (set !== "robot" && look.stopped === "let-go") Object.assign(words, { big: `It works ${setNames[set].toLowerCase()} now`, small: "Pick Follow the screen in the menu to drive with it" });
  const him = view.himself.card();
  if (him !== null) Object.assign(words, { big: him.title, small: him.big || him.say });
  const itself = wander.strip();
  if (itself !== null) Object.assign(words, itself);
  const slow = screenMs !== null && screenMs > slowFromMs;
  const sight = look.view === null || !plugged() ? "" : screenMs === null ? "No other screen is showing the picture, so it goes slowly. Open drive mode on the one you're watching" : slow ? `The screen you're watching is ${delayWords(screenMs)} behind, so it goes slower` : "";
  for (const [id, says] of [["drv-hand-big", words.big || "Driving"], ["drv-hand-small", words.big === againWords ? "" : words.small], ["drv-hand-sight", sight], ["drv-hand-facts", factsOf(look)], ["drv-hand-set", handNow === null ? "" : `What it does now: ${setNames[set].toLowerCase()}`]]) if (part(id).textContent !== says) part(id).textContent = says;
  part("drv-hand-none").textContent = look.view === null ? "No camera is on" : view.ageMs() === null ? "Waiting for a picture" : "";
  drawGuide(part("drv-hand-does"), handNow?.does ?? []);
}

/** @param {Look} look @returns {boolean} */
const wiringOn = (look) => /** @type {Look & { wiring?: boolean }} */ (look).wiring === true;
const nunchukHere = () => (plugged() || handNow?.heardMs !== null ? handNow : null);

/** @param {Look} look @returns {string} */
function factsOf({ setup, echoes }) {
  const ahead = echoes.flatMap((one) => (one.mm !== null && Math.abs(one.a) <= aheadDegrees && one.ageMs < aheadOldMs ? [one.mm] : []));
  return `Top speed ${setup.top}%. ${ahead.length === 0 ? "Nothing heard close ahead" : `Nearest thing ahead ${(Math.min(...ahead) / 1000).toFixed(1)} m`}`;
}

async function stopNow() {
  wander.quit();
  sticks?.stop();
  driving = false;
  await tell("/stop", {});
}

/** @param {Look | null} look */
function showReady(look) {
  const shut = trouble !== null && trouble !== "lost" ? trouble : guests ? "guests" : trouble !== null && look === null ? trouble : null;
  const robot = look?.robot !== null && look?.robot !== undefined && !look.robot.pretend && look.robot.there;
  part("drv-list").hidden = shut !== null || look === null;
  part("drv-go").hidden = shut !== null || look === null;
  part("drv-links").hidden = shut !== null || look === null;
  part("drv-title").textContent = shut === null ? "Drive mode" : troubleWords[shut][0];
  part("drv-lead").textContent = shut !== null ? troubleWords[shut][1] : look === null ? "Finding the hub" : trouble === "lost" ? "Can't reach the hub, still trying" : view.himself.ended() !== null ? view.himself.ended() : robot ? "Ready when you are" : "No robot yet. You can still start, or drive the pretend one";
  const back = part("drv-back");
  back.textContent = shut === "login" ? "Log in" : "Workshop";
  back.setAttribute("href", shut === "login" ? "/#drive" : "/#workshop");
  if (look === null) return;
  const cameras = look.cameras.filter((eye) => eye.kind !== "pretend").map((eye) => eye.name);
  const held = sticks?.there().map((one) => one.name) ?? [];
  part("drv-robot").classList.toggle("drv-good", robot);
  part("drv-robot-says").textContent = robot ? "Ready" : "Not heard yet. Is it on?";
  part("drv-cameras").classList.toggle("drv-good", cameras.length > 0);
  part("drv-cameras-say").textContent = cameras.length > 0 ? cameras.join(", ") : "None yet. Any phone or laptop can be one";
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
    const theirs = pretend === null && pretendThere() && performance.now() - mineEndedAt > times.robotGoneMs * 2;
    if (!(await tell("/start", { robot: "pretend" }))) return;
    endPretend();
    const until = performance.now() + theirsMs;
    while (theirs && !pretendThere() && performance.now() < until) await nap(50);
    if (pretendThere()) return;
    pretend = await file.startPretend({
      onStop(why) {
        pretend = null;
        if (typeof why === "string") say(why);
      },
    });
    if (view.look()?.on !== true || view.look()?.want !== "pretend") endPretend();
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

/**
 * @param {() => boolean} held
 * @param {Push} first
 * @param {(send: (push: Push | null, next?: Push) => Promise<boolean>) => Promise<void>} work
 */
async function whileHeld(held, first, work) {
  const look = view.look();
  if (look === null || spinning) return;
  if (look.robot?.there !== true) return say("Can't hear the robot");
  if (view.himself.on() || look.driver?.id === jarvisId) return say(jarvisSays);
  spinning = true;
  const now = { shut: false, menu: false, other: false };
  run = now;
  const boot = bootWord();
  let n = 0;
  const one = (/** @type {Push | null} */ push) => send(sticksOf({ boot, n: n++, kind: "touch", go: push !== null, ...(push ?? { drive: 0 }) }));
  const still = () => held() && !now.menu && !document.hidden && isOn() && trouble === null && view.look()?.robot?.there === true;
  const close = (/** @type {Answer | null} */ answer, /** @type {Push} */ push) => {
    const is = push.drive > 0 && typeof answer?.near === "number" && answer.near < clearMm;
    if (is) say(closeSays);
    return is;
  };
  const others = (/** @type {Answer | null} */ answer, /** @type {Push | null} */ push, /** @type {number} */ forMs) => {
    const going = answer?.stopped === null && (push === null || answer.yours === false);
    const kept = forMs > takeOverMs && (push === null ? otherDriver(/** @type {Look} */ (view.look()))?.go === true : answer?.yours === false);
    const is = now.other || view.himself.on() || going || kept;
    if (is) say(otherSays);
    return is;
  };
  const firstAnswer = async () => {
    for (let turn = 0; turn < firstTries && still(); turn++) {
      const answer = /** @type {Answer | null} */ (await one(null));
      if (answer !== null) return answer;
      await nap(times.sticksEveryMs);
    }
    if (still()) say(troubleWords.lost[0]);
    return null;
  };
  try {
    if (!(await tell("/menu", { open: false })) || !still()) return;
    const heard = await firstAnswer();
    if (heard === null || !still() || others(heard, null, 0) || close(heard, first)) return;
    const began = performance.now();
    await work(async (push, next = first) => {
      if (!still() || others(null, push, 0)) return false;
      const sentAt = performance.now();
      const answer = /** @type {Answer | null} */ (await one(push));
      if (!still() || others(answer, push, performance.now() - began) || close(answer, push ?? next)) return false;
      await nap(Math.max(0, times.sticksEveryMs - (performance.now() - sentAt)));
      return still();
    });
    await one(null);
  } finally {
    run = null;
    if (isOn()) await tell("/menu", { open: true });
    spinning = false;
    pusher.reset();
    const after = view.look();
    if (after?.on === true) onLook(after);
    else show();
  }
}

/** @param {number} wheel @param {() => boolean} held */
async function spin(wheel, held) {
  const look = view.look();
  if (look === null) return;
  const push = spinOf(look.setup.wheels, wheel, look.setup.top);
  await whileHeld(held, push, async (send) => {
    const began = performance.now();
    while (performance.now() - began < testMostMs && (await send(push)));
  });
}

/** @param {() => boolean} held */
async function checkWires(held) {
  const look = view.look();
  if (look === null) return;
  const kind = look.setup.wheels;
  const names = wheelNames[kind];
  /** @type {{ names: readonly string[], rest: Seen[], wheels: Seen[][], done: boolean, pretend: boolean }} */
  const check = { names, rest: [], wheels: [], done: false, pretend: look.want === "pretend" };
  const pushOf = (/** @type {number} */ wheel) => spinOf(kind, wheel, view.look()?.setup.top ?? 100);
  let began = false;
  const telling = (/** @type {string} */ words) => {
    began = true;
    told = { head: words, parts: [] };
    show();
  };
  await whileHeld(held, pushOf(0), async (send) => {
    /** @type {Seen | null} */
    let last = null;
    /** @param {Seen[]} into @param {() => Push | null} push @param {Push} next @param {(ms: number) => boolean} enough @param {number} mostMs */
    const watch = async (into, push, next, enough, mostMs) => {
      watching = (seen) => {
        if (isNewReport(last, seen)) into.push(seen);
        last = seen;
      };
      const from = performance.now();
      try {
        while (view.look()?.setup.wheels === kind && (await send(push(), next))) {
          const ms = performance.now() - from;
          if (enough(ms) || ms >= mostMs) return true;
        }
        return false;
      } finally {
        watching = null;
      }
    };
    telling("Keep holding. Watching it with everything still");
    const { reportsLeast, restMs, turnMs, longestMs, settleMs } = thresholds;
    if (!(await watch(check.rest, () => null, pushOf(0), (ms) => ms >= restMs && atRest(check.rest).length >= reportsLeast, longestMs))) return;
    for (let wheel = 0; wheel < names.length; wheel++) {
      /** @type {Seen[]} */
      const settled = [];
      if (wheel > 0 && !(await watch(settled, () => null, pushOf(wheel), () => settled.some((one) => isStill(one.look)), settleMs))) return;
      telling(`Keep holding. Turning the ${names[wheel]} wheel`);
      /** @type {Seen[]} */
      const seen = (wheel === 0 ? check.rest : settled).slice(-1);
      check.wheels.push(seen);
      if (!(await watch(seen, () => pushOf(wheel), pushOf(wheel), (ms) => ms >= turnMs && seen.filter((one) => turnsAlone(one.look, wheel)).length >= reportsLeast, longestMs))) return;
    }
    check.done = true;
  });
  if (!began || !isOn() || !menuUp) return;
  told = findingsOf(check);
  show();
}

/** @param {string} key @param {"here" | "own" | "far"} [by] */
async function pick(key, by = "here") {
  const look = view.look();
  if (look === null || !look.on || spinning) return;
  const [what, which] = key.split(":");
  const waits = what === "wander" && by !== "here" ? pickHeld(() => ({ own: sticks?.now() ?? null, driver: mine.has(view.look()?.driver?.id ?? "") ? null : (view.look()?.driver ?? null) })) : undefined;
  const [from, fromOwn] = [lets, ownLets];
  if (what === "check" && by !== "far") {
    told = nothingTold;
    show();
  }
  if (what === "main" || what === "wheels" || what === "wheel" || key === "wires" || key === "race" || key === "nunchuk") {
    const was = place;
    place = key;
    menu.show(menuOf(look, place, tilting(), view.race(), nunchukHere(), told), key === "race" ? firstRace() : key === "wires" ? "check" : key === "nunchuk" ? `steer:${handNow?.steer ?? "tilt"}` : what === "main" ? (was === "race" || was === "nunchuk" || was === "wires" ? was : "wheels") : what === "wheel" ? `spin:${which}` : was.startsWith("wheel:") ? was : look.setup.wheels);
    return;
  }
  if (by === "own" && ["drive", "spin", "check", "pretend", "real", "camera", "race", "wander"].includes(what)) {
    if (!(await hubKnows())) return say(troubleWords.lost[0]);
    if (!isOn() || spinning) return;
  }
  if ((what === "steer" || what === "pin") && handNow !== null) {
    const { pin, steer } = handNow;
    return askHand(/** @type {Partial<HandNow>} */ ({ pin, steer, [what]: which }));
  }
  if (what === "race") {
    if (await tell("/race", { do: which })) await tell("/menu", { open: false });
    return;
  }
  if (what === "drive") return void (await tell("/menu", { open: false }));
  if (what === "wander") {
    if (await tell("/menu", { open: false })) await wander.start(waits);
    return;
  }
  if (what === "leave") return void (await tell("/stop", {}));
  if (what === "view") return void (await tell("/view", { to: which }));
  if (what === "camera" || what === "try") {
    if (by === "far") return say("Tap that one on the screen itself");
    return goTo(pagesOf[what === "try" ? "drv-try" : "drv-camera"], what === "camera");
  }
  if (what === "tilt") {
    if (by === "far") return say("Tap that one on the screen itself");
    return steerByTilt();
  }
  if (what === "wiring") return void (await tell("/wiring", { on: !(by === "far" ? restWiring : wiringOn(look)) }));
  if (what === "spin" || what === "check") {
    if (by === "far") return say("Hold that one on a phone or laptop");
    const held = by === "own" ? () => ownLets === fromOwn && sticks?.now()?.go === true : () => lets === from && pressing;
    return what === "check" ? checkWires(held) : spin(Number(which), held);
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

function firstRace() {
  const race = view.race();
  if (race === null || race.best === null) return race?.racing === true && race.lapMs !== null ? "race:finish" : "race:start";
  return race.lined && !race.racing ? "race:again" : "race:here";
}

async function steerByTilt() {
  if (sticks === null) return;
  if (tilting() === true) {
    sticks.stop();
    sticks.start();
  } else if (!(await sticks.tilt())) say("This device has no tilt to read");
  show();
}

/** @param {string} key */
function press(key) {
  pressing = true;
  void pick(key);
}

function letGo() {
  pressing = false;
  lets += 1;
}

const menu = createMenu({ box: menuBox, pick: (key) => void pick(key), hold: press });

/** @returns {{ pushed: { go: boolean, drive: number } | null, far: boolean }} */
function menuPush() {
  const driver = view.look()?.driver ?? null;
  if (driver !== null && !mine.has(driver.id)) return { pushed: driver.id.startsWith("page-") ? null : driver, far: true };
  const own = sticks?.now() ?? null;
  return { pushed: own?.kind === "nunchuk" ? { go: own.go, drive: own.y ?? 0 } : own, far: false };
}

function steer() {
  if (!menuUp) return;
  requestAnimationFrame(steer);
  if (sticks?.now()?.go !== true) ownLets += 1;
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
  if (document.hidden) {
    ownLets += 1;
    return letGo();
  }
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
for (const id of ["drv-film", "drv-hand-film"]) part(id).addEventListener("click", () => {
  part(id).blur();
  void film();
});
part("drv-turn").addEventListener("click", () => {
  part("drv-turn").blur();
  view.turn();
});
hand.addEventListener("contextmenu", (/** @type {Event} */ event) => event.preventDefault());
part("drv-hand-stop").addEventListener("pointerdown", () => {
  stopping = true;
  void stopNow();
});
for (const end of ["pointerup", "pointercancel", "blur"]) window.addEventListener(end, () => {
  if (stopping) setTimeout(stopped, tapEndMs);
});
part("drv-hand-stop").addEventListener("keydown", (/** @type {KeyboardEvent} */ event) => {
  if (event.key !== " ") return;
  event.preventDefault();
  event.stopPropagation();
  void stopNow();
});
part("drv-hand-stop").addEventListener("click", () => isOn() && void stopNow());
part("drv-hand-menu").addEventListener("click", () => void tell("/menu", { open: !menuUp }));
handBack.addEventListener("click", () => {
  pictureHere = false;
  show();
});
part("drv-hand-view").addEventListener("click", () => {
  part("drv-hand-view").blur();
  pictureHere = true;
  fullScreen();
  show();
});
for (const type of ["gamepadconnected", "gamepaddisconnected"]) window.addEventListener(type, show);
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
setInterval(() => {
  if (!document.hidden && isOn() && (holding() || !hand.hidden || !handBack.hidden)) show();
}, handEveryMs);
setInterval(() => {
  if (!document.hidden && isOn()) void askHand();
}, askHandEveryMs);

view.facts.append(part("drv-film"), handBack, opener, part("drv-turn"));
view.start();
show();
void stayAwake();
void askMode();
void load(sticksFile).then((/** @type {SticksFile | null} */ file) => {
  sticksAsked = true;
  if (file !== null) sticks = file.createSticks({ send: sendOwn, hand: sendOwn, ageMs: sightMs, surface });
  const look = view.look();
  if (look !== null) onLook(look);
  else show();
});
