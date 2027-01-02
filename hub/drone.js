// @ts-check
import { bootWord, buttons } from "./drive-shared.js";
import { createSticks } from "./drive-sticks.js";
import { createDrone, droneRules } from "./drone-pretend.js";

/**
 * @typedef {import("./drive-shared.js").SticksKind} Kind
 * @typedef {import("./drive-sticks.js").Held} Held
 * @typedef {import("./drone-pretend.js").DroneLook} DroneLook
 * @typedef {import("./drone-pretend.js").Fault} Fault
 * @typedef {{ draw(look: DroneLook, eyes: boolean, ms: number): void, free(): void }} DroneView
 * @typedef {"waiting" | "listening" | "taken" | "off"} Ears
 * @typedef {{ words: string, warn: boolean }} Said
 */

export const paces = Object.freeze([{ name: "Slow", share: 0.35 }, { name: "Medium", share: 0.6 }, { name: "Fast", share: 1 }]);
export const everyMs = 40;
export const againMs = 3000;
export const closedMs = 30_000;
const sayMs = 4000;
const didMs = 5000;
const flying = (/** @type {DroneLook} */ look) => look.phase === "rising" || look.phase === "flying" || look.phase === "landing";

/** @type {Readonly<Record<"nunchuk" | "pad" | "keys" | "touch", { hint: string, rows: [string, string][] }>>} */
export const howTo = Object.freeze({
  nunchuk: { hint: "Hold Z to fly", rows: [["Fly", "hold Z, then push, pull or lean it"], ["Up and down", "hold Z, stick up or down"], ["Turn", "hold Z, stick left or right"], ["Take off, land", "hold C for a second"], ["Its camera", "tap C"]] },
  pad: { hint: "Hold the right trigger to fly", rows: [["Fly", "hold the right trigger, left stick"], ["Up and down", "right stick up or down"], ["Turn", "right stick left or right"], ["Take off, land", "Menu"], ["Its camera", "Y"], ["Slower, faster", "LB, RB"]] },
  keys: { hint: "Hold Space to fly", rows: [["Fly", "hold Space with W, S, Q, E"], ["Up and down", "hold Space with the arrow keys"], ["Turn", "hold Space with A, D"], ["Take off, land", "M"], ["Its camera", "V"], ["Slower, faster", "- and ="]] },
  touch: { hint: "Left thumb moves it, right thumb lifts and turns it", rows: [["Fly", "left stick"], ["Up and down", "right stick up or down"], ["Turn", "right stick left or right"]] },
});

/** @param {Held | null} held @param {number} share @returns {string} */
export function rcOf(held, share) {
  if (held === null || !held.go) return "rc 0 0 0 0";
  return `rc ${[held.slide, held.drive, held.y ?? 0, held.spin].map((one) => Math.round(Math.max(-1, Math.min(1, one)) * share * 100) + 0).join(" ")}`;
}

/** @param {readonly { kind: Kind }[]} there @param {Held | null} held @returns {keyof typeof howTo} */
export function usedKind(there, held) {
  const has = (/** @type {Kind} */ kind) => there.some((one) => one.kind === kind);
  const kind = held?.kind;
  if (kind === "nunchuk" || kind === "pad" || kind === "keys" || kind === "touch") return kind;
  return has("nunchuk") ? "nunchuk" : has("pad") ? "pad" : has("touch") ? "touch" : "keys";
}

/** @param {DroneLook} look @param {boolean} lost @returns {Said | null} */
export function stateWords(look, lost) {
  if (look.phase === "knocked" || look.phase === "falling") return { words: "Knocked down. It hit something too fast.", warn: true };
  if (look.why === "battery") return { words: flying(look) ? "Battery's low, so it's landing itself" : "Battery's too low to fly", warn: true };
  if (look.why === "quiet") return { words: flying(look) ? "It can't hear you, so it's landing itself" : "It couldn't hear you, so it landed itself", warn: true };
  if (lost) return { words: "Lost signal. It can't hear you.", warn: true };
  if (look.touched !== null) return { words: look.touched === "ceiling" ? "Bumped the ceiling" : "Bumped into something", warn: false };
  return null;
}

/** @param {string} reply @returns {string} */
export function noWords(reply) {
  /** @type {Record<string, string>} */
  const why = { "error low battery": "Its battery's too low to fly", "error no answer": "Lost signal. It can't hear you.", "error knocked down": "It's been knocked down" };
  return why[reply] ?? "";
}

/** @param {DroneLook} look @returns {{ words: string, does: "takeoff" | "land" | "again", ready: boolean }} */
export function mainButton(look) {
  if (look.phase === "knocked" || look.phase === "falling") return { words: "Pick it up", does: "again", ready: look.phase === "knocked" };
  if (flying(look)) return { words: look.phase === "landing" ? "Landing" : "Land", does: "land", ready: look.phase !== "landing" };
  return { words: "Take off", does: "takeoff", ready: true };
}

