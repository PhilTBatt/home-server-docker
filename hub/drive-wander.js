// @ts-check
import { clockWords } from "./drive-himself.js";

/** @typedef {(typeof doings)[number]} Doing */
/** @typedef {{ v: 1, on: boolean, go: string | null, doing: Doing | null, near: number | null, seconds: number, ended: { why: string, say: string, agoMs: number } | null }} WanderTold */
/** @typedef {{ big: string, small: string, stop: boolean }} Strip */

export const wanderId = "wander";
export const doings = Object.freeze(/** @type {const} */ (["looking", "forward", "turning", "backing"]));
export const keepEveryMs = 500;
export const askMostMs = 1500;
export const heldMostMs = 2500;
export const againMs = 200;
export const watchMs = 20;
export const pushed = 0.35;
export const endedMs = 6000;
export const closeMm = 550;
export const lostWords = "Can't reach the hub, so the robot stops itself";
export const missedWords = "That didn't get through. Press it again, or switch the robot off";
const doingWords = Object.freeze({ looking: "Looking for a clear way", forward: "Going forward", turning: "Turning", backing: "Backing up" });

/** @param {unknown} value @returns {WanderTold | null} */
export function readWander(value) {
  const told = /** @type {any} */ (value);
  if (typeof told !== "object" || told === null || told.v !== 1 || typeof told.on !== "boolean") return null;
  if (told.go !== null && typeof told.go !== "string") return null;
  if (told.doing !== null && !doings.includes(told.doing)) return null;
  if (told.near !== null && !(Number.isFinite(told.near) && told.near >= 0)) return null;
  if (!Number.isFinite(told.seconds) || told.seconds < 0) return null;
  if (told.ended !== null && (typeof told.ended !== "object" || typeof told.ended.say !== "string" || !Number.isFinite(told.ended.agoMs))) return null;
  return told;
}

/** @param {Pick<WanderTold, "doing" | "near">} told @returns {string} */
export function doingNow({ doing, near }) {
  const words = doingWords[doing ?? "looking"];
  return near === null || near > closeMm || doing === "looking" || doing === null ? words : `${words}, something's ${Math.max(1, Math.round(near / 10))} cm ahead`;
}

/** @param {WanderTold} told @param {{ lost?: boolean, stopping?: boolean, sinceMs?: number }} [now] @returns {Strip} */
export function stripOf(told, { lost = false, stopping = false, sinceMs = 0 } = {}) {
  if (lost) return { big: lostWords, small: "Still trying", stop: true };
  if (stopping) return { big: "Stopping", small: "", stop: true };
  return { big: doingNow(told), small: `${clockWords(told.seconds - sinceMs / 1000)} left. Push a stick to take over`, stop: true };
}

/** @typedef {{ go: boolean, drive: number, slide?: number, spin: number, y?: number, id?: string }} Hold */

/** @param {() => { own: Hold | null, driver: Hold | null }} now @returns {() => boolean} */
export function pickHeld(now) {
  const was = { ...now() };
  const from = was.driver?.go === true ? was.driver : was.own?.go === true ? was.own : null;
  let still = from !== null;
  let down = true;
  let farDown = was.driver?.go === true;
  const moved = (/** @type {Hold} */ one, /** @type {Hold} */ first) => /** @type {const} */ (["drive", "slide", "spin", "y"]).some((way) => Math.abs((one[way] ?? 0) - (first[way] ?? 0)) > pushed);
  return () => {
    if (!still || from === null) return false;
    const { own, driver } = now();
    if (was.own?.go === true || own?.go === true) {
      if (own?.go !== true) down = false;
      else if (!down || was.own?.go !== true || moved(own, was.own)) still = false;
    }
    if (driver?.go !== true) farDown = false;
    else if (!farDown || was.driver === null || driver.id !== was.driver.id || moved(driver, was.driver)) still = false;
    return still;
  };
}

/**
 * @param {{ box: HTMLElement, big: HTMLElement, small: HTMLElement, button: HTMLElement, ask: (path: string, init?: RequestInit) => Promise<Response>, say: (words: string) => void }} parts
 */
