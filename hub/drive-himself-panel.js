// @ts-check
import { cardOf, endOf, readTold, stopMissed } from "./drive-himself.js";
import { limits } from "./drive-shared.js";

/** @typedef {import("./drive-himself.js").HimselfTold} HimselfTold */
/** @typedef {import("./drive-himself.js").Card} Card */
/** @typedef {import("./drive-view.js").Ask} Ask */
/** @typedef {import("./drive-view.js").Clock} Clock */

export const himselfPath = "/api/drive/himself";
export const heldMs = 10_000;
export const waitMostMs = 6000;
export const gapMs = 100;
export const wrongEveryMs = 1000;
export const afterMs = 1000;
export const lostMs = 1500;
export const forgetMs = 200_000;
export const liftMs = 350;
const secondMs = 1000;
const lifts = ["pointerup", "pointercancel"];
const lines = /** @type {const} */ (["say", "saw", "asked", "left", "day", "how"]);

/** @param {string} tag @param {string} name @param {string} [words] @returns {HTMLElement} */
function made(tag, name, words) {
  const one = document.createElement(tag);
  one.className = name;
  if (words !== undefined) one.textContent = words;
  return one;
}

/** @param {HTMLElement} element @param {string} words */
function put(element, words) {
  if (element.textContent !== words) element.textContent = words;
  element.hidden = words === "";
}

/**
 * @param {{ root: HTMLElement, ask: Ask, clock: Clock, awake: () => boolean, stop?: (() => Promise<boolean>) | null, changed?: () => void }} parts
 */