/** @param {Ears} ears @returns {string} */
export const earWords = (ears) => ({
  waiting: "Checking whether Jarvis can reach it.",
  listening: "Jarvis can fly it while this page is open: “drone, take off”, “drone, forward 50”, “drone, land”.",
  taken: "Jarvis is flying the one on another screen, which opened after this one.",
  off: "Jarvis can't reach it right now. Flying it yourself still works.",
})[ears];

/**
 * @param {{ tell: (word: string) => Promise<string>, heard: (word: string, reply: string | null) => void, changed: (ears: Ears) => void, ask: (path: string, body: object, signal?: AbortSignal) => Promise<{ status: number, body: any }>, name: () => string, pause?: (ms: number, signal: AbortSignal) => Promise<void> }} parts
 */
export function createEars({ tell, heard, changed, ask, name, pause = (ms, signal) => new Promise((done) => {
  const timer = setTimeout(done, ms);
  signal.addEventListener("abort", () => (clearTimeout(timer), done()), { once: true });
}) }) {
  /** @type {AbortController | null} */
  let running = null;
  let after = 0, id = "";

  /** @param {{ n: number, word: string }} next @param {string} id */
  async function act({ n, word }, id) {
    heard(word, null);
    const reply = await tell(word);
    heard(word, reply);
    await ask("did", { id, n, reply }).catch(() => null);
  }

  /** @param {AbortSignal} signal */
  async function listen(signal) {
    while (!signal.aborted) {
      const from = Date.now();
      const reply = await ask("next", { id, after }, signal).catch(() => null);
      if (signal.aborted) return;
      if (reply?.status === 200 && reply.body?.gone === true) return changed("taken");
      if (reply?.status === 200 && Number.isSafeInteger(reply.body?.n) && typeof reply.body.word === "string") {
        changed("listening");
        after = reply.body.n;
        void act(reply.body, id);
      } else if (reply?.status === 204) {
        changed("listening");
        if (Date.now() - from < 1000) await pause(againMs, signal);
      } else {
        changed("off");
        await pause(reply === null || reply.status >= 500 ? againMs : closedMs, signal);
      }
    }
  }

  return {
    start() {
      if (running !== null) return;
      running = new AbortController();
      id = name();
      changed("waiting");
      void listen(running.signal);
    },
    stop() {
      running?.abort();
      running = null;
    },
  };
}

/**
 * @param {Window & typeof globalThis} page
 * @param {{ view?: (canvas: HTMLCanvasElement) => Promise<DroneView> }} [parts]
 */
