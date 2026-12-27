// @ts-check
import { stopWords } from "./drive-shared.js";
import { runPretend } from "./drive-pretend.js";

/** @typedef {import("./drive-pretend.js").State} State */
/** @typedef {import("./drive-pretend.js").Fault} Fault */
/** @typedef {import("./drive-pretend-link.js").Pace} Pace */
/** @typedef {{ code: number, body: any }} Reply */

export const awayWords = "Can't reach the hub";
export const realWords = "Drive mode is on with the real robot";
const keepWords = "Keep this page open and awake: the robot and its room are running here. Drive it from any screen.";

/** @param {Reply} reply @returns {string} */
export function whyNot({ code, body }) {
  if (code === 0 || code === 502 || code === 504) return awayWords;
  if (code === 401) return "This device isn't logged in to the hub";
  const error = body?.error;
  return typeof error === "string" && error !== "" ? error.slice(0, 160) : `The hub said no (${code})`;
}

/** @param {Pace} pace @param {boolean} canDraw @returns {string} */
export function paceWords(pace, canDraw) {
  if (!pace.wanted) return "Nobody's watching";
  if (!canDraw) return "This device can't draw it";
  return pace.aSecond === 0 ? "Getting ready" : `${pace.aSecond < 10 ? pace.aSecond : Math.round(pace.aSecond)} pictures a second`;
}

/** @param {State} state @returns {{ words: string, more: string }} */
export function stateWords(state) {
  if (state.problem !== null) return { words: state.problem, more: "It keeps trying by itself." };
  if (state.stopped !== null) return { words: stopWords[state.stopped], more: keepWords };
  if (!state.on) return { words: "Waiting for drive mode", more: keepWords };
  return { words: "Ready to drive", more: keepWords };
}

/**
 * @param {{
 *   find: (id: string) => any, faults: () => any[], run?: typeof runPretend,
 *   fetch: (address: string, init?: RequestInit) => Promise<Response>,
 *   awake?: () => Promise<{ release: () => Promise<void> } | null>,
 *   whenShown?: (run: () => void) => void,
 * }} parts
 */
export function createPage({ find, faults, run = runPretend, fetch: ask, awake = async () => null, whenShown = () => undefined }) {
  /** @type {ReturnType<typeof runPretend> | null} */
  let running = null;
  /** @type {{ release: () => Promise<void> } | null} */
  let lock = null;
  let overReal = false;
  /** @type {Promise<unknown>} */
  let ending = Promise.resolve();

  /** @param {string} words @param {string} [more] */
  const say = (words, more = "") => {
    if (find("dp-state").textContent !== words) find("dp-state").textContent = words;
    if (find("dp-more").textContent !== more) find("dp-more").textContent = more;
  };
  const show = () => {
    const on = running !== null;
    find("dp-start").hidden = on;
    find("dp-start").disabled = false;
    find("dp-start").textContent = overReal ? "Use the pretend one instead" : "Start";
    for (const id of ["dp-stop", "dp-drive", "dp-views", "dp-faults"]) find(id).hidden = !on;
    if (!on) {
      find("dp-slow").hidden = true;
      for (const box of faults()) box.checked = false;
    }
  };
  /** @param {string} method @param {string} path @param {object} [body] @returns {Promise<Reply>} */
  const call = async (method, path, body) => {
    try {
      const reply = await ask(`/api/drive${path}`, { method, cache: "no-store", ...(body === undefined ? {} : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }) });
      return { code: reply.status, body: await reply.json().catch(() => null) };
    } catch {
      return { code: 0, body: null };
    }
  };
  const stayAwake = async () => {
    if (running === null) return;
    const got = await awake().catch(() => null);
    if (running === null) void got?.release().catch(() => undefined);
    else lock = got ?? lock;
  };
  const rest = () => {
    void lock?.release().catch(() => undefined);
    lock = null;
  };

  /** @param {State} state */
  const drawn = (state) => {
    const { words, more } = stateWords(state);
    say(words, more);
    find("dp-robot").textContent = state.dead ? "Not working" : paceWords(state.robot, state.canDraw);
    find("dp-room").textContent = paceWords(state.room, state.canDraw);
    find("dp-slow").hidden = !state.slow;
  };
  /** @param {string} why */
  const ended = (why) => {
    running = null;
    rest();
    show();
    say(why);
  };

  const start = async () => {
    if (running !== null) return;
    find("dp-start").disabled = true;
    await ending;
    const now = await call("GET", "");
    if (now.code !== 200) {
      show();
      return say(whyNot(now));
    }
    if (now.body?.on === true && now.body.want === "real" && !overReal) {
      overReal = true;
      show();
      return say(realWords, "Starting the pretend one takes over from it.");
    }
    const begun = await call("POST", "/start", { robot: "pretend" });
    overReal = false;
    if (begun.code !== 200) {
      show();
      return say(whyNot(begun));
    }
    running = run({ onState: (state) => (running === null ? undefined : drawn(state)), onStop: ended });
    show();
    find("dp-stop").focus();
    say("Starting", keepWords);
    void stayAwake();
  };
  const stop = async () => {
    if (running === null) return;
    running.stop();
    running = null;
    rest();
    show();
    find("dp-start").focus();
    say("Stopped");
    ending = (async () => {
      const now = await call("GET", "");
      if (now.code === 200 && now.body?.on === true && now.body.want === "pretend") await call("POST", "/stop", {});
    })();
    await ending;
  };

  find("dp-start").addEventListener("click", () => void start());
  find("dp-stop").addEventListener("click", () => void stop());
  for (const box of faults()) box.addEventListener("change", () => running?.fault(/** @type {Fault} */ (box.dataset.fault), box.checked));
  whenShown(() => void stayAwake());
  show();
  say("Not running");
  return { start, stop, running: () => running !== null };
}

if (typeof document !== "undefined" && document.getElementById("dp-state") !== null) {
  createPage({
    find: (id) => document.getElementById(id),
    faults: () => [...document.querySelectorAll("[data-fault]")],
    fetch: (address, init) => fetch(address, init),
    awake: async () => (navigator.wakeLock === undefined ? null : navigator.wakeLock.request("screen")),
    whenShown: (run) => document.addEventListener("visibilitychange", () => (document.visibilityState === "visible" ? run() : undefined)),
  });
}
