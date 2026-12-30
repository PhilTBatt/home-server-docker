// @ts-check

/**
 * @typedef {{ n: number, on: boolean }} Himself
 * @typedef {{ ask: (address: string, init: RequestInit) => Promise<Response>, show: (looking: boolean) => void, seen: () => boolean, now?: () => number }} Parts
 */

export const livePath = "/api/drive/himself/live";
export const endPath = "/api/drive/himself/end";
export const stopPath = "/api/drive/stop";
export const mostMs = 15_000;
export const gapMs = 500;
export const againMs = 2_000;
export const stopMs = 4_000;
export const stopSays = "Stop";
export const stoppingSays = "Stopping";
export const watchSays = "Tap here to watch.";
export const stuckSays = "The hub didn't answer. Tap Stop again, or switch the robot off.";

/** @param {unknown} value @returns {Himself | null} */
export function readHimself(value) {
  if (typeof value !== "object" || value === null) return null;
  const { v, n, on } = /** @type {Record<string, unknown>} */ (value);
  return v === 1 && typeof n === "number" && Number.isInteger(n) && typeof on === "boolean" ? { n, on } : null;
}

/** @param {number} ms @param {AbortSignal} signal @returns {Promise<void>} */
function rest(ms, signal) {
  return new Promise((done) => {
    if (ms <= 0 || signal.aborted) return done();
    const over = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", over);
      done();
    };
    const timer = setTimeout(over, ms);
    signal.addEventListener("abort", over);
  });
}

/** @param {Parts} parts */
export function createRobotSign(parts) {
  const now = parts.now ?? (() => performance.now());
  let on = false;
  let looking = false;
  let running = false;
  let after = -1;
  let turn = new AbortController();

  /** @param {boolean} next */
  function put(next) {
    if (next === looking) return;
    looking = next;
    parts.show(looking);
  }

  /** @param {AbortSignal} signal @returns {Promise<Himself | "off" | "locked" | "refused" | null>} */
  async function read(signal) {
    const own = new AbortController();
    const cut = () => own.abort();
    const timer = setTimeout(cut, mostMs);
    signal.addEventListener("abort", cut);
    try {
      const reply = await parts.ask(`${livePath}?after=${after}`, { cache: "no-store", signal: own.signal });
      if (reply.status === 404) return "off";
      if (reply.status === 423) return "locked";
      if (reply.status === 401) return "refused";
      return reply.ok ? readHimself(await reply.json()) : null;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", cut);
    }
  }

  async function follow() {
    if (running) return;
    running = true;
    while (on && parts.seen()) {
      turn = new AbortController();
      const { signal } = turn;
      const began = now();
      const told = await read(signal);
      if (!on) break;
      if (signal.aborted) continue;
      if (told === "off") on = false;
      if (told === "off" || told === "refused") break;
      if (told === null || told === "locked") {
        after = -1;
        if (told === "locked") put(false);
        await rest(againMs, signal);
        continue;
      }
      after = told.n;
      put(told.on);
      await rest(gapMs - (now() - began), signal);
    }
    running = false;
    if (!on) put(false);
  }

  return {
    looking: () => looking,
    /** @param {boolean} next */
    use(next) {
      on = next;
      if (on) return void follow();
      turn.abort();
      if (!running) put(false);
    },
    look() {
      after = -1;
      turn.abort();
      void follow();
    },
  };
}

/** @param {Parts["ask"]} ask @returns {Promise<boolean>} */
export async function stopHim(ask) {
  const tries = /** @type {const} */ ([[endPath, { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ why: "asked", say: "" }) }], [stopPath, {}]]);
  for (const [address, more] of tries) {
    const reply = await ask(address, { method: "POST", cache: "no-store", signal: AbortSignal.timeout(stopMs), ...more }).catch(() => null);
    if (reply?.ok === true) return true;
  }
  return false;
}

/** @param {string} id @returns {HTMLElement} */
const part = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/** @param {HTMLElement} bar @returns {() => void} */
function aboveSheets(bar) {
  const home = /** @type {HTMLElement} */ (bar.parentElement);
  const next = bar.nextElementSibling;
  /** @type {Element[]} */
  let up = [];
  const place = () => {
    const open = [...document.querySelectorAll("dialog[open]")].filter((one) => one.closest("[hidden]") === null);
    up = [...up.filter((one) => open.includes(one)), ...open.filter((one) => !up.includes(one))];
    const over = bar.hidden ? undefined : up.at(-1);
    if (over === undefined) {
      if (bar.parentElement === home) return;
      if (next === null) home.append(bar);
      else next.before(bar);
    } else if (bar.parentElement !== over) over.append(bar);
  };
  new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ["open", "hidden"], subtree: true });
  return place;
}

/** @type {ReturnType<typeof createRobotSign> | null} */
let sign = null;

/** @param {() => void} open */
function wire(open) {
  const button = /** @type {HTMLButtonElement} */ (part("robot-sign-stop"));
  const note = part("robot-sign-note");
  const bar = part("robot-sign");
  const place = aboveSheets(bar);
  const plain = () => {
    button.disabled = false;
    button.textContent = stopSays;
    note.textContent = watchSays;
  };
  const made = createRobotSign({
    ask: (address, init) => fetch(address, init),
    show(looking) {
      plain();
      bar.hidden = !looking;
      place();
    },
    seen: () => !document.hidden,
  });
  part("robot-sign-open").addEventListener("click", open);
  button.addEventListener("click", async () => {
    button.disabled = true;
    button.textContent = stoppingSays;
    const stopped = await stopHim((address, init) => fetch(address, init));
    plain();
    if (!stopped) note.textContent = stuckSays;
    made.look();
  });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) made.look();
  });
  return made;
}

/** @param {boolean} on @param {() => void} open */
export function showRobotSign(on, open) {
  if (!on && sign === null) return;
  sign ??= wire(open);
  sign.use(on);
}