export function createWander({ box, big, small, button, ask, say }) {
  /** @type {WanderTold | null} */
  let told = null;
  let toldAt = 0;
  /** @type {string | null} */
  let mine = null;
  let following = false;
  let starting = false;
  let quit = false;
  let stopping = false;
  let lost = false;
  let asked = 0;
  let past = 0;
  let over = "";
  /** @type {any} */
  let beating = null;
  /** @type {any} */
  let fading = null;

  /** @param {string} path @param {unknown} [body] @returns {Promise<{ ok: boolean, status: number, got: any }>} */
  const request = async (path, body) => {
    try {
      const reply = await ask(`/api/drive/wander${path}`, { ...(body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true }), signal: AbortSignal.timeout(askMostMs) });
      return { ok: reply.ok, status: reply.status, got: await reply.json().catch(() => null) };
    } catch {
      return { ok: false, status: 0, got: null };
    }
  };

  const draw = () => {
    const on = told?.on === true;
    const strip = told !== null && on ? stripOf(told, { lost, stopping, sinceMs: performance.now() - toldAt }) : { big: over, small: "", stop: false };
    if (big.textContent !== strip.big) big.textContent = strip.big;
    if (small.textContent !== strip.small) small.textContent = strip.small;
    button.hidden = !strip.stop;
    box.hidden = strip.big === "";
    document.body.classList.toggle("drv-wandering", on);
  };

  const rest = () => {
    clearInterval(beating);
    beating = null;
    following = stopping = lost = false;
    mine = told = null;
    past = asked;
  };

  /** @param {string} words */
  const finish = (words) => {
    rest();
    over = words;
    clearTimeout(fading);
    if (words !== "") fading = setTimeout(() => {
      over = "";
      draw();
    }, endedMs);
    draw();
  };

  /** @param {unknown} got */
  const take = (got) => {
    const next = readWander(got);
    if (next === null) return;
    if (!next.on) return finish(next.ended?.say ?? "");
    told = next;
    toldAt = performance.now();
    lost = false;
    draw();
  };

  const beat = async () => {
    if (document.hidden) return;
    const number = (asked += 1);
    const kept = mine;
    const { ok, status, got } = kept === null ? await request("") : await request("/keep", { go: kept });
    if (number <= past || !following) return;
    past = number;
    if (ok) return take(got);
    if (status === 409 && kept !== null) {
      mine = null;
      return got?.why === "over" ? void beat() : finish(typeof got?.error === "string" ? got.error : "");
    }
    if (status >= 400 && status < 500) return finish("");
    lost = true;
    draw();
  };

  const follow = () => {
    if (following) return;
    following = true;
    over = "";
    beating = setInterval(() => void beat(), keepEveryMs);
  };

  const stop = async () => {
    if (!following) return;
    mine = null;
    stopping = true;
    past = asked;
    draw();
    const { ok, got } = await request("/stop", {});
    if (ok) return take(got);
    const all = await ask("/api/drive/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}", keepalive: true, signal: AbortSignal.timeout(askMostMs) }).then((reply) => reply.ok, () => false);
    if (all) return finish("Stopped.");
    stopping = false;
    say(missedWords);
    draw();
  };

  button.addEventListener("pointerdown", () => void stop());
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (!stopping) void stop();
  });
  button.addEventListener("keydown", (event) => {
    if (event.key !== " ") return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && !stopping) void stop();
  });
  button.addEventListener("contextmenu", (event) => event.preventDefault());

  return {
    on: () => told?.on === true,
    /** @returns {Strip | null} */
    strip: () => (told?.on === true ? stripOf(told, { lost, stopping, sinceMs: performance.now() - toldAt }) : null),
    /** @param {() => boolean} [waits] */
    async start(waits = () => false) {
      if (starting || told?.on === true) return;
      starting = true;
      quit = false;
      try {
        const until = performance.now() + heldMostMs;
        for (;;) {
          const { ok, got } = await request("/start", {});
          const next = ok ? readWander(got) : null;
          const wanted = waits();
          if (quit) return next?.on === true ? void (await request("/stop", {})) : undefined;
          if (next !== null && next.on) {
            follow();
            mine = next.go;
            past = asked;
            return take(next);
          }
          if (got?.why !== "taken" || !wanted || performance.now() >= until || document.hidden) return say(typeof got?.error === "string" ? got.error : "Can't reach the hub");
          const resume = performance.now() + againMs;
          while (performance.now() < resume) {
            await new Promise((done) => setTimeout(done, watchMs));
            if (quit || !waits()) return;
          }
        }
      } finally {
        starting = false;
      }
    },
    /** @param {import("./drive-shared.js").Look} look */
    look(look) {
      if (!look.on) {
        quit = true;
        if (following || over !== "") finish("");
      } else if (look.driver?.id === wanderId && !following && !starting) {
        follow();
        void beat();
      }
    },
    quit: () => void (quit = true),
    away() {
      quit = true;
      finish("");
    },
  };
}