export function createHimself({ root, ask, clock, awake, stop = null, changed = () => undefined }) {
  let going = false;
  /** @type {HimselfTold | null} */
  let told = null;
  let toldAt = 0;
  /** @type {{ title: string, say: string } | null} */
  let ended = null;
  /** @type {any} */
  let endTimer = null;
  let following = false;
  let round = 0;
  /** @type {AbortController | null} */
  let asking = null;
  /** @type {(() => void) | null} */
  let wake = null;
  let overAt = -Infinity;
  let missedAt = Infinity;
  let lost = false;
  let hubLost = false;
  let off = false;
  let blind = false;
  let shots = 0;
  let wanted = -1;
  /** @type {AbortController | null} */
  let opening = null;
  let pressed = false;
  let pressing = false;
  let missed = false;
  /** @type {any} */
  let second = null;
  /** @type {any} */
  let lifting = null;
  let was = "";
  /** @type {ReturnType<typeof build> | null} */
  let panel = null;

  function build() {
    const box = made("section", "drv-him");
    const card = made("div", "drv-him-card");
    const shot = made("div", "drv-him-shot");
    const picture = /** @type {HTMLCanvasElement} */ (made("canvas", "drv-him-picture"));
    const now = made("div", "drv-him-now");
    const title = made("p", "drv-him-title");
    const big = made("p", "drv-him-big");
    const said = Object.fromEntries(lines.map((name) => [name, made("p", `drv-him-${name}`)]));
    for (const one of [now, said.say, said.how]) one.setAttribute("role", "status");
    picture.setAttribute("role", "img");
    picture.setAttribute("aria-label", "The picture he decided from");
    shot.hidden = true;
    shot.append(picture, made("span", "drv-him-from", "His picture"));
    now.append(title, big);
    card.append(shot, now, ...Object.values(said));
    box.append(card);
    /** @type {HTMLElement | null} */
    let button = null;
    if (stop !== null) {
      button = made("button", "drv-him-stop", "Stop");
      button.setAttribute("type", "button");
      wire(button);
      box.append(button);
    }
    root.append(box);
    return { box, card, shot, picture, title, big, said, button };
  }

  /** @param {HTMLElement} button */
  const wire = (button) => {
    let byFinger = false;
    button.addEventListener("pointerdown", () => {
      byFinger = true;
      pressed = true;
      unlift();
      for (const lift of lifts) document.addEventListener(lift, lifted);
      void press();
    });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!byFinger) void press();
      byFinger = false;
    });
    button.addEventListener("keydown", (event) => {
      if (event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) void press();
    });
    button.addEventListener("contextmenu", (event) => event.preventDefault());
  };

  const unlift = () => {
    clock.unlater(lifting);
    for (const lift of lifts) document.removeEventListener(lift, lifted);
  };

  const lifted = () => {
    unlift();
    lifting = clock.later(() => {
      pressed = false;
      draw();
    }, liftMs);
  };

  const press = async () => {
    if (pressing || stop === null) return;
    pressing = true;
    missed = false;
    draw();
    const done = await stop().catch(() => false);
    pressing = false;
    missed = !done && going;
    if (done && going) halt();
    else draw();
  };

  const isLost = () => lost || hubLost;
  const isOn = () => going || pressed;

  const unshoot = () => {
    shots += 1;
    wanted = -1;
    opening?.abort();
    opening = null;
    if (panel === null) return;
    panel.shot.hidden = true;
    Object.assign(panel.picture, { width: 1, height: 1 });
  };

  const shoot = async () => {
    const n = told?.picture ?? null;
    if (n === null) return unshoot();
    if (!going || blind || !awake() || isLost() || n === wanted) return;
    const mine = ++shots;
    wanted = n;
    opening?.abort();
    const cut = new AbortController();
    opening = cut;
    const giveUp = clock.later(() => cut.abort(), waitMostMs);
    try {
      const reply = await ask(`${himselfPath}/frame`, { cache: "no-store", signal: cut.signal });
      const body = reply.status === 200 ? await reply.blob() : null;
      if (mine !== shots) return;
      if (body === null || body.size > limits.pictureBytes * 2) return unshoot();
      const picture = await clock.picture(body);
      if (mine === shots && panel !== null) {
        const { width, height } = picture;
        Object.assign(panel.picture, { width, height });
        panel.picture.getContext("2d", { alpha: false })?.drawImage(/** @type {CanvasImageSource} */ (/** @type {unknown} */ (picture)), 0, 0, width, height);
        panel.shot.hidden = false;
      }
      picture.close?.();
    } catch {
      if (mine === shots) unshoot();
    } finally {
      clock.unlater(giveUp);
    }
  };

  const draw = () => {
    const showing = isOn() || ended !== null;
    if (!showing && panel === null) return;
    panel ??= build();
    const { box, card, title, big, said, button } = panel;
    const now = going || ended === null ? cardOf({ told, lost: isLost(), sinceMs: clock.now() - toldAt, wall: stop === null }) : { ...cardOf({ told: null }), ...ended, how: "" };
    if (missed && going) now.how = stopMissed;
    put(title, now.title);
    if (box.getAttribute("aria-label") !== now.title) box.setAttribute("aria-label", now.title);
    put(big, now.big);
    for (const name of lines) put(said[name], now[name]);
    card.hidden = blind || !(going || ended !== null) || (off && stop !== null);
    if (button !== null) {
      button.hidden = blind || !isOn();
      button.textContent = pressing || (pressed && !going) ? "Stopping" : "Stop";
    }
    box.hidden = !showing;
    box.classList.toggle("drv-him-over", !isOn());
    root.classList.toggle("drv-himself", isOn());
    const state = `${isOn()} ${blind && going ? `${now.title} ${now.big}` : ""} ${ended === null ? "" : `${ended.title} ${ended.say}`}`;
    if (!showing) {
      box.remove();
      panel = null;
    }
    if (state === was) return;
    was = state;
    changed();
  };

  const tick = () => {
    clock.unlater(second);
    second = null;
    if (!going) return;
    draw();
    second = clock.later(tick, secondMs);
  };

  const unend = () => {
    clock.unlater(endTimer);
    endTimer = null;
    ended = null;
  };

  const halt = () => {
    going = false;
    told = null;
    missed = false;
    unshoot();
    draw();
  };

  /** @param {HimselfTold["ended"]} how */
  const over = (how) => {
    round += 1;
    following = false;
    overAt = clock.now();
    lost = false;
    missedAt = Infinity;
    unend();
    const end = endOf(how);
    if (end !== null) {
      ended = { title: end.title, say: end.say };
      endTimer = clock.later(() => {
        unend();
        draw();
      }, end.forMs);
    }
    halt();
  };

  const away = () => {
    pressed = false;
    unlift();
    if (!following && !going && ended === null) return draw();
    asking?.abort();
    wake?.();
    over(null);
    hubLost = false;
    overAt = -Infinity;
  };

  /** @param {HimselfTold | null} next */
  const take = (next) => {
    const fresh = !going;
    going = true;
    told = next;
    toldAt = clock.now();
    lost = false;
    missedAt = Infinity;
    unend();
    if (next === null) unshoot();
    if (fresh || second === null) tick();
    else draw();
    void shoot();
  };

  const miss = () => {
    const now = clock.now();
    missedAt = Math.min(missedAt, now);
    if (now - missedAt > forgetMs) return over(null);
    if (lost || now - missedAt < lostMs) return;
    lost = true;
    unshoot();
    draw();
  };

  /** @param {number} ms */
  const nap = (ms) => new Promise((done) => {
    const timer = clock.later(() => done(undefined), ms);
    wake = () => {
      clock.unlater(timer);
      done(undefined);
    };
  });

  /** @param {number} mine */
  const follow = async (mine) => {
    let after = -1;
    let misses = 0;
    while (round === mine) {
      const askedAt = clock.now();
      let wait = gapMs;
      const cut = new AbortController();
      asking = cut;
      const giveUp = clock.later(() => cut.abort(), heldMs + waitMostMs);
      try {
        const reply = await ask(`${himselfPath}/live?after=${after}`, { cache: "no-store", signal: cut.signal });
        const next = reply.ok ? readTold(await reply.json().catch(() => null)) : null;
        if (round !== mine) return;
        if (reply.status >= 500) throw new Error("gone");
        if (next === null && reply.headers.get("x-jarvis") !== "1") return over(null);
        if (next?.on === false) return over(next.ended);
        misses = 0;
        after = next?.n ?? -1;
        if (next === null) wait = wrongEveryMs;
        take(next);
      } catch {
        if (round !== mine) return;
        after = -1;
        wait = Math.min(5000, 500 * 2 ** Math.min(4, misses++));
        miss();
      } finally {
        clock.unlater(giveUp);
      }
      if (round === mine) await nap(Math.max(0, askedAt + wait - clock.now()));
    }
  };

  /** @param {Response} reply */
  const noticed = (reply) => {
    if (following || reply.headers.get("x-jarvis") !== "1" || !awake() || clock.now() - overAt < afterMs) return;
    following = true;
    take(null);
    void follow(++round);
  };

  return {
    /** @type {Ask} */
    async hears(path, init) {
      const reply = await ask(path, init);
      noticed(reply);
      return reply;
    },
    on: isOn,
    away,
    /** @param {boolean} hidden @param {boolean} buttons */
    rest(hidden, buttons) {
      if (hidden) away();
      if (blind === buttons) return;
      blind = buttons;
      if (blind) unshoot();
      draw();
      if (!blind) void shoot();
    },
    /** @param {string | null} is */
    trouble(is) {
      if (is !== null && is !== "lost") return away();
      if (hubLost === (is === "lost")) return;
      hubLost = is === "lost";
      if (hubLost) unshoot();
      if (going) draw();
      if (!hubLost) void shoot();
    },
    /** @param {boolean} on */
    drive(on) {
      if (off === !on) return;
      off = !on;
      if (off && going) halt();
      else draw();
    },
    card: () => (going ? cardOf({ told, lost: isLost(), sinceMs: clock.now() - toldAt }) : null),
    ended: () => (ended === null ? null : ended.say === "" ? ended.title : `Jarvis: ${ended.say}`),
  };
}