export function startDrone(page, { view: make = async (canvas) => (await import("./dist/drone-view.js")).createDroneView(canvas) } = {}) {
  const { document } = page;
  const find = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const go = /** @type {HTMLButtonElement} */ (find("dro-go"));
  const boxes = /** @type {HTMLInputElement[]} */ ([...document.querySelectorAll("[data-fault]")]);
  const drone = createDrone();
  /** @type {DroneView | null} */
  let view = null;
  let pace = 0, eyes = false, lost = false, flown = false, pressed = 0, last = page.performance.now(), drawnAt = last, kind = "";
  /** @type {Ears} */
  let hearing = "waiting";
  /** @type {{ words: string, warn: boolean, until: number } | null} */
  let note = null;

  const put = (/** @type {string} */ id, /** @type {string} */ words) => {
    const where = find(id);
    if (where.textContent !== words) where.textContent = words;
  };
  const say = (/** @type {string} */ words, warn = false) => void (note = words === "" ? null : { words, warn, until: page.performance.now() + sayMs });

  /** @param {string} word */
  async function tell(word) {
    const reply = await drone.tell(word);
    if (reply.startsWith("error")) say(noWords(reply), true);
    else if (word === "takeoff") note = null;
  }
  function press() {
    const { does, ready } = mainButton(drone.look());
    if (!ready || view === null) return;
    if (does === "again") again();
    else void tell(does);
  }
  function again() {
    for (const box of boxes) box.checked = false;
    for (const fault of /** @type {Fault[]} */ (["lost", "flat", "draught", "blind"])) drone.fault(fault, false);
    lost = false;
    note = null;
    drone.again();
  }
  const look = () => {
    eyes = !eyes;
    find("dro-eyes").setAttribute("aria-pressed", String(eyes));
  };
  /** @param {number} by */
  const quicker = (by) => {
    pace = Math.max(0, Math.min(paces.length - 1, pace + by));
    put("dro-pace", paces[pace]?.name ?? "");
    find("dro-pace").setAttribute("aria-label", `Speed: ${paces[pace]?.name}`);
  };
  /** @param {boolean} open */
  const panel = (open) => {
    find("dro-panel").hidden = !open;
    find("dro-more").setAttribute("aria-expanded", String(open));
  };

  const sticks = createSticks({
    lift: true,
    surface: document.body,
    send({ buttons: now }) {
      const fresh = now & ~pressed;
      pressed = now;
      if ((fresh & buttons.swap) !== 0) look();
      if ((fresh & buttons.menu) !== 0) press();
      if ((fresh & buttons.slower) !== 0) quicker(-1);
      if ((fresh & buttons.faster) !== 0) quicker(1);
      if ((fresh & buttons.leave) !== 0) {
        if (!find("dro-panel").hidden) panel(false);
        else if (flying(drone.look())) void tell("land");
      }
      return { menu: false };
    },
  }, { page, now: () => page.performance.now() });

  const ears = createEars({
    name: () => `drone-${bootWord()}`,
    tell: (word) => (view === null ? Promise.resolve("error not ready") : drone.tell(word)),
    heard: (word, reply) => say(reply === null || reply === "ok" || !reply.startsWith("error") ? `Jarvis: ${word}` : `Jarvis: ${word}. ${noWords(reply) || "It didn't finish"}`, reply?.startsWith("error") === true),
    changed: (now) => void (hearing = now),
    async ask(path, body, signal = AbortSignal.timeout(didMs)) {
      const reply = await page.fetch(`/api/drone/${path}`, { method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
      return { status: reply.status, body: await reply.json().catch(() => null) };
    },
  });

  function show() {
    const now = page.performance.now(), state = drone.look();
    if (note !== null && now > note.until) note = null;
    const said = stateWords(state, lost) ?? note;
    find("dro-said").hidden = said === null;
    find("dro-said").dataset.warn = String(said?.warn === true);
    put("dro-said", said?.words ?? "");
    put("dro-high", `${Math.round(state.above / 10)} cm up`);
    put("dro-battery", `${Math.round(state.battery)}%`);
    find("dro-battery").classList.toggle("dro-low-battery", state.battery <= 20);
    const button = mainButton(state);
    put("dro-go", button.words);
    go.disabled = view === null || !button.ready;
    const there = sticks.there();
    const using = usedKind(there, sticks.now());
    document.body.classList.toggle("dro-thumbs", there.some((one) => one.kind === "touch"));
    put("dro-hint", howTo[using].hint);
    if (flying(state) && sticks.now()?.go === true) flown = true;
    find("dro-hint").hidden = flown && flying(state);
    put("dro-jarvis", earWords(hearing));
    if (using !== kind) {
      kind = using;
      find("dro-how").replaceChildren(...howTo[using].rows.flatMap((row) => row.map((words, i) => Object.assign(document.createElement(i === 0 ? "dt" : "dd"), { textContent: words }))));
    }
  }

  function tick() {
    const now = page.performance.now();
    if (!document.hidden) void drone.tell(rcOf(sticks.now(), paces[pace]?.share ?? 0));
    drone.step(Math.min(droneRules.mostMs, now - last));
    last = now;
    show();
  }

  function frame() {
    const now = page.performance.now();
    tick();
    view?.draw(drone.look(), eyes, Math.min(200, now - drawnAt));
    drawnAt = now;
    page.requestAnimationFrame(frame);
  }

  function seen() {
    if (document.hidden) {
      ears.stop();
      if (flying(drone.look())) void drone.tell("land");
    } else ears.start();
  }

  go.addEventListener("click", press);
  find("dro-eyes").addEventListener("click", look);
  find("dro-pace").addEventListener("click", () => quicker(pace === paces.length - 1 ? 1 - paces.length : 1));
  find("dro-more").addEventListener("click", () => panel(find("dro-panel").hidden !== false));
  find("dro-close").addEventListener("click", () => panel(false));
  find("dro-again").addEventListener("click", () => {
    again();
    panel(false);
  });
  for (const box of boxes) box.addEventListener("click", (event) => void (event.detail > 0 && box.blur()));
  for (const box of boxes) box.addEventListener("change", () => {
    const fault = /** @type {Fault} */ (box.dataset.fault);
    drone.fault(fault, box.checked);
    if (fault === "lost") lost = box.checked;
  });
  document.addEventListener("visibilitychange", seen);
  page.addEventListener("pagehide", () => ears.stop());
  page.addEventListener("pageshow", () => !document.hidden && ears.start());
  sticks.start();
  show();
  seen();
  page.setInterval(tick, everyMs);
  page.requestAnimationFrame(frame);
  return make(/** @type {HTMLCanvasElement} */ (find("dro-view"))).then((made) => {
    view = made;
    find("dro-wait").hidden = true;
  }, () => put("dro-wait", "This browser can't draw the room. Try Chrome, or another device."));
}

if (typeof window !== "undefined" && typeof document !== "undefined" && document.getElementById("dro-view") !== null) void startDrone(window);
